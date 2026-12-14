import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const contract = await import(pathToFileURL(path.join(ROOT, 'hooks', 'contract.mjs')).href)
const verify = await import(pathToFileURL(path.join(ROOT, 'hooks', 'verify.mjs')).href)
const tiers = await import(pathToFileURL(path.join(ROOT, 'hooks', 'cc_tiers.mjs')).href)
const DEFAULTS = JSON.parse(readFileSync(path.join(ROOT, 'config', 'routing.default.json'), 'utf8'))

const SPEC = `Criteria:
- Parser returns the criteria (request)
- Ids follow the order (repo: hooks/verify.mjs:240-246)
**Preserve:**
- parseVerify keeps working (user)
## Checks
1. \`node --test tests/\` passes (decided: no shell)
Security:
- No shell is spawned
Evidence:
- The gate output is shown
EDGE CASES:
- Empty spec gives no criteria
Assumed:
- Node 18 or newer
Ambiguous:
- Is na mandatory?`

const gate = (extra = {}) => ({ status: 'pass', verified: ['node --test tests/x.test.mjs'], flaky: [], unverified: [], ...extra })

/** Criteria already evaluated: the ids in pass are evidenced, the others take the given state. */
function evaluated(states) {
  return states.map((state, i) => ({
    id: `C${i + 1}`,
    kind: 'functional',
    text: `criterion ${i + 1}`,
    origin: '',
    mandatory: true,
    check: '',
    state: state === 'pass' ? 'pass' : state,
    evidenced: state === 'pass',
    evidence: '',
  }))
}

test('exports the kinds and states', () => {
  assert.deepEqual(contract.CRITERION_STATES, ['pending', 'pass', 'fail', 'unverifiable', 'na'])
  assert.deepEqual(contract.CRITERION_KINDS, ['functional', 'preserve', 'check', 'repro', 'security', 'evidence', 'edge'])
})

test('parseContract reads every heading into its kind, with ids over criteria only', () => {
  const parsed = contract.parseContract(SPEC)
  assert.deepEqual(
    parsed.criteria.map((c) => [c.id, c.kind]),
    [['C1', 'functional'], ['C2', 'functional'], ['C3', 'preserve'], ['C4', 'check'], ['C5', 'security'], ['C6', 'evidence'], ['C7', 'edge']],
  )
  assert.ok(parsed.criteria.every((c) => c.mandatory))
  assert.deepEqual(parsed.assumptions, ['Node 18 or newer'])
  assert.deepEqual(parsed.ambiguities, ['Is na mandatory?'])
})

test('parseContract extracts text, origin and the first backticked check', () => {
  const [first, second, , check, security] = contract.parseContract(SPEC).criteria
  assert.equal(first.text, 'Parser returns the criteria')
  assert.equal(first.origin, 'request')
  assert.equal(second.origin, 'repo: hooks/verify.mjs:240-246')
  assert.equal(check.origin, 'decided: no shell')
  assert.equal(check.check, 'node --test tests/')
  assert.equal(security.origin, '')
  assert.equal(first.check, '')
})

test('parseContract takes the check only from a check-kind line and the first backticks', () => {
  const parsed = contract.parseContract('Criteria:\n- run `npm test`\nChecks:\n- `a b` then `c`\n- no command here')
  assert.equal(parsed.criteria[0].check, '')
  assert.equal(parsed.criteria[1].check, 'a b')
  assert.equal(parsed.criteria[2].check, '')
})

test('parseContract treats lines before any heading as functional and accepts an origin with a reason', () => {
  const parsed = contract.parseContract('- loose line (request: um agente posterior não pode enfraquecer)\nPreserve:\n- keep it')
  assert.equal(parsed.criteria[0].kind, 'functional')
  assert.equal(parsed.criteria[0].text, 'loose line')
  assert.equal(parsed.criteria[0].origin, 'request: um agente posterior não pode enfraquecer')
  assert.equal(parsed.criteria[1].kind, 'preserve')
})

test('parseContract ignores bare bullets, lone origin tags and blank lines', () => {
  const parsed = contract.parseContract('Criteria:\n-\n*\n1.\n(request)\n- (user)\n\n- real one')
  assert.deepEqual(parsed.criteria.map((c) => c.text), ['real one'])
  assert.equal(parsed.criteria[0].id, 'C1')
})

test('parseContract ignores a line that is only an origin tag with a reason', () => {
  const parsed = contract.parseContract('Criteria:\n- (request: um agente posterior)\n(user: porque sim)\n- (repo: a.mjs:1)\n- (decided: x)\n- (docs: y)\n- real')
  assert.deepEqual(parsed.criteria.map((c) => [c.id, c.text]), [['C1', 'real']])
})

test('parseContract of empty text has no criteria', () => {
  for (const text of ['', undefined, null, '  \n ']) {
    assert.deepEqual(contract.parseContract(text), { criteria: [], assumptions: [], ambiguities: [] })
  }
})

test('criterionKey folds case, accents, bullet, origin tag and spacing', () => {
  assert.equal(contract.criterionKey('- Migração   FEITA (request)'), 'migracao feita')
  assert.equal(contract.criterionKey('2. migracao feita (repo: a.mjs:1)'), 'migracao feita')
  assert.equal(contract.criterionKey(undefined), '')
})

test('criterionKey is the one verify.mjs exports, including the origin tag with a reason', () => {
  assert.equal(contract.criterionKey, verify.criterionKey)
  assert.equal(contract.criterionKey('- Keep it (request: um agente posterior)'), 'keep it')
  assert.equal(contract.criterionKey('- Keep it (user: porque sim)'), 'keep it')
  const previous = contract.parseContract('Criteria:\n- Keep it (request: um agente posterior)')
  assert.deepEqual(contract.weakenedCriteria(previous, contract.parseContract('Criteria:\n- keep it')), [])
})

test('weakenedCriteria returns dropped and reworded mandatory criteria only', () => {
  const previous = contract.parseContract('Criteria:\n- Keep A (request)\n- Keep B\n- Keep C')
  const same = contract.parseContract('Criteria:\n- keep a\n- Keep B (user)\n- Keep C\n- New D')
  assert.deepEqual(contract.weakenedCriteria(previous, same), [])
  const weaker = contract.parseContract('Criteria:\n- Keep A\n- Keep B when convenient')
  assert.deepEqual(contract.weakenedCriteria(previous, weaker).map((c) => c.id), ['C2', 'C3'])
  assert.deepEqual(contract.weakenedCriteria(previous, contract.parseContract('')).length, 3)
  assert.deepEqual(contract.weakenedCriteria(contract.parseContract(''), same), [])
})

test('parseCriterionReports reads the four states, case-insensitive ids, last line wins', () => {
  const text = [
    'CC_TIERS_CRITERION: C1 pass - npm test passes',
    'CC_TIERS_CRITERION: c2 fail - broke',
    'CC_TIERS_CRITERION: C3 unverifiable - needs a device',
    'CC_TIERS_CRITERION: C4 na - not applicable here',
    'CC_TIERS_CRITERION: C1 fail - on second thought',
    'CC_TIERS_CRITERION: C5 PASS',
  ].join('\n')
  assert.deepEqual(contract.parseCriterionReports(text), [
    { id: 'C1', state: 'fail', evidence: 'on second thought' },
    { id: 'C2', state: 'fail', evidence: 'broke' },
    { id: 'C3', state: 'unverifiable', evidence: 'needs a device' },
    { id: 'C4', state: 'na', evidence: 'not applicable here' },
    { id: 'C5', state: 'pass', evidence: '' },
  ])
})

test('parseCriterionReports ignores na and unverifiable without a reason, and bad lines', () => {
  const text = 'CC_TIERS_CRITERION: C1 na\nCC_TIERS_CRITERION: C2 unverifiable -\nCC_TIERS_CRITERION: C3 maybe - x\nCC_TIERS_CRITERION: pass\nnoise'
  assert.deepEqual(contract.parseCriterionReports(text), [])
  assert.deepEqual(contract.parseCriterionReports(undefined), [])
  const kept = contract.parseCriterionReports('CC_TIERS_CRITERION: C1 na - real reason\nCC_TIERS_CRITERION: C1 na')
  assert.deepEqual(kept, [{ id: 'C1', state: 'na', evidence: 'real reason' }])
})

