import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { convertCatalogPrices, currencyConversionMultiplier } from "./currency-utils";
import {
  parseInventoryCsv,
  parseInventoryImportPrice,
  planInventoryImport,
  suggestInventoryImportMapping
} from "./inventory-import-utils";
import {
  authorizeOfficeQuerySources,
  calculateRefundTotals,
  isValidProductColor,
  validateCategoryColor,
  validateCategoryIds,
  validateCategoryName,
  validateCurrencyCode,
  validateEmployeeInput,
  validateModifierGroupInput,
  validateSplitPaymentTotal
} from "./validation";
import {
  allocateRefundPayments,
  validateRefundPaymentAllocations
} from "../src/sales-refund-utils";

test("system currency accepts MXN or USD only", () => {
  assert.deepEqual(validateCurrencyCode("MXN"), { ok: true, value: "MXN" });
  assert.deepEqual(validateCurrencyCode("USD"), { ok: true, value: "USD" });
  assert.equal(validateCurrencyCode("mxn").ok, false);
  assert.equal(validateCurrencyCode("EUR").ok, false);
  assert.equal(validateCurrencyCode(null).ok, false);
});

test("refund payments reconcile to the refund amount and split cents deterministically", () => {
  assert.deepEqual(allocateRefundPayments(30, [
    { method: "Cash", amount: 60 },
    { method: "Card", amount: 40 }
  ]), [
    { method: "Cash", amount: 18 },
    { method: "Card", amount: 12 }
  ]);
  assert.deepEqual(allocateRefundPayments(0.01, [
    { method: "Cash", amount: 1 },
    { method: "Card", amount: 1 }
  ]), [{ method: "Cash", amount: 0.01 }]);
  assert.deepEqual(validateRefundPaymentAllocations([
    { method: "Cash", amount: 10 },
    { method: "Card", amount: 5 }
  ], 15), {
    ok: true,
    value: [
      { method: "Cash", amount: 10 },
      { method: "Card", amount: 5 }
    ]
  });
  assert.equal(validateRefundPaymentAllocations([{ method: "Cash", amount: 10 }], 9).ok, false);
  assert.equal(validateRefundPaymentAllocations([
    { method: "Cash", amount: 5 },
    { method: "Cash", amount: 5 }
  ], 10).ok, false);
});

test("product tile colors accept six-digit hexadecimal values", () => {
  assert.equal(isValidProductColor("#D9E4CF"), true);
  assert.equal(isValidProductColor("#12345"), false);
  assert.equal(isValidProductColor("red"), false);
  assert.equal(isValidProductColor(null), false);
});

test("currency conversion uses the live USD/MXN quote in either direction", () => {
  assert.equal(currencyConversionMultiplier("USD", "MXN", 19.6104), 19.6104);
  assert.equal(currencyConversionMultiplier("MXN", "USD", 19.6104), 1 / 19.6104);
  assert.throws(() => currencyConversionMultiplier("USD", "MXN", 0), /número positivo/);
});

