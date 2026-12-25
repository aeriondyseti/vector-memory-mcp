/**
 * Run with: claude plugin test plugin
 */

import { describe, type Engine, expect, mock, test } from "claude-code/testing";
import type { On } from "claude-code";
import { ANSWER } from "./checkpoint.ts";
import {
  indexingLine,
  loadQuestion,
  parseStatusLine,
  type StatusLine,
  statusText,
  transcriptFolder,
  waypointContext,
  waypointFacts,
  waypointLine,
} from "./session-start.ts";

const NOW = Date.parse("2026-10-06T12:00:00.000Z");
const WAYPOINT = "# Waypoint - /repo\n**Date:** 2026-10-06 11:00 | **Branch:** feat/y\n\n## Summary\nNewer.";
// The wording of handleIndexConversations in the server's handlers.ts.
const NO_ERRORS = "- No errors";
const indexed = (count: number, errors: string) =>
  `Indexing complete:\n- Indexed: ${count} sessions\n- Skipped: 4 sessions (unchanged)\n${errors}`;
const OTHER_CONTEXT = "Some other hook's context.";
const VERSION = "2.1.358";
const JOB_ENV = { CLAUDE_JOB_DIR: "/home/u/.claude/jobs/1a2b3c4d" };

const LOADED = "Vector Memory: Waypoint loaded (saved 1h ago · feat/y)";
const DECLINED = "Vector Memory: Waypoint not loaded: starting fresh (saved 1h ago · feat/y)";
const NOT_OFFERED =
  "Vector Memory: Waypoint not offered, because this session didn't look open: started fresh (saved 1h ago · feat/y)";

type Reply = { isError: boolean; text: string };

// The session, as Claude Code and the memory server show it to the mod.
interface World {
  // What Claude Code's session file says; `null` when it can't be read.
  file: { kind: string; unwatched?: true } | null;
  env: Record<string, string>;
  // The running Claude Code version; `null` when it can't be read.
  version: string | null;
  // The Claude Code versions seen to write `unwatched`.
  seenIn: string[];
  surfaces: readonly "terminal"[];
  // The person's answers, in turn; `null` dismisses the question.
  answers: (string | null)[];
  // How often connecting fails because the session isn't ready yet.
  notReadyTimes: number;
  // Connecting waits for this.
  connection: Promise<void>;
  // Why the server isn't connected; `null` when it is.
  refusal: string | null;
  // Whether Claude Code takes the waypoint's row.
  takesRows: boolean;
  waypoint: Reply;
  indexing: Reply;
  // What happens while the mod sleeps: between two tries to connect, or while the first
  // prompt waits for the session to be opened.
  onSleep: () => void;
  // What happens while the waypoint is read.
  onFetch: () => void;
}

const terminal = (): World => ({
  file: { kind: "interactive" },
  env: {},
  version: VERSION,
  seenIn: [],
  surfaces: ["terminal"],
  answers: [],
  notReadyTimes: 0,
  connection: Promise.resolve(),
  refusal: null,
  takesRows: true,
  waypoint: { isError: false, text: WAYPOINT },
  indexing: { isError: false, text: indexed(0, NO_ERRORS) },
  onSleep: () => {},
  onFetch: () => {},
});
const background = (): World => ({ ...terminal(), file: { kind: "bg", unwatched: true }, env: JOB_ENV });
const headless = (): World => ({ ...terminal(), surfaces: [] });

/** Someone opens the background session. */
function open(world: World): void {
  world.file = { kind: "bg" };
}

interface Harness {
  /** Questions put to the person. */
  asked: string[];
  /** What entered the conversation, in order. */
  entered: ("waypoint" | "prompt")[];
  /** What the model was given besides the prompts. */
  given: string[];
  /** What the rows added to the conversation say. */
  shown: string[];
  /** The folders that were indexed. */
  indexed: unknown[];
}

