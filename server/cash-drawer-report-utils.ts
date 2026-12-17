import { DatabaseSync, type SQLOutputValue } from "node:sqlite";

export type CashDrawerCurrency = "MXN" | "USD";

export interface CashDrawerReportQuery {
  storeIds: number[];
  from: string;
  to: string;
  page: number;
  limit: number;
  employeeId?: number | null;
  search?: string;
  includeEmployeeIdentity?: boolean;
}

export interface CashDrawerPaymentTotal {
  method: string;
  amount: number;
}

export interface CashDrawerMovement {
  id: number;
  type: "cash_in" | "cash_out";
  amount: number;
  reason: string;
  createdAt: string;
  employeeName: string;
}

export interface CashDrawerRow {
  shiftId: number;
  storeId: number;
  storeName: string;
  employeeId: number | null;
  employeeName: string;
  currency: CashDrawerCurrency;
  status: "open" | "closed";
  openedAt: string;
  closedAt: string | null;
  closeReason: string;
  openingCash: number;
  cashSales: number;
  cashRefunds: number;
  cashIn: number;
  cashOut: number;
  expectedCash: number;
  countedCash: number | null;
  difference: number | null;
  grossSales: number;
  refunds: number;
  discounts: number;
  netSales: number;
}

export interface CashDrawerDetail extends CashDrawerRow {
  paymentTotals: CashDrawerPaymentTotal[];
  refundPaymentTotals: CashDrawerPaymentTotal[];
  movements: CashDrawerMovement[];
}

export interface CashDrawerReport {
  rows: CashDrawerRow[];
  total: number;
  page: number;
  limit: number;
}

interface RawShift {
  id: number;
  storeId: number;
  storeName: string;
  employeeId: number;
  employeeName: string;
  currency: SQLOutputValue;
  status: string;
  openedAt: string;
  closedAt: string | null;
  closeReason: string;
  openingCash: number;
  closingCash: number | null;
}

function rawShift(row: Record<string, SQLOutputValue>): RawShift {
  return {
    id: numberColumn(row.id),
    storeId: numberColumn(row.storeId),
    storeName: String(row.storeName),
    employeeId: numberColumn(row.employeeId),
    employeeName: String(row.employeeName),
    currency: row.currency,
    status: String(row.status),
    openedAt: String(row.openedAt),
    closedAt: row.closedAt === null ? null : String(row.closedAt),
    closeReason: String(row.closeReason ?? ""),
    openingCash: numberColumn(row.openingCash),
    closingCash: row.closingCash === null ? null : numberColumn(row.closingCash)
  };
}

const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const numberColumn = (value: SQLOutputValue) => Number(value ?? 0);
const currencyColumn = (value: SQLOutputValue): CashDrawerCurrency => value === "USD" ? "USD" : "MXN";
const isCashMethod = (value: string) => value.toLocaleLowerCase() === "cash" || value.toLocaleLowerCase() === "efectivo";

function getPaymentTotals(db: DatabaseSync, shiftId: number): CashDrawerPaymentTotal[] {
  const rows = db.prepare(`
    SELECT method,SUM(amount) AS amount
    FROM (
      SELECT COALESCE(NULLIF(payment.method,''),NULLIF(sale.payment_method,''),'Sin especificar') AS method,
               SUM(CASE WHEN payment.id IS NULL THEN MAX(0,sale.total) ELSE MAX(0,payment.amount) END) AS amount
      FROM sales sale
      LEFT JOIN sale_payments payment ON payment.sale_id=sale.id
      WHERE sale.shift_id=? AND sale.status IN ('completed','partially_refunded','refunded')
      GROUP BY sale.id,method
    )
    GROUP BY method
    ORDER BY method COLLATE NOCASE
  `).all(shiftId) as Array<{ method: SQLOutputValue; amount: SQLOutputValue }>;
  return rows.map((row) => ({ method: String(row.method), amount: money(numberColumn(row.amount)) }));
}

