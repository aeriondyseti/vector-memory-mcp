# Debt

Problems in what exists, each naming the code it concerns and what would make it worth fixing. An item leaves when
it is fixed or dropped.

## built-in-memory-parity

**Vector memory isn't at parity with Claude Code's built-in memory**

Kevin's request, 2026-12-23: "bring vector-memory-mcp up to parity with claude code's built-in memory system, including
what it shows the model and how the model accesses them." He may later turn file memories off, and would rather have
too many memory searches than too few.

The gaps, from Claude Code's memory docs and this repo's code on 2026-12-23:

- **Shown at session start.** Built-in: `MEMORY.md`, an index with one line per memory, up to 200 lines or 25 KB.
  Vector memory: the latest waypoint with the memories it names; no index of the rest. The old roadmap meant the
  session-start hook to show the pinned-memory menu; the `get_session_context` tool was built for that, but no hook
  calls it (nor `proactive_context`, meant for a prompt hook too).
- **Finding a memory.** Built-in: the model sees its title in the index. Vector memory: the model has to think of
  searching.
- **Reading a memory.** Built-in: file tools the model always has. Vector memory: an MCP tool, which can be deferred,
  so the model has to load its schema before the first call (seen in one session).
- **Saving.** Built-in: a file and an index line. Vector memory: `store_memories`.
- **Looking at them by hand.** Built-in: `/memory` or any editor. Vector memory: the MCP tools and the HTTP API; other
  ways weren't checked.
- **Both on at once.** `SERVER_INSTRUCTIONS` tells the model not to use file-based notes, and Claude Code's own prompt
  tells it to. File-memory sync copies the memories but leaves that conflict.

Not established: what each system shows after a resume, after a compaction or in a subagent, and what each costs in
tokens.

An agent's suggestions, not requirements: compare real sessions first (each system alone, then both), and split the
rest from what that finds, because the whole is too big for one piece. Possible targets: at session start the model
sees which memories the project has, within a size limit and without a tool call; it can read and save without first
looking for a tool; with the built-in memory off, a new session answers a fixed set of memory-dependent questions as
well as with it on. The ideas `import-file-memories-on-first-run` and `keyword-triggers` may belong with this.

**Why it waits.** Recorded, not started.

Concerns `server/transports/mcp/server.ts`, `server/transports/mcp/tools.ts`, `plugin/hooks/scripts/session-start.ts`,
`plugin/hooks/scripts/session-clear.ts` and `plugin/hooks/mods/`. Source: Kevin, 2026-12-23. Worth fixing when: before
Kevin turns the built-in memory off (suggested).

## checkpoint-fails-with-nothing-to-fork

**/clear and /exit checkpoint fails with no explanation when there is nothing to fork**

`saveCheckpoint()` in `plugin/hooks/mods/index.ts` drafts the memories and waypoint with `$.model.fork`, which
resolves `{ isAnswered: false, reason: "nothing-to-fork" }` until a turn has run to its end in the current process.
That is the case after a session reload or relocation, after `/clear`, after a resume that starts the conversation
afresh, and when the last turn was interrupted. The hook only logs `checkpoint not drafted (nothing-to-fork)` and
asks "The memories could not be saved. Run /clear anyway?", which reads as a broken memory server even though the
server is healthy and direct `store_memories` calls succeed. Declining gives `/clear cancelled.`, and every retry
fails the same way until a full turn completes. The existing `$.session.turns() === 0` guard does not catch this,
because `turns()` counts prompts in the transcript, not whether a fork snapshot exists. Seen 2026-10-23 on Claude
Code 2.1.309 in a background session reloaded overnight: three consecutive `/clear` attempts (one after `/mcp`, one
after an interrupted turn) all failed this way.

**Seen again on /exit, 2026-11-03.** Kevin's bug report, with plugin 3.2.0 (installed from `aeriondyseti-plugins`) in
Claude Code on Windows 11:

1. Kevin ran `/exit` in a long session.
2. The exit hook asked whether to save a waypoint, and Kevin chose to save.
3. The save failed with a "nothing to fork" error. Kevin saw the text in the UI; the exact message wasn't captured.
4. The hook asked whether to exit without saving, Kevin declined, and the result was `vector-memory: /exit cancelled.`

So the session couldn't save a checkpoint on exit at all. Calling `store_memories` and `set_waypoint` by hand from the
main conversation worked, so the MCP server itself was fine.

