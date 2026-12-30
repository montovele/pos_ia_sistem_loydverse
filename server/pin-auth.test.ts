import assert from "node:assert/strict";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import express from "express";
import { registerPinLoginRoute } from "./pin-auth";

async function createPinAuthTestServer() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      username TEXT NOT NULL,
      role TEXT NOT NULL,
      access_role_id TEXT,
      active INTEGER NOT NULL,
      is_superadmin INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE cashier_login_pins (user_id INTEGER PRIMARY KEY, pin_hash TEXT NOT NULL);
    CREATE TABLE stores (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT NOT NULL,
      active INTEGER NOT NULL,
      account_id INTEGER
    );
    CREATE TABLE user_stores (user_id INTEGER NOT NULL, store_id INTEGER NOT NULL);
  `);
  db.prepare("INSERT INTO users VALUES(1,'Cajero','cashier01','cashier',NULL,1,0)").run();
  db.prepare("INSERT INTO cashier_login_pins VALUES(1,'hashed:1234')").run();
  db.prepare("INSERT INTO stores VALUES(1,'Sucursal A','',1,10),(2,'Sucursal B','',1,10),(3,'Otra organización','',1,20)").run();
  db.prepare("INSERT INTO user_stores VALUES(1,1),(1,2)").run();

  const attempts = new Map<string, { count: number; blockedUntil: number }>();
  const app = express();
  app.use(express.json());
  registerPinLoginRoute(app, {
    db,
    attempts,
    verifyPin: (pin, encoded) => encoded === `hashed:${pin}`,
    getStoresForUser: (userId) => db.prepare(`
      SELECT s.id,s.name,s.address FROM stores s
      JOIN user_stores us ON us.store_id=s.id
      WHERE us.user_id=? AND s.active=1 ORDER BY s.id
    `).all(userId) as Array<{ id: number; name: string; address: string }>,
    hasPosAccess: () => true,
    createSession: (_req, res, user, storeId) => {
      res.json({
        id: user.id,
        name: user.name,
        username: user.username,
        role: user.role,
        storeId,
        posMode: true
      });
    }
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");

  return {
    db,
    attempts,
    url: `http://127.0.0.1:${address.port}`,
    async close() {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
      db.close();
    }
  };
}

test("PIN login reveals only the authenticated cashier's assigned stores", async () => {
  const context = await createPinAuthTestServer();
  try {
    const invalid = await fetch(`${context.url}/api/auth/pin-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "cashier01", pin: "0000" })
    });
    assert.equal(invalid.status, 401);
    assert.equal("stores" in await invalid.json(), false);

    const selection = await fetch(`${context.url}/api/auth/pin-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "CASHIER01", pin: "1234" })
    });
    assert.equal(selection.status, 200);
    assert.deepEqual(await selection.json(), {
      requiresStoreSelection: true,
      stores: [{ id: 1, name: "Sucursal A" }, { id: 2, name: "Sucursal B" }]
    });

    const login = await fetch(`${context.url}/api/auth/pin-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "cashier01", pin: "1234", storeId: 2 })
    });
    assert.equal(login.status, 200);
    assert.equal((await login.json()).storeId, 2);

    const unauthorizedStore = await fetch(`${context.url}/api/auth/pin-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "cashier01", pin: "1234", storeId: 3 })
    });
    assert.equal(unauthorizedStore.status, 403);
  } finally {
    await context.close();
  }
});

test("PIN login rate limits incorrect attempts per username and client IP", async () => {
  const context = await createPinAuthTestServer();
  try {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const response = await fetch(`${context.url}/api/auth/pin-login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "cashier01", pin: "0000" })
      });
      assert.equal(response.status, 401);
    }
    const blocked = await fetch(`${context.url}/api/auth/pin-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "cashier01", pin: "0000" })
    });
    assert.equal(blocked.status, 429);
  } finally {
    await context.close();
  }
});
