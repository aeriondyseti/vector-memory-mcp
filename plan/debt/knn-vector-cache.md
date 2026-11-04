---
title: In-memory vector cache for brute-force KNN
where: server/core/sqlite-utils.ts
source: Kevin
date: 2026-03-23
revisit-when: the memory count grows (the item says it "becomes more important as memory count grows")
---
# In-memory vector cache for brute-force KNN

`knnSearch()` in `sqlite-utils.ts` does a full `SELECT id, vector FROM table` on every search call. For a personal
memory system (<10K records, ~15MB) this is acceptable, but a write-through `Map<string, Float32Array>` cache
invalidated on insert/update/delete would eliminate repeated I/O and allocation. Becomes more important as memory
count grows.

## Why it waits

At personal scale the full scan is acceptable.
