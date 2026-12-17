import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { buildBackOfficeAiReport, flattenBackOfficeAiReport } from "./backoffice-ai-report";

test("Back Office AI summary aggregates only the authorized store without PII or writes", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE sales (id TEXT, store_id INTEGER, created_at TEXT, status TEXT, currency TEXT, subtotal REAL, discount REAL, tax REAL, total REAL, customer_name TEXT);
    CREATE TABLE sale_refunds (sale_id TEXT, amount REAL, tax REAL);
    CREATE TABLE products (id INTEGER, name TEXT, category_id INTEGER, active INTEGER);
    CREATE TABLE categories (id INTEGER, name TEXT);
    CREATE TABLE store_stock (product_id INTEGER, store_id INTEGER, quantity INTEGER);
    CREATE TABLE purchase_orders (id INTEGER, store_id INTEGER, created_at TEXT, status TEXT, currency TEXT);
    CREATE TABLE purchase_order_lines (purchase_order_id INTEGER, ordered_quantity INTEGER, received_quantity INTEGER, expected_unit_cost REAL);
    CREATE TABLE stock_transfers (source_store_id INTEGER, destination_store_id INTEGER, created_at TEXT, status TEXT);
    CREATE TABLE shifts (store_id INTEGER, opened_at TEXT, currency TEXT, status TEXT, opening_cash REAL, closing_cash REAL);
    CREATE TABLE users (id INTEGER, active INTEGER);
    CREATE TABLE user_stores (user_id INTEGER, store_id INTEGER);
    CREATE TABLE time_clock_entries (store_id INTEGER, clocked_in_at TEXT, clocked_out_at TEXT);
    CREATE TABLE inventory_count_sessions (id INTEGER, store_id INTEGER, started_at TEXT, status TEXT);
    CREATE TABLE inventory_count_lines (session_id INTEGER, id INTEGER, counted_quantity INTEGER, expected_quantity INTEGER);
    CREATE TABLE sale_discount_usage (sale_id TEXT, store_id INTEGER, created_at TEXT, applied_amount REAL);
    CREATE TABLE loyalty_movements (sale_id TEXT, created_at TEXT, movement_type TEXT, points INTEGER);

    INSERT INTO sales VALUES ('sale-1',1,'2026-11-28T10:00:00.000Z','completed','MXN',100,10,14.4,104.4,'Private Customer');
    INSERT INTO sales VALUES ('sale-2',2,'2026-11-28T10:00:00.000Z','completed','MXN',900,0,144,1044,'Other Customer');
    INSERT INTO sale_refunds VALUES ('sale-1',20,2);
    INSERT INTO products VALUES (1,'Coffee',1,1);
    INSERT INTO products VALUES (2,'Tea',1,1);
    INSERT INTO categories VALUES (1,'Drinks');
    INSERT INTO store_stock VALUES (1,1,3);
    INSERT INTO store_stock VALUES (2,1,0);
    INSERT INTO store_stock VALUES (1,2,100);
    INSERT INTO purchase_orders VALUES (1,1,'2026-11-28T10:00:00.000Z','sent','MXN');
    INSERT INTO purchase_order_lines VALUES (1,2,1,25);
    INSERT INTO stock_transfers VALUES (1,2,'2026-11-28T10:00:00.000Z','dispatched');
    INSERT INTO shifts VALUES (1,'2026-11-28T10:00:00.000Z','MXN','closed',100,120);
    INSERT INTO users VALUES (1,1);
    INSERT INTO user_stores VALUES (1,1);
    INSERT INTO time_clock_entries VALUES (1,'2026-11-28T10:00:00.000Z','2026-11-28T18:00:00.000Z');
    INSERT INTO inventory_count_sessions VALUES (1,1,'2026-11-28T10:00:00.000Z','completed');
    INSERT INTO inventory_count_lines VALUES (1,1,2,3);
    INSERT INTO sale_discount_usage VALUES ('sale-1',1,'2026-11-28T10:00:00.000Z',10);
    INSERT INTO loyalty_movements VALUES ('sale-1','2026-11-28T10:00:00.000Z','earn',5);
  `);

  const input = {
    date: "2026-11-28",
    start: "2026-11-28T00:00:00.000Z",
    end: "2026-11-29T00:00:00.000Z",
    timezone: "UTC",
    storeId: 1,
    storeCode: "SUC001"
  };
  const before = Number((db.prepare("SELECT COUNT(*) AS count FROM sales").get() as { count: number }).count);
  const report = buildBackOfficeAiReport(db, input);
  const rows = flattenBackOfficeAiReport(report);
  const after = Number((db.prepare("SELECT COUNT(*) AS count FROM sales").get() as { count: number }).count);

  assert.equal(report.store_id, "SUC001");
  assert.deepEqual(report.modules.sales.by_currency, [{
    currency: "MXN",
    ticket_count: 1,
    gross_sales: 100,
    discounts: 10,
    refunds: 20,
    refund_taxes: 2,
    net_refunds: 18,
    taxes: 12.4,
    collected: 84.4,
    net_sales: 72
  }]);
  assert.equal(report.modules.inventory.units_on_hand, 3);
  assert.equal(report.modules.inventory.low_stock_products, 2);
  assert.equal(report.modules.purchasing.lines_by_currency[0].expected_cost, 50);
  assert.equal(report.modules.transfers[0].direction, "outgoing");
  assert.equal(report.modules.workforce.completed_hours, 8);
  assert.equal(report.modules.inventory_counts[0].units_variance, 1);
  assert.equal(report.modules.discounts.by_currency[0].applied_amount, 10);
  assert.equal(report.modules.loyalty[0].points, 5);
  assert.ok(rows.some((row) =>
    row.storeId === "SUC001" && row.date === input.date &&
    row.section === "Ventas" && row.item === "Total" && row.currency === "MXN" &&
    row.indicator === "Ventas netas" && row.value === 72
  ));
  assert.ok(rows.some((row) =>
    row.section === "Inventario por categoría" &&
    row.item === "Drinks" && row.indicator === "Unidades disponibles" &&
    row.value === 3
  ));
  assert.equal(rows.some((row) => String(row.value).includes("Private Customer")), false);
  assert.equal(JSON.stringify(report).includes("Private Customer"), false);
  assert.equal(JSON.stringify(report).includes("Other Customer"), false);
  assert.equal(before, after);
  db.close();
});
