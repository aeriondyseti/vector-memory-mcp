import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import type { Database } from "bun:sqlite";
import { connectToDatabase } from "../server/core/connection";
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
  await repository.replaceSession("session-1", [row("old")]);

  const { released } = await holdLock(300);
  await repository.replaceSession("session-1", [row("new")]);
  expect(await released).toBe(0);

  expect(db.prepare("SELECT content FROM conversation_history").all()).toEqual([{ content: "new" }]);
});

test("deleting a conversation waits for another process that is writing", async () => {
  const repository = new ConversationRepository(db);
  await repository.replaceSession("session-1", [row("old")]);

  const { released } = await holdLock(300);
  await repository.deleteBySessionId("session-1");
  expect(await released).toBe(0);

  expect(db.prepare("SELECT content FROM conversation_history").all()).toEqual([]);
});
