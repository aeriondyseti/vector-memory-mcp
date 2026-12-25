import arg from "arg";
import { homedir } from "os";
import { isAbsolute, join } from "path";
import { normalizeProject } from "../core/project";
import packageJson from "../../package.json" with { type: "json" };

export const VERSION = packageJson.version;

/** Debug mode: auto-enabled for pre-release versions (X.Y.Z-*), or via VECTOR_MEMORY_DEBUG env var */
export const DEBUG = process.env.VECTOR_MEMORY_DEBUG === "1"
  || VERSION.includes("-");

export type TransportMode = "stdio" | "http" | "both";

export interface ConversationHistoryConfig {
  enabled: boolean;
  sessionLogPath: string | null;
  historyWeight: number;
  chunkOverlap: number;
  maxChunkMessages: number;
  indexSubagents: boolean;
}

export interface Config {
  dbPath: string;
  /** Canonical project identifier — normalized absolute path of the project root. */
  project: string;
  embeddingModel: string;
  embeddingDimension: number;
  /** Rerank search's top memory candidates with a cross-encoder (default on). */
  rerank: boolean;
  httpPort: number;
  httpHost: string;
  enableHttp: boolean;
  pluginMode: boolean;
  transportMode: TransportMode;
  conversationHistory: ConversationHistoryConfig;
}

export interface ConfigOverrides {
  dbPath?: string;
  project?: string;
  httpPort?: number;
  enableHttp?: boolean;
  pluginMode?: boolean;
  transportMode?: TransportMode;
  enableHistory?: boolean;
  historyPath?: string;
  historyWeight?: number;
  rerank?: boolean;
}

// Defaults — single global store shared by all projects. Memories are tagged
// with the project (cwd) they came from. Use --db-file / VECTOR_MEMORY_DB_PATH
// for a repo-local database.
const DEFAULT_DB_PATH = join(homedir(), ".vector-memory", "memories.db");
const DEFAULT_EMBEDDING_MODEL = "Xenova/all-MiniLM-L6-v2";
const DEFAULT_EMBEDDING_DIMENSION = 384;
const DEFAULT_HTTP_PORT = 3271;
const DEFAULT_HTTP_HOST = "127.0.0.1";

function resolvePath(path: string): string {
  return isAbsolute(path) ? path : join(process.cwd(), path);
}

export function loadConfig(overrides: ConfigOverrides = {}): Config {
  const transportMode = overrides.transportMode ?? "stdio";
  const pluginMode = overrides.pluginMode ?? false;
  // HTTP is on only in plugin mode, for the hooks of plugins released up to 3.2.0, which run
  // this server as @latest (see globalLockPath); newer ones use MCP. --no-http overrides.
  // Force HTTP on if transport mode requires it, regardless of plugin mode.
  const enableHttp = overrides.enableHttp
    ?? (transportMode === "http" || transportMode === "both" || pluginMode);

  return {
    dbPath: resolvePath(
      overrides.dbPath
      ?? process.env.VECTOR_MEMORY_DB_PATH
      ?? DEFAULT_DB_PATH
    ),
    project: normalizeProject(overrides.project ?? process.cwd()),
    embeddingModel: DEFAULT_EMBEDDING_MODEL,
    embeddingDimension: DEFAULT_EMBEDDING_DIMENSION,
    rerank:
      overrides.rerank ??
      !["0", "false", "off", "no"].includes((process.env.VECTOR_MEMORY_RERANK ?? "").toLowerCase()),
    httpPort:
      overrides.httpPort
      ?? (process.env.VECTOR_MEMORY_HTTP_PORT
        ? parseInt(process.env.VECTOR_MEMORY_HTTP_PORT, 10)
        : undefined)
      ?? DEFAULT_HTTP_PORT,
    httpHost: DEFAULT_HTTP_HOST,
    enableHttp,
    pluginMode,
    transportMode,
    conversationHistory: {
      enabled: overrides.enableHistory ?? false,
      sessionLogPath: overrides.historyPath ?? null,
      historyWeight: overrides.historyWeight ?? 0.75,
      chunkOverlap: 1,
      maxChunkMessages: 10,
      indexSubagents: false,
    },
  };
}

/**
 * Parse CLI arguments into config overrides.
 */
export function parseCliArgs(argv: string[]): ConfigOverrides {
  const args = arg(
    {
      "--db-file": String,
      "--project": String,
      "--port": Number,
      "--no-http": Boolean,
      "--plugin": Boolean,
      "--enable-history": Boolean,
      "--history-path": String,
      "--history-weight": Number,
      "--no-rerank": Boolean,

      // Aliases
      "-d": "--db-file",
      "-p": "--port",
    },
    { argv, permissive: true }
  );

  return {
    dbPath: args["--db-file"],
    project: args["--project"],
    httpPort: args["--port"],
    enableHttp: args["--no-http"] ? false : undefined,
    pluginMode: args["--plugin"] ?? undefined,
    enableHistory: args["--enable-history"] ?? undefined,
    historyPath: args["--history-path"],
    historyWeight: args["--history-weight"],
    rerank: args["--no-rerank"] ? false : undefined,
  };
}

/**
 * Resolve the session log path for conversation history indexing.
 * Returns the configured path, or auto-detects Claude Code's session directory.
 */
export function resolveSessionLogPath(config: ConversationHistoryConfig): string {
  if (config.sessionLogPath) {
    return resolvePath(config.sessionLogPath);
  }
  // Auto-detect Claude Code session log directory
  const claudeProjectsDir = join(homedir(), ".claude", "projects");
  return claudeProjectsDir;
}

// Default config for imports that don't use CLI args
export const config = loadConfig();
