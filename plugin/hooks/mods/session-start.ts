// Pure helpers for a session's start: they read what the server replies, and word the
// question and the rows that say what happened. The hooks are in index.ts.

import { recalledWaypoint } from "./checkpoint.ts";

// `undefined` where the waypoint doesn't say.
export interface WaypointFacts {
  // ISO time.
  savedAt: string | undefined;
  branch: string | undefined;
  memoryCount: number;
}

// Reads what `get_waypoint` returned. The date (UTC) and branch come from the line that
// setWaypoint in the server's memory.service.ts writes, and the memories from the
// headings that handleGetWaypoint adds after it.
export function waypointFacts(text: string): WaypointFacts {
  const saved = text.match(/^\*\*Date:\*\* (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) \| \*\*Branch:\*\* (.+)$/m);
  const branch = saved?.[3];
  return {
    savedAt: saved ? `${saved[1]}T${saved[2]}:00.000Z` : undefined,
    branch: branch === "unknown" ? undefined : branch,
    memoryCount: text.match(/^### Memory: /gm)?.length ?? 0,
  };
}

export function waypointContext(text: string, { savedAt, branch }: WaypointFacts): string {
  const parts = [savedAt === undefined ? "last saved" : `Updated: ${savedAt}`];
  if (branch !== undefined) parts.push(`Branch: ${branch}`);
  return recalledWaypoint(parts.join(" | "), text);
}

function age(iso: string, now: number): string {
  const seconds = Math.floor((now - Date.parse(iso)) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

export function loadQuestion({ savedAt, branch }: WaypointFacts, now: number): string {
  const when = savedAt === undefined ? "last saved" : `saved ${age(savedAt, now)}`;
  return `Load the waypoint ${when}${branch === undefined ? "" : ` (${branch})`} into this session?`;
}

// A row's data. A type, because TypeScript doesn't take an interface for the plain JSON
// that a row's data has to be.
export type StatusLine = {
  mark: "done" | "note" | "problem";
  text: string;
  detail: string | null;
};

// A stored row may come from another version of the plugin, or have been rewritten.
export function parseStatusLine(data: unknown): StatusLine | null {
  if (typeof data !== "object" || data === null) return null;
  const { mark, text, detail } = data as Record<string, unknown>;
  if (mark !== "done" && mark !== "note" && mark !== "problem") return null;
  if (typeof text !== "string" || (typeof detail !== "string" && detail !== null)) return null;
  return { mark, text, detail };
}

const MAX_REASON_LENGTH = 200;

function problemLine(what: string, reason: string, detail: string | null): StatusLine {
  return { mark: "problem", text: `${what}: ${reason.slice(0, MAX_REASON_LENGTH)}`, detail };
}

export const serverProblemLine = (reason: string): StatusLine =>
  problemLine("Memory server not connected", reason, "See /mcp");

export const waypointProblemLine = (reason: string): StatusLine =>
  problemLine("Waypoint not loaded", reason, "Try /waypoint:get");

export const indexingProblemLine = (reason: string): StatusLine =>
  problemLine("Conversations not indexed", reason, null);

export const NO_WAYPOINT_LINE: StatusLine = {
  mark: "note",
  text: "No waypoint saved for this project",
  detail: null,
};

export type WaypointOutcome = "loaded" | "declined" | "not-offered";

const OUTCOME_TEXT: Record<WaypointOutcome, string> = {
  loaded: "Waypoint loaded",
  declined: "Waypoint not loaded: starting fresh",
  "not-offered": "Waypoint not offered, because this session didn't look open: started fresh",
};

export function waypointLine(
  outcome: WaypointOutcome,
  { savedAt, branch, memoryCount }: WaypointFacts,
  now: number
): StatusLine {
  const details = [
    ...(savedAt === undefined ? [] : [`saved ${age(savedAt, now)}`]),
    ...(branch === undefined ? [] : [branch]),
    ...(memoryCount === 0 ? [] : [`${memoryCount} ${memoryCount === 1 ? "memory" : "memories"}`]),
  ];
  return {
    mark: outcome === "loaded" ? "done" : "note",
    text: OUTCOME_TEXT[outcome],
    detail: details.length === 0 ? null : details.join(" · "),
  };
}

// What indexing did, from the reply of `index_conversations`; null when there's nothing to
// say: no conversation was new or changed, or the server runs without conversation
// history. The wording is that of handleIndexConversations and requireConversationService
// in the server's handlers.ts.
export function indexingLine(reply: { isError: boolean; text: string }): StatusLine | null {
  if (reply.isError) return reply.text.includes("not enabled") ? null : indexingProblemLine(reply.text);

  const indexed = Number(reply.text.match(/^- Indexed: (\d+)/m)?.[1]);
  if (Number.isNaN(indexed)) return indexingProblemLine(`unexpected reply: ${reply.text}`);
  const errors = reply.text.match(/^- Errors: (\d+)\n {2}- (.+)/m);
  if (indexed === 0 && errors === null) return null;
  return {
    mark: errors === null ? "done" : "problem",
    text: `Indexed ${indexed} ${indexed === 1 ? "conversation" : "conversations"}`,
    detail: errors === null ? null : `${errors[1]} could not be indexed: ${errors[2]?.slice(0, MAX_REASON_LENGTH)}`,
  };
}

// The folder the session's transcript is in, which holds the project's other ones; null
// for a session that keeps no transcript.
export function transcriptFolder(transcriptPath: string): string | null {
  return transcriptPath.match(/^(.+)[\\/][^\\/]+$/)?.[1] ?? null;
}

// For what draws no box: other apps, exports, a session without the plugin.
export function statusText({ text, detail }: StatusLine): string {
  return `Vector Memory: ${text}${detail === null ? "" : ` (${detail})`}`;
}
