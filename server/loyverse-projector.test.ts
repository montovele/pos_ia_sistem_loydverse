import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { projectLoyverseData } from "./loyverse-projector";

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE loyverse_sync_records (
      merchant_id TEXT,resource TEXT,external_id TEXT,payload_json TEXT,is_present INTEGER,
      PRIMARY KEY(merchant_id,resource,external_id)
    );
    CREATE TABLE loyverse_entity_mappings (
      merchant_id TEXT,resource TEXT,external_id TEXT,local_entity TEXT,local_id INTEGER,updated_at TEXT,
      PRIMARY KEY(merchant_id,resource,external_id)
    );
    CREATE TABLE categories(
      id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL UNIQUE,
      color TEXT NOT NULL DEFAULT '#9e9e9e',active INTEGER NOT NULL DEFAULT 1
    );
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
  return db;
}

function saveRecord(db: DatabaseSync, resource: string, id: string, value: unknown) {
  db.prepare(`
    INSERT INTO loyverse_sync_records(merchant_id,resource,external_id,payload_json,is_present)
    VALUES('merchant',?,?,?,1)
    ON CONFLICT(merchant_id,resource,external_id) DO UPDATE SET payload_json=excluded.payload_json,is_present=1
  `).run(resource, id, JSON.stringify(value));
}

const resources = new Set(["categories", "stores", "items", "variants", "inventory_levels"]);

test("reactivates a synchronized category without overwriting its local color", () => {
  const db = createDatabase();
  try {
    db.prepare("INSERT INTO categories(name,color,active) VALUES('Drinks','#33aa77',0)").run();
    saveRecord(db, "categories", "cat-drinks", { id: "cat-drinks", name: "Drinks" });

    const result = projectLoyverseData(db, "merchant", 42, resources);
    const category = db.prepare("SELECT name,color,active FROM categories WHERE name='Drinks'").get() as
      { name: string; color: string; active: number };

    assert.equal(result.counts.pos_categories_updated, 1);
    assert.deepEqual({ ...category }, { name: "Drinks", color: "#33aa77", active: 1 });
  } finally {
    db.close();
  }
});

test("projects catalog by SKU, applies stock, and preserves local-only products idempotently", () => {
  const db = createDatabase();
  try {
    const local = db.prepare(`
      INSERT INTO products(name,sku,price,category_id,stock,created_at)
      VALUES('Old coffee','COF-1',4,NULL,2,'2026-01-01')
    `).run();
    const localOnly = db.prepare(`
      INSERT INTO products(name,sku,price,stock,created_at)
      VALUES('Local-only item','LOCAL-1',7,5,'2026-01-01')
    `).run();
    db.prepare("INSERT INTO stores(name) VALUES('Main shop')").run();

    saveRecord(db, "categories", "cat-food", { id: "cat-food", name: "Drinks" });
    saveRecord(db, "stores", "store-main", { id: "store-main", name: "Main shop" });
    saveRecord(db, "items", "item-coffee", {
      id: "item-coffee", item_name: "Coffee", category_id: "cat-food", track_stock: true,
      variants: [{ variant_id: "variant-coffee", item_id: "item-coffee", sku: "COF-1", default_pricing_type: "FIXED", default_price: 8 }]
    });
    saveRecord(db, "variants", "variant-coffee", {
      variant_id: "variant-coffee", item_id: "item-coffee", sku: "COF-1", default_pricing_type: "FIXED", default_price: 8
    });
    saveRecord(db, "items", "item-tea", {
      id: "item-tea", item_name: "Tea", category_id: "cat-food", track_stock: false,
      variants: [{ variant_id: "variant-tea", item_id: "item-tea", sku: "TEA-1", default_pricing_type: "FIXED", default_price: 3 }]
    });
    saveRecord(db, "variants", "variant-tea", {
      variant_id: "variant-tea", item_id: "item-tea", sku: "TEA-1", default_pricing_type: "FIXED", default_price: 3
    });
    saveRecord(db, "inventory_levels", "variant-coffee:store-main", {
      variant_id: "variant-coffee", store_id: "store-main", in_stock: 6
    });
    saveRecord(db, "inventory_levels", "variant-tea:store-main", {
      variant_id: "variant-tea", store_id: "store-main", in_stock: 14
    });

    const first = projectLoyverseData(db, "merchant", 42, resources);
    assert.equal(first.counts.pos_products_created, 1);
    assert.equal(first.counts.pos_products_updated, 1);
    const coffee = { ...(db.prepare("SELECT id,name,price,sku,track_stock FROM products WHERE id=?")
      .get(local.lastInsertRowid) as { id: number; name: string; price: number; sku: string; track_stock: number }) };
    assert.deepEqual(coffee, {
      id: Number(local.lastInsertRowid), name: "Coffee", price: 8, sku: "COF-1", track_stock: 1
    });
    assert.equal(
      (db.prepare("SELECT quantity FROM store_stock WHERE product_id=?").get(local.lastInsertRowid) as { quantity: number }).quantity,
      6
    );
    assert.equal(
      (db.prepare("SELECT name,track_stock FROM products WHERE sku='TEA-1'").get() as { name: string; track_stock: number }).track_stock,
      0
    );
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM store_stock WHERE product_id=(SELECT id FROM products WHERE sku='TEA-1')")
        .get()?.count,
      0
    );
    assert.equal(
      (db.prepare("SELECT name,active FROM products WHERE id=?").get(localOnly.lastInsertRowid) as { name: string; active: number }).name,
      "Local-only item"
    );

    const second = projectLoyverseData(db, "merchant", 42, resources);
    assert.equal(second.counts.pos_products_created, undefined);
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM products").get()?.count,
      3
    );
    assert.equal(
      (db.prepare("SELECT quantity FROM store_stock WHERE product_id=?").get(local.lastInsertRowid) as { quantity: number }).quantity,
      6
    );
  } finally {
    db.close();
  }
});

