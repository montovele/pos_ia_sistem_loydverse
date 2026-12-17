import type { DatabaseSync } from "node:sqlite";

export interface BackOfficeAiReportInput {
  date: string;
  start: string;
  end: string;
  timezone: string;
  storeId: number;
  storeCode: string;
}

export interface BackOfficeAiReportDataRow {
  storeId: string;
  date: string;
  currency?: string;
  section: string;
  item: string;
  indicator: string;
  value: string | number;
}

function numberValue(value: unknown): number {
  const result = Number(value ?? 0);
  return Number.isFinite(result) ? result : 0;
}

function rowsByStatus(db: DatabaseSync, query: string, ...parameters: (string | number)[]) {
  return db.prepare(query).all(...parameters).map((row) => ({
    status: String(row.status),
    count: numberValue(row.count)
  }));
}

export function buildBackOfficeAiReport(db: DatabaseSync, input: BackOfficeAiReportInput) {
  const sales = db.prepare(`
    SELECT s.currency,COUNT(*) AS ticket_count,
           SUM(s.subtotal) AS gross_sales,SUM(s.discount) AS discounts,SUM(s.tax) AS taxes,
           SUM(COALESCE(refunds.amount,0)) AS refunds,
           SUM(COALESCE(refunds.tax,0)) AS refund_taxes,
           SUM(s.total-COALESCE(refunds.amount,0)) AS collected
    FROM sales s
    LEFT JOIN (
      SELECT sale_id,SUM(amount) AS amount,SUM(tax) AS tax FROM sale_refunds GROUP BY sale_id
    ) refunds ON refunds.sale_id=s.id
    WHERE s.store_id=? AND s.created_at>=? AND s.created_at<?
      AND s.status IN ('completed','partially_refunded')
    GROUP BY s.currency ORDER BY s.currency
  `).all(input.storeId, input.start, input.end).map((row) => {
    const grossSales = numberValue(row.gross_sales);
    const discounts = numberValue(row.discounts);
    const refunds = numberValue(row.refunds);
    const refundTaxes = numberValue(row.refund_taxes);
    const taxes = numberValue(row.taxes);
    return {
      currency: String(row.currency || "unknown"),
      ticket_count: numberValue(row.ticket_count),
      gross_sales: grossSales,
      discounts,
      refunds,
      refund_taxes: refundTaxes,
      net_refunds: refunds - refundTaxes,
      taxes: taxes - refundTaxes,
      collected: numberValue(row.collected),
      net_sales: grossSales - discounts - (refunds - refundTaxes)
    };
  });

  const inventory = db.prepare(`
    SELECT COUNT(*) AS active_products,
           COALESCE(SUM(COALESCE(ss.quantity,0)),0) AS units_on_hand,
           SUM(CASE WHEN COALESCE(ss.quantity,0)=0 THEN 1 ELSE 0 END) AS out_of_stock_products,
           SUM(CASE WHEN COALESCE(ss.quantity,0)<15 THEN 1 ELSE 0 END) AS low_stock_products
    FROM products p
    LEFT JOIN store_stock ss ON ss.product_id=p.id AND ss.store_id=?
    WHERE p.active=1
  `).get(input.storeId);
  if (!inventory) throw new Error("No se pudo calcular el agregado de inventario.");
  const inventoryByCategory = db.prepare(`
    SELECT COALESCE(c.name,'Sin categoría') AS category,
           COUNT(*) AS product_count,
           SUM(COALESCE(ss.quantity,0)) AS units_on_hand
    FROM products p
    LEFT JOIN categories c ON c.id=p.category_id
    LEFT JOIN store_stock ss ON ss.product_id=p.id AND ss.store_id=?
    WHERE p.active=1
    GROUP BY c.id,c.name ORDER BY units_on_hand ASC,category LIMIT 20
  `).all(input.storeId);

  const purchaseOrders = rowsByStatus(db, `
    SELECT status,COUNT(*) AS count FROM purchase_orders
    WHERE store_id=? AND created_at>=? AND created_at<?
    GROUP BY status ORDER BY status
  `, input.storeId, input.start, input.end);
  const purchaseOrderLines = db.prepare(`
    SELECT po.currency,COUNT(*) AS line_count,
           SUM(ordered_quantity) AS ordered_units,
           SUM(received_quantity) AS received_units,
           SUM(ordered_quantity*expected_unit_cost) AS expected_cost
    FROM purchase_order_lines l JOIN purchase_orders po ON po.id=l.purchase_order_id
    WHERE po.store_id=? AND po.created_at>=? AND po.created_at<?
      AND po.status!='cancelled'
    GROUP BY po.currency ORDER BY po.currency
  `).all(input.storeId, input.start, input.end).map((row) => ({
    currency: String(row.currency || "unknown"),
    line_count: numberValue(row.line_count),
    ordered_units: numberValue(row.ordered_units),
    received_units: numberValue(row.received_units),
    expected_cost: numberValue(row.expected_cost)
  }));

  const transfers = db.prepare(`
    SELECT CASE WHEN source_store_id=? THEN 'outgoing' ELSE 'incoming' END AS direction,
           status,COUNT(*) AS count
    FROM stock_transfers
    WHERE (source_store_id=? OR destination_store_id=?)
      AND created_at>=? AND created_at<?
    GROUP BY direction,status ORDER BY direction,status
  `).all(input.storeId, input.storeId, input.storeId, input.start, input.end)
    .map((row) => ({
      direction: String(row.direction),
      status: String(row.status),
      count: numberValue(row.count)
    }));

  const cashClosures = db.prepare(`
    SELECT currency,status,COUNT(*) AS shift_count,
           SUM(CASE WHEN closing_cash IS NOT NULL THEN 1 ELSE 0 END) AS counted_closures,
           SUM(opening_cash) AS opening_cash_total,
           SUM(COALESCE(closing_cash,0)) AS closing_cash_total
    FROM shifts
    WHERE store_id=? AND opened_at>=? AND opened_at<?
    GROUP BY currency,status ORDER BY currency,status
  `).all(input.storeId, input.start, input.end).map((row) => ({
    currency: String(row.currency || "unknown"),
    status: String(row.status),
    shift_count: numberValue(row.shift_count),
    counted_closures: numberValue(row.counted_closures),
    opening_cash_total: numberValue(row.opening_cash_total),
    closing_cash_total: numberValue(row.closing_cash_total)
  }));

  const workforce = db.prepare(`
    SELECT
      (SELECT COUNT(DISTINCT us.user_id) FROM user_stores us
       JOIN users u ON u.id=us.user_id WHERE us.store_id=? AND u.active=1) AS active_assigned_staff,
      COUNT(*) AS time_clock_entries,
      SUM(CASE WHEN clocked_out_at IS NULL THEN 1 ELSE 0 END) AS open_time_entries,
      SUM(CASE WHEN clocked_out_at IS NOT NULL
        THEN MAX(0,(julianday(clocked_out_at)-julianday(clocked_in_at))*24) ELSE 0 END) AS completed_hours
    FROM time_clock_entries
    WHERE store_id=? AND clocked_in_at>=? AND clocked_in_at<?
  `).get(input.storeId, input.storeId, input.start, input.end);
  if (!workforce) throw new Error("No se pudo calcular el agregado de personal.");

  const inventoryCounts = db.prepare(`
    SELECT s.status,COUNT(DISTINCT s.id) AS session_count,
           COUNT(l.id) AS line_count,
           SUM(CASE WHEN l.counted_quantity IS NOT NULL
             THEN ABS(l.counted_quantity-l.expected_quantity) ELSE 0 END) AS units_variance
    FROM inventory_count_sessions s
    LEFT JOIN inventory_count_lines l ON l.session_id=s.id
    WHERE s.store_id=? AND s.started_at>=? AND s.started_at<?
    GROUP BY s.status ORDER BY s.status
  `).all(input.storeId, input.start, input.end).map((row) => ({
    status: String(row.status),
    session_count: numberValue(row.session_count),
    line_count: numberValue(row.line_count),
    units_variance: numberValue(row.units_variance)
  }));

  const discounts = db.prepare(`
    SELECT s.currency,COUNT(*) AS usage_count,SUM(usage.applied_amount) AS applied_amount
    FROM sale_discount_usage usage JOIN sales s ON s.id=usage.sale_id
    WHERE usage.store_id=? AND usage.created_at>=? AND usage.created_at<?
    GROUP BY s.currency ORDER BY s.currency
  `).all(input.storeId, input.start, input.end).map((row) => ({
    currency: String(row.currency || "unknown"),
    usage_count: numberValue(row.usage_count),
    applied_amount: numberValue(row.applied_amount)
  }));
  const loyalty = db.prepare(`
    SELECT lm.movement_type,COUNT(*) AS movement_count,SUM(lm.points) AS points
    FROM loyalty_movements lm JOIN sales s ON s.id=lm.sale_id
    WHERE s.store_id=? AND lm.created_at>=? AND lm.created_at<?
    GROUP BY lm.movement_type ORDER BY lm.movement_type
  `).all(input.storeId, input.start, input.end).map((row) => ({
    movement_type: String(row.movement_type),
    movement_count: numberValue(row.movement_count),
    points: numberValue(row.points)
  }));

  return {
    schema_version: 1,
    report_type: "backoffice_summary",
    store_id: input.storeCode,
    generated_at: new Date().toISOString(),
    period: { date: input.date, start: input.start, end: input.end, timezone: input.timezone },
    currency_note: "Los importes se expresan en la moneda de cada fuente; no combinar monedas.",
    privacy: "Solo incluye agregados; excluye nombres, contactos, IDs personales y notas libres.",
    modules: {
      sales: { by_currency: sales },
      inventory: {
        active_products: numberValue(inventory.active_products),
        units_on_hand: numberValue(inventory.units_on_hand),
        out_of_stock_products: numberValue(inventory.out_of_stock_products),
        low_stock_threshold: 15,
        low_stock_products: numberValue(inventory.low_stock_products),
        by_category: inventoryByCategory.map((row) => ({
          category: String(row.category),
          product_count: numberValue(row.product_count),
          units_on_hand: numberValue(row.units_on_hand)
        }))
      },
      purchasing: {
        orders_by_status: purchaseOrders,
        lines_by_currency: purchaseOrderLines
      },
      transfers,
      cash_closures: cashClosures,
      workforce: {
        active_assigned_staff: numberValue(workforce.active_assigned_staff),
        time_clock_entries: numberValue(workforce.time_clock_entries),
        open_time_entries: numberValue(workforce.open_time_entries),
        completed_hours: Math.round(numberValue(workforce.completed_hours) * 100) / 100
      },
      inventory_counts: inventoryCounts,
      discounts: { by_currency: discounts },
      loyalty
    }
  };
}

