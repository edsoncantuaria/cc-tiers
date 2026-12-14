import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tiers = await import(pathToFileURL(path.join(ROOT, 'hooks', 'cc_tiers.mjs')).href)
const { renderReport } = await import(pathToFileURL(path.join(ROOT, 'hooks', 'report.mjs')).href)

const attempt = (task, status, extra = '') => `CC_TIERS_TASK: ${task}\nCC_TIERS_TIER: opus\nCC_TIERS_ROLE: orchestrator\nCC_TIERS_STATUS: ${status}\nCC_TIERS_REVIEW: skip\nCC_TIERS_REASON: done${extra}`
const row = (text, id) => JSON.stringify({ type: 'assistant', uuid: `u${id}`, message: { id: `m${id}`, model: 'claude-opus-4-5', usage: { input_tokens: 5 }, content: [{ type: 'text', text }] } })

// Um projeto com um check que passa, uma sessão com o estado dado e o transcript com os relatórios do orquestrador.
async function session(reports, preset = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-out-'))
  const project = path.join(dir, 'project')
  mkdirSync(project)
  writeFileSync(path.join(project, 'ok.mjs'), 'process.exit(0)\n')
  const transcript = path.join(dir, 'main.jsonl')
  writeFileSync(transcript, `${reports.map((text, index) => row(text, index + 1)).join('\n')}\n`)
  mkdirSync(path.join(dir, 'data'))
  const file = path.join(dir, 'data', 'session-sess-1.json')
  writeFileSync(file, JSON.stringify({ ...tiers.emptyState('sess-1'), ...preset }))
  const env = { ...process.env, CLAUDE_PLUGIN_ROOT: ROOT, CLAUDE_PLUGIN_DATA: path.join(dir, 'data'), CLAUDE_PLUGIN_OPTION_VERIFY_ALLOW: 'node ok.mjs', CC_TIERS_CC_COST: '0', HOME: path.join(dir, 'home') }
  delete env.CLAUDE_PROJECT_DIR
  const run = (payload) => {
    const proc = spawnSync(process.execPath, [path.join(ROOT, 'hooks', 'stop.mjs')], { input: JSON.stringify({ session_id: 'sess-1', transcript_path: transcript, cwd: project, ...payload }), encoding: 'utf8', env })
    assert.equal(proc.status, 0, proc.stderr)
    return proc.stdout ? JSON.parse(proc.stdout) : {}
  }
  return { dir, run, stop: (extra = {}) => run({ hook_event_name: 'Stop', stop_hook_active: false, ...extra }), prompt: () => run({ hook_event_name: 'UserPromptSubmit', prompt: 'go on' }), state: () => JSON.parse(readFileSync(file, 'utf8')) }
}

const PASS = attempt('list-a', 'pass', '\nCC_TIERS_VERIFY: node ok.mjs')

test('Stop: a task that finished and nothing else does not block; the user gets one summary line and the model its text at the next prompt, once', async () => {
  const s = await session([PASS])
  try {
    const out = s.stop()
    assert.equal(out.decision, undefined)
    assert.equal(out.reason, undefined)
    assert.equal(out.systemMessage, 'cc-tiers: list-a verified · opus')
    assert.doesNotMatch(out.systemMessage, /Criterion|completion:/)
    const queued = s.state().notes.join('\n')
    assert.match(queued, /cc-tiers gate: list-a verified: node ok\.mjs/)
    assert.match(queued, /cc-tiers completion: list-a verified on opus/)
    assert.deepEqual(s.state().pending, [], 'nothing asks for an action')
    assert.deepEqual(s.state().briefs, [], 'the summary was shown')
    assert.deepEqual(s.stop({ stop_hook_active: true }), {}, 'a second Stop has nothing new to say')

    const next = s.prompt().hookSpecificOutput.additionalContext
    assert.match(next, /cc-tiers completion: list-a verified on opus/)
    assert.equal(s.prompt().hookSpecificOutput?.additionalContext, undefined, 'the notes are delivered once')
  } finally {
    await rm(s.dir, { recursive: true, force: true })
  }
})

test('Stop: a counted failure blocks, the reason opens with the action and holds no criteria table', async () => {
  const s = await session([attempt('list-a', 'fail', '\nCC_TIERS_CRITERION: C1 fail - the page is empty')])
  try {
    const out = s.stop()
    assert.equal(out.decision, 'block')
    assert.match(out.reason, /^cc-tiers counted a failure for list-a\.\nTier opus has 1 failure\(s\)/)
    assert.match(out.reason, /Failure notes:/)
    assert.doesNotMatch(out.reason, /Criterion \||criteria for|completion:|fresh tokens/)
    assert.equal(out.systemMessage, undefined, 'a failure has no finished task to summarise')
  } finally {
    await rm(s.dir, { recursive: true, force: true })
  }
})