test("projects multi-variant items and maps each store inventory level", () => {
  const db = createDatabase();
  try {
    db.prepare("INSERT INTO stores(name) VALUES('Main shop')").run();
    saveRecord(db, "stores", "store-main", { id: "store-main", name: "Main shop" });
    saveRecord(db, "items", "item-shirt", {
      id: "item-shirt", item_name: "Shirt", track_stock: true,
      variants: [
        { variant_id: "shirt-s", item_id: "item-shirt", sku: "SHIRT-S", option1_value: "Small", default_pricing_type: "FIXED", default_price: 10 },
        { variant_id: "shirt-l", item_id: "item-shirt", sku: "SHIRT-L", option1_value: "Large", default_pricing_type: "FIXED", default_price: 12 }
      ]
    });
    saveRecord(db, "variants", "shirt-s", {
      variant_id: "shirt-s", item_id: "item-shirt", sku: "SHIRT-S", option1_value: "Small", default_pricing_type: "FIXED", default_price: 10
    });
    saveRecord(db, "variants", "shirt-l", {
      variant_id: "shirt-l", item_id: "item-shirt", sku: "SHIRT-L", option1_value: "Large", default_pricing_type: "FIXED", default_price: 12
    });
    saveRecord(db, "inventory_levels", "shirt-l:store-main", {
      variant_id: "shirt-l", store_id: "store-main", in_stock: 9
    });

    const result = projectLoyverseData(db, "merchant", 42, resources);
    assert.equal(result.counts.pos_variants_created, 2);
    const product = db.prepare("SELECT id,price,sku FROM products WHERE name='Shirt'")
      .get() as { id: number; price: number; sku: string };
    assert.equal(product.price, 10);
    assert.equal(product.sku, "");
    assert.deepEqual(
      db.prepare(`
        SELECT v.name,v.sku,v.price_adjustment AS adjustment,vs.quantity
        FROM product_variants v LEFT JOIN variant_stock vs ON vs.variant_id=v.id
        WHERE v.product_id=? ORDER BY v.name
      `).all(product.id).map((row) => ({ ...row })),
      [
        { name: "Large", sku: "SHIRT-L", adjustment: 2, quantity: 9 },
        { name: "Small", sku: "SHIRT-S", adjustment: 0, quantity: null }
      ]
    );
  } finally {
    db.close();
  }
});

