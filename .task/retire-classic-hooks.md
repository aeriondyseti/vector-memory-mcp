---
branch: feat/retire-classic-hooks
base: bc1d923
owner: claude-code, vm-followup
---
# retire-classic-hooks

The mod in `plugin/hooks/mods/` does what the command scripts in `plugin/hooks/scripts/` did. This file is deleted before
the merge.

## What Kevin asked for

- 2026-12-24: "Get rid of the classic hooks, and migrate the pretty outputs to the new hooks and make sure they are
  accurate."
- 2026-12-24: "let's finish and merge retire-classic-hooks, and skill-tool-names, and then we'll do a release." Said after
  the Done-when lines were put to him; he didn't change them.

## Out of scope

- The server's HTTP routes and lockfiles, which other clients may use.

## Choices made here

- The mod reaches the server through its MCP connection, not HTTP, so no lockfile, port or `VECTOR_MEMORY_URL`.
- The work runs in the background, and the first prompt waits for it only while a waypoint may still come (`-p` waits for
  the server too, because a starting session doesn't know yet what it draws on). A mod can't reach the server while the
  start hook runs, so the waypoint can't be the start hook's own context.
- The waypoint is a row of its own (`$.session.append`), not a prompt's context, so it outlives a dropped prompt and an
  answer that comes after the prompt went on. Measured: Claude Code doesn't take it along to a `/resume` or `/clear`.
- Indexing holds nothing up. In a background session it starts at the first prompt, so the spare sessions of the agents
  view don't index.
- The index folder is the one the session's transcript is in, which is right on Windows too.
- The model isn't warmed up any more: the server loads it when it's first needed.
- `-p` and the SDK get no box.

## Done when

- [x] `plugin/hooks/hooks.json` registers no command hook, and `plugin/hooks/scripts/` is gone
- [x] a new session and `/clear` still load the waypoint and index conversations by the rules in force now, seen live
- [x] the "Vector Memory" box is shown by the mod, and says what happened: a waypoint loaded, declined, not offered or not
  found, conversations indexed, or what failed; seen live
- [x] README, `docs/design.md` and `AGENTS.md` no longer describe the scripts, and say what a Claude Code without mods gets
- [ ] review complete; every confirmed finding fixed, or raised as debt with the reason
- [ ] full check green
- [ ] recorded: CHANGELOG lines under Unreleased, debt, design and rules; this file deleted

## Notes

Measured on Claude Code 2.1.358, 2026-12-24: inside the `classic.SessionStart` hook, `$.mcp.connect` and
`$.session.append` refuse ("no session is bound"). From a retry in the background they work after about 0.3 s (`-p`) and
0.6 s (terminal). A prompt given on the command line arrives after that or waits for it. A row the mod appends is drawn by
its own `ui.render` hook.

Seen live on 2026-12-25, with the test database: a terminal session (load, start fresh, `/clear`, no waypoint, a server
that can't start), Ctrl+Enter and Enter from the agents view, and `-p`. Four conversations of 12 MB together took 1.4 s to
index for the first time, and the waypoint question came before that was done.

`server/utils/formatting.ts` is deleted too: the server's copy of the old box builder, which nothing imported.

Review round 1 (fleet) reviewed 1ca4385: 43 confirmed, 11 nitpicks, 1 refuted. All fixed.
