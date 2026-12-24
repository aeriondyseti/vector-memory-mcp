#!/usr/bin/env bun
/**
 * SessionStart hook (matcher: "startup") for vector-memory plugin.
 *
 * Discovers the server, indexes conversations, and loads the latest waypoint.
 */

import { indexAndLoadWaypoint, withHookTimeout, runHook } from "./hooks-lib";

const HOOK_TIMEOUT = 45_000;

await runHook("session-start", async () => {
  await Bun.stdin.text();
  await withHookTimeout("session-start", HOOK_TIMEOUT, () =>
    indexAndLoadWaypoint("session-start")
  );
});
