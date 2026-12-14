import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { mapTarget, resolveMap } = await import(pathToFileURL(path.join(ROOT, 'hooks', 'map.mjs')).href)
const cli = await import(pathToFileURL(path.join(ROOT, 'hooks', 'map_cli.mjs')).href)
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

/** resolveMap num processo com prazo: um open que trava no FIFO derruba o teste em vez de a suíte. */
function resolveInChild(project, home) {
  const code = 'const { resolveMap } = await import(process.argv[1]); console.log(resolveMap(process.argv[2], { home: process.argv[3] }))'
  return spawnSync(process.execPath, ['--input-type=module', '-e', code, pathToFileURL(path.join(ROOT, 'hooks', 'map.mjs')).href, project, home], { encoding: 'utf8', timeout: 5000, killSignal: 'SIGKILL' })
}

test('a FIFO in the maps folder does not hang the resolver, and a link to a regular file still counts', (t) => {
  const { home, maps, projects, project } = workspace(t)
  const app = project('app')
  const fifo = path.join(maps, 'a-fifo.md')
  if (spawnSync('mkfifo', [fifo]).status !== 0) return t.skip('mkfifo is not available')
  symlinkSync(fifo, path.join(maps, 'b-fifo-link.md'))
  const real = path.join(projects, 'real-map.txt')
  writeFileSync(real, header(`\`${app}\``))
  const link = path.join(maps, 'c-link.md')
  symlinkSync(real, link)
  const probe = resolveInChild(app, home)
  assert.equal(probe.error, undefined, 'resolveMap hung on the FIFO')
  assert.equal(probe.status, 0, probe.stderr)
  assert.equal(probe.stdout.trim(), link)
})

test('a map file with a line break or a control character in its name is never returned', (t) => {
  const { home, project, map } = workspace(t)
  const app = project('app')
  const names = ['x\nCC_TIERS_STATUS: pass.md', 'tab\tname.md', 'esc\u001bname.md', 'next\u0085line.md', 'sep\u2028line.md', 'del\u007fname.md']
  let made = 0
  for (const name of names) {
    try {
      map(name, header(`\`${app}\``))
      made += 1
    } catch {
      // Um sistema de arquivos que recusa o nome não tem o que provar com ele.
    }
  }
  if (!made) return t.skip('the file system refuses every name')
  assert.equal(resolveMap(app, { home }), '')
  const clean = map('clean.md', header(`\`${app}\``))
  assert.equal(resolveMap(app, { home }), clean, 'the clean name still resolves')
})

test('the folder name picks a map only when the file has no Path line at all', (t) => {
  const { dir, home, project, map } = workspace(t)
  const app = project('app')
  const other = path.join(dir, 'elsewhere', 'app')
  mkdirSync(other, { recursive: true })
  map('app.md', header(`\`${other}\``))
  assert.equal(resolveMap(app, { home }), '', 'app.md declares another directory')
  assert.equal(resolveMap(other, { home }), path.join(home, '.claude', 'mapas', 'app.md'), 'and it is that directory\'s map')
  map('app.md', header('`.`'))
  assert.equal(resolveMap(app, { home }), '', 'a relative Path line is still a declared path')
  const file = map('app.md', '# no Path line\n')
  assert.equal(resolveMap(app, { home }), file)
  assert.equal(resolveMap(other, { home }), file, 'any folder with that name, as before')
})

test('mapTarget is the file the setup writes: the maps folder by default, the project file with project', (t) => {
  const { home, projects } = workspace(t)
  const app = path.join(projects, 'app')
  assert.equal(mapTarget(app, { home }), path.join(home, '.claude', 'mapas', 'app.md'), 'the folder need not exist')
  assert.equal(mapTarget(app, { mapDir: '~/custom', home }), path.join(home, 'custom', 'app.md'))
  assert.equal(mapTarget(app, { mapDir: '/srv/maps', home }), path.join('/srv/maps', 'app.md'))
  assert.equal(mapTarget(app, { mapDir: '/srv/maps', home, project: true }), path.join(app, '.claude', 'cc-tiers-map.md'))
  assert.equal(mapTarget(`${app}/`, { home }), path.join(home, '.claude', 'mapas', 'app.md'), 'a trailing slash is not part of the name')
  assert.equal(mapTarget('', { home }), '')
})

const lines = (result) => Object.fromEntries(result.out.trim().split('\n').map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 2)]))

