/**
 * Run with: claude plugin test plugin
 */

import { describe, expect, mock, test } from "claude-code/testing";
import type { On } from "claude-code";
import { ANSWER, findWaypointContext, formatWaypointContext, loadQuestion } from "./checkpoint.ts";

const NOW = Date.parse("2026-10-06T12:00:00.000Z");

const WAYPOINT =
  "## Session Waypoint (Updated: 2026-10-06T10:00:00.000Z | Branch: feat/x | Project: /repo)\n\n" +
  "# Waypoint\n\nBuilding the thing.";

const OTHER_CONTEXT = "Some other hook's context.";

const SAVED_WAYPOINT = "# Waypoint - /repo\n**Date:** 2026-10-06 11:00 | **Branch:** feat/y\n\n## Summary\nNewer.";

/** What Claude Code's session file says; `null` when it can't be read. */
interface Session {
  file: { kind: string; unwatched?: true } | null;
  env: Record<string, string>;
  // The running Claude Code version; `null` when it can't be read.
  version: string | null;
  // The Claude Code versions seen to write `unwatched`.
  seenIn: string[];
  // What happens while the first prompt waits for the session to be opened.
  onSleep: () => void;
  // What happens while the waypoint is read.
  onFetch: () => void;
}

const VERSION = "2.1.358";
const JOB_ENV = { CLAUDE_JOB_DIR: "/home/u/.claude/jobs/1a2b3c4d" };
const terminal = (): Session => ({ file: { kind: "interactive" }, env: {}, version: VERSION, seenIn: [], onSleep: () => {}, onFetch: () => {} });
const background = (): Session => ({
  file: { kind: "bg", unwatched: true },
  env: JOB_ENV,
  version: VERSION,
  seenIn: [],
  onSleep: () => {},
  onFetch: () => {},
});

/** Someone opens the background session. */
function open(session: Session): void {
  session.file = { kind: "bg" };
}

interface Harness {
  /** Questions put to the person. */
  asked: string[];
  /** The context that entered with each prompt. */
  entered: (readonly string[])[];
}

/**
 * Stand in for the engine: classic SessionStart hooks that load `context`, a
 * session drawn on `surfaces`, whose session file says `session`, and a person
 * who answers each question with the next of `answers` (`null` dismisses). Also
 * answers what a /clear needs, and records what enters with each prompt.
 */
function harness(
  on: On,
  session: Session,
  {
    context = [OTHER_CONTEXT, WAYPOINT],
    surfaces = ["terminal"] as const as readonly "terminal"[],
    answers = [] as (string | null)[],
  } = {}
): Harness {
  const asked: string[] = [];
  const entered: (readonly string[])[] = [];

  on("classic.SessionStart", () => ({ additionalContext: context }));
  mock.env(on, session.env);
  mock.store(on, Object.fromEntries(session.seenIn.map((version) => [`writesUnwatched:${version}`, true])));
  on("session.version", () => {
    if (session.version === null) throw new Error("no version");
    return { value: { version: session.version } };
  });
  on("process.hookEnv", () => ({ value: { CLAUDE_PID: "42" } }));
  on("session.info", () => ({ value: { transcriptPath: "/home/u/.claude/projects/-repo/abc.jsonl" } }));
  on("fs.read", (_$, e) => {
    if (session.file === null || !/[\\/]sessions[\\/]42\.json$/.test(e.path)) throw new Error("ENOENT");
    return { value: JSON.stringify(session.file) };
  });
  on("clock.sleep", () => {
    session.onSleep();
    return { value: undefined };
  });
  on("prompt.submit", (_$, e) => {
    entered.push(e.context ?? []);
    return { text: e.text };
  });
  on("session.surfaces", () => ({ value: surfaces }));
  on("tool.call", { tool: "AskUserQuestion" }, (_$, e) => {
    const question = e.questions[0]?.question ?? "";
    asked.push(question);
    const answer = answers.shift() ?? null;
    if (answer === null) return { deny: "dismissed" };
    return { result: { questions: e.questions, answers: { [question]: answer } } } as never;
  });

  // What a /clear before the start needs.
  on("session.turns", () => ({ value: 3 }));
  on("mcp.connect", () => ({ value: { isConnected: true, server: "vector-memory" } }));
  on("model.fork", () => ({
    value: {
      isAnswered: true as const,
      text: '{"summary": "s", "memories": []}', // a waypoint or memories draft
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    },
  }));
  on("mcp.call", (_$, e) => {
    if (e.tool === "get_waypoint") session.onFetch();
    const text = e.tool === "get_waypoint" ? SAVED_WAYPOINT : "ok";
    return { value: { content: [{ type: "text", text }], isError: false } };
  });
  on("command.run", () => ({ text: "cleared" }));

  return { asked, entered };
}

