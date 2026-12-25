import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import type { Database } from "bun:sqlite";
import { connectToDatabase } from "../server/core/connection";
import type { IndexedSession } from "../server/core/conversation";
import { ConversationRepository } from "../server/core/conversation.repository";
import { removeDir } from "./utils/test-helpers";

let tmpDir: string;
let dbPath: string;
let db: Database;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "conversation-lock-"));
  dbPath = join(tmpDir, "test.db");
  db = connectToDatabase(dbPath);
});

afterEach(() => {
  db.close();
  removeDir(tmpDir);
});

const row = (content: string) => ({
  id: "chunk-1",
  vector: new Array(384).fill(0.1),
  content,
  metadata: "{}",
  created_at: 0,
  session_id: "session-1",
  role: "user",
  message_index_start: 0,
  message_index_end: 0,
  project: "/repo",
});

const session = (lastModified: number): IndexedSession => ({
  sessionId: "session-1",
  filePath: "/logs/session-1.jsonl",
  project: "/repo",
  lastModified,
  chunkCount: 1,
  messageCount: 1,
  indexedAt: new Date(0),
  firstMessageAt: new Date(0),
  lastMessageAt: new Date(0),
});

const contents = () =>
  (db.prepare("SELECT content FROM conversation_history").all() as { content: string }[]).map((r) => r.content);

// Another server's process, which holds the write lock for a moment.
async function holdLock(ms: number): Promise<{ released: Promise<number> }> {
  const child = Bun.spawn(
    [
      process.execPath,
      "-e",
      `const { Database } = require("bun:sqlite");
       const db = new Database(process.argv[1]);
       db.exec("BEGIN IMMEDIATE");
       console.log("held");
       Bun.sleepSync(${ms});
       db.exec("COMMIT");`,
      dbPath,
    ],
    { stdout: "pipe" }
  );
  const { value } = await child.stdout.getReader().read();
  expect(new TextDecoder().decode(value).trim()).toBe("held");
  return { released: child.exited };
}

test("replacing a conversation waits for another process that is writing", async () => {
  const repository = new ConversationRepository(db);
  await repository.replaceSession(session(1), [row("old")]);

  const { released } = await holdLock(300);
  await repository.replaceSession(session(2), [row("new")]);
  expect(await released).toBe(0);

  expect(contents()).toEqual(["new"]);
});

test("deleting a conversation waits for another process that is writing", async () => {
  const repository = new ConversationRepository(db);
  await repository.replaceSession(session(1), [row("old")]);

  const { released } = await holdLock(300);
  await repository.deleteBySessionId("session-1");
  expect(await released).toBe(0);

  expect(contents()).toEqual([]);
});

test("an older version of a conversation doesn't replace a newer one", async () => {
  const repository = new ConversationRepository(db);
  await repository.replaceSession(session(2), [row("new")]);

  await repository.replaceSession(session(1), [row("old")]);

  expect(contents()).toEqual(["new"]);
  expect(repository.loadIndexState().get("session-1")?.lastModified).toBe(2);
});

test("the same version can be indexed again", async () => {
  const repository = new ConversationRepository(db);
  await repository.replaceSession(session(1), [row("before")]);

  await repository.replaceSession(session(1), [row("after")]);

  expect(contents()).toEqual(["after"]);
});