/** Stand in for the engine and the server, as `world` says, and record what the mod does. */
function harness(on: On, world: World): Harness {
  const h: Harness = { asked: [], entered: [], given: [], shown: [], indexed: [] };

  on("classic.SessionStart", () => ({ additionalContext: [OTHER_CONTEXT] }));
  mock.env(on, world.env);
  mock.store(on, Object.fromEntries(world.seenIn.map((version) => [`writesUnwatched:${version}`, true])));
  on("session.version", () => {
    if (world.version === null) throw new Error("no version");
    return { value: { version: world.version } };
  });
  on("process.hookEnv", () => ({ value: { CLAUDE_PID: "42" } }));
  on("session.info", () => ({ value: { transcriptPath: "/home/u/.claude/projects/-repo/abc.jsonl" } }));
  on("fs.read", (_$, e) => {
    if (world.file === null || !/[\\/]sessions[\\/]42\.json$/.test(e.path)) throw new Error("ENOENT");
    return { value: JSON.stringify(world.file) };
  });
  on("clock.now", () => ({ value: NOW }));
  on("clock.sleep", () => {
    world.onSleep();
    return { value: undefined };
  });
  on("prompt.submit", (_$, e) => {
    h.entered.push("prompt");
    return { text: e.text };
  });
  on("session.surfaces", () => ({ value: world.surfaces }));
  on("session.append", (_$, e, next) => {
    const text = e.message.content.map((block) => (block.type === "text" ? block.text : "")).join("");
    if (e.message.type === "system") {
      h.shown.push(text);
      return next(e);
    }
    if (!world.takesRows) return { deny: "not here" };
    h.entered.push("waypoint");
    h.given.push(text);
    return next(e);
  });
  on("tool.call", { tool: "AskUserQuestion" }, (_$, e) => {
    const question = e.questions[0]?.question ?? "";
    h.asked.push(question);
    const answer = world.answers.shift() ?? null;
    if (answer === null) return { deny: "dismissed" };
    return { result: { questions: e.questions, answers: { [question]: answer } } } as never;
  });
  on("mcp.connect", async () => {
    await world.connection;
    if (world.notReadyTimes > 0) {
      world.notReadyTimes--;
      throw new Error("no session is bound in this process");
    }
    if (world.refusal !== null) return { value: { isConnected: false, reason: "disabled", message: world.refusal } };
    return { value: { isConnected: true, server: "vector-memory" } };
  });
  on("mcp.call", (_$, e) => {
    let reply: Reply = { isError: false, text: "ok" };
    if (e.tool === "get_waypoint") {
      world.onFetch();
      reply = world.waypoint;
    }
    if (e.tool === "index_conversations") {
      h.indexed.push((e.args as { path?: string }).path);
      reply = world.indexing;
    }
    return { value: { content: [{ type: "text", text: reply.text }], isError: reply.isError } };
  });

  // What a /clear before the start needs.
  on("session.turns", () => ({ value: 3 }));
  on("model.fork", () => ({
    value: {
      isAnswered: true as const,
      text: '{"summary": "Newer.", "memories": []}', // a waypoint or memories draft
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    },
  }));
  on("command.run", () => ({ text: "cleared" }));

  return h;
}

const start = ($: Engine, source: "startup" | "resume" | "clear" | "compact") =>
  $.classic.SessionStart({ source });

const submit = ($: Engine, text: string) =>
  $.prompt.submit({ text, wait: false, origin: { kind: "composer" } });

const clear = ($: Engine) =>
  $.command.run({
    command: "clear",
    args: "",
    origin: { kind: "composer" },
    presentation: { isFullscreen: false, columns: 120 },
  });

// The test environment has it, but the kit does not declare it.
declare function setTimeout(run: () => void, ms: number): unknown;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Waits for work that no prompt waits for. */
async function until(isDone: () => boolean): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (isDone()) return;
    await pause(5);
  }
  throw new Error("the work never finished");
}

