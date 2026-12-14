import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { resolveMap } = await import(pathToFileURL(path.join(ROOT, 'hooks', 'map.mjs')).href)
const tiers = await import(pathToFileURL(path.join(ROOT, 'hooks', 'cc_tiers.mjs')).href)
const DEFAULTS = JSON.parse(readFileSync(path.join(ROOT, 'config', 'routing.default.json'), 'utf8'))

/** Um home com `.claude/mapas`, mais a pasta de projetos, removidos ao fim do teste. */
function workspace(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'cc-tiers-map-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const home = path.join(dir, 'home')
  const maps = path.join(home, '.claude', 'mapas')
  const projects = path.join(dir, 'projects')
  for (const folder of [maps, projects]) mkdirSync(folder, { recursive: true })
  const project = (name) => {
    const folder = path.join(projects, name)
    mkdirSync(folder, { recursive: true })
    return folder
  }
  const map = (name, body, where = maps) => {
    mkdirSync(where, { recursive: true })
    const file = path.join(where, name)
    writeFileSync(file, body)
    return file
  }
  return { dir, home, maps, projects, project, map }
}

const header = (value) => `# Mapa — x\n\n- **Path:** ${value}\n- **Stack:** Node\n`

test('the project file wins over a map in the maps folder', (t) => {
  const { home, maps, project, map } = workspace(t)
  const app = project('app')
  map('app.md', header(`\`${app}\``))
  mkdirSync(path.join(app, '.claude'))
  const own = path.join(app, '.claude', 'cc-tiers-map.md')
  writeFileSync(own, '# own\n')
  assert.equal(resolveMap(app, { home }), own)
  assert.equal(resolveMap(app, { mapDir: maps, home: '/nowhere' }), own)
})

test('a Path line that names the project folder wins over a file named after the folder', (t) => {
  const { home, maps, project, map } = workspace(t)
  const app = project('app')
  const named = map('app.md', header('`/somewhere/else`'))
  const declared = map('other-name.md', header(`\`${app}\``))
  assert.notEqual(declared, named)
  assert.equal(resolveMap(app, { home }), declared)
})

test('the Path line reads in its markdown shape, bare, bold and with a note after the backticks', (t) => {
  const { home, project, map } = workspace(t)
  const shapes = {
    markdown: (dir) => `- **Path:** \`${dir}\``,
    bare: (dir) => `Path: ${dir}`,
    bullet: (dir) => `- Path: ${dir}`,
    boldOutside: (dir) => `- **Path**: ${dir}`,
    note: (dir) => `- **Path:** \`${dir}\` (lowercase — the real code)`,
  }
  for (const [name, shape] of Object.entries(shapes)) {
    const dir = project(name)
    const file = map(`map-${name}.md`, `# Mapa\n\n${shape(dir)}\n- **Stack:** Node\n`)
    assert.equal(resolveMap(dir, { home }), file, name)
  }
})

test('the Path line is compared by real path: a link to the project and a link in the line both match', (t) => {
  const { home, projects, project, map } = workspace(t)
  const app = project('app')
  const link = path.join(projects, 'link')
  symlinkSync(app, link)
  const file = map('real.md', header(`\`${app}\``))
  assert.equal(resolveMap(link, { home }), file, 'the project is opened through a link')
  const viaLink = map('via-link.md', header(`\`${link}\``))
  assert.equal(resolveMap(app, { home }), file, 'sorted order picks the first match')
  rmSync(file)
  assert.equal(resolveMap(app, { home }), viaLink, 'the line names a link to the project')
})

test('names that differ only by case are not mixed up', (t) => {
  const { home, maps, projects, map } = workspace(t)
  const upper = path.join(projects, 'Qualicheck')
  const lower = path.join(projects, 'qualicheck')
  mkdirSync(upper)
  // Num sistema de arquivos que ignora a caixa os dois nomes são a mesma pasta, e o teste não tem o que provar.
  try {
    mkdirSync(lower)
  } catch {
    return
  }
  const upperMap = map('Qualicheck.md', header(`\`${upper}\``))
  const lowerMap = map('qualicheck.md', header(`\`${lower}\``))
  if (readdirSync(maps).length < 2) return
  assert.equal(resolveMap(upper, { home }), upperMap)
  assert.equal(resolveMap(lower, { home }), lowerMap)
  // Sem linha Path, o nome da pasta tem de ser igual, caixa incluída.
  writeFileSync(upperMap, '# sem path\n')
  writeFileSync(lowerMap, '# sem path\n')
  assert.equal(resolveMap(upper, { home }), upperMap)
  assert.equal(resolveMap(lower, { home }), lowerMap)
  rmSync(upperMap)
  assert.equal(resolveMap(upper, { home }), '', 'qualicheck.md is not the map of Qualicheck')
  assert.equal(resolveMap(lower, { home }), lowerMap)
})

