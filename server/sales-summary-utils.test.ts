import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  getDailySalesSummary,
  getSalesByCategoryReport,
  getSalesByDiscountReport,
  getSalesByEmployeeReport,
  getSalesByModifierReport,
  getSalesByPaymentTypeReport,
  getSalesByTaxReport,
  getSalesByItemDaily,
  getSalesByItemReport,
  getTopSalesSummaryProducts
} from "./sales-summary-utils";

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE sales (
      id TEXT PRIMARY KEY, store_id INTEGER, user_id INTEGER, currency TEXT,
      subtotal REAL, discount REAL, tax REAL, total REAL, created_at TEXT, status TEXT
    );
    CREATE TABLE sale_payments (
      id INTEGER PRIMARY KEY, sale_id TEXT, method TEXT, amount REAL
    );
    CREATE TABLE sale_lines (
      id INTEGER PRIMARY KEY, sale_id TEXT, name TEXT, quantity REAL, unit_price REAL,
      unit_cost REAL, cost_currency TEXT, discount REAL, product_id INTEGER
    );
    CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, category_id INTEGER, sku TEXT DEFAULT NULL);
    CREATE TABLE sale_line_variants (sale_line_id INTEGER, sku TEXT);
    CREATE TABLE sale_refunds (
      id INTEGER PRIMARY KEY, sale_id TEXT, amount REAL, tax REAL,
      subtotal REAL NOT NULL DEFAULT 0, discount REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT '2026-03-01T20:00:00.000Z'
    );
    CREATE TABLE sale_refund_payments (
      id INTEGER PRIMARY KEY, refund_id INTEGER, method TEXT, amount REAL
    );
    CREATE TABLE sale_refund_lines (
      id INTEGER PRIMARY KEY, sale_line_id INTEGER, quantity REAL
    );
    CREATE TABLE sale_line_modifiers (
      id INTEGER PRIMARY KEY, sale_line_id INTEGER, option_id INTEGER,
      name TEXT, price_adjustment REAL
    );
    CREATE TABLE sale_discount_usage (
      id INTEGER PRIMARY KEY, sale_id TEXT UNIQUE, discount_id INTEGER,
      discount_name TEXT, discount_type TEXT, configured_value REAL, applied_amount REAL
    );
  `);
  return db;
}

function createTaxReportDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE sales (
      id TEXT PRIMARY KEY, store_id INTEGER, user_id INTEGER, currency TEXT,
      subtotal REAL, discount REAL, tax REAL, taxable_amount REAL, tax_rate REAL,
      total REAL, created_at TEXT, status TEXT
    );
    CREATE TABLE sale_lines (id INTEGER PRIMARY KEY, sale_id TEXT, discount REAL);
  `);
  return db;
}

test("daily sales summary calculates net sales, refunds, costs and margin from snapshots", () => {
  const db = createDatabase();
  try {
    db.exec(`
      INSERT INTO sales VALUES
        ('sale-1',1,7,'MXN',100,0,7.6,102.6,'2026-03-01T19:00:00.000Z','partially_refunded'),
        ('sale-2',1,8,'USD',10,0,0,10,'2026-03-01T20:00:00.000Z','completed'),
        ('sale-3',2,7,'MXN',200,0,15.2,215.2,'2026-03-01T20:00:00.000Z','completed');
      INSERT INTO sale_lines(id,sale_id,name,quantity,unit_price,unit_cost,cost_currency,discount) VALUES
        (1,'sale-1','Galleta',2,50,10,'MXN',5),
        (2,'sale-2','Galleta',1,10,2,'MXN',0),
        (3,'sale-3','Galleta',1,200,20,'MXN',0);
      INSERT INTO sale_refunds(id,sale_id,amount,tax) VALUES (1,'sale-1',25.9,1.9);
      INSERT INTO sale_refund_lines VALUES (1,1,0.5);
    `);

    const rows = getDailySalesSummary(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-02T08:00:00.000Z"
    });

    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0], {
      date: "2026-03-01",
      currency: "MXN",
      tickets: 1,
      grossSales: 100,
      refunds: 24,
      discounts: 5,
      netSales: 71,
      costOfGoods: 15,
      grossProfit: 56,
      margin: 78.87,
      tax: 5.7,
      revenue: 76.7,
      uncostedQuantity: 0
    });
    assert.equal(rows[1].currency, "USD");
    assert.equal(rows[1].costOfGoods, null);
    assert.equal(rows[1].grossProfit, null);
    assert.equal(rows[1].uncostedQuantity, 1);
  } finally {
    db.close();
  }
});

