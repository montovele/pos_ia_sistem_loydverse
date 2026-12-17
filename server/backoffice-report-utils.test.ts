import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { getSalesSummaryTotals } from "./backoffice-report-utils";

test("sales summary separates gross sales, net refunds, taxes, and currencies", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE sales (
        id TEXT PRIMARY KEY, store_id INTEGER, currency TEXT, status TEXT,
        subtotal REAL, discount REAL, total REAL, tax REAL
      );
      CREATE TABLE sale_refunds (sale_id TEXT, amount REAL, tax REAL);
      CREATE TABLE sale_lines (sale_id TEXT, discount REAL);
      INSERT INTO sales VALUES
        ('partial', 1, 'MXN', 'partially_refunded', 100, 5, 97.2, 7.2),
        ('full', 1, 'MXN', 'refunded', 50, 0, 54, 4),
        ('foreign', 1, 'USD', 'completed', 10, 0, 10.8, 0.8),
        ('other-store', 2, 'MXN', 'completed', 900, 0, 900, 0);
      INSERT INTO sale_refunds VALUES ('partial', 48.6, 3.6), ('full', 54, 4);
      INSERT INTO sale_lines VALUES ('partial', 5), ('full', 0), ('foreign', 0), ('other-store', 0);
    `);

    assert.deepEqual(getSalesSummaryTotals(db, 1), [
      {
        currency: "MXN",
        count: 1,
        grossSales: 150,
        refunds: 95,
        discount: 10,
        netSales: 45,
        revenue: 48.6,
        tax: 3.6
      },
      {
        currency: "USD",
        count: 1,
        grossSales: 10,
        refunds: 0,
        discount: 0,
        netSales: 10,
        revenue: 10.8,
        tax: 0.8
      }
    ]);
  } finally {
    db.close();
  }
});
