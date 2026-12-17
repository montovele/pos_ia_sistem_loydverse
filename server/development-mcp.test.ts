import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  listDevelopmentFiles,
  normalizeDevelopmentPath,
  readDevelopmentFile,
  searchDevelopmentFiles,
  validateDevelopmentWorktree,
  writeDevelopmentFile
} from "./development-mcp-utils";
import { registerDevelopmentMcpRoutes } from "./development-mcp";

function firstTextContent(result: unknown) {
  if (typeof result !== "object" || result === null || !("content" in result) || !Array.isArray(result.content)) {
    throw new Error("MCP tool response has no content list.");
  }
  const first: unknown = result.content[0];
  if (typeof first !== "object" || first === null || !("type" in first) || first.type !== "text" ||
    !("text" in first) || typeof first.text !== "string") {
    throw new Error("MCP tool response has no text block.");
  }
  return first.text;
}

async function createFeatureWorktree() {
  const root = await mkdtemp(join(tmpdir(), "pandemana-dev-mcp-"));
  await mkdir(join(root, "src"), { recursive: true });
  await mkdir(join(root, "server"), { recursive: true });
  await writeFile(join(root, "package.json"), JSON.stringify({ name: "dev-mcp-test" }));
  await writeFile(join(root, "src", "app.ts"), "export const appName = 'POS';\n");
  await writeFile(join(root, "server", "api.ts"), "export const endpoint = '/api';\n");
  execFileSync("git", ["init", "-b", "feature/dev-mcp-test"], { cwd: root, stdio: "ignore" });
  execFileSync("git", ["config", "user.name", "Development MCP Test"], { cwd: root, stdio: "ignore" });
  execFileSync("git", ["config", "user.email", "dev-mcp-test@example.invalid"], { cwd: root, stdio: "ignore" });
  execFileSync("git", ["add", "package.json", "src", "server"], { cwd: root, stdio: "ignore" });
  execFileSync("git", ["commit", "-m", "Create isolated test worktree"], { cwd: root, stdio: "ignore" });
  return root;
}

test("development workspace permits only source paths and compare-and-write updates", async (t) => {
  const root = await createFeatureWorktree();
  t.after(() => rm(root, { recursive: true, force: true }));

  assert.throws(() => normalizeDevelopmentPath("../.env"), /parent path segments/);
  assert.throws(() => normalizeDevelopmentPath("package.json"), /Only src/);
  assert.throws(() => normalizeDevelopmentPath("server/.env"), /Hidden/);
  assert.throws(() => normalizeDevelopmentPath("src/node_modules/secret.ts"), /excluded/);

  const initial = await readDevelopmentFile(root, "src/app.ts");
  const files = await listDevelopmentFiles(root);
  assert.deepEqual(files.files, ["server/api.ts", "src/app.ts"]);
  assert.ok(files.files.includes("src/app.ts"));
  assert.ok(files.files.includes("server/api.ts"));

  const search = await searchDevelopmentFiles(root, "POS");
  assert.deepEqual(search.matches.map(({ path, line }) => ({ path, line })), [{ path: "src/app.ts", line: 1 }]);

  await writeDevelopmentFile(root, "src/app.ts", "export const appName = 'Pandemana';\n", initial.sha256);
  assert.equal(await readFile(join(root, "src", "app.ts"), "utf8"), "export const appName = 'Pandemana';\n");
  await assert.rejects(
    writeDevelopmentFile(root, "src/app.ts", "stale overwrite", initial.sha256),
    /changed since it was read/
  );
});

test("development workspace stops search at the 25 MB scan limit", async (t) => {
  const root = await createFeatureWorktree();
  t.after(() => rm(root, { recursive: true, force: true }));

  for (let index = 0; index < 25; index += 1) {
    const content = index === 0 ? `needle${"x".repeat(999_994)}` : "x".repeat(1_000_000);
    await writeFile(join(root, "src", `f${index.toString().padStart(2, "0")}.ts`), content);
  }
  await writeFile(join(root, "src", "fzz.ts"), `needle${"x".repeat(999_994)}`);

  const search = await searchDevelopmentFiles(root, "needle");
  assert.equal(search.truncated, true);
  assert.deepEqual(search.matches.map(({ path }) => path), ["src/f00.ts"]);
});

test("development MCP requires a clean non-main Git worktree", async (t) => {
  const root = await createFeatureWorktree();
  t.after(() => rm(root, { recursive: true, force: true }));

  const valid = await validateDevelopmentWorktree(root);
  assert.equal(valid.branch, "feature/dev-mcp-test");

  execFileSync("git", ["branch", "-m", "main"], { cwd: root, stdio: "ignore" });
  await assert.rejects(validateDevelopmentWorktree(root), /refuses to edit the main or master branch/);

  execFileSync("git", ["branch", "-m", "feature/dev-mcp-test"], { cwd: root, stdio: "ignore" });
  await writeFile(join(root, "server", "api.ts"), "modified\n");
  await assert.rejects(validateDevelopmentWorktree(root), /worktree must be clean/);
});

test("remote development MCP authenticates, scopes tools, and writes only on a feature worktree", async (t) => {
  const root = await createFeatureWorktree();
  t.after(() => rm(root, { recursive: true, force: true }));
  const token = "remote-development-mcp-test-token-which-is-at-least-forty-characters";
  const app = express();
  registerDevelopmentMcpRoutes(app, {
    workspaceRoot: root,
    token,
    allowedOrigins: ["https://claude.ai"]
  });
  const listener = app.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const address = listener.address();
  assert.ok(address && typeof address !== "string");
  const endpoint = `http://127.0.0.1:${address.port}/mcp`;
  const client = new Client({ name: "development-mcp-test", version: "1.0.0" });
  try {
    const unauthorized = await fetch(endpoint, { method: "POST", body: "{}" });
    assert.equal(unauthorized.status, 401);

    const blockedOrigin = await fetch(endpoint, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, origin: "https://not-allowed.example" },
      body: "{}"
    });
    assert.equal(blockedOrigin.status, 403);

    const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
      requestInit: { headers: { authorization: `Bearer ${token}` } }
    });
    await client.connect(transport);
    const tools = await client.listTools();
    assert.deepEqual(tools.tools.map(({ name }) => name).sort(), [
      "workspace_list_files",
      "workspace_read_file",
      "workspace_search",
      "workspace_typecheck",
      "workspace_write_file"
    ]);

    const readResult = await client.callTool({
      name: "workspace_read_file",
      arguments: { path: "src/app.ts" }
    });
    assert.equal(readResult.isError, undefined);
    const readValue: unknown = JSON.parse(firstTextContent(readResult));
    if (typeof readValue !== "object" || readValue === null ||
      !("sha256" in readValue) || typeof readValue.sha256 !== "string") {
      throw new Error("File read response has no SHA-256.");
    }

    const writeResult = await client.callTool({
      name: "workspace_write_file",
      arguments: {
        path: "src/app.ts",
        content: "export const appName = 'Updated';\n",
        expected_sha256: readValue.sha256
      }
    });
    assert.equal(writeResult.isError, undefined);
    assert.equal(await readFile(join(root, "src", "app.ts"), "utf8"), "export const appName = 'Updated';\n");

    const deniedPath = await client.callTool({
      name: "workspace_read_file",
      arguments: { path: "../.env" }
    });
    assert.equal(deniedPath.isError, true);
  } finally {
    await client.close();
    listener.close();
    await once(listener, "close");
  }
});
