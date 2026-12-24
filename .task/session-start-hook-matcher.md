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
- 2026-12-24: "A new background session (and claude -p) should assume we want a fresh start and never load the
  waypoint".

## Out of scope

- `hook-indexing-path-on-windows`: the hook still indexes no conversations on Windows.

## Choices made here

- `runHook` is awaited at the top level in both hook scripts. Without it the matcher fix has no effect on Bun 1.4.5.
- "Never" holds under `loadCheckpoint: always` too. The SDK follows the same rule, because the mod can't tell it from
  `-p`. A `/clear` in a background session still asks.
- The sign of a background session is `CLAUDE_JOB_DIR`, which Claude Code documents as set in each one.

## Done when

- [ ] a new session at a terminal loads the waypoint, seen in a real session
- [x] a new background session does its task without waiting for an answer, seen in a real session
- [x] review complete; every confirmed finding fixed, or raised as debt with the reason
- [ ] full check green
- [ ] recorded: CHANGELOG lines under Unreleased, debt, design and rules; this file deleted

## Notes

Seen on Windows, Claude Code 2.1.358, 2026-12-24:

- Four probe hooks in a new `-p` session: `startup` and the catch-all ran, `start` didn't. The source was `startup`.
- With the matcher fixed, the script exited with code 0 and no output. `Bun.stdin.text()` or `.json()` pending in a
  promise that nothing awaits at the top level doesn't keep Bun running. Output in 0 of 5 runs on Bun 1.3.10 and 1.4.5
  and 5 of 5 on 1.3.14 (CI's version); 5 of 5 on all three with the await. `session-clear.ts` had the same fault.
- Before the fresh-start rule: with both fixed, a new `-p` session loaded a saved waypoint and could answer from it.
- A new `--bg` session then stopped at "Load the waypoint…?" and never reached its prompt.
- Before the fresh-start rule: with the background rule added, the same `--bg` session loaded the waypoint unasked and answered from it.
- Not seen live: the question in a new session someone is attached to. A unit test covers it.
- `tests/plugin-hooks.test.ts` can't catch the stdin fault in CI, because Bun 1.3.14 doesn't have it.

## Review

Review: base 4e28997, reviewed 74b11f3, fixes in b32370f and the commit after it. Small round: R1, R2, one verifier,
one fix check (claude-code, Agent subagents).
Result: converged after one round of small fixes. No finding was a fault in the fix itself.

C1 confirmed  hooks-lib.ts: a leftover lockfile can hide the new server. Debt: stale-lock-hides-new-server.
C2 confirmed  index.ts: a session started from a background session's shell inherits CLAUDE_JOB_DIR. The verifier
   couldn't show it; the author's live run did. It counts as a background session. Accepted, and said in the comment.
C3 confirmed  hooks-lib.ts: a start of 45 to 60 s prints two JSON objects. Debt: session-start-waits-for-indexing.
C4 confirmed  hooks-lib.ts: the first prompt waits for warmup and indexing. Debt: session-start-waits-for-indexing.
C5 confirmed  README.md: said nobody is there in a background session. Reworded.
C6 refuted    index.ts: compaction asks in a background session too. Real, but older than this change. Debt:
   background-compaction-waits-for-answer.
C7 refuted    the unticked "full check" line was an accurate status.
C8 refuted    the await rule is only in a comment; both callers follow it.
C9 confirmed  index.ts: a comment said a /clear is always typed by someone. Reworded.
C10 confirmed index.ts: the header left out background sessions. Added.
C11 confirmed plugin.json: the option's description left them out too. Added.
C12 confirmed session-start.test.ts: the harness defaulted its environment. Now required.
C13 confirmed index.ts: a new JSDoc block. Now a line comment.
C14 confirmed plan/debt.md: "this hook" named nothing. Reworded.

Round 2: reviewed c152b24 (Kevin's fresh-start rule), fixes in 53d15e1 and the commit after it. One reviewer, one fix
check. The author agreed with all five findings after reading the code, so no separate verifier ran.

D1 index.ts: the fresh start also covered a /clear with nobody to ask. Now only a new session. Left open: a host that
   attaches no surface before the session starts (perhaps VS Code or the desktop app; not checked) counts as -p.
D2 plugin/tsconfig.json, which Claude Code generates, was committed. Removed and ignored.
D3 this file's ticks and notes described the earlier behaviour. Corrected.
D4 hooks-lib.ts: the message said "Waypoint loaded" when it may be dropped. Now "Waypoint found".
D5 index.ts: under `never`, a failed check for a person would have loaded the waypoint. The mode is tested first.

Seen live at 53d15e1, with a saved waypoint: a new -p and a new --bg session both started without it, and the --bg one
finished without asking.

## What is left

Kevin's word to push and open the pull request. Before the merge: move this review to the pull request, delete this file
and the item under Now in `plan/roadmap.md`.
