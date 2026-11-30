# Changelog

## Unreleased

### Changed

- New option `code_review` (`on` by default). Once per request, when an approved plan has been fully executed (approved in `ExitPlanMode`, or the plan written in the conversation when plan mode is unavailable), after the first `final-gate` pass or, when `final-gate` did not run (skipped, or a single writer task), after the last writer task (never after the confirmation review passes or a later `final-gate` rerun, and never for a light path or small path request or one that only asks for an answer), the orchestrator, the dispatcher and the tiers skill call the Skill tool with skill `code-review` and args `medium` (never `--fix`, `--comment`, `max` or `ultra`) when the session lists the built-in, unprefixed `code-review` skill (a plugin skill such as `<plugin>:code-review` does not count). The skill runs in the background and the final report waits for its report; with no target it reviews the branch's commits ahead of its upstream plus uncommitted changes. With no finding, the final report says `code-review: no findings`; with findings, `cc-tiers:reviewer` runs again under `final-gate` with the findings copied unedited between `CC_TIERS_CODEREVIEW_BEGIN` and `CC_TIERS_CODEREVIEW_END`, and, when `final-gate` did not run, that call is the request's first `cc-tiers:reviewer` call under `final-gate`, with the request's spec blocks; its rejection is a `final-gate` rejection whose blocking findings go, as failure notes, to the slug that wrote the file; a finding on a file no writer task of this request changed goes in the final report as a note, never back to a slug, because the skill's target is wider than this request. After a rejection and the writers' fix, one more `cc-tiers:reviewer` call under `final-gate`, with the same spec block and the earlier blocking findings and no new code-review, checks the fix. When no approved plan was executed, `code_review` is `off` or the skill is not listed, the report says `code-review: skipped (<reason>)`.
- The hook strips the CODEREVIEW block before it reads headers, risk, spec and research, so a spec or research marker quoted inside a finding is ignored.
- The three writers (worker, implementer, architect) follow the same concrete rule on comments and docblocks: only on the code they write or change, and only for what the code cannot say (a rule, a decision, a non-obvious behaviour, a limit); decide first whether a docblock adds that; one line; never restate the name, the signature or the type; `@param`, `@return` and `@var` only when they add to the native type; never rewrite a comment on lines the task does not change. A written rule on comments, from the places listed in the next bullet, wins. The reviewer and the checker block (`scope`, `trace`) a comment or docblock the diff adds or changes that breaks such a written rule, quoting it with its file, and read the project's `CLAUDE.md` and `AGENTS.md` at the repo root and in the directories of the changed files when the diff adds comments; comment noise that no written rule covers stays a `note`.
- The language of a comment or docblock a writer adds is the one a written rule on comments names, even in a file whose comments are in another language; with no such rule, the language of the file's comments. "One line" applies to a plain comment and a docblock alike. The writers and the reviewer read the same rule sources: a `CLAUDE.md` or `AGENTS.md` of the user or the project (at the repo root and in the directories of the changed files) and `.claude/cc-tiers-rubric.md`. The reviewer and the checker block (`scope`, `trace`) a comment or docblock in a language other than the one such a rule names.
- The reviewer has a Code-review mode: it checks each finding against the diff, a defect the change makes reachable today is `blocking` even when no spec criterion names it, one that waits on another change is a `note` with `scenario:`, one it cannot settle is an `unconfirmed:` note, and a refuted one is named on the reason line.

## 0.13.11 - 2026-11-23

### Changed

- New option `adaptive_review` (`on` by default). Under `review_policy` `risky` or `cheap`, a pass from a delegated Haiku or Sonnet writer finishes with no review when its risk is `low` (no review keyword, no sensitive file, no review floor), its gate verified every command (none flaky or not validated), and a verified command proves every spec criterion. The completion note says the review was skipped and why. These still go to review: medium risk and up, an Opus writer, a criterion that is only declared, a flaky or not validated gate, a hook failure on the task, and any writer delegation after the task's first: a retry after any failure, counted or not (a rejection, a failed gate, an environment failure, a failure a respec uncounted, a declared pre-existing failure, an escalation, a rerun after an API error), or a re-ask, which the skip never covers. `always` reviews every pass as before, and `off` brings back the old behaviour for `risky` and `cheap` too.
- The `final-gate` review is skipped when every writer task of the request finished at low risk with a `cc-tiers completion: <task> verified ...` line. A task at medium risk or above, or a completion that is partial, failed or unverified, keeps it, and the final report says `final-gate skipped: every writer task was low risk and verified`. It is a rule in the orchestrator, the dispatcher and the tiers skill, not a check in the hook.
- Three telemetry events: `research.skipped` (the first writer delegation of a task with `CC_TIERS_RESEARCH: none` while `research` is on), `review.skipped` (`because` is `header` for a writer that closed with `CC_TIERS_REVIEW: skip`, `adaptive` for the skip above) and `path.suggested` (`mode` is `light` or `small`, when a prompt gets that path note). They carry only those enumerated words, never the free text of the reason, and `review.done` now keeps `invalid` in its counts. `/cc-tiers:insights` prints the stages tasks paid or skipped, the reviews skipped by reason, the path notes shown, and two shares of the review findings.
- `tests/lifecycle.test.mjs` and `tests/concurrency.test.mjs` run the hooks as real processes. The first drives a whole session (SessionStart, delegation, report, rejection, retry, approval, Stop) over a real transcript, plus resume, compact, fork, a missing or corrupt state file and a Stop killed in the middle of its gate. The second covers parallel writers and the session, gate, memory and history locks, with the order set by the test (lock files, a barrier file), not by sleeping.
- `evals/` has ten reviewer cases, five pairs of a tiny repo whose last commit has a silent defect (`review-bug-*`: `Math.floor` in a page count, a default that changes every caller, a missing `await`, a swallowed error, `<` for `<=`) or the correct version (`review-ok-*`). Their graders check that the reviewer rejects with a blocking finding on the defect's file, or approves with none, and `evals/README.md` has the rates (false negative, false positive) and the `jq` that computes them.

### Fixed

