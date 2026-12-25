/**
 * vector-memory mods (Claude Code function hooks): waypoint checkpoints,
 * waypoint loading and conversation indexing at a session's start, the rows
 * that say what happened, and file-based memory sync.
 *
 * A checkpoint is what `/waypoint:set` does: the model reviews the session
 * (a fork of the conversation), its memories are stored (`store_memories`),
 * then the waypoint, linking them (`set_waypoint` with `memory_ids`).
 * "Memories only" stores the memories without a waypoint.
 *
 * Compaction — wraps every compaction of the main conversation, per the
 * `compactCheckpoint` option: `ask` puts the choice to the person (a
 * waypoint instead — saved, then the conversation cleared down to it in
 * place of compacting — memories only, just compact, cancel a `/compact`, or
 * type notes under "Other" that steer that waypoint), `always` saves a
 * waypoint, compacts and appends it, `never` does nothing. Nobody to ask
 * (-p, SDK, an auto-compaction in a background session nobody has open) or a
 * plugin's compaction: as `always`. `/compact <text>` steers
 * the draft too.
 *
 * /clear and /exit (and aliases: /new, /reset, /quit) — before the command
 * runs (`session.end` is too short-lived to draft one), the same choice per
 * the `exitCheckpoint` option; under `ask`, a command from the SDK, the
 * bridge or a plugin goes ahead without a checkpoint.
 *
 * Session start and after /clear — gives the model the latest waypoint, per the
 * `loadCheckpoint` option: `ask` puts loading it to the person, `always` loads
 * it, `never` leaves it. A waypoint saved at the /clear just run is loaded
 * unasked, whatever the option says. A new background session does this at its
 * first prompt, and only while someone has it open. A new session with nobody
 * there (-p and the SDK too) starts fresh, whatever the option says. When no
 * waypoint was saved at it, a /clear in a background session nobody has open
 * starts fresh too, and the SDK's /clear loads the waypoint, except under
 * `never`.
 * New and changed conversations of the project are indexed at the same
 * moments. Rows in the transcript say what happened.
 *
 * File memories — Claude Code's file-based memories live in the folder the
 * system prompt's `memory` section names (`…/projects/<slug>/memory/`). After
 * a Write or Edit of a file directly in it (not the `MEMORY.md` index), the
 * file is stored as a vector memory keyed `file-memory:<path>`, so a later
 * edit replaces it (kept as history). Bash calls are caught by listing the
 * folder before and after. Syncs run in the background, skip a file whose
 * text is unchanged since its last sync, and never touch the tool's result.
 * Per the `fileMemorySync` option.
 *
 * Every failure degrades to the command, compaction or start running as usual.
 * Loaded by Claude Code versions with mods (via `modules` in hooks.json). The
 * empty `hooks` there is for versions without them, which may report a file
 * that lacks the key.
 */

import type { EngineInterface, Hook, Register, SessionMessage, ToolCallResult } from "claude-code";
import {
  ANSWER,
  type CheckpointDecision,
  type CheckpointMode,
  type CheckpointSource,
  checkpointDecision,
  checkpointMode,
  checkpointPrompt,
  type CompactionDecision,
  compactionDecision,
  errorMessage,
  type MemoryDraft,
  memoriesArgs,
  memoriesPrompt,
  parseMemoriesDraft,
  parseWaypointDraft,
  recalledWaypoint,
  resultText,
  savedToast,
  storedMemoryIds,
  waypointArgs,
} from "./checkpoint.ts";
import {
  changedMemoryFiles,
  fileMemoryArgs,
  fileMemorySyncMode,
  isStoredReply,
  type MemoryListing,
  memoryDirFromPrompt,
  memoryFileName,
  memoryFilePath,
  memoryListing,
  parseFileMemory,
  sha256,
  syncedToast,
} from "./file-memory.ts";
import {
  indexingLine,
  indexingProblemLine,
  loadQuestion,
  NO_WAYPOINT_LINE,
  parseStatusLine,
  serverProblemLine,
  type StatusLine,
  statusText,
  transcriptFolder,
  waypointContext,
  waypointFacts,
  type WaypointFacts,
  waypointLine,
  type WaypointOutcome,
  waypointProblemLine,
} from "./session-start.ts";
import { statusBox } from "./status-box.tsx";
import { parseSessionFile, sessionFilePath, type SessionPresence } from "./presence.ts";

/** The server's key in plugin/.mcp.json. */
const MCP_SERVER_KEY = "vector-memory";

