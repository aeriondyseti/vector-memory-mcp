---
title: The manual checks were written for 2.0
where: docs/reference/manual-checks.md
source: docs migration 2026-11-03
date: 2026-11-03
---
# The manual checks were written for 2.0

`docs/reference/manual-checks.md` (formerly MANUAL_SMOKE_TEST.md in docs/, moved unedited) is the 2.0 checklist. Parts
no longer match the product: it assumes a repo-local `.vector-memory/` database (3.0 moved everything to one global
store), tests the plugin as the old `cc-plugins` plugin rather than `plugin/` from the `aeriondyseti-plugins`
marketplace, has a 1.x LanceDB
migration section written for the 2.0 upgrade, and doesn't cover the 3.x plugin's automatic
checkpoints (compaction, `/clear`, `/exit`) or file-memory sync, which `claude plugin test plugin` covers only with
fakes.

## Why it waits

Rewriting it needs a pass through the real product; nothing runs it automatically.
