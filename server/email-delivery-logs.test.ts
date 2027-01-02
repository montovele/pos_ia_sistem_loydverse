import assert from "node:assert/strict";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import express, { type RequestHandler } from "express";
import {
  emailDeliveryLogRetentionDays,
  initializeEmailDeliveryLogSchema,
  recordEmailDeliveryLog,
  registerSuperadminEmailDeliveryLogRoute
} from "./email-delivery-logs";

async function createEmailLogServer() {
  const db = new DatabaseSync(":memory:");
  initializeEmailDeliveryLogSchema(db);
  const app = express();
  const allow: RequestHandler = (_req, _res, next) => next();
  registerSuperadminEmailDeliveryLogRoute(app, db, allow, allow);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");

  return {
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

test("superadmin email logs expose delivery diagnostics without recipient, code, or message", async () => {
  const context = await createEmailLogServer();
  try {
    recordEmailDeliveryLog(context.db, {
      kind: "registration",
      outcome: "failed",
      referenceId: 17,
      error: Object.assign(new Error("Rejected email for owner@example.com; code=123456"), {
        code: "ESOCKET",
        responseCode: 421,
        command: "CONN",
        message: "self-signed certificate in certificate chain",
        cause: Object.assign(new Error("Connection refused"), { code: "ECONNREFUSED" })
      })
    });

    const response = await fetch(`${context.url}/api/superadmin/email-delivery-logs`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const payload = await response.json() as {
      logs: Array<Record<string, unknown>>;
      retentionDays: number;
    };
    assert.equal(payload.retentionDays, emailDeliveryLogRetentionDays);
    assert.equal(payload.logs.length, 1);
    assert.deepEqual(payload.logs[0], {
      id: 1,
      kind: "registration",
      outcome: "failed",
      stage: "smtp-send",
      referenceId: 17,
      errorType: "Error",
      errorCode: "ESOCKET",
      responseCode: 421,
      command: "CONN",
      causeCode: "ECONNREFUSED",
      tlsError: "self-signed certificate in certificate chain",
      createdAt: payload.logs[0].createdAt
    });
    assert.doesNotMatch(JSON.stringify(payload), /owner@example\.com|123456|Rejected email|Connection refused/);
  } finally {
    await context.close();
  }
});

test("superadmin email log endpoint enforces both authentication checks and prunes expired records", async () => {
  const context = await createEmailLogServer();
  try {
    const old = new Date(Date.now() - (emailDeliveryLogRetentionDays + 1) * 24 * 60 * 60 * 1000).toISOString();
    context.db.prepare(`
      INSERT INTO email_delivery_logs(kind,outcome,stage,created_at)
      VALUES('registration','accepted','smtp-send',?)
    `).run(old);

    const app = express();
    const requireUser: RequestHandler = (req, res, next) => {
      if (req.header("x-test-auth") !== "authenticated") {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }
      next();
    };
    const requireSuperadmin: RequestHandler = (req, res, next) => {
      if (req.header("x-test-role") !== "superadmin") {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
      next();
    };
    registerSuperadminEmailDeliveryLogRoute(app, context.db, requireUser, requireSuperadmin);
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    try {
      const url = `http://127.0.0.1:${address.port}/api/superadmin/email-delivery-logs`;
      assert.equal((await fetch(url)).status, 401);
      assert.equal((await fetch(url, { headers: { "x-test-auth": "authenticated" } })).status, 403);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }

    const response = await fetch(`${context.url}/api/superadmin/email-delivery-logs`);
    const payload = await response.json() as { logs: unknown[] };
    assert.equal(payload.logs.length, 0);
    assert.equal((context.db.prepare("SELECT COUNT(*) AS count FROM email_delivery_logs").get() as { count: number }).count, 0);
  } finally {
    await context.close();
  }
});