const LABEL = "vector-memory";

const SAVE: CheckpointDecision = { kind: "save" };

/** The plugin's MCP server name for `$.mcp.call`; null (logged) when unavailable. */
async function connectServer($: EngineInterface): Promise<string | null> {
  const connected = await $.mcp.connect(MCP_SERVER_KEY);
  if (connected.isConnected) return connected.server;
  $.ui.log(`${LABEL}: server not connected (${connected.message})`);
  return null;
}

/** Store drafted memories; resolves the ids to link, or null (logged) on failure. */
async function storeMemories(
  $: EngineInterface,
  server: string,
  memories: MemoryDraft[],
  source: CheckpointSource
): Promise<string[] | null> {
  if (memories.length === 0) return [];
  const stored = await $.mcp.call(server, "store_memories", memoriesArgs(memories, source));
  if (stored.isError) {
    $.ui.log(`${LABEL}: store_memories failed: ${resultText(stored).slice(0, 200)}`);
    return null;
  }
  return storedMemoryIds(resultText(stored));
}

interface Saved {
  server: string | null;
  /** The waypoint (or, for memories only, the memories) was stored. */
  saved: boolean;
  // The stored waypoint's summary, to know it by; null when none was stored.
  summary: string | null;
  /** Memories stored with it. */
  memoryCount: number;
}

/**
 * Draft and store a checkpoint: memories, then (unless `memoriesOnly`) the
 * waypoint linking them. A waypoint whose memories failed to store is still
 * saved, without links.
 */
async function saveCheckpoint(
  $: EngineInterface,
  source: CheckpointSource,
  { memoriesOnly = false, notes }: { memoriesOnly?: boolean; notes?: string } = {}
): Promise<Saved> {
  let server: string | null = null;
  const failed = () => ({ server, saved: false, summary: null, memoryCount: 0 });
  $.ui.status(memoriesOnly ? "Saving memories…" : "Saving waypoint…");
  try {
    server = await connectServer($);
    if (server === null) return failed();

    const prompt = memoriesOnly ? memoriesPrompt(source, notes) : checkpointPrompt(source, notes);
    const reply = await $.model.fork({ prompt });
    if (!reply.isAnswered) {
      $.ui.log(`${LABEL}: checkpoint not drafted (${reply.reason})`);
      return failed();
    }

    const memories = parseMemoriesDraft(reply.text);
    const draft = memoriesOnly ? null : parseWaypointDraft(reply.text);
    if (memoriesOnly ? memories === null : draft === null) {
      $.ui.log(`${LABEL}: checkpoint draft was not valid JSON`);
      return failed();
    }

    const ids = await storeMemories($, server, memories ?? [], source);
    const memoryCount = ids === null ? 0 : (memories ?? []).length;
    if (draft === null) return { server, saved: ids !== null, summary: null, memoryCount };

    const stored = await $.mcp.call(server, "set_waypoint", waypointArgs(draft, source, notes, ids ?? []));
    if (stored.isError) {
      $.ui.log(`${LABEL}: set_waypoint failed: ${resultText(stored).slice(0, 200)}`);
      return { ...failed(), memoryCount };
    }
    return { server, saved: true, summary: draft.summary, memoryCount };
  } catch (err) {
    $.ui.log(`${LABEL}: checkpoint failed: ${errorMessage(err)}`);
    return failed();
  } finally {
    $.ui.status(undefined);
  }
}

// Null when the project has no waypoint; throws when it can't be read.
async function fetchWaypoint($: EngineInterface, server: string): Promise<string | null> {
  const loaded = await $.mcp.call(server, "get_waypoint", {});
  const text = resultText(loaded);
  if (loaded.isError || text === "") throw new Error(`get_waypoint failed: ${text || "empty reply"}`);
  return text.startsWith("No stored waypoint") ? null : text;
}

// The waypoint just saved as a message for the conversation, headed by `how` it got
// there. A project has one waypoint, so another session may have replaced it since:
// null when the one read back isn't the one with this `summary`.
async function readBackSavedWaypoint(
  $: EngineInterface,
  server: string,
  summary: string,
  how: string
): Promise<SessionMessage | null> {
  const text = await fetchWaypoint($, server);
  if (text === null || !text.includes(summary)) {
    $.ui.log(`${LABEL}: the waypoint read back is not the one just saved`);
    return null;
  }

  return {
    role: "user",
    text: recalledWaypoint(how, text),
    toolUses: [],
  };
}

