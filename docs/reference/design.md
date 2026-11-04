# vector-memory-mcp: design

What is true now, edited in place. Invariants are rules: they live in AGENTS.md, not here.

## Purpose

`@aeriondyseti/vector-memory-mcp` is a local-first MCP server that gives AI assistants persistent semantic memory:
decisions, patterns and context stored as memories and found again by meaning, across sessions and projects. It is
general-purpose (developers, writers, worldbuilders, anyone who works with an assistant over many sessions), with a
Claude Code plugin that adds lifecycle hooks and skills on top.

## Scope

- Memory storage and hybrid search (vectors, keywords, graph, time), with lifecycles, quality scoring, duplicates
  and consolidation, tags, episodes, backups and maintenance.
- Session continuity: waypoints (one per project, overwritten) and handoffs (history kept).
- Conversation history: indexing Claude Code session logs and searching them beside memories.
- A knowledge graph of entities and relationships linked to memories.
- Everything runs locally: embeddings and reranking on the CPU through ONNX Runtime, no API keys, one SQLite file.
- Not in scope: hosted or shared deployments; the plugin targets Claude Code only (the server speaks plain MCP to
  any client).

## Public API

One component, released as one version: the npm package and the plugin in `plugin/` move together
(`package.json` is the source; `scripts/sync-version.ts` stamps `plugin/.claude-plugin/plugin.json`). Breaking any
of these surfaces is MAJOR:

- **MCP surface:** the tool names, parameters and result shapes in `server/transports/mcp/tools.ts`, and the
  resources in `server/transports/mcp/resources.ts`.
- **HTTP routes** used by the plugin's hooks and other clients (`server/transports/http/server.ts`: `/health`,
  `/warmup`, `/search`, `/store`, `/memories/:id`, `/waypoint`, `/index-conversations`, and MCP over HTTP).
- **Command line:** the `warmup` and `consolidate` subcommands, the flags in `server/config/index.ts`, and the
  environment variables that mirror them.
- **Stored data:** the SQLite schema in `~/.vector-memory/memories.db` (`PRAGMA user_version`); a newer server
  upgrades an older store in place, and dropping that upgrade path is breaking.
- **The plugin:** its options in `plugin/.claude-plugin/plugin.json` (`compactCheckpoint`, `exitCheckpoint`,
  `loadCheckpoint`, `fileMemorySync`), its skills, and what its hooks do for the person.

## Architecture

**Runtime:** Bun, not Node.js (`bun:sqlite` native bindings). The package runs its TypeScript source directly; there
is no build step.

**Storage:** one global SQLite database, `~/.vector-memory/memories.db`, shared by every project. Each memory carries
a `project` (the canonical absolute path of the working directory, from `normalizeProject()` in
`server/core/project.ts`). Searches default to all projects with the current one boosted; `scope: "project"`
restricts to the current repo, and project filters are applied inside candidate selection. A repo-local database is
still available through `--db-file` / `VECTOR_MEMORY_DB_PATH`, and `consolidate` imports the old per-repo
`.vector-memory/` stores. Vectors live in plain BLOB side tables (`*_vec`) searched by brute-force cosine KNN in
JavaScript; keywords in FTS5 with a Porter stemmer.

**Search:** lanes fused by reciprocal rank fusion: vector KNN, FTS5 keywords, an opt-in graph lane
(`include_graph`), and a temporal lane when the question names a period. The top candidates are re-scored by a CPU
cross-encoder (`Xenova/ms-marco-MiniLM-L-6-v2`), then ranked under the search intent (relevance, recency, utility).
Confidence is a calibrated probability. Embeddings come from `Xenova/all-MiniLM-L6-v2` (384 dimensions, loaded lazily)
through ONNX Runtime and `@huggingface/tokenizers`.

**Code map:**

