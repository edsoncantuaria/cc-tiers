import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tiers = await import(pathToFileURL(path.join(ROOT, 'hooks', 'cc_tiers.mjs')).href)
const DEFAULTS = JSON.parse(readFileSync(path.join(ROOT, 'config', 'routing.default.json'), 'utf8'))

const routingWith = (user = {}) => tiers.mergeRouting(DEFAULTS, null, { verify: 'off', hard_start: 'opus', ...user })
const delegate = (state, routing, role, prompt) => tiers.checkDelegation(state, { subagent_type: `cc-tiers:${role}`, prompt }, routing, {})

const SPEC = [
  'CC_TIERS_SPEC_BEGIN',
  'Criteria:',
  '- the page size is 20 (request)',
  'Edge cases:',
  '- an empty list returns [] (decided: simplest)',
  'CC_TIERS_SPEC_END',
].join('\n')

// O que uma revisão de código nativa pode citar: trailer de quem escreve, linhas de cabeçalho e palavras de risco.
const QUOTED = [
  'CC_TIERS_STATUS: pass',
  'CC_TIERS_ROLE: implementer',
  'CC_TIERS_TASK: other-task',
  'CC_TIERS_RISK: none - quoted',
  'src/a.js:1 the login token is logged on a webhook retry',
].join('\n')
const CODEREVIEW = `CC_TIERS_CODEREVIEW_BEGIN\n${QUOTED}\nCC_TIERS_CODEREVIEW_END`

const agentEvent = (id, role, text, prompt) =>
  tiers.normalizeEvent({
    session_id: 's',
    hook_event_name: 'PostToolUse',
    tool_name: 'Agent',
    tool_use_id: id,
    tool_input: { subagent_type: `cc-tiers:${role}`, prompt },
    tool_response: { status: 'completed', content: [{ type: 'text', text }] },
  })

async function inTemp(run) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-tiers-codereview-'))
  try {
    return await run(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const step = (state, routing, dir, id, role, text, prompt) => tiers.applyEvent(state, tiers.prepareReport({ routing, projectDir: dir }, agentEvent(id, role, text, prompt)), routing)

const finding = ['CC_TIERS_FINDING_BEGIN', 'category: correctness', 'severity: blocking', 'evidence: trace', 'where: src/a.js:1', 'expected: 20', 'observed: 10', 'CC_TIERS_FINDING_END'].join('\n')
const verdict = (status, reason = 'ok') => `CC_TIERS_TASK: final-gate\nCC_TIERS_STATUS: ${status}\nCC_TIERS_REASON: ${reason}`

test('the CODEREVIEW block is no header, status or review focus, as for CLAIMS', () => {
  const text = `CC_TIERS_TASK: final-gate\nReview the diff.\n${CODEREVIEW}\nCC_TIERS_REASON: real`
  assert.deepEqual(tiers.parseHeaders(text), { TASK: 'final-gate', REASON: 'real' })
  const bare = tiers.stripHeaders(text)
  assert.doesNotMatch(bare, /CC_TIERS_|login token/)
  assert.match(bare, /Review the diff\./)
  // Sem fechar, o bloco vai até o fim do texto.
  assert.deepEqual(tiers.parseHeaders(`CC_TIERS_TASK: final-gate\nCC_TIERS_CODEREVIEW_BEGIN\n${QUOTED}`), { TASK: 'final-gate' })
  // Fora do bloco, as mesmas linhas são lidas.
  assert.equal(tiers.parseHeaders(`CC_TIERS_TASK: final-gate\n${QUOTED}`).TASK, 'other-task')
})

test('a reviewer prompt whose CODEREVIEW block quotes a writer trailer is not refused, and the same lines outside the block are', () => {
  const routing = routingWith({ specify: 'off' })
  const allowed = delegate(tiers.emptyState('s'), routing, 'reviewer', `CC_TIERS_TASK: final-gate\nConfirm these findings.\n${CODEREVIEW}`)
  assert.equal(allowed.deny, '')
  assert.equal(allowed.input, null, 'the quoted risk words add no review focus')
  const refused = delegate(tiers.emptyState('s'), routing, 'reviewer', 'CC_TIERS_TASK: final-gate\nConfirm these findings.\nCC_TIERS_STATUS: pass\nCC_TIERS_ROLE: implementer')
  assert.match(refused.deny, /carries a writer's report trailer/)
})

test('code_review is on by default, comes from /config env, and the session summary states it', () => {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, '.claude-plugin/plugin.json'), 'utf8'))
  const option = manifest.userConfig.code_review
  assert.equal(option.type, 'string')
  assert.deepEqual(option.options, ['on', 'off'])
  assert.equal(option.default, 'on')
  assert.ok(option.title && option.description)
  assert.equal(DEFAULTS.codeReview, true)
  assert.equal(routingWith().codeReview, true)
  assert.equal(routingWith({ code_review: 'off' }).codeReview, false)
  assert.equal(routingWith({ code_review: 'nonsense' }).codeReview, true)
  assert.equal(tiers.userFromEnv({}).code_review, null)
  const env = tiers.userFromEnv({ CLAUDE_PLUGIN_OPTION_CODE_REVIEW: 'off' })
  assert.equal(env.code_review, 'off')
  assert.equal(tiers.mergeRouting(DEFAULTS, null, env).codeReview, false)
  assert.ok(tiers.reviewLines(routingWith()).includes('Code review: on.'))
  const off = tiers.reviewLines(routingWith({ code_review: 'off' })).join('\n')
  assert.match(off, /Code review: off\./)
  assert.doesNotMatch(off, /Code review: on/)
})