test('evaluateCriteria: a check is evidenced only by a verified command equal to it after whitespace normalization', () => {
  const parsed = contract.parseContract('Checks:\n- `node --test tests/a.test.mjs`\n- `node  --test   tests/b.test.mjs`\n- `node --test`\n- `npm run lint`')
  const verified = ['node --test tests/a.test.mjs', 'node --test  tests/b.test.mjs']
  const out = contract.evaluateCriteria(parsed, { verified })
  assert.deepEqual(out.map((c) => [c.state, c.evidenced]), [['pass', true], ['pass', true], ['pending', false], ['pending', false]])
  assert.equal(out[0].evidence, 'node --test tests/a.test.mjs')
  assert.equal(out[1].evidence, 'node --test  tests/b.test.mjs')
})

test('evaluateCriteria: a verified command that adds arguments does not evidence the check', () => {
  const parsed = contract.parseContract('Checks:\n- `npm test`\n- `node --test`')
  const verified = ['npm test -- --grep nothing-matches', 'node --test tests/a.test.mjs']
  const out = contract.evaluateCriteria(parsed, { verified })
  assert.deepEqual(out.map((c) => [c.state, c.evidenced]), [['pending', false], ['pending', false]])
})

const SCRIPT = 'node --test tests/*.test.mjs'
const SCRIPTS = { '': { test: SCRIPT, lint: 'eslint .', 'lint:js': 'eslint src', chain: 'npm run lint && npm test', spaced: 'node  --test   tests/' } }
const evidencedBy = (spec, verified, scripts = SCRIPTS, more = {}) => {
  const out = contract.evaluateCriteria(contract.parseContract(spec), { verified, scripts, ...more })[0]
  return [out.state, out.evidenced]
}

test('evaluateCriteria: a check that is the exact text of a package.json script is evidenced by npm test, npm run <script> or npm run-script <script>', () => {
  const spec = `Checks:\n- \`${SCRIPT}\` passes (repo: package.json)`
  for (const npm of ['npm test', 'npm run test', 'npm run-script test']) assert.deepEqual(evidencedBy(spec, [npm]), ['pass', true], npm)
  const out = contract.evaluateCriteria(contract.parseContract(spec), { verified: ['npm run test'], scripts: SCRIPTS })[0]
  assert.equal(out.evidence, 'npm run test', 'the evidence is the command the gate verified')
  assert.deepEqual(evidencedBy('Checks:\n- `eslint src` passes', ['npm run lint:js']), ['pass', true], 'a script that is not test, with a colon in its name')
  assert.deepEqual(evidencedBy('Checks:\n- `node --test tests/` passes', ['npm run-script spaced']), ['pass', true], 'the script text is compared after whitespace normalization')
})

test('evaluateCriteria: a check of npm test, npm run <script> or npm run-script <script> is evidenced by the verified text of that script', () => {
  for (const npm of ['npm test', 'npm run test', 'npm run-script test']) assert.deepEqual(evidencedBy(`Checks:\n- \`${npm}\` passes`, [SCRIPT]), ['pass', true], npm)
  assert.deepEqual(evidencedBy('Checks:\n- `npm run lint` passes', ['eslint .']), ['pass', true])
  assert.deepEqual(evidencedBy('Checks:\n- `npm run-script lint:js` passes', ['eslint src']), ['pass', true])
})

test('evaluateCriteria: the equivalence needs the script text to match and the npm form to name that script', () => {
  const spec = `Checks:\n- \`${SCRIPT}\` passes`
  assert.deepEqual(evidencedBy(spec, ['npm run lint']), ['pending', false], 'another script')
  assert.deepEqual(evidencedBy(spec, ['npm run build']), ['pending', false], 'a script that is not there')
  assert.deepEqual(evidencedBy(spec, ['npm test -- --grep x']), ['pending', false], 'extra arguments')
  assert.deepEqual(evidencedBy(spec, ['npm run test --silent']), ['pending', false], 'an npm flag')
  assert.deepEqual(evidencedBy(spec, ['npm t']), ['pending', false], 'an alias the spec does not list')
  assert.deepEqual(evidencedBy('Checks:\n- `node --test tests/a.test.mjs` passes', ['npm test']), ['pending', false], 'a script with a different text')
  assert.deepEqual(evidencedBy('Checks:\n- `npm run lint` passes', [SCRIPT]), ['pending', false], 'the reverse with another script')
  assert.deepEqual(evidencedBy(spec, ['npm test'], {}), ['pending', false], 'no package.json')
  assert.deepEqual(evidencedBy(spec, ['npm test'], { '': {} }), ['pending', false], 'a package.json with no scripts')
  assert.deepEqual(evidencedBy(spec, ['npm test'], { '': { test: ['a', 'b'] } }), ['pending', false], 'a script that is not a string')
  assert.deepEqual(evidencedBy(spec, ['npm test'], undefined, { scripts: undefined }), ['pending', false], 'scripts left out of the evidence')
})

test('evaluateCriteria: a script that chains commands is equivalent only to its whole text', () => {
  const chain = SCRIPTS[''].chain
  assert.deepEqual(evidencedBy(`Checks:\n- \`${chain}\` passes`, ['npm run chain']), ['pass', true])
  assert.deepEqual(evidencedBy('Checks:\n- `npm run chain` passes', [chain]), ['pass', true])
  for (const part of ['npm run lint', 'npm test']) {
    assert.deepEqual(evidencedBy(`Checks:\n- \`${part}\` passes`, ['npm run chain']), ['pending', false], `${part} is a part of the chain`)
    assert.deepEqual(evidencedBy('Checks:\n- `npm run chain` passes', [part]), ['pending', false], `the chain is not ${part}`)
  }
  assert.deepEqual(evidencedBy('Checks:\n- `eslint .` passes', ['npm run lint && npm test']), ['pending', false], 'a part is not the verified chain')
})

test('evaluateCriteria: only npm test, npm run <name> and npm run-script <name> take part in the equivalence, so no script is found by an empty name', () => {
  const nameless = { '': { '': SCRIPT } }
  const spec = `Checks:\n- \`${SCRIPT}\` passes`
  const out = contract.evaluateCriteria(contract.parseContract(spec), { verified: ['node --test tests/ok.test.mjs'], scripts: nameless })[0]
  assert.deepEqual([out.state, out.evidenced], ['pending', false], 'a verified command that is not npm')
  const reverse = contract.evaluateCriteria(contract.parseContract('Checks:\n- `node --test tests/ok.test.mjs` passes'), { verified: [SCRIPT], scripts: nameless })[0]
  assert.deepEqual([reverse.state, reverse.evidenced], ['pending', false], 'a criterion that is not npm')
  for (const bare of ['npm run', 'npm run ', 'npm run-script', 'npm']) {
    assert.deepEqual(evidencedBy(spec, [bare], nameless), ['pending', false], `a bare ${JSON.stringify(bare)}`)
    assert.deepEqual(evidencedBy(`Checks:\n- \`${bare.trim()}\` passes`, [SCRIPT], nameless), ['pending', false], `a bare ${JSON.stringify(bare)} as the criterion`)
  }
  assert.deepEqual(evidencedBy('Checks:\n- `pytest -q` passes', ['npm run'], { '': { '': 'pytest -q' } }), ['pending', false], 'a script with an empty name and a bare npm run')
})

test('evaluateCriteria: scripts and dirs are own properties, so nothing is found through the prototype and a dir named __proto__ works', () => {
  const spec = `Checks:\n- \`${SCRIPT}\` passes`
  assert.deepEqual(evidencedBy(spec, ['npm test'], { '': Object.create({ test: SCRIPT }) }), ['pending', false], 'a script that the scripts object inherits')
  assert.deepEqual(evidencedBy(spec, ['cd sub && npm test'], Object.create({ sub: { test: SCRIPT } })), ['pending', false], 'a dir that the scripts map inherits')
  for (const name of ['__proto__', 'constructor', 'toString']) assert.deepEqual(evidencedBy(spec, [`npm run ${name}`], { '': {} }), ['pending', false], name)
  const named = JSON.parse(`{"__proto__": {"test": ${JSON.stringify(SCRIPT)}}, "constructor": {"test": ${JSON.stringify(SCRIPT)}}}`)
  assert.deepEqual(evidencedBy(spec, ['cd __proto__ && npm test'], named), ['pass', true], 'a dir named __proto__ is a key of its own')
  assert.deepEqual(evidencedBy(spec, ['cd constructor && npm test'], named), ['pass', true])
  assert.deepEqual(evidencedBy('Checks:\n- `eslint .` passes', ['npm run __proto__'], { '': JSON.parse('{"__proto__": "eslint ."}') }), ['pass', true], 'a script named __proto__ is a key of its own')
})