test("daily sales summary can filter by employee and includes only selected stores and dates", () => {
  const db = createDatabase();
  try {
    db.exec(`
      INSERT INTO sales VALUES
        ('sale-1',1,7,'MXN',10,0,0,10,'2026-03-01T19:00:00.000Z','completed'),
        ('sale-2',1,8,'MXN',20,0,0,20,'2026-03-01T20:00:00.000Z','completed'),
        ('sale-3',2,7,'MXN',30,0,0,30,'2026-03-01T20:00:00.000Z','completed'),
        ('sale-4',1,7,'MXN',40,0,0,40,'2026-03-02T20:00:00.000Z','completed');
      INSERT INTO sale_lines(id,sale_id,name,quantity,unit_price,unit_cost,cost_currency,discount) VALUES
        (1,'sale-1','A',1,10,NULL,NULL,0),
        (2,'sale-2','B',1,20,NULL,NULL,0),
        (3,'sale-3','A',1,30,NULL,NULL,0),
        (4,'sale-4','C',1,40,NULL,NULL,0);
    `);

    const rows = getDailySalesSummary(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-02T08:00:00.000Z",
      employeeId: 7
    });

    assert.equal(rows.length, 1);
    assert.equal(rows[0].grossSales, 10);
    assert.equal(rows[0].tickets, 1);
  } finally {
    db.close();
  }
});

test("daily sales summary applies custom local-time bounds", () => {
  const db = createDatabase();
  try {
    db.exec(`
      INSERT INTO sales VALUES
        ('sale-1',1,7,'MXN',10,0,0,10,'2026-03-01T19:00:00.000Z','completed'),
        ('sale-2',1,7,'MXN',20,0,0,20,'2026-03-01T20:00:00.000Z','completed');
      INSERT INTO sale_lines(id,sale_id,name,quantity,unit_price,unit_cost,cost_currency,discount) VALUES
        (1,'sale-1','A',1,10,NULL,NULL,0),
        (2,'sale-2','B',1,20,NULL,NULL,0);
    `);

    const cutoff = new Date("2026-03-01T19:30:00.000Z");
    const timeFrom = `${String(cutoff.getHours()).padStart(2, "0")}:${String(cutoff.getMinutes()).padStart(2, "0")}`;
    const rows = getDailySalesSummary(db, {
      storeIds: [1],
      from: "2026-02-28T00:00:00.000Z",
      to: "2026-03-04T00:00:00.000Z",
      timeFrom,
      timeTo: "23:59"
    });

    assert.equal(rows.reduce((sum, row) => sum + row.grossSales, 0), 20);
  } finally {
    db.close();
  }
});

test("top products summary applies refunds and scopes items to the selected report", () => {
  const db = createDatabase();
  try {
    db.exec(`
      INSERT INTO sales VALUES
        ('sale-1',1,7,'MXN',100,0,7.6,102.6,'2026-03-01T19:00:00.000Z','partially_refunded'),
        ('sale-2',2,7,'MXN',200,0,15.2,215.2,'2026-03-01T20:00:00.000Z','completed');
      INSERT INTO sale_lines(id,sale_id,name,quantity,unit_price,unit_cost,cost_currency,discount) VALUES
        (1,'sale-1','Galleta',2,50,NULL,NULL,5),
        (2,'sale-2','Otro artículo',1,200,NULL,NULL,0);
      INSERT INTO sale_refund_lines VALUES (1,1,0.5);
    `);

    const rows = getTopSalesSummaryProducts(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-02T08:00:00.000Z"
    });

    assert.deepEqual(rows, [{
      name: "Galleta",
      quantity: 1.5,
      revenue: 71.25,
      currency: "MXN"
    }]);
  } finally {
    db.close();
  }
});

