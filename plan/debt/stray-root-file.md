---
title: A stray tracked file named "&1" at the root
where: "&1"
source: docs migration 2026-11-03
date: 2026-11-03
---
# A stray tracked file named "&1" at the root

A file named `&1` is tracked at the repository root. It holds the colored output of a `bunx tsc --noEmit` run: a
shell redirection typed as `> &1` instead of `2>&1` wrote it. Nothing reads it.

## Why it waits

The docs migration changes docs and tooling only; deleting it is a one-line commit for any later task.
