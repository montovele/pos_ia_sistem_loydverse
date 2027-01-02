import assert from "node:assert/strict";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import express from "express";
import { registerEmailAuthRoutes } from "./email-auth";

async function createEmailAuthTestServer(
  sendRegistrationCode = async (_email: string, _code: string) => {},
  sendEmailVerificationCode = async (_email: string, _code: string) => {},
  emailConfigured = true
) {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      username TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      email_verified_at TEXT,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      access_role_id TEXT,
      active INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      is_superadmin INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE saas_accounts (
      id INTEGER PRIMARY KEY,
      owner_user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE stores (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT NOT NULL,
      active INTEGER NOT NULL,
      account_id INTEGER
    );
    CREATE TABLE user_stores (user_id INTEGER NOT NULL, store_id INTEGER NOT NULL);
    CREATE TABLE categories (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#9e9e9e',
      active INTEGER NOT NULL DEFAULT 1,
      account_id INTEGER
    );
    CREATE TABLE products (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      sku TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL,
      category_id INTEGER,
      color1 TEXT NOT NULL,
      color2 TEXT NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      account_id INTEGER
    );
    CREATE TABLE store_stock (
      product_id INTEGER NOT NULL,
      store_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(product_id,store_id)
    );
    CREATE TABLE saas_account_users (
      account_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE saas_account_stores (
      account_id INTEGER NOT NULL,
      store_id INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  const app = express();
  app.use(express.json());
  registerEmailAuthRoutes(app, {
    db,
    emailConfigured,
    hashPassword: (value) => `hashed:${value}`,
    verifyPassword: (value, encoded) => encoded === `hashed:${value}`,
    sendRegistrationCode,
    sendEmailVerificationCode,
    createSession: (_req, res, user, storeId) => {
      res.json({
        ...user,
        isSuperadmin: false,
        storeId,
        stores: [{ id: storeId, name: "Sucursal" }],
        posMode: false
      });
    },
    audit: () => {}
  });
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

test("registration verifies email before provisioning an isolated account and signing in", async () => {
  const sentCodes: Array<{ email: string; code: string }> = [];
  const loggedDeliveries: unknown[][] = [];
  const originalConsoleInfo = console.info;
  console.info = (...args: unknown[]) => loggedDeliveries.push(args);
  const context = await createEmailAuthTestServer(async (email, code) => {
    sentCodes.push({ email, code });
  });
  try {
    const registration = await fetch(`${context.url}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Sam Lee",
        organizationName: "Tienda Sam",
        username: "sam.lee",
        email: "Sam@Example.com",
        password: "a-very-long-password"
      })
    });
    assert.equal(registration.status, 202);
    assert.equal(sentCodes.length, 1);
    assert.deepEqual(
      { ...(context.db.prepare("SELECT kind,outcome,stage FROM email_delivery_logs").get() as Record<string, unknown>) },
      { kind: "registration", outcome: "accepted", stage: "smtp-send" }
    );
    assert.equal(loggedDeliveries.length, 1);
    assert.equal(loggedDeliveries[0][0], "Email verification delivery accepted");
    assert.deepEqual(loggedDeliveries[0][1], { kind: "registration", recordId: 1 });
    assert.doesNotMatch(JSON.stringify(loggedDeliveries), new RegExp(`sam@example\\.com|${sentCodes[0].code}`));
    assert.equal(sentCodes[0].email, "sam@example.com");
    assert.match(sentCodes[0].code, /^\d{6}$/);
    assert.equal((context.db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number }).count, 0);

    const confirmation = await fetch(`${context.url}/api/auth/register/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "SAM.LEE",
        email: "sam@example.com",
        code: sentCodes[0].code
      })
    });
    assert.equal(confirmation.status, 200);
    const session = await confirmation.json() as { id: number; role: string; storeId: number; stores: Array<{ id: number }> };
    assert.equal(session.role, "admin");
    assert.equal(session.stores[0].id, session.storeId);
    assert.equal((context.db.prepare("SELECT email_verified_at FROM users WHERE id=?").get(session.id) as { email_verified_at: string }).email_verified_at.length > 0, true);
    assert.equal((context.db.prepare("SELECT COUNT(*) AS count FROM saas_accounts").get() as { count: number }).count, 1);
    assert.equal((context.db.prepare(`
      SELECT COUNT(*) AS count FROM products p
      JOIN saas_accounts a ON a.id=p.account_id
      WHERE a.owner_user_id=? AND p.is_demo=1
    `).get(session.id) as { count: number }).count, 11);
    assert.equal((context.db.prepare("SELECT COUNT(*) AS count FROM stores WHERE account_id IS NOT NULL").get() as { count: number }).count, 1);
    assert.equal((context.db.prepare("SELECT role FROM saas_account_users WHERE user_id=?").get(session.id) as { role: string }).role, "admin");
    assert.equal((context.db.prepare("SELECT COUNT(*) AS count FROM pending_saas_registrations").get() as { count: number }).count, 0);
  } finally {
    console.info = originalConsoleInfo;
    await context.close();
  }
});

test("registration verification logs the failing provisioning stage without logging the code and allows retry", async () => {
  const sentCodes: string[] = [];
  const context = await createEmailAuthTestServer(async (_email, code) => {
    sentCodes.push(code);
  });
  const loggedErrors: unknown[][] = [];
  const originalConsoleError = console.error;
  console.error = (...args: unknown[]) => loggedErrors.push(args);
  try {
    await fetch(`${context.url}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Sam Lee",
        organizationName: "Tienda Sam",
        username: "sam.lee",
        email: "sam@example.com",
        password: "a-very-long-password"
      })
    });
    context.db.exec(`
      CREATE TRIGGER reject_demo_seed BEFORE INSERT ON products
      BEGIN SELECT RAISE(ABORT,'simulated catalog failure'); END;
    `);

    const verify = () => fetch(`${context.url}/api/auth/register/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "sam.lee", email: "sam@example.com", code: sentCodes[0] })
    });
    assert.equal((await verify()).status, 500);
    assert.match(JSON.stringify(loggedErrors), /seed-demo-catalog/);
    assert.doesNotMatch(JSON.stringify(loggedErrors), new RegExp(sentCodes[0]));
    assert.equal((context.db.prepare("SELECT COUNT(*) AS count FROM pending_saas_registrations").get() as { count: number }).count, 1);

    context.db.exec("DROP TRIGGER reject_demo_seed");
    assert.equal((await verify()).status, 200);
  } finally {
    console.error = originalConsoleError;
    await context.close();
  }
});

