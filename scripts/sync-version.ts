#!/usr/bin/env bun
/**
 * Sync the package version into the plugin manifest. Runs as npm's `version`
 * lifecycle hook (pre-releases), so what it writes is staged into the commit
 * that `npm version` creates. Stable releases go through plugin-kit, which
 * writes both versions itself (see AGENTS.md).
 *
 * Usage:
 *   bun scripts/sync-version.ts              # reads version from package.json
 *   bun scripts/sync-version.ts 3.0.0        # uses explicit version
 *
 * plugin/.mcp.json is not stamped: it always runs `@latest`. The plugin's
 * marketplace entry lives in aeriondyseti-plugins and is pinned by
 * `plugin-kit release`.
 */

import { readFileSync, writeFileSync } from "fs";
import { join } from "path";

const ROOT = join(import.meta.dir, "..");
const PKG_PATH = join(ROOT, "package.json");
const PLUGIN_PATH = join(ROOT, "plugin", ".claude-plugin", "plugin.json");

const explicit = process.argv[2];
const pkg = JSON.parse(readFileSync(PKG_PATH, "utf-8"));
const version: string = explicit ?? pkg.version;

// ── Stamp plugin.json ───────────────────────────────────────────────

const plugin = JSON.parse(readFileSync(PLUGIN_PATH, "utf-8"));
plugin.version = version;
writeFileSync(PLUGIN_PATH, JSON.stringify(plugin, null, 2) + "\n");

console.error(`Synced version ${version} → plugin.json`);