test("modifier sales report separates gross sales, refunded quantities and net sales", () => {
  const db = createDatabase();
  try {
    db.exec(`
      INSERT INTO sales VALUES
        ('partial',1,7,'MXN',10,0,0,10,'2026-03-01T19:00:00.000Z','partially_refunded'),
        ('full',1,7,'MXN',4,0,0,4,'2026-03-01T20:00:00.000Z','refunded'),
        ('other-store',2,7,'MXN',99,0,0,99,'2026-03-01T20:00:00.000Z','completed'),
        ('other-employee',1,8,'MXN',8,0,0,8,'2026-03-01T20:00:00.000Z','completed');
      INSERT INTO sale_lines(id,sale_id,name,quantity,unit_price,unit_cost,cost_currency,discount) VALUES
        (1,'partial','Coffee',2,5,NULL,NULL,0),
        (2,'full','Tea',1,4,NULL,NULL,0),
        (3,'other-store','Coffee',1,99,NULL,NULL,0),
        (4,'other-employee','Coffee',2,4,NULL,NULL,0);
      INSERT INTO sale_line_modifiers VALUES
        (1,1,1,'Extra shot',3),
        (2,2,1,'Extra shot',4),
        (3,3,1,'Extra shot',99),
        (4,4,2,'Vanilla',2);
      INSERT INTO sale_refund_lines VALUES (1,1,0.5),(2,2,1);
    `);

    const report = getSalesByModifierReport(db, {
      storeIds: [1],
      from: "2026-03-01T00:00:00.000Z",
      to: "2026-03-02T00:00:00.000Z",
      employeeId: 7,
      page: 1,
      limit: 10,
      sortBy: "netSales",
      sortOrder: "desc"
    });

    assert.deepEqual(report, {
      rows: [{
        modifier: "Extra shot",
        currency: "MXN",
        quantity: 3,
        itemsRefunded: 1.5,
        grossSales: 10,
        refunds: 5.5,
        netSales: 4.5
      }],
      total: 1
    });
  } finally {
    db.close();
  }
});

test("modifier sales report searches and paginates aggregated rows", () => {
  const db = createDatabase();
  try {
    db.exec(`
      INSERT INTO sales VALUES
        ('sale-1',1,7,'MXN',10,0,0,10,'2026-03-01T19:00:00.000Z','completed'),
        ('sale-2',1,7,'MXN',10,0,0,10,'2026-03-01T20:00:00.000Z','completed');
      INSERT INTO sale_lines(id,sale_id,name,quantity,unit_price,unit_cost,cost_currency,discount) VALUES
        (1,'sale-1','Coffee',1,10,NULL,NULL,0),
        (2,'sale-2','Tea',1,10,NULL,NULL,0);
      INSERT INTO sale_line_modifiers VALUES
        (1,1,1,'Extra shot',3),
        (2,2,2,'Vanilla',2);
    `);

    const report = getSalesByModifierReport(db, {
      storeIds: [1],
      from: "2026-03-01T00:00:00.000Z",
      to: "2026-03-02T00:00:00.000Z",
      page: 2,
      limit: 1,
      sortBy: "modifier",
      sortOrder: "asc"
    });

    assert.equal(report.total, 2);
    assert.equal(report.rows.length, 1);
    assert.equal(report.rows[0].modifier, "Vanilla");
    assert.equal(report.rows[0].netSales, 2);

    const filtered = getSalesByModifierReport(db, {
      storeIds: [1],
      from: "2026-03-01T00:00:00.000Z",
      to: "2026-03-02T00:00:00.000Z",
      page: 1,
      limit: 1,
      search: "van"
    });
    assert.equal(filtered.total, 1);
    assert.equal(filtered.rows[0].modifier, "Vanilla");
  } finally {
    db.close();
  }
});

