/** Mapa do repositório: acha o arquivo do projeto e, sem mapa, cria um só com o que está escrito nos arquivos. */

import { accessSync, closeSync, constants, existsSync, mkdirSync, openSync, opendirSync, readdirSync, readSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { readInsideProject } from './cc_tiers.mjs'
import { clip } from './redact.mjs'
import { MAKEFILES } from './risk.mjs'

const PROJECT_MAP = path.join('.claude', 'cc-tiers-map.md')
// A entrada do `.git/info/exclude` leva `/` em qualquer sistema, ao contrário de PROJECT_MAP.
export const MAP_IGNORE = '.claude/cc-tiers-map.md'
// A linha Path fica no começo do arquivo: ler só o início poupa abrir mapas inteiros.
const HEAD_BYTES = 2048
const HEAD_LINES = 10
// Um nome com quebra de linha ou caractere de controle chegaria ao resumo da sessão como linhas soltas.
const UNSAFE_NAME_RE = /[\p{Cc}\u2028\u2029]/u
// `Path: x`, `- Path: x`, `- **Path:** x` e `- **Path**: x`.
const PATH_LINE_RE = /^\s*(?:[-*+]\s+)?(?:\*\*)?Path(?::\*\*|\*\*:|:)\s*(.+?)\s*$/

// Limites do mapa automático: o hook de início de sessão tem 15 s e o texto dos arquivos do projeto não é confiável.
const MAX_FILE_BYTES = 256 * 1024
const MAX_NAMES = 2000
const MAX_VALUE = 200
const MAX_LIST = 20
const MAX_MAP_LINES = 120
const MARK = '> Generated automatically by cc-tiers from the files of this project, nothing guessed. `/cc-tiers:setup` reviews and completes it.'
// Só estes arquivos têm o conteúdo lido: um arquivo de ambiente ou de credenciais nunca está na lista.
const MANIFESTS = ['package.json', 'composer.json', 'pyproject.toml', 'go.mod', 'Cargo.toml', ...MAKEFILES]
const LOCKS = ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb', 'bun.lock', 'composer.lock', 'poetry.lock', 'uv.lock', 'Pipfile.lock', 'Cargo.lock', 'go.sum']
const SCRIPT_RE = /test|lint|build|check|type/i
const TARGET_RE = /^([A-Za-z0-9_][A-Za-z0-9_./-]*)\s*:(?![=:])/
const REQUIREMENTS_RE = /^requirements[\w.-]*\.txt$/
const WORKFLOW_RE = /\.ya?ml$/i
// Cada versão de runtime que se lê numa linha simples: [rótulo, linha, chave].
const VERSION_LINES = {
  'pyproject.toml': [['Python', /^requires-python\s*=\s*["']([^"']+)["']/, 'requires-python']],
  'go.mod': [['Go', /^go\s+(\S+)/, 'go']],
  'Cargo.toml': [
    ['Rust edition', /^edition\s*=\s*["']([^"']+)["']/, 'edition'],
    ['Rust', /^rust-version\s*=\s*["']([^"']+)["']/, 'rust-version'],
  ],
}

function realOrResolved(file) {
  const resolved = path.resolve(file)
  try {
    return realpathSync(resolved)
  } catch {
    // Caminho que não existe mais é comparado como foi escrito.
    return resolved
  }
}

/** O valor da linha Path, sem crases; com crases, vale o que está entre elas e o resto da linha é comentário. */
function declaredPath(head) {
  for (const line of head.split('\n').slice(0, HEAD_LINES)) {
    const value = PATH_LINE_RE.exec(line)?.[1]
    if (value) return /^`([^`]+)`/.exec(value)?.[1] ?? value
  }
  return ''
}

// Só arquivo regular se abre: openSync num FIFO sem escritor trava o hook. O stat segue o link e não abre.
function isRegularFile(file) {
  try {
    return statSync(file).isFile()
  } catch {
    return false
  }
}

function readHead(file) {
  const fd = openSync(file, 'r')
  try {
    const buffer = Buffer.alloc(HEAD_BYTES)
    return buffer.toString('utf8', 0, readSync(fd, buffer, 0, HEAD_BYTES, 0))
  } finally {
    closeSync(fd)
  }
}

function mapsDirectory(mapDir, home) {
  const given = String(mapDir || '').trim()
  if (!given) return path.join(home, '.claude', 'mapas')
  return path.resolve(/^~(?=$|[\\/])/.test(given) ? path.join(home, given.slice(1)) : given)
}

/** O caminho do mapa do projeto ou ''; pasta de mapas que não existe ou não se lê conta como sem mapa. */
export function resolveMap(projectDir, { mapDir = '', home = homedir() } = {}) {
  if (!projectDir) return ''
  const own = path.resolve(projectDir, PROJECT_MAP)
  if (existsSync(own)) return own
  const dir = mapsDirectory(mapDir, home)
  let names
  try {
    names = readdirSync(dir)
      .filter((name) => name.endsWith('.md') && !UNSAFE_NAME_RE.test(name))
      .sort()
  } catch {
    return ''
  }
  const wanted = realOrResolved(projectDir)
  const byName = `${path.basename(path.resolve(projectDir))}.md`
  let named = ''
  for (const name of names) {
    const file = path.join(dir, name)
    if (!isRegularFile(file)) continue
    let declared = ''
    try {
      declared = declaredPath(readHead(file))
    } catch {
      continue
    }
    if (path.isAbsolute(declared) && realOrResolved(declared) === wanted) return file
    // O nome da pasta só vale para o mapa que não declara Path: quem declara outro diretório é de outro projeto.
    if (name === byName && !declared) named = file
  }
  return named
}

/** Onde o setup grava o mapa: o arquivo do projeto com `project`, senão `<pasta do projeto>.md` na pasta de mapas. */
export function mapTarget(projectDir, { mapDir = '', home = homedir(), project = false } = {}) {
  if (!projectDir) return ''
  if (project) return path.resolve(projectDir, PROJECT_MAP)
  return path.join(mapsDirectory(mapDir, home), `${path.basename(path.resolve(projectDir))}.md`)
}

// Valor copiado de arquivo do projeto: uma linha sem caractere de controle, marcador do cc-tiers nem crase (fecharia o código), segredo redigido e com tamanho limitado.
function oneLine(value, max = MAX_VALUE) {
  const text = String(value ?? '')
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ')
    .replace(/CC_TIERS_/gi, 'CC_TIERS-')
    .replaceAll('`', "'")
  return clip(text, max)
}

