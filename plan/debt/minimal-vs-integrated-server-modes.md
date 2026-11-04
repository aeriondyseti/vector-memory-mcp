---
title: Separate "minimal" and "integrated" server modes
where: server/index.ts
source: Kevin
date: 2026-03-19
---
# Separate "minimal" and "integrated" server modes

Currently the server is a single configuration that exposes everything — pure MCP tools, HTTP/SSE transport,
conversation history indexing, waypoints, and hooks designed for the Claude Code plugin (`cc-plugins`). A "minimal"
mode would be a pure MCP server that any client uses as it pleases (just memory CRUD + search), while "integrated"
mode enables the full stack (HTTP server, conversation indexing, waypoint system, plugin hook support). This would
simplify the setup for users who just want semantic memory without the Claude Code integration surface, and make the
codebase boundary between core memory and integration features more explicit.

(`cc-plugins` was the plugin's earlier home; the plugin now lives in `plugin/` and is listed in the
`aeriondyseti-plugins` marketplace.)

## Why it waits

Not stated in the old roadmap; nobody has asked for a minimal mode yet.
