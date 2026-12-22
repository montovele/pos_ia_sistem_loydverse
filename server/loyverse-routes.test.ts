import assert from "node:assert/strict";
import { once } from "node:events";
import express, { type NextFunction, type Request, type Response } from "express";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { encryptLoyverseSecret } from "./loyverse-api";
import { registerLoyverseRoutes } from "./loyverse-routes";

test("Loyverse status requires admin access, hides secrets, and reports local resource counts", async () => {
  const configNames = [
    "LOYVERSE_CLIENT_ID",
    "LOYVERSE_CLIENT_SECRET",
    "LOYVERSE_REDIRECT_URI",
    "LOYVERSE_TOKEN_ENCRYPTION_KEY"
  ];
  const originalConfig = new Map(configNames.map((name) => [name, process.env[name]]));
  for (const name of configNames) delete process.env[name];
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE categories(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL UNIQUE,color TEXT NOT NULL DEFAULT '#9e9e9e',active INTEGER NOT NULL DEFAULT 1)");
  const app = express();
  const allow: (req: Request, res: Response, next: NextFunction) => void = (_req, _res, next) => next();
  const adminOnly: (req: Request, res: Response, next: NextFunction) => void = (req, res, next) => {
    if (req.headers["x-test-admin"] === "yes") next();
    else res.status(403).json({ error: "Admin only." });
  };
  registerLoyverseRoutes(app, db, allow, adminOnly, () => undefined);
  const server = app.listen(0, "127.0.0.1");

  try {
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const url = `http://127.0.0.1:${address.port}/api/loyverse/status`;
    const forbidden = await fetch(url);
    assert.equal(forbidden.status, 403);
    const response = await fetch(url, { headers: { "x-test-admin": "yes" } });
    const payload = await response.json() as {
      configured: boolean;
      connected: boolean;
      missingConfiguration: string[];
      records: Array<{ id: string; count: number }>;
    };
    assert.equal(response.status, 200);
    assert.equal(payload.configured, false);
    assert.equal(payload.connected, false);
    assert.ok(payload.missingConfiguration.includes("LOYVERSE_CLIENT_SECRET"));
    assert.equal(payload.records.length, 16);
    assert.ok(payload.records.every((record) => record.count === 0));
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    db.close();
    for (const [name, value] of originalConfig) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("full sync upserts account-scoped data and strips receipt payment details", async () => {
  const configNames = [
    "LOYVERSE_CLIENT_ID",
    "LOYVERSE_CLIENT_SECRET",
    "LOYVERSE_REDIRECT_URI",
    "LOYVERSE_TOKEN_ENCRYPTION_KEY"
  ];
  const originalConfig = new Map(configNames.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  const encryptionKey = Buffer.alloc(32, 9).toString("base64");
  process.env.LOYVERSE_CLIENT_ID = "test-client";
  process.env.LOYVERSE_CLIENT_SECRET = "test-client-secret";
  process.env.LOYVERSE_REDIRECT_URI = "https://pos.example/api/loyverse/oauth/callback";
  process.env.LOYVERSE_TOKEN_ENCRYPTION_KEY = encryptionKey;
  const requestedPaths = new Set<string>();
  const collections: Record<string, unknown> = {
    "/categories": { categories: [{ id: "category-1", name: "Food" }] },
    "/customers": { customers: [{ id: "customer-1", name: "Test customer" }] },
    "/discounts": { discounts: [] },
    "/employees": { employees: [] },
    "/inventory": { inventory_levels: [{ variant_id: "variant-1", store_id: "store-1", in_stock: 4 }] },
    "/items": {
      items: [{
        id: "item-1",
        item_name: "Synced item",
        category_id: "category-1",
        track_stock: true,
        variants: [{
          variant_id: "variant-1",
          item_id: "item-1",
          sku: "SYNC-1",
          default_pricing_type: "FIXED",
          default_price: 12
        }]
      }]
    },
    "/merchant/": { id: "merchant-1", business_name: "Test merchant" },
    "/modifiers": { modifiers: [] },
    "/payment_types": { payment_types: [] },
    "/pos_devices": { pos_devices: [] },
    "/receipts": {
      receipts: [{
        receipt_number: "R-1",
        payments: [{ payment_details: { authorization_code: "must-not-persist" }, money_amount: 10 }]
      }]
    },
    "/shifts": { shifts: [] },
    "/stores": { stores: [{ id: "store-1", name: "Main shop" }] },
    "/suppliers/": { suppliers: [] },
    "/taxes": { taxes: [] },
    "/webhooks/": []
  };
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname !== "api.loyverse.com") return originalFetch(input, init);
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer test-access");
    const path = url.pathname.replace("/v1.0", "");
    requestedPaths.add(path);
    if (!(path in collections)) return new Response("Not found", { status: 404 });
    return new Response(JSON.stringify(collections[path]), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE categories(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL UNIQUE,color TEXT NOT NULL DEFAULT '#9e9e9e',active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE stores(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,address TEXT NOT NULL DEFAULT '',active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE user_stores(user_id INTEGER NOT NULL,store_id INTEGER NOT NULL,PRIMARY KEY(user_id,store_id));
    CREATE TABLE products(
      id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,sku TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL,variable_price INTEGER NOT NULL DEFAULT 0,
      track_stock INTEGER NOT NULL DEFAULT 1,category_id INTEGER,
      color1 TEXT NOT NULL DEFAULT '',color2 TEXT NOT NULL DEFAULT '',stock INTEGER NOT NULL DEFAULT 0,
      unit_code TEXT NOT NULL DEFAULT 'piece',package_unit_code TEXT NOT NULL DEFAULT '',package_factor REAL NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX idx_test_product_sku ON products(LOWER(sku)) WHERE trim(sku)<>'';
    CREATE TABLE product_variants(
      id INTEGER PRIMARY KEY AUTOINCREMENT,product_id INTEGER NOT NULL,name TEXT NOT NULL,
      sku TEXT NOT NULL DEFAULT '',price_adjustment REAL NOT NULL DEFAULT 0,
      variable_price INTEGER NOT NULL DEFAULT 0,stock INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,UNIQUE(product_id,name)
    );
    CREATE TABLE store_stock(product_id INTEGER,store_id INTEGER,quantity INTEGER,PRIMARY KEY(product_id,store_id));
    CREATE TABLE variant_stock(variant_id INTEGER,store_id INTEGER,quantity INTEGER,PRIMARY KEY(variant_id,store_id));
    CREATE TABLE inventory_movements(
      id INTEGER PRIMARY KEY AUTOINCREMENT,product_id INTEGER,store_id INTEGER,movement_type TEXT,
      quantity INTEGER,reason TEXT,user_id INTEGER,created_at TEXT,
      adjustment_id INTEGER,variant_id INTEGER,variant_name TEXT,unit_code TEXT,stock_after REAL
    );
  `);
  const app = express();
  const authenticate: (req: Request, res: Response, next: NextFunction) => void = (req, _res, next) => {
    (req as Request & { user?: { id: number; role: string } }).user = { id: 1, role: "admin" };
    next();
  };
  const adminOnly: (req: Request, res: Response, next: NextFunction) => void = (req, res, next) => {
    if (req.headers["x-test-admin"] === "yes") next();
    else res.status(403).json({ error: "Admin only." });
  };
  registerLoyverseRoutes(app, db, authenticate, adminOnly, () => undefined);
  const server = app.listen(0, "127.0.0.1");

  try {
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO loyverse_tokens(id,merchant_id,access_token_cipher,refresh_token_cipher,scope,expires_at,updated_by,updated_at)
      VALUES(1,?,?,?,?,?,?,?)
    `).run(
      "merchant-1",
      encryptLoyverseSecret("test-access", encryptionKey),
      encryptLoyverseSecret("test-refresh", encryptionKey),
      "ITEMS_READ INVENTORY_READ",
      new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      1,
      now
    );
    db.prepare(`
      INSERT INTO loyverse_sync_records(merchant_id,resource,external_id,payload_json,synced_at,last_seen_run_id,is_present)
      VALUES('merchant-1','customers','deleted-customer','{}',?,'previous-run',1)
    `).run(now);
    db.prepare(`
      INSERT INTO loyverse_sync_records(merchant_id,resource,external_id,payload_json,synced_at,last_seen_run_id,is_present)
      VALUES('merchant-1','categories','removed-category','{}',?,'previous-run',1)
    `).run(now);
    const baseUrl = `http://127.0.0.1:${address.port}/api/loyverse`;
    const startResponse = await fetch(`${baseUrl}/sync`, {
      method: "POST",
      headers: { "x-test-admin": "yes" }
    });
    assert.equal(startResponse.status, 202);
    const started = await startResponse.json() as { runId: string };
    const runs: Array<{ status: string; errors: Array<{ resource: string; error: string }> }> = [];
    for (let attempt = 0; attempt < 100; attempt++) {
      const response = await fetch(`${baseUrl}/sync/${started.runId}`, { headers: { "x-test-admin": "yes" } });
      const current = await response.json() as { status: string; errors: Array<{ resource: string; error: string }> };
      runs.push(current);
      if (current.status !== "running") break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const finalRun = runs[runs.length - 1];
    assert.equal(finalRun?.status, "completed", JSON.stringify(finalRun?.errors));
    assert.deepEqual([...requestedPaths].sort(), Object.keys(collections).sort());
    assert.equal(
      (db.prepare("SELECT name,sku,price FROM products").get() as { name: string; sku: string; price: number }).sku,
      "SYNC-1"
    );
    assert.equal(
      (db.prepare("SELECT quantity FROM store_stock").get() as { quantity: number }).quantity,
      4
    );
    const mirroredItem = db.prepare(`
      SELECT payload_json FROM loyverse_sync_records
      WHERE merchant_id='merchant-1' AND resource='items' AND external_id='item-1'
    `).get() as { payload_json: string };
    assert.equal(JSON.parse(mirroredItem.payload_json).variants[0].variant_id, "variant-1");
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM loyverse_sync_records WHERE merchant_id='merchant-1' AND resource='customers' AND external_id='deleted-customer'")
        .get()?.count,
      0
    );
    assert.equal(
      db.prepare("SELECT is_present FROM loyverse_sync_records WHERE merchant_id='merchant-1' AND resource='categories' AND external_id='removed-category'")
        .get()?.is_present,
      0
    );
    const receipt = db.prepare(`
      SELECT payload_json FROM loyverse_sync_records
      WHERE merchant_id='merchant-1' AND resource='receipts' AND external_id='R-1'
    `).get() as { payload_json: string };
    assert.equal(receipt.payload_json.includes("must-not-persist"), false);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    db.close();
    globalThis.fetch = originalFetch;
    for (const [name, value] of originalConfig) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
