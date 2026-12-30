import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  archiveDemoProducts,
  demoCatalogItems,
  ensureDemoCatalogForAccount,
  seedDemoCatalogForAccount
} from "./demo-catalog";

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE categories (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      account_id INTEGER,
      UNIQUE(account_id,name)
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
      account_id INTEGER,
      UNIQUE(account_id,sku)
    );
    CREATE TABLE store_stock (
      product_id INTEGER NOT NULL,
      store_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(product_id,store_id)
    );
    CREATE TABLE sale_lines (product_id INTEGER NOT NULL, quantity INTEGER NOT NULL);
  `);
  return db;
}

test("seeds eleven stocked products per account idempotently and keeps tenant data isolated", () => {
  const db = createDatabase();
  try {
    seedDemoCatalogForAccount(db, 7, 21, "2026-12-28T00:00:00.000Z");
    db.prepare(`
      UPDATE store_stock SET quantity=0
      WHERE product_id=(SELECT MIN(id) FROM products WHERE account_id=7) AND store_id=21
    `).run();
    seedDemoCatalogForAccount(db, 7, 21, "2026-12-29T00:00:00.000Z");
    seedDemoCatalogForAccount(db, 8, 22, "2026-12-28T00:00:00.000Z");

    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM products WHERE account_id=7 AND is_demo=1").get() as { count: number }).count, 11);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM products WHERE account_id=8 AND is_demo=1").get() as { count: number }).count, 11);
    assert.equal((db.prepare("SELECT COUNT(DISTINCT category_id) AS count FROM products WHERE account_id=7").get() as { count: number }).count, 4);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM store_stock WHERE store_id=21").get() as { count: number }).count, 11);
    assert.equal((db.prepare("SELECT quantity FROM store_stock WHERE product_id=(SELECT MIN(id) FROM products WHERE account_id=7) AND store_id=21").get() as { quantity: number }).quantity, 0);
    assert.equal(demoCatalogItems.length, 11);
  } finally {
    db.close();
  }
});

test("archives only demo products for the selected account and preserves transaction history", () => {
  const db = createDatabase();
  try {
    seedDemoCatalogForAccount(db, 7, 21, "2026-12-28T00:00:00.000Z");
    seedDemoCatalogForAccount(db, 8, 22, "2026-12-28T00:00:00.000Z");
    db.prepare(`
      INSERT INTO products(name,sku,price,color1,color2,created_at,account_id)
      VALUES('Real product','REAL-1',10,'#ffffff','#000000','2026-12-28T00:00:00.000Z',7)
    `).run();
    db.prepare("INSERT INTO sale_lines(product_id,quantity) SELECT MIN(id),1 FROM products WHERE account_id=7 AND is_demo=1").run();

    assert.equal(archiveDemoProducts(db, 7), 11);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM products WHERE account_id=7 AND active=1").get() as { count: number }).count, 1);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM products WHERE account_id=8 AND active=1").get() as { count: number }).count, 11);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM sale_lines").get() as { count: number }).count, 1);
  } finally {
    db.close();
  }
});

test("ensures missing tenant demos without restoring products explicitly archived by the owner", () => {
  const db = createDatabase();
  try {
    ensureDemoCatalogForAccount(db, 7, 21, "2026-12-28T00:00:00.000Z");
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM products WHERE account_id=7 AND active=1 AND is_demo=1").get() as { count: number }).count, 11);

    assert.equal(archiveDemoProducts(db, 7), 11);
    ensureDemoCatalogForAccount(db, 7, 21, "2026-12-29T00:00:00.000Z");

    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM products WHERE account_id=7 AND active=1 AND is_demo=1").get() as { count: number }).count, 0);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM products WHERE account_id=7 AND is_demo=1").get() as { count: number }).count, 11);
  } finally {
    db.close();
  }
});