describe("session start helpers", () => {
  test("finds the waypoint among the hooks' context", async () => {
    expect(findWaypointContext([OTHER_CONTEXT, WAYPOINT])).toBe(1);
    expect(findWaypointContext([OTHER_CONTEXT])).toBe(-1);
    expect(findWaypointContext(undefined)).toBe(-1);
  });

  test("asks with the waypoint's age and branch", async () => {
    expect(loadQuestion(WAYPOINT, NOW)).toBe(
      "Load the waypoint saved 2h ago (feat/x) into this session?"
    );
    expect(loadQuestion("## Session Waypoint (Updated: bogus)\n\nx", NOW)).toBe(
      "Load the waypoint last saved into this session?"
    );
  });
});

describe("loading at session start (ask)", () => {
  test("keeps the waypoint when the person loads it", async ($, on) => {
    const h = harness(on, terminal(), { answers: [ANSWER.load] });

    const started = await $.classic.SessionStart({ source: "startup" });

    expect(h.asked.length).toBe(1);
    expect(started.additionalContext).toEqual([OTHER_CONTEXT, WAYPOINT]);
  });

  test("drops only the waypoint when the person starts fresh", async ($, on) => {
    const h = harness(on, terminal(), { answers: [ANSWER.fresh] });

    const started = await $.classic.SessionStart({ source: "clear" });

    expect(h.asked.length).toBe(1);
    expect(started.additionalContext).toEqual([OTHER_CONTEXT]);
  });

  test("keeps the waypoint when the question is dismissed", async ($, on) => {
    harness(on, terminal(), { answers: [null] });

    const started = await $.classic.SessionStart({ source: "startup" });

    expect(started.additionalContext).toEqual([OTHER_CONTEXT, WAYPOINT]);
  });

  test("does not ask when there is no waypoint", async ($, on) => {
    const h = harness(on, terminal(), { context: [OTHER_CONTEXT] });

    await $.classic.SessionStart({ source: "startup" });

    expect(h.asked).toEqual([]);
  });

  test("does not ask on resume or compaction", async ($, on) => {
    const h = harness(on, terminal());

    await $.classic.SessionStart({ source: "resume" });
    await $.classic.SessionStart({ source: "compact" });

    expect(h.asked).toEqual([]);
  });

  test("starts fresh without asking when nobody is there (-p, SDK)", async ($, on) => {
    const h = harness(on, terminal(), { surfaces: [] });

    const started = await $.classic.SessionStart({ source: "startup" });

    expect(h.asked).toEqual([]);
    expect(started.additionalContext).toEqual([OTHER_CONTEXT]);
  });

  test("starts fresh without asking in a new background session", async ($, on) => {
    const h = harness(on, background());

    const started = await $.classic.SessionStart({ source: "startup" });

    expect(h.asked).toEqual([]);
    expect(started.additionalContext).toEqual([OTHER_CONTEXT]);
  });

  test("asks after a /clear in a background session someone has open", async ($, on) => {
    const session = background();
    const h = harness(on, session, { answers: [ANSWER.load] });

    await $.classic.SessionStart({ source: "startup" });
    open(session);
    const started = await $.classic.SessionStart({ source: "clear" });

    expect(h.asked.length).toBe(1);
    expect(started.additionalContext).toEqual([OTHER_CONTEXT, WAYPOINT]);
  });

  test("asks after a /clear in a background session that was open from its start (reopened)", async ($, on) => {
    const h = harness(on, { ...background(), file: { kind: "bg" }, seenIn: [VERSION, "2.1.400"] }, { answers: [ANSWER.load] });

    await $.classic.SessionStart({ source: "resume" });
    await $.classic.SessionStart({ source: "clear" });

    expect(h.asked.length).toBe(1);
  });

  test("starts fresh after a /clear in a background session nobody has open", async ($, on) => {
    const h = harness(on, background());

    const started = await $.classic.SessionStart({ source: "clear" });

    expect(h.asked).toEqual([]);
    expect(started.additionalContext).toEqual([OTHER_CONTEXT]);
  });

  test("asks in a terminal session started from a background session's shell", async ($, on) => {
    const h = harness(on, { ...terminal(), env: JOB_ENV }, { answers: [ANSWER.load] });

    await $.classic.SessionStart({ source: "startup" });

    expect(h.asked.length).toBe(1);
  });

  test("asks in a terminal session whose file can't be read", async ($, on) => {
    const h = harness(on, { ...terminal(), file: null }, { answers: [ANSWER.load] });

    await $.classic.SessionStart({ source: "startup" });

    expect(h.asked.length).toBe(1);
  });

  test("loads without asking after a /clear with nobody to ask (SDK)", async ($, on) => {
    const h = harness(on, terminal(), { surfaces: [] });

    const started = await $.classic.SessionStart({ source: "clear" });

    expect(h.asked).toEqual([]);
    expect(started.additionalContext).toEqual([OTHER_CONTEXT, WAYPOINT]);
  });

  test("does not ask again for a waypoint just saved at /clear", async ($, on) => {
    const h = harness(on, terminal(), { answers: [ANSWER.save] });

    await $.command.run({
      command: "clear",
      args: "",
      origin: { kind: "composer" },
      presentation: { isFullscreen: false, columns: 120 },
    });
    const started = await $.classic.SessionStart({ source: "clear" });

    expect(h.asked.length).toBe(1); // the /clear question alone
    expect(started.additionalContext).toEqual([OTHER_CONTEXT, WAYPOINT]);
  });

  test("still asks after /clear saved memories only (the waypoint is an older one)", async ($, on) => {
    const h = harness(on, terminal(), { answers: [ANSWER.memories, ANSWER.fresh] });

    await $.command.run({
      command: "clear",
      args: "",
      origin: { kind: "composer" },
      presentation: { isFullscreen: false, columns: 120 },
    });
    const started = await $.classic.SessionStart({ source: "clear" });

    expect(h.asked.length).toBe(2);
    expect(started.additionalContext).toEqual([OTHER_CONTEXT]);
  });
});

