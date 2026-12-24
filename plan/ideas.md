# Ideas

New features nobody has committed to, each with what would make it worth doing. An idea leaves when Kevin commits
it (it moves to `roadmap.md`) or drops it.

## audit-memory-types

**A maintenance tool that audits memory types**

Memory types are validated only on new writes through `store_memories`; memories stored earlier with a free-form
`metadata.type` stay readable, and an unrecognized type is scored as `observation`. The type taxonomy's design
suggested an `audit_memory_types` maintenance tool that scans the store and reports non-conforming types.

Raised by Kevin, 2026-03-11. Worth doing when: TODO.

## embedding-model-evaluation

**Evaluate larger and code-specific embedding models**

The rest of the old roadmap's feature 30 ("Embedding Model Evaluation & Search Quality Investigation", listed as an
ongoing investigation). Already done, in 3.1.0: the fusion constant was retuned, a cross-encoder reranker was added,
and `EmbeddingsService` gained model profiles; the 384-d candidates evaluated (snowflake-arctic-embed-xs/-s,
bge-small-en-v1.5) did not clearly beat `Xenova/all-MiniLM-L6-v2`, so the default stayed. Before that, on 2026-03-27,
nomic-embed-text-v1.5 (768-d) gained 8% MRR on ConvoMem but was turned down for its cost: 30 s to warm up and 15 ms
per embedding, against 0.17 s and 1.3 ms (`tests/benchmark/model-compare.ts`).

Not yet evaluated: two more 384-d models (all-MiniLM-L12-v2 and gte-small), newer local models with ONNX weights,
higher-dimension models (all-mpnet-base-v2 at 768-d, bge-base-en, gte-base, nomic-embed-text v1) and code-specific
embedding models. The weight balance between keyword and vector search is also still open. Criteria from the original
note: retrieval benchmarks, model size (download and memory), speed relative to MiniLM-L6, performance on code and
developer content, and ONNX availability.

Migration concern: any change of model, even at the same dimensions, means re-embedding everything stored, because
vectors from two models can't be compared. `backfillVectors` in `server/core/migrations.ts` skips rows that already
have a vector, so the change needs a migration of its own, and the similarity thresholds need recalibrating. The old
roadmap preferred a 384-d winner.

Raised by Kevin, 2026-03-26. Worth doing when: TODO.

## graph-dependency-and-temporal-edges

**Dependency and temporal edge categories in the knowledge graph**

`graph_edges.category` is the extension point for new edge kinds. Two were deferred when the knowledge graph was
designed:

- `dependency` on the entity graph: `DEPENDS_ON`, `BLOCKS`, `ENABLES`, `CONFLICTS_WITH`, for impact analysis
  ("what breaks if X changes?").
- `temporal` on the entity graph: `PRECEDED_BY`, `CONCURRENT_WITH`, for timeline construction and ordered event
  traversal.

Raised by Kevin, 2026-03-03. Worth doing when: needed by a use (the old roadmap deferred them "to future phases as
needed").

## graph-provenance-and-filters

**Settable provenance and more filters in the knowledge graph**

The old roadmap marked the knowledge graph (feature 19) done, but these parts of its design weren't built:

- `source_type`, `source_ref` and `credibility` set by the caller, and filtering by credibility. The columns exist,
  but `server/core/graph.service.ts` always writes `agent`, no reference and 0.8.
- An `entity_id` filter on `search_memories`.
- A `memory_type` filter on `get_entity_memories`, and its results ordered by relevance.
- Linked memories returned with an entity by `get_entity`, on request.

Raised by Kevin, 2026-03-03. Worth doing when: TODO.

## import-file-memories-on-first-run

**Offer to import file-based memories on first run**

The first time the plugin starts (no record of having asked), find existing Claude Code file-based memories
(`~/.claude*/projects/*/memory/*.md`, skipping `MEMORY.md`) and ask whether to import them into vector memory, using
the same mapping as file-memory sync (`file-memory:<path>` key, `description` + body → content, `metadata.type` →
type). Remember the answer so it is asked once.

Raised by Kevin, 2026-10-16. Worth doing when: TODO.

## keyword-triggers

**Keyword triggers**

Let a memory carry a list of trigger keywords that weigh more heavily in search than its content. Fits as one more
weighted lane in the RRF fusion (beside vector, FTS and the graph lanes in `server/core/memory.repository.ts`) or a
weighted FTS5 column; needs a migration and `store_memories` / `update_memories` params.

Open questions: boost only, or guaranteed inclusion on a hit? Exact match or FTS tokens? Should triggers also feed
`proactive_context`? File-memory sync could map a `keywords:` frontmatter field.

Raised by Kevin, 2026-10-16. Worth doing when: TODO.

## pdf-ingestion

**PDF ingestion**

`ingest_document` handles Markdown, plain text and JSON. The original design for document ingestion planned PDF
support "via optional dependency" as its second phase; `server/core/document-ingestion.service.ts` still parses no
PDF or office documents.

Raised by Kevin, 2026-03-03. Worth doing when: TODO.

## scheduled-consolidation

**Scheduled memory consolidation**

`consolidate_memories` (decay, cluster and merge, forget) runs only when called. The original design said it would
start manual-only and that scheduling (it named node-cron) could be added once the core was stable.

Raised by Kevin, 2026-03-03. Worth doing when: the consolidation core is stable (the original design's condition).

## tag-sidecar-table

**A tags sidecar table**

Tags live in each memory's metadata JSON, so `list_tags`, `rename_tag`, `merge_tags` and `delete_tag` scan the whole
table and rewrite matching rows. The tag-management design noted that a separate `tags` SQLite sidecar table could
be added if performance requires it.

Raised by Kevin, 2026-03-03. Worth doing when: performance requires it (the original design's words).

## worktree-as-main-repo-project

**Treat a git worktree as its main repository's project**

The server's project is its working directory, so a session started in a worktree
(`<repo>/.claude/worktrees/<name>`) files and searches under the worktree path, while file-memory sync files under
the main repository's root (where Claude Code keeps the shared memory folder). Deriving the server's project from
the git main working tree would make `scope: "project"` and the current-project boost find synced file memories
from any worktree, and stop memories from being stranded under deleted worktree paths.

Catch: waypoints are keyed per project, so worktrees of one repo would share one waypoint and parallel tasks in
separate worktrees would overwrite each other's; waypoints would need their own key (e.g. per worktree or per
branch). Existing rows filed under worktree paths would need a migration or an alias.

Work on it exists on the remote branch `worktree-spec-worktree-project` (not merged): a spec, a probed and tested
server-side project resolver, and the plugin leaving file memories' project to the server.

Raised by Kevin, 2026-10-16. Worth doing when: TODO.
