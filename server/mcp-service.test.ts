import assert from "node:assert/strict";
import { once } from "node:events";
import express, { type Request } from "express";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { parseMcpClients, resolveMcpApiPermission, validateMcpProposal } from "./mcp-service";

const firstToken = "mcp-first-token-with-at-least-thirty-two-characters";

test("MCP clients require unique bearer tokens, users, stores, and known permissions", () => {
  const clients = parseMcpClients(JSON.stringify([
    {
      id: "local-agent",
      token: firstToken,
      user_id: 7,
      store_ids: [1, 3],
      permissions: ["view_reports", "process_sales"]
    }
  ]));

  assert.equal(clients.length, 1);
  assert.equal(clients[0].id, "local-agent");
  assert.deepEqual(clients[0].store_ids, [1, 3]);
  assert.deepEqual(clients[0].permissions, ["view_reports", "process_sales"]);
  assert.equal(clients[0].tokenDigest.length, 32);
  assert.deepEqual(parseMcpClients(undefined), []);

  assert.throws(() => parseMcpClients("{"), /valid JSON array/);
  assert.throws(() => parseMcpClients(JSON.stringify([
    { id: "one", token: firstToken, user_id: 7, store_ids: [1], permissions: ["view_reports"] },
    { id: "two", token: firstToken, user_id: 7, store_ids: [2], permissions: ["view_reports"] }
  ])), /unique/);
  assert.throws(() => parseMcpClients(JSON.stringify([
    { id: "one", token: "short", user_id: 7, store_ids: [], permissions: ["view_reports"] }
  ])), /POS_MCP_CLIENTS is invalid/);
  assert.throws(() => parseMcpClients(JSON.stringify([
    { id: "one", token: firstToken, user_id: 7, store_ids: [1], permissions: ["unknown_permission"] }
  ])), /POS_MCP_CLIENTS is invalid/);
});

test("MCP proposal validation accepts supported POS actions and rejects privilege-bearing fields", () => {
  assert.equal(validateMcpProposal("sale.create", {
    lines: [{ productId: 12, quantity: 2 }],
    payments: [{ method: "Cash", amount: 20 }]
  }).success, true);
  assert.equal(validateMcpProposal("sale.refund", {
    saleId: "sale-123",
    lines: [{ saleLineId: 4, quantity: 1 }]
  }).success, true);
  assert.equal(validateMcpProposal("inventory.adjust", {
    reason: "loss",
    lines: [{ productId: 12, quantity: 1 }]
  }).success, true);
  assert.equal(validateMcpProposal("shift.close", {
    closingCash: 120,
    closeReason: "Diferencia justificada"
  }).success, true);
  assert.equal(validateMcpProposal("shift.close", {
    closingCash: 120,
    closeReason: "x".repeat(501)
  }).success, false);
  assert.equal(validateMcpProposal("catalog.product.update", {
    productId: 12,
    changes: { price: 18 }
  }).success, true);
  assert.equal(validateMcpProposal("sale.create", {
    lines: [{ productId: 12, quantity: 2 }],
    payments: [{ method: "Cash", amount: 20 }],
    offlineSync: true
  }).success, false);
  assert.equal(validateMcpProposal("unsupported.action", {}).success, false);
});

test("MCP API permissions expose business routes and reject arbitrary endpoints", () => {
  assert.equal(resolveMcpApiPermission("POST", "/api/sales")?.permission, "process_sales");
  assert.equal(resolveMcpApiPermission("PUT", "/api/tax-settings")?.adminOnly, true);
  assert.equal(resolveMcpApiPermission("GET", "/api/mcp/config"), null);
  assert.equal(resolveMcpApiPermission("DELETE", "/api/admin/pos-sessions"), null);
  assert.equal(resolveMcpApiPermission("GET", "/api/products/1/../../users"), null);
});

