---
title: Scheduled memory consolidation
raised-by: Kevin
date: 2026-03-03
# trigger: the consolidation core is stable (the original design's condition)
---
# Scheduled memory consolidation

`consolidate_memories` (decay, cluster and merge, forget) runs only when called. The original design said it would
start manual-only and that scheduling (it named node-cron) could be added once the core was stable.