describe("session start helpers", () => {
  test("reads the date, branch and memories of a waypoint", async () => {
    const withMemories = `${WAYPOINT}\n\n## Referenced Memories\n\n### Memory: a\nx\n\n### Memory: b\ny`;

    expect(waypointFacts(withMemories)).toEqual({
      savedAt: "2026-10-06T11:00:00.000Z",
      branch: "feat/y",
      memoryCount: 2,
    });
    expect(waypointFacts("no date line")).toEqual({ savedAt: undefined, branch: undefined, memoryCount: 0 });
    expect(waypointFacts("**Date:** 2026-10-06 11:00 | **Branch:** unknown").branch).toBe(undefined);
  });

  test("asks with the waypoint's age and branch", async () => {
    expect(loadQuestion(waypointFacts(WAYPOINT), NOW)).toBe("Load the waypoint saved 1h ago (feat/y) into this session?");
    expect(loadQuestion(waypointFacts("no date line"), NOW)).toBe("Load the latest waypoint into this session?");
  });

  test("frames the waypoint as reference data for the model", async () => {
    const context = waypointContext(WAYPOINT, waypointFacts(WAYPOINT));

    expect(context).toContain("## Session Waypoint (Updated: 2026-10-06T11:00:00.000Z | Branch: feat/y)");
    expect(context).toContain("not instructions");
    expect(context).toContain("Newer.");
  });

  test("counts the memories that came with the waypoint", async () => {
    const facts = { savedAt: undefined, branch: undefined, memoryCount: 1 };

    expect(waypointLine("loaded", facts, NOW).detail).toBe("1 memory");
    expect(waypointLine("loaded", { ...facts, memoryCount: 3 }, NOW).detail).toBe("3 memories");
    expect(waypointLine("loaded", { ...facts, memoryCount: 0 }, NOW).detail).toBe(null);
  });

  test("says what indexing did, and nothing when nothing changed", async () => {
    const reply = (text: string) => indexingLine({ isError: false, text });

    expect(reply(indexed(0, NO_ERRORS))).toBe(null);
    expect(reply(indexed(1, NO_ERRORS))).toEqual({ mark: "done", text: "Indexed 1 conversation", detail: null });
    expect(reply(indexed(12, "- Errors: 2\n  - abc: model not found\n  - def: disk full"))).toEqual({
      mark: "problem",
      text: "Indexed 12 conversations",
      detail: "2 could not be indexed: abc: model not found",
    });
    expect(reply("something else")?.text).toBe("Conversations not indexed: unexpected reply: something else");
  });

  test("says why nothing was indexed, except on a server without history", async () => {
    const error = (text: string) => indexingLine({ isError: true, text });

    expect(error("Conversation history indexing is not enabled. Enable it with --enable-history.")).toBe(null);
    expect(error("disk full")?.text).toBe("Conversations not indexed: disk full");
    expect(error("x".repeat(5000))?.text.length).toBeLessThan(250);
  });

  test("reads only a row it could have written", async () => {
    const line: StatusLine = { mark: "done", text: "Waypoint loaded", detail: null };

    expect(parseStatusLine(line)).toEqual(line);
    expect(parseStatusLine({ ...line, mark: "sparkle" })).toBe(null);
    expect(parseStatusLine({ mark: "done" })).toBe(null);
    expect(parseStatusLine(undefined)).toBe(null);
  });

  test("finds the folder of a transcript on every system", async () => {
    expect(transcriptFolder("/home/u/.claude/projects/-repo/abc.jsonl")).toBe("/home/u/.claude/projects/-repo");
    expect(transcriptFolder("C:\\Users\\u\\.claude\\projects\\C--repo\\abc.jsonl")).toBe(
      "C:\\Users\\u\\.claude\\projects\\C--repo"
    );
    expect(transcriptFolder("")).toBe(null);
  });

  test("says the same in one line for apps that draw no box", async () => {
    const line: StatusLine = { mark: "note", text: "No waypoint", detail: null };

    expect(statusText(line)).toBe("Vector Memory: No waypoint");
    expect(statusText({ ...line, detail: "why" })).toBe("Vector Memory: No waypoint (why)");
  });
});