async function askBeforeExit($: EngineInterface, command: string): Promise<CheckpointDecision> {
  try {
    const answer = await $.ui.ask(
      `Save a waypoint before /${command}? Type under "Other" to say what it should focus on.`,
      { header: "Waypoint", options: [ANSWER.save, ANSWER.memories, ANSWER.skip, ANSWER.cancel] }
    );
    return checkpointDecision(answer);
  } catch {
    return { kind: "cancel" }; // dismissed (Esc)
  }
}

/**
 * Asks whether to clear the conversation down to a waypoint instead of
 * compacting it. Without `canCancel` (an auto-compaction must go ahead),
 * there is no Cancel and dismissing saves the waypoint and compacts, as
 * before this asked; with it, dismissing cancels.
 */
async function askBeforeCompaction($: EngineInterface, canCancel: boolean): Promise<CompactionDecision> {
  const options = [ANSWER.instead, ANSWER.memories, ANSWER.compact, ...(canCancel ? [ANSWER.cancel] : [])];
  try {
    const answer = await $.ui.ask(
      "Save a waypoint and memories and clear the conversation instead of compacting it? " +
        'Type under "Other" to say what the waypoint should focus on.',
      { header: "Compaction", options }
    );
    return compactionDecision(answer);
  } catch {
    return canCancel ? { kind: "cancel" } : SAVE; // dismissed (Esc)
  }
}

/** After a failed save: go ahead with `action` ("Run /clear", "Compact") anyway? */
async function proceedWithoutSaving(
  $: EngineInterface,
  decision: CompactionDecision,
  action: string
): Promise<boolean> {
  const what = decision.kind === "memories" ? "The memories" : "The waypoint";
  try {
    const answer = await $.ui.ask(`${what} could not be saved. ${action} anyway?`, {
      header: "Waypoint",
      options: [ANSWER.proceed, ANSWER.cancel],
    });
    return answer === ANSWER.proceed;
  } catch {
    return false;
  }
}

// Asks whether to load the waypoint. Dismissing the question loads it, which is what
// happened before there was a question.
async function askToLoad($: EngineInterface, facts: WaypointFacts): Promise<boolean> {
  try {
    const answer = await $.ui.ask(loadQuestion(facts, await $.clock.now()), {
      header: "Waypoint",
      options: [ANSWER.load, ANSWER.fresh],
    });
    return answer !== ANSWER.fresh;
  } catch {
    return true;
  }
}

/** Notes for the draft: `/compact <text>` and what the person typed under "Other". */
function joinNotes(...notes: (string | undefined)[]): string | undefined {
  const given = notes.map((n) => n?.trim()).filter((n): n is string => !!n);
  return given.length > 0 ? given.join("\n\n") : undefined;
}

/** The options, set by `register` (each reload runs it again). */
let compactCheckpointMode: CheckpointMode = "ask";
let exitCheckpointMode: CheckpointMode = "ask";
let loadCheckpointMode: CheckpointMode = "ask";

// The summary of the waypoint saved at the /clear now running, which the session it starts
// loads unasked; null when none was.
let savedAtClear: string | null = null;

// Goes up with each session start, so that work begun for an earlier one can tell.
let sessionStarts = 0;
let startSource: "startup" | "resume" | "clear" | "fork" | null = null;

// A new background session's first prompt is still to come. A reload in between
// loses this, and the session then starts fresh.
let isFirstPromptPending = false;

// The next prompt waits for this: the waypoint is in the conversation then, or won't be.
let waypointWork: Promise<void> = Promise.resolve();

// Opening a session may lag this much behind the prompt it was dispatched with.
const OPENING_GRACE_MS = 250;

async function readSessionFile($: EngineInterface): Promise<SessionPresence | { kind: "unknown" }> {
  try {
    const { CLAUDE_PID } = await $.process.hookEnv();
    const { transcriptPath } = await $.session.info();
    const path = CLAUDE_PID === undefined ? null : sessionFilePath(transcriptPath, CLAUDE_PID);
    return path === null ? { kind: "unknown" } : parseSessionFile(await $.fs.read(path));
  } catch (err) {
    $.ui.log(`${LABEL}: session file not read: ${errorMessage(err)}`, { to: "debug" });
    return { kind: "unknown" };
  }
}

