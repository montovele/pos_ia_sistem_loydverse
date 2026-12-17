import assert from "node:assert/strict";
import test from "node:test";
import type { Product, Sale } from "./types";
import type { BackOfficeProductionDetail, BackOfficeRecipe } from "./backoffice-types";
import {
  filterAndSortTransfers,
  cashSalesByCurrency,
  filterAndSortCategories,
  filterAndSortProducts,
  filterEmployees,
  inventoryMovementLabel,
  filterPurchaseOrders,
  filterSalesByEmployee,
  inventoryValuationAmounts,
  productListMargin,
  readApiJson,
  salesByCategory,
  salesByDiscount,
  salesByDay,
  salesByEmployee,
  salesByItem,
  salesByModifier,
  salesByPaymentType,
  salesByTax,
  salesPeriodTotals,
  summarizeProductionDetail,
  updateProductSelection,
  validatedHttpsUrl
} from "./backoffice-utils";

test("transfer list filters branches and searches annotations and item SKU", () => {
  const transfers = [
    {
      id: 8, source_store_id: 1, source_store_name: "Bodega", destination_store_id: 2,
      destination_store_name: "Centro", reference: "TR-8", notes: "Entrega urgente", status: "dispatched",
      transfer_date: "2026-12-08", created_at: "2026-12-08T10:00:00Z",
      lines: [{ product_name: "Concha", sku: "SKU-88", requested_quantity: 12 }]
    },
    {
      id: 7, source_store_id: 2, source_store_name: "Centro", destination_store_id: 3,
      destination_store_name: "Río", reference: "", notes: "Reposición", status: "received",
      transfer_date: "2026-12-07", created_at: "2026-12-07T10:00:00Z",
      lines: [{ product_name: "Bolillo", sku: "SKU-77", requested_quantity: 4 }]
    }
  ];

  assert.deepEqual(filterAndSortTransfers(transfers, {
    query: "urgente", status: "all", sourceStoreId: 1, destinationStoreId: 2,
    sortBy: "date", sortOrder: "desc"
  }).map((transfer) => transfer.id), [8]);
  assert.deepEqual(filterAndSortTransfers(transfers, {
    query: "sku-77", status: "received", sourceStoreId: null, destinationStoreId: 3,
    sortBy: "quantity", sortOrder: "asc"
  }).map((transfer) => transfer.id), [7]);
});

test("inventory movement labels distinguish recovered dismantled components and reversals", () => {
  assert.equal(inventoryMovementLabel("disassembly_output"), "Desmontaje · componentes");
  assert.equal(inventoryMovementLabel("disassembly_consumption"), "Desmontaje · consumo");
  assert.equal(inventoryMovementLabel("production_reversal"), "Reversión");
});

