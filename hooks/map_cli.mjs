#!/usr/bin/env node
/** Auxiliar do `/cc-tiers:setup`: diz onde está o mapa do projeto e onde gravar um novo; nunca grava o mapa. */

import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ensureHistoryIgnored } from './cc_tiers.mjs'
import { MAP_IGNORE, mapTarget, resolveMap } from './map.mjs'
import { PLACEHOLDER_RE } from './redo.mjs'

const USAGE = [
  'Usage: map_cli.mjs <projectDir> [--map-dir <dir>] [--project [--exclude]]',
  '  (no flag)  print the map in use (or none) and where the setup would write it: the maps folder',
  '  --project  the target is .claude/cc-tiers-map.md in the project instead',
  '  --exclude  with --project, also add that file to .git/info/exclude',
].join('\n')

/** Roda a consulta e devolve o texto a imprimir. */
export function run(argv, { home = homedir() } = {}) {
  // Um placeholder que o Claude Code não substituiu não é valor: vale como vazio.
  const args = argv.map((arg) => (PLACEHOLDER_RE.test(arg) ? '' : String(arg).trim()))
  const flags = new Set()
  const positional = []
  let mapDir = ''
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--map-dir') {
      index += 1
      mapDir = args[index] ?? ''
    } else if (args[index] === '--project' || args[index] === '--exclude') flags.add(args[index])
    else positional.push(args[index])
  }
  const [projectDir = ''] = positional
  if (positional.length !== 1 || !projectDir || (flags.has('--exclude') && !flags.has('--project'))) return { code: 2, out: `${USAGE}\n` }
  const project = flags.has('--project')
  const lines = [`Map: ${resolveMap(projectDir, { mapDir, home }) || 'none'}`, `Target: ${mapTarget(projectDir, { mapDir, home, project })}`]
  if (flags.has('--exclude')) {
    try {
      const added = ensureHistoryIgnored(path.resolve(projectDir), MAP_IGNORE, '# cc-tiers repo map, local to this checkout')
      lines.push(added ? `Exclude: added /${MAP_IGNORE} to .git/info/exclude` : 'Exclude: nothing to add (already ignored, or no git checkout here)')
    } catch (error) {
      return { code: 1, out: `${lines.join('\n')}\nExclude: failed, ${error.message}\n` }
    }
  }
  return { code: 0, out: `${lines.join('\n')}\n` }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const result = run(process.argv.slice(2))
  process.stdout.write(result.out)
  process.exitCode = result.code
}