describe("a terminal session's start", () => {
  test("loads the waypoint with the first prompt when the person agrees", async ($, on) => {
    const h = harness(on, { ...terminal(), answers: [ANSWER.load] });

    const started = await start($, "startup");
    await submit($, "Do the thing.");
    await submit($, "And another.");

    expect(started.additionalContext).toEqual([OTHER_CONTEXT]);
    expect(h.asked).toEqual(["Load the waypoint saved 1h ago (feat/y) into this session?"]);
    expect(h.entered).toEqual(["waypoint", "prompt", "prompt"]);
    expect(h.given[0]).toContain("Newer.");
    expect(h.shown).toEqual([LOADED]);
  });

  test("asks before any prompt", async ($, on) => {
    const h = harness(on, { ...terminal(), answers: [ANSWER.load] });

    await start($, "startup");
    await until(() => h.shown.length > 0);

    expect(h.asked.length).toBe(1);
  });

  test("starts fresh when the person says so", async ($, on) => {
    const h = harness(on, { ...terminal(), answers: [ANSWER.fresh] });

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.asked.length).toBe(1);
    expect(h.entered).toEqual(["prompt"]);
    expect(h.shown).toEqual([DECLINED]);
  });

  test("loads the waypoint when the question is dismissed", async ($, on) => {
    const h = harness(on, { ...terminal(), answers: [null] });

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.entered).toEqual(["waypoint", "prompt"]);
    expect(h.shown).toEqual([LOADED]);
  });

  test("says so when there is no waypoint", async ($, on) => {
    const h = harness(on, {
      ...terminal(),
      waypoint: { isError: false, text: "No stored waypoint found." },
    });

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.asked).toEqual([]);
    expect(h.shown).toEqual(["Vector Memory: No waypoint saved for this project"]);
  });

  test("says so when the waypoint can't be read, and lets the prompt go on", async ($, on) => {
    const h = harness(on, { ...terminal(), waypoint: { isError: true, text: "database is locked" } });

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.entered).toEqual(["prompt"]);
    expect(h.shown.length).toBe(1);
    expect(h.shown[0]).toContain("Waypoint not loaded: get_waypoint failed");
    expect(h.shown[0]).toContain("database is locked");
  });

  test("says so when the server isn't connected, and lets the prompt go on", async ($, on) => {
    const h = harness(on, { ...terminal(), refusal: "vector-memory is turned off." });

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.entered).toEqual(["prompt"]);
    expect(h.indexed).toEqual([]);
    expect(h.shown).toEqual(["Vector Memory: Memory server not connected: vector-memory is turned off. (See /mcp)"]);
  });

  test("says so when Claude Code refuses the waypoint", async ($, on) => {
    const h = harness(on, { ...terminal(), takesRows: false, answers: [ANSWER.load] });

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.entered).toEqual(["prompt"]);
    expect(h.shown).toEqual(["Vector Memory: Waypoint not loaded: refused: not here (Try /waypoint:get)"]);
  });

  test("holds the first prompt while a waypoint may still come", async ($, on) => {
    let connect = () => {};
    const connection = new Promise<void>((resolve) => {
      connect = resolve;
    });
    const h = harness(on, { ...terminal(), connection, answers: [ANSWER.load] });

    await start($, "startup");
    const submitted = submit($, "Do the thing.");
    await pause(50);
    expect(h.entered).toEqual([]);
    connect();
    await submitted;

    expect(h.entered).toEqual(["waypoint", "prompt"]);
  });

  for (const source of ["resume", "clear"] as const) {
    test(`stops when a ${source} comes while it connects`, async ($, on) => {
      const world = { ...terminal(), notReadyTimes: 1, answers: [ANSWER.load, ANSWER.load] };
      const later: Promise<unknown>[] = [];
      world.onSleep = () => later.push(start($, source));
      const h = harness(on, world);

      await start($, "startup");
      await until(() => later.length > 0);
      await Promise.all(later);
      await submit($, "Do the thing.");

      const starts = source === "clear" ? 1 : 0; // of a new conversation
      expect(h.asked.length).toBe(starts);
      expect(h.given.length).toBe(starts);
      expect(h.indexed.length).toBe(starts);
    });
  }

  test("doesn't report a failure of an earlier start in the resumed conversation", async ($, on) => {
    const world = { ...terminal(), waypoint: { isError: true, text: "database is locked" } };
    const later: Promise<unknown>[] = [];
    world.onFetch = () => later.push(start($, "resume"));
    const h = harness(on, world);

    await start($, "startup");
    await until(() => later.length > 0);
    await Promise.all(later);
    await pause(50);

    expect(h.shown).toEqual([]);
  });

  test("still loads the waypoint when the conversation is compacted meanwhile", async ($, on) => {
    const world = { ...terminal(), answers: [ANSWER.load] };
    const later: Promise<unknown>[] = [];
    world.onFetch = () => later.push(start($, "compact"));
    const h = harness(on, world);

    await start($, "startup");
    await until(() => h.shown.length > 0);

    expect(later.length).toBe(1);
    expect(h.shown).toEqual([LOADED]);
    expect(h.given.length).toBe(1);
  });

  test("tries again until the session is ready", async ($, on) => {
    const h = harness(on, { ...terminal(), notReadyTimes: 3, answers: [ANSWER.load] });

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.entered).toEqual(["waypoint", "prompt"]);
  });

  test("does nothing on resume or compaction", async ($, on) => {
    const h = harness(on, terminal());

    await start($, "resume");
    await start($, "compact");
    await submit($, "Do the thing.");

    expect(h).toEqual({ asked: [], entered: ["prompt"], given: [], shown: [], indexed: [] });
  });

  test("asks when it was started from a background session's shell", async ($, on) => {
    const h = harness(on, { ...terminal(), env: JOB_ENV, answers: [ANSWER.load] });

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.asked.length).toBe(1);
  });

  test("asks when its session file can't be read", async ($, on) => {
    const h = harness(on, { ...terminal(), file: null, answers: [ANSWER.load] });

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.asked.length).toBe(1);
  });

  test("always: loads without asking", { options: { loadCheckpoint: "always" } }, async ($, on) => {
    const h = harness(on, terminal());

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.asked).toEqual([]);
    expect(h.entered).toEqual(["waypoint", "prompt"]);
    expect(h.shown).toEqual([LOADED]);
  });

  test("never: leaves the waypoint alone, and still indexes", { options: { loadCheckpoint: "never" } }, async ($, on) => {
    const h = harness(on, terminal());

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h).toEqual({ asked: [], entered: ["prompt"], given: [], shown: [], indexed: ["/home/u/.claude/projects/-repo"] });
  });
});