test("production statistics group quantities by unit and calculate net inventory impact and cost coverage", () => {
  const detail: BackOfficeProductionDetail = {
    id: 12,
    transactionId: 12,
    recipeId: 1,
    productId: 1,
    productName: "Bolillo",
    quantity: 2,
    itemCount: 2,
    notes: "",
    createdAt: "2026-12-14T20:00:00.000Z",
    storeId: 2,
    storeName: "Panaderia Manà",
    operationType: "production",
    status: "completed",
    reversedAt: null,
    reversalReason: "",
    items: [
      { id: 1, recipeId: 1, productId: 1, productName: "Bolillo", sku: "10104", quantity: 2, unitCost: 5, currency: "MXN" },
      { id: 2, recipeId: 2, productId: 2, productName: "Bolillo Batch", sku: "10226", quantity: 0.3, unitCost: null, currency: null }
    ],
    producedItems: [],
    ingredients: [
      { productId: 2, productName: "Bolillo Batch", sku: "10226", quantity: 0.2, unitCost: 10, currency: "MXN" },
      { productId: 3, productName: "Harina", sku: "10142", quantity: 0.1, unitCost: null, currency: null }
    ],
    movements: [
      { id: 1, productId: 1, productName: "Bolillo", unitCode: "piece", movementType: "production_output", quantity: 2, reason: "", employeeName: "Ana", createdAt: "2026-12-14T20:00:00.000Z" },
      { id: 2, productId: 2, productName: "Bolillo Batch", unitCode: "kg", movementType: "production_output", quantity: 0.3, reason: "", employeeName: "Ana", createdAt: "2026-12-14T20:00:00.000Z" },
      { id: 3, productId: 2, productName: "Bolillo Batch", unitCode: "kg", movementType: "production_consumption", quantity: -0.2, reason: "", employeeName: "Ana", createdAt: "2026-12-14T20:00:00.000Z" },
      { id: 4, productId: 3, productName: "Harina", unitCode: "kg", movementType: "production_consumption", quantity: -0.1, reason: "", employeeName: "Ana", createdAt: "2026-12-14T20:00:00.000Z" }
    ]
  };
  const recipes: BackOfficeRecipe[] = [
    { id: 1, productId: 1, productName: "Bolillo", unitCode: "piece", yieldQuantity: 1, packageUnitCode: "", packageFactor: 1, active: 1, ingredients: [] },
    { id: 2, productId: 2, productName: "Bolillo Batch", unitCode: "kg", yieldQuantity: 10, packageUnitCode: "", packageFactor: 1, active: 1, ingredients: [] }
  ];
  const products: Product[] = [
    { id: 1, name: "Bolillo", sku: "10104", price: 0, category: null, color1: "", color2: "", stock: 0, unitCode: "piece" },
    { id: 2, name: "Bolillo Batch", sku: "10226", price: 0, category: null, color1: "", color2: "", stock: 0, unitCode: "kg" },
    { id: 3, name: "Harina", sku: "10142", price: 0, category: null, color1: "", color2: "", stock: 0, unitCode: "kg" }
  ];

  const statistics = summarizeProductionDetail(detail, recipes, products);
  assert.deepEqual(statistics.outputQuantities, [
    { unitCode: "kg", quantity: 0.3 },
    { unitCode: "piece", quantity: 2 }
  ]);
  assert.deepEqual(statistics.ingredientQuantities, [{ unitCode: "kg", quantity: 0.30000000000000004 }]);
  assert.equal(statistics.outputProductCount, 2);
  assert.equal(statistics.ingredientProductCount, 2);
  assert.equal(statistics.incomingMovementCount, 2);
  assert.equal(statistics.outgoingMovementCount, 2);
  assert.deepEqual(
    Object.fromEntries(statistics.inventoryImpact.map((impact) => [impact.productId, impact.net])),
    { 1: 2, 2: 0.09999999999999998, 3: -0.1 }
  );
  assert.deepEqual(statistics.outputCostCoverage, { priced: 1, total: 2 });
  assert.deepEqual(statistics.ingredientCostCoverage, { priced: 1, total: 2 });
  assert.deepEqual(statistics.costsByCurrency, [{
    currency: "MXN",
    outputEstimated: 10,
    ingredientsEstimated: 2,
    outputCostedLines: 1,
    ingredientCostedLines: 1
  }]);
});

test("community links require an explicit credential-free HTTPS URL", () => {
  assert.equal(validatedHttpsUrl("https://community.example.com/pos"), "https://community.example.com/pos");
  assert.equal(validatedHttpsUrl(""), null);
  assert.equal(validatedHttpsUrl("http://community.example.com"), null);
  assert.equal(validatedHttpsUrl("javascript:alert(1)"), null);
  assert.equal(validatedHttpsUrl("https://user:pass@community.example.com"), null);
});

test("API report errors handle HTML 404 pages without leaking JSON parse errors", async () => {
  await assert.rejects(
    readApiJson(new Response("<!DOCTYPE html>", {
      status: 404,
      headers: { "content-type": "text/html" }
    }), "No se pudo cargar el informe"),
    /ruta API .*HTTP 404.*backend o el proxy/
  );
  await assert.rejects(
    readApiJson(new Response("<!DOCTYPE html>", {
      headers: { "content-type": "text/html" }
    }), "No se pudo cargar el informe"),
    /HTML o contenido no JSON/
  );
  await assert.rejects(
    readApiJson(new Response(JSON.stringify({ error: "Rango inválido." }), {
      status: 400,
      headers: { "content-type": "application/json" }
    }), "No se pudo cargar el informe"),
    /Rango inválido/
  );
});

test("purchase orders can be searched and filtered by status and supplier", () => {
  const orders = [
    {
      id: 21, supplier_id: 4, supplier_name: "Café Norte", reference: "AB-21",
      status: "sent", notes: "Urgente", lines: [{ product_name: "Grano tostado" }]
    },
    {
      id: 22, supplier_id: 7, supplier_name: "Distribuidora Sur", reference: "CD-22",
      status: "draft", notes: "", lines: [{ product_name: "Leche entera" }]
    }
  ];

  assert.deepEqual(filterPurchaseOrders(orders, {
    query: "grano tostado", status: "sent", supplierId: 4
  }), [orders[0]]);
  assert.deepEqual(filterPurchaseOrders(orders, {
    query: "", status: "draft", supplierId: null
  }), [orders[1]]);
  assert.deepEqual(filterPurchaseOrders(orders, {
    query: "", status: "sent", supplierId: 7
  }), []);
});

