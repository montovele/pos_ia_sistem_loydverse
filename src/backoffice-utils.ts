import type { Product, Sale } from "./types";
import type { BackOfficeProductionDetail, BackOfficeRecipe } from "./backoffice-types";

export function inventoryMovementLabel(type: string): string {
  const labels: Record<string, string> = {
    sold: "Vendido",
    returned: "Devuelto",
    received: "Recibido",
    transferred: "Transferido",
    recounted: "Recontado",
    damaged: "Dañado",
    loss: "Pérdida",
    production: "Producción",
    edited: "Artículo editado",
    adjustment: "Otros ajustes",
    other: "Otro",
    sale: "Vendido",
    refund: "Devuelto",
    receipt: "Recibido",
    purchase_receipt: "Recibido",
    transfer_in: "Transferido",
    transfer_out: "Transferido",
    adjustment_in: "Ajuste de entrada",
    adjustment_out: "Ajuste de salida",
    production_consumption: "Producción · consumo",
    production_output: "Producción · producto terminado",
    disassembly_consumption: "Desmontaje · consumo",
    disassembly_output: "Desmontaje · componentes",
    production_reversal: "Reversión"
  };
  return labels[type] || type.replaceAll("_", " ");
}

export interface ProductionMetricQuantity {
  unitCode: string;
  quantity: number;
}

export interface ProductionInventoryImpact {
  productId: number;
  productName: string;
  sku: string;
  unitCode: string;
  incoming: number;
  outgoing: number;
  net: number;
  movementCount: number;
}

export interface ProductionCostSummary {
  currency: Sale["currency"];
  outputEstimated: number;
  ingredientsEstimated: number;
  outputCostedLines: number;
  ingredientCostedLines: number;
}

export interface ProductionDetailStatistics {
  outputLineCount: number;
  outputProductCount: number;
  outputQuantities: ProductionMetricQuantity[];
  ingredientLineCount: number;
  ingredientProductCount: number;
  ingredientQuantities: ProductionMetricQuantity[];
  movementCount: number;
  incomingMovementCount: number;
  outgoingMovementCount: number;
  incomingQuantities: ProductionMetricQuantity[];
  outgoingQuantities: ProductionMetricQuantity[];
  inventoryImpact: ProductionInventoryImpact[];
  outputCostCoverage: { priced: number; total: number };
  ingredientCostCoverage: { priced: number; total: number };
  costsByCurrency: ProductionCostSummary[];
}

