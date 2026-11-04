---
title: Infer lineage edges automatically
raised-by: Kevin
date: 2026-03-03
---
# Infer lineage edges automatically

Part of the knowledge graph's original design that was not built, although the old roadmap marked the feature done:
"when a `decision` or `error` memory is stored, ANN search finds semantically similar recent memories and creates
candidate `inferred` edges above a configurable threshold." The pieces around it exist (the `inferred` provenance,
`lineage_confirm`, `lineage_reject`, `lineage_stats`), but `server/core/graph.service.ts` creates only `explicit`
edges, so there is never anything to confirm or reject.
