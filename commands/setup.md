---
description: Review and complete the repo map of this project (an index of its commands, versions and pointers), the automatic one included, and check what the plugin needs.
argument-hint: "[--project]"
disable-model-invocation: true
allowed-tools:
  - Read
  - Glob
  - Grep
  - AskUserQuestion
  - Bash(node:*)
  - Bash(git remote get-url:*)
  - Bash(git remote -v)
  - Bash(git rev-parse:*)
  - Bash(git symbolic-ref --short refs/remotes/origin/HEAD)
  - Bash(git branch --show-current)
  - Bash(git ls-files:*)
  - Bash(git status:*)
  - Bash(git config --get:*)
---

The argument is `$ARGUMENTS`. It is empty or `--project`; any other argument is not valid: say so and stop. Do not delegate. The only file you write is the map (the helper adds one line to `.git/info/exclude` with `--project`): never edit a project file, and never create `CLAUDE.md`, `AGENTS.md` or any other config in the project.

## 1. Find the map

Run the helper. With `--project`, add `--project` after the project directory.

```bash
node "${CLAUDE_PLUGIN_ROOT}/hooks/map_cli.mjs" "${CLAUDE_PROJECT_DIR}" --map-dir '${user_config.map_dir}'
```

It prints `Map:` (the map in use, or `none`) and `Target:` (where a new map goes). Read the map in use before anything else. When its first lines say it was generated automatically by cc-tiers, the SessionStart hook wrote it from the project files at the start of a session (the `auto_map` option): it is a starting point to review and complete, not a hand-written map.

The file you write is `Target:` with `--project`; otherwise it is `Map:` when that names a file, else `Target:`. By default `Target:` is `<folder name>.md` in the maps folder (the `map_dir` option, `~/.claude/mapas` when empty); with `--project` it is `.claude/cc-tiers-map.md` in the project. If that file exists but is not what `Map:` printed, it is another repository's map: do not touch it, say so and ask for another file name.

## 2. Inspect the project

Read only, and only what exists (an automatic map already holds what the manifests, the Makefile, the CI file names, the Dockerfile and the `.git` state say: check it against the files, then add what only the README, `docs/` and the code show): manifests and their locks (`package.json` and its lock, `composer.json` and `composer.lock`, `pyproject.toml`, `requirements*.txt`, `go.mod`, `Cargo.toml`, `Dockerfile` and the like), `Makefile`, the CI workflow files, the `README`, `docs/` and the ADR folders, the git remote (`git remote get-url origin`) and the base branch (`git symbolic-ref --short refs/remotes/origin/HEAD`; when it fails there is no remote HEAD, and the base branch is `not found`). For the rest of git use only `git remote -v`, `git branch --show-current`, `git rev-parse`, `git ls-files`, `git status` and `git config --get`: they only read, and they run without a prompt. Any other command asks the user for permission and is not needed for setup. A project with no git or no manifest still gets a map from what is found.

## 3. Write the map

The map is an index, like a library catalogue: it says where each thing is and what the code does not show. It never copies what the repository already holds (a README paragraph, a script body, a dependency list) and never explains how the code works: it points to the file. Aim for about 100 lines.

- Every version comes from a lock or a manifest file, and the line names that file.
- Every command comes from the Makefile, a manifest script, the CI or the README, and the line names that file.
- What you did not find is written `not found`. Never guess a version, a command or a branch.

Sections, in this order. The header keeps this shape, because the helper finds the file by its `Path:` line:

```markdown
# Map — <folder name>

- **Path:** `${CLAUDE_PROJECT_DIR}`
- **Remote:** `<url>`
- **Stack:** <languages and main frameworks>
- **Base branch:** `<branch>` or `not found`

## Commands
| Goal | Command | Source file |
|---|---|---|
(test, one test file, lint, type check, build, run)

## Versions
- Rules: `<the lock or manifest file that rules>`
- <main runtime or framework>: <version> (`<file>`)

## Where things are
- `<path>`: <when to read it>
(entry points, main modules, tests, docs and ADRs, the maps of sibling repositories)

## Conventions
- <what the code does not show>

## Gotchas
- <what bit someone>
```

## 4. Ask before you write

With an existing map, the automatic one included, show what would change (the lines that differ, not the whole file) and ask with `AskUserQuestion`. Write only after the user says yes; never overwrite on your own. With no map, write it and show it. When you complete an automatic map, drop its "generated automatically" line once the user has said yes: the file is then reviewed. Write it with the Write tool.

With `--project`, once the map is written, keep it out of git:

```bash
node "${CLAUDE_PLUGIN_ROOT}/hooks/map_cli.mjs" "${CLAUDE_PROJECT_DIR}" --map-dir '${user_config.map_dir}' --project --exclude
```

## 5. Check what the plugin needs

- Node 18 or newer: `node --version`.
- The built-in `code-review` skill, unprefixed, in this session's skill list.
- cc-cost: the `cc-cost:` line of the session summary says whether it is installed.

Then read the project's own `CLAUDE.md`, if it has one, and say what it lacks compared with the map (exact commands, gotchas). Do not edit it.

## 6. Report

End with a short report: the map path, what was found, what stayed `not found`, what the user left unanswered, and the prerequisites, each as ok or missing.
