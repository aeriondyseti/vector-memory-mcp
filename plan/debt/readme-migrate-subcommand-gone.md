---
title: README's 1.x migration section names a subcommand that no longer exists
where: README.md
source: docs migration 2026-11-03
date: 2026-11-03
---
# README's 1.x migration section names a subcommand that no longer exists

README's "Migrating from 1.x (LanceDB)" tells users to run `vector-memory-mcp migrate`, but `server/index.ts` has no
`migrate` subcommand any more (only `warmup` and `consolidate`). Today a legacy LanceDB directory at the database
path is moved aside on startup (`relocateLegacyLanceDir` in `server/core/connection.ts`) and a fresh SQLite database
is created; repo-local LanceDB stores are imported by `consolidate`, which shells out to `scripts/lancedb-extract.ts`.

## Why it waits

Found by the docs migration, which doesn't change product docs beyond moved paths.