test("preserves existing stock when a SKU-matched item gains variants", () => {
  const db = createDatabase();
  try {
    const product = db.prepare(`
      INSERT INTO products(name,sku,price,stock,created_at)
      VALUES('Old shirt','SHIRT-S',8,4,'2026-01-01')
    `).run();
    db.prepare("INSERT INTO stores(name) VALUES('Main shop')").run();
    db.prepare("INSERT INTO store_stock(product_id,store_id,quantity) VALUES(?,1,4)").run(product.lastInsertRowid);
    saveRecord(db, "stores", "store-main", { id: "store-main", name: "Main shop" });
    saveRecord(db, "items", "item-shirt", {
      id: "item-shirt", item_name: "Shirt", track_stock: true,
      variants: [
        { variant_id: "shirt-s", item_id: "item-shirt", sku: "SHIRT-S", option1_value: "Small", default_pricing_type: "FIXED", default_price: 10 },
        { variant_id: "shirt-l", item_id: "item-shirt", sku: "SHIRT-L", option1_value: "Large", default_pricing_type: "FIXED", default_price: 12 }
      ]
    });

    projectLoyverseData(db, "merchant", 42, new Set(["stores", "items"]));
    const variant = db.prepare(`
      SELECT v.id,vs.quantity FROM product_variants v
      LEFT JOIN variant_stock vs ON vs.variant_id=v.id AND vs.store_id=1
      WHERE v.product_id=? AND v.sku='SHIRT-S'
    `).get(product.lastInsertRowid) as { id: number; quantity: number };
    assert.equal(variant.quantity, 4);
    assert.equal(
      (db.prepare("SELECT quantity FROM store_stock WHERE product_id=? AND store_id=1")
        .get(product.lastInsertRowid) as { quantity: number }).quantity,
      0
    );
  } finally {
    db.close();
  }
});

test("keeps fractional-stock products out of the operational catalog until a matching unit is configured", () => {
  const db = createDatabase();
  try {
    db.prepare("INSERT INTO stores(name) VALUES('Main shop')").run();
    saveRecord(db, "stores", "store-main", { id: "store-main", name: "Main shop" });
    saveRecord(db, "items", "item-weight", {
      id: "item-weight", item_name: "Weighted item", track_stock: true,
      variants: [{ variant_id: "weight-variant", item_id: "item-weight", sku: "WEIGHT-1", default_pricing_type: "FIXED", default_price: 2 }]
    });
    saveRecord(db, "inventory_levels", "weight-variant:store-main", {
      variant_id: "weight-variant", store_id: "store-main", in_stock: 2.5
    });

    const result = projectLoyverseData(db, "merchant", 42, new Set(["stores", "items", "inventory_levels"]));
    assert.equal(result.counts.pos_products_conflicts, 1);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM products").get()?.count, 0);
  } finally {
    db.close();
  }
});

test("projects weighted inventory when the SKU-matched local product has a mass unit", () => {
  const db = createDatabase();
  try {
    const local = db.prepare(`
      INSERT INTO products(name,sku,price,unit_code,created_at) VALUES('Dona local','DON-1',4,'kg','2026-01-01')
    `).run();
    db.prepare("INSERT INTO stores(name) VALUES('Main shop')").run();
    saveRecord(db, "stores", "store-main", { id: "store-main", name: "Main shop" });
    saveRecord(db, "items", "item-donut", {
      id: "item-donut", item_name: "Dona Choco Nuez Batch", sold_by_weight: true, track_stock: true,
      variants: [{ variant_id: "donut-weight", item_id: "item-donut", sku: "DON-1", default_pricing_type: "FIXED", default_price: 4 }]
    });
    saveRecord(db, "inventory_levels", "donut-weight:store-main", {
      variant_id: "donut-weight", store_id: "store-main", in_stock: 2.375
    });

    const result = projectLoyverseData(db, "merchant", 42, new Set(["stores", "items", "inventory_levels"]));
    assert.equal(result.counts.pos_products_updated, 1);
    assert.equal(result.counts.pos_stock_updated, 1);
    assert.equal(
      (db.prepare("SELECT quantity FROM store_stock WHERE product_id=?").get(local.lastInsertRowid) as { quantity: number }).quantity,
      2.375
    );
    assert.equal(result.issues.length, 0);
  } finally {
    db.close();
  }
});

test("does not reinterpret a matched weighted product whose unit is not kg", () => {
  const db = createDatabase();
  try {
    db.prepare("INSERT INTO products(name,sku,price,created_at) VALUES('Local donut','DON-1',4,'2026-01-01')").run();
    saveRecord(db, "items", "item-weight-unmatched", {
      id: "item-weight-unmatched", item_name: "Dona Choco Nuez Batch", sold_by_weight: true, track_stock: true,
      variants: [{ variant_id: "weight-unmatched-variant", item_id: "item-weight-unmatched", sku: "DON-1", default_pricing_type: "FIXED", default_price: 2 }]
    });

    const result = projectLoyverseData(db, "merchant", 42, new Set(["items"]));
    assert.equal(result.counts.pos_products_conflicts, 1);
    assert.equal((db.prepare("SELECT unit_code FROM products WHERE sku='DON-1'").get() as { unit_code: string }).unit_code, "piece");
    assert.match(result.issues[0]?.error || "", /usa kg/);
  } finally {
    db.close();
  }
});