test("employee list searches store assignments and filters role, status, and branch", () => {
  const employees = [
    { id: 1, name: "Ana", username: "ana", role: "cashier", active: 1, storeIds: [2], accessRoleName: "Ventas" },
    { id: 2, name: "Luis", username: "luis", role: "cashier", active: 0, storeIds: [3] },
    { id: 3, name: "Admin", username: "admin", role: "admin", active: 1, storeIds: [] },
    { id: 4, name: "Unassigned", username: "unassigned", role: "cashier", active: 1, storeIds: [] }
  ];
  const storeNames = new Map([[2, "Bodega"], [3, "Centro"]]);
  const filters = { query: "", role: "all", status: "all" as const, storeId: "all" as const, storeNames };

  assert.deepEqual(filterEmployees(employees, { ...filters, query: "Ventas" }).map(({ id }) => id), [1]);
  assert.deepEqual(filterEmployees(employees, { ...filters, query: "bodega" }).map(({ id }) => id), [1]);
  assert.deepEqual(filterEmployees(employees, {
    ...filters, role: "cashier", status: "active", storeId: 2
  }).map(({ id }) => id), [1]);
  assert.deepEqual(filterEmployees(employees, {
    ...filters, status: "inactive"
  }).map(({ id }) => id), [2]);
  assert.deepEqual(filterEmployees(employees, {
    ...filters, storeId: "unassigned"
  }).map(({ id }) => id), [4]);
  assert.deepEqual(filterEmployees(employees, {
    ...filters, storeId: 2
  }).map(({ id }) => id), [1, 3]);
});

const sampleSale: Sale = {
  id: "sale-1",
  receiptNumber: "R-001",
  currency: "MXN",
  lines: [{
    saleLineId: 1,
    productId: 10,
    name: "Café",
    quantity: 2,
    unitPrice: 28,
    discount: 4,
    refundedQuantity: 1,
    modifiers: [{ optionId: 1, name: "Leche extra", priceAdjustment: 5 }],
    variant: { variantId: 2, name: "Grande", sku: "", priceAdjustment: 3 }
  }],
  subtotal: 56,
  discount: 4,
  tax: 3.84,
  total: 51.84,
  paymentMethod: "Cash",
  payments: [
    { method: "Cash", amount: 25, cashReceived: 30, changeGiven: 5 },
    { method: "Card", amount: 20.68, cashReceived: null, changeGiven: 0 }
  ],
  status: "partially_refunded",
  createdAt: "2026-12-03T10:00:00.000Z"
};

test("sales by item and category exclude refunded quantities and allocate discounts", () => {
  assert.deepEqual(salesByItem([sampleSale]), [{
    label: "Café",
    currency: "MXN",
    quantity: 1,
    transactions: 1,
    amount: 24
  }]);
  assert.deepEqual(salesByCategory([sampleSale], [{
    id: 10, name: "Café", price: 20, category: "Bebidas",
    color1: "#ffffff", color2: "#000000", stock: 5
  }]), [{
    label: "Bebidas",
    currency: "MXN",
    quantity: 1,
    transactions: 1,
    amount: 24
  }]);

  const repeatedItem = {
    ...sampleSale,
    lines: [...sampleSale.lines, { ...sampleSale.lines[0], saleLineId: 2 }]
  };
  assert.equal(salesByItem([repeatedItem])[0].transactions, 1);
});

test("payment, modifier, discount, tax, and cash reports retain source currencies", () => {
  assert.deepEqual(salesByPaymentType([sampleSale]).map(({ label, amount }) => [label, amount]), [
    ["Cash", 25],
    ["Card", 20.68]
  ]);
  assert.deepEqual(salesByModifier([sampleSale]).map(({ label, quantity, amount }) => [label, quantity, amount]), [
    ["Leche extra", 1, 5]
  ]);
  assert.equal(salesByDiscount([sampleSale])[0].amount, 8);
  assert.equal(salesByTax([sampleSale])[0].amount, 3.84);
  assert.deepEqual(cashSalesByCurrency([sampleSale]).map(({ currency, amount }) => [currency, amount]), [
    ["MXN", 25]
  ]);
  const legacySale = { ...sampleSale, payments: undefined, total: 40 };
  assert.equal(cashSalesByCurrency([legacySale])[0].amount, 40);
});