test("discount report separates named, unnamed ticket and line discounts and retains refunded applications", () => {
  const db = createDatabase();
  try {
    db.exec(`
      INSERT INTO sales VALUES
        ('partial',1,7,'MXN',100,15,0,85,'2026-03-01T19:00:00.000Z','partially_refunded'),
        ('refunded',1,7,'MXN',40,4,0,36,'2026-03-01T20:00:00.000Z','refunded'),
        ('usd',1,7,'USD',10,2,0,8,'2026-03-01T21:00:00.000Z','completed'),
        ('other-store',2,7,'MXN',100,100,0,0,'2026-03-01T20:00:00.000Z','completed'),
        ('other-employee',1,8,'MXN',20,20,0,0,'2026-03-01T20:00:00.000Z','completed');
      INSERT INTO sale_lines(id,sale_id,name,quantity,unit_price,unit_cost,cost_currency,discount) VALUES
        (1,'partial','Coffee',1,100,NULL,NULL,5),
        (2,'refunded','Tea',1,40,NULL,NULL,3),
        (3,'other-store','Cake',1,100,NULL,NULL,0),
        (4,'other-employee','Tart',1,20,NULL,NULL,0);
      INSERT INTO sale_discount_usage VALUES (1,'partial',1,'Del 20','percentage',20,10);
    `);

    const report = getSalesByDiscountReport(db, {
      storeIds: [1],
      from: "2026-03-01T00:00:00.000Z",
      to: "2026-03-02T00:00:00.000Z",
      employeeId: 7,
      page: 1,
      limit: 10,
      sortBy: "amount",
      sortOrder: "desc"
    });

    assert.deepEqual(report, {
      rows: [
        { discount: "Del 20", currency: "MXN", applications: 1, amount: 10 },
        { discount: "Descuento de ticket sin nombre", currency: "MXN", applications: 2, amount: 9 },
        { discount: "Descuento de artículo sin nombre", currency: "MXN", applications: 2, amount: 8 },
        { discount: "Descuento de ticket sin nombre", currency: "USD", applications: 1, amount: 2 }
      ],
      totals: [
        { currency: "MXN", applications: 5, amount: 27 },
        { currency: "USD", applications: 1, amount: 2 }
      ],
      total: 4
    });
  } finally {
    db.close();
  }
});

test("discount report searches and paginates grouped discount rows", () => {
  const db = createDatabase();
  try {
    db.exec(`
      INSERT INTO sales VALUES
        ('sale-1',1,7,'MXN',10,5,0,5,'2026-03-01T19:00:00.000Z','completed'),
        ('sale-2',1,7,'MXN',20,8,0,12,'2026-03-01T20:00:00.000Z','completed');
      INSERT INTO sale_discount_usage VALUES
        (1,'sale-1',1,'Ahorro A','amount',5,5),
        (2,'sale-2',2,'Ahorro B','amount',8,8);
    `);

    const report = getSalesByDiscountReport(db, {
      storeIds: [1],
      from: "2026-03-01T00:00:00.000Z",
      to: "2026-03-02T00:00:00.000Z",
      page: 2,
      limit: 1,
      sortBy: "discount",
      sortOrder: "asc"
    });
    assert.equal(report.total, 2);
    assert.deepEqual(report.rows, [{
      discount: "Ahorro B",
      currency: "MXN",
      applications: 1,
      amount: 8
    }]);

    const filtered = getSalesByDiscountReport(db, {
      storeIds: [1],
      from: "2026-03-01T00:00:00.000Z",
      to: "2026-03-02T00:00:00.000Z",
      page: 1,
      limit: 10,
      search: "ahorro a"
    });
    assert.equal(filtered.total, 1);
    assert.deepEqual(filtered.totals, [{ currency: "MXN", applications: 1, amount: 5 }]);
    assert.equal(filtered.rows[0].discount, "Ahorro A");
  } finally {
    db.close();
  }
});

