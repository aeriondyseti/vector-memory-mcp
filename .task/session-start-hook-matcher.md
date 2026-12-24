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
  waypoint". Replaced the same day by the next two.
- 2026-12-24: "for a session that is only unattached sessions are decline-always; Whenever a human is watching, even at a
  new session, I'd like it to be able to ask." He agreed to depend on the undocumented `unwatched` field, with a fallback
  that never asks.
- 2026-12-24: of three ways to ask in sessions from the agents view, he chose C: only when the session is opened as it is
  dispatched (Ctrl+Enter). One dispatched with Enter starts fresh, also when it is opened later.

## Out of scope

- `hook-indexing-path-on-windows`: the hook still indexes no conversations on Windows.

## Choices made here

- `runHook` is awaited at the top level in both hook scripts. Without it the matcher fix has no effect on Bun 1.4.5.
- `always` follows the same rule: in a background session it loads only if someone has it open at its first prompt.
- `-p` and the SDK always start fresh. The SDK's `/clear` still loads the waypoint, as before this branch.
- In a background session nobody has open, `/clear` starts fresh, and an auto-compaction saves a waypoint and compacts. A
  typed `/compact` always asks.
- The waypoint is read at the first prompt, not at the start, because the agents view starts spare sessions early.
- The first prompt waits up to 250 ms more for the session to be opened, because opening and prompt arrive together.
- When the session file can't be read, `CLAUDE_JOB_DIR` decides: set, nobody is there; unset, it is a terminal's session.

## Done when

- [x] a new session at a terminal loads the waypoint, seen in a real session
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

Round 3: reviewed 2df6bcd (ask only while someone has the session open), fixes in the commit after 7064879. Small round:
R1, R2, one verifier.

E1, E3 confirmed  index.ts: after a reload, an open background session counted as unattended; the author's live run
   showed the same for a reopened one. The versions that write `unwatched` are now kept across sessions. Left: a reload
   between a session's start and its first prompt loses the offer, and it starts fresh.
E2 unconfirmed   index.ts: a prompt during the start hook might flip its decision. A local copy now rules it out.
E4 unconfirmed   a person attached only from a phone or an app may count as nobody. Dropped; nobody has checked it.
E5, E15, E17, E19, E20 refuted. E15: a skill tells every session to load the waypoint; fix/skill-tool-names deletes it.
E6, E7, E9, E11, E12, E16 confirmed  README, design, changelog, option texts and comments were inexact. Reworded.
E8 confirmed     index.ts: a failed read of the waypoint looked like "none". It now throws, and the person is told.
E10 confirmed    this file said the question hadn't been seen live. Removed.
E13 confirmed    new JSDoc blocks. Now line comments.
E14 confirmed    presence.ts: an oddly typed `unwatched` read as watched. Now unknown.
E18 confirmed    test helpers gained defaults. Now required.
Fix check at 88a457d: all resolved. It found that keeping only the last version would misjudge a session that runs on
after an update; the plugin now keeps every version, fixed in the commit after it, with four wording points.

## How Claude Code marks a watched session (2.1.358, seen 2026-12-24)

`<config dir>/sessions/<pid>.json`: `kind` is `interactive` or `bg`; a `bg` one has `unwatched: true` while nobody has it
open. It went within 0.15 s of opening and came back within 0.1 s of leaving; a peek (Space) doesn't change it. With
Ctrl+Enter it was gone at the first prompt in 5 of 5 runs; with Enter it was there. `CLAUDE_CODE_SESSION_ATTENDED`
stayed `0` throughout, and the drawing size and `/status` didn't help.

Seen live with the finished plugin, a saved waypoint and a test database: Ctrl+Enter asked, waited 12 s for the answer and
loaded; Enter didn't ask and started fresh; a terminal session asked at its start. Seen again in Kevin's own Windows
Terminal at 2df6bcd: a terminal session asked, loaded and answered from the waypoint; Ctrl+Enter asked, and "Start fresh"
kept it out; Enter didn't ask; a /clear in that session, opened later, asked.

A session that was stopped and is opened again is watched from its start, so the plugin keeps (in its own store) each
Claude Code version seen to write `unwatched`, and trusts a missing field only in those.

## What is left

Kevin's word to push and open the pull request. Before the merge: move this review to the pull request, delete this file
and the item under Now in `plan/roadmap.md`.
