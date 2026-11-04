---
title: /clear and /exit checkpoint fails with no explanation when there is nothing to fork
where: plugin/hooks/mods/index.ts
source: Kevin (branch docs/tech-debt-checkpoint-nothing-to-fork, commit 6d8053c, not merged)
date: 2026-10-23
---
# /clear and /exit checkpoint fails with no explanation when there is nothing to fork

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

## Seen again on /exit, 2026-11-03

From Kevin's bug report of 2026-11-03 (an untracked `BUG-exit-checkpoint-nothing-to-fork.md` in the checkout),
plugin 3.2.0 on Windows 11: in a long Claude Code background job (several hours, hundreds of tool calls, earlier
context auto-summarized), which had entered a git worktree midway, spawned subagents (not the `fork` type), and whose
vector-memory MCP server had failed to connect at start and reconnected later, `/exit` → save failed with "nothing
to fork"; declining to exit without saving gave `vector-memory: /exit cancelled.` Saving by hand (`store_memories`,
`set_waypoint`) from the main conversation worked. None of those conditions is confirmed as the cause.

Expected: a save that can't be drafted still leaves an easy way out, and the unanswered `reason` reaches the person,
not only `$.ui.log`. The report's starting points: find when `$.model.fork` returns "nothing to fork"; surface the
reason; fall back (draft from the current turn, offer memories only, or ask the main agent to call `set_waypoint`);
add a test in `plugin/hooks/mods/session-exit.test.ts` where `model.fork` returns not answered, covering the
follow-up question and the cancel path.

## Why it waits

Recorded, not yet investigated.
