---
name: vector-memory-usage
description: How to search, store, update and rate memories that persist across sessions and projects. Use it on your own initiative. Search before starting a task, choosing an approach or debugging, and when the user refers to something from before. Save when a decision is made, when the user states a preference or corrects you, and when something hard to find out turns up. Also use it when asked to remember, recall, correct or forget something.
---

# Vector Memory Usage

The vector memory system provides semantic memory storage shared across every project. Memories persist across sessions and are retrieved via semantic search — meaning queries find relevant memories by meaning, not just keyword matching.

## Global Storage Model

The vector-memory MCP server stores all memories in a single global SQLite database (`~/.vector-memory/memories.db`), shared by every project on the machine. Each memory is automatically tagged with the project (the working directory) it was stored from — no per-repo database, nothing to commit to version control.

- **Storing:** memories are stamped with the current project automatically. Only pass an explicit `project` to file a memory under a different project.
- **Searching:** by default, search covers all projects; results from the current project rank slightly higher, and every result carries its project path. Pass `scope: "project"` when the query is clearly specific to the current repo (cuts cross-project noise), or an explicit project path to search another repo's memories.
- **Migrating:** repos with a legacy `.vector-memory/` directory can be imported into the global store with `bunx @aeriondyseti/vector-memory-mcp consolidate` (see the README). If a repo still has `.vector-memory/` in version control, remove it and add `.vector-memory/` to `.gitignore`.

A repo-local database is still available via `--db-file` or `VECTOR_MEMORY_DB_PATH` for special cases.

## When to Proactively Search Memories

Search memories BEFORE making decisions or assumptions. The cost of an unnecessary search is low; the cost of missing relevant context is high.

### Mandatory Search Triggers

- **Architectural decisions** — before choosing a library, pattern, or approach, search for prior decisions on the same topic
- **Debugging unfamiliar code** — search for implementation notes, known issues, or past resolutions. Pass `include_resolved: true` to find problems that were solved
- **Starting a new task** — search for relevant context, prior attempts, or related decisions
- **Referential ambiguity** — when the user says "the project", "that bug", "last time", "as we discussed", search to resolve the reference
- **Repeated patterns** — when implementing something similar to past work, search for the established pattern

### Recommended Search Triggers

- **Before suggesting solutions** — check if the problem was solved before
- **When encountering unfamiliar conventions** — search for project-specific patterns or standards
- **Code review context** — search for why code was written a certain way before suggesting changes
- **Configuration questions** — search for prior setup decisions and rationale

## When to Proactively Save Memories

Save as you go, without waiting to be asked. A session can end without warning, and whatever wasn't saved is gone. Save when:

- **The user makes a decision** — what was chosen, what was turned down, and why
- **The user states a preference or corrects you** — how they want something done, in general terms that apply next time
- **Something took effort to find out** — a root cause, a workaround, an undocumented behavior, a setup step that isn't written down
- **An approach failed** — what was tried and why it didn't work, so nobody tries it again
- **Something is left for a later session** — store it as `next-step` or `blocker`, and set its status to `resolved` with `update_memories` once it's done. The state of the session itself belongs in a waypoint, which the plugin offers to save

Search first, and look at each result's project:

- **A memory of this project already covers it** — correct or complete that one with `update_memories`
- **A decision or preference of this project has changed** — store the new one, with the `project` that the old one names. If the old one has a `key`, use the same key: the new one replaces it, and the old one is kept as history. If the new one is refused as a duplicate, pass `allow_duplicates: true`. If the old one has no key, delete it once the new one is stored
- **Only another project's memory says it** — store your own. Never change or delete another project's memory unless the user asks, because that project then loses it

"What to Store" and "What NOT to Store" say what makes a good memory. Never store passwords, tokens or keys.

## Writing Effective Search Queries

### Use Natural Language with Keywords

Good queries combine intent with specific terms:

| Scenario | Query | Intent |
|----------|-------|--------|
| Resuming work | "authentication system architecture" | `continuity` |
| Checking a decision | "database choice PostgreSQL vs SQLite" | `fact_check` |
| Finding patterns | "error handling patterns API endpoints" | `frequent` |
| Exploring connections | "performance optimization caching" | `associative` |
| Creative exploration | "alternative approaches to state management" | `explore` |

### Search Intents

Call `search_memories` with the appropriate intent:

- **continuity** — resuming work, finding recent context (favors recency)
- **fact_check** — verifying decisions or specifications (favors relevance)
- **frequent** — finding common patterns or preferences (favors utility)
- **associative** — brainstorming, finding connections (high relevance + variety)
- **explore** — stuck or creative mode (balanced + diverse results)

### Always Provide a Reason

The `reason_for_search` field forces intentional retrieval. Be specific:
- "Checking if there's a prior decision on auth approach before suggesting JWT"
- "Looking for known issues with the payment module before debugging"

## Storing High-Quality Memories

### One Concept Per Memory

Each memory should be self-contained and capture exactly one idea:

**Good:**
```text
"Chose libSQL over PostgreSQL for the Resonance project because
of native vector support and simpler single-file deployment for local-first
architecture."
```

