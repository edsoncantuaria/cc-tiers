import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tiers = await import(pathToFileURL(path.join(ROOT, 'hooks', 'cc_tiers.mjs')).href)
const DEFAULTS = JSON.parse(readFileSync(path.join(ROOT, 'config', 'routing.default.json'), 'utf8'))

const SPEC = 'CC_TIERS_SPEC_BEGIN\nCriteria:\n- The list is paginated (request)\nCC_TIERS_SPEC_END'
const GATE = { status: 'pass', verified: ['npm test'], flaky: [], unverified: [], failure: null, cached: [] }
const BRIEF = 'CC_TIERS_RESEARCH_BEGIN\nCC_TIERS_TASK: paging\nlodash 4.17.21 (repo: package-lock.json)\nCC_TIERS_STATUS: pass\nCC_TIERS_RESEARCH_END'
const LOW = 'Add pagination to src/paging.js'
const MEDIUM = 'Add pagination to src/users.js; maybe also the footer'
const NEEDS = 'needs research: the debounce signature in lodash 4.17.21'

/** Sessão de delegações e relatórios, como os hooks as aplicam; a pesquisa vem na linha `research`. */
function session(user = {}) {
  const routing = tiers.mergeRouting(DEFAULTS, null, user)
  const state = tiers.emptyState('s')
  let ids = 0
  const promptFor = (research, body, task = 'paging') => `CC_TIERS_TASK: ${task}\nCC_TIERS_TIER: sonnet\nCC_TIERS_ROLE: implementer\n${research ? `CC_TIERS_RESEARCH: ${research}\n` : ''}${SPEC}\n${body}`
  const delegate = (research, body = LOW, task) => tiers.checkDelegation(state, { subagent_type: 'cc-tiers:implementer', prompt: promptFor(research, body, task) }, routing)
  const report = (research, { status = 'pass', reason = 'done', body = LOW } = {}) => {
    const id = `e${(ids += 1)}`
    const text = ['CC_TIERS_TASK: paging', 'CC_TIERS_TIER: sonnet', 'CC_TIERS_ROLE: implementer', 'CC_TIERS_CRITERION: C1 pass - looked fine', 'CC_TIERS_VERIFY: npm test', `CC_TIERS_STATUS: ${status}`, `CC_TIERS_REASON: ${reason}`].join('\n')
    const event = { kind: 'report', id, tool_use_id: id, session_id: 's', role: 'implementer', prompt: promptFor(research, body), text, error: '', gate: GATE }
    const done = tiers.applyEvent(state, event, routing)
    tiers.logReport(state, done.meta)
    return done
  }
  const research = () => {
    const done = tiers.applyEvent(state, { kind: 'report', id: `r${(ids += 1)}`, session_id: 's', role: 'researcher', prompt: 'CC_TIERS_TASK: paging\nResearch it.', text: 'brief\nCC_TIERS_STATUS: pass', error: '' }, routing)
    tiers.logReport(state, done.meta)
    return done
  }
  return { routing, state, delegate, report, research }
}

const MESSAGE = /the direct path \(CC_TIERS_RESEARCH: direct\) is only for low or medium risk with no risk keyword and no sensitive path\. Run cc-tiers:researcher for paging before delegating it/

test('direct path: accepted at low and at medium risk, with the reason on the delegation', () => {
  for (const [risk, body] of [['low', LOW], ['medium', MEDIUM]]) {
    const run = session()
    assert.equal(run.delegate('direct - clear change, only APIs the file already uses', body).deny, '', risk)
    assert.equal(run.state.log.paging.risk, risk)
  }
})

