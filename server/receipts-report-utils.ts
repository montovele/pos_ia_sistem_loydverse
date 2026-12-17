import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
import type { CurrencyCode } from "./validation";

export type ReceiptEventType = "sale" | "refund";

export interface ReceiptsReportQuery {
  storeIds: number[];
  from: string;
  to: string;
  employeeId?: number | null;
  timeFrom?: string;
  timeTo?: string;
  search?: string;
  type?: ReceiptEventType | "all";
  includeEmployeeIdentity?: boolean;
  page: number;
  limit: number;
}

export interface ReceiptReportLine {
  name: string;
  quantity: number;
  unitPrice: number;
  refundedQuantity: number;
  variant: string | null;
  modifiers: string[];
}

export interface ReceiptReportPayment {
  method: string;
  amount: number;
}

export interface ReceiptReportRow {
  id: string;
  saleId: string;
  refundId: number | null;
  receiptNumber: string;
  originalReceiptNumber: string | null;
  type: ReceiptEventType;
  createdAt: string;
  storeId: number;
  storeName: string;
  employeeId: number | null;
  employeeName: string;
  customerName: string;
  currency: CurrencyCode;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  orderType: string;
  status: string;
  paymentMethod: string;
  lines: ReceiptReportLine[];
  payments: ReceiptReportPayment[];
}

export interface ReceiptsReport {
  rows: ReceiptReportRow[];
  total: number;
  counts: { all: number; sales: number; refunds: number };
  page: number;
  limit: number;
}

function numberColumn(value: SQLOutputValue) {
  return typeof value === "number" ? value : Number(value ?? 0);
}

function stringColumn(value: SQLOutputValue) {
  return value === null ? "" : String(value);
}

function currencyColumn(value: SQLOutputValue): CurrencyCode {
  return value === "USD" ? "USD" : "MXN";
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}

const receiptEventsCte = `
  WITH receipt_events AS (
    SELECT
      'sale:' || s.id AS id,
      s.id AS sale_id,
      NULL AS refund_id,
      s.receipt_number AS receipt_number,
      NULL AS original_receipt_number,
      'sale' AS type,
      s.created_at AS created_at,
      s.store_id AS store_id,
      COALESCE(store.name,'Sucursal no disponible') AS store_name,
      s.user_id AS employee_id,
      COALESCE(employee.name,'Sin empleado registrado') AS employee_name,
      COALESCE(NULLIF(s.customer_name,''),customer.name,'—') AS customer_name,
      COALESCE(s.currency,'MXN') AS currency,
      s.subtotal AS subtotal,
      s.discount AS discount,
      s.tax AS tax,
      s.total AS total,
      COALESCE(s.order_type,'') AS order_type,
      s.status AS status,
      COALESCE(
        (SELECT group_concat(DISTINCT payment.method) FROM sale_payments payment WHERE payment.sale_id=s.id),
        s.payment_method,
        'No registrado'
      ) AS payment_method
    FROM sales s
    LEFT JOIN stores store ON store.id=s.store_id
    LEFT JOIN users employee ON employee.id=s.user_id
    LEFT JOIN customers customer ON customer.id=s.customer_id

    UNION ALL

    SELECT
      'refund:' || refund.id AS id,
      s.id AS sale_id,
      refund.id AS refund_id,
      'DEV-' || refund.id AS receipt_number,
      s.receipt_number AS original_receipt_number,
      'refund' AS type,
      refund.created_at AS created_at,
      s.store_id AS store_id,
      COALESCE(store.name,'Sucursal no disponible') AS store_name,
      refund.user_id AS employee_id,
      COALESCE(refund_employee.name,'Sin empleado registrado') AS employee_name,
      COALESCE(NULLIF(s.customer_name,''),customer.name,'—') AS customer_name,
      COALESCE(s.currency,'MXN') AS currency,
      refund.subtotal AS subtotal,
      refund.discount AS discount,
      refund.tax AS tax,
      refund.amount AS total,
      COALESCE(s.order_type,'') AS order_type,
      'refunded' AS status,
      COALESCE(
        (SELECT group_concat(payment.method) FROM sale_refund_payments payment WHERE payment.refund_id=refund.id),
        'Método no registrado'
      ) AS payment_method
    FROM sale_refunds refund
    JOIN sales s ON s.id=refund.sale_id
    LEFT JOIN stores store ON store.id=s.store_id
    LEFT JOIN users refund_employee ON refund_employee.id=refund.user_id
    LEFT JOIN customers customer ON customer.id=s.customer_id
  )
`;

