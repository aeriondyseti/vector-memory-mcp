---
title: Treat a git worktree as its main repository's project
raised-by: Kevin
date: 2026-10-16
---
# Treat a git worktree as its main repository's project

The server's project is its working directory, so a session started in a worktree
(`<repo>/.claude/worktrees/<name>`) files and searches under the worktree path, while file-memory sync files under
the main repository's root (where Claude Code keeps the shared memory folder). Deriving the server's project from
the git main working tree would make `scope: "project"` and the current-project boost find synced file memories
from any worktree, and stop memories from being stranded under deleted worktree paths.

Catch: waypoints are keyed per project, so worktrees of one repo would share one waypoint and parallel tasks in
separate worktrees would overwrite each other's; waypoints would need their own key (e.g. per worktree or per
branch). Existing rows filed under worktree paths would need a migration or an alias.

Work on it exists on the remote branch `worktree-spec-worktree-project` (not merged): a spec, a probed and tested
server-side project resolver, and the plugin leaving file memories' project to the server.