test("existing users can verify an unverified email and codes are single use", async () => {
  const sentCodes: string[] = [];
  const context = await createEmailAuthTestServer(
    undefined,
    async (_email, code) => {
      sentCodes.push(code);
    }
  );
  try {
    context.db.prepare(`
      INSERT INTO users(name,username,email,password_hash,role,active,created_at)
      VALUES('Sam Lee','sam.lee','sam@example.com','hashed:password','cashier',1,?)
    `).run(new Date().toISOString());
    const request = await fetch(`${context.url}/api/auth/email-verification/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "sam.lee", email: "SAM@example.com" })
    });
    assert.equal(request.status, 202);
    assert.equal(sentCodes.length, 1);
    assert.deepEqual(
      { ...(context.db.prepare("SELECT kind,outcome FROM email_delivery_logs").get() as Record<string, unknown>) },
      { kind: "email-verification", outcome: "accepted" }
    );

    const confirm = () => fetch(`${context.url}/api/auth/email-verification/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "sam.lee", email: "sam@example.com", code: sentCodes[0] })
    });
    assert.equal((await confirm()).status, 200);
    assert.equal((await confirm()).status, 400);
    assert.ok((context.db.prepare("SELECT email_verified_at FROM users WHERE username='sam.lee'").get() as { email_verified_at: string }).email_verified_at);
    assert.equal((context.db.prepare("SELECT COUNT(*) AS count FROM email_verification_codes").get() as { count: number }).count, 0);
  } finally {
    await context.close();
  }
});