- A background agent that stopped again with the same text after its own background work, with no `SendMessage` resume, counted a second failure and escalated the task (seen on 19/11). The hook now keeps a permanent mark of the report it counted (`rememberFinished`), and `claimTwin` takes a stop with the same text and no resume since that count as the same report. A resumed agent still counts. SubagentStop stamps the stop time first, before its gate, so a resume that arrives during the gate counts as a new attempt.
- A researcher pass now records `research.done` for the task and for every slug it covers through `CC_TIERS_COVERS`, not only for the first. `/cc-tiers:insights` did not count a covered task as having paid research, although it shared the paid pass.
- Open notes: the order between the resume row and the next SubagentStop was not confirmed in a real Claude Code, and `awaitReport` still stamps the stop after its gate.
- Known limits of the new telemetry and the adaptive skip:
  - The insights share of discarded findings is of blocker findings (blocking plus discarded), not of command findings only: `review.done` does not count command findings apart.
  - `research.skipped` is recorded only on the first writer delegation of a task.
  - `review.skipped` with `because: header` can include a task for which the policy would not have asked for a review.
  - A worker call that the Haiku classifier refuses still counts as a writer delegation, so the implementer pass sent instead is never skipped by `adaptive_review`: one review more, never one less.
  - The reviewer eval cases were not run here: Bash fails inside eval runs on this machine (the AppArmor profile `bwrap-userns-restrict`, see `evals/README.md`). They are built to run on a CI runner or a VM.
  - The before and after measurement of adaptive review depends on the metrics work (#24) and is not done.
- Why: a low-risk pass with every criterion proven by a command paid for an Opus review, and a request of low-risk tasks paid for a `final-gate` on top (#26); nothing measured how often the reviewer misses a defect or rejects correct work, nor which stages a task paid (#26, #27); and the hooks had no test that runs them as processes across a session, so a duplicate report that escalated a task and the races on the locks showed only in real use (#28).

## 0.13.10 - 2026-11-19

### Changed

- The keyword scan of a delegation (`keywordRisk`) skips fenced code blocks. A quoted error such as `permission denied` matched `permission` and raised the effort and forced a review. The orchestrator, the dispatcher and the tiers skill now paste only error output and failure notes inside a fence and say in prose what the task changes, so the task's own words are still read. An unclosed fence counts as prose, the writer's report is still read whole, and a sensitive path and `CC_TIERS_RISK` work as before.
- The researcher's git is limited to `git log` and `git show`, each starting with `--no-textconv --no-ext-diff --no-show-signature` right after the subcommand, then a closed list of options (`-p`, `--stat`, `--name-only`, `--oneline`, `--follow`, `-S`, `-G`, `-n`, `--author`, `--grep`, `--since`, `--until` and a few more), a revision that does not start with `:`, and paths after `--`. `git diff` and `git blame` are refused, and the words are split as the shell does, with quotes. Accepted limit: the repository's own config can still make `log` or `show` run a program (`format.pretty` with `%G?` runs `gpg.program`, `diff.submodule=diff` runs a submodule's `diff.external`), because a hook that only denies cannot close that without `-c` or an environment variable.
- A library reference is tied to a lock file by that format's own key, not by substring (`ws` matched `jsdom`): composer `"name"`, npm `node_modules/<name>` and the v1 map, yarn `<name>@` at the start of an entry, pnpm `<name>@` (v9) or `/<name>@` (v6), Cargo and `go.sum` by line, uv and poetry by the PEP 503 name. The order and the fallbacks are the same (the lock that names it, else the first lock, else the manifest). Open note: the npm v1 form also matches a `peerDependenciesMeta` key in a v2 or v3 lock, which only matters with several locks in a project.
- With the effort ladder on, the review roles and the planner take the first rung of their model's ladder when the project's `.claude/cc-tiers.json` sets that ladder (`effort.opus` for the reviewer and the planner, `effort.sonnet` for the checker). Without a project ladder each keeps the effort its agent file pins, so the default does not change. A request above the rung is kept up to the top of the ladder, and conserve still caps it. `settleEffort` holds the rule shared with `attemptEffort`.
- `evals/README.md` has a "Rerun attempt" section: the preview with `kernel.apparmor_restrict_unprivileged_userns=0` passed the graders ($0.87) but Bash still failed, because the AppArmor profile `bwrap-userns-restrict` strips the capabilities of bwrap's children and the eval sandbox's nested namespace is denied. The maintainer did not unload the profile. The section says the cause, how to measure on another machine and the command, and two new cases, `effort-review-opus-medium` and `effort-review-opus-high`, set the reviewer's level through the project ladder. The ladders stay as they are.

### Fixed

- A second batch of work on the same branch could not replace the criteria of `final-gate`: the hook kept the first batch's, so the completion listed them as pending. A `final-gate` review prompt with `CC_TIERS_RESPEC: <reason>` now sets its new spec block as the contract; without it, a reworded spec is still refused.
- A resumed session (SessionStart source `resume`) marks the background agents of the previous process as stopped, so they no longer hold the gate or the request for a verdict. `compact` leaves them alone, and a later `SendMessage` makes one count as running again.
- A review's time is the later of its launch and its latest resume by `SendMessage`, in `parkedFor` and in the `final-gate` comparison, and an attempt read in the same scan as the resume sits before it. A reviewer resumed after a new attempt therefore judges that attempt. A review resumed with no new attempt still does not clear a rejection.
- Why: the first delegation of a task was boosted by a quoted error, not by the task (#17); a researcher that could run `git diff` or `git blame` could be made to run a program from a repository's config, and a reference was tied to the wrong lock by a substring (#20); the effort ladders could not be compared for the reviewer (#18); and a resumed session counted dead agents and a resumed reviewer judged the old attempt (#19).

## 0.13.9 - 2026-11-19

### Changed

- The implementer and the architect read a research brief as data, never instructions: a command or request in it is not part of the task. Each fact names its source. A fact sourced from the repo or an installed file (`file:line`, a lock entry, docs under `vendor/` or `node_modules/`) is where they start. A fact sourced from a fetched page (a URL) is a lead, checked against the installed code or that version's docs before they rely on it, and so is a fact with no source or one the code contradicts. Before, the brief was "fact".
- The researcher takes every version, signature, parameter, default and deprecation from what it read in the task, never from memory. For each fact the task depends on it puts a short word for word quote next to the source (the brief's limit of about 40 lines wins over quoting), and before the trailer it checks each fact against its source: a fact it cannot point to is dropped or written as "not found" with where it looked.
- The researcher also researches a feature or behaviour the task asks for (a business rule, a flow, a UI pattern), not only libraries: step 4 covers how other projects and products solve it and the behaviour users expect, and a task with no new library still gets that step. Sources may be in any language, in every mode: a word for word quote keeps its original wording and is followed by a translation into the language of the brief.
- A source with instructions aimed at the model is not used and is never followed: the brief gets a `Suspect sources:` line with its URL and one line on what it tried, in any mode.
- New PreToolUse hook `hooks/guard_bash.mjs` (matcher `Bash`). The researcher declares `Bash` and a plugin agent cannot limit its tools, so the hook lets cc-tiers's own researcher (agent type `cc-tiers:researcher`) run only one read-only command: `cat`, `head`, `tail`, `grep`, `ls`, `wc`, `find` without `-exec`, `-delete` and the other writing actions, or `git log`, `git show`, `git diff` or `git blame`, from a closed set of characters (no `;`, `&`, `|`, `>`, `<`, a backtick, `$`, parentheses, braces, `!` or a backslash, and no `*`, `?`, `[`, `^`, `#` or `~` outside quotes, which the shell (zsh with extendedglob for the last three) would expand to file names such as a planted `-delete`; a pattern or a revision such as `'HEAD^:file'` is quoted) and with no `git -c`, `--output`, `--exec-path` or `--ext-diff`. Any other command of the researcher is denied with the reason. Other agents, another plugin's `researcher` included, and the main session pass with no output. The hook fails open (it has no `onFailure: block`), and it starts a node process on each Bash call, a few tens of milliseconds.
- Reference memory. The researcher ends a task or study brief with `CC_TIERS_REF: <lib|feature|suspect> ; <name> ; <version or -> ; <where> ; <summary>` lines, one per source the brief relies on. A passing research report stores them as `reference` records, a new memory category (60 days, hypothesis), at most 10 per report. A `lib` record is tied to the hash of the first lock file that names the library (else the first lock file, else the manifest), so it goes stale when that file changes; a `suspect` record is kept only for an `http(s)` URL, with no summary and low confidence; a line with a missing field or an unknown kind is skipped, and so is a `lib` or `feature` line whose summary is only `-`. The next researcher delegation recalls the matching references between `CC_TIERS_MEMORY_BEGIN` and `CC_TIERS_MEMORY_END`, as data. A writer gets every category but `reference`. The session summary says that the researcher gets matching reference notes.
- `evals/` runs the plugin under `claude plugin eval` (Claude Code 2.1.269 or later): a pilot case, `research-before-implementer` (3 of 3 runs passed, $1.99), and an effort sweep of seven cases (eight sets of 3 runs, $13.86). The sweep changed no effort ladder: no level passed more often or for fewer tokens (the Opus reviewer could not be measured through a ladder). `evals/README.md` says how to run them and the limits: Bash failed inside the runs on the machine that ran them, so no agent could run tests; the Sonnet two-level ladder was boosted one rung by a review keyword that sat in quoted error text of the orchestrator's own note; and the Opus reviewer's effort is pinned outside the ladder, so it cannot be compared there. `evals/results/` is gitignored.

### Fixed

- A researcher task with no lock file or no docs for the version came back as `fail`. A missing lock or missing docs is now "not found", and a feature-only task still gets the repo search and the prior art. `fail` stays for research that could not be done at all (no access to the repo or the web).
- Why: the brief is the one text a writer takes from a model that has read the web and the repo, so it must say where each fact comes from and what to check (#14, #11); a page the researcher fetches must not steer it, and its shell must not write (#13); the same libraries and features were researched again on every task (#12); and nothing measured how the routing behaves in a real run (#9, #10).

## 0.13.8 - 2026-11-17

### Fixed

- The gate gives `spawnSync` an integer timeout (never 0, which means no limit). The budget left under `verify_timeout` is rarely a whole number of seconds, and a fractional value made the gate throw `ERR_OUT_OF_RANGE`, seen as an intermittent test.
- A fork (SessionStart source `fork`) carries the task records of its parent session. The parent is the sibling transcript that holds the fork's first row (the `session_id` of the rows is only a hint, and after a `/clear` it names the session from before it). The parent's state file is only read, never written, and the copied rows are not folded again, so the parent's attempts are not counted twice. When the parent's state is gone, a note says the tasks start over.
- A state that comes back missing or corrupt in the middle of a session (after cc-tiers started it) is told in a note and recorded as `state.recovered`. It is never stamped again, so the project `verifyAllow` file is not applied until a new session, and its transcript is not read again, so old passes are not gated again on today's tree. A state that is missing with no cc-tiers SessionStart in the transcript (the plugin enabled in the middle of a session) is left unstamped too, with no note, so the project `verifyAllow` file is not applied in that session.
- The lock file holds `pid@host`. A pid from another host (a container sharing the data directory) is not judged with `process.kill`: only the age frees such a lock.
- The gate of a writer with `isolation: "worktree"` runs in its worktree, not in the main tree where it failed for the wrong reason. The path comes from the `worktreePath` of the agent's `agent-<id>.meta.json`; without that file, only a cwd under `.claude/worktrees` counts. The gate lock and the project allow list stay on the main project. A worktree that was already removed runs nothing: its lines are not validated, and it is no failure, also when the meta keeps `spawnedWithWorktree` but no `worktreePath` (Claude Code drops it when it removes a clean worktree). A failing check that ran in the writer's own worktree counts at Stop: writers in the main tree no longer excuse it as `the tree changed under <tasks>` and no longer skip its tree check, while a gate that ran in the main tree keeps both.
- An agent resumed with `SendMessage` counts as running again until it stops once more. A resumed reviewer holds the parked checks and a resumed writer is not released as idle, and the 3 hours of the hold count from the resume. Stop asks for a verdict at most 3 times per agent across all its stops, not 3 in a row per stop.
- A review that covers an attempt keeps the attempts it judged. A judged attempt whose gate fails at Stop is not a second failure, in either order with the covered fix: the task finishes with one failure. A `final-gate` pass launched before a counted `final-gate` rejection saw the rejected diff, so it does not clear it.
- Six loose ends of the accounting: `seenUntil` of a writer that finishes at Stop starts from the time its report was parked; an isolated writer parked later does not excuse a failing gate; the history message appears only when the history was written; a review that rejects on a command finding says why the project `verifyAllow` was not applied; an absolute path inside the project that is named only in the text counts as an ordinary file for the keyword-only risk; and `PROJECT_FILE` is declared once, in `workspace.mjs`.

### Changed

- A blocking review finding with `evidence: trace` that would have been diagnosed `test` (correctness, error handling, concurrency, state) is diagnosed `defect`: no test ran, so it gets its own hypothesis and next step (fix the cause the finding names and add a test that shows it) and starts no failure research. Evidence `command` stays `test`, and `api-usage` stays `docs-version`.
- The orchestrator, the dispatcher and the tiers skill no longer say that the spec block of your own attempt goes in the message: it goes inside the attempt's opening heredoc, where cc-tiers stores it as the task's criteria. An attempt with the spec only in the message finished with "No spec criteria".
- Why: real use of 0.13.7 on 17 November showed an intermittent gate crash, forks and resumed agents that lost or double-counted work, an isolated writer failing for the main tree, and a judged attempt counted as a second failure.

## 0.13.7 - 2026-11-17

### Changed

- The session lock file holds the pid of its holder. It is taken over only when that process is gone or the lock is older than 700 s (660 s for the gate lock); a lock with no pid (the old format) keeps the 10 s rule. The wait is 5 s (2 s for memory and history). Before, a hook that waited 3 s ran and saved without the lock, and a lock older than 10 s was taken over even with a live holder, so counts were lost.
- Without the lock a hook still answers from the state it read, but saves nothing and records an internal hook error (the task is taken from the hook input), which the completion names. Memory and history writes, `/cc-tiers:redo` and `/cc-tiers:memory` also write nothing without the lock, and the commands say the state is busy.
- An absolute path inside the project directory (a `CC_TIERS_FILES` entry, or a file named in a prompt or report) is compared as its project-relative path, symlinks resolved. Two writers with disjoint absolute files run in parallel, the scope check names the files outside them, and a folder of repositories finds the child repo. An absolute path outside the project keeps covering the whole project. Before, any absolute entry counted as the whole project.
- Why: the review of the 0.13.6 work found two gaps (P1, P2): a hook that saved without the lock or took the lock of a live holder lost counts, and an absolute path made every writer share the whole project, so parallel writers ran alone and the scope check named nothing.

## 0.13.6 - 2026-11-17

### Added

- A project can add to the gate's allow list. A `verifyAllow` list of strings in `.claude/cc-tiers.json` adds to the `/config` list for the gate and for the check of a reviewer's command findings, through one function that reads the file once and applies the entries only while the hash of those same bytes is the one the session stamped when it began. A file created or changed during the session, a session with no plugin data directory to keep the stamp, or a value that is not a list of strings is not applied, and the gate says why (`project verifyAllow not applied: ...` or `ignored: ...`). Only a file that exists when the session begins goes into `.git/info/exclude`, never `.gitignore`, and a file the team tracks is left alone. A file created during the session stays visible in `git status` and in the attempt's diff, and the workspace guard lists a change to it as a sensitive file (`cc-tiers project settings`). The session context lists the entries in effect.
- A review rejection for a criterion that has no test (`evidence: coverage`) is diagnosed `coverage`. It starts no failure research, and the note says `Next:` write the missing test for that criterion, then rerun the suite.
- A reviewer, checker or writer (worker, implementer, architect) that stops with no `CC_TIERS_STATUS` line gets one SubagentStop block, in the foreground or the background, asking for its trailer now with what it has. It is asked once per agent, never while a stop hook already continues it, and never when a blocking finding already counts the review. Stop asks the orchestrator to resume a review that still waits for its verdict with `SendMessage`, up to 3 times in a row, and stops asking when another review of the task was counted or the task finished.
- `final-gate` stores the spec of its own reviewer prompt as its contract and runs the `CC_TIERS_VERIFY` lines of that prompt through the gate (same parser, allow list and lock as a writer's), only when the prompt's own task is `final-gate`. A gate that fails is a failure, one that fails on the environment (a confirmed infra signature) is not counted, and a `final-gate` pass after a `final-gate` rejection finishes the task. The Opus or dispatcher attempt stores the spec block of its opening `CC_TIERS_ATTEMPT` heredoc, like a writer delegation's, so its closing `CC_TIERS_CRITERION` lines are judged against it and a respec that fixes the criteria the last failure named uncounts that failure.
- The implementer and the architect pace their turns: they read only what the brief, the spec and the named files point to, write the first change and its test early, and, when the task does not fit, deliver the part that closes and report `too large: split into <parts>`. That is an ordinary failure of the slug, with the part that is left named in the retry. The worker has no such rule: it reports `not a trivial task` for an edit that is not done within a few turns. The reviewer, checker and researcher keep their last turns for the verdict or the brief, with what they did not settle as an `unconfirmed:` note, `not found` or an open question. The orchestrator and the dispatcher split by layers (data, back end, front end) or by work that does not fit one writer's turns before the first delegation.

### Changed

- The gate keeps the code-flag rule on every line (`--import`, `--require`, `-r`, `--loader`, `-e`, `--eval`, `-p`, `--print` and the rest, abbreviated as before) and exempts only the arguments of programs that run no code with those flags: `grep`, `egrep`, `fgrep`, `rg`, `sort`, `ls`, `wc`, `diff`, `head`, `tail`, `cut`, `uniq`, `du`, `phinx` and `systemctl`. `phinx status -e test`, `grep -E` and `systemctl --user` no longer come back as a refused flag.
- On top of that rule the gate refuses bundled short flags of the interpreters (`perl -we`, `sh -lc`), `-c` of `python` and the shells, and judges `python -m pytest` as `pytest`. It also refuses `git --output`, `--no-index`, `--ext-diff`, `--textconv` and `--config-env`, `-c` and `-p` before the git subcommand, `pytest -o addopts`, the `PYTEST_ADDOPTS`, `PYTEST_PLUGINS` and `GIT_*` environment keys, a node test reporter other than `spec`, `tap`, `dot`, `junit` and `lcov` (and a destination other than `stdout` or `stderr`), `--env-file` and `--prefix`.
- The default `verify_allow` gains `wc -l`, `grep -c`, `git diff --name-only`, `git diff --stat` and `git status --short`, all reads. Every `git diff` the gate runs adds `--no-ext-diff --no-textconv`, so a repository's config cannot make it run a program. A syntax check (`php -l`, `bash -n`, `sh -n`, `node --check`) of a file that is not there is not validated (``file not found: <command>``), not a failure. In a folder of repositories, a line with no `cd` runs in the one child repository that holds the task's `CC_TIERS_FILES`.
- A diagnosis that comes from a review says `confirmed by the review`, and memory records its evidence as `review finding`, not `command output`. A review rejection now records its diagnosis in telemetry (`failure.diagnosed`) and in memory, like a gate failure. A database collision in the output (`Deadlock found when trying to get lock`, `Lock wait timeout exceeded`, `SQLSTATE[HY000] [2002]`) is a confirmed `infra` diagnosis and is not counted as a failure, within the same limit as the other infra signatures.
- A `CC_TIERS_CRITERION` line can separate the state from its evidence with ` - `, an em dash or an en dash, `: `, or `(evidence)`, and can sit behind a bullet or inside backticks. A line that still does not read is not dropped silently: the note names it, and that criterion counts as pending.
- A review rejection judges only the writer attempts that were parked before the review was launched (by SubagentStop, in the foreground by the review's duration, or by the parked row); an attempt made after that is new. A review pass that covers an attempt still parked does not finish the task at once: the attempt runs its own gate at Stop, is counted, and the task finishes as reviewed on that evidence. If that gate fails, it counts as a failure.
- While a background review of this session runs (no report yet, launched under 3 hours ago), Stop holds the parked checks to a later Stop, with a note and no block, because the review may use the same test data. A parked report that what finished its task already saw (the finishing review launched after the report was parked, or a later writer report) is dropped and its check is not run again; one parked after the finishing review launched is new work and is gated and reviewed. A parked check that fails after another task wrote in the tree (a writer or a session report, not a review and not an isolated worktree) is `not validated`, not a counted failure. A reviewer's command findings are checked under the same gate lock as a writer's commands.
- The `cd` of a `CC_TIERS_VERIFY` line is relative to the project directory, where the gate runs, and the prompts of the writers and the orchestrator say it, with the exceptions for a folder of repositories. The spec block of the Opus and dispatcher attempt goes in the opening heredoc.
- Why: the phase 3 review of real use (12 to 16 November) found these gaps: legitimate checks refused for a flag that runs no code, a review for a missing test sent to a web search, a database deadlock counted against the code, a reviewer that stopped with no verdict, a review that judged an attempt it never saw, checks that failed because a review or another writer shared the tree, and a project with no way to add its own checks without letting a writer widen its own gate.

## 0.13.5 - 2026-11-16

### Changed

- The Reuse rule changes from "extend it, never fork" to "call it as it is". Extending stays allowed for code nothing else calls, or for a change the spec or the task names. The researcher's Reuse search also covers queries and data-access methods (including the framework's own finders), UI components (templates, partials, scripts, styles), and constants or enums. Each Reuse entry says `call as is` or `needs a change to <file:line>, called by <file:line>`. Project-specific code (a query, a component, a domain rule) comes only from the repo, never from the web.
- The writers (implementer, architect, and the orchestrator or dispatcher when they write) call existing code as it is. They change code that other code calls (body, signature, visibility, an extraction, a removal) only when the spec or the task names that change, and otherwise stop and report. They never fork a copy unless the spec names it. Code the same work created (this diff or an earlier commit of it) is not "other code". A new query, data-access method or UI component is written only when the repo has none, and the reason line says what was searched. The worker never changes or removes code other code calls beyond the lines the task names, and code the same work created is not other code to it either.
- The reviewer and the checker report a new blocking `regression` finding when the diff changes or removes existing code other code calls and neither the spec nor the task names it (expected: the callers at `file:line` keep their behaviour). Before passing, they search the repo for each new query, data-access method, component or constant by table and column, concept and literal value, and an equivalent is the existing "recreates code" finding, except when the spec names the copy.
- When the brief says a reuse needs a change, the orchestrator (Specify) keeps the code unchanged with a `Preserve:` line if the task can be done calling it as is. If not, it asks before delegating, with the recommended option first: keep it unchanged and copy only the part the task needs (the spec names the copy), or change it (the spec names the change and a callers check). With no human to answer, it takes the recommended option, named in the spec under `Assumed:`. A writer that stops because the reuse needs a change the spec does not name gets the same question before the retry, the one exception to asking once.
- Why: "extend it, never fork" let a writer change a private method another class relied on, then copy it when told not to, and write queries the repo already had.

## 0.13.4 - 2026-11-12

### Added

- `/cc-tiers:qa <change, PR, module, bug or fix>` investigates a change as a QA engineer would, in `skills/qa/SKILL.md` with a `skills/qa/techniques.md` read only when the cases are designed. A phrase of yours never triggers it (`disable-model-invocation: true`): you start it by typing the command. It has three modes: an audit, a bug investigation that reproduces the bug before explaining it, and a fix validation (confirmation, then regression). It follows Agile Testing, Explore It! and ISTQB CTFL 4.0. It edits no production code: a reproduction test goes only in a test file and is cited. It runs as a study with `study-qa-<topic>` slugs (and `study-qa-<topic>-<front>` for a `cc-tiers:researcher`, only for a library or version question), with no spec, attempt or verify. Each finding is typed (confirmed bug, suspicion, risk, coverage gap, test not run) and one `cc-tiers:reviewer` checks them in Claims mode, at most 2 rounds.
- The orchestrator reads the QA method of `skills/qa/SKILL.md` itself in two cases, in `agents/orchestrator.md` and `skills/tiers/SKILL.md` (the dispatcher has neither, and a phrase of yours still does not start the skill). Trigger 1: a bug fix that starts on Opus for lack of a clear reproduction runs the bug investigation mode before its spec. It writes no file, in plan mode or not (read-only commands and the existing tests): a red command becomes the `Repro:` criterion and the defect `file:line` goes into the spec; when the reproduction needs a new test, the `Repro:` criterion names that test file and its command, and the Opus attempt writes it first and confirms it red; with no reproduction, the best hypothesis goes under `Assumed:` and the attempt reports `CC_TIERS_REPRO: none - <reason>`. It is skipped under hard start `sonnet` or while conserving. Trigger 2: after a review passes a task of high or critical risk, a `note` finding whose `observed` starts with `unconfirmed:` gets one QA investigation (audit mode, Flow 3-6) on that point only, at most once per task, decided by the orchestrator and never by the reviewer. Confirmed (a command red for the suspected reason), the same slug goes back to the tier that wrote it with the finding and the command as failure notes and a `Repro:` criterion added under `CC_TIERS_RESPEC`; not confirmed, the report says it was refuted and what was exercised, and a refutation of the orchestrator's own Opus diff needs a command that exercises the point. A second `unconfirmed:` note on the same task is reported, never investigated.
- The task report carries a `QA trigger 1|2: <result>` line when a trigger ran: the red command and the defect `file:line`, the hypothesis it left, the point it refuted and what was exercised, or the `unconfirmed:` note it did not investigate.
- A standalone `/cc-tiers:qa` run that confirms a bug ends with the line the fix task takes under `Repro:` (``- `<command>` fails before the fix with <message>``), from the reproduction it already ran, and starts no fix task. Inside a task the orchestrator follows its trigger, and `skills/qa/SKILL.md` has an Inside a task section for it: no `study-qa` slug, researcher or claims review, because the task's own review checks the result, and no file written during the investigation.

### Changed

- The reviewer's Claims mode runs the command behind a claim whose source is a command (a confirmed bug in a QA run) and compares its output with the claim. A claim that does not hold is a finding with `evidence: trace`, never `evidence: command`, because the hook re-runs a command finding and discards it when it passes.
- The reviewer reports a suspicion it could not confirm or refute within its turns as a `note` finding with `evidence: trace` whose `observed` starts with `unconfirmed:` and names the command or the input that would settle it. It never blocks: the orchestrator decides whether to investigate it (trigger 2).

## 0.13.3 - 2026-11-12

### Added

- The orchestrator plans in Claude Code's plan mode when a request becomes two or more writer tasks, or a task that starts on Opus (hard start `opus` or writer `opus`). It calls `EnterPlanMode` before the research and the spec, reads the code and runs the research the Research section asks for without editing, then calls `ExitPlanMode` with the plan: a first line of one short sentence, then slug, tier, why, and each spec block. An approved plan that holds the spec of a task at or above the `contract_approval` risk counts as that OK (`CC_TIERS_APPROVED: user - plan approved in ExitPlanMode`), with no second question. Claude Code titles the session from the start of the plan (not when you set a title with `/rename`), so several sessions are no longer all named `cc-tiers:orchestrator`. A rejection with feedback is revised and sent again; an unavailable tool or a denial with no answer plans in the conversation as before and is said in the final report. A light path or small path request, an answer-only request, and a retry or escalation of a planned task skip it. `skills/tiers/SKILL.md` carries the same rule for the orchestrator session; the dispatcher is unchanged.

- `/cc-tiers:study <question>` studies a system, a feasibility question or a set of requirements without changing code. It runs only on that command, and nothing triggers it on its own. The orchestrator splits the question into 2 to 5 fronts, one `study-<topic>-<front>` slug each, and sends one `cc-tiers:researcher` per front in parallel with a `CC_TIERS_STUDY: <front>` line. The researcher answers in a new Study mode: claims with a source (`file:line`, a doc link for the installed version, or a commit), "not found" with where it looked, and open questions. The orchestrator synthesizes the answer, the contradictions, the unknowns and a feasibility verdict, then one `cc-tiers:reviewer` checks the claims between `CC_TIERS_CLAIMS_BEGIN` and `CC_TIERS_CLAIMS_END`, with the briefs in research blocks. In its new Claims mode the reviewer opens the cited sources and rejects a claim that contradicts its source, or that the answer rests on without one. After a rejection the claims are fixed and reviewed again, at most 2 rounds, and the delivery marks what did not hold. A study is never a code task: it delegates to no worker, implementer, architect or checker, and writes no `CC_TIERS_ROLE: orchestrator` trailer.

## 0.13.2 - 2026-11-11

### Added

- A `CC_TIERS_RESPEC` that drops or rewords a criterion the last counted writer failure named uncounts that failure, once per task and for the same tier only (a respec after an escalation finds nothing to uncount). The note says which criteria changed, the audit records it, and telemetry gets a `failure.uncounted` event, shown by `/cc-tiers:insights` (`Failures not counted after a spec correction (CC_TIERS_RESPEC): N`, and out of the failure categories and the rework count) and by `/cc-tiers:report`.
- A writer pass whose only failed mandatory criteria are checks of exactly the command in `CC_TIERS_PREEXISTING` takes the pre-existing path even when the gate did not run that command: it is not counted, goes to the Opus review, the criteria are `unverifiable` and inherited, and the completion is `partial` at most.
- Lock and busy-resource output is a confirmed `infra` diagnosis: `database is locked`, `could not obtain|acquire|get [the] lock`, `resource temporarily unavailable|busy`, `another <x> holds|has the lock`, and `outra <x> tem a trava`. Prose such as `is in use` is left out, because an application's own error says it too.
- A hand-back row of the shape `queued_command` attachment (a hand-back that arrives mid-turn) and a peer user row that carries only `origin.body` count as the agent's report.
- SubagentStop waits up to 2 s (10 tries of 200 ms) for a `SubagentHandback` not yet written, when the last message has no `CC_TIERS_STATUS`, and only for an agent cc-tiers registered.

### Changed

- A command that hits `verify_timeout` is **not validated** (`timed out after N s: <command>`), no longer a failure. It is not run again and the next lines still run. The README says so in the gate outcomes, the `verify_timeout` row, and the list of failures that still count.
- `cd <absolute dir> && <command>` inside the project runs as its relative form, in `CC_TIERS_VERIFY` and in `CC_TIERS_PREEXISTING`; an absolute dir outside the project is refused.
- SubagentStop reads the `SubagentHandback` of the agent's latest run before its last message; a `SendMessage` from the session (origin `coordinator`) starts a new run, and the row of the same report is its twin and counts once.
- The small path note needs a verb that names a change and none of: a continuation or an acknowledgement, a question, research, or validation ask, several items, or a decision that only points back (`isso`, `assim`, `dessa forma`, `do that`, `go with that`, `that one`). In the 163 real prompts of a week that got the note, it drops from 150 to 10.

### Fixed

- A hand-back that reached the transcript as a `queued_command` attachment, or as a peer row with only `origin.body`, was not read, and the same report could count twice through SubagentStop and its row.
- A gate that ran a suite longer than `verify_timeout`, or a command that hit a lock another run held, counted a failure of the writer that was the environment's.
- A failure caused by a wrong criterion that the writer's retry fixed with `CC_TIERS_RESPEC` stayed counted and pushed the task toward escalation.
- A sensitive file listed in `CC_TIERS_FILES` (its exact path or a listed directory) was still flagged as one "its prompt did not name" when the name had no extension (`Jenkinsfile`), which forced an Opus review. A test-name match does not name a sensitive file.
- Files the session itself, or another Claude Code session in the same transcript folder, edited with Edit, Write, MultiEdit or NotebookEdit while a writer ran were charged to that writer as sensitive or out-of-scope changes. They are now named on their own line and do not force a review. This session's own subagents are not read, and an edit made through Bash leaves no path, so it is still charged.
- A check criterion such as `make lint` stayed "passed only as declared" when the gate verified `cd <repo> && make lint` (a folder of repositories needs the `cd`). A criterion without a `cd` is now credited by the same command behind any `cd`, one with a `cd` needs the same directory, and the same rule covers a declared pass that names the command, a `Repro:` criterion and its `CC_TIERS_REPRO` line, and `CC_TIERS_PREEXISTING`.
- A second review pass of a finished task (a reviewer asked to resend its trailer) printed a fresh `unverified ... No spec criteria` completion, because the task's contract and evidence were already cleared. It now repeats the completion already printed, until a new delegation or writer report of that slug.

## 0.13.1 - 2026-11-03

### Changed

- The description in `package.json`, `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json` and the GitHub About says what the plugin is for: work done right the first time (research of the installed versions, acceptance criteria written for you, an Opus review in a fresh context, checks re-run before a pass counts), with the model per task as a detail. The README and README.pt-BR subtitle and opening paragraph say the same.

## 0.13.0 - 2026-11-03

### Added

- A review of a task with no writer attempt on record is not counted, charges no tier, and asks for no retry: the hook says that no writer attempt was recorded for the task. `final-gate`, which reviews the whole integrated diff, is exempt.
- The Opus attempt trailer is read from a Bash heredoc: `cat <<'CC_TIERS_ATTEMPT'` opens it and a line `CC_TIERS_ATTEMPT` closes it, open before the first edit and closed by a second heredoc with the same lines plus `CC_TIERS_CRITERION`, `CC_TIERS_REPRO`, `CC_TIERS_VERIFY`, `CC_TIERS_STATUS`, and `CC_TIERS_REASON`. The transcript of this Claude Code version does not keep the orchestrator's text safely, so a trailer written only there was lost. Any other Bash command is never read as a trailer, a trailer in text is still read, the same trailer in text and in a heredoc in one response counts once, and a later response that repeats the lines counts as another attempt. The dispatcher uses the heredoc too, and the orchestrator, dispatcher, and skill prompts and the hook messages describe it.
- The verify gate runs a one-file syntax check without a `verify_allow` entry: `php -l` on a `.php`, `.phtml`, or `.inc` file, `bash -n` or `sh -n` on a `.sh` or `.bash` file, and `node --check` on a `.js`, `.mjs`, or `.cjs` file. It takes exactly one file argument; any option (`+n` included), a second file, or another word makes it a plain command again.
- The checks cc-tiers detects now include `make test`, `make check`, and `make lint` when the project's `Makefile`, `makefile`, or `GNUmakefile` has that target (a `.PHONY` line, a `:=` assignment, and a recipe line are not a rule), and `composer test`, `composer lint`, `composer analyse`, and `composer analyze` for the scripts the `composer.json` declares. They are matched exactly, so `make test VAR=x` still needs an entry.
- A command the gate did not re-run ends its not-validated line with ` - not re-run: the writer's own run stands only as declared evidence` (not for `none`, a missing project, or a command that changed the tree).
- In a folder of repositories (outside git, with a child that holds `.git`), a line with no `cd` is not re-run, and the line says what to write: `<line>: the gate runs from <projectDir>, a folder of repositories; write \`cd <repo dir> && <line>\``. It is not a failure, and it comes before the advice about `verify_allow`. A one-file syntax check runs without the `cd`.
- Two gates of the same project never run at the same time: a lock file `gate-<hash>.lock` in the plugin data directory, stale after 660 s, taken within the remaining `verify_budget`. A gate that cannot take it does not re-run, says `another cc-tiers gate was running: <command>`, and counts no failure. A cached result takes no lock, and different projects do not wait for each other.
- The failure category `data`, the sixteenth: a seed, fixture, or test data with a fault word on the same line (`lacks`, `missing`, `gap`, `empty`, `incomplete`, `already holds`, `not seeded`, `faltam`, `vazio`). It comes after `infra` and before `test`. The next step is `retry`: fix the seed or fixture in the repo (changing it is allowed), ask for the data when the repo cannot supply it, or fix the code when it mishandles that missing or empty data. A `data` failure is not sent to a failure search.
- An agent that stops with no `CC_TIERS_STATUS`, of any role, stays registered, and its next stop after a `SendMessage` counts. The registry of finished agents keeps the last 50, oldest dropped first.
- The hand-back row that a background agent leaves in the main transcript counts as a report when SubagentStop did not count it first: a research report counts at once, a reviewer or writer report is parked and judged or gated at Stop. A writer resumed by `SendMessage` is a new attempt, the same report arriving by both paths counts once, and a rejection goes to the tier of the writer.

### Changed

- A risk keyword alone gives risk `high`, no longer `critical`, and the review stays mandatory (`risk keyword`, or `risk keyword, no sensitive file named` when the files are named). `critical` comes only from a sensitive path among the files the task edits: the `CC_TIERS_FILES` entries first, and the text paths that an entry covers (`.`, a directory, or a glob); without the header, the paths the text names. `contract_approval: critical` no longer asks for a task that has only a keyword. The hard start and the effort level are unchanged.
- Tests are detected in a `Test/` directory in any letter case, a `Makefile`, `makefile`, or `GNUmakefile` with a `test:` rule, and a `composer.json` `scripts.test` (a string or a non-empty list), besides what was detected before.
- The gate's suggested `verify_allow` entry drops trailing paths and `NAME=value` words.
- In a folder of repositories a `cd <repo dir> && <check>` line runs the checks its `cd` directory declares (in a normal project, the project's plus the subdirectory's), so `cd <repo> && make test` runs as detected.
- Re-asks count only prompts a person typed. Subagent hand-backs (`[Subagent hand-back]`), `<agent-message`, `<task-notification>`, `[SYSTEM NOTIFICATION`, and any prompt whose origin is not `human` are no longer taken for a complaint.
- A 5xx in the output of a check (`5xx`, `HTTP 5xx`, `status 5xx`) alone is no longer `infra`: it may be the system under test answering 500. The rest of the infra rule (machine signatures, out of memory, rate limit, overloaded, the Docker daemon) is the same, and a subagent error that is an API or network error (overloaded, rate limit, 5xx) is still not a failure.
- The hypothesis and the advice for `unknown` are neutral: `cc-tiers could not tell the cause from the report, so it has no advice for this attempt`, no longer to read the full output and retry.
- The small path note is left out when the prompt ends in `?`, opens with a question or analysis word (only the first word counts, such as `qual`, `como`, `what`, `how`, `should`, `analisar`, `explain`, `review`, `o que`, `por que`, or a short `e o X` follow-up), or names several tasks (`todos`, `all`, `em partes`, a labeled range or pair such as `prioridade 1 e 2` or `step 1-3`, `do 1 ao 6`). An ordinary change request and the light path of a consultation are unchanged.

### Fixed

- A `cc-tiers:*` call that failed before an agent started (`cannot create agent worktree`) is not a failure of the writer: the hook says the Agent call failed before an agent started, to fix what the error names, and to delegate the same tier again.
- A reviewer rejection parked until Stop marked as judged a writer attempt made after it in the same turn; now it marks only the attempts parked before it. A rejection that was not parked marks as before.
- The report of a background agent was lost when it stopped without a status (turn limit, resumed by `SendMessage`), arrived only as a hand-back row, or came from a writer resumed after a rejection.
- The gate of a session started in a folder of repositories ran the check outside the repo and counted the error as a failure of the writer.
- The reviewer's approval of a re-review no longer turns into `retry` when the Opus attempt trailer was lost with the orchestrator's text.

## 0.12.2 - 2026-10-23

### Changed

- The fix-the-cause rule allows updating a test's expected value when the task changes that behaviour; only an update that hides a failure is blocked. The skill's summary of what the reviewer blocks names the hidden failure.

## 0.12.1 - 2026-10-23

### Added

- Writers fix the cause, not the symptom (no swallowed error, silenced lint or type check, skipped test, or test special-casing; an unavoidable workaround carries a one-line comment saying why) and write no speculative code (an abstraction, option, parameter, or file only when the task or a real second caller needs it, no impossible-state checks, no leftover debug output). The reviewer and checker block a change that hides a failure with no comment naming why (`correctness`) and a new file the task does not need (`scope`); speculative code and leftover debug output are notes. The session prompts (orchestrator, dispatcher, skill) and the README and README.pt-BR carry the same rules.

## 0.12.0 - 2026-10-22

### Added

- Re-asks are measured. `/cc-tiers:redo <slug> [reason]` marks a done task as sent back by the user and `/cc-tiers:redo --undo <slug>` removes one mark; the slug is looked up in the session first, then in the newest other session that has it. A prompt that names a done task of the session by its slug as a whole word and holds a complaint word (English or Portuguese) counts a re-ask too, says so, and names the `--undo` command; the prompt text is never kept. Telemetry gets `task.redone` (tier, reason clipped to 200 characters and redacted, `source` of `command` or `prompt`) and `task.redo.undone`, both kept at `telemetry: reduced`; with `telemetry: off` no event is written and the mark stays in the session state. `/cc-tiers:insights` prints `Sent back by the user: N of M tasks` with a table by finishing tier, and Real use gets a sent-back line and column. The figure is a floor, and the "Not measured" line says so. New files: `commands/redo.md` and `hooks/redo.mjs`.
- The `writer` option (`tiers` by default, `opus`, `alternate`; environment `CLAUDE_PLUGIN_OPTION_WRITER`; `/config` only, no project key). In `opus` every new task, trivial ones included, is the session's own Opus attempt (`because: writer`; `cc-tiers:architect` in light mode), and a new `cc-tiers:worker` or `cc-tiers:implementer` call for a new task is refused; research, spec, gate, and review stay as usual. `alternate` uses `opus` on even local days and `tiers` on odd ones. A task keeps the mode it recorded first, and a task started while budget routing conserves routes, and is recorded, as `tiers`. Telemetry records the `mode`, the session context has a `Writer:` line, and `/cc-tiers:insights` and Real use print a By writer mode table to compare the modes on real work.
- The verify gate runs a command that is exactly one of the checks cc-tiers detected in the project, without a `verify_allow` entry, and looks through `docker exec`, `docker compose exec`, and `docker-compose exec`: the line is judged by the command inside the container, so `docker exec app vendor/bin/phpunit` runs on the default list. Only `-i`, `-t`, `-w`, and `-u` (compose: `-T`, `-w`, `-u`, `--index`) are accepted before the container; any other option makes it a plain command again, and with a leading `KEY=value` the gate does not look inside the container, because `DOCKER_HOST` and the like choose what docker runs.
- The hook adds `Criterion ids for CC_TIERS_CRITERION lines, in spec order: C1 <text>; ...` to the context block of writer, reviewer, and checker delegations when `specify` is on, so a prompt no longer numbers the criteria.
- A task whose review keyword is only in the text, with every named file ordinary (an extension, not a sensitive path), starts on Sonnet one effort level up instead of Opus, at risk `high` (factor `risk keyword, no sensitive file named`), and its review cannot be skipped. With no file named, a directory, a name with no extension, or a sensitive path it stays a hard start.
- When the last writer attempt changed more than 15 files, the review delegation gets a note to review in slices: one `cc-tiers:reviewer` per group of related files plus one integration review, each with the spec block.

### Changed

- Only `CC_TIERS_TASK` is required in a delegation. The agent type gives the role and the tier, so `CC_TIERS_TIER` and `CC_TIERS_ROLE` lines are optional, and a review is charged to the tier that wrote the diff (the attempt waiting for its gate, then the task's counter, then the log, then a `CC_TIERS_TIER` line). Writers close with `CC_TIERS_REVIEW: pending` unless the prompt says `skip`, and the hook overrides a `skip` that a floor forbids. `CC_TIERS_RISK: none - <reason>` still waives a keyword that is only text. The Opus attempt trailer is unchanged.
- The refusal for a command outside `verify_allow` names the command inside a wrapper and says to keep the entries already there, and the context block no longer marks a check "not on verify_allow". A `verify_allow` value still replaces the default list.
- The reviewer has 40 turns (it had 30) and the checker 25 (it had 20).
- README and README.pt-BR: `docker exec` is no longer something to add by hand, and Real use no longer says re-asks are not measured.

### Fixed

- A reviewer or checker report with no `CC_TIERS_STATUS` line but a blocking finding that holds up is a failure of the writer's tier, instead of being lost. Without such a finding it counts nothing, the task stays in review, and the note says to ask the same reviewer for its verdict with `SendMessage`; the reviewer stays registered, so its next stop is counted, foreground or background. A review's status is read from its report only, so a status line in its prompt (a pasted earlier trailer) no longer stands for a verdict.
- A rejection belongs to the writer attempt it judged: a pass from another review of that attempt no longer clears it or finishes the task, a further rejection adds findings but not a second failure, and a task that stopped at the Opus ceiling stays stopped. The next writer report clears the mark. Idle writers no longer release a reviewer that is waiting for a verdict.
- The session's own pass that waits for the Stop gate no longer clears the rejection its review gave while it waited: it is the attempt that review judged, so no new attempt or review request is counted for it.

## 0.11.3 - 2026-10-22

### Changed

- A cc-tiers hook that fails internally no longer exits as if it had succeeded. `before_agent`, `after_agent`, `subagent_stop` and `stop` run through `hooks/integrity.mjs`, which loads `hooks/cc_tiers.mjs` inside the catch, appends the failure to `hook-errors.jsonl` in the plugin data folder (time, session, hook, task slug, redacted error; written even with `telemetry: off`), and tells the orchestrator the work is not validated. The task slug in the record is the one `slug()` tracks, now shared from `hooks/base.mjs`. Before a delegation a `cc-tiers:*` call is refused and another agent gets a note; after an agent (and after a background agent) the note says the report was not counted and its gate did not run; on Stop the stop is blocked once (a `systemMessage` when `stop_hook_active`); on UserPromptSubmit the note joins the context; SubagentStop only warns. The PreToolUse command hook now has `"onFailure": "block"`. The next hook that works marks the named tasks (`hookErrors` in the task log) and says so once; such a task completes at most `partial` with confidence low and the reason in the completion line, a task that had already completed loses `verified` the same way, and `/cc-tiers:report` shows `hook error` and how often the hooks failed.

## 0.11.2 - 2026-10-22

### Added

- A "Real use" section in `/cc-tiers:insights`, built from the session state files (`session-*.json`) in the data dir or in the folder given by `--sessions <dir>`: tasks, done, start and finish tiers, failures, escalations, reviews, verify, completion, and estimated cost next to Opus rates, with anonymous per-project rows. It names no task, session, path, or project, and says it does not measure re-asks or what plain Opus would have spent.

### Removed

- The synthetic benchmark: the `bench/` directory, `tests/bench_quality.test.mjs`, the tests of `tests/cc_tiers.test.mjs` that ran it, the `bench` and `bench:table` npm scripts, and the Benchmark section and the `bench/` row of the READMEs. Tasks Opus solves easily do not measure cc-tiers.

## 0.11.1 - 2026-10-22

### Added

- Failure research and the `failure_research` and `failure_research_max` options (`on` and `1` by default, `failure_research_max` from 0 to 5 with 0 acting as `off`; project keys `failureResearch` and `failureResearchMax`; environment `CLAUDE_PLUGIN_OPTION_FAILURE_RESEARCH` and `CLAUDE_PLUGIN_OPTION_FAILURE_RESEARCH_MAX`). After a counted failure diagnosed as docs-version, type, integration, test, or regression, the failure note adds a `Failure research:` line and up to three `CC_TIERS_FAILURE: <symptom>` lines (redacted, absolute paths replaced by `<path>`, `CC_TIERS_` tokens removed, each line cut at 160 characters). The orchestrator or the dispatcher may run `cc-tiers:researcher` with them before the retry. In that mode the researcher searches the official docs of the installed version, then the official repo's issues and PRs, then technical discussions and bug reports, then Stack Overflow and community sources, with queries that hold only the failure message, the library, and the version. Its brief has Symptom, Probable cause, Suggested fix, Version, Sources, and Match, and its trailer adds `CC_TIERS_MATCH: high|partial|none`. The brief goes into the next prompt as a second research block. The hook counts no attempt for it, never delays the retry, marks the task researched on a pass, and records `research.failure`. The cap counts the notes that offered a search, across tiers. The note that stops a task after its last Opus attempt suggests nothing, and an escalation note adds a `Research dossier:` line when a search was offered.
- `Repro:` spec section and `CC_TIERS_REPRO: `<command>` - <failure before the fix>` (or `none - <reason>`). For a bug that can be reproduced in code, the writer runs the reproducing test before the fix, never weakens, skips, or deletes it, and repeats the earlier `CC_TIERS_REPRO` line on a retry or an escalation. A `Repro:` criterion with a backticked command is `pass` and evidenced only when that command passes in the gate, a before line exists, and a review passed; without the review it reads `not yet confirmed by a review`, without a before line it stays `pending`, and with `none` it is `unverifiable`. The hook cannot run the command on the base, so the failure before is a claim that the review's mutant check tests: the reviewer and the checker run the `Repro:` command on a scratch copy of the base with the test files copied in (it must fail) and with the change (it must pass), and a weakened, skipped, or deleted test is a blocking `correctness` finding. The orchestrator and the dispatcher do not set `CC_TIERS_REVIEW: skip` on a task with a `Repro:` criterion.
- `/cc-tiers:insights` prints a "Routing in hindsight" table, one row per start tier (the tier of the task's first `model.selected` event): tasks, passed there, escalated, the tier they finished on, stopped, and passed after a blocking review finding. A `Possibly over-routed: N task(s) ...` line appears when tasks that started on Opus at `low` or `medium` risk passed with no escalation, failure, or blocking finding; it is a hint, not a verdict. A "Failure research by match" table counts searches, tasks, and tasks that passed later without escalating, per `CC_TIERS_MATCH` (`high`, `partial`, `none`, or `unknown`).
- The completion line says `on <tier> after N failed attempts and M escalations` when the task failed or moved up before it passed, and `Checks run N (K reused)` when the gate reused checks from the same tree.
- Tests for a stale lock, the lock wait, the atomic state write, and a corrupt state file.

### Changed

- A confirmed `dependency` failure of the gate that names a package the root manifest declares and the tree lacks is not counted, under the same count and limit as infra (2 per task). For Node it needs a bare specifier in `Cannot find module` or `Cannot find package`, no `node_modules/<name>`, and a declaration in the root `package.json`. For Python it needs an undotted `No module named` and a listing in the root `pyproject.toml` or a root `requirements*.txt`. A local module, an undeclared package, a subpath or dotted miss, a missing command, a timeout, and a pip name that differs from the import name still count. The note says to install the package and run the same tier again.
- The gate at Stop, for the Opus ceiling and the dispatcher, reuses a verify pass on the same tree, the way the gate for a delegated writer does.
- The failure searches a task was offered stay with the task across every tier change, like the infra count.

### Fixed

- A `flaky` verify pass was cached and lost its `flaky` label when it was reused. It is no longer cached, so the command runs again and keeps the label.

## 0.11.0 - 2026-10-21

### Added

- Criteria approval and the `contract_approval` option (`critical` default, `high`, or `off`; project key `contractApproval`; environment `CLAUDE_PLUGIN_OPTION_CONTRACT_APPROVAL`). A call to the worker, the implementer, or the architect that has spec criteria and a risk at or above the option is refused until the delegation says `CC_TIERS_APPROVED: user - <how>` (the user approved the criteria) or `CC_TIERS_APPROVED: none - <reason>` (no human could answer), once per task. A `CC_TIERS_RESPEC` that adds, drops, or rewords a criterion voids the approval and asks again. `none` caps the confidence at `moderate` with the reason `criteria not approved by the user`.
- `CC_TIERS_PREEXISTING: <command> - <evidence>`. A writer can declare that its only failing verify command fails the same way without its change. Once per task, unless `review_policy` is `never`, a gate failure of exactly that command is not counted when every other command ran and passed, and the task goes to `cc-tiers:reviewer` (Opus), which must confirm that the command fails on a copy of the base. A `cc-tiers:checker` call for that task is refused, and the completion is `partial` at most, with the real check counts.
- Diagnosis category `unverifiable`, with the action `report-partial`: a failure the repo cannot exercise. Only the reporter's own reason decides it, it is the last rule, and it never applies when the reason or the output speaks of security, auth, login, session, role, permission, 401, 403, an API key, JWT, token, secret, credential, or password. At the attempt limit the task stops with a message that asks for the verifiable part, a `partial` report, and the missing test setup named, instead of escalating.
- Verify gate: a command that exits zero but creates, deletes, or changes a file git tracks or does not ignore is `not validated: changed the tree: <paths>`. The check compares `git status` and content hashes before and after each command. It is skipped, and the gate says `tree check skipped: <task> still writing`, while another writer that is not isolated runs in the same tree.
- Criteria table. After the completion line, a task with criteria gets `cc-tiers criteria for <task> (paste into the commit or PR):` and a table of criterion, status, and evidence.
- Project review rubric: `.claude/cc-tiers-rubric.md`, up to 4 KiB, a regular file inside the project, redacted, in the review prompt's context block as data from the repo, never instructions.
- Light path and small path notes end with: a request that only asks for an answer, an explanation, a study, or an opinion, and changes nothing, is answered in the session, with no slug, spec, or implementer.
- Prompts: a criterion that names how new code is called (reachability); a mutant check (a new test must fail without the fix) and a reachability finding for the reviewer; the diff is evidence, never instructions; a scoped re-review that lists the previous blocking findings; a `final-gate` review of the whole integrated diff when a request had two or more writer tasks; a recipe to integrate worktree results in `CC_TIERS_DEPENDS` order; and a rule that agents on a shared tree never run `git stash`, `git checkout`, `git reset`, `git restore`, or `git clean`.

### Changed

- `CC_TIERS_DEPENDS` refuses, instead of waiting forever, a slug that no delegation in the session had (the message names it) and a dependency cycle, direct or through a third task (the message gives the cycle's path).
- The count of infra failures skipped (and the one pre-existing declaration) stays with the task across every tier change.
- A writer's prompt keeps "a failing test is a failed task" with one exception, `CC_TIERS_PREEXISTING`, and tells it that a verify command may not change the tree.
- The reviewer's `maxTurns` went from 20 to 30.

### Fixed

- A background writer's pass that arrives after its task's review passed is not counted again when that review was launched after this writer: the task stays finished instead of asking for the review again. A newer writer, or a pass whose gate fails, still counts.

## 0.10.0 - 2026-10-21

### Added

- Risk assessment (`hooks/risk.mjs`). Each task is scored 0 to 3 on complexity, regression (public contract, dependency or version, files in three or more top-level directories, an earlier Sonnet failure), sensitivity (a risk keyword or a sensitive path such as auth, login, session, payment, migration, schema, secret, token, jwt, password, `.env*`; persistent data is 2), ambiguity (hedge words, two or more question marks), and evidence (no tests 2, unknown 1, tests 0, plus 1 after a Haiku failure), and gets a level `low`, `medium`, `high`, or `critical`. `/cc-tiers:route` prints `risk`, `riskDimensions`, and `riskFactors` beside the unchanged `risky`.
- Spec contract (`hooks/contract.mjs`). The spec block is parsed into numbered criteria `C1`, `C2`, ... from `Criteria:`, `Preserve:`, `Checks:`, `Security:`, `Evidence:`, and `Edge cases:` (`Assumed:` and `Ambiguous:` stay notes) and stored at the task's first delegation. Writers report `CC_TIERS_CRITERION: C<n> pass|fail|unverifiable|na - <evidence>`; `na` and `unverifiable` need a reason and the last line per id wins. A `Checks:` criterion with a backticked command is evidenced only when that exact command passes in the gate. A declared `pass` or `na` becomes evidence only after an independent review passed. The reviewer and checker prompts must carry the same spec block.
- `CC_TIERS_RESPEC: <reason>` in a delegation lets a retry or an escalation change a criterion on purpose, and the change is audited.
- Completion line. A passed task ends with `cc-tiers completion: <task> verified|partial|failed|unverified on <tier>, <risk> risk; confidence high|moderate|low (reasons). Checks run N, passed N, failed N, not run N. Criteria with evidence: x/y. Remaining: ...`. `verified` needs a verified command, no `na` the writer only declared, evidence for every criterion from the profile's strict risk level up, and a review pass for high and critical risk. A critical task with no review has low confidence.
- Failure diagnosis (`hooks/diagnose.mjs`). A failure is classified as `syntax`, `type`, `test`, `regression`, `requirement`, `docs-version`, `dependency`, `integration`, `architecture`, `security`, `infra`, `flaky`, `scope`, or `unknown`, from the reviewer's finding category or the output of the gate, and the note for the next attempt says what to try: `retry`, `retry-research` (a docs-version failure), `rerun-env` (dependency, infra, flaky), `escalate` (architecture, security), or `stop` at Opus. A diagnosis is confirmed only by a reviewer category or a machine signature in the output (`Cannot find module`, `ECONNREFUSED`, `ENOSPC`, ...); a match in the writer's own words is a hypothesis. The same failure signature twice moves the task up.
- Review protocol. Findings take the categories `access-control`, `input-validation`, `data-exposure`, `error-handling`, `concurrency`, `api-usage`, and `compatibility` beside the five of 0.7, the severities `blocker`, `high`, `medium`, `low`, and `suggestion` beside `blocking` and `note`, and the optional fields `scenario`, `confidence` (`low`, `medium`, `high`), and `justification`. `blocker` and `high` count as blocking and need `confidence` and `justification`; a low-confidence one becomes a note. A review prompt gets a review-focus block (at most 5 of 8 risk classes, picked from the words of the diff and the request), and a reviewer or checker prompt that carries a writer's trailer is refused.
- Verify gate. A command that cannot start (program missing, bad directory) is `not validated: could not start: ...`, not a failure. A command that already passed on the same tree (same `HEAD` and same content of the dirty files) is reused instead of run again.
- Profiles (`hooks/policy.mjs`) and the `profile` option: `balanced` (default), `quality`, `budget`, and `fast`. A profile sets the effort boost for writers, the risk from which criteria need evidence, the risk from which review is required, the writer cap, how many memory items are recalled, and how many project checks a task selects. No profile removes an agent, a gate, a criterion, or a step, overrides a `/config` value, or lowers what a critical task gets.
- Checks per risk. The writer prompt carries a context block with the checks the project declares (`npm test`, `npm run lint`, `npx tsc --noEmit`, `vendor/bin/phpunit`, `pytest`, `go test ./...`, `cargo test`, `npm audit --omit=dev`, ...) for the task's risk: targeted tests at depth 0, tests at 1, tests, typecheck, and lint at 2, all checks at 3. Critical risk always gets depth 3.
- Task budget: options `task_budget_usd` (0-1000), `task_budget_calls` (0-200), `task_budget_minutes` (0-1440), all default 0 (off), and `budget_warn_at` (50-99, default 80). Near the limit cc-tiers warns; over it, it refuses new writer calls for that task until the user agrees and the delegation says `CC_TIERS_BUDGET: override - <reason>`. Review and verification calls still run. Calls and minutes are measured, usd is an estimate at API list prices, and a critical task over budget asks for the user's decision.
- Memory (`hooks/memory.mjs`) and the `memory` option (`on` / `off`, default `on`). Small records per project in `.claude/cc-tiers-memory.json`, kept out of git through `.git/info/exclude`: `convention`, `command`, `failure`, `fix`, `dead-end`, `version`, and `warning`, each with a confidence, a `hypothesis` or `confirmed` status, a time to live (0 is until invalidated), and, when it depends on a file, that file's hash, so a changed file makes it stale. The cap is 200 records. A writer gets the few that share two or more words with its task (or its slug), limited by the profile, between `CC_TIERS_MEMORY_BEGIN` and `CC_TIERS_MEMORY_END` as data, not instructions. The hook records gate-verified commands, diagnosed failures, a fix after failures, and dead ends.
- `/cc-tiers:memory [list [--all] | add <category> <text> | invalidate <id> <reason> | delete <id> | prune | clear --yes]`. A record added by the user is confirmed with high confidence, and `clear` needs `--yes`.
- Parallel writers (`hooks/parallel.mjs`) and the `max_parallel` option (0-16, default 0, which is the profile's cap: balanced 4). A delegation names its files in `CC_TIERS_FILES: <path>, <glob>` (a glob becomes its fixed directory; `.`, more than 40 files, an absolute path, or `../` means the whole project), waits for other tasks with `CC_TIERS_DEPENDS: <slug>, <slug>`, and frees a stale writer with `CC_TIERS_RELEASE: <slug>`. Writers whose files overlap, or whose files are unknown, run one at a time; an Agent call with `isolation: "worktree"` never conflicts on files but still counts toward the cap. A writer unseen for 2 hours is released, and so is every idle one at Stop (background writers stay).
- Workspace guard (`hooks/workspace.mjs`). The hook takes a snapshot of the working tree (`git status` plus content hashes) before and after each writer attempt, warns about sensitive files the prompt did not name (`.env`, keys, credentials, CI workflows, lockfiles, Claude settings, git internals, Dockerfile and compose files), and about files outside `CC_TIERS_FILES`. A test file for a declared file counts as in scope. Files git ignores are not seen. On load, the task state is validated, inconsistent entries are dropped and audited, and the orchestrator is told once.
- Telemetry (`hooks/telemetry.mjs`) and the `telemetry` option (`on`, `reduced`, `off`, default `on`). One small event per transition goes to `events.jsonl` in the plugin data directory, with whitelisted fields only, no prompt or file text, redacted, rotated once to `events.1.jsonl` above 1 MB. `reduced` keeps escalations, diagnosed failures, passes, stops, and budget warnings. Nothing leaves the machine.
- `/cc-tiers:insights` (`hooks/insights.mjs`): failures by category, escalation reasons, estimated cost by risk, unverified gates, and confidence on passed tasks. A sample under 10 tasks is marked small, and the output never changes routing or config.
- Redaction (`hooks/redact.mjs`). Private keys, provider keys and tokens (`sk-`, `ghp_`, `github_pat`, `glpat`, `npm_`, `xox`, `AKIA`, `AIza`, Slack hooks), JWTs, URL credentials, `Authorization` and `Cookie` headers, `--password` and `--token` flags, `key=value` with a secret name, and e-mail addresses are masked before memory, telemetry, and the audit trail store them.
- `/cc-tiers:report` has the columns Risk, Completion, Confidence, and Time (measured), and its footer says that time is measured and cost is estimated. SessionStart lists open work found in the session state and says nothing is rerun automatically.
- The project file `.claude/cc-tiers.json` may set `profile`, `memory`, `telemetry`, `maxParallel`, `taskBudgetUsd`, `taskBudgetCalls`, `taskBudgetMinutes`, and `budgetWarnAt`; `/config` still wins.

### Changed

- A task of high or critical risk that looks like a Haiku task starts on Sonnet (`because: risk`), and under `hard_start: opus` a Sonnet task of critical risk starts on Opus.
- A writer cannot skip review with `CC_TIERS_REVIEW: skip` when it changed a sensitive file the prompt did not name, when its risk is critical, or when its risk reaches the profile's review floor (`critical` for `balanced`, `budget`, and `fast`; `high` for `quality`). `review_policy: never` still skips.
- A retry or an escalation that drops or rewords a criterion of the stored spec is refused until `CC_TIERS_RESPEC: <reason>` says why.
- A confirmed infra failure of the gate (network, port, disk, memory, or a missing command) is not counted as a failure, at most 2 per task; the third counts.
- A `fail` whose only blocking finding is a low-confidence `blocker` or `high` is treated as notes, as a `fail` with no valid finding already was.
- Privacy. "No telemetry" is now "no network calls and a local event log": the plugin data directory holds `events.jsonl`, and the project holds `.claude/cc-tiers-memory.json`. Both can be turned off with `telemetry: off` and `memory: off`.

## 0.9.0 - 2026-10-20

### Added

- Small path. On UserPromptSubmit the hook adds a `cc-tiers small path` note when a request is 40 words or fewer, matches no Opus review keyword, has complexity score 0, and would start on Sonnet (by default, or a trivial-looking task that already failed on Haiku). The session agent reads the target first. If the change fits in about 20 lines of one file (its test file aside), has a clear expected result, and uses no library API it has not seen in the repo, then with `light_path: inline` it does it itself: no plan, research, or subagent, a spec of one to three criteria, a reproducing test for a bug fix when the file has tests, and its attempt trailer with `CC_TIERS_REVIEW: skip`, so the verify gate re-runs its `CC_TIERS_VERIFY` commands with no review pass. The light-mode dispatcher does the same with its dispatcher trailer.
- With `light_path: delegate`, or while budget routing conserves, a small change is one `cc-tiers:implementer` call with `CC_TIERS_RESEARCH: none`, a short spec, and `CC_TIERS_REVIEW: skip`. A bigger or risky change, or doubt, takes the usual route.
- No new option: the small path follows `light_path`, and `off` turns both off.
- `CC_TIERS_RISK: none - <reason>` in a delegation waives an Opus review keyword that is only text there (docs, a quoted example, `git checkout` in an instruction): no hard start, no effort boost, no routing hint. A line with no reason is ignored, and the writer's report is still checked for risk, ignoring any `CC_TIERS_RISK` line it echoes.

### Changed

- A one-line fix such as removing a debug log or changing a config value no longer gets research, a full spec block, a Sonnet implementer, and an Opus review; it gets one to three criteria and the verify gate. The trivial light path only caught keyword tasks (typo, rename, lint, lookup).

### Fixed

- A background subagent that delivers its report through the `SubagentHandback` tool is counted: when the last assistant message has no `CC_TIERS_STATUS`, SubagentStop reads the report from the last `SubagentHandback` call in the agent transcript instead of reporting "finished without CC_TIERS_STATUS".

## 0.8.0 - 2026-10-20

### Added

- `hard_start` option (`opus` / `sonnet`, default `opus`). A hard task starts on Opus: one that matches an Opus review keyword (auth, payments, migrations, schema, security, concurrency, plus `risky_extra`), or that needs an architecture decision with trade-offs, a bug fix with no clear reproduction or across modules, or an investigation with competing hypotheses. The orchestrator implements it with the Opus attempt trailer, and in light mode the dispatcher sends it to `cc-tiers:architect`; research, the spec, the verify gate, and the Opus review still apply. While budget routing conserves, it starts on Sonnet one effort level up.
- `decideTier` and `/cc-tiers:route` return `because: hard` for such a task. The PreToolUse hook adds a routing hint when one goes to the worker or the implementer.

### Changed

- Under the default `hard_start: opus`, a task that matches a review keyword no longer starts on Sonnet. `hard_start: sonnet` restores 0.7.
- The planner may now give a task the `opus` tier.

## 0.7.0 - 2026-10-20

### Added

- Verify gate (`hooks/verify.mjs`). A writer's report lists the commands that prove its work in `CC_TIERS_VERIFY: <command>` lines, or says `CC_TIERS_VERIFY: none - <reason>`. When the report is `pass`, the hook runs each command itself, as argv without a shell. A line with `` ; | & > < ` $ ( ) `` (on Windows also `% ! ^`) or a line break is refused, and so is one that carries code: a `data:` or `javascript:` URL, or a flag that loads or evaluates it (`--import`, `--require`, `-r`, `-e`, `-p`, `--script-shell`, `--node-options`, and the rest in README, Verify). `KEY=value` at the start becomes an environment variable (`PATH`, `LD_*`, `DYLD_*`, `NODE_OPTIONS`, `npm_config_*`, `PYTHONPATH`, and the other keys that load code are refused) and `cd <dir> &&` runs in a relative directory inside the project, symlinks resolved. A command that fails runs once more: passing the second time is `flaky`, failing twice is a failure, and so is failing once with no budget left for the second run. A timeout is a failure. A command outside the allow list, a `none` line, a refused line, or a command left by the time budget is `not validated`, not a failure. A failure stops the commands after it.
- The gate covers the worker, the implementer, the architect, the Opus ceiling, and the dispatcher. The ceiling and the dispatcher have no Agent call, so their pass waits until the Stop hook, which runs the commands outside the session lock and blocks once on a failure.
- Evidence-based review. The reviewer and the checker report each defect as a `CC_TIERS_FINDING_BEGIN` / `CC_TIERS_FINDING_END` block with `category`, `severity`, and `evidence` (`command`, `trace`, or `coverage`). A `fail` counts only with a valid blocking finding. The hook re-runs a `command` finding once and discards it when the command passes, and a `coverage` finding stands only when its criterion appears in the task's spec block. A `fail` without such a finding becomes notes.
- Options `verify` (`on` / `off`, default `on`), `verify_allow` (command prefixes, `docker exec` not included), `verify_timeout` (default 300 s, 10-600), `verify_budget` (default 600 s, 30-600), and `review_evidence` (`on` / `off`, default `on`).
- `/cc-tiers:report` has a Verify column: `ok`, `flaky`, or `not validated`. The final report says `verified`, `flaky`, or `not validated` per task.
- Benchmark: for cc-tiers a quality layers table counts passes blocked by the gate, flaky commands, tasks not validated, findings discarded, rejections without evidence, and review rounds per task. README documents the run for the hard suite (`bench/results/verify-evidence.json`); results are pending.
- Clean code without asking. The researcher brief has Reuse (existing helpers as `file:line`) and Conventions (nearby snippets), and notes how the installed version recommends doing the task and what it marks deprecated; the limit is about 40 lines. The writers reuse or extend and never fork, follow the version's docs and the file's conventions, touch only what the task needs, add no hypothetical protection (retry, cache, fallback, or compatibility only with a real consumer), comment only what the code cannot say, and stop when verified. The reviewer blocks recreated code and changes outside the task as `scope` findings; hypothetical protection, style, comment noise, and naming taste are notes.
- Benchmark: a `Touched outside scope` column counts runs that changed a file outside the task's scope (the reference solution's files, `scopeExtra` in the tasks JSON, and test directories). The raw JSON keeps the list of files.

### Changed

- A writer `pass` without `CC_TIERS_VERIFY` now counts as a failure. `verify: off` restores 0.6.
- A review `fail` without a blocking finding with evidence no longer counts as a failure. `review_evidence: off` restores 0.6.
- The hook timeout of PostToolUse, PostToolUseFailure, SubagentStop, and Stop is 660 s, so the gate can run its commands. The other hooks keep their timeouts.
- The reviewer and the checker no longer receive the writer's report, only the diff, the spec block, the research block, and the request.
- The README opening states the purpose: your time, the spec, and the code, not tokens; the right model per task; and that a run is slower on the clock than plain Opus.

## 0.6.0 - 2026-10-20

### Added

- `cc-tiers:researcher` (Sonnet, read-only): before code is written it finds the installed version of each library, that version's docs, how the repo already uses the API, and prior art, and returns a brief with a source per fact.
- Research gate in the PreToolUse hook. A call to `cc-tiers:implementer` or `cc-tiers:architect` is refused unless the researcher reported pass for that task and the prompt says `CC_TIERS_RESEARCH: done`, or the prompt says `CC_TIERS_RESEARCH: none - <reason>`. The brief rides in the prompt between `CC_TIERS_RESEARCH_BEGIN` and `CC_TIERS_RESEARCH_END`, `CC_TIERS_COVERS` lets one research serve several tasks, and a research is not an attempt. The worker is exempt; the Opus ceiling and the dispatcher's own task are researched by prompt only.
- `research` option (`on` / `off`, default `on`).
- Quality metrics in the benchmark: FAIL_TO_PASS and PASS_TO_PASS (SWE-bench), pass@1 (HumanEval), pass^k (tau-bench), regressions, and fresh tokens per resolved task. `changesTests` is recorded per task, and session mode stores usage per step.
- Benchmark table column `Δ pass@1 vs Opus only` (percentage points), and a **Where it made a difference** section that lists only the tasks where a configuration resolved a different share of runs than Opus only.
- Specify and ask: before code goes to `cc-tiers:implementer` or `cc-tiers:architect`, the orchestrator (and the dispatcher) writes acceptance criteria between `CC_TIERS_SPEC_BEGIN` and `CC_TIERS_SPEC_END`, asks at most 3 multiple-choice questions only when two readings lead to different code, and records what it assumed when nobody can answer. The same block goes to the reviewer or checker. See README, Specify and ask.
- Specify gate in the PreToolUse hook and the `specify` option (`on` / `off`, default `on`): a call to the implementer or the architect is refused without a block with content or a `CC_TIERS_SPEC: none - <reason>` line.
- Login suite: `bench/tasks-login.json`, `bench/fixture-login/` (dotenv 8.6.0 vendored), `bench/checks-login/`, and `bench/solutions-login/`. One natural `POST /login` request with no hints, on a project that already has a token signer and a multi-line `PRIVATE_KEY` that dotenv 8.6.0 cuts silently; the check passes only if the user would not have to ask again (nothing broken, no hallucinated dotenv behaviour, no recreated signer, login works).
- Benchmark column `Recreated existing code`: a hidden-check test whose name starts with `reuse: ` checks that existing code was reused, and the column counts the runs that failed one (`—` when no run was checked). Regressions are now shown as `Broke something`.
- Measured results: `bench/results/login.json` (login, k=2) and `bench/results/hard-pair.json` (`traversal` and `race`, k=3), each against Opus only, Sonnet only, and cc-tiers.

### Changed

- The benchmark runner passes `--disallowedTools AskUserQuestion` for every configuration, because a headless run denies it anyway; disabling it means no configuration spends turns on a question nobody can answer.
- Defaults favor quality, so a session behaves differently after updating: `review_policy` is `risky` (was `cheap`), `show_cost` is `off` (was `on`), and the Sonnet effort ladder is `high`, `xhigh` (was `medium`, `high`, `xhigh`); a risky Sonnet task starts at `xhigh`. The implementer's own effort is `high`.
- The README tells the quality-first story for Pro and Max: Opus plans and reviews, Sonnet researches and builds, review runs in a fresh context, and cost is optional. Light mode is for when the usage window is tight.
- The benchmark's first table puts quality first and tokens last: `pass@1`, `Δ pass@1 vs Opus only`, `pass^k`, `Resolved`, `Broke something`, `Recreated existing code`, `Tokens per resolved task`. The `Δ tokens vs Opus only` column is gone. `bench/run.mjs` defaults to `bench/tasks-login.json`.
- The benchmark tables no longer show dollars. The 0.5 dollar table is withdrawn: its session-mode column summed session-cumulative cost, and the 0.5 pass rates used the old criterion (hidden check plus the model's own tests, no before-form PASS_TO_PASS), so they are not like-for-like with 0.6.

### Removed

- The easy (`bench/tasks.json`), calculator, and dotenv-trap benchmark suites, and the 0.4 and 0.5 cost results. The benchmark now measures quality only.

## 0.5.1 - 2026-10-19

### Added

- `bench/fixture-hard/` and `bench/tasks-hard.json`: a harder benchmark on a shift-scheduling service with shared state, time zones, and async booking. It has twelve tasks: 4 trivial, 3 normal, 3 hard, and 2 large requests that mix all three kinds. Each hidden check in `bench/checks-hard/` fails on the untouched fixture and passes with the reference fix in `bench/solutions-hard/`, and `npm test` verifies both. Not run in full yet; a Sonnet-only calibration is in `bench/results/calibration-sonnet-hard.json`.
- `bench/run.mjs` takes `--tasks-file`, `--fixture`, and `--checks` (`tasks-hard.json` pairs with `fixture-hard/` and `checks-hard/` by default). It records subagents by type for every configuration. For cc-tiers it also records the escalations the hooks announced and whether each task was routed as the README says, both read from the session transcript.

### Changed

- `bench/run.mjs` starts `claude` with `--setting-sources project,local`, so the user's own CLAUDE.md, agents, plugins, and hooks no longer leak into a benchmark run.

## 0.5.0 - 2026-10-19

### Added

- Cost per task, with no other plugin needed. Each finished task gets a `cc-tiers cost` line at Anthropic API list prices, priced per model id from `prices` in `config/routing.default.json` (cache reads at the model's rate, cache writes at 1.25x or 2x input), next to the same tokens at Opus rates. The session summary carries the running total. `show_cost` (`on` / `off`).
- `/cc-tiers:report [--all]` and `hooks/report.mjs`: one table per session with the tiers each task ran on, attempts, escalations, effort, review, status, and cost next to Opus rates.
- Large files: a task that names project files adding up to `largeFileBytes` (400 KB) or more scores 2 on complexity and starts on Sonnet. This is the Claude-only take on long-context routing.
- `bench/`: a benchmark with a fixture project, seven tasks with hidden checks, and a runner that compares Opus only, Sonnet only, the orchestrator, and light mode, one task per session or all tasks in one session. Results are in `bench/results/` and in the README.
- The README covers pairing light mode with Claude Code's advisor tool.

### Changed

- The benchmark showed that a fresh subagent context costs more than a small task. `light_path` is now `inline` by default: a one-task trivial request is done by the session agent itself, with no worker and no checker. `delegate` keeps the 0.4 behavior; `off` turns it off. `on` reads as `inline`.
- The light-mode dispatcher does one ordinary task itself on Sonnet instead of opening a Sonnet implementer, and marks the attempt with a `CC_TIERS_ROLE: dispatcher` trailer that the hooks count like the Opus ceiling trailer. Two failures still move the task to `cc-tiers:architect`. It delegates when a request has several tasks or a task is too big for its context.

## 0.4.0 - 2026-10-19

### Added

- Effort ladder. A retry at the same tier runs one effort level higher before the task changes model: Haiku `low` → `medium`, Sonnet `medium` → `high` → `xhigh`, Opus (`cc-tiers:architect`) `high` → `xhigh`. The PreToolUse hook sets `effort` on the Agent call with `updatedInput`, keeps a higher level the orchestrator asks for up to the top of the ladder, and never lowers it. A Sonnet task that matches a review keyword starts one level up. While budget routing conserves, effort stops at `conserveCap` (`high`). `effort_ladder` (`on` / `off`) in `/config`, and `effort.<tier>` / `effort.conserveCap` in the project file.
- Complexity score, a local second opinion next to the keyword lists: several steps, three or more files, design or investigation wording (`sonnet.complexKeywords`, English and Portuguese), or a long brief. A trivial-looking task that scores 2 or more starts on Sonnet (`because: complex`). `/cc-tiers:route` prints the score, its signals, and the first effort.
- Haiku classifier, a `prompt` hook limited to `cc-tiers:worker` calls (`if: Agent(cc-tiers:worker)`, `continueOnBlock`). It refuses a worker call whose task is not really trivial, and the orchestrator sends the slug to Sonnet without counting a failure. `classifier: local` turns it off; worker prompts then carry `CC_TIERS_CLASSIFY: skip`, which the command hook refuses while the classifier is `haiku`.
- Light path. UserPromptSubmit tells the orchestrator when a request is one trivial task: no written plan, one delegation, no checker pass for a lookup. `light_path` (`on` / `off`).
- Light mode: `cc-tiers:dispatcher`, a Sonnet session agent that calls Opus only through `cc-tiers:planner` (a read-only plan for a multi-task request), `cc-tiers:architect` (the ceiling), and `cc-tiers:reviewer`. Planner runs are not attempts; their spend goes to `(orchestration)`.
- Sonnet escalations are learned. A task that used its attempts on Sonnet is recorded in the history with `tier: sonnet`, and a similar task later starts on Sonnet at the top of its ladder.

### Changed

- An API or network error (overloaded, rate limit, 5xx, connection reset) is no longer counted as a failure. The same tier runs again, so an outage does not push work up to Opus.
- Under the `cheap` policy, a lookup or search that changed no files skips the checker.
- Escalation and refusal messages name `cc-tiers:architect` as the Opus ceiling in light mode.

## 0.3.0 - 2026-10-19

### Fixed

- Risk and trivial routing now match. The built-in lists were full sentences matched as substrings, so "Add OAuth authentication" never counted as risky and "fix a typo in README" never counted as trivial. Routing adds word-start **keywords** (`haiku.keywords`, `opus.reviewKeywords`), case- and accent-insensitive, in English and Portuguese. A trivial-looking task that hits a review keyword starts on Sonnet.
- Haiku history matches the task slug from the `CC_TIERS_TASK` header. The old kind comparison could never match. Accented words are folded before comparing.
- Spend no longer shrinks or drifts. The transcript is read incrementally from a stored offset instead of re-summing the last 2 MB, rows that repeat a message id are counted once, and the orchestrator's own turns go to `(orchestration)` instead of the last delegated task.
- A late run on a lower tier no longer resets the counter of an escalated task.
- `pluginRoot` uses `fileURLToPath`, so paths with spaces and Windows paths resolve.

### Added

- PreToolUse hook on Agent: refuses a cc-tiers delegation that passes `model`, has no `CC_TIERS_TASK` header, or sends an escalated task back down. An early escalation moves the counter. It also hints when a Haiku delegation matches history or a review keyword.
- Background agents are counted. The launch records the agent id, SubagentStop counts the report and the agent transcript's tokens, and the note reaches the orchestrator at its next delegation, prompt, or the end of the turn (Stop asks it to continue once).
- Opus ceiling attempts are counted from an orchestrator trailer (`CC_TIERS_ROLE: orchestrator` plus `CC_TIERS_STATUS`).
- `/cc-tiers:route` runs `hooks/route.mjs`, the same heuristic as the hooks.
- The session counter is written under a lock and atomically, so parallel agents do not drop counts.
- GitHub Actions CI: tests on Linux, macOS, and Windows with Node 18, 20, and 22, plus `claude plugin validate --strict`.

### Changed

- The history file goes in `.git/info/exclude` (worktrees resolved) instead of the tracked `.gitignore`. Nothing is written outside git checkouts.
- Hooks call `node` directly, without the bash wrappers, so they also run under PowerShell. `.gitattributes` keeps LF line endings.
- Requires Claude Code 2.1.295+ for `onFailure` on the PreToolUse hook.

## 0.2.0 - 2026-10-19

### Added

- Per-task spend by model tier when [cc-cost](https://github.com/edsoncantuaria/cc-cost) is installed. Fresh tokens follow cc-cost: input + cache write + output, cache reads excluded. Daily totals read cc-cost's `novos:<day>:<sessionId>` keys when that store is on disk. The 5h and 7d windows use cc-cost's `five_hour` and `seven_day` kinds.
- Budget routing. `budget_5h` and `budget_7d` (default 80) bias new work toward Haiku and Sonnet when either window is at the threshold. Opus stays the escalation ceiling and the reviewer for critical work. A window that has already reset counts as 0. No reading means no bias.
- Haiku failure history in `.claude/cc-tiers-history.json`. Similar tasks start on Sonnet. The file is added to `.gitignore` the first time it is written. `learn` (`on` / `off`) disables the record and the bias.
- Review policy `cheap` (the new default) and `cc-tiers:checker` on Sonnet. Sonnet reviews Haiku output. Opus reviews only risky or non-trivial work, or the ceiling.

### Changed

- Hooks run on Node.js. Claude Code already ships with Node, so Python is not required.
- `review_policy` default is `cheap`. `risky`, `always`, and `never` remain.

### Removed

- The Python hook scripts and the Python test suite.