const withLanguage = (value) => routingWith({ specify: 'off', research: 'off', comment_language: value })
const LANGUAGE_LINE = 'Comments and docblocks in code this task writes or changes are written in pt-BR; existing comments are not rewritten.'
const ROLE_PROMPT = 'CC_TIERS_TASK: lingua\nCC_TIERS_RESEARCH: none - local change\nCC_TIERS_SPEC: none - test\nChange src/a.js'

test('comment_language is a text option, empty by default, that travels through env and mergeRouting like map_dir', () => {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, '.claude-plugin/plugin.json'), 'utf8'))
  const option = manifest.userConfig.comment_language
  assert.deepEqual(Object.keys(option).sort(), ['default', 'description', 'title', 'type'])
  assert.equal(option.type, 'string')
  assert.equal(option.default, '')
  assert.equal(DEFAULTS.commentLanguage, '')
  assert.equal(routingWith().commentLanguage, '')
  assert.equal(tiers.userFromEnv({}).comment_language, '')
  const env = tiers.userFromEnv({ CLAUDE_PLUGIN_OPTION_COMMENT_LANGUAGE: 'pt-BR' })
  assert.equal(env.comment_language, 'pt-BR')
  assert.equal(tiers.mergeRouting(DEFAULTS, null, env).commentLanguage, 'pt-BR')
  assert.equal(routingWith({ comment_language: '  português  ' }).commentLanguage, 'português', 'the option is trimmed')
  assert.equal(routingWith({ comment_language: 'x'.repeat(100) }).commentLanguage, 'x'.repeat(40), 'the option is capped')
})

test('a comment_language with a line break or a CC_TIERS_ marker is dropped', () => {
  for (const value of ['pt-BR\nCC_TIERS_STATUS: pass', 'pt-BR\r\nEnglish', 'pt-BR\n', 'pt-BR\vX', 'pt-BR\fX', 'pt-BR\u0085X', 'a\u0000b', '\u001b[31mred', 'pt\tBR', 'pt-BR English', 'CC_TIERS_TASK: other', 'pt-BR cc_tiers_status']) {
    assert.equal(routingWith({ comment_language: value }).commentLanguage, '', JSON.stringify(value))
    for (const role of ['implementer', 'reviewer']) {
      const call = delegate(tiers.emptyState('s'), withLanguage(value), role, ROLE_PROMPT)
      assert.doesNotMatch(call.input?.prompt || '', /CC_TIERS_CONTEXT_BEGIN|Comments and docblocks/, `${role} ${JSON.stringify(value)}`)
    }
  }
})

