# Vector Memory MCP Server

> Semantic memory storage for AI assistants. Store decisions, patterns, and context that persists across sessions.

A local-first MCP server that provides vector-based memory storage. Uses local embeddings and SQLite with sqlite-vec for fast, private semantic search — all in a single file.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@aeriondyseti/vector-memory-mcp.svg)](https://www.npmjs.com/package/@aeriondyseti/vector-memory-mcp)

---

## Features

- **Local & Private** - All embeddings generated locally ([all-MiniLM-L6-v2](https://huggingface.co/Xenova/all-MiniLM-L6-v2), 384-dim), data stored in a single SQLite file
- **Semantic Search** - Hybrid vector + full-text search with intent-based ranking
- **Batch Operations** - Store, update, delete, and retrieve multiple memories at once
- **Session Waypoints** - Save and restore project context between sessions
- **Conversation History** - Index and search Claude Code session transcripts
- **MCP Native** - Standard protocol, works with any MCP-compatible client

---

## Installation

There are two ways to install Vector Memory, depending on how much integration you want.

### Option A: Claude Code Plugin (recommended)

Install as a plugin to get the full experience: MCP server, session lifecycle hooks, automatic waypoint checkpoints, and waypoint skills — all managed automatically.

```bash
# Add the marketplace
claude plugin marketplace add AerionDyseti/aeriondyseti-plugins

# Install the plugin
claude plugin install vector-memory@aeriondyseti-plugins
```

The plugin runs the MCP server from npm (`bunx @aeriondyseti/vector-memory-mcp@latest`). Hooks load your waypoint at session start and after `/clear`, checkpoints save one before compaction, `/clear` and `/exit`, and skills provide `/waypoint:set`, `/waypoint:get`, and memory usage guidance.

> **Installed from the old `vector-memory-mcp` marketplace?** As of 3.1.0 the plugin lives in `aeriondyseti-plugins`. Switch with `claude plugin uninstall vector-memory@vector-memory-mcp`, `claude plugin marketplace remove vector-memory-mcp`, then the two commands above. Your memories are untouched (they live in `~/.vector-memory/`).

### Option B: MCP Server Only

Install just the MCP server via npm if you want memory storage without hooks or skills, or if you're using a non-Claude Code MCP client.

```bash
bun install -g @aeriondyseti/vector-memory-mcp
```

> First install downloads ML models (~90MB). This may take a minute.

Then add to your MCP client config (e.g., `~/.claude/settings.json`):

```json
{
  "mcpServers": {
    "vector-memory": {
      "type": "stdio",
      "command": "bunx",
      "args": ["--bun", "@aeriondyseti/vector-memory-mcp"]
    }
  }
}
```

### Prerequisites

- [Bun](https://bun.sh/) 1.0+
- An MCP-compatible client (Claude Code, Claude Desktop, etc.)

---

## Tools

Restart your MCP client after installation. You now have access to:

| Tool | Description |
|------|-------------|
| `store_memories` | Save memories (accepts array) |
| `search_memories` | Find relevant memories semantically |
| `get_memories` | Retrieve memories by ID (accepts array) |
| `update_memories` | Update existing memories |
| `delete_memories` | Remove memories (accepts array) |
| `report_memory_usefulness` | Vote on whether a memory was useful |
| `set_waypoint` | Save session context for later |
| `get_waypoint` | Restore session context |
| `index_conversations` | Index Claude Code session logs as searchable history |
| `list_indexed_sessions` | Browse indexed conversation sessions |
| `reindex_session` | Force reindex of a specific session |

---

## Usage

**Store a memory:**
```
You: "Remember that we use Drizzle ORM for database access"
Assistant: [calls store_memories]
```

**Search memories:**
```
You: "What did we decide about the database?"
Assistant: [calls search_memories with relevant query]
```

**Session waypoints:**
```
You: "Save context for next session"
Assistant: [calls set_waypoint with summary, completed items, next steps]
```

**Automatic checkpoints** (plugin).
At the moments context would otherwise be lost, the plugin does what
`/waypoint:set` does: from one prompt-cached fork of the conversation it
drafts memories worth keeping and a waypoint, stores the memories, then saves
the waypoint linking them (`memory_ids`). You're asked first:

- *Save waypoint*: memories and the waypoint.
- *Memories only*: the memories, no waypoint.
- *Skip*: nothing.
- *Cancel*: don't run the command (Esc also cancels).
- Anything typed under *Other* saves the waypoint, using the text as guidance
  ("focus on the migration plan").

When:

- **Compaction** (`/compact` or auto-compaction) asks whether to use a waypoint
  *instead of* compacting:
  - *Waypoint instead*: saves memories and the waypoint, then clears the
    conversation down to the waypoint alone, as `/clear` would. No summary is
    made. Text typed under *Other* does the same, using it as guidance.
  - *Memories only*: saves memories, then compacts as usual.
  - *Just compact*: compacts as usual.
  - *Cancel*: only for `/compact`. An auto-compaction can't be cancelled (the
    conversation no longer fits), and Esc there saves a waypoint and compacts.

  Text after `/compact` also steers the draft. With nobody to ask (`-p`, SDK,
  or an auto-compaction in a background session you don't have open),
  for a plugin's compaction, or with `compactCheckpoint` set to `always` in
  `/config`, it saves a waypoint, compacts, and appends the waypoint to the
  compacted conversation. `never` leaves compaction alone.
- **`/clear` and `/exit`** (and `/new`, `/reset`, `/quit`). Set
  `exitCheckpoint` to `always` or `never` to skip the question.
- **Session start and after `/clear`**: when a waypoint exists, you're asked
  *"Load the waypoint saved 2h ago (feat/x) into this session?"*: *Load
  waypoint* or *Start fresh*. Dismissing the question loads it. A waypoint
  just saved at `/clear` loads without asking, whatever `loadCheckpoint` says. Set
  `loadCheckpoint` to `always` or `never` to skip the question. A new
  background session is asked at its first prompt instead, and only if you
  have it open then (Ctrl+Enter in the agents view). After `/clear`, a
  background session is asked at once, if you have it open. Otherwise it
  starts fresh, whatever `loadCheckpoint` says (unless `/clear` has just saved
  a waypoint), as a new `-p` or SDK session always does.

If drafting or saving fails, `/compact` and `/clear` ask whether to continue
anyway; an auto-compaction proceeds unchanged. A waypoint is still saved when
its memories fail to store, just without the links. Exits that bypass the command (ctrl+c, ctrl+d) are
not checkpointed.

**The "Vector Memory" boxes** (plugin). At a session's start and after
`/clear`, small boxes in the terminal say what happened: whether the waypoint
was loaded, not loaded, not offered or not found, how many conversations were
indexed, or what failed. New and changed conversations of the project are
indexed in the background. With `loadCheckpoint` set to `never`, nothing is
said about the waypoint, unless one was just saved at `/clear`.

Everything the plugin does by itself runs as a Claude Code mod, which needs
Claude Code 2.1.287 or later. Where mods are turned off, you still get the
memory tools and the skills: load and save waypoints with `/waypoint:get` and
`/waypoint:set`. With a Team or Enterprise login, or on a machine with managed settings,
Claude Code skips the plugin's hooks for a session's start and for compaction,
unless an administrator installs the plugin as the organization's own, through
managed settings.

**Conversation history** (requires `--enable-history`):
```
You: "What did we discuss about the API design last week?"
Assistant: [calls search_memories with history_only: true, history_before/after filters]
```

---

## Storage Model

All memories live in a single global database (`~/.vector-memory/memories.db`)
shared by every project. Each memory is tagged with the project (working
directory) it was stored from:

- **Searches default to all projects** — results carry their project path, and
  hits from the current project rank slightly higher. Use `scope: "project"`
  to restrict a search to the current repo.
- **Waypoints are per-project** and resolved automatically from the working
  directory.
- A repo-local database is still available via `--db-file` or
  `VECTOR_MEMORY_DB_PATH` (note: keep the db on local disk — WAL mode
  misbehaves on network filesystems like NFS home directories).

### Migrating repo-local databases

Projects that used the old per-repo `.vector-memory/` layout can be imported
into the global store:

```bash
# Import the current repo's .vector-memory/memories.db
bunx @aeriondyseti/vector-memory-mcp consolidate

# Scan a whole directory tree and import every repo-local db found
bunx @aeriondyseti/vector-memory-mcp consolidate ~/Development --recursive

# Preview without writing (prints planned imports and ID re-keys)
bunx @aeriondyseti/vector-memory-mcp consolidate --dry-run
```

Consolidation tags every imported memory with its repo's path, preserves
embeddings and usefulness stats, deduplicates by ID, re-keys waypoints to
their per-project IDs (remapping references), and backs up the global db
first. `--archive` renames the source `.vector-memory/` to
`.vector-memory.migrated/` after a successful import; `--force` skips the
live-server check.

---

## Configuration

CLI flags:

| Flag | Alias | Default | Description |
|------|-------|---------|-------------|
| `--db-file <path>` | `-d` | `~/.vector-memory/memories.db` | Database location (global store) |
| `--project <path>` | | *(cwd)* | Project identity used to tag memories |
| `--port <number>` | `-p` | `3271` | HTTP server port |
| `--no-http` | | *(HTTP enabled)* | Disable HTTP/SSE transport |
| `--enable-history` | | *(disabled)* | Enable conversation history indexing |
| `--history-path` | | *(auto-detect)* | Path to session log directory |
| `--history-weight` | | `0.75` | Weight for history results in unified search |
| `--no-rerank` | | *(reranking on)* | Skip cross-encoder reranking of search results (faster; also `VECTOR_MEMORY_RERANK=0`) |

---

## Release Channels

**Plugin users:** The plugin runs the `@latest` npm release.

**npm users:** The stable release is what you get by default:

```bash
bun install -g @aeriondyseti/vector-memory-mcp
```

Pre-releases are published to `@next` for testing upcoming changes. **They are unstable and may break without notice — use at your own risk.**

| Channel | npm | Description |
|---------|-----|-------------|
| `@latest` | *(default)* | Stable releases |
| `@next` | `@aeriondyseti/vector-memory-mcp@next` | Pre-releases (e.g. `3.0.0-beta.1`) |

```bash
# Install the pre-release channel
bun install -g @aeriondyseti/vector-memory-mcp@next

# Go back to stable
bun install -g @aeriondyseti/vector-memory-mcp@latest
```

> **Warning:** Pre-release versions may include breaking changes, incomplete features, or data migration requirements that haven't been finalized. Do not use them in production workflows you depend on.

---

## Migrating from 1.x (LanceDB)

Version 2.0 replaced LanceDB with SQLite (sqlite-vec) for storage. If you have existing data from 1.x, the server will detect it automatically and prompt you to migrate:

```bash
vector-memory-mcp migrate
```

This reads your LanceDB directory, writes a new SQLite file, and prints instructions to swap them. Your original data is preserved until you manually remove it.

**What changed:**
- Storage: LanceDB directory (~845 files) → single `.db` file
- Dependencies: 223MB (`@lancedb/lancedb` + `apache-arrow`) → 24KB (`sqlite-vec`)
- Runtime: Node.js support dropped, Bun required (for `bun:sqlite`)

---

## Development

```bash
git clone https://github.com/AerionDyseti/vector-memory-mcp.git
cd vector-memory-mcp
bun install

bun run test      # Run all tests
bun run dev       # Watch mode
bun run typecheck # Type checking
```

See [CHANGELOG.md](CHANGELOG.md) for release history and [plan/ideas.md](plan/ideas.md) for ideas under consideration.

---

## Contributing

Contributions welcome! See [issues](https://github.com/AerionDyseti/vector-memory-mcp/issues) for areas we'd love help with.

## License

MIT - see [LICENSE](LICENSE)

---

Built with [MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk), [sqlite-vec](https://github.com/asg017/sqlite-vec), and [Transformers.js](https://huggingface.co/docs/transformers.js)