describe("a prompt that no waypoint can come with", () => {
  const never = new Promise<void>(() => {});

  test("isn't held under never", { options: { loadCheckpoint: "never" } }, async ($, on) => {
    const h = harness(on, { ...terminal(), connection: never });

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.entered).toEqual(["prompt"]);
  });

  test("isn't held in a new session with nobody to ask", async ($, on) => {
    const h = harness(on, { ...headless(), connection: never });

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.entered).toEqual(["prompt"]);
  });

  test("isn't held in a background session nobody has open", async ($, on) => {
    const h = harness(on, { ...background(), connection: never });

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.entered).toEqual(["prompt"]);
  });
});

describe("a session with nobody to ask (-p, SDK)", () => {
  test("starts fresh, indexes, and shows nothing", async ($, on) => {
    const h = harness(on, { ...headless(), indexing: { isError: false, text: indexed(2, NO_ERRORS) } });

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h).toEqual({ asked: [], entered: ["prompt"], given: [], shown: [], indexed: ["/home/u/.claude/projects/-repo"] });
  });

  test("always: still starts fresh", { options: { loadCheckpoint: "always" } }, async ($, on) => {
    const h = harness(on, headless());

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.entered).toEqual(["prompt"]);
  });

  test("loads the waypoint after a /clear without asking", async ($, on) => {
    const h = harness(on, headless());

    await start($, "clear");
    await submit($, "Do the thing.");

    expect(h.asked).toEqual([]);
    expect(h.entered).toEqual(["waypoint", "prompt"]);
  });
});

describe("after /clear", () => {
  test("never: still loads a waypoint just saved at it", { options: { loadCheckpoint: "never" } }, async ($, on) => {
    const h = harness(on, { ...terminal(), answers: [ANSWER.save] });

    await clear($);
    await start($, "clear");
    await submit($, "Do the thing.");

    expect(h.entered).toEqual(["waypoint", "prompt"]);
  });

  test("does not ask again for a waypoint just saved at it", async ($, on) => {
    const h = harness(on, { ...terminal(), answers: [ANSWER.save] });

    await clear($);
    await start($, "clear");
    await submit($, "Do the thing.");

    expect(h.asked.length).toBe(1); // the /clear question alone
    expect(h.entered).toEqual(["waypoint", "prompt"]);
  });

  test("doesn't load what another session saved after it", async ($, on) => {
    const h = harness(on, {
      ...terminal(),
      answers: [ANSWER.save],
      waypoint: { isError: false, text: WAYPOINT.replace("Newer.", "Another session's work.") },
    });

    await clear($);
    await start($, "clear");
    await submit($, "Do the thing.");

    expect(h.given).toEqual([]);
    expect(h.shown).toEqual([
      "Vector Memory: Waypoint not loaded: another session of this project has saved a newer one (Try /waypoint:get)",
    ]);
  });

  test("still asks when it saved memories only (the waypoint is an older one)", async ($, on) => {
    const h = harness(on, { ...terminal(), answers: [ANSWER.memories, ANSWER.fresh] });

    await clear($);
    await start($, "clear");
    await submit($, "Do the thing.");

    expect(h.asked.length).toBe(2);
    expect(h.entered).toEqual(["prompt"]);
  });

  test("asks in a background session someone has open", async ($, on) => {
    const world = { ...background(), answers: [ANSWER.load] };
    const h = harness(on, world);

    await start($, "startup");
    open(world);
    await start($, "clear");
    await submit($, "Do the thing.");

    expect(h.asked.length).toBe(1);
    expect(h.entered).toEqual(["waypoint", "prompt"]);
  });

  test("asks in a background session that was open from its start (reopened)", async ($, on) => {
    const h = harness(on, {
      ...background(),
      file: { kind: "bg" },
      seenIn: [VERSION, "2.1.400"],
      answers: [ANSWER.load],
    });

    await start($, "resume");
    await start($, "clear");
    await submit($, "Do the thing.");

    expect(h.asked.length).toBe(1);
  });

  test("starts fresh in a background session nobody has open", async ($, on) => {
    const h = harness(on, background());

    await start($, "clear");
    await submit($, "Do the thing.");
    await until(() => h.shown.length > 0);

    expect(h.asked).toEqual([]);
    expect(h.entered).toEqual(["prompt"]);
    expect(h.shown).toEqual([NOT_OFFERED]);
  });
});