export function summarizeProductionDetail(
  detail: BackOfficeProductionDetail,
  recipes: readonly BackOfficeRecipe[],
  products: readonly Product[]
): ProductionDetailStatistics {
  const productById = new Map(products.map((product) => [product.id, product]));
  const recipeById = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  const productUnitCode = (productId: number) => productById.get(productId)?.unitCode || "piece";
  const outputRows = detail.operationType === "production"
    ? detail.items.map((item) => ({
      ...item,
      unitCode: recipeById.get(item.recipeId)?.unitCode || productUnitCode(item.productId)
    }))
    : detail.producedItems.map((item) => ({
      ...item,
      unitCode: productUnitCode(item.productId)
    }));
  const ingredientRows = detail.ingredients.map((item) => ({
    ...item,
    unitCode: productUnitCode(item.productId)
  }));
  const summarizeQuantities = (rows: readonly { quantity: number; unitCode: string }[]) => {
    const totals = new Map<string, number>();
    for (const row of rows) {
      if (!Number.isFinite(row.quantity) || row.quantity <= 0) continue;
      totals.set(row.unitCode, (totals.get(row.unitCode) || 0) + row.quantity);
    }
    return Array.from(totals, ([unitCode, quantity]) => ({ unitCode, quantity }))
      .sort((left, right) => left.unitCode.localeCompare(right.unitCode));
  };
  const incomingRows = detail.movements.filter((movement) => movement.quantity > 0).map((movement) => ({
    quantity: movement.quantity,
    unitCode: movement.unitCode || productUnitCode(movement.productId)
  }));
  const outgoingRows = detail.movements.filter((movement) => movement.quantity < 0).map((movement) => ({
    quantity: Math.abs(movement.quantity),
    unitCode: movement.unitCode || productUnitCode(movement.productId)
  }));
  const impactByProduct = new Map<string, ProductionInventoryImpact>();
  for (const movement of detail.movements) {
    if (!Number.isFinite(movement.quantity) || movement.quantity === 0) continue;
    const unitCode = movement.unitCode || productUnitCode(movement.productId);
    const key = `${movement.productId}:${unitCode}`;
    const impact = impactByProduct.get(key) || {
      productId: movement.productId,
      productName: movement.productName,
      sku: productById.get(movement.productId)?.sku || "",
      unitCode,
      incoming: 0,
      outgoing: 0,
      net: 0,
      movementCount: 0
    };
    if (movement.quantity > 0) impact.incoming += movement.quantity;
    else impact.outgoing += Math.abs(movement.quantity);
    impact.net += movement.quantity;
    impact.movementCount += 1;
    impactByProduct.set(key, impact);
  }

  const outputCostCoverage = { priced: 0, total: outputRows.length };
  const ingredientCostCoverage = { priced: 0, total: ingredientRows.length };
  const costByCurrency = new Map<Sale["currency"], ProductionCostSummary>();
  const addCosts = (
    rows: readonly { quantity: number; unitCost: number | null; currency: Sale["currency"] | null }[],
    group: "output" | "ingredients",
    coverage: { priced: number; total: number }
  ) => {
    for (const row of rows) {
      if (row.unitCost === null || row.currency === null ||
        !Number.isFinite(row.unitCost) || row.unitCost < 0 ||
        !Number.isFinite(row.quantity) || row.quantity < 0) continue;
      const amount = row.unitCost * row.quantity;
      if (!Number.isFinite(amount)) continue;
      coverage.priced += 1;
      const costs = costByCurrency.get(row.currency) || {
        currency: row.currency,
        outputEstimated: 0,
        ingredientsEstimated: 0,
        outputCostedLines: 0,
        ingredientCostedLines: 0
      };
      if (group === "output") {
        costs.outputEstimated += amount;
        costs.outputCostedLines += 1;
      } else {
        costs.ingredientsEstimated += amount;
        costs.ingredientCostedLines += 1;
      }
      costByCurrency.set(row.currency, costs);
    }
  };
  addCosts(outputRows, "output", outputCostCoverage);
  addCosts(ingredientRows, "ingredients", ingredientCostCoverage);

  return {
    outputLineCount: outputRows.length,
    outputProductCount: new Set(outputRows.map((item) => item.productId)).size,
    outputQuantities: summarizeQuantities(outputRows),
    ingredientLineCount: ingredientRows.length,
    ingredientProductCount: new Set(ingredientRows.map((item) => item.productId)).size,
    ingredientQuantities: summarizeQuantities(ingredientRows),
    movementCount: detail.movements.length,
    incomingMovementCount: incomingRows.length,
    outgoingMovementCount: outgoingRows.length,
    incomingQuantities: summarizeQuantities(incomingRows),
    outgoingQuantities: summarizeQuantities(outgoingRows),
    inventoryImpact: Array.from(impactByProduct.values())
      .sort((left, right) => left.productName.localeCompare(right.productName)),
    outputCostCoverage,
    ingredientCostCoverage,
    costsByCurrency: Array.from(costByCurrency.values())
      .sort((left, right) => left.currency.localeCompare(right.currency))
  };
}

export interface TransferListRecord {
  id: number;
  source_store_id: number;
  source_store_name: string;
  destination_store_id: number;
  destination_store_name: string;
  reference: string;
  notes: string;
  status: string;
  transfer_date?: string;
  created_at: string;
  lines: readonly { product_name: string; sku?: string | null; requested_quantity: number }[];
}

