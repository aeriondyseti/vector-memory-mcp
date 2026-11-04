---
title: Code comments cite the old roadmap's feature numbers
where: server/core/memory.service.ts
source: docs migration review 2026-11-03
date: 2026-11-03
confidence: 60
---
# Code comments cite the old roadmap's feature numbers

About 45 comments in `server/` and `tests/` cite "Feature N" (for example `server/core/memory.ts`: "pin-protection
per roadmap Feature 9"; `server/core/memory.service.ts` and `server/transports/mcp/handlers.ts` hold most of them;
`tests/phase2.test.ts` and `tests/phase3.test.ts` too). ROADMAP.md, which defined the numbers, left the tree in the
docs migration; `git show e2874fb:ROADMAP.md` still resolves them. Each should say the feature in words.

## Why it waits

A comment-only sweep across many files; the migration left code untouched rather than edit dozens of comments
overnight.
