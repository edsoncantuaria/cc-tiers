#!/usr/bin/env node
/**
 * PreToolUse hook for Agent calls. Refuses a cc-tiers delegation that passes a
 * model override, has no CC_TIERS_TASK header, or goes back below the tier the
 * counter already escalated to. With research on, it also refuses an implementer
 * or architect whose task has neither a researcher pass nor
 * CC_TIERS_RESEARCH: none - <reason> or direct - <reason> (direct only at low or
 * medium risk). Sets the effort the attempt runs at, and
 * delivers reports counted since the last hook.
 */

import { runHook } from './integrity.mjs'

async function main(payload) {
  const {
    checkDelegation,
    historyPath,
    loadHistory,
    openContext,
    preToolOutput,
    takePending,
    withSession,
  } = await import('./cc_tiers.mjs')
  if (!Object.keys(payload).length) return
  if (payload.tool_name != null && payload.tool_name !== '' && payload.tool_name !== 'Agent') return
  const ctx = openContext(payload)
  const history = ctx.routing.learn && ctx.projectDir ? loadHistory(historyPath(ctx.projectDir)) : null

  const { deny, context, input } = withSession(ctx, payload, (state) => {
    const checked = checkDelegation(state, payload.tool_input, ctx.routing, { history, projectDir: ctx.projectDir })
    const pending = takePending(state)
    return { deny: checked.deny, input: checked.input, context: [pending, checked.context].filter(Boolean).join('\n\n') }
  })

  if (!deny && !context && !input) return
  process.stdout.write(`${JSON.stringify(preToolOutput(deny, context, input))}\n`)
}

runHook('before_agent', main, (note, payload) => {
  const agent = String(payload.tool_input?.subagent_type || '').trim().toLowerCase()
  if (!agent.startsWith('cc-tiers:')) return { hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: note } }
  // A cc-tiers delegation the check could not judge is refused, not let through unchecked.
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: note } }
})
