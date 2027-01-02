import assert from "node:assert/strict";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import express from "express";
import { registerPasswordRecoveryRoutes } from "./password-recovery";

async function createRecoveryTestServer(
  sendVerificationCode = async (_email: string, _code: string) => {},
  emailConfigured = true
) {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL,
      email TEXT NOT NULL,
      email_verified_at TEXT,
      password_hash TEXT NOT NULL,
      active INTEGER NOT NULL
    );
    CREATE TABLE sessions (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL);
    CREATE TABLE password_recovery_codes (
      user_id INTEGER PRIMARY KEY,
      code_hash TEXT NOT NULL,
      requested_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      failed_attempts INTEGER NOT NULL DEFAULT 0
    );
  `);
  db.prepare("INSERT INTO users(id,username,email,email_verified_at,password_hash,active) VALUES(1,?,?,?,?,1)")
    .run("sam.lee", "sam@example.com", new Date().toISOString(), "old-password-hash");

  const sessions = new Map([["active-session", { userId: 1, storeId: 2, expiresAt: Date.now() + 60_000, posMode: false }]]);
  db.prepare("INSERT INTO sessions(id,user_id) VALUES('active-session',1)").run();
  const app = express();
  app.use(express.json());
  registerPasswordRecoveryRoutes(app, {
    db,
    sessions,
    hashPassword: (password) => `hashed:${password}`,
    verifyPassword: (password, encoded) => encoded === `hashed:${password}`,
    sendVerificationCode,
    emailConfigured,
    audit: () => {}
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");

  return {
    db,
    sessions,
    url: `http://127.0.0.1:${address.port}`,
    async close() {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
      db.close();
    }
  };
}

test("recovery request is generic and a valid code resets the password and revokes sessions", async () => {
  const sentCodes: Array<{ email: string; code: string }> = [];
  const context = await createRecoveryTestServer(async (email, code) => {
    sentCodes.push({ email, code });
  });
  try {
    const request = await fetch(`${context.url}/api/auth/recovery/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "sam.lee", email: "sam@example.com" })
    });
    assert.equal(request.status, 202);
    assert.match((await request.json()).message, /Si los datos coinciden/);
    assert.equal(sentCodes.length, 1);
    assert.deepEqual(
      { ...(context.db.prepare("SELECT kind,outcome,stage FROM email_delivery_logs").get() as Record<string, unknown>) },
      { kind: "password-recovery", outcome: "accepted", stage: "smtp-send" }
    );
    assert.equal(sentCodes[0].email, "sam@example.com");
    assert.match(sentCodes[0].code, /^\d{6}$/);

    const unknownAccount = await fetch(`${context.url}/api/auth/recovery/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "sam.lee", email: "other@example.com" })
    });
    assert.equal(unknownAccount.status, 202);
    assert.equal(sentCodes.length, 1);

    const reset = await fetch(`${context.url}/api/auth/recovery/reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "sam.lee",
        email: "sam@example.com",
        code: sentCodes[0].code,
        password: "new-password-123"
      })
    });
    assert.equal(reset.status, 200);
    assert.match((await reset.json()).message, /cambió correctamente/);
    assert.equal((context.db.prepare("SELECT password_hash FROM users WHERE id=1").get() as { password_hash: string }).password_hash,
      "hashed:new-password-123");
    assert.equal((context.db.prepare("SELECT COUNT(*) AS count FROM sessions").get() as { count: number }).count, 0);
    assert.equal(context.sessions.size, 0);

    const reusedCode = await fetch(`${context.url}/api/auth/recovery/reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "sam.lee",
        email: "sam@example.com",
        code: sentCodes[0].code,
        password: "another-new-password"
      })
    });
    assert.equal(reusedCode.status, 400);
  } finally {
    await context.close();
  }
});

test("records failed recovery email delivery without exposing the recipient or code", async () => {
  const context = await createRecoveryTestServer(async () => {
    throw Object.assign(new Error("Mailbox rejected"), { code: "EENVELOPE", responseCode: 550 });
  });
  try {
    const response = await fetch(`${context.url}/api/auth/recovery/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "sam.lee", email: "sam@example.com" })
    });
    assert.equal(response.status, 202);
    const log = { ...(context.db.prepare(`
      SELECT kind,outcome,error_code,response_code FROM email_delivery_logs
    `).get() as Record<string, unknown>) };
    assert.deepEqual(log, {
      kind: "password-recovery",
      outcome: "failed",
      error_code: "EENVELOPE",
      response_code: 550
    });
    assert.doesNotMatch(JSON.stringify(log), /sam@example\.com|Mailbox rejected/);
  } finally {
    await context.close();
  }
});

test("recovery code is disabled after five incorrect attempts", async () => {
  const sentCodes: string[] = [];
  const context = await createRecoveryTestServer(async (_email, code) => {
    sentCodes.push(code);
  });
  try {
    await fetch(`${context.url}/api/auth/recovery/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "sam.lee", email: "sam@example.com" })
    });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await fetch(`${context.url}/api/auth/recovery/reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "sam.lee",
          email: "sam@example.com",
          code: "000000",
          password: "new-password-123"
        })
      });
      assert.equal(response.status, 400);
    }
    assert.equal((context.db.prepare("SELECT code_hash FROM password_recovery_codes WHERE user_id=1").get() as { code_hash: string }).code_hash, "");
    assert.notEqual(sentCodes[0], "000000");
  } finally {
    await context.close();
  }
});

test("missing SMTP configuration returns the same service error for any account", async () => {
  const context = await createRecoveryTestServer(undefined, false);
  try {
    const responses = await Promise.all(["sam@example.com", "other@example.com"].map((email) =>
      fetch(`${context.url}/api/auth/recovery/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "sam.lee", email })
      })
    ));
    assert.deepEqual(responses.map((response) => response.status), [503, 503]);
    const messages = await Promise.all(responses.map(async (response) => (await response.json()).error));
    assert.equal(messages[0], messages[1]);
    assert.match(messages[0], /no está configurada/);
  } finally {
    await context.close();
  }
});

test("expired recovery codes cannot reset the password", async () => {
  const sentCodes: string[] = [];
  const context = await createRecoveryTestServer(async (_email, code) => {
    sentCodes.push(code);
  });
  try {
    await fetch(`${context.url}/api/auth/recovery/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "sam.lee", email: "sam@example.com" })
    });
    context.db.prepare("UPDATE password_recovery_codes SET expires_at=? WHERE user_id=1")
      .run(new Date(Date.now() - 1_000).toISOString());
    const reset = await fetch(`${context.url}/api/auth/recovery/reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "sam.lee",
        email: "sam@example.com",
        code: sentCodes[0],
        password: "new-password-123"
      })
    });
    assert.equal(reset.status, 400);
    assert.equal((context.db.prepare("SELECT password_hash FROM users WHERE id=1").get() as { password_hash: string }).password_hash,
      "old-password-hash");
  } finally {
    await context.close();
  }
});
