---
description: Save a short note so a new session of this project can continue from here, or show or drop that note.
argument-hint: "[show | drop]"
allowed-tools: Bash(node:*)
---

The argument is `$ARGUMENTS`. Do not edit files and do not delegate.

If it is empty, write the handoff note and save it with the helper. Pass the note on stdin through a quoted heredoc, never as an argument:

```bash
node "${CLAUDE_PLUGIN_ROOT}/hooks/handoff_cli.mjs" "${CLAUDE_PLUGIN_DATA}" "${CLAUDE_PROJECT_DIR}" <<'CC_TIERS_NOTE_END'
<the note>
CC_TIERS_NOTE_END
```

If it is `show`, run the same helper with `show` in place of the heredoc and print what it returns: the last note, delivered or not. If it is `drop`, run it with `drop` to discard the pending note. Any other argument is not valid: say so and stop.

```bash
node "${CLAUDE_PLUGIN_ROOT}/hooks/handoff_cli.mjs" "${CLAUDE_PLUGIN_DATA}" "${CLAUDE_PROJECT_DIR}" show
```

The note has these headings, in this order:

- Goal
- Decisions: each with its reason
- State: what is done, with the commit hashes when there are any, and what is not
- Next step
- Verify: the exact commands
- Files
- Tried and dropped

Write only what a new session cannot find by reading the repo: the code, `git log`, `git diff` and the project's own docs already tell it the rest. Keep the note under 3,000 characters; the helper redacts secrets and cuts anything longer. Never put a secret or a credential in it.

The next session of this project gets the note once, as data to check against the code, when it starts with `claude` or after `/clear`. It does not get it on resume, compact or fork.

End your reply with the path the helper printed and this instruction: type `/clear` or open a new `claude` in this project to continue.
