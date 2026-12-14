import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tiers = await import(pathToFileURL(path.join(ROOT, 'hooks', 'cc_tiers.mjs')).href)
const DEFAULTS = JSON.parse(readFileSync(path.join(ROOT, 'config', 'routing.default.json'), 'utf8'))

const routingWith = (user = {}) => tiers.mergeRouting(DEFAULTS, null, { specify: 'off', verify: 'off', ...user })

const trailer = (role, status, extra = []) =>
  ['CC_TIERS_TASK: users-pagination', 'CC_TIERS_TIER: sonnet', `CC_TIERS_ROLE: ${role}`, ...extra, ...(status ? [`CC_TIERS_STATUS: ${status}`] : []), 'CC_TIERS_REASON: found'].join('\n')

function finding(fields = {}) {
  const base = { category: 'correctness', severity: 'blocking', evidence: 'trace', where: 'src/a.js:1', expected: 'closed', observed: 'stays open' }
  return ['CC_TIERS_FINDING_BEGIN', ...Object.entries({ ...base, ...fields }).map(([key, value]) => `${key}: ${value}`), 'CC_TIERS_FINDING_END'].join('\n')
}

const SPEC_PROMPT = 'Review it.\nCC_TIERS_SPEC_BEGIN\nCriteria:\n- the slot is freed\nCC_TIERS_SPEC_END'

const agentEvent = (id, role, text, prompt = '') =>
  tiers.normalizeEvent({
    session_id: 's',
    hook_event_name: 'PostToolUse',
    tool_name: 'Agent',
    tool_use_id: id,
    tool_input: { subagent_type: `cc-tiers:${role}`, prompt },
    tool_response: { status: 'completed', content: [{ type: 'text', text }] },
  })