test("projects weighted inventory in the confirmed kilogram base unit", () => {
  const db = createDatabase();
  try {
    db.prepare("INSERT INTO stores(name) VALUES('Main shop')").run();
    saveRecord(db, "stores", "store-main", { id: "store-main", name: "Main shop" });
    saveRecord(db, "items", "item-pastry-weight", {
      id: "item-pastry-weight", item_name: "Pastiseta Batch", sold_by_weight: true, track_stock: true,
      variants: [{ variant_id: "pastry-weight", item_id: "item-pastry-weight", sku: "PAST-1", default_pricing_type: "FIXED", default_price: 90 }]
    });
    saveRecord(db, "inventory_levels", "pastry-weight:store-main", {
      variant_id: "pastry-weight", store_id: "store-main", in_stock: 1.275
    });

    const result = projectLoyverseData(db, "merchant", 42, new Set(["stores", "items", "inventory_levels"]));
    const product = db.prepare("SELECT unit_code AS unitCode FROM products WHERE name='Pastiseta Batch'")
      .get() as { unitCode: string };
    assert.equal(result.issues.length, 0);
    assert.equal(product.unitCode, "kg");
    assert.equal(
      (db.prepare("SELECT quantity FROM store_stock WHERE product_id=(SELECT id FROM products WHERE name='Pastiseta Batch')")
        .get() as { quantity: number }).quantity,
      1.275
    );
  } finally {
    db.close();
  }
});

test("projects variable-price items for manual price entry at POS", () => {
  const db = createDatabase();
  try {
    saveRecord(db, "items", "item-variable-cup", {
      id: "item-variable-cup", item_name: "Vaso para Cafe #12", track_stock: false,
      variants: [{
        variant_id: "variable-cup", item_id: "item-variable-cup", sku: "CUP-12",
        default_pricing_type: "VARIABLE", default_price: null
      }]
    });

    const result = projectLoyverseData(db, "merchant", 42, new Set(["items"]));
    const product = db.prepare("SELECT price,variable_price AS variablePrice FROM products WHERE sku='CUP-12'")
      .get() as { price: number; variablePrice: number };
    assert.equal(result.issues.length, 0);
    assert.equal(product.price, 0);
    assert.equal(product.variablePrice, 1);
  } finally {
    db.close();
  }
});

test("rejects duplicate remote SKUs and rolls back a failed operational projection", () => {
  const duplicateDb = createDatabase();
  try {
    saveRecord(duplicateDb, "items", "item-one", {
      id: "item-one", item_name: "One", variants: [{ variant_id: "v-one", sku: "DUP", default_pricing_type: "FIXED", default_price: 2 }]
    });
    saveRecord(duplicateDb, "items", "item-two", {
      id: "item-two", item_name: "Two", variants: [{ variant_id: "v-two", sku: "DUP", default_pricing_type: "FIXED", default_price: 3 }]
    });
    const result = projectLoyverseData(duplicateDb, "merchant", 42, new Set(["items"]));
    assert.equal(result.counts.pos_products_conflicts, 2);
    assert.equal(duplicateDb.prepare("SELECT COUNT(*) AS count FROM products").get()?.count, 0);
  } finally {
    duplicateDb.close();
  }

  const rollbackDb = new DatabaseSync(":memory:");
  try {
    rollbackDb.exec(`
      CREATE TABLE loyverse_sync_records (
        merchant_id TEXT,resource TEXT,external_id TEXT,payload_json TEXT,is_present INTEGER,
        PRIMARY KEY(merchant_id,resource,external_id)
      );
      CREATE TABLE loyverse_entity_mappings (
        merchant_id TEXT,resource TEXT,external_id TEXT,local_entity TEXT,local_id INTEGER,updated_at TEXT,
        PRIMARY KEY(merchant_id,resource,external_id)
      );
      CREATE TABLE products(
        id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT,sku TEXT,price REAL,track_stock INTEGER,
        category_id INTEGER,color1 TEXT,color2 TEXT,stock INTEGER,active INTEGER,created_at TEXT
      );
      CREATE UNIQUE INDEX idx_rollback_product_sku ON products(LOWER(sku)) WHERE trim(sku)<>'';
    `);
    saveRecord(rollbackDb, "items", "item-rollback", {
      id: "item-rollback", item_name: "Rollback", variants: [{ variant_id: "v-rollback", sku: "ROLL", default_pricing_type: "FIXED", default_price: 2 }]
    });
    assert.throws(() => projectLoyverseData(rollbackDb, "merchant", 42, new Set(["items"])));
    assert.equal(rollbackDb.prepare("SELECT COUNT(*) AS count FROM products").get()?.count, 0);
  } finally {
    rollbackDb.close();
  }
});
