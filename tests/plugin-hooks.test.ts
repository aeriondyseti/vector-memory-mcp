import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import hooksConfig from "../plugin/hooks/hooks.json";

const PLUGIN_ROOT = join(import.meta.dir, "..", "plugin");

// Nothing listens here, so each hook reports an unreachable server.
const DEAD_SERVER_URL = "http://127.0.0.1:9";

const registrations = hooksConfig.hooks.SessionStart.flatMap(({ matcher, hooks }) =>
  hooks.map(({ command }) => ({ matcher, command }))
);

function scriptPath(command: string): string {
  const match = command.match(/^bun "\$\{CLAUDE_PLUGIN_ROOT\}\/(.+)"$/);
  if (!match?.[1]) throw new Error(`Unexpected hook command: ${command}`);
  return join(PLUGIN_ROOT, match[1]);
}

describe("SessionStart hooks", () => {
  // Claude Code compares a letters-only matcher with the source as a whole string.
  test("run in a new session and after /clear", () => {
    expect(registrations.map(({ matcher }) => matcher)).toEqual(["startup", "clear"]);
  });

  // Fails only on Bun versions that exit while a stdin read is pending (1.3.10, 1.4.5).
  test.each(registrations)("$matcher: stays running until it has reported", async ({ matcher, command }) => {
    const hook = Bun.spawn([process.execPath, scriptPath(command)], {
      env: { ...process.env, VECTOR_MEMORY_URL: DEAD_SERVER_URL },
      stdin: new Blob([JSON.stringify({ session_id: "test", source: matcher })]),
      stdout: "pipe",
    });

    const output = await new Response(hook.stdout).text();

    expect(await hook.exited).toBe(0);
    expect(JSON.parse(output).systemMessage).toContain("Server unreachable");
  });
});

describe("hooks-lib", () => {
  test("finds the new server although an old lockfile names another address", async () => {
    const project = mkdtempSync(join(tmpdir(), "hooks-lock-"));
    const lockPath = join(project, ".vector-memory", "server.lock");
    const writeLock = (port: number) => writeFileSync(lockPath, JSON.stringify({ port, pid: process.pid }));
    // Not this project's server: the hook has to have asked it before the new lock is written.
    const asked = Promise.withResolvers<void>();
    const stale = Bun.serve({
      port: 0,
      fetch: () => {
        asked.resolve();
        return new Response("not a memory server", { status: 500 });
      },
    });
    const server = Bun.serve({
      port: 0,
      fetch: (request) =>
        new URL(request.url).pathname === "/health"
          ? Response.json({ status: "ok", config: { historyEnabled: false, embeddingReady: true } })
          : Response.json({ error: "No waypoint found" }, { status: 404 }),
    });

    try {
      mkdirSync(join(project, ".vector-memory"));
      writeLock(stale.port!);
      const { VECTOR_MEMORY_URL: _, ...env } = process.env;
      const hook = Bun.spawn([process.execPath, join(PLUGIN_ROOT, "hooks/scripts/session-start.ts")], {
        cwd: project,
        env,
        stdin: new Blob(["{}"]),
        stdout: "pipe",
      });
      await asked.promise;
      writeLock(server.port!);

      expect(JSON.parse(await new Response(hook.stdout).text()).systemMessage).toContain("No waypoint found");
      expect(await hook.exited).toBe(0);
    } finally {
      server.stop(true);
      stale.stop(true);
      rmSync(project, { recursive: true, force: true });
    }
  }, 15_000);

  test("prints one result when the work goes on past the timeout", async () => {
    const script = `
      import { emitHookOutput, withHookTimeout } from ${JSON.stringify(join(PLUGIN_ROOT, "hooks/scripts/hooks-lib.ts"))};
      await withHookTimeout("test", 50, async () => {
        await Bun.sleep(400);
        emitHookOutput({ systemMessage: "late" });
      });
    `;
    const hook = Bun.spawn([process.execPath, "-e", script], { stdout: "pipe" });

    expect(JSON.parse(await new Response(hook.stdout).text()).systemMessage).toContain("Hook timed out");
    expect(await hook.exited).toBe(0);
  });
});
