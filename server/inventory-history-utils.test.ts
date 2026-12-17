import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import {
  insertInventoryMovement,
  inventoryHistoryReasonOptions,
  inventoryHistoryReasonSql
} from "./inventory-history-utils";

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE products (id INTEGER PRIMARY KEY, unit_code TEXT NOT NULL);
    CREATE TABLE product_variants (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL, name TEXT NOT NULL);
    CREATE TABLE store_stock (product_id INTEGER NOT NULL, store_id INTEGER NOT NULL, quantity REAL NOT NULL);
    CREATE TABLE variant_stock (variant_id INTEGER NOT NULL, store_id INTEGER NOT NULL, quantity REAL NOT NULL);
    CREATE TABLE inventory_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL, store_id INTEGER NOT NULL,
      movement_type TEXT NOT NULL, quantity REAL NOT NULL, reason TEXT, user_id INTEGER, created_at TEXT NOT NULL,
      adjustment_id INTEGER, variant_id INTEGER, variant_name TEXT, unit_code TEXT, stock_after REAL
    );
    CREATE TABLE inventory_adjustments (id INTEGER PRIMARY KEY, reason TEXT NOT NULL);
  `);
  return db;
}

test("inventory movements snapshot the product unit and post-movement stock", () => {
  const db = createDatabase();
  try {
    db.prepare("INSERT INTO products(id,unit_code) VALUES(1,'kg')").run();
    db.prepare("INSERT INTO store_stock(product_id,store_id,quantity) VALUES(1,2,7.5)").run();
    insertInventoryMovement(db, {
      productId: 1, storeId: 2, movementType: "adjustment_out", quantity: -2,
      reason: "Pérdida", userId: 3, createdAt: "2026-01-01T10:00:00.000Z"
    });
    const movement = { ...db.prepare("SELECT unit_code,stock_after,variant_id FROM inventory_movements").get() };
    assert.deepEqual(movement, { unit_code: "kg", stock_after: 7.5, variant_id: null });
  } finally {
    db.close();
  }
});

test("variant movements snapshot the variant's own stock and name", () => {
  const db = createDatabase();
  try {
    db.prepare("INSERT INTO products(id,unit_code) VALUES(1,'piece')").run();
    db.prepare("INSERT INTO product_variants(id,product_id,name) VALUES(4,1,'Chocolate')").run();
    db.prepare("INSERT INTO variant_stock(variant_id,store_id,quantity) VALUES(4,2,6)").run();
    insertInventoryMovement(db, {
      productId: 1, storeId: 2, movementType: "sale", quantity: -1,
      reason: "R-100", userId: 3, createdAt: "2026-01-01T10:00:00.000Z", variantId: 4
    });
    const movement = { ...db.prepare("SELECT unit_code,stock_after,variant_id,variant_name FROM inventory_movements").get() };
    assert.deepEqual(movement, { unit_code: "piece", stock_after: 6, variant_id: 4, variant_name: "Chocolate" });
  } finally {
    db.close();
  }
});

test("inventory history filter categories distinguish adjustment reasons", () => {
  const db = createDatabase();
  try {
    db.prepare("INSERT INTO products(id,unit_code) VALUES(1,'piece')").run();
    db.prepare("INSERT INTO inventory_adjustments(id,reason) VALUES(1,'loss'),(2,'damaged')").run();
    db.prepare(`
      INSERT INTO inventory_movements(id,product_id,store_id,movement_type,quantity,reason,created_at,adjustment_id)
      VALUES
        (1,1,2,'sale',-1,'R-1','2026-01-01',NULL),
        (2,1,2,'adjustment_out',-1,'Pérdida', '2026-01-02',1),
        (3,1,2,'adjustment_out',-1,'Dañado', '2026-01-03',2),
        (4,1,2,'adjustment_out',-1,'Recuento físico #4','2026-01-04',NULL)
    `).run();
    const categories = db.prepare(`
      SELECT (${inventoryHistoryReasonSql}) AS category
      FROM inventory_movements m
      LEFT JOIN inventory_adjustments a ON a.id=m.adjustment_id
      ORDER BY m.id
    `).all() as Array<{ category: string }>;
    assert.deepEqual(categories.map(({ category }) => category), ["sold", "loss", "damaged", "recounted"]);
  } finally {
    db.close();
  }

  const values = inventoryHistoryReasonOptions.map(({ value }) => value);
  assert.ok(["recounted", "damaged", "loss"].every((reason) => values.includes(reason as typeof values[number])));
});