describe("loading at session start (other modes)", () => {
  test("always: loads without asking", { options: { loadCheckpoint: "always" } }, async ($, on) => {
    const h = harness(on, terminal());

    const started = await $.classic.SessionStart({ source: "startup" });

    expect(h.asked).toEqual([]);
    expect(started.additionalContext).toEqual([OTHER_CONTEXT, WAYPOINT]);
  });

  test("always: a new background session still starts fresh", { options: { loadCheckpoint: "always" } }, async ($, on) => {
    const h = harness(on, background());

    const started = await $.classic.SessionStart({ source: "startup" });

    expect(h.asked).toEqual([]);
    expect(started.additionalContext).toEqual([OTHER_CONTEXT]);
  });

  test("always: -p still starts fresh", { options: { loadCheckpoint: "always" } }, async ($, on) => {
    const h = harness(on, terminal(), { surfaces: [] });

    const started = await $.classic.SessionStart({ source: "startup" });

    expect(h.asked).toEqual([]);
    expect(started.additionalContext).toEqual([OTHER_CONTEXT]);
  });

  test("never: drops the waypoint without asking", { options: { loadCheckpoint: "never" } }, async ($, on) => {
    const h = harness(on, terminal());

    const started = await $.classic.SessionStart({ source: "startup" });

    expect(h.asked).toEqual([]);
    expect(started.additionalContext).toEqual([OTHER_CONTEXT]);
  });
});