// Whether a missing `unwatched` means "watched" and not that an update dropped the
// field. A session reopened after a stop is watched from its start and can't show
// that itself, so each Claude Code version seen to write the field is remembered
// across sessions. By version, because older sessions run on after an update.
async function confirmWatched($: EngineInterface, isWatched: boolean): Promise<boolean> {
  try {
    const { version } = await $.session.version();
    const key = `writesUnwatched:${version}`;
    const isKnown = (await $.store.get(key)) === true;
    if (!isWatched && !isKnown) await $.store.set(key, true);
    return isWatched && isKnown;
  } catch (err) {
    $.ui.log(`${LABEL}: can't tell whether the session is open: ${errorMessage(err)}`, { to: "debug" });
    return false;
  }
}

async function sessionPresence($: EngineInterface): Promise<SessionPresence> {
  const read = await readSessionFile($);
  if (read.kind === "interactive") return read;
  if (read.kind === "background") return { kind: "background", isWatched: await confirmWatched($, read.isWatched) };
  // Documented as set in each background session; its shells' children inherit it.
  const isBackground = Boolean(await $.env.get("CLAUDE_JOB_DIR"));
  return isBackground ? { kind: "background", isWatched: false } : { kind: "interactive" };
}

// Whether someone can answer a question now. No surface: `-p` or the SDK.
async function isSomeoneThere($: EngineInterface): Promise<boolean> {
  if ((await $.session.surfaces()).length === 0) return false;
  const presence = await sessionPresence($);
  return presence.kind === "interactive" || presence.isWatched;
}

// 15 s in all, for a session that is slow to get ready.
const CONNECT_RETRY_MS = 250;
const CONNECT_ATTEMPTS = 60;

// The session isn't ready for calls while its start hooks run: until it is, a call throws,
// and this tries again. Once it is, `connect` waits for the server and its answer stands.
async function connectWhenReady($: EngineInterface): Promise<{ server: string } | { problem: string }> {
  let problem = "";
  for (let attempt = 0; attempt < CONNECT_ATTEMPTS; attempt++) {
    try {
      const connected = await $.mcp.connect(MCP_SERVER_KEY);
      return connected.isConnected ? { server: connected.server } : { problem: connected.message };
    } catch (err) {
      problem = errorMessage(err);
      if (err instanceof TypeError) break; // a Claude Code without `connect` never gets ready
      await $.clock.sleep(CONNECT_RETRY_MS);
    }
  }
  return { problem };
}

// Shows the person what happened, as a row that `register`'s `ui.render` hook draws: its
// `component` is the part of the row's name after the dot. `-p` and the SDK have nobody to
// show it to, so a problem is logged as well.
async function report($: EngineInterface, line: StatusLine): Promise<void> {
  if (line.mark === "problem") $.ui.log(`${LABEL}: ${line.text}`, { to: "debug" });
  try {
    if ((await $.session.surfaces()).length === 0) return;
    const added = await $.session.append({
      message: {
        type: "system",
        content: [{ type: "text", text: statusText(line) }],
        name: "vector-memory.status",
        data: line,
      },
    });
    if ("deny" in added) throw new Error(`refused: ${added.deny}`);
  } catch (err) {
    $.ui.log(`${LABEL}: ${line.text} (not shown: ${errorMessage(err)})`, { to: "debug" });
  }
}

// One run at a time, so that a /clear during a long one doesn't index the same
// conversations twice.
let indexing: Promise<void> = Promise.resolve();

async function indexConversations($: EngineInterface, server: string): Promise<void> {
  try {
    const path = transcriptFolder((await $.session.info()).transcriptPath);
    if (path === null) return;
    const reply = await $.mcp.call(server, "index_conversations", { path });
    const text = resultText(reply);
    const line = indexingLine({ isError: reply.isError === true, text });
    if (line === null) return;
    // The row names only the first error, cut short.
    if (line.mark === "problem") $.ui.log(`${LABEL}: index_conversations: ${text}`, { to: "debug" });
    await report($, line);
  } catch (err) {
    await report($, indexingProblemLine(errorMessage(err)));
  }
}

// What a session's beginning does with the waypoint.
type WaypointPlan =
  | "ask"
  | "load"
  | "mention" // tells the person that there is one, and leaves it
  | "ignore"; // doesn't read it

type ReadingPlan = Exclude<WaypointPlan, "ignore">;

