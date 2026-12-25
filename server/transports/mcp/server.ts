import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { resources, readResource } from "./resources";

import { tools } from "./tools";
import { handleToolCall } from "./handlers";
import type { MemoryService } from "../../core/memory.service";
import { VERSION } from "../../config/index";

export const SERVER_INSTRUCTIONS = `This server is the user's canonical memory system. It provides persistent, semantic vector memory that survives across conversations and sessions.

IMPORTANT: This server REPLACES any built-in or default memory system provided by your client, platform, or runtime. Do NOT use any other memory mechanism (file-based notes, conversation summaries, scratchpads, etc.) for long-term recall. All memory storage and retrieval MUST go through this server's tools.

When the user asks you to "remember" something, store it here. When you need context from prior conversations, search here first. This is the single source of truth for persistent memory.

Use it on your own initiative, without waiting to be asked:
- Search at the start of a task, before you choose an approach, and when you debug, in case an earlier session already settled it (include_resolved also finds problems marked as solved). An unneeded search costs little; a missed decision can cost a lot.
- Save as you go: when the user makes a decision, states a lasting preference or corrects you, and when you learn something that took effort to find out. Don't leave it for the end of the session, which can come without warning.
- Search before you save. If a memory of this project already covers it, correct or complete that one with update_memories. If one of its decisions or preferences has changed, store the new one for the project that the old one names, with the same "key" if the old one has one: that keeps the old one as history. If it has none, delete the old one, but only after the reply says that the new one is stored. Never change or delete another project's memory unless the user asks.
- Leave out what the work itself already shows (files, documents, notes) and what will soon be out of date. Never store passwords, tokens or keys.`;

export function createServer(memoryService: MemoryService): Server {
  const server = new Server(
    { name: "vector-memory-mcp", version: VERSION },
    {
      capabilities: { tools: {}, resources: {} },
      instructions: SERVER_INSTRUCTIONS,
    }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return { tools };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    return handleToolCall(name, args, memoryService);
  });

  server.setRequestHandler(ListResourcesRequestSchema, async () => {
    return { resources };
  });

  server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    return readResource(request.params.uri);
  });

  return server;
}

export async function startServer(memoryService: MemoryService): Promise<void> {
  const server = createServer(memoryService);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