test("currency conversion updates fixed discount amounts but preserves percentages and sales history", () => {
  const database = new DatabaseSync(":memory:");
  try {
    database.exec(`
      CREATE TABLE products(id INTEGER PRIMARY KEY,price REAL);
      CREATE TABLE product_variants(id INTEGER PRIMARY KEY,price_adjustment REAL);
      CREATE TABLE modifier_options(id INTEGER PRIMARY KEY,price_adjustment REAL);
      CREATE TABLE discounts(id INTEGER PRIMARY KEY,discount_type TEXT,value REAL,updated_at TEXT);
      CREATE TABLE sales(id INTEGER PRIMARY KEY,total REAL,currency TEXT);
      INSERT INTO products VALUES(1,10.00);
      INSERT INTO product_variants VALUES(1,1.25);
      INSERT INTO modifier_options VALUES(1,-0.25);
      INSERT INTO discounts VALUES(1,'amount',10.00,'old');
      INSERT INTO discounts VALUES(2,'percentage',15.00,'old');
      INSERT INTO discounts VALUES(3,'amount',NULL,'old');
      INSERT INTO sales VALUES(1,11.00,'MXN');
    `);
    const updated = convertCatalogPrices(database, 1 / 19.6104, "2026-03-19T12:00:00.000Z");
    assert.deepEqual(updated, { products: 1, variants: 1, modifiers: 1, discounts: 1 });
    assert.equal((database.prepare("SELECT price FROM products WHERE id=1").get() as { price:number }).price, 0.51);
    assert.equal((database.prepare("SELECT price_adjustment FROM product_variants WHERE id=1").get() as { price_adjustment:number }).price_adjustment, 0.06);
    assert.equal((database.prepare("SELECT price_adjustment FROM modifier_options WHERE id=1").get() as { price_adjustment:number }).price_adjustment, -0.01);
    const amountDiscount = database.prepare("SELECT value,updated_at FROM discounts WHERE id=1").get() as { value:number; updated_at:string };
    assert.equal(amountDiscount.value, 0.51);
    assert.equal(amountDiscount.updated_at, "2026-03-19T12:00:00.000Z");
    const percentDiscount = database.prepare("SELECT value,updated_at FROM discounts WHERE id=2").get() as { value:number; updated_at:string };
    assert.equal(percentDiscount.value, 15);
    assert.equal(percentDiscount.updated_at, "old");
    assert.equal((database.prepare("SELECT value FROM discounts WHERE id=3").get() as { value:number|null }).value, null);
    const history = database.prepare("SELECT total,currency FROM sales WHERE id=1").get() as { total:number; currency:string };
    assert.equal(history.total, 11);
    assert.equal(history.currency, "MXN");
  } finally {
    database.close();
  }
});

test("currency conversion is limited to the requested account or legacy catalog", () => {
  const database = new DatabaseSync(":memory:");
  try {
    database.exec(`
      CREATE TABLE products(id INTEGER PRIMARY KEY,price REAL,account_id INTEGER);
      CREATE TABLE product_variants(id INTEGER PRIMARY KEY,product_id INTEGER,price_adjustment REAL);
      CREATE TABLE modifier_groups(id INTEGER PRIMARY KEY,account_id INTEGER);
      CREATE TABLE modifier_options(id INTEGER PRIMARY KEY,group_id INTEGER,price_adjustment REAL);
      CREATE TABLE discounts(
        id INTEGER PRIMARY KEY,discount_type TEXT,value REAL,updated_at TEXT,account_id INTEGER
      );
      INSERT INTO products VALUES(1,10,1),(2,20,2),(3,30,NULL);
      INSERT INTO product_variants VALUES(1,1,1),(2,2,2),(3,3,3);
      INSERT INTO modifier_groups VALUES(1,1),(2,2),(3,NULL);
      INSERT INTO modifier_options VALUES(1,1,1),(2,2,2),(3,3,3);
      INSERT INTO discounts VALUES(1,'amount',10,'old',1),(2,'amount',20,'old',2),(3,'amount',30,'old',NULL);
    `);

    assert.deepEqual(convertCatalogPrices(database, 2, "account-update", 1), {
      products: 1, variants: 1, modifiers: 1, discounts: 1
    });
    assert.deepEqual(convertCatalogPrices(database, 2, "legacy-update", null), {
      products: 1, variants: 1, modifiers: 1, discounts: 1
    });
    assert.deepEqual((database.prepare("SELECT price FROM products ORDER BY id").all() as Array<{ price: number }>)
      .map((row) => row.price), [20, 20, 60]);
    assert.deepEqual((database.prepare("SELECT price_adjustment AS price FROM product_variants ORDER BY id").all() as Array<{ price: number }>)
      .map((row) => row.price), [2, 2, 6]);
    assert.deepEqual((database.prepare("SELECT value FROM discounts ORDER BY id").all() as Array<{ value: number }>)
      .map((row) => row.value), [20, 20, 60]);
  } finally {
    database.close();
  }
});