test('evaluateCriteria: the equivalence reads the scripts of the dir the gate ran the line in, and the cd rule of sameCommand holds on both sides', () => {
  const scripts = { sub: { test: SCRIPT }, '': { test: 'node --test other/' } }
  const spec = `Checks:\n- \`${SCRIPT}\` passes`
  assert.deepEqual(evidencedBy(spec, ['cd sub && npm test'], scripts), ['pass', true], 'a criterion without a cd is credited behind a cd')
  assert.deepEqual(evidencedBy(spec, ['cd ./sub/ && npm run test'], scripts), ['pass', true], 'the dir is normalized as sameCommand does')
  assert.deepEqual(evidencedBy(`Checks:\n- \`cd sub && ${SCRIPT}\` passes`, ['cd sub && npm test'], scripts), ['pass', true], 'the same dir on both sides')
  assert.deepEqual(evidencedBy(`Checks:\n- \`cd other && ${SCRIPT}\` passes`, ['cd sub && npm test'], scripts), ['pending', false], 'a criterion with another cd')
  assert.deepEqual(evidencedBy(`Checks:\n- \`cd sub && ${SCRIPT}\` passes`, ['npm test'], scripts), ['pending', false], 'a criterion with a cd needs the line to have it')
  assert.deepEqual(evidencedBy(spec, ['npm test'], scripts), ['pending', false], 'the project dir script is another text')
  assert.deepEqual(evidencedBy(spec, ['cd other && npm test'], scripts), ['pending', false], 'a dir the gate read no package.json in')
  assert.deepEqual(evidencedBy('Checks:\n- `cd sub && npm test` passes', [`cd sub && ${SCRIPT}`], scripts), ['pass', true], 'the reverse behind the same cd')
  assert.deepEqual(evidencedBy('Checks:\n- `npm test` passes', [`cd sub && ${SCRIPT}`], scripts), ['pass', true], 'the reverse with a criterion that has no cd')
  assert.deepEqual(evidencedBy('Checks:\n- `cd other && npm test` passes', [`cd sub && ${SCRIPT}`], scripts), ['pending', false], 'the reverse with another cd')
})

test('evaluateCriteria: a repro criterion takes the equivalence for its passes-now command and its REPRO line', () => {
  const parsed = contract.parseContract(`Repro:\n- \`${SCRIPT}\` fails before the fix (request)`)
  const repro = contract.parseReproLines('CC_TIERS_REPRO: `npm test` - failed before')
  const out = contract.evaluateCriteria(parsed, { verified: ['npm test'], repro, reviewPassed: true, scripts: SCRIPTS })[0]
  assert.deepEqual([out.state, out.evidenced], ['pass', true])
  const exact = contract.evaluateCriteria(parsed, { verified: ['npm test'], repro, reviewPassed: true })[0]
  assert.deepEqual([exact.state, exact.evidenced], ['pending', false], 'with no scripts the exact comparison stays')
})

test('evaluateCriteria and checksCommand: a declared pre-existing failure still matches only the exact command', () => {
  const parsed = contract.parseContract(`Checks:\n- \`${SCRIPT}\` passes`)
  const reports = [{ id: 'C1', state: 'fail', evidence: 'boom' }]
  const out = contract.evaluateCriteria(parsed, { reports, preexisting: 'npm test', scripts: SCRIPTS })[0]
  assert.deepEqual([out.state, out.evidence, out.inherited], ['fail', 'boom', undefined])
  assert.equal(contract.checksCommand(parsed.criteria[0], 'npm test'), false)
  assert.equal(contract.checksCommand(parsed.criteria[0], SCRIPT), true)
})

test('evaluateCriteria: a declared pass is evidenced only with a verified command in the evidence or a passed review', () => {
  const parsed = contract.parseContract('Criteria:\n- one\n- two\n- three')
  const reports = [
    { id: 'C1', state: 'pass', evidence: 'ran node --test tests/a.test.mjs and it is green' },
    { id: 'C2', state: 'pass', evidence: 'looks right to me' },
  ]
  const verified = ['node --test tests/a.test.mjs']
  const out = contract.evaluateCriteria(parsed, { reports, verified })
  assert.deepEqual(out.map((c) => [c.state, c.evidenced, c.evidence]), [
    ['pass', true, 'node --test tests/a.test.mjs'],
    ['pass', false, 'declared'],
    ['pending', false, ''],
  ])
  const reviewed = contract.evaluateCriteria(parsed, { reports, verified, reviewPassed: true })
  assert.deepEqual(reviewed.map((c) => [c.state, c.evidenced, c.evidence]), [
    ['pass', true, 'node --test tests/a.test.mjs'],
    ['pass', true, 'looks right to me'],
    ['pending', false, ''],
  ])
})

test('evaluateCriteria: a pass names the verified command only as whole tokens', () => {
  const parsed = contract.parseContract('Criteria:\n- a\n- b\n- c\n- d\n- e\n- f')
  const report = (id, evidence) => ({ id, state: 'pass', evidence })
  const reports = [
    report('C1', 'npm tests were not run'),
    report('C2', 'xnpm test is a different command'),
    report('C3', 'ran `npm test`'),
    report('C4', 'npm test.'),
    report('C5', '"npm test" is green'),
    report('C6', 'npm  test: green'),
  ]
  const out = contract.evaluateCriteria(parsed, { reports, verified: ['npm test'] })
  assert.deepEqual(out.map((c) => [c.evidenced, c.evidence]), [
    [false, 'declared'],
    [false, 'declared'],
    [true, 'npm test'],
    [true, 'npm test'],
    [true, 'npm test'],
    [true, 'npm test'],
  ])
})

test('evaluateCriteria: fail, unverifiable and na reports keep their reason', () => {
  const parsed = contract.parseContract('Criteria:\n- a\n- b\n- c')
  const reports = [
    { id: 'C1', state: 'fail', evidence: 'broke' },
    { id: 'C2', state: 'unverifiable', evidence: 'needs a device' },
    { id: 'C3', state: 'na', evidence: 'not here' },
  ]
  const out = contract.evaluateCriteria(parsed, { reports })
  assert.deepEqual(out.map((c) => [c.state, c.evidenced, c.evidence]), [
    ['fail', false, 'broke'],
    ['unverifiable', false, 'needs a device'],
    ['na', false, 'not here'],
  ])
})

test('evaluateCriteria: a reviewer coverage finding fails the criterion whatever the report says', () => {
  const parsed = contract.parseContract('Checks:\n- `npm test` passes (request)\nCriteria:\n- Other (user)')
  const reports = [{ id: 'C1', state: 'pass', evidence: 'npm test' }, { id: 'C2', state: 'pass', evidence: 'ok' }]
  const out = contract.evaluateCriteria(parsed, { reports, verified: ['npm test'], reviewPassed: true, failedCriteria: ['- `npm test` passes (request)'] })
  assert.equal(out[0].state, 'fail')
  assert.equal(out[0].evidenced, false)
  assert.equal(out[1].state, 'pass')
})

test('evaluateCriteria: a declared fail beats a matching verified check', () => {
  const parsed = contract.parseContract('Checks:\n- `npm test`')
  const out = contract.evaluateCriteria(parsed, { reports: [{ id: 'C1', state: 'fail', evidence: 'flaky in CI' }], verified: ['npm test'] })
  assert.equal(out[0].state, 'fail')
})

test('evaluateCriteria of an empty contract is empty', () => {
  assert.deepEqual(contract.evaluateCriteria(contract.parseContract('')), [])
})

test('completion: verified with the gate passed and every criterion evidenced', () => {
  const done = contract.completion({ criteria: evaluated(['pass', 'pass']), gate: gate() })
  assert.equal(done.status, 'verified')
  assert.equal(done.implemented, true)
  assert.deepEqual(done.checks, { run: 1, passed: 1, failed: 0, notRun: 0, flaky: 0 })
  assert.deepEqual(done.criteria, { total: 2, evidenced: 2, pending: [], failed: [], unverifiable: [], na: [] })
  assert.deepEqual(done.remaining, [])
  assert.equal(done.confidence.level, 'high')
  assert.deepEqual(done.confidence.reasons, ['gate verified 1 command'])
})