export function filterAndSortTransfers<T extends TransferListRecord>(
  transfers: readonly T[],
  options: {
    query: string;
    status: string;
    sourceStoreId: number | null;
    destinationStoreId: number | null;
    sortBy: "date" | "number" | "quantity";
    sortOrder: "asc" | "desc";
  }
): T[] {
  const query = options.query.trim().toLocaleLowerCase();
  const rows = transfers.filter((transfer) =>
    (options.status === "all" || transfer.status === options.status)
      && (options.sourceStoreId === null || transfer.source_store_id === options.sourceStoreId)
      && (options.destinationStoreId === null || transfer.destination_store_id === options.destinationStoreId)
      && (!query || `${transfer.id} ${transfer.source_store_name} ${transfer.destination_store_name} ${transfer.reference} ${transfer.notes} ${transfer.status} ${transfer.lines.map((line) => `${line.product_name} ${line.sku || ""}`).join(" ")}`.toLocaleLowerCase().includes(query))
  );
  return rows.slice().sort((left, right) => {
    let order = 0;
    if (options.sortBy === "number") order = left.id - right.id;
    else if (options.sortBy === "quantity") order = left.lines.length - right.lines.length;
    else {
      order = new Date(left.transfer_date || left.created_at).getTime()
        - new Date(right.transfer_date || right.created_at).getTime();
    }
    return options.sortOrder === "asc" ? order : -order;
  });
}

export function validatedHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

export async function readApiJson(response: Response, action: string): Promise<unknown> {
  const contentType = response.headers.get("content-type")?.toLocaleLowerCase() || "";
  const hasJsonContent = contentType.includes("application/json") || contentType.includes("+json");
  let payload: unknown = null;
  if (hasJsonContent) {
    try {
      payload = await response.json();
    } catch {
      if (response.ok) throw new Error(`${action}: el servidor devolvió JSON no válido.`);
    }
  }

  if (!response.ok) {
    if (response.status === 404) {
      const path = response.url ? new URL(response.url).pathname : "la ruta solicitada";
      throw new Error(
        `El servidor no encontró la ruta API ${path} (HTTP 404). Actualiza el backend o el proxy para incluir este endpoint.`
      );
    }
    if (typeof payload === "object" && payload !== null && "error" in payload &&
      typeof payload.error === "string") {
      throw new Error(payload.error);
    }
    throw new Error(`${action} (HTTP ${response.status}).`);
  }

  if (!hasJsonContent) throw new Error(`${action}: el servidor devolvió HTML o contenido no JSON.`);
  return payload;
}

export type BackOfficeReportRow = {
  label: string;
  currency: Sale["currency"];
  quantity: number;
  transactions: number;
  amount: number;
};

export type ProductListSort = "name" | "category" | "price" | "cost" | "margin" | "stock";
export type ProductListStockFilter = "all" | "low" | "out";
export type ProductCategoryListSort = "name" | "count";
export interface ProductCategoryListRow {
  name: string;
  count: number;
}
export interface ProductListCost {
  unitCost: number | null;
  currency: Sale["currency"] | null;
}

export interface InventoryValuationAmounts {
  inventoryValue: number | null;
  salesValue: number | null;
  potentialProfit: number | null;
  margin: number | null;
}

export function inventoryValuationAmounts(
  item: {
    quantity: number;
    unitCost: number | null;
    currency: Sale["currency"] | null;
    salePrice: number | null;
    variablePrice: boolean;
  },
  saleCurrency: Sale["currency"]
): InventoryValuationAmounts {
  if (item.quantity < 0) {
    return { inventoryValue: null, salesValue: null, potentialProfit: null, margin: null };
  }

  const inventoryValue = item.unitCost !== null && item.currency !== null
    ? item.quantity * item.unitCost
    : null;
  const salesValue = !item.variablePrice && item.salePrice !== null
    ? item.quantity * item.salePrice
    : null;
  const potentialProfit = inventoryValue !== null && salesValue !== null && item.currency === saleCurrency
    ? salesValue - inventoryValue
    : null;
  const margin = potentialProfit !== null && salesValue !== null && salesValue > 0
    ? (potentialProfit / salesValue) * 100
    : null;

  return { inventoryValue, salesValue, potentialProfit, margin };
}

export interface PurchaseOrderListItem {
  id: number;
  supplier_id: number;
  supplier_name: string;
  reference: string;
  status: string;
  notes?: string;
  lines?: readonly { product_name: string }[];
}