test("tax report separates taxable, non-taxable and legacy unknown-rate sales by currency", () => {
  const db = createTaxReportDatabase();
  try {
    db.exec(`
      INSERT INTO sales VALUES
        ('taxed-partial',1,7,'MXN',100,5,14.4,90,0.16,104.4,'2026-03-01T19:00:00.000Z','partially_refunded'),
        ('tax-free',1,7,'MXN',50,0,0,50,0,50,'2026-03-01T20:00:00.000Z','completed'),
        ('legacy-taxed',1,7,'USD',20,0,2,NULL,NULL,22,'2026-03-01T21:00:00.000Z','completed'),
        ('fully-refunded',1,7,'MXN',200,0,32,200,0.16,232,'2026-03-01T22:00:00.000Z','refunded'),
        ('other-store',2,7,'MXN',30,0,4.8,30,0.16,34.8,'2026-03-01T19:00:00.000Z','completed'),
        ('other-employee',1,8,'MXN',40,0,6.4,40,0.16,46.4,'2026-03-01T19:00:00.000Z','completed');
      INSERT INTO sale_lines VALUES (1,'taxed-partial',5);
    `);

    const report = getSalesByTaxReport(db, {
      storeIds: [1],
      from: "2026-03-01T00:00:00.000Z",
      to: "2026-03-02T00:00:00.000Z",
      employeeId: 7,
      page: 1,
      limit: 10,
      sortBy: "taxName",
      sortOrder: "asc"
    });

    assert.deepEqual(report, {
      rows: [
        { taxName: "Impuesto global", taxRate: 16, currency: "MXN", taxableSales: 90, taxAmount: 14.4 },
        { taxName: "Tasa histórica no registrada", taxRate: null, currency: "USD", taxableSales: null, taxAmount: 2 }
      ],
      totals: [
        { currency: "MXN", taxableSales: 90, nonTaxableSales: 50, totalNetSales: 140, unclassifiedSales: 0, taxAmount: 14.4 },
        { currency: "USD", taxableSales: 0, nonTaxableSales: 0, totalNetSales: 20, unclassifiedSales: 20, taxAmount: 2 }
      ],
      total: 2
    });
  } finally {
    db.close();
  }
});

test("tax report searches and paginates by historical tax rate without changing summary totals", () => {
  const db = createTaxReportDatabase();
  try {
    db.exec(`
      INSERT INTO sales VALUES
        ('rate-8',1,7,'MXN',100,0,8,100,0.08,108,'2026-03-01T19:00:00.000Z','completed'),
        ('rate-16',1,7,'MXN',200,0,32,200,0.16,232,'2026-03-01T20:00:00.000Z','completed');
    `);

    const page = getSalesByTaxReport(db, {
      storeIds: [1],
      from: "2026-03-01T00:00:00.000Z",
      to: "2026-03-02T00:00:00.000Z",
      page: 2,
      limit: 1,
      sortBy: "taxRate",
      sortOrder: "asc"
    });
    assert.equal(page.total, 2);
    assert.equal(page.rows[0].taxRate, 16);

    const searched = getSalesByTaxReport(db, {
      storeIds: [1],
      from: "2026-03-01T00:00:00.000Z",
      to: "2026-03-02T00:00:00.000Z",
      page: 1,
      limit: 10,
      search: "16"
    });
    assert.equal(searched.total, 1);
    assert.equal(searched.rows[0].taxRate, 16);
    assert.equal(searched.totals[0].taxableSales, 300);
  } finally {
    db.close();
  }
});

test("employee sales report excludes tax, applies refunds and discounts, and paginates", () => {
  const db = createDatabase();
  try {
    db.exec(`
      INSERT INTO users VALUES (7,'Ana'),(8,'Luis');
      INSERT INTO sales VALUES
        ('partial',1,7,'MXN',110,10,7.6,107.6,'2026-03-01T19:00:00.000Z','partially_refunded'),
        ('full',1,7,'MXN',50,0,4,54,'2026-03-01T20:00:00.000Z','refunded'),
        ('unassigned',1,NULL,'MXN',60,5,4.18,59.18,'2026-03-01T21:00:00.000Z','completed'),
        ('other-store',2,8,'USD',900,0,0,900,'2026-03-01T21:00:00.000Z','completed');
      INSERT INTO sale_refunds(id,sale_id,amount,tax,subtotal,discount) VALUES
        (1,'partial',21.6,1.6,22,2),
        (2,'full',54,4,50,0);
    `);

    const query = {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-02T08:00:00.000Z",
      page: 1,
      limit: 10,
      sortBy: "employee" as const,
      sortOrder: "asc" as const
    };
    const report = getSalesByEmployeeReport(db, query);
    assert.equal(report.total, 2);
    assert.deepEqual(report.rows, [
      {
        employeeId: 7,
        employee: "Ana",
        currency: "MXN",
        grossSales: 160,
        refunds: 70,
        discounts: 10,
        netSales: 80,
        receipts: 2,
        averageSale: 40,
        tips: null,
        customersRegistered: null
      },
      {
        employeeId: null,
        employee: "Sin seguimiento",
        currency: "MXN",
        grossSales: 60,
        refunds: 0,
        discounts: 5,
        netSales: 55,
        receipts: 1,
        averageSale: 55,
        tips: null,
        customersRegistered: null
      }
    ]);

    const secondPage = getSalesByEmployeeReport(db, { ...query, page: 2, limit: 1 });
    assert.equal(secondPage.total, 2);
    assert.equal(secondPage.rows[0].employee, "Sin seguimiento");
    const filtered = getSalesByEmployeeReport(db, { ...query, employeeId: null, search: "seguimiento" });
    assert.equal(filtered.total, 1);
    assert.equal(filtered.rows[0].netSales, 55);
  } finally {
    db.close();
  }
});

