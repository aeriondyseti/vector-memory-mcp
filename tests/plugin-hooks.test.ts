import { describe, expect, test } from "bun:test";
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