test("office queries can compare assigned branches but reject unassigned branches", () => {
  const sources = [
    { integration_id: "pos", operation_id: "sales-daily", params: { date: "2026-03-10", store_id: "SUC001" } },
    { integration_id: "pos", operation_id: "sales-daily", params: { date: "2026-03-10", store_id: "SUC002" } }
  ];

  assert.equal(authorizeOfficeQuerySources(sources, ["SUC001", "SUC002"]), true);
  assert.equal(authorizeOfficeQuerySources(sources, ["SUC001"]), false);
  assert.equal(authorizeOfficeQuerySources([
    { integration_id: "pos", operation_id: "sales-daily", params: { date: "2026-03-10" } }
  ], ["SUC001"]), false);
  assert.equal(authorizeOfficeQuerySources([{
    integration_id: "pos",
    operation_id: "backoffice-summary",
    params: { date: "2026-03-10" }
  }], ["SUC001"]), false);
  assert.equal(authorizeOfficeQuerySources([{
    integration_id: "pos",
    operation_id: "backoffice-summary",
    params: { date: "2026-03-10", store_id: "SUC002" }
  }], ["SUC001"]), false);
  assert.equal(authorizeOfficeQuerySources(Array.from({ length: 11 }, () => ({
    integration_id: "pos",
    operation_id: "sales-daily",
    params: { date: "2026-03-10", store_id: "SUC001" }
  })), ["SUC001"]), false);
});

test("inventory CSV parser detects delimiters and preserves quoted values", () => {
  const parsed = parseInventoryCsv('\uFEFFCódigo;Producto;Existencias;Precio\r\n"001";"Café; molido";12;45.50\r\n');
  assert.equal(parsed.delimiter, ";");
  assert.deepEqual(parsed.headers, ["Código", "Producto", "Existencias", "Precio"]);
  assert.deepEqual(parsed.records, [{
    recordNumber: 2,
    values: ["001", "Café; molido", "12", "45.50"]
  }]);
  assert.deepEqual(suggestInventoryImportMapping(parsed.headers), {
    name: "Producto",
    stock: "Existencias",
    sku: "Código",
    price: "Precio",
    category: ""
  });
});

test("inventory CSV parser rejects duplicate headers and malformed quoting", () => {
  assert.throws(() => parseInventoryCsv("Producto, producto,Existencias\nA,A,2"), /encabezados duplicados/);
  assert.throws(() => parseInventoryCsv('Producto,Existencias\n"Café,2'), /comilla sin cerrar/);
});

test("inventory import planner matches by SKU and validates new product fields", () => {
  const table = parseInventoryCsv("sku,producto,categoria,precio,existencias\nA-1,Cafe,Food,99.50,12\n,Existing name,Food,,7\n,New item,Food,7.25,4");
  const mapping = suggestInventoryImportMapping(table.headers);
  const plan = planInventoryImport(table, mapping, [
    { id: 1, name: "Café", sku: "A-1", active: 1 },
    { id: 2, name: "Existing name", sku: "", active: 1 }
  ], [{ id: 4, name: "Food" }]);

  assert.equal(plan.summary.ready, 3);
  assert.equal(plan.rows[0].action, "update");
  assert.equal(plan.rows[0].productId, 1);
  assert.equal(plan.rows[0].price, 99.5);
  assert.equal(plan.rows[1].action, "update");
  assert.equal(plan.rows[1].productId, 2);
  assert.equal(plan.rows[2].action, "create");
  assert.equal(plan.rows[2].categoryId, 4);
  assert.equal(parseInventoryImportPrice("1.234,50"), 1234.5);
  assert.equal(parseInventoryImportPrice("$1,234.50"), 1234.5);
});

test("inventory import accepts fractions for existing products with measured units", () => {
  const table = parseInventoryCsv("sku,producto,existencias\nDON-1,Dona Choco Nuez Batch,0.125");
  const plan = planInventoryImport(table, suggestInventoryImportMapping(table.headers), [
    { id: 8, name: "Dona Choco Nuez Batch", sku: "DON-1", active: 1, unitCode: "kg" }
  ], []);
  assert.equal(plan.summary.errors, 0);
  assert.equal(plan.rows[0].quantity, 0.125);
});

