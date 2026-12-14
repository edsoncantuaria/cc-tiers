#!/usr/bin/env node
/** Auxiliar do `/cc-tiers:handoff`: grava (nota no stdin), mostra ou descarta a nota do projeto. */

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readStdin } from './cc_tiers.mjs'
import { MAX_NOTE, dropHandoff, handoffPath, readHandoff, saveHandoff } from './handoff.mjs'
import { PLACEHOLDER_RE } from './redo.mjs'

const USAGE = ['Usage: handoff_cli.mjs <dataDir> <projectDir> [show | drop]', '  (no action)  save the note read from stdin', '  show         print the last note, delivered or not', '  drop         discard the pending note'].join('\n')
const BUSY = 'The cc-tiers handoff file is busy: another hook is using it. Try again in a moment.\n'

/** Roda uma ação e devolve o texto a imprimir; `input` só é chamado ao gravar. */
export function run(argv, { input = readStdin, now = Date.now() } = {}) {
  // Um placeholder que o Claude Code não substituiu não é caminho: vale como vazio.
  const [dataDir = '', projectDir = '', action = ''] = argv.map((arg) => (PLACEHOLDER_RE.test(arg) ? '' : String(arg).trim()))
  const file = handoffPath(dataDir, projectDir)
  if (!file || !['', 'show', 'drop'].includes(action)) return { code: 2, out: `${USAGE}\n` }
  if (action === 'show') {
    const note = readHandoff(file)
    if (!note) return { code: 1, out: 'No handoff note for this project.\n' }
    const state = note.deliveredAt ? `delivered ${note.deliveredAt}` : 'not delivered yet'
    return { code: 0, out: `Saved ${note.savedAt}, ${state}.\n\n${note.text}\n` }
  }
  if (action === 'drop') {
    const result = dropHandoff(file)
    if (result === 'busy') return { code: 1, out: BUSY }
    return { code: 0, out: result === 'dropped' ? 'Dropped the pending handoff note.\n' : 'No pending handoff note to drop.\n' }
  }
  const saved = saveHandoff(file, input(), now)
  if (!saved) return { code: 1, out: 'Nothing saved: the note is empty.\n' }
  if (saved.busy) return { code: 1, out: BUSY }
  const cut = saved.cut ? ` The note was cut to ${MAX_NOTE} characters.` : ''
  return { code: 0, out: `Saved the handoff note (${saved.length} characters) to ${file}.${cut}\nType /clear or open a new claude in this project to continue: the note is delivered once, when that session starts.\n` }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const result = run(process.argv.slice(2))
  process.stdout.write(result.out)
  process.exitCode = result.code
}