test("sales by employee separates identities and subtracts recorded refunds", () => {
  const rows = salesByEmployee([
    { ...sampleSale, employeeId: 7, employeeName: "Ana", total: 100, refundedAmount: 25 },
    { ...sampleSale, id: "sale-2", employeeId: 7, employeeName: "Ana", total: 30 },
    { ...sampleSale, id: "sale-3", employeeId: 8, employeeName: "Luis", currency: "USD", total: 5 },
    { ...sampleSale, id: "sale-4", employeeId: null, employeeName: null, total: 20 }
  ]);
  assert.deepEqual(rows, [
    { label: "Ana", currency: "MXN", quantity: 2, transactions: 2, amount: 105 },
    { label: "Sin empleado registrado", currency: "MXN", quantity: 1, transactions: 1, amount: 20 },
    { label: "Luis", currency: "USD", quantity: 1, transactions: 1, amount: 5 }
  ]);
  assert.deepEqual(salesByEmployee([{ ...sampleSale, status: "refunded", employeeId: 7, employeeName: "Ana" }]), []);
});

test("employee filters distinguish individual employees and unassigned sales", () => {
  const sales = [
    { ...sampleSale, employeeId: 7, employeeName: "Ana" },
    { ...sampleSale, id: "sale-2", employeeId: 8, employeeName: "Luis" },
    { ...sampleSale, id: "sale-3", employeeId: null, employeeName: null }
  ];
  assert.deepEqual(filterSalesByEmployee(sales, null), sales);
  assert.deepEqual(filterSalesByEmployee(sales, 7).map((sale) => sale.id), ["sale-1"]);
  assert.deepEqual(filterSalesByEmployee(sales, "unassigned").map((sale) => sale.id), ["sale-3"]);
});

test("daily sales separate currencies and subtract refunds from collected totals", () => {
  const firstDay = new Date(2026, 11, 3, 10);
  const sameDay = new Date(2026, 11, 3, 14);
  const nextDay = new Date(2026, 11, 4, 10);
  const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  assert.deepEqual(salesByDay([
    { ...sampleSale, createdAt: firstDay.toISOString(), total: 100, refundedAmount: 25 },
    { ...sampleSale, id: "sale-2", createdAt: sameDay.toISOString(), total: 20 },
    { ...sampleSale, id: "sale-3", createdAt: sameDay.toISOString(), currency: "USD", total: 8 },
    { ...sampleSale, id: "sale-4", createdAt: sameDay.toISOString(), total: 40, refundedAmount: 40 },
    { ...sampleSale, id: "sale-5", createdAt: nextDay.toISOString(), total: 5 }
  ]), [
    { date: dateKey(firstDay), label: dateKey(firstDay), currency: "MXN", quantity: 3, transactions: 3, amount: 95 },
    { date: dateKey(sameDay), label: dateKey(sameDay), currency: "USD", quantity: 1, transactions: 1, amount: 8 },
    { date: dateKey(nextDay), label: dateKey(nextDay), currency: "MXN", quantity: 1, transactions: 1, amount: 5 }
  ]);
});

test("sales period totals separate currencies and subtract refunds from collected totals", () => {
  assert.deepEqual(salesPeriodTotals([
    { ...sampleSale, subtotal: 56, total: 51.84, refundedAmount: 10 },
    { ...sampleSale, id: "sale-2", currency: "USD", subtotal: 20, total: 22, discount: 2, refundedAmount: 0 },
    { ...sampleSale, id: "sale-3", status: "refunded", subtotal: 30, total: 32, refundedAmount: 32 }
  ]), [
    { currency: "MXN", tickets: 1, grossSales: 86, refunds: 42, discounts: 16, netCollected: 41.84 },
    { currency: "USD", tickets: 1, grossSales: 20, refunds: 0, discounts: 6, netCollected: 22 }
  ]);
});

test("fully refunded sales do not appear in sales aggregates", () => {
  const refunded = { ...sampleSale, status: "refunded" as const };
  assert.deepEqual(salesByItem([refunded]), []);
  assert.deepEqual(salesByPaymentType([refunded]), []);
  assert.deepEqual(salesByTax([refunded]), []);
});

