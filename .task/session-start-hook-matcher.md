---
branch: fix/session-start-hook-matcher
base: 4e28997
owner: claude-code, vm-followup
---
# session-start-hook-matcher

A new Claude Code session gets the project's waypoint, as the README says. This file is deleted before the merge.

## What Kevin asked for

- 2026-12-24: test the session-start hook in a new session and, if the test confirms the cause, change its matcher to
  `startup` on a new branch. No push or pull request without his word.

## Out of scope

- `hook-indexing-path-on-windows`: the hook still indexes no conversations on Windows.

## Choices made here

- `runHook` is awaited at the top level in both hook scripts. Without it the matcher fix has no effect on Bun 1.4.5.
- A new background session loads the waypoint without asking, as `-p` already does. Otherwise the question stops it
  before its task. The sign is `CLAUDE_JOB_DIR`, which Claude Code documents as set in each background session.
  `/clear` still asks there, because a person typed it.

## Done when

- [x] a new session loads the waypoint, seen in a real session
- [x] a new background session does its task without waiting for an answer, seen in a real session
- [ ] review complete; every confirmed finding fixed, or raised as debt with the reason
- [ ] full check green
- [ ] recorded: CHANGELOG lines under Unreleased, debt, design and rules; this file deleted

## Notes

Seen on Windows, Claude Code 2.1.358, 2026-12-24:

- Four probe hooks in a new `-p` session: `startup` and the catch-all ran, `start` didn't. The source was `startup`.
- With the matcher fixed, the script exited with code 0 and no output. `Bun.stdin.text()` or `.json()` pending in a
  promise that nothing awaits at the top level doesn't keep Bun running. Output in 0 of 5 runs on Bun 1.3.10 and 1.4.5
  and 5 of 5 on 1.3.14 (CI's version); 5 of 5 on all three with the await. `session-clear.ts` had the same fault.
- With both fixed, a new `-p` session loaded a saved waypoint and could answer from it.
- A new `--bg` session then stopped at "Load the waypoint…?" and never reached its prompt.
- With the background rule added, the same `--bg` session loaded the waypoint unasked and answered from it.
- Not seen live: the question in a new session someone is attached to. A unit test covers it.
- `tests/plugin-hooks.test.ts` can't catch the stdin fault in CI, because Bun 1.3.14 doesn't have it.