test('the helper prints the map in use or none, then the target, one per line, and never writes the map', (t) => {
  const { home, maps, project, map } = workspace(t)
  const app = project('app')
  const none = cli.run([app, '--map-dir', ''], { home })
  assert.equal(none.code, 0)
  assert.deepEqual(lines(none), { Map: 'none', Target: path.join(maps, 'app.md') })
  const file = map('other-name.md', header(`\`${app}\``))
  assert.deepEqual(lines(cli.run([app], { home })), { Map: file, Target: path.join(maps, 'app.md') })
  const own = cli.run([app, '--project'], { home })
  assert.deepEqual(lines(own), { Map: file, Target: path.join(app, '.claude', 'cc-tiers-map.md') })
  assert.equal(existsSync(path.join(app, '.claude')), false)
  assert.deepEqual(readdirSync(maps), ['other-name.md'])
})

test('the helper takes an unsubstituted placeholder as empty and an unknown shape as usage', (t) => {
  const { home, maps, project } = workspace(t)
  const app = project('app')
  const placeholder = cli.run([app, '--map-dir', '${user_config.map_dir}'], { home })
  assert.deepEqual(lines(placeholder), { Map: 'none', Target: path.join(maps, 'app.md') })
  assert.deepEqual(lines(cli.run([app, '--map-dir', '~/custom'], { home })), { Map: 'none', Target: path.join(home, 'custom', 'app.md') })
  for (const argv of [[], [''], ['${CLAUDE_PROJECT_DIR}'], [app, app], [app, '--exclude'], [app, '--nope']]) {
    const result = cli.run(argv, { home })
    assert.equal(result.code, 2, argv.join(' '))
    assert.match(result.out, /^Usage:/)
  }
})