export function filterPurchaseOrders<T extends PurchaseOrderListItem>(
  orders: readonly T[],
  options: { query: string; status: string; supplierId: number | null }
) {
  const query = options.query.trim().toLocaleLowerCase();
  return orders.filter((order) => {
    if (options.status !== "all" && order.status !== options.status) return false;
    if (options.supplierId !== null && order.supplier_id !== options.supplierId) return false;
    return !query || `${order.id} ${order.supplier_name} ${order.reference} ${order.status} ${order.notes || ""} ${
      order.lines?.map((line) => line.product_name).join(" ") || ""
    }`.toLocaleLowerCase().includes(query);
  });
}

export function filterEmployees<T extends {
  name: string;
  username: string;
  role: string;
  active: number;
  storeIds: readonly number[];
  accessRoleName?: string | null;
}>(
  employees: readonly T[],
  options: {
    query: string;
    role: string;
    status: "all" | "active" | "inactive";
    storeId: number | "all" | "unassigned";
    storeNames: ReadonlyMap<number, string>;
  }
): T[] {
  const query = options.query.trim().toLocaleLowerCase();
  return employees.filter((employee) => {
    if (options.role !== "all" && employee.role !== options.role) return false;
    if (options.status === "active" && employee.active !== 1) return false;
    if (options.status === "inactive" && employee.active === 1) return false;
    if (options.storeId === "unassigned" &&
      (employee.role === "admin" || employee.storeIds.length > 0)) return false;
    if (typeof options.storeId === "number" &&
      employee.role !== "admin" && !employee.storeIds.includes(options.storeId)) return false;
    const assignedStores = employee.storeIds.map((id) =>
      options.storeNames.get(id) || `Sucursal ${id}`
    ).join(" ");
    const allStores = employee.role === "admin" && employee.storeIds.length === 0
      ? "todas las sucursales"
      : employee.storeIds.length === 0
        ? "sin sucursales asignadas"
        : assignedStores;
    return !query || `${employee.name} ${employee.username} ${employee.role} ${employee.accessRoleName || ""} ${allStores}`
      .toLocaleLowerCase().includes(query);
  });
}

export function filterAndSortCategories(
  categories: readonly ProductCategoryListRow[],
  options: { query: string; sortBy: ProductCategoryListSort; sortOrder: "asc" | "desc" }
) {
  const query = options.query.trim().toLocaleLowerCase();
  return categories
    .filter((category) => !query || category.name.toLocaleLowerCase().includes(query))
    .sort((a, b) => {
      const comparison = options.sortBy === "name"
        ? a.name.localeCompare(b.name, "es-MX", { numeric: true, sensitivity: "base" })
        : a.count - b.count || a.name.localeCompare(b.name, "es-MX", { numeric: true, sensitivity: "base" });
      return options.sortOrder === "asc" ? comparison : -comparison;
    });
}

export function updateProductSelection(
  selectedIds: readonly number[],
  affectedIds: readonly number[],
  selected: boolean
) {
  const next = new Set(selectedIds);
  for (const id of affectedIds) {
    if (selected) next.add(id);
    else next.delete(id);
  }
  return Array.from(next);
}

export function productListMargin(
  product: Product,
  cost: ProductListCost | undefined,
  currency: Sale["currency"]
) {
  if (!cost || cost.unitCost === null || cost.currency !== currency ||
    product.variablePrice || product.price <= 0) return null;
  return ((product.price - cost.unitCost) / product.price) * 100;
}