test("MCP Streamable HTTP keeps client initialization and accepts proposal tools", async () => {
  const { registerMcpRoutes } = await import("./mcp-service");
  const originalClients = process.env.POS_MCP_CLIENTS;
  const token = "mcp-http-integration-token-with-at-least-thirty-two-characters";
  process.env.POS_MCP_CLIENTS = JSON.stringify([{
    id: "integration-client",
    token,
    user_id: 7,
    store_ids: [1],
    permissions: ["view_reports", "process_sales"]
  }]);

  const app = express();
  app.use(express.json());
  let internalApiCookie: string | undefined;
  app.get("/api/products", (request, response) => {
    internalApiCookie = request.get("cookie");
    response.json([{ id: 12, name: "Test product" }]);
  });
  const db = new DatabaseSync(":memory:");
  let adminAllowed = true;
  const internalSessions = new Set<string>();
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE users (id INTEGER PRIMARY KEY,name TEXT NOT NULL,username TEXT NOT NULL,role TEXT NOT NULL,active INTEGER NOT NULL);
    INSERT INTO users (id,name,username,role,active) VALUES (7,'Test Admin','admin','admin',1);
    CREATE TABLE stores (id INTEGER PRIMARY KEY,name TEXT NOT NULL);
    INSERT INTO stores (id,name) VALUES (1,'Test store');
  `);
  let listener: ReturnType<typeof app.listen> | undefined;
  let client: Client | undefined;
  let managedClient: Client | undefined;
  try {
    registerMcpRoutes(app, db, {
      userIsActive: () => true,
      isAdmin: () => adminAllowed,
      storeIsAccessible: () => true,
      getUserStores: () => [{ id: 1, name: "Test store" }],
      userHasPermission: () => true,
      createMcpSession: () => {
        const sessionId = "internal-mcp-session";
        internalSessions.add(sessionId);
        return sessionId;
      },
      deleteMcpSession: (sessionId) => internalSessions.delete(sessionId),
      canAccessBackOffice: () => true,
      audit: () => undefined,
      requireUser: (request, _response, next) => {
        (request as Request & { user?: { id: number; storeId: number; role: string } }).user = {
          id: 7,
          storeId: 1,
          role: "admin"
        };
        next();
      }
    }, 4174);
    listener = app.listen(0, "127.0.0.1");
    await once(listener, "listening");
    const address = listener.address();
    assert.ok(address && typeof address !== "string");
    const appUrl = `http://127.0.0.1:${address.port}`;
    const endpoint = `${appUrl}/mcp`;
    adminAllowed = false;
    const forbiddenConfig = await fetch(`${appUrl}/api/mcp/config`);
    assert.equal(forbiddenConfig.status, 403);
    adminAllowed = true;
    const configResponse = await fetch(`${appUrl}/api/mcp/config`);
    assert.equal(configResponse.status, 200);
    const configBody = await configResponse.json() as {
      endpointPath: string;
      clients: unknown[];
      permissions: Array<{ id: string }>;
    };
    assert.equal(configBody.endpointPath, "/mcp");
    assert.equal(configBody.clients.length, 1);
    assert.equal(configBody.permissions.some(({ id }) => id === "manage_system_settings"), true);
    assert.equal(JSON.stringify(configBody).includes(token), false);
    adminAllowed = false;
    const forbiddenMetricsResponse = await fetch(`${appUrl}/api/mcp/metrics`);
    assert.equal(forbiddenMetricsResponse.status, 403);
    adminAllowed = true;
    const invalidMetricsResponse = await fetch(`${appUrl}/api/mcp/metrics?from=invalid`);
    assert.equal(invalidMetricsResponse.status, 400);

    const invalidScopeResponse = await fetch(`${appUrl}/api/mcp/clients`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Out of scope",
        userId: 7,
        storeIds: [2],
        permissions: ["view_reports"]
      })
    });
    assert.equal(invalidScopeResponse.status, 400);

    const createResponse = await fetch(`${appUrl}/api/mcp/clients`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Dashboard integration",
        userId: 7,
        storeIds: [1],
        permissions: ["view_reports"]
      })
    });
    assert.equal(createResponse.status, 201);
    const created = await createResponse.json() as {
      client: { id: string };
      token: string;
    };
    assert.equal(created.token.length >= 32, true);
    const storedCredential = db.prepare("SELECT token_digest FROM mcp_clients WHERE id=?")
      .get(created.client.id) as { token_digest: string };
    assert.notEqual(storedCredential.token_digest, created.token);
    const updatedConfigResponse = await fetch(`${appUrl}/api/mcp/config`);
    const updatedConfig = await updatedConfigResponse.json() as { clients: unknown[] };
    assert.equal(updatedConfig.clients.length, 2);
    assert.equal(JSON.stringify(updatedConfig).includes(created.token), false);

    const managedTransport = new StreamableHTTPClientTransport(
      new URL(endpoint),
      { requestInit: { headers: { authorization: `Bearer ${created.token}` } } }
    );
    managedClient = new Client({ name: "dashboard-managed-client", version: "1.0.0" });
    await managedClient.connect(managedTransport);
    assert.equal((await managedClient.listTools()).tools.length > 0, true);

    const unauthorized = await fetch(endpoint, { method: "POST", body: "{}" });
    assert.equal(unauthorized.status, 401);
    const transport = new StreamableHTTPClientTransport(
      new URL(endpoint),
      { requestInit: { headers: { authorization: `Bearer ${token}` } } }
    );
    client = new Client({ name: "test-client", version: "1.0.0" });
    await client.connect(transport);

    const tools = await client.listTools();
    assert.deepEqual(tools.tools.map(({ name }) => name).sort(), [
      "call_pos_api",
      "get_inventory_status",
      "get_sales_summary",
      "list_products",
      "propose_action"
    ]);

    const arbitraryRoute = await client.callTool({
      name: "call_pos_api",
      arguments: { store_id: 1, method: "GET", path: "/api/mcp/config" }
    });
    assert.equal(arbitraryRoute.isError, true);
    const crossStoreQuery = await client.callTool({
      name: "call_pos_api",
      arguments: {
        store_id: 1,
        method: "GET",
        path: "/api/products",
        query: { storeIds: "2" }
      }
    });
    assert.equal(crossStoreQuery.isError, true);
    const apiResult = await client.callTool({
      name: "call_pos_api",
      arguments: { store_id: 1, method: "GET", path: "/api/products" }
    });
    assert.equal(apiResult.isError, undefined);
    assert.match(internalApiCookie || "", /pos_session=internal-mcp-session/);
    assert.deepEqual([...internalSessions], []);
    assert.match(JSON.stringify(apiResult.content), /Test product/);

    const outOfScope = await client.callTool({
      name: "propose_action",
      arguments: { action: "shift.open", store_id: 2, payload: { openingCash: 30 } }
    });
    assert.equal(outOfScope.isError, true);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM mcp_action_proposals").get() as { count: number }).count, 0);

    const result = await client.callTool({
      name: "propose_action",
      arguments: { action: "shift.open", store_id: 1, payload: { openingCash: 30 } }
    });
    assert.equal(result.isError, undefined);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM mcp_action_proposals").get() as { count: number }).count, 1);
    assert.equal((db.prepare("SELECT status FROM mcp_action_proposals").get() as { status: string }).status, "pending");
    const metricsResponse = await fetch(`${appUrl}/api/mcp/metrics?clientId=integration-client&clientSource=environment`);
    assert.equal(metricsResponse.status, 200);
    const metrics = await metricsResponse.json() as {
      summary: { requestCount: number; toolCallCount: number };
      clients: Array<{ id: string; toolCallCount: number }>;
      events: Array<Record<string, unknown>>;
    };
    assert.equal(metrics.summary.requestCount > 0, true);
    assert.equal(metrics.summary.toolCallCount > 0, true);
    assert.equal(Number(metrics.clients.find((entry) => entry.id === "integration-client")?.toolCallCount) > 0, true);
    assert.equal(metrics.events.some((entry) => entry.action === "shift.open"), true);
    assert.equal(JSON.stringify(metrics).includes(token), false);
    assert.equal(metrics.events.some((entry) => "payload" in entry), false);

    await managedClient.close();
    managedClient = undefined;
    const revokeResponse = await fetch(`${appUrl}/api/mcp/clients/${encodeURIComponent(created.client.id)}`, {
      method: "DELETE"
    });
    assert.equal(revokeResponse.status, 200);
    const revokedCredential = await fetch(endpoint, {
      headers: { authorization: `Bearer ${created.token}` }
    });
    assert.equal(revokedCredential.status, 401);
  } finally {
    if (client) await client.close();
    if (managedClient) await managedClient.close();
    if (listener) {
      listener.close();
      await once(listener, "close");
    }
    db.close();
    if (originalClients === undefined) delete process.env.POS_MCP_CLIENTS;
    else process.env.POS_MCP_CLIENTS = originalClients;
  }
});
