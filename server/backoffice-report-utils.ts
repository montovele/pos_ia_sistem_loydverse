import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
import type { CurrencyCode } from "./validation";

export interface SalesSummaryTotal {
  currency: CurrencyCode;
  count: number;
  grossSales: number;
  refunds: number;
  discount: number;
  netSales: number;
  revenue: number;
  tax: number;
}

function currencyColumn(value: SQLOutputValue): CurrencyCode {
  if (value === "MXN" || value === "USD") return value;
  throw new Error("La consulta de resumen devolvió una moneda no válida.");
}

function numberColumn(value: SQLOutputValue): number {
  if (typeof value !== "number" && typeof value !== "bigint") {
    throw new Error("La consulta de resumen devolvió un importe no numérico.");
  }
  const result = Number(value);
  if (!Number.isFinite(result)) throw new Error("La consulta de resumen devolvió un importe no finito.");
  return result;
}

export function getSalesSummaryTotals(db: DatabaseSync, storeId: number) {
  const rows = db.prepare(`
    SELECT s.currency,
           SUM(CASE WHEN s.status IN ('completed','partially_refunded') THEN 1 ELSE 0 END) AS count,
           SUM(s.subtotal) AS grossSales,
           SUM(COALESCE(refunds.amount,0)-COALESCE(refunds.tax,0)) AS refunds,
           SUM(s.discount+COALESCE(lines.discount,0)) AS discount,
           SUM((s.total-COALESCE(refunds.amount,0))-(s.tax-COALESCE(refunds.tax,0))) AS netSales,
           SUM(s.total-COALESCE(refunds.amount,0)) AS revenue,
           SUM(s.tax-COALESCE(refunds.tax,0)) AS tax
    FROM sales s
    LEFT JOIN (
      SELECT sale_id,SUM(amount) AS amount,SUM(tax) AS tax
      FROM sale_refunds GROUP BY sale_id
    ) refunds ON refunds.sale_id=s.id
    LEFT JOIN (
      SELECT sale_id,SUM(discount) AS discount
      FROM sale_lines GROUP BY sale_id
    ) lines ON lines.sale_id=s.id
    WHERE s.store_id=?
    GROUP BY s.currency ORDER BY s.currency
  `).all(storeId);
  return rows.map((row): SalesSummaryTotal => ({
    currency: currencyColumn(row.currency),
    count: numberColumn(row.count),
    grossSales: numberColumn(row.grossSales),
    refunds: numberColumn(row.refunds),
    discount: numberColumn(row.discount),
    netSales: numberColumn(row.netSales),
    revenue: numberColumn(row.revenue),
    tax: numberColumn(row.tax)
  }));
}
