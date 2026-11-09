# vector-memory-mcp

## What this is

`@aeriondyseti/vector-memory-mcp`: a local-first MCP server that gives AI assistants semantic memory (SQLite with
vector, FTS5 and graph search, local ONNX embeddings, one global store shared by every project), plus a Claude Code
plugin in `plugin/` with hooks, automatic waypoint checkpoints and skills. Published on npm and listed in the
`aeriondyseti-plugins` marketplace; at 3.x and in use, released through hosted CI. Code from before this process was
not reviewed under it. The full picture is in `docs/design.md`.

## Where things are

```
server/          the MCP server: core (storage, search, graph, services), transports (MCP stdio, HTTP/SSE), config
plugin/          the Claude Code plugin, self-contained: manifest, .mcp.json, hooks (scripts and mods), skills
scripts/         test runner, warmup, smoke test, benchmark writers, sync-version, LanceDB extraction
tests/           bun:test suites; tests/benchmark/ holds the quality benchmark datasets and runner
.github/         CI (ci.yml) and tag-triggered publishing (publish.yml)
.claude-plugin/  a local JSON Schema for plugin.json
plan/            work that comes and goes; `ls plan/` shows which form it is in (the `planning` skill)
docs/            what is in force or true now: design.md (design and glossary), manual-checks.md
CHANGELOG.md     what was done; [Unreleased] first
BENCHMARKS.md    search-quality results, written by the benchmark scripts
INSTALL.md       for people: a local setup to try the server
```

One component: the npm package (`server/`) and the plugin (`plugin/`) share one version and one changelog.

## Commands