test('a map named after the folder is the last resort, and the name is exact', (t) => {
  const { home, project, map } = workspace(t)
  const app = project('app')
  const file = map('app.md', '# no Path line here\n')
  assert.equal(resolveMap(app, { home }), file)
  assert.equal(resolveMap(project('App'), { home }), '', 'case differs')
  assert.equal(resolveMap(project('app.md'), { home }), '', 'the extension is not part of the name')
  assert.equal(resolveMap(project('ap'), { home }), '', 'no partial name')
})

test('only the head of a map is read: a Path line far down is ignored', (t) => {
  const { home, project, map } = workspace(t)
  const app = project('app')
  map('late.md', `${'filler line\n'.repeat(30)}- **Path:** \`${app}\`\n`)
  assert.equal(resolveMap(app, { home }), '')
  const head = project('head')
  const file = map('early.md', `# Mapa\n\n- **Path:** \`${head}\`\n${'x'.repeat(200000)}\n`)
  assert.equal(resolveMap(head, { home }), file)
})

test('a relative Path line names no project', (t) => {
  const { home, project, map } = workspace(t)
  const app = project('app')
  map('relative.md', header('`.`'))
  map('relative-name.md', header('`app`'))
  assert.equal(resolveMap(app, { home }), '')
})

test('the maps folder is map_dir, with ~ expanded to the home folder, and defaults to ~/.claude/mapas', (t) => {
  const { home, project, map } = workspace(t)
  const app = project('app')
  const custom = map('app.md', '# custom\n', path.join(home, 'custom-maps'))
  assert.equal(resolveMap(app, { home }), '', 'the default folder has no such map')
  assert.equal(resolveMap(app, { mapDir: '~/custom-maps', home }), custom)
  assert.equal(resolveMap(app, { mapDir: '~', home }), '', '~ alone is the home folder itself')
  assert.equal(resolveMap(app, { mapDir: path.join(home, 'custom-maps'), home: '/nowhere' }), custom)
  assert.equal(resolveMap(app, { mapDir: `  ${path.join(home, 'custom-maps')}  `, home: '/nowhere' }), custom, 'the option is trimmed')
  const standard = map('app.md', '# standard\n')
  assert.equal(resolveMap(app, { home }), standard)
  assert.equal(resolveMap(app, { mapDir: '', home }), standard, 'empty means the default')
  assert.equal(resolveMap(app, { mapDir: '~other/custom-maps', home }), '', '~user is not expanded')
})

test('a missing maps folder, a missing project or an empty project dir is no map and no error', (t) => {
  const { dir, home, project } = workspace(t)
  const app = project('app')
  assert.equal(resolveMap(app, { mapDir: path.join(dir, 'nope'), home }), '')
  assert.equal(resolveMap(app, { mapDir: '~/nope', home }), '')
  const file = path.join(dir, 'not-a-folder')
  writeFileSync(file, '')
  assert.equal(resolveMap(app, { mapDir: file, home }), '', 'a file where a folder was expected')
  assert.equal(resolveMap(path.join(dir, 'gone'), { home }), '')
  assert.equal(resolveMap('', { home }), '')
  assert.equal(resolveMap(undefined, { home }), '')
})

test('a directory named like a map is skipped', (t) => {
  const { home, maps, project, map } = workspace(t)
  const app = project('app')
  mkdirSync(path.join(maps, 'a-folder.md'))
  const file = map('z.md', header(`\`${app}\``))
  assert.equal(resolveMap(app, { home }), file)
})

/** Nome, tamanho e data de cada arquivo da árvore, para ver que nada mudou. */
function snapshot(root) {
  const seen = {}
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name)
      const info = statSync(file)
      seen[file] = `${info.size}:${info.mtimeMs}`
      if (entry.isDirectory()) walk(file)
    }
  }
  walk(root)
  return seen
}

