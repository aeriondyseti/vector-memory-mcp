/**
 * Run with: claude plugin test plugin
 */

import { describe, expect, test } from "claude-code/testing";
import { parseSessionFile, sessionFilePath } from "./presence.ts";

describe("session file", () => {
  test("lies in the config dir the transcript is under", async () => {
    expect(sessionFilePath("/home/u/.claude/projects/-repo/abc.jsonl", "42")).toBe("/home/u/.claude/sessions/42.json");
    expect(sessionFilePath("C:\\Users\\u\\.claude\\projects\\C--projects-x\\abc.jsonl", "42")).toBe(
      "C:\\Users\\u\\.claude/sessions/42.json"
    );
    expect(sessionFilePath("", "42")).toBe(null);
  });

  test("tells a terminal's session from a background one, watched or not", async () => {
    expect(parseSessionFile('{"kind":"interactive"}')).toEqual({ kind: "interactive" });
    expect(parseSessionFile('{"kind":"bg","unwatched":true}')).toEqual({ kind: "background", isWatched: false });
    expect(parseSessionFile('{"kind":"bg"}')).toEqual({ kind: "background", isWatched: true });
  });

  test("is unknown when it says neither", async () => {
    expect(parseSessionFile('{"kind":"other"}')).toEqual({ kind: "unknown" });
    expect(parseSessionFile('{"kind":"bg","unwatched":"yes"}')).toEqual({ kind: "unknown" });
    expect(parseSessionFile("{}")).toEqual({ kind: "unknown" });
    expect(parseSessionFile("null")).toEqual({ kind: "unknown" });
  });
});