/** prepareReport then applyEvent on a task already waiting for review, like the entrypoints do. */
async function reviewFlow(role, text, { prompt = '', routing = routingWith() } = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const state = tiers.emptyState('s')
    state.tasks = { 'users-pagination': { tier: 'sonnet', failures: [], carried: [] } }
    const prepared = tiers.prepareReport({ routing, projectDir: dir }, agentEvent('r', role, text, prompt))
    return { prepared, applied: tiers.applyEvent(state, prepared, routing) }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test('a review with no status and a blocking finding counts as a failure of the writer tier', async () => {
  for (const role of ['reviewer', 'checker']) {
    const { applied } = await reviewFlow(role, `${trailer(role, '')}\n${finding()}`)
    assert.equal(applied.meta.outcome, 'retry', role)
    assert.deepEqual(applied.state.tasks['users-pagination'].failures, [`sonnet/${role}: correctness @ src/a.js:1: closed / stays open`])
    assert.match(applied.message, /had no CC_TIERS_STATUS line but had blocking findings/)
  }
})

test('a review of a task with no writer attempt on record says so, charges no tier and asks no retry', () => {
  for (const role of ['reviewer', 'checker']) {
    for (const status of ['pass', 'fail']) {
      const state = tiers.emptyState('s')
      const prepared = agentEvent('r', role, `${trailer(role, status)}\n${finding()}`)
      const applied = tiers.applyEvent(state, prepared, routingWith())
      const label = `${role} ${status}`
      assert.equal(applied.meta.outcome, 'uncounted', label)
      assert.equal(applied.meta.tier, '', label)
      assert.match(applied.message, /no writer attempt was recorded for users-pagination/, label)
      assert.match(applied.message, /writer must record its attempt .*CC_TIERS_ATTEMPT/, label)
      assert.match(applied.message, /delegated implementer or worker is recorded through its Agent call, and your own attempt through a Bash heredoc/, label)
      assert.doesNotMatch(applied.message, /retry|Retry|passed .* review/, label)
      assert.deepEqual(state.tasks, {}, label)
    }
  }
})

test('a review of a task whose writer attempt is parked, counted or logged is charged to that writer', () => {
  const parked = tiers.emptyState('s')
  parked.awaiting = [{ id: 'row:1', role: 'orchestrator', text: trailer('orchestrator', 'pass') }]
  const counted = tiers.emptyState('s')
  counted.tasks = { 'users-pagination': { tier: 'sonnet', failures: [], carried: [] } }
  const logged = tiers.emptyState('s')
  logged.log = { 'users-pagination': { tiers: ['haiku'], attempts: 1, failures: 0, escalations: 0, reviews: [], effort: {}, status: 'done', finished: 'haiku' } }
  for (const [name, state] of Object.entries({ parked, counted, logged })) {
    const applied = tiers.applyEvent(state, agentEvent('r', 'reviewer', `${trailer('reviewer', 'pass')}`), routingWith())
    assert.notEqual(applied.meta.outcome, 'uncounted', name)
    assert.doesNotMatch(applied.message, /no writer attempt was recorded/, name)
  }
})

test('a review with no status and no blocking finding counts nothing and asks for the verdict', async () => {
  for (const text of [trailer('reviewer', ''), `${trailer('reviewer', '')}\n${finding({ severity: 'note' })}`]) {
    const { applied } = await reviewFlow('reviewer', text)
    assert.deepEqual(applied.state.tasks['users-pagination'].failures, [])
    assert.equal(applied.meta.outcome, 'uncounted')
    assert.match(applied.message, /cc-tiers did not count an attempt/)
    assert.match(applied.message, /SendMessage to the same agent/)
    assert.match(applied.message, /run the review again/)
  }
})

test('a no-status review whose blocking finding does not hold counts nothing', async () => {
  const low = await reviewFlow('reviewer', `${trailer('reviewer', '')}\n${finding({ severity: 'high', confidence: 'low', justification: 'unsure' })}`)
  assert.deepEqual(low.applied.state.tasks['users-pagination'].failures, [])
  assert.match(low.applied.message, /SendMessage to the same agent/)
  const coverage = finding({ evidence: 'coverage', criterion: 'something else', expected: '', observed: '' })
  const outside = await reviewFlow('reviewer', `${trailer('reviewer', '')}\n${coverage}`, { prompt: SPEC_PROMPT })
  assert.deepEqual(outside.applied.state.tasks['users-pagination'].failures, [])
  assert.match(outside.applied.message, /SendMessage to the same agent/)
  const inside = await reviewFlow('reviewer', `${trailer('reviewer', '')}\n${coverage.replace('something else', 'the slot is freed')}`, { prompt: SPEC_PROMPT })
  assert.equal(inside.applied.meta.outcome, 'retry')
})

test('review_evidence off: a no-status review counts nothing and asks for the verdict', async () => {
  const routing = routingWith({ review_evidence: 'off' })
  const { prepared, applied } = await reviewFlow('reviewer', `${trailer('reviewer', '')}\n${finding()}`, { routing })
  assert.equal(prepared.judged, undefined)
  assert.deepEqual(applied.state.tasks['users-pagination'].failures, [])
  assert.match(applied.message, /SendMessage to the same agent/)
})

test('a writer with no status keeps the old message', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const routing = routingWith()
    const prompt = 'CC_TIERS_TASK: users-pagination\nCC_TIERS_TIER: sonnet\nCC_TIERS_ROLE: implementer\nWork.'
    const prepared = tiers.prepareReport({ routing, projectDir: dir }, agentEvent('w', 'implementer', trailer('implementer', ''), prompt))
    const applied = tiers.applyEvent(tiers.emptyState('s'), prepared, routing)
    assert.match(applied.message, /finished without CC_TIERS_STATUS pass or fail\. cc-tiers did not count an attempt\.$/)
    assert.doesNotMatch(applied.message, /SendMessage/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a reviewer prompt that carries a status line never gives its report a verdict', async () => {
  const pasted = 'CC_TIERS_TASK: users-pagination\nCC_TIERS_TIER: sonnet\nCC_TIERS_ROLE: reviewer\nCC_TIERS_STATUS: pass\nRe-review the diff.'
  const silent = await reviewFlow('reviewer', trailer('reviewer', ''), { prompt: pasted })
  assert.equal(silent.applied.meta.outcome, 'uncounted')
  assert.match(silent.applied.message, /SendMessage to the same agent/)
  const blocking = await reviewFlow('reviewer', `${trailer('reviewer', '')}\n${finding()}`, { prompt: pasted })
  assert.equal(blocking.applied.meta.outcome, 'retry')
  assert.equal(blocking.applied.state.tasks['users-pagination'].failures.length, 1)
  const own = await reviewFlow('reviewer', trailer('reviewer', 'pass'), { prompt: pasted.replace('pass', 'fail') })
  assert.equal(own.applied.meta.outcome, 'pass', 'the report status wins')
})

const step = (state, routing, dir, id, role, text, prompt = '') => {
  const prepared = tiers.prepareReport({ routing, projectDir: dir }, agentEvent(id, role, text, prompt))
  return tiers.applyEvent(state, prepared, routing)
}

test('a review rejection sticks to its writer attempt: a later pass of the same attempt does not clear it', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const routing = routingWith({ review_policy: 'always' })
    const state = tiers.emptyState('s')
    state.tasks = { 'users-pagination': { tier: 'sonnet', failures: [], carried: [] } }
    const rejected = step(state, routing, dir, 'r1', 'reviewer', `${trailer('reviewer', 'fail')}\n${finding()}`)
    assert.equal(rejected.meta.outcome, 'retry')
    const slice = step(state, routing, dir, 'r2', 'reviewer', trailer('reviewer', 'pass'))
    assert.equal(slice.meta.outcome, 'retry')
    assert.match(slice.message, /another review of this writer attempt already rejected it/)
    assert.match(slice.message, /writer must retry/)
    assert.equal(state.tasks['users-pagination'].failures.length, 1)
    assert.doesNotMatch(slice.message, /cleared its attempt counter\./)
    tiers.logReport(state, rejected.meta)
    tiers.logReport(state, slice.meta)
    assert.equal(state.log['users-pagination'].failures, 1, 'the sticky pass is not a second failure')
    assert.notEqual(state.log['users-pagination'].status, 'done')

    // A new writer attempt that passes starts clean: its review pass clears as always.
    const writer = 'CC_TIERS_TASK: users-pagination\nCC_TIERS_TIER: sonnet\nCC_TIERS_ROLE: implementer\nWork.'
    const retry = step(state, routing, dir, 'w1', 'implementer', trailer('implementer', 'pass'), writer)
    assert.equal(retry.meta.outcome, 'review')
    assert.equal(state.tasks['users-pagination'].rejected, undefined)
    const passed = step(state, routing, dir, 'r3', 'reviewer', trailer('reviewer', 'pass'))
    assert.equal(passed.meta.outcome, 'pass')
    assert.equal(state.tasks['users-pagination'], undefined)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a rejection that escalated the task still sticks against a later pass of the same attempt', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const routing = routingWith({ max_attempts: 1 })
    const state = tiers.emptyState('s')
    state.tasks = { 'users-pagination': { tier: 'sonnet', failures: [], carried: [] } }
    const rejected = step(state, routing, dir, 'r1', 'reviewer', `${trailer('reviewer', 'fail')}\n${finding()}`)
    assert.equal(rejected.meta.outcome, 'escalate')
    const slice = step(state, routing, dir, 'r2', 'reviewer', trailer('reviewer', 'pass'))
    assert.equal(slice.meta.outcome, 'retry')
    assert.equal(state.tasks['users-pagination'].tier, 'opus')
    assert.match(slice.message, /already rejected it/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

const HANDBACK = (message) => ({ type: 'tool_use', name: 'SubagentHandback', input: { message } })
const HANDBACK_RESULT = JSON.stringify({
  type: 'user',
  message: { content: [{ type: 'tool_result', content: [{ type: 'text', text: '{"success":true,"message":"Report delivered to your caller."}' }] }] },
})
const assistantRow = (blocks, id, tokens = 40) => JSON.stringify({ type: 'assistant', message: { id, model: 'claude-sonnet-4-5', usage: { input_tokens: tokens }, content: blocks } })

function hookEnv(dir) {
  const env = {
    ...process.env,
    CLAUDE_PLUGIN_ROOT: ROOT,
    CLAUDE_PLUGIN_DATA: path.join(dir, 'data'),
    CLAUDE_PLUGIN_OPTION_MAX_ATTEMPTS: '2',
    CLAUDE_PLUGIN_OPTION_REVIEW_POLICY: 'cheap',
    CLAUDE_PLUGIN_OPTION_LEARN: 'off',
    CC_TIERS_CC_COST: '1',
    CC_TIERS_CC_COST_DATA: path.join(dir, 'cc-cost'),
    HOME: path.join(dir, 'home'),
  }
  delete env.CLAUDE_PROJECT_DIR
  return env
}

/** users-pagination already has a Sonnet writer attempt on record, so its reviews are charged to it. */
function recordWriter(dir) {
  const file = tiers.sessionPath(path.join(dir, 'data'), 'sess-1')
  const state = tiers.loadState(file, 'sess-1')
  state.log['users-pagination'] = { tiers: ['sonnet'], attempts: 1, failures: 0, escalations: 0, reviews: [], effort: {}, status: 'in review', finished: '' }
  tiers.saveState(file, state)
}

const run = (script, payload, env) => spawnSync(process.execPath, [path.join(ROOT, 'hooks', script)], { input: JSON.stringify(payload), encoding: 'utf8', env })

/** A background reviewer launched with `prompt`, whose verdict arrives only through SubagentHandback. */
function backgroundReview(dir, { prompt, handback, last = '', stopActive = false }) {
  const env = hookEnv(dir)
  recordWriter(dir)
  run(
    'after_agent.mjs',
    {
      session_id: 'sess-1',
      hook_event_name: 'PostToolUse',
      tool_name: 'Agent',
      tool_use_id: 'bg-1',
      tool_input: { subagent_type: 'cc-tiers:reviewer', prompt },
      tool_response: { status: 'async_launched', agentId: 'agent-r', prompt },
    },
    env,
  )
  const file = path.join(dir, 'agent-r.jsonl')
  writeFileSync(file, [assistantRow([HANDBACK(handback)], 'm-r'), HANDBACK_RESULT].join('\n'))
  const stop = run(
    'subagent_stop.mjs',
    { session_id: 'sess-1', hook_event_name: 'SubagentStop', agent_id: 'agent-r', agent_type: 'cc-tiers:reviewer', agent_transcript_path: file, last_assistant_message: last, stop_hook_active: stopActive },
    env,
  )
  assert.equal(stop.status, 0, stop.stderr)
  return { env, state: tiers.loadState(tiers.sessionPath(path.join(dir, 'data'), 'sess-1'), 'sess-1') }
}

const REVIEW_PROMPT = 'CC_TIERS_TASK: users-pagination\nCC_TIERS_TIER: sonnet\nCC_TIERS_ROLE: reviewer\nReview the diff.'

test('a reviewer resumed by SendMessage after a new attempt, passing at its SubagentStop, judges that attempt and the task finishes', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_REVIEW_POLICY: 'always' }
    const transcript = path.join(dir, 'main.jsonl')
    writeFileSync(transcript, '')
    recordWriter(dir)
    launchAgent(env, 'agent-v', 'reviewer', REVIEW_PROMPT)
    const rejected = stopAgent(dir, env, 'agent-v', 'reviewer', 'v1', { handback: `${finding()}\n${trailer('reviewer', 'fail')}` })
    assert.equal(rejected.tasks['users-pagination'].rejected, true)
    // The orchestrator closes a new attempt and asks the reviewer again; no hook runs between, so the stop scans both rows.
    const attemptText = 'CC_TIERS_TASK: users-pagination\nCC_TIERS_TIER: opus\nCC_TIERS_ROLE: orchestrator\nCC_TIERS_VERIFY: none - x\nCC_TIERS_STATUS: pass\nCC_TIERS_REASON: fixed the finding'
    const resume = JSON.stringify({ type: 'user', uuid: 'r-v', timestamp: new Date().toISOString(), message: { role: 'user', content: [] }, toolUseResult: { success: true, resumedAgentId: 'agent-v' } })
    const heredoc = { type: 'tool_use', name: 'Bash', input: { command: `cat <<'CC_TIERS_ATTEMPT'\n${attemptText}\nCC_TIERS_ATTEMPT` } }
    appendRows(transcript, assistantRow([heredoc], 'm-a2'), resume)
    const file = path.join(dir, 'v2.jsonl')
    writeFileSync(file, [assistantRow([HANDBACK(trailer('reviewer', 'pass'))], 'm-v2'), HANDBACK_RESULT].join('\n'))
    const stop = run('subagent_stop.mjs', { ...stopPayload('agent-v', file), agent_type: 'cc-tiers:reviewer', transcript_path: transcript }, env)
    assert.equal(stop.status, 0, stop.stderr)
    const reviewed = sessionState(dir)
    assert.equal(reviewed.tasks['users-pagination'].rejected, undefined, 'the pass judged the new attempt, so the old rejection no longer sticks')
    assert.equal(reviewed.tasks['users-pagination'].failures.length, 1, 'no second failure')
    assert.doesNotMatch(reviewed.pending.join('\n'), /already rejected/)
    assert.equal(reviewed.awaiting.length, 1, 'the new attempt waits for its gate at Stop')
    endTurn(env, transcript)
    const finished = sessionState(dir)
    assert.equal(finished.tasks['users-pagination'], undefined)
    assert.equal(finished.log['users-pagination'].status, 'done')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a session resumed with the earlier process dead stops its background agents, and a compacted one keeps them', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = hookEnv(dir)
    const transcript = path.join(dir, 'main.jsonl')
    writeFileSync(transcript, '')
    recordWriter(dir)
    launchAgent(env, 'agent-v', 'reviewer', REVIEW_PROMPT)
    const parked = [{ id: 'row:p1', role: 'orchestrator', parkedAt: Date.now(), text: 'CC_TIERS_TASK: csv-export\nCC_TIERS_STATUS: pass' }]
    const held = () => tiers.holdParked(sessionState(dir), parked).gate.length === 0
    const start = (source) => {
      const proc = run('session_start.mjs', { session_id: 'sess-1', hook_event_name: 'SessionStart', source, transcript_path: transcript }, env)
      assert.equal(proc.status, 0, proc.stderr)
    }
    assert.equal(held(), true, 'the launched reviewer runs')
    start('compact')
    assert.equal(held(), true, 'compaction keeps the process and its agents')
    start('resume')
    assert.equal(held(), false, 'the reviewer died with the earlier process')
    assert.equal(sessionState(dir).tasks['users-pagination'], undefined, 'nothing was counted for it')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a background reviewer rejection delivered through SubagentHandback is counted', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const handback = `Review done.\n${finding()}\n${trailer('reviewer', 'fail')}`
    const { env, state } = backgroundReview(dir, { prompt: REVIEW_PROMPT, handback, last: 'I handed the review back.' })
    assert.deepEqual(state.tasks['users-pagination'].failures, ['sonnet/reviewer: correctness @ src/a.js:1: closed / stays open'])
    const end = run('stop.mjs', { session_id: 'sess-1', hook_event_name: 'Stop', stop_hook_active: false }, env)
    assert.doesNotMatch(end.stdout, /without CC_TIERS_STATUS/)
    assert.match(end.stdout, /correctness @ src\/a\.js:1/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a background reviewer that quotes a spec marker in a finding is still counted', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const quoted = finding({ observed: 'the prompt opens' })
    const handback = `${quoted.replace('CC_TIERS_FINDING_END', 'CC_TIERS_SPEC_BEGIN\nCC_TIERS_FINDING_END')}\n${trailer('reviewer', 'fail')}`
    const { state } = backgroundReview(dir, { prompt: REVIEW_PROMPT, handback })
    assert.equal(state.tasks['users-pagination'].failures.length, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a background reviewer with no status counts a blocking finding, and asks for the verdict without one', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const { state } = backgroundReview(dir, { prompt: REVIEW_PROMPT, handback: `${finding()}\n${trailer('reviewer', '')}` })
    assert.equal(state.tasks['users-pagination'].failures.length, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
  const other = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const { env } = backgroundReview(other, { prompt: REVIEW_PROMPT, handback: trailer('reviewer', ''), stopActive: true })
    const end = run('stop.mjs', { session_id: 'sess-1', hook_event_name: 'Stop', stop_hook_active: false }, env)
    assert.match(end.stdout, /SendMessage to the same agent/)
  } finally {
    await rm(other, { recursive: true, force: true })
  }
})

const stopPayload = (agentId, file, last = '', stopActive = false) => ({
  session_id: 'sess-1',
  hook_event_name: 'SubagentStop',
  agent_id: agentId,
  agent_type: 'cc-tiers:reviewer',
  agent_transcript_path: file,
  last_assistant_message: last,
  stop_hook_active: stopActive,
})

/** One SubagentStop whose verdict arrives through SubagentHandback, like a resumed background reviewer. */
function stopWithHandback(dir, env, agentId, name, handback, stopActive = false) {
  const file = path.join(dir, `${name}.jsonl`)
  writeFileSync(file, [assistantRow([HANDBACK(handback)], `m-${name}`), HANDBACK_RESULT].join('\n'))
  const stop = run('subagent_stop.mjs', stopPayload(agentId, file, '', stopActive), env)
  assert.equal(stop.status, 0, stop.stderr)
  return tiers.loadState(tiers.sessionPath(path.join(dir, 'data'), 'sess-1'), 'sess-1')
}

test('a foreground reviewer that ended with no status is counted when its follow-up verdict arrives', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = hookEnv(dir)
    recordWriter(dir)
    const launched = run(
      'after_agent.mjs',
      {
        session_id: 'sess-1',
        hook_event_name: 'PostToolUse',
        tool_name: 'Agent',
        tool_use_id: 'fg-1',
        tool_input: { subagent_type: 'cc-tiers:reviewer', prompt: REVIEW_PROMPT },
        tool_response: { status: 'completed', agentId: 'agent-f', content: [{ type: 'text', text: trailer('reviewer', '') }] },
      },
      env,
    )
    assert.equal(launched.status, 0, launched.stderr)
    assert.match(launched.stdout, /SendMessage to the same agent/)
    const waiting = tiers.loadState(tiers.sessionPath(path.join(dir, 'data'), 'sess-1'), 'sess-1')
    assert.equal(waiting.background['agent-f'].role, 'reviewer')
    assert.equal(waiting.background['agent-f'].prompt, REVIEW_PROMPT)
    assert.equal(waiting.tasks['users-pagination'], undefined, 'no attempt counted yet')

    const state = stopWithHandback(dir, env, 'agent-f', 'follow-up', `${finding()}\n${trailer('reviewer', 'fail')}`)
    assert.deepEqual(state.tasks['users-pagination'].failures, ['sonnet/reviewer: correctness @ src/a.js:1: closed / stays open'])
    assert.equal(state.background['agent-f'], undefined, 'a counted verdict closes the registration')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a background reviewer asked again for its verdict is counted once it answers, and a silent answer asks again', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const { env, state: first } = backgroundReview(dir, { prompt: REVIEW_PROMPT, handback: trailer('reviewer', ''), stopActive: true })
    assert.equal(first.tasks['users-pagination'], undefined)
    assert.equal(first.background['agent-r'].stops, 1, 'the silent stop keeps the agent registered')
    const again = stopWithHandback(dir, env, 'agent-r', 'second', trailer('reviewer', ''), true)
    assert.equal(again.tasks['users-pagination'], undefined, 'a second silent stop counts nothing')
    assert.equal(again.background['agent-r'].stops, 2)
    assert.equal(again.pending.filter((note) => /SendMessage to the same agent/.test(note)).length, 2, 'and it asks again')
    assert.deepEqual(Object.keys(again.background), ['agent-r'])

    const counted = stopWithHandback(dir, env, 'agent-r', 'third', `${finding()}\n${trailer('reviewer', 'fail')}`)
    assert.equal(counted.tasks['users-pagination'].failures.length, 1)
    assert.equal(counted.tasks['users-pagination'].tier, 'sonnet')
    assert.equal(counted.background['agent-r'], undefined)
    assert.ok(counted.seen.includes('agent:agent-r:2'), 'each stop of the agent has its own report id')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the registry of agents waiting for a verdict stays bounded', () => {
  const routing = routingWith()
  const state = tiers.emptyState('s')
  for (let index = 0; index < 80; index += 1) {
    const event = { ...agentEvent(`t${index}`, 'reviewer', trailer('reviewer', ''), REVIEW_PROMPT), agent_id: `agent-${index}` }
    tiers.applyEvent(state, event, routing)
  }
  const names = Object.keys(state.background)
  assert.equal(names.length, 50)
  assert.equal(names.at(-1), 'agent-79')
  assert.equal(names[0], 'agent-30')
})

test('the prompts state the no-status and large-diff rules, and the review agents have no turn limit', () => {
  for (const file of ['agents/orchestrator.md', 'agents/dispatcher.md', 'skills/tiers/SKILL.md']) {
    const text = readFileSync(path.join(ROOT, file), 'utf8')
    assert.match(text, /no `CC_TIERS_STATUS` line is never a pass/, file)
    assert.match(text, /`SendMessage` to its agent/, file)
    assert.match(text, /an answer with no status asks again/, file)
    assert.match(text, /Reviews of one task share its slug, and one rejection fails the writer's attempt/, file)
    assert.match(text, /more than 15 files/, file)
    assert.match(text, /one `cc-tiers:reviewer` per group of related files, plus one integration review over the whole diff, each with the spec block/, file)
  }
  assert.doesNotMatch(readFileSync(path.join(ROOT, 'agents/reviewer.md'), 'utf8'), /^maxTurns:/m)
  assert.doesNotMatch(readFileSync(path.join(ROOT, 'agents/checker.md'), 'utf8'), /^maxTurns:/m)
})

const workspace = await import(pathToFileURL(path.join(ROOT, 'hooks', 'workspace.mjs')).href)

test('a review of a diff over 15 changed files is told to slice, once per delegation and never for a writer', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    spawnSync('git', ['init', '-q'], { cwd: dir })
    const routing = routingWith()
    const state = tiers.emptyState('s')
    state.snapshots = { 'users-pagination': workspace.workspaceSnapshot(dir) }
    for (let index = 0; index < 15; index += 1) writeFileSync(path.join(dir, `f${index}.js`), 'x\n')
    const header = 'CC_TIERS_TASK: users-pagination\nCC_TIERS_TIER: sonnet\nCC_TIERS_ROLE: reviewer\n'
    const delegate = (role, body) => tiers.checkDelegation(state, { subagent_type: `cc-tiers:${role}`, prompt: `${header.replace('reviewer', role)}${body}` }, routing, { projectDir: dir })
    assert.equal(delegate('reviewer', 'Review the diff.').context, '', '15 files is not large')
    writeFileSync(path.join(dir, 'f15.js'), 'x\n')
    const large = delegate('reviewer', 'Review the diff.')
    assert.match(large.context, /changed 16 files/)
    assert.match(large.context, /one cc-tiers:reviewer per group of related files, plus one integration review over the whole diff, each with the CC_TIERS_SPEC block/)
    assert.equal(delegate('reviewer', 'Review the diff.').context, large.context, 'each review delegation gets it once')
    assert.match(delegate('checker', 'Check it.').context, /diff is large/)
    assert.doesNotMatch(delegate('implementer', 'Fix it.').context, /diff is large/)
    state.snapshots = {}
    assert.equal(delegate('reviewer', 'Review the diff.').context, '', 'no stored snapshot, no note')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('rejections of one writer attempt count once: further slices add findings, they never escalate or stop the task', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const routing = routingWith({ max_attempts: 2 })
    const state = tiers.emptyState('s')
    state.tasks = { 'users-pagination': { tier: 'sonnet', failures: [], carried: [] } }
    const first = step(state, routing, dir, 'r1', 'reviewer', `${trailer('reviewer', 'fail')}\n${finding()}`)
    assert.equal(first.meta.outcome, 'retry')
    for (const id of ['r2', 'r3', 'r4']) {
      const again = step(state, routing, dir, id, 'reviewer', `${trailer('reviewer', 'fail')}\n${finding({ where: `src/${id}.js:1` })}`)
      assert.equal(again.meta.outcome, 'retry', id)
      assert.equal(again.meta.stillRejected, true, id)
      assert.match(again.message, /another review of this writer attempt already rejected it, so this rejection is not counted again/)
      assert.match(again.message, new RegExp(`src/${id}\\.js:1`), 'its findings reach the retry notes')
      tiers.logReport(state, again.meta)
    }
    // A slice with no status line but a blocking finding is the same: one attempt, one failure.
    const silent = step(state, routing, dir, 'r5', 'reviewer', `${trailer('reviewer', '')}\n${finding()}`)
    assert.equal(silent.meta.stillRejected, true)
    assert.doesNotMatch(silent.message, /so it counts as a failure/)
    assert.equal(state.tasks['users-pagination'].tier, 'sonnet', 'no escalation from one attempt')
    assert.equal(state.tasks['users-pagination'].failures.length, 1)
    // The next writer attempt can fail on its own: that is the second failure, and it escalates.
    const writer = 'CC_TIERS_TASK: users-pagination\nCC_TIERS_TIER: sonnet\nCC_TIERS_ROLE: implementer\nWork.'
    step(state, routing, dir, 'w1', 'implementer', trailer('implementer', 'pass'), writer)
    const second = step(state, routing, dir, 'r6', 'reviewer', `${trailer('reviewer', 'fail')}\n${finding()}`)
    assert.equal(second.meta.outcome, 'escalate')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a reviewer waiting for its verdict does not keep a writer slot at Stop', () => {
  const state = tiers.emptyState('s')
  state.active = { 'users-pagination': { role: 'implementer', files: ['src/a.js'], at: Date.now() } }
  state.background = { a1: { role: 'reviewer', prompt: 'CC_TIERS_TASK: users-pagination\nReview it.', at: Date.now() } }
  tiers.releaseIdleWriters(state)
  assert.equal(state.active['users-pagination'], undefined)
  state.active = { 'users-pagination': { role: 'implementer', files: ['src/a.js'], at: Date.now() } }
  state.background = { a2: { role: 'implementer', prompt: 'CC_TIERS_TASK: users-pagination\nWork.', at: Date.now() } }
  tiers.releaseIdleWriters(state)
  assert.ok(state.active['users-pagination'], 'a background writer still holds its slot')
})

test('a task stopped at the Opus ceiling stays stopped when other reviews of that attempt arrive', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const routing = routingWith({ max_attempts: 1 })
    const state = tiers.emptyState('s')
    state.tasks = { 'users-pagination': { tier: 'opus', failures: [], carried: [] } }
    const first = step(state, routing, dir, 'r1', 'reviewer', `${trailer('reviewer', 'fail')}\n${finding()}`)
    assert.equal(first.meta.outcome, 'stop')
    tiers.logReport(state, first.meta)
    for (const [id, status] of [['r2', 'pass'], ['r3', 'fail']]) {
      const later = step(state, routing, dir, id, 'reviewer', `${trailer('reviewer', status)}\n${status === 'fail' ? finding({ where: 'src/b.js:2' }) : ''}`)
      assert.equal(later.meta.outcome, 'stop', id)
      assert.equal(later.meta.stillRejected, true, id)
      assert.match(later.message, /the task stopped at opus.*It stays stopped: report it to the user/s, id)
      assert.doesNotMatch(later.message, /retry/i, id)
      tiers.logReport(state, later.meta)
      assert.equal(state.log['users-pagination'].status, 'stopped', id)
    }
    assert.equal(state.log['users-pagination'].failures, 1, 'one attempt, one failure')
    assert.equal(state.events.filter((event) => event.type === 'task.stopped').length <= 1, true, 'the stop is not reported twice')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

const sessionState = (dir) => tiers.loadState(tiers.sessionPath(path.join(dir, 'data'), 'sess-1'), 'sess-1')

const WRITER_PROMPT = 'CC_TIERS_TASK: users-pagination\nCC_TIERS_TIER: sonnet\nCC_TIERS_ROLE: implementer\nCC_TIERS_RESEARCH: none - local change\nAdd pagination.'
const RESEARCH_PROMPT = 'CC_TIERS_TASK: users-pagination\nCC_TIERS_ROLE: researcher\nResearch the export.'

/** An Agent call that ran in the background: cc-tiers registers its agent id. */
function launchAgent(env, agentId, role, prompt) {
  const launched = run(
    'after_agent.mjs',
    {
      session_id: 'sess-1',
      hook_event_name: 'PostToolUse',
      tool_name: 'Agent',
      tool_use_id: `bg-${agentId}`,
      tool_input: { subagent_type: `cc-tiers:${role}`, prompt },
      tool_response: { status: 'async_launched', agentId, prompt },
    },
    env,
  )
  assert.equal(launched.status, 0, launched.stderr)
}

/** One SubagentStop of a background agent: `handback` is what its transcript delivers through SubagentHandback, `last` its last message. */
function stopAgent(dir, env, agentId, role, name, { handback, last = '', cwd, stopActive = false, transcript } = {}) {
  const file = path.join(dir, `${name}.jsonl`)
  writeFileSync(file, handback === undefined ? '' : [assistantRow([HANDBACK(handback)], `m-${name}`), HANDBACK_RESULT].join('\n'))
  const stop = run('subagent_stop.mjs', { ...stopPayload(agentId, file, last, stopActive), agent_type: `cc-tiers:${role}`, cwd, transcript_path: transcript }, env)
  assert.equal(stop.status, 0, stop.stderr)
  return sessionState(dir)
}

/** The row the main transcript gets when a background agent hands its report back (shape taken from a real session). */
const handbackRow = (agentId, text, uuid, origin = {}) =>
  JSON.stringify({
    type: 'user',
    isMeta: true,
    isSidechain: false,
    uuid,
    origin: { kind: 'peer', from: agentId, senderTaskId: agentId, name: 'cc-tiers:implementer', handback: true, handbackReportText: text, ...origin },
    message: { role: 'user', content: [{ type: 'text', text: `${agentId} handed back its report` }] },
  })

/** A hook that scans the main transcript and counts no gate: UserPromptSubmit. */
function scanMain(env, transcript, cwd) {
  const proc = run('stop.mjs', { session_id: 'sess-1', hook_event_name: 'UserPromptSubmit', prompt: 'go on', transcript_path: transcript, cwd }, env)
  assert.equal(proc.status, 0, proc.stderr)
  return proc
}

const appendRows = (file, ...rows) => appendFileSync(file, `${rows.join('\n')}\n`)

let resumes = 0
/** The result row of a SendMessage that resumed the agent: the main transcript is the only evidence of a resume the hooks have. */
function resumeAgent(transcript, agentId) {
  appendRows(transcript, JSON.stringify({ type: 'user', uuid: `resume-${(resumes += 1)}`, timestamp: new Date().toISOString(), message: { role: 'user', content: [] }, toolUseResult: { success: true, resumedAgentId: agentId } }))
}

test('a foreground writer resumed for a short fix has its new report counted', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off', CLAUDE_PLUGIN_OPTION_REVIEW_POLICY: 'always' }
    const transcript = path.join(dir, 'main.jsonl')
    writeFileSync(transcript, '')
    const foreground = (agentId, role, prompt, text) =>
      run('after_agent.mjs', { session_id: 'sess-1', hook_event_name: 'PostToolUse', tool_name: 'Agent', tool_use_id: `fg-${agentId}`, tool_input: { subagent_type: `cc-tiers:${role}`, prompt }, tool_response: { status: 'completed', agentId, content: [{ type: 'text', text }] } }, env)
    assert.equal(foreground('agent-w', 'implementer', WRITER_PROMPT, trailer('implementer', 'pass')).status, 0)
    assert.equal(foreground('agent-v', 'reviewer', REVIEW_PROMPT, `${finding()}\n${trailer('reviewer', 'fail')}`).status, 0)
    const rejected = sessionState(dir)
    assert.equal(rejected.tasks['users-pagination'].failures.length, 1)
    assert.equal(rejected.log['users-pagination'].attempts, 1)
    // A parada do mesmo relatório, sem retomada, não é outra tentativa.
    const repeated = stopAgent(dir, env, 'agent-w', 'implementer', 'w1', { handback: trailer('implementer', 'pass'), transcript })
    assert.equal(repeated.log['users-pagination'].attempts, 1)
    assert.equal(repeated.tasks['users-pagination'].failures.length, 1)

    resumeAgent(transcript, 'agent-w')
    const fixed = stopAgent(dir, env, 'agent-w', 'implementer', 'w2', { handback: trailer('implementer', 'pass'), transcript })
    assert.equal(fixed.log['users-pagination'].attempts, 2, 'the resumed report is a new attempt')
    assert.equal(fixed.log['users-pagination'].status, 'in review')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('an agent of any role that stops with no status stays registered, so its next stop after SendMessage is its report', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    launchAgent(env, 'agent-w', 'implementer', WRITER_PROMPT)
    // The agent hit its turn limit: its last message is prose and its transcript has no hand-back.
    const silent = stopAgent(dir, env, 'agent-w', 'implementer', 'w1', { last: 'I ran out of turns before I could report.', stopActive: true })
    assert.equal(silent.background['agent-w'].stops, 1)
    assert.equal(silent.background['agent-w'].role, 'implementer')
    assert.equal(silent.background['agent-w'].prompt, WRITER_PROMPT)
    assert.equal(silent.tasks['users-pagination'], undefined, 'no attempt counted yet')
    // Resumed with SendMessage, it delivers a real report.
    const counted = stopAgent(dir, env, 'agent-w', 'implementer', 'w2', { handback: trailer('implementer', 'fail') })
    assert.equal(counted.tasks['users-pagination'].failures.length, 1)
    assert.equal(counted.background['agent-w'], undefined)
    assert.ok(counted.seen.includes('agent:agent-w:1'))

    launchAgent(env, 'agent-r', 'researcher', RESEARCH_PROMPT)
    const waiting = stopAgent(dir, env, 'agent-r', 'researcher', 'r1', { handback: trailer('researcher', '') })
    assert.equal(waiting.background['agent-r'].stops, 1)
    assert.deepEqual(waiting.researched, {})
    const researched = stopAgent(dir, env, 'agent-r', 'researcher', 'r2', { handback: trailer('researcher', 'pass') })
    assert.deepEqual(researched.researched, { 'users-pagination': true })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a writer resumed after its report was counted counts its next report as a new attempt', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    const transcript = path.join(dir, 'main.jsonl')
    writeFileSync(transcript, '')
    launchAgent(env, 'agent-w', 'implementer', WRITER_PROMPT)
    const first = stopAgent(dir, env, 'agent-w', 'implementer', 'w1', { handback: trailer('implementer', 'fail'), transcript })
    assert.equal(first.tasks['users-pagination'].failures.length, 1)
    assert.equal(first.background['agent-w'], undefined)
    // The same agent is asked to retry with SendMessage and reports the same way: that is the second attempt.
    resumeAgent(transcript, 'agent-w')
    const second = stopAgent(dir, env, 'agent-w', 'implementer', 'w2', { handback: trailer('implementer', 'fail'), transcript })
    assert.equal(second.tasks['users-pagination'].tier, 'opus', 'two failures on Sonnet escalate')
    assert.equal(second.log['users-pagination'].attempts, 2)
    assert.ok(second.seen.includes('agent:agent-w:1'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a writer retried by SendMessage after a review rejected it is a new attempt, not the rejected one', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off', CLAUDE_PLUGIN_OPTION_REVIEW_POLICY: 'always' }
    const transcript = path.join(dir, 'main.jsonl')
    writeFileSync(transcript, '')
    launchAgent(env, 'agent-w', 'implementer', WRITER_PROMPT)
    const passed = stopAgent(dir, env, 'agent-w', 'implementer', 'w1', { handback: trailer('implementer', 'pass'), transcript })
    assert.equal(passed.log['users-pagination'].status, 'in review')
    launchAgent(env, 'agent-v', 'reviewer', REVIEW_PROMPT)
    const rejected = stopAgent(dir, env, 'agent-v', 'reviewer', 'v1', { handback: `${finding()}\n${trailer('reviewer', 'fail')}` })
    assert.equal(rejected.tasks['users-pagination'].rejected, true)
    assert.equal(rejected.tasks['users-pagination'].failures.length, 1)
    resumeAgent(transcript, 'agent-w')
    const retried = stopAgent(dir, env, 'agent-w', 'implementer', 'w2', { handback: trailer('implementer', 'pass'), transcript })
    assert.equal(retried.tasks['users-pagination'].rejected, undefined, 'the retry is judged on its own')
    assert.equal(retried.log['users-pagination'].attempts, 2, 'the writer and its retry')
    assert.match(retried.pending.at(-1), /passed on sonnet/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the note of a counted review rejection names both ways out, and a writer failure only the retry', async () => {
  const rejected = (await reviewFlow('reviewer', `${finding()}\n${trailer('reviewer', 'fail')}`)).applied.message
  assert.match(rejected, /Retry on sonnet \(cc-tiers:implementer\)[^.]*\. Include the failure notes in the next prompt\./)
  assert.match(rejected, /when a delegated writer agent wrote the attempt and the blocking findings are a few lines in files it already touched, resume that writer with SendMessage \(the findings in a fenced block, the CC_TIERS_TASK line and the verify commands\), then the same reviewer with the previous findings/)
  assert.match(rejected, /A redesign, a new file, a security finding, an attempt the session wrote itself or an agent that cannot be resumed takes the retry above/)
  const failed = (await reviewFlow('implementer', trailer('implementer', 'fail'))).applied.message
  assert.match(failed, /Retry on sonnet/)
  assert.doesNotMatch(failed, /SendMessage/)
})

test('a short fix resumes the same writer and the same reviewer: one failure is recorded and the task ends done', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off', CLAUDE_PLUGIN_OPTION_REVIEW_POLICY: 'always' }
    const transcript = path.join(dir, 'main.jsonl')
    writeFileSync(transcript, '')
    launchAgent(env, 'agent-w', 'implementer', WRITER_PROMPT)
    stopAgent(dir, env, 'agent-w', 'implementer', 'w1', { handback: trailer('implementer', 'pass'), transcript })
    launchAgent(env, 'agent-v', 'reviewer', REVIEW_PROMPT)
    const rejected = stopAgent(dir, env, 'agent-v', 'reviewer', 'v1', { handback: `${finding()}\n${trailer('reviewer', 'fail')}`, transcript })
    assert.equal(rejected.tasks['users-pagination'].failures.length, 1)
    assert.equal(rejected.log['users-pagination'].status, 'open')

    resumeAgent(transcript, 'agent-w')
    const fixed = stopAgent(dir, env, 'agent-w', 'implementer', 'w2', { handback: trailer('implementer', 'pass'), transcript })
    assert.equal(fixed.log['users-pagination'].status, 'in review', 'the retry waits for its review')

    resumeAgent(transcript, 'agent-v')
    const approved = stopAgent(dir, env, 'agent-v', 'reviewer', 'v2', { handback: trailer('reviewer', 'pass'), transcript })
    const entry = approved.log['users-pagination']
    assert.equal(entry.status, 'done')
    assert.equal(entry.failures, 1, 'the rejection stays counted')
    assert.equal(entry.attempts, 2, 'the writer and its resumed retry')
    assert.deepEqual(entry.reviews, ['reviewer', 'reviewer'], 'the same reviewer, twice')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

const RUN_TOKENS = [40, 25, 10]

/** Um agente de fundo cujo transcript cresce a cada rodada; cada rodada é vista pela parada do agente, pela linha de hand-back ou pelas duas, na ordem dada. */
function resumableAgent(dir, env, role, prompt) {
  const main = path.join(dir, 'main.jsonl')
  const agentFile = path.join(dir, 'agent-x.jsonl')
  const rows = []
  writeFileSync(main, '')
  launchAgent(env, 'agent-x', role, prompt)
  return (index, order, { file = agentFile } = {}) => {
    const text = trailer(role, role === 'researcher' ? 'pass' : 'fail', [`run ${index}`])
    rows.push(assistantRow([HANDBACK(text)], `m-${index}`, RUN_TOKENS[index]), HANDBACK_RESULT)
    writeFileSync(agentFile, rows.join('\n'))
    if (index) resumeAgent(main, 'agent-x')
    for (const path of order) {
      if (path === 'row') {
        appendRows(main, handbackRow('agent-x', text, `u-${index}`, { name: `cc-tiers:${role}` }))
        scanMain(env, main)
      } else {
        const stop = run('subagent_stop.mjs', { ...stopPayload('agent-x', file, text), agent_type: `cc-tiers:${role}`, transcript_path: main }, env)
        assert.equal(stop.status, 0, stop.stderr)
      }
    }
    return sessionState(dir)
  }
}

const sonnetSpent = (state) => state.spend['users-pagination'].sonnet

test('a resumed agent is charged what its transcript grew since its last charge, whichever path sees each run first', async () => {
  for (const [role, prompt] of [['implementer', WRITER_PROMPT], ['researcher', RESEARCH_PROMPT]]) {
    for (const first of [['stop', 'row'], ['row', 'stop']]) {
      for (const second of [['stop', 'row'], ['row', 'stop']]) {
        const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
        try {
          const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
          const see = resumableAgent(dir, env, role, prompt)
          const label = `${role}: run 1 ${first.join(' then ')}, run 2 ${second.join(' then ')}`
          const one = see(0, first)
          assert.equal(sonnetSpent(one), 40, label)
          const two = see(1, second)
          assert.equal(sonnetSpent(two), 65, label)
          assert.ok(Math.abs(two.cost['users-pagination'].sonnet / one.cost['users-pagination'].sonnet - 65 / 40) < 1e-9, `${label}: the cost grows the same way`)
        } finally {
          await rm(dir, { recursive: true, force: true })
        }
      }
    }
  }
})

test('an agent resumed twice is charged each run once, and the same stop seen twice adds nothing', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    const see = resumableAgent(dir, env, 'implementer', WRITER_PROMPT)
    assert.equal(sonnetSpent(see(0, ['stop'])), 40)
    assert.equal(sonnetSpent(see(1, ['row', 'stop'])), 65)
    assert.equal(sonnetSpent(see(2, ['stop', 'row'])), 75)
    assert.equal(sonnetSpent(see(2, ['stop'])), 75, 'the third run again, with the same transcript')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('an agent already charged with no baseline (state from before it existed, or evicted) is not charged its whole history again', async () => {
  for (const [name, forget] of [['no baselines at all', (state) => delete state.charged], ['one baseline evicted', (state) => delete state.charged['agent-x']]]) {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
    try {
      const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
      const see = resumableAgent(dir, env, 'implementer', WRITER_PROMPT)
      assert.equal(sonnetSpent(see(0, ['stop'])), 40, name)
      const file = tiers.sessionPath(path.join(dir, 'data'), 'sess-1')
      const state = tiers.loadState(file, 'sess-1')
      forget(state)
      tiers.saveState(file, state)
      assert.equal(sonnetSpent(see(1, ['stop'])), 40, `${name}: the stop that finds no baseline only stores it`)
      assert.equal(sonnetSpent(see(2, ['stop'])), 50, `${name}: the next run is charged what it added`)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
})

test('a stop whose agent transcript cannot be read charges nothing and leaves the baseline alone', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    const see = resumableAgent(dir, env, 'implementer', WRITER_PROMPT)
    assert.equal(sonnetSpent(see(0, ['stop'])), 40)
    assert.equal(sonnetSpent(see(1, ['stop'], { file: path.join(dir, 'missing.jsonl') })), 40, 'nothing to read, nothing charged')
    assert.equal(sonnetSpent(see(2, ['stop'])), 75, 'the third stop is charged what grew since the last real reading')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

/** The Stop hook: judges and gates what is parked, then asks the orchestrator to continue. */
function endTurn(env, transcript, cwd) {
  const proc = run('stop.mjs', { session_id: 'sess-1', hook_event_name: 'Stop', transcript_path: transcript, cwd, stop_hook_active: false }, env)
  assert.equal(proc.status, 0, proc.stderr)
  return proc
}

/** A project whose allowed check appends to `out` on each run, so a test can count the gate runs; `text` is a writer pass that declares it. */
function gateProject(dir) {
  const project = path.join(dir, 'project')
  mkdirSync(project)
  writeFileSync(path.join(project, 'probe.mjs'), "import { appendFileSync } from 'node:fs'\nappendFileSync(process.argv[2], 'ran')\n")
  const out = path.join(dir, 'probe-out')
  const env = { ...hookEnv(dir), CLAUDE_PROJECT_DIR: project, CLAUDE_PLUGIN_OPTION_VERIFY_ALLOW: 'node probe.mjs' }
  return { project, out, env, text: trailer('implementer', 'pass', ['CC_TIERS_REVIEW: skip', `CC_TIERS_VERIFY: node probe.mjs ${out}`]) }
}

/** A project whose check fails, and an isolated writer's worktree (named in its meta file next to the session transcript) where it passes. */
function isolatedProject(dir, agentId) {
  const project = path.join(dir, 'project')
  const worktree = path.join(project, '.claude', 'worktrees', agentId)
  mkdirSync(worktree, { recursive: true })
  writeFileSync(path.join(project, 'check.mjs'), 'process.exit(1)\n')
  writeFileSync(path.join(worktree, 'check.mjs'), 'process.exit(0)\n')
  const transcript = path.join(dir, 'sess-1.jsonl')
  writeFileSync(transcript, '')
  mkdirSync(path.join(dir, 'sess-1', 'subagents'), { recursive: true })
  writeFileSync(path.join(dir, 'sess-1', 'subagents', `agent-${agentId}.meta.json`), JSON.stringify({ spawnedWithWorktree: true, worktreePath: worktree }))
  const env = { ...hookEnv(dir), CLAUDE_PROJECT_DIR: project, CLAUDE_PLUGIN_OPTION_VERIFY_ALLOW: 'node check.mjs' }
  return { project, transcript, env, text: trailer('implementer', 'pass', ['CC_TIERS_REVIEW: skip', 'CC_TIERS_VERIFY: node check.mjs']) }
}

test('a foreground isolated writer is gated in its worktree, and one that is not isolated in the project', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const { project, transcript, env, text } = isolatedProject(dir, 'w1')
    const foreground = (agentId, toolUseId) => {
      const proc = run(
        'after_agent.mjs',
        {
          session_id: 'sess-1',
          hook_event_name: 'PostToolUse',
          tool_name: 'Agent',
          tool_use_id: toolUseId,
          transcript_path: transcript,
          cwd: project,
          tool_input: { subagent_type: 'cc-tiers:implementer', prompt: WRITER_PROMPT },
          tool_response: { status: 'completed', agentId, content: [{ type: 'text', text }] },
        },
        env,
      )
      assert.equal(proc.status, 0, proc.stderr)
      return JSON.parse(proc.stdout).hookSpecificOutput.additionalContext
    }
    assert.match(foreground('w1', 'fg-1'), /users-pagination verified: node check\.mjs/, 'the check that passes only in the worktree')
    assert.doesNotMatch(foreground('w2', 'fg-2'), /users-pagination verified/, 'no meta: the project, where it fails')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('an isolated writer parked as a hand-back row is gated in its worktree at Stop', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const { project, transcript, env, text } = isolatedProject(dir, 'w1')
    writeFileSync(transcript, `${handbackRow('w1', text, 'u1')}\n`)
    launchAgent(env, 'w1', 'implementer', WRITER_PROMPT)
    scanMain(env, transcript, project)
    assert.equal(sessionState(dir).awaiting.length, 1)

    const end = endTurn(env, transcript, project)
    assert.match(JSON.parse(end.stdout).systemMessage, /^cc-tiers: users-pagination verified · /)
    assert.match(sessionState(dir).notes.join('\n'), /cc-tiers gate: users-pagination verified: node check\.mjs/)
    assert.deepEqual(sessionState(dir).awaiting, [])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a failing check of an isolated writer in its worktree counts at Stop even with main-tree writers; the same report gated in the project is excused', async () => {
  const stopWith = async (inWorktree, otherWriter) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
    try {
      const { project, transcript, env, text } = isolatedProject(dir, 'w1')
      writeFileSync(path.join(project, '.claude', 'worktrees', 'w1', 'check.mjs'), 'process.exit(1)\n')
      // Without its meta file and cwd the writer is gated in the project, where the check fails too.
      if (!inWorktree) rmSync(path.join(dir, 'sess-1', 'subagents', 'agent-w1.meta.json'))
      writeFileSync(transcript, `${handbackRow('w1', text, 'u1')}\n`)
      launchAgent(env, 'w1', 'implementer', WRITER_PROMPT)
      scanMain(env, transcript, project)
      const file = tiers.sessionPath(path.join(dir, 'data'), 'sess-1')
      const state = tiers.loadState(file, 'sess-1')
      if (otherWriter === 'written') state.writtenAt = { 'other-task': Date.now() + 60000 }
      if (otherWriter === 'active') {
        state.active['other-task'] = { role: 'implementer', files: ['src/o.js'], isolated: false, since: Date.now() }
        state.background['agent-o'] = { role: 'implementer', prompt: 'CC_TIERS_TASK: other-task\nWork.', at: Date.now() }
      }
      writeFileSync(file, JSON.stringify(state))
      const end = JSON.parse(endTurn(env, transcript, project).stdout)
      return { message: end.reason || end.systemMessage, failures: sessionState(dir).tasks['users-pagination']?.failures?.length || 0 }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
  for (const otherWriter of ['written', 'active']) {
    const apart = await stopWith(true, otherWriter)
    assert.equal(apart.failures, 1, `in its worktree the failure counts (${otherWriter})`)
    assert.doesNotMatch(apart.message, /the tree changed under/, otherWriter)
    const shared = await stopWith(false, otherWriter)
    assert.equal(shared.failures, 0, `in the project the failure is excused (${otherWriter})`)
    assert.match(shared.message, /the tree changed under other-task after this attempt: node check\.mjs failed/, otherWriter)
  }
})

test('a peer hand-back row in the main transcript counts as its agent\'s report', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    recordWriter(dir)
    const transcript = path.join(dir, 'main.jsonl')
    writeFileSync(transcript, '')
    launchAgent(env, 'agent-r', 'researcher', RESEARCH_PROMPT)
    launchAgent(env, 'agent-v', 'reviewer', REVIEW_PROMPT)
    launchAgent(env, 'agent-w', 'implementer', WRITER_PROMPT.replace('users-pagination', 'csv-export'))
    // SubagentStop of each saw no status; the report reaches the main transcript afterwards.
    for (const [id, role] of [['agent-r', 'researcher'], ['agent-v', 'reviewer'], ['agent-w', 'implementer']]) {
      assert.equal(stopAgent(dir, env, id, role, `${id}-1`, { last: 'handed back', stopActive: true }).background[id].stops, 1)
    }
    appendRows(
      transcript,
      handbackRow('agent-r', trailer('researcher', 'pass'), 'u1', { name: 'cc-tiers:researcher' }),
      handbackRow('agent-v', `${finding()}\n${trailer('reviewer', 'fail')}`, 'u2', { name: 'cc-tiers:reviewer' }),
      handbackRow('agent-w', trailer('implementer', 'fail').replace('users-pagination', 'csv-export'), 'u3'),
    )
    // The next delegation is checked after the row is read: research counts at once.
    const delegation = run(
      'before_agent.mjs',
      { session_id: 'sess-1', hook_event_name: 'PreToolUse', tool_name: 'Agent', transcript_path: transcript, tool_input: { subagent_type: 'cc-tiers:implementer', prompt: `${WRITER_PROMPT.replace('none - local change', 'done')}` } },
      env,
    )
    assert.equal(delegation.status, 0, delegation.stderr)
    assert.doesNotMatch(delegation.stdout, /no finished research/)
    const parked = sessionState(dir)
    assert.deepEqual(parked.researched, { 'users-pagination': true })
    assert.deepEqual(parked.awaiting.map((item) => item.id), ['agent:agent-v:1', 'agent:agent-w:1'], 'a verdict waits for Stop, where it is judged')
    assert.deepEqual(parked.tasks, {})

    endTurn(env, transcript)
    const state = sessionState(dir)
    assert.equal(state.log['users-pagination'].failures, 1, 'the review verdict is counted')
    assert.equal(state.log['csv-export'].failures, 1, 'the writer failure is counted')
    assert.deepEqual(state.awaiting, [])
    for (const id of ['agent-r', 'agent-v', 'agent-w']) assert.equal(state.background[id], undefined, id)
    assert.ok(state.seen.includes('agent:agent-w:1'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a writer pass in a hand-back row waits for the Stop gate like a stop does', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const { project, out, env, text } = gateProject(dir)
    const transcript = path.join(dir, 'main.jsonl')
    writeFileSync(transcript, `${handbackRow('agent-w', text, 'u1')}\n`)
    launchAgent(env, 'agent-w', 'implementer', WRITER_PROMPT)
    scanMain(env, transcript, project)
    const parked = sessionState(dir)
    assert.equal(existsSync(out), false, 'the gate does not run in a PreToolUse-time hook')
    assert.equal(parked.tasks['users-pagination'], undefined, 'not counted before its gate')
    assert.deepEqual(
      parked.awaiting.map((item) => ({ id: item.id, role: item.role, agent_id: item.agent_id, prompt: item.prompt, text: item.text })),
      [{ id: 'agent:agent-w', role: 'implementer', agent_id: 'agent-w', prompt: WRITER_PROMPT, text }],
    )
    assert.ok(parked.awaiting[0].launchedAt > 0)
    assert.ok(parked.awaiting[0].parkedAt > 0)
    assert.ok(parked.background['agent-w'], 'the agent stays registered until its report is counted')

    const end = endTurn(env, transcript, project)
    assert.equal(readFileSync(out, 'utf8'), 'ran')
    assert.match(JSON.parse(end.stdout).systemMessage, /^cc-tiers: users-pagination verified · /)
    const state = sessionState(dir)
    assert.match(state.notes.join('\n'), /cc-tiers gate: users-pagination verified: node probe\.mjs/)
    assert.deepEqual(state.awaiting, [])
    assert.equal(state.log['users-pagination'].attempts, 1)
    assert.equal(state.background['agent-w'], undefined)
    assert.equal(state.finished['agent-w'].role, 'implementer')

    // Its own SubagentStop, arriving after, neither runs the gate again nor counts it twice.
    const after = stopAgent(dir, env, 'agent-w', 'implementer', 'w1', { handback: text, cwd: project })
    assert.equal(readFileSync(out, 'utf8'), 'ran')
    assert.equal(after.log['users-pagination'].attempts, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the stop of an agent counts its report first and drops the parked hand-back row', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const { project, out, env, text } = gateProject(dir)
    const transcript = path.join(dir, 'main.jsonl')
    writeFileSync(transcript, `${handbackRow('agent-w', text, 'u1')}\n`)
    launchAgent(env, 'agent-w', 'implementer', WRITER_PROMPT)
    scanMain(env, transcript, project)
    assert.equal(sessionState(dir).awaiting.length, 1)

    const counted = stopAgent(dir, env, 'agent-w', 'implementer', 'w1', { handback: text, cwd: project })
    assert.equal(readFileSync(out, 'utf8'), 'ran')
    assert.equal(counted.log['users-pagination'].attempts, 1)
    assert.deepEqual(counted.awaiting, [], 'the row is dropped')

    endTurn(env, transcript, project)
    assert.equal(readFileSync(out, 'utf8'), 'ran', 'Stop does not gate it again')
    assert.equal(sessionState(dir).log['users-pagination'].attempts, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the same report from SubagentStop and from the main transcript is counted once, in either order', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    const transcript = path.join(dir, 'main.jsonl')
    writeFileSync(transcript, '')
    const forTask = (text, task) => text.replace('users-pagination', task)
    const text = trailer('implementer', 'fail')

    // SubagentStop first, the row after.
    launchAgent(env, 'agent-a', 'implementer', WRITER_PROMPT)
    assert.equal(stopAgent(dir, env, 'agent-a', 'implementer', 'a1', { handback: text }).tasks['users-pagination'].failures.length, 1)
    appendRows(transcript, handbackRow('agent-a', text, 'u1'))
    scanMain(env, transcript)
    endTurn(env, transcript)
    assert.equal(sessionState(dir).tasks['users-pagination'].failures.length, 1, 'the row repeats the stop')

    // The row first, then SubagentStop counts it and drops the row, so Stop has nothing left.
    launchAgent(env, 'agent-b', 'implementer', forTask(WRITER_PROMPT, 'csv-export'))
    const other = forTask(text, 'csv-export')
    appendRows(transcript, handbackRow('agent-b', other, 'u2'))
    scanMain(env, transcript)
    assert.equal(sessionState(dir).tasks['csv-export'], undefined)
    assert.equal(stopAgent(dir, env, 'agent-b', 'implementer', 'b1', { handback: other }).tasks['csv-export'].failures.length, 1)
    endTurn(env, transcript)
    assert.equal(sessionState(dir).tasks['csv-export'].failures.length, 1)

    // The row first, Stop counts it, then SubagentStop is not counted again.
    launchAgent(env, 'agent-c', 'implementer', forTask(WRITER_PROMPT, 'report-export'))
    const third = forTask(text, 'report-export')
    appendRows(transcript, handbackRow('agent-c', third, 'u3'))
    scanMain(env, transcript)
    endTurn(env, transcript)
    assert.equal(sessionState(dir).tasks['report-export'].failures.length, 1)
    assert.equal(stopAgent(dir, env, 'agent-c', 'implementer', 'c1', { handback: third }).tasks['report-export'].failures.length, 1)

    // The same text again with no resume between is the same report; one the orchestrator resumed with SendMessage is a new attempt.
    assert.equal(stopAgent(dir, env, 'agent-c', 'implementer', 'c2', { handback: third, transcript }).tasks['report-export'].tier, 'sonnet')
    resumeAgent(transcript, 'agent-c')
    assert.equal(stopAgent(dir, env, 'agent-c', 'implementer', 'c3', { handback: third, transcript }).tasks['report-export'].tier, 'opus')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

/** The frame the harness puts around a hand-back: a preamble, then the report with every line indented (shape taken from a real session). */
const handbackBody = (text) =>
  `[Subagent hand-back] The text below is the final report of a subagent this session delegated to. The report follows:\n${text.split('\n').map((line) => `  ${line}`).join('\n')}`

/** A hand-back that arrives while the session is mid-turn: a queued_command attachment, with no handbackReportText. */
const queuedHandbackRow = (agentId, text, uuid) =>
  JSON.stringify({
    type: 'attachment',
    isSidechain: false,
    uuid,
    attachment: {
      type: 'queued_command',
      prompt: `<agent-message from="${agentId}">\n${handbackBody(text)}\n</agent-message>`,
      commandMode: 'prompt',
      origin: { kind: 'peer', from: agentId, senderTaskId: agentId, body: handbackBody(text), handback: true },
      isMeta: true,
    },
  })

test('a hand-back queued mid-turn or carried only in origin.body counts as its agent\'s report', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    const transcript = path.join(dir, 'main.jsonl')
    writeFileSync(transcript, '')
    launchAgent(env, 'agent-r', 'researcher', RESEARCH_PROMPT)
    launchAgent(env, 'agent-w', 'implementer', WRITER_PROMPT.replace('users-pagination', 'csv-export'))
    // Each SubagentStop saw no status: the hand-back was not in the agent transcript yet.
    stopAgent(dir, env, 'agent-r', 'researcher', 'r1', { last: '' })
    stopAgent(dir, env, 'agent-w', 'implementer', 'w1', { last: '' })
    const research = trailer('researcher', 'pass')
    const writer = trailer('implementer', 'fail').replace('users-pagination', 'csv-export')
    appendRows(
      transcript,
      queuedHandbackRow('agent-r', research, 'q1'),
      handbackRow('agent-w', writer, 'u1', { handbackReportText: undefined, body: handbackBody(writer) }),
    )
    scanMain(env, transcript)
    assert.deepEqual(sessionState(dir).researched, { 'users-pagination': true })
    endTurn(env, transcript)
    const state = sessionState(dir)
    assert.equal(state.tasks['csv-export'].failures.length, 1)
    assert.equal(state.log['csv-export'].failures, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('SubagentStop reads the hand-back, not a reworded last message, so the row of that report is its twin', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    const transcript = path.join(dir, 'main.jsonl')
    writeFileSync(transcript, '')
    launchAgent(env, 'agent-w', 'implementer', WRITER_PROMPT)
    const handed = trailer('implementer', 'fail', ['CC_TIERS_REASON: make lint nao rodou no catalogo'])
    const last = trailer('implementer', 'fail', ['CC_TIERS_REASON: make lint não rodou no catálogo'])
    assert.equal(stopAgent(dir, env, 'agent-w', 'implementer', 'w1', { handback: handed, last }).tasks['users-pagination'].failures.length, 1)
    appendRows(transcript, handbackRow('agent-w', handed, 'u1'))
    endTurn(env, transcript)
    assert.equal(sessionState(dir).tasks['users-pagination'].failures.length, 1, 'the row repeats the stop')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('agentHandbackReport reads only the latest run: a hand-back before a SendMessage resume is not the next stop\'s report', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const file = path.join(dir, 'agent.jsonl')
    // Shapes taken from real subagent transcripts: a harness nudge (no origin) stays in the run, a SendMessage (coordinator) starts a new one.
    const nudge = JSON.stringify({ type: 'user', isMeta: true, message: { role: 'user', content: '[Your previous response had no visible output.]' } })
    const resumed = JSON.stringify({ type: 'user', isMeta: true, origin: { kind: 'coordinator' }, message: { role: 'user', content: 'Your report had no status. Send only the trailer.' } })
    writeFileSync(file, `${[assistantRow([HANDBACK(trailer('implementer', 'fail'))], 'm1'), HANDBACK_RESULT, nudge].join('\n')}\n`)
    assert.match(tiers.agentHandbackReport(file), /STATUS: fail/)
    appendRows(file, resumed)
    assert.equal(tiers.agentHandbackReport(file), '')
    appendRows(file, assistantRow([HANDBACK(trailer('implementer', 'pass'))], 'm2'))
    assert.match(tiers.agentHandbackReport(file), /STATUS: pass/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('SubagentStop waits briefly for a hand-back the agent transcript has not written yet', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    launchAgent(env, 'agent-r', 'researcher', RESEARCH_PROMPT)
    const file = path.join(dir, 'r1.jsonl')
    writeFileSync(file, '')
    const child = spawn(process.execPath, [path.join(ROOT, 'hooks', 'subagent_stop.mjs')], { env, stdio: ['pipe', 'ignore', 'pipe'] })
    child.stdin.end(JSON.stringify({ ...stopPayload('agent-r', file, ''), agent_type: 'cc-tiers:researcher' }))
    setTimeout(() => writeFileSync(file, [assistantRow([HANDBACK(trailer('researcher', 'pass'))], 'm-r1'), HANDBACK_RESULT].join('\n')), 300)
    const code = await new Promise((resolve) => child.on('close', resolve))
    assert.equal(code, 0)
    assert.deepEqual(sessionState(dir).researched, { 'users-pagination': true })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('SubagentStop of an agent that owes no status and cc-tiers did not launch in the background does not wait for a hand-back', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    const file = path.join(dir, 'x1.jsonl')
    writeFileSync(file, '')
    const started = Date.now()
    const stop = run('subagent_stop.mjs', { ...stopPayload('agent-x', file, 'done, no trailer'), agent_type: 'cc-tiers:researcher' }, env)
    assert.equal(stop.status, 0, stop.stderr)
    // The wait is 10 x 200 ms; a hook that skips it ends well before that.
    assert.ok(Date.now() - started < 1500, `took ${Date.now() - started} ms`)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a reviewer verdict with no evidenced finding counts the same whichever path brings it', async () => {
  const verdict = trailer('reviewer', 'fail')
  const outcome = async (order) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
    try {
      const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off', CLAUDE_PLUGIN_OPTION_REVIEW_POLICY: 'always' }
      const transcript = path.join(dir, 'main.jsonl')
      writeFileSync(transcript, '')
      launchAgent(env, 'agent-w', 'implementer', WRITER_PROMPT)
      stopAgent(dir, env, 'agent-w', 'implementer', 'w1', { handback: trailer('implementer', 'pass') })
      launchAgent(env, 'agent-v', 'reviewer', REVIEW_PROMPT)
      const row = () => {
        appendRows(transcript, handbackRow('agent-v', verdict, 'u1', { name: 'cc-tiers:reviewer' }))
        scanMain(env, transcript)
      }
      if (order === 'row then stop') {
        row()
        stopAgent(dir, env, 'agent-v', 'reviewer', 'v1', { handback: verdict })
      } else if (order === 'row then Stop hook') {
        row()
        endTurn(env, transcript)
      } else if (order === 'silent stop, row, Stop hook') {
        stopAgent(dir, env, 'agent-v', 'reviewer', 'v1', { last: 'handed back' })
        row()
        endTurn(env, transcript)
      } else {
        stopAgent(dir, env, 'agent-v', 'reviewer', 'v1', { handback: verdict })
      }
      return sessionState(dir).log['users-pagination'].status
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
  assert.equal(await outcome('stop only'), 'done')
  for (const order of ['row then stop', 'row then Stop hook', 'silent stop, row, Stop hook']) assert.equal(await outcome(order), 'done', order)
})

test('the agent spend is charged whichever path counted the report first', async () => {
  const spendOf = async (order, role, prompt, text) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
    try {
      const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
      const transcript = path.join(dir, 'main.jsonl')
      writeFileSync(transcript, '')
      launchAgent(env, 'agent-x', role, prompt)
      if (order !== 'stop only') {
        appendRows(transcript, handbackRow('agent-x', text, 'u1', { name: `cc-tiers:${role}` }))
        scanMain(env, transcript)
      }
      if (order === 'row then Stop hook') endTurn(env, transcript)
      const state = stopAgent(dir, env, 'agent-x', role, 'x1', { handback: text })
      return state.spend['users-pagination']
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
  const expected = { haiku: 0, sonnet: 40, opus: 0 }
  const writer = trailer('implementer', 'fail')
  assert.deepEqual(await spendOf('stop only', 'implementer', WRITER_PROMPT, writer), expected)
  assert.deepEqual(await spendOf('row then stop', 'implementer', WRITER_PROMPT, writer), expected)
  assert.deepEqual(await spendOf('row then Stop hook', 'implementer', WRITER_PROMPT, writer), expected)
  // Research is counted from the row at once, so its stop only charges the spend.
  assert.deepEqual(await spendOf('row then stop', 'researcher', RESEARCH_PROMPT, trailer('researcher', 'pass')), expected)
})

test('a stop with no status after its row counted or parked the report adds no message and no re-registration', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    recordWriter(dir)
    const transcript = path.join(dir, 'main.jsonl')
    writeFileSync(transcript, '')
    launchAgent(env, 'agent-r', 'researcher', RESEARCH_PROMPT)
    launchAgent(env, 'agent-v', 'reviewer', REVIEW_PROMPT)
    appendRows(
      transcript,
      handbackRow('agent-r', trailer('researcher', 'pass'), 'u1', { name: 'cc-tiers:researcher' }),
      handbackRow('agent-v', `${finding()}\n${trailer('reviewer', 'fail')}`, 'u2', { name: 'cc-tiers:reviewer' }),
    )
    scanMain(env, transcript)

    // The researcher's row was counted, the reviewer's waits for Stop: neither stop asks for a report again.
    const state = stopAgent(dir, env, 'agent-r', 'researcher', 'r1', { last: 'handed back' })
    stopAgent(dir, env, 'agent-v', 'reviewer', 'v1', { last: 'handed back' })
    const silent = sessionState(dir)
    assert.equal(state.background['agent-r'], undefined)
    assert.equal(silent.background['agent-r'], undefined)
    assert.equal(silent.background['agent-v'].stops, undefined)
    assert.deepEqual(silent.pending, [])
    assert.equal(silent.awaiting.length, 1)

    endTurn(env, transcript)
    const counted = sessionState(dir)
    assert.equal(counted.log['users-pagination'].failures, 1)
    assert.equal(counted.background['agent-v'], undefined)
    assert.deepEqual(counted.awaiting, [])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a hand-back row from an unknown agent, a non-handback peer row, or a row with no status is ignored', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    const transcript = path.join(dir, 'main.jsonl')
    launchAgent(env, 'agent-w', 'implementer', WRITER_PROMPT)
    const text = trailer('implementer', 'fail')
    writeFileSync(
      transcript,
      [
        handbackRow('never-launched', text, 'u1'),
        handbackRow('agent-w', text, 'u2', { handback: false }),
        handbackRow('agent-w', text, 'u3', { kind: 'user' }),
        handbackRow('agent-w', trailer('implementer', ''), 'u4'),
        handbackRow('agent-w', text, 'u5', { handbackReportText: undefined }),
        JSON.stringify({ ...JSON.parse(handbackRow('agent-w', text, 'u6')), isSidechain: true }),
      ].join('\n') + '\n',
    )
    scanMain(env, transcript)
    const state = sessionState(dir)
    assert.deepEqual(state.tasks, {})
    assert.ok(state.background['agent-w'], 'the agent still waits for its report')
    assert.equal(state.background['agent-w'].stops, undefined)
    assert.equal(state.finished['never-launched'], undefined)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the finished agents a later stop can count are bounded like the running ones', () => {
  const routing = routingWith()
  const ctx = { routing, projectDir: '', ccCost: false }
  const state = tiers.emptyState('s')
  for (let index = 0; index < 80; index += 1) {
    const id = `agent-${index}`
    tiers.applyEvent(state, { kind: 'background', agent_id: id, role: 'implementer', prompt: REVIEW_PROMPT.replace('reviewer', 'implementer'), session_id: 's' }, routing)
    tiers.processAgentReport(ctx, state, tiers.agentReport(id, state.background[id], trailer('implementer', 'fail')))
  }
  assert.deepEqual(state.background, {})
  const names = Object.keys(state.finished)
  assert.equal(names.length, 50)
  assert.equal(names.at(-1), 'agent-79')
  assert.equal(names[0], 'agent-30')
})

test('a writer that stopped with no status is idle: Stop releases its task slot', () => {
  const state = tiers.emptyState('s')
  state.active = { 'users-pagination': { role: 'implementer', files: ['src/a.js'], at: Date.now() } }
  state.background = { a1: { role: 'implementer', prompt: 'CC_TIERS_TASK: users-pagination\nWork.', at: Date.now(), stops: 1 } }
  tiers.releaseIdleWriters(state)
  assert.equal(state.active['users-pagination'], undefined)
})

test('a writer resumed by SendMessage is running again until it stops once more', () => {
  const state = tiers.emptyState('s')
  const now = Date.now()
  state.active = { 'users-pagination': { role: 'implementer', files: ['src/a.js'], at: now } }
  state.background = { a1: { role: 'implementer', prompt: 'CC_TIERS_TASK: users-pagination\nWork.', at: now - 5000, stops: 1, stoppedAt: now - 4000, resumedAt: now - 1000 } }
  tiers.releaseIdleWriters(state)
  assert.ok(state.active['users-pagination'], 'the resumed writer keeps its slot')
  state.background.a1.stoppedAt = now
  tiers.releaseIdleWriters(state)
  assert.equal(state.active['users-pagination'], undefined, 'it stopped after the resume')
})

test('a reviewer resumed by SendMessage holds the parked checks like a running one, from its resume', () => {
  const now = Date.now()
  const hours = (count) => count * 60 * 60 * 1000
  const parked = [{ id: 'row:p1', role: 'orchestrator', parkedAt: now, text: 'CC_TIERS_TASK: users-pagination\nCC_TIERS_STATUS: pass' }]
  const held = (launch, key = 'background') => tiers.holdParked({ ...tiers.emptyState('s'), [key]: { 'agent-r': { role: 'reviewer', prompt: REVIEW_PROMPT, ...launch } } }, parked)
  const stopped = { at: now - hours(5), stops: 1, stoppedAt: now - hours(4) }
  assert.deepEqual(held(stopped).gate.map((item) => item.id), ['row:p1'], 'a stopped reviewer holds nothing')
  assert.deepEqual(held(stopped, 'finished').gate.map((item) => item.id), ['row:p1'])
  for (const key of ['background', 'finished']) {
    const resumed = held({ ...stopped, resumedAt: now - 1000 }, key)
    assert.deepEqual(resumed.gate, [], `${key}: a resumed reviewer holds the parked pass`)
    assert.match(resumed.notes[0], /a review \(agent-r\) is still running/)
  }
  assert.deepEqual(held({ ...stopped, resumedAt: now - hours(4) + 1000, stoppedAt: now - hours(3) }).gate.map((item) => item.id), ['row:p1'], 'it stopped again after the resume')
  assert.deepEqual(held({ at: now - hours(5), stops: 1, stoppedAt: now - hours(4), resumedAt: now - hours(4) + 1 }).gate.map((item) => item.id), ['row:p1'], 'the 3 h hold counts from the resume: past it, the review is taken as lost')
})

test('a silent stop after resume keeps the ask count: at most three asks per agent', () => {
  const routing = routingWith()
  const state = tiers.emptyState('s')
  state.background = { 'agent-r': { role: 'reviewer', prompt: REVIEW_PROMPT, tool_use_id: 'r1', at: Date.now(), stops: 1, task: 'users-pagination', reviews: 0 } }
  let asked = 0
  for (let stop = 0; stop < 6; stop += 1) {
    asked += tiers.reviewVerdictAsks(state).asks.length
    const event = tiers.agentReport('agent-r', state.background['agent-r'], trailer('reviewer', ''))
    tiers.applyEvent(state, { ...tiers.prepareReport({ routing, projectDir: '' }, event), agent_id: 'agent-r' }, routing)
  }
  assert.equal(asked, 3)
  assert.equal(state.background['agent-r'].asks, 4, 'the limit notice was given once')
})

test('a reviewer resumed by SendMessage is not asked for its verdict again until it stops', () => {
  const now = Date.now()
  const state = tiers.emptyState('s')
  state.background = { 'agent-r': { role: 'reviewer', prompt: REVIEW_PROMPT, at: now - 5000, stops: 1, stoppedAt: now - 4000, resumedAt: now - 1000, task: 'users-pagination', reviews: 0, asks: 1 } }
  assert.deepEqual(tiers.reviewVerdictAsks(state), { asks: [], given: [] })
  assert.equal(state.background['agent-r'].asks, 1, 'a Stop while it runs spends no ask')
  state.background['agent-r'].stoppedAt = now
  assert.equal(tiers.reviewVerdictAsks(state).asks.length, 1, 'it stopped again with no verdict')
  assert.equal(state.background['agent-r'].asks, 2)
})

test('a reviewer rejection that arrives by the hand-back row is charged to the writer tier whichever path brings it', async () => {
  const outcome = async (order) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-tier-'))
    try {
      const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off', CLAUDE_PLUGIN_OPTION_REVIEW_POLICY: 'always' }
      const transcript = path.join(dir, 'main.jsonl')
      writeFileSync(transcript, '')
      launchAgent(env, 'agent-w', 'implementer', WRITER_PROMPT)
      stopAgent(dir, env, 'agent-w', 'implementer', 'w1', { handback: trailer('implementer', 'pass') })
      launchAgent(env, 'agent-v', 'reviewer', REVIEW_PROMPT)
      const verdict = `${finding()}\n${trailer('reviewer', 'fail')}`
      if (order === 'row then Stop hook') {
        appendRows(transcript, handbackRow('agent-v', verdict, 'u1', { name: 'cc-tiers:reviewer' }))
        scanMain(env, transcript)
        endTurn(env, transcript)
      } else if (order === 'row then stop') {
        appendRows(transcript, handbackRow('agent-v', verdict, 'u1', { name: 'cc-tiers:reviewer' }))
        scanMain(env, transcript)
        stopAgent(dir, env, 'agent-v', 'reviewer', 'v1', { handback: verdict })
      } else {
        stopAgent(dir, env, 'agent-v', 'reviewer', 'v1', { handback: verdict })
      }
      const s = sessionState(dir)
      return { tier: s.tasks['users-pagination'].tier, failures: s.tasks['users-pagination'].failures }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
  const base = await outcome('stop only')
  assert.equal(base.tier, 'sonnet')
  for (const order of ['row then Stop hook', 'row then stop']) {
    const got = await outcome(order)
    assert.deepEqual(got, base, order)
  }
})

test('a review rejection counted from its parked row judges the writer attempts parked before it, not a new attempt parked after it', () => {
  const routing = routingWith({ verify: 'on' })
  const ctx = { routing, ccCost: false, projectDir: '' }
  const state = tiers.emptyState('s')
  const head = 'CC_TIERS_TASK: users-pagination\nCC_TIERS_TIER: opus'
  const attempt = (reason) => `${head}\nCC_TIERS_ROLE: orchestrator\nCC_TIERS_VERIFY: none - x\nCC_TIERS_STATUS: pass\nCC_TIERS_REASON: ${reason}`
  const prompt = 'CC_TIERS_TASK: users-pagination\nreview it'
  const verdict = `${head}\nCC_TIERS_ROLE: reviewer\n${finding()}\nCC_TIERS_STATUS: fail\nCC_TIERS_REASON: off by one`
  const { kind, ...review } = tiers.agentReport('R', { role: 'reviewer', prompt, at: 1 }, verdict)
  state.background.R = { role: 'reviewer', prompt, at: 1 }
  state.awaiting = [{ id: 'row:u1', role: 'orchestrator', text: attempt('first') }, review, { id: 'row:u3', role: 'orchestrator', text: attempt('fixed the off by one') }]
  const [first, rejection, second] = tiers.prepareParked(ctx, tiers.peekAwaiting(state), {})
  assert.equal(second.gate.status, 'unverified', 'the later attempt has its own gate')

  assert.match(tiers.countParked(ctx, state, first), /Send the result to cc-tiers:reviewer/)
  assert.match(tiers.countParked(ctx, state, rejection), /counted a failure for users-pagination/)
  assert.deepEqual(state.tasks['users-pagination'].judged, ['row:u1'], 'only the attempt parked before the review')
  const message = tiers.countParked(ctx, state, second)
  assert.doesNotMatch(message, /not a new attempt/)
  assert.match(message, /Send the result to cc-tiers:reviewer/)
  assert.equal(state.tasks['users-pagination'].rejected, undefined, 'the new attempt clears the rejection')
  assert.equal(state.tasks['users-pagination'].failures.length, 1)
  assert.deepEqual(state.evidence['users-pagination'].gate.unverified.map((item) => item.reason), ['no project dir'], 'its gate is kept as evidence')
})

const SESSION_HEAD = 'CC_TIERS_TASK: users-pagination\nCC_TIERS_TIER: opus'
const parkedAttempt = (id, reason, parkedAt) => ({ id, role: 'orchestrator', parkedAt, text: `${SESSION_HEAD}\nCC_TIERS_ROLE: orchestrator\nCC_TIERS_VERIFY: none - x\nCC_TIERS_STATUS: pass\nCC_TIERS_REASON: ${reason}` })
const VERDICTS = { reject: `${finding()}\nCC_TIERS_STATUS: fail\nCC_TIERS_REASON: off by one`, pass: 'CC_TIERS_STATUS: pass\nCC_TIERS_REASON: fixed' }

/** A review counted by its report (SubagentStop or foreground), not by a parked row; launchedAt is when it started, or none, and extra is what a foreground run adds (durationMs). */
function countReview(state, routing, id, verdict, launchedAt, extra = {}) {
  const text = `${SESSION_HEAD}\nCC_TIERS_ROLE: reviewer\n${VERDICTS[verdict]}`
  const event = tiers.agentReport(id, { role: 'reviewer', prompt: 'CC_TIERS_TASK: users-pagination\nreview it', at: launchedAt }, text)
  return tiers.applyEvent(state, tiers.prepareReport({ routing, projectDir: '' }, { ...event, ...extra }), routing)
}

/** What Stop does with a parked session pass: gate it, count it. */
const countAttempt = (state, routing, item) => tiers.applyEvent(state, tiers.prepareReport({ routing, projectDir: '' }, { kind: 'report', prompt: '', ...item }), routing)

test('a rejection counted after the fix attempt was parked judges only the attempt parked before the review launched', () => {
  const routing = routingWith({ review_policy: 'always' })
  const state = tiers.emptyState('s')
  state.awaiting = [parkedAttempt('row:a1', 'first', 100), parkedAttempt('row:a2', 'fixed the off by one', 300)]
  const rejected = countReview(state, routing, 'R1', 'reject', 200)
  assert.equal(rejected.meta.outcome, 'retry')
  assert.deepEqual(state.tasks['users-pagination'].judged, ['row:a1'])

  // Stop counts the parked attempts in order: the first is the one rejected, the fix is new and goes to review.
  assert.match(countAttempt(state, routing, state.awaiting[0]).message, /its review already rejected this opus attempt/)
  const fix = countAttempt(state, routing, state.awaiting[1])
  assert.equal(fix.meta.outcome, 'review')
  assert.equal(state.tasks['users-pagination'].rejected, undefined)
  tiers.dropAwaiting(state, ['row:a1', 'row:a2'])
  const passed = countReview(state, routing, 'R2', 'pass', 400)
  assert.equal(passed.meta.outcome, 'pass')
  assert.doesNotMatch(passed.message, /already rejected/)
  assert.equal(state.tasks['users-pagination'], undefined)
})

test('a foreground review is placed by how long it ran: an attempt parked after it started is not judged', () => {
  const routing = routingWith({ review_policy: 'always' })
  const state = tiers.emptyState('s')
  const now = Date.now()
  state.awaiting = [parkedAttempt('row:a1', 'first', now - 5000), parkedAttempt('row:a2', 'fixed while the review ran', now - 100)]
  assert.equal(countReview(state, routing, 'R1', 'reject', undefined, { durationMs: 1000 }).meta.outcome, 'retry')
  assert.deepEqual(state.tasks['users-pagination'].judged, ['row:a1'])
})

test('a review pass counted while the fix attempt is still parked waits for that attempt to be counted, then finishes the task on its evidence', () => {
  const routing = routingWith({ review_policy: 'always', verify: 'on' })
  const state = tiers.emptyState('s')
  state.awaiting = [parkedAttempt('row:a1', 'first', 100), parkedAttempt('row:a2', 'fixed the off by one', 300)]
  assert.equal(countReview(state, routing, 'R1', 'reject', 200).meta.outcome, 'retry')
  // What the rejected attempt proved: it must not decide the completion of the fix.
  state.evidence = { 'users-pagination': { reports: [], verified: ['npm test'], gate: { status: 'verified', verified: ['npm test'], flaky: [], unverified: [], cached: [] } } }

  const passed = countReview(state, routing, 'R2', 'pass', 400)
  assert.equal(passed.meta.outcome, 'review')
  assert.doesNotMatch(passed.message, /already rejected|completion/)
  assert.match(passed.message, /Do not send it to review again/)
  assert.deepEqual(state.tasks['users-pagination'].reviewPassed, ['row:a1', 'row:a2'])
  assert.equal(state.tasks['users-pagination'].rejected, undefined)
  assert.equal(state.completions?.['users-pagination'], undefined, 'nothing is finished before the attempt is counted')
  assert.equal(state.awaiting.length, 2, 'the attempts stay parked for Stop')

  // Stop counts them in order: the first is covered, the last one finishes the task.
  const ctx = { routing, ccCost: false, projectDir: '' }
  const stop = (item) => tiers.countParked(ctx, state, tiers.prepareParked(ctx, [item], {})[0])
  const first = stop(state.awaiting[0])
  assert.match(first, /already covered this attempt/)
  assert.doesNotMatch(first, /Send the result to cc-tiers:reviewer/)
  assert.deepEqual(state.tasks['users-pagination'].reviewPassed, ['row:a2'])
  assert.equal(stop(state.awaiting[1]), '', 'the finished task asks nothing')
  assert.match(tiers.takePending(state), /cc-tiers completion: users-pagination unverified on opus/, 'the fix has no check that ran: the rejected attempt\'s gate is not reused')
  assert.equal(state.tasks['users-pagination'], undefined)
  assert.equal(state.evidence['users-pagination'], undefined)
  assert.equal(state.log['users-pagination'].status, 'done')
  assert.equal(state.log['users-pagination'].attempts, 2, 'both attempts are logged')
})

test('a rejected attempt a later review covered that fails its gate at Stop is not a second failure, and the fix it covered still finishes the task', () => {
  const routing = routingWith({ review_policy: 'always' })
  const state = tiers.emptyState('s')
  state.awaiting = [parkedAttempt('row:a1', 'first', 100), parkedAttempt('row:a2', 'fixed the off by one', 300)]
  const rejected = countReview(state, routing, 'R1', 'reject', 200)
  assert.equal(rejected.meta.outcome, 'retry')
  tiers.logReport(state, rejected.meta)
  assert.equal(countReview(state, routing, 'R2', 'pass', 400).meta.outcome, 'review')
  assert.equal(state.tasks['users-pagination'].rejected, undefined)
  assert.deepEqual(state.tasks['users-pagination'].reviewPassed, ['row:a1', 'row:a2'])

  const failed = countAttempt(state, routing, { ...state.awaiting[0], text: state.awaiting[0].text.replace('CC_TIERS_STATUS: pass', 'CC_TIERS_STATUS: fail') })
  assert.equal(failed.meta.stillRejected, true)
  assert.match(failed.message, /already rejected this opus attempt, so its failing gate is not a second failure/)
  assert.equal(state.tasks['users-pagination'].failures.length, 1)
  assert.deepEqual(state.tasks['users-pagination'].reviewPassed, ['row:a2'], 'the fix stays covered')
  tiers.logReport(state, failed.meta)
  assert.equal(state.log['users-pagination'].failures, 1, 'the log counts the rejection once')

  const fix = countAttempt(state, routing, state.awaiting[1])
  assert.equal(fix.meta.outcome, 'pass')
  assert.doesNotMatch(fix.message, /Send the result to cc-tiers:reviewer/)
  assert.equal(state.tasks['users-pagination'], undefined)
})

test('a rejected attempt a later review covered that fails its gate at Stop after the fix was counted finishes the task with one failure', () => {
  const routing = routingWith({ review_policy: 'always' })
  const state = tiers.emptyState('s')
  state.awaiting = [parkedAttempt('row:a1', 'first', 100), parkedAttempt('row:a2', 'fixed the off by one', 300)]
  const rejected = countReview(state, routing, 'R1', 'reject', 200)
  tiers.logReport(state, rejected.meta)
  assert.equal(countReview(state, routing, 'R2', 'pass', 400).meta.outcome, 'review')

  const fix = countAttempt(state, routing, state.awaiting[1])
  assert.equal(fix.meta.outcome, 'review')
  assert.deepEqual(state.tasks['users-pagination'].reviewPassed, ['row:a1'])
  const failed = countAttempt(state, routing, { ...state.awaiting[0], text: state.awaiting[0].text.replace('CC_TIERS_STATUS: pass', 'CC_TIERS_STATUS: fail') })
  assert.equal(failed.meta.outcome, 'pass')
  assert.doesNotMatch(failed.message, /Retry with that review/)
  assert.equal(state.tasks['users-pagination'], undefined)
  tiers.logReport(state, failed.meta)
  assert.equal(state.log['users-pagination'].failures, 1, 'the log counts the rejection once')
  assert.equal(state.log['users-pagination'].status, 'done')
})

test('a review pass counted before the session attempt it covers is gated at Stop does not reopen the task', () => {
  const routing = routingWith({ review_policy: 'always' })
  const state = tiers.emptyState('s')
  state.awaiting = [parkedAttempt('row:a1', 'first', 100)]
  const passed = countReview(state, routing, 'R1', 'pass', 200)
  assert.equal(passed.meta.outcome, 'review')
  const stop = countAttempt(state, routing, state.awaiting[0])
  assert.equal(stop.meta.outcome, 'pass')
  assert.doesNotMatch(stop.message, /Send the result to cc-tiers:reviewer/)
  assert.equal(state.tasks['users-pagination'], undefined)
})

test('an attempt a passed review covered that fails its gate at Stop is a failure like any other', () => {
  const routing = routingWith({ review_policy: 'always' })
  const state = tiers.emptyState('s')
  state.awaiting = [parkedAttempt('row:a1', 'first', 100)]
  assert.equal(countReview(state, routing, 'R1', 'pass', 200).meta.outcome, 'review')
  const failed = countAttempt(state, routing, { ...state.awaiting[0], text: state.awaiting[0].text.replace('CC_TIERS_STATUS: pass', 'CC_TIERS_STATUS: fail') })
  assert.equal(failed.meta.outcome, 'retry')
  assert.equal(state.tasks['users-pagination'].failures.length, 1)
  assert.equal(state.tasks['users-pagination'].reviewPassed, undefined)
})

test('an attempt parked after the review launched is not covered by its pass', () => {
  const routing = routingWith({ review_policy: 'always' })
  const state = tiers.emptyState('s')
  state.awaiting = [parkedAttempt('row:a1', 'first', 100), parkedAttempt('row:a2', 'changed after the review', 300)]
  assert.equal(countReview(state, routing, 'R1', 'pass', 200).meta.outcome, 'review')
  assert.deepEqual(state.tasks['users-pagination'].reviewPassed, ['row:a1'])
  assert.equal(countAttempt(state, routing, state.awaiting[0]).meta.outcome, 'pass')
  // The later attempt is new work nobody reviewed: it goes to review.
  const later = countAttempt(state, routing, state.awaiting[1])
  assert.equal(later.meta.outcome, 'review')
  assert.match(later.message, /Send the result to cc-tiers:reviewer/)
})

test('a review that rejects the fix attempt while it is still parked counts a second failure', () => {
  const routing = routingWith({ review_policy: 'always' })
  const state = tiers.emptyState('s')
  state.awaiting = [parkedAttempt('row:a1', 'first', 100), parkedAttempt('row:a2', 'still off by one', 300)]
  countReview(state, routing, 'R1', 'reject', 200)
  const again = countReview(state, routing, 'R2', 'reject', 400)
  assert.equal(again.meta.outcome, 'stop', 'the second failure at the Opus ceiling reaches max_attempts')
  assert.equal(again.meta.stillRejected, false)
  assert.equal(state.tasks['users-pagination'].failures.length, 2)
  assert.deepEqual(state.tasks['users-pagination'].judged, ['row:a1', 'row:a2'])
})

test('a pass from another review of the judged attempt still does not clear its rejection', () => {
  const routing = routingWith({ review_policy: 'always' })
  const state = tiers.emptyState('s')
  state.awaiting = [parkedAttempt('row:a1', 'first', 100), parkedAttempt('row:a2', 'started after the slice', 300)]
  countReview(state, routing, 'R1', 'reject', 200)
  const slice = countReview(state, routing, 'R2', 'pass', 250)
  assert.equal(slice.meta.outcome, 'retry')
  assert.match(slice.message, /another review of this writer attempt already rejected it/)
  assert.deepEqual(state.tasks['users-pagination'].judged, ['row:a1'])
  assert.equal(state.tasks['users-pagination'].reviewPassed, undefined)
  assert.equal(state.awaiting.length, 2)
})

test('a review resumed after a new attempt was parked judges it, so its pass clears the rejection of the attempt before', () => {
  const routing = routingWith({ review_policy: 'always' })
  const state = tiers.emptyState('s')
  state.awaiting = [parkedAttempt('row:a1', 'first', 100), parkedAttempt('row:a2', 'fixed after the rejection', 300)]
  countReview(state, routing, 'R1', 'reject', 200)
  assert.deepEqual(state.tasks['users-pagination'].judged, ['row:a1'])
  // Resumed before the new attempt was parked, it did not see it; resumed after, it did.
  const early = countReview(state, routing, 'R1', 'pass', 200, { id: 'agent:R1:1', resumedAt: 250 })
  assert.match(early.message, /another review of this writer attempt already rejected it/)
  assert.equal(state.tasks['users-pagination'].rejected, true)
  const late = countReview(state, routing, 'R1', 'pass', 200, { id: 'agent:R1:2', resumedAt: 400 })
  assert.doesNotMatch(late.message, /already rejected/)
  assert.equal(state.tasks['users-pagination'].rejected, undefined)
  assert.ok(state.tasks['users-pagination'].reviewPassed.includes('row:a2'), 'the new attempt is judged: Stop counts it on its own gate')
})

test('a review resumed with no new attempt in between still does not clear the rejection it made', () => {
  const routing = routingWith({ review_policy: 'always' })
  const state = tiers.emptyState('s')
  state.awaiting = [parkedAttempt('row:a1', 'first', 100)]
  countReview(state, routing, 'R1', 'reject', 200)
  const resumed = countReview(state, routing, 'R1', 'pass', 200, { id: 'agent:R1:1', resumedAt: 400 })
  assert.equal(resumed.meta.outcome, 'retry')
  assert.equal(resumed.meta.stillRejected, true)
  assert.match(resumed.message, /another review of this writer attempt already rejected it/)
  assert.equal(state.tasks['users-pagination'].rejected, true)
  assert.equal(state.tasks['users-pagination'].failures.length, 1)
})

test('a review with no launch time judges every parked attempt of the task', () => {
  const routing = routingWith({ review_policy: 'always' })
  const state = tiers.emptyState('s')
  state.awaiting = [parkedAttempt('row:a1', 'first', 100), parkedAttempt('row:a2', 'second', 300)]
  assert.equal(countReview(state, routing, 'R1', 'reject').meta.outcome, 'retry')
  assert.deepEqual(state.tasks['users-pagination'].judged, ['row:a1', 'row:a2'])
  assert.equal(countReview(state, routing, 'R2', 'pass').meta.stillRejected, true)
})

test('a review counted from its parked row does not judge an attempt parked ahead of the row but after the review launched', () => {
  const routing = routingWith()
  const ctx = { routing, ccCost: false, projectDir: '' }
  const state = tiers.emptyState('s')
  const text = `${SESSION_HEAD}\nCC_TIERS_ROLE: reviewer\n${VERDICTS.reject}`
  const { kind, ...row } = tiers.agentReport('R', { role: 'reviewer', prompt: 'CC_TIERS_TASK: users-pagination\nreview it', at: 200 }, text)
  state.background.R = { role: 'reviewer', prompt: 'CC_TIERS_TASK: users-pagination\nreview it', at: 200 }
  state.awaiting = [parkedAttempt('row:a1', 'first', 100), parkedAttempt('row:a2', 'fixed while the review ran', 300), { ...row, parkedAt: 400 }]
  const [, , rejection] = tiers.prepareParked(ctx, tiers.peekAwaiting(state), {})
  assert.match(tiers.countParked(ctx, state, rejection), /counted a failure for users-pagination/)
  assert.deepEqual(state.tasks['users-pagination'].judged, ['row:a1'])
})

/** The SubagentStop output of one agent that stopped with `last` and no hand-back. */
const silentStop = (dir, env, agentId, role, name, stopActive) => {
  const file = path.join(dir, `${name}.jsonl`)
  writeFileSync(file, '')
  const stop = run('subagent_stop.mjs', { ...stopPayload(agentId, file, 'I ran out of turns.', stopActive), agent_type: `cc-tiers:${role}` }, env)
  assert.equal(stop.status, 0, stop.stderr)
  return stop.stdout ? JSON.parse(stop.stdout) : null
}

test('a background reviewer or writer that stops with no status is asked for its trailer once, and that stop is not counted', async () => {
  for (const [role, prompt, wording] of [['reviewer', REVIEW_PROMPT, /unconfirmed:/], ['implementer', WRITER_PROMPT, /CC_TIERS_VERIFY/]]) {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
    try {
      const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
      launchAgent(env, 'agent-a', role, prompt)
      const asked = silentStop(dir, env, 'agent-a', role, 'a1', false)
      assert.equal(asked.decision, 'block', role)
      assert.match(asked.reason, /CC_TIERS_STATUS/)
      assert.match(asked.reason, wording)
      const waiting = sessionState(dir)
      assert.equal(waiting.background['agent-a'].stops, undefined, 'the blocked stop is not an uncounted report')
      assert.deepEqual(waiting.pending, [])
      // The agent stops again with no trailer: it is not asked twice, and now the usual path registers it.
      assert.equal(silentStop(dir, env, 'agent-a', role, 'a2', false), null)
      assert.equal(sessionState(dir).background['agent-a'].stops, 1)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
})

test('SubagentStop does not block while a stop hook already continues the agent', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    launchAgent(env, 'agent-a', 'reviewer', REVIEW_PROMPT)
    assert.equal(silentStop(dir, env, 'agent-a', 'reviewer', 'a1', true), null)
    assert.equal(sessionState(dir).background['agent-a'].stops, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a foreground cc-tiers agent with no status is asked for its trailer once; a researcher, an untagged agent and a report with a status are not', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    assert.equal(silentStop(dir, env, 'agent-f', 'reviewer', 'f1', false).decision, 'block')
    assert.equal(silentStop(dir, env, 'agent-f', 'reviewer', 'f2', false), null, 'once per agent')
    assert.equal(silentStop(dir, env, 'agent-g', 'implementer', 'g1', true), null, 'not while continuing')
    assert.equal(silentStop(dir, env, 'agent-h', 'researcher', 'h1', false), null, 'a brief is not a verdict')
    const file = path.join(dir, 'k1.jsonl')
    writeFileSync(file, '')
    const withStatus = run('subagent_stop.mjs', { ...stopPayload('agent-k', file, trailer('reviewer', 'pass')), agent_type: 'cc-tiers:reviewer' }, env)
    assert.equal(withStatus.stdout, '')
    const other = run('subagent_stop.mjs', { ...stopPayload('agent-m', file, 'done'), agent_type: 'general-purpose' }, env)
    assert.equal(other.stdout, '')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a background reviewer with no status but a blocking finding is counted, not asked for a trailer', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    recordWriter(dir)
    launchAgent(env, 'agent-v', 'reviewer', REVIEW_PROMPT)
    const state = stopAgent(dir, env, 'agent-v', 'reviewer', 'v1', { handback: `${finding()}\n${trailer('reviewer', '')}` })
    assert.equal(state.tasks['users-pagination'].failures.length, 1)
    assert.deepEqual(state.asked, [])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Stop keeps asking for the verdict of a waiting review, naming its agent, for 3 blocks and then only tells the user', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    recordWriter(dir)
    launchAgent(env, 'agent-v', 'reviewer', REVIEW_PROMPT)
    stopAgent(dir, env, 'agent-v', 'reviewer', 'v1', { last: 'out of turns', stopActive: true })
    const stopOnce = (active) => {
      const proc = run('stop.mjs', { session_id: 'sess-1', hook_event_name: 'Stop', stop_hook_active: active }, env)
      assert.equal(proc.status, 0, proc.stderr)
      return proc.stdout ? JSON.parse(proc.stdout) : null
    }
    const first = stopOnce(false)
    assert.equal(first.decision, 'block')
    assert.match(first.reason, /SendMessage to agent-v/)
    for (const active of [true, true]) {
      const next = stopOnce(active)
      assert.equal(next.decision, 'block', 'still blocks while a stop hook continues Claude')
      assert.match(next.reason, /users-pagination by agent agent-v/)
    }
    const last = stopOnce(true)
    assert.equal(last.decision, undefined)
    assert.match(last.systemMessage, /agent-v/)
    assert.equal(stopOnce(false), null, 'nothing more after the user is told')

    // Its verdict arrives: the registration closes.
    const counted = stopAgent(dir, env, 'agent-v', 'reviewer', 'v2', { handback: `${finding()}\n${trailer('reviewer', 'fail')}` })
    assert.equal(counted.background['agent-v'], undefined)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Stop does not ask for a verdict of a writer or a researcher with no status', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    launchAgent(env, 'agent-w', 'implementer', WRITER_PROMPT)
    launchAgent(env, 'agent-r', 'researcher', RESEARCH_PROMPT)
    stopAgent(dir, env, 'agent-w', 'implementer', 'w1', { last: 'out of turns', stopActive: true })
    stopAgent(dir, env, 'agent-r', 'researcher', 'r1', { last: 'out of turns' })
    const proc = run('stop.mjs', { session_id: 'sess-1', hook_event_name: 'Stop', stop_hook_active: true }, env)
    assert.doesNotMatch(proc.stdout, /still has no verdict/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

/** One SubagentStop of an agent cc-tiers did not launch in the background, whose transcript holds `handback` (a report delivered through SubagentHandback) and whose last message is empty. */
function stopForeground(dir, env, agentId, role, handback) {
  const file = path.join(dir, `${agentId}.jsonl`)
  writeFileSync(file, [assistantRow([HANDBACK(handback)], `m-${agentId}`), HANDBACK_RESULT].join('\n'))
  const stop = run('subagent_stop.mjs', { ...stopPayload(agentId, file), agent_type: `cc-tiers:${role}` }, env)
  assert.equal(stop.status, 0, stop.stderr)
  return stop.stdout ? JSON.parse(stop.stdout) : null
}

test('a foreground reviewer or writer whose hand-back carries its status is not asked for a trailer, and one whose hand-back has none is', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    for (const [role, agentId] of [['reviewer', 'agent-f'], ['checker', 'agent-c'], ['implementer', 'agent-g']]) {
      assert.equal(stopForeground(dir, env, agentId, role, trailer(role, 'pass')), null, `${role} with a status in its hand-back`)
    }
    assert.deepEqual(sessionState(dir).asked, [])
    const asked = stopForeground(dir, env, 'agent-h', 'reviewer', trailer('reviewer', ''))
    assert.equal(asked.decision, 'block')
    assert.match(asked.reason, /CC_TIERS_STATUS/)
    assert.deepEqual(sessionState(dir).asked, ['agent-h'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Stop stops asking for a silent review once its task has a counted review or is done, and keeps asking while it awaits one', async () => {
  for (const settle of ['a later review passes', 'a later review rejects', 'the task is done']) {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
    try {
      const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
      recordWriter(dir)
      launchAgent(env, 'agent-v', 'reviewer', REVIEW_PROMPT)
      stopAgent(dir, env, 'agent-v', 'reviewer', 'v1', { last: 'out of turns', stopActive: true })
      const stopOnce = () => run('stop.mjs', { session_id: 'sess-1', hook_event_name: 'Stop', stop_hook_active: false }, env).stdout
      assert.match(stopOnce(), /still has no verdict/, `${settle}: awaiting before it settles`)
      if (settle === 'the task is done') {
        const file = tiers.sessionPath(path.join(dir, 'data'), 'sess-1')
        const state = tiers.loadState(file, 'sess-1')
        state.log['users-pagination'].status = 'done'
        tiers.saveState(file, state)
      } else {
        // The orchestrator ran the review again, as the silent one's message advises.
        launchAgent(env, 'agent-w', 'reviewer', REVIEW_PROMPT)
        const verdict = settle === 'a later review passes' ? 'pass' : 'fail'
        stopAgent(dir, env, 'agent-w', 'reviewer', 'w1', { handback: trailer('reviewer', verdict) })
        assert.equal(sessionState(dir).log['users-pagination'].reviews.length, 1, settle)
      }
      assert.doesNotMatch(stopOnce(), /agent-v/, settle)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
})

test('SubagentStop of a foreground reviewer waits for a hand-back the transcript has not written yet, and does not ask for a trailer once it holds a status', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    const file = path.join(dir, 'f1.jsonl')
    writeFileSync(file, '')
    const child = spawn(process.execPath, [path.join(ROOT, 'hooks', 'subagent_stop.mjs')], { env, stdio: ['pipe', 'pipe', 'pipe'] })
    let out = ''
    child.stdout.on('data', (chunk) => (out += chunk))
    child.stdin.end(JSON.stringify({ ...stopPayload('agent-f', file, ''), agent_type: 'cc-tiers:reviewer' }))
    setTimeout(() => writeFileSync(file, [assistantRow([HANDBACK(trailer('reviewer', 'pass'))], 'm-f1'), HANDBACK_RESULT].join('\n')), 300)
    const code = await new Promise((resolve) => child.on('close', resolve))
    assert.equal(code, 0)
    assert.equal(out, '')
    assert.deepEqual(sessionState(dir).asked, [])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

const { renderReport } = await import(pathToFileURL(path.join(ROOT, 'hooks', 'report.mjs')).href)
const DEFER_SPEC = 'CC_TIERS_SPEC_BEGIN\nCriteria:\n- The list is paginated (request)\nCC_TIERS_SPEC_END'
const DEFER_GATE = { status: 'pass', verified: ['npm test'], flaky: [], unverified: [], failure: null, cached: [] }
const DEFERRED_MESSAGE = /its review is deferred to final-gate/

/** Delegações e relatórios de uma sessão por checkDelegation, applyEvent (ou processReport) e logReport, como os hooks fazem. */
function deferSession(user = {}) {
  const routing = tiers.mergeRouting(DEFAULTS, null, user)
  const state = tiers.emptyState('s')
  let ids = 0
  const promptFor = (task, role, tier, body = `Add pagination to src/${task}.js`) =>
    `CC_TIERS_TASK: ${task}\nCC_TIERS_TIER: ${tier}\nCC_TIERS_ROLE: ${role}\nCC_TIERS_RESEARCH: none - local change\n${DEFER_SPEC}\n${body}`
  const delegate = (task, role = 'implementer', tier = 'sonnet', body) => tiers.checkDelegation(state, { subagent_type: `cc-tiers:${role}`, prompt: promptFor(task, role, tier, body) }, routing)
  const apply = (task, role = 'implementer', tier = 'sonnet', status = 'pass', { body, gate = DEFER_GATE, extra = ['CC_TIERS_CRITERION: C1 pass - looked fine'], launchedAt, workspace, emit = false } = {}) => {
    const id = `e${(ids += 1)}`
    const review = role === 'reviewer' || role === 'checker'
    const text = [`CC_TIERS_TASK: ${task}`, `CC_TIERS_TIER: ${tier}`, `CC_TIERS_ROLE: ${role}`, ...(review ? [] : [...extra, 'CC_TIERS_VERIFY: npm test']), `CC_TIERS_STATUS: ${status}`, `CC_TIERS_REASON: ${status === 'fail' ? 'the last page repeats the first' : 'done'}`].join('\n')
    const event = { kind: 'report', id, tool_use_id: id, session_id: 's', role, prompt: promptFor(task, role, tier, body), text, error: '', ...(review ? {} : { gate }), ...(launchedAt ? { launchedAt } : {}), ...(workspace ? { workspace } : {}) }
    if (emit) return [tiers.processReport({ routing, ccCost: false, projectDir: '', dataDir: '' }, state, event), tiers.takePending(state)].filter(Boolean).join('\n')
    const done = tiers.applyEvent(state, event, routing)
    tiers.logReport(state, done.meta)
    return done
  }
  const pass = (task, role = 'implementer', tier = 'sonnet', options = {}) => {
    assert.equal(delegate(task, role, tier, options.body).deny, '', task)
    return apply(task, role, tier, 'pass', options)
  }
  return { routing, state, delegate, apply, pass }
}

test('deferred review: a clean first Sonnet or Haiku pass at low or medium risk waits for final-gate instead of its own review, and is not verified', () => {
  for (const [name, user, role, tier, risk, body] of [
    ['a low-risk Sonnet pass', {}, 'implementer', 'sonnet', 'low', undefined],
    ['a medium-risk Sonnet pass', {}, 'implementer', 'sonnet', 'medium', 'Add pagination to src/users.js; maybe also the footer'],
    ['a Haiku pass under cheap', { review_policy: 'cheap' }, 'worker', 'haiku', 'low', undefined],
  ]) {
    const run = deferSession(user)
    const done = run.pass('paging', role, tier, { body })
    assert.equal(done.meta.outcome, 'deferred', name)
    assert.match(done.message, new RegExp(`Task paging passed on ${tier} and its review is deferred to final-gate \\(${risk} risk, the gate verified every command\\)\\. It is not verified until a review covers it\\.`), name)
    assert.match(done.message, /send the whole integrated diff to cc-tiers:reviewer under CC_TIERS_TASK: final-gate; when it is the only writer task of the request, send it to review under its own slug instead/, name)
    assert.doesNotMatch(done.message, /cc-tiers completion: paging verified|Send the result to/, name)
    assert.equal(done.meta.completion, undefined, name)
    assert.equal(run.state.tasks.paging, undefined, `${name}: it leaves the open attempts`)
    assert.equal(run.state.deferred.paging.tier, tier, name)
    assert.ok(run.state.contracts.paging && run.state.evidence.paging, `${name}: contract and evidence wait for the review`)
    assert.equal(run.state.log.paging.status, 'deferred', name)
    assert.equal(run.state.log.paging.completion, 'unverified', name)
  }
})

test('deferred review: high or critical risk, a review keyword, a touched sensitive file, an earlier failure, an unclean gate and an Opus writer keep their own review', () => {
  const sensitive = { changed: ['.env'], sensitive: [{ file: '.env', why: 'environment file' }], outOfScope: [] }
  const cases = [
    ['high risk', { body: 'Persist the page size in the database from src/users.js' }],
    ['critical risk', { body: 'CC_TIERS_APPROVED: user - agreed\nFix the redirect in src/auth/login.js' }],
    ['a review keyword', { body: 'Add pagination to src/users.js; it also reads the authentication header' }],
    ['a sensitive file touched', { workspace: sensitive }],
    ['a flaky gate', { gate: { ...DEFER_GATE, flaky: ['npm test'] } }],
    ['an unverified command', { gate: { ...DEFER_GATE, unverified: [{ raw: 'npm run lint', reason: 'budget exhausted: npm run lint' }] } }],
    ['an Opus writer', { role: 'architect', tier: 'opus' }],
  ]
  for (const [name, { role = 'implementer', tier = 'sonnet', ...options }] of cases) {
    const run = deferSession()
    const done = run.pass('paging', role, tier, options)
    assert.equal(done.meta.outcome, 'review', name)
    assert.match(done.message, /Send the result to cc-tiers:reviewer \(Opus\)/, name)
    assert.equal(run.state.deferred?.paging, undefined, name)
  }
  // Falha anterior na tarefa: a nova tentativa mantém a revisão própria.
  const run = deferSession()
  assert.equal(run.delegate('paging').deny, '')
  assert.equal(run.apply('paging', 'implementer', 'sonnet', 'fail').meta.outcome, 'retry')
  assert.equal(run.delegate('paging', 'implementer', 'sonnet', 'Add pagination to src/paging.js\nFix: the last page').deny, '')
  const retry = run.apply('paging')
  assert.equal(retry.meta.outcome, 'review')
  assert.match(retry.message, /Send the result to cc-tiers:reviewer \(Opus\)/)
})

test('deferred review: review_policy always and never are unchanged, and adaptive_review off turns deferral off too', () => {
  for (const [name, user, outcome, message] of [
    ['review_policy always', { review_policy: 'always' }, 'review', /Send the result to cc-tiers:reviewer \(Opus\)/],
    ['adaptive_review off', { adaptive_review: 'off' }, 'review', /Send the result to cc-tiers:reviewer \(Opus\)/],
    ['review_policy never', { review_policy: 'never' }, 'pass', /Review policy is never and no review is due/],
  ]) {
    const run = deferSession(user)
    const done = run.pass('paging')
    assert.equal(done.meta.outcome, outcome, name)
    assert.match(done.message, message, name)
    assert.doesNotMatch(done.message, DEFERRED_MESSAGE, name)
  }
})

test('deferred review: two writers deferred, the second changing a file of the first, then one final-gate pass finishes both as verified', () => {
  const run = deferSession()
  assert.equal(run.pass('list-a', 'implementer', 'sonnet', { body: 'Add pagination to src/users.js' }).meta.outcome, 'deferred')
  assert.equal(run.pass('list-b', 'implementer', 'sonnet', { body: 'Add sorting to src/users.js' }).meta.outcome, 'deferred')
  assert.deepEqual(Object.keys(run.state.deferred).sort(), ['list-a', 'list-b'])
  const gate = run.apply('final-gate', 'reviewer', 'opus', 'pass', { emit: true })
  assert.match(gate, /final-gate covered list-a, list-b, whose review was deferred to it:/)
  assert.match(gate, /cc-tiers completion: list-a verified on sonnet, low risk/)
  assert.match(gate, /cc-tiers completion: list-b verified on sonnet, low risk/)
  assert.deepEqual(run.state.deferred, {})
  for (const task of ['list-a', 'list-b']) {
    assert.equal(run.state.log[task].status, 'done', task)
    assert.equal(run.state.log[task].finished, 'sonnet', task)
    assert.equal(run.state.log[task].completion, 'verified', task)
    assert.deepEqual(run.state.log[task].reviews, ['reviewer'], task)
    assert.equal(run.state.contracts[task], undefined, task)
    assert.ok(run.state.events.some((event) => event.type === 'task.passed' && event.task === task && event.status === 'verified'), task)
  }
})

test('deferred review: a final-gate launched before a task was deferred does not finish it', () => {
  const run = deferSession()
  const before = Date.now() - 60000
  assert.equal(run.pass('list-a').meta.outcome, 'deferred')
  const early = run.apply('final-gate', 'reviewer', 'opus', 'pass', { launchedAt: before })
  assert.equal(early.meta.outcome, 'pass')
  assert.doesNotMatch(early.message, /final-gate covered/)
  assert.ok(run.state.deferred['list-a'])
  assert.equal(run.state.log['list-a'].status, 'deferred')
  const later = run.apply('final-gate', 'reviewer', 'opus', 'pass')
  assert.match(later.message, /final-gate covered list-a/)
  assert.equal(run.state.log['list-a'].status, 'done')
})

test('deferred review: a final-gate rejection finishes nothing; the slug sent back to its writer counts one failure at its tier and then gets its own review', () => {
  const run = deferSession()
  assert.equal(run.pass('list-a').meta.outcome, 'deferred')
  assert.equal(run.pass('list-b').meta.outcome, 'deferred')
  const rejected = run.apply('final-gate', 'reviewer', 'opus', 'fail')
  assert.equal(rejected.meta.outcome, 'retry')
  assert.deepEqual(Object.keys(run.state.deferred).sort(), ['list-a', 'list-b'], 'a rejection finishes nothing')
  // O achado está no arquivo de list-a: o orquestrador devolve a list-a.
  const reopened = run.delegate('list-a', 'implementer', 'sonnet', 'Add pagination to src/list-a.js\nFinal-gate finding: the last page repeats the first')
  assert.equal(reopened.deny, '')
  assert.match(reopened.context, /final-gate rejected the integrated diff after list-a was deferred to it, so this delegation reopens list-a and counts that rejection as its failure/)
  assert.match(reopened.context, /Retry on sonnet/)
  assert.deepEqual(run.state.tasks['list-a'].failures, ['sonnet/reviewer: final-gate rejected the integrated diff: the last page repeats the first'])
  assert.equal(run.state.log['list-a'].failures, 1)
  assert.equal(run.state.deferred['list-a'], undefined)
  const retry = run.apply('list-a')
  assert.equal(retry.meta.outcome, 'review', 'its history now blocks a second deferral')
  assert.match(retry.message, /Send the result to cc-tiers:reviewer \(Opus\)/)
  assert.equal(run.apply('list-a', 'reviewer', 'opus', 'pass').meta.outcome, 'pass')
  // O final-gate aprovado depois cobre list-b, ainda adiada, e deixa list-a, concluída pela revisão própria.
  const gate = run.apply('final-gate', 'reviewer', 'opus', 'pass')
  assert.match(gate.message, /final-gate covered list-b, whose review/)
  assert.equal(run.state.log['list-b'].status, 'done')
  assert.equal(run.state.log['list-a'].failures, 1)
  // Slug delegado de novo sem reprovação do final-gate depois do adiamento reabre sem falha.
  const fresh = deferSession()
  assert.equal(fresh.pass('list-c').meta.outcome, 'deferred')
  assert.doesNotMatch(fresh.delegate('list-c', 'implementer', 'sonnet', 'Add pagination to src/list-c.js\nAlso the footer').context, /counts that rejection/)
  assert.equal(fresh.state.tasks['list-c'], undefined)
  assert.equal(fresh.state.deferred['list-c'], undefined)
  assert.equal(fresh.apply('list-c').meta.outcome, 'review')
})

test('deferred review: a review under the task\'s own slug is its review: a pass finishes it verified, a rejection is a failure of the tier that wrote it', () => {
  const run = deferSession()
  assert.equal(run.pass('paging').meta.outcome, 'deferred')
  const reviewed = run.apply('paging', 'reviewer', 'opus', 'pass')
  assert.equal(reviewed.meta.outcome, 'pass')
  assert.match(reviewed.message, /Task paging passed Opus review/)
  assert.match(reviewed.message, /cc-tiers completion: paging verified on sonnet, low risk/)
  assert.equal(run.state.deferred.paging, undefined)
  assert.equal(run.state.log.paging.status, 'done')

  const rejected = deferSession()
  assert.equal(rejected.pass('paging').meta.outcome, 'deferred')
  const failed = rejected.apply('paging', 'reviewer', 'opus', 'fail')
  assert.equal(failed.meta.outcome, 'retry')
  assert.equal(failed.meta.tier, 'sonnet')
  assert.deepEqual(rejected.state.tasks.paging.failures, ['sonnet/reviewer: the last page repeats the first'])
  assert.equal(rejected.state.deferred.paging, undefined)
  assert.equal(rejected.delegate('paging', 'implementer', 'sonnet', 'Add pagination to src/paging.js\nFix: the last page').deny, '')
  assert.equal(rejected.apply('paging').meta.outcome, 'review')
})

test('deferred review: a path whose only sensitive word is ambiguous never starts on Haiku and never ends unreviewed, and stays below critical', () => {
  const typo = 'fix typo in app/Http/Middleware/SessionGuard.php'
  const routing = tiers.mergeRouting(DEFAULTS, null, {})
  const decided = tiers.decideTier(typo, routing)
  assert.equal(decided.tier, 'sonnet')
  assert.equal(decided.because, 'ambiguous')
  assert.equal(decided.risk.level, 'medium')
  assert.equal(tiers.lightHint(typo, routing), '', 'no light path for it')
  const body = typo
  // O worker ouve que é trabalho de Sonnet; o implementer não precisa de aprovação do contrato nem começa no Opus.
  const worker = deferSession({ review_policy: 'cheap' })
  assert.match(worker.delegate('guard', 'worker', 'haiku', body).context, /looks like Sonnet work because a file it edits may be sensitive \(ambiguous word in path, no other signal: app\/Http\/Middleware\/SessionGuard\.php\)/)
  const cases = [
    ['risky', {}, 'deferred'],
    ['cheap', { review_policy: 'cheap' }, 'deferred'],
    ['risky, adaptive off', { adaptive_review: 'off' }, 'review'],
    ['cheap, adaptive off', { review_policy: 'cheap', adaptive_review: 'off' }, 'review'],
    ['always', { review_policy: 'always' }, 'review'],
  ]
  for (const [name, user, outcome] of cases) {
    for (const extra of [['CC_TIERS_CRITERION: C1 pass - looked fine'], ['CC_TIERS_CRITERION: C1 pass - looked fine', 'CC_TIERS_REVIEW: skip']]) {
      const run = deferSession(user)
      const done = run.pass('guard', 'implementer', 'sonnet', { body, extra })
      assert.equal(run.state.log.guard.risk, 'medium', name)
      assert.equal(done.meta.outcome, outcome, `${name} ${extra.length}`)
      assert.notEqual(done.meta.completion?.status, 'verified', name)
      if (outcome === 'review') assert.match(done.message, /Review cannot be skipped: a file it edits has a path word that may name sensitive code/, name)
    }
  }
  // Haiku enviado mesmo assim recebe o checker, ou o final-gate sob cheap, nunca nenhuma revisão.
  const haiku = deferSession({ review_policy: 'cheap', adaptive_review: 'off' })
  const sent = haiku.pass('guard', 'worker', 'haiku', { body })
  assert.equal(sent.meta.outcome, 'review')
  assert.match(sent.message, /Send the result to cc-tiers:checker \(Sonnet\)/)
  // Todo critério provado por comando ainda não deixa pular a revisão.
  const proven = deferSession()
  const provenSpec = 'Add pagination.\nCC_TIERS_SPEC_BEGIN\nChecks:\n- `npm test` passes\nCC_TIERS_SPEC_END'
  assert.equal(proven.delegate('guard', 'implementer', 'sonnet', `${body}\n${provenSpec}`).deny, '')
  const skipped = proven.apply('guard', 'implementer', 'sonnet', 'pass', { body: `${body}\n${provenSpec}`, extra: ['CC_TIERS_CRITERION: C1 pass - shown by npm test', 'CC_TIERS_CRITERION: C2 pass - npm test passes'] })
  assert.equal(skipped.meta.outcome, 'deferred')
  assert.doesNotMatch(skipped.message, /review skipped/)
  // review_policy never continua o único jeito de pular.
  assert.equal(deferSession({ review_policy: 'never' }).pass('guard', 'implementer', 'sonnet', { body }).meta.outcome, 'pass')
})

test('deferred review: a session that ends with a deferred task and no final-gate shows it unverified and the Stop hook reminds once', async () => {
  const flow = deferSession()
  assert.equal(flow.pass('list-a').meta.outcome, 'deferred')
  const rendered = renderReport([flow.state])
  assert.match(rendered, /\| list-a \|[^\n]*\| review deferred to final-gate, which did not run \|[^\n]*\| unverified \| low \|/)
  assert.doesNotMatch(rendered, /\| verified \|/)
  assert.match(tiers.openWork(flow.state), /list-a unverified: review deferred to final-gate, which did not run/)

  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const env = { ...hookEnv(dir), CLAUDE_PLUGIN_OPTION_VERIFY: 'off' }
    const file = tiers.sessionPath(path.join(dir, 'data'), 'sess-1')
    mkdirSync(path.dirname(file), { recursive: true })
    tiers.saveState(file, { ...flow.state, session_id: 'sess-1', active: { other: { role: 'implementer', files: ['src/x.js'], isolated: false, since: Date.now() } }, background: { 'agent-w': { role: 'implementer', prompt: 'CC_TIERS_TASK: other\nwork', at: Date.now() } } })
    const stopOnce = (active = false) => {
      const proc = run('stop.mjs', { session_id: 'sess-1', hook_event_name: 'Stop', stop_hook_active: active }, env)
      assert.equal(proc.status, 0, proc.stderr)
      return proc.stdout ? JSON.parse(proc.stdout) : null
    }
    assert.doesNotMatch(JSON.stringify(stopOnce()), /final-gate is due/, 'not while a writer runs')
    const idle = sessionState(dir)
    idle.active = {}
    idle.background = {}
    tiers.saveState(file, idle)
    const first = stopOnce(true)
    assert.equal(first.decision, 'block', 'it blocks even while a stop hook continues Claude')
    assert.match(first.reason, /cc-tiers: final-gate is due before the final report\. list-a passed its gate with the review deferred to final-gate, so it is not verified yet\./)
    assert.equal(stopOnce(), null, 'once for the same deferred tasks')
    const more = sessionState(dir)
    more.deferred['list-b'] = { tier: 'haiku', at: Date.now() }
    tiers.saveState(file, more)
    assert.match(stopOnce().reason, /list-a, list-b passed their gates/, 'a changed set reminds again')
    assert.equal(stopOnce(), null)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('deferred review: a writer report cc-tiers does not count (an API error, no status) leaves the deferral, and final-gate still settles the task', () => {
  for (const [name, event] of [
    ['an API error', { kind: 'error', error: 'API Error: 529 overloaded', text: '' }],
    ['a report with no status', { kind: 'report', error: '', text: 'CC_TIERS_TASK: list-a\nCC_TIERS_ROLE: implementer\nI ran out of turns.' }],
  ]) {
    const run = deferSession()
    assert.equal(run.pass('list-a').meta.outcome, 'deferred', name)
    const ignored = tiers.applyEvent(run.state, { id: `x-${name}`, tool_use_id: `x-${name}`, session_id: 's', role: 'implementer', prompt: 'CC_TIERS_TASK: list-a\nCC_TIERS_ROLE: implementer\nAdd pagination.', ...event }, run.routing)
    tiers.logReport(run.state, ignored.meta)
    assert.match(ignored.message, /did not count/, name)
    assert.ok(run.state.deferred['list-a'], `${name}: still deferred`)
    assert.match(tiers.finalGateReminder(run.state), /list-a passed its gate/, name)
    assert.match(run.apply('final-gate', 'reviewer', 'opus', 'pass').message, /final-gate covered list-a/, name)
    assert.equal(run.state.log['list-a'].completion, 'verified', name)
  }
})

test('deferred review: the final-gate reminder stays silent, and marks nothing, while a review awaits its verdict, a researcher runs or a writer report waits for its gate', () => {
  const cases = [
    ['a final-gate review with no verdict', (run) => {
      const silent = tiers.applyEvent(run.state, { kind: 'report', id: 'g1', agent_id: 'agent-g', tool_use_id: 'g1', session_id: 's', role: 'reviewer', prompt: 'CC_TIERS_TASK: final-gate\nReview the diff.', text: 'CC_TIERS_TASK: final-gate\nOut of turns.', error: '' }, run.routing)
      assert.match(silent.message, /finished without CC_TIERS_STATUS/)
      assert.equal(run.state.background['agent-g'].stops, 1)
      assert.equal(tiers.reviewVerdictAsks(run.state).asks.length, 1)
      return () => tiers.logReport(run.state, tiers.applyEvent(run.state, { kind: 'report', id: 'g2', agent_id: 'agent-g', tool_use_id: 'g2', session_id: 's', role: 'reviewer', prompt: 'CC_TIERS_TASK: final-gate\nReview the diff.', text: 'CC_TIERS_TASK: final-gate\nCC_TIERS_STATUS: fail\nCC_TIERS_REASON: the footer overlaps', error: '' }, run.routing).meta)
    }],
    ['a running background researcher', (run) => {
      tiers.applyEvent(run.state, { kind: 'background', agent_id: 'agent-r', role: 'researcher', prompt: 'CC_TIERS_TASK: list-b\nResearch it.', session_id: 's' }, run.routing)
      return () => { run.state.background['agent-r'].stops = 1 }
    }],
    ['a writer report parked for its Stop gate', (run) => {
      run.state.awaiting.push({ id: 'p1', role: 'dispatcher', text: 'CC_TIERS_TASK: list-b\nCC_TIERS_STATUS: pass', parkedAt: Date.now() })
      return () => { run.state.awaiting = [] }
    }],
  ]
  for (const [name, open] of cases) {
    const run = deferSession()
    assert.equal(run.pass('list-a').meta.outcome, 'deferred', name)
    const close = open(run)
    assert.equal(tiers.finalGateReminder(run.state), '', name)
    assert.equal(run.state.deferredReminded, undefined, `${name}: nothing marked while silent`)
    close()
    assert.match(tiers.finalGateReminder(run.state), /final-gate is due before the final report\. list-a passed its gate/, `${name}: it reminds once that ends`)
  }
})

test('deferred review: a slug reopened with no rejection is open work again, and a task that depends on it waits', () => {
  const run = deferSession()
  assert.equal(run.pass('list-a').meta.outcome, 'deferred')
  const dependent = (task) => run.delegate(task, 'implementer', 'sonnet', `CC_TIERS_DEPENDS: list-a\nAdd sorting to src/${task}.js`)
  assert.equal(dependent('list-b').deny, '', 'a deferred dependency already passed its gate')
  assert.equal(run.apply('list-b').meta.outcome, 'deferred')
  assert.equal(run.delegate('list-a', 'implementer', 'sonnet', 'Add pagination to src/list-a.js\nAlso the footer').deny, '')
  assert.equal(run.state.log['list-a'].status, 'open')
  assert.doesNotMatch(renderReport([run.state]), /\| list-a \|[^\n]*review deferred to final-gate/)
  assert.match(dependent('list-c').deny, /depends on list-a, which has not passed yet/)
})

test('deferred review: a final-gate that began before the deferral and rejected after it charges no failure to the task', () => {
  const run = deferSession()
  const launchedAt = Date.now() - 50000
  assert.equal(run.pass('list-a').meta.outcome, 'deferred')
  assert.equal(run.apply('final-gate', 'reviewer', 'opus', 'fail', { launchedAt }).meta.outcome, 'retry')
  assert.equal(run.state.tasks['final-gate'].rejectedLaunch, launchedAt)
  const reopened = run.delegate('list-a', 'implementer', 'sonnet', 'Add pagination to src/list-a.js\nFinal-gate finding: the footer')
  assert.doesNotMatch(reopened.context, /counts that rejection/)
  assert.equal(run.state.tasks['list-a'], undefined)
  assert.equal(run.state.log['list-a'].failures, 0)
})

test('deferred review: the failure counted at reopening is learned and reported like a review rejection, settled tasks count as reviewed, and cheap keeps its own cycle after it', async () => {
  const { summarize } = await import(pathToFileURL(path.join(ROOT, 'hooks', 'insights.mjs')).href)
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-status-'))
  try {
    const run = deferSession({ review_policy: 'cheap' })
    const body = 'Add pagination to src/list-a.js'
    assert.equal(tiers.checkDelegation(run.state, { subagent_type: 'cc-tiers:worker', prompt: `CC_TIERS_TASK: list-a\nCC_TIERS_TIER: haiku\nCC_TIERS_ROLE: worker\nCC_TIERS_RESEARCH: none - local change\n${DEFER_SPEC}\n${body}` }, run.routing, { projectDir: dir }).deny, '')
    assert.equal(run.apply('list-a', 'worker', 'haiku', 'pass', { body }).meta.outcome, 'deferred')
    assert.equal(run.pass('list-b').meta.outcome, 'pass', 'cheap gives an ordinary Sonnet pass no review')
    assert.equal(run.apply('final-gate', 'reviewer', 'opus', 'fail', { emit: true }) !== '', true)
    const reopened = tiers.checkDelegation(run.state, { subagent_type: 'cc-tiers:worker', prompt: `CC_TIERS_TASK: list-a\nCC_TIERS_TIER: haiku\nCC_TIERS_ROLE: worker\nCC_TIERS_RESEARCH: none - local change\n${DEFER_SPEC}\n${body}\nFinal-gate finding: the last page` }, run.routing, { projectDir: dir })
    assert.match(reopened.context, /follows the normal cycle of review policy cheap, with no second deferral/)
    assert.match(reopened.context, /cc-tiers recorded a Haiku failure for list-a/)
    assert.equal(tiers.loadHistory(tiers.historyPath(dir)).entries.length, 1)
    const own = run.state.events.filter((event) => event.task === 'list-a')
    assert.ok(own.some((event) => event.type === 'review.done' && event.outcome === 'retry'))
    assert.ok(own.some((event) => event.type === 'failure.diagnosed'))
    assert.equal(run.state.log['list-a'].failures, 1)
    assert.deepEqual(run.state.log['list-a'].reviews, ['reviewer'])
    // Depois da reabertura, cheap dá ao Haiku o checker, não um segundo adiamento.
    const retry = run.apply('list-a', 'worker', 'haiku', 'pass', { body })
    assert.equal(retry.meta.outcome, 'review')
    assert.match(retry.message, /Send the result to cc-tiers:checker \(Sonnet\)/)

    // Tarefa concluída pelo final-gate emite uma vez o evento de revisão, e o insights a conta como revisada.
    const flow = deferSession()
    assert.equal(flow.pass('list-c').meta.outcome, 'deferred')
    assert.equal(flow.pass('list-d').meta.outcome, 'deferred')
    flow.apply('final-gate', 'reviewer', 'opus', 'pass', { emit: true })
    for (const task of ['list-c', 'list-d']) assert.equal(flow.state.events.filter((event) => event.type === 'review.done' && event.task === task).length, 1, task)
    const summary = summarize(flow.state.events.map((event) => ({ ...event, session: 's' })))
    assert.equal(summary.stages.review.paid, 3, 'final-gate and the two tasks it covered')
    assert.equal(summary.stages.review.skipped, 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('deferred review: a task deferred in a session and covered by final-gate in its fork ends verified in the combined report, in any file order', () => {
  const parent = deferSession()
  assert.equal(parent.pass('list-a').meta.outcome, 'deferred')
  const fork = deferSession()
  for (const key of ['tasks', 'log', 'contracts', 'evidence', 'deferred']) fork.state[key] = structuredClone(parent.state[key])
  // O adiamento da sessão mãe é anterior à conclusão no fork; a data fixa tira o empate no mesmo milissegundo.
  parent.state.log['list-a'].updated = '2026-01-01T00:00:00.000Z'
  assert.match(fork.apply('final-gate', 'reviewer', 'opus', 'pass').message, /final-gate covered list-a/)
  for (const states of [[parent.state, fork.state], [fork.state, parent.state]]) {
    const rendered = renderReport(states)
    assert.match(rendered, /\| list-a \|[^\n]*\| done on sonnet \|[^\n]*\| verified \|/)
    assert.doesNotMatch(rendered, /review deferred to final-gate/)
  }
  // A sessão mãe não vê o fork: o lembrete dela ainda nomeia a tarefa, pois ali o final-gate não rodou.
  assert.match(tiers.finalGateReminder(parent.state), /list-a passed its gate/)
})

test('deferred review: a slug that finished verified in an old session and is deferred again in a new one is unverified in the combined report, in any file order', () => {
  const old = deferSession()
  old.pass('list-a')
  assert.match(old.apply('final-gate', 'reviewer', 'opus', 'pass').message, /final-gate covered list-a/)
  old.state.log['list-a'].updated = '2026-01-01T00:00:00.000Z'
  const fresh = deferSession()
  assert.equal(fresh.pass('list-a').meta.outcome, 'deferred')
  for (const states of [[old.state, fresh.state], [fresh.state, old.state]]) {
    const rendered = renderReport(states)
    assert.match(rendered, /\| list-a \|[^\n]*review deferred to final-gate, which did not run[^\n]*\| unverified \|/)
    assert.doesNotMatch(rendered, /\| list-a \|[^\n]*\| verified \|/)
  }
  // No empate de data fica a adiada: o relatório erra para unverified.
  old.state.log['list-a'].updated = fresh.state.log['list-a'].updated
  for (const states of [[old.state, fresh.state], [fresh.state, old.state]]) assert.match(renderReport(states), /\| list-a \|[^\n]*\| unverified \|/)
})

test('deferred review: a refused delegation of a deferred slug leaves it deferred, so final-gate still settles it', () => {
  const run = deferSession()
  assert.equal(run.pass('list-a').meta.outcome, 'deferred')
  // Sem o modo de escrita guardado (estado de versão anterior), a tarefa segue o modo atual da sessão.
  delete run.state.log['list-a'].writer
  const opusWriter = tiers.mergeRouting(DEFAULTS, null, { writer: 'opus' })
  const prompt = `CC_TIERS_TASK: list-a\nCC_TIERS_RESEARCH: none - local change\n${DEFER_SPEC}\nAdd pagination to src/list-a.js`
  const refused = tiers.checkDelegation(run.state, { subagent_type: 'cc-tiers:implementer', prompt }, opusWriter)
  assert.match(refused.deny, /writer mode is opus/)
  assert.ok(run.state.deferred['list-a'], 'the deferral is back')
  assert.equal(run.state.log['list-a'].status, 'deferred')
  assert.match(tiers.finalGateReminder(run.state), /list-a passed its gate/)
  assert.match(run.apply('final-gate', 'reviewer', 'opus', 'pass').message, /final-gate covered list-a/)
  assert.equal(run.state.log['list-a'].completion, 'verified')
})