export function filterAndSortProducts(
  products: readonly Product[],
  options: {
    query: string;
    category: string | null;
    stockFilter: ProductListStockFilter;
    costs: ReadonlyMap<number, ProductListCost>;
    currency: Sale["currency"];
    sortBy: ProductListSort;
    sortOrder: "asc" | "desc";
    lowStockThreshold: number;
  }
) {
  const query = options.query.trim().toLocaleLowerCase();
  const rows = products.filter((product) => {
    if (query && !`${product.name} ${product.sku || ""} ${product.category || ""}`.toLocaleLowerCase().includes(query)) {
      return false;
    }
    if (options.category !== null) {
      if (options.category === "" ? Boolean(product.category) : product.category !== options.category) return false;
    }
    if (options.stockFilter === "all") return true;
    if (!product.trackStock) return false;
    return options.stockFilter === "out"
      ? product.stock <= 0
      : product.stock < options.lowStockThreshold;
  });
  const sortValue = (product: Product): string | number | null => {
    if (options.sortBy === "name") return product.name;
    if (options.sortBy === "category") return product.category || "";
    if (options.sortBy === "price") return product.variablePrice ? null : product.price;
    if (options.sortBy === "stock") return product.trackStock ? product.stock : null;
    const cost = options.costs.get(product.id);
    if (!cost || cost.unitCost === null || cost.currency !== options.currency) return null;
    return options.sortBy === "cost"
      ? cost.unitCost
      : productListMargin(product, cost, options.currency);
  };
  return rows.sort((a, b) => {
    const left = sortValue(a);
    const right = sortValue(b);
    if (left === null && right !== null) return 1;
    if (left !== null && right === null) return -1;
    let comparison = 0;
    if (typeof left === "string" && typeof right === "string") {
      comparison = left.localeCompare(right, "es-MX", { numeric: true, sensitivity: "base" });
    } else if (typeof left === "number" && typeof right === "number") {
      comparison = left - right;
    }
    if (comparison === 0) {
      comparison = a.name.localeCompare(b.name, "es-MX", { numeric: true, sensitivity: "base" });
    }
    return options.sortOrder === "asc" ? comparison : -comparison;
  });
}

export interface BackOfficeDailySalesRow extends BackOfficeReportRow {
  date: string;
}

export interface BackOfficeSalesPeriodTotal {
  currency: Sale["currency"];
  tickets: number;
  grossSales: number;
  refunds: number;
  discounts: number;
  netCollected: number;
}

export function salesPeriodTotals(sales: readonly Sale[]): BackOfficeSalesPeriodTotal[] {
  const totals = new Map<Sale["currency"], BackOfficeSalesPeriodTotal>();
  for (const sale of sales) {
    const total = totals.get(sale.currency) || {
      currency: sale.currency,
      tickets: 0,
      grossSales: 0,
      refunds: 0,
      discounts: 0,
      netCollected: 0
    };
    if (sale.status !== "refunded") total.tickets += 1;
    total.grossSales += sale.subtotal;
    total.refunds += sale.refundedAmount || 0;
    total.discounts += sale.discount + sale.lines.reduce((sum, line) => sum + (line.discount || 0), 0);
    total.netCollected += Math.max(0, sale.total - (sale.refundedAmount || 0));
    totals.set(sale.currency, total);
  }
  return Array.from(totals.values()).sort((a, b) => a.currency.localeCompare(b.currency));
}

export function filterSalesByEmployee(
  sales: readonly Sale[],
  employeeId: number | "unassigned" | null
) {
  if (employeeId === null) return sales;
  if (employeeId === "unassigned") return sales.filter((sale) => sale.employeeId == null);
  return sales.filter((sale) => sale.employeeId === employeeId);
}

function netQuantity(line: Sale["lines"][number]) {
  return Math.max(0, line.quantity - (line.refundedQuantity || 0));
}

function netLineAmount(line: Sale["lines"][number], sale: Sale) {
  const quantity = netQuantity(line);
  if (quantity === 0) return 0;
  const originalAmount = line.unitPrice * line.quantity;
  const lineDiscount = Math.min(originalAmount, Math.max(0, line.discount || 0));
  const eligibleAmount = sale.lines.reduce((total, entry) =>
    total + Math.max(0, entry.unitPrice * entry.quantity - (entry.discount || 0)), 0
  );
  const allocatedSaleDiscount = eligibleAmount > 0
    ? Math.max(0, sale.discount) * (originalAmount - lineDiscount) / eligibleAmount
    : 0;
  const netAmount = Math.max(0, originalAmount - lineDiscount - allocatedSaleDiscount);
  return netAmount * (quantity / line.quantity);
}

function sortRows(rows: BackOfficeReportRow[]) {
  return rows.sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
}