export function flattenBackOfficeAiReport(
  report: ReturnType<typeof buildBackOfficeAiReport>
): BackOfficeAiReportDataRow[] {
  const rows: BackOfficeAiReportDataRow[] = [];
  const add = (
    section: string,
    item: string,
    indicator: string,
    value: string | number,
    currency?: string
  ) => {
    rows.push({
      storeId: report.store_id,
      date: report.period.date,
      ...(currency ? { currency } : {}),
      section,
      item,
      indicator,
      value
    });
  };
  const addFields = (
    section: string,
    item: string,
    values: Array<[string, string | number]>,
    currency?: string
  ) => values.forEach(([indicator, value]) => add(section, item, indicator, value, currency));

  for (const sale of report.modules.sales.by_currency) {
    addFields("Ventas", "Total", [
      ["Tickets", sale.ticket_count],
      ["Ventas brutas", sale.gross_sales],
      ["Descuentos", sale.discounts],
      ["Devoluciones", sale.refunds],
      ["Impuestos de devoluciones", sale.refund_taxes],
      ["Devoluciones netas", sale.net_refunds],
      ["Impuestos", sale.taxes],
      ["Cobrado", sale.collected],
      ["Ventas netas", sale.net_sales]
    ], sale.currency);
  }

  const inventory = report.modules.inventory;
  addFields("Inventario", "Total", [
    ["Productos activos", inventory.active_products],
    ["Unidades disponibles", inventory.units_on_hand],
    ["Productos agotados", inventory.out_of_stock_products],
    ["Productos bajo mínimo", inventory.low_stock_products],
    ["Umbral de bajo inventario", inventory.low_stock_threshold]
  ]);
  for (const category of inventory.by_category) {
    addFields("Inventario por categoría", category.category, [
      ["Productos", category.product_count],
      ["Unidades disponibles", category.units_on_hand]
    ]);
  }

  for (const order of report.modules.purchasing.orders_by_status) {
    add("Compras", order.status, "Órdenes", order.count);
  }
  for (const line of report.modules.purchasing.lines_by_currency) {
    addFields("Compras", "Total", [
      ["Líneas", line.line_count],
      ["Unidades ordenadas", line.ordered_units],
      ["Unidades recibidas", line.received_units],
      ["Costo esperado", line.expected_cost]
    ], line.currency);
  }
  for (const transfer of report.modules.transfers) {
    add("Traspasos", `${transfer.direction} · ${transfer.status}`, "Cantidad", transfer.count);
  }
  for (const closure of report.modules.cash_closures) {
    addFields("Cierres de caja", closure.status, [
      ["Turnos", closure.shift_count],
      ["Cierres contados", closure.counted_closures],
      ["Efectivo inicial", closure.opening_cash_total],
      ["Efectivo final", closure.closing_cash_total]
    ], closure.currency);
  }

  const workforce = report.modules.workforce;
  addFields("Personal", "Total", [
    ["Personal activo asignado", workforce.active_assigned_staff],
    ["Registros de jornada", workforce.time_clock_entries],
    ["Jornadas abiertas", workforce.open_time_entries],
    ["Horas completadas", workforce.completed_hours]
  ]);
  for (const count of report.modules.inventory_counts) {
    addFields("Recuentos de inventario", count.status, [
      ["Sesiones", count.session_count],
      ["Líneas", count.line_count],
      ["Variación en unidades", count.units_variance]
    ]);
  }
  for (const discount of report.modules.discounts.by_currency) {
    addFields("Descuentos", "Total", [
      ["Usos", discount.usage_count],
      ["Importe aplicado", discount.applied_amount]
    ], discount.currency);
  }
  for (const movement of report.modules.loyalty) {
    addFields("Lealtad", movement.movement_type, [
      ["Movimientos", movement.movement_count],
      ["Puntos", movement.points]
    ]);
  }
  return rows;
}
