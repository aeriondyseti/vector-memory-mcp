---
title: A tags sidecar table
raised-by: Kevin
date: 2026-03-03
trigger: performance requires it (the original design's words)
---
# A tags sidecar table

Tags live in each memory's metadata JSON, so `list_tags`, `rename_tag`, `merge_tags` and `delete_tag` scan the whole
table and rewrite matching rows. The tag-management design noted that a separate `tags` SQLite sidecar table could
be added if performance requires it.