test('completion: na counts as satisfied only once a review accepted it; pending blocks verified', () => {
  const accepted = evaluated(['pass', 'na']).map((c) => (c.state === 'na' ? { ...c, evidenced: true } : c))
  assert.equal(contract.completion({ criteria: accepted, gate: gate() }).status, 'verified')
  const declared = contract.completion({ criteria: evaluated(['pass', 'na']), gate: gate() })
  assert.equal(declared.status, 'partial')
  assert.ok(declared.confidence.reasons.includes('criterion C2 n/a only as declared'))
  assert.match(declared.remaining.join('\n'), /C2 declared n\/a/)
  const partial = contract.completion({ criteria: evaluated(['pass', 'pending']), gate: gate() })
  assert.equal(partial.status, 'partial')
  assert.deepEqual(partial.criteria.pending, ['C2'])
  assert.deepEqual(partial.remaining, ['criterion C2 pending'])
  assert.equal(partial.confidence.level, 'moderate')
  assert.ok(partial.confidence.reasons.includes('criterion C2 pending'))
})

test('completion: strictFrom lets a low risk task verify with pending criteria', () => {
  const criteria = evaluated(['pending'])
  assert.equal(contract.completion({ criteria, risk: 'low', gate: gate() }).status, 'verified')
  assert.equal(contract.completion({ criteria, risk: 'low', gate: gate(), strictFrom: 'low' }).status, 'partial')
  assert.equal(contract.completion({ criteria, risk: 'medium', gate: gate(), strictFrom: 'high' }).status, 'verified')
})

test('completion: high and critical risk need a passed review to be verified', () => {
  const criteria = evaluated(['pass'])
  for (const risk of ['high', 'critical']) {
    const without = contract.completion({ criteria, risk, gate: gate(), review: 'pending' })
    assert.equal(without.status, 'partial')
    assert.ok(without.remaining.includes('no independent review'))
    assert.equal(contract.completion({ criteria, risk, gate: gate(), review: 'pass' }).status, 'verified')
  }
  assert.equal(contract.completion({ criteria, risk: 'medium', gate: gate() }).status, 'verified')
})

test('completion: a failed gate, a failed review or a failed criterion is failed with low confidence', () => {
  const failedGate = contract.completion({ criteria: evaluated(['pass']), gate: gate({ status: 'fail', failure: { raw: 'x' } }) })
  assert.equal(failedGate.status, 'failed')
  assert.equal(failedGate.checks.failed, 1)
  assert.equal(failedGate.checks.run, 2)
  assert.ok(failedGate.confidence.reasons.includes('gate failed'))
  const failedReview = contract.completion({ criteria: evaluated(['pass']), gate: gate(), review: 'fail' })
  assert.equal(failedReview.status, 'failed')
  assert.ok(failedReview.confidence.reasons.includes('review failed'))
  for (const result of [failedGate, failedReview]) assert.equal(result.confidence.level, 'low')
})

test('completion: three evidenced passes plus one fail is still failed', () => {
  const done = contract.completion({ criteria: evaluated(['pass', 'pass', 'pass', 'fail']), gate: gate(), review: 'pass', risk: 'high' })
  assert.equal(done.status, 'failed')
  assert.deepEqual(done.criteria.failed, ['C4'])
  assert.equal(done.criteria.evidenced, 3)
  assert.equal(done.confidence.level, 'low')
  assert.ok(done.confidence.reasons.includes('criterion C4 failed'))
})

test('completion: partial from an evidenced criterion alone, unverified with nothing', () => {
  const alone = contract.completion({ criteria: evaluated(['pass']) })
  assert.equal(alone.status, 'partial')
  assert.equal(alone.confidence.level, 'moderate')
  const nothing = contract.completion({ criteria: evaluated(['pending']) })
  assert.equal(nothing.status, 'unverified')
  assert.equal(nothing.confidence.level, 'low')
  assert.ok(nothing.confidence.reasons.includes('no verified command'))
  const declared = contract.completion({ criteria: [{ ...evaluated(['pass'])[0], evidenced: false }] })
  assert.equal(declared.status, 'unverified')
})

test('completion: flaky commands count as verified but lower the confidence', () => {
  const flakyOnly = contract.completion({ criteria: [], gate: { status: 'pass', verified: [], flaky: ['npm test'], unverified: [] } })
  assert.equal(flakyOnly.status, 'verified')
  assert.deepEqual(flakyOnly.checks, { run: 1, passed: 1, failed: 0, notRun: 0, flaky: 1 })
  const both = contract.completion({ criteria: [], gate: gate({ verified: ['npm test', 'npm lint'], flaky: ['npm test'] }) })
  assert.equal(both.checks.passed, 2)
  assert.equal(both.confidence.level, 'moderate')
  assert.ok(both.confidence.reasons.includes('1 flaky command'))
  assert.ok(both.confidence.reasons.includes('gate verified 2 commands'))
})

test('completion: an unverifiable criterion blocks verified and caps confidence at moderate', () => {
  const done = contract.completion({ criteria: [...evaluated(['pass']), { ...evaluated(['unverifiable'])[0], id: 'C2', evidence: 'needs a device' }], gate: gate(), risk: 'low' })
  assert.equal(done.status, 'verified')
  assert.equal(done.confidence.level, 'moderate')
  assert.deepEqual(done.remaining, ['criterion C2 unverifiable: needs a device'])
  const strict = contract.completion({ criteria: [...evaluated(['pass']), { ...evaluated(['unverifiable'])[0], id: 'C2' }], gate: gate() })
  assert.equal(strict.status, 'partial')
  assert.deepEqual(strict.criteria.unverifiable, ['C2'])
})

test('completion: critical risk without a passed review is low confidence', () => {
  const done = contract.completion({ criteria: evaluated(['pass']), gate: gate(), risk: 'critical', review: 'skipped' })
  assert.equal(done.confidence.level, 'low')
  assert.ok(done.confidence.reasons.includes('critical risk without review'))
  const reviewed = contract.completion({ criteria: evaluated(['pass']), gate: gate(), risk: 'critical', review: 'pass' })
  assert.equal(reviewed.status, 'verified')
  assert.equal(reviewed.confidence.level, 'high')
})

test('completion: unverified command reasons are remaining', () => {
  const done = contract.completion({ criteria: [], gate: gate({ unverified: [{ raw: 'make', reason: 'outside verify_allow: make' }] }) })
  assert.deepEqual(done.remaining, ['outside verify_allow: make'])
  assert.equal(done.checks.notRun, 1)
})

test('completion: no criteria depends on the gate alone', () => {
  assert.equal(contract.completion({ criteria: [], gate: gate() }).status, 'verified')
  assert.equal(contract.completion({ criteria: [] }).status, 'unverified')
  assert.equal(contract.completion({ criteria: [], gate: gate({ status: 'fail' }) }).status, 'failed')
  assert.deepEqual(contract.completion({ criteria: [] }).criteria, { total: 0, evidenced: 0, pending: [], failed: [], unverifiable: [], na: [] })
})

test('completion: a gate that passed with no listed command still verifies', () => {
  const done = contract.completion({ criteria: [], gate: { status: 'pass', verified: [], flaky: [], unverified: [] } })
  assert.equal(done.status, 'verified')
  assert.deepEqual(done.confidence.reasons, ['gate passed'])
})

test('a writer cannot reach verified by declaring every criterion n/a', () => {
  const spec = contract.parseContract('Criteria:\n- Tokens are rotated')
  const reports = contract.parseCriterionReports('CC_TIERS_CRITERION: C1 na - n/a')
  const alone = contract.evaluateCriteria(spec, { reports, verified: ['npm test'] })
  assert.equal(alone[0].evidenced, false)
  const result = contract.completion({ criteria: alone, gate: { status: 'pass', verified: ['npm test'], flaky: [], unverified: [] } })
  assert.notEqual(result.status, 'verified')
  assert.notEqual(result.confidence.level, 'high')
  const reviewed = contract.evaluateCriteria(spec, { reports, verified: ['npm test'], reviewPassed: true })
  assert.equal(contract.completion({ criteria: reviewed, gate: { status: 'pass', verified: ['npm test'], flaky: [], unverified: [] }, review: 'pass' }).status, 'verified')
})