export function getReceiptsReport(db: DatabaseSync, query: ReceiptsReportQuery): ReceiptsReport {
  if (!query.storeIds.length) {
    return { rows: [], total: 0, counts: { all: 0, sales: 0, refunds: 0 }, page: query.page, limit: query.limit };
  }
  if (!Number.isSafeInteger(query.page) || query.page < 1 ||
    !Number.isSafeInteger(query.limit) || query.limit < 1) {
    throw new RangeError("Receipt report pagination must use positive integers.");
  }

  const clauses = [`event.store_id IN (${query.storeIds.map(() => "?").join(",")})`,
    "event.created_at>=?", "event.created_at<?"];
  const parameters: Array<string | number> = [...query.storeIds, query.from, query.to];
  if (query.employeeId === null) {
    clauses.push("event.employee_id IS NULL");
  } else if (query.employeeId !== undefined) {
    clauses.push("event.employee_id=?");
    parameters.push(query.employeeId);
  }
  if (query.timeFrom && query.timeTo) {
    clauses.push("time(event.created_at,'localtime')>=? AND time(event.created_at,'localtime')<?");
    parameters.push(query.timeFrom, query.timeTo);
  }
  const search = query.search?.trim();
  if (search) {
    const pattern = `%${escapeLike(search.toLocaleLowerCase())}%`;
    const searchClauses = [
      "lower(event.receipt_number) LIKE ? ESCAPE '\\'",
      "lower(COALESCE(event.original_receipt_number,'')) LIKE ? ESCAPE '\\'",
      "lower(event.store_name) LIKE ? ESCAPE '\\'",
      "lower(event.customer_name) LIKE ? ESCAPE '\\'",
      "lower(event.payment_method) LIKE ? ESCAPE '\\'"
    ];
    if (query.includeEmployeeIdentity !== false) {
      searchClauses.splice(3, 0, "lower(event.employee_name) LIKE ? ESCAPE '\\'");
    }
    clauses.push(`(
      ${searchClauses.join("\n      OR ")}
      OR (
        event.type='sale' AND EXISTS (
          SELECT 1 FROM sale_lines line
          WHERE line.sale_id=event.sale_id AND (
            lower(line.name) LIKE ? ESCAPE '\\'
            OR EXISTS (
              SELECT 1 FROM sale_line_variants variant
              WHERE variant.sale_line_id=line.id AND lower(variant.name) LIKE ? ESCAPE '\\'
            )
            OR EXISTS (
              SELECT 1 FROM sale_line_modifiers modifier
              WHERE modifier.sale_line_id=line.id AND lower(modifier.name) LIKE ? ESCAPE '\\'
            )
          )
        )
      )
      OR (
        event.type='refund' AND EXISTS (
          SELECT 1
          FROM sale_refund_lines refund_line
          JOIN sale_lines line ON line.id=refund_line.sale_line_id
          WHERE refund_line.refund_id=event.refund_id AND (
            lower(line.name) LIKE ? ESCAPE '\\'
            OR EXISTS (
              SELECT 1 FROM sale_line_variants variant
              WHERE variant.sale_line_id=line.id AND lower(variant.name) LIKE ? ESCAPE '\\'
            )
            OR EXISTS (
              SELECT 1 FROM sale_line_modifiers modifier
              WHERE modifier.sale_line_id=line.id AND lower(modifier.name) LIKE ? ESCAPE '\\'
            )
          )
        )
      )
    )`);
    parameters.push(...searchClauses.map(() => pattern), pattern, pattern, pattern, pattern, pattern, pattern);
  }
  const where = clauses.join(" AND ");
  const typeClauses = [...clauses];
  const typeParameters = [...parameters];
  if (query.type && query.type !== "all") {
    typeClauses.push("event.type=?");
    typeParameters.push(query.type);
  }
  const typeWhere = typeClauses.join(" AND ");
  const totalResult = db.prepare(`
    ${receiptEventsCte}
    SELECT COUNT(*) AS total FROM receipt_events event WHERE ${typeWhere}
  `).get(...typeParameters) as { total: number };
  const total = numberColumn(totalResult.total);
  const countRows = db.prepare(`
    ${receiptEventsCte}
    SELECT event.type,COUNT(*) AS total
    FROM receipt_events event WHERE ${where}
    GROUP BY event.type
  `).all(...parameters) as Array<{ type: string; total: number }>;
  const counts = { all: 0, sales: 0, refunds: 0 };
  for (const count of countRows) {
    counts.all += numberColumn(count.total);
    if (count.type === "sale") counts.sales = numberColumn(count.total);
    if (count.type === "refund") counts.refunds = numberColumn(count.total);
  }
  const eventRows = db.prepare(`
    ${receiptEventsCte}
    SELECT event.*
    FROM receipt_events event
    WHERE ${typeWhere}
    ORDER BY event.created_at DESC,event.id DESC
    LIMIT ? OFFSET ?
  `).all(...typeParameters, query.limit, (query.page - 1) * query.limit) as Array<Record<string, SQLOutputValue>>;

  const rows: ReceiptReportRow[] = eventRows.map((row) => ({
    id: stringColumn(row.id),
    saleId: stringColumn(row.sale_id),
    refundId: row.refund_id === null ? null : numberColumn(row.refund_id),
    receiptNumber: stringColumn(row.receipt_number),
    originalReceiptNumber: row.original_receipt_number === null
      ? null
      : stringColumn(row.original_receipt_number),
    type: row.type === "refund" ? "refund" : "sale",
    createdAt: stringColumn(row.created_at),
    storeId: numberColumn(row.store_id),
    storeName: stringColumn(row.store_name),
    employeeId: query.includeEmployeeIdentity === false || row.employee_id === null
      ? null
      : numberColumn(row.employee_id),
    employeeName: query.includeEmployeeIdentity === false ? "—" : stringColumn(row.employee_name),
    customerName: stringColumn(row.customer_name),
    currency: currencyColumn(row.currency),
    subtotal: numberColumn(row.subtotal),
    discount: numberColumn(row.discount),
    tax: numberColumn(row.tax),
    total: Math.round(numberColumn(row.total) * 100) / 100,
    orderType: stringColumn(row.order_type),
    status: stringColumn(row.status),
    paymentMethod: stringColumn(row.payment_method),
    lines: [],
    payments: []
  }));
  if (!rows.length) return { rows, total, counts, page: query.page, limit: query.limit };

  const saleIds = [...new Set(rows.map((row) => row.saleId))];
  const salePlaceholders = saleIds.map(() => "?").join(",");
  const saleLines = db.prepare(`
    SELECT line.id,line.sale_id,line.name,line.quantity,line.unit_price,
           COALESCE((
             SELECT SUM(refund_line.quantity) FROM sale_refund_lines refund_line
             WHERE refund_line.sale_line_id=line.id
           ),0) AS refunded_quantity
    FROM sale_lines line WHERE line.sale_id IN (${salePlaceholders})
    ORDER BY line.id
  `).all(...saleIds) as Array<Record<string, SQLOutputValue>>;
  const lineIds = saleLines.map((line) => numberColumn(line.id));
  const lineVariants = new Map<number, string>();
  const lineModifiers = new Map<number, string[]>();
  if (lineIds.length) {
    const linePlaceholders = lineIds.map(() => "?").join(",");
    const variants = db.prepare(`
      SELECT sale_line_id,name FROM sale_line_variants
      WHERE sale_line_id IN (${linePlaceholders})
    `).all(...lineIds) as Array<{ sale_line_id: number; name: string }>;
    for (const variant of variants) lineVariants.set(variant.sale_line_id, variant.name);
    const modifiers = db.prepare(`
      SELECT sale_line_id,name FROM sale_line_modifiers
      WHERE sale_line_id IN (${linePlaceholders}) ORDER BY id
    `).all(...lineIds) as Array<{ sale_line_id: number; name: string }>;
    for (const modifier of modifiers) {
      const current = lineModifiers.get(modifier.sale_line_id) || [];
      current.push(modifier.name);
      lineModifiers.set(modifier.sale_line_id, current);
    }
  }
  const saleLinesBySale = new Map<string, ReceiptReportLine[]>();
  for (const line of saleLines) {
    const lineId = numberColumn(line.id);
    const saleId = stringColumn(line.sale_id);
    const saleLine: ReceiptReportLine = {
      name: stringColumn(line.name),
      quantity: numberColumn(line.quantity),
      unitPrice: numberColumn(line.unit_price),
      refundedQuantity: numberColumn(line.refunded_quantity),
      variant: lineVariants.get(lineId) || null,
      modifiers: lineModifiers.get(lineId) || []
    };
    const current = saleLinesBySale.get(saleId) || [];
    current.push(saleLine);
    saleLinesBySale.set(saleId, current);
  }
  const paymentRows = db.prepare(`
    SELECT sale_id AS event_id,method,amount FROM sale_payments
    WHERE sale_id IN (${salePlaceholders}) ORDER BY id
  `).all(...saleIds) as Array<Record<string, SQLOutputValue>>;
  const paymentsBySale = new Map<string, ReceiptReportPayment[]>();
  for (const payment of paymentRows) {
    const saleId = stringColumn(payment.event_id);
    const current = paymentsBySale.get(saleId) || [];
    current.push({ method: stringColumn(payment.method), amount: numberColumn(payment.amount) });
    paymentsBySale.set(saleId, current);
  }

  const refundIds = rows.flatMap((row) => row.refundId === null ? [] : [row.refundId]);
  const refundLinesById = new Map<number, ReceiptReportLine[]>();
  const paymentsByRefund = new Map<number, ReceiptReportPayment[]>();
  if (refundIds.length) {
    const refundPlaceholders = refundIds.map(() => "?").join(",");
    const refundLines = db.prepare(`
      SELECT refund_line.refund_id,refund_line.sale_line_id,source.name,
             refund_line.quantity,refund_line.unit_price
      FROM sale_refund_lines refund_line
      JOIN sale_lines source ON source.id=refund_line.sale_line_id
      WHERE refund_line.refund_id IN (${refundPlaceholders})
      ORDER BY refund_line.id
    `).all(...refundIds) as Array<Record<string, SQLOutputValue>>;
    for (const line of refundLines) {
      const refundId = numberColumn(line.refund_id);
      const saleLineId = numberColumn(line.sale_line_id);
      const current = refundLinesById.get(refundId) || [];
      current.push({
        name: stringColumn(line.name),
        quantity: numberColumn(line.quantity),
        unitPrice: numberColumn(line.unit_price),
        refundedQuantity: 0,
        variant: lineVariants.get(saleLineId) || null,
        modifiers: lineModifiers.get(saleLineId) || []
      });
      refundLinesById.set(refundId, current);
    }
    const refundPayments = db.prepare(`
      SELECT refund_id AS event_id,method,amount FROM sale_refund_payments
      WHERE refund_id IN (${refundPlaceholders}) ORDER BY id
    `).all(...refundIds) as Array<Record<string, SQLOutputValue>>;
    for (const payment of refundPayments) {
      const refundId = numberColumn(payment.event_id);
      const current = paymentsByRefund.get(refundId) || [];
      current.push({ method: stringColumn(payment.method), amount: numberColumn(payment.amount) });
      paymentsByRefund.set(refundId, current);
    }
  }

  for (const row of rows) {
    row.lines = row.refundId === null
      ? saleLinesBySale.get(row.saleId) || []
      : refundLinesById.get(row.refundId) || [];
    row.payments = row.refundId === null
      ? paymentsBySale.get(row.saleId) || []
      : paymentsByRefund.get(row.refundId) || [];
  }
  return { rows, total, counts, page: query.page, limit: query.limit };
}
