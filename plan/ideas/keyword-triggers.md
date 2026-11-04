---
title: Keyword triggers
raised-by: Kevin
date: 2026-10-16
---
# Keyword triggers

Let a memory carry a list of trigger keywords that weigh more heavily in search than its content. Fits as one more
weighted lane in the RRF fusion (beside vector, FTS and the graph lanes in `server/core/memory.repository.ts`) or a
weighted FTS5 column; needs a migration and `store_memories` / `update_memories` params.

Open questions: boost only, or guaranteed inclusion on a hit? Exact match or FTS tokens? Should triggers also feed
`proactive_context`? File-memory sync could map a `keywords:` frontmatter field.