test("payment type report separates currencies and estimates split-tender refunds proportionally", () => {
  const db = createDatabase();
  try {
    db.exec(`
      ALTER TABLE sales ADD COLUMN payment_method TEXT;
      INSERT INTO sales(id,store_id,user_id,currency,subtotal,discount,tax,total,created_at,status,payment_method) VALUES
        ('split',1,7,'MXN',100,0,0,100,'2026-03-01T19:00:00.000Z','partially_refunded','Cash'),
        ('penny',1,7,'MXN',0.02,0,0,0.02,'2026-03-01T19:10:00.000Z','partially_refunded','Cash'),
        ('legacy',1,7,'MXN',40,0,0,40,'2026-03-01T20:00:00.000Z','completed','Cash'),
        ('full',1,8,'USD',25,0,0,25,'2026-03-01T21:00:00.000Z','refunded','Other'),
        ('other-store',2,7,'MXN',90,0,0,90,'2026-03-01T20:30:00.000Z','completed','Card'),
        ('other-date',1,7,'MXN',80,0,0,80,'2026-03-02T20:00:00.000Z','completed','Cash');
      INSERT INTO sale_payments VALUES
        (1,'split','Cash',60),
        (2,'split','Card',40),
        (3,'full','Other',25),
        (4,'penny','Cash',0.01),
        (5,'penny','Card',0.01);
      INSERT INTO sale_refunds(id,sale_id,amount,tax) VALUES
        (1,'split',30,0),
        (2,'full',25,0),
        (3,'penny',0.01,0);
    `);

    const query = {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-02T08:00:00.000Z"
    };
    const report = getSalesByPaymentTypeReport(db, query);
    assert.deepEqual(report.rows, [
      {
        paymentType: "Card",
        currency: "MXN",
        paymentTransactions: 2,
        paymentsAmount: 40.01,
        refundTransactions: 2,
        refundsAmount: 12.01,
        netAmount: 28
      },
      {
        paymentType: "Cash",
        currency: "MXN",
        paymentTransactions: 3,
        paymentsAmount: 100.01,
        refundTransactions: 1,
        refundsAmount: 18,
        netAmount: 82.01
      },
      {
        paymentType: "Other",
        currency: "USD",
        paymentTransactions: 1,
        paymentsAmount: 25,
        refundTransactions: 1,
        refundsAmount: 25,
        netAmount: 0
      }
    ]);
    assert.deepEqual(report.totals, [
      {
        currency: "MXN",
        paymentTransactions: 5,
        paymentsAmount: 140.02,
        refundTransactions: 2,
        refundsAmount: 30.01,
        netAmount: 110.01
      },
      {
        currency: "USD",
        paymentTransactions: 1,
        paymentsAmount: 25,
        refundTransactions: 1,
        refundsAmount: 25,
        netAmount: 0
      }
    ]);

    const filtered = getSalesByPaymentTypeReport(db, { ...query, employeeId: 7, search: "card" });
    assert.equal(filtered.rows.length, 1);
    assert.equal(filtered.rows[0].paymentType, "Card");
    assert.equal(filtered.totals[0].refundTransactions, 2);
    assert.equal(filtered.totals[0].refundsAmount, 12.01);

    const cutoff = new Date("2026-03-01T19:30:00.000Z");
    const timeFrom = `${String(cutoff.getHours()).padStart(2, "0")}:${String(cutoff.getMinutes()).padStart(2, "0")}`;
    const latePeriod = getSalesByPaymentTypeReport(db, { ...query, timeFrom, timeTo: "23:59" });
    assert.deepEqual(latePeriod.rows.map((row) => row.paymentType), ["Card", "Cash", "Other"]);
    assert.equal(latePeriod.rows.find((row) => row.paymentType === "Card")?.paymentTransactions, 0);
    assert.equal(latePeriod.rows.find((row) => row.paymentType === "Cash")?.paymentTransactions, 1);
  } finally {
    db.close();
  }
});

