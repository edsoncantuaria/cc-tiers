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

/** Uma sessão com o motor real: delega, conta relatórios e devolve o estado. */
function session() {
  const routing = tiers.mergeRouting(DEFAULTS, null, {})
  const state = tiers.emptyState('s')
  const ctx = { routing, ccCost: false, projectDir: '', dataDir: '' }
  let count = 0
  const promptFor = (task, role, tier, research = 'none - local') =>
    `CC_TIERS_TASK: ${task}\nCC_TIERS_TIER: ${tier}\nCC_TIERS_ROLE: ${role}\nCC_TIERS_RESEARCH: ${research}\n${SPEC}\nAdd pagination to src/${task}.js`
  const delegate = (task, research) => tiers.checkDelegation(state, { subagent_type: 'cc-tiers:implementer', prompt: promptFor(task, 'implementer', 'sonnet', research) }, routing)
  const report = (task, role, tier, status, { reason = status === 'fail' ? 'the last page repeats' : 'done', research, ...extra } = {}) => {
    const review = role === 'reviewer'
    const text = [`CC_TIERS_TASK: ${task}`, `CC_TIERS_TIER: ${tier}`, `CC_TIERS_ROLE: ${role}`, ...(review ? [] : ['CC_TIERS_CRITERION: C1 pass - ok', 'CC_TIERS_VERIFY: npm test']), `CC_TIERS_STATUS: ${status}`, `CC_TIERS_REASON: ${reason}`].join('\n')
    count += 1
    const event = { kind: 'report', id: `e${count}`, tool_use_id: `e${count}`, session_id: 's', role, prompt: promptFor(task, role, tier, research), text, error: '', ...(review ? {} : { gate: GATE }), ...extra }
    const message = tiers.processReport(ctx, state, event)
    return `${message}\n${tiers.takePending(state, true)}`
  }
  return { state, delegate, report }
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 15))

test('a writer resumed after a final-gate rejection counts that rejection as its own failure and is not deferred again', async () => {
  const { state, delegate, report } = session()
  const launched = Date.now()
  assert.equal(delegate('list-a').deny, '')
  report('list-a', 'implementer', 'sonnet', 'pass', { launchedAt: launched })
  assert.ok(state.deferred['list-a'], 'the first pass is deferred to final-gate')
  const gateLaunch = Date.now() + 5
  await pause()
  report('final-gate', 'reviewer', 'opus', 'fail', { launchedAt: gateLaunch })
  await pause()
  const resumed = report('list-a', 'implementer', 'sonnet', 'pass', { launchedAt: launched, resumedAt: Date.now() })
  assert.equal(state.deferred?.['list-a'], undefined, 'no second deferral')
  assert.equal(resumed.includes('deferred to final-gate'), false)
  assert.equal(state.log['list-a'].failures, 1, 'the rejection is a failure of the task that wrote the file')
  assert.ok(resumed.includes('counts that rejection as its failure'))
})

test('the final-gate reminder waits while a task that stopped for research is still open', () => {
  const { state, delegate, report } = session()
  delegate('list-a')
  report('list-a', 'implementer', 'sonnet', 'pass')
  assert.ok(state.deferred['list-a'])
  delegate('list-b', 'direct - clear local change')
  const stopped = report('list-b', 'implementer', 'sonnet', 'fail', { reason: 'needs research: the paginate API of lib x 3.2', research: 'direct - clear local change' })
  assert.match(stopped, /researcher/)
  assert.equal(state.log['list-b'].status, 'open')
  assert.equal(tiers.finalGateReminder(state), '', 'list-b is still to be written')
  assert.equal(state.deferredReminded, undefined, 'the set is not marked as reminded')
  state.log['list-b'].status = 'verified'
  assert.match(tiers.finalGateReminder(state), /final-gate is due/)
})

test('an ambiguous word in a path named in the text is medium risk alone, through the engine', () => {
  const routing = tiers.mergeRouting(DEFAULTS, null, {})
  for (const file of ['src/schema.js', 'db/schemas/users.json', 'tests/schema/fixtures.json']) {
    const risk = tiers.taskRisk(`Rename a helper in ${file}`, routing, {})
    assert.equal(risk.level, 'medium', `${file}: ${risk.factors.join('; ')}`)
    assert.equal(tiers.keywordRisk(`Rename a helper in ${file}`, routing), false)
  }
  // Um arquivo .sql é dado persistente por si: sobe para alto, mas não é mais crítico só pelo nome.
  assert.equal(tiers.taskRisk('Rename a helper in src/schema.sql', routing, {}).level, 'high')
  assert.equal(tiers.taskRisk('Change the database schema in src/schema.js', routing, {}).level, 'critical', 'the word outside the path is the second signal')
  assert.equal(tiers.taskRisk('Rename a helper in src/auth/schema.js', routing, {}).level, 'critical')
  // A palavra de risco em outro trecho do mesmo caminho é o segundo sinal.
  for (const file of ['app/autenticacao/session.php', 'src/pagamentos/token.js', 'src/concurrency/session.ts', 'src/migrations/schemaVersion.js']) {
    assert.equal(tiers.taskRisk(`Ajusta a expiracao em ${file}`, routing, {}).level, 'critical', file)
  }
  assert.ok(tiers.keywordRisk('CC_TIERS_FILES: schema\nChange the database schema', routing), 'a bare name does not erase the word from the text')
})