async function offerWaypoint($: EngineInterface, plan: ReadingPlan, facts: WaypointFacts): Promise<WaypointOutcome> {
  if (plan === "load") return "loaded";
  if (plan === "mention") return "not-offered";
  // Connecting and reading take a moment, in which the session may have been left.
  if (!(await isSomeoneThere($))) return "not-offered";
  return (await askToLoad($, facts)) ? "loaded" : "declined";
}

// Gives the waypoint to the model as a row of its own, not as a prompt's context: the row
// waits for the next request, whichever prompt makes it, also while a turn is running, and
// Claude Code drops it at a /clear or /resume.
async function addWaypoint($: EngineInterface, text: string): Promise<void> {
  const added = await $.session.append({ message: { type: "user", content: [{ type: "text", text }] } });
  if ("deny" in added) throw new Error(`refused: ${added.deny}`);
}

async function bringWaypoint(
  $: EngineInterface,
  server: string,
  plan: ReadingPlan,
  savedSummary: string | null,
  isOutdated: () => boolean
): Promise<void> {
  try {
    const text = await fetchWaypoint($, server);
    if (isOutdated()) return;
    // A project has one waypoint, and the person agreed to the one just saved.
    if (savedSummary !== null && !text?.includes(savedSummary)) {
      throw new Error("another session of this project has saved a newer one");
    }
    if (text === null) {
      if (plan !== "mention") await report($, NO_WAYPOINT_LINE);
      return;
    }

    const facts = waypointFacts(text);
    const outcome = await offerWaypoint($, plan, facts);
    if (isOutdated()) return;
    if (outcome === "loaded") await addWaypoint($, waypointContext(text, facts));
    await report($, waypointLine(outcome, facts, await $.clock.now()));
  } catch (err) {
    if (isOutdated()) $.ui.log(`${LABEL}: waypoint not loaded: ${errorMessage(err)}`, { to: "debug" });
    else await report($, waypointProblemLine(errorMessage(err)));
  }
}

// Everything a session's beginning does with the server: indexes its conversations and
// brings the waypoint. Resolves when the waypoint is in the conversation or won't be, and
// never rejects. It calls `makePlan` once the server is there, because a starting session
// doesn't know yet what it draws on; at a first prompt the plan is already made. `start` is
// the number of the session start it works for, and `savedSummary` the summary of a
// waypoint that has to be the one loaded. A later session start stops the work on the
// waypoint, and an answer given after it is ignored. Indexing that has begun goes on and
// still shows its row, because that is about the project.
async function beginSession(
  $: EngineInterface,
  start: number,
  savedSummary: string | null,
  makePlan: () => Promise<WaypointPlan>
): Promise<void> {
  const isOutdated = () => start !== sessionStarts;
  try {
    const connected = await connectWhenReady($);
    if (isOutdated()) return;
    if ("problem" in connected) {
      await report($, serverProblemLine(connected.problem));
      return;
    }

    const { server } = connected;
    indexing = indexing.then(() => indexConversations($, server));
    const plan = await makePlan();
    if (plan !== "ignore") await bringWaypoint($, server, plan, savedSummary, isOutdated);
  } catch (err) {
    $.ui.log(`${LABEL}: session start failed: ${errorMessage(err)}`, { to: "debug" });
  }
}

const beginAtStart: Hook<"classic.SessionStart"> = async ($, e, next) => {
  const started = await next(e);
  const { source } = e;
  if (source === "compact") return started; // the same conversation goes on

  const start = ++sessionStarts;
  const savedSummary = savedAtClear;
  savedAtClear = null;
  startSource = source;
  waypointWork = Promise.resolve();
  // A background session begins at its first prompt, in beginAtFirstPrompt.
  isFirstPromptPending = source === "startup" && (await sessionPresence($)).kind === "background";
  if (isFirstPromptPending || (source !== "startup" && source !== "clear")) return started;

  // Not awaited: the server can't be called until this hook has returned.
  const wasSavedAtClear = savedSummary !== null;
  const work = beginSession($, start, savedSummary, () => planAtStart($, source, wasSavedAtClear));
  // The plan isn't known yet, so prompts wait unless the option already rules a waypoint
  // out, as planAtStart does.
  if (wasSavedAtClear || loadCheckpointMode !== "never") waypointWork = work;
  return started;
};