test("payment type report uses recorded refund methods, including refunds to an uncharged method", () => {
  const db = createDatabase();
  try {
    db.exec(`
      ALTER TABLE sales ADD COLUMN payment_method TEXT;
      INSERT INTO sales(id,store_id,user_id,currency,subtotal,discount,tax,total,created_at,status,payment_method) VALUES
        ('sale',1,7,'MXN',20,0,0,20,'2026-02-28T19:00:00.000Z','partially_refunded','Card');
      INSERT INTO sale_payments VALUES (1,'sale','Card',20);
      INSERT INTO sale_refunds(id,sale_id,amount,tax) VALUES (1,'sale',10,0);
      INSERT INTO sale_refund_payments VALUES (1,1,'Cash',10);
    `);

    const report = getSalesByPaymentTypeReport(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-02T08:00:00.000Z"
    });
    assert.deepEqual(report.rows, [
      {
        paymentType: "Cash",
        currency: "MXN",
        paymentTransactions: 0,
        paymentsAmount: 0,
        refundTransactions: 1,
        refundsAmount: 10,
        netAmount: -10
      }
    ]);
    assert.deepEqual(report.totals, [{
      currency: "MXN",
      paymentTransactions: 0,
      paymentsAmount: 0,
      refundTransactions: 1,
      refundsAmount: 10,
      netAmount: -10
    }]);
  } finally {
    db.close();
  }
});

test("item sales report applies refunds and discounts, keeps unknown costs explicit, and paginates", () => {
  const db = createDatabase();
  try {
    db.exec(`
      INSERT INTO categories VALUES (1,'Panadería'),(2,'Repostería');
      INSERT INTO products(id,name,category_id,sku) VALUES
        (101,'Croissant',1,'CRO-101'),(102,'Muffin',2,'MUF-102');
      INSERT INTO sales VALUES
        ('sale-1',1,7,'MXN',110,10,0,100,'2026-03-01T19:00:00.000Z','partially_refunded'),
        ('sale-2',2,7,'MXN',500,0,0,500,'2026-03-01T19:00:00.000Z','completed');
      INSERT INTO sale_lines(id,sale_id,name,quantity,unit_price,unit_cost,cost_currency,discount,product_id) VALUES
        (1,'sale-1','Croissant',2,50,10,'MXN',5,101),
        (2,'sale-1','Muffin',1,10,NULL,NULL,0,102),
        (3,'sale-2','Otro artículo',1,500,50,'MXN',0,NULL);
      INSERT INTO sale_refund_lines VALUES (1,1,0.5);
      INSERT INTO sale_line_variants VALUES (1,'CRO-VAR');
    `);

    const report = getSalesByItemReport(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-02T08:00:00.000Z",
      employeeId: 7,
      page: 1,
      limit: 1,
      grouping: "day"
    });

    assert.equal(report.total, 2);
    assert.equal(report.rows.length, 1);
    assert.deepEqual(report.rows[0], {
      productId: 101,
      reference: "CRO-VAR",
      name: "Croissant",
      category: "Panadería",
      currency: "MXN",
      quantity: 1.5,
      itemsRefunded: 0.5,
      grossSales: 100,
      refunds: 21.49,
      discounts: 14.05,
      netSales: 64.46,
      costOfGoods: 15,
      grossProfit: 49.46,
      margin: 76.73,
      tax: 0
    });
    assert.deepEqual(report.topProducts[0], {
      name: "Croissant",
      currency: "MXN",
      quantity: 1.5,
      netSales: 64.46
    });
    assert.deepEqual(getSalesByItemDaily(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-02T08:00:00.000Z",
      employeeId: 7,
      grouping: "day"
    }), [{
      date: "2026-03-01",
      currency: "MXN",
      quantity: 2.5,
      itemsRefunded: 0.5,
      grossSales: 110,
      refunds: 21.49,
      discounts: 15,
      netSales: 73.51,
      costOfGoods: null,
      grossProfit: null,
      margin: null,
      tax: 0,
      uncostedQuantity: 1
    }]);

    const categoryReport = getSalesByCategoryReport(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-02T08:00:00.000Z",
      employeeId: 7,
      page: 1,
      limit: 10,
      sortBy: "category",
      sortOrder: "asc"
    });
    assert.equal(categoryReport.total, 2);
    assert.deepEqual(categoryReport.rows, [
      {
        category: "Panadería",
        currency: "MXN",
        quantity: 1.5,
        itemsRefunded: 0.5,
        grossSales: 100,
        refunds: 21.49,
        discounts: 14.05,
        netSales: 64.46,
        costOfGoods: 15,
        grossProfit: 49.46,
        margin: 76.73,
        tax: 0
      },
      {
        category: "Repostería",
        currency: "MXN",
        quantity: 1,
        itemsRefunded: 0,
        grossSales: 10,
        refunds: 0,
        discounts: 0.95,
        netSales: 9.05,
        costOfGoods: null,
        grossProfit: null,
        margin: null,
        tax: 0
      }
    ]);
    const secondCategoryPage = getSalesByCategoryReport(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-02T08:00:00.000Z",
      employeeId: 7,
      page: 2,
      limit: 1,
      sortBy: "category",
      sortOrder: "asc"
    });
    assert.equal(secondCategoryPage.total, 2);
    assert.equal(secondCategoryPage.rows[0].category, "Repostería");

    const muffin = getSalesByItemReport(db, {
      storeIds: [1],
      from: "2026-03-01T08:00:00.000Z",
      to: "2026-03-02T08:00:00.000Z",
      employeeId: 7,
      page: 1,
      limit: 10,
      grouping: "day",
      search: "Muffin"
    });
    assert.equal(muffin.total, 1);
    assert.equal(muffin.rows[0].costOfGoods, null);
    assert.equal(muffin.rows[0].grossProfit, null);
    assert.equal(muffin.rows[0].category, "Repostería");
  } finally {
    db.close();
  }
});