test("item list filters tracked stock, category, and search, then sorts usable costs", () => {
  const products: Product[] = [
    { id: 1, name: "Café", sku: "CAF", price: 20, category: "Bebidas", color1: "#fff", color2: "#000", stock: 12, trackStock: true },
    { id: 2, name: "Té", sku: "TE", price: 15, category: "Bebidas", color1: "#fff", color2: "#000", stock: 0, trackStock: true },
    { id: 3, name: "Pastel variable", price: 0, variablePrice: true, category: null, color1: "#fff", color2: "#000", stock: 0, trackStock: false },
    { id: 4, name: "Taza", sku: "TAZ", price: 25, category: "Accesorios", color1: "#fff", color2: "#000", stock: 30, trackStock: true }
  ];
  const costs = new Map([
    [1, { unitCost: 5, currency: "MXN" as const }],
    [2, { unitCost: 8, currency: "MXN" as const }],
    [4, { unitCost: 10, currency: "USD" as const }]
  ]);
  const options = {
    query: "",
    category: null,
    stockFilter: "all" as const,
    costs,
    currency: "MXN" as const,
    sortBy: "name" as const,
    sortOrder: "asc" as const,
    lowStockThreshold: 15
  };

  assert.deepEqual(filterAndSortProducts(products, { ...options, query: "CAFÉ", category: "Bebidas" }).map(({ id }) => id), [1]);
  assert.deepEqual(filterAndSortProducts(products, { ...options, stockFilter: "low" }).map(({ id }) => id), [1, 2]);
  assert.deepEqual(filterAndSortProducts(products, { ...options, stockFilter: "out" }).map(({ id }) => id), [2]);
  assert.deepEqual(filterAndSortProducts(products, { ...options, category: "" }).map(({ id }) => id), [3]);
  assert.deepEqual(filterAndSortProducts(products, { ...options, sortBy: "cost" }).map(({ id }) => id), [1, 2, 3, 4]);
  assert.equal(productListMargin(products[0], costs.get(1), "MXN"), 75);
  assert.equal(productListMargin(products[3], costs.get(4), "MXN"), null);
});

test("item list bulk selection updates filtered items without clearing hidden selections", () => {
  assert.deepEqual(updateProductSelection([1, 8], [1, 2, 3], true), [1, 8, 2, 3]);
  assert.deepEqual(updateProductSelection([1, 8, 2, 3], [1, 2, 3], false), [8]);
});

test("inventory valuation excludes negative stock and only compares compatible currencies", () => {
  assert.deepEqual(inventoryValuationAmounts({
    quantity: 3, unitCost: 4, currency: "MXN", salePrice: 10, variablePrice: false
  }, "MXN"), {
    inventoryValue: 12, salesValue: 30, potentialProfit: 18, margin: 60
  });
  assert.deepEqual(inventoryValuationAmounts({
    quantity: 3, unitCost: 4, currency: "MXN", salePrice: 10, variablePrice: false
  }, "USD"), {
    inventoryValue: 12, salesValue: 30, potentialProfit: null, margin: null
  });
  assert.deepEqual(inventoryValuationAmounts({
    quantity: -2, unitCost: 4, currency: "MXN", salePrice: 10, variablePrice: false
  }, "MXN"), {
    inventoryValue: null, salesValue: null, potentialProfit: null, margin: null
  });
  assert.deepEqual(inventoryValuationAmounts({
    quantity: 3, unitCost: 4, currency: "MXN", salePrice: null, variablePrice: true
  }, "MXN"), {
    inventoryValue: 12, salesValue: null, potentialProfit: null, margin: null
  });
});

test("category list filters names and sorts consistently by name or product count", () => {
  const categories = [
    { name: "Bebidas", count: 2 },
    { name: "Café", count: 0 },
    { name: "Pan", count: 2 }
  ];
  assert.deepEqual(
    filterAndSortCategories(categories, { query: "BEB", sortBy: "name", sortOrder: "asc" }).map(({ name }) => name),
    ["Bebidas"]
  );
  assert.deepEqual(
    filterAndSortCategories(categories, { query: "", sortBy: "count", sortOrder: "asc" }).map(({ name }) => name),
    ["Café", "Bebidas", "Pan"]
  );
  assert.deepEqual(
    filterAndSortCategories(categories, { query: "", sortBy: "name", sortOrder: "desc" }).map(({ name }) => name),
    ["Pan", "Café", "Bebidas"]
  );
});