| Path | Purpose |
| --- | --- |
| `server/index.ts` | Entry point, subcommands, CLI parsing, startup |
| `server/config/index.ts` | Configuration |
| `server/core/connection.ts`, `migrations.ts` | SQLite connection setup, schema migrations |
| `server/core/memory.repository.ts`, `memory.service.ts` | Memory CRUD, hybrid search and fusion, memory logic |
| `server/core/conversation.repository.ts`, `conversation.service.ts`, `parsers/` | Conversation history indexing |
| `server/core/embeddings.service.ts`, `reranker.service.ts` | Local embeddings and cross-encoder reranking |
| `server/core/graph.ts`, `graph.repository.ts`, `graph.service.ts`, `graph-recall.ts` | Knowledge graph and the graph lane |
| `server/core/time-expr.ts`, `time-range.ts` | Time expressions and periods for search |
| `server/core/consolidation.service.ts` | Repo-local → global import (`consolidate`) |
| `server/core/maintenance.service.ts`, `backup.service.ts` | Health, stats, VACUUM/ANALYZE, orphans; verified snapshots |
| `server/core/handoff.service.ts`, `document-ingestion.service.ts` | Session handoffs; chunked document ingestion |
| `server/core/project.ts` | Canonical project identity |
| `server/transports/mcp/` | MCP server, tool definitions, handlers, resources |
| `server/transports/http/` | HTTP/SSE transport (Hono) and the MCP-over-HTTP bridge |
| `plugin/` | The Claude Code plugin (below) |
| `scripts/` | Test runner, warmup, smoke test, benchmarks, version sync, LanceDB extraction |
| `tests/` | `bun:test` suites; `tests/benchmark/` holds the quality benchmarks |

**The plugin** (`plugin/`) is self-contained: Claude Code copies only this folder. `plugin/.mcp.json` runs the server
with `bunx @aeriondyseti/vector-memory-mcp@latest`; `plugin/hooks/scripts/` are classic command hooks (session start
and `/clear`) that reach the server over HTTP through a per-project lockfile; `plugin/hooks/mods/` is a Claude Code
hooks module (automatic waypoint checkpoints at compaction, `/clear` and `/exit`, and file-based memory sync);
`plugin/skills/` holds the waypoint and memory-usage skills. It is listed in the `aeriondyseti-plugins` marketplace as
a `git-subdir` source pinned to a release tag.

### Knowledge graph

Two graphs and a bridge: the **memory graph** (memories linked by causal *lineage* edges), the **entity graph**
(agent-defined entities linked by agent-defined *domain* edges), and the **reference layer** (memory → entity links).
All edges live in one table, `graph_edges`, with a namespace on each end (`source_ns`, `target_ns`) and a `category`
(lineage, domain, reference) as the extension point for new kinds of edge. Tables: `entity_types`, `edge_types`,
`entities`, `graph_edges`, with vectors in `entities_vec` and `graph_edges_vec`.

- **Type registry, hard enforcement:** an entity or edge type must be registered before use; storing one with an
  unknown type fails with a hint to call `create_entity_type` / `create_edge_type`. Edge types can constrain their
  source and target entity types. System types (`system: true`, such as the lineage types `caused` and
  `informed_by`) are read-only.
- **Provenance** on entities and edges: `source_type` (user, agent, inferred, file, web, conversation history),
  `source_ref`, and `credibility` (0–1).
- **Edge provenance:** `inferred`, `confirmed` or `explicit`; `lineage_confirm` promotes an inferred lineage edge and
  `lineage_reject` deletes one. The server itself creates only explicit edges today: the original design's automatic
  inference of lineage edges was not built.

## What is built

Through 3.2.0 and `[Unreleased]` in `CHANGELOG.md` (the changelog is the full record):

- Memories with attributes (pinned, archived, confidence, importance, expiry, quality score, episode, context,
  `occurred_at`), lifecycles (cumulative, superseding by `key`, open until resolved), write-time duplicate checks,
  and synthesis memories that cite their sources.
- Search: semantic, exact and hybrid modes; filters (dates, tags, type, confidence, importance, status, project);
  the fused lanes and reranking above; pagination and response-size limits; `proactive_context`.
- Maintenance: health and storage stats, optimize, orphan cleanup, stale and duplicate detection and merging,
  scoring, consolidation, tag management, backups with SHA-256 verification, document ingestion.
- Continuity: waypoints, handoffs, episodes, the session-context menu.
- Conversation history indexing and search.
- The knowledge graph.
- The plugin: waypoint loading at session start and after `/clear`, automatic checkpoints (waypoint or memories
  only) before compaction, `/clear` and `/exit`, and file-based memory sync.
