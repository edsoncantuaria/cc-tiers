#!/usr/bin/env node
/**
 * SubagentStop hook. Counts the report of a cc-tiers agent that ran in the
 * background, using the agent id the PostToolUse launch recorded, including a
 * later stop of the same agent after SendMessage. The hand-back row in the main
 * transcript is the fallback: research it counts at once, any other verdict waits
 * for Stop unless this hook counts the report first (and drops the row), and a report
 * the row already counted only has its spend charged here. Foreground runs are
 * counted by PostToolUse instead. The message waits in the session state until
 * the next hook that can reach the orchestrator. A reviewer, checker or writer
 * that stops with no CC_TIERS_STATUS, background or foreground, is kept running
 * once to write its trailer, and that stop is not counted.
 */

import { runHook } from './integrity.mjs'

const HANDBACK_TRIES = 10
const HANDBACK_WAIT_MS = 200

async function main(payload) {
  // The agent stopped now, not when the report is counted after its gate: a SendMessage resume stamped meanwhile is newer than this stop.
  const stoppedAt = Date.now()
  const {
    agentEntry,
    agentHandbackReport,
    agentReport,
    agentTranscriptUsage,
    chargeAgentSpend,
    claimTwin,
    dropAwaitingAgent,
    matchRole,
    openContext,
    owesStatus,
    parseHeaders,
    peekFor,
    prepareReport,
    processAgentReport,
    queueMessage,
    REVIEW_ROLES,
    trailerRequest,
    withSession,
  } = await import('./cc_tiers.mjs')
  const agentId = String(payload.agent_id || '')
  if (!agentId) return
  const ctx = openContext(payload)
  const stopActive = payload.stop_hook_active === true
  // Only an agent cc-tiers launched in the background has a report to wait for; a foreground reviewer, checker or writer is only asked for its trailer.
  const background = withSession(ctx, payload, (state) => Boolean(agentEntry(state, agentId)))
  if (!background && !owesStatus(matchRole(payload.agent_type))) return
  // An agent delivers its report through the SubagentHandback tool, the text its hand-back row also carries,
  // so that one is read even when the last message has a reworded trailer. The hand-back can reach the file just after this stop.
  const last = String(payload.last_assistant_message || '')
  let text = agentHandbackReport(payload.agent_transcript_path)
  for (let tries = 0; !text && !parseHeaders(last).STATUS && tries < HANDBACK_TRIES; tries += 1) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, HANDBACK_WAIT_MS)
    text = agentHandbackReport(payload.agent_transcript_path)
  }
  text = text || last
  if (!background) {
    const reason = withSession(ctx, payload, (state) => trailerRequest(state, { agentId, role: matchRole(payload.agent_type), text, stopActive }))
    if (reason) askTrailer(reason)
    return
  }

  // Read the launch first, run the gate with no lock held, then count under the lock.
  const { launched, peek, twin } = withSession(ctx, payload, (state) => {
    const found = agentEntry(state, agentId)
    return { launched: found, peek: found ? peekFor(state, { prompt: found.prompt || '' }) : null, twin: found ? claimTwin(state, agentId, 'stop', text) : false }
  })
  if (!launched) return
  const role = launched.role || matchRole(payload.agent_type)
  // The main-transcript row already brought this report: it is not judged or counted again.
  const event = role && !twin ? prepareReport(ctx, { ...agentReport(agentId, { ...launched, role }, text), reportedAt: stoppedAt }, payload, { peek, agentTranscript: payload.agent_transcript_path }) : null

  // A blocking finding that holds up already counts a review that has no verdict line.
  const counted = REVIEW_ROLES.has(role) && ctx.routing.reviewEvidence && Boolean(event?.judged?.blocking.length)
  const reason = withSession(ctx, payload, (state) => {
    if (!event && !twin) {
      delete state.background[agentId]
      return ''
    }
    const { totals, cost } = agentTranscriptUsage(payload.agent_transcript_path, ctx.routing)
    const usage = { key: agentId, cumulative: true, totals, cost }
    const current = agentEntry(state, agentId)
    // Another SubagentStop, or the row, may have counted it while the gate ran.
    if (event && current && (current.stops || 0) === (launched.stops || 0)) {
      const request = trailerRequest(state, { agentId, role, text, stopActive, counted })
      if (request) return request
      const message = processAgentReport(ctx, state, event, usage)
      dropAwaitingAgent(state, agentId)
      if (message) queueMessage(state, message)
    } else if (twin || claimTwin(state, agentId, 'stop', text)) {
      chargeAgentSpend(ctx, state, launched, text, usage)
    }
    return ''
  })
  if (reason) askTrailer(reason)
}

function askTrailer(reason) {
  process.stdout.write(`${JSON.stringify({ decision: 'block', reason })}\n`)
}

// A failed hook only warns: blocking would keep the subagent running; the next hook that works tells the orchestrator.
runHook('subagent_stop', main, (note) => ({ systemMessage: note }), { effect: 'The background report was not counted and its gate did not run' })