async function planAtStart(
  $: EngineInterface,
  source: "startup" | "clear",
  wasSavedAtClear: boolean
): Promise<WaypointPlan> {
  // Under `never` too: a waypoint saved at a /clear is meant for the session after it.
  if (wasSavedAtClear) return "load";
  if (loadCheckpointMode === "never") return "ignore";

  const isSomewhereToAsk = (await $.session.surfaces()).length > 0;
  if (!isSomewhereToAsk) return source === "clear" ? "load" : "ignore"; // -p starts fresh; the SDK's /clear loads
  if (!(await isSomeoneThere($))) return "mention";
  return loadCheckpointMode === "always" ? "load" : "ask";
}

// Not at a background session's start: Claude Code starts spare sessions before one is
// dispatched, so only the first prompt shows whether someone has it open.
async function planAtFirstPrompt($: EngineInterface): Promise<WaypointPlan> {
  if (loadCheckpointMode === "never") return "ignore";
  if (!(await isSomeoneThere($))) {
    await $.clock.sleep(OPENING_GRACE_MS);
    if (!(await isSomeoneThere($))) return "mention";
  }
  return loadCheckpointMode === "always" ? "load" : "ask";
}

async function beginAtFirstPrompt($: EngineInterface): Promise<void> {
  const start = sessionStarts;
  const plan = await planAtFirstPrompt($);
  if (start !== sessionStarts) return;
  const work = beginSession($, start, null, () => Promise.resolve(plan));
  if (plan === "ask" || plan === "load") waypointWork = work;
}

// Claude Code lets a hook wait for 40 s of its own time (10 s before 2.1.339) and then
// sends the prompt on.
// The waypoint of a person who answers later joins the turn that is running.
const holdForWaypoint: Hook<"prompt.submit"> = async ($, e, next) => {
  if (e.isMeta) return next(e); // queued by Claude Code itself, not the person's first prompt
  if (isFirstPromptPending) {
    isFirstPromptPending = false;
    await beginAtFirstPrompt($);
  }
  // `-p` and the SDK start fresh, so their first prompt has nothing to wait for.
  const isFreshStart = startSource === "startup" && (await $.session.surfaces()).length === 0;
  if (!isFreshStart) await waypointWork;
  return next(e);
};

/** Around every main-conversation compaction: checkpoint per `compactCheckpointMode`. */
const checkpointBeforeCompaction: Hook<"session.compact"> = async ($, e, next) => {
  // Main conversation only; precompute installs nothing, so the real
  // compaction that follows it is the one to checkpoint.
  if (e.agentId !== undefined || e.trigger === "precompute") return next(e);

  // The person is asked about their /compact, and about an auto-compaction while
  // someone is there; a plugin's compaction, or one with nobody to ask,
  // saves the waypoint and compacts. Only a /compact can be cancelled: an
  // auto-compaction runs when the conversation no longer fits.
  const isInteractive =
    compactCheckpointMode === "ask" &&
    e.trigger !== "plugin" &&
    (e.trigger === "manual" ? (await $.session.surfaces()).length > 0 : await isSomeoneThere($));
  const canCancel = e.trigger === "manual";

  const decision: CompactionDecision = isInteractive ? await askBeforeCompaction($, canCancel) : SAVE;
  if (decision.kind === "cancel") return { skip: "/compact cancelled." };
  if (decision.kind === "skip") return next(e);

  const memoriesOnly = decision.kind === "memories";
  const notes = joinNotes(e.instructions, "notes" in decision ? decision.notes : undefined);
  const { server, saved, summary, memoryCount } = await saveCheckpoint($, "auto-compaction", { memoriesOnly, notes });

  if (!saved && isInteractive && canCancel && !(await proceedWithoutSaving($, decision, "Compact"))) {
    return { skip: "/compact cancelled." };
  }

  // Instead of compacting: the conversation becomes the waypoint alone, as
  // after /clear (the engine's summarizer never runs). Should the waypoint
  // not load back, it compacts after all.
  if (decision.kind === "instead" && summary !== null && server !== null) {
    try {
      const waypoint = await readBackSavedWaypoint($, server, summary, "saved in place of compaction; the conversation before it was cleared");
      if (waypoint) {
        $.ui.toast(`${savedToast(true, memoryCount)}; conversation cleared to the waypoint`);
        return { messages: [waypoint] };
      }
    } catch (err) {
      $.ui.log(`${LABEL}: waypoint reload failed: ${errorMessage(err)}`);
    }
  }

  const compacted = await next(e);
  if (compacted.skip !== undefined) return compacted;
  if (!saved) {
    if (server !== null && !(isInteractive && canCancel)) {
      $.ui.toast(`Vector Memory: ${memoriesOnly ? "memories" : "waypoint"} not saved before compaction`);
    }
    return compacted;
  }
  if (summary === null || server === null) {
    $.ui.toast(savedToast(!memoriesOnly, memoryCount));
    return compacted;
  }

  try {
    const waypoint = await readBackSavedWaypoint($, server, summary, "checkpoint saved automatically before compaction");
    if (waypoint) {
      $.ui.toast(`${savedToast(true, memoryCount)} and reloaded across compaction`);
      return { ...compacted, messages: [...compacted.messages, waypoint] };
    }
  } catch (err) {
    $.ui.log(`${LABEL}: waypoint reload failed: ${errorMessage(err)}`);
  }
  return compacted;
};

