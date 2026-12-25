import { RECALLED_CONTEXT_NOTE } from "./checkpoint.ts";

export interface WaypointFacts {
  // ISO time; null when the waypoint doesn't say.
  savedAt: string | null;
  branch: string | null;
  memoryCount: number;
}

// Reads what `get_waypoint` returned. The date (UTC) and branch come from the line that
// setWaypoint in the server's memory.service.ts writes, and the memories from the
// headings that handleGetWaypoint adds after it.
export function waypointFacts(text: string): WaypointFacts {
  const saved = text.match(/^\*\*Date:\*\* (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) \| \*\*Branch:\*\* (.+)$/m);
  const branch = saved?.[3];
  return {
    savedAt: saved ? `${saved[1]}T${saved[2]}:00.000Z` : null,
    branch: branch === undefined || branch === "unknown" ? null : branch,
    memoryCount: text.match(/^### Memory: /gm)?.length ?? 0,
  };
}

// The waypoint as the model reads it.
export function waypointContext(text: string, { savedAt, branch }: WaypointFacts): string {
  const parts = [savedAt === null ? "last saved" : `Updated: ${savedAt}`];
  if (branch !== null) parts.push(`Branch: ${branch}`);
  return `## Session Waypoint (${parts.join(" | ")})\n\n${RECALLED_CONTEXT_NOTE}\n\n${text}`;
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
  const when = savedAt === null ? "last saved" : `saved ${age(savedAt, now)}`;
  return `Load the waypoint ${when}${branch === null ? "" : ` (${branch})`} into this session?`;
}

export type WaypointOutcome =
  | { kind: "loaded" | "declined" | "not-offered"; facts: WaypointFacts }
  | { kind: "none" }
  | { kind: "failed"; reason: string };

// A type, not an interface: it travels as a row's data, which has to be plain JSON.
export type StatusLine = {
  mark: "done" | "note" | "problem";
  text: string;
  detail: string | null;
};

const OUTCOME_TEXT = {
  loaded: "Waypoint loaded",
  declined: "Waypoint not loaded: starting fresh",
  "not-offered": "Waypoint not offered, because nobody had this session open: started fresh",
} as const;

export function waypointLine(outcome: WaypointOutcome, now: number): StatusLine {
  if (outcome.kind === "none") return { mark: "note", text: "No waypoint saved for this project", detail: null };
  if (outcome.kind === "failed") {
    return { mark: "problem", text: `Waypoint could not be read: ${outcome.reason}`, detail: "Try /waypoint:get" };
  }

  const { savedAt, branch, memoryCount } = outcome.facts;
  const details = [
    ...(savedAt === null ? [] : [`saved ${age(savedAt, now)}`]),
    ...(branch === null ? [] : [branch]),
    ...(memoryCount === 0 ? [] : [`${memoryCount} ${memoryCount === 1 ? "memory" : "memories"}`]),
  ];
  return {
    mark: outcome.kind === "loaded" ? "done" : "note",
    text: OUTCOME_TEXT[outcome.kind],
    detail: details.length === 0 ? null : details.join(" · "),
  };
}

export function serverProblemLine(reason: string): StatusLine {
  return { mark: "problem", text: `Memory server not connected: ${reason}`, detail: "See /mcp" };
}

// What indexing did, from the reply of `index_conversations`; null when there's nothing to
// say: no session was new, or the server runs without conversation history.
export function indexingLine(reply: { isError: boolean; text: string }): StatusLine | null {
  if (reply.isError) {
    if (reply.text.includes("not enabled")) return null;
    return { mark: "problem", text: `Conversations not indexed: ${reply.text}`, detail: null };
  }

  const count = (label: string) => Number(reply.text.match(new RegExp(`^- ${label}: (\\d+)`, "m"))?.[1] ?? 0);
  const indexed = count("Indexed");
  const failed = count("Errors");
  if (indexed === 0 && failed === 0) return null;
  return {
    mark: failed === 0 ? "done" : "problem",
    text: `Indexed ${indexed} ${indexed === 1 ? "conversation" : "conversations"}`,
    detail: failed === 0 ? null : `${failed} could not be read`,
  };
}

// The folder the session's transcript is in, which holds the project's other ones; null
// for a session that keeps no transcript.
export function transcriptFolder(transcriptPath: string): string | null {
  return transcriptPath.match(/^(.+)[\\/][^\\/]+$/)?.[1] ?? null;
}

// For what draws no box: other apps, exports, a session without the plugin.
export function statusText(line: StatusLine): string {
  return `Vector Memory: ${line.text}${line.detail === null ? "" : ` (${line.detail})`}`;
}
