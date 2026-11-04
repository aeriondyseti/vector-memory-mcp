# Glossary

The only home of the repo's words. A rename keeps its old word in "Not" until the next milestone release.

## Memory

| Word | Meaning | Not |
| --- | --- | --- |
| memory | One stored piece of information: content, an embedding, metadata and attributes, tagged with a project | record, note |
| project | The canonical absolute path of the working directory a memory was stored from (`normalizeProject()`) | repo name |
| global store | The one SQLite database, `~/.vector-memory/memories.db`, shared by every project | |
| repo-local database | A pre-3.0 `.vector-memory/` database inside a repo; `consolidate` imports it into the global store | |
| context | A memory's short path from source to section ("Atlas design doc > Auth flow"), embedded and indexed with it but not part of its content | |
| key | A name that makes a memory superseding: storing another with the same key in the project replaces it | |
| superseded | A memory replaced by a newer one (same key, or merged as a duplicate); kept as history, out of default search | deleted |
| open / resolved | The lifecycle of `task`, `next-step` and `blocker` memories | done |
| synthesis memory | A conclusion stored with `sources`, the memories it draws on | |
| episode | Memories grouped by `episode_id` and ordered by `sequence_number` | session |
| pinned | Protected from deletion and cleanup unless forced | |
| confidence | Two meanings: a memory attribute (uncertain … verified), and a search result's calibrated probability of being relevant | |
| consolidation | Two meanings: the `consolidate` CLI import of repo-local databases, and `consolidate_memories` (decay, merge, forget) | |
| file-memory sync | The plugin storing Claude Code's file-based memories as vector memories, keyed `file-memory:<path>` | |

## Search

| Word | Meaning | Not |
| --- | --- | --- |
| lane | One ranked candidate list fused into a search: vector, keyword (FTS5), graph, temporal | |
| fusion | Reciprocal rank fusion (RRF) of the lanes | |
| reranker | The CPU cross-encoder that re-scores the top candidates | |
| intent | A search's weighting of relevance, recency and utility (`continuity`, `fact_check`, `frequent`, `associative`, `explore`) | |
| proactive context | `proactive_context`: memories surfaced from the current message, above a confidence threshold | |

## Continuity

| Word | Meaning | Not |
| --- | --- | --- |
| waypoint | A project's one saved session state (summary, next steps, linked memories), overwritten by the next | checkpoint (the act of saving one) |
| checkpoint | The plugin saving a waypoint or memories automatically before compaction, `/clear` or `/exit` | |
| handoff | A history-preserving session export (`prepare_handoff`), never overwritten | waypoint |

## Knowledge graph

| Word | Meaning | Not |
| --- | --- | --- |
| entity | An agent-defined node of a registered entity type | |
| lineage | Causal edges between memories (`caused`, `informed_by`, …) | |
| reference layer | Edges from memories to the entities they are about | |

## Plugin

| Word | Meaning | Not |
| --- | --- | --- |
| mod | A Claude Code hooks module (`plugin/hooks/mods/`), loaded through `modules` in `hooks.json` | hook script |