/** Before /clear or /exit runs: checkpoint per `exitCheckpointMode`. */
const checkpointBeforeExit: Hook<"command.run"> = async ($, e, next) => {
  const command = e.command;
  const mode = exitCheckpointMode;

  // Nothing worth a checkpoint before the first exchange.
  if ((await $.session.turns()) === 0) return next(e);

  // Only the person at the prompt is asked; under `ask`, a /clear from the
  // SDK, the bridge or a plugin goes ahead without a checkpoint.
  const isInteractive = mode === "ask" && e.origin.kind === "composer";
  if (mode === "ask" && !isInteractive) return next(e);

  const decision = isInteractive ? await askBeforeExit($, command) : SAVE;
  if (decision.kind === "cancel") return { text: `/${command} cancelled.` };
  if (decision.kind === "skip") return next(e);

  const memoriesOnly = decision.kind === "memories";
  const { saved, summary, memoryCount } = await saveCheckpoint($, command === "clear" ? "clear" : "exit", {
    memoriesOnly,
    notes: "notes" in decision ? decision.notes : undefined,
  });

  if (saved) {
    savedAtClear = command === "clear" ? summary : null;
    $.ui.toast(savedToast(!memoriesOnly, memoryCount));
  } else if (isInteractive) {
    if (!(await proceedWithoutSaving($, decision, `Run /${command}`))) return { text: `/${command} cancelled.` };
  } else {
    $.ui.toast(`Vector Memory: waypoint not saved before /${command}`);
  }
  return next(e);
};

/** SHA-256 of each file memory's text as last synced, by path: an unchanged file is not stored again. */
const syncedHashes = new Map<string, string>();

/**
 * Store the file memory at `path` as a vector memory, unless unchanged since
 * its last sync; resolves its name when stored. Failures are logged, never raised.
 */
async function syncFileMemory($: EngineInterface, path: string): Promise<string | null> {
  try {
    const text = await $.fs.read(path);
    const hash = await sha256(text);
    if (syncedHashes.get(path) === hash) return null;

    const memory = parseFileMemory(text);
    if (memory === null) {
      $.ui.log(`${LABEL}: ${path} has no frontmatter name or body; not synced`);
      return null;
    }
    const server = await connectServer($);
    if (server === null) return null;

    const project = (await $.session.repo())?.root;
    const stored = await $.mcp.call(server, "store_memories", fileMemoryArgs(memory, path, project));
    if (stored.isError || !isStoredReply(resultText(stored))) {
      $.ui.log(`${LABEL}: file memory sync failed: ${resultText(stored).slice(0, 200)}`);
      return null;
    }
    syncedHashes.set(path, hash);
    return memory.name;
  } catch (err) {
    $.ui.log(`${LABEL}: file memory sync failed: ${errorMessage(err)}`);
    return null;
  }
}

/** Sync each of `paths`, then one toast for what was stored. */
async function syncFileMemories($: EngineInterface, paths: readonly string[]): Promise<void> {
  const names: string[] = [];
  for (const path of paths) {
    const name = await syncFileMemory($, path);
    if (name !== null) names.push(name);
  }
  const toast = syncedToast(names);
  if (toast !== null) $.ui.toast(toast);
}

/** Background syncs, one at a time, so two never store the same file at once. */
let syncQueue: Promise<void> = Promise.resolve();

/** Run `job` after the tool call has answered, off its dispatch, so the turn never waits on a sync. */
function syncInBackground($: EngineInterface, job: () => Promise<void>): void {
  $.clock.after(0, () => {
    syncQueue = syncQueue.then(job).catch((err: unknown) => {
      $.ui.log(`${LABEL}: file memory sync failed: ${errorMessage(err)}`);
    });
  });
}