test('Stop: one finished task and one failed task block only for the failure and still summarise the finished one', async () => {
  const s = await session([PASS, attempt('list-b', 'fail')])
  try {
    const out = s.stop()
    assert.equal(out.decision, 'block')
    assert.match(out.reason, /^cc-tiers counted a failure for list-b\./)
    assert.doesNotMatch(out.reason, /list-a/)
    assert.equal(out.systemMessage, 'cc-tiers: list-a verified · opus')
    assert.match(s.state().notes.join('\n'), /cc-tiers completion: list-a verified/, 'the finished one still reaches the model at the next prompt')
  } finally {
    await rm(s.dir, { recursive: true, force: true })
  }
})

test('Stop: a research recorded only tells the user, with no block, and the model gets it at the next prompt', async () => {
  const s = await session([], { briefs: ['cc-tiers marked list-a as researched.'], notes: ['cc-tiers marked list-a as researched.'] })
  try {
    assert.deepEqual(s.stop(), { systemMessage: 'cc-tiers marked list-a as researched.' })
    assert.match(s.prompt().hookSpecificOutput.additionalContext, /marked list-a as researched/)
  } finally {
    await rm(s.dir, { recursive: true, force: true })
  }
})

test('Stop: text past the queue limit is not lost in silence, the summary points to /cc-tiers:report', async () => {
  const notes = Array.from({ length: 12 }, (_, index) => `older note ${index}`)
  const s = await session([PASS], { notes })
  try {
    const out = s.stop()
    assert.equal(out.decision, undefined)
    assert.match(out.systemMessage, /^cc-tiers: list-a verified · opus\ncc-tiers: \d+ older notes? did not fit the queue for the next message; the completion of each task is in \/cc-tiers:report\./)
    assert.equal(s.state().notes.length, 12)
    assert.equal(s.state().notesDropped, 0, 'the warning is told once')
  } finally {
    await rm(s.dir, { recursive: true, force: true })
  }
})

test('queueNote counts what the limit drops and takeBriefs tells it once', () => {
  const state = tiers.emptyState('s')
  for (let index = 0; index < 14; index += 1) tiers.queueNote(state, `note ${index}`)
  assert.equal(state.notes.length, 12)
  assert.equal(state.notes[0], 'note 2')
  assert.match(tiers.takeBriefs(state), /2 older notes did not fit the queue.*\/cc-tiers:report/)
  assert.equal(tiers.takeBriefs(state), '')
  assert.match(tiers.takePending(state, false), /^$/, 'the Stop leaves the notes')
  assert.match(tiers.takePending(state), /^note 2\n\nnote 3/)
})

const SPEC = 'CC_TIERS_SPEC_BEGIN\nCriteria:\n- The list is paginated (request)\nCC_TIERS_SPEC_END'
const WRITER = `CC_TIERS_TASK: paging\nCC_TIERS_TIER: sonnet\nCC_TIERS_ROLE: implementer\nCC_TIERS_RESEARCH: none - local change\n${SPEC}\nAdd pagination to src/users.js`
const passing = (status) => ({ kind: 'report', id: `e-${status}`, session_id: 's', role: 'implementer', prompt: WRITER, error: '', gate: { status: 'pass', verified: ['npm test'], flaky: [], unverified: [], failure: null, cached: [] }, text: `CC_TIERS_TASK: paging\nCC_TIERS_TIER: sonnet\nCC_TIERS_ROLE: implementer\nCC_TIERS_VERIFY: npm test\nCC_TIERS_CRITERION: C1 pass - npm test\nCC_TIERS_STATUS: ${status}\nCC_TIERS_REASON: ${status}` })

test('spend and cost come once per finished task, with its completion, and never on a failed attempt', () => {
  const routing = tiers.mergeRouting(JSON.parse(readFileSync(path.join(ROOT, 'config', 'routing.default.json'), 'utf8')), null, { review_policy: 'never', show_cost: 'on' })
  const ctx = { routing, ccCost: true, projectDir: '', dataDir: '' }
  const state = tiers.emptyState('s')
  state.spend = { paging: { sonnet: 1200 } }
  state.cost = { paging: { sonnet: 0.01, opusRate: 0.05 } }
  tiers.checkDelegation(state, { subagent_type: 'cc-tiers:implementer', prompt: WRITER }, routing, {})
  const failed = tiers.processReport(ctx, state, { ...passing('fail'), gate: undefined })
  assert.match(failed, /counted a failure for paging/)
  assert.doesNotMatch([failed, tiers.takePending(state)].join('\n'), /cc-tiers spend|cc-tiers cost/)
  assert.equal(tiers.processReport(ctx, state, passing('pass')), '')
  const delivered = tiers.takePending(state)
  assert.equal(delivered.match(/cc-tiers spend for/g)?.length, 1)
  assert.equal(delivered.match(/cc-tiers cost for/g)?.length, 1)
  assert.match(delivered, /cc-tiers completion: paging /)
  assert.match(state.briefs[0], /^cc-tiers: paging \w+ · sonnet · criteria 1\/1/)
})