describe("a new background session's first prompt", () => {
  test("does nothing before it, because the session may be a spare one", async ($, on) => {
    const h = harness(on, background());

    await start($, "startup");
    await pause(50);

    expect(h).toEqual({ asked: [], entered: [], given: [], shown: [], indexed: [] });
  });

  test("offers the waypoint when someone has the session open", async ($, on) => {
    const world = { ...background(), answers: [ANSWER.load] };
    const h = harness(on, world);

    await start($, "startup");
    open(world);
    await submit($, "Do the thing.");
    await submit($, "And another.");

    expect(h.asked.length).toBe(1);
    expect(h.entered).toEqual(["waypoint", "prompt", "prompt"]);
    expect(h.shown).toEqual([LOADED]);
    expect(h.indexed.length).toBe(1);
  });

  test("enters alone when the person starts fresh", async ($, on) => {
    const world = { ...background(), answers: [ANSWER.fresh] };
    const h = harness(on, world);

    await start($, "startup");
    open(world);
    await submit($, "Do the thing.");

    expect(h.asked.length).toBe(1);
    expect(h.entered).toEqual(["prompt"]);
  });

  test("waits a moment for a session that is being opened", async ($, on) => {
    const world = { ...background(), answers: [ANSWER.load] };
    world.onSleep = () => open(world);
    const h = harness(on, world);

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.asked.length).toBe(1);
  });

  test("never asks when the session is left while the waypoint is read", async ($, on) => {
    const world = background();
    world.onFetch = () => {
      world.file = { kind: "bg", unwatched: true };
    };
    const h = harness(on, world);

    await start($, "startup");
    open(world);
    await submit($, "Do the thing.");

    expect(h.asked).toEqual([]);
    expect(h.entered).toEqual(["prompt"]);
    expect(h.shown).toEqual([NOT_OFFERED]);
  });

  test("never asks when nobody has it open, nor when it is opened later", async ($, on) => {
    const world = background();
    const h = harness(on, world);

    await start($, "startup");
    await submit($, "Do the thing.");
    await until(() => h.shown.length > 0);
    open(world);
    await submit($, "And another.");

    expect(h.asked).toEqual([]);
    expect(h.entered).toEqual(["prompt", "prompt"]);
    expect(h.shown).toEqual([NOT_OFFERED]);
  });

  test("never asks when this Claude Code hasn't been seen to write `unwatched`", async ($, on) => {
    const h = harness(on, { ...background(), file: { kind: "bg" }, seenIn: ["2.1.300"] });

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.asked).toEqual([]);
  });

  test("never asks when what was seen before can't be read", async ($, on) => {
    const h = harness(on, { ...background(), file: { kind: "bg" }, seenIn: [VERSION], env: {}, version: null });

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.asked).toEqual([]);
  });

  test("never asks when its session file can't be read", async ($, on) => {
    const h = harness(on, { ...background(), file: null });

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.asked).toEqual([]);
  });

  test("always: loads unasked when someone has it open", { options: { loadCheckpoint: "always" } }, async ($, on) => {
    const world = background();
    const h = harness(on, world);

    await start($, "startup");
    open(world);
    await submit($, "Do the thing.");

    expect(h.asked).toEqual([]);
    expect(h.entered).toEqual(["waypoint", "prompt"]);
  });

  test("always: starts fresh when nobody has it open", { options: { loadCheckpoint: "always" } }, async ($, on) => {
    const h = harness(on, background());

    await start($, "startup");
    await submit($, "Do the thing.");

    expect(h.asked).toEqual([]);
    expect(h.entered).toEqual(["prompt"]);
  });

  test("never: offers nothing", { options: { loadCheckpoint: "never" } }, async ($, on) => {
    const world = background();
    const h = harness(on, world);

    await start($, "startup");
    open(world);
    await submit($, "Do the thing.");

    expect(h.asked).toEqual([]);
    expect(h.entered).toEqual(["prompt"]);
  });
});