function markTransaction(rows: Map<string, Set<string>>, key: string, saleId: string, row: BackOfficeReportRow) {
  const saleIds = rows.get(key) || new Set<string>();
  saleIds.add(saleId);
  rows.set(key, saleIds);
  row.transactions = saleIds.size;
}

export function salesByItem(sales: readonly Sale[]) {
  const rows = new Map<string, BackOfficeReportRow>();
  const saleIdsByRow = new Map<string, Set<string>>();
  for (const sale of sales) {
    if (sale.status === "refunded") continue;
    for (const line of sale.lines) {
      const quantity = netQuantity(line);
      if (!quantity) continue;
      const key = `${sale.currency}\u0000${line.name}`;
      const row = rows.get(key) || {
        label: line.name,
        currency: sale.currency,
        quantity: 0,
        transactions: 0,
        amount: 0
      };
      row.quantity += quantity;
      markTransaction(saleIdsByRow, key, sale.id, row);
      row.amount += netLineAmount(line, sale);
      rows.set(key, row);
    }
  }
  return sortRows(Array.from(rows.values()));
}

export function salesByCategory(sales: readonly Sale[], products: readonly Product[]) {
  const categoryByProductId = new Map(products.map((product) => [product.id, product.category]));
  const rows = new Map<string, BackOfficeReportRow>();
  const saleIdsByRow = new Map<string, Set<string>>();
  for (const sale of sales) {
    if (sale.status === "refunded") continue;
    for (const line of sale.lines) {
      const quantity = netQuantity(line);
      if (!quantity) continue;
      const category = line.productId === null
        ? "Sin categoría"
        : categoryByProductId.get(line.productId) || "Sin categoría";
      const key = `${sale.currency}\u0000${category}`;
      const row = rows.get(key) || {
        label: category,
        currency: sale.currency,
        quantity: 0,
        transactions: 0,
        amount: 0
      };
      row.quantity += quantity;
      markTransaction(saleIdsByRow, key, sale.id, row);
      row.amount += netLineAmount(line, sale);
      rows.set(key, row);
    }
  }
  return sortRows(Array.from(rows.values()));
}

export function salesByPaymentType(sales: readonly Sale[]) {
  const rows = new Map<string, BackOfficeReportRow>();
  const saleIdsByRow = new Map<string, Set<string>>();
  for (const sale of sales) {
    if (sale.status === "refunded") continue;
    const payments = sale.payments?.length
      ? sale.payments
      : [{ method: sale.paymentMethod, amount: sale.total }];
    for (const payment of payments) {
      const label = payment.method || "Sin especificar";
      const key = `${sale.currency}\u0000${label}`;
      const row = rows.get(key) || {
        label,
        currency: sale.currency,
        quantity: 0,
        transactions: 0,
        amount: 0
      };
      row.quantity += 1;
      markTransaction(saleIdsByRow, key, sale.id, row);
      row.amount += payment.amount;
      rows.set(key, row);
    }
  }
  return sortRows(Array.from(rows.values()));
}

export function salesByEmployee(sales: readonly Sale[]) {
  const rows = new Map<string, BackOfficeReportRow>();
  const saleIdsByRow = new Map<string, Set<string>>();
  for (const sale of sales) {
    if (sale.status === "refunded") continue;
    const employeeId = sale.employeeId ?? "unassigned";
    const label = sale.employeeName || "Sin empleado registrado";
    const key = `${sale.currency}\u0000${employeeId}`;
    const row = rows.get(key) || {
      label,
      currency: sale.currency,
      quantity: 0,
      transactions: 0,
      amount: 0
    };
    row.quantity += 1;
    markTransaction(saleIdsByRow, key, sale.id, row);
    row.amount += Math.max(0, sale.total - (sale.refundedAmount || 0));
    rows.set(key, row);
  }
  return sortRows(Array.from(rows.values()));
}