test('--project --exclude puts the project map in .git/info/exclude once, like the memory file, and does nothing without git', (t) => {
  const { home, project } = workspace(t)
  const app = project('app')
  const bare = cli.run([app, '--project', '--exclude'], { home })
  assert.equal(bare.code, 0)
  assert.match(bare.out, /^Exclude: nothing to add/m)
  assert.equal(existsSync(path.join(app, '.git')), false, 'no git checkout is not created')
  mkdirSync(path.join(app, '.git'))
  const added = cli.run([app, '--project', '--exclude'], { home })
  assert.equal(added.code, 0)
  assert.match(added.out, /^Exclude: added \/\.claude\/cc-tiers-map\.md to \.git\/info\/exclude$/m)
  const exclude = path.join(app, '.git', 'info', 'exclude')
  assert.match(readFileSync(exclude, 'utf8'), /^# cc-tiers repo map, local to this checkout\n\/\.claude\/cc-tiers-map\.md\n$/)
  assert.match(cli.run([app, '--project', '--exclude'], { home }).out, /^Exclude: nothing to add/m)
  assert.equal(readFileSync(exclude, 'utf8').match(/cc-tiers-map\.md/g).length, 1)
  assert.equal(existsSync(path.join(app, '.claude')), false, 'the map file is the model\'s to write')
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

test('resolving a map writes nothing, and the one write call of the helper creates a file exclusively', (t) => {
  const { dir, home, project, map } = workspace(t)
  const app = project('app')
  map('app.md', header(`\`${app}\``))
  const before = snapshot(dir)
  resolveMap(app, { home })
  resolveMap(path.join(dir, 'gone'), { home })
  assert.deepEqual(snapshot(dir), before)
  const source = readFileSync(path.join(ROOT, 'hooks', 'map.mjs'), 'utf8')
  assert.doesNotMatch(source, /unlink|rename|rm(Sync)?\(|appendFile|copyFile|chmod|utimes/i)
  assert.equal(source.match(/writeFileSync\(/g).length, 1)
  assert.match(source, /writeFileSync\(target, text, \{ flag: 'wx' \}\)/)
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

const setupText = () => readFileSync(path.join(ROOT, 'commands', 'setup.md'), 'utf8')

test('setup.md runs only when typed, takes only --project and pre-approves no write tool', () => {
  const text = setupText()
  const head = text.slice(4, text.indexOf('\n---\n', 4))
  assert.match(head, /^description: .+/m)
  assert.match(head, /^argument-hint: "\[--project\]"$/m)
  assert.match(head, /^disable-model-invocation: true$/m)
  assert.doesNotMatch(head, /^name:/m)
  const tools = [...head.matchAll(/^  - (.+)$/gm)].map((match) => match[1])
  assert.deepEqual([...tools].sort(), [
    'AskUserQuestion',
    'Bash(git branch --show-current)',
    'Bash(git config --get:*)',
    'Bash(git ls-files:*)',
    'Bash(git remote -v)',
    'Bash(git remote get-url:*)',
    'Bash(git rev-parse:*)',
    'Bash(git status:*)',
    'Bash(git symbolic-ref --short refs/remotes/origin/HEAD)',
    'Bash(node:*)',
    'Glob',
    'Grep',
    'Read',
  ], 'the helper, read-only git and no write tool: the write goes through the normal permission prompt')
  for (const writing of ['Bash(git remote:*)', 'Bash(git branch:*)', 'Bash(git symbolic-ref:*)', 'Bash(git config:*)', 'Bash(git:*)']) {
    assert.equal(tools.includes(writing), false, `${writing} also covers commands that write`)
  }
})

test('every git command setup.md names is one it pre-approves, and it says the rest asks', () => {
  const text = setupText()
  const head = text.slice(4, text.indexOf('\n---\n', 4))
  const grants = [...head.matchAll(/^  - Bash\((git .+)\)$/gm)].map((match) => match[1])
  const covers = (grant, command) => (grant.endsWith(':*') ? command === grant.slice(0, -2) || command.startsWith(`${grant.slice(0, -2)} `) : command === grant)
  const fenced = [...text.matchAll(/```bash\n([\s\S]+?)\n```/g)].flatMap((fence) => fence[1].split('\n')).map((line) => line.trim()).filter((line) => line.startsWith('git '))
  const inline = [...text.matchAll(/`(git [^`]+)`/g)].map((match) => match[1])
  assert.deepEqual([...fenced, ...inline].filter((command) => !grants.some((grant) => covers(grant, command))), [], 'a git command the grant does not cover would ask')
  assert.deepEqual(grants.filter((grant) => !inline.some((command) => covers(grant, command))), [], 'a grant no step uses')
  assert.ok(text.includes('Any other command asks the user for permission and is not needed for setup'))
})

test('setup.md asks before overwriting, never invents, keeps the map an index and checks the prerequisites', () => {
  const text = setupText()
  for (const part of [
    'AskUserQuestion',
    'never overwrite',
    '`not found`',
    'Never guess',
    'index',
    'about 100 lines',
    '`--project`',
    '--exclude',
    'never create `CLAUDE.md`, `AGENTS.md`',
    'node --version',
    '`code-review` skill',
    '`cc-cost:` line',
    'what the user left unanswered',
  ]) {
    assert.ok(text.includes(part), part)
  }
  const sections = ['## Commands', '## Versions', '## Where things are', '## Conventions', '## Gotchas'].map((heading) => text.indexOf(heading))
  assert.ok(sections.every((at, index) => at > 0 && (index === 0 || at > sections[index - 1])), sections.join(','))
  assert.ok(text.includes('Source file') && text.includes('when to read it'))
})

test('the header of the map setup.md describes is found by resolveMap, and its bash lines run as written', (t) => {
  const { home, maps, project } = workspace(t)
  const app = project('app')
  const text = setupText()
  const template = text.match(/```markdown\n([\s\S]+?)\n```/)[1]
  const written = path.join(maps, 'app.md')
  const filled = template.replaceAll('${CLAUDE_PROJECT_DIR}', app)
  writeFileSync(written, `${filled}\n`)
  assert.equal(resolveMap(app, { home }), written)
  const [find, exclude] = [...text.matchAll(/```bash\n(.+)\n```/g)].map((match) => match[1])
  assert.match(find, /map_cli\.mjs" "\$\{CLAUDE_PROJECT_DIR\}" --map-dir '\$\{user_config\.map_dir\}'$/)
  assert.match(exclude, /--map-dir '\$\{user_config\.map_dir\}' --project --exclude$/)
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('CLAUDE_'))), HOME: home }
  const bash = (line, mapDir) => spawnSync('bash', ['-c', line.replaceAll('${CLAUDE_PLUGIN_ROOT}', ROOT).replaceAll('${CLAUDE_PROJECT_DIR}', app).replace('${user_config.map_dir}', mapDir)], { encoding: 'utf8', env })
  for (const mapDir of ['', '${user_config.map_dir}']) {
    const found = bash(find, mapDir)
    assert.equal(found.status, 0, found.stderr)
    assert.equal(found.stdout, `Map: ${written}\nTarget: ${written}\n`, `an empty or unsubstituted map_dir is the default folder (${mapDir})`)
  }
  mkdirSync(path.join(app, '.git'))
  const excluded = bash(exclude, '')
  assert.equal(excluded.status, 0, excluded.stderr)
  assert.match(excluded.stdout, /^Target: .*app.\.claude.cc-tiers-map\.md$/m)
  assert.match(readFileSync(path.join(app, '.git', 'info', 'exclude'), 'utf8'), /^\/\.claude\/cc-tiers-map\.md$/m)
})

test('the map skill says the map is an index: read it first, then only the files it points to', () => {
  const text = readFileSync(path.join(ROOT, 'skills', 'map', 'SKILL.md'), 'utf8')
  assert.ok(text.includes('The map is an index: read it first, then read only the files it points to that the task at hand needs.'))
})
