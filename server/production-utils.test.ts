import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { performProduction, performProductionBatch, ProductionError, reverseProduction } from "./production-utils";

function setupDatabase(ingredientStock: number) {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, sku TEXT NOT NULL DEFAULT '', active INTEGER, unit_code TEXT NOT NULL DEFAULT 'piece');
    CREATE TABLE product_variants (id INTEGER PRIMARY KEY, product_id INTEGER, active INTEGER);
    CREATE TABLE store_stock (
      product_id INTEGER NOT NULL, store_id INTEGER NOT NULL, quantity INTEGER NOT NULL,
      PRIMARY KEY(product_id,store_id)
    );
    CREATE TABLE recipes (
      id INTEGER PRIMARY KEY, product_id INTEGER, active INTEGER,
      yield_quantity REAL NOT NULL DEFAULT 1
    );
    CREATE TABLE recipe_lines (
      id INTEGER PRIMARY KEY AUTOINCREMENT, recipe_id INTEGER, ingredient_product_id INTEGER, quantity INTEGER
    );
    CREATE TABLE production_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT, recipe_id INTEGER, product_id INTEGER, product_sku TEXT NOT NULL DEFAULT '',
      store_id INTEGER, quantity INTEGER, notes TEXT, user_id INTEGER, created_at TEXT,
      status TEXT NOT NULL DEFAULT 'completed', reversed_at TEXT, reversed_by INTEGER,
      reversal_reason TEXT NOT NULL DEFAULT '', transaction_id INTEGER,
      unit_cost REAL, currency TEXT
    );
    CREATE TABLE production_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, store_id INTEGER, operation_type TEXT,
      notes TEXT, user_id INTEGER, created_at TEXT, status TEXT DEFAULT 'completed',
      reversed_at TEXT, reversed_by INTEGER, reversal_reason TEXT DEFAULT ''
    );
    CREATE TABLE production_order_lines (
      id INTEGER PRIMARY KEY AUTOINCREMENT, production_id INTEGER, product_id INTEGER,
      product_name TEXT, sku TEXT NOT NULL DEFAULT '', quantity INTEGER, unit_cost REAL, currency TEXT,
      direction TEXT DEFAULT 'consumed'
    );
    CREATE TABLE inventory_receipts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER, store_id INTEGER,
      unit_cost REAL, currency TEXT, created_at TEXT
    );
    CREATE TABLE inventory_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER, store_id INTEGER,
      movement_type TEXT, quantity INTEGER, reason TEXT, user_id INTEGER, created_at TEXT,
      adjustment_id INTEGER, variant_id INTEGER, variant_name TEXT, unit_code TEXT, stock_after REAL
    );
    INSERT INTO products(id,name,sku,active) VALUES (1,'Pan','PAN-001',1),(2,'Harina','HAR-001',1),(3,'Galleta','GAL-001',1);
    INSERT INTO recipes(id,product_id,active) VALUES (1,1,1),(2,3,1);
    INSERT INTO recipe_lines(recipe_id,ingredient_product_id,quantity) VALUES (1,2,2);
    INSERT INTO recipe_lines(recipe_id,ingredient_product_id,quantity) VALUES (2,2,1);
    INSERT INTO store_stock VALUES (2,10,${ingredientStock});
  `);
  return db;
}

test("production consumes ingredients, adds output, and records movements atomically", () => {
  const db = setupDatabase(10);
  try {
    const result = performProduction(db, {
      recipeId: 1, quantity: 3, notes: "", storeId: 10, userId: 5, createdAt: "2026-12-06T12:00:00.000Z"
    });
    assert.equal(result.productName, "Pan");
    assert.equal(result.items[0].sku, "PAN-001");
    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=2 AND store_id=10").get()?.quantity, 4);
    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=1 AND store_id=10").get()?.quantity, 3);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM inventory_movements").get()?.count, 2);
  } finally {
    db.close();
  }
});

test("production snapshots the latest ingredient receipt cost for its store", () => {
  const db = setupDatabase(10);
  try {
    db.prepare("INSERT INTO inventory_receipts(product_id,store_id,unit_cost,currency,created_at) VALUES(2,10,4.5,'MXN','2026-12-01T10:00:00.000Z')").run();
    db.prepare("INSERT INTO inventory_receipts(product_id,store_id,unit_cost,currency,created_at) VALUES(2,10,5.25,'MXN','2026-12-05T10:00:00.000Z')").run();
    const production = performProduction(db, {
      recipeId: 1, quantity: 3, notes: "", storeId: 10, userId: 5, createdAt: "2026-12-06T12:00:00.000Z"
    });
    db.prepare("UPDATE products SET sku='PAN-NEW' WHERE id=1").run();
    const snapshot = db.prepare("SELECT quantity,sku,unit_cost,currency FROM production_order_lines").get() as
      | { quantity: number; sku: string; unit_cost: number; currency: string }
      | undefined;
    assert.equal(snapshot?.quantity, 6);
    assert.equal(snapshot?.sku, "HAR-001");
    assert.equal(snapshot?.unit_cost, 5.25);
    assert.equal(snapshot?.currency, "MXN");
    const finishedProductCost = db.prepare("SELECT product_sku,unit_cost,currency FROM production_orders WHERE id=?").get(production.items[0].id) as
      | { product_sku: string; unit_cost: number; currency: string }
      | undefined;
    assert.equal(finishedProductCost?.product_sku, "PAN-001");
    assert.equal(finishedProductCost?.unit_cost, 10.5);
    assert.equal(finishedProductCost?.currency, "MXN");
  } finally {
    db.close();
  }
});

test("reversing a production restores ingredient stock and removes produced stock", () => {
  const db = setupDatabase(10);
  try {
    const production = performProduction(db, {
      recipeId: 1, quantity: 3, notes: "", storeId: 10, userId: 5, createdAt: "2026-12-06T12:00:00.000Z"
    });
    const result = reverseProduction(db, {
      productionId: production.id, storeId: 10, userId: 5, reason: "Registro duplicado",
      createdAt: "2026-12-06T13:00:00.000Z"
    });
    assert.equal(result.status, "reversed");
    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=2 AND store_id=10").get()?.quantity, 10);
    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=1 AND store_id=10").get()?.quantity, 0);
    assert.equal(db.prepare("SELECT status FROM production_orders WHERE id=?").get(production.id)?.status, "reversed");
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM inventory_movements").get()?.count, 4);
    assert.throws(() => reverseProduction(db, {
      productionId: production.id, storeId: 10, userId: 5, reason: "Segundo intento",
      createdAt: "2026-12-06T14:00:00.000Z"
    }), (error: unknown) => error instanceof ProductionError && error.status === 409);
  } finally {
    db.close();
  }
});

test("reversing a production fails atomically when output stock has already been consumed", () => {
  const db = setupDatabase(10);
  try {
    const production = performProduction(db, {
      recipeId: 1, quantity: 3, notes: "", storeId: 10, userId: 5, createdAt: "2026-12-06T12:00:00.000Z"
    });
    db.prepare("UPDATE store_stock SET quantity=2 WHERE product_id=1 AND store_id=10").run();
    assert.throws(() => reverseProduction(db, {
      productionId: production.id, storeId: 10, userId: 5, reason: "Cancelación solicitada",
      createdAt: "2026-12-06T13:00:00.000Z"
    }), (error: unknown) => error instanceof ProductionError && error.status === 409);
    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=2 AND store_id=10").get()?.quantity, 4);
    assert.equal(db.prepare("SELECT status FROM production_orders WHERE id=?").get(production.id)?.status, "completed");
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM inventory_movements").get()?.count, 2);
  } finally {
    db.close();
  }
});

test("production rolls back all writes when ingredients are insufficient", () => {
  const db = setupDatabase(5);
  try {
    assert.throws(() => performProduction(db, {
      recipeId: 1, quantity: 3, notes: "", storeId: 10, userId: 5, createdAt: "2026-12-06T12:00:00.000Z"
    }), (error: unknown) => error instanceof ProductionError && error.status === 409);
    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=2 AND store_id=10").get()?.quantity, 5);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM production_orders").get()?.count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM inventory_movements").get()?.count, 0);
  } finally {
    db.close();
  }
});

test("a batch records multiple recipes as one atomic transaction", () => {
  const db = setupDatabase(10);
  try {
    const result = performProductionBatch(db, {
      operationType: "production",
      items: [{ recipeId: 1, quantity: 2 }, { recipeId: 2, quantity: 3 }],
      notes: "Turno mañana",
      storeId: 10,
      userId: 5,
      createdAt: "2026-12-06T12:00:00.000Z"
    });
    assert.equal(result.items.length, 2);
    assert.equal(result.items[0].productName, "Pan");
    assert.equal(result.items[1].productName, "Galleta");
    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=2 AND store_id=10").get()?.quantity, 3);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM production_orders WHERE transaction_id=?").get(result.id)?.count, 2);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM production_transactions").get()?.count, 1);
  } finally {
    db.close();
  }
});

test("a failed batch rolls back earlier items and the transaction record", () => {
  const db = setupDatabase(4);
  try {
    assert.throws(() => performProductionBatch(db, {
      operationType: "production",
      items: [{ recipeId: 1, quantity: 2 }, { recipeId: 2, quantity: 1 }],
      notes: "",
      storeId: 10,
      userId: 5,
      createdAt: "2026-12-06T12:00:00.000Z"
    }), (error: unknown) => error instanceof ProductionError && error.status === 409);
    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=2 AND store_id=10").get()?.quantity, 4);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM production_orders").get()?.count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM production_transactions").get()?.count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM inventory_movements").get()?.count, 0);
  } finally {
    db.close();
  }
});

test("disassembly consumes the finished item, produces its ingredients, and reverses atomically", () => {
  const db = setupDatabase(10);
  try {
    db.prepare("INSERT INTO store_stock VALUES(1,10,3)").run();
    const result = performProductionBatch(db, {
      operationType: "disassembly",
      items: [{ recipeId: 1, quantity: 2 }],
      notes: "",
      storeId: 10,
      userId: 5,
      createdAt: "2026-12-06T12:00:00.000Z"
    });

    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=1 AND store_id=10").get()?.quantity, 1);
    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=2 AND store_id=10").get()?.quantity, 14);
    assert.equal(db.prepare("SELECT direction FROM production_order_lines WHERE direction='produced'").get()?.direction, "produced");
    const producedSkus = db.prepare(
      "SELECT sku FROM production_order_lines WHERE direction='produced' ORDER BY product_id"
    ).all() as Array<{ sku: string }>;
    assert.deepEqual(producedSkus.map((line) => line.sku), ["HAR-001"]);
    reverseProduction(db, {
      productionId: result.id, storeId: 10, userId: 5, reason: "Desmontaje de prueba",
      createdAt: "2026-12-06T13:00:00.000Z"
    });
    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=1 AND store_id=10").get()?.quantity, 3);
    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=2 AND store_id=10").get()?.quantity, 10);
  } finally {
    db.close();
  }
});

test("production consumes fractional mass quantities and keeps five-decimal stock precision", () => {
  const db = setupDatabase(1000);
  try {
    db.prepare("UPDATE products SET unit_code='kg' WHERE id=1").run();
    db.prepare("UPDATE products SET unit_code='g' WHERE id=2").run();
    db.prepare("UPDATE recipe_lines SET quantity=0.12345 WHERE recipe_id=1 AND ingredient_product_id=2").run();
    const result = performProduction(db, {
      recipeId: 1, quantity: 0.5, notes: "", storeId: 10, userId: 5, createdAt: "2026-12-06T12:00:00.000Z"
    });
    assert.equal(result.quantity, 0.5);
    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=2 AND store_id=10").get()?.quantity, 999.93827);
    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=1 AND store_id=10").get()?.quantity, 0.5);
  } finally {
    db.close();
  }
});

test("fixed-yield intermediate production feeds a finished-product recipe without double-consuming base ingredients", () => {
  const db = setupDatabase(1000);
  try {
    db.prepare("UPDATE products SET name='Masa base',unit_code='g' WHERE id=1").run();
    db.prepare("UPDATE products SET name='Harina',unit_code='g' WHERE id=2").run();
    db.prepare("UPDATE products SET name='Galleta',unit_code='piece' WHERE id=3").run();
    db.prepare("UPDATE recipes SET yield_quantity=1000 WHERE id=1").run();
    db.prepare("UPDATE recipe_lines SET quantity=400 WHERE recipe_id=1 AND ingredient_product_id=2").run();
    db.prepare("DELETE FROM recipe_lines WHERE recipe_id=2").run();
    db.prepare("INSERT INTO recipe_lines(recipe_id,ingredient_product_id,quantity) VALUES(2,1,25)").run();

    performProduction(db, {
      recipeId: 1, quantity: 750, notes: "Preparar batch", storeId: 10, userId: 5,
      createdAt: "2026-12-06T12:00:00.000Z"
    });
    performProduction(db, {
      recipeId: 2, quantity: 8, notes: "Producir producto final", storeId: 10, userId: 5,
      createdAt: "2026-12-06T12:05:00.000Z"
    });

    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=2 AND store_id=10").get()?.quantity, 700);
    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=1 AND store_id=10").get()?.quantity, 550);
    assert.equal(db.prepare("SELECT quantity FROM store_stock WHERE product_id=3 AND store_id=10").get()?.quantity, 8);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM inventory_movements").get()?.count, 4);
  } finally {
    db.close();
  }
});