test("registration rejects a username already used by another organization regardless of case", async () => {
  const context = await createEmailAuthTestServer();
  try {
    context.db.prepare(`
      INSERT INTO users (id,name,username,email,password_hash,role,active,created_at)
      VALUES (1,'Existing user','CajaCentral','owner@example.com','hashed:password','admin',1,?)
    `).run(new Date().toISOString());

    const response = await fetch(`${context.url}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Nuevo administrador",
        username: "cajacentral",
        email: "new-owner@example.com",
        organizationName: "Nueva organización",
        password: "a-very-long-password"
      })
    });

    assert.equal(response.status, 409);
    assert.match((await response.json()).error, /único entre todas las organizaciones/i);
  } finally {
    await context.close();
  }
});

test("registration verification codes are invalidated after five incorrect attempts", async () => {
  const sentCodes: string[] = [];
  const context = await createEmailAuthTestServer(async (_email, code) => {
    sentCodes.push(code);
  });
  try {
    await fetch(`${context.url}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Sam Lee",
        organizationName: "Tienda Sam",
        username: "sam.lee",
        email: "sam@example.com",
        password: "a-very-long-password"
      })
    });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await fetch(`${context.url}/api/auth/register/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "sam.lee", email: "sam@example.com", code: "000000" })
      });
      assert.equal(response.status, 400);
    }
    const invalidated = await fetch(`${context.url}/api/auth/register/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "sam.lee", email: "sam@example.com", code: sentCodes[0] })
    });
    assert.equal(invalidated.status, 400);
    assert.equal((context.db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number }).count, 0);
  } finally {
    await context.close();
  }
});

test("public registration requires configured email delivery", async () => {
  const context = await createEmailAuthTestServer(undefined, undefined, false);
  try {
    const response = await fetch(`${context.url}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Sam Lee",
        organizationName: "Tienda Sam",
        username: "sam.lee",
        email: "sam@example.com",
        password: "a-very-long-password"
      })
    });
    assert.equal(response.status, 503);
  } finally {
    await context.close();
  }
});

test("failed email delivery is reported and the registration can be retried", async () => {
  let shouldFail = true;
  const sentCodes: string[] = [];
  const context = await createEmailAuthTestServer(async (_email, code) => {
    if (shouldFail) {
      const cause = Object.assign(new Error("Connection refused"), { code: "ECONNREFUSED", syscall: "connect" });
      throw Object.assign(new Error("self-signed certificate in certificate chain"), {
        code: "ESOCKET",
        command: "CONN",
        cause
      });
    }
    sentCodes.push(code);
  });
  const loggedErrors: unknown[][] = [];
  const originalConsoleError = console.error;
  console.error = (...args: unknown[]) => loggedErrors.push(args);
  try {
    const body = JSON.stringify({
      name: "Sam Lee",
      organizationName: "Tienda Sam",
      username: "sam.lee",
      email: "sam@example.com",
      password: "a-very-long-password"
    });
    const request = () => fetch(`${context.url}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body
    });
    assert.equal((await request()).status, 503);
    assert.equal((context.db.prepare("SELECT code_hash FROM pending_saas_registrations").get() as { code_hash: string }).code_hash, "");
    assert.deepEqual(
      { ...(context.db.prepare("SELECT kind,outcome,error_code,cause_code FROM email_delivery_logs").get() as Record<string, unknown>) },
      { kind: "registration", outcome: "failed", error_code: "ESOCKET", cause_code: "ECONNREFUSED" }
    );
    assert.match(JSON.stringify(loggedErrors), /send-code/);
    assert.match(JSON.stringify(loggedErrors), /ECONNREFUSED/);
    assert.match(JSON.stringify(loggedErrors), /self-signed certificate in certificate chain/);
    shouldFail = false;
    assert.equal((await request()).status, 202);
    assert.equal(sentCodes.length, 1);
  } finally {
    console.error = originalConsoleError;
    await context.close();
  }
});