describe("a new background session's first prompt", () => {
  const OFFERED = "Load the waypoint saved 1h ago (feat/y) into this session?";

  test("offers the newest waypoint when someone has the session open", async ($, on) => {
    const session = background();
    const h = harness(on, session, { answers: [ANSWER.load] });

    await $.classic.SessionStart({ source: "startup" });
    open(session);
    await $.prompt.submit({ text: "Do the thing." });
    await $.prompt.submit({ text: "And another." });

    expect(h.asked.length).toBe(1);
    expect(h.asked[0]).toContain("(feat/y)");
    expect(h.entered[0]?.length).toBe(1);
    expect(h.entered[0]?.[0]).toContain("Newer.");
    expect(h.entered[1]).toEqual([]);
  });

  test("words the question from the saved waypoint", async () => {
    expect(loadQuestion(formatWaypointContext(SAVED_WAYPOINT), NOW)).toBe(OFFERED);
    expect(loadQuestion(formatWaypointContext("no date line"), NOW)).toBe("Load the waypoint last saved into this session?");
  });

  test("enters alone when the person starts fresh", async ($, on) => {
    const session = background();
    const h = harness(on, session, { answers: [ANSWER.fresh] });

    await $.classic.SessionStart({ source: "startup" });
    open(session);
    await $.prompt.submit({ text: "Do the thing." });

    expect(h.asked.length).toBe(1);
    expect(h.entered).toEqual([[]]);
  });

  test("waits a moment for a session that is being opened", async ($, on) => {
    const session = background();
    session.onSleep = () => open(session);
    const h = harness(on, session, { answers: [ANSWER.load] });

    await $.classic.SessionStart({ source: "startup" });
    await $.prompt.submit({ text: "Do the thing." });

    expect(h.asked.length).toBe(1);
  });

  test("never asks when the session is left while the waypoint is read", async ($, on) => {
    const session = background();
    session.onFetch = () => {
      session.file = { kind: "bg", unwatched: true };
    };
    const h = harness(on, session);

    await $.classic.SessionStart({ source: "startup" });
    open(session);
    await $.prompt.submit({ text: "Do the thing." });

    expect(h.asked).toEqual([]);
    expect(h.entered).toEqual([[]]);
  });

  test("never asks when nobody has it open, nor when it is opened later", async ($, on) => {
    const session = background();
    const h = harness(on, session);

    await $.classic.SessionStart({ source: "startup" });
    await $.prompt.submit({ text: "Do the thing." });
    open(session);
    await $.prompt.submit({ text: "And another." });

    expect(h.asked).toEqual([]);
    expect(h.entered).toEqual([[], []]);
  });

  test("never asks when this Claude Code hasn't been seen to write `unwatched`", async ($, on) => {
    const h = harness(on, { ...background(), file: { kind: "bg" }, seenIn: ["2.1.300"] });

    await $.classic.SessionStart({ source: "startup" });
    await $.prompt.submit({ text: "Do the thing." });

    expect(h.asked).toEqual([]);
  });

  test("never asks when what was seen before can't be read", async ($, on) => {
    const h = harness(on, { ...background(), file: { kind: "bg" }, seenIn: [VERSION], env: {}, version: null });

    await $.classic.SessionStart({ source: "startup" });
    await $.prompt.submit({ text: "Do the thing." });

    expect(h.asked).toEqual([]);
  });

  test("never asks when a background session's file can't be read", async ($, on) => {
    const h = harness(on, { ...background(), file: null });

    await $.classic.SessionStart({ source: "startup" });
    await $.prompt.submit({ text: "Do the thing." });

    expect(h.asked).toEqual([]);
  });

  test("always: loads unasked when someone has it open", { options: { loadCheckpoint: "always" } }, async ($, on) => {
    const session = background();
    const h = harness(on, session);

    await $.classic.SessionStart({ source: "startup" });
    open(session);
    await $.prompt.submit({ text: "Do the thing." });

    expect(h.asked).toEqual([]);
    expect(h.entered[0]?.length).toBe(1);
  });

  test("never: offers nothing", { options: { loadCheckpoint: "never" } }, async ($, on) => {
    const session = background();
    const h = harness(on, session);

    await $.classic.SessionStart({ source: "startup" });
    open(session);
    await $.prompt.submit({ text: "Do the thing." });

    expect(h.asked).toEqual([]);
    expect(h.entered).toEqual([[]]);
  });

  test("a terminal session was asked at its start, so its first prompt isn't held", async ($, on) => {
    const h = harness(on, terminal(), { answers: [ANSWER.fresh] });

    await $.classic.SessionStart({ source: "startup" });
    await $.prompt.submit({ text: "Do the thing." });

    expect(h.asked.length).toBe(1);
    expect(h.entered).toEqual([[]]);
  });
});