test("item sales report groups by quarter and allocates refund amounts and tax per item", () => {
  const db = createDatabase();
  try {
    db.exec(`
      INSERT INTO sales VALUES
        ('sale-1',1,7,'MXN',100,10,6.84,96.84,'2026-03-15T12:00:00.000Z','partially_refunded');
      INSERT INTO sale_lines(id,sale_id,name,quantity,unit_price,unit_cost,cost_currency,discount) VALUES
        (1,'sale-1','Café',2,50,10,'MXN',0);
      INSERT INTO sale_refund_lines VALUES (1,1,1);
    `);

    const report = getSalesByItemReport(db, {
      storeIds: [1],
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-04-01T00:00:00.000Z",
      page: 1,
      limit: 10,
      grouping: "quarter"
    });
    assert.deepEqual(report.rows[0], {
      productId: null,
      reference: "",
      name: "Café",
      category: "Sin categoría",
      currency: "MXN",
      quantity: 1,
      itemsRefunded: 1,
      grossSales: 100,
      refunds: 45,
      discounts: 10,
      netSales: 45,
      costOfGoods: 10,
      grossProfit: 35,
      margin: 77.78,
      tax: 3.42
    });

    const quarterRows = getSalesByItemDaily(db, {
      storeIds: [1],
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-04-01T00:00:00.000Z",
      grouping: "quarter"
    });
    assert.equal(quarterRows.length, 1);
    assert.equal(quarterRows[0].date, "2026-01-01");
    const monthRows = getSalesByItemDaily(db, {
      storeIds: [1],
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-04-01T00:00:00.000Z",
      grouping: "month"
    });
    assert.equal(monthRows.length, 1);
    assert.equal(monthRows[0].date, "2026-03-01");
    const hourlyRows = getSalesByItemDaily(db, {
      storeIds: [1],
      from: "2026-03-15T00:00:00.000Z",
      to: "2026-03-16T00:00:00.000Z",
      grouping: "hour"
    });
    assert.equal(hourlyRows.length, 1);
    assert.match(hourlyRows[0].date, /^2026-03-15 \d{2}:00$/);
  } finally {
    db.close();
  }
});