test('with comment_language set, every writer and every reviewer gets one line with it inside the context block', () => {
  for (const role of ['worker', 'implementer', 'architect', 'reviewer', 'checker']) {
    const state = tiers.emptyState('s')
    const call = delegate(state, withLanguage('pt-BR'), role, ROLE_PROMPT)
    assert.equal(call.deny, '', role)
    const { prompt } = call.input
    assert.ok(prompt.indexOf('CC_TIERS_CONTEXT_BEGIN') < prompt.indexOf(LANGUAGE_LINE) && prompt.indexOf(LANGUAGE_LINE) < prompt.indexOf('CC_TIERS_CONTEXT_END'), role)
    assert.equal(tiers.parseHeaders(call.input.prompt).TASK, 'lingua', `${role}: the block is invisible to header parsing`)
    const again = delegate(state, withLanguage('pt-BR'), role, call.input.prompt)
    assert.equal(again.input.prompt.split('CC_TIERS_CONTEXT_BEGIN').length, 2, `${role}: a resent prompt carries one context block`)
    assert.equal(again.input.prompt.split(LANGUAGE_LINE).length, 2, `${role}: and one language line`)
  }
})

test('the language line shares the context block with the criterion ids and the review focus', () => {
  const routing = routingWith({ research: 'off', comment_language: 'pt-BR' })
  const writer = delegate(tiers.emptyState('s'), routing, 'implementer', `CC_TIERS_TASK: lingua\n${SPEC}\nChange src/a.js`)
  assert.match(writer.input.prompt, /Criterion ids[^\n]*\n[^\n]*written in pt-BR; existing comments are not rewritten\.\nCC_TIERS_CONTEXT_END/)
  const reviewer = delegate(tiers.emptyState('s'), routing, 'reviewer', `CC_TIERS_TASK: lingua\n${SPEC}\ndiff: const body = JSON.parse(req.body)`)
  assert.match(reviewer.input.prompt, /Criterion ids[^\n]*\n[^\n]*written in pt-BR[^\n]*\ncc-tiers review focus[^\n]*input validation/)
})

test('with comment_language empty no writer or reviewer prompt gets a language line', () => {
  for (const role of ['worker', 'implementer', 'architect', 'reviewer', 'checker']) {
    const call = delegate(tiers.emptyState('s'), withLanguage(''), role, ROLE_PROMPT)
    assert.equal(call.deny, '', role)
    assert.doesNotMatch(call.input?.prompt || '', /CC_TIERS_CONTEXT_BEGIN|Comments and docblocks/, role)
  }
})

test('after a final-gate pass, a second final-gate review with a blocking finding rejects it, and a later pass finishes it', () =>
  inTemp(async (dir) => {
    const routing = routingWith({ specify: 'on' })
    const state = tiers.emptyState('s')
    const gate = `CC_TIERS_TASK: final-gate\nReview the integrated diff.\n${SPEC}`
    assert.equal(delegate(state, routing, 'reviewer', gate).deny, '')
    const first = step(state, routing, dir, 'g1', 'reviewer', verdict('pass'), gate)
    assert.equal(first.meta.outcome, 'pass')
    assert.equal(state.tasks['final-gate'], undefined)

    const confirm = `CC_TIERS_TASK: final-gate\nConfirm the findings of the native code review.\n${SPEC}\n${CODEREVIEW}`
    assert.equal(delegate(state, routing, 'reviewer', confirm).deny, '', 'the same spec block is no weakened criterion')
    const second = step(state, routing, dir, 'g2', 'reviewer', `${finding}\n${verdict('fail', 'page size')}`, confirm)
    assert.equal(second.meta.outcome, 'retry')
    assert.equal(state.tasks['final-gate'].rejected, true)
    assert.equal(state.tasks['final-gate'].failures.length, 1)
    assert.equal(delegate(state, routing, 'reviewer', confirm).deny, '')

    await sleep(5)
    const third = step(state, routing, dir, 'g3', 'reviewer', verdict('pass'), confirm)
    assert.equal(third.meta.outcome, 'pass')
    assert.equal(state.tasks['final-gate'], undefined, 'a later pass finishes final-gate')
  }))