test('direct path: refused at high and critical risk, with a review keyword and with a sensitive path, and nothing is recorded', () => {
  const cases = [
    ['high risk', 'Persist the page size in the database from src/users.js', /is high risk/],
    ['critical risk', 'CC_TIERS_APPROVED: user - agreed\nFix the redirect in src/auth/login.js', /is critical risk/],
    ['a review keyword', 'Add pagination to src/users.js; it also reads the authentication header', /is high risk \(.*risk keyword/],
    ['a sensitive path', 'Fix the redirect in src/auth/login.js', /is critical risk \(.*sensitive path: src\/auth\/login\.js/],
    ['an ambiguous path word', 'Add pagination to src/session.js', /ambiguous word in path/],
  ]
  for (const [name, body, factor] of cases) {
    const run = session()
    const refused = run.delegate('direct - clear change', body)
    assert.match(refused.deny, MESSAGE, name)
    assert.match(refused.deny, factor, name)
    assert.deepEqual(run.state.log, {}, name)
    assert.deepEqual(run.state.tasks, {}, name)
  }
})

test('direct path: an empty reason is refused like an empty none reason', () => {
  const run = session()
  for (const research of ['direct -', 'direct', 'none -']) assert.match(run.delegate(research).deny, /run cc-tiers:researcher for paging before delegating it, or add CC_TIERS_RESEARCH: none - <reason>\./, research)
})

test('direct path: with research off nothing is checked and no direct-path line is added', () => {
  const run = session({ research: 'off' })
  const high = 'Persist the page size in the database from src/users.js'
  const allowed = run.delegate('direct - clear change', high)
  assert.equal(allowed.deny, '')
  assert.doesNotMatch(allowed.input?.prompt || '', /direct path/)
})

test('direct path: only a direct writer gets the context line, with the three duties', () => {
  const direct = session().delegate('direct - clear change').input.prompt
  const block = direct.slice(direct.indexOf('CC_TIERS_CONTEXT_BEGIN'), direct.indexOf('CC_TIERS_CONTEXT_END'))
  for (const needle of ['on the direct path', 'read the repo map and the code first', 'installed version of each library you touched, read from the lockfile or manifest', 'needs research: <what is missing>']) assert.ok(block.includes(needle), needle)
  const none = session().delegate('none - local change')
  assert.doesNotMatch(none.input?.prompt || '', /direct path/)
  const run = session()
  run.research()
  assert.doesNotMatch(run.delegate('done').input?.prompt || '', /direct path/)
})

test('direct path: a needs research report counts no failure, and the slug then goes on with the brief', () => {
  const run = session()
  assert.equal(run.delegate('direct - clear change').deny, '')
  const stopped = run.report('direct - clear change', { status: 'fail', reason: NEEDS })
  assert.equal(stopped.meta.outcome, 'needs-research')
  assert.equal(stopped.meta.informative, undefined)
  assert.match(stopped.message, /stopped for research: the debounce signature in lodash 4\.17\.21\. cc-tiers did not count it as a failure and the task stays on sonnet\./)
  assert.match(stopped.message, /Run cc-tiers:researcher for paging .* CC_TIERS_RESEARCH_BEGIN and CC_TIERS_RESEARCH_END, add CC_TIERS_RESEARCH: done, and delegate cc-tiers:implementer again/)
  assert.equal(run.state.tasks.paging, undefined)
  assert.equal(run.state.log.paging.failures, 0)
  assert.match(run.delegate('done').deny, /has no finished research/)
  assert.match(run.research().message, /marked paging as researched/)
  assert.equal(run.delegate('done', `${BRIEF}\n${LOW}`).deny, '')
  const passed = run.report('done', { body: `${BRIEF}\n${LOW}` })
  assert.equal(passed.meta.outcome, 'review')
  assert.equal(run.state.log.paging.failures, 0)
})

test('direct path: a needs research report keeps the failures already counted and the tier', () => {
  const run = session()
  assert.equal(run.delegate('direct - clear change').deny, '')
  assert.equal(run.report('direct - clear change', { status: 'fail', reason: 'npm test exit 1: AssertionError' }).meta.outcome, 'retry')
  const before = structuredClone(run.state.tasks)
  assert.equal(run.delegate('direct - clear change').deny, '')
  assert.equal(run.report('direct - clear change', { status: 'fail', reason: NEEDS }).meta.outcome, 'needs-research')
  assert.deepEqual(run.state.tasks, before)
})

test('direct path: a needs research report on a task not on the direct path is an ordinary failure', () => {
  for (const [name, user, research] of [['none', {}, 'none - local change'], ['done', {}, 'done'], ['research off', { research: 'off' }, 'direct - clear change']]) {
    const run = session(user)
    if (research === 'done') run.research()
    assert.equal(run.delegate(research).deny, '', name)
    const failed = run.report(research, { status: 'fail', reason: NEEDS })
    assert.equal(failed.meta.outcome, 'retry', name)
    assert.equal(run.state.log.paging.failures, 1, name)
    assert.deepEqual(run.state.tasks.paging.failures, [`sonnet/implementer: ${NEEDS}`], name)
  }
})

test('direct path: a pass at low or medium risk follows the review rules of today', () => {
  for (const [name, user, body, outcome] of [
    ['low risk', {}, LOW, 'deferred'],
    ['medium risk', {}, MEDIUM, 'deferred'],
    ['review_policy always', { review_policy: 'always' }, LOW, 'review'],
    ['adaptive_review off', { adaptive_review: 'off' }, LOW, 'review'],
  ]) {
    const run = session(user)
    assert.equal(run.delegate('direct - clear change', body).deny, '', name)
    const passed = run.report('direct - clear change', { body })
    assert.equal(passed.meta.outcome, outcome, name)
    if (outcome === 'review') assert.match(passed.message, /Send the result to cc-tiers:reviewer \(Opus\)/, name)
    else assert.match(passed.message, /its review is deferred to final-gate/, name)
  }
})

test('direct path: after a needs research stop the slug is refused on the direct path, so a writer cannot loop uncounted', () => {
  const run = session()
  assert.equal(run.delegate('direct - clear change').deny, '')
  assert.equal(run.report('direct - clear change', { status: 'fail', reason: NEEDS }).meta.outcome, 'needs-research')
  assert.match(run.delegate('direct - clear change').deny, /paging already stopped for research on the direct path\. Run cc-tiers:researcher for paging/)
  assert.equal(run.delegate('direct - another reason').deny !== '', true)
  run.research()
  assert.equal(run.delegate('done', `${BRIEF}\n${LOW}`).deny, '')
})

test('direct path: a pass whose gate failed is a counted failure even when its reason says needs research', () => {
  const run = session()
  assert.equal(run.delegate('direct - clear change').deny, '')
  const text = ['CC_TIERS_TASK: paging', 'CC_TIERS_VERIFY: npm test', 'CC_TIERS_STATUS: pass', `CC_TIERS_REASON: ${NEEDS}`].join('\n')
  const gate = { status: 'fail', verified: [], flaky: [], unverified: [], failure: { raw: 'npm test', code: 1, tail: 'AssertionError' }, cached: [] }
  const prompt = `CC_TIERS_TASK: paging\nCC_TIERS_RESEARCH: direct - clear change\n${SPEC}\n${LOW}`
  const done = tiers.applyEvent(run.state, { kind: 'report', id: 'g1', tool_use_id: 'g1', session_id: 's', role: 'implementer', prompt, text, error: '', gate }, run.routing)
  assert.notEqual(done.meta.outcome, 'needs-research')
  assert.equal(run.state.tasks.paging.failures.length, 1)
})

test('direct path: the architect is not on the direct path', () => {
  const run = session()
  const prompt = `CC_TIERS_TASK: paging\nCC_TIERS_RESEARCH: direct - clear change\n${SPEC}\n${LOW}`
  assert.match(tiers.checkDelegation(run.state, { subagent_type: 'cc-tiers:architect', prompt }, run.routing).deny, /run cc-tiers:researcher for paging before delegating it/)
})
