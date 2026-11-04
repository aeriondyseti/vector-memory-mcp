---
title: A maintenance tool that audits memory types
raised-by: Kevin
date: 2026-03-03
---
# A maintenance tool that audits memory types

Memory types are validated only on new writes through `store_memories`; memories stored earlier with a free-form
`metadata.type` stay readable, and an unrecognized type is scored as `observation`. The type taxonomy's design
suggested an `audit_memory_types` maintenance tool that scans the store and reports non-conforming types.
