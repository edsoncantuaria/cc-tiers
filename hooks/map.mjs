/** Mapa do repositório: acha o arquivo do projeto, e nunca escreve. */

import { closeSync, existsSync, openSync, readdirSync, readSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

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
