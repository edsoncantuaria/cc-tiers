---
name: map
description: "Use before assuming a repository's stack, the exact test or lint command, or the base branch: finds and reads the repo map, a markdown file with what the code does not show quickly."
---

# Repo map

A repo map is one markdown file per repository with what cannot be found quickly by reading the code: stack and versions, the exact test and lint commands, the base branch, gotchas. Read it before you assume any of them. The map is an index: read it first, then read only the files it points to that the task at hand needs.

## Find it

The session summary has a `Repo map:` line with the path, or says `none`. Without the summary, take the first hit of these three:

1. `.claude/cc-tiers-map.md` in the project directory.
2. In the maps folder, the file whose `Path:` line names the project directory: the real path, exact and case-sensitive, and the value may be wrapped in backticks (`- **Path:** \`/abs/dir\``). The line sits in the first lines of the file.
3. In the maps folder, the file named exactly `<folder name>.md`, with the project folder's name.

The maps folder is the `map_dir` option of cc-tiers (`/config`); empty means `~/.claude/mapas`, and a leading `~` is the home folder.

## Precedence

1. The repo's own versioned `CLAUDE.md` wins over the map.
2. The map wins over generic rules.
3. The code wins over both when they differ: a version in the lock file or a script in the manifest is the fact, and the map is the claim to check. Say so, and do not repeat the stale value.

## With no map

Take the commands from the Makefile, the manifest (`package.json`, `composer.json`, `pyproject.toml`) or the README, and never invent one; when none is there, say so. `/cc-tiers:setup` writes a map. In a git repository or a folder with a manifest the session start has already created one, unless the `auto_map` option is off; a folder with neither has none.

## An automatic map

A map whose first lines say it was generated automatically by cc-tiers holds only what the project files state: manifests and locks, the test, lint and build scripts as written, declared versions, Makefile targets, CI file names and the base branch, each naming its file. Read it like any other map, and know it is not complete: it has no conventions or gotchas, and `/cc-tiers:setup` reviews and completes it.

## Writes

This skill never writes anywhere: it reads the map and does not create, edit or move one. The automatic map is written by the session start hook, not by the skill.
