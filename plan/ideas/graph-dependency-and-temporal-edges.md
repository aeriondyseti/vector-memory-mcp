---
title: Dependency and temporal edge categories in the knowledge graph
raised-by: Kevin
date: 2026-03-03
# trigger: add as needed (the old roadmap deferred them "to future phases as needed")
---
# Dependency and temporal edge categories in the knowledge graph

`graph_edges.category` is the extension point for new edge kinds. Two were deferred when the knowledge graph was
designed:

- `dependency` on the entity graph: `DEPENDS_ON`, `BLOCKS`, `ENABLES`, `CONFLICTS_WITH`, for impact analysis
  ("what breaks if X changes?").
- `temporal` on the entity graph: `PRECEDED_BY`, `CONCURRENT_WITH`, for timeline construction and ordered event
  traversal.
