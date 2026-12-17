import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  getCashDrawerDetail,
  getCashDrawerReport
} from "./cash-drawer-report-utils";

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE stores (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE shifts (
      id INTEGER PRIMARY KEY, user_id INTEGER, store_id INTEGER, opening_cash REAL,
      currency TEXT, closing_cash REAL, close_reason TEXT NOT NULL DEFAULT '',
      status TEXT, opened_at TEXT, closed_at TEXT
    );
    CREATE TABLE sales (
      id TEXT PRIMARY KEY, shift_id INTEGER, store_id INTEGER, user_id INTEGER,
      subtotal REAL, discount REAL, tax REAL, total REAL, currency TEXT,
      payment_method TEXT, status TEXT
    );
    CREATE TABLE sale_payments (
      id INTEGER PRIMARY KEY, sale_id TEXT, method TEXT, amount REAL
    );
    CREATE TABLE sale_refunds (
      id INTEGER PRIMARY KEY, sale_id TEXT, shift_id INTEGER, amount REAL,
      subtotal REAL, discount REAL, payment_method TEXT, status TEXT
    );
    CREATE TABLE sale_refund_payments (
      id INTEGER PRIMARY KEY, refund_id INTEGER, method TEXT, amount REAL
    );
    CREATE TABLE shift_cash_movements (
      id INTEGER PRIMARY KEY, shift_id INTEGER, movement_type TEXT, amount REAL,
      reason TEXT, user_id INTEGER, created_at TEXT
    );
  `);
  return db;
}

test("cash drawer report reconciles cash, split tenders, refunds, and movements by shift", () => {
  const db = createDatabase();
  try {
    db.exec(`
      INSERT INTO users VALUES (1,'Ana'),(2,'Luis');
      INSERT INTO stores VALUES (1,'Centro'),(2,'Norte');
      INSERT INTO shifts VALUES
        (1,1,1,100,'MXN',240,'Cierre con diferencia','closed','2026-11-20T08:00:00.000Z','2026-11-20T18:00:00.000Z'),
        (2,2,1,20,'MXN',NULL,'','open','2026-11-21T08:00:00.000Z',NULL),
        (3,1,2,50,'MXN',50,'','closed','2026-11-21T08:00:00.000Z','2026-11-21T18:00:00.000Z'),
        (4,1,1,0,'MXN',0,'','closed','2026-10-01T08:00:00.000Z','2026-10-01T18:00:00.000Z');
      INSERT INTO sales VALUES
        ('split',1,1,1,100,5,7.6,102.6,'MXN','Card','partially_refunded'),
        ('legacy-cash',1,1,1,90,0,0,90,'MXN','Cash','completed'),
        ('open-shift-cash',2,1,2,30,0,0,30,'MXN','Cash','completed');
      INSERT INTO sale_payments VALUES
        (1,'split','Cash',30),(2,'split','Cash',30),(3,'split','Card',42.6);
      INSERT INTO sale_refunds VALUES
        (1,'split',1,20,18,0,'Cash','partially_refunded'),
        (2,'split',2,10,9,0,'Cash','partially_refunded');
      INSERT INTO sale_refund_payments VALUES (1,1,'Cash',20);
      INSERT INTO shift_cash_movements VALUES
        (1,1,'cash_in',50,'Depósito',1,'2026-11-20T12:00:00.000Z'),
        (2,1,'cash_out',30,'Compra',1,'2026-11-20T13:00:00.000Z'),
        (3,2,'cash_in',5,'Fondo',2,'2026-11-21T09:00:00.000Z');
    `);

    const report = getCashDrawerReport(db, {
      storeIds: [1],
      from: "2026-11-01T00:00:00.000Z",
      to: "2026-12-01T00:00:00.000Z",
      page: 1,
      limit: 10,
      includeEmployeeIdentity: true
    });

    assert.equal(report.total, 2);
    assert.equal(report.rows[0].shiftId, 2);
    assert.equal(report.rows[0].status, "open");
    assert.equal(report.rows[0].cashSales, 30);
    assert.equal(report.rows[0].cashRefunds, 5.85);
    assert.equal(report.rows[0].expectedCash, 49.15);
    assert.equal(report.rows[0].countedCash, null);
    assert.equal(report.rows[1].shiftId, 1);
    assert.equal(report.rows[1].cashSales, 150);
    assert.equal(report.rows[1].cashRefunds, 20);
    assert.equal(report.rows[1].cashIn, 50);
    assert.equal(report.rows[1].cashOut, 30);
    assert.equal(report.rows[1].expectedCash, 250);
    assert.equal(report.rows[1].difference, -10);
    assert.equal(report.rows[1].closeReason, "Cierre con diferencia");
    assert.equal(report.rows[1].grossSales, 190);
    assert.equal(report.rows[1].discounts, 5);
    assert.equal(report.rows[1].refunds, 18);
    assert.equal(report.rows[1].netSales, 167);

    const detail = getCashDrawerDetail(db, 1);
    assert.ok(detail);
    assert.equal(detail.closeReason, "Cierre con diferencia");
    assert.deepEqual(detail.paymentTotals, [
      { method: "Card", amount: 42.6 },
      { method: "Cash", amount: 150 }
    ]);
    assert.deepEqual(detail.refundPaymentTotals, [{ method: "Cash", amount: 20 }]);
    assert.deepEqual(detail.movements.map(({ type, amount, reason }) => ({ type, amount, reason })), [
      { type: "cash_in", amount: 50, reason: "Depósito" },
      { type: "cash_out", amount: 30, reason: "Compra" }
    ]);
  } finally {
    db.close();
  }
});

test("cash drawer report scopes stores, dates, employee, search, and pagination", () => {
  const db = createDatabase();
  try {
    db.exec(`
      INSERT INTO users VALUES (1,'Ana'),(2,'Luis');
      INSERT INTO stores VALUES (1,'Centro'),(2,'Norte');
      INSERT INTO shifts VALUES
        (1,1,1,0,'MXN',0,'','closed','2026-11-20T08:00:00.000Z','2026-11-20T18:00:00.000Z'),
        (2,2,1,0,'MXN',0,'','closed','2026-11-21T08:00:00.000Z','2026-11-21T18:00:00.000Z'),
        (3,1,2,0,'MXN',0,'','closed','2026-11-21T08:00:00.000Z','2026-11-21T18:00:00.000Z'),
        (4,1,1,0,'MXN',0,'','closed','2026-10-01T08:00:00.000Z','2026-10-01T18:00:00.000Z');
    `);
    const report = getCashDrawerReport(db, {
      storeIds: [1],
      from: "2026-11-01T00:00:00.000Z",
      to: "2026-12-01T00:00:00.000Z",
      employeeId: 1,
      search: "Centro",
      page: 1,
      limit: 1,
      includeEmployeeIdentity: true
    });
    assert.equal(report.total, 1);
    assert.equal(report.rows.length, 1);
    assert.equal(report.rows[0].shiftId, 1);
  } finally {
    db.close();
  }
});
