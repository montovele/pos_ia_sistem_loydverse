import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { getInventoryValuation } from "./inventory-valuation";

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE products (
      id INTEGER PRIMARY KEY, name TEXT, sku TEXT, price REAL, variable_price INTEGER,
      active INTEGER, category_id INTEGER, unit_code TEXT
    );
    CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE store_stock (product_id INTEGER, store_id INTEGER, quantity REAL);
    CREATE TABLE product_variants (
      id INTEGER PRIMARY KEY, product_id INTEGER, name TEXT, sku TEXT, price_adjustment REAL,
      variable_price INTEGER, active INTEGER
    );
    CREATE TABLE variant_stock (variant_id INTEGER, store_id INTEGER, quantity REAL);
    CREATE TABLE inventory_receipts (
      id INTEGER PRIMARY KEY, product_id INTEGER, store_id INTEGER,
      unit_cost REAL, currency TEXT, created_at TEXT
    );
  `);
  return db;
}

test("inventory valuation uses each active product's latest known receipt cost for the selected store", () => {
  const db = createDatabase();
  try {
    db.exec(`
      INSERT INTO categories VALUES (1,'Bebidas');
      INSERT INTO products VALUES
        (1,'Café','CAF-1',15,0,1,1,'piece'),
        (2,'Té','TE-1',12,0,1,NULL,'kg'),
        (3,'Archivado','OLD-1',8,0,0,NULL,'piece');
      INSERT INTO store_stock VALUES (1,10,5),(2,10,2),(1,11,40);
      INSERT INTO inventory_receipts VALUES
        (1,1,10,8,'MXN','2026-01-01T10:00:00.000Z'),
        (2,1,10,9,'MXN','2026-02-01T10:00:00.000Z'),
        (3,1,11,100,'MXN','2026-03-01T10:00:00.000Z'),
        (4,2,10,NULL,NULL,'2026-03-01T10:00:00.000Z');
    `);

    assert.deepEqual(getInventoryValuation(db, 10), [
      {
        productId: 1,
        variantId: null,
        name: "Café",
        sku: "CAF-1",
        categoryId: 1,
        category: "Bebidas",
        quantity: 5,
        unitCode: "piece",
        unitCost: 9,
        currency: "MXN",
        costDate: "2026-02-01T10:00:00.000Z",
        salePrice: 15,
        variablePrice: false,
        costInherited: false
      },
      {
        productId: 2,
        variantId: null,
        name: "Té",
        sku: "TE-1",
        categoryId: null,
        category: null,
        quantity: 2,
        unitCode: "kg",
        unitCost: null,
        currency: null,
        costDate: null,
        salePrice: 12,
        variablePrice: false,
        costInherited: false
      }
    ]);
  } finally {
    db.close();
  }
});

test("inventory valuation lists tracked variants separately and inherits their product cost", () => {
  const db = createDatabase();
  try {
    db.exec(`
      INSERT INTO categories VALUES (2,'Panadería');
      INSERT INTO products VALUES (1,'Pan','PAN-1',30,0,1,2,'piece');
      INSERT INTO store_stock VALUES (1,10,99);
      INSERT INTO product_variants VALUES
        (11,1,'Chico','PAN-C',-5,0,1),
        (12,1,'Grande','',5,1,1),
        (13,1,'Archivado','PAN-A',0,0,0);
      INSERT INTO variant_stock VALUES (11,10,4),(12,10,2);
      INSERT INTO inventory_receipts VALUES
        (1,1,10,10,'MXN','2026-02-01T10:00:00.000Z');
    `);

    const items = getInventoryValuation(db, 10);
    assert.equal(items.length, 2);
    assert.deepEqual(items.map((item) => [
      item.variantId, item.name, item.sku, item.quantity, item.salePrice,
      item.variablePrice, item.unitCost, item.currency, item.costInherited
    ]), [
      [11, "Pan · Chico", "PAN-C", 4, 25, false, 10, "MXN", true],
      [12, "Pan · Grande", "PAN-1", 2, null, true, 10, "MXN", true]
    ]);
  } finally {
    db.close();
  }
});
