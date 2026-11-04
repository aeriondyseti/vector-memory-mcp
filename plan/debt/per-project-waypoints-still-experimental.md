---
title: Per-project waypoints are still labelled experimental
where: server/core/memory.service.ts
source: docs migration 2026-11-03 (the old roadmap's "Experimental" section)
date: 2026-11-03
---
# Per-project waypoints are still labelled experimental

Since 2.2.0 the old roadmap listed this under "Experimental": "`set_waypoint` and `get_waypoint` now use
deterministic per-project IDs (SHA-256 of project name). Each project gets its own waypoint slot instead of sharing
a single global slot (`UUID_ZERO`). The legacy no-project path still reads/writes `UUID_ZERO` for backwards
compatibility. This feature is experimental and may be removed or redesigned."

Since 3.0.0 every project shares one global store, and the repo's rules say waypoints are keyed per project
(`wp:<sha256 of normalized path>`) with deliberately no global `UUID_ZERO` copy, because a shared slot would be
last-writer-wins across projects. The plugin's waypoint loading and its automatic checkpoints use waypoints, which in
the shared store are kept apart only by these per-project keys. So the label and the code disagree: Kevin needs to say whether per-project waypoints are kept (then a decision
record states it, and the label goes) or still open to removal.

The no-project path still uses `UUID_ZERO`, and `getWaypoint` still falls back to a pre-migration `UUID_ZERO` copy
when its project matches.

## Why it waits

It needs Kevin's keep-or-remove call; an agent can't make it.