export function salesByDay(sales: readonly Sale[]): BackOfficeDailySalesRow[] {
  const rows = new Map<string, BackOfficeDailySalesRow>();
  const saleIdsByRow = new Map<string, Set<string>>();
  for (const sale of sales) {
    const date = new Date(sale.createdAt);
    if (Number.isNaN(date.getTime())) continue;
    const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const key = `${dateKey}\u0000${sale.currency}`;
    const row = rows.get(key) || {
      date: dateKey,
      label: dateKey,
      currency: sale.currency,
      quantity: 0,
      transactions: 0,
      amount: 0
    };
    row.quantity += 1;
    markTransaction(saleIdsByRow, key, sale.id, row);
    row.amount += Math.max(0, sale.total - (sale.refundedAmount || 0));
    rows.set(key, row);
  }
  return Array.from(rows.values()).sort((a, b) =>
    a.date.localeCompare(b.date) || a.currency.localeCompare(b.currency)
  );
}

export function salesByModifier(sales: readonly Sale[]) {
  const rows = new Map<string, BackOfficeReportRow>();
  const saleIdsByRow = new Map<string, Set<string>>();
  for (const sale of sales) {
    if (sale.status === "refunded") continue;
    for (const line of sale.lines) {
      const quantity = netQuantity(line);
      if (!quantity) continue;
      for (const modifier of line.modifiers || []) {
        const key = `${sale.currency}\u0000${modifier.name}`;
        const row = rows.get(key) || {
          label: modifier.name,
          currency: sale.currency,
          quantity: 0,
          transactions: 0,
          amount: 0
        };
        row.quantity += quantity;
        markTransaction(saleIdsByRow, key, sale.id, row);
        row.amount += modifier.priceAdjustment * quantity;
        rows.set(key, row);
      }
    }
  }
  return sortRows(Array.from(rows.values()));
}

export function salesByDiscount(sales: readonly Sale[]) {
  const totals = new Map<Sale["currency"], { quantity: number; transactions: number; amount: number }>();
  for (const sale of sales) {
    if (sale.status === "refunded") continue;
    const total = totals.get(sale.currency) || { quantity: 0, transactions: 0, amount: 0 };
    const discount = sale.discount + sale.lines.reduce((sum, line) => sum + (line.discount || 0), 0);
    if (discount > 0) {
      total.quantity += 1;
      total.transactions += 1;
      total.amount += discount;
    }
    totals.set(sale.currency, total);
  }
  return sortRows(Array.from(totals, ([currency, total]) => ({
    label: "Descuentos aplicados",
    currency,
    ...total
  })));
}

export function salesByTax(sales: readonly Sale[]) {
  const totals = new Map<Sale["currency"], { quantity: number; transactions: number; amount: number }>();
  for (const sale of sales) {
    if (sale.status === "refunded") continue;
    const total = totals.get(sale.currency) || { quantity: 0, transactions: 0, amount: 0 };
    total.quantity += 1;
    total.transactions += 1;
    total.amount += sale.tax;
    totals.set(sale.currency, total);
  }
  return sortRows(Array.from(totals, ([currency, total]) => ({
    label: "Impuestos cobrados",
    currency,
    ...total
  })));
}

export function cashSalesByCurrency(sales: readonly Sale[]) {
  const totals = new Map<Sale["currency"], { quantity: number; transactions: number; amount: number }>();
  const saleIdsByCurrency = new Map<Sale["currency"], Set<string>>();
  for (const sale of sales) {
    if (sale.status === "refunded") continue;
    const payments = sale.payments?.length
      ? sale.payments
      : [{ method: sale.paymentMethod, amount: sale.total }];
    for (const payment of payments) {
      if (payment.method.toLowerCase() !== "cash" && payment.method.toLowerCase() !== "efectivo") continue;
      const total = totals.get(sale.currency) || { quantity: 0, transactions: 0, amount: 0 };
      total.quantity += 1;
      const saleIds = saleIdsByCurrency.get(sale.currency) || new Set<string>();
      saleIds.add(sale.id);
      saleIdsByCurrency.set(sale.currency, saleIds);
      total.transactions = saleIds.size;
      total.amount += payment.amount;
      totals.set(sale.currency, total);
    }
  }
  return sortRows(Array.from(totals, ([currency, total]) => ({
    label: "Pagos en efectivo",
    currency,
    ...total
  })));
}
