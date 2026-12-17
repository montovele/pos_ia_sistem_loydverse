import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
import type { CurrencyCode } from "./validation";

export interface DailySalesSummaryQuery {
  storeIds: number[];
  from: string;
  to: string;
  employeeId?: number | null;
  timeFrom?: string;
  timeTo?: string;
}

export interface DailySalesSummaryRow {
  date: string;
  currency: CurrencyCode;
  tickets: number;
  grossSales: number;
  refunds: number;
  discounts: number;
  netSales: number;
  costOfGoods: number | null;
  grossProfit: number | null;
  margin: number | null;
  tax: number;
  revenue: number;
  uncostedQuantity: number;
}

export interface SalesSummaryTopProduct {
  name: string;
  quantity: number;
  revenue: number;
  currency: CurrencyCode;
}

export type SalesByItemGrouping = "hour" | "day" | "week" | "month" | "quarter" | "year";
export const MAX_SALES_REPORT_RANGE_DAYS = 1830;

export function isSalesByItemGroupingAllowed(grouping: SalesByItemGrouping, rangeDays: number) {
  if (grouping === "hour") return rangeDays > 0 && rangeDays <= 14;
  if (grouping === "day") return rangeDays > 0 && rangeDays <= 183;
  if (grouping === "week") return rangeDays > 0 && rangeDays <= 730;
  if (grouping === "month") return rangeDays >= 60 && rangeDays <= MAX_SALES_REPORT_RANGE_DAYS;
  if (grouping === "quarter") return rangeDays >= 90 && rangeDays <= MAX_SALES_REPORT_RANGE_DAYS;
  return rangeDays >= 365 && rangeDays <= MAX_SALES_REPORT_RANGE_DAYS;
}

export interface SalesByItemQuery extends DailySalesSummaryQuery {
  page: number;
  limit: number;
  search?: string;
  grouping: SalesByItemGrouping;
  sortBy?: "name" | "reference" | "category" | "quantity" | "itemsRefunded" | "grossSales" |
    "refunds" | "discounts" | "netSales" | "costOfGoods" | "grossProfit" | "margin" | "tax";
  sortOrder?: "asc" | "desc";
}

export interface SalesByItemRow {
  productId: number | null;
  reference: string;
  name: string;
  category: string;
  currency: CurrencyCode;
  quantity: number;
  itemsRefunded: number;
  grossSales: number;
  refunds: number;
  discounts: number;
  netSales: number;
  costOfGoods: number | null;
  grossProfit: number | null;
  margin: number | null;
  tax: number;
}

export interface SalesByItemDailyRow {
  date: string;
  currency: CurrencyCode;
  quantity: number;
  itemsRefunded: number;
  grossSales: number;
  refunds: number;
  discounts: number;
  netSales: number;
  costOfGoods: number | null;
  grossProfit: number | null;
  margin: number | null;
  tax: number;
  uncostedQuantity: number;
}

export interface SalesByItemReport {
  rows: SalesByItemRow[];
  topProducts: Array<Pick<SalesByItemRow, "name" | "currency" | "quantity" | "netSales">>;
  total: number;
}

export type SalesByCategorySort = "category" | "quantity" | "itemsRefunded" | "grossSales" |
  "refunds" | "discounts" | "netSales" | "costOfGoods" | "grossProfit" | "margin" | "tax";

export interface SalesByCategoryQuery extends DailySalesSummaryQuery {
  page: number;
  limit: number;
  search?: string;
  sortBy?: SalesByCategorySort;
  sortOrder?: "asc" | "desc";
}

export interface SalesByCategoryRow {
  category: string;
  currency: CurrencyCode;
  quantity: number;
  itemsRefunded: number;
  grossSales: number;
  refunds: number;
  discounts: number;
  netSales: number;
  costOfGoods: number | null;
  grossProfit: number | null;
  margin: number | null;
  tax: number;
}

export interface SalesByCategoryReport {
  rows: SalesByCategoryRow[];
  total: number;
}

export type SalesByEmployeeSort = "employee" | "grossSales" | "refunds" | "discounts" |
  "netSales" | "receipts" | "averageSale";

export interface SalesByEmployeeQuery extends DailySalesSummaryQuery {
  page: number;
  limit: number;
  search?: string;
  sortBy?: SalesByEmployeeSort;
  sortOrder?: "asc" | "desc";
}

export interface SalesByEmployeeRow {
  employeeId: number | null;
  employee: string;
  currency: CurrencyCode;
  grossSales: number;
  refunds: number;
  discounts: number;
  netSales: number;
  receipts: number;
  averageSale: number;
  tips: null;
  customersRegistered: null;
}

export interface SalesByEmployeeReport {
  rows: SalesByEmployeeRow[];
  total: number;
}

export interface SalesByPaymentTypeQuery extends DailySalesSummaryQuery {
  search?: string;
}

export interface SalesByPaymentTypeRow {
  paymentType: string;
  currency: CurrencyCode;
  paymentTransactions: number;
  paymentsAmount: number;
  refundTransactions: number;
  refundsAmount: number;
  netAmount: number;
}

export interface SalesByPaymentTypeTotal {
  currency: CurrencyCode;
  paymentTransactions: number;
  paymentsAmount: number;
  refundTransactions: number;
  refundsAmount: number;
  netAmount: number;
}

export interface SalesByPaymentTypeReport {
  rows: SalesByPaymentTypeRow[];
  totals: SalesByPaymentTypeTotal[];
}

export type SalesByModifierSort = "modifier" | "quantity" | "itemsRefunded" |
  "grossSales" | "refunds" | "netSales";

export interface SalesByModifierQuery extends DailySalesSummaryQuery {
  page: number;
  limit: number;
  search?: string;
  sortBy?: SalesByModifierSort;
  sortOrder?: "asc" | "desc";
}

export interface SalesByModifierRow {
  modifier: string;
  currency: CurrencyCode;
  quantity: number;
  itemsRefunded: number;
  grossSales: number;
  refunds: number;
  netSales: number;
}

export interface SalesByModifierReport {
  rows: SalesByModifierRow[];
  total: number;
}

export type SalesByDiscountSort = "discount" | "applications" | "amount";

export interface SalesByDiscountQuery extends DailySalesSummaryQuery {
  page: number;
  limit: number;
  search?: string;
  sortBy?: SalesByDiscountSort;
  sortOrder?: "asc" | "desc";
}

export interface SalesByDiscountRow {
  discount: string;
  currency: CurrencyCode;
  applications: number;
  amount: number;
}

export interface SalesByDiscountTotal {
  currency: CurrencyCode;
  applications: number;
  amount: number;
}

export interface SalesByDiscountReport {
  rows: SalesByDiscountRow[];
  totals: SalesByDiscountTotal[];
  total: number;
}

export type SalesByTaxSort = "taxName" | "taxRate" | "taxableSales" | "taxAmount";