test('a check criterion is evidenced only by its own command, never by another command or a review', () => {
  const spec = contract.parseContract('Checks:\n- `npm run lint` passes')
  const other = contract.evaluateCriteria(spec, { reports: [{ id: 'C1', state: 'pass', evidence: 'npm test' }], verified: ['npm test'] })
  assert.equal(other[0].evidenced, false)
  const reviewed = contract.evaluateCriteria(spec, { reports: [{ id: 'C1', state: 'pass', evidence: 'fine' }], verified: ['npm test'], reviewPassed: true })
  assert.equal(reviewed[0].evidenced, false)
  assert.match(reviewed[0].evidence, /npm run lint` did not run/)
  assert.equal(contract.evaluateCriteria(spec, { verified: ['npm run lint'] })[0].evidenced, true)
})

test('at low risk a declared n/a never verifies, and a pending criterion keeps confidence below high', () => {
  const spec = contract.parseContract('Criteria:\n- Tokens are rotated')
  const passGate = { status: 'pass', verified: ['npm test'], flaky: [], unverified: [] }
  const na = contract.evaluateCriteria(spec, { reports: contract.parseCriterionReports('CC_TIERS_CRITERION: C1 na - n/a'), verified: ['npm test'] })
  const declared = contract.completion({ criteria: na, risk: 'low', gate: passGate })
  assert.notEqual(declared.status, 'verified')
  assert.notEqual(declared.confidence.level, 'high')
  const pending = contract.completion({ criteria: contract.evaluateCriteria(spec, { verified: ['npm test'] }), risk: 'low', gate: passGate })
  assert.equal(pending.status, 'verified', 'low risk may conclude on light checks')
  assert.equal(pending.confidence.level, 'moderate')
  assert.ok(pending.confidence.reasons.includes('criterion C1 pending'))
})

test('a pass only the writer declared keeps confidence below high and is listed, at any risk', () => {
  const passGate = { status: 'pass', verified: ['npm test'], flaky: [], unverified: [] }
  const plain = contract.parseContract('Criteria:\n- Tokens are rotated')
  const declared = contract.evaluateCriteria(plain, { reports: [{ id: 'C1', state: 'pass', evidence: 'looks right' }], verified: ['npm test'] })
  for (const risk of ['low', 'medium']) {
    const result = contract.completion({ criteria: declared, risk, gate: passGate })
    assert.notEqual(result.confidence.level, 'high', risk)
    assert.ok(result.confidence.reasons.includes('criterion C1 passed only as declared'), risk)
    assert.match(result.remaining.join('\n'), /C1 passed only as declared/, risk)
  }
  const check = contract.parseContract('Checks:\n- `npm run lint` passes')
  const unrun = contract.evaluateCriteria(check, { reports: [{ id: 'C1', state: 'pass', evidence: 'fine' }], verified: ['npm test'], reviewPassed: true })
  const result = contract.completion({ criteria: unrun, risk: 'low', gate: passGate, review: 'pass' })
  assert.notEqual(result.confidence.level, 'high')
  assert.match(result.remaining.join('\n'), /npm run lint` did not run/)
})

test('completion: criteria approved as none cap the confidence at moderate and add the reason; a user approval changes nothing', () => {
  const base = { criteria: evaluated(['pass', 'pass']), gate: gate() }
  assert.equal(contract.completion(base).confidence.level, 'high')
  const none = contract.completion({ ...base, approved: 'none' })
  assert.equal(none.status, 'verified', 'the cap moves the confidence, not the status')
  assert.equal(none.confidence.level, 'moderate')
  assert.deepEqual(none.confidence.reasons, ['gate verified 1 command', 'criteria not approved by the user'])
  assert.deepEqual(contract.completion({ ...base, approved: 'user' }), contract.completion(base))
  assert.deepEqual(contract.completion({ ...base, approved: '' }), contract.completion(base))
  const low = contract.completion({ criteria: evaluated(['pass', 'pending']), gate: gate(), approved: 'none' })
  assert.equal(low.confidence.level, 'moderate', 'a level already at moderate stays there')
  const unverified = contract.completion({ criteria: evaluated(['pending']), approved: 'none' })
  assert.equal(unverified.confidence.level, 'low', 'the cap never raises a level')
})

const REPRO_SPEC = 'Repro:\n- `node --test tests/a.test.mjs` fails before the fix (request)\n- the crash cannot be reproduced in a test'
const REPRO_COMMAND = 'node --test tests/a.test.mjs'

test('parseContract reads a Repro heading as mandatory repro criteria that take the first backticked command', () => {
  const parsed = contract.parseContract(`Criteria:\n- The list is paginated\n**Repro:**\n- \`node  --test tests/a.test.mjs\` then \`npm test\` (decided: no shell)\n- the crash cannot be reproduced in a test`)
  assert.deepEqual(parsed.criteria.map((c) => [c.id, c.kind, c.mandatory, c.check]), [['C1', 'functional', true, ''], ['C2', 'repro', true, 'node  --test tests/a.test.mjs'], ['C3', 'repro', true, '']])
  assert.equal(parsed.criteria[1].origin, 'decided: no shell')
})

test('parseReproLines reads a command with how it failed before, or none with a reason; the last line per command wins', () => {
  const text = [
    'CC_TIERS_REPRO: `node --test tests/a.test.mjs` - 3 failing, page size was 50',
    'CC_TIERS_REPRO: `node   --test tests/a.test.mjs` - on second thought, 1 failing',
    'CC_TIERS_REPRO: `npm test` - suite crashed before the fix',
    'CC_TIERS_REPRO: none - needs a device',
    'CC_TIERS_REPRO: NONE - needs a real gateway',
  ].join('\n')
  assert.deepEqual(contract.parseReproLines(text), [
    { command: 'node --test tests/a.test.mjs', evidence: 'on second thought, 1 failing' },
    { command: 'npm test', evidence: 'suite crashed before the fix' },
    { command: '', evidence: 'needs a real gateway' },
  ])
})

test('parseReproLines ignores a line with no evidence, no command, or a different shape', () => {
  const text = 'CC_TIERS_REPRO: `npm test` -\nCC_TIERS_REPRO: `npm test`\nCC_TIERS_REPRO: none\nCC_TIERS_REPRO: none -\nCC_TIERS_REPRO: npm test - failed\nCC_TIERS_REPRO: ` ` - failed\nnoise'
  assert.deepEqual(contract.parseReproLines(text), [])
  assert.deepEqual(contract.parseReproLines(undefined), [])
})

test('evaluateCriteria: a repro passes once its command passes now and a failure before is declared, and a review evidences it', () => {
  const parsed = contract.parseContract(REPRO_SPEC)
  const repro = contract.parseReproLines('CC_TIERS_REPRO: `node --test  tests/a.test.mjs` - 2 tests failed on the old code')
  const verified = [REPRO_COMMAND]
  const declared = contract.evaluateCriteria(parsed, { verified, repro })[0]
  assert.deepEqual([declared.state, declared.evidenced], ['pass', false])
  assert.equal(declared.evidence, `failed before (declared): 2 tests failed on the old code; passes now: \`${REPRO_COMMAND}\`; not yet confirmed by a review`)
  const spaced = contract.parseContract('Repro:\n- `node   --test tests/a.test.mjs`')
  assert.deepEqual(contract.evaluateCriteria(spaced, { verified, repro }).map((c) => c.state), ['pass'], 'the criterion command is compared after whitespace normalization')
  const reviewed = contract.evaluateCriteria(parsed, { verified, repro, reviewPassed: true })[0]
  assert.deepEqual([reviewed.state, reviewed.evidenced], ['pass', true])
  assert.equal(reviewed.evidence, `failed before (declared): 2 tests failed on the old code; passes now: \`${REPRO_COMMAND}\`; confirmed by a review`)
})

test('evaluateCriteria: a repro without a failure-before line is pending, and a review does not change that', () => {
  const parsed = contract.parseContract(REPRO_SPEC)
  for (const reviewPassed of [false, true]) {
    const out = contract.evaluateCriteria(parsed, { verified: [REPRO_COMMAND], repro: contract.parseReproLines('CC_TIERS_REPRO: `npm test` - failed before'), reviewPassed })[0]
    assert.deepEqual([out.state, out.evidenced, out.evidence], ['pending', false, 'no failure-before evidence'], `review ${reviewPassed}`)
  }
})

