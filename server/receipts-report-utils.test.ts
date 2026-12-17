import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { getReceiptsReport } from "./receipts-report-utils";

function localHourWindow(value: string) {
  const hour = new Date(value).getHours();
  return {
    from: `${String(hour).padStart(2, "0")}:00`,
    to: `${String(hour + 1).padStart(2, "0")}:00`
  };
}

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE stores (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE sales (
      id TEXT PRIMARY KEY, receipt_number TEXT, store_id INTEGER, user_id INTEGER, customer_id INTEGER,
      customer_name TEXT, currency TEXT, subtotal REAL, discount REAL, tax REAL, total REAL,
      payment_method TEXT, order_type TEXT, status TEXT, created_at TEXT
    );
    CREATE TABLE sale_payments (
      id INTEGER PRIMARY KEY, sale_id TEXT, method TEXT, amount REAL
    );
    CREATE TABLE sale_lines (
      id INTEGER PRIMARY KEY, sale_id TEXT, name TEXT, quantity REAL, unit_price REAL
    );
    CREATE TABLE sale_line_variants (sale_line_id INTEGER, name TEXT);
    CREATE TABLE sale_line_modifiers (id INTEGER PRIMARY KEY, sale_line_id INTEGER, name TEXT);
    CREATE TABLE sale_refunds (
      id INTEGER PRIMARY KEY, sale_id TEXT, amount REAL, subtotal REAL, discount REAL, tax REAL,
      user_id INTEGER, created_at TEXT
    );
    CREATE TABLE sale_refund_lines (
      id INTEGER PRIMARY KEY, refund_id INTEGER, sale_line_id INTEGER, quantity REAL, unit_price REAL
    );
    CREATE TABLE sale_refund_payments (
      id INTEGER PRIMARY KEY, refund_id INTEGER, method TEXT, amount REAL
    );
    INSERT INTO users VALUES (7,'Alicia'),(8,'Bruno');
    INSERT INTO stores VALUES (1,'Centro'),(2,'Norte');
    INSERT INTO customers VALUES (3,'Cliente Ejemplo');
    INSERT INTO sales VALUES
      ('sale-1','T-001',1,7,3,NULL,'MXN',30,0,0,30,'Card','Para llevar','partially_refunded','2026-03-01T10:00:00.000Z'),
      ('sale-2','T-002',1,NULL,NULL,NULL,'MXN',12,0,0,12,'Cash','Comer dentro','completed','2026-03-01T11:00:00.000Z'),
      ('sale-3','T-003',2,7,NULL,NULL,'USD',8,0,0,8,'Cash','Comer dentro','completed','2026-03-01T12:00:00.000Z');
    INSERT INTO sale_payments VALUES (1,'sale-1','Card',30),(2,'sale-2','Cash',12),(3,'sale-3','Cash',8);
    INSERT INTO sale_lines VALUES
      (1,'sale-1','Croissant',2,15),(2,'sale-2','Café',1,12),
      (3,'sale-3','Galleta',1,8),(4,'sale-1','Baguette',1,15);
    INSERT INTO sale_line_variants VALUES (1,'Grande');
    INSERT INTO sale_line_modifiers VALUES (1,1,'Leche de avena');
    INSERT INTO sale_refunds VALUES (1,'sale-1',5,5,0,0,8,'2026-03-02T14:30:00.000Z');
    INSERT INTO sale_refund_lines VALUES (1,1,1,1,15);
    INSERT INTO sale_refund_payments VALUES (1,1,'Cash',5);
  `);
  return db;
}

test("receipt report paginates sale and refund events with event-specific details", () => {
  const db = createDatabase();
  try {
    const report = getReceiptsReport(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-03T08:00:00.000Z",
      page: 1,
      limit: 2
    });

    assert.equal(report.total, 3);
    assert.deepEqual(report.counts, { all: 3, sales: 2, refunds: 1 });
    assert.equal(report.rows.length, 2);
    assert.equal(report.rows[0].type, "refund");
    assert.equal(report.rows[0].receiptNumber, "DEV-1");
    assert.equal(report.rows[0].originalReceiptNumber, "T-001");
    assert.equal(report.rows[0].subtotal, 5);
    assert.equal(report.rows[0].total, 5);
    assert.deepEqual(report.rows[0].payments, [{ method: "Cash", amount: 5 }]);
    assert.equal(report.rows[0].lines[0].quantity, 1);
    assert.equal(report.rows[1].receiptNumber, "T-002");

    const nextPage = getReceiptsReport(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-03T08:00:00.000Z",
      page: 2,
      limit: 2
    });
    assert.deepEqual(nextPage.rows.map((row) => row.receiptNumber), ["T-001"]);
    assert.equal(nextPage.rows[0].subtotal, 30);
    assert.equal(nextPage.rows[0].lines[0].variant, "Grande");
    assert.deepEqual(nextPage.rows[0].lines[0].modifiers, ["Leche de avena"]);
  } finally {
    db.close();
  }
});

test("receipt report filters by event date, store, employee, type and time", () => {
  const db = createDatabase();
  try {
    const refundTime = localHourWindow("2026-03-02T14:30:00.000Z");
    const refunds = getReceiptsReport(db, {
      storeIds: [1],
      from: "2026-03-02T08:00:00.000Z",
      to: "2026-03-03T08:00:00.000Z",
      employeeId: 8,
      timeFrom: refundTime.from,
      timeTo: refundTime.to,
      type: "refund",
      page: 1,
      limit: 10
    });
    assert.equal(refunds.total, 1);
    assert.deepEqual(refunds.counts, { all: 1, sales: 0, refunds: 1 });
    assert.equal(refunds.rows[0].employeeName, "Bruno");

    const saleTime = localHourWindow("2026-03-01T10:00:00.000Z");
    const sale = getReceiptsReport(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-02T08:00:00.000Z",
      employeeId: 7,
      timeFrom: saleTime.from,
      timeTo: saleTime.to,
      type: "sale",
      page: 1,
      limit: 10
    });
    assert.deepEqual(sale.rows.map((row) => row.receiptNumber), ["T-001"]);
  } finally {
    db.close();
  }
});

test("receipt report searches customer and item text, and supports unassigned employees", () => {
  const db = createDatabase();
  try {
    const customer = getReceiptsReport(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-03T08:00:00.000Z",
      search: "cliente ejemplo",
      type: "sale",
      page: 1,
      limit: 10
    });
    assert.deepEqual(customer.rows.map((row) => row.receiptNumber), ["T-001"]);

    const item = getReceiptsReport(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-03T08:00:00.000Z",
      search: "Croissant",
      type: "refund",
      page: 1,
      limit: 10
    });
    assert.deepEqual(item.rows.map((row) => row.receiptNumber), ["DEV-1"]);

    const unrelatedReturnedItem = getReceiptsReport(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-03T08:00:00.000Z",
      search: "Baguette",
      type: "refund",
      page: 1,
      limit: 10
    });
    assert.equal(unrelatedReturnedItem.total, 0);

    const returnedModifier = getReceiptsReport(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-03T08:00:00.000Z",
      search: "Leche de avena",
      type: "refund",
      page: 1,
      limit: 10
    });
    assert.deepEqual(returnedModifier.rows.map((row) => row.receiptNumber), ["DEV-1"]);

    const unassigned = getReceiptsReport(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-02T08:00:00.000Z",
      employeeId: null,
      type: "sale",
      page: 1,
      limit: 10
    });
    assert.deepEqual(unassigned.rows.map((row) => row.receiptNumber), ["T-002"]);
  } finally {
    db.close();
  }
});

test("receipt report can omit employee identity and prevent searching that identity", () => {
  const db = createDatabase();
  try {
    const report = getReceiptsReport(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-02T08:00:00.000Z",
      includeEmployeeIdentity: false,
      page: 1,
      limit: 10
    });
    assert.ok(report.rows.every((row) => row.employeeId === null && row.employeeName === "—"));

    const search = getReceiptsReport(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-02T08:00:00.000Z",
      includeEmployeeIdentity: false,
      search: "Alicia",
      page: 1,
      limit: 10
    });
    assert.equal(search.total, 0);
  } finally {
    db.close();
  }
});