function getRefundPaymentTotals(db: DatabaseSync, shiftId: number): CashDrawerPaymentTotal[] {
  const rows = db.prepare(`
    WITH filtered_refunds AS (
      SELECT refund.id,refund.sale_id,refund.amount,sale.total AS sale_total,
             sale.payment_method,COALESCE(refund.shift_id,sale.shift_id) AS drawer_shift_id
      FROM sale_refunds refund
      JOIN sales sale ON sale.id=refund.sale_id
      WHERE COALESCE(refund.shift_id,sale.shift_id)=?
        AND sale.status IN ('completed','partially_refunded','refunded')
    ),
    explicit_allocations AS (
      SELECT refund.id AS refund_id,payment.method,payment.amount
      FROM filtered_refunds refund
      JOIN sale_refund_payments payment ON payment.refund_id=refund.id
    ),
    refund_payment_weights AS (
      SELECT refund.id AS refund_id,refund.amount,
             COALESCE(NULLIF(payment.method,''),NULLIF(refund.payment_method,''),'Sin especificar') AS method,
             SUM(CASE WHEN payment.id IS NULL THEN MAX(0,refund.sale_total) ELSE MAX(0,payment.amount) END) AS method_weight
      FROM filtered_refunds refund
      LEFT JOIN sale_payments payment ON payment.sale_id=refund.sale_id
      GROUP BY refund.id,method
    ),
    weighted_refunds AS (
      SELECT refund_id,amount,method,method_weight,
             SUM(method_weight) OVER (PARTITION BY refund_id) AS total_weight
      FROM refund_payment_weights
    ),
    raw_refund_allocations AS (
      SELECT refund_id,method,
             CAST((base_cents + CASE WHEN allocation_rank<=remaining_cents THEN 1 ELSE 0 END)/100.0 AS REAL) AS amount
      FROM (
        SELECT refund_id,method,
               CAST(amount*method_weight/total_weight*100 AS INTEGER) AS base_cents,
               CAST(ROUND(amount*100) AS INTEGER) -
                 SUM(CAST(amount*method_weight/total_weight*100 AS INTEGER))
                   OVER (PARTITION BY refund_id) AS remaining_cents,
               ROW_NUMBER() OVER (
                 PARTITION BY refund_id
                 ORDER BY amount*method_weight/total_weight*100 -
                   CAST(amount*method_weight/total_weight*100 AS INTEGER) DESC,
                   method COLLATE NOCASE ASC
               ) AS allocation_rank
        FROM weighted_refunds
        WHERE total_weight>0
      )
    ),
    allocations AS (
      SELECT refund_id,method,amount FROM explicit_allocations
      UNION ALL
      SELECT raw.refund_id,raw.method,raw.amount
      FROM raw_refund_allocations raw
      WHERE NOT EXISTS (
        SELECT 1 FROM explicit_allocations explicit WHERE explicit.refund_id=raw.refund_id
      )
    )
    SELECT method,SUM(amount) AS amount
    FROM allocations
    GROUP BY method
    ORDER BY method COLLATE NOCASE
  `).all(shiftId) as Array<{ method: SQLOutputValue; amount: SQLOutputValue }>;
  return rows.map((row) => ({ method: String(row.method), amount: money(numberColumn(row.amount)) }));
}

function getCashDrawerMetrics(db: DatabaseSync, shift: RawShift): CashDrawerRow {
  const payments = getPaymentTotals(db, shift.id);
  const refundsByPayment = getRefundPaymentTotals(db, shift.id);
  const movements = db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN movement_type='cash_in' THEN amount ELSE 0 END),0) AS cashIn,
           COALESCE(SUM(CASE WHEN movement_type='cash_out' THEN amount ELSE 0 END),0) AS cashOut
    FROM shift_cash_movements
    WHERE shift_id=?
  `).get(shift.id) as { cashIn: number; cashOut: number };
  const sales = db.prepare(`
    SELECT COALESCE(SUM(subtotal),0) AS grossSales,COALESCE(SUM(discount),0) AS discounts
    FROM sales
    WHERE shift_id=? AND status IN ('completed','partially_refunded','refunded')
  `).get(shift.id) as { grossSales: number; discounts: number };
  const refunds = db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN refund.subtotal=0 AND refund.discount=0
      THEN refund.amount ELSE MAX(0,refund.subtotal-refund.discount) END),0) AS refunds
    FROM sale_refunds refund
    JOIN sales source_sale ON source_sale.id=refund.sale_id
    WHERE COALESCE(refund.shift_id,source_sale.shift_id)=?
      AND source_sale.status IN ('completed','partially_refunded','refunded')
  `).get(shift.id) as { refunds: number };
  const cashSales = payments
    .filter((payment) => isCashMethod(payment.method))
    .reduce((sum, payment) => sum + payment.amount, 0);
  const cashRefunds = refundsByPayment
    .filter((payment) => isCashMethod(payment.method))
    .reduce((sum, payment) => sum + payment.amount, 0);
  const cashIn = money(numberColumn(movements.cashIn));
  const cashOut = money(numberColumn(movements.cashOut));
  const openingCash = money(shift.openingCash);
  const expectedCash = money(openingCash + cashSales - cashRefunds + cashIn - cashOut);
  const countedCash = shift.closingCash === null ? null : money(shift.closingCash);
  const grossSales = money(numberColumn(sales.grossSales));
  const discounts = money(numberColumn(sales.discounts));
  const refundsAmount = money(numberColumn(refunds.refunds));

  return {
    shiftId: shift.id,
    storeId: shift.storeId,
    storeName: shift.storeName,
    employeeId: shift.employeeId,
    employeeName: shift.employeeName,
    currency: currencyColumn(shift.currency),
    status: shift.status === "closed" ? "closed" : "open",
    openedAt: shift.openedAt,
    closedAt: shift.closedAt,
    closeReason: shift.closeReason,
    openingCash,
    cashSales: money(cashSales),
    cashRefunds: money(cashRefunds),
    cashIn,
    cashOut,
    expectedCash,
    countedCash,
    difference: countedCash === null ? null : money(countedCash - expectedCash),
    grossSales,
    refunds: refundsAmount,
    discounts,
    netSales: money(grossSales - discounts - refundsAmount)
  };
}