The full check (needs no keys, model calls, GPUs or live sessions; the first run downloads the embedding and
reranker models from Hugging Face into the model cache, as `bun install`'s postinstall warmup does):

```
bun install --frozen-lockfile
bun install --cwd plugin --frozen-lockfile --ignore-scripts
bun run typecheck
bun run test
claude plugin test plugin
```

`bun run test` runs every suite except the benchmarks, through `scripts/test-runner.ts` (it preloads the embedding
model and survives Bun's post-test crash). `bun run test:quick` (plain `bun test`) skips the model-dependent tests;
`bun test tests/<file>.test.ts` runs one file. `claude plugin test plugin` runs the plugin's mod tests with Claude
Code's own harness (not `bun:test`); CI doesn't run it. Others: `bun run dev` (watch), `bun run test:coverage`,
`bun run warmup` (download the models), `bun run install:plugin` (the plugin's dependencies, needed for typecheck).
Most tests need the preload `tests/preload.ts` (it loads the embedding model); shared helpers are in
`tests/utils/test-helpers.ts`.

Live checks (opt-in, kept apart from the full check):

```
bun run benchmark            the search-quality guard (below); probabilistic, so not in bun run test or CI
bun run benchmark:update     appends a new averaged section to BENCHMARKS.md
bun run benchmark:graph      graph lane off vs on; --write adds it to BENCHMARKS.md
bun run smoke                spawns a real server in a temp dir and drives its HTTP API
docs/manual-checks.md        by hand, against Claude Code (written for 2.0)
```

## Rules for working here

Code:
- **Bun, not Node.js.** The server uses `bun:sqlite` native bindings; don't use Node-specific APIs. The package runs
  its TypeScript source directly, with no build step.
- **`plugin/` never imports from `server/`.** Claude Code copies only `plugin/` to the user's machine, so it stays
  self-contained: utilities it shares with the server (ANSI codes, icons, message builders) are duplicated in
  `plugin/hooks/scripts/hooks-lib.ts`; npm packages the hooks need go in `plugin/package.json` and
  `plugin/bun.lock`, never the root `package.json`. Keep `plugin/` free of `bunfig.toml` and of Yarn or pnpm
  lockfiles: either makes Claude Code skip the dependency install.
- **Mods** (`plugin/hooks/mods/`) run inside Claude Code's mod environment, not Bun or Node: no Node or Bun APIs;
  everything outside the module goes through the engine interface `$`. A failure degrades to the default behaviour
  and never blocks the person. Pure helpers live in their own files (such as `checkpoint.ts`); code that calls `$`
  stays in `index.ts`. Their tests use `claude-code/testing` and run with `claude plugin test plugin`.
- **One global store.** All data lives in `~/.vector-memory/memories.db`, shared by every project; every memory is
  tagged with its `project` (`normalizeProject()` in `server/core/project.ts`). Repo-local databases stay available
  through `--db-file` / `VECTOR_MEMORY_DB_PATH`.
- **Project filters are pre-filters.** `search_memories` defaults to `scope: "all"` (current project boosted);
  `scope: "project"` restricts to the repo. Project filters go into KNN and FTS candidate selection: never
  post-filter a global top-K.
- **Waypoints are keyed per project** (`wp:<sha256 of normalized path>`), with deliberately no global `UUID_ZERO`
  copy: in a shared database it would be last-writer-wins across projects.
- **Multi-process safety.** `busy_timeout` is set before the WAL switch; the legacy vec0 cleanup runs only behind a
  read-only probe and an exclusive lock; non-idempotent migrations are gated by `PRAGMA user_version` inside
  `BEGIN IMMEDIATE`.
- **MCP array arguments** may arrive as JSON strings: read them with `asArray()` from
  `server/transports/mcp/handlers.ts`.
- **Configuration is CLI-argument driven** (`server/config/index.ts`). The only environment variables are
  `VECTOR_MEMORY_DEBUG` and the few that mirror a flag (`VECTOR_MEMORY_DB_PATH`, `VECTOR_MEMORY_HTTP_PORT`,
  `VECTOR_MEMORY_RERANK`). Debug logging is on for any pre-release version (`X.Y.Z-*`) or with
  `VECTOR_MEMORY_DEBUG=1`.
- **The benchmark guard.** `bun run benchmark` (`tests/benchmark.test.ts`) holds search quality to minimum MRR and
  recall floors on the general dataset, and holds the graph lane to not costing the original queries while lifting
  multi-hop recall. Because it is probabilistic it is kept out of `bun run test` and CI, so run it for any change to
  search, ranking, fusion, reranking or embeddings. Benchmarks close their database before cleanup (Windows file
  locks).
- **Style:** files kebab-case (`memory.service.ts`); classes PascalCase; functions and methods camelCase; constants
  SCREAMING_SNAKE_CASE (object dictionaries used as namespaces, such as `ansi`, stay camelCase). Relative imports
  carry no `.js` extension (Bundler resolution); `import type` for type-only imports. No JSDoc tags: types are the
  documentation, and short comments say why. No `console.log` except server startup messages. No linter or
  formatter is run; follow the existing patterns.

Versions and releases:

- **Semver, tagged `vX.Y.Z`; 3.x, in use, so MAJOR breaks a surface named in design.md's Public API.**
  `package.json` is the single source of the version; `plugin/.claude-plugin/plugin.json` follows it. Changes
  collect under `## [Unreleased]` with no version; a release, its version and its tag are cut only on Kevin's word.
- **The release gate is `.github/workflows/publish.yml`,** triggered by pushing a `v*` tag: it checks the tag equals
  `package.json`, requires a stable tag to be on `main` and `CHANGELOG.md` to have its `## [X.Y.Z]` section, runs
  the tests and typecheck, publishes to npm with provenance and creates the GitHub Release from the changelog
  section. Nothing publishes on a branch push.
- **Stable releases go through plugin-kit**, with `aeriondyseti-plugins` cloned beside this repo, on a
  `release/<X.Y.Z>` branch, after the release's notes are under `## [Unreleased]`:

  ```
  bun scripts/sync-version.ts          # refresh hook-kit in plugin/bun.lock; commit it if it changed
  npx @aeriondyseti/plugin-kit release <patch|minor|major> --plugin plugin \
    --marketplace ../aeriondyseti-plugins/.claude-plugin/marketplace.json
  ```

  `plugin-kit release` bumps `package.json` and `plugin.json` by the same kind (pass `patch|minor|major`, never an
  explicit version, so both move together), cuts `[Unreleased]` into `## [X.Y.Z] - <date>`, commits
  `Release X.Y.Z`, tags `vX.Y.Z`, and pins the `vector-memory` entry's `ref`, `sha` and `version` in the
  marketplace. It never pushes. Then add the new version's link reference at the foot of `CHANGELOG.md` and commit
  it on the release branch (every tag has one). Kevin's shared `changelog-links` script, which is not in this repo,
  writes them: it compares each version with the tag before it, pre-releases included, and rewrites every link, so
  check that each compare link starts at the previous stable release, and fix any it points at a pre-release. Then,
  with Kevin's word: push the branch, merge its PR with a merge commit, `git push origin vX.Y.Z` (publishes to npm
  `@latest`), and only then commit and push the pinned `marketplace.json` in aeriondyseti-plugins.
- **The plugin repo goes first.** Push this repo (merge and tag) before committing and pushing the updated
  `marketplace.json`, and never edit marketplace entries by hand: `plugin-kit release` writes them.
- **Pre-releases are `vX.Y.Z-rc.N`, nothing else** (the older `-dev.N` and bare `-rc` tags, and the `-alpha.N` npm
  versions, are retired; `publish.yml`'s comment still gives `-beta.1` as its example), cut in order, and go to npm
  `@next` from any branch; they are never added to the marketplace:
  `npm version X.Y.Z-rc.N && git push --follow-tags` (the push needs Kevin's word).
- **`scripts/sync-version.ts` runs as npm's `version` hook:** `npm version` bumps `package.json`, then the hook
  stamps `plugin/.claude-plugin/plugin.json`, refreshes `@aeriondyseti/hook-kit` in `plugin/` and stages both, so
  they land in the version commit. Before a stable plugin-kit release, run it on its own. It takes an optional
  explicit version argument; without one it reads `package.json`.

## Git

- Trunk: `main` (protected: the CI test check must pass). A branch is named by the piece of work it holds
  (`feat/<slug>`, `fix/<slug>`, `docs/<slug>`, `chore/<slug>`); the branch is the claim. Releases use
  `release/<X.Y.Z>` branches.
- Container layout: the repo's folder holds the bare repository, the trunk's worktree `main/` and one worktree per
  branch in progress, named like its branch. Never a worktree inside a checkout (`.claude/worktrees/` is gitignored
  in case a harness makes one).
- Integration: a pull request merged with a merge commit; never squash (a squash would leave the tagged release
  commit off `main`). The merge commit's body carries the review. One merge into the trunk at a time; CI runs the
  installs, typecheck and tests on every PR and on `main` after the merge. Releases tag before the merge:
  `plugin-kit release` tags on the `release/<X.Y.Z>` branch, and the gate is `publish.yml`, which runs the tests
  and typecheck on exactly the tagged commit and refuses a stable tag that isn't on `main`, so the tag is pushed
  only after the merge.
- Commits: a Conventional Commits subject (`feat:`, `fix:`, `docs:`, `chore:` …) and these trailers:

  ```
  Task: <slug>
  Agent: claude-code/<label>
  ```
- Versions: semver, tagged `vX.Y.Z`. 3.x: in use. A release, its version and its tag are cut only on Kevin's word,
  by the release steps above.
- Never push, release, tag or delete a branch without Kevin's word.