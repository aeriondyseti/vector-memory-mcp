---
title: Offer to import file-based memories on first run
raised-by: Kevin
date: 2026-10-16
---
# Offer to import file-based memories on first run

The first time the plugin starts (no record of having asked), find existing Claude Code file-based memories
(`~/.claude*/projects/*/memory/*.md`, skipping `MEMORY.md`) and ask whether to import them into vector memory, using
the same mapping as file-memory sync (`file-memory:<path>` key, `description` + body → content, `metadata.type` →
type). Remember the answer so it is asked once.