function getShiftById(db: DatabaseSync, shiftId: number): RawShift | null {
  const row = db.prepare(`
    SELECT shift.id,shift.store_id AS storeId,COALESCE(store.name,'Sucursal desconocida') AS storeName,
           shift.user_id AS employeeId,COALESCE(user.name,'Colaborador') AS employeeName,
           shift.currency,shift.status,shift.opened_at AS openedAt,shift.closed_at AS closedAt,
           shift.close_reason AS closeReason,
           shift.opening_cash AS openingCash,shift.closing_cash AS closingCash
    FROM shifts shift
    LEFT JOIN stores store ON store.id=shift.store_id
    LEFT JOIN users user ON user.id=shift.user_id
    WHERE shift.id=?
  `).get(shiftId) as Record<string, SQLOutputValue> | undefined;
  return row ? rawShift(row) : null;
}

export function getCashDrawerReport(db: DatabaseSync, query: CashDrawerReportQuery): CashDrawerReport {
  if (!query.storeIds.length) return { rows: [], total: 0, page: query.page, limit: query.limit };
  const clauses = [
    `shift.store_id IN (${query.storeIds.map(() => "?").join(",")})`,
    "shift.opened_at>=?",
    "shift.opened_at<?"
  ];
  const parameters: Array<string | number> = [...query.storeIds, query.from, query.to];
  if (query.employeeId === null) {
    clauses.push("shift.user_id IS NULL");
  } else if (query.employeeId !== undefined) {
    clauses.push("shift.user_id=?");
    parameters.push(query.employeeId);
  }
  const search = query.search?.trim();
  if (search) {
    const searchColumns = query.includeEmployeeIdentity
      ? "CAST(shift.id AS TEXT) LIKE ? OR lower(store.name) LIKE lower(?) OR lower(user.name) LIKE lower(?)"
      : "CAST(shift.id AS TEXT) LIKE ? OR lower(store.name) LIKE lower(?)";
    clauses.push(`(${searchColumns})`);
    parameters.push(`%${search}%`, `%${search}%`);
    if (query.includeEmployeeIdentity) parameters.push(`%${search}%`);
  }
  const where = clauses.join(" AND ");
  const join = `
    FROM shifts shift
    LEFT JOIN stores store ON store.id=shift.store_id
    LEFT JOIN users user ON user.id=shift.user_id
  `;
  const count = db.prepare(`SELECT COUNT(*) AS total ${join} WHERE ${where}`)
    .get(...parameters) as { total: SQLOutputValue };
  const shifts = db.prepare(`
    SELECT shift.id,shift.store_id AS storeId,COALESCE(store.name,'Sucursal desconocida') AS storeName,
           shift.user_id AS employeeId,COALESCE(user.name,'Colaborador') AS employeeName,
           shift.currency,shift.status,shift.opened_at AS openedAt,shift.closed_at AS closedAt,
           shift.close_reason AS closeReason,
           shift.opening_cash AS openingCash,shift.closing_cash AS closingCash
    ${join}
    WHERE ${where}
    ORDER BY shift.opened_at DESC,shift.id DESC
    LIMIT ? OFFSET ?
  `).all(...parameters, query.limit, (query.page - 1) * query.limit) as Array<Record<string, SQLOutputValue>>;
  return {
    rows: shifts.map((row) => getCashDrawerMetrics(db, rawShift(row))),
    total: numberColumn(count.total),
    page: query.page,
    limit: query.limit
  };
}

export function getCashDrawerDetail(db: DatabaseSync, shiftId: number): CashDrawerDetail | null {
  const shift = getShiftById(db, shiftId);
  if (!shift) return null;
  const metrics = getCashDrawerMetrics(db, shift);
  const movements = db.prepare(`
    SELECT movement.id,movement.movement_type AS type,movement.amount,movement.reason,
           movement.created_at AS createdAt,COALESCE(user.name,'Colaborador') AS employeeName
    FROM shift_cash_movements movement
    LEFT JOIN users user ON user.id=movement.user_id
    WHERE movement.shift_id=?
    ORDER BY movement.created_at,movement.id
  `).all(shiftId) as Array<{
    id: SQLOutputValue;
    type: SQLOutputValue;
    amount: SQLOutputValue;
    reason: SQLOutputValue;
    createdAt: SQLOutputValue;
    employeeName: SQLOutputValue;
  }>;
  return {
    ...metrics,
    paymentTotals: getPaymentTotals(db, shiftId),
    refundPaymentTotals: getRefundPaymentTotals(db, shiftId),
    movements: movements.map((movement) => ({
      id: numberColumn(movement.id),
      type: movement.type === "cash_in" ? "cash_in" : "cash_out",
      amount: money(numberColumn(movement.amount)),
      reason: String(movement.reason || ""),
      createdAt: String(movement.createdAt),
      employeeName: String(movement.employeeName)
    }))
  };
}
