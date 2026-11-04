---
title: server/core/migration.service.ts is imported by nothing
where: server/core/migration.service.ts
source: docs migration review 2026-11-03
date: 2026-11-03
confidence: 45
---
# server/core/migration.service.ts is imported by nothing

The old CLAUDE.md listed `migration.service.ts` as "Cross-format database migration", but no file in `server/`,
`scripts/` or `tests/` imports `MigrationService`. Repo-local imports go through `consolidation.service.ts`, and a
legacy LanceDB directory is moved aside by `relocateLegacyLanceDir` in `server/core/connection.ts`. It still ships in
the npm package (`files` includes `server/`).

## Why it waits

Deleting code is outside the docs migration; check nothing outside the repo imports it from the package first.