test("inventory import planner blocks duplicate rows, ambiguous SKU and invalid stock", () => {
  const table = parseInventoryCsv("sku,producto,existencias,precio\nDUP,Widget,2,5\nDUP,Widget,3,5\nBAD,Other,1.5,6");
  const plan = planInventoryImport(table, suggestInventoryImportMapping(table.headers), [
    { id: 1, name: "Widget", sku: "DUP", active: 1 },
    { id: 2, name: "Widget v2", sku: "dup", active: 1 }
  ], []);

  assert.equal(plan.summary.errors, 3);
  assert.match(plan.rows[0].error || "", /más de un artículo/);
  assert.match(plan.rows[1].error || "", /duplicado dentro del archivo/);
  assert.match(plan.rows[2].error || "", /unidad pieza/);
});

test("inventory import planner rejects an SKU whose product name points to another item", () => {
  const table = parseInventoryCsv("sku,producto,existencias\nSKU-A,Product B,8");
  const plan = planInventoryImport(table, suggestInventoryImportMapping(table.headers), [
    { id: 1, name: "Product A", sku: "SKU-A", active: 1 },
    { id: 2, name: "Product B", sku: "SKU-B", active: 1 }
  ], []);

  assert.equal(plan.summary.errors, 1);
  assert.match(plan.rows[0].error || "", /no coincide con el artículo identificado/);
});

test("product SKUs are unique regardless of case while blank SKUs remain optional", () => {
  const database = new DatabaseSync(":memory:");
  try {
    database.exec(`
      CREATE TABLE products(id INTEGER PRIMARY KEY,sku TEXT NOT NULL DEFAULT '');
      CREATE UNIQUE INDEX idx_products_sku_unique ON products(LOWER(sku)) WHERE trim(sku)<>'';
      INSERT INTO products(sku) VALUES('sku-1'),(''),('');
    `);
    assert.throws(() => database.prepare("INSERT INTO products(sku) VALUES(?)").run("SKU-1"), /UNIQUE constraint failed/);
  } finally {
    database.close();
  }
});

test("partial refunds allocate original discount and tax and final refunds reconcile rounding", () => {
  const sale = { subtotal: 100, discount: 10, tax: 7.2, total: 97.2 };
  const partial = calculateRefundTotals(sale, 50, 0, false);
  assert.deepEqual(partial, { amount: 48.6, subtotal: 50, discount: 5, tax: 3.6 });

  const final = calculateRefundTotals(sale, 50, partial.amount, true);
  assert.equal(final.amount + partial.amount, sale.total);
});

test("category names are trimmed and bounded", () => {
  assert.deepEqual(validateCategoryName("  Bakery  "), { ok: true, value: "Bakery" });
  assert.equal(validateCategoryName(" ").ok, false);
  assert.equal(validateCategoryName("x".repeat(61)).ok, false);
});

test("category colors are validated and normalized", () => {
  assert.deepEqual(validateCategoryColor("#D9E4CF"), { ok: true, value: "#d9e4cf" });
  assert.equal(validateCategoryColor("green").ok, false);
});

test("category bulk selection requires unique positive safe integer IDs", () => {
  assert.deepEqual(validateCategoryIds([2, 5]), { ok: true, value: [2, 5] });
  assert.equal(validateCategoryIds([]).ok, false);
  assert.equal(validateCategoryIds([2, 2]).ok, false);
  assert.equal(validateCategoryIds([0]).ok, false);
  assert.equal(validateCategoryIds([Number.MAX_SAFE_INTEGER + 1]).ok, false);
});

test("modifier groups validate store availability and unique priced options", () => {
  const input = {
    name: "Milk",
    required: false,
    minSelections: 0,
    maxSelections: 1,
    availableInAllStores: false,
    storeIds: [2],
    options: [
      { name: "Oat", priceAdjustment: 0.5 },
      { name: "Almond", priceAdjustment: 0.75 }
    ]
  };
  assert.deepEqual(validateModifierGroupInput(input, [1, 2]), {
    ok: true,
    value: { ...input, name: "Milk" }
  });
  assert.equal(validateModifierGroupInput({ ...input, storeIds: [] }, [1, 2]).ok, false);
  assert.equal(validateModifierGroupInput({ ...input, storeIds: [3] }, [1, 2]).ok, false);
  assert.equal(validateModifierGroupInput({
    ...input,
    options: [{ name: "Oat", priceAdjustment: 0 }, { name: " oat ", priceAdjustment: 1 }]
  }, [1, 2]).ok, false);
  assert.equal(validateModifierGroupInput({ ...input, availableInAllStores: true }, [1, 2]).ok, true);
});