test('evaluateCriteria: a repro whose command did not pass now is not evidenced by its failure-before line', () => {
  const parsed = contract.parseContract(REPRO_SPEC)
  const repro = contract.parseReproLines(`CC_TIERS_REPRO: \`${REPRO_COMMAND}\` - failed before`)
  const other = contract.evaluateCriteria(parsed, { verified: ['npm test'], repro, reviewPassed: true })[0]
  assert.deepEqual([other.state, other.evidenced], ['pending', false])
  const longer = contract.evaluateCriteria(parsed, { verified: [`${REPRO_COMMAND} --test-name-pattern x`], repro, reviewPassed: true })[0]
  assert.deepEqual([longer.state, longer.evidenced], ['pending', false], 'a command that adds arguments is another command')
  const claimed = contract.evaluateCriteria(parsed, { verified: ['npm test'], repro, reports: [{ id: 'C1', state: 'pass', evidence: 'fine' }], reviewPassed: true })[0]
  assert.deepEqual([claimed.state, claimed.evidenced, claimed.evidence], ['pass', false, `declared; \`${REPRO_COMMAND}\` did not run`])
})

test('evaluateCriteria: none with a reason makes a repro unverifiable, and a failed report still fails it', () => {
  const parsed = contract.parseContract(REPRO_SPEC)
  const repro = contract.parseReproLines('CC_TIERS_REPRO: none - the bug needs a live gateway')
  const out = contract.evaluateCriteria(parsed, { verified: [REPRO_COMMAND], repro, reviewPassed: true })[0]
  assert.deepEqual([out.state, out.evidenced, out.evidence], ['unverifiable', false, 'the bug needs a live gateway'])
  const failed = contract.evaluateCriteria(parsed, { verified: [REPRO_COMMAND], repro, reports: [{ id: 'C1', state: 'fail', evidence: 'still broken' }] })[0]
  assert.deepEqual([failed.state, failed.evidence], ['fail', 'still broken'])
})

test('evaluateCriteria: a Repro bullet without a command behaves like a functional criterion', () => {
  const parsed = contract.parseContract(REPRO_SPEC)
  const repro = contract.parseReproLines(`CC_TIERS_REPRO: \`${REPRO_COMMAND}\` - failed before`)
  const report = [{ id: 'C2', state: 'pass', evidence: 'checked by hand' }]
  const declared = contract.evaluateCriteria(parsed, { reports: report, verified: [REPRO_COMMAND], repro })[1]
  assert.deepEqual([declared.state, declared.evidenced, declared.evidence], ['pass', false, 'declared'])
  const reviewed = contract.evaluateCriteria(parsed, { reports: report, verified: [REPRO_COMMAND], repro, reviewPassed: true })[1]
  assert.deepEqual([reviewed.state, reviewed.evidenced, reviewed.evidence], ['pass', true, 'checked by hand'])
  assert.equal(contract.evaluateCriteria(parsed, { verified: [REPRO_COMMAND], repro })[1].state, 'pending')
})

test('completion: a repro awaiting its review keeps confidence below high and blocks verified in strict mode; the review lifts both', () => {
  const parsed = contract.parseContract('Repro:\n- `node --test tests/a.test.mjs` fails before the fix')
  const repro = contract.parseReproLines(`CC_TIERS_REPRO: \`${REPRO_COMMAND}\` - failed before`)
  const passGate = { status: 'pass', verified: [REPRO_COMMAND], flaky: [], unverified: [] }
  const waiting = contract.completion({ criteria: contract.evaluateCriteria(parsed, { verified: [REPRO_COMMAND], repro }), risk: 'medium', gate: passGate })
  assert.equal(waiting.status, 'partial')
  assert.notEqual(waiting.confidence.level, 'high')
  assert.ok(waiting.confidence.reasons.includes('criterion C1 passed only as declared'))
  const reviewed = contract.completion({ criteria: contract.evaluateCriteria(parsed, { verified: [REPRO_COMMAND], repro, reviewPassed: true }), risk: 'medium', gate: passGate, review: 'pass' })
  assert.equal(reviewed.status, 'verified')
  assert.equal(reviewed.confidence.level, 'high')
  const none = contract.completion({ criteria: contract.evaluateCriteria(parsed, { verified: [REPRO_COMMAND], repro: contract.parseReproLines('CC_TIERS_REPRO: none - device only'), reviewPassed: true }), risk: 'medium', gate: passGate, review: 'pass' })
  assert.notEqual(none.status, 'verified')
  assert.ok(none.confidence.reasons.includes('criterion C1 unverifiable'))
})

test('weakenedCriteria keeps working with the repro kind: a dropped or reworded Repro bullet is weaker', () => {
  const previous = contract.parseContract('Criteria:\n- Keep A\nRepro:\n- `npm test` fails before the fix')
  assert.deepEqual(contract.weakenedCriteria(previous, contract.parseContract('Criteria:\n- Keep A\nRepro:\n- `npm test` fails before the fix (request)')), [])
  assert.deepEqual(contract.weakenedCriteria(previous, contract.parseContract('Criteria:\n- Keep A')).map((c) => [c.id, c.kind]), [['C2', 'repro']])
  assert.deepEqual(contract.weakenedCriteria(previous, contract.parseContract('Criteria:\n- Keep A\nRepro:\n- `npm test` may fail before')).map((c) => c.id), ['C2'])
})

test('completion: a failing check the writer declared pre-existing is reported, never verified, and never failed on its own', () => {
  const failing = gate({ status: 'fail', verified: [], failure: { raw: 'npm test' } })
  const counted = contract.completion({ criteria: evaluated(['pass']), gate: failing })
  assert.equal(counted.status, 'failed')
  const inherited = contract.completion({ criteria: evaluated(['pass']), gate: failing, preexisting: 'npm test' })
  assert.equal(inherited.status, 'partial')
  assert.equal(inherited.checks.failed, 1)
  assert.deepEqual(inherited.confidence.reasons, ['no verified command', '`npm test` failed and was declared pre-existing'])
  assert.equal(inherited.confidence.level, 'moderate')
  const alone = contract.completion({ criteria: evaluated(['pending']), gate: failing, preexisting: 'npm test' })
  assert.equal(alone.status, 'unverified')
  const withPass = contract.completion({ criteria: evaluated(['pass', 'pass']), gate: gate({ status: 'fail', failure: { raw: 'npm test' } }), preexisting: 'npm test' })
  assert.notEqual(withPass.status, 'verified', 'other passing commands do not hide the inherited failure')
  const reviewFailed = contract.completion({ criteria: evaluated(['pass']), gate: failing, preexisting: 'npm test', review: 'fail' })
  assert.equal(reviewFailed.status, 'failed', 'a failed review still fails the task')
  const passing = contract.completion({ criteria: evaluated(['pass']), gate: gate(), preexisting: 'npm test' })
  assert.equal(passing.status, 'verified', 'a declaration with no failing gate changes nothing')
})

test('completion: the checks of an inherited failure count the commands that ran, and a criterion is not evidenced by one that did not', () => {
  const ran = gate({ status: 'fail', verified: ['node --test tests/x.test.mjs'], preexisting: { raw: 'npm test' } })
  const inherited = contract.completion({ criteria: evaluated(['pass']), gate: ran, preexisting: 'npm test' })
  assert.deepEqual(inherited.checks, { run: 2, passed: 1, failed: 1, notRun: 0, flaky: 0 })
  assert.equal(inherited.status, 'partial')
  const report = [{ id: 'C1', state: 'pass', evidence: 'npm test' }]
  const criteria = contract.evaluateCriteria(contract.parseContract('Criteria:\n- it paginates'), { reports: report, verified: ran.verified, reviewPassed: false })
  assert.equal(criteria[0].evidenced, false, 'npm test failed and was not verified, so citing it proves nothing without a review')
})

test('checksCommand matches the command a criterion checks, by tokens and not by prefix', () => {
  const parsed = contract.parseContract('Checks:\n- `make  check-seed` passes\nCriteria:\n- it loads')
  assert.equal(contract.checksCommand(parsed.criteria[0], 'make check-seed'), true)
  assert.equal(contract.checksCommand(parsed.criteria[0], 'make check-seed-all'), false)
  assert.equal(contract.checksCommand(parsed.criteria[0], 'make'), false)
  assert.equal(contract.checksCommand(parsed.criteria[1], ''), false, 'a criterion with no command checks nothing')
})

