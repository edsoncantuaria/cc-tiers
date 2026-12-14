/** Mapa do repositório: acha o arquivo do projeto, e nunca escreve. */

import { closeSync, existsSync, openSync, readdirSync, readSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const PROJECT_MAP = path.join('.claude', 'cc-tiers-map.md')
// A linha Path fica no começo do arquivo: ler só o início poupa abrir mapas inteiros.
const HEAD_BYTES = 2048
const HEAD_LINES = 10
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
    names = readdirSync(dir).filter((name) => name.endsWith('.md')).sort()
  } catch {
    return ''
  }
  const wanted = realOrResolved(projectDir)
  for (const name of names) {
    let declared = ''
    try {
      declared = declaredPath(readHead(path.join(dir, name)))
    } catch {
      continue
    }
    if (path.isAbsolute(declared) && realOrResolved(declared) === wanted) return path.join(dir, name)
  }
  const byName = `${path.basename(path.resolve(projectDir))}.md`
  return names.includes(byName) ? path.join(dir, byName) : ''
}