Where it fails, as a pointer and not a diagnosis, in `plugin/hooks/mods/index.ts`:

- `checkpointBeforeExit` calls `saveCheckpoint`, which calls `$.model.fork({ prompt })`.
- The reply came back with `isAnswered` false, so the hook logged `checkpoint not drafted (<reason>)` and returned
  `saved: false`. The reason was presumably "nothing to fork".
- In an interactive session, `saved: false` makes `proceedWithoutSaving` ask the person. Declining returns
  `/exit cancelled.`

The session's conditions, for reproducing it. Any of them could matter; none is confirmed as the cause:

- It ran as a Claude Code background job (`CLAUDE_JOB_DIR` set). It was several hours and hundreds of tool calls long,
  and the harness had summarized earlier context automatically.
- Midway it entered a git worktree with `EnterWorktree`, so its working directory changed from a folder that isn't a
  git repo to a worktree inside another repo's `.claude/worktrees/`.
- It ran background shell tasks and spawned subagents with the Agent tool, including one on the `fable` model and a
  web-fetch one. It didn't use the `fork` subagent type.
- The vector-memory MCP server had failed to connect at session start ("Connection closed") and reconnected later.
- `/exit` was the next command after an ordinary assistant turn.

Expected:

- Choosing to save on `/exit` drafts and stores the waypoint and memories.
- If drafting can't happen, the person can still exit easily. A failed checkpoint shouldn't leave "cancelled" as the
  only path except saying yes to exiting without saving.

The report's starting points:

1. Find out when `$.model.fork` returns "nothing to fork" or another unanswered reply. Check the mod API's contract for
   `model.fork`, and how it behaves in background jobs, after context is summarized, after a worktree switch, and right
   after a slash command.
2. Make sure the unanswered `reason` reaches the person, not only `$.ui.log`, so that failures can be diagnosed.
3. Consider a fallback for when forking isn't possible: draft the checkpoint from the current turn's context, offer to
   save memories only, or ask the main agent to call `set_waypoint` directly.
4. Add a test in `plugin/hooks/mods/session-exit.test.ts` where `model.fork` returns not answered, covering the
   follow-up question and the cancel path.

**Why it waits.** Recorded, not yet investigated.

Concerns `plugin/hooks/mods/index.ts`. Source: Kevin (branch docs/tech-debt-checkpoint-nothing-to-fork, commit
6d8053c, not merged), 2026-10-23, and Kevin's bug report, 2026-11-03. Worth fixing when: TODO.

## hook-indexing-path-on-windows

**The plugin's hooks index no conversations on Windows**