test('/cc-tiers:report prints the criteria table of each finished task, from the stored completion', () => {
  const routing = tiers.mergeRouting(JSON.parse(readFileSync(path.join(ROOT, 'config', 'routing.default.json'), 'utf8')), null, { review_policy: 'never' })
  const state = tiers.emptyState('s')
  tiers.checkDelegation(state, { subagent_type: 'cc-tiers:implementer', prompt: WRITER }, routing, {})
  const done = tiers.applyEvent(state, passing('pass'), routing)
  tiers.logReport(state, done.meta)
  assert.doesNotMatch(done.message, /\| Criterion \|/, 'the hook text has no table')
  const shown = renderReport([state])
  assert.ok(shown.includes('| paging | sonnet |'), 'the table of tasks stays')
  assert.ok(shown.includes('cc-tiers criteria for paging (paste into the commit or PR):\n| Criterion | Status | Evidence |\n| --- | --- | --- |\n| C1 The list is paginated | pass | npm test |'))
  assert.equal(renderReport([{ ...state, completions: {} }]).includes('cc-tiers criteria for'), false)
})

test('/cc-tiers:report says which models had no price and leaves their tokens out of the cost', () => {
  const entry = { tiers: ['opus'], attempts: 1, escalations: 0, status: 'done' }
  const state = (unpriced, opusRate) => ({ log: { paging: entry }, cost: { paging: { haiku: 0, sonnet: 0, opus: 0, opusRate, unpriced }, [tiers.OVERHEAD]: { haiku: 0, sonnet: 0, opus: 0, opusRate: 0.01, unpriced: { 'claude-fable-5-2': 5 } } }, spend: {} })
  const shown = renderReport([state({ 'claude-fable-5-2': 1200 }, 0.5), state({ 'claude-fable-5-2': 300 }, 0.25)])
  assert.ok(shown.includes('paging: no price for claude-fable-5-2 (1500 fresh tokens); those tokens are not in its cost.'))
  assert.ok(shown.includes(`${tiers.OVERHEAD}: no price for claude-fable-5-2 (10 fresh tokens); those tokens are not in its cost.`))
  assert.match(shown, /\| paging \| opus \| 1 \| 0 \| — \| — \| — \| done \| \$0\.0000 \| \$0\.750 \|/)
  const priced = renderReport([{ log: { paging: entry }, cost: { paging: { haiku: 0, sonnet: 0.02, opus: 0, opusRate: 0.5 } }, spend: {} }])
  assert.equal(priced.includes('no price'), false)
})

test('the three session prompts say the same about what to quote: the completion line, and the table from /cc-tiers:report', () => {
  const paragraphs = ['agents/orchestrator.md', 'agents/dispatcher.md', 'skills/tiers/SKILL.md'].map((file) =>
    readFileSync(path.join(ROOT, file), 'utf8').split('\n').filter((line) => /^When the hook delivered `cc-tiers completion:|^The hook text carries no criteria table/.test(line)),
  )
  assert.equal(paragraphs[0].length, 2)
  assert.match(paragraphs[0][0], /quote that line/)
  assert.match(paragraphs[0][0], /in a `cc-tiers: <task> <result> · <tier> · criteria <n>\/<m>` line per task/)
  assert.match(paragraphs[0][1], /from `\/cc-tiers:report`/)
  assert.deepEqual(paragraphs[1], paragraphs[0])
  assert.deepEqual(paragraphs[2], paragraphs[0])
})

test('a note the Stop repeats enters the queue once until it is delivered', () => {
  const state = tiers.emptyState('s')
  for (let i = 0; i < 20; i += 1) tiers.queueNote(state, 'cc-tiers gate: list-a waits: a review is still running')
  assert.equal(state.notes.length, 1)
  assert.ok(!state.notesDropped, 'nothing was dropped')
  tiers.takePending(state)
  tiers.queueNote(state, 'cc-tiers gate: list-a waits: a review is still running')
  assert.equal(state.notes.length, 1, 'delivered, the same note may be queued again')
})