const code = (value, max) => `\`${oneLine(value, max)}\``

const plainObject = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {})

/** O texto de um arquivo do projeto até MAX_FILE_BYTES, ou null se não existir, não for regular ou for maior; link que sai do projeto lê vazio. */
function readText(dir, name) {
  if (!isRegularFile(path.join(dir, name))) return null
  // Arquivo sem permissão de leitura lança: a sessão fica sem mapa e a próxima tenta de novo.
  accessSync(path.join(dir, name), constants.R_OK)
  // Um link, mesmo para dentro do projeto, não é lido: o alvo pode ser um arquivo de segredos.
  if (realpathSync(path.join(dir, name)) !== path.join(realpathSync(dir), name)) return ''
  const text = readInsideProject(dir, name, MAX_FILE_BYTES + 1)
  return Buffer.byteLength(text) > MAX_FILE_BYTES ? null : text
}

/** O JSON de um arquivo do projeto: null sem o arquivo, `{}` quando não é um objeto JSON válido. */
function readJson(dir, name) {
  const text = readText(dir, name)
  if (text === null) return null
  try {
    return plainObject(JSON.parse(text))
  } catch {
    return {}
  }
}

/** Até MAX_NAMES nomes de uma pasta; pasta que não abre não tem nomes. */
function listNames(dir) {
  let handle
  try {
    handle = opendirSync(dir)
  } catch {
    return []
  }
  const names = []
  try {
    for (let entry = handle.readSync(); entry && names.length < MAX_NAMES; entry = handle.readSync()) names.push(entry.name)
  } finally {
    handle.closeSync()
  }
  return names
}

