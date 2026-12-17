import { createHash, timingSafeEqual } from "node:crypto";
import { execFile } from "node:child_process";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import express, { type Request, type Response } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import {
  listDevelopmentFiles,
  readDevelopmentFile,
  searchDevelopmentFiles,
  validateDevelopmentWorktree,
  writeDevelopmentFile
} from "./development-mcp-utils";

const requestLimit = 300;
const requestWindowMs = 60_000;
const validationTimeoutMs = 120_000;

export interface DevelopmentMcpConfig {
  workspaceRoot: string;
  token: string;
  allowedOrigins: readonly string[];
}

function textResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
}

function toolError(error: unknown) {
  return {
    isError: true,
    content: [{
      type: "text" as const,
      text: error instanceof Error ? error.message : "The development MCP operation failed."
    }]
  };
}

function registerDevelopmentTools(server: McpServer, config: DevelopmentMcpConfig) {
  server.registerTool("workspace_list_files", {
    title: "List development files",
    description: "List source and backend files in the configured feature worktree.",
    inputSchema: { directory: z.string().max(300).optional() },
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, async ({ directory }) => {
    try {
      return textResult(await listDevelopmentFiles(config.workspaceRoot, directory || ""));
    } catch (error) {
      return toolError(error);
    }
  });

  server.registerTool("workspace_read_file", {
    title: "Read a development file",
    description: "Read an allowed text file and return its SHA-256 for safe compare-and-write updates.",
    inputSchema: { path: z.string().min(1).max(500) },
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, async ({ path }) => {
    try {
      return textResult(await readDevelopmentFile(config.workspaceRoot, path));
    } catch (error) {
      return toolError(error);
    }
  });

  server.registerTool("workspace_search", {
    title: "Search the development workspace",
    description: "Search literal text in allowed source and server files; this does not execute commands.",
    inputSchema: {
      query: z.string().min(1).max(200),
      case_sensitive: z.boolean().optional(),
      max_results: z.number().int().min(1).max(100).optional()
    },
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, async ({ query, case_sensitive, max_results }) => {
    try {
      return textResult(await searchDevelopmentFiles(config.workspaceRoot, query, {
        caseSensitive: case_sensitive,
        maxResults: max_results
      }));
    } catch (error) {
      return toolError(error);
    }
  });

  server.registerTool("workspace_write_file", {
    title: "Write a development file",
    description: "Write source changes only in the configured clean feature worktree. The caller must provide the current SHA-256; null is only for a new file. Human review is required before merge or deployment.",
    inputSchema: {
      path: z.string().min(1).max(500),
      content: z.string().max(1_000_000),
      expected_sha256: z.string().regex(/^[a-f0-9]{64}$/i).nullable()
    },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false }
  }, async ({ path, content, expected_sha256 }) => {
    try {
      const result = await writeDevelopmentFile(config.workspaceRoot, path, content, expected_sha256);
      console.info(JSON.stringify({ event: "development_mcp.write", path: result.path, sha256: result.sha256 }));
      return textResult(result);
    } catch (error) {
      return toolError(error);
    }
  });

  server.registerTool("workspace_typecheck", {
    title: "Type-check development workspace",
    description: "Run the fixed TypeScript no-emit check. No shell or caller-supplied command is executed.",
    inputSchema: {},
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
  }, async () => {
    const typeScriptCli = resolve(config.workspaceRoot, "node_modules", "typescript", "bin", "tsc");
    try {
      await new Promise<void>((resolvePromise, reject) => {
        execFile(process.execPath, [typeScriptCli, "--noEmit"], {
          cwd: config.workspaceRoot,
          timeout: validationTimeoutMs,
          maxBuffer: 2_000_000,
          env: safeValidationEnvironment()
        }, (error, stdout, stderr) => {
          if (error) {
            const output = `${stdout || ""}${stderr || ""}`.trim().slice(-16_000);
            reject(new Error(output || "TypeScript validation failed."));
            return;
          }
          resolvePromise();
        });
      });
      return textResult({ ok: true, command: "tsc --noEmit" });
    } catch (error) {
      return toolError(error);
    }
  });
}

function safeValidationEnvironment(): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = { NODE_ENV: "test" };
  for (const key of ["PATH", "Path", "SystemRoot", "WINDIR", "TEMP", "TMP"]) {
    const value = process.env[key];
    if (value) environment[key] = value;
  }
  return environment;
}

function createMcpServer(config: DevelopmentMcpConfig) {
  const server = new McpServer({ name: "Pandemana POS Development Workspace", version: "1.0.0" });
  registerDevelopmentTools(server, config);
  return server;
}

export function registerDevelopmentMcpRoutes(
  app: express.Express,
  config: DevelopmentMcpConfig
) {
  const tokenDigest = createHash("sha256").update(config.token).digest();
  const requestCounts = new Map<string, { startedAt: number; count: number }>();

  app.disable("x-powered-by");
  app.use("/mcp", (request, response, next) => {
    const remoteAddress = request.socket.remoteAddress || "unknown";
    const now = Date.now();
    const currentCount = requestCounts.get(remoteAddress);
    if (currentCount && now - currentCount.startedAt < requestWindowMs && currentCount.count >= requestLimit) {
      response.status(429).json({ error: "Development MCP request limit exceeded." });
      return;
    }
    requestCounts.set(remoteAddress, !currentCount || now - currentCount.startedAt >= requestWindowMs
      ? { startedAt: now, count: 1 }
      : { ...currentCount, count: currentCount.count + 1 });
    if (requestCounts.size > 1000) {
      for (const [address, entry] of requestCounts) {
        if (now - entry.startedAt >= requestWindowMs) requestCounts.delete(address);
      }
    }
    next();
  });
  app.all("/mcp", (request, response, next) => {
    if (!["GET", "POST", "DELETE"].includes(request.method)) {
      response.status(405).json({ error: "Unsupported MCP HTTP method." });
      return;
    }
    const origin = request.get("origin");
    if (origin && !config.allowedOrigins.includes(origin)) {
      response.status(403).json({ error: "This MCP origin is not allowed." });
      return;
    }
    const match = /^Bearer ([^\s]+)$/i.exec(request.get("authorization") || "");
    const suppliedDigest = createHash("sha256").update(match?.[1] || "").digest();
    if (!timingSafeEqual(tokenDigest, suppliedDigest)) {
      response.setHeader("WWW-Authenticate", "Bearer");
      response.status(401).json({ error: "Valid development MCP credentials are required." });
      return;
    }
    next();
  }, express.json({ limit: "2mb" }), async (request: Request, response: Response) => {
    const server = createMcpServer(config);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    try {
      await server.connect(transport);
      await transport.handleRequest(request, response, request.body);
    } catch (error) {
      console.error("Development MCP request failed:", error instanceof Error ? error.message : "unknown error");
      if (response.headersSent) response.end();
      else response.status(500).json({ error: "Development MCP request failed." });
    } finally {
      await server.close();
      await transport.close();
    }
  });
}

function parseDevelopmentMcpConfig(): DevelopmentMcpConfig {
  const token = process.env.POS_DEV_MCP_TOKEN?.trim() || "";
  if (token.length < 40) throw new Error("POS_DEV_MCP_TOKEN must contain at least 40 characters.");
  const workspaceRoot = process.env.POS_DEV_MCP_WORKSPACE?.trim() || "";
  if (!workspaceRoot) throw new Error("POS_DEV_MCP_WORKSPACE must point to a dedicated Git feature worktree.");
  const allowedOrigins = (process.env.POS_DEV_MCP_ALLOWED_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (!allowedOrigins.length || allowedOrigins.some((origin) => {
    try {
      const url = new URL(origin);
      return url.protocol !== "https:" || url.origin !== origin;
    } catch {
      return true;
    }
  })) {
    throw new Error("POS_DEV_MCP_ALLOWED_ORIGINS must contain one or more exact HTTPS origins.");
  }
  return { token, workspaceRoot, allowedOrigins };
}

export async function startDevelopmentMcp() {
  const config = parseDevelopmentMcpConfig();
  const worktree = await validateDevelopmentWorktree(config.workspaceRoot);
  const port = Number(process.env.POS_DEV_MCP_PORT || 4176);
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) {
    throw new Error("POS_DEV_MCP_PORT must be an integer between 1024 and 65535.");
  }
  config.workspaceRoot = worktree.root;

  const app = express();
  registerDevelopmentMcpRoutes(app, config);
  const listener = app.listen(port, "127.0.0.1", () => {
    console.info(`Development MCP listening on http://127.0.0.1:${port}/mcp for branch ${worktree.branch}.`);
  });
  listener.on("error", (error) => {
    console.error("Development MCP failed to listen:", error.message);
    process.exitCode = 1;
  });
}

const entryPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (entryPath && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(entryPath)) {
  void startDevelopmentMcp().catch((error: unknown) => {
    console.error("Development MCP did not start:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 1;
  });
}