test("employee password is unrestricted but requires at least four characters", () => {
  assert.equal(validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "cashier",
    password: "A 1!"
  }, true).ok, true);

  assert.equal(validateEmployeeInput({
    name: "Sam Lee",
    username: "sam lee",
    role: "cashier",
    password: "correct-horse"
  }, true).ok, false);
  assert.equal(validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "cashier",
    password: "abc"
  }, true).ok, false);
  assert.equal(validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "cashier",
    password: "   "
  }, true).ok, false);
});

test("employee updates may omit a password but reject invalid active status", () => {
  const valid = validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "manager",
    active: false
  }, false);
  assert.equal(valid.ok, true);
  if (valid.ok) assert.deepEqual(valid.value, {
    name: "Sam Lee",
    username: "sam.lee",
    role: "manager",
    active: false
  });

  assert.equal(validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "manager",
    active: 0
  }, false).ok, false);

  assert.equal(validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "manager",
    password: "A 1!"
  }, false).ok, true);
  assert.equal(validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "manager",
    password: "abc"
  }, false).ok, false);
});

test("employee recovery email is optional and normalized when provided", () => {
  const valid = validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    email: "  Sam.Lee@Example.com ",
    role: "manager"
  }, false);
  assert.equal(valid.ok, true);
  if (valid.ok) assert.equal(valid.value.email, "sam.lee@example.com");

  assert.equal(validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    email: "not-an-email",
    role: "manager"
  }, false).ok, false);
});

test("cashier POS login PINs are validated separately from discount PINs", () => {
  const valid = validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "cashier",
    loginPin: "482913"
  }, false);
  assert.equal(valid.ok, true);
  if (valid.ok) assert.equal(valid.value.loginPin, "482913");

  assert.equal(validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "cashier",
    loginPin: "12ab"
  }, false).ok, false);
  assert.equal(validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "manager",
    loginPin: "482913"
  }, false).ok, false);
  assert.equal(validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "cashier",
    loginPin: "482913",
    clearLoginPin: true
  }, false).ok, false);
  assert.equal(validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "cashier",
    clearLoginPin: true
  }, false).ok, true);
});

test("employee branch assignments accept unique positive IDs only", () => {
  const valid = validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "cashier",
    storeIds: [1, 2, 1]
  }, false);
  assert.equal(valid.ok, true);
  if (valid.ok) assert.deepEqual(valid.value.storeIds, [1, 2]);

  assert.equal(validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "cashier",
    storeIds: [1, 0]
  }, false).ok, false);
});

test("employee profiles accept valid custom role IDs and explicit clearing", () => {
  const assigned = validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "cashier",
    accessRoleId: "role-sales"
  }, false);
  assert.equal(assigned.ok, true);
  if (assigned.ok) assert.equal(assigned.value.accessRoleId, "role-sales");

  const cleared = validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "cashier",
    accessRoleId: null
  }, false);
  assert.equal(cleared.ok, true);
  if (cleared.ok) assert.equal(cleared.value.accessRoleId, null);

  assert.equal(validateEmployeeInput({
    name: "Sam Lee",
    username: "sam.lee",
    role: "cashier",
    accessRoleId: ""
  }, false).ok, false);
});

test("split payment amounts reconcile to the sale total", () => {
  assert.deepEqual(validateSplitPaymentTotal([
    { amount: 1.5 },
    { amount: 1.63 }
  ], 3.13), { ok: true, value: 3.13 });
  assert.equal(validateSplitPaymentTotal([
    { amount: 1 },
    { amount: 1 }
  ], 3.13).ok, false);
});