const moreNote = (items, shown) => (items.length > shown ? ` (${items.length - shown} more not listed)` : '')

function dependencyLine(title, deps) {
  const entries = Object.entries(plainObject(deps)).filter(([, range]) => typeof range === 'string')
  if (!entries.length) return ''
  return `- ${title}: ${entries.slice(0, MAX_LIST).map(([name, range]) => code(`${name} ${range}`, 80)).join(', ')}${moreNote(entries, MAX_LIST)}`
}

/** Os scripts de teste, lint e build com o texto como está no manifesto, e quantos outros ficaram de fora. */
function scriptLines(scripts, file) {
  const entries = Object.entries(plainObject(scripts))
    .map(([name, body]) => [name, Array.isArray(body) ? body.filter((step) => typeof step === 'string').join(' ; ') : body])
    .filter(([, body]) => typeof body === 'string' && body.trim())
  const shown = entries.filter(([name]) => SCRIPT_RE.test(name)).slice(0, MAX_LIST)
  const lines = shown.map(([name, body]) => `- ${code(name, 60)}: ${code(body)} (${file} scripts)`)
  if (entries.length > shown.length) lines.push(`- ${entries.length - shown.length} more scripts in ${file} not listed.`)
  return lines
}

/** `{ base, current }` lidos do `.git`; vazio quando `.git` é um arquivo (worktree, submódulo) ou não se lê. */
function gitBranches(dir) {
  const gitDir = path.join(dir, '.git')
  try {
    if (!statSync(gitDir).isDirectory()) return {}
  } catch {
    return {}
  }
  const branch = (file, prefix) => {
    const ref = /^ref:\s*(\S+)/.exec(readText(dir, path.join('.git', file)) ?? '')?.[1] ?? ''
    return ref.startsWith(prefix) ? ref.slice(prefix.length) : ''
  }
  return { base: branch(path.join('refs', 'remotes', 'origin', 'HEAD'), 'refs/remotes/origin/'), current: branch('HEAD', 'refs/heads/') }
}

function nodeFacts(dir, { commands, versions }) {
  const manifest = readJson(dir, 'package.json')
  if (!manifest) return
  commands.push(...scriptLines(manifest.scripts, 'package.json'))
  for (const [engine, range] of Object.entries(plainObject(manifest.engines)).slice(0, 5)) {
    if (typeof range === 'string') versions.push(`- Engine ${code(engine, 40)}: ${code(range, 80)} (package.json engines)`)
  }
  if (typeof manifest.packageManager === 'string') versions.push(`- Package manager: ${code(manifest.packageManager, 80)} (package.json packageManager)`)
  versions.push(dependencyLine('Dependencies (package.json dependencies)', manifest.dependencies), dependencyLine('Dev dependencies (package.json devDependencies)', manifest.devDependencies))
}

function composerFacts(dir, { commands, versions }) {
  const manifest = readJson(dir, 'composer.json')
  if (!manifest) return
  commands.push(...scriptLines(manifest.scripts, 'composer.json'))
  const { php, ...packages } = plainObject(manifest.require)
  if (typeof php === 'string') versions.push(`- PHP: ${code(php, 80)} (composer.json require.php)`)
  versions.push(dependencyLine('Packages (composer.json require)', packages), dependencyLine('Dev packages (composer.json require-dev)', manifest['require-dev']))
}

function makeFacts(dir, { commands }) {
  const file = MAKEFILES.find((name) => readText(dir, name) !== null)
  if (!file) return
  const text = readText(dir, file)
  const targets = [...new Set(text.split(/\r?\n/).map((line) => TARGET_RE.exec(line)?.[1]).filter(Boolean))]
  if (targets.length) commands.push(`- Make targets: ${targets.slice(0, MAX_LIST).map((target) => code(target, 60)).join(', ')}${moreNote(targets, MAX_LIST)} (${file})`)
}

function lineFacts(dir, { versions }) {
  for (const [file, rules] of Object.entries(VERSION_LINES)) {
    const lines = (readText(dir, file) ?? '').split(/\r?\n/).map((line) => line.trim())
    for (const [label, pattern, key] of rules) {
      const value = lines.map((line) => pattern.exec(line)?.[1]).find(Boolean)
      if (value) versions.push(`- ${label}: ${code(value, 80)} (${file} ${key})`)
    }
  }
}