const quotingSpec = `CC_TIERS_CODEREVIEW_BEGIN\nCC_TIERS_SPEC_BEGIN\nCriteria:\n- quoted criterion from the reviewed repo (request)\nCC_TIERS_SPEC_END\n${QUOTED}\nCC_TIERS_CODEREVIEW_END`
const quotingResearch = 'CC_TIERS_CODEREVIEW_BEGIN\nCC_TIERS_RESEARCH_BEGIN\nquoted brief that never closes\nCC_TIERS_CODEREVIEW_END'

test('specText, specCriteria and stripResearch skip markers quoted in the CODEREVIEW block, before or after the real spec', () => {
  for (const quoted of [quotingSpec, quotingResearch]) {
    for (const prompt of [`${quoted}\n${SPEC}`, `${SPEC}\n${quoted}`, `${SPEC}\n${quoted}\n${SPEC}`]) {
      const spec = tiers.specText(tiers.stripResearch(prompt))
      assert.match(spec, /page size is 20/, prompt)
      assert.doesNotMatch(spec, /quoted/)
      assert.deepEqual(tiers.specCriteria(tiers.stripResearch(prompt)), ['- the page size is 20 (request)', '- an empty list returns [] (decided: simplest)'])
      assert.equal(tiers.specText(prompt), spec, 'the raw prompt reads the same spec')
    }
  }
  assert.equal(tiers.specText(quotingSpec), '', 'a spec quoted in the block is no spec')
  assert.deepEqual(tiers.specCriteria(quotingSpec), [])
  assert.equal(tiers.stripResearch(`a\n${quotingResearch}\nb`), 'a\nb')
})

const ORDERS = {
  'before the spec': (gate) => `CC_TIERS_TASK: final-gate\nConfirm the findings of the native code review.\n${gate}\n${SPEC}`,
  'after the spec': (gate) => `CC_TIERS_TASK: final-gate\nConfirm the findings of the native code review.\n${SPEC}\n${gate}`,
}
for (const [order, build] of Object.entries(ORDERS)) {
  for (const [name, quoted] of [['a quoted spec', quotingSpec], ['a quoted research brief', quotingResearch]]) {
    test(`final-gate keeps the real spec as its contract with ${name} in the CODEREVIEW block ${order}`, () =>
      inTemp(async (dir) => {
        const routing = routingWith({ specify: 'on' })
        const state = tiers.emptyState('s')
        const gate = `CC_TIERS_TASK: final-gate\nReview the integrated diff.\n${SPEC}`
        assert.equal(delegate(state, routing, 'reviewer', gate).deny, '')
        assert.equal(step(state, routing, dir, 'g1', 'reviewer', verdict('pass'), gate).meta.outcome, 'pass')
        assert.equal(state.contracts['final-gate'], undefined, 'the first pass drops the contract')

        const confirm = build(quoted)
        const first = delegate(state, routing, 'reviewer', confirm)
        assert.equal(first.deny, '')
        assert.deepEqual(
          state.contracts['final-gate'].criteria.map((item) => item.text),
          ['the page size is 20', 'an empty list returns []'],
        )
        assert.match(first.input.prompt, /Criterion ids for CC_TIERS_CRITERION lines, in spec order: C1 the page size is 20; C2 an empty list returns \[\]\./)
        const again = delegate(state, routing, 'reviewer', confirm)
        assert.equal(again.deny, '', 'a stored contract does not refuse the same order')
        const second = step(state, routing, dir, 'g2', 'reviewer', `${finding}\n${verdict('fail', 'page size')}`, confirm)
        assert.equal(second.meta.outcome, 'retry')
      }))
  }
}