/**
 * After a Write or Edit to `path` ended as `done`: mirror it into vector
 * memory when it is a file in the memory folder (checked in the background,
 * as finding the folder may compose the system prompt).
 */
function syncAfterWrite<T extends ToolCallResult>($: EngineInterface, path: string, done: T): T {
  if (done.deny === undefined && !done.isError && path.endsWith(".md")) {
    syncInBackground($, async () => {
      const dir = await memoryDir($);
      if (dir === null) return;
      const name = memoryFileName(path, dir);
      if (name !== null) await syncFileMemories($, [memoryFilePath(dir, name)]);
    });
  }
  return done;
}

/**
 * The memory folder the system prompt names, looked up once per load; null
 * when it names none. A failed lookup is not kept, so the next call tries again.
 */
let memoryDirLookup: Promise<string | null> | null = null;

function memoryDir($: EngineInterface): Promise<string | null> {
  memoryDirLookup ??= $.prompt
    .compose()
    .then(({ sections }) => memoryDirFromPrompt(sections))
    .catch((err: unknown) => {
      $.ui.log(`${LABEL}: memory folder lookup failed: ${errorMessage(err)}`);
      memoryDirLookup = null;
      return null;
    });
  return memoryDirLookup;
}

/** The memory folder's files; empty when it cannot be listed (not created yet). */
async function listMemoryDir($: EngineInterface, dir: string): Promise<MemoryListing> {
  try {
    return memoryListing(await $.fs.list(dir));
  } catch {
    return new Map();
  }
}

/**
 * Around a Bash call: list the memory folder before it, then in the
 * background list it again and sync each file memory added or changed
 * (`cat >`, `sed -i`, a script, ...). Runs even when the command failed, as
 * it may have written first.
 */
async function syncAroundBash<T extends ToolCallResult>($: EngineInterface, run: () => Promise<T>): Promise<T> {
  const dir = await memoryDir($);
  if (dir === null) return run();

  const before = await listMemoryDir($, dir);
  const done = await run();
  if (done.deny !== undefined) return done;

  syncInBackground($, async () => {
    const changed = changedMemoryFiles(before, await listMemoryDir($, dir));
    await syncFileMemories($, changed.map((name) => memoryFilePath(dir, name)));
  });
  return done;
}

export const register: Register = (on, options) => {
  // ── Compaction ────────────────────────────────────────────────────
  compactCheckpointMode = checkpointMode(options.compactCheckpoint);
  if (compactCheckpointMode !== "never") {
    // replay-safe: never compacts twice
    on("session.compact", checkpointBeforeCompaction).catch(($, e, next) => next(e));
  }

  // ── Session start and after /clear ────────────────────────────────
  loadCheckpointMode = checkpointMode(options.loadCheckpoint);
  on("classic.SessionStart", beginAtStart).catch(($, e, next) => next(e));
  on("prompt.submit", holdForWaypoint).catch(($, e, next) => next(e));
  // Draws the rows of `report`. Other apps and exports show a row's text.
  on("ui.render", { plugin: "vector-memory", component: "status" }, ($, e, next) => {
    const line = parseStatusLine(e.props.data);
    return line === null || e.surface !== "terminal" ? next(e) : statusBox($.ui.resolve(e), line);
  }).catch(($, e, next) => next(e));

  // ── /clear and /exit ──────────────────────────────────────────────
  exitCheckpointMode = checkpointMode(options.exitCheckpoint);
  if (exitCheckpointMode !== "never") {
    // Never strand the person in a session they asked to leave.
    on("command.run", { command: "clear" }, checkpointBeforeExit).catch(($, e, next) => next(e));
    on("command.run", { command: "exit" }, checkpointBeforeExit).catch(($, e, next) => next(e));
  }

  // ── File memories ─────────────────────────────────────────────────
  if (fileMemorySyncMode(options.fileMemorySync) === "on") {
    // The write already happened: a failed sync never touches its result.
    // Syncs run in the background; the tool's result goes back unchanged at once.
    on("tool.call", { tool: "Write" }, async ($, e, next) => syncAfterWrite($, e.file_path, await next(e))).catch(
      ($, e, next) => next(e)
    );
    on("tool.call", { tool: "Edit" }, async ($, e, next) => syncAfterWrite($, e.file_path, await next(e))).catch(
      ($, e, next) => next(e)
    );
    on("tool.call", { tool: "Bash" }, ($, e, next) => syncAroundBash($, () => next(e))).catch(($, e, next) => next(e));
  }
};
