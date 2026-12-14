#!/usr/bin/env node
/** SessionStart hook: inject the effective cc-tiers routing summary. */

import {
  formatSessionContext,
  historyPath,
  hookOutput,
  loadHistory,
  openContext,
  openWork,
  projectAllowInEffect,
  parsePayload,
  readStdin,
  readTodayTotal,
  takePending,
  withSession,
} from './cc_tiers.mjs'
import { CONTEXT_CAP, deliverHandoff, handoffPath } from './handoff.mjs'
import { createMap, resolveMap } from './map.mjs'

function fallback(error) {
  return hookOutput(
    'SessionStart',
    'cc-tiers is enabled. The session summary could not be built ' +
      `(${error?.name || 'Error'}). Defaults still apply: max attempts per tier is 2, ` +
      'review policy is cheap, escalation is haiku then sonnet then opus.',
  )
}

function main() {
  const payload = parsePayload(readStdin())
  const ctx = openContext(payload)
  const { routing, ccCost: installed } = ctx
  const history = routing.learn && ctx.projectDir ? loadHistory(historyPath(ctx.projectDir)) : null
  const found = resolveMap(ctx.projectDir, { mapDir: routing.mapDir })
  const created = found || !routing.autoMap ? '' : createMap(ctx.projectDir, { mapDir: routing.mapDir })
  const map = found || created
  const { text, pending } = withSession(ctx, payload, (state, { budget }) => ({
    pending: takePending(state),
    text: formatSessionContext(routing, ctx.projectNote, {
      budget,
      history: routing.learn ? history : null,
      ccCost: { installed },
      spend: installed ? state.spend || {} : null,
      today: installed ? readTodayTotal(ctx.env) : null,
      cost: state.cost || {},
      openWork: openWork(state),
      projectAllow: projectAllowInEffect(ctx, state),
      map,
      mapCreated: Boolean(created),
      model: payload.model,
    }),
  }))
  const body = pending ? `${text}\n\n${pending}` : text
  const print = (handoff) => process.stdout.write(`${JSON.stringify(hookOutput('SessionStart', handoff ? `${body}\n\n${handoff}` : body))}\n`)
  deliverHandoff(handoffPath(ctx.dataDir, ctx.projectDir), payload.source, CONTEXT_CAP - body.length - '\n\n'.length, print)
}

try {
  main()
} catch (error) {
  process.stdout.write(`${JSON.stringify(fallback(error))}\n`)
  process.exit(0)
}