function dockerFacts(dir, { versions }) {
  const images = (readText(dir, 'Dockerfile') ?? '').split(/\r?\n/).map((line) => /^\s*FROM\s+(.+)$/i.exec(line)?.[1]).filter(Boolean)
  if (images.length) versions.push(`- Docker base images: ${images.slice(0, 5).map((image) => code(image, 100)).join(', ')}${moreNote(images, 5)} (Dockerfile FROM)`)
}

/** O texto do mapa de um projeto, lido só dos arquivos dele; '' quando não é repositório git, não tem manifesto conhecido ou o caminho não cabe numa linha Path. */
export function buildMap(projectDir) {
  const dir = realOrResolved(projectDir)
  const manifests = [...MANIFESTS.filter((name) => isRegularFile(path.join(dir, name))), ...listNames(dir).filter((name) => REQUIREMENTS_RE.test(name)).sort()]
  if (!manifests.length && !existsSync(path.join(dir, '.git'))) return ''
  // A linha Path vai entre crases e numa linha só: um caminho com crase ou caractere de controle não se acharia na próxima sessão.
  if (UNSAFE_NAME_RE.test(dir) || dir.includes('`')) return ''
  const facts = { commands: [], versions: [], where: [] }
  nodeFacts(dir, facts)
  composerFacts(dir, facts)
  makeFacts(dir, facts)
  lineFacts(dir, facts)
  dockerFacts(dir, facts)
  const named = (title, names) => (names.length ? `- ${title}: ${names.slice(0, MAX_LIST).map((name) => code(name, 80)).join(', ')}${moreNote(names, MAX_LIST)}` : '')
  if (isRegularFile(path.join(dir, 'Dockerfile'))) manifests.push('Dockerfile')
  facts.where.push(
    named('Manifests and build files', manifests),
    named('Lock files', LOCKS.filter((name) => isRegularFile(path.join(dir, name)))),
    named('CI workflows (.github/workflows)', listNames(path.join(dir, '.github', 'workflows')).filter((name) => WORKFLOW_RE.test(name)).sort()),
  )
  const { base, current } = gitBranches(dir)
  const lines = [
    `# Map — ${oneLine(path.basename(dir), 80)}`,
    '',
    MARK,
    '',
    `- **Path:** \`${dir}\``,
    base ? `- **Base branch:** ${code(base, 80)} (\`.git/refs/remotes/origin/HEAD\`)` : '- **Base branch:** `not found`',
  ]
  if (current) lines.push(`- **Checked out when generated:** ${code(current, 80)} (\`.git/HEAD\`)`)
  for (const [title, items] of [['Commands', facts.commands], ['Versions', facts.versions], ['Where things are', facts.where]]) {
    const kept = items.filter(Boolean)
    if (kept.length) lines.push('', `## ${title}`, ...kept)
  }
  return `${lines.slice(0, MAX_MAP_LINES).join('\n')}\n`
}

/** Cria o mapa de um projeto sem mapa na pasta de mapas; devolve o caminho criado, ou '' quando já há mapa, não há o que mapear ou algo falha. */
export function createMap(projectDir, { mapDir = '', home = homedir() } = {}) {
  try {
    if (!projectDir || resolveMap(projectDir, { mapDir, home })) return ''
    const target = mapTarget(projectDir, { mapDir, home })
    const name = path.basename(target)
    // Um nome vazio ou com caractere de controle seria ignorado por resolveMap, e cada sessão tentaria de novo.
    if (name === '.md' || UNSAFE_NAME_RE.test(name)) return ''
    const text = buildMap(projectDir)
    if (!text) return ''
    mkdirSync(path.dirname(target), { recursive: true })
    // `wx` não substitui um arquivo existente e deixa só uma de duas sessões simultâneas criar.
    writeFileSync(target, text, { flag: 'wx' })
    return target
  } catch {
    return ''
  }
}
