---
title: Remove the leftover own-marketplace code
where: .claude-plugin/schemas/plugin.schema.json
source: Kevin
date: 2026-11-03
---
# Remove the leftover own-marketplace code

**Remove the leftover own-marketplace code** (Kevin, 2026-11-03): the plugin is listed only in the
`aeriondyseti-plugins` marketplace now (this repo's own was retired in 3.1.0), so nothing here should still serve or
describe a marketplace of its own. Candidates: the root `.claude-plugin/schemas/plugin.schema.json` (check whether
`plugin/.claude-plugin/plugin.json` still points at it), the README's "Installed from the old `vector-memory-mcp`
marketplace?" switch note, and the marketplace wording in `scripts/sync-version.ts` and CLAUDE.md's "Plugin &
Marketplace". Keep the release steps that pin the entry in `aeriondyseti-plugins`. Parked here until the repo moves
to the new docs workflow.

Since the docs migration, CLAUDE.md's "Plugin & Marketplace" section lives in `AGENTS.md` (the plugin and
marketplace rules and the folder tree).

## Why it waits

It was parked until the docs migration, which is now done; nothing else holds it back.