**Bad:**
```text
"Uses SQLite"
```

The good example includes: what was decided, for which project, and why. The bad example lacks context, subject, and reasoning.

### Memory Content Rules

- **1-3 sentences** (20-75 words) per memory
- **Self-contained** — use explicit subjects, never "it", "this", "the project"
- **Include dates/versions** when relevant
- **Be concrete** — specific file paths, tool names, version numbers

### Using embedding_text for Long Content

When memory content exceeds ~1,000 characters, provide an `embedding_text` field with a concise searchable summary. The embedding is generated from `embedding_text` instead of the full content, ensuring the memory remains discoverable:

```json
{
  "content": "[detailed multi-paragraph implementation notes...]",
  "embedding_text": "Authentication middleware implementation using JWT with RS256 signing and refresh token rotation",
  "metadata": { "type": "implementation" }
}
```

### Naming Where a Memory Belongs (context)

When a memory comes from a larger source — a document, a note, a long discussion — give its `context`: a short path from the source to the section. It is searched with the memory (and weighted above its words), so the memory is found by what it belongs to even when its own text doesn't name it:

```json
{
  "content": "Refresh tokens rotate on every use; a reused token revokes the whole family.",
  "context": "Atlas design doc > Auth flow > Refresh tokens"
}
```

Use the same names the source uses (document title, section headings, a character's or project's name) so lookups by those names find it.

### Storing Syntheses (sources)

When you answer a broad question by pulling several memories together — a summary of how something developed, a pattern across sessions, a conclusion — store that answer as its own memory and list the memories it draws on in `sources`. The next broad question finds the synthesis directly instead of rebuilding it, and search flags it if a source is later replaced or deleted:

```json
{
  "content": "Across the last five sessions the envoy has lied to the party three times, always about the treaty terms.",
  "sources": ["<memory id>", "<memory id>", "<memory id>"]
}
```

### What to Store

Call `store_memories` with appropriate metadata type tags:

| Type | Store | Example |
|------|-------|---------|
| `decision` | What was chosen + why | "Chose Drizzle ORM over Prisma for type safety and SQL-like syntax" |
| `implementation` | What was built + where + patterns | "Auth middleware in src/middleware/auth.ts uses JWT with RS256 signing" |
| `insight` | Learning + why it matters | "sqlite-vec virtual tables require DELETE+INSERT, not INSERT OR REPLACE" |
| `blocker` | Problem + resolution | "CORS errors resolved by adding origin whitelist in server config" |
| `next-step` | TODO + suggested approach | "Add rate limiting to API; consider express-rate-limit middleware" |
| `context` | Background info + constraints | "Project targets Node 20+ only; can use native fetch and crypto" |

### What NOT to Store

- Machine-specific paths or local environment details
- Ephemeral states ("tests are currently failing")
- Information that the work itself already shows (code, files, documents)
- Pleasantries or conversational filler
- Duplicate information already in existing memories

## Updating and Deleting Memories

### When to Update

Call `update_memories` when a memory's content is still conceptually valid but needs correction or refinement:

- A decision's rationale needs clarification
- An implementation detail changed (new file path, different approach)
- A version number or date needs updating
- The embedding_text should be improved for better search discoverability

Updating preserves the memory ID, so any waypoint references to it remain valid.

### When to Delete

Call `delete_memories` when a memory is no longer relevant:

- A decision was reversed, and the memory has no `key` to replace it by
- A feature was removed from the codebase
- Information is outdated and misleading, and nothing replaces it
- A duplicate was accidentally created

Deletion is a soft-delete — the memory can be recovered by searching with `include_deleted: true`. This means it is safe to delete aggressively when memories become stale.

**Rule of thumb:** If the memory needs minor corrections, update it. If something new replaces it, store that with the same `key`. If it no longer reflects reality and nothing replaces it, delete it. Unless the user asks, do any of these only to this project's memories.

## Memory Usefulness Feedback

Call `report_memory_usefulness` after retrieving memories to indicate whether they were helpful. This feedback loop is important for search quality:

- **Report useful** when a memory directly informed a decision, resolved ambiguity, or saved time
- **Report not useful** when a memory was irrelevant to the query, outdated, or misleading
- Reporting consistently helps the system learn which memory patterns provide value
- Skipping reports means the system cannot improve its ranking over time

## Tools Reference

These are the short names. Your tool list shows each one with a prefix that depends on how the server is installed:

| Tool | Purpose |
|------|---------|
| `search_memories` | Semantic search with intent-based ranking |
| `store_memories` | Persist new memories (batch supported) |
| `get_memories` | Retrieve specific memories by ID |
| `update_memories` | Modify existing memories in place |
| `delete_memories` | Soft-delete outdated memories (recoverable) |
| `report_memory_usefulness` | Feedback on memory quality |

For session snapshots, the plugin itself offers to save and load waypoints, so don't do either unasked. If the user asks for it in words ("save my progress", "where were we"), call `set_waypoint` or `get_waypoint`. `/waypoint:set` and `/waypoint:get` are commands for the user to type; you can't run them.
