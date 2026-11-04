---
title: PDF ingestion
raised-by: Kevin
date: 2026-03-03
---
# PDF ingestion

`ingest_document` handles Markdown, plain text and JSON. The original design for document ingestion planned PDF
support "via optional dependency" as its second phase; `server/core/document-ingestion.service.ts` still parses no
PDF or office documents.