export interface SalesByTaxQuery extends DailySalesSummaryQuery {
  page: number;
  limit: number;
  search?: string;
  sortBy?: SalesByTaxSort;
  sortOrder?: "asc" | "desc";
}

export interface SalesByTaxRow {
  taxName: string;
  taxRate: number | null;
  currency: CurrencyCode;
  taxableSales: number | null;
  taxAmount: number;
}

export interface SalesByTaxTotal {
  currency: CurrencyCode;
  taxableSales: number;
  nonTaxableSales: number;
  totalNetSales: number;
  unclassifiedSales: number;
  taxAmount: number;
}

export interface SalesByTaxReport {
  rows: SalesByTaxRow[];
  totals: SalesByTaxTotal[];
  total: number;
}

function numberColumn(value: SQLOutputValue) {
  if (typeof value !== "number" && typeof value !== "bigint") {
    throw new Error("La consulta del resumen de ventas devolvió un importe no numérico.");
  }
  const result = Number(value);
  if (!Number.isFinite(result)) throw new Error("La consulta del resumen de ventas devolvió un importe no finito.");
  return result;
}

function currencyColumn(value: SQLOutputValue): CurrencyCode {
  if (value === "MXN" || value === "USD") return value;
  throw new Error("La consulta del resumen de ventas devolvió una moneda no válida.");
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

const salesByItemDateExpressions: Record<SalesByItemGrouping, string> = {
  hour: "strftime('%Y-%m-%d %H:00',s.created_at,'localtime')",
  day: "date(s.created_at,'localtime')",
  week: "date(date(s.created_at,'localtime'),'-'||((CAST(strftime('%w',s.created_at,'localtime') AS INTEGER)+6)%7)||' days')",
  month: "strftime('%Y-%m-01',s.created_at,'localtime')",
  quarter: "printf('%04d-%02d-01',CAST(strftime('%Y',s.created_at,'localtime') AS INTEGER),((CAST(strftime('%m',s.created_at,'localtime') AS INTEGER)-1)/3)*3+1)",
  year: "strftime('%Y-01-01',s.created_at,'localtime')"
};

function itemMetricsCte(filters: ReturnType<typeof reportFilter>, grouping: SalesByItemGrouping = "day") {
  const dateExpression = salesByItemDateExpressions[grouping];
  return `
    WITH refund_quantities AS (
      SELECT sale_line_id,SUM(quantity) AS quantity
      FROM sale_refund_lines
      GROUP BY sale_line_id
    ),
    filtered_lines AS (
      SELECT line.id,line.sale_id,line.product_id,
             CASE WHEN line.product_id IS NOT NULL THEN 'product:'||line.product_id ELSE 'name:'||line.name END AS item_key,
             COALESCE(NULLIF(variant.sku,''),NULLIF(product.sku,''),'') AS reference,
             COALESCE(product.name,line.name) AS name,
             COALESCE(category.name,'Sin categoría') AS category,
             ${dateExpression} AS date,
             s.currency,s.discount AS sale_discount,s.tax AS sale_tax,
             line.quantity,line.unit_price,line.discount AS line_discount,
             line.unit_cost,line.cost_currency,
             MAX(0,line.quantity-MIN(line.quantity,COALESCE(refunds.quantity,0))) AS net_quantity,
             MIN(line.quantity,COALESCE(refunds.quantity,0)) AS items_refunded,
             line.quantity*line.unit_price AS gross_sales,
             MAX(0,line.unit_price*line.quantity-
               MIN(line.unit_price*line.quantity,MAX(0,line.discount))) AS eligible_amount
      FROM sale_lines line
      JOIN sales s ON s.id=line.sale_id
      LEFT JOIN refund_quantities refunds ON refunds.sale_line_id=line.id
      LEFT JOIN products product ON product.id=line.product_id
      LEFT JOIN categories category ON category.id=product.category_id
      LEFT JOIN (
        SELECT sale_line_id,MAX(NULLIF(sku,'')) AS sku
        FROM sale_line_variants
        GROUP BY sale_line_id
      ) variant ON variant.sale_line_id=line.id
      WHERE ${filters.where}
        AND s.status IN ('completed','partially_refunded','refunded')
    ),
    sale_eligible AS (
      SELECT sale_id,SUM(eligible_amount) AS eligible_amount
      FROM filtered_lines
      GROUP BY sale_id
    ),
    discounted_lines AS (
      SELECT line.*,
             CASE WHEN eligible.eligible_amount>0
               THEN MIN(line.eligible_amount,MAX(0,line.sale_discount)*line.eligible_amount/eligible.eligible_amount)
               ELSE 0
             END AS sale_discount_alloc
      FROM filtered_lines line
      JOIN sale_eligible eligible ON eligible.sale_id=line.sale_id
    ),
    sale_taxable AS (
      SELECT sale_id,SUM(MAX(0,eligible_amount-sale_discount_alloc)) AS taxable_amount
      FROM discounted_lines
      GROUP BY sale_id
    ),
    item_lines AS (
      SELECT line.*,
             line.line_discount+line.sale_discount_alloc AS discounts,
             MAX(0,line.gross_sales-line.line_discount-line.sale_discount_alloc) AS net_sales_before_refunds,
             MAX(0,line.items_refunded*line.unit_price-
               (line.line_discount+line.sale_discount_alloc)*line.items_refunded/line.quantity) AS refunds,
             MAX(0,line.gross_sales-line.line_discount-line.sale_discount_alloc-
               MAX(0,line.items_refunded*line.unit_price-
                 (line.line_discount+line.sale_discount_alloc)*line.items_refunded/line.quantity)) AS net_sales,
             CASE WHEN taxable.taxable_amount>0 AND line.quantity>0
               THEN line.sale_tax*MAX(0,line.eligible_amount-line.sale_discount_alloc)/
                 taxable.taxable_amount*line.net_quantity/line.quantity
               ELSE 0
             END AS tax,
             CASE
               WHEN line.unit_cost IS NOT NULL AND line.cost_currency=line.currency
               THEN line.unit_cost*line.net_quantity
               ELSE 0
             END AS cost_of_goods,
             CASE
               WHEN (line.unit_cost IS NULL OR COALESCE(line.cost_currency,'')<>line.currency)
                    AND line.net_quantity>0
               THEN line.net_quantity
               ELSE 0
             END AS uncosted_quantity
      FROM discounted_lines line
      JOIN sale_taxable taxable ON taxable.sale_id=line.sale_id
    ),
    item_metrics AS (
      SELECT item_key,MAX(product_id) AS product_id,reference,name,category,currency,
             SUM(net_quantity) AS quantity,SUM(items_refunded) AS items_refunded,
             SUM(gross_sales) AS gross_sales,SUM(refunds) AS refunds,SUM(discounts) AS discounts,
             SUM(net_sales) AS net_sales,SUM(cost_of_goods) AS cost_of_goods,
             SUM(uncosted_quantity) AS uncosted_quantity,SUM(tax) AS tax
      FROM item_lines
      GROUP BY item_key,reference,name,category,currency
    )
  `;
}

export function getSalesByItemReport(db: DatabaseSync, query: SalesByItemQuery): SalesByItemReport {
  if (!query.storeIds.length) return { rows: [], topProducts: [], total: 0 };
  const filters = reportFilter(query);
  const cte = itemMetricsCte(filters, query.grouping);
  const searchClause = query.search?.trim()
    ? "WHERE lower(name) LIKE lower(?) OR lower(reference) LIKE lower(?) OR lower(category) LIKE lower(?)"
    : "";
  const searchParams = query.search?.trim()
    ? [`%${query.search.trim()}%`, `%${query.search.trim()}%`, `%${query.search.trim()}%`]
    : [];
  const sortColumns = {
    name: "name",
    reference: "reference",
    category: "category",
    quantity: "quantity",
    itemsRefunded: "items_refunded",
    grossSales: "gross_sales",
    refunds: "refunds",
    discounts: "discounts",
    netSales: "net_sales",
    costOfGoods: "CASE WHEN uncosted_quantity>0 THEN NULL ELSE cost_of_goods END",
    grossProfit: "CASE WHEN uncosted_quantity>0 THEN NULL ELSE net_sales-cost_of_goods END",
    margin: "CASE WHEN uncosted_quantity>0 OR net_sales=0 THEN NULL ELSE (net_sales-cost_of_goods)/net_sales END",
    tax: "tax"
  } as const;
  const sortColumn = sortColumns[query.sortBy || "netSales"];
  const sortOrder = query.sortOrder === "asc" ? "ASC" : "DESC";
  const currencyOrder = query.sortBy === "grossSales" || query.sortBy === "refunds" ||
    query.sortBy === "discounts" || query.sortBy === "netSales" || query.sortBy === "costOfGoods" ||
    query.sortBy === "grossProfit" || query.sortBy === "tax" || query.sortBy === undefined
    ? "currency ASC,"
    : "";

  const totalRow = db.prepare(`
    ${cte}
    SELECT COUNT(*) AS total FROM item_metrics ${searchClause}
  `).get(...filters.parameters, ...searchParams) as { total: SQLOutputValue };
  const rows = db.prepare(`
    ${cte}
    SELECT product_id,reference,name,category,currency,quantity,items_refunded,gross_sales,
           refunds,discounts,net_sales,cost_of_goods,uncosted_quantity,tax
    FROM item_metrics
    ${searchClause}
    ORDER BY ${currencyOrder}${sortColumn} ${sortOrder},name ASC,currency ASC,item_key ASC,reference ASC
    LIMIT ? OFFSET ?
  `).all(...filters.parameters, ...searchParams, query.limit, (query.page - 1) * query.limit) as Array<Record<string, SQLOutputValue>>;
  const topRows = db.prepare(`
    ${cte}
    SELECT name,currency,quantity,net_sales
    FROM (
      SELECT name,currency,SUM(quantity) AS quantity,SUM(net_sales) AS net_sales,
             ROW_NUMBER() OVER (
               PARTITION BY currency
                ORDER BY SUM(net_sales) DESC,name ASC,item_key ASC
             ) AS rank
      FROM item_metrics
      WHERE net_sales>0
      GROUP BY item_key,name,currency
    )
    WHERE rank<=5
    ORDER BY currency,net_sales DESC,name ASC
  `).all(...filters.parameters) as Array<Record<string, SQLOutputValue>>;

  const mapRow = (row: Record<string, SQLOutputValue>) => {
    const uncostedQuantity = numberColumn(row.uncosted_quantity);
    const netSales = roundMoney(numberColumn(row.net_sales));
    const costAmount = roundMoney(numberColumn(row.cost_of_goods));
    const costOfGoods = uncostedQuantity > 0 ? null : costAmount;
    const grossProfit = costOfGoods === null ? null : roundMoney(netSales - costOfGoods);
    return {
      productId: row.product_id === null ? null : Number(row.product_id),
      reference: String(row.reference),
      name: String(row.name),
      category: String(row.category),
      currency: currencyColumn(row.currency),
      quantity: numberColumn(row.quantity),
      itemsRefunded: numberColumn(row.items_refunded),
      grossSales: roundMoney(numberColumn(row.gross_sales)),
      refunds: roundMoney(numberColumn(row.refunds)),
      discounts: roundMoney(numberColumn(row.discounts)),
      netSales,
      costOfGoods,
      grossProfit,
      margin: grossProfit === null || netSales === 0
        ? null
        : Math.round((grossProfit / netSales) * 10000) / 100,
      tax: roundMoney(numberColumn(row.tax))
    };
  };
  const mappedRows = rows.map(mapRow);
  const topProducts = topRows.map((row) => ({
    name: String(row.name),
    currency: currencyColumn(row.currency),
    quantity: numberColumn(row.quantity),
    netSales: roundMoney(numberColumn(row.net_sales))
  }));
  return {
    rows: mappedRows,
    topProducts,
    total: numberColumn(totalRow.total)
  };
}

export function getSalesByCategoryReport(db: DatabaseSync, query: SalesByCategoryQuery): SalesByCategoryReport {
  if (!query.storeIds.length) return { rows: [], total: 0 };
  const filters = reportFilter(query);
  const cte = `
    ${itemMetricsCte(filters)}
    , category_metrics AS (
      SELECT category,currency,SUM(quantity) AS quantity,SUM(items_refunded) AS items_refunded,
             SUM(gross_sales) AS gross_sales,SUM(refunds) AS refunds,SUM(discounts) AS discounts,
             SUM(net_sales) AS net_sales,SUM(cost_of_goods) AS cost_of_goods,
             SUM(uncosted_quantity) AS uncosted_quantity,SUM(tax) AS tax
      FROM item_metrics
      GROUP BY category,currency
    )
  `;
  const searchClause = query.search?.trim() ? "WHERE lower(category) LIKE lower(?)" : "";
  const searchParameters = query.search?.trim() ? [`%${query.search.trim()}%`] : [];
  const sortColumns = {
    category: "category",
    quantity: "quantity",
    itemsRefunded: "items_refunded",
    grossSales: "gross_sales",
    refunds: "refunds",
    discounts: "discounts",
    netSales: "net_sales",
    costOfGoods: "CASE WHEN uncosted_quantity>0 THEN NULL ELSE cost_of_goods END",
    grossProfit: "CASE WHEN uncosted_quantity>0 THEN NULL ELSE net_sales-cost_of_goods END",
    margin: "CASE WHEN uncosted_quantity>0 OR net_sales=0 THEN NULL ELSE (net_sales-cost_of_goods)/net_sales END",
    tax: "tax"
  } as const;
  const sortBy = query.sortBy || "category";
  const sortColumn = sortColumns[sortBy];
  const sortOrder = query.sortOrder === "desc" ? "DESC" : "ASC";
  const currencyOrder = ["grossSales", "refunds", "discounts", "netSales", "costOfGoods",
    "grossProfit", "tax"].includes(sortBy) ? "currency ASC," : "";
  const totalRow = db.prepare(`
    ${cte}
    SELECT COUNT(*) AS total FROM category_metrics ${searchClause}
  `).get(...filters.parameters, ...searchParameters) as { total: SQLOutputValue };
  const rows = db.prepare(`
    ${cte}
    SELECT category,currency,quantity,items_refunded,gross_sales,refunds,discounts,net_sales,
           cost_of_goods,uncosted_quantity,tax
    FROM category_metrics
    ${searchClause}
    ORDER BY ${currencyOrder}${sortColumn} ${sortOrder},category ASC,currency ASC
    LIMIT ? OFFSET ?
  `).all(
    ...filters.parameters,
    ...searchParameters,
    query.limit,
    (query.page - 1) * query.limit
  ) as Array<Record<string, SQLOutputValue>>;
  return {
    total: numberColumn(totalRow.total),
    rows: rows.map((row) => {
      const netSales = roundMoney(numberColumn(row.net_sales));
      const uncostedQuantity = numberColumn(row.uncosted_quantity);
      const costOfGoods = uncostedQuantity > 0 ? null : roundMoney(numberColumn(row.cost_of_goods));
      const grossProfit = costOfGoods === null ? null : roundMoney(netSales - costOfGoods);
      return {
        category: String(row.category),
        currency: currencyColumn(row.currency),
        quantity: numberColumn(row.quantity),
        itemsRefunded: numberColumn(row.items_refunded),
        grossSales: roundMoney(numberColumn(row.gross_sales)),
        refunds: roundMoney(numberColumn(row.refunds)),
        discounts: roundMoney(numberColumn(row.discounts)),
        netSales,
        costOfGoods,
        grossProfit,
        margin: grossProfit === null || netSales === 0
          ? null
          : Math.round((grossProfit / netSales) * 10000) / 100,
        tax: roundMoney(numberColumn(row.tax))
      };
    })
  };
}

export function getSalesByEmployeeReport(db: DatabaseSync, query: SalesByEmployeeQuery): SalesByEmployeeReport {
  if (!query.storeIds.length) return { rows: [], total: 0 };
  const filters = reportFilter(query);
  const cte = `
    WITH refund_totals AS (
      SELECT sale_id,SUM(MAX(0,subtotal-discount)) AS refunds
      FROM sale_refunds
      GROUP BY sale_id
    ),
    filtered_sales AS (
      SELECT s.id,s.user_id,COALESCE(NULLIF(u.name,''),'Sin seguimiento') AS employee,
             s.currency,MAX(0,s.subtotal) AS gross_sales,MAX(0,s.discount) AS discounts,
             COALESCE(refunds.refunds,0) AS refunds
      FROM sales s
      LEFT JOIN users u ON u.id=s.user_id
      LEFT JOIN refund_totals refunds ON refunds.sale_id=s.id
      WHERE ${filters.where}
        AND s.status IN ('completed','partially_refunded','refunded')
    ),
    employee_metrics AS (
      SELECT user_id,employee,currency,SUM(gross_sales) AS gross_sales,
             SUM(refunds) AS refunds,SUM(discounts) AS discounts,
             SUM(MAX(0,gross_sales-refunds-discounts)) AS net_sales,
             COUNT(*) AS receipts,
             SUM(MAX(0,gross_sales-refunds-discounts))/COUNT(*) AS average_sale
      FROM filtered_sales
      GROUP BY user_id,employee,currency
    )
  `;
  const searchClause = query.search?.trim() ? "WHERE lower(employee) LIKE lower(?)" : "";
  const searchParameters = query.search?.trim() ? [`%${query.search.trim()}%`] : [];
  const sortColumns = {
    employee: "employee COLLATE NOCASE",
    grossSales: "gross_sales",
    refunds: "refunds",
    discounts: "discounts",
    netSales: "net_sales",
    receipts: "receipts",
    averageSale: "average_sale"
  } as const;
  const sortBy = query.sortBy || "employee";
  const sortColumn = sortColumns[sortBy];
  const sortOrder = query.sortOrder === "desc" ? "DESC" : "ASC";
  const currencyOrder = sortBy === "employee" ? "" : "currency ASC,";
  const totalRow = db.prepare(`
    ${cte}
    SELECT COUNT(*) AS total FROM employee_metrics ${searchClause}
  `).get(...filters.parameters, ...searchParameters) as { total: SQLOutputValue };
  const rows = db.prepare(`
    ${cte}
    SELECT user_id,employee,currency,gross_sales,refunds,discounts,net_sales,receipts,average_sale
    FROM employee_metrics
    ${searchClause}
    ORDER BY ${currencyOrder}${sortColumn} ${sortOrder},employee COLLATE NOCASE ASC,currency ASC
    LIMIT ? OFFSET ?
  `).all(
    ...filters.parameters,
    ...searchParameters,
    query.limit,
    (query.page - 1) * query.limit
  ) as Array<Record<string, SQLOutputValue>>;
  return {
    total: numberColumn(totalRow.total),
    rows: rows.map((row) => ({
      employeeId: row.user_id === null ? null : numberColumn(row.user_id),
      employee: String(row.employee),
      currency: currencyColumn(row.currency),
      grossSales: roundMoney(numberColumn(row.gross_sales)),
      refunds: roundMoney(numberColumn(row.refunds)),
      discounts: roundMoney(numberColumn(row.discounts)),
      netSales: roundMoney(numberColumn(row.net_sales)),
      receipts: numberColumn(row.receipts),
      averageSale: roundMoney(numberColumn(row.average_sale)),
      tips: null,
      customersRegistered: null
    }))
  };
}

export function getSalesByPaymentTypeReport(
  db: DatabaseSync,
  query: SalesByPaymentTypeQuery
): SalesByPaymentTypeReport {
  if (!query.storeIds.length) return { rows: [], totals: [] };
  const filters = reportFilter(query);
  const refundFilters = reportFilter(query, "refund.created_at");
  const searchClause = query.search?.trim() ? "WHERE lower(method) LIKE lower(?)" : "";
  const searchParameters = query.search?.trim() ? [`%${query.search.trim()}%`] : [];
  const cte = `
    WITH filtered_sales AS (
      SELECT s.id,s.currency,s.total,s.payment_method
      FROM sales s
      WHERE ${filters.where}
        AND s.status IN ('completed','partially_refunded','refunded')
    ),
    filtered_refunds AS (
      SELECT refund.id,refund.sale_id,refund.amount,s.currency
      FROM sale_refunds refund
      JOIN sales s ON s.id=refund.sale_id
      WHERE ${refundFilters.where}
        AND s.status IN ('completed','partially_refunded','refunded')
    ),
    payment_method_rows AS (
      SELECT sale.id AS sale_id,sale.currency,
             COALESCE(NULLIF(payment.method,''),NULLIF(sale.payment_method,''),'Sin especificar') AS method,
             SUM(CASE WHEN payment.id IS NULL THEN MAX(0,sale.total) ELSE MAX(0,payment.amount) END) AS payments_amount,
             CASE WHEN COUNT(payment.id)=0 THEN 1 ELSE COUNT(payment.id) END AS payment_transactions
      FROM filtered_sales sale
      LEFT JOIN sale_payments payment ON payment.sale_id=sale.id
      GROUP BY sale.id,sale.currency,method
    ),
    payment_allocations AS (
      SELECT sale_id,currency,method,payments_amount,payment_transactions
      FROM payment_method_rows
    ),
    explicit_refund_allocations AS (
      SELECT refund.id AS refund_id,refund.currency,refund_payment.method,refund_payment.amount AS refunds_amount
      FROM filtered_refunds refund
      JOIN sale_refund_payments refund_payment ON refund_payment.refund_id=refund.id
    ),
    refund_payment_rows AS (
      SELECT refund.id AS refund_id,sale.currency,
             COALESCE(NULLIF(payment.method,''),NULLIF(sale.payment_method,''),'Sin especificar') AS method,
             SUM(CASE WHEN payment.id IS NULL THEN MAX(0,sale.total) ELSE MAX(0,payment.amount) END) AS payments_amount
      FROM filtered_refunds refund
      JOIN sales sale ON sale.id=refund.sale_id
      LEFT JOIN sale_payments payment ON payment.sale_id=sale.id
      GROUP BY refund.id,sale.id,sale.currency,method
    ),
    refund_payment_weights AS (
      SELECT refund_id,currency,method,payments_amount,
             SUM(payments_amount) OVER (PARTITION BY refund_id) AS sale_payments_amount
      FROM refund_payment_rows
    ),
    refund_raw_allocations AS (
      SELECT refund.id AS refund_id,refund.currency,payment.method,
             CAST(refund.amount*payment.payments_amount/payment.sale_payments_amount*100 AS INTEGER) AS base_refund_cents,
             CAST(ROUND(refund.amount*100) AS INTEGER) -
               SUM(CAST(refund.amount*payment.payments_amount/payment.sale_payments_amount*100 AS INTEGER))
                 OVER (PARTITION BY refund.id) AS remaining_refund_cents,
             ROW_NUMBER() OVER (
               PARTITION BY refund.id
               ORDER BY
                 (refund.amount*payment.payments_amount/payment.sale_payments_amount*100) -
                   CAST(refund.amount*payment.payments_amount/payment.sale_payments_amount*100 AS INTEGER) DESC,
                 payment.method COLLATE NOCASE ASC
             ) AS allocation_rank
      FROM filtered_refunds refund
      JOIN refund_payment_weights payment ON payment.refund_id=refund.id
      WHERE payment.sale_payments_amount>0
        AND NOT EXISTS (
          SELECT 1 FROM sale_refund_payments refund_payment WHERE refund_payment.refund_id=refund.id
        )
    ),
    refund_allocations AS (
      SELECT refund_id,currency,method,
             (base_refund_cents + CASE WHEN allocation_rank<=remaining_refund_cents THEN 1 ELSE 0 END)/100.0 AS refunds_amount
      FROM refund_raw_allocations
      UNION ALL
      SELECT refund_id,currency,method,refunds_amount FROM explicit_refund_allocations
    ),
    payment_totals AS (
      SELECT currency,method,SUM(payment_transactions) AS payment_transactions,
             SUM(payments_amount) AS payments_amount
      FROM payment_allocations
      GROUP BY currency,method
    ),
    refund_totals AS (
      SELECT currency,method,COUNT(DISTINCT CASE WHEN refunds_amount>0 THEN refund_id END) AS refund_transactions,
             SUM(refunds_amount) AS refunds_amount
      FROM refund_allocations
      GROUP BY currency,method
    ),
    method_keys AS (
      SELECT currency,method FROM payment_totals
      UNION
      SELECT currency,method FROM refund_totals
    ),
    method_metrics AS (
      SELECT key.currency,key.method,
             COALESCE(payment.payment_transactions,0) AS payment_transactions,
             COALESCE(payment.payments_amount,0) AS payments_amount,
             COALESCE(refund.refund_transactions,0) AS refund_transactions,
             COALESCE(refund.refunds_amount,0) AS refunds_amount,
             COALESCE(payment.payments_amount,0)-COALESCE(refund.refunds_amount,0) AS net_amount
      FROM method_keys key
      LEFT JOIN payment_totals payment ON payment.currency=key.currency AND payment.method=key.method
      LEFT JOIN refund_totals refund ON refund.currency=key.currency AND refund.method=key.method
    ),
    filtered_methods AS (
      SELECT * FROM method_metrics ${searchClause}
    ),
    currency_payment_totals AS (
      SELECT currency,SUM(payment_transactions) AS payment_transactions,
             SUM(payments_amount) AS payments_amount,SUM(net_amount) AS net_amount
      FROM filtered_methods
      GROUP BY currency
    ),
    currency_refund_totals AS (
      SELECT method.currency,
             COUNT(DISTINCT CASE WHEN refund.refunds_amount>0 THEN refund.refund_id END) AS refund_transactions,
             SUM(COALESCE(refund.refunds_amount,0)) AS refunds_amount
      FROM filtered_methods method
      LEFT JOIN refund_allocations refund
        ON refund.currency=method.currency AND refund.method=method.method
      GROUP BY method.currency
    )
  `;
  const parameters = [...filters.parameters, ...refundFilters.parameters, ...searchParameters];
  const rows = db.prepare(`
    ${cte}
    SELECT method,currency,payment_transactions,payments_amount,refund_transactions,refunds_amount,net_amount
    FROM filtered_methods
    ORDER BY currency ASC,method COLLATE NOCASE ASC
  `).all(...parameters) as Array<Record<string, SQLOutputValue>>;
  const totals = db.prepare(`
    ${cte}
    SELECT payment.currency,payment.payment_transactions,payment.payments_amount,
           COALESCE(refund.refund_transactions,0) AS refund_transactions,
           COALESCE(refund.refunds_amount,0) AS refunds_amount,payment.net_amount
    FROM currency_payment_totals payment
    LEFT JOIN currency_refund_totals refund ON refund.currency=payment.currency
    ORDER BY payment.currency
  `).all(...parameters) as Array<Record<string, SQLOutputValue>>;
  return {
    rows: rows.map((row) => ({
      paymentType: String(row.method),
      currency: currencyColumn(row.currency),
      paymentTransactions: numberColumn(row.payment_transactions),
      paymentsAmount: roundMoney(numberColumn(row.payments_amount)),
      refundTransactions: numberColumn(row.refund_transactions),
      refundsAmount: roundMoney(numberColumn(row.refunds_amount)),
      netAmount: roundMoney(numberColumn(row.net_amount))
    })),
    totals: totals.map((row) => ({
      currency: currencyColumn(row.currency),
      paymentTransactions: numberColumn(row.payment_transactions),
      paymentsAmount: roundMoney(numberColumn(row.payments_amount)),
      refundTransactions: numberColumn(row.refund_transactions),
      refundsAmount: roundMoney(numberColumn(row.refunds_amount)),
      netAmount: roundMoney(numberColumn(row.net_amount))
    }))
  };
}

export function getSalesByModifierReport(
  db: DatabaseSync,
  query: SalesByModifierQuery
): SalesByModifierReport {
  if (!query.storeIds.length) return { rows: [], total: 0 };
  const filters = reportFilter(query);
  const searchClause = query.search?.trim() ? "WHERE lower(modifier) LIKE lower(?)" : "";
  const searchParameters = query.search?.trim() ? [`%${query.search.trim()}%`] : [];
  const sortColumns = {
    modifier: "modifier COLLATE NOCASE",
    quantity: "quantity",
    itemsRefunded: "items_refunded",
    grossSales: "gross_sales",
    refunds: "refunds",
    netSales: "net_sales"
  } as const;
  const sortColumn = sortColumns[query.sortBy || "netSales"];
  const sortOrder = query.sortOrder === "asc" ? "ASC" : "DESC";
  const cte = `
    WITH refund_quantities AS (
      SELECT sale_line_id,SUM(quantity) AS quantity
      FROM sale_refund_lines
      GROUP BY sale_line_id
    ),
    modifier_metrics AS (
      SELECT slm.name AS modifier,s.currency,
             SUM(line.quantity) AS quantity,
             SUM(MIN(line.quantity,COALESCE(refund.quantity,0))) AS items_refunded,
             SUM(line.quantity*slm.price_adjustment) AS gross_sales,
             SUM(MIN(line.quantity,COALESCE(refund.quantity,0))*slm.price_adjustment) AS refunds
      FROM sale_line_modifiers slm
      JOIN sale_lines line ON line.id=slm.sale_line_id
      JOIN sales s ON s.id=line.sale_id
      LEFT JOIN refund_quantities refund ON refund.sale_line_id=line.id
      WHERE ${filters.where}
        AND s.status IN ('completed','partially_refunded','refunded')
      GROUP BY slm.name,s.currency
    ),
    filtered_modifiers AS (
      SELECT *,gross_sales-refunds AS net_sales
      FROM modifier_metrics
      ${searchClause}
    )
  `;
  const parameters = [...filters.parameters, ...searchParameters];
  const totalRow = db.prepare(`
    ${cte}
    SELECT COUNT(*) AS total FROM filtered_modifiers
  `).get(...parameters) as { total: SQLOutputValue };
  const rows = db.prepare(`
    ${cte}
    SELECT modifier,currency,quantity,items_refunded,gross_sales,refunds,net_sales
    FROM filtered_modifiers
    ORDER BY currency ASC,${sortColumn} ${sortOrder},modifier COLLATE NOCASE ASC
    LIMIT ? OFFSET ?
  `).all(...parameters, query.limit, (query.page - 1) * query.limit) as Array<Record<string, SQLOutputValue>>;
  return {
    rows: rows.map((row) => ({
      modifier: String(row.modifier),
      currency: currencyColumn(row.currency),
      quantity: numberColumn(row.quantity),
      itemsRefunded: numberColumn(row.items_refunded),
      grossSales: roundMoney(numberColumn(row.gross_sales)),
      refunds: roundMoney(numberColumn(row.refunds)),
      netSales: roundMoney(numberColumn(row.net_sales))
    })),
    total: numberColumn(totalRow.total)
  };
}

export function getSalesByDiscountReport(
  db: DatabaseSync,
  query: SalesByDiscountQuery
): SalesByDiscountReport {
  if (!query.storeIds.length) return { rows: [], totals: [], total: 0 };
  const filters = reportFilter(query);
  const searchClause = query.search?.trim() ? "WHERE lower(discount) LIKE lower(?)" : "";
  const searchParameters = query.search?.trim() ? [`%${query.search.trim()}%`] : [];
  const sortColumns = {
    discount: "discount COLLATE NOCASE",
    applications: "applications",
    amount: "amount"
  } as const;
  const sortColumn = sortColumns[query.sortBy || "amount"];
  const sortOrder = query.sortOrder === "asc" ? "ASC" : "DESC";
  const cte = `
    WITH discount_events AS (
      SELECT s.currency,usage.discount_name AS discount,1 AS applications,usage.applied_amount AS amount
      FROM sale_discount_usage usage
      JOIN sales s ON s.id=usage.sale_id
      WHERE ${filters.where} AND usage.applied_amount>0
      UNION ALL
      SELECT s.currency,'Descuento de ticket sin nombre' AS discount,1 AS applications,
             MAX(0,s.discount-COALESCE(usage.named_amount,0)) AS amount
      FROM sales s
      LEFT JOIN (
        SELECT sale_id,SUM(applied_amount) AS named_amount
        FROM sale_discount_usage
        GROUP BY sale_id
      ) usage ON usage.sale_id=s.id
      WHERE ${filters.where} AND s.discount>COALESCE(usage.named_amount,0)
      UNION ALL
      SELECT s.currency,'Descuento de artículo sin nombre' AS discount,1 AS applications,line.discount AS amount
      FROM sales s
      JOIN sale_lines line ON line.sale_id=s.id
      WHERE ${filters.where} AND line.discount>0
    ),
    discount_metrics AS (
      SELECT discount,currency,SUM(applications) AS applications,SUM(amount) AS amount
      FROM discount_events
      GROUP BY discount,currency
    ),
    filtered_discounts AS (
      SELECT * FROM discount_metrics
      ${searchClause}
    )
  `;
  const parameters = [...filters.parameters, ...filters.parameters, ...filters.parameters, ...searchParameters];
  const totalRow = db.prepare(`
    ${cte}
    SELECT COUNT(*) AS total FROM filtered_discounts
  `).get(...parameters) as { total: SQLOutputValue };
  const rows = db.prepare(`
    ${cte}
    SELECT discount,currency,applications,amount
    FROM filtered_discounts
    ORDER BY currency ASC,${sortColumn} ${sortOrder},discount COLLATE NOCASE ASC
    LIMIT ? OFFSET ?
  `).all(...parameters, query.limit, (query.page - 1) * query.limit) as Array<Record<string, SQLOutputValue>>;
  const totals = db.prepare(`
    ${cte}
    SELECT currency,SUM(applications) AS applications,SUM(amount) AS amount
    FROM filtered_discounts
    GROUP BY currency
    ORDER BY currency
  `).all(...parameters) as Array<Record<string, SQLOutputValue>>;
  return {
    rows: rows.map((row) => ({
      discount: String(row.discount),
      currency: currencyColumn(row.currency),
      applications: numberColumn(row.applications),
      amount: roundMoney(numberColumn(row.amount))
    })),
    totals: totals.map((row) => ({
      currency: currencyColumn(row.currency),
      applications: numberColumn(row.applications),
      amount: roundMoney(numberColumn(row.amount))
    })),
    total: numberColumn(totalRow.total)
  };
}

export function getSalesByTaxReport(db: DatabaseSync, query: SalesByTaxQuery): SalesByTaxReport {
  if (!query.storeIds.length) return { rows: [], totals: [], total: 0 };
  const filters = reportFilter(query);
  const search = query.search?.trim();
  const searchClause = search
    ? "WHERE lower(tax_name) LIKE lower(?) OR currency LIKE ? OR lower(CAST(tax_rate*100 AS TEXT)) LIKE lower(?)"
    : "";
  const searchParameters = search ? [`%${search}%`, `%${search}%`, `%${search}%`] : [];
  const sortColumns = {
    taxName: "tax_name COLLATE NOCASE",
    taxRate: "tax_rate",
    taxableSales: "taxable_sales",
    taxAmount: "tax_amount"
  } as const;
  const sortColumn = sortColumns[query.sortBy || "taxName"];
  const sortOrder = query.sortOrder === "desc" ? "DESC" : "ASC";
  const cte = `
    WITH sale_tax_metrics AS (
      SELECT s.currency,s.subtotal,s.discount,s.tax,s.tax_rate,s.taxable_amount,
             COALESCE(lines.line_discounts,0) AS line_discounts,
             MAX(0,s.subtotal-s.discount-COALESCE(lines.line_discounts,0)) AS net_sales
      FROM sales s
      LEFT JOIN (
        SELECT sale_id,SUM(discount) AS line_discounts
        FROM sale_lines
        GROUP BY sale_id
      ) lines ON lines.sale_id=s.id
      WHERE ${filters.where} AND s.status IN ('completed','partially_refunded')
    ),
    tax_rows AS (
      SELECT
        CASE WHEN tax_rate IS NULL THEN 'Tasa histórica no registrada' ELSE 'Impuesto global' END AS tax_name,
        tax_rate,
        currency,
        CASE WHEN tax_rate IS NULL THEN NULL ELSE SUM(COALESCE(taxable_amount,net_sales)) END AS taxable_sales,
        SUM(tax) AS tax_amount
      FROM sale_tax_metrics
      WHERE tax>0 OR tax_rate>0
      GROUP BY currency,tax_rate
    ),
    filtered_tax_rows AS (
      SELECT * FROM tax_rows
      ${searchClause}
    )
  `;
  const parameters = [...filters.parameters, ...searchParameters];
  const count = db.prepare(`
    ${cte}
    SELECT COUNT(*) AS total FROM filtered_tax_rows
  `).get(...parameters) as { total: SQLOutputValue };
  const rows = db.prepare(`
    ${cte}
    SELECT tax_name,tax_rate,currency,taxable_sales,tax_amount
    FROM filtered_tax_rows
    ORDER BY currency ASC,${sortColumn} ${sortOrder},tax_name COLLATE NOCASE ASC
    LIMIT ? OFFSET ?
  `).all(...parameters, query.limit, (query.page - 1) * query.limit) as Array<Record<string, SQLOutputValue>>;
  const totals = db.prepare(`
    ${cte}
    SELECT currency,
      SUM(CASE WHEN tax_rate>0 THEN COALESCE(taxable_amount,net_sales) ELSE 0 END) AS taxable_sales,
      SUM(CASE WHEN tax_rate=0 OR (tax_rate IS NULL AND tax=0) THEN net_sales ELSE 0 END) AS non_taxable_sales,
      SUM(net_sales) AS total_net_sales,
      SUM(CASE WHEN tax_rate IS NULL AND tax>0 THEN net_sales ELSE 0 END) AS unclassified_sales,
      SUM(tax) AS tax_amount
    FROM sale_tax_metrics
    GROUP BY currency
    ORDER BY currency
  `).all(...filters.parameters) as Array<Record<string, SQLOutputValue>>;
  return {
    rows: rows.map((row) => ({
      taxName: String(row.tax_name),
      taxRate: row.tax_rate === null ? null : numberColumn(row.tax_rate) * 100,
      currency: currencyColumn(row.currency),
      taxableSales: row.taxable_sales === null ? null : roundMoney(numberColumn(row.taxable_sales)),
      taxAmount: roundMoney(numberColumn(row.tax_amount))
    })),
    totals: totals.map((row) => ({
      currency: currencyColumn(row.currency),
      taxableSales: roundMoney(numberColumn(row.taxable_sales)),
      nonTaxableSales: roundMoney(numberColumn(row.non_taxable_sales)),
      totalNetSales: roundMoney(numberColumn(row.total_net_sales)),
      unclassifiedSales: roundMoney(numberColumn(row.unclassified_sales)),
      taxAmount: roundMoney(numberColumn(row.tax_amount))
    })),
    total: numberColumn(count.total)
  };
}

function reportFilter(query: DailySalesSummaryQuery, dateColumn = "s.created_at") {
  const clauses = [
    `s.store_id IN (${query.storeIds.map(() => "?").join(",")})`,
    `${dateColumn}>=?`,
    `${dateColumn}<?`
  ];
  const parameters: Array<string | number> = [...query.storeIds, query.from, query.to];
  if (query.employeeId === null) {
    clauses.push("s.user_id IS NULL");
  } else if (query.employeeId !== undefined) {
    clauses.push("s.user_id=?");
    parameters.push(query.employeeId);
  }
  if (query.timeFrom && query.timeTo) {
    clauses.push(`time(${dateColumn},'localtime')>=? AND time(${dateColumn},'localtime')<?`);
    parameters.push(query.timeFrom, query.timeTo);
  }
  return { where: clauses.join(" AND "), parameters };
}

export function getSalesByItemDaily(
  db: DatabaseSync,
  query: DailySalesSummaryQuery & { grouping: SalesByItemGrouping }
): SalesByItemDailyRow[] {
  if (!query.storeIds.length) return [];
  const filters = reportFilter(query);
  const rows = db.prepare(`
    ${itemMetricsCte(filters, query.grouping)}
    SELECT date,currency,SUM(net_quantity) AS quantity,SUM(items_refunded) AS items_refunded,
           SUM(gross_sales) AS gross_sales,SUM(refunds) AS refunds,SUM(discounts) AS discounts,
           SUM(net_sales) AS net_sales,SUM(cost_of_goods) AS cost_of_goods,
           SUM(uncosted_quantity) AS uncosted_quantity,SUM(tax) AS tax
    FROM item_lines
    GROUP BY date,currency
    ORDER BY date,currency
  `).all(...filters.parameters) as Array<Record<string, SQLOutputValue>>;
  return rows.map((row) => {
    const netSales = roundMoney(numberColumn(row.net_sales));
    const uncostedQuantity = numberColumn(row.uncosted_quantity);
    const costOfGoods = uncostedQuantity > 0 ? null : roundMoney(numberColumn(row.cost_of_goods));
    const grossProfit = costOfGoods === null ? null : roundMoney(netSales - costOfGoods);
    return {
      date: String(row.date),
      currency: currencyColumn(row.currency),
      quantity: numberColumn(row.quantity),
      itemsRefunded: numberColumn(row.items_refunded),
      grossSales: roundMoney(numberColumn(row.gross_sales)),
      refunds: roundMoney(numberColumn(row.refunds)),
      discounts: roundMoney(numberColumn(row.discounts)),
      netSales,
      costOfGoods,
      grossProfit,
      margin: grossProfit === null || netSales === 0
        ? null
        : Math.round((grossProfit / netSales) * 10000) / 100,
      tax: roundMoney(numberColumn(row.tax)),
      uncostedQuantity
    };
  });
}

export function getDailySalesSummary(db: DatabaseSync, query: DailySalesSummaryQuery): DailySalesSummaryRow[] {
  if (!query.storeIds.length) return [];
  const filters = reportFilter(query);
  const rows = db.prepare(`
    WITH refund_quantities AS (
      SELECT sale_line_id,SUM(quantity) AS quantity
      FROM sale_refund_lines
      GROUP BY sale_line_id
    ),
    sale_line_totals AS (
      SELECT line.sale_id,
             SUM(line.discount) AS line_discounts,
             SUM(CASE
               WHEN line.unit_cost IS NOT NULL AND line.cost_currency=s.currency
               THEN line.unit_cost * MAX(0,line.quantity-COALESCE(refunds.quantity,0))
               ELSE 0
             END) AS cost_of_goods,
             SUM(CASE
               WHEN (line.unit_cost IS NULL OR COALESCE(line.cost_currency,'')<>s.currency)
                    AND line.quantity>COALESCE(refunds.quantity,0)
               THEN line.quantity-COALESCE(refunds.quantity,0)
               ELSE 0
             END) AS uncosted_quantity
      FROM sale_lines line
      JOIN sales s ON s.id=line.sale_id
      LEFT JOIN refund_quantities refunds ON refunds.sale_line_id=line.id
      GROUP BY line.sale_id
    ),
    sale_refund_totals AS (
      SELECT sale_id,SUM(amount) AS amount,SUM(tax) AS tax
      FROM sale_refunds
      GROUP BY sale_id
    )
    SELECT date(s.created_at,'localtime') AS date,
           s.currency,
           SUM(CASE WHEN s.status IN ('completed','partially_refunded') THEN 1 ELSE 0 END) AS tickets,
           SUM(s.subtotal) AS gross_sales,
           SUM(COALESCE(refunds.amount,0)-COALESCE(refunds.tax,0)) AS refunds,
           SUM(s.discount+COALESCE(lines.line_discounts,0)) AS discounts,
           SUM((s.total-COALESCE(refunds.amount,0))-(s.tax-COALESCE(refunds.tax,0))) AS net_sales,
           SUM(COALESCE(lines.cost_of_goods,0)) AS cost_of_goods,
           SUM(COALESCE(lines.uncosted_quantity,0)) AS uncosted_quantity,
           SUM(s.tax-COALESCE(refunds.tax,0)) AS tax,
           SUM(s.total-COALESCE(refunds.amount,0)) AS revenue
    FROM sales s
    LEFT JOIN sale_line_totals lines ON lines.sale_id=s.id
    LEFT JOIN sale_refund_totals refunds ON refunds.sale_id=s.id
    WHERE ${filters.where}
    GROUP BY date(s.created_at,'localtime'),s.currency
    ORDER BY date,s.currency
  `).all(...filters.parameters) as Array<Record<string, SQLOutputValue>>;

  return rows.map((row) => {
    const grossSales = roundMoney(numberColumn(row.gross_sales));
    const refunds = roundMoney(numberColumn(row.refunds));
    const discounts = roundMoney(numberColumn(row.discounts));
    const netSales = roundMoney(numberColumn(row.net_sales));
    const costOfGoodsAmount = roundMoney(numberColumn(row.cost_of_goods));
    const uncostedQuantity = numberColumn(row.uncosted_quantity);
    const costOfGoods = uncostedQuantity === 0 ? costOfGoodsAmount : null;
    const grossProfit = costOfGoods === null ? null : roundMoney(netSales - costOfGoods);

    return {
      date: String(row.date),
      currency: currencyColumn(row.currency),
      tickets: numberColumn(row.tickets),
      grossSales,
      refunds,
      discounts,
      netSales,
      costOfGoods,
      grossProfit,
      margin: grossProfit === null || netSales === 0
        ? null
        : Math.round((grossProfit / netSales) * 10000) / 100,
      tax: roundMoney(numberColumn(row.tax)),
      revenue: roundMoney(numberColumn(row.revenue)),
      uncostedQuantity
    };
  });
}

export function getTopSalesSummaryProducts(
  db: DatabaseSync,
  query: DailySalesSummaryQuery
): SalesSummaryTopProduct[] {
  if (!query.storeIds.length) return [];
  const filters = reportFilter(query);
  const rows = db.prepare(`
    WITH refund_quantities AS (
      SELECT sale_line_id,SUM(quantity) AS quantity
      FROM sale_refund_lines
      GROUP BY sale_line_id
    ),
    line_values AS (
      SELECT line.id,line.sale_id,line.name,s.currency,line.quantity,
             MAX(0,line.quantity-COALESCE(refunds.quantity,0)) AS net_quantity,
             MAX(0,line.unit_price*line.quantity-
               MIN(line.unit_price*line.quantity,MAX(0,line.discount))) AS eligible_amount
      FROM sale_lines line
      JOIN sales s ON s.id=line.sale_id
      LEFT JOIN refund_quantities refunds ON refunds.sale_line_id=line.id
      WHERE ${filters.where}
        AND s.status IN ('completed','partially_refunded')
    ),
    sale_eligible AS (
      SELECT sale_id,SUM(eligible_amount) AS eligible_amount
      FROM line_values
      GROUP BY sale_id
    )
    SELECT line.name,
           line.currency,
           SUM(line.net_quantity) AS quantity,
           SUM(CASE
             WHEN eligible.eligible_amount>0 AND line.quantity>0
             THEN MAX(0,line.eligible_amount-
               MAX(0,s.discount)*line.eligible_amount/eligible.eligible_amount)*
               line.net_quantity/line.quantity
             ELSE 0
           END) AS revenue
    FROM line_values line
    JOIN sales s ON s.id=line.sale_id
    JOIN sale_eligible eligible ON eligible.sale_id=line.sale_id
    WHERE line.net_quantity>0
    GROUP BY line.name,line.currency
    ORDER BY quantity DESC,line.name
    LIMIT 10
  `).all(...filters.parameters) as Array<Record<string, SQLOutputValue>>;
  return rows.map((row) => ({
    name: String(row.name),
    currency: currencyColumn(row.currency),
    quantity: numberColumn(row.quantity),
    revenue: roundMoney(numberColumn(row.revenue))
  }));
}