test('resolving a map writes nothing, and the helper has no write call', (t) => {
  const { dir, home, project, map } = workspace(t)
  const app = project('app')
  map('app.md', header(`\`${app}\``))
  const before = snapshot(dir)
  resolveMap(app, { home })
  resolveMap(path.join(dir, 'gone'), { home })
  assert.deepEqual(snapshot(dir), before)
  const source = readFileSync(path.join(ROOT, 'hooks', 'map.mjs'), 'utf8')
  assert.doesNotMatch(source, /write|mkdir|unlink|rename|rm(Sync)?\(|appendFile|copyFile|chmod|utimes/i)
})

const routingWith = (user = {}) => tiers.mergeRouting(DEFAULTS, null, user)
const summary = (snapshotArg) => tiers.formatSessionContext(routingWith(), 'none', snapshotArg).split('\n')

test('the session summary carries one Repo map line right after the Project routing file line', () => {
  const found = summary({ map: '/maps/app.md' })
  const at = found.findIndex((line) => line.startsWith('Project routing file:'))
  assert.equal(found[at + 1], "Repo map: /maps/app.md. Read it before assuming the stack, the test or lint command, or the base branch; the repo's own versioned CLAUDE.md wins over it, and it wins over generic rules.")
  assert.equal(found.filter((line) => line.startsWith('Repo map:')).length, 1)
  const none = summary({ map: '' })
  assert.equal(none[none.findIndex((line) => line.startsWith('Project routing file:')) + 1], 'Repo map: none. /cc-tiers:setup writes one; until then take commands from the Makefile, the manifest or the README, and never invent one.')
})

test('the summary has no Repo map line for a caller that passes no map, and the line never sits between Research and Failure research', () => {
  assert.equal(summary({}).some((line) => line.startsWith('Repo map')), false)
  assert.equal(tiers.formatSessionContext(routingWith(), 'none').includes('Repo map'), false)
  for (const map of ['/maps/app.md', '']) {
    const found = summary({ map })
    const research = found.findIndex((line) => line.startsWith('Research: on'))
    const failure = found.findIndex((line) => line.startsWith('Failure research: on'))
    const repo = found.findIndex((line) => line.startsWith('Repo map'))
    assert.equal(failure, research + 1)
    assert.ok(repo > failure)
  }
})

test('map_dir is a text option with only the keys userConfig accepts, empty by default, and it travels through env and mergeRouting', () => {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8'))
  const option = manifest.userConfig.map_dir
  assert.deepEqual(Object.keys(option).sort(), ['default', 'description', 'title', 'type'])
  assert.equal(option.type, 'string')
  assert.equal(option.default, '')
  assert.ok(option.title && option.description)
  assert.equal(DEFAULTS.mapDir, '')
  assert.equal(routingWith().mapDir, '')
  assert.equal(tiers.userFromEnv({}).map_dir, '')
  const env = tiers.userFromEnv({ CLAUDE_PLUGIN_OPTION_MAP_DIR: '~/maps' })
  assert.equal(env.map_dir, '~/maps')
  assert.equal(tiers.mergeRouting(DEFAULTS, null, env).mapDir, '~/maps')
  assert.equal(routingWith({ map_dir: '  /srv/maps  ' }).mapDir, '/srv/maps')
})

/** O hook de início de sessão num processo, com HOME e o projeto dados. */
function startSession({ home, project, mapDir = '' }) {
  const proc = spawnSync(process.execPath, [path.join(ROOT, 'hooks', 'session_start.mjs')], {
    input: JSON.stringify({ session_id: 'sess-map', hook_event_name: 'SessionStart', source: 'startup' }),
    encoding: 'utf8',
    env: {
      ...process.env,
      HOME: home,
      CLAUDE_PLUGIN_ROOT: ROOT,
      CLAUDE_PLUGIN_DATA: path.join(home, 'data'),
      CLAUDE_PROJECT_DIR: project,
      CLAUDE_PLUGIN_OPTION_MAP_DIR: mapDir,
    },
  })
  assert.equal(proc.status, 0, proc.stderr)
  return JSON.parse(proc.stdout).hookSpecificOutput.additionalContext
}

test('the SessionStart hook names the map it found, honours map_dir and says none without one', (t) => {
  const { home, maps, project, map } = workspace(t)
  const app = project('app')
  const file = map('app.md', header(`\`${app}\``))
  assert.match(startSession({ home, project: app }), new RegExp(`^Repo map: ${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\. Read it before`, 'm'))
  const elsewhere = path.join(home, 'elsewhere')
  map('app.md', '# custom\n', elsewhere)
  assert.match(startSession({ home, project: app, mapDir: elsewhere }), /^Repo map: .*elsewhere.app\.md\./m, 'map_dir swaps the folder, and the Path line there is absent so the name matches')
  rmSync(file)
  rmSync(path.join(elsewhere, 'app.md'))
  assert.equal(readdirSync(maps).length, 0)
  const none = startSession({ home, project: app })
  assert.match(none, /^Repo map: none\. \/cc-tiers:setup writes one;/m)
  assert.match(startSession({ home, project: app, mapDir: path.join(home, 'nope') }), /^Repo map: none\./m, 'a missing folder is no error')
})

test('the map skill names its resolution, its precedence and the no-map path, with no repository table', () => {
  const text = readFileSync(path.join(ROOT, 'skills', 'map', 'SKILL.md'), 'utf8')
  assert.match(text, /^---\nname: map\ndescription: "[^"]*(stack|commands|base branch)[^"]*"\n---\n/)
  for (const part of ['.claude/cc-tiers-map.md', 'Path:', '<folder name>.md', 'map_dir', 'CLAUDE.md', 'Makefile', '/cc-tiers:setup', 'never invent']) {
    assert.ok(text.includes(part), part)
  }
  assert.doesNotMatch(text, /\|\s*---/, 'no table')
  assert.doesNotMatch(text, /controllab|qualicheck|flow-/i)
})

test('the researcher reads the map the summary names first, and the lock wins where they differ', () => {
  const text = readFileSync(path.join(ROOT, 'agents', 'researcher.md'), 'utf8')
  assert.match(text, /repo map[^\n]*read it first[^\n]*lock/i)
})
