import assert from "node:assert/strict";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import express, { type RequestHandler } from "express";
import {
  createHttpErrorLoggingMiddleware,
  httpErrorLogRetentionDays,
  initializeHttpErrorLogSchema,
  registerSuperadminHttpErrorLogRoute,
  setHttpErrorLogDetails
} from "./http-error-logs";

async function createTestServer() {
  const db = new DatabaseSync(":memory:");
  initializeHttpErrorLogSchema(db);
  const app = express();
  app.use(express.json());
  app.use(createHttpErrorLoggingMiddleware(db));
  app.get("/api/success", (_req, res) => res.json({ ok: true }));
  app.get("/api/client-error", (_req, res) => res.status(400).json({
    error: "Invalid request; password=hidden for owner@example.com"
  }));
  app.get("/api/exception", (_req, _res, next) => {
    next(new Error("Database failure; access_token=hidden"));
  });
  app.use((error: Error, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    setHttpErrorLogDetails(req, error);
    res.status(500).json({ error: "No se pudo completar la solicitud." });
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return {
    app,
    db,
    url: `http://127.0.0.1:${address.port}`,
    async close() {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
      db.close();
    }
  };
}

test("logs API errors and exceptions without bodies or secrets, but ignores successful requests", async () => {
  const context = await createTestServer();
  try {
    await fetch(`${context.url}/api/success`);
    await fetch(`${context.url}/api/client-error?access_token=query-secret`);
    await fetch(`${context.url}/api/exception`);

    const logs = context.db.prepare(`
      SELECT method,path,status_code AS statusCode,duration_ms AS durationMs,message,stack
      FROM http_error_logs ORDER BY id
    `).all() as Array<{
      method: string;
      path: string;
      statusCode: number;
      durationMs: number;
      message: string;
      stack: string | null;
    }>;
    assert.equal(logs.length, 2);
    assert.equal(logs[0].path, "/api/client-error");
    assert.equal(logs[0].statusCode, 400);
    assert.equal(logs[0].message, "Invalid request; password=[redacted] for [redacted email]");
    assert.ok(logs[0].durationMs >= 0);
    assert.equal(logs[0].stack, null);
    assert.equal(logs[1].statusCode, 500);
    assert.equal(logs[1].message, "Database failure; access_token=[redacted]");
    assert.match(logs[1].stack || "", /Database failure/);
    assert.doesNotMatch(JSON.stringify(logs), /query-secret|hidden/);
  } finally {
    await context.close();
  }
});

test("expires logs after seven days and limits the superadmin query", async () => {
  const context = await createTestServer();
  try {
    const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    context.db.prepare(`
      INSERT INTO http_error_logs(method,path,status_code,duration_ms,message,created_at)
      VALUES('GET','/api/old',500,1,'old',?)
    `).run(old);

    const allow: RequestHandler = (_req, _res, next) => next();
    registerSuperadminHttpErrorLogRoute(context.app, context.db, allow, allow);
    const response = await fetch(`${context.url}/api/superadmin/http-error-logs`);
    assert.equal(response.status, 200);
    const payload = await response.json() as { logs: unknown[]; retentionDays: number };
    assert.equal(payload.logs.length, 0);
    assert.equal(payload.retentionDays, httpErrorLogRetentionDays);
  } finally {
    await context.close();
  }
});

test("protects global HTTP logs with both authentication and superadmin checks", async () => {
  const context = await createTestServer();
  try {
    context.db.prepare(`
      INSERT INTO http_error_logs(method,path,status_code,duration_ms,message,created_at)
      VALUES('GET','/api/private',500,1,'private exception',?)
    `).run(new Date().toISOString());
    const deny: RequestHandler = (_req, res) => {
      res.status(403).json({ error: "Se requieren permisos de superadministrador." });
    };
    const allow: RequestHandler = (_req, _res, next) => next();
    registerSuperadminHttpErrorLogRoute(context.app, context.db, allow, deny);
    const response = await fetch(`${context.url}/api/superadmin/http-error-logs`);
    assert.equal(response.status, 403);
    assert.doesNotMatch(await response.text(), /private exception/);
  } finally {
    await context.close();
  }
});
