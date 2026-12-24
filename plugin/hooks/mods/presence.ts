// Whether someone has this session open, from the file Claude Code keeps for each
// running session: `<config dir>/sessions/<pid>.json`. Its `kind` is `interactive`
// for a session in its own terminal and `bg` for a background one, which has
// `unwatched: true` while nobody has it open.
//
// Neither field is documented (seen in Claude Code 2.1.358). A missing `unwatched`
// reads as watched here, but it could also mean that the field is gone, so the
// caller has to know that this Claude Code still writes it.

export type SessionPresence = { kind: "interactive" } | { kind: "background"; isWatched: boolean };

// Null when the transcript's path doesn't lead to the config dir.
export function sessionFilePath(transcriptPath: string, pid: string): string | null {
  const configDir = transcriptPath.match(/^(.+)[\\/]projects[\\/][^\\/]+[\\/][^\\/]+$/)?.[1];
  return configDir === undefined ? null : `${configDir}/sessions/${pid}.json`;
}

export function parseSessionFile(text: string): SessionPresence | { kind: "unknown" } {
  const file: unknown = JSON.parse(text);
  if (typeof file !== "object" || file === null || !("kind" in file)) return { kind: "unknown" };
  if (file.kind === "interactive") return { kind: "interactive" };
  if (file.kind !== "bg") return { kind: "unknown" };
  if (!("unwatched" in file)) return { kind: "background", isWatched: true };
  return typeof file.unwatched === "boolean"
    ? { kind: "background", isWatched: !file.unwatched }
    : { kind: "unknown" };
}