test('checksCommand follows the cd rule of the other matches', () => {
  const parsed = contract.parseContract('Checks:\n- `make check-seed` passes\n- `cd a && make lint` passes')
  assert.equal(contract.checksCommand(parsed.criteria[0], 'cd e2e && make check-seed'), true, 'a criterion without a cd is checked behind any cd')
  assert.equal(contract.checksCommand(parsed.criteria[0], 'cd e2e && make check-seed-all'), false)
  assert.equal(contract.checksCommand(parsed.criteria[1], 'cd ./a/ && make lint'), true)
  assert.equal(contract.checksCommand(parsed.criteria[1], 'cd b && make lint'), false, 'another dir is another command')
  assert.equal(contract.checksCommand(parsed.criteria[1], 'make lint'), false)
})

test('evaluateCriteria: a failed report on a check of the declared pre-existing command is inherited, never failed or evidenced', () => {
  const parsed = contract.parseContract('Criteria:\n- it loads\nChecks:\n- `make check-seed` passes')
  const reports = [{ id: 'C1', state: 'pass', evidence: 'loads' }, { id: 'C2', state: 'fail', evidence: 'fails on (f) vendas.carteira' }]
  assert.equal(contract.evaluateCriteria(parsed, { reports })[1].state, 'fail', 'without a declaration it fails as always')
  assert.equal(contract.evaluateCriteria(parsed, { reports, preexisting: 'make other' })[1].state, 'fail', 'another declared command changes nothing')
  const [, seed] = contract.evaluateCriteria(parsed, { reports, preexisting: 'make check-seed' })
  assert.equal(seed.state, 'unverifiable')
  assert.equal(seed.evidenced, false)
  assert.equal(seed.inherited, true)
  assert.equal(seed.evidence, 'declared pre-existing: fails on (f) vendas.carteira')
  const functional = contract.evaluateCriteria(parsed, { reports: [{ id: 'C1', state: 'fail', evidence: 'broke' }], preexisting: 'make check-seed' })
  assert.equal(functional[0].state, 'fail', 'a criterion that is not a check of it still fails')
})

test('evaluateCriteria: a pre-existing command declared behind a cd is inherited by the criterion that checks it without one', () => {
  const parsed = contract.parseContract('Checks:\n- `make check-seed` passes')
  const reports = [{ id: 'C1', state: 'fail', evidence: 'known' }]
  const [seed] = contract.evaluateCriteria(parsed, { reports, preexisting: 'cd e2e && make check-seed' })
  assert.deepEqual([seed.state, seed.inherited], ['unverifiable', true])
})

test('completion: a criterion inherited from the declared pre-existing check keeps the task at most partial', () => {
  const parsed = contract.parseContract('Criteria:\n- it loads\nChecks:\n- `make check-seed` passes')
  const reports = [{ id: 'C1', state: 'pass', evidence: 'node --test tests/x.test.mjs' }, { id: 'C2', state: 'fail', evidence: 'known' }]
  const criteria = contract.evaluateCriteria(parsed, { reports, verified: ['node --test tests/x.test.mjs'], reviewPassed: true, preexisting: 'make check-seed' })
  const done = contract.completion({ criteria, gate: gate({ unverified: [{ raw: 'make check-seed', reason: 'outside verify_allow' }] }), review: 'pass', preexisting: 'make check-seed' })
  assert.equal(done.status, 'partial')
  assert.ok(done.confidence.reasons.includes('`make check-seed` failed and was declared pre-existing'))
  assert.ok(done.remaining.includes('criterion C2 unverifiable: declared pre-existing: known'))
  assert.equal(done.criteria.failed.length, 0)
})

test('evaluateCriteria: a check without a cd is credited by the same command verified behind a cd', () => {
  const parsed = contract.parseContract('Checks:\n- `make lint` exits 0 (repo: Makefile)')
  const out = contract.evaluateCriteria(parsed, { verified: ['cd e2e-suite && make lint'] })
  assert.deepEqual([out[0].state, out[0].evidenced, out[0].evidence], ['pass', true, 'cd e2e-suite && make lint'])
  const other = contract.evaluateCriteria(parsed, { verified: ['cd e2e-suite && make lint-fix'] })
  assert.equal(other[0].state, 'pending')
})

test('evaluateCriteria: a declared pass that names the command is evidenced when the gate verified it behind a cd', () => {
  const parsed = contract.parseContract('Criteria:\n- the lint is clean')
  const reports = [{ id: 'C1', state: 'pass', evidence: 'ran `make lint`, clean' }]
  const out = contract.evaluateCriteria(parsed, { reports, verified: ['cd e2e-suite && make lint'] })
  assert.deepEqual([out[0].state, out[0].evidenced, out[0].evidence], ['pass', true, 'cd e2e-suite && make lint'])
})

test('evaluateCriteria: a criterion with a cd needs the same dir', () => {
  const parsed = contract.parseContract('Checks:\n- `cd a && make lint`')
  assert.equal(contract.evaluateCriteria(parsed, { verified: ['cd b && make lint'] })[0].state, 'pending')
  assert.equal(contract.evaluateCriteria(parsed, { verified: ['make lint'] })[0].state, 'pending')
  assert.equal(contract.evaluateCriteria(parsed, { verified: ['cd ./a/ && make lint'] })[0].evidenced, true)
})

test('evaluateCriteria: a repro matches its passes-now command and its REPRO line behind a cd', () => {
  const parsed = contract.parseContract('Repro:\n- `node --test tests/a.test.mjs` fails before the fix (request)')
  const verified = ['cd pkg && node --test tests/a.test.mjs']
  const repro = contract.parseReproLines('CC_TIERS_REPRO: `cd pkg && node --test tests/a.test.mjs` - 2 tests failed')
  const out = contract.evaluateCriteria(parsed, { verified, repro, reviewPassed: true })[0]
  assert.deepEqual([out.state, out.evidenced], ['pass', true])
  assert.match(out.evidence, /failed before \(declared\): 2 tests failed; passes now: `cd pkg && node --test tests\/a\.test\.mjs`/)
  const crossed = contract.evaluateCriteria(contract.parseContract('Repro:\n- `cd a && node --test`'), { verified: ['cd a && node --test'], repro: contract.parseReproLines('CC_TIERS_REPRO: `cd b && node --test` - failed'), reviewPassed: true })[0]
  assert.equal(crossed.state, 'pending', 'a REPRO line for another dir is not the failure before')
})

test('parseCriterionReports reads the separators, a bullet and backticks, and unreadCriterionLines names the rest', () => {
  const text = [
    'CC_TIERS_CRITERION: C1 pass — long dash',
    'CC_TIERS_CRITERION: C2 pass – en dash',
    'CC_TIERS_CRITERION: C3 fail: with colon',
    'CC_TIERS_CRITERION: C4 pass (ran `npm test`)',
    '- CC_TIERS_CRITERION: C5 pass - bullet',
    '`CC_TIERS_CRITERION: C6 na - backticked`',
    '- `CC_TIERS_CRITERION: C7 pass - both`',
    'CC_TIERS_CRITERION: C8 pass - ran `npm test`',
  ].join('\n')
  assert.deepEqual(contract.parseCriterionReports(text).map((r) => [r.id, r.state, r.evidence]), [
    ['C1', 'pass', 'long dash'],
    ['C2', 'pass', 'en dash'],
    ['C3', 'fail', 'with colon'],
    ['C4', 'pass', 'ran `npm test`'],
    ['C5', 'pass', 'bullet'],
    ['C6', 'na', 'backticked'],
    ['C7', 'pass', 'both'],
    ['C8', 'pass', 'ran `npm test`'],
  ])
  assert.deepEqual(contract.unreadCriterionLines(text), [])
  const bad = 'CC_TIERS_CRITERION: C1 passed it\n- CC_TIERS_CRITERION: C2 na\nCC_TIERS_CRITERION lines are listed above\nCC_TIERS_CRITERION: C3 pass - fine'
  assert.deepEqual(contract.unreadCriterionLines(bad), ['CC_TIERS_CRITERION: C1 passed it', '- CC_TIERS_CRITERION: C2 na'])
})

const WRITER_SPEC = `CC_TIERS_SPEC_BEGIN\nCriteria:\n- The list is paginated (request)\nChecks:\n- \`${SCRIPT}\` passes (repo: package.json)\nCC_TIERS_SPEC_END`
const writerPrompt = `CC_TIERS_TASK: paging\nCC_TIERS_TIER: sonnet\nCC_TIERS_ROLE: implementer\nCC_TIERS_RESEARCH: none - local change\n${WRITER_SPEC}\nAdd pagination to src/users.js`
const writerReport = (verified) =>
  ['CC_TIERS_TASK: paging', 'CC_TIERS_TIER: sonnet', 'CC_TIERS_ROLE: implementer', `CC_TIERS_VERIFY: ${verified}`, `CC_TIERS_CRITERION: C1 pass - ${verified}`, 'CC_TIERS_CRITERION: C2 pass - the check ran', 'CC_TIERS_STATUS: pass', 'CC_TIERS_REASON: done'].join('\n')
