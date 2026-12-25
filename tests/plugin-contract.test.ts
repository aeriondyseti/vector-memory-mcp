import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import type { Database } from "bun:sqlite";
import { indexingLine, waypointFacts } from "../plugin/hooks/mods/session-start";
import { connectToDatabase } from "../server/core/connection";
import type { EmbeddingsService } from "../server/core/embeddings.service";
import { MemoryRepository } from "../server/core/memory.repository";
import { MemoryService } from "../server/core/memory.service";
import {
  handleGetWaypoint,
  handleIndexConversations,
  handleSetWaypoint,
} from "../server/transports/mcp/handlers";
import { removeDir } from "./utils/test-helpers";

// The plugin reads the text of the server's replies, and plugins that people have
// installed run the newest server. A reply worded otherwise breaks them.

const DIM = 384;
const embeddings = {
  dimension: DIM,
  embed: async () => new Array(DIM).fill(0.1),
  embedBatch: async (texts: string[]) => texts.map(() => new Array(DIM).fill(0.1)),
} as unknown as EmbeddingsService;

const textOf = (reply: { content: unknown[] }) => (reply.content[0] as { text: string }).text;

describe("the server's replies, as the plugin reads them", () => {
  let tmpDir: string;
  let db: Database;
  let service: MemoryService;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "plugin-contract-"));
    db = connectToDatabase(join(tmpDir, "test.db"));
    service = new MemoryService(new MemoryRepository(db), embeddings, "/repo");
  });

  afterEach(() => {
    db.close();
    removeDir(tmpDir);
  });

  test("a waypoint gives its date, branch and memories", async () => {
    const memory = await service.store("A decision", {});
    await handleSetWaypoint({ summary: "Half done.", branch: "feat/x", memory_ids: [memory.id] }, service);

    const facts = waypointFacts(textOf(await handleGetWaypoint({}, service)));

    expect(facts.branch).toBe("feat/x");
    expect(facts.memoryCount).toBe(1);
    // Saved to the minute.
    expect(Date.now() - Date.parse(facts.savedAt ?? "")).toBeLessThan(2 * 60_000);
  });

  test("no waypoint is told by its first words", async () => {
    expect(textOf(await handleGetWaypoint({}, service))).toStartWith("No stored waypoint");
  });

  test("an indexing run gives its count and first error", async () => {
    const run = async (errors: string[]) => {
      const indexing = {
        getConversationService: () => ({
          indexConversations: async () => ({ indexed: 3, skipped: 1, errors, details: [] }),
        }),
      } as unknown as MemoryService;
      return indexingLine({ isError: false, text: textOf(await handleIndexConversations({}, indexing)) });
    };

    expect(await run([])).toEqual({ mark: "done", text: "Indexed 3 conversations", detail: null });
    expect((await run(["abc: no model", "def: disk full"]))?.detail).toBe("2 could not be indexed: abc: no model");
  });

  test("a server without conversation history has nothing to say", async () => {
    const reply = await handleIndexConversations({}, service);

    expect(reply.isError).toBe(true);
    expect(indexingLine({ isError: true, text: textOf(reply) })).toBe(null);
  });
});
