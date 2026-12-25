/**
 * Run with: claude plugin test plugin
 */

import { describe, expect, test } from "claude-code/testing";
import type { EngineInterface } from "claude-code";
import type { StatusLine } from "./session-start.ts";

type Drawn = string | { type: string; children?: readonly Drawn[] };

const raise = ($: EngineInterface, surface: "terminal" | "desktop", data: StatusLine) =>
  $.ui.render({
    plugin: "vector-memory",
    component: "status",
    requestId: "row:1",
    surface,
    props: { text: "Vector Memory: plain text", data },
  } as never) as Promise<unknown> as Promise<Exclude<Drawn, string>>;

const textOf = (node: Drawn): string => (typeof node === "string" ? node : (node.children ?? []).map(textOf).join(""));

/** The box's lines in a terminal. */
async function lines($: EngineInterface, data: StatusLine): Promise<string[]> {
  return ((await raise($, "terminal", data)).children ?? []).map(textOf);
}

describe("the status row", () => {
  test("is a titled box in a terminal", async ($) => {
    const [title, line, detail] = await lines($, { mark: "done", text: "Waypoint loaded", detail: "saved 1h ago" });

    expect(title).toContain("── Vector Memory ──");
    expect(line).toBe("  ✓ Waypoint loaded");
    expect(detail).toBe("    saved 1h ago");
  });

  test("marks a problem, and leaves out a missing detail", async ($) => {
    const drawn = await lines($, { mark: "problem", text: "Memory server not connected: off", detail: null });

    expect(drawn.length).toBe(3); // the two rules and the line between them
    expect(drawn[1]).toBe("  ! Memory server not connected: off");
  });

  test("is left to the app elsewhere", async ($, on) => {
    on("ui.render", ($, e) => {
      const { Text } = $.ui.resolve(e);
      return <Text>the app's own</Text>;
    });

    expect((await raise($, "desktop", { mark: "done", text: "Waypoint loaded", detail: null })).type).toBe("engine");
  });
});