const passingGate = (verified) => ({ status: 'pass', verified: [verified], flaky: [], unverified: [], failure: null, cached: [] })
const reportEvent = (role, text, prompt, extra = {}) => ({ kind: 'report', id: `${role}1`, tool_use_id: `${role}1`, session_id: 's', role, prompt, text, error: '', ...extra })

// Risco médio: o modo estrito só dá verified com todo critério obrigatório provado.
function startWriter(policy, prompt = writerPrompt) {
  const routing = tiers.mergeRouting(DEFAULTS, null, { review_policy: policy })
  const state = tiers.emptyState('s')
  assert.equal(tiers.checkDelegation(state, { subagent_type: 'cc-tiers:implementer', prompt }, routing, {}).deny, '')
  state.log.paging.risk = 'medium'
  return { routing, state }
}

async function inProject(files, run) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-equivalent-'))
  try {
    for (const [file, text] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(dir, file)), { recursive: true })
      await writeFile(path.join(dir, file), typeof text === 'string' ? text : JSON.stringify(text))
    }
    return await run(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

// O projectDir do evento é o diretório onde o gate rodou, como o hook Stop entrega.
const finishWriter = (files, verified) =>
  inProject(files, (dir) => {
    const { routing, state } = startWriter('never')
    return tiers.applyEvent(state, reportEvent('implementer', writerReport(verified), writerPrompt, { gate: passingGate(verified), projectDir: dir }), routing)
  })

test('applyEvent: a writer that ran npm test proves a check that is the text of scripts.test, and the completion is not partial for it', async () => {
  for (const npm of ['npm test', 'npm run test', 'npm run-script test']) {
    const done = await finishWriter({ 'package.json': { scripts: { test: SCRIPT } } }, npm)
    assert.equal(done.meta.outcome, 'pass')
    assert.equal(done.meta.completion.status, 'verified', npm)
    assert.doesNotMatch(done.message, /passed only as declared/)
    assert.match(done.message, /Criteria with evidence: 2\/2/)
  }
})

test('applyEvent: a project without that script text keeps the exact comparison and the criterion stays declared', async () => {
  for (const manifest of [undefined, { name: 'x' }, { scripts: { test: 'node --test tests/a.test.mjs' } }, { scripts: { build: SCRIPT } }]) {
    const done = await finishWriter(manifest ? { 'package.json': manifest } : {}, 'npm test')
    assert.equal(done.meta.outcome, 'pass')
    assert.equal(done.meta.completion.status, 'partial', JSON.stringify(manifest))
    assert.match(done.message, /criterion C2 passed only as declared/)
  }
})

test('applyEvent: an unreadable package.json is no error and keeps the exact comparison', async () => {
  for (const manifest of ['{ not json', '[]', '"text"', '{"scripts":"node --test"}', JSON.stringify({ scripts: [SCRIPT] })]) {
    const done = await finishWriter({ 'package.json': manifest }, 'npm test')
    assert.equal(done.meta.outcome, 'pass', manifest)
    assert.equal(done.meta.completion.status, 'partial', manifest)
    assert.match(done.message, /criterion C2 passed only as declared/)
  }
  const exact = await finishWriter({ 'package.json': '{ not json' }, SCRIPT)
  assert.equal(exact.meta.completion.status, 'verified', 'the script text itself is still the exact command')
})

test('applyEvent: the scripts come from the dir of the line the gate ran, which is the project or its cd dir', async () => {
  const files = { 'package.json': { scripts: { test: 'node --test other/' } }, 'sub/package.json': { scripts: { test: SCRIPT } } }
  assert.equal((await finishWriter(files, 'cd sub && npm test')).meta.completion.status, 'verified')
  assert.equal((await finishWriter(files, 'npm test')).meta.completion.status, 'partial', 'the project dir holds another script text')
})

test('applyEvent: a dir named __proto__ keeps its scripts through the state file', () =>
  inProject({ '__proto__/package.json': { scripts: { test: SCRIPT } }, 'package.json': { scripts: { test: 'node --test other/' } } }, (dir) => {
    const { routing, state } = startWriter('always')
    const verified = 'cd __proto__ && npm test'
    const written = tiers.applyEvent(state, reportEvent('implementer', writerReport(verified), writerPrompt, { gate: passingGate(verified), projectDir: dir }), routing)
    assert.equal(written.meta.outcome, 'review')
    assert.deepEqual(Object.keys(state.evidence.paging.scripts), ['__proto__'])
    const file = path.join(dir, 'state.json')
    tiers.saveState(file, state)
    const reloaded = tiers.loadState(file, 's')
    assert.deepEqual(Object.keys(reloaded.evidence.paging.scripts), ['__proto__'])
    tiers.releaseIdleWriters(reloaded)
    const prompt = `CC_TIERS_TASK: paging\nCC_TIERS_TIER: sonnet\nCC_TIERS_ROLE: reviewer\n${WRITER_SPEC}\ndiff --git a/src/users.js`
    assert.equal(tiers.checkDelegation(reloaded, { subagent_type: 'cc-tiers:reviewer', prompt }, routing, {}).deny, '')
    const text = ['CC_TIERS_TASK: paging', 'CC_TIERS_TIER: opus', 'CC_TIERS_ROLE: reviewer', 'CC_TIERS_REVIEW: pass', 'CC_TIERS_STATUS: pass', 'CC_TIERS_REASON: done'].join('\n')
    const reviewed = tiers.applyEvent(reloaded, reportEvent('reviewer', text, prompt), routing)
    assert.equal(reviewed.meta.completion.status, 'verified')
  }))

test('applyEvent: a review that finishes the task still sees the scripts read when the writer passed', () =>
  inProject({ 'package.json': { scripts: { test: SCRIPT } } }, (dir) => {
    const { routing, state } = startWriter('always')
    const written = tiers.applyEvent(state, reportEvent('implementer', writerReport('npm test'), writerPrompt, { gate: passingGate('npm test'), projectDir: dir }), routing)
    assert.equal(written.meta.outcome, 'review')
    tiers.releaseIdleWriters(state)
    const prompt = `CC_TIERS_TASK: paging\nCC_TIERS_TIER: sonnet\nCC_TIERS_ROLE: reviewer\n${WRITER_SPEC}\ndiff --git a/src/users.js`
    assert.equal(tiers.checkDelegation(state, { subagent_type: 'cc-tiers:reviewer', prompt }, routing, {}).deny, '')
    const text = ['CC_TIERS_TASK: paging', 'CC_TIERS_TIER: opus', 'CC_TIERS_ROLE: reviewer', 'CC_TIERS_REVIEW: pass', 'CC_TIERS_STATUS: pass', 'CC_TIERS_REASON: done'].join('\n')
    const reviewed = tiers.applyEvent(state, reportEvent('reviewer', text, prompt), routing)
    assert.equal(reviewed.meta.outcome, 'pass')
    assert.equal(reviewed.meta.completion.status, 'verified')
    assert.doesNotMatch(reviewed.message, /passed only as declared/)
  }))

test('prepareReport: the real gate that ran the text of a script proves a check of npm test', () =>
  inProject({ 'tests/ok.test.mjs': "import { test } from 'node:test'\ntest('ok', () => {})\n", 'package.json': { scripts: { test: 'node --test tests/ok.test.mjs' } } }, (dir) => {
    const prompt = writerPrompt.replace(SCRIPT, 'npm test')
    const { routing, state } = startWriter('never', prompt)
    const text = writerReport('node --test tests/ok.test.mjs')
    const prepared = tiers.prepareReport({ routing, ccCost: false, projectDir: dir, dataDir: '' }, reportEvent('implementer', text, prompt))
    assert.equal(prepared.gate.status, 'pass', JSON.stringify(prepared.gate))
    const done = tiers.applyEvent(state, prepared, routing)
    assert.equal(done.meta.completion.status, 'verified')
    assert.doesNotMatch(done.message, /passed only as declared/)
  }))
