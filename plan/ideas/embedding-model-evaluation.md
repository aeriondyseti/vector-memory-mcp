---
title: Evaluate larger and code-specific embedding models
raised-by: Kevin
date: 2026-03-26
---
# Evaluate larger and code-specific embedding models

The rest of the old roadmap's feature 30 ("Embedding Model Evaluation & Search Quality Investigation", listed as an
ongoing investigation). Already done, in 3.1.0: the fusion constant was retuned, a cross-encoder reranker was
added, and `EmbeddingsService` gained model profiles; the 384-d candidates evaluated (snowflake-arctic-embed-xs/-s,
bge-small-en-v1.5) did not clearly beat `Xenova/all-MiniLM-L6-v2`, so the default stayed.

Not yet evaluated: higher-dimension models (all-mpnet-base-v2 at 768-d, bge-base-en, gte-base, nomic-embed-text
v1/v1.5) and code-specific embedding models. Criteria from the original note: retrieval benchmarks, model size
(download and memory), speed relative to MiniLM-L6, performance on code and developer content, and ONNX
availability.

Migration concern: changing dimensions means re-embedding every stored memory (a background re-embedding migration
in `server/core/migrations.ts`) and recalibrating the similarity thresholds, so a same-dimension winner is
preferred.