`projectSessionLogPath()` in `plugin/hooks/scripts/hooks-lib.ts` builds Claude Code's log folder name by replacing `/`
in the working directory with `-`. A Windows path has `\` and a drive colon, so the hook posts a folder that doesn't
exist. The server finds no files there and reports no error, so nothing shows. Found by reading the code.

**Why it waits.** Found by the review of a docs-only change.

Concerns `plugin/hooks/scripts/hooks-lib.ts`. Source: layout review 2026-12-23. Worth fixing when: now that the
session-start hook runs in a new session (suggested).

## knn-vector-cache

**In-memory vector cache for brute-force KNN**

`knnSearchWithStats()` in `sqlite-utils.ts` does a full `SELECT id, vector FROM table` on every unscoped search, once
for memories and once for conversation history when it is on (a project-scoped search reads only the project's rows;
`exact` mode skips the memories scan, not the history one). For a personal memory system (<10K records, ~15MB) this is
acceptable, but a write-through `Map<string, Float32Array>` cache invalidated on insert/update/delete would eliminate
repeated I/O and allocation. Becomes more important as memory count grows.

**Why it waits.** At personal scale the full scan is acceptable.

Concerns `server/core/sqlite-utils.ts`. Source: Kevin, 2026-03-23. Worth fixing when: the memory count grows (the item
says it "becomes more important as memory count grows").

## lineage-inference-not-built

**Lineage inference was never built, so no inferred edge exists to confirm or reject**

Part of the knowledge graph's original design (2026-03-03) that was not built, although the old roadmap marked the
feature done: "when a `decision` or `error` memory is stored, ANN search finds semantically similar recent memories
and creates candidate `inferred` edges above a configurable threshold." The pieces around it exist (the `inferred`
provenance, `lineage_confirm`, `lineage_reject`, `lineage_stats`), but `server/core/graph.service.ts` creates only
`explicit` edges, so `lineage_confirm` has no use yet. Neither tool checks an edge's provenance or category:
`lineage_reject` deletes any edge, as `unlink_entities` does.

**Why it waits.** Found by the docs migration. Either build the inference, or drop the two tools (a MAJOR change to
the MCP surface); `unlink_entities` still deletes a wrong link. All three need an edge id, which no tool prints today
(`formatEdge` in `server/transports/mcp/handlers.ts` leaves it out).

Concerns `server/core/graph.service.ts`. Source: docs migration 2026-11-03. Worth fixing when: TODO.

## manual-checks-predate-global-store

**The manual checks were written for 2.0**

`docs/manual-checks.md` (formerly MANUAL_SMOKE_TEST.md in docs/, moved unedited) is the 2.0 checklist. Parts
no longer match the product: it assumes a repo-local `.vector-memory/` database (3.0 moved everything to one global
store), tests the plugin as the old `cc-plugins` plugin rather than `plugin/` from the `aeriondyseti-plugins`
marketplace, has a 1.x LanceDB
migration section written for the 2.0 upgrade, and doesn't cover the 3.x plugin's automatic
checkpoints (compaction, `/clear`, `/exit`) or file-memory sync, which `claude plugin test plugin` covers only with
fakes.

**Why it waits.** Rewriting it needs a pass through the real product; nothing runs it automatically.

Concerns `docs/manual-checks.md`. Source: docs migration 2026-11-03. Worth fixing when: TODO.

## migration-service-unused

**server/core/migration.service.ts is imported by nothing**

The old CLAUDE.md listed `migration.service.ts` as "Cross-format database migration", but no file in `server/`,
`scripts/` or `tests/` imports `MigrationService`. Repo-local imports go through `consolidation.service.ts`, and a
legacy LanceDB directory is moved aside by `relocateLegacyLanceDir` in `server/core/connection.ts`. It still ships in
the npm package (`files` includes `server/`).

**Why it waits.** Deleting code is outside the docs migration; check nothing outside the repo imports it from the
package first.

Concerns `server/core/migration.service.ts`. Source: docs migration review 2026-11-03. Review confidence: 45. Worth
fixing when: TODO.

## minimal-vs-integrated-server-modes

**Separate "minimal" and "integrated" server modes**

Currently the server is a single configuration that exposes everything — pure MCP tools, HTTP/SSE transport,
conversation history indexing, waypoints, and hooks designed for the Claude Code plugin (`cc-plugins`). A "minimal"
mode would be a pure MCP server that any client uses as it pleases (just memory CRUD + search), while "integrated"
mode enables the full stack (HTTP server, conversation indexing, waypoint system, plugin hook support). This would
simplify the setup for users who just want semantic memory without the Claude Code integration surface, and make the
codebase boundary between core memory and integration features more explicit.

Part of the split exists since that was written: HTTP is off without `--plugin` (the config also has a transport mode,
but no flag sets it), and history indexing is off without `--enable-history`. The tool list is still one set, with
waypoints and history always in it.

(`cc-plugins` was the plugin's earlier home; the plugin now lives in `plugin/` and is listed in the
`aeriondyseti-plugins` marketplace.)

**Why it waits.** Not stated in the old roadmap.

Concerns `server/index.ts`. Source: Kevin, 2026-03-19. Worth fixing when: TODO.

## per-project-waypoints-still-experimental

**Per-project waypoints are still labelled experimental**

Since 2.2.0 the old roadmap listed this under "Experimental": "`set_waypoint` and `get_waypoint` now use
deterministic per-project IDs (SHA-256 of project name). Each project gets its own waypoint slot instead of sharing
a single global slot (`UUID_ZERO`). The legacy no-project path still reads/writes `UUID_ZERO` for backwards
compatibility. This feature is experimental and may be removed or redesigned."

Since 3.0.0 every project shares one global store, and the repo's rules say waypoints are keyed per project (`wp:` and
the first 32 hex characters of the SHA-256 of `waypoint:` plus the lowercased normalized path) with deliberately no
global `UUID_ZERO` copy, because a shared slot would be last-writer-wins across projects. The plugin's waypoint
loading and its automatic checkpoints use waypoints, which in the shared store are kept apart only by these
per-project keys. So the label and the code disagree: Kevin needs to say whether per-project waypoints are kept (then
a decision record states it, and the label goes) or still open to removal.

The no-project path still uses `UUID_ZERO`, and `getWaypoint` still falls back to a pre-migration `UUID_ZERO` copy
when its project matches.

**Why it waits.** It needs Kevin's keep-or-remove call; an agent can't make it.

Concerns `server/core/memory.service.ts`. Source: docs migration 2026-11-03 (the old roadmap's "Experimental"
section). Worth fixing when: TODO.

## readme-migrate-subcommand-gone

**README's 1.x migration section names a subcommand that no longer exists**

README's "Migrating from 1.x (LanceDB)" tells users to run `vector-memory-mcp migrate`, but `server/index.ts` has no
`migrate` subcommand any more (only `warmup` and `consolidate`). Today a legacy LanceDB directory at the database
path is moved aside on startup (`relocateLegacyLanceDir` in `server/core/connection.ts`) and a fresh SQLite database
is created; repo-local LanceDB stores are imported by `consolidate`, which shells out to `scripts/lancedb-extract.ts`.

**Why it waits.** Found by the docs migration, which doesn't change product docs beyond moved paths.

Concerns `README.md`. Source: docs migration 2026-11-03. Worth fixing when: TODO.

## remove-own-marketplace-leftovers

**Remove the leftover own-marketplace code** (Kevin, 2026-11-03): the plugin is listed only in the
`aeriondyseti-plugins` marketplace now (this repo's own was retired in 3.1.0), so nothing here should still serve or
describe a marketplace of its own. Candidates: the root `.claude-plugin/schemas/plugin.schema.json` (check whether
`plugin/.claude-plugin/plugin.json` still points at it), the README's "Installed from the old `vector-memory-mcp`
marketplace?" switch note, and the marketplace wording in `scripts/sync-version.ts` and CLAUDE.md's "Plugin &
Marketplace". Keep the release steps that pin the entry in `aeriondyseti-plugins`. Parked here until the repo moves
to the new docs workflow.

Since the docs migration, CLAUDE.md's "Plugin & Marketplace" section lives in `AGENTS.md` (the plugin and
marketplace rules and the folder tree).

**Why it waits.** It was parked until the docs migration, which is now done; nothing else holds it back.

Concerns `.claude-plugin/schemas/plugin.schema.json`. Source: Kevin, 2026-11-03. Worth fixing when: TODO.

## roadmap-feature-numbers-in-comments

**Code comments cite the old roadmap's feature numbers**

Comments across `server/` and `tests/` cite "Feature N" (for example `server/core/memory.ts`: "pin-protection
per roadmap Feature 9"; `server/core/memory.service.ts` and `server/transports/mcp/handlers.ts` hold most of them;
`tests/phase2.test.ts` and `tests/phase3.test.ts` too). ROADMAP.md, which defined the numbers, left the tree in the
docs migration; `git show e2874fb:ROADMAP.md` still resolves them. Each should say the feature in words.

**Why it waits.** A comment-only sweep across many files; the migration left code untouched rather than edit dozens of
comments overnight.

Concerns `server/core/memory.service.ts`. Source: docs migration review 2026-11-03. Review confidence: 60. Worth
fixing when: TODO.

## stale-lock-hides-new-server

**A leftover lockfile can keep the session-start hook from finding the new server**

At a new session the hook runs while the server is still starting, so it may first read the lock an earlier session of
the project left. `readLockfileAt()` checks only that the lock's process id is alive. If another program has that id
now, or the old server is closing, the hook gets the old address at once, its one `/health` call fails, and it says
"Server unreachable" without trying again. The new server writes its own lock seconds later.

**Why it waits.** Rare: it needs a reused process id or a server that is closing, and it hasn't been seen. The waypoint
can still be loaded by hand. Raised by the review of `session-start-hook-matcher`.

Concerns `resolveServerUrl()` and `indexAndLoadWaypoint()` in `plugin/hooks/scripts/hooks-lib.ts`. Source: review
2026-12-24. Worth fixing when: a new session says "Server unreachable" while its server is running (suggested).

## session-start-waits-for-indexing

**A new session waits for conversation indexing before its first prompt**

Claude Code holds the first prompt until the session-start hook ends. The hook waits for the model to warm up (up to
30 s), then for indexing (up to 30 s) and the waypoint together, although the waypoint doesn't need the indexing. With
no server it waits 6.5 s. At 45 s `withHookTimeout()` prints a timeout message but doesn't stop the work, so work that
ends before Claude Code's 60 s limit prints a second JSON object, and Claude Code can't read the output. On Windows
starts took 1 to 6 s, because the hook indexes nothing there (`hook-indexing-path-on-windows`).

**Why it waits.** No slow start has been seen, and moving the indexing out of the hook is a change of its own. Raised by
the review of `session-start-hook-matcher`.

Concerns `indexAndLoadWaypoint()` and `withHookTimeout()` in `plugin/hooks/scripts/hooks-lib.ts`. Source: review
2026-12-24. Worth fixing when: before `hook-indexing-path-on-windows` is fixed, which would bring the wait to Windows
(suggested).

## background-compaction-waits-for-answer

**An auto-compaction in an unattended background session may wait for an answer**

`checkpointBeforeCompaction` takes any surface as a sign that someone is there. A background session draws a terminal
even with nobody attached: while `session-start-hook-matcher` was being built, a new one stopped at the load question.
The compaction question uses the same sign, so a long background task may stop there. Found by reading the code; not
seen.

**Why it waits.** It was there before the change whose review found it, and needs its own rule. No signal was found that
says whether someone has a background session open: `CLAUDE_CODE_SESSION_ATTENDED` stayed `0` in one that Kevin had open.
Treating every background session as unattended would stop the wait, but then nobody is asked in an open one either.

Concerns `plugin/hooks/mods/index.ts`. Source: review 2026-12-24. Worth fixing when: now, if a background session is
seen waiting there (suggested).

## smoke-test-out-of-date

**`bun run smoke` fails, then hangs**

Run on Windows on 2026-12-23, `scripts/smoke-test.ts` passes its first five sections. Section 6 fails: the server
exits with 143 instead of 0, and its lockfile stays. Section 7 expects the server to refuse a legacy LanceDB
directory, which `relocateLegacyLanceDir` in `server/core/connection.ts` now moves aside. Section 8 runs the `migrate`
subcommand, which is gone, so a normal server starts and the script waits for it. `docs/manual-checks.md` asks for a
passing smoke run first.

**Why it waits.** Found by the review of a docs-only change.

Concerns `scripts/smoke-test.ts`. Source: layout review 2026-12-23. Worth fixing when: TODO.

## stray-root-file

**A stray tracked file named "&1" at the root**

A file named `&1` is tracked at the repository root. It holds the colored output of a `bunx tsc --noEmit` run: a
shell redirection typed as `> &1` instead of `2>&1` wrote it. Nothing reads it.

**Why it waits.** The docs migration changes docs and tooling only; deleting it is a one-line commit for any later
task.

Concerns `&1`. Source: docs migration 2026-11-03. Worth fixing when: TODO.

## system-graph-types-updatable

**System graph types can be changed, although they were designed as read-only**

`server/core/graph.service.ts` refuses to delete a system type, but `updateEntityType` and `updateEdgeType` don't
check for one. Through the tools, a caller can rewrite a system type's description and its source and target type
lists, and an entity type's default properties and importance bonus. The tools can't change an edge type's category.

**Why it waits.** Found by the review of a docs-only change.

Concerns `server/core/graph.service.ts`. Source: layout review 2026-12-23. Worth fixing when: TODO.

## update-entity-replaces-properties

**`update_entity` replaces all properties, although it says it patches them**

The tool's description says "Patch", as its design did, but `server/core/graph.service.ts` writes the properties it is
given as the whole value. Updating `{a: 1, b: 2}` with `{b: 3}` loses `a`.

**Why it waits.** Found by the review of a docs-only change, by reading the code.

Concerns `server/core/graph.service.ts` and `server/transports/mcp/tools.ts`. Source: layout review 2026-12-23. Worth
fixing when: TODO.

## warmup-does-nothing-on-windows

**`bun run warmup` and the postinstall warmup do nothing on Windows**

`scripts/warmup.ts` runs only when `import.meta.url` equals `file://` plus `process.argv[1]`. On Windows the first is
`file:///X:/…` and the second `file://X:\…`, so they never match, and the script exits with 0 and no output (run on
2026-12-23). The models download on first use instead. The server's own `warmup` subcommand isn't affected.

**Why it waits.** Found by the review of a docs-only change. `import.meta.main` is the likely fix.

Concerns `scripts/warmup.ts`. Source: layout review 2026-12-23. Worth fixing when: TODO.
