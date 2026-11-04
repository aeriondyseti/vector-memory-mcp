---
title: Lineage inference was never built, so confirm and reject have nothing to act on
where: server/core/graph.service.ts
source: docs migration 2026-11-03
date: 2026-11-03
---
# Lineage inference was never built, so confirm and reject have nothing to act on

Part of the knowledge graph's original design (2026-03-03) that was not built, although the old roadmap marked the
feature done: "when a `decision` or `error` memory is stored, ANN search finds semantically similar recent memories
and creates candidate `inferred` edges above a configurable threshold." The pieces around it exist (the `inferred`
provenance, `lineage_confirm`, `lineage_reject`, `lineage_stats`), but `server/core/graph.service.ts` creates only
`explicit` edges, so the confirm and reject tools are exposed with nothing they can ever act on.

## Why it waits

Found by the docs migration. Either build the inference or drop the two tools (a MAJOR change to the MCP surface).
