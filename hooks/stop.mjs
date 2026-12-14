#!/usr/bin/env node
/**
 * Stop and UserPromptSubmit hook. Catches up on the transcript (which counts an
 * Opus ceiling trailer) and delivers reports that are still waiting. On
 * UserPromptSubmit it also adds the light-path note for a one-task trivial request
 * and titles the session for a /cc-tiers:study prompt.
 * On Stop it also runs the verification gate of ceiling and dispatcher passes
 * parked by the scan, and the judgment of a background agent's hand-back row
 * (outside the session lock, the commands can take minutes)
 * and asks the orchestrator to continue once, so a retry or an escalation is
 * not dropped at the end of the turn. A review that still waits for its verdict
 * keeps blocking, naming its agent, for up to 3 consecutive Stops.
 */

import { runHook } from './integrity.mjs'

async function main(payload) {
  const {
    historyPath,
    hookOutput,
    lightHint,
    loadHistory,
    openContext,
    pathMode,
    queueBrief,
    queueEvent,
    queueNote,
    countParked,
    dropAwaiting,
    peekAwaiting,
    peekParked,
    holdParked,
    excuseSharedTree,
    finalGateReminder,
    prepareParked,
    redoFromPrompt,
    releaseIdleWriters,
    reviewVerdictAsks,
    studyTitle,
    takeBriefs,
    takePending,
    withSession,
  } = await import('./cc_tiers.mjs')
  if (!Object.keys(payload).length) return
  const eventName = String(payload.hook_event_name || 'Stop')
  const ctx = openContext(payload)
  const prompting = eventName === 'UserPromptSubmit'
  const history = prompting && ctx.routing.learn && ctx.projectDir ? loadHistory(historyPath(ctx.projectDir)) : null
  if (prompting) {
    const message = withSession(ctx, payload, (state) => {
      const pending = takePending(state)
      const hint = lightHint(payload.prompt, ctx.routing, { history, conserve: ctx.routing.conserve === true, projectDir: ctx.projectDir })
      const mode = pathMode(hint)
      if (mode) queueEvent(state, { type: 'path.suggested', mode })
      return [pending, ...redoFromPrompt(state, payload.prompt, payload.origin), hint].filter(Boolean).join('\n\n')
    })
    const title = studyTitle(payload.prompt)
    if (message || title) process.stdout.write(`${JSON.stringify(hookOutput('UserPromptSubmit', message, title))}\n`)
    return
  }
  let { asks, awaiting, given, held, peeks, pending, reminder } = withSession(ctx, payload, (state) => {
    releaseIdleWriters(state)
    const held = holdParked(state, peekAwaiting(state))
    return { ...reviewVerdictAsks(state), awaiting: held.gate, held, peeks: peekParked(state, held.gate), pending: takePending(state, false), reminder: finalGateReminder(state) }
  })
  // A check that failed after another task wrote in the tree, or while one still writes, is not this attempt's alone.
  const prepared = prepareParked(ctx, awaiting, payload, { peeks }).map((event) => excuseSharedTree(event, [...(held.changed.get(event.id) || []), ...(peeks.get(event.id)?.writing || [])]))
  // The second scan may count a new trailer; its message goes out with the gated ones. Only the counted ids leave the parked list.
  const gated = prepared.length
    ? withSession(ctx, payload, (state) => {
        const messages = prepared.map((event) => countParked(ctx, state, event))
        dropAwaiting(state, prepared.map((event) => event.id))
        // Com relatórios parados no Stop, o lembrete só vale depois de contá-los.
        reminder = finalGateReminder(state)
        return [takePending(state, false), ...messages]
      })
    : []
  // O que só informa não bloqueia: o modelo o recebe na próxima mensagem e o usuário, o resumo.
  const summary = withSession(ctx, payload, (state) => {
    for (const text of [...held.notes, ...given]) {
      queueNote(state, text)
      queueBrief(state, text)
    }
    return takeBriefs(state)
  })
  const acts = [pending, ...gated].filter(Boolean)
  const message = [...acts, ...asks, reminder].filter(Boolean).join('\n\n')
  if (!message && !summary) return
  // A review waiting for its verdict blocks even while a stop hook already continues Claude: the ask count, not stop_hook_active, bounds it.
  // O lembrete do final-gate também bloqueia: quem o limita é a regra de uma vez por conjunto de tarefas adiadas.
  const blocking = asks.length > 0 || Boolean(reminder) || (acts.length > 0 && payload.stop_hook_active !== true)
  const output = blocking ? { decision: 'block', reason: message, ...(summary && { systemMessage: summary }) } : { systemMessage: [message, summary].filter(Boolean).join('\n\n') }
  process.stdout.write(`${JSON.stringify(output)}\n`)
}

runHook('stop', main, (note, payload) => {
  if (String(payload.hook_event_name || 'Stop') === 'UserPromptSubmit') return { hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: note } }
  // Blocked once; when Claude is already continuing from a stop hook, only the user is told.
  return payload.stop_hook_active === true ? { systemMessage: note } : { decision: 'block', reason: note }
})
