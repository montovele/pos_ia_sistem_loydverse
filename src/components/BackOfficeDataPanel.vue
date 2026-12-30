<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, toRefs, watch } from "vue";
import type { Sale } from "../types";
import type {
  BackOfficeInventoryCountType,
  BackOfficeKitchenPrinter,
  BackOfficeAccessRole,
  BackOfficePaymentMethodState,
  BackOfficeRecipe,
  BackOfficeTimeClockQuery,
  BackOfficeViewEvents,
  BackOfficeViewProps
} from "../backoffice-types";
import type { BackOfficeReportRow } from "../backoffice-utils";
import { findBackOfficePage } from "../backoffice-catalog";
import { downloadBlob, downloadCsvRows, escapeCsvCell as sharedCsvCell, serializeCsvRows } from "../export-utils";
import BackOfficeSearchSelect from "./BackOfficeSearchSelect.vue";
import {
  isValidQuantity,
  getMeasurementUnit,
  PACKAGE_UNITS,
  PRODUCT_UNITS,
  formatQuantity,
  measurementUnitLabel,
  quantityStep
} from "../measurement-units";
import LoyverseIntegrationPanel from "./LoyverseIntegrationPanel.vue";
import McpApprovalsPanel from "./McpApprovalsPanel.vue";
import McpMetricsPanel from "./McpMetricsPanel.vue";
import ProductionWorkflowPanel from "./ProductionWorkflowPanel.vue";
import {
  filterAndSortTransfers,
  filterAndSortCategories,
  filterAndSortProducts,
  filterEmployees,
  inventoryMovementLabel,
  filterSalesByEmployee,
  inventoryValuationAmounts,
  productListMargin,
  filterPurchaseOrders,
  readApiJson,
  salesByItem,
  salesPeriodTotals,
  salesByPaymentType,
  salesByTax,
  updateProductSelection,
  summarizeProductionDetail
} from "../backoffice-utils";
import type {
  ProductCategoryListSort,
  ProductListSort as ItemListSort,
  ProductListStockFilter
} from "../backoffice-utils";

type CurrencyCode = Sale["currency"];
type SalesSummaryMetric = "grossSales" | "refunds" | "discounts" | "netSales" | "grossProfit";
type SalesSummaryColumn = "date" | "currency" | "tickets" | "grossSales" | "refunds" | "discounts" | "netSales" |
  "costOfGoods" | "grossProfit" | "margin" | "tax";
interface DailySalesSummaryRow {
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
interface SalesSummaryTotal {
  currency: CurrencyCode;
  tickets: number;
  grossSales: number;
  refunds: number;
  discounts: number;
  netSales: number;
  netCollected: number;
  costOfGoods: number | null;
  grossProfit: number | null;
  tax: number;
  revenue: number;
}
type SalesByItemGrouping = "hour" | "day" | "week" | "month" | "quarter" | "year";
type SalesByItemSort = "name" | "reference" | "category" | "quantity" | "itemsRefunded" | "grossSales" |
  "refunds" | "discounts" | "netSales" | "costOfGoods" | "grossProfit" | "margin" | "tax";
type SalesByItemColumn = SalesByItemSort | "currency";
interface SalesByItemRow {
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
interface SalesByItemDailyRow {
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
type SalesByItemTopProduct = Pick<SalesByItemRow, "name" | "currency" | "quantity" | "netSales">;
type SalesByCategorySort = "category" | "quantity" | "itemsRefunded" | "grossSales" | "refunds" |
  "discounts" | "netSales" | "costOfGoods" | "grossProfit" | "margin" | "tax";
type SalesByCategoryColumn = SalesByCategorySort | "currency";
interface SalesByCategoryRow {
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
type SalesByEmployeeSort = "employee" | "grossSales" | "refunds" | "discounts" |
  "netSales" | "receipts" | "averageSale";
interface SalesByEmployeeRow {
  employeeId: number | null;
  employee: string;
  currency: CurrencyCode;
  grossSales: number;
  refunds: number;
  discounts: number;
  netSales: number;
  receipts: number;
  averageSale: number;
  tips: number | null;
  customersRegistered: number | null;
}
interface SalesByPaymentTypeRow {
  paymentType: string;
  currency: CurrencyCode;
  paymentTransactions: number;
  paymentsAmount: number;
  refundTransactions: number;
  refundsAmount: number;
  netAmount: number;
}
interface SalesByPaymentTypeTotal {
  currency: CurrencyCode;
  paymentTransactions: number;
  paymentsAmount: number;
  refundTransactions: number;
  refundsAmount: number;
  netAmount: number;
}
type SalesByModifierSort = "modifier" | "quantity" | "itemsRefunded" | "grossSales" | "refunds" | "netSales";
type SalesByModifierColumn = SalesByModifierSort | "currency";
interface SalesByModifierRow {
  modifier: string;
  currency: CurrencyCode;
  quantity: number;
  itemsRefunded: number;
  grossSales: number;
  refunds: number;
  netSales: number;
}
type SalesByDiscountSort = "discount" | "applications" | "amount";
interface SalesByDiscountRow {
  discount: string;
  currency: CurrencyCode;
  applications: number;
  amount: number;
}
interface SalesByDiscountTotal {
  currency: CurrencyCode;
  applications: number;
  amount: number;
}
type SalesByTaxSort = "taxName" | "taxRate" | "taxableSales" | "taxAmount";
interface SalesByTaxRow {
  taxName: string;
  taxRate: number | null;
  currency: CurrencyCode;
  taxableSales: number | null;
  taxAmount: number;
}
interface SalesByTaxTotal {
  currency: CurrencyCode;
  taxableSales: number;
  nonTaxableSales: number;
  totalNetSales: number;
  unclassifiedSales: number;
  taxAmount: number;
}
interface CashDrawerRow {
  shiftId: number;
  storeId: number;
  storeName: string;
  employeeId: number | null;
  employeeName: string;
  currency: CurrencyCode;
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
interface CashDrawerPaymentTotal { method: string; amount: number }
interface CashDrawerMovement {
  id: number;
  type: "cash_in" | "cash_out";
  amount: number;
  reason: string;
  createdAt: string;
  employeeName: string;
}
interface CashDrawerDetail extends CashDrawerRow {
  paymentTotals: CashDrawerPaymentTotal[];
  refundPaymentTotals: CashDrawerPaymentTotal[];
  movements: CashDrawerMovement[];
}
type ReceiptEventType = "sale" | "refund";
type ReceiptFilterType = "all" | ReceiptEventType;
interface ReceiptReportRow {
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
  lines: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
    refundedQuantity: number;
    variant: string | null;
    modifiers: string[];
  }>;
  payments: Array<{ method: string; amount: number }>;
}
interface ReceiptsReportPayload {
  rows: ReceiptReportRow[];
  total: number;
  counts: { all: number; sales: number; refunds: number };
  page: number;
  limit: number;
}
type InventoryHistoryMovementRow = {
  id: number;
  adjustment_id: number | null;
  product_id: number;
  product_name: string;
  sku: string;
  unit_code: string | null;
  stock_after: number | null;
  variant_id: number | null;
  variant_name: string | null;
  store_id: number;
  store_name: string;
  user_id: number | null;
  user_name: string | null;
  movement_type: string;
  quantity: number;
  reason: string | null;
  created_at: string;
};
type InventoryHistoryReceiptRow = {
  id: number;
  product_id: number;
  product_name: string;
  sku: string;
  quantity: number;
  unit_cost: number | null;
  currency: CurrencyCode | null;
  unit_code: string | null;
  stock_after: number | null;
  supplier: string;
  reference: string;
  store_id: number;
  store_name: string;
  user_id: number | null;
  received_by: string | null;
  created_at: string;
};
type InventoryHistoryPage<T> = { rows: T[]; total: number; page: number; limit: number; reasons?: string[] };
const salesSummaryColumnOptions: Array<{ key: SalesSummaryColumn; label: string }> = [
  { key: "date", label: "Fecha" },
  { key: "currency", label: "Moneda" },
  { key: "tickets", label: "Tickets" },
  { key: "grossSales", label: "Ventas brutas" },
  { key: "refunds", label: "Reembolsos" },
  { key: "discounts", label: "Descuentos" },
  { key: "netSales", label: "Ventas netas" },
  { key: "costOfGoods", label: "Costo de los bienes" },
  { key: "grossProfit", label: "Beneficio bruto" },
  { key: "margin", label: "Margen" },
  { key: "tax", label: "Impuestos" }
];
const modifierSalesColumnOptions: Array<{ key: SalesByModifierColumn; label: string }> = [
  { key: "modifier", label: "Modificador" },
  { key: "quantity", label: "Cantidad vendida" },
  { key: "grossSales", label: "Ventas brutas" },
  { key: "itemsRefunded", label: "Cantidad reembolsada" },
  { key: "refunds", label: "Reembolsos" },
  { key: "netSales", label: "Ventas netas" },
  { key: "currency", label: "Moneda" }
];
const props = withDefaults(defineProps<BackOfficeViewProps>(), {
  products: () => [],
  categories: () => [],
  categoryColors: () => [],
  sales: () => [],
  discounts: () => [],
  customers: () => [],
  employees: () => [],
  suppliers: () => [],
  purchaseOrders: () => [],
  transfers: () => [],
  inventoryReceipts: () => [],
  inventoryMovements: () => [],
  inventoryAdjustments: () => [],
  inventoryValuation: () => [],
  inventoryCount: () => ({
    current: null,
    detail: null,
    detailLoading: false,
    detailError: "",
    history: [],
    loading: false,
    actionLoading: false,
    error: ""
  }),
  modifiers: () => [],
  stores: () => [],
  posSessions: () => [],
  appErrorLogs: () => []
});
const emit = defineEmits<BackOfficeViewEvents>();
const customerCsvInput = ref<HTMLInputElement | null>(null);
const {
  pageId, products, categoryColorsError, sales, customers, customerDatabaseError, employees, suppliers, purchaseOrders,
  transfers, inventoryReceipts, inventoryMovementsError, inventoryReceiptsError, inventoryCount, modifiers,
  stores, loyaltyConfig, loyaltyHistory, loyaltyHistoryLoading, loyaltyHistoryError, systemCurrency,
  currentStoreId, timeClock, paymentMethods, taxSettings, receiptSettings, openTicketsEnabled,
  openTicketsFeatureLoading, openTicketsFeatureSaving, openTicketsFeatureError,
  posSessions, posSessionsLoading, posSessionsActionLoading, posSessionsError,
  isAdmin, discounts, discountsError, orderTypes
} = toRefs(props);
const { productionPagination, productionDetail, productionDetailLoading, productionDetailError } = toRefs(props);

const paymentMethodOptions = [
  { code: "Cash", label: "Efectivo", description: "Recibido en caja", icon: "$" },
  { code: "Card", label: "Tarjeta", description: "Crédito o débito", icon: "▰" },
  { code: "Other", label: "Otro", description: "Método personalizado", icon: "•••" }
] as const;
const search = ref("");
const employeeRoleFilter = ref<"all" | "admin" | "manager" | "cashier">("all");
const employeeStatusFilter = ref<"all" | "active" | "inactive">("all");
const employeeStoreFilter = ref<number | "all" | "unassigned">("all");
const employeePage = ref(1);
const employeePageSize = 10;
const selectedEmployeeIds = ref<number[]>([]);
const inventoryValuationCategory = ref("all");
const inventoryValuationPage = ref(1);
const inventoryValuationPageSize = 10;
const purchaseOrderStatusFilter = ref("all");
const purchaseOrderSupplierFilter = ref<number | null>(null);
const purchaseOrderPage = ref(1);
const purchaseOrderPageSize = 10;
const supplierPage = ref(1);
const supplierPageSize = 10;
const transferStatusFilter = ref("all");
const transferSourceFilter = ref<number | null>(null);
const transferDestinationFilter = ref<number | null>(null);
const transferSortBy = ref<"date" | "number" | "quantity">("date");
const transferSortOrder = ref<"asc" | "desc">("desc");
const transferPage = ref(1);
const transferPageSize = ref(10);
const transferPageDraft = ref("1");
const transferPageError = ref("");
const selectedTransferId = ref<number | null>(null);
const transferReceiveQuantities = ref<Record<number, number>>({});
const transferReceiptError = ref("");
const selectedStockAdjustmentId = ref<number | null>(null);
const stockAdjustmentReasonFilter = ref("all");
const stockAdjustmentPage = ref(1);
const stockAdjustmentPageSize = 10;
const itemListCategoryFilter = ref<string | null>(null);
const itemListStockFilter = ref<ProductListStockFilter>("all");
const itemListSortBy = ref<ItemListSort>("name");
const itemListSortOrder = ref<"asc" | "desc">("asc");
const itemListPage = ref(1);
const itemListPageSize = ref(10);
const itemListPageDraft = ref("1");
const itemListPageError = ref("");
const itemListLowStockThreshold = 15;
const itemListSelectedProductIds = ref<number[]>([]);
const discountSelectedIds = ref<number[]>([]);
const itemListPrintMode = ref(false);
const categoryListSearch = ref("");
const categoryListSortBy = ref<ProductCategoryListSort>("name");
const categoryListSortOrder = ref<"asc" | "desc">("asc");
const categoryListPage = ref(1);
const categoryListPageSize = ref(10);
function dateInputValue(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function shiftDate(value: string, days: number) {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + days);
  return dateInputValue(date);
}
const reportToday = dateInputValue(new Date());
const dateTo = ref(reportToday);
const dateFrom = ref(shiftDate(reportToday, -29));
const timeClockFrom = ref("");
const timeClockUntil = ref("");
const timeClockStoreFilter = ref<number | "all">("all");
const timeClockEmployeeFilter = ref<number | "all">("all");
const timeClockPage = ref(1);
const timeClockPageSize = ref(10);
const timeClockFilterError = ref("");
const hoursWorkedFrom = ref(shiftDate(reportToday, -29));
const hoursWorkedUntil = ref(reportToday);
const hoursWorkedStoreFilter = ref<number | "all">("all");
const hoursWorkedEmployeeFilter = ref<number | "all">("all");
const hoursWorkedPage = ref(1);
const hoursWorkedPageSize = ref(10);
const hoursWorkedFilterError = ref("");
const timeClockManualOpen = ref(false);
const timeClockManualPending = ref(false);
const timeClockManualError = ref("");
const timeClockManualForm = ref({
  userId: 0,
  storeId: currentStoreId.value ?? 0,
  clockedInAt: "",
  clockedOutAt: ""
});
const inventoryHistoryDateTo = ref(reportToday);
const inventoryHistoryDateFrom = ref(shiftDate(reportToday, -29));
const inventoryHistoryStoreSelection = ref(props.isAdmin ? "all" : String(props.currentStoreId ?? ""));
const inventoryHistoryEmployeeSelection = ref("all");
const inventoryHistoryReason = ref("all");
const inventoryHistoryPageSize = ref(10);
const inventoryHistoryPage = ref(1);
const inventoryReceiptHistoryPage = ref(1);
const inventoryHistoryRows = ref<InventoryHistoryMovementRow[]>([]);
const inventoryHistoryTypes = ref<string[]>([]);
const inventoryHistoryTotal = ref(0);
const inventoryHistoryLoading = ref(false);
const inventoryHistoryError = ref("");
const inventoryReceiptHistoryRows = ref<InventoryHistoryReceiptRow[]>([]);
const inventoryReceiptHistoryTotal = ref(0);
const inventoryReceiptHistoryLoading = ref(false);
const inventoryReceiptHistoryError = ref("");
const inventoryHistoryExporting = ref<"movements" | "receipts" | null>(null);
const summaryTimeRange = ref<"full-day" | "custom">("full-day");
const summaryTimeFrom = ref("09:00");
const summaryTimeTo = ref("17:00");
const summaryGrouping = ref<"day" | "week">("day");
const summaryChartType = ref<"bar" | "area">("bar");
const summaryMetric = ref<SalesSummaryMetric>("grossSales");
const summaryRows = ref<DailySalesSummaryRow[]>([]);
const summaryTopProducts = ref<Array<{ name: string; quantity: number; revenue: number; currency: CurrencyCode }>>([]);
const itemSalesRows = ref<SalesByItemRow[]>([]);
const itemSalesDailyRows = ref<SalesByItemDailyRow[]>([]);
const itemSalesTopProducts = ref<SalesByItemTopProduct[]>([]);
const itemSalesTotal = ref(0);
const itemSalesPage = ref(1);
const itemSalesPageSize = ref(10);
const itemSalesSortBy = ref<SalesByItemSort>("netSales");
const itemSalesSortOrder = ref<"asc" | "desc">("desc");
const itemSalesVisibleColumns = ref<SalesByItemColumn[]>([
  "name", "category", "quantity", "netSales", "costOfGoods", "grossProfit", "currency"
]);
const itemSalesGrouping = ref<SalesByItemGrouping>("day");
const itemSalesMetric = ref<"netSales" | "grossProfit">("netSales");
const itemSalesChartType = ref<"bar" | "line" | "pie">("bar");
const itemSalesPageDraft = ref("1");
const categorySalesRows = ref<SalesByCategoryRow[]>([]);
const categorySalesTotal = ref(0);
const categorySalesPage = ref(1);
const categorySalesPageSize = ref(10);
const categorySalesSortBy = ref<SalesByCategorySort>("category");
const categorySalesSortOrder = ref<"asc" | "desc">("asc");
const categorySalesPageDraft = ref("1");
const categorySalesVisibleColumns = ref<SalesByCategoryColumn[]>([
  "category", "quantity", "netSales", "costOfGoods", "grossProfit", "currency"
]);
const employeeSalesRows = ref<SalesByEmployeeRow[]>([]);
const employeeSalesTotal = ref(0);
const employeeSalesPage = ref(1);
const employeeSalesPageSize = ref(10);
const employeeSalesSortBy = ref<SalesByEmployeeSort>("employee");
const employeeSalesSortOrder = ref<"asc" | "desc">("asc");
const employeeSalesPageDraft = ref("1");
const paymentTypeSalesRows = ref<SalesByPaymentTypeRow[]>([]);
const paymentTypeSalesTotals = ref<SalesByPaymentTypeTotal[]>([]);
const modifierSalesRows = ref<SalesByModifierRow[]>([]);
const modifierSalesTotal = ref(0);
const modifierSalesPage = ref(1);
const modifierSalesPageSize = ref(10);
const modifierSalesSortBy = ref<SalesByModifierSort>("netSales");
const modifierSalesSortOrder = ref<"asc" | "desc">("desc");
const modifierSalesPageDraft = ref("1");
const modifierSalesVisibleColumns = ref<SalesByModifierColumn[]>([
  "modifier", "quantity", "grossSales", "currency"
]);
const discountSalesRows = ref<SalesByDiscountRow[]>([]);
const discountSalesTotals = ref<SalesByDiscountTotal[]>([]);
const discountSalesTotal = ref(0);
const discountSalesPage = ref(1);
const discountSalesPageSize = ref(10);
const discountSalesSortBy = ref<SalesByDiscountSort>("amount");
const discountSalesSortOrder = ref<"asc" | "desc">("desc");
const discountSalesPageDraft = ref("1");
const taxSalesRows = ref<SalesByTaxRow[]>([]);
const taxSalesTotals = ref<SalesByTaxTotal[]>([]);
const taxSalesTotal = ref(0);
const taxSalesPage = ref(1);
const taxSalesPageSize = ref(10);
const taxSalesSortBy = ref<SalesByTaxSort>("taxName");
const taxSalesSortOrder = ref<"asc" | "desc">("asc");
const taxSalesPageDraft = ref("1");
const cashDrawerRows = ref<CashDrawerRow[]>([]);
const cashDrawerTotal = ref(0);
const cashDrawerPage = ref(1);
const cashDrawerPageSize = ref(10);
const cashDrawerPageDraft = ref("1");
const cashDrawerDetail = ref<CashDrawerDetail | null>(null);
const cashDrawerDetailLoading = ref(false);
const cashDrawerDetailError = ref("");
const cashDrawerExporting = ref(false);
const receiptRows = ref<ReceiptReportRow[]>([]);
const receiptCounts = ref({ all: 0, sales: 0, refunds: 0 });
const receiptTotal = ref(0);
const receiptPage = ref(1);
const receiptPageSize = ref(10);
const receiptPageDraft = ref("1");
const receiptType = ref<ReceiptFilterType>("all");
const receiptDetail = ref<ReceiptReportRow | null>(null);
const summaryVisibleColumns = ref<SalesSummaryColumn[]>(salesSummaryColumnOptions.map(({ key }) => key));
const summaryTablePage = ref(1);
const summaryTablePageSize = ref(10);
const reportSales = ref<Sale[]>([...props.sales]);
const reportSalesLoading = ref(false);
const reportSalesError = ref("");
const reportStoreIds = ref<number[]>(props.currentStoreId === null ? [] : [props.currentStoreId]);
let reportSalesAbortController: AbortController | null = null;
let itemSalesExportAbortController: AbortController | null = null;
let categorySalesExportAbortController: AbortController | null = null;
let employeeSalesExportAbortController: AbortController | null = null;
let paymentTypeSalesExportAbortController: AbortController | null = null;
let modifierSalesExportAbortController: AbortController | null = null;
let discountSalesExportAbortController: AbortController | null = null;
let taxSalesExportAbortController: AbortController | null = null;
let cashDrawerExportAbortController: AbortController | null = null;
let cashDrawerDetailAbortController: AbortController | null = null;
function isSaleRecord(value: unknown): value is Sale {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.id === "string" &&
    typeof record.receiptNumber === "string" &&
    typeof record.createdAt === "string" &&
    Array.isArray(record.lines) &&
    (record.currency === "MXN" || record.currency === "USD");
}
function isDailySalesSummaryRow(value: unknown): value is DailySalesSummaryRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.date === "string" &&
    (row.currency === "MXN" || row.currency === "USD") &&
    ["tickets", "grossSales", "refunds", "discounts", "netSales", "tax", "revenue", "uncostedQuantity"]
      .every((key) => typeof row[key] === "number" && Number.isFinite(row[key])) &&
    (row.costOfGoods === null || (typeof row.costOfGoods === "number" && Number.isFinite(row.costOfGoods))) &&
    (row.grossProfit === null || (typeof row.grossProfit === "number" && Number.isFinite(row.grossProfit))) &&
    (row.margin === null || (typeof row.margin === "number" && Number.isFinite(row.margin)));
}
function isSalesSummaryProduct(value: unknown): value is { name: string; quantity: number; revenue: number; currency: CurrencyCode } {
  if (typeof value !== "object" || value === null) return false;
  const product = value as Record<string, unknown>;
  return typeof product.name === "string" &&
    typeof product.quantity === "number" && Number.isFinite(product.quantity) &&
    typeof product.revenue === "number" && Number.isFinite(product.revenue) &&
    (product.currency === "MXN" || product.currency === "USD");
}
function isSalesByItemRow(value: unknown): value is SalesByItemRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return (row.productId === null || (typeof row.productId === "number" && Number.isSafeInteger(row.productId))) &&
    typeof row.reference === "string" && typeof row.name === "string" && typeof row.category === "string" &&
    (row.currency === "MXN" || row.currency === "USD") &&
    ["quantity", "itemsRefunded", "grossSales", "refunds", "discounts", "netSales", "tax"]
      .every((key) => typeof row[key] === "number" && Number.isFinite(row[key])) &&
    (row.costOfGoods === null || (typeof row.costOfGoods === "number" && Number.isFinite(row.costOfGoods))) &&
    (row.grossProfit === null || (typeof row.grossProfit === "number" && Number.isFinite(row.grossProfit))) &&
    (row.margin === null || (typeof row.margin === "number" && Number.isFinite(row.margin)));
}
function isSalesByItemTopProduct(value: unknown): value is SalesByItemTopProduct {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.name === "string" && (row.currency === "MXN" || row.currency === "USD") &&
    ["quantity", "netSales"].every((key) => typeof row[key] === "number" && Number.isFinite(row[key]));
}
function isSalesByItemDailyRow(value: unknown): value is SalesByItemDailyRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.date === "string" && (row.currency === "MXN" || row.currency === "USD") &&
    ["quantity", "itemsRefunded", "grossSales", "refunds", "discounts", "netSales", "tax", "uncostedQuantity"]
      .every((key) => typeof row[key] === "number" && Number.isFinite(row[key])) &&
    typeof row.uncostedQuantity === "number" && Number.isFinite(row.uncostedQuantity) &&
    (row.costOfGoods === null || (typeof row.costOfGoods === "number" && Number.isFinite(row.costOfGoods))) &&
    (row.grossProfit === null || (typeof row.grossProfit === "number" && Number.isFinite(row.grossProfit))) &&
    (row.margin === null || (typeof row.margin === "number" && Number.isFinite(row.margin)));
}
function isSalesByCategoryRow(value: unknown): value is SalesByCategoryRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.category === "string" && (row.currency === "MXN" || row.currency === "USD") &&
    ["quantity", "itemsRefunded", "grossSales", "refunds", "discounts", "netSales", "tax"]
      .every((key) => typeof row[key] === "number" && Number.isFinite(row[key])) &&
    (row.costOfGoods === null || (typeof row.costOfGoods === "number" && Number.isFinite(row.costOfGoods))) &&
    (row.grossProfit === null || (typeof row.grossProfit === "number" && Number.isFinite(row.grossProfit))) &&
    (row.margin === null || (typeof row.margin === "number" && Number.isFinite(row.margin)));
}
function isSalesByCategoryPayload(value: unknown): value is { rows: SalesByCategoryRow[]; total: number } {
  if (typeof value !== "object" || value === null) return false;
  const report = value as Record<string, unknown>;
  return Array.isArray(report.rows) && report.rows.every(isSalesByCategoryRow) &&
    typeof report.total === "number" && Number.isSafeInteger(report.total) && report.total >= 0;
}
function isSalesByEmployeeRow(value: unknown): value is SalesByEmployeeRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return (row.employeeId === null || (typeof row.employeeId === "number" && Number.isSafeInteger(row.employeeId))) &&
    typeof row.employee === "string" && (row.currency === "MXN" || row.currency === "USD") &&
    ["grossSales", "refunds", "discounts", "netSales", "receipts", "averageSale"]
      .every((key) => typeof row[key] === "number" && Number.isFinite(row[key])) &&
    (row.tips === null || (typeof row.tips === "number" && Number.isFinite(row.tips))) &&
    (row.customersRegistered === null ||
      (typeof row.customersRegistered === "number" && Number.isFinite(row.customersRegistered)));
}
function isSalesByEmployeePayload(value: unknown): value is { rows: SalesByEmployeeRow[]; total: number } {
  if (typeof value !== "object" || value === null) return false;
  const report = value as Record<string, unknown>;
  return Array.isArray(report.rows) && report.rows.every(isSalesByEmployeeRow) &&
    typeof report.total === "number" && Number.isSafeInteger(report.total) && report.total >= 0;
}
function isSalesByPaymentTypeRow(value: unknown): value is SalesByPaymentTypeRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.paymentType === "string" && (row.currency === "MXN" || row.currency === "USD") &&
    ["paymentTransactions", "paymentsAmount", "refundTransactions", "refundsAmount", "netAmount"]
      .every((key) => typeof row[key] === "number" && Number.isFinite(row[key]));
}
function isSalesByPaymentTypeTotal(value: unknown): value is SalesByPaymentTypeTotal {
  if (typeof value !== "object" || value === null) return false;
  const total = value as Record<string, unknown>;
  return (total.currency === "MXN" || total.currency === "USD") &&
    ["paymentTransactions", "paymentsAmount", "refundTransactions", "refundsAmount", "netAmount"]
      .every((key) => typeof total[key] === "number" && Number.isFinite(total[key]));
}
function isSalesByModifierRow(value: unknown): value is SalesByModifierRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.modifier === "string" && (row.currency === "MXN" || row.currency === "USD") &&
    ["quantity", "itemsRefunded", "grossSales", "refunds", "netSales"]
      .every((key) => typeof row[key] === "number" && Number.isFinite(row[key]));
}
function isSalesByModifierPayload(value: unknown): value is { rows: SalesByModifierRow[]; total: number } {
  if (typeof value !== "object" || value === null) return false;
  const report = value as Record<string, unknown>;
  return Array.isArray(report.rows) && report.rows.every(isSalesByModifierRow) &&
    typeof report.total === "number" && Number.isSafeInteger(report.total) && report.total >= 0;
}
function isSalesByDiscountRow(value: unknown): value is SalesByDiscountRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.discount === "string" && (row.currency === "MXN" || row.currency === "USD") &&
    ["applications", "amount"].every((key) => typeof row[key] === "number" && Number.isFinite(row[key]));
}
function isSalesByDiscountTotal(value: unknown): value is SalesByDiscountTotal {
  if (typeof value !== "object" || value === null) return false;
  const total = value as Record<string, unknown>;
  return (total.currency === "MXN" || total.currency === "USD") &&
    ["applications", "amount"].every((key) => typeof total[key] === "number" && Number.isFinite(total[key]));
}
function isSalesByDiscountPayload(value: unknown): value is {
  rows: SalesByDiscountRow[];
  totals: SalesByDiscountTotal[];
  total: number;
} {
  if (typeof value !== "object" || value === null) return false;
  const report = value as Record<string, unknown>;
  return Array.isArray(report.rows) && report.rows.every(isSalesByDiscountRow) &&
    Array.isArray(report.totals) && report.totals.every(isSalesByDiscountTotal) &&
    typeof report.total === "number" && Number.isSafeInteger(report.total) && report.total >= 0;
}
function isSalesByTaxRow(value: unknown): value is SalesByTaxRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.taxName === "string" &&
    (row.taxRate === null || (typeof row.taxRate === "number" && Number.isFinite(row.taxRate))) &&
    (row.currency === "MXN" || row.currency === "USD") &&
    (row.taxableSales === null || (typeof row.taxableSales === "number" && Number.isFinite(row.taxableSales))) &&
    typeof row.taxAmount === "number" && Number.isFinite(row.taxAmount);
}
function isSalesByTaxTotal(value: unknown): value is SalesByTaxTotal {
  if (typeof value !== "object" || value === null) return false;
  const total = value as Record<string, unknown>;
  return (total.currency === "MXN" || total.currency === "USD") &&
    ["taxableSales", "nonTaxableSales", "totalNetSales", "unclassifiedSales", "taxAmount"]
      .every((key) => typeof total[key] === "number" && Number.isFinite(total[key]));
}
function isSalesByTaxPayload(value: unknown): value is {
  rows: SalesByTaxRow[];
  totals: SalesByTaxTotal[];
  total: number;
} {
  if (typeof value !== "object" || value === null) return false;
  const report = value as Record<string, unknown>;
  return Array.isArray(report.rows) && report.rows.every(isSalesByTaxRow) &&
    Array.isArray(report.totals) && report.totals.every(isSalesByTaxTotal) &&
    typeof report.total === "number" && Number.isSafeInteger(report.total) && report.total >= 0;
}
function isCashDrawerRow(value: unknown): value is CashDrawerRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.shiftId === "number" && Number.isSafeInteger(row.shiftId) &&
    typeof row.storeId === "number" && Number.isSafeInteger(row.storeId) &&
    typeof row.storeName === "string" &&
    (row.employeeId === null || (typeof row.employeeId === "number" && Number.isSafeInteger(row.employeeId))) &&
    typeof row.employeeName === "string" &&
    (row.currency === "MXN" || row.currency === "USD") &&
    (row.status === "open" || row.status === "closed") &&
    typeof row.openedAt === "string" &&
    (row.closedAt === null || typeof row.closedAt === "string") &&
    typeof row.closeReason === "string" &&
    ["openingCash", "cashSales", "cashRefunds", "cashIn", "cashOut", "expectedCash", "grossSales", "refunds", "discounts", "netSales"]
      .every((key) => typeof row[key] === "number" && Number.isFinite(row[key])) &&
    (row.countedCash === null || (typeof row.countedCash === "number" && Number.isFinite(row.countedCash))) &&
    (row.difference === null || (typeof row.difference === "number" && Number.isFinite(row.difference)));
}
function isCashDrawerPaymentTotal(value: unknown): value is CashDrawerPaymentTotal {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.method === "string" && typeof row.amount === "number" && Number.isFinite(row.amount);
}
function isCashDrawerMovement(value: unknown): value is CashDrawerMovement {
  if (typeof value !== "object" || value === null) return false;
  const movement = value as Record<string, unknown>;
  return typeof movement.id === "number" && Number.isSafeInteger(movement.id) &&
    (movement.type === "cash_in" || movement.type === "cash_out") &&
    typeof movement.amount === "number" && Number.isFinite(movement.amount) &&
    typeof movement.reason === "string" && typeof movement.createdAt === "string" &&
    typeof movement.employeeName === "string";
}
function isCashDrawerReportPayload(value: unknown): value is {
  rows: CashDrawerRow[];
  total: number;
  page: number;
  limit: number;
} {
  if (typeof value !== "object" || value === null) return false;
  const report = value as Record<string, unknown>;
  return Array.isArray(report.rows) && report.rows.every(isCashDrawerRow) &&
    typeof report.total === "number" && Number.isSafeInteger(report.total) && report.total >= 0 &&
    typeof report.page === "number" && Number.isSafeInteger(report.page) &&
    typeof report.limit === "number" && Number.isSafeInteger(report.limit);
}
function isCashDrawerDetail(value: unknown): value is CashDrawerDetail {
  if (!isCashDrawerRow(value)) return false;
  const detail = value as Record<string, unknown>;
  return Array.isArray(detail.paymentTotals) && detail.paymentTotals.every(isCashDrawerPaymentTotal) &&
    Array.isArray(detail.refundPaymentTotals) && detail.refundPaymentTotals.every(isCashDrawerPaymentTotal) &&
    Array.isArray(detail.movements) && detail.movements.every(isCashDrawerMovement);
}
function isSalesByPaymentTypePayload(value: unknown): value is {
  rows: SalesByPaymentTypeRow[];
  totals: SalesByPaymentTypeTotal[];
} {
  if (typeof value !== "object" || value === null) return false;
  const report = value as Record<string, unknown>;
  return Array.isArray(report.rows) && report.rows.every(isSalesByPaymentTypeRow) &&
    Array.isArray(report.totals) && report.totals.every(isSalesByPaymentTypeTotal);
}
function isReceiptReportRow(value: unknown): value is ReceiptReportRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && typeof row.saleId === "string" &&
    (row.refundId === null || (typeof row.refundId === "number" && Number.isSafeInteger(row.refundId))) &&
    typeof row.receiptNumber === "string" &&
    (row.originalReceiptNumber === null || typeof row.originalReceiptNumber === "string") &&
    (row.type === "sale" || row.type === "refund") &&
    typeof row.createdAt === "string" &&
    typeof row.storeId === "number" && Number.isSafeInteger(row.storeId) &&
    typeof row.storeName === "string" &&
    (row.employeeId === null || (typeof row.employeeId === "number" && Number.isSafeInteger(row.employeeId))) &&
    typeof row.employeeName === "string" && typeof row.customerName === "string" &&
    (row.currency === "MXN" || row.currency === "USD") &&
    ["subtotal", "discount", "tax"].every((key) => typeof row[key] === "number" && Number.isFinite(row[key])) &&
    typeof row.total === "number" && Number.isFinite(row.total) &&
    typeof row.orderType === "string" && typeof row.status === "string" &&
    typeof row.paymentMethod === "string" &&
    Array.isArray(row.lines) && row.lines.every((line) => {
      if (typeof line !== "object" || line === null) return false;
      const item = line as Record<string, unknown>;
      return typeof item.name === "string" &&
        ["quantity", "unitPrice", "refundedQuantity"].every((key) =>
          typeof item[key] === "number" && Number.isFinite(item[key])) &&
        (item.variant === null || typeof item.variant === "string") &&
        Array.isArray(item.modifiers) && item.modifiers.every((modifier) => typeof modifier === "string");
    }) &&
    Array.isArray(row.payments) && row.payments.every((payment) => {
      if (typeof payment !== "object" || payment === null) return false;
      const item = payment as Record<string, unknown>;
      return typeof item.method === "string" && typeof item.amount === "number" && Number.isFinite(item.amount);
    });
}
function isReceiptsReportPayload(value: unknown): value is ReceiptsReportPayload {
  if (typeof value !== "object" || value === null) return false;
  const report = value as Record<string, unknown>;
  if (!Array.isArray(report.rows) || !report.rows.every(isReceiptReportRow) ||
    typeof report.total !== "number" || !Number.isSafeInteger(report.total) || report.total < 0 ||
    typeof report.page !== "number" || !Number.isSafeInteger(report.page) ||
    typeof report.limit !== "number" || !Number.isSafeInteger(report.limit) ||
    typeof report.counts !== "object" || report.counts === null) return false;
  const counts = report.counts as Record<string, unknown>;
  return ["all", "sales", "refunds"].every((key) =>
    typeof counts[key] === "number" && Number.isSafeInteger(counts[key]) && counts[key] >= 0);
}
function isSalesByItemExportPayload(value: unknown): value is { rows: SalesByItemRow[]; total: number } {
  if (typeof value !== "object" || value === null) return false;
  const report = value as Record<string, unknown>;
  return Array.isArray(report.rows) && report.rows.every(isSalesByItemRow) &&
    typeof report.total === "number" && Number.isSafeInteger(report.total) && report.total >= 0;
}
async function loadReportSales() {
  reportSalesAbortController?.abort();
  reportSalesAbortController = null;
  reportSalesLoading.value = false;
  reportSalesError.value = "";
  if (!dateFrom.value || !dateTo.value || !reportStoreIds.value.length) {
    reportSales.value = [];
    reportSalesError.value = "Selecciona un rango de fechas y al menos una sucursal.";
    return;
  }
  if (
    Number.isNaN(Date.parse(`${dateFrom.value}T12:00:00`)) ||
    Number.isNaN(Date.parse(`${dateTo.value}T12:00:00`)) ||
    dateFrom.value > dateTo.value
  ) {
    reportSales.value = [];
    reportSalesError.value = "El rango de fechas no es válido.";
    return;
  }
  if (reportPeriodDays.value > 183) {
    reportSales.value = [];
    reportSalesError.value = "Para comparar periodos, selecciona un rango de hasta 183 días.";
    return;
  }
  const params = new URLSearchParams({
    from: previousPeriodFrom.value,
    to: dateTo.value,
    storeIds: reportStoreIds.value.join(",")
  });
  const controller = new AbortController();
  reportSalesAbortController = controller;
  reportSalesLoading.value = true;
  try {
    const response = await fetch(`/api/sales?${params}`, {
      credentials: "include",
      signal: controller.signal
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const message = typeof payload === "object" && payload !== null && "error" in payload &&
        typeof payload.error === "string"
        ? payload.error
        : `No se pudieron cargar los tickets del periodo (HTTP ${response.status}).`;
      throw new Error(message);
    }
    if (!Array.isArray(payload) || !payload.every(isSaleRecord)) {
      throw new Error("El servidor devolvió datos de ventas con formato no válido.");
    }
    reportSales.value = payload;
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSales.value = [];
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudieron cargar los tickets del periodo.";
  } finally {
    if (reportSalesAbortController === controller) {
      reportSalesLoading.value = false;
      reportSalesAbortController = null;
    }
  }
}
function salesByItemParams(page: number, limit: number) {
  const params = new URLSearchParams({
    from: dateFrom.value,
    to: dateTo.value,
    storeIds: reportStoreIds.value.join(","),
    page: String(page),
    limit: String(limit),
    sortBy: itemSalesSortBy.value,
    sortOrder: itemSalesSortOrder.value,
    grouping: itemSalesGrouping.value
  });
  if (search.value.trim()) params.set("search", search.value.trim());
  if (employeeFilter.value === "unassigned") {
    params.set("employeeId", "unassigned");
  } else if (typeof employeeFilter.value === "number") {
    params.set("employeeId", String(employeeFilter.value));
  }
  if (summaryTimeRange.value === "custom") {
    params.set("timeFrom", summaryTimeFrom.value);
    params.set("timeTo", summaryTimeTo.value);
  }
  return params;
}
async function loadSalesByItem() {
  reportSalesAbortController?.abort();
  reportSalesAbortController = null;
  reportSalesLoading.value = false;
  reportSalesError.value = "";
  itemSalesRows.value = [];
  itemSalesDailyRows.value = [];
  itemSalesTopProducts.value = [];
  itemSalesTotal.value = 0;
  if (!dateFrom.value || !dateTo.value || !reportStoreIds.value.length) {
    reportSalesError.value = "Selecciona un rango de fechas y al menos una sucursal.";
    return;
  }
  if (
    Number.isNaN(Date.parse(`${dateFrom.value}T12:00:00`)) ||
    Number.isNaN(Date.parse(`${dateTo.value}T12:00:00`)) ||
    dateFrom.value > dateTo.value
  ) {
    reportSalesError.value = "El rango de fechas no es válido.";
    return;
  }
  if (reportPeriodDays.value > 1830) {
    reportSalesError.value = "Para este informe, selecciona un rango de hasta cinco años.";
    return;
  }
  if (!isItemSalesGroupingAllowed(itemSalesGrouping.value, reportPeriodDays.value)) {
    reportSalesError.value = "La agrupación seleccionada no está disponible para este rango de fechas.";
    return;
  }
  if (summaryTimeRange.value === "custom" &&
    (!/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeFrom.value) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeTo.value) ||
      summaryTimeFrom.value >= summaryTimeTo.value)) {
    reportSalesError.value = "Selecciona un horario válido con hora inicial anterior a la final.";
    return;
  }

  const controller = new AbortController();
  reportSalesAbortController = controller;
  reportSalesLoading.value = true;
  try {
    const response = await fetch(`/api/reports/sales-by-item?${salesByItemParams(itemSalesPage.value, itemSalesPageSize.value)}`, {
      credentials: "include",
      signal: controller.signal
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const message = typeof payload === "object" && payload !== null && "error" in payload &&
        typeof payload.error === "string"
        ? payload.error
        : `No se pudo cargar el informe de ventas por artículo (HTTP ${response.status}).`;
      throw new Error(message);
    }
    if (typeof payload !== "object" || payload === null) {
      throw new Error("El servidor devolvió un informe de ventas por artículo con formato no válido.");
    }
    const report = payload as Record<string, unknown>;
    if (!Array.isArray(report.rows) || !report.rows.every(isSalesByItemRow) ||
      !Array.isArray(report.topProducts) || !report.topProducts.every(isSalesByItemTopProduct) ||
      !Array.isArray(report.daily) || !report.daily.every(isSalesByItemDailyRow) ||
      typeof report.total !== "number" || !Number.isSafeInteger(report.total) || report.total < 0) {
      throw new Error("El servidor devolvió datos de ventas por artículo con formato no válido.");
    }
    const lastPage = Math.max(1, Math.ceil(report.total / itemSalesPageSize.value));
    if (itemSalesPage.value > lastPage) {
      itemSalesPage.value = lastPage;
      return;
    }
    itemSalesRows.value = report.rows;
    itemSalesTopProducts.value = report.topProducts;
    itemSalesDailyRows.value = report.daily;
    itemSalesTotal.value = report.total;
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo cargar el informe de ventas por artículo.";
  } finally {
    if (reportSalesAbortController === controller) {
      reportSalesLoading.value = false;
      reportSalesAbortController = null;
    }
  }
}
function salesByCategoryParams(page: number, limit: number) {
  const params = new URLSearchParams({
    from: dateFrom.value,
    to: dateTo.value,
    storeIds: reportStoreIds.value.join(","),
    page: String(page),
    limit: String(limit),
    sortBy: categorySalesSortBy.value,
    sortOrder: categorySalesSortOrder.value
  });
  if (search.value.trim()) params.set("search", search.value.trim());
  if (employeeFilter.value === "unassigned") {
    params.set("employeeId", "unassigned");
  } else if (typeof employeeFilter.value === "number") {
    params.set("employeeId", String(employeeFilter.value));
  }
  if (summaryTimeRange.value === "custom") {
    params.set("timeFrom", summaryTimeFrom.value);
    params.set("timeTo", summaryTimeTo.value);
  }
  return params;
}
async function loadSalesByCategory() {
  reportSalesAbortController?.abort();
  reportSalesAbortController = null;
  reportSalesLoading.value = false;
  reportSalesError.value = "";
  categorySalesRows.value = [];
  categorySalesTotal.value = 0;
  if (!dateFrom.value || !dateTo.value || !reportStoreIds.value.length) {
    reportSalesError.value = "Selecciona un rango de fechas y al menos una sucursal.";
    return;
  }
  if (
    Number.isNaN(Date.parse(`${dateFrom.value}T12:00:00`)) ||
    Number.isNaN(Date.parse(`${dateTo.value}T12:00:00`)) ||
    dateFrom.value > dateTo.value
  ) {
    reportSalesError.value = "El rango de fechas no es válido.";
    return;
  }
  if (reportPeriodDays.value > 1830) {
    reportSalesError.value = "Para este informe, selecciona un rango de hasta cinco años.";
    return;
  }
  if (summaryTimeRange.value === "custom" &&
    (!/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeFrom.value) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeTo.value) ||
      summaryTimeFrom.value >= summaryTimeTo.value)) {
    reportSalesError.value = "Selecciona un horario válido con hora inicial anterior a la final.";
    return;
  }

  const controller = new AbortController();
  reportSalesAbortController = controller;
  reportSalesLoading.value = true;
  try {
    const response = await fetch(`/api/reports/sales-by-category?${salesByCategoryParams(categorySalesPage.value, categorySalesPageSize.value)}`, {
      credentials: "include",
      signal: controller.signal
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const message = typeof payload === "object" && payload !== null && "error" in payload &&
        typeof payload.error === "string"
        ? payload.error
        : `No se pudo cargar el informe de ventas por categoría (HTTP ${response.status}).`;
      throw new Error(message);
    }
    if (!isSalesByCategoryPayload(payload)) {
      throw new Error("El servidor devolvió datos de ventas por categoría con formato no válido.");
    }
    const lastPage = Math.max(1, Math.ceil(payload.total / categorySalesPageSize.value));
    if (categorySalesPage.value > lastPage) {
      categorySalesPage.value = lastPage;
      return;
    }
    categorySalesRows.value = payload.rows;
    categorySalesTotal.value = payload.total;
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo cargar el informe de ventas por categoría.";
  } finally {
    if (reportSalesAbortController === controller) {
      reportSalesLoading.value = false;
      reportSalesAbortController = null;
    }
  }
}
function salesByEmployeeParams(page: number, limit: number) {
  const params = new URLSearchParams({
    from: dateFrom.value,
    to: dateTo.value,
    storeIds: reportStoreIds.value.join(","),
    page: String(page),
    limit: String(limit),
    sortBy: employeeSalesSortBy.value,
    sortOrder: employeeSalesSortOrder.value
  });
  if (search.value.trim()) params.set("search", search.value.trim());
  if (employeeFilter.value === "unassigned") {
    params.set("employeeId", "unassigned");
  } else if (typeof employeeFilter.value === "number") {
    params.set("employeeId", String(employeeFilter.value));
  }
  if (summaryTimeRange.value === "custom") {
    params.set("timeFrom", summaryTimeFrom.value);
    params.set("timeTo", summaryTimeTo.value);
  }
  return params;
}
async function loadSalesByEmployee() {
  reportSalesAbortController?.abort();
  reportSalesAbortController = null;
  reportSalesLoading.value = false;
  reportSalesError.value = "";
  employeeSalesRows.value = [];
  employeeSalesTotal.value = 0;
  if (!dateFrom.value || !dateTo.value || !reportStoreIds.value.length) {
    reportSalesError.value = "Selecciona un rango de fechas y al menos una sucursal.";
    return;
  }
  if (
    Number.isNaN(Date.parse(`${dateFrom.value}T12:00:00`)) ||
    Number.isNaN(Date.parse(`${dateTo.value}T12:00:00`)) ||
    dateFrom.value > dateTo.value
  ) {
    reportSalesError.value = "El rango de fechas no es válido.";
    return;
  }
  if (reportPeriodDays.value > 1830) {
    reportSalesError.value = "Para este informe, selecciona un rango de hasta cinco años.";
    return;
  }
  if (summaryTimeRange.value === "custom" &&
    (!/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeFrom.value) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeTo.value) ||
      summaryTimeFrom.value >= summaryTimeTo.value)) {
    reportSalesError.value = "Selecciona un horario válido con hora inicial anterior a la final.";
    return;
  }

  const controller = new AbortController();
  reportSalesAbortController = controller;
  reportSalesLoading.value = true;
  try {
    const response = await fetch(`/api/reports/sales-by-employee?${salesByEmployeeParams(employeeSalesPage.value, employeeSalesPageSize.value)}`, {
      credentials: "include",
      signal: controller.signal
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const message = typeof payload === "object" && payload !== null && "error" in payload &&
        typeof payload.error === "string"
        ? payload.error
        : `No se pudo cargar el informe de ventas por empleado (HTTP ${response.status}).`;
      throw new Error(message);
    }
    if (!isSalesByEmployeePayload(payload)) {
      throw new Error("El servidor devolvió datos de ventas por empleado con formato no válido.");
    }
    const lastPage = Math.max(1, Math.ceil(payload.total / employeeSalesPageSize.value));
    if (employeeSalesPage.value > lastPage) {
      employeeSalesPage.value = lastPage;
      return;
    }
    employeeSalesRows.value = payload.rows;
    employeeSalesTotal.value = payload.total;
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo cargar el informe de ventas por empleado.";
  } finally {
    if (reportSalesAbortController === controller) {
      reportSalesLoading.value = false;
      reportSalesAbortController = null;
    }
  }
}
function salesByPaymentTypeParams() {
  const params = new URLSearchParams({
    from: dateFrom.value,
    to: dateTo.value,
    storeIds: reportStoreIds.value.join(",")
  });
  if (search.value.trim()) params.set("search", search.value.trim());
  if (employeeFilter.value === "unassigned") {
    params.set("employeeId", "unassigned");
  } else if (typeof employeeFilter.value === "number") {
    params.set("employeeId", String(employeeFilter.value));
  }
  if (summaryTimeRange.value === "custom") {
    params.set("timeFrom", summaryTimeFrom.value);
    params.set("timeTo", summaryTimeTo.value);
  }
  return params;
}
async function loadSalesByPaymentType() {
  reportSalesAbortController?.abort();
  reportSalesAbortController = null;
  reportSalesLoading.value = false;
  reportSalesError.value = "";
  paymentTypeSalesRows.value = [];
  paymentTypeSalesTotals.value = [];
  if (!dateFrom.value || !dateTo.value || !reportStoreIds.value.length) {
    reportSalesError.value = "Selecciona un rango de fechas y al menos una sucursal.";
    return;
  }
  if (
    Number.isNaN(Date.parse(`${dateFrom.value}T12:00:00`)) ||
    Number.isNaN(Date.parse(`${dateTo.value}T12:00:00`)) ||
    dateFrom.value > dateTo.value
  ) {
    reportSalesError.value = "El rango de fechas no es válido.";
    return;
  }
  if (reportPeriodDays.value > 1830) {
    reportSalesError.value = "Para este informe, selecciona un rango de hasta cinco años.";
    return;
  }
  if (summaryTimeRange.value === "custom" &&
    (!/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeFrom.value) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeTo.value) ||
      summaryTimeFrom.value >= summaryTimeTo.value)) {
    reportSalesError.value = "Selecciona un horario válido con hora inicial anterior a la final.";
    return;
  }

  const controller = new AbortController();
  reportSalesAbortController = controller;
  reportSalesLoading.value = true;
  try {
    const response = await fetch(`/api/reports/sales-by-payment-type?${salesByPaymentTypeParams()}`, {
      credentials: "include",
      signal: controller.signal
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const message = typeof payload === "object" && payload !== null && "error" in payload &&
        typeof payload.error === "string"
        ? payload.error
        : `No se pudo cargar el informe de ventas por tipo de pago (HTTP ${response.status}).`;
      throw new Error(message);
    }
    if (!isSalesByPaymentTypePayload(payload)) {
      throw new Error("El servidor devolvió datos de ventas por tipo de pago con formato no válido.");
    }
    paymentTypeSalesRows.value = payload.rows;
    paymentTypeSalesTotals.value = payload.totals;
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo cargar el informe de ventas por tipo de pago.";
  } finally {
    if (reportSalesAbortController === controller) {
      reportSalesLoading.value = false;
      reportSalesAbortController = null;
    }
  }
}
function salesByModifierParams(page = modifierSalesPage.value, limit = modifierSalesPageSize.value) {
  const params = new URLSearchParams({
    from: dateFrom.value,
    to: dateTo.value,
    storeIds: reportStoreIds.value.join(","),
    page: String(page),
    limit: String(limit),
    sortBy: modifierSalesSortBy.value,
    sortOrder: modifierSalesSortOrder.value
  });
  if (search.value.trim()) params.set("search", search.value.trim());
  if (employeeFilter.value === "unassigned") {
    params.set("employeeId", "unassigned");
  } else if (typeof employeeFilter.value === "number") {
    params.set("employeeId", String(employeeFilter.value));
  }
  if (summaryTimeRange.value === "custom") {
    params.set("timeFrom", summaryTimeFrom.value);
    params.set("timeTo", summaryTimeTo.value);
  }
  return params;
}
async function loadSalesByModifier() {
  reportSalesAbortController?.abort();
  reportSalesAbortController = null;
  reportSalesLoading.value = false;
  reportSalesError.value = "";
  modifierSalesRows.value = [];
  modifierSalesTotal.value = 0;
  if (!dateFrom.value || !dateTo.value || !reportStoreIds.value.length) {
    reportSalesError.value = "Selecciona un rango de fechas y al menos una sucursal.";
    return;
  }
  if (Number.isNaN(Date.parse(`${dateFrom.value}T12:00:00`)) ||
    Number.isNaN(Date.parse(`${dateTo.value}T12:00:00`)) || dateFrom.value > dateTo.value) {
    reportSalesError.value = "El rango de fechas no es válido.";
    return;
  }
  if (reportPeriodDays.value > 1830) {
    reportSalesError.value = "Para este informe, selecciona un rango de hasta cinco años.";
    return;
  }
  if (summaryTimeRange.value === "custom" &&
    (!/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeFrom.value) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeTo.value) ||
      summaryTimeFrom.value >= summaryTimeTo.value)) {
    reportSalesError.value = "Selecciona un horario válido con hora inicial anterior a la final.";
    return;
  }

  const controller = new AbortController();
  reportSalesAbortController = controller;
  reportSalesLoading.value = true;
  try {
    const response = await fetch(`/api/reports/sales-by-modifier?${salesByModifierParams()}`, {
      credentials: "include",
      signal: controller.signal
    });
    const payload = await readApiJson(response, "No se pudo cargar el informe de ventas por modificador");
    if (!isSalesByModifierPayload(payload)) {
      throw new Error("El servidor devolvió datos de ventas por modificador con formato no válido.");
    }
    const lastPage = Math.max(1, Math.ceil(payload.total / modifierSalesPageSize.value));
    if (modifierSalesPage.value > lastPage) {
      modifierSalesPage.value = lastPage;
      return;
    }
    modifierSalesRows.value = payload.rows;
    modifierSalesTotal.value = payload.total;
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo cargar el informe de ventas por modificador.";
  } finally {
    if (reportSalesAbortController === controller) {
      reportSalesLoading.value = false;
      reportSalesAbortController = null;
    }
  }
}
function salesByDiscountParams(page = discountSalesPage.value, limit = discountSalesPageSize.value) {
  const params = new URLSearchParams({
    from: dateFrom.value,
    to: dateTo.value,
    storeIds: reportStoreIds.value.join(","),
    page: String(page),
    limit: String(limit),
    sortBy: discountSalesSortBy.value,
    sortOrder: discountSalesSortOrder.value
  });
  if (search.value.trim()) params.set("search", search.value.trim());
  if (employeeFilter.value === "unassigned") {
    params.set("employeeId", "unassigned");
  } else if (typeof employeeFilter.value === "number") {
    params.set("employeeId", String(employeeFilter.value));
  }
  if (summaryTimeRange.value === "custom") {
    params.set("timeFrom", summaryTimeFrom.value);
    params.set("timeTo", summaryTimeTo.value);
  }
  return params;
}
async function loadSalesByDiscount() {
  reportSalesAbortController?.abort();
  reportSalesAbortController = null;
  reportSalesLoading.value = false;
  reportSalesError.value = "";
  discountSalesRows.value = [];
  discountSalesTotals.value = [];
  discountSalesTotal.value = 0;
  if (!dateFrom.value || !dateTo.value || !reportStoreIds.value.length) {
    reportSalesError.value = "Selecciona un rango de fechas y al menos una sucursal.";
    return;
  }
  if (Number.isNaN(Date.parse(`${dateFrom.value}T12:00:00`)) ||
    Number.isNaN(Date.parse(`${dateTo.value}T12:00:00`)) || dateFrom.value > dateTo.value) {
    reportSalesError.value = "El rango de fechas no es válido.";
    return;
  }
  if (reportPeriodDays.value > 1830) {
    reportSalesError.value = "Para este informe, selecciona un rango de hasta cinco años.";
    return;
  }
  if (summaryTimeRange.value === "custom" &&
    (!/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeFrom.value) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeTo.value) ||
      summaryTimeFrom.value >= summaryTimeTo.value)) {
    reportSalesError.value = "Selecciona un horario válido con hora inicial anterior a la final.";
    return;
  }

  const controller = new AbortController();
  reportSalesAbortController = controller;
  reportSalesLoading.value = true;
  try {
    const response = await fetch(`/api/reports/discounts?${salesByDiscountParams()}`, {
      credentials: "include",
      signal: controller.signal
    });
    const payload = await readApiJson(response, "No se pudo cargar el informe de descuentos");
    if (!isSalesByDiscountPayload(payload)) {
      throw new Error("El servidor devolvió datos de descuentos con formato no válido.");
    }
    const lastPage = Math.max(1, Math.ceil(payload.total / discountSalesPageSize.value));
    if (discountSalesPage.value > lastPage) {
      discountSalesPage.value = lastPage;
      return;
    }
    discountSalesRows.value = payload.rows;
    discountSalesTotals.value = payload.totals;
    discountSalesTotal.value = payload.total;
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo cargar el informe de descuentos.";
  } finally {
    if (reportSalesAbortController === controller) {
      reportSalesLoading.value = false;
      reportSalesAbortController = null;
    }
  }
}
function salesByTaxParams(page = taxSalesPage.value, limit = taxSalesPageSize.value) {
  const params = new URLSearchParams({
    from: dateFrom.value,
    to: dateTo.value,
    storeIds: reportStoreIds.value.join(","),
    page: String(page),
    limit: String(limit),
    sortBy: taxSalesSortBy.value,
    sortOrder: taxSalesSortOrder.value
  });
  if (search.value.trim()) params.set("search", search.value.trim());
  if (employeeFilter.value === "unassigned") {
    params.set("employeeId", "unassigned");
  } else if (typeof employeeFilter.value === "number") {
    params.set("employeeId", String(employeeFilter.value));
  }
  if (summaryTimeRange.value === "custom") {
    params.set("timeFrom", summaryTimeFrom.value);
    params.set("timeTo", summaryTimeTo.value);
  }
  return params;
}
async function loadSalesByTax() {
  reportSalesAbortController?.abort();
  reportSalesAbortController = null;
  reportSalesLoading.value = false;
  reportSalesError.value = "";
  taxSalesRows.value = [];
  taxSalesTotals.value = [];
  taxSalesTotal.value = 0;
  if (!dateFrom.value || !dateTo.value || !reportStoreIds.value.length) {
    reportSalesError.value = "Selecciona un rango de fechas y al menos una sucursal.";
    return;
  }
  if (Number.isNaN(Date.parse(`${dateFrom.value}T12:00:00`)) ||
    Number.isNaN(Date.parse(`${dateTo.value}T12:00:00`)) || dateFrom.value > dateTo.value) {
    reportSalesError.value = "El rango de fechas no es válido.";
    return;
  }
  if (reportPeriodDays.value > 1830) {
    reportSalesError.value = "Para este informe, selecciona un rango de hasta cinco años.";
    return;
  }
  if (summaryTimeRange.value === "custom" &&
    (!/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeFrom.value) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeTo.value) ||
      summaryTimeFrom.value >= summaryTimeTo.value)) {
    reportSalesError.value = "Selecciona un horario válido con hora inicial anterior a la final.";
    return;
  }

  const controller = new AbortController();
  reportSalesAbortController = controller;
  reportSalesLoading.value = true;
  try {
    const response = await fetch(`/api/reports/taxes?${salesByTaxParams()}`, {
      credentials: "include",
      signal: controller.signal
    });
    const payload = await readApiJson(response, "No se pudo cargar el informe de impuestos");
    if (!isSalesByTaxPayload(payload)) {
      throw new Error("El servidor devolvió datos de impuestos con formato no válido.");
    }
    const lastPage = Math.max(1, Math.ceil(payload.total / taxSalesPageSize.value));
    if (taxSalesPage.value > lastPage) {
      taxSalesPage.value = lastPage;
      return;
    }
    taxSalesRows.value = payload.rows;
    taxSalesTotals.value = payload.totals;
    taxSalesTotal.value = payload.total;
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo cargar el informe de impuestos.";
  } finally {
    if (reportSalesAbortController === controller) {
      reportSalesLoading.value = false;
      reportSalesAbortController = null;
    }
  }
}
function cashDrawerParams(page = cashDrawerPage.value, limit = cashDrawerPageSize.value) {
  const params = new URLSearchParams({
    from: dateFrom.value,
    to: dateTo.value,
    storeIds: reportStoreIds.value.join(","),
    page: String(page),
    limit: String(limit)
  });
  if (search.value.trim()) params.set("search", search.value.trim());
  if (employeeFilter.value === "unassigned") {
    params.set("employeeId", "unassigned");
  } else if (typeof employeeFilter.value === "number") {
    params.set("employeeId", String(employeeFilter.value));
  }
  return params;
}
async function loadCashDrawerReport() {
  reportSalesAbortController?.abort();
  reportSalesAbortController = null;
  cashDrawerDetailAbortController?.abort();
  cashDrawerDetailAbortController = null;
  cashDrawerDetail.value = null;
  cashDrawerDetailError.value = "";
  reportSalesLoading.value = false;
  reportSalesError.value = "";
  cashDrawerRows.value = [];
  cashDrawerTotal.value = 0;
  if (!dateFrom.value || !dateTo.value || !reportStoreIds.value.length) {
    reportSalesError.value = "Selecciona un rango de fechas y al menos una sucursal.";
    return;
  }
  if (Number.isNaN(Date.parse(`${dateFrom.value}T12:00:00`)) ||
    Number.isNaN(Date.parse(`${dateTo.value}T12:00:00`)) || dateFrom.value > dateTo.value) {
    reportSalesError.value = "El rango de fechas no es válido.";
    return;
  }
  if (reportPeriodDays.value > 1830) {
    reportSalesError.value = "Para este informe, selecciona un rango de hasta cinco años.";
    return;
  }

  const controller = new AbortController();
  reportSalesAbortController = controller;
  reportSalesLoading.value = true;
  try {
    const response = await fetch(`/api/reports/cash-drawer?${cashDrawerParams()}`, {
      credentials: "include",
      signal: controller.signal
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const message = typeof payload === "object" && payload !== null && "error" in payload &&
        typeof payload.error === "string"
        ? payload.error
        : `No se pudo cargar el informe de caja (HTTP ${response.status}).`;
      throw new Error(message);
    }
    if (!isCashDrawerReportPayload(payload)) {
      throw new Error("El servidor devolvió datos de caja con formato no válido.");
    }
    const lastPage = Math.max(1, Math.ceil(payload.total / cashDrawerPageSize.value));
    if (cashDrawerPage.value > lastPage) {
      cashDrawerPage.value = lastPage;
      return;
    }
    cashDrawerRows.value = payload.rows;
    cashDrawerTotal.value = payload.total;
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo cargar el informe de caja.";
  } finally {
    if (reportSalesAbortController === controller) {
      reportSalesLoading.value = false;
      reportSalesAbortController = null;
    }
  }
}
async function openCashDrawerDetail(row: CashDrawerRow) {
  cashDrawerDetailAbortController?.abort();
  const controller = new AbortController();
  cashDrawerDetailAbortController = controller;
  cashDrawerDetail.value = null;
  cashDrawerDetailError.value = "";
  cashDrawerDetailLoading.value = true;
  try {
    const response = await fetch(`/api/reports/cash-drawer/${row.shiftId}`, {
      credentials: "include",
      signal: controller.signal
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const message = typeof payload === "object" && payload !== null && "error" in payload &&
        typeof payload.error === "string"
        ? payload.error
        : `No se pudo cargar el detalle del turno (HTTP ${response.status}).`;
      throw new Error(message);
    }
    if (!isCashDrawerDetail(payload)) {
      throw new Error("El servidor devolvió un detalle de caja con formato no válido.");
    }
    cashDrawerDetail.value = payload;
  } catch (error) {
    if (controller.signal.aborted) return;
    cashDrawerDetailError.value = error instanceof Error
      ? error.message
      : "No se pudo cargar el detalle del turno.";
  } finally {
    if (cashDrawerDetailAbortController === controller) {
      cashDrawerDetailLoading.value = false;
      cashDrawerDetailAbortController = null;
    }
  }
}
function closeCashDrawerDetail() {
  cashDrawerDetailAbortController?.abort();
  cashDrawerDetailAbortController = null;
  cashDrawerDetailLoading.value = false;
  cashDrawerDetail.value = null;
  cashDrawerDetailError.value = "";
}
function clearCashDrawerPrintMode() {
  document.body.classList.remove("cash-drawer-report-printing");
}
function printCashDrawerDetail() {
  if (!cashDrawerDetail.value) return;
  document.body.classList.add("cash-drawer-report-printing");
  window.addEventListener("afterprint", clearCashDrawerPrintMode, { once: true });
  void nextTick(() => window.print());
}
function goToCashDrawerPage() {
  const page = Number(cashDrawerPageDraft.value);
  const pageCount = Math.max(1, Math.ceil(cashDrawerTotal.value / cashDrawerPageSize.value));
  if (!/^[1-9]\d*$/.test(cashDrawerPageDraft.value) ||
    !Number.isSafeInteger(page) || page > pageCount) {
    reportSalesError.value = `Indica una página entre 1 y ${pageCount}.`;
    cashDrawerPageDraft.value = String(cashDrawerPage.value);
    return;
  }
  reportSalesError.value = "";
  cashDrawerPage.value = page;
}
async function downloadCashDrawerCsv() {
  cashDrawerExportAbortController?.abort();
  const controller = new AbortController();
  cashDrawerExportAbortController = controller;
  cashDrawerExporting.value = true;
  reportSalesError.value = "";
  try {
    const rows: CashDrawerRow[] = [];
    const baseParams = cashDrawerParams(1, 100);
    let total = cashDrawerTotal.value;
    if (total > 10000) throw new Error("La exportación de caja admite hasta 10,000 turnos; reduce el periodo.");
    for (let page = 1; rows.length < total; page += 1) {
      const params = new URLSearchParams(baseParams);
      params.set("page", String(page));
      const response = await fetch(`/api/reports/cash-drawer?${params}`, {
        credentials: "include",
        signal: controller.signal
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = typeof payload === "object" && payload !== null && "error" in payload &&
          typeof payload.error === "string"
          ? payload.error
          : `No se pudo exportar el informe de caja (HTTP ${response.status}).`;
        throw new Error(message);
      }
      if (!isCashDrawerReportPayload(payload)) {
        throw new Error("El servidor devolvió datos de exportación de caja con formato no válido.");
      }
      total = payload.total;
      if (total > 10000) throw new Error("La exportación de caja admite hasta 10,000 turnos; reduce el periodo.");
      if (!payload.rows.length && rows.length < total) {
        throw new Error("La exportación de caja quedó incompleta.");
      }
      rows.push(...payload.rows);
    }
    if (!rows.length) return;
    const csv = serializeCsvRows([
      ["Turno", "Sucursal", "Responsable", "Estado", "Apertura", "Cierre", "Motivo del descuadre", "Moneda",
        "Fondo inicial", "Cobros efectivo", "Reembolsos efectivo", "Entradas", "Salidas",
        "Efectivo teórico", "Efectivo contado", "Descuadre", "Ventas brutas",
        "Descuentos", "Reembolsos netos", "Ventas netas"],
      ...rows.map((row) => [
        row.shiftId, row.storeName, row.employeeName, row.status, row.openedAt, row.closedAt || "", row.closeReason,
        row.currency, row.openingCash.toFixed(2), row.cashSales.toFixed(2), row.cashRefunds.toFixed(2),
        row.cashIn.toFixed(2), row.cashOut.toFixed(2), row.expectedCash.toFixed(2),
        row.countedCash === null ? "" : row.countedCash.toFixed(2),
        row.difference === null ? "" : row.difference.toFixed(2),
        row.grossSales.toFixed(2), row.discounts.toFixed(2), row.refunds.toFixed(2), row.netSales.toFixed(2)
      ])
    ]);
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `caja-${dateFrom.value}-${dateTo.value}.csv`);
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo exportar el informe de caja.";
  } finally {
    if (cashDrawerExportAbortController === controller) {
      cashDrawerExportAbortController = null;
      cashDrawerExporting.value = false;
    }
  }
}
function receiptsReportParams(page = receiptPage.value, limit = receiptPageSize.value, exportCsv = false) {
  const params = new URLSearchParams({
    from: dateFrom.value,
    to: dateTo.value,
    storeIds: reportStoreIds.value.join(","),
    type: receiptType.value,
    page: String(page),
    limit: String(limit)
  });
  if (search.value.trim()) params.set("search", search.value.trim());
  if (employeeFilter.value === "unassigned") {
    params.set("employeeId", "unassigned");
  } else if (typeof employeeFilter.value === "number") {
    params.set("employeeId", String(employeeFilter.value));
  }
  if (summaryTimeRange.value === "custom") {
    params.set("timeFrom", summaryTimeFrom.value);
    params.set("timeTo", summaryTimeTo.value);
  }
  if (exportCsv) params.set("export", "csv");
  return params;
}
async function loadReceiptsReport() {
  reportSalesAbortController?.abort();
  reportSalesAbortController = null;
  reportSalesLoading.value = false;
  reportSalesError.value = "";
  receiptRows.value = [];
  receiptCounts.value = { all: 0, sales: 0, refunds: 0 };
  receiptTotal.value = 0;
  if (!dateFrom.value || !dateTo.value || !reportStoreIds.value.length) {
    reportSalesError.value = "Selecciona un rango de fechas y al menos una sucursal.";
    return;
  }
  if (Number.isNaN(Date.parse(`${dateFrom.value}T12:00:00`)) ||
    Number.isNaN(Date.parse(`${dateTo.value}T12:00:00`)) || dateFrom.value > dateTo.value) {
    reportSalesError.value = "El rango de fechas no es válido.";
    return;
  }
  if (reportPeriodDays.value > 1830) {
    reportSalesError.value = "Para este informe, selecciona un rango de hasta cinco años.";
    return;
  }
  if (summaryTimeRange.value === "custom" &&
    (!/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeFrom.value) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeTo.value) ||
      summaryTimeFrom.value >= summaryTimeTo.value)) {
    reportSalesError.value = "Selecciona un horario válido con hora inicial anterior a la final.";
    return;
  }
  const controller = new AbortController();
  reportSalesAbortController = controller;
  reportSalesLoading.value = true;
  try {
    const response = await fetch(`/api/reports/receipts?${receiptsReportParams()}`, {
      credentials: "include",
      signal: controller.signal
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const message = typeof payload === "object" && payload !== null && "error" in payload &&
        typeof payload.error === "string"
        ? payload.error
        : `No se pudieron cargar los recibos (HTTP ${response.status}).`;
      throw new Error(message);
    }
    if (!isReceiptsReportPayload(payload)) {
      throw new Error("El servidor devolvió datos de recibos con formato no válido.");
    }
    receiptRows.value = payload.rows;
    receiptCounts.value = payload.counts;
    receiptTotal.value = payload.total;
    if (receiptPage.value > Math.max(1, Math.ceil(payload.total / receiptPageSize.value))) {
      receiptPage.value = Math.max(1, Math.ceil(payload.total / receiptPageSize.value));
    }
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error ? error.message : "No se pudieron cargar los recibos.";
  } finally {
    if (reportSalesAbortController === controller) {
      reportSalesLoading.value = false;
      reportSalesAbortController = null;
    }
  }
}
const receiptPageCount = computed(() => Math.max(1, Math.ceil(receiptTotal.value / receiptPageSize.value)));
function goToReceiptPage() {
  const page = Number(receiptPageDraft.value);
  if (!/^[1-9]\d*$/.test(receiptPageDraft.value) || !Number.isSafeInteger(page) || page > receiptPageCount.value) {
    reportSalesError.value = `Indica una página entre 1 y ${receiptPageCount.value}.`;
    receiptPageDraft.value = String(receiptPage.value);
    return;
  }
  reportSalesError.value = "";
  receiptPage.value = page;
}
async function exportReceiptsCsv() {
  const controller = new AbortController();
  reportSalesError.value = "";
  try {
    const response = await fetch(`/api/reports/receipts?${receiptsReportParams(1, 10, true)}`, {
      credentials: "include",
      signal: controller.signal
    });
    if (!response.ok) {
      let message = `No se pudieron exportar los recibos (HTTP ${response.status}).`;
      try {
        const payload: unknown = await response.json();
        if (typeof payload === "object" && payload !== null && "error" in payload &&
          typeof payload.error === "string") message = payload.error;
      } catch {
        throw new Error(message);
      }
      throw new Error(message);
    }
    const blob = await response.blob();
    downloadBlob(blob, `recibos-${dateFrom.value}-${dateTo.value}.csv`);
  } catch (error) {
    reportSalesError.value = error instanceof Error ? error.message : "No se pudieron exportar los recibos.";
  }
}
function toggleReportStore(storeId: number, checked: boolean) {
  if (checked && !reportStoreIds.value.includes(storeId)) {
    reportStoreIds.value = [...reportStoreIds.value, storeId];
  } else if (!checked && reportStoreIds.value.includes(storeId) && reportStoreIds.value.length > 1) {
    reportStoreIds.value = reportStoreIds.value.filter((id) => id !== storeId);
  }
}
const employeeFilter = ref<number | "unassigned" | null>(null);
const inventoryCountDrafts = ref<Record<number, string>>({});
const inventoryCountDraftError = ref("");
const inventoryCountCreateOpen = ref(false);
const inventoryCountCreateType = ref<BackOfficeInventoryCountType>("complete");
const inventoryCountCreateNotes = ref("");
const inventoryCountCreateCategory = ref("");
const inventoryCountCreateSupplier = ref<number | null>(null);
const inventoryCountCreateSearch = ref("");
const inventoryCountCreateProductIds = ref<number[]>([]);
const inventoryCountCreateError = ref("");
const inventoryCountHistoryPage = ref(1);
const selectedInventoryCountId = ref<number | null>(null);
const inventoryCountExportError = ref("");
const paymentMethodDraft = ref({ ...props.paymentMethods.enabled });
const loyaltyHistoryCustomerId = ref<number | null>(null);
const customPaymentMethodFormOpen = ref(false);
const customPaymentMethodDraft = ref({
  id: null as number | null,
  name: "",
  type: "other" as "card" | "cheque" | "other",
  active: true,
  allStores: true,
  storeIds: [] as number[]
});
const customPaymentMethodFormError = ref("");
const taxRateDraft = ref(props.taxSettings.rate * 100);
const receiptStoreIdDraft = ref(props.currentStoreId);
const receiptDraft = ref({
  storeId:props.currentStoreId || 0,
  header:"",
  footer:"",
  showCustomer:false,
  showNotes:false,
  showQr:false,
  language:"es" as "es"|"en"
});
const taxFormOpen = ref(false);
const taxDraft = ref({
  id:null as number|null,
  name:"",
  rate:0,
  type:"added" as "added"|"included",
  applyByOrderType:false,
  orderTypes:[] as string[],
  allStores:true,
  storeIds:[] as number[]
});
const rolePermissionDraft = ref({
  manager: [...props.roleActionSettings.roles.manager],
  cashier: [...props.roleActionSettings.roles.cashier]
});
const roleWorkspaceDraft = ref({
  manager: { ...props.roleActionSettings.workspaceAccess.manager },
  cashier: { ...props.roleActionSettings.workspaceAccess.cashier }
});
const posPermissionActions = computed(() => props.roleActionSettings.actions.filter((action) => action.area === "pos"));
const backOfficePermissionActions = computed(() => props.roleActionSettings.actions.filter((action) => action.area === "backoffice"));
const accessRoleFormOpen = ref(false);
const accessRoleSavePending = ref(false);
const accessRoleForm = ref({
  id: null as string | null,
  name: "",
  baseRole: "cashier" as "manager" | "cashier",
  posAccess: true,
  backOfficeAccess: true,
  permissions: [] as string[]
});
const orderTypesDraft = ref(props.orderTypes.join(", "));
const kitchenPrintersDraft = ref<BackOfficeKitchenPrinter[]>(
  props.kitchenPrinters.map(({ name, categoryName }) => ({ name, categoryName }))
);
type RecipeIngredientDraft = { draftId: string; productId: number; quantity: number; unitCode: string };
type ProductionItemDraft = { draftId: string; recipeId: number; quantity: number; unitCode: string };
let draftRowSequence = 0;
function nextDraftRowId(prefix: string) {
  draftRowSequence += 1;
  return `${prefix}-${draftRowSequence}`;
}
function createRecipeIngredientDraft(productId = 0, quantity = 1, unitCode = "piece"): RecipeIngredientDraft {
  return { draftId: nextDraftRowId("ingredient"), productId, quantity, unitCode };
}
function createProductionItemDraft(recipeId = 0, quantity = 1, unitCode = "piece"): ProductionItemDraft {
  return { draftId: nextDraftRowId("production"), recipeId, quantity, unitCode };
}
const recipeDraft = ref({
  id: null as number | null,
  productId: 0,
  yieldQuantity: 1,
  yieldUnitCode: "piece",
  ingredients: [createRecipeIngredientDraft()]
});
const productionDraft = ref({
  operationType: "production" as "production" | "disassembly",
  items: [createProductionItemDraft()],
  notes: "",
  storeId: props.currentStoreId ?? 0
});
const recipeGuidanceMessage = ref("");
const productionGuidanceMessage = ref("");
let recipeGuidanceTimer: number | undefined;
let productionGuidanceTimer: number | undefined;
const productionWorkflowSteps = [
  { id: 1, label: "Sucursal y tipo" },
  { id: 2, label: "Artículos y cantidades" },
  { id: 3, label: "Revisar y registrar" }
] as const;
const productionDraftHasValidItems = computed(() => {
  const items = productionDraft.value.items;
  return items.length > 0 &&
    items.every((item) => item.recipeId > 0 && Boolean(recipeById(item.recipeId)) &&
      Number.isFinite(item.quantity) && item.quantity > 0 && item.quantity <= 10000) &&
    new Set(items.map((item) => item.recipeId)).size === items.length;
});
const productionDraftCanSubmit = computed(() =>
  productionDraft.value.storeId > 0 && productionDraftHasValidItems.value && !props.productionSaving
);
const productionCurrentStep = computed(() => {
  if (!productionDraft.value.storeId) return 1;
  return productionDraftHasValidItems.value ? 3 : 2;
});
const productionDraftInstruction = computed(() => {
  if (props.productionSaving) return "Registrando la operación y actualizando existencias…";
  if (!productionDraft.value.storeId) return "Paso 1: selecciona la sucursal donde se realizará la operación.";
  if (!productionDraftHasValidItems.value) return "Paso 2: selecciona recetas y cantidades válidas; cada receta solo puede aparecer una vez.";
  return "Paso 3: revisa los datos y registra. El servidor comprobará las existencias antes de aplicar el movimiento.";
});
const productionStoreFilter = ref(props.currentStoreId ?? 0);
const productionStatusFilter = ref<"all" | "completed" | "reversed">("all");
const productionTypeFilter = ref<"all" | "production" | "disassembly">("all");
const productionSearchDraft = ref("");
const productionDetailOpen = ref(false);
const productionPrintMode = ref<"labels" | null>(null);

function can(permission: string) {
  return props.isAdmin || props.userPermissions.includes(permission);
}

const activeDemoProducts = computed(() => products.value.filter((product) => product.isDemo === true));
function confirmClearDemoProducts() {
  if (!props.canManageDemoProducts || props.demoProductsActionLoading || activeDemoProducts.value.length === 0) return;
  const confirmed = window.confirm(
    `Se retirarán ${activeDemoProducts.value.length} productos de prueba del catálogo activo. ` +
    "No se eliminarán productos reales y se conservarán las ventas y el historial de inventario asociados. ¿Continuar?"
  );
  if (confirmed) emit("clearDemoProducts");
}

function announceDraftChange(area: "recipe" | "production", message: string) {
  const target = area === "recipe" ? recipeGuidanceMessage : productionGuidanceMessage;
  const timer = area === "recipe" ? recipeGuidanceTimer : productionGuidanceTimer;
  if (timer !== undefined) window.clearTimeout(timer);
  target.value = message;
  const nextTimer = window.setTimeout(() => {
    target.value = "";
    if (area === "recipe") recipeGuidanceTimer = undefined;
    else productionGuidanceTimer = undefined;
  }, 5000);
  if (area === "recipe") recipeGuidanceTimer = nextTimer;
  else productionGuidanceTimer = nextTimer;
}

watch(() => props.recipeSaving, (saving, wasSaving) => {
  if (wasSaving && !saving && !props.recipeSaveError) {
    announceDraftChange("recipe", "Receta guardada. Puedes iniciar una producción con esta receta.");
  }
});
watch(() => props.productionSaving, (saving, wasSaving) => {
  if (wasSaving && !saving && !props.productionError) {
    announceDraftChange("production", "Operación registrada. El inventario se actualizó y el movimiento aparece en el historial.");
  }
});
watch(() => props.productionDetailLoading, (loading) => {
  if (loading) productionDetailOpen.value = true;
});
watch(() => props.productionDetail?.status, (status, previousStatus) => {
  if (previousStatus === "completed" && status === "reversed") {
    announceDraftChange("production", "Operación revertida. Se registraron los movimientos compensatorios de inventario.");
  }
});
watch(
  () => props.recipes.map(({ id, active }) => ({ id, active })),
  (recipes, previousRecipes) => {
    const previousActive = new Map<number, number>(
      previousRecipes.map(({ id, active }) => [id, active] as const)
    );
    if (recipes.some(({ id, active }) => active === 0 && previousActive.get(id) === 1)) {
      announceDraftChange("recipe", "Receta archivada. Ya no estará disponible para nuevas operaciones.");
    }
  }
);

function focusDraftLine(area: "recipe" | "production", draftId?: string) {
  const attribute = area === "recipe" ? "data-recipe-line" : "data-production-line";
  const fallbackId = area === "recipe" ? "add-recipe-ingredient" : "add-production-item";
  void nextTick(() => {
    const row = draftId
      ? document.querySelector<HTMLElement>(`[${attribute}="${draftId}"]`)
      : null;
    (row?.querySelector("select") ?? document.getElementById(fallbackId))?.focus();
  });
}

function compatibleUnitsForProduct(productId: number) {
  const product = props.products.find((entry) => entry.id === productId);
  if (!product) return PRODUCT_UNITS;
  const baseUnit = getMeasurementUnit(product.unitCode || "piece");
  return [
    ...PRODUCT_UNITS.filter((unit) => unit.dimension === baseUnit?.dimension),
    ...PACKAGE_UNITS.filter((unit) => unit.code === product.packageUnitCode)
  ];
}

function productUnitCode(productId: number) {
  return props.products.find((entry) => entry.id === productId)?.unitCode || "piece";
}

function recipeById(recipeId: number) {
  return props.recipes.find((recipe) => recipe.id === recipeId);
}

const productionDetailStatistics = computed(() => productionDetail.value
  ? summarizeProductionDetail(productionDetail.value, props.recipes, props.products)
  : null
);
function formatProductionQuantitySummary(items: readonly { unitCode: string; quantity: number }[]) {
  return items
    .map((item) => `${formatQuantity(item.quantity)} ${measurementUnitLabel(item.unitCode)}`)
    .join(" · ") || "—";
}

function toggleRolePermission(role: "manager" | "cashier", permission: string, checked: boolean) {
  const permissions = rolePermissionDraft.value[role];
  rolePermissionDraft.value[role] = checked
    ? [...new Set([...permissions, permission])]
    : permissions.filter((entry) => entry !== permission);
}

function saveRolePermissionDraft(role: "manager" | "cashier") {
  emit("saveRolePermissions", role, rolePermissionDraft.value[role], roleWorkspaceDraft.value[role]);
}

function startAccessRoleForm(role?: BackOfficeAccessRole) {
  accessRoleForm.value = role
    ? {
      id: role.id,
      name: role.name,
      baseRole: role.baseRole,
      posAccess: role.posAccess,
      backOfficeAccess: role.backOfficeAccess,
      permissions: [...role.permissions]
    }
    : {
      id: null,
      name: "",
      baseRole: "cashier",
      posAccess: true,
      backOfficeAccess: true,
      permissions: [...props.roleActionSettings.roles.cashier]
    };
  accessRoleSavePending.value = false;
  accessRoleFormOpen.value = true;
}

function toggleAccessRolePermission(permission: string, checked: boolean) {
  const permissions = new Set(accessRoleForm.value.permissions);
  if (checked) permissions.add(permission);
  else permissions.delete(permission);
  accessRoleForm.value.permissions = Array.from(permissions);
}

function saveAccessRoleDraft() {
  if (
    accessRoleForm.value.name.trim().length < 2 ||
    (!accessRoleForm.value.posAccess && !accessRoleForm.value.backOfficeAccess)
  ) return;
  accessRoleSavePending.value = true;
  emit("saveAccessRole", { ...accessRoleForm.value, name: accessRoleForm.value.name.trim() });
}

function assignedAccessRoleEmployees(roleId: string) {
  return props.employees.filter((employee) => employee.accessRoleId === roleId).length;
}

watch(() => props.roleActionSettingsSaving, (saving, previous) => {
  if (previous && !saving && accessRoleSavePending.value) {
    accessRoleSavePending.value = false;
    if (!props.roleActionSettingsError) accessRoleFormOpen.value = false;
  }
});
watch(() => props.roleActionSettings.customRoles, (roles) => {
  if (accessRoleForm.value.id && !roles.some((role) => role.id === accessRoleForm.value.id)) {
    accessRoleFormOpen.value = false;
  }
}, { deep: true });

function saveOrderTypesDraft() {
  emit("saveOrderTypes", orderTypesDraft.value.split(",").map((entry) => entry.trim()).filter(Boolean));
}

function addKitchenPrinter() {
  if (kitchenPrintersDraft.value.length < 8) {
    kitchenPrintersDraft.value.push({ name: "", categoryName: null });
  }
}

function saveKitchenPrintersDraft() {
  emit("saveKitchenPrinters", kitchenPrintersDraft.value);
}

function editRecipeDraft(recipe?: BackOfficeRecipe) {
  recipeDraft.value = recipe
    ? {
      id: recipe.id,
      productId: recipe.productId,
      yieldQuantity: recipe.yieldQuantity,
      yieldUnitCode: recipe.unitCode,
      ingredients: recipe.ingredients.map(({ productId, quantity, unitCode }) =>
        createRecipeIngredientDraft(productId, quantity, unitCode))
    }
    : { id: null, productId: 0, yieldQuantity: 1, yieldUnitCode: "piece", ingredients: [createRecipeIngredientDraft()] };
  announceDraftChange("recipe", recipe ? "Receta cargada para editar." : "Completa la receta y agrega sus ingredientes.");
  void nextTick(() => {
    document.getElementById("recipe-editor-form")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    document.getElementById("recipe-product-select")?.focus({ preventScroll: true });
  });
}

function setRecipeOutputProduct(productId: number) {
  recipeDraft.value.yieldUnitCode = productUnitCode(productId);
}

function addRecipeIngredientDraft() {
  if (recipeDraft.value.ingredients.length >= 100) return;
  const ingredient = createRecipeIngredientDraft();
  recipeDraft.value.ingredients.push(ingredient);
  announceDraftChange("recipe", "Ingrediente agregado. Indica cuánto se consume para preparar el rendimiento completo del lote.");
  focusDraftLine("recipe", ingredient.draftId);
}

function removeRecipeIngredientDraft(index: number) {
  if (recipeDraft.value.ingredients.length <= 1) return;
  recipeDraft.value.ingredients.splice(index, 1);
  announceDraftChange("recipe", "Ingrediente quitado de la receta.");
  const next = recipeDraft.value.ingredients[Math.min(index, recipeDraft.value.ingredients.length - 1)];
  focusDraftLine("recipe", next?.draftId);
}

function saveRecipeDraft() {
  emit("saveRecipe", {
    id: recipeDraft.value.id,
    productId: recipeDraft.value.productId,
    yieldQuantity: recipeDraft.value.yieldQuantity,
    yieldUnitCode: recipeDraft.value.yieldUnitCode,
    ingredients: recipeDraft.value.ingredients.map(({ productId, quantity, unitCode }) => ({
      productId, quantity, unitCode
    }))
  });
}

function completeProductionDraft() {
  if (!productionDraftCanSubmit.value) return;
  emit("completeProduction", {
    ...productionDraft.value,
    items: productionDraft.value.items.map(({ recipeId, quantity, unitCode }) => ({ recipeId, quantity, unitCode }))
  });
}

function addProductionDraftItem() {
  if (productionDraft.value.items.length >= 100) return;
  const item = createProductionItemDraft();
  productionDraft.value.items.push(item);
  announceDraftChange("production", "Artículo agregado. Elige una receta y define la cantidad.");
  focusDraftLine("production", item.draftId);
}

function removeProductionDraftItem(index: number) {
  if (productionDraft.value.items.length <= 1) return;
  productionDraft.value.items.splice(index, 1);
  announceDraftChange("production", "Artículo quitado de la operación.");
  const next = productionDraft.value.items[Math.min(index, productionDraft.value.items.length - 1)];
  focusDraftLine("production", next?.draftId);
}

function setProductionOperationType(operationType: "production" | "disassembly") {
  productionDraft.value.operationType = operationType;
  announceDraftChange(
    "production",
    operationType === "production"
      ? "Modo producción: se consumirán ingredientes y se sumará el producto terminado."
      : "Modo desmontaje: se consumirá el producto terminado y se devolverán sus componentes."
  );
}
function requestProductionPage(page = 1, limit = productionPagination.value.limit) {
  emit("loadProductions", {
    storeId: productionStoreFilter.value,
    page,
    limit,
    status: productionStatusFilter.value,
    operationType: productionTypeFilter.value,
    search: productionSearchDraft.value.trim()
  });
}
function openProductionDetails(productionId: number) {
  productionDetailOpen.value = true;
  emit("viewProduction", productionId);
}
function duplicateProductionDraft() {
  if (!productionDetail.value) return;
  productionDraft.value = {
    operationType: productionDetail.value.operationType,
    items: productionDetail.value.items.map((item) =>
      createProductionItemDraft(item.recipeId, item.quantity, recipeById(item.recipeId)?.unitCode || "piece")),
    notes: productionDetail.value.notes,
    storeId: productionDetail.value.storeId
  };
  productionDetailOpen.value = false;
  announceDraftChange("production", "Operación copiada. Revisa la sucursal, las cantidades y confirma antes de registrar.");
  document.getElementById("production-operation-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
  focusDraftLine("production", productionDraft.value.items[0]?.draftId);
}
function printProductionDetail() {
  window.print();
}
function printProductionLabels() {
  productionPrintMode.value = "labels";
  document.body.classList.add("production-label-printing");
  window.addEventListener("afterprint", clearProductionPrintMode, { once: true });
  void nextTick(() => window.print());
}
function clearProductionPrintMode() {
  productionPrintMode.value = null;
  document.body.classList.remove("production-label-printing");
}
function printItemListLabels() {
  if (!itemListSelectedProducts.value.length) return;
  itemListPrintMode.value = true;
  document.body.classList.add("item-list-label-printing");
  window.addEventListener("afterprint", clearItemListPrintMode, { once: true });
  void nextTick(() => window.print());
}
function clearItemListPrintMode() {
  itemListPrintMode.value = false;
  document.body.classList.remove("item-list-label-printing");
}
function toggleItemListProduct(productId: number, selected: boolean) {
  itemListSelectedProductIds.value = updateProductSelection(
    itemListSelectedProductIds.value,
    [productId],
    selected
  );
}
function toggleAllFilteredItemListProducts(selected: boolean) {
  itemListSelectedProductIds.value = updateProductSelection(
    itemListSelectedProductIds.value,
    itemListProducts.value.map(({ id }) => id),
    selected
  );
}
function duplicateRecipeDraft(recipe: BackOfficeRecipe) {
  recipeDraft.value = {
    id: null,
    productId: 0,
    yieldQuantity: 1,
    yieldUnitCode: "piece",
    ingredients: recipe.ingredients.map(({ productId, quantity, unitCode }) =>
      createRecipeIngredientDraft(productId, quantity, unitCode))
  };
  announceDraftChange("recipe", "Receta copiada. Selecciona el artículo producido y revisa sus ingredientes.");
  void nextTick(() => {
    document.getElementById("recipe-editor-form")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    document.getElementById("recipe-product-select")?.focus({ preventScroll: true });
  });
}
watch(pageId, () => {
  search.value = "";
  employeeRoleFilter.value = "all";
  employeeStatusFilter.value = "all";
  employeeStoreFilter.value = "all";
  employeePage.value = 1;
  inventoryValuationCategory.value = "all";
  inventoryValuationPage.value = 1;
  categoryListSearch.value = "";
  categoryListPage.value = 1;
  itemListCategoryFilter.value = null;
  itemListStockFilter.value = "all";
  itemListPage.value = 1;
  itemListPageDraft.value = "1";
  itemListPageError.value = "";
  employeeFilter.value = null;
  modifierSalesPage.value = 1;
  modifierSalesPageDraft.value = "1";
  discountSalesPage.value = 1;
  discountSalesPageDraft.value = "1";
  taxSalesPage.value = 1;
  taxSalesPageDraft.value = "1";
  cashDrawerPage.value = 1;
  cashDrawerPageDraft.value = "1";
  closeCashDrawerDetail();
  receiptType.value = "all";
  receiptPage.value = 1;
  receiptPageDraft.value = "1";
  receiptDetail.value = null;
  itemListSelectedProductIds.value = [];
});
watch(() => props.currentStoreId, (storeId) => {
  productionStoreFilter.value = storeId ?? 0;
  productionDraft.value.storeId = storeId ?? 0;
  itemListSelectedProductIds.value = [];
  inventoryCountCreateOpen.value = false;
  selectedInventoryCountId.value = null;
  requestProductionPage(1);
});
onBeforeUnmount(() => {
  window.removeEventListener("afterprint", clearProductionPrintMode);
  window.removeEventListener("afterprint", clearItemListPrintMode);
  window.removeEventListener("afterprint", clearCashDrawerPrintMode);
  if (recipeGuidanceTimer !== undefined) window.clearTimeout(recipeGuidanceTimer);
  if (productionGuidanceTimer !== undefined) window.clearTimeout(productionGuidanceTimer);
  document.body.classList.remove("production-label-printing");
  document.body.classList.remove("item-list-label-printing");
  clearCashDrawerPrintMode();
});
watch(() => props.currentStoreId, (storeId) => {
  reportStoreIds.value = storeId === null ? [] : [storeId];
}, { immediate: true });
onBeforeUnmount(() => {
  reportSalesAbortController?.abort();
  itemSalesExportAbortController?.abort();
  categorySalesExportAbortController?.abort();
  employeeSalesExportAbortController?.abort();
  paymentTypeSalesExportAbortController?.abort();
  modifierSalesExportAbortController?.abort();
  discountSalesExportAbortController?.abort();
  taxSalesExportAbortController?.abort();
  cashDrawerExportAbortController?.abort();
  cashDrawerDetailAbortController?.abort();
});
watch(() => props.inventoryCount.current, (session) => {
  const drafts: Record<number, string> = {};
  for (const line of session?.lines || []) {
    drafts[line.id] = line.countedQuantity === null ? "" : String(line.countedQuantity);
  }
  inventoryCountDrafts.value = drafts;
  inventoryCountDraftError.value = "";
  if (session) inventoryCountCreateOpen.value = false;
}, { immediate: true, deep: true });
watch(() => props.paymentMethods.enabled, (enabled) => {
  paymentMethodDraft.value = { ...enabled };
}, { immediate: true, deep: true });
watch(() => props.roleActionSettings.roles, (roles) => {
  rolePermissionDraft.value = {
    manager: [...roles.manager],
    cashier: [...roles.cashier]
  };
}, { immediate: true, deep: true });
watch(() => props.roleActionSettings.workspaceAccess, (workspaceAccess) => {
  roleWorkspaceDraft.value = {
    manager: { ...workspaceAccess.manager },
    cashier: { ...workspaceAccess.cashier }
  };
}, { immediate: true, deep: true });
watch(() => props.pageId, (pageId) => {
  if (pageId === "printers") {
    emit("refreshPrinterStatus");
    emit("loadPrinterAppReleases");
  }
  if (pageId === "app-logs" && props.isAdmin) emit("loadAppErrorLogs");
}, { immediate: true });
watch(() => props.orderTypes, (types) => {
  orderTypesDraft.value = types.join(", ");
}, { immediate: true, deep: true });
watch(() => props.kitchenPrinters, (printers) => {
  kitchenPrintersDraft.value = printers.map(({ name, categoryName }) => ({ name, categoryName }));
}, { immediate: true, deep: true });
watch(() => props.taxSettings.rate, (rate) => {
  taxRateDraft.value = rate * 100;
}, { immediate: true });
watch(() => props.receiptSettings, (settings) => {
  if (settings && !settings.loading) {
    receiptDraft.value = {
      storeId:settings.storeId,
      header:settings.header,
      footer:settings.footer,
      showCustomer:settings.showCustomer,
      showNotes:settings.showNotes,
      showQr:settings.showQr,
      language:settings.language
    };
  }
}, { immediate:true, deep:true });

const inventoryCountDraftsSaved = computed(() => {
  const session = props.inventoryCount.current;
  return Boolean(session && session.lines.length > 0 && session.lines.every((line) =>
    line.countedQuantity !== null && inventoryCountDrafts.value[line.id] === String(line.countedQuantity)
  ));
});

const inventoryCountSelectableProducts = computed(() =>
  props.products.filter((product) => product.trackStock !== false)
);
const inventoryCountCreateCategories = computed(() =>
  Array.from(new Set(inventoryCountSelectableProducts.value
    .map((product) => product.category?.trim())
    .filter((category): category is string => Boolean(category))))
    .sort((left, right) => left.localeCompare(right, "es"))
);
const inventoryCountProductIdsBySupplier = computed(() => {
  const productIds = new Set<number>();
  const supplierId = inventoryCountCreateSupplier.value;
  if (supplierId === null) return productIds;
  for (const order of props.purchaseOrders) {
    if (order.supplier_id !== supplierId) continue;
    for (const line of order.lines) productIds.add(line.product_id);
  }
  return productIds;
});
const filteredInventoryCountCreateProducts = computed(() => {
  const query = inventoryCountCreateSearch.value.trim().toLocaleLowerCase("es");
  return inventoryCountSelectableProducts.value.filter((product) =>
    (!inventoryCountCreateCategory.value || product.category === inventoryCountCreateCategory.value) &&
    (inventoryCountCreateSupplier.value === null || inventoryCountProductIdsBySupplier.value.has(product.id)) &&
    (!query || `${product.name} ${product.sku || ""}`.toLocaleLowerCase("es").includes(query))
  );
});
const inventoryCountHistory = computed(() =>
  Array.isArray(inventoryCount.value?.history) ? inventoryCount.value.history : []
);
const filteredInventoryCountHistory = computed(() => {
  const query = search.value.trim().toLocaleLowerCase("es");
  return inventoryCountHistory.value.filter((entry) =>
    !query || `#${entry.id} ${entry.notes} ${entry.startedByName}`.toLocaleLowerCase("es").includes(query)
  );
});
const inventoryCountHistoryPages = computed(() =>
  Math.max(1, Math.ceil(filteredInventoryCountHistory.value.length / 10))
);
const pagedInventoryCountHistory = computed(() =>
  filteredInventoryCountHistory.value.slice((inventoryCountHistoryPage.value - 1) * 10, inventoryCountHistoryPage.value * 10)
);
const inventoryCountCostTotals = computed(() => {
  const detail = props.inventoryCount.detail;
  if (!detail || detail.status !== "completed") return [];
  const totals = new Map<CurrencyCode, number>();
  for (const line of detail.lines) {
    if (line.costDifference === null || line.costCurrency === null) continue;
    totals.set(line.costCurrency, (totals.get(line.costCurrency) || 0) + line.costDifference);
  }
  return Array.from(totals, ([currency, amount]) => ({
    currency,
    amount: Math.round((amount + Number.EPSILON) * 100) / 100
  }));
});

watch([search, filteredInventoryCountHistory], () => {
  inventoryCountHistoryPage.value = 1;
});

function openInventoryCountCreate() {
  inventoryCountCreateType.value = "complete";
  inventoryCountCreateNotes.value = "";
  inventoryCountCreateCategory.value = "";
  inventoryCountCreateSupplier.value = null;
  inventoryCountCreateSearch.value = "";
  inventoryCountCreateProductIds.value = [];
  inventoryCountCreateError.value = "";
  inventoryCountCreateOpen.value = true;
}

function toggleInventoryCountProduct(productId: number, event: Event) {
  const checked = (event.currentTarget as HTMLInputElement).checked;
  inventoryCountCreateProductIds.value = checked
    ? [...new Set([...inventoryCountCreateProductIds.value, productId])]
    : inventoryCountCreateProductIds.value.filter((id) => id !== productId);
  inventoryCountCreateError.value = "";
}

function startInventoryCount() {
  if (inventoryCountCreateType.value === "partial" && !inventoryCountCreateProductIds.value.length) {
    inventoryCountCreateError.value = "Selecciona al menos un artículo para iniciar el recuento parcial.";
    return;
  }
  inventoryCountCreateError.value = "";
  emit("startInventoryCount", {
    countType: inventoryCountCreateType.value,
    notes: inventoryCountCreateNotes.value.trim(),
    productIds: inventoryCountCreateType.value === "partial" ? [...inventoryCountCreateProductIds.value] : []
  });
}

function openInventoryCountDetail(sessionId: number) {
  selectedInventoryCountId.value = sessionId;
  inventoryCountExportError.value = "";
  emit("viewInventoryCount", sessionId);
}

function exportInventoryCountCsv() {
  const detail = props.inventoryCount.detail;
  if (!detail || detail.id !== selectedInventoryCountId.value) return;
  try {
    const rows: Array<Array<string | number | null>> = [
      ["Recuento", `IC${detail.id}`],
      ["Sucursal", detail.storeName],
      ["Tipo", detail.countType === "partial" ? "Parcial" : "Completo"],
      ["Estado", detail.status === "cancelled" ? "Cancelado" : "Finalizado"],
      ["Iniciado", detail.startedAt],
      ["Finalizado", detail.completedAt],
      ["Cancelado", detail.cancelledAt],
      ["Creado por", detail.startedByName],
      ["Notas", detail.notes],
      [],
      ["Artículo", "SKU", "Variante", "Existencia esperada", "Cantidad contada", "Diferencia", "Unidad", "Costo unitario", "Moneda costo", "Diferencia de coste"],
      ...detail.lines.map((line) => [
        line.productName,
        line.sku,
        line.variantName,
        line.expectedQuantity,
        line.countedQuantity,
        line.countedQuantity === null ? null : line.countedQuantity - line.expectedQuantity,
        line.unitCode,
        line.unitCost,
        line.costCurrency,
        line.costDifference
      ])
    ];
    downloadCsvRows(rows, `recuento-inventario-IC${detail.id}.csv`);
    inventoryCountExportError.value = "";
  } catch (error) {
    inventoryCountExportError.value = error instanceof Error
      ? error.message
      : "No se pudo exportar el recuento.";
  }
}

function printInventoryCount() {
  if (!props.inventoryCount.detail || props.inventoryCount.detail.id !== selectedInventoryCountId.value) return;
  try {
    window.print();
  } catch (error) {
    inventoryCountExportError.value = error instanceof Error
      ? error.message
      : "No se pudo abrir la impresión del recuento.";
  }
}

function saveInventoryCountDrafts() {
  const session = props.inventoryCount.current;
  if (!session) return;
  const lines: Array<{ id: number; countedQuantity: number }> = [];
  for (const line of session.lines) {
    const raw = inventoryCountDrafts.value[line.id]?.trim() || "";
    const countedQuantity = Number(raw);
    if (!raw || !isValidQuantity(countedQuantity, line.unitCode)) {
      inventoryCountDraftError.value = "Ingresa para cada artículo una cantidad válida según su unidad y con máximo cinco decimales.";
      return;
    }
    lines.push({ id: line.id, countedQuantity });
  }
  inventoryCountDraftError.value = "";
  emit("saveInventoryCount", lines);
}
const paymentMethodDraftValid = computed(() => Object.values(paymentMethodDraft.value).some(Boolean));
const loyaltyCustomerOptions = computed(() => [...props.customers].sort((left, right) =>
  right.points - left.points || left.name.localeCompare(right.name, "es-MX")
));
const loyaltyTotalPoints = computed(() =>
  props.customers.reduce((sum, customer) => sum + customer.points, 0)
);
const loyaltyCustomersWithPoints = computed(() =>
  props.customers.filter((customer) => customer.points > 0).length
);
const loyaltyEarnPercentage = computed(() =>
  props.loyaltyConfig.earn_amount > 0
    ? props.loyaltyConfig.earn_points / props.loyaltyConfig.earn_amount * 100
    : 0
);
watch(() => props.loyaltyHistory, (history) => {
  if (history) loyaltyHistoryCustomerId.value = history.customer.id;
});
function loyaltyMovementLabel(movementType: string) {
  return ({
    earn: "Acumulación",
    redeem: "Canje",
    refund: "Reembolso",
    adjustment: "Ajuste"
  } as Record<string, string>)[movementType] || movementType;
}
function loadSelectedCustomerLoyalty() {
  if (loyaltyHistoryCustomerId.value !== null) {
    emit("viewCustomerLoyalty", loyaltyHistoryCustomerId.value);
  }
}
const paymentMethodDraftChanged = computed(() =>
  paymentMethodOptions.some(({ code }) => paymentMethodDraft.value[code] !== props.paymentMethods.enabled[code])
);
const customPaymentMethodFormValid = computed(() =>
  customPaymentMethodDraft.value.name.trim().length >= 2 &&
  customPaymentMethodDraft.value.name.trim().length <= 60 &&
  (customPaymentMethodDraft.value.allStores || customPaymentMethodDraft.value.storeIds.length > 0)
);
const activeCustomPaymentMethodCount = computed(() =>
  props.paymentMethods.customMethods.filter((method) =>
    method.active && (method.allStores || (props.currentStoreId !== null && method.storeIds.includes(props.currentStoreId)))
  ).length
);
const paymentMethodHistory = computed(() => salesByPaymentType(props.sales));
function savePaymentMethodSettings() {
  if (!paymentMethodDraftValid.value) return;
  emit("savePaymentMethods", { ...paymentMethodDraft.value });
}
function createCustomPaymentMethod() {
  customPaymentMethodDraft.value = {
    id: null,
    name: "",
    type: "other",
    active: true,
    allStores: true,
    storeIds: []
  };
  customPaymentMethodFormError.value = "";
  customPaymentMethodFormOpen.value = true;
}
function editCustomPaymentMethod(method: BackOfficePaymentMethodState["customMethods"][number]) {
  customPaymentMethodDraft.value = {
    id: method.id,
    name: method.name,
    type: method.type,
    active: method.active,
    allStores: method.allStores,
    storeIds: [...method.storeIds]
  };
  customPaymentMethodFormError.value = "";
  customPaymentMethodFormOpen.value = true;
}
function saveCustomPaymentMethod() {
  const method = customPaymentMethodDraft.value;
  const name = method.name.trim();
  if (name.length < 2 || name.length > 60) {
    customPaymentMethodFormError.value = "El nombre debe tener entre 2 y 60 caracteres.";
    return;
  }
  if (!method.allStores && method.storeIds.length === 0) {
    customPaymentMethodFormError.value = "Selecciona al menos una sucursal.";
    return;
  }
  customPaymentMethodFormError.value = "";
  emit("saveCustomPaymentMethod", { ...method, name, storeIds: [...method.storeIds] });
  customPaymentMethodFormOpen.value = false;
}
const taxRateDraftValid = computed(() =>
  Number.isFinite(taxRateDraft.value) && taxRateDraft.value >= 0 && taxRateDraft.value <= 50
);
const taxRateDraftChanged = computed(() => Math.abs(taxRateDraft.value / 100 - props.taxSettings.rate) > 0.0000001);
function saveTaxSettings() {
  if (!taxRateDraftValid.value) return;
  emit("saveTaxRate", taxRateDraft.value / 100);
}
function loadReceiptDraftStore() {
  if (receiptStoreIdDraft.value !== null) emit("loadReceiptSettings", receiptStoreIdDraft.value);
}
const receiptDraftValid = computed(() =>
  Number.isSafeInteger(receiptDraft.value.storeId) &&
  receiptDraft.value.storeId > 0 &&
  receiptDraft.value.header.length <= 500 &&
  receiptDraft.value.footer.length <= 500
);
function saveReceiptSettings() {
  if (!receiptDraftValid.value) return;
  emit("saveReceiptSettings", { ...receiptDraft.value });
}
const taxDraftValid = computed(() =>
  taxDraft.value.name.trim().length > 0 &&
  taxDraft.value.name.trim().length <= 80 &&
  Number.isFinite(taxDraft.value.rate) &&
  taxDraft.value.rate >= 0 &&
  taxDraft.value.rate <= 50 &&
  (!taxDraft.value.applyByOrderType || taxDraft.value.orderTypes.length > 0) &&
  (taxDraft.value.allStores || taxDraft.value.storeIds.length > 0)
);
function editTax(tax: BackOfficeViewProps["taxSettings"]["taxes"][number]) {
  taxDraft.value = {
    id:tax.id,
    name:tax.name,
    rate:tax.rate * 100,
    type:tax.type,
    applyByOrderType:tax.applyByOrderType,
    orderTypes:[...tax.orderTypes],
    allStores:tax.allStores,
    storeIds:[...tax.storeIds]
  };
  taxFormOpen.value = true;
}
function newTax() {
  taxDraft.value = {
    id:null,
    name:"",
    rate:0,
    type:"added",
    applyByOrderType:false,
    orderTypes:[...orderTypes.value],
    allStores:true,
    storeIds:[...props.stores.map((store) => store.id)]
  };
  taxFormOpen.value = true;
}
function saveTax() {
  if (!taxDraftValid.value) return;
  emit("saveTax", {
    ...taxDraft.value,
    name:taxDraft.value.name.trim(),
    rate:taxDraft.value.rate / 100
  });
  taxFormOpen.value = false;
}
function chooseCustomerCsv() {
  customerCsvInput.value?.click();
}
function handleCustomerCsvChange(event: Event) {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  const file = input.files?.[0];
  if (file) emit("importCustomers", file);
  input.value = "";
}
function localDateKey(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
const reportPeriodDays = computed(() => {
  if (!dateFrom.value || !dateTo.value) return 0;
  return (Date.parse(`${dateTo.value}T00:00:00Z`) - Date.parse(`${dateFrom.value}T00:00:00Z`)) / 86_400_000 + 1;
});
function isItemSalesGroupingAllowed(grouping: SalesByItemGrouping, days: number) {
  if (grouping === "hour") return days > 0 && days <= 14;
  if (grouping === "day") return days > 0 && days <= 183;
  if (grouping === "week") return days > 0 && days <= 730;
  if (grouping === "month") return days >= 60 && days <= 1830;
  if (grouping === "quarter") return days >= 90 && days <= 1830;
  return days >= 365 && days <= 1830;
}
const itemSalesGroupingOptions = computed(() => {
  const options: Array<{ value: SalesByItemGrouping; label: string }> = [
    { value: "hour", label: "Hora" },
    { value: "day", label: "Día" },
    { value: "week", label: "Semana" },
    { value: "month", label: "Mes" },
    { value: "quarter", label: "Trimestre" },
    { value: "year", label: "Año" }
  ];
  return options.filter(({ value }) => isItemSalesGroupingAllowed(value, reportPeriodDays.value));
});
watch(reportPeriodDays, (days) => {
  if (!isItemSalesGroupingAllowed(itemSalesGrouping.value, days)) {
    itemSalesGrouping.value = days >= 365 ? "year" : days > 183 ? "month" : "day";
  }
  itemSalesPage.value = 1;
  itemSalesPageDraft.value = "1";
});
const previousPeriodFrom = computed(() => shiftDate(dateFrom.value, -reportPeriodDays.value));
async function loadSalesSummary() {
  reportSalesAbortController?.abort();
  reportSalesAbortController = null;
  reportSalesLoading.value = false;
  reportSalesError.value = "";
  summaryRows.value = [];
  summaryTopProducts.value = [];
  if (!dateFrom.value || !dateTo.value || !reportStoreIds.value.length) {
    reportSalesError.value = "Selecciona un rango de fechas y al menos una sucursal.";
    return;
  }
  if (
    Number.isNaN(Date.parse(`${dateFrom.value}T12:00:00`)) ||
    Number.isNaN(Date.parse(`${dateTo.value}T12:00:00`)) ||
    dateFrom.value > dateTo.value
  ) {
    reportSalesError.value = "El rango de fechas no es válido.";
    return;
  }
  if (reportPeriodDays.value > 183) {
    reportSalesError.value = "El resumen admite rangos de hasta 183 días.";
    return;
  }
  if (summaryTimeRange.value === "custom" && summaryTimeFrom.value >= summaryTimeTo.value) {
    reportSalesError.value = "La hora inicial debe ser anterior a la hora final.";
    return;
  }
  if (summaryTimeRange.value === "custom" &&
    (!/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeFrom.value) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(summaryTimeTo.value))) {
    reportSalesError.value = "Selecciona un horario válido.";
    return;
  }
  const params = new URLSearchParams({
    from: previousPeriodFrom.value,
    currentFrom: dateFrom.value,
    to: dateTo.value,
    storeIds: reportStoreIds.value.join(",")
  });
  if (employeeFilter.value === "unassigned") {
    params.set("employeeId", "unassigned");
  } else if (typeof employeeFilter.value === "number") {
    params.set("employeeId", String(employeeFilter.value));
  }
  if (summaryTimeRange.value === "custom") {
    params.set("timeFrom", summaryTimeFrom.value);
    params.set("timeTo", summaryTimeTo.value);
  }
  const controller = new AbortController();
  reportSalesAbortController = controller;
  reportSalesLoading.value = true;
  try {
    const response = await fetch(`/api/reports/sales-summary?${params}`, {
      credentials: "include",
      signal: controller.signal
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const message = typeof payload === "object" && payload !== null && "error" in payload &&
        typeof payload.error === "string"
        ? payload.error
        : `No se pudo cargar el resumen de ventas (HTTP ${response.status}).`;
      throw new Error(message);
    }
    if (
      typeof payload !== "object" || payload === null ||
      !("rows" in payload) || !Array.isArray(payload.rows) || !payload.rows.every(isDailySalesSummaryRow) ||
      !("topProducts" in payload) || !Array.isArray(payload.topProducts) ||
      !payload.topProducts.every(isSalesSummaryProduct)
    ) {
      throw new Error("El servidor devolvió datos de resumen con formato no válido.");
    }
    summaryRows.value = payload.rows;
    summaryTopProducts.value = payload.topProducts;
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo cargar el resumen de ventas.";
  } finally {
    if (reportSalesAbortController === controller) {
      reportSalesLoading.value = false;
      reportSalesAbortController = null;
    }
  }
}
watch([pageId, dateFrom, dateTo, reportStoreIds, employeeFilter, summaryTimeRange, summaryTimeFrom, summaryTimeTo], () => {
  if (props.pageId === "sales-summary") {
    void loadSalesSummary();
  } else if (props.pageId === "sales-by-item") {
    void loadSalesByItem();
  } else if (props.pageId === "sales-by-category") {
    void loadSalesByCategory();
  } else if (props.pageId === "sales-by-employee") {
    if (props.isAdmin) void loadSalesByEmployee();
    else {
      reportSalesAbortController?.abort();
      employeeSalesRows.value = [];
      employeeSalesTotal.value = 0;
      reportSalesError.value = "";
      reportSalesLoading.value = false;
    }
  } else if (props.pageId === "sales-by-payment-type") {
    void loadSalesByPaymentType();
  } else if (props.pageId === "sales-by-modifier") {
    void loadSalesByModifier();
  } else if (props.pageId === "discounts") {
    void loadSalesByDiscount();
  } else if (props.pageId === "taxes") {
    void loadSalesByTax();
  } else if (props.pageId === "receipts") {
    void loadReceiptsReport();
  } else if (props.pageId === "cash") {
    void loadCashDrawerReport();
  } else {
    void loadReportSales();
  }
}, { immediate: true });
watch([dateFrom, dateTo, reportStoreIds, employeeFilter, summaryTimeRange, summaryTimeFrom, summaryTimeTo], () => {
  itemSalesPage.value = 1;
  itemSalesPageDraft.value = "1";
  categorySalesPage.value = 1;
  categorySalesPageDraft.value = "1";
  employeeSalesPage.value = 1;
  employeeSalesPageDraft.value = "1";
  modifierSalesPage.value = 1;
  modifierSalesPageDraft.value = "1";
  discountSalesPage.value = 1;
  discountSalesPageDraft.value = "1";
  taxSalesPage.value = 1;
  taxSalesPageDraft.value = "1";
  cashDrawerPage.value = 1;
  cashDrawerPageDraft.value = "1";
  receiptPage.value = 1;
  receiptPageDraft.value = "1";
});
watch(search, () => {
  if (props.pageId === "purchase-orders") purchaseOrderPage.value = 1;
  if (props.pageId === "item-list") {
    itemListPage.value = 1;
    itemListPageDraft.value = "1";
    itemListPageError.value = "";
  }
  itemSalesPage.value = 1;
  itemSalesPageDraft.value = "1";
  categorySalesPage.value = 1;
  categorySalesPageDraft.value = "1";
  employeeSalesPage.value = 1;
  employeeSalesPageDraft.value = "1";
  if (props.pageId === "sales-by-payment-type") void loadSalesByPaymentType();
  if (props.pageId === "sales-by-modifier") {
    modifierSalesPage.value = 1;
    modifierSalesPageDraft.value = "1";
  }
  if (props.pageId === "discounts") {
    discountSalesPage.value = 1;
    discountSalesPageDraft.value = "1";
  }
  if (props.pageId === "taxes") {
    taxSalesPage.value = 1;
    taxSalesPageDraft.value = "1";
  }
  if (props.pageId === "cash") {
    cashDrawerPage.value = 1;
    cashDrawerPageDraft.value = "1";
  }
  if (props.pageId === "receipts") {
    receiptPage.value = 1;
    receiptPageDraft.value = "1";
    void loadReceiptsReport();
  }
});
watch(itemSalesPage, (page) => {
  itemSalesPageDraft.value = String(page);
});
watch([search, itemSalesPage, itemSalesPageSize, itemSalesSortBy, itemSalesSortOrder, itemSalesGrouping], () => {
  if (props.pageId === "sales-by-item") void loadSalesByItem();
});
watch(categorySalesPage, (page) => {
  categorySalesPageDraft.value = String(page);
});
watch([search, categorySalesPage, categorySalesPageSize, categorySalesSortBy, categorySalesSortOrder], () => {
  if (props.pageId === "sales-by-category") void loadSalesByCategory();
});
watch(employeeSalesPage, (page) => {
  employeeSalesPageDraft.value = String(page);
});
watch([search, employeeSalesPage, employeeSalesPageSize, employeeSalesSortBy, employeeSalesSortOrder], () => {
  if (props.pageId === "sales-by-employee" && props.isAdmin) void loadSalesByEmployee();
});
watch(modifierSalesPage, (page) => {
  modifierSalesPageDraft.value = String(page);
});
watch([search, modifierSalesPage, modifierSalesPageSize, modifierSalesSortBy, modifierSalesSortOrder], () => {
  if (props.pageId === "sales-by-modifier") void loadSalesByModifier();
});
watch(discountSalesPage, (page) => {
  discountSalesPageDraft.value = String(page);
});
watch([search, discountSalesPage, discountSalesPageSize, discountSalesSortBy, discountSalesSortOrder], () => {
  if (props.pageId === "discounts") void loadSalesByDiscount();
});
watch(taxSalesPage, (page) => {
  taxSalesPageDraft.value = String(page);
});
watch([search, taxSalesPage, taxSalesPageSize, taxSalesSortBy, taxSalesSortOrder], () => {
  if (props.pageId === "taxes") void loadSalesByTax();
});
watch(cashDrawerPage, (page) => {
  cashDrawerPageDraft.value = String(page);
});
watch([itemListCategoryFilter, itemListStockFilter, itemListPageSize], () => {
  itemListPage.value = 1;
  itemListPageDraft.value = "1";
  itemListPageError.value = "";
});
watch(itemListPage, (page) => {
  itemListPageDraft.value = String(page);
  itemListPageError.value = "";
});
watch([search, cashDrawerPage, cashDrawerPageSize], () => {
  if (props.pageId === "cash") void loadCashDrawerReport();
});
watch(receiptPage, (page) => {
  receiptPageDraft.value = String(page);
});
watch([receiptPage, receiptPageSize, receiptType], () => {
  if (props.pageId === "receipts") void loadReceiptsReport();
});
const periodSales = computed(() => filterSalesByEmployee(reportSales.value, employeeFilter.value).filter((sale) => {
    const saleDate = localDateKey(sale.createdAt);
    return saleDate >= dateFrom.value && saleDate <= dateTo.value;
}));
const previousPeriodSales = computed(() => filterSalesByEmployee(reportSales.value, employeeFilter.value).filter((sale) => {
    const saleDate = localDateKey(sale.createdAt);
    return saleDate >= previousPeriodFrom.value && saleDate < dateFrom.value;
}));
const filteredSales = computed(() => {
  return periodSales.value.filter((sale) => {
    if (props.pageId !== "receipts" || !search.value.trim()) return true;
    const query = search.value.trim().toLocaleLowerCase();
    return [
      sale.receiptNumber,
      sale.customerName || "",
      sale.paymentMethod,
      ...sale.lines.map((line) => line.name)
    ].some((value) => value.toLocaleLowerCase().includes(query));
  });
});

const filteredProducts = computed(() => {
  const query = search.value.trim().toLocaleLowerCase();
  return props.products.filter((product) =>
    !query || `${product.name} ${product.sku || ""} ${product.category}`.toLocaleLowerCase().includes(query)
  );
});
const filteredModifierGroups = computed(() => {
  const query = search.value.trim().toLocaleLowerCase("es-MX");
  return props.modifiers.filter((group) =>
    !query || `${group.name} ${group.options.map((option) => option.name).join(" ")}`
      .toLocaleLowerCase("es-MX").includes(query)
  );
});
const filteredStores = computed(() => {
  const query = search.value.trim().toLocaleLowerCase("es-MX");
  return props.stores.filter((store) =>
    !query || `${store.name} ${store.address || ""}`.toLocaleLowerCase("es-MX").includes(query)
  );
});
const filteredConfiguredTaxes = computed(() => {
  const query = search.value.trim().toLocaleLowerCase("es-MX");
  const taxes = Array.isArray(props.taxSettings.taxes) ? props.taxSettings.taxes : [];
  return taxes.filter((tax) =>
    !query || `${tax.name} ${tax.type === "included" ? "incluido" : "agregado"}`
      .toLocaleLowerCase("es-MX").includes(query)
  );
});
const filteredCustomPaymentMethods = computed(() => {
  const query = search.value.trim().toLocaleLowerCase("es-MX");
  return props.paymentMethods.customMethods.filter((method) =>
    !query || `${method.name} ${method.type} ${method.active ? "activo" : "inactivo"}`
      .toLocaleLowerCase("es-MX").includes(query)
  );
});
const filteredPaymentMethodOptions = computed(() => {
  const query = search.value.trim().toLocaleLowerCase("es-MX");
  return paymentMethodOptions.filter((option) =>
    !query || `${option.label} ${option.description} ${option.code}`
      .toLocaleLowerCase("es-MX").includes(query)
  );
});
const filteredAppErrorLogs = computed(() => {
  const query = search.value.trim().toLocaleLowerCase("es-MX");
  return props.appErrorLogs.filter((entry) =>
    !query || `${entry.source} ${entry.platform} ${entry.message} ${entry.userName || ""} ${entry.storeName || ""}`
      .toLocaleLowerCase("es-MX").includes(query)
  );
});
const filteredPosSessions = computed(() => {
  const query = search.value.trim().toLocaleLowerCase("es-MX");
  return props.posSessions.filter((session) =>
    !query || `${session.displayName} ${session.userName} ${session.username} ${session.storeName || ""}`
      .toLocaleLowerCase("es-MX").includes(query)
  );
});
const itemListCostByProduct = computed(() =>
  new Map(props.inventoryValuation.map((item) => [item.productId, item] as const))
);
function itemListMargin(product: BackOfficeViewProps["products"][number]) {
  return productListMargin(product, itemListCostByProduct.value.get(product.id), props.systemCurrency);
}
const itemListProducts = computed(() => filterAndSortProducts(props.products, {
  query: search.value,
  category: itemListCategoryFilter.value,
  stockFilter: itemListStockFilter.value,
  costs: itemListCostByProduct.value,
  currency: props.systemCurrency,
  sortBy: itemListSortBy.value,
  sortOrder: itemListSortOrder.value,
  lowStockThreshold: itemListLowStockThreshold
}));
const itemListPageCount = computed(() => Math.max(1, Math.ceil(itemListProducts.value.length / itemListPageSize.value)));
watch(itemListPageCount, (count) => {
  if (itemListPage.value > count) itemListPage.value = count;
});
const itemListPageRows = computed(() => {
  const start = (itemListPage.value - 1) * itemListPageSize.value;
  return itemListProducts.value.slice(start, start + itemListPageSize.value);
});
const itemListSelectedProducts = computed(() =>
  props.products.filter((product) => itemListSelectedProductIds.value.includes(product.id))
);
const itemListFilteredSelectedCount = computed(() =>
  itemListProducts.value.filter((product) => itemListSelectedProductIds.value.includes(product.id)).length
);
const itemListAllFilteredSelected = computed(() =>
  itemListProducts.value.length > 0 && itemListFilteredSelectedCount.value === itemListProducts.value.length
);
const itemListSomeFilteredSelected = computed(() =>
  itemListFilteredSelectedCount.value > 0 && !itemListAllFilteredSelected.value
);
const filteredCustomers = computed(() => {
  const query = search.value.trim().toLocaleLowerCase();
  return props.customers.filter((customer) =>
    !query || [
      customer.name, customer.email, customer.phone, customer.customerCode, customer.address,
      customer.city, customer.state, customer.postalCode, customer.country, customer.note
    ].join(" ").toLocaleLowerCase().includes(query)
  );
});
const customerPage = ref(1);
const customerPageSize = ref(10);
const customerPageCount = computed(() => Math.max(1, Math.ceil(filteredCustomers.value.length / customerPageSize.value)));
const customerPageRows = computed(() => {
  const start = (customerPage.value - 1) * customerPageSize.value;
  return filteredCustomers.value.slice(start, start + customerPageSize.value);
});
watch(filteredCustomers, () => {
  customerPage.value = 1;
});
watch(customerPageCount, (count) => {
  if (customerPage.value > count) customerPage.value = count;
});
const filteredEmployees = computed(() => {
  const isEmployeeList = props.pageId === "employee-list";
  const storeNames = new Map(props.stores.map((store) => [store.id, store.name] as const));
  return filterEmployees(props.employees, {
    query: search.value,
    role: isEmployeeList ? employeeRoleFilter.value : "all",
    status: isEmployeeList ? employeeStatusFilter.value : "all",
    storeId: isEmployeeList ? employeeStoreFilter.value : "all",
    storeNames
  });
});
const employeeFilterStores = computed(() => props.isAdmin
  ? props.stores
  : props.stores.filter((store) => store.id === props.currentStoreId)
);
const employeePageCount = computed(() =>
  Math.max(1, Math.ceil(filteredEmployees.value.length / employeePageSize))
);
const pagedEmployees = computed(() => {
  const start = (employeePage.value - 1) * employeePageSize;
  return filteredEmployees.value.slice(start, start + employeePageSize);
});
const selectedEmployees = computed(() =>
  props.employees.filter((employee) => selectedEmployeeIds.value.includes(employee.id))
);
const selectedActiveEmployeeCount = computed(() =>
  selectedEmployees.value.filter((employee) => employee.active === 1).length
);
const selectedInactiveEmployeeCount = computed(() =>
  selectedEmployees.value.length - selectedActiveEmployeeCount.value
);
const selectedEmployeesOnPageCount = computed(() =>
  pagedEmployees.value.filter((employee) => selectedEmployeeIds.value.includes(employee.id)).length
);
const allEmployeesOnPageSelected = computed(() =>
  pagedEmployees.value.length > 0 && selectedEmployeesOnPageCount.value === pagedEmployees.value.length
);
const someEmployeesOnPageSelected = computed(() =>
  selectedEmployeesOnPageCount.value > 0 && !allEmployeesOnPageSelected.value
);
watch([search, employeeRoleFilter, employeeStatusFilter, employeeStoreFilter], () => {
  employeePage.value = 1;
});
watch([search, employeeRoleFilter, employeeStatusFilter, employeeStoreFilter, employeePage], () => {
  selectedEmployeeIds.value = [];
});
watch(employeePageCount, (count) => {
  if (employeePage.value > count) employeePage.value = count;
});
watch(() => props.employees, () => {
  selectedEmployeeIds.value = [];
});
watch(() => props.currentStoreId, () => {
  employeeStoreFilter.value = "all";
  employeePage.value = 1;
});
watch(() => props.pageId, (currentPage) => {
  if (currentPage !== "employee-list") selectedEmployeeIds.value = [];
  if (currentPage === "pos-devices" && props.isAdmin) emit("loadPosSessions");
}, { immediate:true });
function toggleEmployeeSelection(employeeId: number, selected: boolean) {
  selectedEmployeeIds.value = updateProductSelection(selectedEmployeeIds.value, [employeeId], selected);
}
function toggleEmployeesOnPageSelection(selected: boolean) {
  selectedEmployeeIds.value = updateProductSelection(
    selectedEmployeeIds.value,
    pagedEmployees.value.map((employee) => employee.id),
    selected
  );
}
function changeSelectedEmployeeStatus(active: boolean) {
  const employeeIds = selectedEmployees.value
    .filter((employee) => (employee.active === 1) !== active)
    .map((employee) => employee.id);
  if (employeeIds.length === 0) return;
  emit("bulkEmployeeStatusChange", employeeIds, active);
}
const filteredDiscounts = computed(() => {
  const query = search.value.trim().toLocaleLowerCase();
  return props.discounts.filter((discount) =>
    !query || `${discount.name} ${discount.discountType} ${discount.restricted ? "pin" : ""}`
      .toLocaleLowerCase().includes(query)
  );
});
const filteredActiveDiscounts = computed(() => filteredDiscounts.value.filter((discount) => discount.active === 1));
const selectedActiveDiscounts = computed(() =>
  props.discounts.filter((discount) => discount.active === 1 && discountSelectedIds.value.includes(discount.id))
);
const filteredSelectedDiscountCount = computed(() =>
  filteredActiveDiscounts.value.filter((discount) => discountSelectedIds.value.includes(discount.id)).length
);
const allFilteredDiscountsSelected = computed(() =>
  filteredActiveDiscounts.value.length > 0 &&
  filteredSelectedDiscountCount.value === filteredActiveDiscounts.value.length
);
const someFilteredDiscountsSelected = computed(() =>
  filteredSelectedDiscountCount.value > 0 && !allFilteredDiscountsSelected.value
);
const canSelectAllFilteredDiscounts = computed(() =>
  selectedActiveDiscounts.value.length +
  filteredActiveDiscounts.value.length -
  filteredSelectedDiscountCount.value <= 100
);
watch(pageId, (currentPage) => {
  if (currentPage !== "item-discounts") discountSelectedIds.value = [];
});
watch(discounts, (rules) => {
  const activeIds = new Set(rules.filter((discount) => discount.active === 1).map((discount) => discount.id));
  discountSelectedIds.value = discountSelectedIds.value.filter((id) => activeIds.has(id));
});
function toggleDiscountSelection(discountId: number, selected: boolean) {
  const ids = new Set(discountSelectedIds.value);
  if (selected) {
    if (ids.size >= 100) return;
    ids.add(discountId);
  }
  else ids.delete(discountId);
  discountSelectedIds.value = Array.from(ids);
}
function toggleFilteredDiscountSelection(selected: boolean) {
  if (selected && !canSelectAllFilteredDiscounts.value) return;
  const ids = new Set(discountSelectedIds.value);
  for (const discount of filteredActiveDiscounts.value) {
    if (selected) ids.add(discount.id);
    else ids.delete(discount.id);
  }
  discountSelectedIds.value = Array.from(ids);
}
function archiveSelectedDiscounts() {
  const selected = selectedActiveDiscounts.value;
  if (selected.length === 0) return;
  const names = selected.map((discount) => discount.name).join(", ");
  if (!window.confirm(`¿Retirar ${selected.length} descuento(s): ${names}? Dejarán de estar disponibles en caja, pero se conservará su historial.`)) return;
  emit("archiveDiscounts", selected.map((discount) => discount.id));
}
const filteredSuppliers = computed(() => {
  const query = search.value.trim().toLocaleLowerCase();
  return props.suppliers.filter((supplier) =>
    !query || [
      supplier.name, supplier.contact, supplier.phone, supplier.email, supplier.website,
      supplier.address, supplier.address_line_1, supplier.address_line_2, supplier.city,
      supplier.region, supplier.postal_code, supplier.country, supplier.notes
    ].join(" ").toLocaleLowerCase().includes(query)
  );
});
const supplierPageCount = computed(() =>
  Math.max(1, Math.ceil(filteredSuppliers.value.length / supplierPageSize))
);
const displayedSuppliers = computed(() => {
  const start = (supplierPage.value - 1) * supplierPageSize;
  return filteredSuppliers.value.slice(start, start + supplierPageSize);
});
watch([search, filteredSuppliers], () => {
  supplierPage.value = 1;
});
watch(supplierPageCount, (pageCount) => {
  if (supplierPage.value > pageCount) supplierPage.value = pageCount;
});
const filteredPurchaseOrders = computed(() => {
  return filterPurchaseOrders(props.purchaseOrders, {
    query: search.value,
    status: purchaseOrderStatusFilter.value,
    supplierId: purchaseOrderSupplierFilter.value
  });
});
const purchaseOrderSuppliers = computed(() => {
  const supplierNames = new Map(suppliers.value.map(({ id, name }) => [id, name]));
  for (const order of props.purchaseOrders) {
    if (!supplierNames.has(order.supplier_id)) supplierNames.set(order.supplier_id, order.supplier_name);
  }
  return Array.from(supplierNames, ([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "es-MX", { sensitivity: "base" }));
});
const purchaseOrderPageCount = computed(() =>
  Math.max(1, Math.ceil(filteredPurchaseOrders.value.length / purchaseOrderPageSize))
);
const displayedPurchaseOrders = computed(() => {
  const start = (purchaseOrderPage.value - 1) * purchaseOrderPageSize;
  return filteredPurchaseOrders.value.slice(start, start + purchaseOrderPageSize);
});
watch([search, purchaseOrderStatusFilter, purchaseOrderSupplierFilter], () => {
  purchaseOrderPage.value = 1;
});
watch(purchaseOrderPageCount, (pageCount) => {
  if (purchaseOrderPage.value > pageCount) purchaseOrderPage.value = pageCount;
});
const filteredTransfers = computed(() => {
  return filterAndSortTransfers(props.transfers, {
    query: search.value,
    status: transferStatusFilter.value,
    sourceStoreId: transferSourceFilter.value,
    destinationStoreId: transferDestinationFilter.value,
    sortBy: transferSortBy.value,
    sortOrder: transferSortOrder.value
  });
});
const transferPageCount = computed(() => Math.max(1, Math.ceil(filteredTransfers.value.length / transferPageSize.value)));
const displayedTransfers = computed(() => {
  const start = (transferPage.value - 1) * transferPageSize.value;
  return filteredTransfers.value.slice(start, start + transferPageSize.value);
});
const selectedTransfer = computed(() =>
  props.transfers.find((transfer) => transfer.id === selectedTransferId.value) || null
);
watch(selectedTransfer, (transfer) => {
  if (!transfer) return;
  transferReceiveQuantities.value = Object.fromEntries(
    transfer.lines.map((line) => [line.id, Math.max(0, line.dispatched_quantity - line.received_quantity)])
  );
  transferReceiptError.value = "";
});
function transferQuantitySummary(transfer: (typeof props.transfers)[number], quantity: "requested" | "received") {
  const grouped = new Map<string, number>();
  for (const line of transfer.lines) {
    const amount = quantity === "requested" ? line.requested_quantity : line.received_quantity;
    grouped.set(line.unit_code, (grouped.get(line.unit_code) || 0) + amount);
  }
  return Array.from(grouped, ([unit, amount]) => `${formatQuantity(amount)} ${measurementUnitLabel(unit)}`).join(" · ") || "—";
}
watch([search, transferStatusFilter, transferSourceFilter, transferDestinationFilter], () => {
  transferPage.value = 1;
  transferPageDraft.value = "1";
  transferPageError.value = "";
});
watch(transferPageCount, (pageCount) => {
  if (transferPage.value > pageCount) {
    transferPage.value = pageCount;
    transferPageDraft.value = String(pageCount);
  }
});
function applyTransferPage() {
  const page = Number(transferPageDraft.value);
  if (!Number.isInteger(page) || page < 1 || page > transferPageCount.value) {
    transferPageError.value = `Indica una página entre 1 y ${transferPageCount.value}.`;
    return;
  }
  transferPageError.value = "";
  transferPage.value = page;
}
function openTransferDetail(transfer: (typeof props.transfers)[number]) {
  selectedTransferId.value = transfer.id;
  transferReceiptError.value = "";
  transferReceiveQuantities.value = Object.fromEntries(
    transfer.lines.map((line) => [line.id, Math.max(0, line.dispatched_quantity - line.received_quantity)])
  );
}
function submitTransferReceipt() {
  const transfer = selectedTransfer.value;
  if (!transfer) return;
  const lines = transfer.lines
    .map((line) => ({ line, quantity: Number(transferReceiveQuantities.value[line.id] || 0) }))
    .filter(({ quantity }) => quantity > 0);
  if (!lines.length) {
    transferReceiptError.value = "Indica una cantidad mayor que cero para al menos un artículo.";
    return;
  }
  for (const { line, quantity } of lines) {
    const remaining = line.dispatched_quantity - line.received_quantity;
    if (!isValidQuantity(quantity, line.unit_code) || quantity > remaining) {
      transferReceiptError.value = `La cantidad de ${line.product_name} debe ser válida y no superar las ${formatQuantity(remaining)} pendientes.`;
      return;
    }
  }
  transferReceiptError.value = "";
  emit("receiveTransfer", transfer, lines.map(({ line, quantity }) => ({ lineId: line.id, quantity })));
}
const filteredMovements = computed(() => {
  const query = search.value.trim().toLocaleLowerCase();
  const movements = Array.isArray(props.inventoryMovements) ? props.inventoryMovements : [];
  return movements.filter((movement) =>
    (props.pageId !== "stock-adjustments" || movement.adjustment_id === null) &&
    (!query || `${movement.product_name} ${movement.reason} ${movement.movement_type}`.toLocaleLowerCase().includes(query))
  );
});
const displayedMovements = computed(() => filteredMovements.value.filter((movement) =>
  props.pageId !== "stock-adjustments" || movement.movement_type.startsWith("adjustment")
));
const filteredStockAdjustments = computed(() => {
  const query = search.value.trim().toLocaleLowerCase();
  const adjustments = Array.isArray(props.inventoryAdjustments) ? props.inventoryAdjustments : [];
  return adjustments.filter((adjustment) => {
    if (stockAdjustmentReasonFilter.value !== "all" && adjustment.reason !== stockAdjustmentReasonFilter.value) return false;
    return !query || [
      `aj${adjustment.id}`, adjustment.reason, adjustment.notes, adjustment.store_name,
      adjustment.user_name || "", adjustment.created_at,
      ...adjustment.lines.flatMap((line) => [line.product_name, line.sku])
    ].join(" ").toLocaleLowerCase().includes(query);
  });
});
const selectedStockAdjustment = computed(() =>
  (Array.isArray(props.inventoryAdjustments) ? props.inventoryAdjustments : [])
    .find((adjustment) => adjustment.id === selectedStockAdjustmentId.value) || null
);
const stockAdjustmentPageCount = computed(() =>
  Math.max(1, Math.ceil(filteredStockAdjustments.value.length / stockAdjustmentPageSize))
);
const displayedStockAdjustments = computed(() => {
  const start = (stockAdjustmentPage.value - 1) * stockAdjustmentPageSize;
  return filteredStockAdjustments.value.slice(start, start + stockAdjustmentPageSize);
});
watch([search, stockAdjustmentReasonFilter], () => {
  stockAdjustmentPage.value = 1;
});
watch(() => props.currentStoreId, () => {
  selectedStockAdjustmentId.value = null;
  stockAdjustmentPage.value = 1;
});
watch(stockAdjustmentPageCount, (pageCount) => {
  if (stockAdjustmentPage.value > pageCount) stockAdjustmentPage.value = pageCount;
});
function stockAdjustmentReasonLabel(reason: string) {
  const labels: Record<string, string> = {
    receive_items: "Recibir artículos",
    inventory_count: "Recuento de inventario",
    loss: "Pérdida",
    damaged: "Dañado"
  };
  return labels[reason] || reason;
}
function isInventoryHistoryRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isInventoryHistoryMovement(value: unknown): value is InventoryHistoryMovementRow {
  if (!isInventoryHistoryRecord(value)) return false;
  return Number.isSafeInteger(value.id) && Number.isSafeInteger(value.product_id) &&
    typeof value.product_name === "string" && typeof value.sku === "string" &&
    (value.unit_code === null || typeof value.unit_code === "string") &&
    (value.stock_after === null || typeof value.stock_after === "number") &&
    (value.variant_id === null || Number.isSafeInteger(value.variant_id)) &&
    (value.variant_name === null || typeof value.variant_name === "string") &&
    Number.isSafeInteger(value.store_id) &&
    typeof value.store_name === "string" &&
    (value.user_id === null || Number.isSafeInteger(value.user_id)) &&
    (value.user_name === null || typeof value.user_name === "string") &&
    typeof value.movement_type === "string" && typeof value.quantity === "number" &&
    (value.reason === null || typeof value.reason === "string") && typeof value.created_at === "string";
}
function isInventoryHistoryReceipt(value: unknown): value is InventoryHistoryReceiptRow {
  if (!isInventoryHistoryRecord(value)) return false;
  return Number.isSafeInteger(value.id) && Number.isSafeInteger(value.product_id) &&
    typeof value.product_name === "string" && typeof value.sku === "string" &&
    typeof value.quantity === "number" && (value.unit_cost === null || typeof value.unit_cost === "number") &&
    (value.currency === null || value.currency === "MXN" || value.currency === "USD") &&
    (value.unit_code === null || typeof value.unit_code === "string") &&
    (value.stock_after === null || typeof value.stock_after === "number") &&
    typeof value.supplier === "string" && typeof value.reference === "string" &&
    Number.isSafeInteger(value.store_id) && typeof value.store_name === "string" &&
    (value.user_id === null || Number.isSafeInteger(value.user_id)) &&
    (value.received_by === null || typeof value.received_by === "string") &&
    typeof value.created_at === "string";
}
function isInventoryHistoryPage<T>(
  value: unknown,
  isRow: (entry: unknown) => entry is T,
  requiresTypes = false
): value is InventoryHistoryPage<T> {
  if (!isInventoryHistoryRecord(value) || !Array.isArray(value.rows) ||
    !value.rows.every(isRow) || !Number.isSafeInteger(value.total) ||
    !Number.isSafeInteger(value.page) || !Number.isSafeInteger(value.limit)) return false;
  return !requiresTypes || (Array.isArray(value.reasons) && value.reasons.every((reason) => typeof reason === "string"));
}

let inventoryHistoryMovementController: AbortController | null = null;
let inventoryHistoryReceiptController: AbortController | null = null;
let inventoryHistoryReloadTimer: number | null = null;

const inventoryHistoryPageCount = computed(() =>
  Math.max(1, Math.ceil(inventoryHistoryTotal.value / inventoryHistoryPageSize.value))
);
const inventoryReceiptHistoryPageCount = computed(() =>
  Math.max(1, Math.ceil(inventoryReceiptHistoryTotal.value / inventoryHistoryPageSize.value))
);

function inventoryHistoryParams(page: number, exportCsv = false, includeReason = false) {
  const params = new URLSearchParams({
    from: inventoryHistoryDateFrom.value,
    to: inventoryHistoryDateTo.value,
    page: String(page),
    limit: String(inventoryHistoryPageSize.value)
  });
  const storeSelection = inventoryHistoryStoreSelection.value || String(props.currentStoreId ?? "");
  if (storeSelection) params.set("storeIds", storeSelection);
  if (props.isAdmin && inventoryHistoryEmployeeSelection.value !== "all") {
    params.set("employeeId", inventoryHistoryEmployeeSelection.value);
  }
  if (includeReason && inventoryHistoryReason.value !== "all") {
    params.set("reason", inventoryHistoryReason.value);
  }
  if (search.value.trim()) params.set("search", search.value.trim());
  if (exportCsv) params.set("export", "csv");
  return params;
}

async function loadInventoryHistoryMovements() {
  inventoryHistoryMovementController?.abort();
  const controller = new AbortController();
  inventoryHistoryMovementController = controller;
  inventoryHistoryLoading.value = true;
  inventoryHistoryError.value = "";
  try {
    const response = await fetch(`/api/inventory/history?${inventoryHistoryParams(inventoryHistoryPage.value, false, true)}`, {
      credentials: "include",
      signal: controller.signal
    });
    const payload = await readApiJson(response, "No se pudo cargar el historial de inventario");
    if (!isInventoryHistoryPage(payload, isInventoryHistoryMovement, true)) {
      throw new Error("El servidor devolvió datos de historial de inventario no válidos.");
    }
    inventoryHistoryRows.value = payload.rows;
    inventoryHistoryTypes.value = payload.reasons || [];
    inventoryHistoryTotal.value = payload.total;
    inventoryHistoryPage.value = payload.page;
  } catch (error) {
    if (controller.signal.aborted) return;
    inventoryHistoryRows.value = [];
    inventoryHistoryTypes.value = [];
    inventoryHistoryTotal.value = 0;
    inventoryHistoryError.value = error instanceof Error ? error.message : "No se pudo cargar el historial de inventario.";
  } finally {
    if (inventoryHistoryMovementController === controller) {
      inventoryHistoryMovementController = null;
      inventoryHistoryLoading.value = false;
    }
  }
}

async function loadInventoryReceiptHistory() {
  if (!can("manage_inventory")) {
    inventoryReceiptHistoryRows.value = [];
    inventoryReceiptHistoryTotal.value = 0;
    inventoryReceiptHistoryError.value = "";
    return;
  }
  inventoryHistoryReceiptController?.abort();
  const controller = new AbortController();
  inventoryHistoryReceiptController = controller;
  inventoryReceiptHistoryLoading.value = true;
  inventoryReceiptHistoryError.value = "";
  try {
    const response = await fetch(`/api/inventory/receipt-history?${inventoryHistoryParams(inventoryReceiptHistoryPage.value)}`, {
      credentials: "include",
      signal: controller.signal
    });
    const payload = await readApiJson(response, "No se pudieron cargar las entradas recibidas");
    if (!isInventoryHistoryPage(payload, isInventoryHistoryReceipt)) {
      throw new Error("El servidor devolvió datos de entradas recibidas no válidos.");
    }
    inventoryReceiptHistoryRows.value = payload.rows;
    inventoryReceiptHistoryTotal.value = payload.total;
    inventoryReceiptHistoryPage.value = payload.page;
  } catch (error) {
    if (controller.signal.aborted) return;
    inventoryReceiptHistoryRows.value = [];
    inventoryReceiptHistoryTotal.value = 0;
    inventoryReceiptHistoryError.value = error instanceof Error ? error.message : "No se pudieron cargar las entradas recibidas.";
  } finally {
    if (inventoryHistoryReceiptController === controller) {
      inventoryHistoryReceiptController = null;
      inventoryReceiptHistoryLoading.value = false;
    }
  }
}

function scheduleInventoryHistoryReload() {
  if (inventoryHistoryReloadTimer !== null) window.clearTimeout(inventoryHistoryReloadTimer);
  inventoryHistoryReloadTimer = window.setTimeout(() => {
    inventoryHistoryReloadTimer = null;
    if (props.pageId !== "inventory-history") return;
    void loadInventoryHistoryMovements();
    void loadInventoryReceiptHistory();
  }, 180);
}

watch([search, inventoryHistoryDateFrom, inventoryHistoryDateTo, inventoryHistoryStoreSelection, inventoryHistoryEmployeeSelection, inventoryHistoryReason], () => {
  inventoryHistoryPage.value = 1;
  inventoryReceiptHistoryPage.value = 1;
  scheduleInventoryHistoryReload();
});
watch([inventoryHistoryPage, inventoryReceiptHistoryPage, inventoryHistoryPageSize], scheduleInventoryHistoryReload);
watch(() => props.pageId, (pageId) => {
  if (pageId === "inventory-history") {
    scheduleInventoryHistoryReload();
    return;
  }
  inventoryHistoryMovementController?.abort();
  inventoryHistoryReceiptController?.abort();
  if (inventoryHistoryReloadTimer !== null) {
    window.clearTimeout(inventoryHistoryReloadTimer);
    inventoryHistoryReloadTimer = null;
  }
}, { immediate: true });
watch(() => props.currentStoreId, (storeId) => {
  if (!props.isAdmin) inventoryHistoryStoreSelection.value = String(storeId ?? "");
});
onBeforeUnmount(() => {
  inventoryHistoryMovementController?.abort();
  inventoryHistoryReceiptController?.abort();
  if (inventoryHistoryReloadTimer !== null) window.clearTimeout(inventoryHistoryReloadTimer);
});

async function exportInventoryHistory(source: "movements" | "receipts") {
  if (inventoryHistoryExporting.value) return;
  inventoryHistoryExporting.value = source;
  try {
    const endpoint = source === "movements" ? "/api/inventory/history" : "/api/inventory/receipt-history";
    const response = await fetch(`${endpoint}?${inventoryHistoryParams(1, true, source === "movements")}`, {
      credentials: "include"
    });
    if (!response.ok) await readApiJson(response, "No se pudo exportar el historial de inventario");
    const blob = await response.blob();
    const filename = source === "movements"
      ? `historial-inventario-${inventoryHistoryDateFrom.value}-${inventoryHistoryDateTo.value}.csv`
      : `entradas-inventario-${inventoryHistoryDateFrom.value}-${inventoryHistoryDateTo.value}.csv`;
    downloadBlob(blob, filename);
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo exportar el historial de inventario.";
    if (source === "movements") inventoryHistoryError.value = message;
    else inventoryReceiptHistoryError.value = message;
  } finally {
    inventoryHistoryExporting.value = null;
  }
}
const filteredTimeClockEntries = computed(() => {
  return props.timeClock.entries;
});
const hoursByEmployee = computed(() => {
  return props.timeClock.totalsByEmployee.map((total) => ({
    userId: total.userId,
    name: total.employeeName,
    storeId: total.storeId,
    storeName: total.storeName,
    entries: total.entryCount,
    minutes: total.durationMinutes
  }));
});
const hoursWorkedPageCount = computed(() =>
  Math.max(1, Math.ceil(hoursByEmployee.value.length / hoursWorkedPageSize.value))
);
const hoursWorkedPageRows = computed(() => {
  const start = (hoursWorkedPage.value - 1) * hoursWorkedPageSize.value;
  return hoursByEmployee.value.slice(start, start + hoursWorkedPageSize.value);
});
const hoursWorkedTotalEntries = computed(() =>
  hoursByEmployee.value.reduce((total, row) => total + row.entries, 0)
);
const hoursWorkedTotalMinutes = computed(() =>
  hoursByEmployee.value.reduce((total, row) => total + row.minutes, 0)
);
const timeClockManualEmployees = computed(() => employees.value.filter((employee) =>
  employee.role === "admin" || employee.storeIds.includes(timeClockManualForm.value.storeId)
));
const timeClockManualDuration = computed(() => {
  const start = Date.parse(timeClockManualForm.value.clockedInAt);
  const end = Date.parse(timeClockManualForm.value.clockedOutAt);
  return Number.isFinite(start) && Number.isFinite(end) && end > start
    ? Math.floor((end - start) / 60000)
    : null;
});
watch(() => [
  props.timeClock.filters.from,
  props.timeClock.filters.until,
  props.timeClock.filters.storeId,
  props.timeClock.filters.employeeId,
  props.timeClock.pagination.page,
  props.timeClock.pagination.limit
], ([from, until, storeId, employeeId, page, limit]) => {
  timeClockFrom.value = typeof from === "string" ? dateInputValue(new Date(from)) : "";
  timeClockUntil.value = typeof until === "string"
    ? dateInputValue(new Date(new Date(until).getTime() - 1))
    : "";
  timeClockStoreFilter.value = storeId ?? "all";
  timeClockEmployeeFilter.value = employeeId ?? "all";
  timeClockPage.value = page ?? 1;
  timeClockPageSize.value = limit ?? 10;
}, { immediate: true });
watch(() => props.timeClock.actionLoading, (loading, wasLoading) => {
  if (wasLoading && !loading && timeClockManualPending.value) {
    timeClockManualPending.value = false;
    if (!props.timeClock.actionError) {
      timeClockManualOpen.value = false;
      timeClockManualForm.value = {
        userId: 0,
        storeId: currentStoreId.value ?? 0,
        clockedInAt: "",
        clockedOutAt: ""
      };
    }
  }
});
function timeClockDateBoundary(value: string, nextDay = false) {
  const date = new Date(`${value}T00:00:00`);
  if (nextDay) date.setDate(date.getDate() + 1);
  return date.toISOString();
}
function refreshTimeClockPage(page = 1) {
  timeClockFilterError.value = "";
  if (Boolean(timeClockFrom.value) !== Boolean(timeClockUntil.value)) {
    timeClockFilterError.value = "Selecciona ambas fechas para filtrar por periodo.";
    return;
  }
  if (timeClockFrom.value && timeClockFrom.value > timeClockUntil.value) {
    timeClockFilterError.value = "La fecha inicial debe ser anterior o igual a la fecha final.";
    return;
  }
  const query: BackOfficeTimeClockQuery = {
    from: timeClockFrom.value ? timeClockDateBoundary(timeClockFrom.value) : null,
    until: timeClockUntil.value ? timeClockDateBoundary(timeClockUntil.value, true) : null,
    storeId: isAdmin.value && timeClockStoreFilter.value !== "all" ? timeClockStoreFilter.value : null,
    employeeId: isAdmin.value && timeClockEmployeeFilter.value !== "all" ? timeClockEmployeeFilter.value : null,
    page,
    limit: timeClockPageSize.value
  };
  timeClockPage.value = page;
  emit("refreshTimeClock", query);
}
function refreshHoursWorked(page = 1) {
  hoursWorkedFilterError.value = "";
  if (!hoursWorkedFrom.value || !hoursWorkedUntil.value ||
    Number.isNaN(Date.parse(`${hoursWorkedFrom.value}T12:00:00`)) ||
    Number.isNaN(Date.parse(`${hoursWorkedUntil.value}T12:00:00`)) ||
    hoursWorkedFrom.value > hoursWorkedUntil.value) {
    hoursWorkedFilterError.value = "Selecciona un rango de fechas válido.";
    return;
  }
  hoursWorkedPage.value = page;
  emit("refreshTimeClock", {
    from: timeClockDateBoundary(hoursWorkedFrom.value),
    until: timeClockDateBoundary(hoursWorkedUntil.value, true),
    storeId: isAdmin.value && hoursWorkedStoreFilter.value !== "all" ? hoursWorkedStoreFilter.value : null,
    employeeId: isAdmin.value && hoursWorkedEmployeeFilter.value !== "all" ? hoursWorkedEmployeeFilter.value : null,
    page: 1,
    limit: timeClockPageSize.value
  });
}
function resetHoursWorkedFilters() {
  hoursWorkedFrom.value = shiftDate(reportToday, -29);
  hoursWorkedUntil.value = reportToday;
  hoursWorkedStoreFilter.value = "all";
  hoursWorkedEmployeeFilter.value = "all";
  refreshHoursWorked(1);
}
function exportHoursWorkedCsv() {
  const rows = [
    ["Empleado", "Sucursal", "Marcajes", "Minutos trabajados", "Horas trabajadas"],
    ...hoursByEmployee.value.map((row) => [
      row.name,
      row.storeName,
      row.entries,
      row.minutes,
      (row.minutes / 60).toFixed(2)
    ])
  ];
  downloadCsvRows(rows, `horas-trabajadas-${hoursWorkedFrom.value}-${hoursWorkedUntil.value}.csv`);
}
watch(pageId, (nextPage) => {
  if (nextPage === "hours-worked") refreshHoursWorked(1);
});
watch(hoursByEmployee, () => {
  if (hoursWorkedPage.value > hoursWorkedPageCount.value) {
    hoursWorkedPage.value = hoursWorkedPageCount.value;
  }
});
function submitManualTimeClockEntry() {
  timeClockManualError.value = "";
  const { userId, storeId, clockedInAt, clockedOutAt } = timeClockManualForm.value;
  if (!Number.isSafeInteger(userId) || userId < 1 || !Number.isSafeInteger(storeId) || storeId < 1) {
    timeClockManualError.value = "Selecciona un empleado y una sucursal.";
    return;
  }
  if (!clockedInAt || !clockedOutAt || timeClockManualDuration.value === null) {
    timeClockManualError.value = "La salida debe ser posterior a la entrada y ambos horarios son obligatorios.";
    return;
  }
  emit("createTimeClockEntry", {
    userId,
    storeId,
    clockedInAt: new Date(clockedInAt).toISOString(),
    clockedOutAt: new Date(clockedOutAt).toISOString()
  });
  timeClockManualPending.value = true;
}
function changeManualTimeClockStore() {
  if (!timeClockManualEmployees.value.some((employee) => employee.id === timeClockManualForm.value.userId)) {
    timeClockManualForm.value.userId = 0;
  }
}
const currentSummaryRows = computed(() => summaryRows.value.filter((row) =>
  row.date >= dateFrom.value && row.date <= dateTo.value
));
const previousSummaryRows = computed(() => summaryRows.value.filter((row) =>
  row.date >= previousPeriodFrom.value && row.date < dateFrom.value
));
function summarizeSalesRows(rows: DailySalesSummaryRow[]): SalesSummaryTotal[] {
  const totals = new Map<string, SalesSummaryTotal & { allCostsKnown: boolean; costTotal: number }>();
  for (const row of rows) {
    const total = totals.get(row.currency) || {
      currency: row.currency,
      tickets: 0,
      grossSales: 0,
      refunds: 0,
      discounts: 0,
      netSales: 0,
      netCollected: 0,
      costOfGoods: 0,
      grossProfit: 0,
      tax: 0,
      revenue: 0,
      allCostsKnown: true,
      costTotal: 0
    };
    total.tickets += row.tickets;
    total.grossSales += row.grossSales;
    total.refunds += row.refunds;
    total.discounts += row.discounts;
    total.netSales += row.netSales;
    total.netCollected += row.revenue;
    total.tax += row.tax;
    total.revenue += row.revenue;
    if (row.costOfGoods === null) {
      total.allCostsKnown = false;
    } else {
      total.costTotal += row.costOfGoods;
    }
    totals.set(row.currency, total);
  }
  return Array.from(totals.values()).map((total) => {
    const costOfGoods = total.allCostsKnown ? roundSummaryMoney(total.costTotal) : null;
    const netSales = roundSummaryMoney(total.netSales);
    return {
      currency: total.currency,
      tickets: total.tickets,
      grossSales: roundSummaryMoney(total.grossSales),
      refunds: roundSummaryMoney(total.refunds),
      discounts: roundSummaryMoney(total.discounts),
      netSales,
      netCollected: roundSummaryMoney(total.netCollected),
      costOfGoods,
      grossProfit: costOfGoods === null ? null : roundSummaryMoney(netSales - costOfGoods),
      tax: roundSummaryMoney(total.tax),
      revenue: roundSummaryMoney(total.revenue)
    };
  }).sort((left, right) => left.currency.localeCompare(right.currency));
}
function roundSummaryMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
const currentPeriodTotals = computed<SalesSummaryTotal[]>(() => props.pageId === "sales-summary"
  ? summarizeSalesRows(currentSummaryRows.value)
  : salesPeriodTotals(periodSales.value).map((total) => ({
    ...total,
    netSales: total.netCollected,
    costOfGoods: null,
    grossProfit: null,
    tax: 0,
    revenue: total.netCollected
  })));
const previousPeriodTotals = computed<SalesSummaryTotal[]>(() => props.pageId === "sales-summary"
  ? summarizeSalesRows(previousSummaryRows.value)
  : salesPeriodTotals(previousPeriodSales.value).map((total) => ({
    ...total,
    netSales: total.netCollected,
    costOfGoods: null,
    grossProfit: null,
    tax: 0,
    revenue: total.netCollected
  })));
const periodComparison = computed(() => currentPeriodTotals.value.map((current) => {
  const previous = previousPeriodTotals.value.find((total) => total.currency === current.currency);
  return {
    currency: current.currency,
    current,
    previous,
    metrics: props.pageId === "sales-summary"
      ? [
        { label: "Ventas brutas", value: current.grossSales, previous: previous?.grossSales ?? 0 },
        { label: "Reembolsos", value: current.refunds, previous: previous?.refunds ?? 0 },
        { label: "Descuentos", value: current.discounts, previous: previous?.discounts ?? 0 },
        { label: "Ventas netas", value: current.netSales, previous: previous?.netSales ?? 0 },
        { label: "Beneficio bruto", value: current.grossProfit, previous: previous?.grossProfit ?? null }
      ]
      : [
        { label: "Ventas brutas", value: current.grossSales, previous: previous?.grossSales ?? 0 },
        { label: "Reembolsos", value: current.refunds, previous: previous?.refunds ?? 0 },
        { label: "Descuentos", value: current.discounts, previous: previous?.discounts ?? 0 },
        { label: "Cobro neto", value: current.netCollected, previous: previous?.netCollected ?? 0 }
      ]
  };
}));
const topPeriodProducts = computed(() => props.pageId === "sales-summary"
  ? summaryTopProducts.value.map((product) => ({
    label: product.name,
    quantity: product.quantity,
    amount: product.revenue,
    currency: product.currency
  }))
  : salesByItem(periodSales.value).slice(0, 10));
function weekStartDate(dateKey: string) {
  const date = new Date(`${dateKey}T12:00:00`);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return dateInputValue(date);
}
function summaryPeriodKeys(from: string, to: string, grouping: "day" | "week") {
  const keys: string[] = [];
  let date = grouping === "week" ? weekStartDate(from) : from;
  const finalDate = grouping === "week" ? weekStartDate(to) : to;
  while (date <= finalDate) {
    keys.push(date);
    date = shiftDate(date, grouping === "week" ? 7 : 1);
  }
  return keys;
}
function itemSalesPeriodKeys(from: string, to: string, grouping: SalesByItemGrouping) {
  const keys: string[] = [];
  if (grouping === "hour") {
    for (let date = from; date <= to; date = shiftDate(date, 1)) {
      for (let hour = 0; hour < 24; hour += 1) {
        keys.push(`${date} ${String(hour).padStart(2, "0")}:00`);
      }
    }
    return keys;
  }
  let date = from;
  if (grouping === "week") date = weekStartDate(from);
  if (grouping === "month") date = `${from.slice(0, 7)}-01`;
  if (grouping === "quarter") {
    const month = Math.floor((Number(from.slice(5, 7)) - 1) / 3) * 3 + 1;
    date = `${from.slice(0, 4)}-${String(month).padStart(2, "0")}-01`;
  }
  if (grouping === "year") date = `${from.slice(0, 4)}-01-01`;
  let finalDate = to;
  if (grouping === "week") finalDate = weekStartDate(to);
  if (grouping === "month") finalDate = `${to.slice(0, 7)}-01`;
  if (grouping === "quarter") {
    const month = Math.floor((Number(to.slice(5, 7)) - 1) / 3) * 3 + 1;
    finalDate = `${to.slice(0, 4)}-${String(month).padStart(2, "0")}-01`;
  }
  if (grouping === "year") finalDate = `${to.slice(0, 4)}-01-01`;
  while (date <= finalDate) {
    keys.push(date);
    if (grouping === "day") date = shiftDate(date, 1);
    else if (grouping === "week") date = shiftDate(date, 7);
    else {
      const next = new Date(`${date}T12:00:00`);
      next.setMonth(next.getMonth() + (grouping === "quarter" ? 3 : 12));
      date = dateInputValue(next);
    }
  }
  return keys;
}
function itemSalesPeriodLabel(date: string, grouping: SalesByItemGrouping) {
  if (grouping === "hour") return `${date.slice(11, 13)} h`;
  const value = new Date(`${date}T12:00:00`);
  if (grouping === "year") return date.slice(0, 4);
  if (grouping === "quarter") return `T${Math.floor(value.getMonth() / 3) + 1} ${value.getFullYear()}`;
  if (grouping === "month") return value.toLocaleDateString("es-MX", { month: "short", year: "2-digit" });
  const formatted = value.toLocaleDateString("es-MX", { day: "2-digit", month: "short" });
  return grouping === "week" ? `Sem. ${formatted}` : formatted;
}
function itemSalesGroupingLabel(grouping: SalesByItemGrouping) {
  return ({
    hour: "Hora",
    day: "Día",
    week: "Semana",
    month: "Mes",
    quarter: "Trimestre",
    year: "Año"
  })[grouping];
}
function groupSummaryRows(rows: DailySalesSummaryRow[], grouping: "day" | "week"): DailySalesSummaryRow[] {
  const grouped = new Map<string, DailySalesSummaryRow & { allCostsKnown: boolean; costTotal: number }>();
  for (const row of rows) {
    const date = grouping === "week" ? weekStartDate(row.date) : row.date;
    const key = `${date}:${row.currency}`;
    const total = grouped.get(key) || {
      ...row,
      date,
      tickets: 0,
      grossSales: 0,
      refunds: 0,
      discounts: 0,
      netSales: 0,
      costOfGoods: 0,
      grossProfit: 0,
      margin: null,
      tax: 0,
      revenue: 0,
      uncostedQuantity: 0,
      allCostsKnown: true,
      costTotal: 0
    };
    total.tickets += row.tickets;
    total.grossSales += row.grossSales;
    total.refunds += row.refunds;
    total.discounts += row.discounts;
    total.netSales += row.netSales;
    total.tax += row.tax;
    total.revenue += row.revenue;
    total.uncostedQuantity += row.uncostedQuantity;
    if (row.costOfGoods === null) {
      total.allCostsKnown = false;
    } else {
      total.costTotal += row.costOfGoods;
    }
    grouped.set(key, total);
  }
  return Array.from(grouped.values()).map((row) => {
    row.costOfGoods = row.allCostsKnown ? roundSummaryMoney(row.costTotal) : null;
    row.grossProfit = row.costOfGoods === null ? null : roundSummaryMoney(row.netSales - row.costOfGoods);
    row.margin = row.grossProfit === null || row.netSales === 0
      ? null
      : Math.round(row.grossProfit / row.netSales * 10000) / 100;
    return row;
  }).sort((left, right) => left.date.localeCompare(right.date) || left.currency.localeCompare(right.currency));
}
const currentGroupedSummaryRows = computed(() => groupSummaryRows(currentSummaryRows.value, summaryGrouping.value));
const summaryTablePageCount = computed(() => Math.max(1, Math.ceil(currentGroupedSummaryRows.value.length / summaryTablePageSize.value)));
const itemSalesPageCount = computed(() => Math.max(1, Math.ceil(itemSalesTotal.value / itemSalesPageSize.value)));
const categorySalesPageCount = computed(() => Math.max(1, Math.ceil(categorySalesTotal.value / categorySalesPageSize.value)));
const employeeSalesPageCount = computed(() => Math.max(1, Math.ceil(employeeSalesTotal.value / employeeSalesPageSize.value)));
const modifierSalesPageCount = computed(() => Math.max(1, Math.ceil(modifierSalesTotal.value / modifierSalesPageSize.value)));
const discountSalesPageCount = computed(() => Math.max(1, Math.ceil(discountSalesTotal.value / discountSalesPageSize.value)));
const taxSalesPageCount = computed(() => Math.max(1, Math.ceil(taxSalesTotal.value / taxSalesPageSize.value)));
const cashDrawerPageCount = computed(() => Math.max(1, Math.ceil(cashDrawerTotal.value / cashDrawerPageSize.value)));
const itemSalesGroupedRows = computed(() => itemSalesDailyRows.value);
const itemSalesChartSeries = computed(() => {
  const periods = itemSalesPeriodKeys(dateFrom.value, dateTo.value, itemSalesGrouping.value)
    .map((date) => ({ date, label: itemSalesPeriodLabel(date, itemSalesGrouping.value) }));
  const currencies = Array.from(new Set(itemSalesGroupedRows.value.map((row) => row.currency))).sort();
  return currencies.map((currency) => {
    const currencyRows = new Map(itemSalesGroupedRows.value
      .filter((row) => row.currency === currency)
      .map((row) => [row.date, row]));
    const days = periods.map((period) => {
      const row = currencyRows.get(period.date);
      return {
        ...period,
        amount: itemSalesMetric.value === "netSales"
          ? row?.netSales ?? 0
          : row ? row.grossProfit : 0
      };
    });
    const maximum = Math.max(0, ...days.flatMap((day) => day.amount === null ? [] : [Math.abs(day.amount)]));
    const hasNegative = days.some((day) => day.amount !== null && day.amount < 0);
    const minimumValue = Math.min(0, ...days.flatMap((day) => day.amount === null ? [] : [day.amount]));
    const maximumValue = Math.max(0, ...days.flatMap((day) => day.amount === null ? [] : [day.amount]));
    const valueRange = maximumValue - minimumValue || 1;
    const lineSegments: string[] = [];
    let activeSegment: string[] = [];
    const flushSegment = () => {
      if (activeSegment.length) lineSegments.push(activeSegment.join(" "));
      activeSegment = [];
    };
    const lineDots: Array<{ x: number; y: number; date: string; amount: number }> = [];
    days.forEach((day, index) => {
      if (day.amount === null) {
        flushSegment();
        return;
      }
      const x = days.length <= 1 ? 50 : index / (days.length - 1) * 100;
      const y = 90 - ((day.amount - minimumValue) / valueRange) * 80;
      activeSegment.push(`${x},${y}`);
      lineDots.push({ x, y, date: day.date, amount: day.amount });
    });
    flushSegment();
    const piePalette = ["#4e8f3d", "#73a85f", "#9bc184", "#c5dcae", "#d0a447", "#b87942", "#8d6950", "#668b8a"];
    const positiveValues = days
      .filter((day): day is typeof day & { amount: number } => day.amount !== null && day.amount > 0)
      .sort((left, right) => right.amount - left.amount);
    const pieItems = positiveValues.slice(0, 7).map((day, index) => ({
      label: day.label,
      amount: day.amount,
      color: piePalette[index]
    }));
    const otherAmount = positiveValues.slice(7).reduce((sum, day) => sum + day.amount, 0);
    if (otherAmount > 0) pieItems.push({ label: "Otros periodos", amount: otherAmount, color: piePalette[7] });
    const pieTotal = pieItems.reduce((sum, item) => sum + item.amount, 0);
    let pieOffset = 0;
    const pieBackground = pieTotal > 0
      ? `conic-gradient(${pieItems.map((item) => {
        const start = pieOffset / pieTotal * 100;
        pieOffset += item.amount;
        return `${item.color} ${start}% ${pieOffset / pieTotal * 100}%`;
      }).join(", ")})`
      : "conic-gradient(#e8ece8 0% 100%)";
    return {
      currency,
      maximum,
      hasNegative,
      lineSegments,
      lineDots,
      pieBackground,
      pieItems,
      pieTotal,
      days: days.map((day) => ({
        ...day,
        barHeight: maximum > 0 && day.amount !== null ? `${Math.abs(day.amount) / maximum * 100}%` : "0%"
      }))
    };
  });
});
const itemSalesColumnOptions: Array<{ key: SalesByItemColumn; label: string }> = [
  { key: "name", label: "Artículo" },
  { key: "reference", label: "REF/SKU" },
  { key: "category", label: "Categoría" },
  { key: "quantity", label: "Artículos vendidos" },
  { key: "grossSales", label: "Ventas brutas" },
  { key: "itemsRefunded", label: "Artículos reembolsados" },
  { key: "refunds", label: "Reembolsos" },
  { key: "discounts", label: "Descuentos" },
  { key: "netSales", label: "Ventas netas" },
  { key: "costOfGoods", label: "Costo de los bienes" },
  { key: "grossProfit", label: "Beneficio bruto" },
  { key: "margin", label: "Margen" },
  { key: "tax", label: "Impuestos" },
  { key: "currency", label: "Moneda" }
];
const categorySalesColumnOptions: Array<{ key: SalesByCategoryColumn; label: string }> = [
  { key: "category", label: "Categoría" },
  { key: "quantity", label: "Artículos vendidos" },
  { key: "grossSales", label: "Ventas brutas" },
  { key: "itemsRefunded", label: "Artículos reembolsados" },
  { key: "refunds", label: "Reembolsos" },
  { key: "discounts", label: "Descuentos" },
  { key: "netSales", label: "Ventas netas" },
  { key: "costOfGoods", label: "Costo de los bienes" },
  { key: "grossProfit", label: "Beneficio bruto" },
  { key: "margin", label: "Margen" },
  { key: "tax", label: "Impuestos" },
  { key: "currency", label: "Moneda" }
];
const pagedSummaryRows = computed(() => {
  const start = (summaryTablePage.value - 1) * summaryTablePageSize.value;
  return currentGroupedSummaryRows.value.slice(start, start + summaryTablePageSize.value);
});
watch([summaryGrouping, summaryTablePageSize, dateFrom, dateTo, reportStoreIds], () => {
  summaryTablePage.value = 1;
});
watch(summaryTablePageCount, (count) => {
  if (summaryTablePage.value > count) summaryTablePage.value = count;
});
function formatSummaryPeriod(date: string) {
  const value = new Date(`${date}T12:00:00`);
  const formatted = value.toLocaleDateString("es-MX", { day: "2-digit", month: "short" });
  return summaryGrouping.value === "week" ? `Semana del ${formatted}` : formatted;
}
function formatSummaryColumn(row: DailySalesSummaryRow, column: SalesSummaryColumn) {
  if (column === "date") return formatSummaryPeriod(row.date);
  if (column === "currency") return row.currency;
  if (column === "tickets") return String(row.tickets);
  if (column === "grossSales") return money(row.grossSales, row.currency);
  if (column === "refunds") return money(row.refunds, row.currency);
  if (column === "discounts") return money(row.discounts, row.currency);
  if (column === "netSales") return money(row.netSales, row.currency);
  if (column === "costOfGoods") return row.costOfGoods === null ? "Sin costo histórico" : money(row.costOfGoods, row.currency);
  if (column === "grossProfit") return row.grossProfit === null ? "Sin costo histórico" : money(row.grossProfit, row.currency);
  if (column === "margin") return row.margin === null ? "—" : `${row.margin.toFixed(2)}%`;
  return money(row.tax, row.currency);
}
function toggleSummaryColumn(column: SalesSummaryColumn, checked: boolean) {
  summaryVisibleColumns.value = checked
    ? [...new Set([...summaryVisibleColumns.value, column])]
    : summaryVisibleColumns.value.filter((entry) => entry !== column);
}
function exportSalesSummary() {
  const columns = salesSummaryColumnOptions.filter(({ key }) => summaryVisibleColumns.value.includes(key));
  downloadCsvRows([
    columns.map(({ label }) => label),
    ...currentGroupedSummaryRows.value.map((row) =>
      columns.map(({ key }) => formatSummaryColumn(row, key))
    )
  ], `resumen-ventas-${dateFrom.value}-${dateTo.value}.csv`);
}
function setSummaryPreset(preset: "today" | "yesterday" | "7-days" | "30-days" | "this-month" | "last-month") {
  const today = new Date();
  const todayKey = dateInputValue(today);
  if (preset === "today") {
    dateFrom.value = todayKey;
    dateTo.value = todayKey;
  } else if (preset === "yesterday") {
    dateFrom.value = shiftDate(todayKey, -1);
    dateTo.value = dateFrom.value;
  } else if (preset === "7-days" || preset === "30-days") {
    const days = preset === "7-days" ? 7 : 30;
    dateFrom.value = shiftDate(todayKey, 1 - days);
    dateTo.value = todayKey;
  } else if (preset === "this-month") {
    dateFrom.value = dateInputValue(new Date(today.getFullYear(), today.getMonth(), 1));
    dateTo.value = todayKey;
  } else {
    dateFrom.value = dateInputValue(new Date(today.getFullYear(), today.getMonth() - 1, 1));
    dateTo.value = dateInputValue(new Date(today.getFullYear(), today.getMonth(), 0));
  }
}
function shiftItemSalesPeriod(direction: -1 | 1) {
  const offset = reportPeriodDays.value * direction;
  dateFrom.value = shiftDate(dateFrom.value, offset);
  dateTo.value = shiftDate(dateTo.value, offset);
}
function goToSalesItemPage() {
  const page = Number(itemSalesPageDraft.value);
  if (!/^[1-9]\d*$/.test(itemSalesPageDraft.value) || !Number.isSafeInteger(page) || page > itemSalesPageCount.value) {
    reportSalesError.value = `Indica una página entre 1 y ${itemSalesPageCount.value}.`;
    itemSalesPageDraft.value = String(itemSalesPage.value);
    return;
  }
  reportSalesError.value = "";
  itemSalesPage.value = page;
}
const recentSalesChartSeries = computed(() => {
  const periods = summaryPeriodKeys(dateFrom.value, dateTo.value, summaryGrouping.value)
    .map((date) => ({ date, label: formatSummaryPeriod(date) }));
  const currencies = Array.from(new Set(currentSummaryRows.value.map((row) => row.currency))).sort();
  return currencies.map((currency) => {
    const currencyRows = new Map(currentGroupedSummaryRows.value
      .filter((row) => row.currency === currency)
      .map((row) => [row.date, row]));
    const chartDays = periods.map((period) => {
      const row = currencyRows.get(period.date);
      const amount = row
        ? summaryMetricValue(row, summaryMetric.value)
        : 0;
      return {
        ...period,
        amount,
        transactions: row?.tickets || 0
      };
    });
    const numericValues = chartDays.flatMap((day) => day.amount === null ? [] : [day.amount]);
    const maximum = Math.max(0, ...numericValues.map(Math.abs));
    const hasNegative = numericValues.some((amount) => amount < 0);
    const minimumValue = Math.min(0, ...numericValues);
    const maximumValue = Math.max(0, ...numericValues);
    const valueRange = maximumValue - minimumValue || 1;
    const areaSegments: Array<{ line: string; area: string }> = [];
    let activeSegment: Array<{ x: number; y: number }> = [];
    const flushSegment = () => {
      if (!activeSegment.length) return;
      const line = activeSegment.map(({ x, y }) => `${x},${y}`).join(" ");
      areaSegments.push({
        line,
        area: `${activeSegment[0].x},95 ${line} ${activeSegment[activeSegment.length - 1].x},95`
      });
      activeSegment = [];
    };
    chartDays.forEach((day, index) => {
      if (day.amount === null) {
        flushSegment();
        return;
      }
      const x = chartDays.length <= 1 ? 50 : index / (chartDays.length - 1) * 100;
      const y = 90 - ((day.amount - minimumValue) / valueRange) * 80;
      activeSegment.push({ x, y });
    });
    flushSegment();
    return {
      currency,
      maximum,
      hasNegative,
      areaSegments,
      days: chartDays.map((day) => ({
        ...day,
        barHeight: maximum > 0 && day.amount !== null
          ? `${Math.abs(day.amount) / maximum * (hasNegative ? 48 : 100)}%`
          : "0%"
      }))
    };
  });
});
function summaryMetricValue(row: DailySalesSummaryRow, metric: SalesSummaryMetric): number | null {
  if (metric === "grossSales") return row.grossSales;
  if (metric === "refunds") return row.refunds;
  if (metric === "discounts") return row.discounts;
  if (metric === "netSales") return row.netSales;
  return row.grossProfit;
}
function summaryMetricLabel(metric: SalesSummaryMetric) {
  return ({
    grossSales: "Ventas brutas",
    refunds: "Reembolsos",
    discounts: "Descuentos",
    netSales: "Ventas netas",
    grossProfit: "Beneficio bruto"
  })[metric];
}
function summaryBarStyle(day: { amount: number | null; barHeight: string }, series: { hasNegative: boolean }) {
  if (!series.hasNegative) return { height: day.barHeight };
  return day.amount !== null && day.amount < 0
    ? { height: day.barHeight, top: "50%" }
    : { height: day.barHeight, bottom: "50%" };
}
const categoryCounts = computed(() => props.categories.map((category) => ({
  name: category,
  count: props.products.filter((product) => product.category === category).length
})));
const categoryColorByName = computed(() => new Map(props.categoryColors.map(({ name, color }) => [name, color])));
const sortedCategoryCounts = computed(() => filterAndSortCategories(categoryCounts.value, {
  query: categoryListSearch.value,
  sortBy: categoryListSortBy.value,
  sortOrder: categoryListSortOrder.value
}));
const categoryListPageCount = computed(() =>
  Math.max(1, Math.ceil(sortedCategoryCounts.value.length / categoryListPageSize.value))
);
const categoryListPageRows = computed(() => {
  const start = (categoryListPage.value - 1) * categoryListPageSize.value;
  return sortedCategoryCounts.value.slice(start, start + categoryListPageSize.value);
});
watch([categoryListSearch, categoryListPageSize], () => {
  categoryListPage.value = 1;
});
watch(categoryListPageCount, (count) => {
  if (categoryListPage.value > count) categoryListPage.value = count;
});
const pageOverview = computed(() => {
  const resolvedPage = findBackOfficePage(props.pageId);
  const sectionId = resolvedPage?.section.id;
  const storeName = props.stores.find((store) => store.id === props.currentStoreId)?.name || "Sin sucursal seleccionada";
  const activeEmployeeCount = props.employees.filter((employee) => employee.active === 1).length;
  const loyaltyPoints = props.customers.reduce((sum, customer) => sum + customer.points, 0);
  let facts: Array<{ label: string; value: string; detail: string }>;

  if (sectionId === "reports" && props.pageId === "sales-by-employee" && !props.isAdmin) {
    facts = [
      { label: "Acceso al informe", value: "Solo administradores", detail: "No se muestran resultados de ventas por colaborador." },
      { label: "Sucursal", value: storeName, detail: "Contexto de la sesión actual." },
      { label: "Tickets visibles", value: String(periodSales.value.length), detail: "Registros del periodo seleccionado." }
    ];
  } else if (sectionId === "reports" && props.pageId === "sales-by-employee") {
    const reportStoreNames = reportStoreIds.value
      .map((storeId) => props.stores.find((store) => store.id === storeId)?.name)
      .filter((name): name is string => Boolean(name));
    const employeeName = employeeFilter.value === null
      ? "Todos"
      : employeeFilter.value === "unassigned"
        ? "Sin seguimiento"
        : props.employees.find((employee) => employee.id === employeeFilter.value)?.name || "Colaborador";
    facts = [
      { label: "Colaboradores", value: String(employeeSalesTotal.value), detail: "Registros por colaborador y moneda." },
      { label: "Periodo", value: `${dateFrom.value} – ${dateTo.value}`, detail: summaryTimeRange.value === "custom" ? `${summaryTimeFrom.value}–${summaryTimeTo.value}` : "Día entero." },
      { label: "Sucursal y colaborador", value: `${reportStoreNames.join(", ") || "Sin sucursal"} · ${employeeName}`, detail: "Alcance de los datos agregados." }
    ];
  } else if (sectionId === "reports" && props.pageId === "sales-by-category") {
    const reportStoreNames = reportStoreIds.value
      .map((storeId) => props.stores.find((store) => store.id === storeId)?.name)
      .filter((name): name is string => Boolean(name));
    const employeeName = employeeFilter.value === null
      ? "Todos"
      : employeeFilter.value === "unassigned"
        ? "Sin colaborador"
        : props.employees.find((employee) => employee.id === employeeFilter.value)?.name || "Colaborador";
    facts = [
      { label: "Categorías con ventas", value: String(categorySalesTotal.value), detail: "Resultados agrupados para los filtros seleccionados." },
      { label: "Periodo", value: `${dateFrom.value} – ${dateTo.value}`, detail: summaryTimeRange.value === "custom" ? `${summaryTimeFrom.value}–${summaryTimeTo.value}` : "Día entero." },
      { label: "Sucursal y colaborador", value: `${reportStoreNames.join(", ") || "Sin sucursal"} · ${employeeName}`, detail: "Alcance de los datos agregados." }
    ];
  } else if (sectionId === "reports" && props.pageId === "sales-by-payment-type") {
    const reportStoreNames = reportStoreIds.value
      .map((storeId) => props.stores.find((store) => store.id === storeId)?.name)
      .filter((name): name is string => Boolean(name));
    const employeeName = employeeFilter.value === null
      ? "Todos"
      : employeeFilter.value === "unassigned"
        ? "Sin colaborador"
        : props.employees.find((employee) => employee.id === employeeFilter.value)?.name || "Colaborador";
    facts = [
      { label: "Métodos de pago", value: String(paymentTypeSalesRows.value.length), detail: "Filas por método y moneda." },
      { label: "Periodo", value: `${dateFrom.value} – ${dateTo.value}`, detail: summaryTimeRange.value === "custom" ? `${summaryTimeFrom.value}–${summaryTimeTo.value}` : "Día entero." },
      { label: "Sucursal y colaborador", value: `${reportStoreNames.join(", ") || "Sin sucursal"} · ${employeeName}`, detail: "Alcance de los datos agregados." }
    ];
  } else if (sectionId === "reports" && props.pageId === "discounts") {
    const reportStoreNames = reportStoreIds.value
      .map((storeId) => props.stores.find((store) => store.id === storeId)?.name)
      .filter((name): name is string => Boolean(name));
    const employeeName = employeeFilter.value === null
      ? "Todos"
      : employeeFilter.value === "unassigned"
        ? "Sin colaborador"
        : props.employees.find((employee) => employee.id === employeeFilter.value)?.name || "Colaborador";
    facts = [
      { label: "Tipos de descuento", value: String(discountSalesTotal.value), detail: "Registros agrupados por nombre y moneda." },
      { label: "Descuentos aplicados", value: discountSalesTotals.value.reduce((sum, total) => sum + total.applications, 0).toLocaleString("es-MX"), detail: "Aplicaciones dentro de los filtros seleccionados." },
      { label: "Periodo", value: `${dateFrom.value} – ${dateTo.value}`, detail: summaryTimeRange.value === "custom" ? `${summaryTimeFrom.value}–${summaryTimeTo.value}` : "Día entero." },
      { label: "Sucursal y colaborador", value: `${reportStoreNames.join(", ") || "Sin sucursal"} · ${employeeName}`, detail: "Alcance de los datos agregados." }
    ];
  } else if (sectionId === "reports" && props.pageId === "taxes") {
    const reportStoreNames = reportStoreIds.value
      .map((storeId) => props.stores.find((store) => store.id === storeId)?.name)
      .filter((name): name is string => Boolean(name));
    const employeeName = employeeFilter.value === null
      ? "Todos"
      : employeeFilter.value === "unassigned"
        ? "Sin colaborador"
        : props.employees.find((employee) => employee.id === employeeFilter.value)?.name || "Colaborador";
    facts = [
      { label: "Ventas gravables", value: formatCurrencyTotals(taxSalesTotals.value, "taxableSales"), detail: "Base con tasa histórica registrada." },
      { label: "Ventas no gravables", value: formatCurrencyTotals(taxSalesTotals.value, "nonTaxableSales"), detail: "Ventas guardadas sin impuesto." },
      { label: "Ventas netas totales", value: formatCurrencyTotals(taxSalesTotals.value, "totalNetSales"), detail: "Subtotal menos descuentos; sin impuestos." },
      { label: "Impuestos cobrados", value: formatCurrencyTotals(taxSalesTotals.value, "taxAmount"), detail: "Conserva el impuesto registrado en tickets." },
      { label: "Base sin tasa histórica", value: formatCurrencyTotals(taxSalesTotals.value, "unclassifiedSales"), detail: "Ventas con impuesto, pero sin tasa guardada en datos antiguos." },
      { label: "Periodo", value: `${dateFrom.value} – ${dateTo.value}`, detail: summaryTimeRange.value === "custom" ? `${summaryTimeFrom.value}–${summaryTimeTo.value}` : "Día entero." },
      { label: "Sucursal y colaborador", value: `${reportStoreNames.join(", ") || "Sin sucursal"} · ${employeeName}`, detail: "Alcance de los datos agregados." }
    ];
  } else if (sectionId === "reports" && props.pageId === "cash") {
    const reportStoreNames = reportStoreIds.value
      .map((storeId) => props.stores.find((store) => store.id === storeId)?.name)
      .filter((name): name is string => Boolean(name));
    const employeeName = employeeFilter.value === null
      ? "Todos"
      : employeeFilter.value === "unassigned"
        ? "Sin empleado"
        : props.employees.find((employee) => employee.id === employeeFilter.value)?.name || "Colaborador";
    const discrepancies = cashDrawerRows.value.filter((row) =>
      row.difference !== null && Math.abs(row.difference) >= 0.005
    ).length;
    facts = [
      { label: "Turnos encontrados", value: cashDrawerTotal.value.toLocaleString("es-MX"), detail: "Aperturas de turno dentro del rango seleccionado." },
      { label: "Descuadres visibles", value: discrepancies.toLocaleString("es-MX"), detail: "Solo incluye los turnos de esta página." },
      { label: "Periodo", value: `${dateFrom.value} – ${dateTo.value}`, detail: "Filtrado por fecha de apertura." },
      { label: "Sucursal y colaborador", value: `${reportStoreNames.join(", ") || "Sin sucursal"} · ${employeeName}`, detail: "Alcance de los datos agregados." }
    ];
  } else if (sectionId === "reports") {
    const reportTicketCount = props.pageId === "sales-summary"
      ? currentPeriodTotals.value.reduce((sum, total) => sum + total.tickets, 0)
      : periodSales.value.length;
    facts = [
      { label: "Tickets del periodo", value: String(reportTicketCount), detail: "Registros agregados dentro del rango seleccionado." },
      { label: "Tickets con filtros", value: String(reportTicketCount), detail: "Coincidencias con sucursales, empleado y horario." },
      { label: "Monedas", value: currentPeriodTotals.value.map((total) => total.currency).join(", ") || "Sin ventas", detail: "Se conservan separadas en los informes." }
    ];
  } else if (sectionId === "items" && props.pageId === "item-list") {
    const lowStockCount = props.products.filter((product) =>
      product.trackStock && product.stock < itemListLowStockThreshold
    ).length;
    facts = [
      { label: "Artículos con filtros", value: itemListProducts.value.length.toLocaleString("es-MX"), detail: "Coincidencias de búsqueda, categoría e inventario." },
      { label: "Existencias bajas", value: lowStockCount.toLocaleString("es-MX"), detail: `Artículos controlados con menos de ${itemListLowStockThreshold} unidades.` },
      { label: "Sucursal activa", value: storeName, detail: "La existencia corresponde al contexto de la sucursal seleccionada." }
    ];
  } else if (sectionId === "items") {
    facts = [
      { label: "Artículos", value: String(props.products.length), detail: "Catálogo local cargado." },
      { label: "Categorías", value: String(props.categories.length), detail: "Categorías disponibles en el catálogo." },
      { label: "Modificadores y descuentos", value: `${props.modifiers.length} · ${props.discounts.length}`, detail: "Configuraciones locales cargadas." }
    ];
  } else if (sectionId === "inventory") {
    facts = [
      { label: "Artículos", value: String(props.products.length), detail: "Catálogo de la sucursal activa." },
      { label: "Movimientos", value: String(props.inventoryMovements.length), detail: "Movimientos de inventario cargados." },
      { label: "Órdenes y traspasos", value: `${props.purchaseOrders.length} · ${props.transfers.length}`, detail: "Registros disponibles en el POS local." }
    ];
  } else if (sectionId === "employees" && !props.isAdmin && ["employee-list", "access-rights"].includes(props.pageId)) {
    facts = [
      {
        label: "Datos del personal",
        value: props.canManageEmployees ? `${props.employees.length} cajeros locales` : "Acceso restringido",
        detail: props.canManageEmployees
          ? "Solo se muestran cajeros asignados exclusivamente a la sucursal activa."
          : "El listado y la administración requieren permiso para administrar empleados."
      },
      { label: "Marcajes visibles", value: String(props.timeClock.entries.length), detail: "Alcance: registros propios." },
      { label: "Sucursal", value: storeName, detail: "Contexto de la sesión actual." }
    ];
  } else if (sectionId === "employees") {
    facts = [
      { label: "Personal activo", value: `${activeEmployeeCount} de ${props.employees.length}`, detail: "Colaboradores registrados en el POS." },
      { label: "Marcajes visibles", value: String(props.timeClock.entries.length), detail: props.timeClock.scope === "store" ? "Registros de la sucursal activa." : "Registros propios." },
      { label: "Entrada actual", value: props.timeClock.current ? "Abierta" : "Sin entrada abierta", detail: props.timeClock.current ? formatDate(props.timeClock.current.clockedInAt) : "Estado de asistencia actual." }
    ];
  } else if (sectionId === "customers") {
    facts = [
      { label: "Clientes", value: String(props.customers.length), detail: "Registros de clientes locales." },
      { label: "Puntos acumulados", value: String(loyaltyPoints), detail: "Saldo agregado de los clientes cargados." },
      { label: "Lealtad", value: props.loyaltyConfig.enabled ? "Activa" : "Inactiva", detail: "Configuración aplicada a las ventas locales." }
    ];
  } else if (sectionId === "integrations") {
    facts = [
      { label: "Conexiones externas", value: "No configuradas", detail: "Este POS no almacena conexiones o credenciales de apps externas." },
      { label: "Sucursales locales", value: String(props.stores.length), detail: "Sucursales registradas en el sistema." },
      { label: "Artículos locales", value: String(props.products.length), detail: "Catálogo disponible sin sincronización externa." }
    ];
  } else if (sectionId === "settings") {
    facts = [
      { label: "Sucursal activa", value: storeName, detail: `Moneda del sistema: ${props.systemCurrency}.` },
      { label: "Sucursales", value: String(props.stores.length), detail: "Sucursales registradas localmente." },
      { label: "Programa de lealtad", value: props.loyaltyConfig.enabled ? "Activo" : "Inactivo", detail: "Estado de la configuración local." }
    ];
  } else if (sectionId === "help") {
    facts = [
      { label: "Sucursal", value: storeName, detail: "Contexto de la sesión actual." },
      { label: "Datos locales", value: `${props.products.length} artículos · ${props.sales.length} tickets`, detail: "Registros actualmente disponibles en el POS." },
      { label: "Soporte externo", value: "No conectado", detail: "Esta vista no inicia un chat ni envía datos fuera del sistema." }
    ];
  } else {
    facts = [
      { label: "Sucursal", value: storeName, detail: "Contexto de la sesión actual." },
      { label: "Artículos", value: String(props.products.length), detail: "Registros locales disponibles." },
      { label: "Tickets", value: String(props.sales.length), detail: "Registros locales disponibles." }
    ];
  }

  return {
    sectionLabel: resolvedPage?.section.label || "Back Office",
    pageLabel: resolvedPage?.page.label || props.pageId,
    facts
  };
});
const reportRows = computed<BackOfficeReportRow[]>(() => {
  if (props.pageId === "sales-by-item") return salesByItem(filteredSales.value);
  return [];
});
const filteredReportRows = computed(() => {
  const query = search.value.trim().toLocaleLowerCase();
  return reportRows.value.filter((row) => !query || `${row.label} ${row.currency}`.toLocaleLowerCase().includes(query));
});
const inventoryValuationProducts = computed(() => {
  const query = search.value.trim().toLocaleLowerCase();
  return props.inventoryValuation.filter((item) => {
    if (inventoryValuationCategory.value === "uncategorized" ? item.categoryId !== null :
      inventoryValuationCategory.value !== "all" && String(item.categoryId) !== inventoryValuationCategory.value) {
      return false;
    }
    return !query || `${item.name} ${item.sku} ${item.category || ""}`.toLocaleLowerCase().includes(query);
  });
});
const inventoryValuationCategories = computed(() => {
  const categories = new Map<number, string>();
  for (const item of props.inventoryValuation) {
    if (item.categoryId !== null && item.category !== null) categories.set(item.categoryId, item.category);
  }
  return Array.from(categories, ([id, name]) => ({ id, name }))
    .sort((left, right) => left.name.localeCompare(right.name, "es-MX", { numeric: true, sensitivity: "base" }));
});
const inventoryValuationRows = computed(() =>
  inventoryValuationProducts.value.map((item) => ({
    item,
    ...inventoryValuationAmounts(item, props.systemCurrency)
  }))
);
const inventoryValuationTotals = computed(() => {
  const totals = new Map<CurrencyCode, number>();
  for (const row of inventoryValuationRows.value) {
    if (row.inventoryValue === null || row.item.currency === null) continue;
    totals.set(row.item.currency, (totals.get(row.item.currency) || 0) + row.inventoryValue);
  }
  return Array.from(totals, ([currency, amount]) => ({ currency, amount }));
});
const inventoryValuationUncostedCount = computed(() =>
  inventoryValuationProducts.value.filter((item) => item.quantity > 0 && (item.unitCost === null || item.currency === null)).length
);
const inventoryValuationNegativeStockCount = computed(() =>
  inventoryValuationProducts.value.filter((item) => item.quantity < 0).length
);
const inventoryValuationUncomparableProfitCount = computed(() =>
  inventoryValuationProducts.value.filter((item) =>
    item.quantity > 0 && !item.variablePrice && item.salePrice !== null &&
    (item.unitCost === null || item.currency === null || item.currency !== props.systemCurrency)
  ).length
);
const inventoryValuationVariablePriceCount = computed(() =>
  inventoryValuationProducts.value.filter((item) => item.quantity > 0 && item.variablePrice).length
);
const inventoryValuationSalesTotal = computed(() =>
  inventoryValuationRows.value.reduce((sum, row) => sum + (row.salesValue ?? 0), 0)
);
const inventoryValuationProfitSummary = computed(() => {
  const comparableRows = inventoryValuationRows.value.filter((row) => row.potentialProfit !== null);
  const profit = comparableRows.reduce((sum, row) => sum + (row.potentialProfit ?? 0), 0);
  const comparableSales = comparableRows.reduce((sum, row) => sum + (row.salesValue ?? 0), 0);
  return {
    profit,
    comparableSales,
    margin: comparableSales > 0 ? (profit / comparableSales) * 100 : null,
    count: comparableRows.length
  };
});
const inventoryValuationPageCount = computed(() =>
  Math.max(1, Math.ceil(inventoryValuationProducts.value.length / inventoryValuationPageSize))
);
const pagedInventoryValuationRows = computed(() => {
  const start = (inventoryValuationPage.value - 1) * inventoryValuationPageSize;
  return inventoryValuationRows.value.slice(start, start + inventoryValuationPageSize);
});
watch([search, inventoryValuationCategory], () => {
  inventoryValuationPage.value = 1;
});
watch(inventoryValuationPageCount, (count) => {
  if (inventoryValuationPage.value > count) inventoryValuationPage.value = count;
});
function downloadInventoryValuationCsv() {
  if (!inventoryValuationRows.value.length) return;
  const rows = [
    ["SKU", "Artículo", "Categoría", "Existencias", "Unidad", "Costo unitario", "Moneda del costo",
      "Fecha del costo", "Valor del inventario", "Precio de venta", "Valor de venta",
      "Beneficio potencial", "Margen (%)"],
    ...inventoryValuationRows.value.map(({ item, inventoryValue, salesValue, potentialProfit, margin }) => [
      item.sku, item.name, item.category || "Sin categoría", item.quantity,
      measurementUnitLabel(item.unitCode), item.unitCost, item.currency, item.costDate,
      inventoryValue, item.salePrice, salesValue, potentialProfit, margin
    ])
  ];
  downloadCsvRows(rows, `valoracion-inventario-${props.currentStoreId ?? "local"}.csv`);
}
const isReportPage = computed(() => [
  "sales-by-item", "sales-by-category", "sales-by-employee", "sales-by-payment-type",
  "sales-by-modifier", "discounts", "taxes", "cash", "receipts"
].includes(props.pageId));
const isSearchablePage = computed(() => {
  if (!props.isAdmin && ["app-logs", "pos-devices"].includes(props.pageId)) return false;
  return [
    "sales-summary", "sales-by-item", "sales-by-category", "sales-by-employee", "sales-by-payment-type",
    "sales-by-modifier", "discounts", "taxes", "cash", "receipts", "item-list",
    "inventory-counts", "inventory-valuation", "inventory-history", "stock-adjustments", "item-discounts",
    "suppliers", "purchase-orders", "transfer-orders", "employee-list", "access-rights",
    "customer-database", "time-cards", "modifiers", "stores", "settings-taxes",
    "payment-methods", "app-logs", "pos-devices"
  ].includes(props.pageId);
});
const isDateFilterPage = computed(() => isReportPage.value || props.pageId === "sales-summary" || props.pageId === "time-cards");
const isSalesReportPage = computed(() =>
  findBackOfficePage(props.pageId)?.section.id === "reports"
);
const filterGuide = computed(() => {
  const section = findBackOfficePage(props.pageId)?.section;
  if (!section || (!isSearchablePage.value && !["categories", "transfer-orders"].includes(props.pageId))) return null;
  const focusBySection: Record<string, string> = {
    reports: "Combina periodo, sucursal y colaborador para acotar los resultados.",
    items: "Busca por nombre y combina categoría o disponibilidad cuando estén disponibles.",
    inventory: "Acota por estado, proveedor, sucursal, motivo o periodo según el registro.",
    employees: "Combina búsqueda, estado, sucursal y fechas para localizar registros.",
    customers: "Busca por nombre, correo, teléfono o código de cliente.",
    integrations: "Busca por usuario, dispositivo, origen o mensaje del registro.",
    settings: "Busca por nombre, tipo o estado en las opciones configuradas."
  };
  return { sectionLabel: section.label, hint: focusBySection[section.id] || "Usa los controles de esta vista para acotar los resultados." };
});
const searchPlaceholder = computed(() => {
  const placeholders: Record<string, string> = {
    modifiers: "Nombre del grupo u opción",
    stores: "Nombre o domicilio de sucursal",
    "settings-taxes": "Nombre o tipo de impuesto",
    "payment-methods": "Nombre o tipo de método",
    "app-logs": "Mensaje, usuario, sucursal o plataforma",
    "pos-devices": "Dispositivo, usuario o sucursal"
  };
  return placeholders[props.pageId] || "Filtrar resultados";
});
const isEmployeeFilterPage = computed(() => props.isAdmin && [
  "sales-summary", "sales-by-item", "sales-by-category", "sales-by-employee", "sales-by-payment-type", "receipts",
  "sales-by-modifier", "discounts", "taxes", "cash"
].includes(props.pageId));

function money(value: number, currency: CurrencyCode) {
  return value.toLocaleString("es-MX", { style: "currency", currency });
}

function formatCurrencyTotals(
  totals: readonly SalesByTaxTotal[],
  metric: "taxableSales" | "nonTaxableSales" | "totalNetSales" | "unclassifiedSales" | "taxAmount"
) {
  return totals.length
    ? totals.map((total) => `${total.currency} ${money(total[metric], total.currency)}`).join(" · ")
    : "Sin ventas";
}

function comparisonLabel(current: number, previous: number, currency: CurrencyCode) {
  if (previous === 0) return current === 0 ? "Sin cambio vs. periodo anterior" : "Sin base comparable";
  const delta = current - previous;
  const change = (delta / Math.abs(previous)) * 100;
  return `${delta > 0 ? "+" : ""}${money(delta, currency)} (${change > 0 ? "+" : ""}${change.toFixed(1)}%) vs. periodo anterior`;
}

function compactAmount(value: number) {
  return new Intl.NumberFormat("es-MX", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("es-MX");
}

function formatTransferDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(value);
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeZone: "UTC" }).format(date);
}

function durationLabel(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours} h ${remainingMinutes} min`;
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    draft: "Borrador",
    sent: "Enviada",
    partially_received: "Recibida parcialmente",
    received: "Recibida",
    closed: "Cerrada",
    cancelled: "Cancelada",
    dispatched: "Enviada"
  };
  return labels[status] || status;
}

function roleLabel(role: string) {
  const labels: Record<string, string> = {
    admin: "Administrador",
    manager: "Gerente",
    cashier: "Cajero"
  };
  return labels[role] || role;
}

function reportTitle() {
  if (props.pageId === "sales-by-item") return "Ventas por artículo";
  if (props.pageId === "sales-by-category") return "Ventas por categoría";
  if (props.pageId === "sales-by-employee") return "Ventas por empleado";
  if (props.pageId === "sales-by-payment-type") return "Pagos registrados por método";
  if (props.pageId === "sales-by-modifier") return "Modificadores vendidos";
  if (props.pageId === "discounts") return "Descuentos registrados";
  if (props.pageId === "taxes") return "Impuestos registrados";
  return "Pagos en efectivo registrados";
}

function paymentTypeLabel(paymentType: string) {
  return paymentMethodOptions.find(({ code }) => code === paymentType)?.label || paymentType;
}

function toggleItemSalesColumn(column: SalesByItemColumn, checked: boolean) {
  if (!checked && itemSalesVisibleColumns.value.length === 1) return;
  itemSalesVisibleColumns.value = checked
    ? [...new Set([...itemSalesVisibleColumns.value, column])]
    : itemSalesVisibleColumns.value.filter((visibleColumn) => visibleColumn !== column);
}
function sortSalesByItem(column: SalesByItemSort) {
  if (itemSalesSortBy.value === column) {
    itemSalesSortOrder.value = itemSalesSortOrder.value === "asc" ? "desc" : "asc";
  } else {
    itemSalesSortBy.value = column;
    itemSalesSortOrder.value = column === "name" || column === "category" ? "asc" : "desc";
  }
  itemSalesPage.value = 1;
}
function sortItemColumn(column: SalesByItemSort | "currency") {
  if (column !== "currency") sortSalesByItem(column);
}
function toggleCategorySalesColumn(column: SalesByCategoryColumn, checked: boolean) {
  if (column === "category" && !checked) return;
  if (!checked && categorySalesVisibleColumns.value.length === 1) return;
  categorySalesVisibleColumns.value = checked
    ? [...new Set([...categorySalesVisibleColumns.value, column])]
    : categorySalesVisibleColumns.value.filter((visibleColumn) => visibleColumn !== column);
}
function sortSalesByCategory(column: SalesByCategorySort) {
  if (categorySalesSortBy.value === column) {
    categorySalesSortOrder.value = categorySalesSortOrder.value === "asc" ? "desc" : "asc";
  } else {
    categorySalesSortBy.value = column;
    categorySalesSortOrder.value = column === "category" ? "asc" : "desc";
  }
  categorySalesPage.value = 1;
}
function sortCategoryColumn(column: SalesByCategoryColumn) {
  if (column !== "currency") sortSalesByCategory(column);
}
function goToSalesCategoryPage() {
  const page = Number(categorySalesPageDraft.value);
  if (!/^[1-9]\d*$/.test(categorySalesPageDraft.value) ||
    !Number.isSafeInteger(page) || page > categorySalesPageCount.value) {
    reportSalesError.value = `Indica una página entre 1 y ${categorySalesPageCount.value}.`;
    categorySalesPageDraft.value = String(categorySalesPage.value);
    return;
  }
  reportSalesError.value = "";
  categorySalesPage.value = page;
}
function sortSalesByEmployee(column: SalesByEmployeeSort) {
  if (employeeSalesSortBy.value === column) {
    employeeSalesSortOrder.value = employeeSalesSortOrder.value === "asc" ? "desc" : "asc";
  } else {
    employeeSalesSortBy.value = column;
    employeeSalesSortOrder.value = column === "employee" ? "asc" : "desc";
  }
  employeeSalesPage.value = 1;
}
function goToSalesEmployeePage() {
  const page = Number(employeeSalesPageDraft.value);
  if (!/^[1-9]\d*$/.test(employeeSalesPageDraft.value) ||
    !Number.isSafeInteger(page) || page > employeeSalesPageCount.value) {
    reportSalesError.value = `Indica una página entre 1 y ${employeeSalesPageCount.value}.`;
    employeeSalesPageDraft.value = String(employeeSalesPage.value);
    return;
  }
  reportSalesError.value = "";
  employeeSalesPage.value = page;
}
function toggleModifierSalesColumn(column: SalesByModifierColumn, checked: boolean) {
  if (column === "modifier" && !checked) return;
  if (!checked && modifierSalesVisibleColumns.value.length === 1) return;
  modifierSalesVisibleColumns.value = checked
    ? [...new Set([...modifierSalesVisibleColumns.value, column])]
    : modifierSalesVisibleColumns.value.filter((visibleColumn) => visibleColumn !== column);
}
function sortSalesByModifier(column: SalesByModifierSort) {
  if (modifierSalesSortBy.value === column) {
    modifierSalesSortOrder.value = modifierSalesSortOrder.value === "asc" ? "desc" : "asc";
  } else {
    modifierSalesSortBy.value = column;
    modifierSalesSortOrder.value = column === "modifier" ? "asc" : "desc";
  }
  modifierSalesPage.value = 1;
}
function goToSalesModifierPage() {
  const page = Number(modifierSalesPageDraft.value);
  if (!/^[1-9]\d*$/.test(modifierSalesPageDraft.value) ||
    !Number.isSafeInteger(page) || page > modifierSalesPageCount.value) {
    reportSalesError.value = `Indica una página entre 1 y ${modifierSalesPageCount.value}.`;
    modifierSalesPageDraft.value = String(modifierSalesPage.value);
    return;
  }
  reportSalesError.value = "";
  modifierSalesPage.value = page;
}
function sortSalesByDiscount(column: SalesByDiscountSort) {
  if (discountSalesSortBy.value === column) {
    discountSalesSortOrder.value = discountSalesSortOrder.value === "asc" ? "desc" : "asc";
  } else {
    discountSalesSortBy.value = column;
    discountSalesSortOrder.value = column === "discount" ? "asc" : "desc";
  }
  discountSalesPage.value = 1;
}
function goToSalesDiscountPage() {
  const page = Number(discountSalesPageDraft.value);
  if (!/^[1-9]\d*$/.test(discountSalesPageDraft.value) ||
    !Number.isSafeInteger(page) || page > discountSalesPageCount.value) {
    reportSalesError.value = `Indica una página entre 1 y ${discountSalesPageCount.value}.`;
    discountSalesPageDraft.value = String(discountSalesPage.value);
    return;
  }
  reportSalesError.value = "";
  discountSalesPage.value = page;
}
function sortSalesByTax(column: SalesByTaxSort) {
  if (taxSalesSortBy.value === column) {
    taxSalesSortOrder.value = taxSalesSortOrder.value === "asc" ? "desc" : "asc";
  } else {
    taxSalesSortBy.value = column;
    taxSalesSortOrder.value = column === "taxName" ? "asc" : "desc";
  }
  taxSalesPage.value = 1;
}
function goToSalesTaxPage() {
  const page = Number(taxSalesPageDraft.value);
  if (!/^[1-9]\d*$/.test(taxSalesPageDraft.value) ||
    !Number.isSafeInteger(page) || page > taxSalesPageCount.value) {
    reportSalesError.value = `Indica una página entre 1 y ${taxSalesPageCount.value}.`;
    taxSalesPageDraft.value = String(taxSalesPage.value);
    return;
  }
  reportSalesError.value = "";
  taxSalesPage.value = page;
}
async function downloadSalesByItemCsv() {
  if (!itemSalesTotal.value) return;
  itemSalesExportAbortController?.abort();
  const controller = new AbortController();
  itemSalesExportAbortController = controller;
  reportSalesError.value = "";
  try {
    const allRows: SalesByItemRow[] = [];
    const baseParams = salesByItemParams(1, 100);
    let total = itemSalesTotal.value;
    for (let page = 1; allRows.length < total; page += 1) {
      const params = new URLSearchParams(baseParams);
      params.set("page", String(page));
      const response = await fetch(`/api/reports/sales-by-item?${params}`, {
        credentials: "include",
        signal: controller.signal
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = typeof payload === "object" && payload !== null && "error" in payload &&
          typeof payload.error === "string"
          ? payload.error
          : `No se pudo exportar el informe (HTTP ${response.status}).`;
        throw new Error(message);
      }
      if (!isSalesByItemExportPayload(payload)) {
        throw new Error("El servidor devolvió datos de exportación con formato no válido.");
      }
      const report = payload;
      total = report.total;
      if (report.rows.length === 0 && allRows.length < total) {
        throw new Error("La exportación se interrumpió antes de descargar todos los artículos.");
      }
      allRows.push(...report.rows);
    }
    const csvValue = sharedCsvCell;
    const csv = [
      ["Artículo", "REF/SKU", "Categoría", "Artículos vendidos", "Ventas brutas", "Artículos reembolsados",
        "Reembolsos", "Descuentos", "Ventas netas", "Costo de los bienes", "Beneficio bruto", "Margen (%)", "Impuestos", "Moneda"]
        .map(csvValue).join(","),
      ...allRows.map((row) => [
        row.name,
        row.reference,
        row.category,
        row.quantity,
        row.grossSales.toFixed(2),
        row.itemsRefunded,
        row.refunds.toFixed(2),
        row.discounts.toFixed(2),
        row.netSales.toFixed(2),
        row.costOfGoods === null ? "No disponible" : row.costOfGoods.toFixed(2),
        row.grossProfit === null ? "No disponible" : row.grossProfit.toFixed(2),
        row.margin === null ? "No disponible" : row.margin.toFixed(2),
        row.tax.toFixed(2),
        row.currency
      ].map(csvValue).join(","))
    ].join("\r\n");
    downloadBlob(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }),
      `ventas-por-articulo-${dateFrom.value}-${dateTo.value}.csv`);
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo exportar el informe de ventas por artículo.";
  } finally {
    if (itemSalesExportAbortController === controller) itemSalesExportAbortController = null;
  }
}
async function downloadSalesByCategoryCsv() {
  if (!categorySalesTotal.value) return;
  categorySalesExportAbortController?.abort();
  const controller = new AbortController();
  categorySalesExportAbortController = controller;
  reportSalesError.value = "";
  try {
    const allRows: SalesByCategoryRow[] = [];
    const baseParams = salesByCategoryParams(1, 100);
    let total = categorySalesTotal.value;
    for (let page = 1; allRows.length < total; page += 1) {
      const params = new URLSearchParams(baseParams);
      params.set("page", String(page));
      const response = await fetch(`/api/reports/sales-by-category?${params}`, {
        credentials: "include",
        signal: controller.signal
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = typeof payload === "object" && payload !== null && "error" in payload &&
          typeof payload.error === "string"
          ? payload.error
          : `No se pudo exportar el informe (HTTP ${response.status}).`;
        throw new Error(message);
      }
      if (!isSalesByCategoryPayload(payload)) {
        throw new Error("El servidor devolvió datos de exportación con formato no válido.");
      }
      total = payload.total;
      if (payload.rows.length === 0 && allRows.length < total) {
        throw new Error("La exportación se interrumpió antes de descargar todas las categorías.");
      }
      allRows.push(...payload.rows);
    }
    const csvValue = sharedCsvCell;
    const csv = [
      ["Categoría", "Moneda", "Artículos vendidos", "Artículos reembolsados", "Ventas brutas", "Reembolsos",
        "Descuentos", "Ventas netas", "Costo de los bienes", "Beneficio bruto", "Margen (%)", "Impuestos"]
        .map(csvValue).join(","),
      ...allRows.map((row) => [
        row.category,
        row.currency,
        row.quantity,
        row.itemsRefunded,
        row.grossSales.toFixed(2),
        row.refunds.toFixed(2),
        row.discounts.toFixed(2),
        row.netSales.toFixed(2),
        row.costOfGoods === null ? "No disponible" : row.costOfGoods.toFixed(2),
        row.grossProfit === null ? "No disponible" : row.grossProfit.toFixed(2),
        row.margin === null ? "No disponible" : row.margin.toFixed(2),
        row.tax.toFixed(2)
      ].map(csvValue).join(","))
    ].join("\r\n");
    downloadBlob(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }),
      `ventas-por-categoria-${dateFrom.value}-${dateTo.value}.csv`);
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo exportar el informe de ventas por categoría.";
  } finally {
    if (categorySalesExportAbortController === controller) categorySalesExportAbortController = null;
  }
}

async function downloadSalesByEmployeeCsv() {
  if (!employeeSalesTotal.value) return;
  employeeSalesExportAbortController?.abort();
  const controller = new AbortController();
  employeeSalesExportAbortController = controller;
  reportSalesError.value = "";
  try {
    const allRows: SalesByEmployeeRow[] = [];
    const baseParams = salesByEmployeeParams(1, 100);
    let total = employeeSalesTotal.value;
    for (let page = 1; allRows.length < total; page += 1) {
      const params = new URLSearchParams(baseParams);
      params.set("page", String(page));
      const response = await fetch(`/api/reports/sales-by-employee?${params}`, {
        credentials: "include",
        signal: controller.signal
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = typeof payload === "object" && payload !== null && "error" in payload &&
          typeof payload.error === "string"
          ? payload.error
          : `No se pudo exportar el informe (HTTP ${response.status}).`;
        throw new Error(message);
      }
      if (!isSalesByEmployeePayload(payload)) {
        throw new Error("El servidor devolvió datos de exportación con formato no válido.");
      }
      total = payload.total;
      if (payload.rows.length === 0 && allRows.length < total) {
        throw new Error("La exportación se interrumpió antes de descargar todos los empleados.");
      }
      allRows.push(...payload.rows);
    }
    const csvValue = sharedCsvCell;
    const csv = [
      ["Empleado", "Ventas brutas", "Reembolsos", "Descuentos", "Ventas netas", "Recibos",
        "Venta promedio", "Propinas", "Clientes registrados", "Moneda"].map(csvValue).join(","),
      ...allRows.map((row) => [
        row.employee,
        row.grossSales.toFixed(2),
        row.refunds.toFixed(2),
        row.discounts.toFixed(2),
        row.netSales.toFixed(2),
        row.receipts,
        row.averageSale.toFixed(2),
        row.tips === null ? "No registrado" : row.tips.toFixed(2),
        row.customersRegistered === null ? "No registrado" : row.customersRegistered,
        row.currency
      ].map(csvValue).join(","))
    ].join("\r\n");
    downloadBlob(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }),
      `ventas-por-empleado-${dateFrom.value}-${dateTo.value}.csv`);
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo exportar el informe de ventas por empleado.";
  } finally {
    if (employeeSalesExportAbortController === controller) employeeSalesExportAbortController = null;
  }
}

async function downloadSalesByPaymentTypeCsv() {
  if (!paymentTypeSalesRows.value.length) return;
  paymentTypeSalesExportAbortController?.abort();
  const controller = new AbortController();
  paymentTypeSalesExportAbortController = controller;
  reportSalesError.value = "";
  try {
    const response = await fetch(`/api/reports/sales-by-payment-type?${salesByPaymentTypeParams()}`, {
      credentials: "include",
      signal: controller.signal
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const message = typeof payload === "object" && payload !== null && "error" in payload &&
        typeof payload.error === "string"
        ? payload.error
        : `No se pudo exportar el informe (HTTP ${response.status}).`;
      throw new Error(message);
    }
    if (!isSalesByPaymentTypePayload(payload)) {
      throw new Error("El servidor devolvió datos de exportación con formato no válido.");
    }
    const csvValue = sharedCsvCell;
    const csv = [
      ["Tipo de pago", "Transacciones de pago", "Importe de pagos", "Transacciones de reembolso",
        "Importe de reembolsos", "Importe neto", "Moneda"].map(csvValue).join(","),
      ...payload.rows.map((row) => [
        paymentTypeLabel(row.paymentType),
        row.paymentTransactions,
        row.paymentsAmount.toFixed(2),
        row.refundTransactions,
        row.refundsAmount.toFixed(2),
        row.netAmount.toFixed(2),
        row.currency
      ].map(csvValue).join(",")),
      ...payload.totals.map((total) => [
        "Total",
        total.paymentTransactions,
        total.paymentsAmount.toFixed(2),
        total.refundTransactions,
        total.refundsAmount.toFixed(2),
        total.netAmount.toFixed(2),
        total.currency
      ].map(csvValue).join(","))
    ].join("\r\n");
    downloadBlob(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }),
      `ventas-por-tipo-de-pago-${dateFrom.value}-${dateTo.value}.csv`);
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo exportar el informe de ventas por tipo de pago.";
  } finally {
    if (paymentTypeSalesExportAbortController === controller) paymentTypeSalesExportAbortController = null;
  }
}

function itemListCostLabel(product: BackOfficeViewProps["products"][number]) {
  const cost = itemListCostByProduct.value.get(product.id);
  return cost?.unitCost === null || !cost ? "—" : money(cost.unitCost, cost.currency);
}
function itemListMarginLabel(product: BackOfficeViewProps["products"][number]) {
  const margin = itemListMargin(product);
  return margin === null ? "—" : `${margin.toLocaleString("es-MX", { maximumFractionDigits: 2 })}%`;
}
function sortItemList(column: ItemListSort) {
  if (itemListSortBy.value === column) {
    itemListSortOrder.value = itemListSortOrder.value === "asc" ? "desc" : "asc";
    return;
  }
  itemListSortBy.value = column;
  itemListSortOrder.value = "asc";
}
function goToItemListPage() {
  const page = Number(itemListPageDraft.value);
  if (!/^[1-9]\d*$/.test(itemListPageDraft.value) ||
    !Number.isSafeInteger(page) || page > itemListPageCount.value) {
    itemListPageError.value = `Indica una página entre 1 y ${itemListPageCount.value}.`;
    itemListPageDraft.value = String(itemListPage.value);
    return;
  }
  itemListPageError.value = "";
  itemListPage.value = page;
}
function downloadItemListCsv() {
  if (!itemListProducts.value.length) return;
  const csvValue = sharedCsvCell;
  const csv = [
    ["Artículo", "SKU", "Categoría", "Precio", "Moneda de venta", "Último costo", "Moneda del costo",
      "Margen", "Existencia", "Controla existencia", "Sucursal"].map(csvValue).join(","),
    ...itemListProducts.value.map((product) => {
      const cost = itemListCostByProduct.value.get(product.id);
      const margin = itemListMargin(product);
      return [
        product.name,
        product.sku || "",
        product.category || "Sin categoría",
        product.variablePrice ? "Variable" : product.price.toFixed(2),
        props.systemCurrency,
        cost?.unitCost === null || !cost ? "" : cost.unitCost.toFixed(2),
        cost?.currency || "",
        margin === null ? "" : margin.toFixed(2),
        product.trackStock ? product.stock.toString() : "",
        product.trackStock ? "Sí" : "No",
        props.stores.find((store) => store.id === props.currentStoreId)?.name || "Sin sucursal"
      ].map(csvValue).join(",");
    })
  ].join("\r\n");
  downloadBlob(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }),
    `articulos-${props.currentStoreId ?? "local"}.csv`);
}
function downloadReport() {
  const rows = filteredReportRows.value;
  if (!rows.length) return;
  const csv = serializeCsvRows([
    ["Concepto", "Moneda", "Cantidad", "Tickets", "Importe"],
    ...rows.map((row) => [
      row.label,
      row.currency,
      row.quantity,
      row.transactions,
      row.amount.toFixed(2)
    ])
  ]);
  downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `reporte-${props.pageId}.csv`);
}
async function downloadSalesByModifierCsv() {
  modifierSalesExportAbortController?.abort();
  const controller = new AbortController();
  modifierSalesExportAbortController = controller;
  reportSalesError.value = "";
  try {
    const rows: SalesByModifierRow[] = [];
    const baseParams = salesByModifierParams(1, 100);
    let total = modifierSalesTotal.value;
    for (let page = 1; rows.length < total; page += 1) {
      const params = new URLSearchParams(baseParams);
      params.set("page", String(page));
      const response = await fetch(`/api/reports/sales-by-modifier?${params}`, {
        credentials: "include",
        signal: controller.signal
      });
      const payload = await readApiJson(response, "No se pudo exportar el informe de ventas por modificador");
      if (!isSalesByModifierPayload(payload)) {
        throw new Error("El servidor devolvió datos de exportación de modificadores con formato no válido.");
      }
      total = payload.total;
      if (!payload.rows.length && rows.length < total) {
        throw new Error("La exportación de modificadores quedó incompleta.");
      }
      rows.push(...payload.rows);
    }
    if (!rows.length) return;
    const csvValue = sharedCsvCell;
    const csv = [
      ["Modificador", "Moneda", "Cantidad vendida", "Cantidad reembolsada", "Ventas brutas", "Reembolsos", "Ventas netas"].map(csvValue).join(","),
      ...rows.map((row) => [
        row.modifier,
        row.currency,
        row.quantity,
        row.itemsRefunded,
        row.grossSales.toFixed(2),
        row.refunds.toFixed(2),
        row.netSales.toFixed(2)
      ].map(csvValue).join(","))
    ].join("\r\n");
    downloadBlob(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }),
      `ventas-por-modificador-${dateFrom.value}-${dateTo.value}.csv`);
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo exportar el informe de ventas por modificador.";
  } finally {
    if (modifierSalesExportAbortController === controller) modifierSalesExportAbortController = null;
  }
}
async function downloadSalesByDiscountCsv() {
  discountSalesExportAbortController?.abort();
  const controller = new AbortController();
  discountSalesExportAbortController = controller;
  reportSalesError.value = "";
  try {
    const rows: SalesByDiscountRow[] = [];
    let totals: SalesByDiscountTotal[] = [];
    const baseParams = salesByDiscountParams(1, 100);
    let total = discountSalesTotal.value;
    for (let page = 1; rows.length < total; page += 1) {
      const params = new URLSearchParams(baseParams);
      params.set("page", String(page));
      const response = await fetch(`/api/reports/discounts?${params}`, {
        credentials: "include",
        signal: controller.signal
      });
      const payload = await readApiJson(response, "No se pudo exportar el informe de descuentos");
      if (!isSalesByDiscountPayload(payload)) {
        throw new Error("El servidor devolvió datos de exportación de descuentos con formato no válido.");
      }
      total = payload.total;
      totals = payload.totals;
      if (!payload.rows.length && rows.length < total) {
        throw new Error("La exportación de descuentos quedó incompleta.");
      }
      rows.push(...payload.rows);
    }
    if (!rows.length) return;
    const csvValue = sharedCsvCell;
    const csv = [
      ["Nombre", "Descuentos aplicados", "Importe del descuento", "Moneda"].map(csvValue).join(","),
      ...totals.map((row) => [
        "DESCUENTO TOTAL", row.applications, row.amount.toFixed(2), row.currency
      ].map(csvValue).join(",")),
      ...rows.map((row) => [
        row.discount, row.applications, row.amount.toFixed(2), row.currency
      ].map(csvValue).join(","))
    ].join("\r\n");
    downloadBlob(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }),
      `descuentos-${dateFrom.value}-${dateTo.value}.csv`);
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo exportar el informe de descuentos.";
  } finally {
    if (discountSalesExportAbortController === controller) discountSalesExportAbortController = null;
  }
}
async function downloadSalesByTaxCsv() {
  taxSalesExportAbortController?.abort();
  const controller = new AbortController();
  taxSalesExportAbortController = controller;
  reportSalesError.value = "";
  try {
    const rows: SalesByTaxRow[] = [];
    const baseParams = salesByTaxParams(1, 100);
    let total = taxSalesTotal.value;
    for (let page = 1; rows.length < total; page += 1) {
      const params = new URLSearchParams(baseParams);
      params.set("page", String(page));
      const response = await fetch(`/api/reports/taxes?${params}`, {
        credentials: "include",
        signal: controller.signal
      });
      const payload = await readApiJson(response, "No se pudo exportar el informe de impuestos");
      if (!isSalesByTaxPayload(payload)) {
        throw new Error("El servidor devolvió datos de exportación de impuestos con formato no válido.");
      }
      total = payload.total;
      if (!payload.rows.length && rows.length < total) {
        throw new Error("La exportación de impuestos quedó incompleta.");
      }
      rows.push(...payload.rows);
    }
    if (!rows.length) return;
    const csvValue = sharedCsvCell;
    const csv = [
      ["Nombre de impuesto", "Tasa (%)", "Ventas gravables", "Cuota", "Moneda"].map(csvValue).join(","),
      ...rows.map((row) => [
        row.taxName,
        row.taxRate === null ? "No registrada" : row.taxRate,
        row.taxableSales === null ? "No disponible" : row.taxableSales.toFixed(2),
        row.taxAmount.toFixed(2),
        row.currency
      ].map(csvValue).join(","))
    ].join("\r\n");
    downloadBlob(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }),
      `impuestos-${dateFrom.value}-${dateTo.value}.csv`);
  } catch (error) {
    if (controller.signal.aborted) return;
    reportSalesError.value = error instanceof Error
      ? error.message
      : "No se pudo exportar el informe de impuestos.";
  } finally {
    if (taxSalesExportAbortController === controller) taxSalesExportAbortController = null;
  }
}
</script>

<template>
  <div class="back-office-data">
    <section v-if="filterGuide" class="back-office-filter-guide" aria-label="Guía de filtros">
      <header>
        <div>
          <span>Filtros guiados · {{ filterGuide.sectionLabel }}</span>
          <strong>{{ filterGuide.hint }}</strong>
        </div>
      </header>
      <ol>
        <li><span>1</span><div><b>{{ pageId === 'sales-summary' ? "Define" : "Busca" }}</b><small>{{ pageId === 'sales-summary' ? "Selecciona el periodo para consultar." : "Escribe un nombre, folio o dato disponible." }}</small></div></li>
        <li><span>2</span><div><b>Acota</b><small>Elige las opciones propias de esta sección.</small></div></li>
        <li><span>3</span><div><b>Revisa</b><small>Los resultados se actualizan con tus filtros.</small></div></li>
      </ol>
    </section>
    <div v-if="isSearchablePage" class="back-office-filters">
      <label v-if="pageId !== 'sales-summary'" class="back-office-search">
        <span>Buscar</span>
        <input v-model="search" type="search" :placeholder="searchPlaceholder">
      </label>
      <label v-if="isEmployeeFilterPage">
        <span>Colaborador</span>
        <BackOfficeSearchSelect v-model="employeeFilter">
          <option :value="null">Todos los colaboradores</option>
          <option v-for="employee in employees" :key="employee.id" :value="employee.id">
            {{ employee.name }}{{ employee.active ? "" : " (inactivo)" }}
          </option>
          <option :value="'unassigned'">Sin empleado registrado</option>
        </BackOfficeSearchSelect>
      </label>
      <label v-if="pageId === 'purchase-orders'">
        <span>Estado</span>
        <BackOfficeSearchSelect v-model="purchaseOrderStatusFilter">
          <option value="all">Todos los estados</option>
          <option value="draft">Borrador</option>
          <option value="sent">Enviada</option>
          <option value="partially_received">Recibida parcialmente</option>
          <option value="received">Recibida</option>
          <option value="closed">Cerrada</option>
          <option value="cancelled">Cancelada</option>
        </BackOfficeSearchSelect>
      </label>
      <label v-if="pageId === 'purchase-orders'">
        <span>Proveedor</span>
        <BackOfficeSearchSelect v-model.number="purchaseOrderSupplierFilter">
          <option :value="null">Todos los proveedores</option>
          <option v-for="supplier in purchaseOrderSuppliers" :key="supplier.id" :value="supplier.id">
            {{ supplier.name }}
          </option>
        </BackOfficeSearchSelect>
      </label>
      <div v-if="pageId === 'sales-by-modifier' || pageId === 'discounts' || pageId === 'taxes' || pageId === 'cash'" class="back-office-summary-presets" aria-label="Navegación de periodos">
        <button type="button" @click="shiftItemSalesPeriod(-1)">Periodo anterior</button>
        <button type="button" :disabled="dateTo >= reportToday" @click="shiftItemSalesPeriod(1)">Periodo siguiente</button>
      </div>
      <template v-if="isDateFilterPage">
        <label><span>Desde</span><input v-model="dateFrom" type="date"></label>
        <label><span>Hasta</span><input v-model="dateTo" type="date"></label>
      </template>
      <div v-if="pageId === 'sales-summary' || pageId === 'sales-by-item' || pageId === 'sales-by-category' || pageId === 'sales-by-employee' || pageId === 'sales-by-payment-type' || pageId === 'sales-by-modifier' || pageId === 'discounts' || pageId === 'taxes' || pageId === 'cash' || pageId === 'receipts'" class="back-office-summary-presets" aria-label="Periodos rápidos">
        <button type="button" @click="setSummaryPreset('today')">Hoy</button>
        <button type="button" @click="setSummaryPreset('yesterday')">Ayer</button>
        <button type="button" @click="setSummaryPreset('7-days')">Últimos 7 días</button>
        <button type="button" @click="setSummaryPreset('30-days')">Últimos 30 días</button>
        <button type="button" @click="setSummaryPreset('this-month')">Este mes</button>
        <button type="button" @click="setSummaryPreset('last-month')">Mes pasado</button>
      </div>
      <label v-if="pageId === 'sales-summary' || pageId === 'sales-by-item' || pageId === 'sales-by-category' || pageId === 'sales-by-employee' || pageId === 'sales-by-payment-type' || pageId === 'sales-by-modifier' || pageId === 'discounts' || pageId === 'taxes' || pageId === 'receipts'">
        <span>Horario</span>
        <BackOfficeSearchSelect v-model="summaryTimeRange">
          <option value="full-day">Día entero</option>
          <option value="custom">Horario personalizado</option>
        </BackOfficeSearchSelect>
      </label>
      <template v-if="(pageId === 'sales-summary' || pageId === 'sales-by-item' || pageId === 'sales-by-category' || pageId === 'sales-by-employee' || pageId === 'sales-by-payment-type' || pageId === 'sales-by-modifier' || pageId === 'discounts' || pageId === 'taxes' || pageId === 'receipts') && summaryTimeRange === 'custom'">
        <label><span>Desde la hora</span><input v-model="summaryTimeFrom" type="time"></label>
        <label><span>Hasta la hora</span><input v-model="summaryTimeTo" type="time"></label>
      </template>
      <fieldset v-if="isSalesReportPage" class="back-office-report-stores">
        <legend>Sucursales del informe</legend>
        <label v-for="store in stores" :key="store.id">
          <input
            type="checkbox"
            :checked="reportStoreIds.includes(store.id)"
            :disabled="reportStoreIds.length === 1 && reportStoreIds.includes(store.id)"
            @change="toggleReportStore(store.id, ($event.target as HTMLInputElement).checked)"
          >
          <span>{{ store.name }}</span>
        </label>
      </fieldset>
    </div>
    <p v-if="isSalesReportPage && reportSalesError" class="back-office-data-error" role="alert">{{ reportSalesError }}</p>
    <p v-else-if="isSalesReportPage && reportSalesLoading" class="back-office-data-note" role="status">
      {{ pageId === 'sales-summary' ? 'Cargando resumen agregado de ventas…' : pageId === 'sales-by-item' ? 'Cargando ventas agregadas por artículo…' : pageId === 'sales-by-category' ? 'Cargando ventas agregadas por categoría…' : pageId === 'sales-by-employee' ? 'Cargando ventas agregadas por empleado…' : pageId === 'sales-by-payment-type' ? 'Cargando pagos agregados por método…' : pageId === 'sales-by-modifier' ? 'Cargando ventas agregadas por modificador…' : pageId === 'discounts' ? 'Cargando descuentos agregados…' : pageId === 'taxes' ? 'Cargando impuestos y ventas gravables…' : pageId === 'receipts' ? 'Cargando recibos y reembolsos…' : pageId === 'cash' ? 'Cargando turnos y cuadre de efectivo…' : 'Cargando todos los tickets del periodo seleccionado y su periodo anterior…' }}
    </p>

    <section class="back-office-data-card back-office-page-overview" aria-label="Información disponible de esta vista">
      <div class="back-office-data-card-heading">
        <div>
          <h3>{{ pageOverview.sectionLabel }} · {{ pageOverview.pageLabel }}</h3>
          <span>Resumen de datos locales de esta vista</span>
        </div>
      </div>
      <div class="back-office-page-overview-facts">
        <article v-for="fact in pageOverview.facts" :key="fact.label">
          <span>{{ fact.label }}</span>
          <strong>{{ fact.value }}</strong>
          <small>{{ fact.detail }}</small>
        </article>
      </div>
    </section>

    <ProductionWorkflowPanel v-if="pageId === 'production-engine'" />

    <section v-else-if="pageId === 'sales-summary'" class="back-office-data-section">
      <div class="back-office-period-comparison">
        <section v-for="period in periodComparison" :key="period.currency" class="back-office-period-card">
          <header><h3>Comparación · {{ period.currency }}</h3><span>{{ dateFrom }} – {{ dateTo }}</span></header>
          <div class="back-office-period-metrics">
            <article v-for="metric in period.metrics" :key="metric.label">
              <span>{{ metric.label }}</span>
              <strong>{{ metric.value === null ? "Sin costo histórico" : money(metric.value, period.currency) }}</strong>
              <small>
                {{ metric.value === null || metric.previous === null
                  ? "El costo de venta no está disponible para todo el periodo"
                  : comparisonLabel(metric.value, metric.previous, period.currency) }}
              </small>
            </article>
            <article><span>Tickets completados</span><strong>{{ period.current.tickets }}</strong><small>vs. {{ period.previous?.tickets || 0 }} en el periodo anterior</small></article>
          </div>
        </section>
        <p v-if="!periodComparison.length && !reportSalesLoading && !reportSalesError" class="back-office-data-empty">No hay ventas en el periodo seleccionado.</p>
      </div>
      <div class="back-office-data-metrics">
        <template v-for="totals in currentPeriodTotals" :key="totals.currency">
          <article><span>Ventas brutas · {{ totals.currency }}</span><strong>{{ money(totals.grossSales, totals.currency) }}</strong><small>{{ totals.tickets }} tickets</small></article>
          <article><span>Reembolsos · {{ totals.currency }}</span><strong>{{ money(totals.refunds, totals.currency) }}</strong></article>
          <article><span>Descuentos · {{ totals.currency }}</span><strong>{{ money(totals.discounts, totals.currency) }}</strong></article>
          <article><span>Ventas netas · {{ totals.currency }}</span><strong>{{ money(totals.netSales, totals.currency) }}</strong></article>
          <article><span>Impuestos netos · {{ totals.currency }}</span><strong>{{ money(totals.tax, totals.currency) }}</strong></article>
          <article><span>Total cobrado · {{ totals.currency }}</span><strong>{{ money(totals.revenue, totals.currency) }}</strong></article>
          <article><span>Costo de los bienes · {{ totals.currency }}</span><strong>{{ totals.costOfGoods === null ? "No disponible" : money(totals.costOfGoods, totals.currency) }}</strong></article>
          <article><span>Beneficio bruto · {{ totals.currency }}</span><strong>{{ totals.grossProfit === null ? "No disponible" : money(totals.grossProfit, totals.currency) }}</strong></article>
        </template>
      </div>
      <p class="back-office-data-note">Los importes corresponden al periodo, horario, sucursales y colaborador elegidos. El costo y el beneficio solo se muestran cuando existen costos históricos capturados en cada venta; no se estiman con el costo actual.</p>
      <section class="back-office-data-card">
        <div class="back-office-data-card-heading">
          <div><h3>{{ summaryMetricLabel(summaryMetric) }} por {{ summaryGrouping === 'day' ? 'día' : 'semana' }}</h3><span>{{ dateFrom }} – {{ dateTo }} · escala independiente por moneda</span></div>
          <div class="back-office-summary-chart-controls">
            <label><span>Agrupar por</span><BackOfficeSearchSelect v-model="summaryGrouping"><option value="day">Día</option><option value="week">Semana</option></BackOfficeSearchSelect></label>
            <label><span>Métrica</span><BackOfficeSearchSelect v-model="summaryMetric">
              <option value="grossSales">Ventas brutas</option>
              <option value="refunds">Reembolsos</option>
              <option value="discounts">Descuentos</option>
              <option value="netSales">Ventas netas</option>
              <option value="grossProfit">Beneficio bruto</option>
            </BackOfficeSearchSelect></label>
            <label><span>Gráfica</span><BackOfficeSearchSelect v-model="summaryChartType"><option value="bar">Barras</option><option value="area">Área</option></BackOfficeSearchSelect></label>
          </div>
        </div>
        <div v-for="series in recentSalesChartSeries" :key="series.currency" class="back-office-sales-chart">
          <div class="back-office-sales-chart-heading">
            <strong>{{ series.currency }}</strong>
            <span>Máximo absoluto: {{ money(series.maximum, series.currency) }}</span>
          </div>
          <div class="back-office-sales-chart-scroll">
            <div class="back-office-sales-chart-plot" :style="{ width: `${Math.max(560, series.days.length * 38)}px` }">
              <svg v-if="summaryChartType === 'area'" class="back-office-sales-chart-area" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <template v-for="(segment, index) in series.areaSegments" :key="index">
                  <polygon :points="segment.area"></polygon>
                  <polyline :points="segment.line"></polyline>
                </template>
              </svg>
              <div v-if="summaryChartType === 'bar'" class="back-office-sales-chart-columns" :style="{ gridTemplateColumns: `repeat(${series.days.length}, minmax(28px, 1fr))` }" role="group" :aria-label="`${summaryMetricLabel(summaryMetric)} por ${summaryGrouping === 'day' ? 'día' : 'semana'} en ${series.currency}`">
                <div
                  v-for="day in series.days"
                  :key="day.date"
                  class="back-office-sales-chart-column"
                  role="img"
                  :aria-label="`${day.date}: ${day.amount === null ? 'sin costo histórico' : money(day.amount, series.currency)} en ${day.transactions} tickets`"
                  :title="`${day.date}: ${day.amount === null ? 'sin costo histórico' : money(day.amount, series.currency)} · ${day.transactions} tickets`"
                >
                  <div class="back-office-sales-chart-bar-area" :class="{ 'has-negative': series.hasNegative }">
                    <span
                      v-if="day.amount !== null && day.amount !== 0"
                      :class="{ negative: day.amount < 0 }"
                      :style="summaryBarStyle(day, series)"
                    ></span>
                  </div>
                  <time :datetime="day.date">{{ day.label }}</time>
                  <small>{{ day.amount === null ? "—" : compactAmount(day.amount) }}</small>
                </div>
              </div>
              <div v-else class="back-office-sales-chart-area-labels" :style="{ gridTemplateColumns: `repeat(${series.days.length}, minmax(28px, 1fr))` }">
                <div v-for="day in series.days" :key="day.date" :title="`${day.date}: ${day.amount === null ? 'sin costo histórico' : money(day.amount, series.currency)} · ${day.transactions} tickets`">
                  <time :datetime="day.date">{{ day.label }}</time><small>{{ day.amount === null ? "—" : compactAmount(day.amount) }}</small>
                </div>
              </div>
            </div>
          </div>
        </div>
        <p v-if="currentSummaryRows.length === 0" class="back-office-data-empty">No hay tickets para mostrar con estos filtros.</p>
        <p v-if="summaryMetric === 'grossProfit' && currentSummaryRows.some((row) => row.grossProfit === null)" class="back-office-data-note">Algunos días no tienen costo histórico suficiente y se muestran como dato no disponible.</p>
      </section>
      <section class="back-office-data-card">
        <div class="back-office-data-card-heading"><h3>Artículos más vendidos</h3><span>Ventas completadas del rango y sucursales elegidos</span></div>
        <div v-for="product in topPeriodProducts" :key="`${product.label}-${product.currency}`" class="back-office-data-row">
          <b>{{ product.label }}</b><span>{{ product.quantity }} vendidos</span><strong>{{ money(product.amount, product.currency) }}</strong>
        </div>
        <p v-if="topPeriodProducts.length === 0" class="back-office-data-empty">No hay ventas completadas para mostrar.</p>
      </section>
      <section class="back-office-data-card">
        <div class="back-office-data-card-heading">
          <div><h3>Detalle por {{ summaryGrouping === 'day' ? 'día' : 'semana' }}</h3><span>{{ currentGroupedSummaryRows.length }} filas en el periodo seleccionado</span></div>
          <div class="back-office-summary-table-actions">
            <details class="back-office-summary-columns">
              <summary>Columnas</summary>
              <label v-for="column in salesSummaryColumnOptions" :key="column.key">
                <input
                  type="checkbox"
                  :checked="summaryVisibleColumns.includes(column.key)"
                  :disabled="summaryVisibleColumns.length === 1 && summaryVisibleColumns.includes(column.key)"
                  @change="toggleSummaryColumn(column.key, ($event.target as HTMLInputElement).checked)"
                >
                {{ column.label }}
              </label>
            </details>
            <button type="button" class="back-office-export" :disabled="currentGroupedSummaryRows.length === 0" @click="exportSalesSummary">Exportar CSV</button>
          </div>
        </div>
        <div class="back-office-report-table-wrap">
          <table class="back-office-report-table">
            <thead><tr><th v-for="column in salesSummaryColumnOptions.filter(({ key }) => summaryVisibleColumns.includes(key))" :key="column.key">{{ column.key === 'date' && summaryGrouping === 'week' ? 'Semana' : column.label }}</th></tr></thead>
            <tbody>
              <tr v-for="(row, index) in pagedSummaryRows" :key="`${row.date}-${row.currency}-${index}`">
                <td v-for="column in salesSummaryColumnOptions.filter(({ key }) => summaryVisibleColumns.includes(key))" :key="column.key">
                  {{ formatSummaryColumn(row, column.key) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="currentGroupedSummaryRows.length === 0" class="back-office-data-empty">No hay datos para mostrar.</p>
        <div v-else class="back-office-summary-pagination">
          <label>Filas por página
            <BackOfficeSearchSelect v-model.number="summaryTablePageSize">
              <option :value="10">10</option><option :value="25">25</option><option :value="50">50</option>
            </BackOfficeSearchSelect>
          </label>
          <span>Página {{ summaryTablePage }} de {{ summaryTablePageCount }}</span>
          <button type="button" :disabled="summaryTablePage <= 1" @click="summaryTablePage -= 1">Anterior</button>
          <button type="button" :disabled="summaryTablePage >= summaryTablePageCount" @click="summaryTablePage += 1">Siguiente</button>
        </div>
      </section>
    </section>

    <section v-else-if="pageId === 'sales-by-item'" class="back-office-data-section">
      <section class="back-office-data-card">
        <div class="back-office-data-card-heading">
          <div><h3>Top 5 artículos por moneda</h3><span>Ordenados por ventas netas de cada moneda</span></div>
        </div>
        <div v-for="product in itemSalesTopProducts" :key="`${product.name}-${product.currency}`" class="back-office-data-row">
          <b>{{ product.name }}</b><span>{{ product.quantity.toLocaleString("es-MX", { maximumFractionDigits: 5 }) }} vendidos</span><strong>{{ money(product.netSales, product.currency) }}</strong>
        </div>
        <p v-if="itemSalesTopProducts.length === 0" class="back-office-data-empty">No hay ventas de artículos para mostrar.</p>
      </section>

      <section class="back-office-data-card">
        <div class="back-office-data-card-heading">
          <div>
            <h3>{{ itemSalesMetric === 'netSales' ? 'Ventas netas' : 'Beneficio bruto' }} por {{ itemSalesGroupingLabel(itemSalesGrouping).toLocaleLowerCase("es-MX") }}</h3>
            <span>{{ dateFrom }} – {{ dateTo }} · escala independiente por moneda</span>
          </div>
          <div class="back-office-summary-chart-controls">
            <label><span>Agrupar por</span><BackOfficeSearchSelect v-model="itemSalesGrouping">
              <option v-for="option in itemSalesGroupingOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
            </BackOfficeSearchSelect></label>
            <label><span>Métrica</span><BackOfficeSearchSelect v-model="itemSalesMetric"><option value="netSales">Ventas netas</option><option value="grossProfit">Beneficio bruto</option></BackOfficeSearchSelect></label>
            <label><span>Gráfica</span><BackOfficeSearchSelect v-model="itemSalesChartType">
              <option value="bar">Barras</option><option value="line">Línea</option><option value="pie">Circular</option>
            </BackOfficeSearchSelect></label>
          </div>
        </div>
        <div class="back-office-sales-period-navigation" aria-label="Navegación del periodo">
          <button type="button" @click="shiftItemSalesPeriod(-1)">Periodo anterior</button>
          <span>{{ dateFrom }} – {{ dateTo }}</span>
          <button type="button" :disabled="dateTo >= reportToday" @click="shiftItemSalesPeriod(1)">Periodo siguiente</button>
        </div>
        <div v-for="series in itemSalesChartSeries" :key="series.currency" class="back-office-sales-chart">
          <div class="back-office-sales-chart-heading">
            <strong>{{ series.currency }}</strong>
            <span>{{ itemSalesChartType === 'pie' ? 'Total positivo: ' + money(series.pieTotal, series.currency) : 'Máximo absoluto: ' + money(series.maximum, series.currency) }}</span>
          </div>
          <div class="back-office-sales-chart-scroll">
            <div class="back-office-sales-chart-plot" :style="{ width: `${Math.max(560, series.days.length * 38)}px` }">
              <div v-if="itemSalesChartType === 'bar'" class="back-office-sales-chart-columns" :style="{ gridTemplateColumns: `repeat(${series.days.length}, minmax(28px, 1fr))` }" role="group" :aria-label="`${itemSalesMetric === 'netSales' ? 'Ventas netas' : 'Beneficio bruto'} por ${itemSalesGroupingLabel(itemSalesGrouping).toLocaleLowerCase('es-MX')} en ${series.currency}`">
                <div
                  v-for="day in series.days"
                  :key="day.date"
                  class="back-office-sales-chart-column"
                  role="img"
                  :aria-label="`${day.date}: ${day.amount === null ? 'sin costo histórico' : money(day.amount, series.currency)}`"
                  :title="`${day.date}: ${day.amount === null ? 'sin costo histórico' : money(day.amount, series.currency)}`"
                >
                  <div class="back-office-sales-chart-bar-area" :class="{ 'has-negative': series.hasNegative }">
                    <span
                      v-if="day.amount !== null && day.amount !== 0"
                      :class="{ negative: day.amount < 0 }"
                      :style="summaryBarStyle(day, series)"
                    ></span>
                  </div>
                  <time :datetime="day.date">{{ day.label }}</time>
                  <small>{{ day.amount === null ? "—" : compactAmount(day.amount) }}</small>
                </div>
              </div>
              <template v-else-if="itemSalesChartType === 'line'">
                <svg class="back-office-item-sales-line" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" :aria-label="`${itemSalesMetric === 'netSales' ? 'Ventas netas' : 'Beneficio bruto'} por periodo en ${series.currency}`">
                  <polyline v-for="(segment, index) in series.lineSegments" :key="index" :points="segment"></polyline>
                  <circle v-for="point in series.lineDots" :key="point.date" :cx="point.x" :cy="point.y" r="1.2">
                    <title>{{ point.date }}: {{ money(point.amount, series.currency) }}</title>
                  </circle>
                </svg>
                <div class="back-office-item-sales-line-labels" :style="{ gridTemplateColumns: `repeat(${series.days.length}, minmax(28px, 1fr))` }">
                  <div v-for="day in series.days" :key="day.date">
                    <time :datetime="day.date.includes(' ') ? day.date.replace(' ', 'T') + ':00' : day.date">{{ day.label }}</time>
                    <small>{{ day.amount === null ? "—" : compactAmount(day.amount) }}</small>
                  </div>
                </div>
              </template>
              <div v-else class="back-office-item-sales-pie-layout">
                <div class="back-office-item-sales-pie" :style="{ background: series.pieBackground }" role="img" :aria-label="`Gráfica circular de ${itemSalesMetric === 'netSales' ? 'ventas netas' : 'beneficio bruto'} en ${series.currency}`"></div>
                <ul class="back-office-item-sales-pie-legend">
                  <li v-for="item in series.pieItems" :key="item.label">
                    <span :style="{ backgroundColor: item.color }"></span><b>{{ item.label }}</b><small>{{ money(item.amount, series.currency) }}</small>
                  </li>
                  <li v-if="series.pieItems.length === 0" class="back-office-data-empty">No hay importes positivos para graficar.</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
        <p v-if="itemSalesChartSeries.length === 0" class="back-office-data-empty">No hay ventas en el periodo seleccionado.</p>
        <p v-if="itemSalesMetric === 'grossProfit' && itemSalesGroupedRows.some((row) => row.grossProfit === null)" class="back-office-data-note">El beneficio no está disponible en los periodos sin costo histórico completo.</p>
        <p v-if="itemSalesChartType === 'pie' && itemSalesChartSeries.some((series) => series.days.some((day) => day.amount === null || day.amount < 0))" class="back-office-data-note">La gráfica circular solo representa importes positivos; los valores negativos y los importes sin costo histórico no se incluyen.</p>
      </section>

      <section class="back-office-data-card">
        <div class="back-office-data-card-heading">
          <div><h3>Ventas por artículo</h3><span>{{ itemSalesTotal }} artículos · página {{ itemSalesPage }} de {{ itemSalesPageCount }}</span></div>
          <button type="button" class="back-office-export" :disabled="itemSalesTotal === 0 || reportSalesLoading" @click="downloadSalesByItemCsv">Exportar CSV</button>
        </div>
        <fieldset class="back-office-report-stores">
          <legend>Columnas visibles</legend>
          <label v-for="column in itemSalesColumnOptions" :key="column.key">
            <input
              type="checkbox"
              :checked="itemSalesVisibleColumns.includes(column.key)"
              @change="toggleItemSalesColumn(column.key, ($event.target as HTMLInputElement).checked)"
            >
            <span>{{ column.label }}</span>
          </label>
        </fieldset>
        <div class="back-office-report-table-wrap">
          <table class="back-office-report-table">
            <thead><tr>
              <template v-for="column in itemSalesColumnOptions" :key="column.key">
                <th v-if="itemSalesVisibleColumns.includes(column.key)" :aria-sort="column.key !== 'currency' && itemSalesSortBy === column.key ? (itemSalesSortOrder === 'asc' ? 'ascending' : 'descending') : undefined">
                  <button v-if="column.key !== 'currency'" type="button" class="back-office-table-sort" @click="sortItemColumn(column.key)">
                    {{ column.label }}<span v-if="itemSalesSortBy === column.key">{{ itemSalesSortOrder === 'asc' ? ' ↑' : ' ↓' }}</span>
                  </button>
                  <span v-else>{{ column.label }}</span>
                </th>
              </template>
            </tr></thead>
            <tbody>
              <tr v-for="row in itemSalesRows" :key="`${row.productId ?? row.name}-${row.reference}-${row.name}-${row.currency}`">
                <td v-if="itemSalesVisibleColumns.includes('name')">{{ row.name }}</td>
                <td v-if="itemSalesVisibleColumns.includes('reference')">{{ row.reference || "—" }}</td>
                <td v-if="itemSalesVisibleColumns.includes('category')">{{ row.category }}</td>
                <td v-if="itemSalesVisibleColumns.includes('quantity')">{{ row.quantity.toLocaleString("es-MX", { maximumFractionDigits: 5 }) }}</td>
                <td v-if="itemSalesVisibleColumns.includes('grossSales')">{{ money(row.grossSales, row.currency) }}</td>
                <td v-if="itemSalesVisibleColumns.includes('itemsRefunded')">{{ row.itemsRefunded.toLocaleString("es-MX", { maximumFractionDigits: 5 }) }}</td>
                <td v-if="itemSalesVisibleColumns.includes('refunds')">{{ money(row.refunds, row.currency) }}</td>
                <td v-if="itemSalesVisibleColumns.includes('discounts')">{{ money(row.discounts, row.currency) }}</td>
                <td v-if="itemSalesVisibleColumns.includes('netSales')">{{ money(row.netSales, row.currency) }}</td>
                <td v-if="itemSalesVisibleColumns.includes('costOfGoods')">{{ row.costOfGoods === null ? "No disponible" : money(row.costOfGoods, row.currency) }}</td>
                <td v-if="itemSalesVisibleColumns.includes('grossProfit')">{{ row.grossProfit === null ? "No disponible" : money(row.grossProfit, row.currency) }}</td>
                <td v-if="itemSalesVisibleColumns.includes('margin')">{{ row.margin === null ? "No disponible" : `${row.margin.toLocaleString("es-MX", { maximumFractionDigits: 2 })}%` }}</td>
                <td v-if="itemSalesVisibleColumns.includes('tax')">{{ money(row.tax, row.currency) }}</td>
                <td v-if="itemSalesVisibleColumns.includes('currency')">{{ row.currency }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="itemSalesTotal === 0" class="back-office-data-empty">No hay datos para los filtros seleccionados.</p>
        <div class="back-office-summary-pagination">
          <label><span>Filas por página</span><BackOfficeSearchSelect v-model.number="itemSalesPageSize"><option :value="10">10</option><option :value="25">25</option><option :value="50">50</option><option :value="100">100</option></BackOfficeSearchSelect></label>
          <span>Mostrando {{ itemSalesTotal === 0 ? 0 : (itemSalesPage - 1) * itemSalesPageSize + 1 }}–{{ Math.min(itemSalesPage * itemSalesPageSize, itemSalesTotal) }} de {{ itemSalesTotal }}</span>
          <button type="button" :disabled="itemSalesPage <= 1" @click="itemSalesPage -= 1">Anterior</button>
          <label><span>Página</span><input v-model="itemSalesPageDraft" type="number" min="1" :max="itemSalesPageCount" @keydown.enter="goToSalesItemPage"></label>
          <button type="button" @click="goToSalesItemPage">Ir</button>
          <button type="button" :disabled="itemSalesPage >= itemSalesPageCount" @click="itemSalesPage += 1">Siguiente</button>
        </div>
        <p class="back-office-data-note">Los descuentos globales y los impuestos se prorratean entre líneas; los reembolsos se calculan con las cantidades devueltas y los descuentos aplicados. El costo y el beneficio solo aparecen cuando hay costos históricos válidos; las categorías se consultan del catálogo actual.</p>
      </section>
    </section>

    <section v-else-if="pageId === 'sales-by-category'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div>
          <h3>Ventas por categoría</h3>
          <span>{{ categorySalesTotal }} filas · página {{ categorySalesPage }} de {{ categorySalesPageCount }}</span>
        </div>
        <button type="button" class="back-office-export" :disabled="categorySalesTotal === 0 || reportSalesLoading" @click="downloadSalesByCategoryCsv">Exportar CSV</button>
      </div>
      <div class="back-office-sales-period-navigation" aria-label="Navegación del periodo">
        <button type="button" @click="shiftItemSalesPeriod(-1)">Periodo anterior</button>
        <span>{{ dateFrom }} – {{ dateTo }}</span>
        <button type="button" :disabled="dateTo >= reportToday" @click="shiftItemSalesPeriod(1)">Periodo siguiente</button>
      </div>
      <fieldset class="back-office-report-stores">
        <legend>Columnas visibles</legend>
        <label v-for="column in categorySalesColumnOptions" :key="column.key">
          <input
            type="checkbox"
            :checked="categorySalesVisibleColumns.includes(column.key)"
            :disabled="column.key === 'category'"
            @change="toggleCategorySalesColumn(column.key, ($event.target as HTMLInputElement).checked)"
          >
          <span>{{ column.label }}</span>
        </label>
      </fieldset>
      <div class="back-office-report-table-wrap">
        <table class="back-office-report-table">
          <thead><tr>
            <template v-for="column in categorySalesColumnOptions" :key="column.key">
              <th v-if="categorySalesVisibleColumns.includes(column.key)"
                :class="{ 'back-office-category-sticky': column.key === 'category' }"
                :aria-sort="column.key !== 'currency' && categorySalesSortBy === column.key ? (categorySalesSortOrder === 'asc' ? 'ascending' : 'descending') : undefined">
                <button v-if="column.key !== 'currency'" type="button" class="back-office-table-sort" @click="sortCategoryColumn(column.key)">
                  {{ column.label }}<span v-if="categorySalesSortBy === column.key">{{ categorySalesSortOrder === 'asc' ? ' ↑' : ' ↓' }}</span>
                </button>
                <span v-else>{{ column.label }}</span>
              </th>
            </template>
          </tr></thead>
          <tbody>
            <tr v-for="row in categorySalesRows" :key="`${row.category}-${row.currency}`">
              <td v-if="categorySalesVisibleColumns.includes('category')" class="back-office-category-sticky">{{ row.category }}</td>
              <td v-if="categorySalesVisibleColumns.includes('quantity')">{{ row.quantity.toLocaleString("es-MX", { maximumFractionDigits: 5 }) }}</td>
              <td v-if="categorySalesVisibleColumns.includes('grossSales')">{{ money(row.grossSales, row.currency) }}</td>
              <td v-if="categorySalesVisibleColumns.includes('itemsRefunded')">{{ row.itemsRefunded.toLocaleString("es-MX", { maximumFractionDigits: 5 }) }}</td>
              <td v-if="categorySalesVisibleColumns.includes('refunds')">{{ money(row.refunds, row.currency) }}</td>
              <td v-if="categorySalesVisibleColumns.includes('discounts')">{{ money(row.discounts, row.currency) }}</td>
              <td v-if="categorySalesVisibleColumns.includes('netSales')">{{ money(row.netSales, row.currency) }}</td>
              <td v-if="categorySalesVisibleColumns.includes('costOfGoods')">{{ row.costOfGoods === null ? "No disponible" : money(row.costOfGoods, row.currency) }}</td>
              <td v-if="categorySalesVisibleColumns.includes('grossProfit')">{{ row.grossProfit === null ? "No disponible" : money(row.grossProfit, row.currency) }}</td>
              <td v-if="categorySalesVisibleColumns.includes('margin')">{{ row.margin === null ? "No disponible" : `${row.margin.toLocaleString("es-MX", { maximumFractionDigits: 2 })}%` }}</td>
              <td v-if="categorySalesVisibleColumns.includes('tax')">{{ money(row.tax, row.currency) }}</td>
              <td v-if="categorySalesVisibleColumns.includes('currency')">{{ row.currency }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="categorySalesTotal === 0" class="back-office-data-empty">No hay ventas por categoría para los filtros seleccionados.</p>
      <div class="back-office-summary-pagination">
        <label><span>Filas por página</span><BackOfficeSearchSelect v-model.number="categorySalesPageSize"><option :value="10">10</option><option :value="25">25</option><option :value="50">50</option><option :value="100">100</option></BackOfficeSearchSelect></label>
        <span>Mostrando {{ categorySalesTotal === 0 ? 0 : (categorySalesPage - 1) * categorySalesPageSize + 1 }}–{{ Math.min(categorySalesPage * categorySalesPageSize, categorySalesTotal) }} de {{ categorySalesTotal }}</span>
        <button type="button" :disabled="categorySalesPage <= 1" @click="categorySalesPage -= 1">Anterior</button>
        <label><span>Página</span><input v-model="categorySalesPageDraft" type="number" min="1" :max="categorySalesPageCount" @keydown.enter="goToSalesCategoryPage"></label>
        <button type="button" @click="goToSalesCategoryPage">Ir</button>
        <button type="button" :disabled="categorySalesPage >= categorySalesPageCount" @click="categorySalesPage += 1">Siguiente</button>
      </div>
      <p class="back-office-data-note">El informe agrega ventas de todas las líneas por categoría, sin límite de 500 tickets. Las devoluciones se descuentan por cantidad y los descuentos globales e impuestos se prorratean. La categoría se consulta del catálogo actual; los artículos sin categoría se muestran como “Sin categoría”. Costos y margen requieren costos históricos completos.</p>
    </section>

    <section v-else-if="pageId === 'sales-by-payment-type'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div>
          <h3>Ventas por tipo de pago</h3>
          <span>{{ paymentTypeSalesRows.length }} métodos · {{ paymentTypeSalesTotals.length }} monedas</span>
        </div>
        <button type="button" class="back-office-export" :disabled="paymentTypeSalesRows.length === 0 || reportSalesLoading" @click="downloadSalesByPaymentTypeCsv">Exportar CSV</button>
      </div>
      <div class="back-office-sales-period-navigation" aria-label="Navegación del periodo">
        <button type="button" @click="shiftItemSalesPeriod(-1)">Periodo anterior</button>
        <span>{{ dateFrom }} – {{ dateTo }}</span>
        <button type="button" :disabled="dateTo >= reportToday" @click="shiftItemSalesPeriod(1)">Periodo siguiente</button>
      </div>
      <div class="back-office-report-table-wrap">
        <table class="back-office-report-table">
          <thead><tr>
            <th>Tipo de pago</th>
            <th>Transacciones de pago</th>
            <th>Importe de pagos</th>
            <th>Transacciones de reembolso</th>
            <th>Importe de reembolsos</th>
            <th>Importe neto</th>
            <th>Moneda</th>
          </tr></thead>
          <tbody>
            <tr v-for="row in paymentTypeSalesRows" :key="`${row.paymentType}-${row.currency}`">
              <td>{{ paymentTypeLabel(row.paymentType) }}</td>
              <td>{{ row.paymentTransactions.toLocaleString("es-MX") }}</td>
              <td>{{ money(row.paymentsAmount, row.currency) }}</td>
              <td>{{ row.refundTransactions.toLocaleString("es-MX") }}</td>
              <td>{{ money(row.refundsAmount, row.currency) }}</td>
              <td>{{ money(row.netAmount, row.currency) }}</td>
              <td>{{ row.currency }}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr v-for="total in paymentTypeSalesTotals" :key="`total-${total.currency}`">
              <th>Total</th>
              <th>{{ total.paymentTransactions.toLocaleString("es-MX") }}</th>
              <th>{{ money(total.paymentsAmount, total.currency) }}</th>
              <th>{{ total.refundTransactions.toLocaleString("es-MX") }}</th>
              <th>{{ money(total.refundsAmount, total.currency) }}</th>
              <th>{{ money(total.netAmount, total.currency) }}</th>
              <th>{{ total.currency }}</th>
            </tr>
          </tfoot>
        </table>
      </div>
      <p v-if="paymentTypeSalesRows.length === 0" class="back-office-data-empty">No hay pagos por tipo para los filtros seleccionados.</p>
      <p class="back-office-data-note">Los importes incluyen impuestos. El periodo filtra los pagos por fecha del ticket y los reembolsos por fecha registrada del evento. Los tickets antiguos sin detalle de pagos usan el método y el total guardados en el ticket. Los reembolsos nuevos se registran por método e importe; los históricos sin ese desglose se estiman proporcionalmente según los pagos originales. El conteo por método puede reflejarse en cada método de un reembolso dividido, mientras que el total cuenta cada reembolso una sola vez.</p>
    </section>

    <section v-else-if="pageId === 'sales-by-employee' && isAdmin" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div>
          <h3>Ventas por empleado</h3>
          <span>{{ employeeSalesTotal }} registros · página {{ employeeSalesPage }} de {{ employeeSalesPageCount }}</span>
        </div>
        <button type="button" class="back-office-export" :disabled="employeeSalesTotal === 0 || reportSalesLoading" @click="downloadSalesByEmployeeCsv">Exportar CSV</button>
      </div>
      <div class="back-office-sales-period-navigation" aria-label="Navegación del periodo">
        <button type="button" @click="shiftItemSalesPeriod(-1)">Periodo anterior</button>
        <span>{{ dateFrom }} – {{ dateTo }}</span>
        <button type="button" :disabled="dateTo >= reportToday" @click="shiftItemSalesPeriod(1)">Periodo siguiente</button>
      </div>
      <div class="back-office-report-table-wrap">
        <table class="back-office-report-table">
          <thead><tr>
            <th v-for="column in [
              { key: 'employee', label: 'Empleado' },
              { key: 'grossSales', label: 'Ventas brutas' },
              { key: 'refunds', label: 'Reembolsos' },
              { key: 'discounts', label: 'Descuentos' },
              { key: 'netSales', label: 'Ventas netas' },
              { key: 'receipts', label: 'Recibos' },
              { key: 'averageSale', label: 'Venta promedio' },
              { key: 'tips', label: 'Propinas' },
              { key: 'customersRegistered', label: 'Clientes registrados' },
              { key: 'currency', label: 'Moneda' }
            ]" :key="column.key" :aria-sort="column.key === employeeSalesSortBy ? (employeeSalesSortOrder === 'asc' ? 'ascending' : 'descending') : undefined">
              <button
                v-if="column.key !== 'tips' && column.key !== 'customersRegistered' && column.key !== 'currency'"
                type="button"
                class="back-office-table-sort"
                @click="sortSalesByEmployee(column.key as SalesByEmployeeSort)"
              >
                {{ column.label }}<span v-if="employeeSalesSortBy === column.key">{{ employeeSalesSortOrder === 'asc' ? ' ↑' : ' ↓' }}</span>
              </button>
              <span v-else>{{ column.label }}</span>
            </th>
          </tr></thead>
          <tbody>
            <tr v-for="row in employeeSalesRows" :key="`${row.employeeId ?? 'unassigned'}-${row.currency}`">
              <td>{{ row.employee }}</td>
              <td>{{ money(row.grossSales, row.currency) }}</td>
              <td>{{ money(row.refunds, row.currency) }}</td>
              <td>{{ money(row.discounts, row.currency) }}</td>
              <td>{{ money(row.netSales, row.currency) }}</td>
              <td>{{ row.receipts.toLocaleString("es-MX") }}</td>
              <td>{{ money(row.averageSale, row.currency) }}</td>
              <td>{{ row.tips === null ? "No registrado" : money(row.tips, row.currency) }}</td>
              <td>{{ row.customersRegistered === null ? "No registrado" : row.customersRegistered.toLocaleString("es-MX") }}</td>
              <td>{{ row.currency }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="employeeSalesTotal === 0" class="back-office-data-empty">No hay ventas por empleado para los filtros seleccionados.</p>
      <div class="back-office-summary-pagination">
        <label><span>Filas por página</span><BackOfficeSearchSelect v-model.number="employeeSalesPageSize"><option :value="10">10</option><option :value="25">25</option><option :value="50">50</option><option :value="100">100</option></BackOfficeSearchSelect></label>
        <span>Mostrando {{ employeeSalesTotal === 0 ? 0 : (employeeSalesPage - 1) * employeeSalesPageSize + 1 }}–{{ Math.min(employeeSalesPage * employeeSalesPageSize, employeeSalesTotal) }} de {{ employeeSalesTotal }}</span>
        <button type="button" :disabled="employeeSalesPage <= 1" @click="employeeSalesPage -= 1">Anterior</button>
        <label><span>Página</span><input v-model="employeeSalesPageDraft" type="number" min="1" :max="employeeSalesPageCount" @keydown.enter="goToSalesEmployeePage"></label>
        <button type="button" @click="goToSalesEmployeePage">Ir</button>
        <button type="button" :disabled="employeeSalesPage >= employeeSalesPageCount" @click="employeeSalesPage += 1">Siguiente</button>
      </div>
      <p class="back-office-data-note">Las ventas netas excluyen impuestos y descuentan reembolsos y descuentos. “Recibos” cuenta los tickets del periodo; el promedio es ventas netas entre recibos. El sistema todavía no registra propinas ni altas de clientes por colaborador, por eso esos campos aparecen como “No registrado”.</p>
    </section>

    <section v-else-if="pageId === 'sales-by-employee' && !isAdmin" class="back-office-data-card">
      <h3>Ventas por empleado</h3>
      <p class="back-office-data-empty">Este informe está disponible solo para administradores.</p>
    </section>

    <section v-else-if="pageId === 'receipts'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Recibos y reembolsos</h3><span>{{ receiptTotal.toLocaleString("es-MX") }} registros · página {{ receiptPage }} de {{ receiptPageCount }}</span></div>
        <button type="button" class="back-office-export" :disabled="receiptTotal === 0 || reportSalesLoading" @click="exportReceiptsCsv">Exportar CSV</button>
      </div>
      <div class="back-office-sales-period-navigation" aria-label="Navegación del periodo">
        <button type="button" @click="shiftItemSalesPeriod(-1)">Periodo anterior</button>
        <span>{{ dateFrom }} – {{ dateTo }}</span>
        <button type="button" :disabled="dateTo >= reportToday" @click="shiftItemSalesPeriod(1)">Periodo siguiente</button>
      </div>
      <div class="back-office-receipt-tabs" role="group" aria-label="Tipo de recibo">
        <button type="button" :aria-pressed="receiptType === 'all'" @click="receiptType = 'all'; receiptPage = 1">Todos los recibos <b>{{ receiptCounts.all.toLocaleString("es-MX") }}</b></button>
        <button type="button" :aria-pressed="receiptType === 'sale'" @click="receiptType = 'sale'; receiptPage = 1">Ventas <b>{{ receiptCounts.sales.toLocaleString("es-MX") }}</b></button>
        <button type="button" :aria-pressed="receiptType === 'refund'" @click="receiptType = 'refund'; receiptPage = 1">Reembolsos <b>{{ receiptCounts.refunds.toLocaleString("es-MX") }}</b></button>
      </div>
      <div class="back-office-receipt-grid" aria-label="Recibos del periodo">
        <div class="back-office-receipt-row back-office-receipt-head">
          <span>N.º de recibo</span><span>Fecha</span><span>Tienda</span><span>Empleado</span><span>Cliente</span><span>Tipo</span><span>Total</span>
        </div>
        <button v-for="receipt in receiptRows" :key="receipt.id" type="button" class="back-office-receipt-row" :aria-label="`${receipt.type === 'refund' ? 'Reembolso' : 'Venta'} ${receipt.receiptNumber}, ${money(receipt.total, receipt.currency)}`" @click="receiptDetail = receipt">
          <span><b>{{ receipt.receiptNumber }}</b><small v-if="receipt.originalReceiptNumber">Original: {{ receipt.originalReceiptNumber }}</small></span>
          <span>{{ formatDate(receipt.createdAt) }}</span>
          <span>{{ receipt.storeName }}</span>
          <span>{{ receipt.employeeName }}</span>
          <span>{{ receipt.customerName }}</span>
          <span>{{ receipt.type === "refund" ? "Reembolso" : "Venta" }}</span>
          <strong>{{ money(receipt.total, receipt.currency) }}</strong>
        </button>
      </div>
      <p v-if="!receiptRows.length && !reportSalesLoading" class="back-office-data-empty">No hay recibos que coincidan con los filtros.</p>
      <div class="back-office-production-pagination">
        <label><span>Filas por página</span><BackOfficeSearchSelect v-model.number="receiptPageSize"><option :value="10">10</option><option :value="25">25</option><option :value="50">50</option><option :value="100">100</option></BackOfficeSearchSelect></label>
        <span>Mostrando {{ receiptTotal === 0 ? 0 : (receiptPage - 1) * receiptPageSize + 1 }}–{{ Math.min(receiptPage * receiptPageSize, receiptTotal) }} de {{ receiptTotal }}</span>
        <button type="button" :disabled="receiptPage <= 1" @click="receiptPage -= 1">Anterior</button>
        <label><span>Página</span><input v-model="receiptPageDraft" type="number" min="1" :max="receiptPageCount" @keydown.enter="goToReceiptPage"></label>
        <button type="button" @click="goToReceiptPage">Ir</button>
        <button type="button" :disabled="receiptPage >= receiptPageCount" @click="receiptPage += 1">Siguiente</button>
      </div>
      <p class="back-office-data-note">Cada reembolso aparece como un evento independiente con su fecha, empleado, artículos y método registrados; el recibo original conserva el importe de la venta. Los filtros y la búsqueda se aplican en servidor, sin límite de 500 tickets.</p>
      <div v-if="receiptDetail" class="back-office-receipt-backdrop" @click.self="receiptDetail = null">
        <section class="back-office-receipt-detail" role="dialog" aria-modal="true" aria-labelledby="receipt-detail-title">
          <header>
            <div><h3 id="receipt-detail-title">{{ receiptDetail.type === "refund" ? "Reembolso" : "Recibo" }} · {{ receiptDetail.receiptNumber }}</h3><span>{{ formatDate(receiptDetail.createdAt) }}</span></div>
            <button type="button" aria-label="Cerrar detalle" @click="receiptDetail = null">×</button>
          </header>
          <div class="back-office-receipt-detail-summary">
            <strong>{{ money(receiptDetail.total, receiptDetail.currency) }}</strong>
            <span>Total {{ receiptDetail.type === "refund" ? "reembolsado" : "de la venta" }}</span>
            <span>Subtotal: {{ money(receiptDetail.subtotal, receiptDetail.currency) }}</span>
            <span v-if="receiptDetail.discount > 0">Descuento: {{ money(receiptDetail.discount, receiptDetail.currency) }}</span>
            <span v-if="receiptDetail.tax > 0">Impuesto: {{ money(receiptDetail.tax, receiptDetail.currency) }}</span>
            <span>Empleado: {{ receiptDetail.employeeName }}</span>
            <span>Tienda: {{ receiptDetail.storeName }}</span>
            <span v-if="receiptDetail.orderType">Tipo de pedido: {{ receiptDetail.orderType }}</span>
            <span v-if="receiptDetail.originalReceiptNumber">Recibo original: {{ receiptDetail.originalReceiptNumber }}</span>
          </div>
          <h4>Artículos</h4>
          <div v-if="receiptDetail.lines.length" class="back-office-receipt-detail-lines">
            <article v-for="(line, index) in receiptDetail.lines" :key="`${line.name}-${index}`">
              <div><b>{{ line.name }}<template v-if="line.variant"> · {{ line.variant }}</template></b><small>{{ line.quantity }} × {{ money(line.unitPrice, receiptDetail.currency) }}</small><small v-if="line.refundedQuantity > 0">Reembolsadas: {{ line.refundedQuantity }}</small><small v-if="line.modifiers.length">{{ line.modifiers.join(" · ") }}</small></div>
              <strong>{{ money(line.quantity * line.unitPrice, receiptDetail.currency) }}</strong>
            </article>
          </div>
          <p v-else class="back-office-data-empty">No hay líneas de artículo registradas para este evento.</p>
          <h4>{{ receiptDetail.type === "refund" ? "Método(s) de reembolso" : "Método(s) de pago" }}</h4>
          <div v-if="receiptDetail.payments.length" class="back-office-receipt-detail-payments">
            <div v-for="(payment, index) in receiptDetail.payments" :key="`${payment.method}-${index}`"><span>{{ payment.method }}</span><strong>{{ money(payment.amount, receiptDetail.currency) }}</strong></div>
          </div>
          <p v-else class="back-office-data-note">{{ receiptDetail.paymentMethod }}</p>
        </section>
      </div>
    </section>

    <section v-else-if="pageId === 'taxes'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div>
          <h3>Impuestos</h3>
          <span>{{ taxSalesTotal.toLocaleString("es-MX") }} tasas · página {{ taxSalesPage }} de {{ taxSalesPageCount }}</span>
        </div>
        <button type="button" class="back-office-export" :disabled="taxSalesTotal === 0 || reportSalesLoading" @click="downloadSalesByTaxCsv">Exportar CSV</button>
      </div>
      <div class="back-office-report-table-wrap">
        <table class="back-office-report-table">
          <thead>
            <tr>
              <th><button type="button" @click="sortSalesByTax('taxName')">Nombre de impuesto{{ taxSalesSortBy === 'taxName' ? (taxSalesSortOrder === 'asc' ? ' ▲' : ' ▼') : '' }}</button></th>
              <th><button type="button" @click="sortSalesByTax('taxRate')">Tasa{{ taxSalesSortBy === 'taxRate' ? (taxSalesSortOrder === 'asc' ? ' ▲' : ' ▼') : '' }}</button></th>
              <th><button type="button" @click="sortSalesByTax('taxableSales')">Ventas gravables{{ taxSalesSortBy === 'taxableSales' ? (taxSalesSortOrder === 'asc' ? ' ▲' : ' ▼') : '' }}</button></th>
              <th><button type="button" @click="sortSalesByTax('taxAmount')">Cuota{{ taxSalesSortBy === 'taxAmount' ? (taxSalesSortOrder === 'asc' ? ' ▲' : ' ▼') : '' }}</button></th>
              <th>Moneda</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in taxSalesRows" :key="`${row.currency}-${row.taxRate ?? 'unknown'}`">
              <td>{{ row.taxName }}</td>
              <td>{{ row.taxRate === null ? "No registrada" : `${row.taxRate.toLocaleString("es-MX", { maximumFractionDigits: 4 })}%` }}</td>
              <td>{{ row.taxableSales === null ? "No disponible" : money(row.taxableSales, row.currency) }}</td>
              <td>{{ money(row.taxAmount, row.currency) }}</td>
              <td>{{ row.currency }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="taxSalesTotal === 0 && !reportSalesLoading" class="back-office-data-empty">No hay ventas gravables con tasa registrada en los filtros seleccionados.</p>
      <div class="back-office-pagination">
        <span>Mostrando {{ taxSalesTotal === 0 ? 0 : (taxSalesPage - 1) * taxSalesPageSize + 1 }}–{{ Math.min(taxSalesPage * taxSalesPageSize, taxSalesTotal) }} de {{ taxSalesTotal }}</span>
        <button type="button" :disabled="taxSalesPage <= 1" @click="taxSalesPage -= 1">Anterior</button>
        <label><span>Página</span><input v-model="taxSalesPageDraft" type="number" min="1" :max="taxSalesPageCount" @keydown.enter="goToSalesTaxPage"></label>
        <button type="button" @click="goToSalesTaxPage">Ir</button>
        <button type="button" :disabled="taxSalesPage >= taxSalesPageCount" @click="taxSalesPage += 1">Siguiente</button>
        <label><span>Filas</span><BackOfficeSearchSelect v-model.number="taxSalesPageSize"><option :value="10">10</option><option :value="25">25</option><option :value="50">50</option><option :value="100">100</option></BackOfficeSearchSelect></label>
      </div>
      <p class="back-office-data-note">El sistema conserva una tasa global. Las ventas nuevas guardan la tasa y la base gravable usadas; las ventas históricas con impuesto y sin tasa guardada se separan como no clasificadas. Se excluyen tickets totalmente reembolsados; en reembolsos parciales, la base, venta neta e impuesto conservan el importe original y no se prorratean.</p>
    </section>

    <section v-else-if="pageId === 'discounts'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div>
          <h3>Descuentos</h3>
          <span>{{ discountSalesTotal.toLocaleString("es-MX") }} tipos · página {{ discountSalesPage }} de {{ discountSalesPageCount }}</span>
        </div>
        <button type="button" class="back-office-export" :disabled="discountSalesTotal === 0 || reportSalesLoading" @click="downloadSalesByDiscountCsv">Exportar CSV</button>
      </div>
      <div class="back-office-report-table-wrap">
        <table class="back-office-report-table">
          <thead>
            <tr>
              <th><button type="button" @click="sortSalesByDiscount('discount')">Nombre{{ discountSalesSortBy === 'discount' ? (discountSalesSortOrder === 'asc' ? ' ▲' : ' ▼') : '' }}</button></th>
              <th><button type="button" @click="sortSalesByDiscount('applications')">Descuentos aplicados{{ discountSalesSortBy === 'applications' ? (discountSalesSortOrder === 'asc' ? ' ▲' : ' ▼') : '' }}</button></th>
              <th><button type="button" @click="sortSalesByDiscount('amount')">Importe del descuento{{ discountSalesSortBy === 'amount' ? (discountSalesSortOrder === 'asc' ? ' ▲' : ' ▼') : '' }}</button></th>
              <th>Moneda</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="total in discountSalesTotals" :key="`total-${total.currency}`">
              <td><strong>DESCUENTO TOTAL</strong></td>
              <td><strong>{{ total.applications.toLocaleString("es-MX") }}</strong></td>
              <td><strong>{{ money(total.amount, total.currency) }}</strong></td>
              <td>{{ total.currency }}</td>
            </tr>
            <tr v-for="row in discountSalesRows" :key="`${row.currency}-${row.discount}`">
              <td>{{ row.discount }}</td>
              <td>{{ row.applications.toLocaleString("es-MX") }}</td>
              <td>{{ money(row.amount, row.currency) }}</td>
              <td>{{ row.currency }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="discountSalesTotal === 0 && !reportSalesLoading" class="back-office-data-empty">No hay descuentos para los filtros seleccionados.</p>
      <div class="back-office-pagination">
        <span>Mostrando {{ discountSalesTotal === 0 ? 0 : (discountSalesPage - 1) * discountSalesPageSize + 1 }}–{{ Math.min(discountSalesPage * discountSalesPageSize, discountSalesTotal) }} de {{ discountSalesTotal }}</span>
        <button type="button" :disabled="discountSalesPage <= 1" @click="discountSalesPage -= 1">Anterior</button>
        <label><span>Página</span><input v-model="discountSalesPageDraft" type="number" min="1" :max="discountSalesPageCount" @keydown.enter="goToSalesDiscountPage"></label>
        <button type="button" @click="goToSalesDiscountPage">Ir</button>
        <button type="button" :disabled="discountSalesPage >= discountSalesPageCount" @click="discountSalesPage += 1">Siguiente</button>
        <label><span>Filas</span><BackOfficeSearchSelect v-model.number="discountSalesPageSize"><option :value="10">10</option><option :value="25">25</option><option :value="50">50</option><option :value="100">100</option></BackOfficeSearchSelect></label>
      </div>
      <p class="back-office-data-note">Los descuentos configurados conservan su nombre; los importes de ticket sin desglose y los descuentos de línea se agrupan como “sin nombre”. El residuo del descuento de ticket puede incluir canjes de puntos, que el historial no separa. Se informa el importe aplicado originalmente y no se prorratea con reembolsos.</p>
    </section>

    <section v-else-if="pageId === 'sales-by-modifier'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div>
          <h3>Ventas por modificador</h3>
          <span>{{ modifierSalesTotal.toLocaleString("es-MX") }} filas · página {{ modifierSalesPage }} de {{ modifierSalesPageCount }}</span>
        </div>
        <div class="back-office-summary-table-actions">
          <details class="back-office-summary-columns">
            <summary>Columnas</summary>
            <label v-for="column in modifierSalesColumnOptions" :key="column.key">
              <input
                type="checkbox"
                :checked="modifierSalesVisibleColumns.includes(column.key)"
                :disabled="column.key === 'modifier' || (!modifierSalesVisibleColumns.includes(column.key) && modifierSalesVisibleColumns.length === 1)"
                @change="toggleModifierSalesColumn(column.key, ($event.target as HTMLInputElement).checked)"
              >
              {{ column.label }}
            </label>
          </details>
          <button type="button" class="back-office-export" :disabled="modifierSalesTotal === 0 || reportSalesLoading" @click="downloadSalesByModifierCsv">Exportar CSV</button>
        </div>
      </div>
      <div class="back-office-report-table-wrap">
        <table class="back-office-report-table">
          <thead>
            <tr>
              <th v-for="column in modifierSalesColumnOptions.filter(({ key }) => modifierSalesVisibleColumns.includes(key))" :key="column.key">
                <button v-if="column.key !== 'currency'" type="button" @click="sortSalesByModifier(column.key)">
                  {{ column.label }}{{ modifierSalesSortBy === column.key ? (modifierSalesSortOrder === 'asc' ? ' ▲' : ' ▼') : '' }}
                </button>
                <span v-else>{{ column.label }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in modifierSalesRows" :key="`${row.currency}-${row.modifier}`">
              <td v-if="modifierSalesVisibleColumns.includes('modifier')">{{ row.modifier }}</td>
              <td v-if="modifierSalesVisibleColumns.includes('quantity')">{{ row.quantity.toLocaleString("es-MX") }}</td>
              <td v-if="modifierSalesVisibleColumns.includes('grossSales')">{{ money(row.grossSales, row.currency) }}</td>
              <td v-if="modifierSalesVisibleColumns.includes('itemsRefunded')">{{ row.itemsRefunded.toLocaleString("es-MX") }}</td>
              <td v-if="modifierSalesVisibleColumns.includes('refunds')">{{ money(row.refunds, row.currency) }}</td>
              <td v-if="modifierSalesVisibleColumns.includes('netSales')">{{ money(row.netSales, row.currency) }}</td>
              <td v-if="modifierSalesVisibleColumns.includes('currency')">{{ row.currency }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="modifierSalesTotal === 0 && !reportSalesLoading" class="back-office-data-empty">No hay ventas con modificadores para los filtros seleccionados.</p>
      <div class="back-office-pagination">
        <span>Mostrando {{ modifierSalesTotal === 0 ? 0 : (modifierSalesPage - 1) * modifierSalesPageSize + 1 }}–{{ Math.min(modifierSalesPage * modifierSalesPageSize, modifierSalesTotal) }} de {{ modifierSalesTotal }}</span>
        <button type="button" :disabled="modifierSalesPage <= 1" @click="modifierSalesPage -= 1">Anterior</button>
        <label><span>Página</span><input v-model="modifierSalesPageDraft" type="number" min="1" :max="modifierSalesPageCount" @keydown.enter="goToSalesModifierPage"></label>
        <button type="button" @click="goToSalesModifierPage">Ir</button>
        <button type="button" :disabled="modifierSalesPage >= modifierSalesPageCount" @click="modifierSalesPage += 1">Siguiente</button>
        <label><span>Filas</span><BackOfficeSearchSelect v-model.number="modifierSalesPageSize"><option :value="10">10</option><option :value="25">25</option><option :value="50">50</option><option :value="100">100</option></BackOfficeSearchSelect></label>
      </div>
      <p class="back-office-data-note">El informe agrega modificadores de todos los tickets coincidentes, sin límite de tickets cargados en el navegador. Los reembolsos de modificadores se calculan a partir de las cantidades devueltas en sus líneas; el importe neto es ventas brutas menos reembolsos.</p>
    </section>

    <section v-else-if="pageId === 'cash'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div>
          <h3>Caja · turnos y cuadre de efectivo</h3>
          <span>{{ cashDrawerTotal.toLocaleString("es-MX") }} turnos · página {{ cashDrawerPage }} de {{ cashDrawerPageCount }}</span>
        </div>
        <button type="button" class="back-office-export" :disabled="cashDrawerTotal === 0 || reportSalesLoading || cashDrawerExporting" @click="downloadCashDrawerCsv">
          {{ cashDrawerExporting ? "Preparando CSV…" : "Exportar CSV" }}
        </button>
      </div>
      <div class="back-office-report-table-wrap">
        <table class="back-office-report-table">
          <thead>
            <tr>
              <th>Turno</th>
              <th>Sucursal</th>
              <th>Empleado</th>
              <th>Apertura</th>
              <th>Cierre</th>
              <th>Estado</th>
              <th>Efectivo teórico</th>
              <th>Efectivo contado</th>
              <th>Descuadre</th>
              <th>Moneda</th>
              <th>Detalle</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in cashDrawerRows" :key="row.shiftId">
              <td>#{{ row.shiftId }}</td>
              <td>{{ row.storeName }}</td>
              <td>{{ row.employeeName }}</td>
              <td>{{ formatDate(row.openedAt) }}</td>
              <td>{{ row.closedAt ? formatDate(row.closedAt) : "—" }}</td>
              <td>{{ row.status === "closed" ? "Cerrado" : "Abierto" }}</td>
              <td>{{ money(row.expectedCash, row.currency) }}</td>
              <td>{{ row.countedCash === null ? "—" : money(row.countedCash, row.currency) }}</td>
              <td><strong>{{ row.difference === null || Math.abs(row.difference) < 0.005 ? "—" : money(row.difference, row.currency) }}</strong></td>
              <td>{{ row.currency }}</td>
              <td><button type="button" @click="openCashDrawerDetail(row)">Ver</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="cashDrawerTotal === 0 && !reportSalesLoading" class="back-office-data-empty">No hay turnos para los filtros seleccionados.</p>
      <div class="back-office-production-pagination">
        <label><span>Filas por página</span><BackOfficeSearchSelect v-model.number="cashDrawerPageSize"><option :value="10">10</option><option :value="25">25</option><option :value="50">50</option><option :value="100">100</option></BackOfficeSearchSelect></label>
        <span>Mostrando {{ cashDrawerTotal === 0 ? 0 : (cashDrawerPage - 1) * cashDrawerPageSize + 1 }}–{{ Math.min(cashDrawerPage * cashDrawerPageSize, cashDrawerTotal) }} de {{ cashDrawerTotal }}</span>
        <button type="button" :disabled="cashDrawerPage <= 1" @click="cashDrawerPage -= 1">Anterior</button>
        <label><span>Página</span><input v-model="cashDrawerPageDraft" type="number" min="1" :max="cashDrawerPageCount" @keydown.enter="goToCashDrawerPage"></label>
        <button type="button" @click="goToCashDrawerPage">Ir</button>
        <button type="button" :disabled="cashDrawerPage >= cashDrawerPageCount" @click="cashDrawerPage += 1">Siguiente</button>
      </div>
      <p class="back-office-data-note">El efectivo teórico se calcula como fondo inicial + cobros en efectivo − reembolsos en efectivo + entradas − salidas; el descuadre es el efectivo contado menos el teórico. Los turnos abiertos aún no tienen conteo ni descuadre. Los reembolsos históricos sin turno asignado se atribuyen al turno de la venta original y los métodos de reembolso no registrados se estiman proporcionalmente. No se registra el identificador de terminal/POS; la fecha del filtro corresponde a la apertura del turno. La exportación permite hasta 10,000 turnos.</p>
      <div v-if="cashDrawerDetailLoading || cashDrawerDetailError || cashDrawerDetail" class="back-office-receipt-backdrop" @click.self="closeCashDrawerDetail">
        <section class="back-office-receipt-detail" role="dialog" aria-modal="true" aria-labelledby="cash-drawer-detail-title">
          <header>
            <div>
              <h3 id="cash-drawer-detail-title">{{ cashDrawerDetail ? `Turno #${cashDrawerDetail.shiftId}` : "Detalle del turno" }}</h3>
              <span v-if="cashDrawerDetail">{{ cashDrawerDetail.storeName }} · {{ formatDate(cashDrawerDetail.openedAt) }}</span>
            </div>
            <div class="back-office-receipt-detail-actions">
              <button v-if="cashDrawerDetail" type="button" class="back-office-export" @click="printCashDrawerDetail">Imprimir / Guardar PDF</button>
              <button type="button" aria-label="Cerrar detalle" @click="closeCashDrawerDetail">×</button>
            </div>
          </header>
          <p v-if="cashDrawerDetailLoading" class="back-office-data-note" role="status">Cargando detalle del turno…</p>
          <p v-else-if="cashDrawerDetailError" class="back-office-data-error" role="alert">{{ cashDrawerDetailError }}</p>
          <template v-else-if="cashDrawerDetail">
            <div class="back-office-receipt-detail-summary">
              <strong>{{ cashDrawerDetail.difference === null ? "Turno abierto" : Math.abs(cashDrawerDetail.difference) < 0.005 ? "Sin descuadre" : money(cashDrawerDetail.difference, cashDrawerDetail.currency) }}</strong>
              <span>{{ cashDrawerDetail.difference === null ? "Sin conteo de cierre" : Math.abs(cashDrawerDetail.difference) < 0.005 ? "Efectivo contado igual al teórico" : "Descuadre de efectivo" }}</span>
              <span>Empleado: {{ cashDrawerDetail.employeeName }}</span>
              <span>Apertura: {{ formatDate(cashDrawerDetail.openedAt) }}</span>
              <span v-if="cashDrawerDetail.closedAt">Cierre: {{ formatDate(cashDrawerDetail.closedAt) }}</span>
              <span v-if="cashDrawerDetail.closeReason">Motivo del descuadre: {{ cashDrawerDetail.closeReason }}</span>
              <span>Fondo inicial: {{ money(cashDrawerDetail.openingCash, cashDrawerDetail.currency) }}</span>
              <span>Cobros en efectivo: {{ money(cashDrawerDetail.cashSales, cashDrawerDetail.currency) }}</span>
              <span>Reembolsos en efectivo: {{ money(cashDrawerDetail.cashRefunds, cashDrawerDetail.currency) }}</span>
              <span>Entradas: {{ money(cashDrawerDetail.cashIn, cashDrawerDetail.currency) }}</span>
              <span>Salidas: {{ money(cashDrawerDetail.cashOut, cashDrawerDetail.currency) }}</span>
              <span>Efectivo teórico: {{ money(cashDrawerDetail.expectedCash, cashDrawerDetail.currency) }}</span>
              <span>Efectivo contado: {{ cashDrawerDetail.countedCash === null ? "Sin conteo" : money(cashDrawerDetail.countedCash, cashDrawerDetail.currency) }}</span>
              <span>Ventas brutas: {{ money(cashDrawerDetail.grossSales, cashDrawerDetail.currency) }}</span>
              <span>Descuentos: {{ money(cashDrawerDetail.discounts, cashDrawerDetail.currency) }}</span>
              <span>Reembolsos: {{ money(cashDrawerDetail.refunds, cashDrawerDetail.currency) }}</span>
              <span>Ventas netas: {{ money(cashDrawerDetail.netSales, cashDrawerDetail.currency) }}</span>
            </div>
            <h4>Métodos de pago</h4>
            <div v-if="cashDrawerDetail.paymentTotals.length" class="back-office-receipt-detail-payments">
              <div v-for="(payment, index) in cashDrawerDetail.paymentTotals" :key="`payment-${payment.method}-${index}`">
                <span>{{ payment.method }}</span><strong>{{ money(payment.amount, cashDrawerDetail.currency) }}</strong>
              </div>
            </div>
            <p v-else class="back-office-data-empty">No hay pagos registrados en este turno.</p>
            <h4>Métodos de reembolso</h4>
            <div v-if="cashDrawerDetail.refundPaymentTotals.length" class="back-office-receipt-detail-payments">
              <div v-for="(payment, index) in cashDrawerDetail.refundPaymentTotals" :key="`refund-${payment.method}-${index}`">
                <span>{{ payment.method }}</span><strong>{{ money(payment.amount, cashDrawerDetail.currency) }}</strong>
              </div>
            </div>
            <p v-else class="back-office-data-empty">No hay reembolsos registrados en este turno.</p>
            <h4>Entradas y salidas de efectivo</h4>
            <div v-if="cashDrawerDetail.movements.length" class="back-office-receipt-detail-payments">
              <div v-for="movement in cashDrawerDetail.movements" :key="movement.id">
                <span>{{ movement.type === "cash_in" ? "Entrada" : "Salida" }} · {{ movement.reason || "Sin motivo" }} · {{ formatDate(movement.createdAt) }}</span>
                <strong>{{ money(movement.amount, cashDrawerDetail.currency) }}</strong>
              </div>
            </div>
            <p v-else class="back-office-data-empty">No hay movimientos de efectivo registrados.</p>
          </template>
        </section>
      </div>
    </section>

    <section v-else-if="isReportPage" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>{{ reportTitle() }}</h3><span>{{ filteredSales.length }} tickets en el rango seleccionado</span></div>
        <button type="button" class="back-office-export" :disabled="filteredReportRows.length === 0" @click="downloadReport">Exportar CSV</button>
      </div>
      <div class="back-office-report-table-wrap">
        <table class="back-office-report-table">
          <thead><tr><th>Concepto</th><th>Moneda</th><th>Cantidad</th><th>Tickets / líneas</th><th>Importe</th></tr></thead>
          <tbody>
            <tr v-for="(row, index) in filteredReportRows" :key="`${row.currency}-${row.label}-${index}`">
              <td>{{ row.label }}</td><td>{{ row.currency }}</td><td>{{ row.quantity }}</td><td>{{ row.transactions }}</td><td>{{ money(row.amount, row.currency) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="filteredReportRows.length === 0" class="back-office-data-empty">No hay datos para los filtros seleccionados.</p>
      <p class="back-office-data-note">Se usan hasta 500 tickets locales de la sucursal activa. Las cantidades de líneas reflejan devoluciones; impuestos, descuentos y pagos conservan los importes almacenados y no prorratean reembolsos parciales.</p>
      <p v-if="pageId === 'sales-by-category'" class="back-office-data-note">La categoría se toma del catálogo actual; no se guarda una categoría histórica por línea de venta.</p>
    </section>

    <section v-else-if="pageId === 'item-list'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Catálogo de artículos</h3><span>{{ itemListProducts.length.toLocaleString("es-MX") }} artículos · página {{ itemListPage }} de {{ itemListPageCount }}</span></div>
        <div class="back-office-actions">
          <button type="button" class="back-office-action-secondary" :disabled="itemListSelectedProducts.length === 0" @click="printItemListLabels">Imprimir etiquetas ({{ itemListSelectedProducts.length }})</button>
          <button v-if="itemListSelectedProducts.length" type="button" class="back-office-action-secondary" @click="itemListSelectedProductIds = []">Limpiar selección</button>
          <button type="button" class="back-office-export" :disabled="itemListProducts.length === 0" @click="downloadItemListCsv">Exportar CSV</button>
          <span v-if="itemListSelectedProducts.length" class="back-office-data-note" aria-live="polite">{{ itemListSelectedProducts.length }} seleccionados</span>
          <button v-if="can('manage_catalog')" type="button" class="back-office-action-secondary" @click="emit('manageCategories')">Administrar categorías</button>
          <button v-if="can('manage_catalog')" type="button" class="back-office-action-secondary" @click="emit('manageModifiers')">Administrar modificadores</button>
          <button v-if="can('manage_catalog')" type="button" class="back-office-action-primary" @click="emit('createProduct')">Agregar artículo</button>
        </div>
      </div>
      <div class="back-office-item-list-filters">
        <label>
          <span>Categoría</span>
          <BackOfficeSearchSelect v-model="itemListCategoryFilter">
            <option :value="null">Todas las categorías</option>
            <option value="">Sin categoría</option>
            <option v-for="category in categories" :key="category" :value="category">{{ category }}</option>
          </BackOfficeSearchSelect>
        </label>
        <label>
          <span>Alerta de inventario</span>
          <BackOfficeSearchSelect v-model="itemListStockFilter">
            <option value="all">Todos los artículos</option>
            <option value="low">Existencia menor a {{ itemListLowStockThreshold }}</option>
            <option value="out">Sin existencias</option>
          </BackOfficeSearchSelect>
        </label>
        <span class="back-office-data-note">Sucursal activa: {{ stores.find(store => store.id === currentStoreId)?.name || "Sin sucursal" }}</span>
      </div>
      <div class="back-office-report-table-wrap">
        <table class="back-office-report-table">
          <thead>
            <tr>
              <th><input type="checkbox" aria-label="Seleccionar todos los artículos filtrados" :checked="itemListAllFilteredSelected" :indeterminate="itemListSomeFilteredSelected" :disabled="itemListProducts.length === 0" @change="toggleAllFilteredItemListProducts(($event.target as HTMLInputElement).checked)"></th>
              <th :aria-sort="itemListSortBy === 'name' ? (itemListSortOrder === 'asc' ? 'ascending' : 'descending') : 'none'"><button type="button" class="back-office-table-sort" @click="sortItemList('name')">Artículo{{ itemListSortBy === 'name' ? (itemListSortOrder === 'asc' ? ' ▲' : ' ▼') : '' }}</button></th>
              <th>SKU</th>
              <th :aria-sort="itemListSortBy === 'category' ? (itemListSortOrder === 'asc' ? 'ascending' : 'descending') : 'none'"><button type="button" class="back-office-table-sort" @click="sortItemList('category')">Categoría{{ itemListSortBy === 'category' ? (itemListSortOrder === 'asc' ? ' ▲' : ' ▼') : '' }}</button></th>
              <th :aria-sort="itemListSortBy === 'price' ? (itemListSortOrder === 'asc' ? 'ascending' : 'descending') : 'none'"><button type="button" class="back-office-table-sort" @click="sortItemList('price')">Precio{{ itemListSortBy === 'price' ? (itemListSortOrder === 'asc' ? ' ▲' : ' ▼') : '' }}</button></th>
              <th :aria-sort="itemListSortBy === 'cost' ? (itemListSortOrder === 'asc' ? 'ascending' : 'descending') : 'none'"><button type="button" class="back-office-table-sort" @click="sortItemList('cost')">Último costo{{ itemListSortBy === 'cost' ? (itemListSortOrder === 'asc' ? ' ▲' : ' ▼') : '' }}</button></th>
              <th :aria-sort="itemListSortBy === 'margin' ? (itemListSortOrder === 'asc' ? 'ascending' : 'descending') : 'none'"><button type="button" class="back-office-table-sort" @click="sortItemList('margin')">Margen{{ itemListSortBy === 'margin' ? (itemListSortOrder === 'asc' ? ' ▲' : ' ▼') : '' }}</button></th>
              <th :aria-sort="itemListSortBy === 'stock' ? (itemListSortOrder === 'asc' ? 'ascending' : 'descending') : 'none'"><button type="button" class="back-office-table-sort" @click="sortItemList('stock')">En stock{{ itemListSortBy === 'stock' ? (itemListSortOrder === 'asc' ? ' ▲' : ' ▼') : '' }}</button></th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody><tr v-for="product in itemListPageRows" :key="product.id">
            <td><input type="checkbox" :aria-label="`Seleccionar ${product.name}`" :checked="itemListSelectedProductIds.includes(product.id)" @change="toggleItemListProduct(product.id, ($event.target as HTMLInputElement).checked)"></td>
            <td>{{ product.name }}</td>
            <td>{{ product.sku || "—" }}</td>
            <td>{{ product.category || "Sin categoría" }}</td>
            <td>{{ product.variablePrice ? "Variable" : money(product.price, systemCurrency) }}</td>
            <td>{{ itemListCostLabel(product) }}</td>
            <td>{{ itemListMarginLabel(product) }}</td>
            <td>{{ product.trackStock ? formatQuantity(product.stock) : "—" }}</td>
            <td><button v-if="can('manage_catalog')" type="button" class="back-office-row-action" @click="emit('editProduct', product)">Editar</button></td>
          </tr></tbody>
        </table>
      </div>
      <p v-if="itemListProducts.length === 0" class="back-office-data-empty">No hay artículos que coincidan con los filtros seleccionados.</p>
      <p v-if="inventoryValuationError" class="back-office-data-error" role="alert">{{ inventoryValuationError }}</p>
      <p v-else class="back-office-data-note">El costo mostrado corresponde a la última recepción conocida de la sucursal y puede usar otra moneda; el margen solo se calcula cuando coincide con la moneda del artículo. La alerta de existencia baja usa el umbral local de {{ itemListLowStockThreshold }} unidades. Los artículos sin control de stock muestran “—”.</p>
      <p v-if="itemListPageError" class="back-office-data-error" role="alert">{{ itemListPageError }}</p>
      <div class="back-office-production-pagination">
        <label><span>Filas por página</span><BackOfficeSearchSelect v-model.number="itemListPageSize"><option :value="10">10</option><option :value="25">25</option><option :value="50">50</option><option :value="100">100</option></BackOfficeSearchSelect></label>
        <span>Mostrando {{ itemListProducts.length === 0 ? 0 : (itemListPage - 1) * itemListPageSize + 1 }}–{{ Math.min(itemListPage * itemListPageSize, itemListProducts.length) }} de {{ itemListProducts.length }}</span>
        <button type="button" :disabled="itemListPage <= 1" @click="itemListPage -= 1">Anterior</button>
        <label><span>Página</span><input v-model="itemListPageDraft" type="number" min="1" :max="itemListPageCount" @keydown.enter="goToItemListPage"></label>
        <button type="button" @click="goToItemListPage">Ir</button>
        <button type="button" :disabled="itemListPage >= itemListPageCount" @click="itemListPage += 1">Siguiente</button>
      </div>
      <div v-if="itemListPrintMode" class="back-office-item-list-labels" aria-hidden="true">
        <article v-for="product in itemListSelectedProducts" :key="product.id">
          <strong>{{ product.name }}</strong>
          <span v-if="product.sku">SKU: {{ product.sku }}</span>
          <b>{{ product.variablePrice ? "Precio variable" : money(product.price, systemCurrency) }}</b>
        </article>
      </div>
    </section>

    <section v-else-if="pageId === 'categories'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Categorías del catálogo</h3><span>{{ sortedCategoryCounts.length }} categorías · página {{ categoryListPage }} de {{ categoryListPageCount }}</span></div>
        <button v-if="can('manage_catalog')" type="button" class="back-office-action-secondary" @click="emit('manageCategories')">Administrar categorías</button>
      </div>
      <p v-if="categoryColorsError" class="back-office-data-error" role="alert">{{ categoryColorsError }}</p>
      <div class="back-office-item-list-filters">
        <label><span>Buscar categoría</span><input v-model="categoryListSearch" type="search" placeholder="Nombre de categoría"></label>
        <label><span>Ordenar por</span><BackOfficeSearchSelect v-model="categoryListSortBy"><option value="name">Nombre</option><option value="count">Cantidad de artículos</option></BackOfficeSearchSelect></label>
        <button type="button" class="back-office-action-secondary" :aria-label="categoryListSortOrder === 'asc' ? 'Cambiar a orden descendente' : 'Cambiar a orden ascendente'" @click="categoryListSortOrder = categoryListSortOrder === 'asc' ? 'desc' : 'asc'">{{ categoryListSortOrder === "asc" ? "Ascendente" : "Descendente" }}</button>
      </div>
      <div v-for="category in categoryListPageRows" :key="category.name" class="back-office-data-row back-office-category-row">
        <span class="back-office-category-color" :style="{ backgroundColor: categoryColorByName.get(category.name) || '#9e9e9e' }" aria-hidden="true"></span>
        <b>{{ category.name }}</b><span>{{ category.count }} {{ category.count === 1 ? "artículo" : "artículos" }}</span>
      </div>
      <p v-if="sortedCategoryCounts.length === 0" class="back-office-data-empty">{{ categoryCounts.length === 0 ? "No hay categorías registradas." : "No hay categorías que coincidan con la búsqueda." }}</p>
      <div class="back-office-production-pagination">
        <label><span>Filas por página</span><BackOfficeSearchSelect v-model.number="categoryListPageSize"><option :value="10">10</option><option :value="25">25</option><option :value="50">50</option></BackOfficeSearchSelect></label>
        <span>Mostrando {{ sortedCategoryCounts.length === 0 ? 0 : (categoryListPage - 1) * categoryListPageSize + 1 }}–{{ Math.min(categoryListPage * categoryListPageSize, sortedCategoryCounts.length) }} de {{ sortedCategoryCounts.length }}</span>
        <button type="button" :disabled="categoryListPage <= 1" @click="categoryListPage -= 1">Anterior</button>
        <span>Página {{ categoryListPage }} de {{ categoryListPageCount }}</span>
        <button type="button" :disabled="categoryListPage >= categoryListPageCount" @click="categoryListPage += 1">Siguiente</button>
      </div>
    </section>

    <section v-else-if="pageId === 'modifiers'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Grupos de modificadores</h3><span>{{ filteredModifierGroups.length }} de {{ modifiers.length }} grupos</span></div>
        <button v-if="can('manage_catalog')" type="button" class="back-office-action-secondary" @click="emit('manageModifiers')">Administrar modificadores</button>
      </div>
      <div v-for="group in filteredModifierGroups" :key="group.id" class="back-office-data-row back-office-modifier-row">
        <div><b>{{ group.name }}</b><small>{{ group.required ? "Selección obligatoria" : "Selección opcional" }}</small></div>
        <span>{{ group.options.map((option) => `${option.name}${option.priceAdjustment ? ` (${money(option.priceAdjustment, systemCurrency)})` : ""}`).join(" · ") }}</span>
      </div>
      <p v-if="filteredModifierGroups.length === 0" class="back-office-data-empty">{{ modifiers.length === 0 ? "No hay grupos de modificadores configurados." : "No hay grupos que coincidan con la búsqueda." }}</p>
    </section>

    <section v-else-if="pageId === 'item-discounts'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Descuentos</h3><span>{{ filteredDiscounts.length }} de {{ discounts.length }} configurados</span></div>
        <button v-if="can('manage_discounts')" type="button" class="back-office-action-primary" @click="emit('createDiscount')">Crear descuento</button>
      </div>
      <p v-if="discountsError" class="back-office-data-error" role="alert">{{ discountsError }}</p>
      <p v-if="!can('manage_discounts')" class="back-office-data-empty">Tu rol no tiene permiso para administrar descuentos.</p>
      <template v-else>
        <div v-if="filteredActiveDiscounts.length > 0" class="back-office-actions">
          <label>
            <input
              type="checkbox"
              aria-label="Seleccionar descuentos activos visibles"
              :disabled="!allFilteredDiscountsSelected && !canSelectAllFilteredDiscounts"
              :checked="allFilteredDiscountsSelected"
              :indeterminate="someFilteredDiscountsSelected"
              @change="toggleFilteredDiscountSelection(($event.target as HTMLInputElement).checked)"
            >
            Seleccionar descuentos activos visibles
          </label>
          <span v-if="selectedActiveDiscounts.length" class="back-office-data-note" aria-live="polite">
            {{ selectedActiveDiscounts.length }} seleccionados
          </span>
          <span class="back-office-data-note">Máximo 100 descuentos por lote.</span>
          <button
            v-if="selectedActiveDiscounts.length"
            type="button"
            class="back-office-row-action danger"
            @click="archiveSelectedDiscounts"
          >
            Retirar seleccionados
          </button>
          <button
            v-if="selectedActiveDiscounts.length"
            type="button"
            class="back-office-row-action"
            @click="discountSelectedIds = []"
          >
            Limpiar selección
          </button>
        </div>
        <div v-for="discount in filteredDiscounts" :key="discount.id" class="back-office-record">
          <input
            v-if="discount.active === 1"
            type="checkbox"
            :aria-label="`Seleccionar descuento ${discount.name}`"
            :disabled="!discountSelectedIds.includes(discount.id) && selectedActiveDiscounts.length >= 100"
            :checked="discountSelectedIds.includes(discount.id)"
            @change="toggleDiscountSelection(discount.id, ($event.target as HTMLInputElement).checked)"
          >
          <div>
            <b>{{ discount.name }}</b>
            <small>
              {{ discount.value === null ? "Valor durante la venta" : discount.discountType === "percentage" ? `${discount.value}%` : money(discount.value, systemCurrency) }}
              · {{ discount.restricted ? "Requiere PIN" : "Sin restricción de PIN" }}
            </small>
          </div>
          <span>{{ discount.storeIds.length ? discount.storeIds.map((id) => stores.find((store) => store.id === id)?.name || `Tienda ${id}`).join(", ") : "Todas las tiendas" }}</span>
          <strong>{{ discount.active ? "Activo" : "Inactivo" }}</strong>
          <div class="back-office-actions">
            <button type="button" class="back-office-row-action" @click="emit('editDiscount', discount)">Editar</button>
            <button type="button" class="back-office-row-action" @click="emit('toggleDiscountStatus', discount)">{{ discount.active ? "Desactivar" : "Activar" }}</button>
          </div>
        </div>
        <p v-if="filteredDiscounts.length === 0" class="back-office-data-empty">No hay descuentos que coincidan con la búsqueda.</p>
        <p class="back-office-data-note">Los descuentos configurados se pueden aplicar a ventas en las tiendas asignadas. Si se restringe el acceso, el empleado debe ingresar su PIN.</p>
      </template>
    </section>

    <section v-else-if="pageId === 'purchase-orders'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Órdenes de compra</h3><span>{{ filteredPurchaseOrders.length }} de {{ purchaseOrders.length }} órdenes</span></div>
        <button v-if="can('manage_inventory')" type="button" class="back-office-action-primary" @click="emit('createPurchaseOrder')">Nueva orden</button>
      </div>
      <div v-for="order in displayedPurchaseOrders" :key="order.id" class="back-office-record">
        <div><b>Orden n.º {{ order.id }} · {{ order.supplier_name }}</b><small>{{ formatDate(order.created_at) }} · {{ order.reference || "Sin referencia" }}</small><small>{{ order.lines.map((line) => `${formatQuantity(line.ordered_quantity)} ${line.unit_code} × ${line.product_name} (${formatQuantity(line.received_quantity)} recibidas)`).join(" · ") }}</small></div>
        <span>{{ statusLabel(order.status) }}</span>
        <strong>{{ money(order.lines.reduce((sum, line) => sum + line.ordered_quantity * line.expected_unit_cost, 0), order.currency) }}</strong>
        <div v-if="can('manage_inventory')" class="back-office-actions">
          <button v-if="order.status === 'draft'" type="button" class="back-office-row-action" @click="emit('sendPurchaseOrder', order)">Enviar</button>
          <button v-if="order.status === 'sent' || order.status === 'partially_received'" type="button" class="back-office-row-action" @click="emit('receivePurchaseOrder', order)">Recibir restante</button>
          <button v-if="order.status !== 'received' && order.status !== 'closed' && order.status !== 'cancelled'" type="button" class="back-office-row-action danger" @click="emit('cancelPurchaseOrder', order)">Cancelar</button>
        </div>
      </div>
      <p v-if="filteredPurchaseOrders.length === 0" class="back-office-data-empty">No hay órdenes que coincidan con la búsqueda.</p>
      <div v-if="filteredPurchaseOrders.length > purchaseOrderPageSize" class="back-office-summary-pagination">
        <button type="button" :disabled="purchaseOrderPage <= 1" @click="purchaseOrderPage -= 1">Anterior</button>
        <span>Página {{ purchaseOrderPage }} de {{ purchaseOrderPageCount }}</span>
        <button type="button" :disabled="purchaseOrderPage >= purchaseOrderPageCount" @click="purchaseOrderPage += 1">Siguiente</button>
      </div>
    </section>

    <section v-else-if="pageId === 'transfer-orders'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Órdenes de transferencia</h3><span>{{ filteredTransfers.length }} de {{ transfers.length }} traspasos</span></div>
        <button v-if="can('manage_inventory') && stores.length > 1" type="button" class="back-office-action-primary" @click="emit('createTransfer')">Nuevo traspaso</button>
      </div>
      <div class="back-office-filters back-office-transfer-filters">
        <label><span>Estado</span><BackOfficeSearchSelect v-model="transferStatusFilter"><option value="all">Todos</option><option value="draft">Borrador</option><option value="dispatched">Enviada</option><option value="partially_received">Recibida parcialmente</option><option value="received">Recibida</option><option value="cancelled">Cancelada</option></BackOfficeSearchSelect></label>
        <label><span>Sucursal de origen</span><BackOfficeSearchSelect v-model.number="transferSourceFilter"><option :value="null">Todas</option><option v-for="store in stores" :key="store.id" :value="store.id">{{ store.name }}</option></BackOfficeSearchSelect></label>
        <label><span>Sucursal de destino</span><BackOfficeSearchSelect v-model.number="transferDestinationFilter"><option :value="null">Todas</option><option v-for="store in stores" :key="store.id" :value="store.id">{{ store.name }}</option></BackOfficeSearchSelect></label>
        <label><span>Ordenar por</span><BackOfficeSearchSelect v-model="transferSortBy" @change="transferSortOrder = transferSortBy === 'date' ? 'desc' : 'asc'"><option value="date">Fecha</option><option value="number">Número</option><option value="quantity">Artículos</option></BackOfficeSearchSelect></label>
        <button type="button" class="back-office-action-secondary" :aria-label="transferSortOrder === 'asc' ? 'Orden ascendente' : 'Orden descendente'" @click="transferSortOrder = transferSortOrder === 'asc' ? 'desc' : 'asc'">{{ transferSortOrder === "asc" ? "Ascendente" : "Descendente" }}</button>
      </div>
      <div class="back-office-transfer-table-wrap">
        <table class="back-office-transfer-table">
          <thead><tr><th>Orden</th><th>Fecha</th><th>Recibido</th><th>Sucursal de origen</th><th>Sucursal de destino</th><th>Estado</th><th>Cantidad</th><th>Acciones</th></tr></thead>
          <tbody>
            <tr v-for="transfer in displayedTransfers" :key="transfer.id">
              <td><button type="button" class="back-office-transfer-detail-link" @click="openTransferDetail(transfer)">TR{{ transfer.id }}</button><small>{{ transfer.lines.length }} artículos</small></td>
              <td>{{ formatTransferDate(transfer.transfer_date || transfer.created_at) }}</td>
              <td>{{ transfer.last_received_at ? formatDate(transfer.last_received_at) : "—" }}</td>
              <td>{{ transfer.source_store_name }}</td>
              <td>{{ transfer.destination_store_name }}</td>
              <td><span class="back-office-status" :class="`status-${transfer.status}`">{{ statusLabel(transfer.status) }}</span></td>
              <td><small>Solicitado: {{ transferQuantitySummary(transfer, "requested") }}</small><small>Recibido: {{ transferQuantitySummary(transfer, "received") }}</small></td>
              <td>
                <div class="back-office-actions">
                  <button type="button" class="back-office-row-action" @click="openTransferDetail(transfer)">Detalle</button>
                  <button v-if="can('manage_inventory') && transfer.status === 'draft' && transfer.source_store_id === currentStoreId" type="button" class="back-office-row-action" @click="emit('dispatchTransfer', transfer)">Enviar</button>
                  <button v-if="can('manage_inventory') && (transfer.status === 'dispatched' || transfer.status === 'partially_received') && transfer.destination_store_id === currentStoreId" type="button" class="back-office-row-action" @click="openTransferDetail(transfer)">Recibir</button>
                  <button v-if="can('manage_inventory') && transfer.status === 'draft' && transfer.source_store_id === currentStoreId" type="button" class="back-office-row-action danger" @click="emit('cancelTransfer', transfer)">Cancelar</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="filteredTransfers.length === 0" class="back-office-data-empty">No hay traspasos que coincidan con los filtros y la búsqueda.</p>
      <div v-if="filteredTransfers.length" class="back-office-summary-pagination back-office-transfer-pagination">
        <label>Filas por página
          <BackOfficeSearchSelect v-model.number="transferPageSize" @change="transferPage = 1; transferPageDraft = '1'">
            <option :value="10">10</option><option :value="25">25</option><option :value="50">50</option>
          </BackOfficeSearchSelect>
        </label>
        <button type="button" :disabled="transferPage <= 1" @click="transferPage -= 1; transferPageDraft = String(transferPage)">Anterior</button>
        <label>Página <input v-model="transferPageDraft" type="number" min="1" :max="transferPageCount" @keydown.enter.prevent="applyTransferPage"> de {{ transferPageCount }}</label>
        <button type="button" @click="applyTransferPage">Ir</button>
        <button type="button" :disabled="transferPage >= transferPageCount" @click="transferPage += 1; transferPageDraft = String(transferPage)">Siguiente</button>
        <span v-if="transferPageError" class="back-office-transfer-error" role="alert">{{ transferPageError }}</span>
      </div>
      <div v-if="selectedTransfer" class="back-office-transfer-detail-backdrop" @click.self="selectedTransferId = null">
        <section class="back-office-transfer-detail" role="dialog" aria-modal="true" :aria-label="`Detalle del traspaso ${selectedTransfer.id}`">
          <header>
            <div><p>Órdenes de transferencia</p><h3>Traspaso TR{{ selectedTransfer.id }}</h3></div>
            <button type="button" aria-label="Cerrar detalle" @click="selectedTransferId = null">×</button>
          </header>
          <div class="back-office-transfer-detail-meta">
            <div><span>Estado</span><b><span class="back-office-status" :class="`status-${selectedTransfer.status}`">{{ statusLabel(selectedTransfer.status) }}</span></b></div>
            <div><span>Fecha de orden</span><b>{{ formatTransferDate(selectedTransfer.transfer_date || selectedTransfer.created_at) }}</b></div>
            <div><span>Creado por</span><b>{{ selectedTransfer.created_by || "—" }}</b></div>
            <div><span>Sucursal de origen</span><b>{{ selectedTransfer.source_store_name }}</b></div>
            <div><span>Sucursal de destino</span><b>{{ selectedTransfer.destination_store_name }}</b></div>
            <div><span>Referencia</span><b>{{ selectedTransfer.reference || "—" }}</b></div>
            <div><span>Enviado</span><b>{{ selectedTransfer.dispatched_at ? formatDate(selectedTransfer.dispatched_at) : "—" }}</b></div>
            <div><span>Última recepción</span><b>{{ selectedTransfer.last_received_at ? formatDate(selectedTransfer.last_received_at) : "—" }}</b></div>
            <div class="back-office-transfer-detail-notes"><span>Notas</span><b>{{ selectedTransfer.notes || "Sin notas" }}</b></div>
          </div>
          <h4>Artículos</h4>
          <div class="back-office-transfer-detail-table-wrap">
            <table class="back-office-transfer-table">
              <thead><tr><th>Artículo</th><th>SKU</th><th>Solicitado</th><th>Enviado</th><th>Recibido</th><th>Pendiente</th><th v-if="can('manage_inventory') && selectedTransfer.destination_store_id === currentStoreId && ['dispatched','partially_received'].includes(selectedTransfer.status)">Recibir ahora</th></tr></thead>
              <tbody>
                <tr v-for="line in selectedTransfer.lines" :key="line.id">
                  <td>{{ line.product_name }}</td><td>{{ line.sku || "—" }}</td>
                  <td>{{ formatQuantity(line.requested_quantity) }} {{ measurementUnitLabel(line.unit_code) }}</td>
                  <td>{{ formatQuantity(line.dispatched_quantity) }}</td><td>{{ formatQuantity(line.received_quantity) }}</td>
                  <td>{{ formatQuantity(Math.max(0, line.dispatched_quantity - line.received_quantity)) }}</td>
                  <td v-if="can('manage_inventory') && selectedTransfer.destination_store_id === currentStoreId && ['dispatched','partially_received'].includes(selectedTransfer.status)">
                    <input v-model.number="transferReceiveQuantities[line.id]" type="number" min="0" :max="line.dispatched_quantity - line.received_quantity" :step="quantityStep(line.unit_code)" :aria-label="`Cantidad a recibir de ${line.product_name}`">
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="transferReceiptError" class="back-office-transfer-error" role="alert">{{ transferReceiptError }}</p>
          <footer class="back-office-actions">
            <button type="button" class="back-office-action-secondary" @click="selectedTransferId = null">Cerrar</button>
            <button v-if="can('manage_inventory') && selectedTransfer.status === 'draft' && selectedTransfer.source_store_id === currentStoreId" type="button" class="back-office-action-secondary" @click="emit('cancelTransfer', selectedTransfer)">Cancelar borrador</button>
            <button v-if="can('manage_inventory') && selectedTransfer.status === 'draft' && selectedTransfer.source_store_id === currentStoreId" type="button" class="back-office-action-primary" @click="emit('dispatchTransfer', selectedTransfer)">Enviar traspaso</button>
            <button v-if="can('manage_inventory') && (selectedTransfer.status === 'dispatched' || selectedTransfer.status === 'partially_received') && selectedTransfer.destination_store_id === currentStoreId" type="button" class="back-office-action-primary" @click="submitTransferReceipt">Registrar recepción</button>
          </footer>
        </section>
      </div>
    </section>

    <section v-else-if="pageId === 'stock-adjustments' || pageId === 'inventory-history'" class="back-office-data-section">
      <section class="back-office-data-card">
        <div class="back-office-data-card-heading">
          <div><h3>{{ pageId === "stock-adjustments" ? "Ajustes de stock" : "Movimientos de inventario" }}</h3><span>{{ pageId === "stock-adjustments" ? `${filteredStockAdjustments.length} ajustes` : `${inventoryHistoryTotal} movimientos` }}</span></div>
          <div v-if="pageId === 'stock-adjustments'" class="back-office-actions">
            <BackOfficeSearchSelect v-model="stockAdjustmentReasonFilter" aria-label="Filtrar ajustes por motivo">
              <option value="all">Todos los motivos</option>
              <option value="receive_items">Recibir artículos</option>
              <option value="inventory_count">Recuento de inventario</option>
              <option value="loss">Pérdida</option>
              <option value="damaged">Dañado</option>
            </BackOfficeSearchSelect>
            <button v-if="can('manage_inventory')" type="button" class="back-office-action-primary" @click="emit('adjustStock')">Nuevo ajuste</button>
          </div>
          <button v-if="pageId === 'inventory-history' && can('manage_inventory')" type="button" class="back-office-action-primary" @click="emit('receiveInventory')">Registrar entrada</button>
        </div>
        <p v-if="pageId === 'stock-adjustments' && inventoryAdjustmentsError" class="back-office-data-error" role="alert">{{ inventoryAdjustmentsError }}</p>
        <p v-else-if="pageId === 'stock-adjustments' && inventoryMovementsError" class="back-office-data-error" role="alert">{{ inventoryMovementsError }}</p>
        <template v-if="pageId === 'stock-adjustments'">
          <div v-for="adjustment in displayedStockAdjustments" :key="adjustment.id" class="back-office-record">
            <div><b>Ajuste AJ{{ adjustment.id }} · {{ stockAdjustmentReasonLabel(adjustment.reason) }}</b><small>{{ adjustment.store_name }} · {{ adjustment.lines.length }} artículos · {{ adjustment.user_name || "Sistema" }}</small></div>
            <span>{{ adjustment.notes || "Sin anotaciones" }}</span>
            <time>{{ formatDate(adjustment.created_at) }}</time>
            <button type="button" class="back-office-row-action" @click="selectedStockAdjustmentId = adjustment.id">Ver detalle</button>
          </div>
          <p v-if="!inventoryAdjustmentsError && filteredStockAdjustments.length === 0" class="back-office-data-empty">No hay ajustes de stock para mostrar.</p>
          <div v-if="filteredStockAdjustments.length > stockAdjustmentPageSize" class="back-office-summary-pagination">
            <button type="button" :disabled="stockAdjustmentPage <= 1" @click="stockAdjustmentPage -= 1">Anterior</button>
            <span>Página {{ stockAdjustmentPage }} de {{ stockAdjustmentPageCount }}</span>
            <button type="button" :disabled="stockAdjustmentPage >= stockAdjustmentPageCount" @click="stockAdjustmentPage += 1">Siguiente</button>
          </div>
          <details v-if="displayedMovements.length" class="back-office-legacy-movements">
            <summary>Ajustes históricos individuales · {{ displayedMovements.length }} movimientos</summary>
            <div v-for="movement in displayedMovements" :key="movement.id" class="back-office-record">
              <div><b>{{ movement.product_name }}</b><small>{{ movement.reason || movement.movement_type }} · {{ movement.user_name || "Sistema" }}</small></div>
              <span>{{ movement.movement_type }}</span><strong>{{ movement.quantity > 0 ? "+" : "" }}{{ formatQuantity(movement.quantity) }} {{ measurementUnitLabel(movement.unit_code) }}</strong>
              <time>{{ formatDate(movement.created_at) }}</time>
            </div>
          </details>
        </template>
        <template v-else>
          <div class="back-office-filters">
            <label><span>Desde</span><input v-model="inventoryHistoryDateFrom" type="date" :max="inventoryHistoryDateTo"></label>
            <label><span>Hasta</span><input v-model="inventoryHistoryDateTo" type="date" :min="inventoryHistoryDateFrom" :max="reportToday"></label>
            <label v-if="isAdmin"><span>Sucursal</span>
              <BackOfficeSearchSelect v-model="inventoryHistoryStoreSelection">
                <option value="all">Todas las sucursales</option>
                <option v-for="store in stores" :key="store.id" :value="String(store.id)">{{ store.name }}</option>
              </BackOfficeSearchSelect>
            </label>
            <label v-if="isAdmin"><span>Colaborador</span>
              <BackOfficeSearchSelect v-model="inventoryHistoryEmployeeSelection">
                <option value="all">Todos los colaboradores</option>
                <option value="unassigned">Sin colaborador</option>
                <option v-for="employee in employees" :key="employee.id" :value="String(employee.id)">
                  {{ employee.name }}{{ employee.active ? "" : " (inactivo)" }}
                </option>
              </BackOfficeSearchSelect>
            </label>
            <label><span>Tipo de movimiento</span>
              <BackOfficeSearchSelect v-model="inventoryHistoryReason">
                <option value="all">Todos los motivos</option>
                <option v-for="type in inventoryHistoryTypes" :key="type" :value="type">{{ inventoryMovementLabel(type) }}</option>
              </BackOfficeSearchSelect>
            </label>
            <label><span>Filas por página</span>
              <BackOfficeSearchSelect v-model.number="inventoryHistoryPageSize">
                <option :value="10">10</option><option :value="25">25</option><option :value="50">50</option><option :value="100">100</option>
              </BackOfficeSearchSelect>
            </label>
            <button type="button" class="back-office-action-secondary" :disabled="inventoryHistoryLoading || inventoryReceiptHistoryLoading" @click="scheduleInventoryHistoryReload">Actualizar</button>
            <button type="button" class="back-office-export" :disabled="inventoryHistoryTotal === 0 || inventoryHistoryExporting !== null" @click="exportInventoryHistory('movements')">
              {{ inventoryHistoryExporting === "movements" ? "Exportando…" : "Exportar movimientos CSV" }}
            </button>
          </div>
          <p v-if="inventoryHistoryError" class="back-office-data-error" role="alert">{{ inventoryHistoryError }}</p>
          <p v-if="inventoryHistoryLoading" class="back-office-data-note" role="status">Cargando movimientos…</p>
          <div v-for="movement in inventoryHistoryRows" :key="movement.id" class="back-office-record">
            <div>
              <b>{{ movement.product_name }}{{ movement.variant_name ? ` · ${movement.variant_name}` : "" }}</b>
              <small>{{ [movement.sku ? `SKU ${movement.sku}` : "", movement.reason || inventoryMovementLabel(movement.movement_type), movement.user_name || "Sistema"].filter(Boolean).join(" · ") }}</small>
            </div>
            <span>{{ movement.store_name }} · {{ inventoryMovementLabel(movement.movement_type) }}</span>
            <strong>{{ movement.quantity > 0 ? "+" : "" }}{{ formatQuantity(movement.quantity) }} {{ movement.unit_code ? measurementUnitLabel(movement.unit_code) : "unidad histórica no registrada" }}</strong>
            <span>Stock final: {{ movement.stock_after === null ? "no registrado" : `${formatQuantity(movement.stock_after)} ${movement.unit_code ? measurementUnitLabel(movement.unit_code) : ""}` }}</span>
            <time>{{ formatDate(movement.created_at) }}</time>
          </div>
          <p v-if="!inventoryHistoryLoading && !inventoryHistoryError && inventoryHistoryRows.length === 0" class="back-office-data-empty">No hay movimientos de inventario para los filtros seleccionados.</p>
          <div v-if="inventoryHistoryTotal > 0" class="back-office-summary-pagination">
            <span>Mostrando {{ (inventoryHistoryPage - 1) * inventoryHistoryPageSize + 1 }}–{{ Math.min(inventoryHistoryPage * inventoryHistoryPageSize, inventoryHistoryTotal) }} de {{ inventoryHistoryTotal }}</span>
            <button type="button" :disabled="inventoryHistoryPage <= 1 || inventoryHistoryLoading" @click="inventoryHistoryPage -= 1">Anterior</button>
            <span>Página {{ inventoryHistoryPage }} de {{ inventoryHistoryPageCount }}</span>
            <button type="button" :disabled="inventoryHistoryPage >= inventoryHistoryPageCount || inventoryHistoryLoading" @click="inventoryHistoryPage += 1">Siguiente</button>
          </div>
        </template>
      </section>
      <div v-if="selectedStockAdjustment" class="back-office-transfer-detail-backdrop" @click.self="selectedStockAdjustmentId = null">
        <section class="back-office-transfer-detail" role="dialog" aria-modal="true" :aria-label="`Detalle del ajuste AJ${selectedStockAdjustment.id}`">
          <header>
            <div><p>Ajustes de stock</p><h3>Ajuste AJ{{ selectedStockAdjustment.id }}</h3></div>
            <button type="button" aria-label="Cerrar detalle" @click="selectedStockAdjustmentId = null">×</button>
          </header>
          <div class="back-office-transfer-detail-meta">
            <div><span>Motivo</span><b>{{ stockAdjustmentReasonLabel(selectedStockAdjustment.reason) }}</b></div>
            <div><span>Fecha</span><b>{{ formatDate(selectedStockAdjustment.created_at) }}</b></div>
            <div><span>Tienda</span><b>{{ selectedStockAdjustment.store_name }}</b></div>
            <div><span>Ajustado por</span><b>{{ selectedStockAdjustment.user_name || "Sistema" }}</b></div>
            <div class="back-office-transfer-detail-notes"><span>Anotaciones</span><b>{{ selectedStockAdjustment.notes || "Sin anotaciones" }}</b></div>
          </div>
          <h4>Artículos</h4>
          <div class="back-office-transfer-detail-table-wrap">
            <table class="back-office-transfer-table">
              <thead><tr><th>Artículo</th><th>SKU</th><th>Existencia anterior</th><th>Cambio</th><th>Existencia final</th></tr></thead>
              <tbody>
                <tr v-for="line in selectedStockAdjustment.lines" :key="line.id">
                  <td>{{ line.product_name }}</td><td>{{ line.sku || "—" }}</td>
                  <td>{{ formatQuantity(line.stock_before) }} {{ measurementUnitLabel(line.unit_code) }}</td>
                  <td>{{ line.quantity > 0 ? "+" : "" }}{{ formatQuantity(line.quantity) }} {{ measurementUnitLabel(line.unit_code) }}</td>
                  <td>{{ formatQuantity(line.stock_after) }} {{ measurementUnitLabel(line.unit_code) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <footer class="back-office-actions">
            <button type="button" class="back-office-action-secondary" @click="selectedStockAdjustmentId = null">Cerrar</button>
          </footer>
        </section>
      </div>
      <section v-if="pageId === 'stock-adjustments' && can('manage_inventory')" class="back-office-data-card">
        <div class="back-office-data-card-heading"><h3>Existencias actuales</h3><span>{{ filteredProducts.length }} artículos</span></div>
        <div v-for="product in filteredProducts" :key="product.id" class="back-office-data-row">
          <b>{{ product.name }}</b><span>{{ formatQuantity(product.stock) }} {{ measurementUnitLabel(product.unitCode) }}</span>
          <div class="back-office-actions">
            <button type="button" class="back-office-row-action" @click="emit('adjustStock', product)">Ajustar</button>
            <button type="button" class="back-office-row-action" @click="emit('receiveInventory', product.id)">Recibir</button>
          </div>
        </div>
      </section>
      <section v-if="pageId === 'inventory-history' && can('manage_inventory')" class="back-office-data-card">
        <div class="back-office-data-card-heading">
          <div><h3>Entradas recibidas</h3><span>{{ inventoryReceiptHistoryTotal }} entradas</span></div>
          <button type="button" class="back-office-export" :disabled="inventoryReceiptHistoryTotal === 0 || inventoryHistoryExporting !== null" @click="exportInventoryHistory('receipts')">
            {{ inventoryHistoryExporting === "receipts" ? "Exportando…" : "Exportar entradas CSV" }}
          </button>
        </div>
        <p v-if="inventoryReceiptHistoryError" class="back-office-data-error" role="alert">{{ inventoryReceiptHistoryError }}</p>
        <p v-if="inventoryReceiptHistoryLoading" class="back-office-data-note" role="status">Cargando entradas recibidas…</p>
        <div v-for="receipt in inventoryReceiptHistoryRows" :key="receipt.id" class="back-office-record">
          <div>
            <b>{{ receipt.product_name }}</b>
            <small>{{ [receipt.sku ? `SKU ${receipt.sku}` : "", receipt.supplier, receipt.reference, receipt.received_by || "Sistema"].filter(Boolean).join(" · ") || "Sin referencia" }}</small>
          </div>
          <span>{{ receipt.store_name }} · {{ formatQuantity(receipt.quantity) }} {{ receipt.unit_code ? measurementUnitLabel(receipt.unit_code) : "unidad histórica no registrada" }}</span>
          <strong>{{ receipt.unit_cost === null ? "Costo no registrado" : money(receipt.unit_cost, receipt.currency) }}</strong>
          <span>Stock final: {{ receipt.stock_after === null ? "no registrado" : `${formatQuantity(receipt.stock_after)} ${receipt.unit_code ? measurementUnitLabel(receipt.unit_code) : ""}` }}</span>
          <time>{{ formatDate(receipt.created_at) }}</time>
        </div>
        <p v-if="!inventoryReceiptHistoryLoading && !inventoryReceiptHistoryError && inventoryReceiptHistoryRows.length === 0" class="back-office-data-empty">No hay entradas recibidas para los filtros seleccionados.</p>
        <div v-if="inventoryReceiptHistoryTotal > 0" class="back-office-summary-pagination">
          <span>Mostrando {{ (inventoryReceiptHistoryPage - 1) * inventoryHistoryPageSize + 1 }}–{{ Math.min(inventoryReceiptHistoryPage * inventoryHistoryPageSize, inventoryReceiptHistoryTotal) }} de {{ inventoryReceiptHistoryTotal }}</span>
          <button type="button" :disabled="inventoryReceiptHistoryPage <= 1 || inventoryReceiptHistoryLoading" @click="inventoryReceiptHistoryPage -= 1">Anterior</button>
          <span>Página {{ inventoryReceiptHistoryPage }} de {{ inventoryReceiptHistoryPageCount }}</span>
          <button type="button" :disabled="inventoryReceiptHistoryPage >= inventoryReceiptHistoryPageCount || inventoryReceiptHistoryLoading" @click="inventoryReceiptHistoryPage += 1">Siguiente</button>
        </div>
      </section>
    </section>

    <section v-else-if="pageId === 'inventory-counts'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Recuento físico de inventario</h3><span>{{ inventoryCount.current ? `Recuento #${inventoryCount.current.id} · ${inventoryCount.current.lines.length} líneas` : "Sin recuento abierto" }}</span></div>
        <div class="back-office-actions">
          <button type="button" class="back-office-action-secondary" :disabled="inventoryCount.loading || inventoryCount.actionLoading" @click="emit('refreshInventoryCount')">Actualizar</button>
          <button v-if="can('manage_inventory') && !inventoryCount.current" type="button" class="back-office-action-primary" :disabled="inventoryCount.actionLoading || inventoryCount.loading" @click="openInventoryCountCreate">
            Nuevo recuento
          </button>
        </div>
      </div>
      <p v-if="inventoryCount.error" class="back-office-data-error" role="alert">{{ inventoryCount.error }}</p>
      <p v-if="inventoryCount.loading" class="back-office-data-note">Cargando el recuento de la sucursal…</p>
      <template v-if="inventoryCount.current">
        <p class="back-office-data-note">
          Recuento {{ inventoryCount.current.countType === "partial" ? "parcial" : "completo" }} ·
          {{ inventoryCount.current.storeName }} · iniciado {{ formatDate(inventoryCount.current.startedAt) }}.
          Anota y guarda las cantidades físicas; al finalizar, las diferencias se aplicarán al inventario de esta sucursal.
        </p>
        <p v-if="inventoryCount.current.notes" class="back-office-data-note">Notas: {{ inventoryCount.current.notes }}</p>
        <p v-if="inventoryCountDraftError" class="back-office-data-error" role="alert">{{ inventoryCountDraftError }}</p>
        <div class="back-office-report-table-wrap">
          <table class="back-office-report-table">
            <thead><tr><th>Artículo</th><th>SKU</th><th>Existencia esperada</th><th>Conteo físico</th></tr></thead>
            <tbody>
              <tr v-for="line in inventoryCount.current.lines" :key="line.id">
                <td>{{ line.productName }}{{ line.variantName ? ` · ${line.variantName}` : "" }}</td>
                <td>{{ line.sku || "—" }}</td>
                <td>{{ formatQuantity(line.expectedQuantity) }} {{ line.unitCode }}</td>
                <td><input v-model="inventoryCountDrafts[line.id]" type="number" min="0" :step="quantityStep(line.unitCode)" :aria-label="`Conteo físico de ${line.productName}${line.variantName ? ` ${line.variantName}` : ''}`" :disabled="!can('manage_inventory') || inventoryCount.loading || inventoryCount.actionLoading"></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="can('manage_inventory')" class="back-office-count-actions">
          <button type="button" class="back-office-action-secondary" :disabled="inventoryCount.loading || inventoryCount.actionLoading || inventoryCountDraftsSaved" @click="saveInventoryCountDrafts">
            {{ inventoryCount.actionLoading ? "Guardando…" : "Guardar conteo" }}
          </button>
          <button type="button" class="back-office-action-secondary" :disabled="inventoryCount.loading || inventoryCount.actionLoading" @click="emit('cancelInventoryCount')">
            Cancelar recuento
          </button>
          <button type="button" class="back-office-action-primary" :disabled="inventoryCount.loading || inventoryCount.actionLoading || !inventoryCountDraftsSaved" @click="emit('completeInventoryCount')">
            Finalizar y ajustar stock
          </button>
        </div>
        <p v-else class="back-office-data-note">Tu rol no tiene permiso para guardar o finalizar un recuento.</p>
      </template>
      <p v-else-if="!inventoryCount.loading && !inventoryCount.error" class="back-office-data-empty">No hay un recuento abierto. Inicia uno completo o selecciona artículos para un recuento parcial.</p>
      <section v-if="inventoryCountHistory.length" class="back-office-count-history">
        <div class="back-office-data-card-heading">
          <div><h4>Historial de recuentos</h4><span>{{ filteredInventoryCountHistory.length }} registros</span></div>
        </div>
        <div v-for="entry in pagedInventoryCountHistory" :key="entry.id" class="back-office-data-row">
          <div>
            <b>Recuento #{{ entry.id }} · {{ entry.countType === "partial" ? "Parcial" : "Completo" }}{{ entry.status === "cancelled" ? " · Cancelado" : "" }}</b>
            <small>{{ formatDate(entry.cancelledAt || entry.completedAt || entry.startedAt) }} · {{ entry.startedByName }}{{ entry.notes ? ` · ${entry.notes}` : "" }}</small>
          </div>
          <span>{{ entry.lineCount }} artículos · {{ entry.adjustedLines }} ajustes</span>
          <button type="button" class="back-office-row-action" @click="openInventoryCountDetail(entry.id)">Ver detalle</button>
        </div>
        <p v-if="filteredInventoryCountHistory.length === 0" class="back-office-data-empty">No hay recuentos que coincidan con la búsqueda.</p>
        <div v-if="inventoryCountHistoryPages > 1" class="back-office-summary-pagination">
          <button type="button" :disabled="inventoryCountHistoryPage <= 1" @click="inventoryCountHistoryPage--">Anterior</button>
          <span>Página {{ inventoryCountHistoryPage }} de {{ inventoryCountHistoryPages }}</span>
          <button type="button" :disabled="inventoryCountHistoryPage >= inventoryCountHistoryPages" @click="inventoryCountHistoryPage++">Siguiente</button>
        </div>
      </section>

      <div v-if="inventoryCountCreateOpen" class="back-office-transfer-detail-backdrop" @click.self="inventoryCountCreateOpen = false">
        <section class="back-office-transfer-detail inventory-count-create" role="dialog" aria-modal="true" aria-labelledby="inventory-count-create-title">
          <header>
            <div><p>Inventario físico · {{ stores.find(store => store.id === currentStoreId)?.name || "Sucursal activa" }}</p><h3 id="inventory-count-create-title">Nuevo recuento</h3></div>
            <button type="button" aria-label="Cerrar formulario" @click="inventoryCountCreateOpen = false">×</button>
          </header>
          <label class="inventory-count-form-field">
            <span>Tipo de recuento</span>
            <BackOfficeSearchSelect v-model="inventoryCountCreateType">
              <option value="complete">Completo · todos los artículos con seguimiento de stock</option>
              <option value="partial">Parcial · seleccionar artículos</option>
            </BackOfficeSearchSelect>
          </label>
          <label class="inventory-count-form-field">
            <span>Notas <small>{{ inventoryCountCreateNotes.length }}/500</small></span>
            <textarea v-model="inventoryCountCreateNotes" maxlength="500" rows="3" placeholder="Anotaciones del recuento"></textarea>
          </label>
          <template v-if="inventoryCountCreateType === 'partial'">
            <div class="back-office-filters inventory-count-selection-filters">
              <label>
                <span>Buscar artículo</span>
                <input v-model="inventoryCountCreateSearch" type="search" placeholder="Nombre o SKU">
              </label>
              <label>
                <span>Categoría</span>
                <BackOfficeSearchSelect v-model="inventoryCountCreateCategory">
                  <option value="">Todas las categorías</option>
                  <option v-for="category in inventoryCountCreateCategories" :key="category" :value="category">{{ category }}</option>
                </BackOfficeSearchSelect>
              </label>
              <label>
                <span>Proveedor</span>
                <BackOfficeSearchSelect v-model.number="inventoryCountCreateSupplier">
                  <option :value="null">Todos los proveedores</option>
                  <option v-for="supplier in suppliers.filter(entry => entry.active)" :key="supplier.id" :value="supplier.id">{{ supplier.name }}</option>
                </BackOfficeSearchSelect>
              </label>
              <span>{{ inventoryCountCreateProductIds.length }} artículos seleccionados</span>
            </div>
            <div class="inventory-count-product-picker">
              <label v-for="product in filteredInventoryCountCreateProducts" :key="product.id">
                <input
                  type="checkbox"
                  :checked="inventoryCountCreateProductIds.includes(product.id)"
                  @change="toggleInventoryCountProduct(product.id, $event)"
                >
                <span>{{ product.name }}{{ product.sku ? ` · ${product.sku}` : "" }}</span>
                <small>{{ product.category || "Sin categoría" }}</small>
              </label>
              <p v-if="filteredInventoryCountCreateProducts.length === 0" class="back-office-data-empty">No hay artículos con seguimiento de stock para estos filtros.</p>
            </div>
          </template>
          <p v-if="inventoryCountCreateError" class="back-office-data-error" role="alert">{{ inventoryCountCreateError }}</p>
          <p v-if="inventoryCount.error" class="back-office-data-error" role="alert">{{ inventoryCount.error }}</p>
          <footer class="back-office-actions">
            <button type="button" class="back-office-action-secondary" :disabled="inventoryCount.actionLoading" @click="inventoryCountCreateOpen = false">Cancelar</button>
            <button
              type="button"
              class="back-office-action-primary"
              :disabled="inventoryCount.actionLoading || inventoryCount.loading || (inventoryCountCreateType === 'partial' && inventoryCountCreateProductIds.length === 0)"
              @click="startInventoryCount"
            >
              {{ inventoryCount.actionLoading ? "Iniciando…" : "Iniciar recuento" }}
            </button>
          </footer>
        </section>
      </div>

      <div v-if="selectedInventoryCountId !== null" class="back-office-transfer-detail-backdrop back-office-inventory-count-detail-backdrop" @click.self="selectedInventoryCountId = null">
        <section class="back-office-transfer-detail back-office-inventory-count-detail" role="dialog" aria-modal="true" :aria-label="`Detalle del recuento ${selectedInventoryCountId}`">
          <header>
            <div><p>Historial de inventario · {{ inventoryCount.detail?.id === selectedInventoryCountId ? inventoryCount.detail.storeName : "Sucursal activa" }}</p><h3>Recuento IC{{ selectedInventoryCountId }}</h3></div>
            <button type="button" aria-label="Cerrar detalle" data-print-hide @click="selectedInventoryCountId = null">×</button>
          </header>
          <p v-if="inventoryCount.detailLoading" class="back-office-data-note">Cargando detalle del recuento…</p>
          <p v-if="inventoryCount.detailError" class="back-office-data-error" role="alert">{{ inventoryCount.detailError }}</p>
          <template v-if="inventoryCount.detail?.id === selectedInventoryCountId">
            <div class="back-office-transfer-detail-meta">
              <div><span>Estado</span><b>{{ inventoryCount.detail.status === "cancelled" ? "Cancelado" : "Finalizado" }}</b></div>
              <div><span>Tipo</span><b>{{ inventoryCount.detail.countType === "partial" ? "Parcial" : "Completo" }}</b></div>
              <div><span>Iniciado</span><b>{{ formatDate(inventoryCount.detail.startedAt) }}</b></div>
              <div><span>{{ inventoryCount.detail.status === "cancelled" ? "Cancelado el" : "Finalizado" }}</span><b>{{ inventoryCount.detail.cancelledAt ? formatDate(inventoryCount.detail.cancelledAt) : inventoryCount.detail.completedAt ? formatDate(inventoryCount.detail.completedAt) : "—" }}</b></div>
              <div><span>Creado por</span><b>{{ inventoryCount.detail.startedByName }}</b></div>
              <div class="back-office-transfer-detail-notes"><span>Notas</span><b>{{ inventoryCount.detail.notes || "Sin notas" }}</b></div>
            </div>
            <p v-if="inventoryCount.detail.status === 'cancelled'" class="back-office-data-note">Este recuento se canceló sin aplicar cambios al inventario.</p>
            <template v-if="inventoryCount.detail.status === 'completed'">
              <div v-for="total in inventoryCountCostTotals" :key="total.currency" class="back-office-data-row">
                <b>Diferencia de coste estimada · {{ total.currency }}</b><strong>{{ money(total.amount, total.currency) }}</strong>
              </div>
              <p class="back-office-data-note">La diferencia de coste se estima con el último coste de recepción disponible para la sucursal al iniciar el recuento. En artículos con variantes se usa el coste registrado para el producto base.</p>
              <p v-if="inventoryCount.detail.lines.some(line => line.costDifference === null)" class="back-office-data-note">Las líneas sin coste y moneda disponibles no muestran una diferencia de coste.</p>
            </template>
            <h4>Artículos contados · {{ inventoryCount.detail.lines.length }}</h4>
            <div class="back-office-transfer-detail-table-wrap">
              <table class="back-office-transfer-table">
                <thead><tr><th>Artículo</th><th>SKU</th><th>Existencia esperada</th><th>Cantidad contada</th><th>Diferencia</th><th>Diferencia de coste</th></tr></thead>
                <tbody>
                  <tr v-for="line in inventoryCount.detail.lines" :key="line.id">
                    <td>{{ line.productName }}{{ line.variantName ? ` · ${line.variantName}` : "" }}</td>
                    <td>{{ line.sku || "—" }}</td>
                    <td>{{ formatQuantity(line.expectedQuantity) }} {{ measurementUnitLabel(line.unitCode) }}</td>
                    <td>{{ line.countedQuantity === null ? "—" : `${formatQuantity(line.countedQuantity)} ${measurementUnitLabel(line.unitCode)}` }}</td>
                    <td>{{ line.countedQuantity === null ? "—" : `${line.countedQuantity - line.expectedQuantity > 0 ? "+" : ""}${formatQuantity(line.countedQuantity - line.expectedQuantity)} ${measurementUnitLabel(line.unitCode)}` }}</td>
                    <td>{{ line.costDifference === null || line.costCurrency === null ? "—" : money(line.costDifference, line.costCurrency) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
          <p v-if="inventoryCountExportError" class="back-office-data-error" role="alert" data-print-hide>{{ inventoryCountExportError }}</p>
          <footer class="back-office-actions" data-print-hide>
            <button type="button" class="back-office-action-secondary" @click="selectedInventoryCountId = null">Cerrar</button>
            <button v-if="inventoryCount.detail?.id === selectedInventoryCountId" type="button" class="back-office-action-secondary" @click="exportInventoryCountCsv">Exportar CSV</button>
            <button v-if="inventoryCount.detail?.id === selectedInventoryCountId" type="button" class="back-office-action-primary" @click="printInventoryCount">Imprimir / Guardar PDF</button>
          </footer>
        </section>
      </div>
    </section>

    <section v-else-if="pageId === 'inventory-valuation'" class="back-office-data-section">
      <section class="back-office-data-card">
        <div class="back-office-data-card-heading">
          <div><h3>Valoración actual del inventario</h3><span>{{ inventoryValuationProducts.length }} artículos · sucursal activa</span></div>
          <div class="back-office-actions back-office-valuation-filters">
            <label>
              <span>Categoría</span>
              <BackOfficeSearchSelect v-model="inventoryValuationCategory">
                <option value="all">Todas las categorías</option>
                <option v-for="category in inventoryValuationCategories" :key="category.id" :value="String(category.id)">{{ category.name }}</option>
                <option value="uncategorized">Sin categoría</option>
              </BackOfficeSearchSelect>
            </label>
            <button type="button" class="back-office-action-secondary" :disabled="!inventoryValuationProducts.length" @click="downloadInventoryValuationCsv">Exportar CSV</button>
          </div>
        </div>
        <p v-if="props.inventoryValuationError" class="back-office-data-error" role="alert">{{ props.inventoryValuationError }}</p>
        <div class="back-office-data-metrics">
          <article v-for="total in inventoryValuationTotals" :key="total.currency">
            <span>Valor del inventario · {{ total.currency }}</span>
            <strong>{{ money(total.amount, total.currency) }}</strong>
            <small>Costo de compra conocido; excluye existencias negativas.</small>
          </article>
          <article>
            <span>Valor de venta total</span>
            <strong>{{ money(inventoryValuationSalesTotal, props.systemCurrency) }}</strong>
            <small>Existencias no negativas con precio fijo · {{ props.systemCurrency }}</small>
          </article>
          <article>
            <span>Beneficio potencial comparable</span>
            <strong>{{ inventoryValuationProfitSummary.count ? money(inventoryValuationProfitSummary.profit, props.systemCurrency) : "—" }}</strong>
            <small>Solo artículos con costo en la moneda de venta.</small>
          </article>
          <article>
            <span>Margen comparable</span>
            <strong>{{ inventoryValuationProfitSummary.margin === null ? "—" : `${inventoryValuationProfitSummary.margin.toFixed(2)}%` }}</strong>
            <small>Beneficio comparable ÷ valor de venta comparable.</small>
          </article>
        </div>
        <p v-if="!inventoryValuationTotals.length && !props.inventoryValuationError" class="back-office-data-empty">No hay costos de compra registrados para valorar las existencias.</p>
        <p v-if="inventoryValuationUncostedCount" class="back-office-data-note">{{ inventoryValuationUncostedCount }} artículos con existencias no tienen un costo de compra registrado y están excluidos de la valoración.</p>
        <p v-if="inventoryValuationNegativeStockCount" class="back-office-data-note">{{ inventoryValuationNegativeStockCount }} artículos con existencia negativa se excluyen de los totales, igual que en Loyverse.</p>
        <p v-if="inventoryValuationUncomparableProfitCount" class="back-office-data-note">{{ inventoryValuationUncomparableProfitCount }} artículos tienen costos ausentes o en otra moneda; no se calcula su beneficio potencial.</p>
        <p v-if="inventoryValuationVariablePriceCount" class="back-office-data-note">{{ inventoryValuationVariablePriceCount }} artículos con precio variable se excluyen del valor de venta y del beneficio potencial.</p>
        <p class="back-office-data-note">El costo unitario es la última recepción conocida de la sucursal. Las variantes heredan el costo del artículo principal porque las recepciones locales no registran costo por variante. No es costo promedio ponderado ni una valoración contable; los totales son del inventario actual.</p>
        <div class="back-office-valuation-table-wrap">
          <table class="back-office-valuation-table">
            <thead>
              <tr>
                <th>Artículo</th><th>En stock</th><th>Coste</th><th>Valor de inventario</th>
                <th>Valor de venta</th><th>Beneficio potencial</th><th>Margen</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="{ item, inventoryValue, salesValue, potentialProfit, margin } in pagedInventoryValuationRows" :key="`${item.productId}:${item.variantId ?? 0}`">
                <td>
                  <b>{{ item.name }}</b>
                  <small>{{ [item.sku ? `SKU ${item.sku}` : "", item.category || "Sin categoría"].join(" · ") }}</small>
                </td>
                <td>{{ formatQuantity(item.quantity) }} {{ measurementUnitLabel(item.unitCode) }}</td>
                <td>
                  {{ item.unitCost === null || item.currency === null ? "—" : money(item.unitCost, item.currency) }}
                  <small v-if="item.costDate">{{ item.costInherited ? "Costo del artículo principal · " : "" }}{{ formatDate(item.costDate) }}</small>
                  <small v-else-if="item.unitCost === null">Sin costo registrado</small>
                </td>
                <td>{{ inventoryValue === null || item.currency === null ? "—" : money(inventoryValue, item.currency) }}</td>
                <td>{{ item.variablePrice || item.salePrice === null ? "Precio variable" : money(item.salePrice, props.systemCurrency) }}</td>
                <td>{{ salesValue === null ? "—" : money(salesValue, props.systemCurrency) }}</td>
                <td>{{ potentialProfit === null ? "—" : money(potentialProfit, props.systemCurrency) }}</td>
                <td>{{ margin === null ? "—" : `${margin.toFixed(2)}%` }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="!inventoryValuationProducts.length" class="back-office-data-empty">No hay artículos que coincidan con los filtros seleccionados.</p>
        <div v-if="inventoryValuationProducts.length" class="back-office-valuation-pagination">
          <span>Mostrando {{ (inventoryValuationPage - 1) * inventoryValuationPageSize + 1 }}–{{ Math.min(inventoryValuationPage * inventoryValuationPageSize, inventoryValuationProducts.length) }} de {{ inventoryValuationProducts.length }}</span>
          <div class="back-office-actions">
            <button type="button" class="back-office-action-secondary" :disabled="inventoryValuationPage <= 1" @click="inventoryValuationPage--">Anterior</button>
            <span>Página {{ inventoryValuationPage }} de {{ inventoryValuationPageCount }}</span>
            <button type="button" class="back-office-action-secondary" :disabled="inventoryValuationPage >= inventoryValuationPageCount" @click="inventoryValuationPage++">Siguiente</button>
          </div>
        </div>
      </section>
    </section>

    <section v-else-if="pageId === 'productions'" class="back-office-data-section">
      <Transition name="production-section" appear>
      <section v-show="!productionDetailOpen" class="back-office-data-card">
        <div class="back-office-data-card-heading">
          <div><h3>Recetas</h3><span>{{ recipes.length }} recetas configuradas</span></div>
          <button v-if="can('manage_recipes')" type="button" class="back-office-action-primary" @click="editRecipeDraft()">Nueva receta</button>
        </div>
        <div v-if="can('manage_recipes')" id="recipe-editor-form" class="back-office-config-form">
          <label><span>Artículo producido</span>
            <BackOfficeSearchSelect id="recipe-product-select" v-model.number="recipeDraft.productId" :disabled="recipeSaving" @change="setRecipeOutputProduct(recipeDraft.productId)">
              <option :value="0" disabled>Selecciona el producto de salida</option>
              <option v-for="product in products" :key="product.id" :value="product.id">{{ product.name }}</option>
            </BackOfficeSearchSelect>
          </label>
          <label><span>Rendimiento del lote</span>
            <input v-model.number="recipeDraft.yieldQuantity" :disabled="recipeSaving" type="number" min="0.00001" :step="quantityStep(recipeDraft.yieldUnitCode)">
          </label>
          <label><span>Unidad de rendimiento</span>
            <BackOfficeSearchSelect v-model="recipeDraft.yieldUnitCode" :disabled="recipeSaving">
              <option v-for="unit in compatibleUnitsForProduct(recipeDraft.productId)" :key="unit.code" :value="unit.code">{{ unit.label }}</option>
            </BackOfficeSearchSelect>
          </label>
          <TransitionGroup name="production-line" tag="div" class="back-office-production-lines">
            <div
              v-for="(ingredient, index) in recipeDraft.ingredients"
              :key="ingredient.draftId"
              :data-recipe-line="ingredient.draftId"
              class="back-office-config-line"
            >
              <label><span>Ingrediente {{ index + 1 }}</span>
              <BackOfficeSearchSelect v-model.number="ingredient.productId" :disabled="recipeSaving" @change="ingredient.unitCode = productUnitCode(ingredient.productId)">
                <option :value="0" disabled>Selecciona un ingrediente</option>
                <option v-for="product in products.filter(entry => entry.id !== recipeDraft.productId)" :key="product.id" :value="product.id">{{ product.name }}</option>
              </BackOfficeSearchSelect>
            </label>
            <label><span>Unidad de entrada</span>
              <BackOfficeSearchSelect v-model="ingredient.unitCode" :disabled="recipeSaving">
                <option v-for="unit in compatibleUnitsForProduct(ingredient.productId)" :key="unit.code" :value="unit.code">{{ unit.label }}</option>
              </BackOfficeSearchSelect>
            </label>
            <label><span>Cantidad por lote</span><input v-model.number="ingredient.quantity" :disabled="recipeSaving" type="number" min="0.00001" :step="quantityStep(ingredient.unitCode)"></label>
            <button type="button" class="back-office-row-action danger" :aria-label="`Quitar ingrediente ${index + 1}`" :disabled="recipeSaving || recipeDraft.ingredients.length < 2" @click="removeRecipeIngredientDraft(index)">Quitar</button>
            </div>
          </TransitionGroup>
          <div class="back-office-actions">
            <button id="add-recipe-ingredient" type="button" class="back-office-action-secondary" :disabled="recipeSaving || recipeDraft.ingredients.length >= 100" @click="addRecipeIngredientDraft">Agregar ingrediente</button>
            <button type="button" class="back-office-action-primary" :aria-busy="recipeSaving" :disabled="recipeSaving || !recipeDraft.productId || !Number.isFinite(recipeDraft.yieldQuantity) || recipeDraft.yieldQuantity <= 0 || recipeDraft.ingredients.some(line => !line.productId || !Number.isFinite(line.quantity) || line.quantity <= 0)" @click="saveRecipeDraft">
              <span v-if="recipeSaving" class="back-office-inline-spinner" aria-hidden="true"></span>
              {{ recipeSaving ? "Guardando…" : recipeDraft.id ? "Actualizar receta" : "Guardar receta" }}
            </button>
            <button v-if="recipeDraft.id" type="button" class="back-office-action-secondary" :disabled="recipeSaving" @click="editRecipeDraft()">Cancelar edición</button>
          </div>
          <Transition name="production-status">
            <p v-if="recipeGuidanceMessage" class="back-office-production-guidance" role="status" aria-live="polite">{{ recipeGuidanceMessage }}</p>
          </Transition>
          <p v-if="recipeSaveError" class="back-office-data-error" role="alert">{{ recipeSaveError }}</p>
          <p class="back-office-data-note">Define el rendimiento completo por lote y las cantidades totales de sus ingredientes. Al producir una fracción o múltiplo del rendimiento, el consumo se escala proporcionalmente. Las unidades se convierten a la unidad base y admiten hasta cinco decimales.</p>
        </div>
        <TransitionGroup name="production-recipe" tag="div" class="back-office-recipe-list">
          <div v-for="recipe in recipes" :key="recipe.id" class="back-office-data-row" :class="{ 'is-archived': !recipe.active }">
            <div><b>{{ recipe.productName }}</b><small>Rinde {{ recipe.yieldQuantity }} {{ recipe.unitCode }} por lote · {{ recipe.ingredients.map(line => `${line.quantity} ${line.unitCode} × ${line.name}`).join(" · ") }}</small></div>
            <span>{{ recipe.active ? "Activa" : "Archivada" }}</span>
            <div v-if="can('manage_recipes')" class="back-office-actions">
              <button type="button" class="back-office-row-action" :disabled="!recipe.active || recipeSaving" @click="editRecipeDraft(recipe)">Editar</button>
              <button type="button" class="back-office-row-action" :disabled="!recipe.active || recipeSaving" @click="duplicateRecipeDraft(recipe)">Duplicar</button>
              <button type="button" class="back-office-row-action danger" :disabled="!recipe.active || recipeSaving" @click="emit('archiveRecipe', recipe)">Archivar</button>
            </div>
          </div>
        </TransitionGroup>
        <p v-if="!recipes.length" class="back-office-data-empty">Configura una receta para registrar producciones y movimientos de existencias.</p>
      </section>
      </Transition>

      <Transition name="production-section" appear>
      <section v-show="!productionDetailOpen" class="back-office-data-card">
        <div class="back-office-data-card-heading">
          <div><h3>Registrar operación de inventario</h3><span>Completa los pasos para actualizar existencias</span></div>
        </div>
        <p v-if="!can('manage_recipes')" class="back-office-data-note">Tu rol no tiene permiso para registrar producción.</p>
        <template v-else>
          <ol class="back-office-production-steps" aria-label="Pasos para registrar una operación">
            <li
              v-for="step in productionWorkflowSteps"
              :key="step.id"
              :class="{ active: productionCurrentStep === step.id, complete: productionCurrentStep > step.id }"
              :aria-current="productionCurrentStep === step.id ? 'step' : undefined"
            >
              <span class="back-office-production-step-number" aria-hidden="true">{{ productionCurrentStep > step.id ? "✓" : step.id }}</span>
              <span>{{ step.label }}</span>
            </li>
          </ol>
          <div
            id="production-operation-form"
            class="back-office-config-form"
            :aria-busy="productionSaving"
          >
            <label><span>Sucursal de la operación</span>
              <BackOfficeSearchSelect id="production-store-select" v-model.number="productionDraft.storeId" :disabled="productionSaving">
                <option :value="0" disabled>Selecciona una sucursal</option>
                <option v-for="store in stores" :key="store.id" :value="store.id">{{ store.name }}</option>
              </BackOfficeSearchSelect>
            </label>
            <label><span>Tipo de operación</span>
              <BackOfficeSearchSelect v-model="productionDraft.operationType" :disabled="productionSaving" @change="setProductionOperationType(productionDraft.operationType)">
                <option value="production">Producción</option>
                <option value="disassembly">Desmontaje</option>
              </BackOfficeSearchSelect>
            </label>
            <TransitionGroup name="production-line" tag="div" class="back-office-production-lines">
              <div
                v-for="(item, index) in productionDraft.items"
                :key="item.draftId"
                :data-production-line="item.draftId"
                class="back-office-config-line"
              >
                <label><span>{{ productionDraft.operationType === "production" ? `Artículo ${index + 1} a producir` : `Artículo ${index + 1} a desmontar` }}</span>
                <BackOfficeSearchSelect v-model.number="item.recipeId" :disabled="productionSaving" @change="item.unitCode = recipeById(item.recipeId)?.unitCode || 'piece'">
                  <option :value="0" disabled>Selecciona una receta</option>
                  <option v-for="recipe in recipes.filter(entry => entry.active)" :key="recipe.id" :value="recipe.id">{{ recipe.productName }}</option>
                </BackOfficeSearchSelect>
              </label>
              <label><span>Unidad de entrada</span>
                <BackOfficeSearchSelect v-model="item.unitCode" :disabled="productionSaving">
                  <option v-for="unit in compatibleUnitsForProduct(recipeById(item.recipeId)?.productId || 0)" :key="unit.code" :value="unit.code">{{ unit.label }}</option>
                </BackOfficeSearchSelect>
              </label>
              <label><span>{{ productionDraft.operationType === "production" ? "Cantidad" : "Cantidad a desmontar" }}</span>
                <input v-model.number="item.quantity" :disabled="productionSaving" type="number" min="0.00001" max="10000" :step="quantityStep(item.unitCode)">
              </label>
              <button type="button" class="back-office-row-action danger" :aria-label="`Quitar artículo ${index + 1}`" :disabled="productionSaving || productionDraft.items.length < 2" @click="removeProductionDraftItem(index)">Quitar</button>
              </div>
            </TransitionGroup>
            <div class="back-office-actions">
              <button id="add-production-item" type="button" class="back-office-action-secondary" :disabled="productionSaving || productionDraft.items.length >= 100" @click="addProductionDraftItem">Agregar artículo</button>
            </div>
            <label><span>Nota</span><input v-model="productionDraft.notes" :disabled="productionSaving" type="text" maxlength="300" placeholder="Opcional"></label>
            <button type="button" class="back-office-action-primary" :aria-busy="productionSaving" :disabled="!productionDraftCanSubmit" @click="completeProductionDraft">
              <span v-if="productionSaving" class="back-office-inline-spinner" aria-hidden="true"></span>
              {{ productionSaving ? "Registrando…" : productionDraft.operationType === "production" ? "Registrar producción" : "Registrar desmontaje" }}
            </button>
          </div>
          <div class="back-office-production-guidance" :class="{ ready: productionDraftCanSubmit, processing: productionSaving }">
            <span v-if="productionSaving" class="back-office-inline-spinner" aria-hidden="true"></span>
            <span v-else class="back-office-production-guidance-mark" aria-hidden="true">{{ productionDraftCanSubmit ? "✓" : productionCurrentStep }}</span>
            <p v-if="productionGuidanceMessage" role="status" aria-live="polite">{{ productionGuidanceMessage }}</p>
            <p v-else role="status" aria-live="polite">{{ productionDraftInstruction }}</p>
          </div>
          <Transition name="production-status">
            <p v-if="productionError" class="back-office-data-error" role="alert">{{ productionError }}</p>
          </Transition>
          <p class="back-office-data-note">Para producir un artículo final con un batch intermedio, registra primero la producción del batch (descuenta ingredientes base y genera su stock) y después produce el artículo final usando el batch como ingrediente en gramos. La segunda operación descuenta solo el stock intermedio; no vuelve a consumir ingredientes base. Producción y desmontaje escalan los ingredientes proporcionalmente al rendimiento configurado. Las operaciones con varios artículos son atómicas.</p>
        </template>
        <div class="back-office-production-filters">
          <label><span>Sucursal</span>
            <BackOfficeSearchSelect v-model.number="productionStoreFilter" @change="requestProductionPage(1)">
              <option :value="0">Todas las sucursales</option>
              <option v-for="store in stores" :key="store.id" :value="store.id">{{ store.name }}</option>
            </BackOfficeSearchSelect>
          </label>
          <label><span>Estado</span>
            <BackOfficeSearchSelect v-model="productionStatusFilter" @change="requestProductionPage(1)">
              <option value="all">Todos</option>
              <option value="completed">Completadas</option>
              <option value="reversed">Revertidas</option>
            </BackOfficeSearchSelect>
          </label>
          <label><span>Tipo</span>
            <BackOfficeSearchSelect v-model="productionTypeFilter" @change="requestProductionPage(1)">
              <option value="all">Todos</option>
              <option value="production">Producciones</option>
              <option value="disassembly">Desmontajes</option>
            </BackOfficeSearchSelect>
          </label>
          <form class="back-office-production-search" @submit.prevent="requestProductionPage(1)">
            <label><span>Buscar por número, artículo, SKU o nota</span><input v-model="productionSearchDraft" type="search" maxlength="100"></label>
            <button type="submit" class="back-office-action-secondary">Buscar</button>
            <button type="button" class="back-office-action-secondary" :disabled="!productionSearchDraft" @click="productionSearchDraft = ''; requestProductionPage(1)">Limpiar</button>
          </form>
        </div>
        <Transition name="production-status">
          <p v-if="productionPagination.error" class="back-office-data-error" role="alert">{{ productionPagination.error }}</p>
        </Transition>
        <Transition name="production-status">
          <p v-if="productionPagination.loading" class="back-office-data-note" role="status">Cargando historial de producciones…</p>
        </Transition>
        <div v-if="productionOrders.length" class="back-office-report-table-wrap">
          <table class="back-office-report-table">
            <thead><tr><th>Operación #</th><th>Fecha</th><th>Tienda</th><th>Tipo</th><th>Cantidad</th><th>Estado</th><th>Acciones</th></tr></thead>
            <TransitionGroup name="production-history" tag="tbody">
              <tr v-for="production in productionOrders" :key="production.id">
                <td>OP{{ production.id }}</td>
                <td>{{ formatDate(production.createdAt) }}</td>
                <td>{{ production.storeName }}</td>
                <td>{{ production.operationType === "production" ? "Producción" : "Desmontaje" }}</td>
                <td>{{ production.quantity }} · {{ production.productName }}</td>
                <td>{{ production.status === "reversed" ? "Revertida" : "Completada" }}</td>
                <td><button type="button" class="back-office-row-action" @click="openProductionDetails(production.id)">Detalle</button></td>
              </tr>
            </TransitionGroup>
          </table>
        </div>
        <Transition name="production-status">
          <p v-if="!productionPagination.loading && !productionPagination.error && !productionOrders.length" class="back-office-data-empty">No hay producciones que coincidan con los filtros seleccionados.</p>
        </Transition>
        <div class="back-office-production-pagination">
          <span>{{ productionPagination.total }} operaciones · Página {{ productionPagination.page }} de {{ productionPagination.totalPages || 1 }}</span>
          <label><span>Filas por página</span>
            <BackOfficeSearchSelect :value="productionPagination.limit" @change="requestProductionPage(1, Number(($event.target as HTMLSelectElement).value))">
              <option :value="10">10</option><option :value="25">25</option><option :value="50">50</option><option :value="100">100</option>
            </BackOfficeSearchSelect>
          </label>
          <div class="back-office-actions">
            <button type="button" class="back-office-action-secondary" :disabled="productionPagination.loading || !productionPagination.total" @click="emit('exportProductions')">Exportar CSV</button>
            <button type="button" class="back-office-action-secondary" :disabled="productionPagination.loading || productionPagination.page <= 1" @click="requestProductionPage(productionPagination.page - 1)">Anterior</button>
            <button type="button" class="back-office-action-secondary" :disabled="productionPagination.loading || productionPagination.page >= productionPagination.totalPages" @click="requestProductionPage(productionPagination.page + 1)">Siguiente</button>
          </div>
        </div>
      </section>
      </Transition>

      <Transition name="production-detail-view">
        <section v-if="productionDetailOpen" class="back-office-production-detail-page" aria-labelledby="production-detail-title">
          <div class="back-office-production-detail-toolbar">
            <button type="button" class="back-office-action-secondary" @click="productionDetailOpen = false"><span aria-hidden="true">←</span> Producciones</button>
            <h3 id="production-detail-title">Detalles de producción</h3>
            <details v-if="productionDetail" class="back-office-production-actions-menu">
              <summary>Más <span aria-hidden="true">⌄</span></summary>
              <div class="back-office-production-actions-list">
                <button type="button" @click="printProductionDetail()">Imprimir / Guardar PDF</button>
                <button type="button" @click="duplicateProductionDraft()">Duplicar</button>
                <button v-if="productionDetail.operationType === 'production' ? productionDetail.items.length : productionDetail.producedItems.length" type="button" @click="printProductionLabels()">Imprimir etiquetas</button>
                <button v-if="can('manage_recipes') && productionDetail.status === 'completed' && productionDetail.ingredients.length" type="button" class="danger" @click="emit('reverseProduction', productionDetail.id, productionDetail.storeId)">Revertir {{ productionDetail.operationType === "production" ? "producción" : "desmontaje" }}</button>
              </div>
            </details>
          </div>
          <section class="back-office-production-detail" aria-label="Detalle de la operación">
            <div class="back-office-production-record-heading">
              <h2 v-if="productionDetail" id="production-record-title">OP{{ productionDetail.id }}</h2>
              <span v-if="productionDetail">{{ productionDetail.status === "reversed" ? "Revertida" : "Completada" }}</span>
            </div>
            <p v-if="productionDetailLoading" class="back-office-data-note" role="status">Cargando detalle…</p>
            <p v-if="productionDetailError" class="back-office-data-error" role="alert">{{ productionDetailError }}</p>
            <template v-if="productionDetail">
              <dl class="back-office-production-meta">
                <div><dt>Fecha</dt><dd>{{ formatDate(productionDetail.createdAt) }}</dd></div>
                <div><dt>Creado por</dt><dd>{{ productionDetail.employeeName || "Empleado" }}</dd></div>
                <div><dt>Tienda</dt><dd>{{ productionDetail.storeName }}</dd></div>
                <div><dt>{{ productionDetail.operationType === "production" ? "Artículos terminados" : "Artículos desmontados" }}</dt><dd>{{ productionDetail.productName }}</dd></div>
                <div><dt>Nota</dt><dd>{{ productionDetail.notes || "Sin nota" }}</dd></div>
                <template v-if="productionDetail.reversedAt">
                  <div><dt>Revertida</dt><dd>{{ formatDate(productionDetail.reversedAt) }}</dd></div>
                  <div><dt>Revertida por</dt><dd>{{ productionDetail.reversedByName || "Empleado" }}</dd></div>
                  <div><dt>Motivo</dt><dd>{{ productionDetail.reversalReason || "Sin motivo" }}</dd></div>
                </template>
              </dl>
              <section v-if="productionDetailStatistics" class="back-office-production-analytics" aria-labelledby="production-analytics-title">
                <div class="back-office-production-analytics-heading">
                  <div><span>Indicadores de inventario y costo</span><h3 id="production-analytics-title">Resumen estadístico</h3></div>
                  <strong>{{ productionDetail.status === "reversed" ? "Revertida" : "Completada" }}</strong>
                </div>
                <div class="back-office-data-metrics back-office-production-analytics-metrics">
                  <article>
                    <span>Productos de salida</span>
                    <strong>{{ productionDetailStatistics.outputProductCount }}</strong>
                    <small>{{ productionDetailStatistics.outputLineCount }} líneas procesadas</small>
                  </article>
                  <article>
                    <span>Cantidad de salida por unidad</span>
                    <strong>{{ formatProductionQuantitySummary(productionDetailStatistics.outputQuantities) }}</strong>
                    <small>Las unidades se agrupan por separado</small>
                  </article>
                  <article>
                    <span>Ingredientes / componentes</span>
                    <strong>{{ productionDetailStatistics.ingredientProductCount }}</strong>
                    <small>{{ productionDetailStatistics.ingredientLineCount }} líneas de consumo</small>
                  </article>
                  <article>
                    <span>Cantidad consumida por unidad</span>
                    <strong>{{ formatProductionQuantitySummary(productionDetailStatistics.ingredientQuantities) }}</strong>
                    <small>Consumo histórico de la operación</small>
                  </article>
                  <article>
                    <span>Movimientos de inventario</span>
                    <strong>{{ productionDetailStatistics.movementCount }}</strong>
                    <small>{{ productionDetailStatistics.incomingMovementCount }} entradas · {{ productionDetailStatistics.outgoingMovementCount }} salidas</small>
                  </article>
                  <article>
                    <span>Cobertura de costos de salida</span>
                    <strong>{{ productionDetailStatistics.outputCostCoverage.priced }} / {{ productionDetailStatistics.outputCostCoverage.total }}</strong>
                    <small>Líneas con costo estimado disponible</small>
                  </article>
                  <article>
                    <span>Cobertura de costos de insumos</span>
                    <strong>{{ productionDetailStatistics.ingredientCostCoverage.priced }} / {{ productionDetailStatistics.ingredientCostCoverage.total }}</strong>
                    <small>Líneas con costo histórico disponible</small>
                  </article>
                  <article>
                    <span>Control físico de calidad</span>
                    <strong>No registrado</strong>
                    <small>Requiere inspección manual; no se infiere aprobación.</small>
                  </article>
                </div>
                <div class="back-office-production-analytics-sections">
                  <section>
                    <h4>Flujo por unidad</h4>
                    <div class="back-office-production-flow">
                      <div>
                        <strong>Entradas</strong>
                        <p v-for="item in productionDetailStatistics.incomingQuantities" :key="`in-${item.unitCode}`">{{ formatQuantity(item.quantity) }} {{ measurementUnitLabel(item.unitCode) }}</p>
                        <p v-if="!productionDetailStatistics.incomingQuantities.length">Sin entradas</p>
                      </div>
                      <div>
                        <strong>Salidas / consumo</strong>
                        <p v-for="item in productionDetailStatistics.outgoingQuantities" :key="`out-${item.unitCode}`">{{ formatQuantity(item.quantity) }} {{ measurementUnitLabel(item.unitCode) }}</p>
                        <p v-if="!productionDetailStatistics.outgoingQuantities.length">Sin salidas</p>
                      </div>
                    </div>
                  </section>
                  <section>
                    <h4>Impacto neto por artículo</h4>
                    <div v-if="productionDetailStatistics.inventoryImpact.length" class="back-office-report-table-wrap">
                      <table class="back-office-report-table">
                        <thead><tr><th>Artículo</th><th>Unidad</th><th>Entradas</th><th>Salidas</th><th>Neto</th><th>Movimientos</th></tr></thead>
                        <tbody>
                          <tr v-for="impact in productionDetailStatistics.inventoryImpact" :key="`${impact.productId}-${impact.unitCode}`">
                            <td>{{ impact.productName }}<small v-if="impact.sku"> · {{ impact.sku }}</small></td>
                            <td>{{ measurementUnitLabel(impact.unitCode) }}</td>
                            <td>{{ formatQuantity(impact.incoming) }}</td>
                            <td>{{ formatQuantity(impact.outgoing) }}</td>
                            <td>{{ impact.net > 0 ? "+" : "" }}{{ formatQuantity(impact.net) }}</td>
                            <td>{{ impact.movementCount }}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    <p v-else class="back-office-data-note">No hay movimientos de inventario vinculados.</p>
                  </section>
                  <section>
                    <h4>Costos estimados por moneda</h4>
                    <div v-if="productionDetailStatistics.costsByCurrency.length" class="back-office-report-table-wrap">
                      <table class="back-office-report-table">
                        <thead><tr><th>Moneda</th><th>Salida estimada</th><th>Insumos estimados</th><th>Líneas costeadas</th></tr></thead>
                        <tbody>
                          <tr v-for="cost in productionDetailStatistics.costsByCurrency" :key="cost.currency">
                            <td>{{ cost.currency }}</td>
                            <td>{{ money(cost.outputEstimated, cost.currency) }}</td>
                            <td>{{ money(cost.ingredientsEstimated, cost.currency) }}</td>
                            <td>{{ cost.outputCostedLines }} / {{ productionDetailStatistics.outputCostCoverage.total }} · {{ cost.ingredientCostedLines }} / {{ productionDetailStatistics.ingredientCostCoverage.total }}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    <p v-else class="back-office-data-note">Sin costos históricos suficientes para estimar esta operación.</p>
                  </section>
                </div>
                <p class="back-office-data-note">Los importes son estimaciones parciales basadas en costos disponibles; no representan utilidad contable. La aplicación registra movimientos y cantidades, pero no evalúa automáticamente sabor, textura, apariencia ni otros criterios físicos de calidad.</p>
              </section>
              <h4>{{ productionDetail.operationType === "production" ? "Artículos" : "Artículos procesados" }}</h4>
              <div class="back-office-report-table-wrap">
                <table class="back-office-report-table">
                  <thead><tr><th>Artículo</th><th>SKU</th><th>Cantidad</th><th>Costo unitario estimado</th><th>Costo total estimado</th></tr></thead>
                  <tbody>
                    <tr v-for="item in productionDetail.items" :key="item.id">
                      <td>{{ item.productName }}</td>
                      <td>{{ item.sku || "—" }}</td>
                      <td>{{ item.quantity }}</td>
                      <td>{{ item.unitCost === null || !item.currency ? "No disponible" : money(item.unitCost, item.currency) }}</td>
                      <td>{{ item.unitCost === null || !item.currency ? "—" : money(item.unitCost * item.quantity, item.currency) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <h4>{{ productionDetail.operationType === "production" ? "Ingredientes consumidos" : "Artículos consumidos" }}</h4>
              <div v-if="productionDetail.ingredients.length" class="back-office-report-table-wrap">
                <table class="back-office-report-table">
                  <thead><tr><th>Artículo</th><th>SKU</th><th>Cantidad</th><th>Costo unitario estimado</th><th>Costo consumido estimado</th></tr></thead>
                  <tbody>
                    <tr v-for="ingredient in productionDetail.ingredients" :key="ingredient.productId">
                      <td>{{ ingredient.productName }}</td>
                      <td>{{ ingredient.sku || "—" }}</td>
                      <td>{{ ingredient.quantity }}</td>
                      <td>{{ ingredient.unitCost === null || !ingredient.currency ? "No registrado" : money(ingredient.unitCost, ingredient.currency) }}</td>
                      <td>{{ ingredient.unitCost === null || !ingredient.currency ? "—" : money(ingredient.unitCost * ingredient.quantity, ingredient.currency) }}</td>
                    </tr>
                  </tbody>
                </table>
                <p class="back-office-data-note">El costo es estimado con el último costo de recepción registrado para cada ingrediente en esta sucursal al momento de producir; no representa un costo contable ni se recalcula después.</p>
              </div>
              <p v-else class="back-office-data-note">No existe un detalle histórico de consumo para esta operación.</p>
              <template v-if="productionDetail.operationType === 'disassembly'">
                <h4>Componentes recuperados</h4>
                <div v-if="productionDetail.producedItems.length" class="back-office-report-table-wrap">
                  <table class="back-office-report-table">
                    <thead><tr><th>Artículo</th><th>SKU</th><th>Cantidad</th><th>Costo unitario registrado</th></tr></thead>
                    <tbody><tr v-for="(item, index) in productionDetail.producedItems" :key="`${item.productId}-${index}`"><td>{{ item.productName }}</td><td>{{ item.sku || "—" }}</td><td>{{ item.quantity }}</td><td>{{ item.unitCost === null || !item.currency ? "No registrado" : money(item.unitCost, item.currency) }}</td></tr></tbody>
                  </table>
                </div>
                <p v-else class="back-office-data-note">No existe un detalle histórico de componentes recuperados.</p>
              </template>
              <h4>Movimientos de inventario</h4>
              <div v-if="productionDetail.movements.length" class="back-office-report-table-wrap">
                <table class="back-office-report-table">
                  <thead><tr><th>Artículo</th><th>Movimiento</th><th>Cantidad</th><th>Fecha</th><th>Usuario</th></tr></thead>
                  <tbody><tr v-for="movement in productionDetail.movements" :key="movement.id"><td>{{ movement.productName }}</td><td>{{ inventoryMovementLabel(movement.movementType) }}</td><td>{{ movement.quantity > 0 ? "+" : "" }}{{ formatQuantity(movement.quantity) }} {{ measurementUnitLabel(movement.unitCode) }}</td><td>{{ formatDate(movement.createdAt) }}</td><td>{{ movement.employeeName || "Empleado" }}</td></tr></tbody>
                </table>
              </div>
              <p v-else class="back-office-data-note">No hay movimientos vinculados a esta producción.</p>
              <div v-if="productionPrintMode === 'labels'" class="back-office-production-labels" aria-hidden="true">
                <article v-for="(item, index) in (productionDetail.operationType === 'production' ? productionDetail.items : productionDetail.producedItems)" :key="`${item.productId}-${index}`">
                  <strong>{{ item.productName }}</strong>
                  <span v-if="item.sku">{{ item.sku }}</span>
                  <span>{{ item.quantity }} · Operación #{{ productionDetail.id }}</span>
                  <small>{{ formatDate(productionDetail.createdAt) }}</small>
                </article>
              </div>
            </template>
          </section>
        </section>
      </Transition>
    </section>

    <section v-else-if="pageId === 'suppliers'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Proveedores</h3><span>{{ filteredSuppliers.length }} de {{ suppliers.length }} registrados</span></div>
        <button v-if="can('manage_inventory')" type="button" class="back-office-action-primary" @click="emit('createSupplier')">Agregar proveedor</button>
      </div>
      <div v-for="supplier in displayedSuppliers" :key="supplier.id" class="back-office-data-row">
        <div>
          <b>{{ supplier.name }}</b>
          <small>{{ [supplier.contact, supplier.phone, supplier.email, supplier.website].filter(Boolean).join(" · ") || "Sin datos de contacto" }}</small>
          <small>{{ [supplier.address_line_1 || supplier.address, supplier.address_line_2, supplier.city, supplier.region, supplier.postal_code, supplier.country].filter(Boolean).join(", ") || "Domicilio no registrado" }}</small>
          <small v-if="supplier.notes">Notas: {{ supplier.notes }}</small>
        </div>
        <span>{{ supplier.active ? "Activo" : "Archivado" }}</span>
        <div v-if="can('manage_inventory')" class="back-office-actions">
          <button type="button" class="back-office-row-action" @click="emit('editSupplier', supplier)">Editar</button>
          <button type="button" class="back-office-row-action danger" @click="emit('archiveSupplier', supplier)">Archivar</button>
        </div>
      </div>
      <p v-if="filteredSuppliers.length === 0" class="back-office-data-empty">No hay proveedores que coincidan con la búsqueda.</p>
      <div v-if="filteredSuppliers.length > supplierPageSize" class="back-office-summary-pagination">
        <button type="button" :disabled="supplierPage <= 1" @click="supplierPage -= 1">Anterior</button>
        <span>Página {{ supplierPage }} de {{ supplierPageCount }}</span>
        <button type="button" :disabled="supplierPage >= supplierPageCount" @click="supplierPage += 1">Siguiente</button>
      </div>
    </section>

    <section v-else-if="pageId === 'employee-list' || pageId === 'access-rights'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>{{ pageId === "employee-list" ? "Empleados" : "Roles y alcance de acceso" }}</h3><span>{{ filteredEmployees.length }} personas</span></div>
        <div v-if="canManageEmployees" class="back-office-actions">
          <button
            v-if="selectedActiveEmployeeCount"
            type="button"
            class="back-office-row-action danger"
            @click="changeSelectedEmployeeStatus(false)"
          >
            Desactivar seleccionados ({{ selectedActiveEmployeeCount }})
          </button>
          <button
            v-if="selectedInactiveEmployeeCount"
            type="button"
            class="back-office-row-action"
            @click="changeSelectedEmployeeStatus(true)"
          >
            Activar seleccionados ({{ selectedInactiveEmployeeCount }})
          </button>
          <button
            v-if="selectedEmployees.length"
            type="button"
            class="back-office-row-action"
            @click="selectedEmployeeIds = []"
          >
            Limpiar selección
          </button>
          <button type="button" class="back-office-action-primary" @click="emit('createEmployee')">Agregar empleado</button>
        </div>
      </div>
      <div v-if="!canManageEmployees" class="back-office-data-empty">Tu rol no tiene permiso para administrar empleados.</div>
      <template v-else>
        <div v-if="pageId === 'employee-list'" class="back-office-employee-filters">
          <label>
            <span>Rol</span>
            <BackOfficeSearchSelect v-model="employeeRoleFilter">
              <option value="all">Todos los roles</option>
              <option value="admin">Administrador</option>
              <option value="manager">Gerente</option>
              <option value="cashier">Cajero</option>
            </BackOfficeSearchSelect>
          </label>
          <label>
            <span>Estado</span>
            <BackOfficeSearchSelect v-model="employeeStatusFilter">
              <option value="all">Todos los estados</option>
              <option value="active">Activo</option>
              <option value="inactive">Inactivo</option>
            </BackOfficeSearchSelect>
          </label>
          <label v-if="isAdmin">
            <span>Sucursal</span>
            <BackOfficeSearchSelect v-model="employeeStoreFilter">
              <option value="all">Todas las sucursales</option>
              <option value="unassigned">Sin sucursal asignada</option>
              <option v-for="store in employeeFilterStores" :key="store.id" :value="store.id">{{ store.name }}</option>
            </BackOfficeSearchSelect>
          </label>
        </div>
        <div v-if="pagedEmployees.length" class="back-office-employee-table-wrap">
          <table class="back-office-employee-table">
            <thead>
              <tr>
                <th v-if="pageId === 'employee-list'">
                  <input
                    type="checkbox"
                    aria-label="Seleccionar empleados de esta página"
                    :checked="allEmployeesOnPageSelected"
                    :indeterminate="someEmployeesOnPageSelected"
                    @change="toggleEmployeesOnPageSelection(($event.target as HTMLInputElement).checked)"
                  >
                </th>
                <th>Nombre</th><th>Usuario</th><th>Rol</th><th>Sucursales autorizadas</th><th>Estado</th><th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="employee in pagedEmployees" :key="employee.id">
                <td v-if="pageId === 'employee-list'">
                  <input
                    type="checkbox"
                    :aria-label="`Seleccionar a ${employee.name}`"
                    :checked="selectedEmployeeIds.includes(employee.id)"
                    @change="toggleEmployeeSelection(employee.id, ($event.target as HTMLInputElement).checked)"
                  >
                </td>
                <td><b>{{ employee.name }}</b></td>
                <td>{{ employee.username }}</td>
                <td>{{ employee.accessRoleName || roleLabel(employee.role) }}</td>
                <td>{{ employee.storeIds.length ? employee.storeIds.map((id) => stores.find((store) => store.id === id)?.name || `Sucursal ${id}`).join(", ") : employee.role === "admin" ? "Todas las sucursales" : "Sin sucursales asignadas" }}</td>
                <td><span :class="employee.active ? 'back-office-employee-active' : 'back-office-employee-inactive'">{{ employee.active ? "Activo" : "Inactivo" }}</span></td>
                <td>
                  <div class="back-office-actions">
                    <button type="button" class="back-office-row-action" @click="emit('editEmployee', employee)">Editar</button>
                    <button type="button" class="back-office-row-action" @click="emit('toggleEmployeeStatus', employee)">{{ employee.active ? "Desactivar" : "Activar" }}</button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="filteredEmployees.length === 0" class="back-office-data-empty">No hay empleados que coincidan con la búsqueda.</p>
        <div v-if="filteredEmployees.length > employeePageSize" class="back-office-summary-pagination">
          <button type="button" :disabled="employeePage <= 1" @click="employeePage -= 1">Anterior</button>
          <span>Página {{ employeePage }} de {{ employeePageCount }}</span>
          <button type="button" :disabled="employeePage >= employeePageCount" @click="employeePage += 1">Siguiente</button>
        </div>
      </template>
      <p v-if="pageId === 'access-rights'" class="back-office-data-note">Los permisos se aplican en las API del servidor, no solo en los botones. Los administradores siempre conservan acceso total; los gerentes solo pueden administrar cajeros asignados exclusivamente a su sucursal.</p>
      <section v-if="pageId === 'access-rights' && isAdmin" class="back-office-permission-editor">
        <div class="back-office-data-card-heading">
          <div><h3>Permisos configurables por acción</h3><span>Los perfiles personalizados conservan el alcance de sucursal de su rol base</span></div>
        </div>
        <p v-if="roleActionSettingsError" class="back-office-data-error" role="alert">{{ roleActionSettingsError }}</p>
        <div v-for="role in (['manager', 'cashier'] as const)" :key="role" class="back-office-role-permissions">
          <div class="back-office-role-heading"><b>{{ roleLabel(role) }}</b><button type="button" class="back-office-action-primary" :disabled="roleActionSettingsSaving" @click="saveRolePermissionDraft(role)">{{ roleActionSettingsSaving ? "Guardando…" : "Guardar permisos" }}</button></div>
          <h4>Acceso a áreas</h4>
          <label class="back-office-permission-option">
            <input v-model="roleWorkspaceDraft[role].posAccess" type="checkbox" :disabled="roleActionSettingsSaving || !roleWorkspaceDraft[role].backOfficeAccess">
            <span>Permitir acceso al TPV</span>
          </label>
          <label class="back-office-permission-option">
            <input v-model="roleWorkspaceDraft[role].backOfficeAccess" type="checkbox" :disabled="roleActionSettingsSaving || !roleWorkspaceDraft[role].posAccess">
            <span>Permitir acceso al Back Office</span>
          </label>
          <h4>TPV</h4>
          <label v-for="action in posPermissionActions" :key="action.id" class="back-office-permission-option">
            <input type="checkbox" :checked="rolePermissionDraft[role].includes(action.id)" :disabled="roleActionSettingsSaving" @change="toggleRolePermission(role, action.id, ($event.target as HTMLInputElement).checked)">
            <span>{{ action.label }}</span>
          </label>
          <h4>Back Office</h4>
          <label v-for="action in backOfficePermissionActions" :key="action.id" class="back-office-permission-option">
            <input type="checkbox" :checked="rolePermissionDraft[role].includes(action.id)" :disabled="roleActionSettingsSaving" @change="toggleRolePermission(role, action.id, ($event.target as HTMLInputElement).checked)">
            <span>{{ action.label }}</span>
          </label>
        </div>
        <div class="back-office-data-card-heading">
          <div><h3>Roles personalizados</h3><span>Roles Gerente o Cajero con permisos independientes para TPV y Back Office</span></div>
          <button type="button" class="back-office-action-primary" :disabled="roleActionSettingsSaving" @click="startAccessRoleForm()">Añadir rol</button>
        </div>
        <p v-if="roleActionSettings.customRoles.length === 0" class="back-office-data-empty">No hay roles personalizados.</p>
        <div v-for="role in roleActionSettings.customRoles" :key="role.id" class="back-office-data-row">
          <div>
            <b>{{ role.name }}</b>
            <small>Base {{ roleLabel(role.baseRole) }} · {{ assignedAccessRoleEmployees(role.id) }} empleados</small>
          </div>
          <span>{{ role.posAccess ? "TPV" : "" }}{{ role.posAccess && role.backOfficeAccess ? " · " : "" }}{{ role.backOfficeAccess ? "Back Office" : "" }}</span>
          <div class="back-office-actions">
            <button type="button" class="back-office-row-action" :disabled="roleActionSettingsSaving" @click="startAccessRoleForm(role)">Editar</button>
            <button type="button" class="back-office-row-action danger" :disabled="roleActionSettingsSaving" @click="emit('deleteAccessRole', role.id)">Retirar</button>
          </div>
        </div>
        <section v-if="accessRoleFormOpen" class="back-office-role-permissions">
          <div class="back-office-role-heading">
            <b>{{ accessRoleForm.id ? "Editar rol personalizado" : "Crear rol personalizado" }}</b>
            <button type="button" class="back-office-row-action" @click="accessRoleFormOpen = false">Cancelar</button>
          </div>
          <label class="back-office-permission-option">
            <span>Nombre</span>
            <input v-model="accessRoleForm.name" type="text" minlength="2" maxlength="50" required>
          </label>
          <label class="back-office-permission-option">
            <span>Alcance base</span>
            <BackOfficeSearchSelect
              v-model="accessRoleForm.baseRole"
              :disabled="roleActionSettingsSaving || (Boolean(accessRoleForm.id) && assignedAccessRoleEmployees(accessRoleForm.id) > 0)"
            >
              <option value="cashier">Cajero</option>
              <option value="manager">Gerente</option>
            </BackOfficeSearchSelect>
          </label>
          <p class="back-office-data-note">El alcance base conserva las reglas actuales de sucursales. Los administradores no se pueden crear como roles personalizados.</p>
          <label class="back-office-permission-option">
            <input v-model="accessRoleForm.posAccess" type="checkbox" :disabled="roleActionSettingsSaving">
            <span>Permitir acceso al TPV</span>
          </label>
          <label class="back-office-permission-option">
            <input v-model="accessRoleForm.backOfficeAccess" type="checkbox" :disabled="roleActionSettingsSaving">
            <span>Permitir acceso al Back Office</span>
          </label>
          <h4>Permisos de TPV</h4>
          <label v-for="action in posPermissionActions" :key="action.id" class="back-office-permission-option">
            <input
              type="checkbox"
              :checked="accessRoleForm.permissions.includes(action.id)"
              :disabled="roleActionSettingsSaving"
              @change="toggleAccessRolePermission(action.id, ($event.target as HTMLInputElement).checked)"
            >
            <span>{{ action.label }}</span>
          </label>
          <h4>Permisos de Back Office</h4>
          <label v-for="action in backOfficePermissionActions" :key="action.id" class="back-office-permission-option">
            <input
              type="checkbox"
              :checked="accessRoleForm.permissions.includes(action.id)"
              :disabled="roleActionSettingsSaving"
              @change="toggleAccessRolePermission(action.id, ($event.target as HTMLInputElement).checked)"
            >
            <span>{{ action.label }}</span>
          </label>
          <button
            type="button"
            class="back-office-action-primary"
            :disabled="roleActionSettingsSaving || accessRoleForm.name.trim().length < 2 || (!accessRoleForm.posAccess && !accessRoleForm.backOfficeAccess)"
            @click="saveAccessRoleDraft"
          >
            {{ roleActionSettingsSaving ? "Guardando…" : "Guardar rol" }}
          </button>
        </section>
        <p class="back-office-data-note">El servidor aplica los cambios en cada solicitud. Las sesiones abiertas actualizan su navegación al volver a la ventana o cada 30 segundos. Desactivar un área elimina sus acciones efectivas sin borrar la selección de permisos guardada.</p>
      </section>
    </section>
    <section v-else-if="pageId === 'time-cards'" class="back-office-data-section">
      <section class="back-office-data-card">
        <div class="back-office-data-card-heading">
          <div><h3>Mi estado de asistencia</h3><span>Registro asociado a tu usuario y sucursal activa</span></div>
          <button type="button" class="back-office-action-secondary" :disabled="timeClock.loading || timeClock.actionLoading" @click="refreshTimeClockPage(timeClock.pagination.page)">
            {{ timeClock.loading ? "Actualizando…" : "Actualizar" }}
          </button>
        </div>
        <p v-if="timeClock.error" class="back-office-data-error" role="alert">{{ timeClock.error }}</p>
        <template v-else-if="timeClock.loading">
          <p class="back-office-data-note">Cargando estado de asistencia…</p>
        </template>
        <template v-else-if="timeClock.current">
          <p class="back-office-data-note">Entrada abierta desde {{ formatDate(timeClock.current.clockedInAt) }} · {{ durationLabel(timeClock.current.durationMinutes) }} transcurridos al actualizar.</p>
          <button type="button" class="back-office-action-primary" :disabled="timeClock.actionLoading" @click="emit('clockOut')">
            {{ timeClock.actionLoading ? "Cerrando…" : "Registrar salida" }}
          </button>
        </template>
        <template v-else>
          <p class="back-office-data-note">No tienes una entrada abierta en esta sucursal.</p>
          <button type="button" class="back-office-action-primary" :disabled="timeClock.actionLoading" @click="emit('clockIn')">
            {{ timeClock.actionLoading ? "Registrando…" : "Registrar entrada" }}
          </button>
        </template>
      </section>
      <section class="back-office-data-card">
        <div class="back-office-data-card-heading">
          <div><h3>Tarjetas de asistencia</h3><span>{{ timeClock.pagination.total }} registros · Página {{ timeClock.pagination.page }} de {{ Math.max(timeClock.pagination.totalPages, 1) }}</span></div>
          <button v-if="isAdmin" type="button" class="back-office-action-primary" @click="timeClockManualOpen = !timeClockManualOpen; timeClockManualError = ''">
            {{ timeClockManualOpen ? "Cerrar alta manual" : "Agregar tarjeta" }}
          </button>
        </div>
        <form class="back-office-production-filters" @submit.prevent="refreshTimeClockPage(1)">
          <label>
            Desde
            <input v-model="timeClockFrom" type="date">
          </label>
          <label>
            Hasta
            <input v-model="timeClockUntil" type="date">
          </label>
          <label v-if="isAdmin">
            Sucursal
            <BackOfficeSearchSelect v-model="timeClockStoreFilter">
              <option value="all">Todas</option>
              <option v-for="store in stores" :key="store.id" :value="store.id">{{ store.name }}</option>
            </BackOfficeSearchSelect>
          </label>
          <label v-if="isAdmin">
            Empleado
            <BackOfficeSearchSelect v-model="timeClockEmployeeFilter">
              <option value="all">Todos</option>
              <option v-for="employee in employees" :key="employee.id" :value="employee.id">{{ employee.name }}</option>
            </BackOfficeSearchSelect>
          </label>
          <label>
            Por página
            <BackOfficeSearchSelect v-model.number="timeClockPageSize" @change="refreshTimeClockPage(1)">
              <option :value="10">10</option>
              <option :value="25">25</option>
              <option :value="50">50</option>
            </BackOfficeSearchSelect>
          </label>
          <button type="submit" class="back-office-action-secondary" :disabled="timeClock.loading">Aplicar filtros</button>
          <button type="button" class="back-office-action-secondary" :disabled="timeClock.loading" @click="timeClockFrom = ''; timeClockUntil = ''; timeClockStoreFilter = 'all'; timeClockEmployeeFilter = 'all'; refreshTimeClockPage(1)">Limpiar</button>
        </form>
        <p v-if="timeClockFilterError" class="back-office-data-error" role="alert">{{ timeClockFilterError }}</p>
        <section v-if="isAdmin && timeClockManualOpen" class="back-office-data-card">
          <h4>Agregar tarjeta cerrada</h4>
          <p class="back-office-data-note">Solo administradores pueden crear tarjetas. El registro queda auditado y no se puede editar desde esta pantalla.</p>
          <div class="back-office-production-filters">
            <label>
              Sucursal
              <BackOfficeSearchSelect v-model.number="timeClockManualForm.storeId" @change="changeManualTimeClockStore">
                <option :value="0" disabled>Selecciona sucursal</option>
                <option v-for="store in stores" :key="store.id" :value="store.id">{{ store.name }}</option>
              </BackOfficeSearchSelect>
            </label>
            <label>
              Empleado
              <BackOfficeSearchSelect v-model.number="timeClockManualForm.userId">
                <option :value="0" disabled>Selecciona empleado</option>
                <option v-for="employee in timeClockManualEmployees" :key="employee.id" :value="employee.id">{{ employee.name }}</option>
              </BackOfficeSearchSelect>
            </label>
            <label>
              Entrada
              <input v-model="timeClockManualForm.clockedInAt" type="datetime-local" required>
            </label>
            <label>
              Salida
              <input v-model="timeClockManualForm.clockedOutAt" type="datetime-local" required>
            </label>
            <span v-if="timeClockManualDuration !== null" class="back-office-data-note">Duración: {{ durationLabel(timeClockManualDuration) }}</span>
            <button type="button" class="back-office-action-primary" :disabled="timeClock.actionLoading" @click="submitManualTimeClockEntry">
              {{ timeClock.actionLoading ? "Guardando…" : "Guardar tarjeta" }}
            </button>
          </div>
          <p v-if="timeClockManualError" class="back-office-data-error" role="alert">{{ timeClockManualError }}</p>
          <p v-if="timeClock.actionError" class="back-office-data-error" role="alert">{{ timeClock.actionError }}</p>
        </section>
        <p v-if="timeClock.error" class="back-office-data-error" role="alert">{{ timeClock.error }}</p>
        <div v-for="entry in filteredTimeClockEntries" :key="entry.id" class="back-office-record">
          <div><b>{{ entry.employeeName }}</b><small>{{ entry.storeName }} · {{ formatDate(entry.clockedInAt) }}</small></div>
          <span>{{ entry.clockedOutAt ? formatDate(entry.clockedOutAt) : "Entrada abierta" }}</span>
          <strong>{{ durationLabel(entry.durationMinutes) }}</strong>
        </div>
        <p v-if="!timeClock.loading && !timeClock.error && filteredTimeClockEntries.length === 0" class="back-office-data-empty">No hay marcajes para los filtros seleccionados.</p>
        <div v-if="timeClock.pagination.totalPages > 1" class="back-office-summary-pagination">
          <button type="button" :disabled="timeClock.loading || timeClock.pagination.page <= 1" @click="refreshTimeClockPage(timeClock.pagination.page - 1)">Anterior</button>
          <span>Página {{ timeClock.pagination.page }} de {{ timeClock.pagination.totalPages }} · {{ timeClock.pagination.total }} registros</span>
          <button type="button" :disabled="timeClock.loading || timeClock.pagination.page >= timeClock.pagination.totalPages" @click="refreshTimeClockPage(timeClock.pagination.page + 1)">Siguiente</button>
        </div>
        <p class="back-office-data-note">{{ timeClock.scope === "store" ? "Como administrador, puedes filtrar por sucursal y empleado." : "Solo puedes consultar tus propios registros en la sucursal activa." }}</p>
      </section>
    </section>

    <section v-else-if="pageId === 'hours-worked'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Total de horas trabajadas</h3><span>{{ hoursByEmployee.length }} combinaciones de empleado y sucursal</span></div>
        <button type="button" class="back-office-action-secondary" :disabled="timeClock.loading || hoursByEmployee.length === 0" @click="exportHoursWorkedCsv">Exportar CSV</button>
      </div>
      <form class="back-office-production-filters" @submit.prevent="refreshHoursWorked(1)">
        <label>
          Desde
          <input v-model="hoursWorkedFrom" type="date" required>
        </label>
        <label>
          Hasta
          <input v-model="hoursWorkedUntil" type="date" required>
        </label>
        <label v-if="isAdmin">
          Sucursal
          <BackOfficeSearchSelect v-model="hoursWorkedStoreFilter">
            <option value="all">Todas</option>
            <option v-for="store in stores" :key="store.id" :value="store.id">{{ store.name }}</option>
          </BackOfficeSearchSelect>
        </label>
        <label v-if="isAdmin">
          Empleado
          <BackOfficeSearchSelect v-model="hoursWorkedEmployeeFilter">
            <option value="all">Todos</option>
            <option v-for="employee in employees" :key="employee.id" :value="employee.id">{{ employee.name }}</option>
          </BackOfficeSearchSelect>
        </label>
        <button type="submit" class="back-office-action-secondary" :disabled="timeClock.loading">Aplicar filtros</button>
        <button type="button" class="back-office-action-secondary" :disabled="timeClock.loading" @click="resetHoursWorkedFilters">Restablecer</button>
      </form>
      <p v-if="hoursWorkedFilterError" class="back-office-data-error" role="alert">{{ hoursWorkedFilterError }}</p>
      <p v-if="timeClock.error" class="back-office-data-error" role="alert">{{ timeClock.error }}</p>
      <p v-else-if="timeClock.loading" class="back-office-data-note">Calculando horas trabajadas…</p>
      <template v-else>
        <div class="back-office-data-row">
          <b>{{ hoursWorkedTotalEntries }} marcajes</b>
          <span>Total del periodo</span>
          <strong>{{ durationLabel(hoursWorkedTotalMinutes) }}</strong>
        </div>
        <div v-if="hoursByEmployee.length > 0" class="back-office-report-table-wrap">
          <table class="back-office-report-table">
            <thead>
              <tr><th>Empleado</th><th>Sucursal</th><th>Marcajes</th><th>Total de horas</th></tr>
            </thead>
            <tbody>
              <tr v-for="row in hoursWorkedPageRows" :key="`${row.userId}-${row.storeId}`">
                <td>{{ row.name }}</td>
                <td>{{ row.storeName }}</td>
                <td>{{ row.entries }}</td>
                <td>{{ durationLabel(row.minutes) }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr><th colspan="2">Total</th><td>{{ hoursWorkedTotalEntries }}</td><td>{{ durationLabel(hoursWorkedTotalMinutes) }}</td></tr>
            </tfoot>
          </table>
        </div>
        <p v-if="hoursByEmployee.length === 0" class="back-office-data-empty">No hay horas registradas en el rango seleccionado.</p>
        <div v-if="hoursByEmployee.length > 0" class="back-office-summary-pagination">
          <label>
            Filas por página
            <BackOfficeSearchSelect v-model.number="hoursWorkedPageSize" @change="hoursWorkedPage = 1">
              <option :value="10">10</option>
              <option :value="25">25</option>
              <option :value="50">50</option>
            </BackOfficeSearchSelect>
          </label>
          <button type="button" :disabled="hoursWorkedPage <= 1" @click="hoursWorkedPage -= 1">Anterior</button>
          <span>Página {{ hoursWorkedPage }} de {{ hoursWorkedPageCount }}</span>
          <button type="button" :disabled="hoursWorkedPage >= hoursWorkedPageCount" @click="hoursWorkedPage += 1">Siguiente</button>
        </div>
      </template>
      <p class="back-office-data-note">{{ timeClock.scope === "store" ? "Los totales se agrupan por empleado y sucursal; incluyen todos los marcajes del filtro, no solo las filas visibles. Las entradas abiertas se calculan hasta la última actualización." : "El informe muestra únicamente tus marcajes en la sucursal activa. Las entradas abiertas se calculan hasta la última actualización." }}</p>
    </section>

    <section v-else-if="pageId === 'customer-database'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Base de clientes</h3><span>{{ filteredCustomers.length }} clientes</span></div>
        <div class="back-office-actions">
          <input ref="customerCsvInput" type="file" accept=".csv,text/csv" class="back-office-csv-input" @change="handleCustomerCsvChange">
          <button v-if="can('manage_customers')" type="button" class="back-office-action-secondary" @click="emit('exportCustomers')">Exportar CSV</button>
          <button v-if="can('import_customers')" type="button" class="back-office-action-secondary" @click="chooseCustomerCsv">Importar CSV</button>
          <button v-if="can('manage_customers')" type="button" class="back-office-action-primary" @click="emit('createCustomer')">Agregar cliente</button>
        </div>
      </div>
      <p v-if="customerDatabaseError" class="back-office-data-error" role="alert">{{ customerDatabaseError }}</p>
      <div v-for="customer in customerPageRows" :key="customer.id" class="back-office-data-row">
        <div>
          <b>{{ customer.name }}</b>
          <small>{{ customer.customerCode ? `Código ${customer.customerCode} · ` : "" }}{{ customer.email || "Sin correo" }} · {{ customer.phone || "Sin teléfono" }}</small>
          <small v-if="customer.address || customer.city || customer.state || customer.postalCode || customer.country">
            {{ [customer.address, customer.city, customer.state, customer.postalCode, customer.country].filter(Boolean).join(", ") }}
          </small>
          <small v-if="customer.note">{{ customer.note }}</small>
        </div>
        <span>{{ customer.points }} puntos</span>
        <div class="back-office-actions">
          <button v-if="can('manage_customers')" type="button" class="back-office-row-action" @click="emit('editCustomer', customer)">Editar</button>
          <button v-if="can('delete_customers')" type="button" class="back-office-row-action danger" @click="emit('archiveCustomer', customer)">Archivar</button>
        </div>
      </div>
      <p v-if="!customerDatabaseError && filteredCustomers.length === 0" class="back-office-data-empty">No hay clientes que coincidan con la búsqueda.</p>
      <div v-if="filteredCustomers.length > 0" class="back-office-summary-pagination">
        <label>
          Filas por página
          <BackOfficeSearchSelect v-model.number="customerPageSize" @change="customerPage = 1">
            <option :value="10">10</option>
            <option :value="25">25</option>
            <option :value="50">50</option>
          </BackOfficeSearchSelect>
        </label>
        <button type="button" :disabled="customerPage <= 1" @click="customerPage -= 1">Anterior</button>
        <span>Página {{ customerPage }} de {{ customerPageCount }}</span>
        <button type="button" :disabled="customerPage >= customerPageCount" @click="customerPage += 1">Siguiente</button>
      </div>
    </section>

    <section v-else-if="pageId === 'loyalty'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Programa de lealtad local</h3><span>{{ loyaltyConfig.enabled ? "Activo" : "Inactivo" }}</span></div>
        <button v-if="isAdmin" type="button" class="back-office-action-secondary" @click="emit('configureLoyalty')">Configurar lealtad</button>
      </div>
      <div class="back-office-data-row"><span>Acumulación</span><b>{{ loyaltyConfig.earn_points }} puntos por cada {{ money(loyaltyConfig.earn_amount, systemCurrency) }}</b></div>
      <div class="back-office-data-row"><span>Acumulación equivalente</span><b>{{ loyaltyEarnPercentage.toLocaleString("es-MX", { maximumFractionDigits: 2 }) }}% del importe de compra en puntos</b></div>
      <div class="back-office-data-row"><span>Canje</span><b>{{ loyaltyConfig.redeem_points }} puntos = {{ money(loyaltyConfig.redeem_amount, systemCurrency) }}</b></div>
      <div class="back-office-data-row"><span>Clientes con saldo de puntos</span><b>{{ loyaltyCustomersWithPoints.toLocaleString("es-MX") }} de {{ customers.length.toLocaleString("es-MX") }}</b></div>
      <div class="back-office-data-row"><span>Saldo neto agregado de puntos</span><b>{{ loyaltyTotalPoints.toLocaleString("es-MX") }}</b></div>
      <p class="back-office-data-note">Loyverse presenta el porcentaje de puntos ganados; aquí se configura su equivalente como puntos por importe y, además, el valor de canje. Las reversiones por reembolso quedan en el historial local.</p>
      <section class="back-office-count-history">
        <h4>Historial de puntos por cliente</h4>
        <p v-if="!can('manage_customers')" class="back-office-data-note">Tu rol no tiene permiso para consultar movimientos de puntos.</p>
        <template v-else>
          <div class="back-office-tax-rate-form">
            <label><span>Cliente</span>
              <BackOfficeSearchSelect v-model.number="loyaltyHistoryCustomerId" @change="emit('clearCustomerLoyalty')">
                <option :value="null">Selecciona un cliente</option>
                <option v-for="customer in loyaltyCustomerOptions" :key="customer.id" :value="customer.id">
                  {{ customer.name }} · {{ customer.points.toLocaleString("es-MX") }} puntos
                </option>
              </BackOfficeSearchSelect>
            </label>
            <button type="button" class="back-office-action-secondary" :disabled="loyaltyHistoryCustomerId === null || loyaltyHistoryLoading" @click="loadSelectedCustomerLoyalty">
              {{ loyaltyHistoryLoading ? "Cargando…" : "Consultar movimientos" }}
            </button>
          </div>
          <p v-if="loyaltyHistoryError" class="back-office-data-error" role="alert">{{ loyaltyHistoryError }}</p>
          <div v-if="loyaltyHistory" class="back-office-count-history">
            <h4>{{ loyaltyHistory.customer.name }} · saldo actual: {{ loyaltyHistory.customer.points.toLocaleString("es-MX") }} puntos</h4>
            <div v-for="movement in loyaltyHistory.movements" :key="movement.id" class="back-office-data-row">
              <span>{{ formatDate(movement.createdAt) }} · {{ loyaltyMovementLabel(movement.movementType) }}</span>
              <span>{{ movement.reason || "Sin motivo" }}</span>
              <b>{{ movement.points > 0 ? "+" : "" }}{{ movement.points.toLocaleString("es-MX") }} puntos</b>
              <small>Saldo tras el movimiento: {{ movement.balanceAfter.toLocaleString("es-MX") }}</small>
            </div>
            <p v-if="loyaltyHistory.movements.length === 0" class="back-office-data-empty">Este cliente todavía no tiene movimientos de puntos.</p>
            <p v-else class="back-office-data-note">Se muestran hasta 500 movimientos recientes.</p>
          </div>
        </template>
      </section>
    </section>

    <section v-else-if="pageId === 'stores'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Sucursales</h3><span>{{ filteredStores.length }} de {{ stores.length }} disponibles</span></div>
        <button v-if="isAdmin" type="button" class="back-office-action-primary" @click="emit('createStore')">Agregar sucursal</button>
      </div>
      <div v-for="store in filteredStores" :key="store.id" class="back-office-data-row">
        <b>{{ store.name }}</b><span>{{ store.address || "Domicilio no configurado" }}</span><strong>#{{ store.id }}</strong>
        <div v-if="isAdmin" class="back-office-actions">
          <button type="button" class="back-office-row-action" @click="emit('editStore', store)">Editar</button>
          <button type="button" class="back-office-row-action danger" @click="emit('archiveStore', store)">Archivar</button>
        </div>
      </div>
      <p v-if="filteredStores.length === 0" class="back-office-data-empty">{{ stores.length === 0 ? "No hay sucursales disponibles." : "No hay sucursales que coincidan con la búsqueda." }}</p>
    </section>

    <section v-else-if="pageId === 'settings-taxes'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Tasa de impuesto para nuevas ventas</h3><span>Configuración global · vigente: {{ (taxSettings.rate * 100).toLocaleString("es-MX") }}%</span></div>
      </div>
      <p v-if="taxSettings.error" class="back-office-data-error" role="alert">{{ taxSettings.error }}</p>
      <p v-if="taxSettings.loading" class="back-office-data-note">Cargando la tasa de impuesto…</p>
      <label v-if="isAdmin" class="back-office-report-store">
        <input
          type="checkbox"
          :checked="taxSettings.showRateInPos"
          :disabled="taxSettings.loading || taxSettings.actionLoading"
          @change="emit('saveTaxRateVisibility', !taxSettings.showRateInPos)"
        >
        <span>Mostrar la tasa de impuesto en Venta actual</span>
      </label>
      <p v-else class="back-office-data-note">La tasa de impuesto está {{ taxSettings.showRateInPos ? "visible" : "oculta" }} en Venta actual.</p>
      <p class="back-office-data-note">Esta opción solo controla si se muestra el porcentaje en el punto de venta; no modifica el cálculo del impuesto.</p>
      <div v-if="isAdmin" class="back-office-tax-rate-form">
        <label><span>Tasa porcentual (0–50%)</span><input v-model.number="taxRateDraft" type="number" min="0" max="50" step="0.01" :disabled="taxSettings.loading || taxSettings.actionLoading"></label>
        <button type="button" class="back-office-action-primary" :disabled="taxSettings.loading || taxSettings.actionLoading || !taxRateDraftValid || !taxRateDraftChanged" @click="saveTaxSettings">
          {{ taxSettings.actionLoading ? "Guardando…" : "Guardar tasa" }}
        </button>
      </div>
      <p v-else class="back-office-data-note">Solo un administrador puede cambiar la tasa global de impuesto.</p>
      <p class="back-office-data-note">La tasa configurada se aplica en el servidor a las nuevas ventas de todas las sucursales. Los importes de impuesto de tickets históricos no se recalculan.</p>
      <section class="back-office-count-history">
        <div class="back-office-data-card-heading">
          <div><h4>Impuestos definidos</h4><span>{{ filteredConfiguredTaxes.length }} de {{ (Array.isArray(taxSettings.taxes) ? taxSettings.taxes : []).length }} configurados</span></div>
          <button v-if="isAdmin" type="button" class="back-office-action-secondary" :disabled="taxSettings.actionLoading" @click="newTax">Agregar impuesto</button>
        </div>
        <div v-for="tax in filteredConfiguredTaxes" :key="tax.id" class="back-office-data-row">
          <b>{{ tax.name }}</b>
          <span>{{ (tax.rate * 100).toLocaleString("es-MX", { maximumFractionDigits: 4 }) }}% · {{ tax.type === "included" ? "Incluido en el precio" : "Agregado al precio" }}</span>
          <span>{{ tax.allStores ? "Todas las tiendas" : `${tax.storeIds.length} tienda(s)` }} · {{ tax.applyByOrderType ? "Depende del tipo de pedido" : "Todos los tipos de pedido" }}</span>
          <button v-if="isAdmin" type="button" class="back-office-row-action" :disabled="taxSettings.actionLoading" @click="editTax(tax)">Editar</button>
          <button v-if="isAdmin" type="button" class="back-office-row-action" :disabled="taxSettings.actionLoading" @click="emit('archiveTax', tax.id)">Retirar</button>
        </div>
        <p v-if="filteredConfiguredTaxes.length === 0" class="back-office-data-empty">{{ (Array.isArray(taxSettings.taxes) ? taxSettings.taxes : []).length === 0 ? "No hay impuestos nombrados configurados." : "No hay impuestos que coincidan con la búsqueda." }}</p>
      </section>
      <form v-if="taxFormOpen && isAdmin" class="back-office-count-history" @submit.prevent="saveTax">
        <h4>{{ taxDraft.id === null ? "Agregar impuesto" : "Editar impuesto" }}</h4>
        <div class="back-office-tax-rate-form">
          <label><span>Nombre</span><input v-model="taxDraft.name" type="text" maxlength="80" required :disabled="taxSettings.actionLoading"></label>
          <label><span>Tasa porcentual</span><input v-model.number="taxDraft.rate" type="number" min="0" max="50" step="0.01" required :disabled="taxSettings.actionLoading"></label>
          <label><span>Tipo</span>
            <BackOfficeSearchSelect v-model="taxDraft.type" :disabled="taxSettings.actionLoading">
              <option value="added">Agregado al precio</option>
              <option value="included">Incluido en el precio</option>
            </BackOfficeSearchSelect>
          </label>
          <label><span><input v-model="taxDraft.applyByOrderType" type="checkbox" :disabled="taxSettings.actionLoading"> Aplicación depende del tipo de pedido</span></label>
          <label><span><input v-model="taxDraft.allStores" type="checkbox" :disabled="taxSettings.actionLoading"> Disponible en todas las tiendas</span></label>
        </div>
        <fieldset v-if="taxDraft.applyByOrderType" class="back-office-report-stores">
          <legend>Tipos de pedido</legend>
          <label v-for="orderType in orderTypes" :key="orderType" class="back-office-report-store">
            <input v-model="taxDraft.orderTypes" type="checkbox" :value="orderType" :disabled="taxSettings.actionLoading">
            <span>{{ orderType }}</span>
          </label>
        </fieldset>
        <fieldset v-if="!taxDraft.allStores" class="back-office-report-stores">
          <legend>Tiendas</legend>
          <label v-for="store in stores" :key="store.id" class="back-office-report-store">
            <input v-model="taxDraft.storeIds" type="checkbox" :value="store.id" :disabled="taxSettings.actionLoading">
            <span>{{ store.name }}</span>
          </label>
        </fieldset>
        <div class="back-office-data-card-heading">
          <button type="button" class="back-office-action-secondary" :disabled="taxSettings.actionLoading" @click="taxFormOpen = false">Cancelar</button>
          <button type="submit" class="back-office-action-primary" :disabled="taxSettings.actionLoading || !taxDraftValid">{{ taxDraft.id === null ? "Guardar impuesto" : "Actualizar impuesto" }}</button>
        </div>
      </form>
      <section class="back-office-count-history">
        <h4>Impuestos históricos registrados</h4>
        <div v-for="row in salesByTax(sales)" :key="row.currency" class="back-office-data-row">
          <b>{{ row.currency }}</b><span>{{ row.quantity }} tickets</span><strong>{{ money(row.amount, row.currency) }}</strong>
        </div>
        <p v-if="salesByTax(sales).length === 0" class="back-office-data-empty">No hay impuestos registrados en los tickets cargados.</p>
      </section>
    </section>

    <section v-else-if="pageId === 'payment-methods'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Métodos de pago disponibles</h3><span>{{ paymentMethodOptions.filter(({ code }) => paymentMethods.enabled[code]).length + activeCustomPaymentMethodCount }} activos para esta sucursal</span></div>
        <button v-if="isAdmin" type="button" class="back-office-action-primary" :disabled="paymentMethods.loading || paymentMethods.actionLoading || !paymentMethodDraftChanged || !paymentMethodDraftValid" @click="savePaymentMethodSettings">
          {{ paymentMethods.actionLoading ? "Guardando…" : "Guardar métodos" }}
        </button>
      </div>
      <p v-if="paymentMethods.error" class="back-office-data-error" role="alert">{{ paymentMethods.error }}</p>
      <p v-if="paymentMethods.loading" class="back-office-data-note">Cargando configuración de métodos de pago…</p>
      <label v-for="option in filteredPaymentMethodOptions" :key="option.code" class="back-office-payment-method-option">
        <span class="back-office-payment-method-icon" aria-hidden="true">{{ option.icon }}</span>
        <span><b>{{ option.label }}</b><small>{{ option.description }}</small></span>
        <input v-model="paymentMethodDraft[option.code]" type="checkbox" :disabled="!isAdmin || paymentMethods.loading || paymentMethods.actionLoading">
      </label>
      <p v-if="filteredPaymentMethodOptions.length === 0" class="back-office-data-empty">No hay métodos de pago que coincidan con la búsqueda.</p>
      <p v-if="!isAdmin" class="back-office-data-note">Solo un administrador puede cambiar los métodos de pago globales. Los registros históricos no se modifican.</p>
      <p v-else-if="!paymentMethodDraftValid" class="back-office-data-error" role="alert">Mantén al menos un método de pago activo.</p>
      <p class="back-office-data-note">Los métodos integrados se habilitan globalmente. No configuran terminales ni cuentas externas; los pagos históricos se conservan.</p>
      <section class="back-office-count-history">
        <div class="back-office-data-card-heading">
          <div><h4>Métodos personalizados</h4><span>{{ filteredCustomPaymentMethods.length }} de {{ paymentMethods.customMethods.length }} · disponibilidad por sucursal</span></div>
          <button v-if="isAdmin" type="button" class="back-office-action-primary" :disabled="paymentMethods.loading || paymentMethods.actionLoading" @click="createCustomPaymentMethod">Añadir método</button>
        </div>
        <div v-for="method in filteredCustomPaymentMethods" :key="method.id" class="back-office-data-row">
          <div>
            <b>{{ method.name }}</b>
            <small>{{ method.type === "card" ? "Tarjeta" : method.type === "cheque" ? "Cheque" : "Otro" }} · {{ method.allStores ? "Todas las sucursales" : method.storeIds.map((id) => stores.find((store) => store.id === id)?.name || `Sucursal ${id}`).join(", ") }}</small>
          </div>
          <span>{{ method.active ? "Activo" : "Inactivo" }}</span>
          <button v-if="isAdmin" type="button" class="back-office-row-action" :disabled="paymentMethods.actionLoading" @click="editCustomPaymentMethod(method)">Editar</button>
        </div>
        <p v-if="filteredCustomPaymentMethods.length === 0" class="back-office-data-empty">{{ paymentMethods.customMethods.length === 0 ? "No hay métodos personalizados configurados." : "No hay métodos personalizados que coincidan con la búsqueda." }}</p>
        <p v-if="!isAdmin" class="back-office-data-note">Los métodos personalizados disponibles en esta sucursal son de solo lectura.</p>
        <form v-if="customPaymentMethodFormOpen && isAdmin" class="back-office-tax-rate-form" @submit.prevent="saveCustomPaymentMethod">
          <label><span>Nombre</span><input v-model="customPaymentMethodDraft.name" type="text" maxlength="60" required :disabled="paymentMethods.actionLoading"></label>
          <label><span>Tipo</span>
            <BackOfficeSearchSelect v-model="customPaymentMethodDraft.type" :disabled="paymentMethods.actionLoading">
              <option value="card">Tarjeta</option>
              <option value="cheque">Cheque</option>
              <option value="other">Otro</option>
            </BackOfficeSearchSelect>
          </label>
          <label class="back-office-payment-method-option">
            <span><b>Disponibilidad</b><small>Permite usarlo en todas las sucursales</small></span>
            <input v-model="customPaymentMethodDraft.allStores" type="checkbox" :disabled="paymentMethods.actionLoading">
          </label>
          <label v-if="!customPaymentMethodDraft.allStores" v-for="store in stores" :key="store.id" class="back-office-payment-method-option">
            <span><b>{{ store.name }}</b><small>{{ store.address || "Sucursal activa" }}</small></span>
            <input v-model="customPaymentMethodDraft.storeIds" type="checkbox" :value="store.id" :disabled="paymentMethods.actionLoading">
          </label>
          <label v-if="customPaymentMethodDraft.id !== null" class="back-office-payment-method-option">
            <span><b>Estado</b><small>Los métodos inactivos no aparecen en nuevas ventas</small></span>
            <input v-model="customPaymentMethodDraft.active" type="checkbox" :disabled="paymentMethods.actionLoading">
          </label>
          <p v-if="customPaymentMethodFormError" class="back-office-data-error" role="alert">{{ customPaymentMethodFormError }}</p>
          <div class="back-office-data-card-heading">
            <button type="button" class="back-office-row-action" :disabled="paymentMethods.actionLoading" @click="customPaymentMethodFormOpen = false">Cancelar</button>
            <button type="submit" class="back-office-action-primary" :disabled="paymentMethods.loading || paymentMethods.actionLoading || !customPaymentMethodFormValid">
              {{ paymentMethods.actionLoading ? "Guardando…" : customPaymentMethodDraft.id === null ? "Crear método" : "Guardar cambios" }}
            </button>
          </div>
        </form>
        <p class="back-office-data-note">Tarjeta, Cheque y Otro son categorías de registro; no conectan terminales, Zettle ni cuentas externas.</p>
      </section>
      <section class="back-office-count-history">
        <h4>Importes históricos registrados</h4>
        <div v-for="row in paymentMethodHistory" :key="`${row.currency}-${row.label}`" class="back-office-data-row">
          <b>{{ row.label }}</b><span>{{ row.transactions }} pagos · {{ row.currency }}</span><strong>{{ money(row.amount, row.currency) }}</strong>
        </div>
        <p v-if="paymentMethodHistory.length === 0" class="back-office-data-empty">No hay importes de pago registrados en los tickets cargados.</p>
      </section>
    </section>

    <section v-else-if="pageId === 'features'" class="back-office-data-card">
      <h3>Resumen de funciones locales</h3>
      <p class="back-office-data-note">Loyverse organiza estas capacidades por módulos, no en una página única de funciones. Este resumen describe el sistema local; el acceso a cada acción depende del rol y sus permisos.</p>
      <div v-for="feature in [
        {
          name: 'Punto de venta',
          status: 'Disponible',
          details: 'Registro de ventas, pagos, descuentos y tickets abiertos.'
        },
        {
          name: 'Artículos e inventario',
          status: 'Disponible',
          details: 'Catálogo, existencias, compras, transferencias, recuentos, producción y valoración.'
        },
        {
          name: 'Clientes',
          status: 'Disponible',
          details: 'Perfiles, contactos, códigos de cliente, notas e importación y exportación CSV.'
        },
        {
          name: 'Programa de lealtad',
          status: 'Configurable localmente',
          details: 'Admite acumulación y canje de puntos; el estado del programa se consulta en la sección Lealtad.'
        },
        {
          name: 'Personal e informes',
          status: 'Disponible',
          details: 'Empleados, permisos, asistencia, horas trabajadas e informes operativos.'
        },
        {
          name: 'Respaldos operativos',
          status: isAdmin ? 'Solo administradores' : 'Requiere administrador',
          details: 'Genera snapshots JSON por sucursal; no es una copia completa de la base ni una función de restauración.'
        },
        {
          name: 'Impresión',
          status: 'Disponible con configuración local',
          details: 'Usa el diálogo de impresión del sistema; los clientes Android/Windows y destinos de cocina requieren configuración o instalación aparte.'
        },
        {
          name: 'Integración con Loyverse',
          status: isAdmin ? 'Configurable por administrador' : 'Requiere administrador',
          details: 'Sincronización manual mediante OAuth; no escribe cambios en Loyverse.'
        },
        {
          name: 'Facturación y suscripciones',
          status: 'No disponible',
          details: 'El sistema local no administra planes, suscripciones ni cargos de servicio.'
        }
      ]" :key="feature.name" class="back-office-data-row">
        <div><b>{{ feature.name }}</b><small>{{ feature.details }}</small></div>
        <span>{{ feature.status }}</span>
      </div>
    </section>

    <section v-else-if="pageId === 'receipt-settings'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Configuración de recibos</h3><span>Plantilla por sucursal</span></div>
      </div>
      <p v-if="receiptSettings.error" class="back-office-data-error" role="alert">{{ receiptSettings.error }}</p>
      <div class="back-office-tax-rate-form">
        <label><span>Tienda</span>
          <BackOfficeSearchSelect v-model.number="receiptStoreIdDraft" :disabled="receiptSettings.loading || receiptSettings.actionLoading" @change="loadReceiptDraftStore">
            <option v-for="store in stores" :key="store.id" :value="store.id">{{ store.name }}</option>
          </BackOfficeSearchSelect>
        </label>
      </div>
      <div v-if="isAdmin" class="back-office-tax-rate-form">
        <label><span>Cabecera (máx. 500)</span><input v-model="receiptDraft.header" type="text" maxlength="500" :disabled="receiptSettings.loading || receiptSettings.actionLoading"></label>
        <label><span>Pie de página (máx. 500)</span><input v-model="receiptDraft.footer" type="text" maxlength="500" :disabled="receiptSettings.loading || receiptSettings.actionLoading"></label>
        <label><span>Idioma del recibo</span>
          <BackOfficeSearchSelect v-model="receiptDraft.language" :disabled="receiptSettings.loading || receiptSettings.actionLoading">
            <option value="es">Español</option>
            <option value="en">English</option>
          </BackOfficeSearchSelect>
        </label>
        <label><span><input v-model="receiptDraft.showCustomer" type="checkbox" :disabled="receiptSettings.loading || receiptSettings.actionLoading"> Mostrar información del cliente</span></label>
        <label><span><input v-model="receiptDraft.showNotes" type="checkbox" :disabled="receiptSettings.loading || receiptSettings.actionLoading"> Mostrar comentarios</span></label>
        <label><span><input v-model="receiptDraft.showQr" type="checkbox" :disabled="receiptSettings.loading || receiptSettings.actionLoading"> Mostrar código QR</span></label>
        <button type="button" class="back-office-action-primary" :disabled="receiptSettings.loading || receiptSettings.actionLoading || !receiptDraftValid" @click="saveReceiptSettings">
          {{ receiptSettings.actionLoading ? "Guardando…" : "Guardar recibo" }}
        </button>
      </div>
      <p v-else class="back-office-data-note">Solo un administrador puede cambiar la configuración del recibo.</p>
    </section>

    <section v-else-if="pageId === 'open-tickets'" class="back-office-data-card">
      <h3>Tickets abiertos</h3>
      <p v-if="openTicketsFeatureError" class="back-office-data-error" role="alert">{{ openTicketsFeatureError }}</p>
      <div class="back-office-data-row">
        <span>Función disponible en el TPV</span>
        <b>{{ openTicketsFeatureLoading ? "Cargando…" : openTicketsEnabled ? "Activada" : "Desactivada" }}</b>
        <button v-if="isAdmin" type="button" class="back-office-action-primary" :disabled="openTicketsFeatureLoading || openTicketsFeatureSaving" @click="emit('saveOpenTicketsFeature', !openTicketsEnabled)">
          {{ openTicketsFeatureSaving ? "Guardando…" : openTicketsEnabled ? "Desactivar" : "Activar" }}
        </button>
      </div>
      <p class="back-office-data-note">Loyverse permite guardar y editar pedidos antes de completar el pago. Los tickets locales están separados por sucursal y requieren el permiso <code>save_open_tickets</code>.</p>
      <p class="back-office-data-note">Al cobrar un ticket recuperado, el pedido guardado se elimina dentro de la misma transacción. Si la función se desactiva, no podrán crearse, listarse, editarse ni eliminarse tickets.</p>
    </section>

    <section v-else-if="pageId === 'printers'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Impresora de tickets</h3><span>{{ printerDeviceStatus.configured ? "Lista para impresión directa" : "Configuración del dispositivo" }}</span></div>
        <button type="button" class="back-office-action-secondary" @click="emit('refreshPrinterStatus')">Actualizar estado</button>
      </div>
      <div class="back-office-printer-status" :class="{ ready: printerDeviceStatus.configured, unavailable: !printerDeviceStatus.available }" role="status" aria-live="polite">
        <span class="back-office-printer-indicator" aria-hidden="true"></span>
        <div>
          <strong>{{ printerDeviceStatus.configured ? printerDeviceStatus.printerName : printerDeviceStatus.available ? "No hay impresora seleccionada" : "Impresión directa no disponible en este navegador" }}</strong>
          <small v-if="printerDeviceStatus.configured">
            {{ printerDeviceStatus.transport || "Impresora local" }}<template v-if="printerDeviceStatus.paperWidthMm"> · Papel de {{ printerDeviceStatus.paperWidthMm }} mm</template>
          </small>
          <small v-else>{{ printerDeviceStatus.message }}</small>
        </div>
      </div>
      <div class="back-office-actions">
        <button v-if="can('manage_printers')" type="button" class="back-office-action-primary" @click="emit('configurePrinter')">
          {{ printerDeviceStatus.available ? "Configurar impresora" : "Cómo activar impresión directa" }}
        </button>
        <button v-if="can('manage_printers')" type="button" class="back-office-action-secondary" :disabled="!printerDeviceStatus.configured" @click="emit('printTestReceipt')">Imprimir ticket de prueba</button>
      </div>
      <div class="back-office-printer-guidance">
        <strong>Antes de usar en caja</strong>
        <p>En Android, empareja la impresora Bluetooth o conéctala por USB OTG para envío directo. También puedes habilitar RawBT u otro servicio en Ajustes de impresión Android y elegirlo en Pandemana Print POS; esa ruta abre el diálogo nativo. Chrome estándar no puede enviar trabajos silenciosos a una impresora local.</p>
        <p>La impresora y el ancho del papel se guardan en este dispositivo, no en la sucursal. Cada terminal debe configurarse y probarse por separado. El contenido del recibo se modifica en <b>Configuración → Recibo</b>.</p>
      </div>
      <section class="back-office-printer-app" aria-labelledby="back-office-printer-app-title">
        <div class="back-office-data-card-heading">
          <div><h3 id="back-office-printer-app-title">Pandemana Print POS para Android</h3><span>Aplicación nativa para impresión directa</span></div>
          <button type="button" class="back-office-action-secondary" :disabled="printerAppLoading" @click="emit('loadPrinterAppReleases')">{{ printerAppLoading ? "Consultando…" : "Actualizar" }}</button>
        </div>
        <p v-if="printerAppError" class="back-office-data-error" role="alert">{{ printerAppError }}</p>
        <a
          v-for="release in printerAppReleases.filter(entry => entry.platform === 'android')"
          :key="release.id"
          class="back-office-printer-app-download"
          :href="release.downloadUrl"
        >
          <span><b>{{ release.channel === "pilot" ? "Descargar APK piloto" : "Descargar APK" }} · versión {{ release.version }}</b><small>{{ release.fileName }} · {{ release.minOs }} · {{ (release.fileSizeBytes / 1024 / 1024).toFixed(1) }} MB</small></span>
          <strong aria-hidden="true">↓</strong>
        </a>
        <p v-if="!printerAppLoading && !printerAppError && !printerAppReleases.some(entry => entry.platform === 'android')" class="back-office-data-note">
          Aún no hay un APK Android firmado publicado para descargar. La app fuente está en el proyecto, pero se requiere un APK de producción firmado y probado antes de publicarlo aquí.
        </p>
        <p v-if="printerAppReleases.some(entry => entry.platform === 'android')" class="back-office-data-note">
          Descarga el APK en la tableta y ábrelo para instalarlo. Android puede solicitar autorización para instalar aplicaciones desde esta fuente; confirma solo si reconoces este paquete.
        </p>
        <p v-if="printerAppReleases.some(entry => entry.platform === 'android' && entry.channel === 'pilot')" class="back-office-data-note">
          El piloto es una compilación debug para pruebas, no una versión de producción. Se instala como una app separada y no sustituye la versión estable.
        </p>
      </section>
    </section>

    <section v-else-if="pageId === 'app-logs' && isAdmin" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Errores de la app</h3><span>{{ filteredAppErrorLogs.length }} de {{ appErrorLogs.length }} registros recientes</span></div>
        <button type="button" class="back-office-action-secondary" :disabled="appErrorLogsLoading" @click="emit('loadAppErrorLogs')">
          {{ appErrorLogsLoading ? "Consultando…" : "Actualizar" }}
        </button>
      </div>
      <p class="back-office-data-note">Se recopilan excepciones de Vue, errores JavaScript, rechazos no controlados y fallos de carga o impresión Android. Se conservan hasta 90 días.</p>
      <p v-if="appErrorLogsError" class="back-office-data-error" role="alert">{{ appErrorLogsError }}</p>
      <p v-else-if="appErrorLogsLoading" class="back-office-data-note" role="status">Cargando logs…</p>
      <p v-else-if="appErrorLogs.length === 0" class="back-office-data-note">No hay errores registrados.</p>
      <div v-else class="back-office-app-error-list">
        <article v-for="entry in filteredAppErrorLogs" :key="entry.id" class="back-office-app-error">
          <header>
            <div><strong>{{ entry.source }}</strong><span>{{ entry.platform === "android" ? "Android" : "Web" }}</span></div>
            <time :datetime="entry.createdAt">{{ new Date(entry.createdAt).toLocaleString() }}</time>
          </header>
          <p>{{ entry.message }}</p>
          <small>{{ entry.userName || "Usuario no disponible" }} · {{ entry.storeName || "Sucursal no disponible" }}</small>
          <details v-if="entry.stack">
            <summary>Ver traza</summary>
            <pre>{{ entry.stack }}</pre>
          </details>
        </article>
      </div>
      <p v-if="!appErrorLogsLoading && appErrorLogs.length > 0 && filteredAppErrorLogs.length === 0" class="back-office-data-empty">No hay registros que coincidan con la búsqueda.</p>
    </section>

    <section v-else-if="pageId === 'kitchen-printers'" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Impresoras de cocina</h3><span>{{ kitchenPrintersDraft.length }} destinos configurados</span></div>
        <button v-if="can('manage_printers')" type="button" class="back-office-action-secondary" :disabled="kitchenPrintersDraft.length >= 8" @click="addKitchenPrinter">Agregar destino</button>
      </div>
      <p v-if="kitchenPrintersError" class="back-office-data-error" role="alert">{{ kitchenPrintersError }}</p>
      <div v-for="(printer, index) in kitchenPrintersDraft" :key="index" class="back-office-config-line">
        <label><span>Nombre de impresora</span><input v-model="printer.name" type="text" maxlength="60" placeholder="Cocina"></label>
        <label><span>Categoría (opcional)</span>
          <BackOfficeSearchSelect v-model="printer.categoryName">
            <option :value="null">Todas las categorías</option>
            <option v-for="category in categories" :key="category" :value="category">{{ category }}</option>
          </BackOfficeSearchSelect>
        </label>
        <button v-if="can('manage_printers')" type="button" class="back-office-row-action danger" @click="kitchenPrintersDraft.splice(index, 1)">Quitar</button>
        <button v-if="printer.name.trim()" type="button" class="back-office-row-action" @click="emit('testKitchenPrinter', printer)">Probar impresión</button>
      </div>
      <div v-if="can('manage_printers')" class="back-office-actions">
        <button type="button" class="back-office-action-primary" :disabled="kitchenPrintersSaving" @click="saveKitchenPrintersDraft">{{ kitchenPrintersSaving ? "Guardando…" : "Guardar impresoras" }}</button>
      </div>
      <p class="back-office-data-note">La comanda genera un formato sin precios y permite filtrar por categoría. Como este navegador no controla directamente colas físicas ni protocolos ESC/POS, la impresión abre el diálogo del sistema: selecciona allí el dispositivo configurado. No se envía en segundo plano.</p>
    </section>

    <section v-else-if="pageId === 'order-type'" class="back-office-data-card">
      <h3>Tipos de pedido</h3>
      <p class="back-office-data-note">Separa pedidos para mostrador, consumo local, entrega u otros flujos. El tipo elegido queda guardado en cada ticket completado.</p>
      <label class="back-office-config-field"><span>Tipos disponibles, separados por comas (1–8)</span><input v-model="orderTypesDraft" type="text" maxlength="260" :disabled="!can('manage_order_types')"></label>
      <p v-if="orderTypeSettingsError" class="back-office-data-error" role="alert">{{ orderTypeSettingsError }}</p>
      <div v-if="can('manage_order_types')" class="back-office-actions">
        <button type="button" class="back-office-action-primary" :disabled="orderTypeSettingsSaving" @click="saveOrderTypesDraft">
          {{ orderTypeSettingsSaving ? "Guardando…" : "Guardar tipos de pedido" }}
        </button>
      </div>
      <p v-else class="back-office-data-note">Tu rol no tiene permiso para cambiar estos ajustes.</p>
    </section>

    <section v-else-if="pageId === 'pos-devices'" class="back-office-data-card">
      <h3>Dispositivos TPV</h3>
      <p v-if="posSessionsError" class="back-office-data-error" role="alert">{{ posSessionsError }}</p>
      <p v-if="posSessionsLoading" class="back-office-data-note">Cargando sesiones de dispositivos…</p>
      <template v-else>
        <div v-if="isAdmin" class="back-office-actions">
          <button type="button" class="back-office-action-secondary" :disabled="posSessionsActionLoading" @click="emit('revokeOtherPosSessions')">Cerrar demás sesiones</button>
          <button type="button" class="back-office-action-secondary" :disabled="posSessionsLoading" @click="emit('loadPosSessions')">Actualizar</button>
        </div>
        <div v-for="session in filteredPosSessions" :key="session.id" class="back-office-data-row">
          <b>{{ session.displayName }}{{ session.current ? " · Esta sesión" : "" }}</b>
          <span>{{ session.userName }} ({{ session.username }})</span>
          <span>{{ session.storeName || "Sucursal no registrada" }}</span>
          <small>Creada: {{ session.createdAt ? formatDate(session.createdAt) : "No registrada" }} · Última actividad: {{ session.lastSeenAt ? formatDate(session.lastSeenAt) : "No registrada" }}</small>
          <small>Expira: {{ formatDate(session.expiresAt) }}</small>
          <button v-if="isAdmin && !session.current" type="button" class="back-office-row-action" :disabled="posSessionsActionLoading" @click="emit('revokePosSession', session.id)">Cerrar sesión</button>
        </div>
        <p v-if="filteredPosSessions.length === 0" class="back-office-data-empty">{{ posSessions.length === 0 ? "No hay sesiones activas de dispositivos." : "No hay sesiones que coincidan con la búsqueda." }}</p>
      </template>
      <p v-if="!isAdmin" class="back-office-data-note">Solo los administradores pueden consultar o cerrar sesiones de dispositivos.</p>
      <p class="back-office-data-note">Estas entradas representan sesiones web iniciadas en el TPV o Back Office. No equivalen a una vinculación física de hardware ni sustituyen la configuración de impresoras.</p>
    </section>

    <LoyverseIntegrationPanel v-else-if="pageId === 'loyverse-sync'" :is-admin="isAdmin" />

    <McpApprovalsPanel v-else-if="pageId === 'mcp-approvals'" :is-admin="isAdmin" />
    <McpMetricsPanel v-else-if="pageId === 'mcp-metrics' && isAdmin" />

    <section v-else-if="pageId === 'demo-products' && canManageDemoProducts" class="back-office-data-card">
      <div class="back-office-data-card-heading">
        <div><h3>Productos de prueba</h3><span>{{ activeDemoProducts.length }} activos</span></div>
        <button
          type="button"
          class="back-office-action-secondary"
          :disabled="props.demoProductsActionLoading || activeDemoProducts.length === 0"
          @click="confirmClearDemoProducts"
        >
          {{ props.demoProductsActionLoading ? "Retirando…" : "Limpiar productos de prueba" }}
        </button>
      </div>
      <p class="back-office-data-note">
        Los productos demo se muestran en el TPV para probar la cuenta. Al limpiarlos se retiran del catálogo activo; las ventas y los movimientos previos se conservan.
      </p>
      <p v-if="props.demoProductsActionError" class="back-office-data-error" role="alert">{{ props.demoProductsActionError }}</p>
      <p v-if="activeDemoProducts.length === 0" class="back-office-data-empty">
        No hay productos de prueba activos. Puedes comenzar a cargar el catálogo real.
      </p>
    </section>

    <section v-else class="back-office-data-card">
      <h3>{{ pageId }}</h3>
      <p class="back-office-data-note">No hay una fuente de datos local para esta vista.</p>
    </section>
  </div>
</template>

<style scoped>
.back-office-data {
  margin-top: 20px;
}

.back-office-filter-guide {
  display: grid;
  gap: 12px;
  margin-bottom: 12px;
  padding: 14px 16px;
  border: 1px solid #cfe4e1;
  border-radius: 10px;
  background: linear-gradient(120deg, #f3fbf9, #fff 68%);
}

.back-office-filter-guide header > div {
  display: grid;
  gap: 4px;
}

.back-office-filter-guide header span {
  color: var(--green-dark);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.back-office-filter-guide header strong {
  color: var(--ink);
  font-size: 12px;
  font-weight: 600;
}

.back-office-filter-guide ol {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.back-office-filter-guide li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  padding: 9px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fff;
}

.back-office-filter-guide li > span {
  display: grid;
  flex: 0 0 22px;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--green-light);
  color: var(--green-dark);
  font-size: 11px;
  font-weight: 700;
}

.back-office-filter-guide li div {
  display: grid;
  gap: 2px;
}

.back-office-filter-guide li b {
  color: var(--ink);
  font-size: 11px;
}

.back-office-filter-guide li small {
  color: var(--muted);
  font-size: 10px;
  line-height: 1.4;
}

.back-office-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 10px;
  margin-bottom: 14px;
}

.back-office-filters label {
  display: grid;
  gap: 5px;
  color: var(--muted);
  font-size: 11px;
}

.back-office-filters input,
.back-office-filters select {
  min-height: 36px;
  padding: 7px 9px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  font: inherit;
}

.back-office-summary-presets,
.back-office-summary-chart-controls,
.back-office-summary-table-actions,
.back-office-summary-pagination {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
}

.back-office-summary-presets button,
.back-office-summary-pagination button {
  min-height: 32px;
  padding: 5px 9px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  cursor: pointer;
  font: inherit;
  font-size: 11px;
}

.back-office-summary-pagination button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.back-office-summary-pagination input {
  width: 64px;
  min-height: 32px;
  padding: 5px 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  font: inherit;
  font-size: 11px;
}

.back-office-sales-period-navigation {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin: 8px 0 12px;
  color: var(--muted);
  font-size: 11px;
}

.back-office-sales-period-navigation button {
  min-height: 30px;
  padding: 4px 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  cursor: pointer;
  font: inherit;
}

.back-office-sales-period-navigation button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.back-office-summary-chart-controls label,
.back-office-summary-pagination label {
  display: grid;
  gap: 4px;
  color: var(--muted);
  font-size: 10px;
}

.back-office-summary-chart-controls select,
.back-office-summary-pagination select {
  min-height: 32px;
  padding: 5px 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  font: inherit;
  font-size: 11px;
}

.back-office-summary-columns {
  position: relative;
  z-index: 1;
  color: var(--ink);
  font-size: 11px;
}

.back-office-summary-columns summary {
  min-height: 30px;
  padding: 7px 9px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  cursor: pointer;
  list-style: none;
}

.back-office-summary-columns[open] {
  display: grid;
  gap: 7px;
  min-width: 180px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: #fff;
  box-shadow: 0 6px 18px #1725151a;
}

.back-office-summary-columns[open] summary {
  border: 0;
  padding: 0 0 5px;
}

.back-office-summary-columns label {
  display: flex;
  align-items: center;
  gap: 6px;
}

.back-office-summary-columns input {
  accent-color: var(--green);
}

.back-office-summary-pagination {
  justify-content: flex-end;
  margin-top: 12px;
  color: var(--muted);
  font-size: 11px;
}

.back-office-search input {
  width: min(250px, 60vw);
}

.back-office-data-section {
  display: grid;
  gap: 14px;
}

.back-office-page-overview {
  margin-bottom: 14px;
  padding: 14px;
}

.back-office-page-overview-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 9px;
}

.back-office-page-overview-facts article {
  display: grid;
  min-width: 0;
  gap: 5px;
  padding: 11px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: #fbfcfb;
}

.back-office-page-overview-facts span,
.back-office-page-overview-facts small {
  color: var(--muted);
  font-size: 11px;
}

.back-office-page-overview-facts strong {
  overflow-wrap: anywhere;
  font-size: 15px;
}

.back-office-data-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
}

.back-office-data-metrics article {
  display: flex;
  min-height: 95px;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fff;
}

.back-office-data-metrics span,
.back-office-data-metrics small,
.back-office-data-card-heading span,
.back-office-data-row small,
.back-office-record small,
.back-office-data-note {
  color: var(--muted);
  font-size: 11px;
}

.back-office-data-metrics strong {
  font-size: 17px;
}

.back-office-data-card {
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 1px 3px rgb(25 40 30 / 4%);
}

.back-office-data-card h3 {
  margin: 0 0 12px;
  font-size: 14px;
}

.back-office-data-card-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
  padding-bottom: 9px;
  border-bottom: 1px solid var(--line);
}

.back-office-data-card-heading h3 {
  margin: 0;
}

.back-office-app-error-list {
  display: grid;
  gap: 10px;
  margin-top: 12px;
}

.back-office-app-error {
  padding: 13px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fbfcfb;
}

.back-office-app-error header,
.back-office-app-error header>div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.back-office-app-error header>div {
  justify-content: flex-start;
}

.back-office-app-error header span,
.back-office-app-error time,
.back-office-app-error small {
  color: var(--muted);
  font-size: 11px;
}

.back-office-app-error p {
  margin: 10px 0;
  overflow-wrap: anywhere;
  font-size: 13px;
}

.back-office-app-error pre {
  max-height: 220px;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 11px;
}

.back-office-printer-status {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  margin: 14px 0;
  padding: 14px;
  border: 1px solid #ead8c9;
  border-radius: 9px;
  background: #fff8f3;
}

.back-office-printer-status.ready {
  border-color: #d7e8d2;
  background: #f5faf2;
}

.back-office-printer-status.unavailable {
  border-color: #e3e5e3;
  background: #f7f8f7;
}

.back-office-printer-indicator {
  width: 10px;
  height: 10px;
  flex: 0 0 10px;
  margin-top: 4px;
  border-radius: 50%;
  background: #d47a43;
}

.back-office-printer-status.ready .back-office-printer-indicator {
  background: #4a9b50;
}

.back-office-printer-status.unavailable .back-office-printer-indicator {
  background: #929a93;
}

.back-office-printer-status>div {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.back-office-printer-status strong {
  overflow-wrap: anywhere;
  color: var(--ink);
  font-size: 13px;
}

.back-office-printer-status small,
.back-office-printer-guidance p {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.55;
}

.back-office-printer-guidance {
  margin-top: 18px;
  padding: 13px 14px;
  border-left: 3px solid #e85a2d;
  border-radius: 0 8px 8px 0;
  background: #fffaf7;
}

.back-office-printer-guidance strong {
  color: var(--ink);
  font-size: 12px;
}

.back-office-printer-guidance p {
  margin: 7px 0 0;
}

.back-office-printer-app {
  margin-top: 18px;
  padding-top: 15px;
  border-top: 1px solid var(--line);
}

.back-office-printer-app-download {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 12px 0;
  padding: 14px;
  border: 1px solid #d7e8d2;
  border-radius: 9px;
  background: #f5faf2;
  color: var(--ink);
  text-decoration: none;
}

.back-office-printer-app-download>span {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.back-office-printer-app-download b {
  color: #315a35;
  font-size: 13px;
}

.back-office-printer-app-download small {
  color: var(--muted);
  overflow-wrap: anywhere;
}

.back-office-printer-app-download>strong {
  color: #315a35;
  font-size: 20px;
}

.back-office-transfer-filters {
  padding: 11px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fbfcfb;
}

.back-office-transfer-table-wrap,
.back-office-transfer-detail-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 8px;
}

.back-office-transfer-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11px;
  white-space: nowrap;
}

.back-office-transfer-table th,
.back-office-transfer-table td {
  padding: 10px 9px;
  border-bottom: 1px solid var(--line);
  text-align: left;
  vertical-align: middle;
}

.back-office-transfer-table th {
  background: #f6f8f6;
  color: var(--muted);
  font-size: 10px;
  font-weight: 600;
}

.back-office-employee-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 10px;
  margin: 8px 0 12px;
}

.back-office-employee-filters label {
  display: grid;
  min-width: 150px;
  gap: 4px;
  color: var(--muted);
  font-size: 11px;
}

.back-office-employee-filters select {
  min-height: 34px;
  padding: 5px 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  font: inherit;
}

.back-office-employee-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 8px;
}

.back-office-employee-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.back-office-employee-table th,
.back-office-employee-table td {
  padding: 10px 9px;
  border-bottom: 1px solid var(--line);
  text-align: left;
  vertical-align: middle;
}

.back-office-employee-table th {
  background: #f6f8f6;
  color: var(--muted);
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
}

.back-office-employee-table td:nth-child(2),
.back-office-employee-table td:nth-child(4) {
  overflow-wrap: anywhere;
}

.back-office-employee-table td:last-child {
  min-width: 150px;
}

.back-office-employee-active,
.back-office-employee-inactive {
  display: inline-block;
  padding: 3px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
}

.back-office-employee-active {
  background: #e8f3e5;
  color: #35582d;
}

.back-office-employee-inactive {
  background: #f2eeee;
  color: #6a5555;
}

.back-office-valuation-filters label {
  display: grid;
  gap: 3px;
  color: var(--muted);
  font-size: 10px;
  text-align: left;
}

.back-office-valuation-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 8px;
}

.back-office-valuation-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11px;
  white-space: nowrap;
}

.back-office-valuation-table th,
.back-office-valuation-table td {
  padding: 10px 9px;
  border-bottom: 1px solid var(--line);
  text-align: right;
  vertical-align: middle;
}

.back-office-valuation-table th:first-child,
.back-office-valuation-table td:first-child {
  min-width: 190px;
  text-align: left;
  white-space: normal;
}

.back-office-valuation-table th {
  background: #f6f8f6;
  color: var(--muted);
  font-size: 10px;
  font-weight: 600;
}

.back-office-valuation-table td small {
  display: block;
  margin-top: 3px;
  color: var(--muted);
  font-size: 10px;
}

.back-office-valuation-pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 10px;
  color: var(--muted);
  font-size: 11px;
}

.back-office-transfer-table tbody tr:last-child td {
  border-bottom: 0;
}

.back-office-transfer-table tbody tr:hover {
  background: #fbfcfb;
}

.back-office-transfer-table td:first-child small {
  display: block;
  margin-top: 3px;
  color: var(--muted);
}

.back-office-transfer-detail-link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--green-dark);
  font-weight: 700;
  text-decoration: underline;
}

.back-office-status {
  display: inline-flex;
  min-height: 23px;
  align-items: center;
  padding: 4px 8px;
  border-radius: 999px;
  background: #eef1ef;
  color: #59615e;
  font-size: 10px;
  font-weight: 700;
}

.back-office-status.status-dispatched,
.back-office-status.status-partially_received {
  background: #fff4dc;
  color: #8a6413;
}

.back-office-status.status-received {
  background: var(--green-light);
  color: var(--green-dark);
}

.back-office-status.status-cancelled {
  background: #faeaea;
  color: #963e38;
}

.back-office-transfer-pagination {
  justify-content: flex-end;
  margin-top: 12px;
}

.back-office-transfer-pagination select,
.back-office-transfer-pagination input {
  min-height: 30px;
  padding: 4px 7px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: #fff;
  color: var(--ink);
  font: inherit;
}

.back-office-transfer-pagination input {
  width: 58px;
}

.back-office-transfer-error {
  color: #a33832;
  font-size: 12px;
}

.back-office-transfer-detail-backdrop {
  position: fixed;
  inset: 0;
  z-index: 110;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  background: #17201c70;
}

.back-office-transfer-detail {
  width: min(940px, 100%);
  max-height: min(88vh, 850px);
  overflow: auto;
  padding: 18px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 20px 60px #0003;
}

.back-office-transfer-detail > header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}

.back-office-transfer-detail > header p,
.back-office-transfer-detail > header h3 {
  margin: 0;
}

.back-office-transfer-detail > header p,
.back-office-transfer-detail-meta span {
  color: var(--muted);
  font-size: 11px;
}

.back-office-transfer-detail > header h3 {
  margin-top: 4px;
  font-size: 18px;
}

.back-office-transfer-detail > header button {
  width: 34px;
  height: 34px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  font-size: 22px;
}

.back-office-transfer-detail-meta {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(155px, 1fr));
  gap: 10px;
  margin-bottom: 18px;
}

.back-office-transfer-detail-meta > div {
  display: grid;
  gap: 5px;
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: #fbfcfb;
}

.back-office-transfer-detail-meta b {
  overflow-wrap: anywhere;
  font-size: 12px;
}

.back-office-transfer-detail-meta .back-office-transfer-detail-notes {
  grid-column: 1 / -1;
}

.back-office-transfer-detail h4 {
  margin: 0 0 9px;
  font-size: 13px;
}

.back-office-transfer-detail-table input {
  width: 100px;
  min-height: 32px;
  padding: 4px 7px;
  border: 1px solid var(--line);
  border-radius: 5px;
}

.back-office-transfer-detail footer {
  margin-top: 14px;
}

.back-office-data-row,
.back-office-record {
  display: grid;
  grid-template-columns: minmax(120px, 1fr) minmax(100px, 1fr) auto;
  align-items: center;
  gap: 12px;
  min-height: 42px;
  padding: 8px 0;
  border-top: 1px solid var(--line);
  font-size: 12px;
}

.back-office-category-row {
  grid-template-columns: 16px minmax(0, 1fr) auto;
}

.back-office-category-color {
  width: 14px;
  height: 14px;
  border: 1px solid #0002;
  border-radius: 50%;
}

.back-office-sales-chart {
  margin-top: 10px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fbfcfb;
}

.back-office-sales-chart-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
  font-size: 12px;
}

.back-office-sales-chart-heading span {
  color: var(--muted);
  font-size: 11px;
}

.back-office-sales-chart-scroll {
  overflow-x: auto;
  padding-bottom: 3px;
}

.back-office-sales-chart-columns {
  display: grid;
  width: 100%;
  min-width: 560px;
  height: 176px;
  grid-template-columns: repeat(14, minmax(28px, 1fr));
  align-items: end;
  gap: 6px;
}

.back-office-sales-chart-column {
  display: grid;
  min-width: 0;
  height: 100%;
  grid-template-rows: minmax(0, 1fr) 16px 14px;
  align-items: end;
  gap: 3px;
  text-align: center;
}

.back-office-sales-chart-bar-area {
  display: flex;
  min-height: 0;
  align-items: end;
  justify-content: center;
  border-bottom: 1px solid #dfe5df;
  background: repeating-linear-gradient(
    to top,
    transparent 0,
    transparent calc(33.333% - 1px),
    #edf0ed calc(33.333% - 1px),
    #edf0ed 33.333%
  );
}

.back-office-sales-chart-bar-area span {
  position: absolute;
  bottom: 0;
  width: min(24px, 70%);
  min-height: 2px;
  border-radius: 4px 4px 0 0;
  background: linear-gradient(180deg, #70aa5d, #4e8f3d);
}

.back-office-sales-chart-bar-area {
  position: relative;
}

.back-office-sales-chart-plot {
  position: relative;
  min-width: 560px;
  height: 176px;
}

.back-office-sales-chart-bar-area.has-negative {
  background: linear-gradient(to top, #eef1ee 49.5%, #aeb8ae 49.5%, #aeb8ae 50.5%, #eef1ee 50.5%);
}

.back-office-sales-chart-bar-area span.negative {
  top: 50%;
  bottom: auto;
  border-radius: 0 0 4px 4px;
  background: linear-gradient(180deg, #d98576, #b94c3e);
}

.back-office-sales-chart-area {
  position: absolute;
  inset: 0 0 32px;
  width: 100%;
  height: calc(100% - 32px);
  overflow: visible;
}

.back-office-sales-chart-area polygon {
  fill: #70aa5d2e;
}

.back-office-sales-chart-area polyline {
  fill: none;
  stroke: #4e8f3d;
  stroke-width: 1.7;
  vector-effect: non-scaling-stroke;
}

.back-office-item-sales-line {
  position: absolute;
  inset: 0 0 31px;
  width: 100%;
  height: calc(100% - 31px);
  overflow: visible;
  background: repeating-linear-gradient(
    to top,
    transparent 0,
    transparent calc(33.333% - 1px),
    #edf0ed calc(33.333% - 1px),
    #edf0ed 33.333%
  );
}

.back-office-item-sales-line polyline {
  fill: none;
  stroke: #4e8f3d;
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}

.back-office-item-sales-line circle {
  fill: #4e8f3d;
  stroke: #fff;
  stroke-width: 0.7;
  vector-effect: non-scaling-stroke;
}

.back-office-item-sales-line-labels {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  display: grid;
  height: 28px;
  align-items: center;
  gap: 6px;
}

.back-office-item-sales-line-labels > div {
  display: grid;
  min-width: 0;
  gap: 2px;
  text-align: center;
}

.back-office-item-sales-line-labels time,
.back-office-item-sales-line-labels small {
  overflow: hidden;
  color: var(--muted);
  font-size: 9px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.back-office-item-sales-pie-layout {
  display: grid;
  min-height: 176px;
  grid-template-columns: 180px minmax(200px, 1fr);
  align-items: center;
  gap: 20px;
  padding: 8px 12px;
}

.back-office-item-sales-pie {
  width: 160px;
  height: 160px;
  border: 1px solid #fff;
  border-radius: 50%;
}

.back-office-item-sales-pie-legend {
  display: grid;
  gap: 7px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.back-office-item-sales-pie-legend li {
  display: grid;
  grid-template-columns: 10px minmax(80px, 1fr) auto;
  align-items: center;
  gap: 7px;
  font-size: 11px;
}

.back-office-item-sales-pie-legend li > span {
  width: 10px;
  height: 10px;
  border-radius: 2px;
}

.back-office-item-sales-pie-legend small {
  color: var(--muted);
  font-size: 10px;
}

.back-office-item-sales-pie-legend .back-office-data-empty {
  display: block;
}

.back-office-sales-chart-area-labels {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  display: grid;
  width: 100%;
  height: 28px;
  grid-template-columns: repeat(var(--chart-days, 14), minmax(28px, 1fr));
  align-items: center;
  gap: 6px;
}

.back-office-sales-chart-area-labels > div {
  display: grid;
  min-width: 0;
  gap: 2px;
  text-align: center;
}

.back-office-sales-chart-area-labels time,
.back-office-sales-chart-area-labels small {
  overflow: hidden;
  color: var(--muted);
  font-size: 9px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.back-office-sales-chart-column time {
  overflow: hidden;
  color: var(--muted);
  font-size: 10px;
  white-space: nowrap;
}

.back-office-sales-chart-column small {
  overflow: hidden;
  color: #68716b;
  font-size: 9px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.back-office-data-row > .back-office-actions,
.back-office-record > .back-office-actions {
  grid-column: 1 / -1;
  justify-self: end;
}

.back-office-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.back-office-data-card-heading .back-office-actions select {
  min-height: 30px;
  padding: 5px 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  font: inherit;
  font-size: 11px;
}

.back-office-action-primary,
.back-office-action-secondary,
.back-office-row-action {
  min-height: 34px;
  padding: 6px 11px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: #fff;
  color: var(--ink);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
}

.back-office-action-primary {
  border-color: var(--green);
  background: var(--green);
  color: #fff;
  font-weight: 600;
}

.back-office-action-primary:hover {
  border-color: var(--green-dark);
  background: var(--green-dark);
}

.back-office-action-primary:disabled,
.back-office-action-secondary:disabled,
.back-office-row-action:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.back-office-payment-method-option {
  display: grid;
  grid-template-columns: 38px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 11px 0;
  border-top: 1px solid var(--line);
  cursor: pointer;
}

.back-office-payment-method-option > span:nth-child(2) {
  display: grid;
  gap: 4px;
}

.back-office-payment-method-option small {
  color: var(--muted);
  font-size: 11px;
}

.back-office-payment-method-icon {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border-radius: 7px;
  background: var(--green-light);
  color: var(--green-dark);
  font-weight: 700;
}

.back-office-payment-method-option input {
  width: 18px;
  height: 18px;
  accent-color: var(--green);
}

.back-office-tax-rate-form {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 10px;
  margin: 12px 0;
}

.back-office-tax-rate-form label {
  display: grid;
  gap: 5px;
  color: var(--muted);
  font-size: 11px;
}

.back-office-tax-rate-form input {
  min-height: 36px;
  width: 150px;
  padding: 7px 9px;
  border: 1px solid var(--line);
  border-radius: 6px;
  color: var(--ink);
  font: inherit;
}

.back-office-action-secondary:hover,
.back-office-row-action:hover {
  background: var(--green-light);
  color: var(--green-dark);
}

.back-office-data :deep(.back-office-action-primary),
.back-office-data :deep(.back-office-action-secondary),
.back-office-data :deep(.back-office-row-action) {
  min-height: 34px;
  padding: 6px 11px;
  border-radius: 4px;
  font-size: 12px;
}

.back-office-data :deep(.back-office-action-primary) {
  border-color: var(--green);
  background: var(--green);
  color: #fff;
  font-weight: 600;
}

.back-office-data :deep(.back-office-action-primary:hover) {
  border-color: var(--green-dark);
  background: var(--green-dark);
}

.back-office-data :deep(.back-office-action-secondary:hover),
.back-office-data :deep(.back-office-row-action:hover) {
  background: var(--green-light);
  color: var(--green-dark);
}

.back-office-data :deep(button:focus-visible),
.back-office-data :deep(input:focus-visible),
.back-office-data :deep(select:focus-visible),
.back-office-data :deep(textarea:focus-visible) {
  outline: 2px solid rgb(76 175 80 / 34%);
  outline-offset: 2px;
}

.back-office-row-action.danger {
  color: #a33832;
}

.back-office-row-action.danger:hover {
  border-color: #e7c2be;
  background: #fff5f3;
  color: #8f302a;
}

.back-office-data-row:first-of-type,
.back-office-record:first-of-type {
  border-top: 0;
}

.back-office-data-row > div,
.back-office-record > div {
  display: grid;
  gap: 4px;
}

.back-office-record {
  grid-template-columns: minmax(180px, 1fr) auto auto;
}

.back-office-record small {
  display: block;
}

.back-office-report-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: #fff;
}

.back-office-item-list-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px;
  margin: 4px 0 12px;
}

.back-office-item-list-filters label {
  display: grid;
  gap: 4px;
  color: var(--muted);
  font-size: 11px;
}

.back-office-item-list-filters select {
  min-width: 190px;
  min-height: 32px;
  padding: 5px 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  font: inherit;
}

.back-office-item-list-filters .back-office-data-note {
  margin: 0 0 7px;
}

.back-office-report-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
  text-align: left;
}

.back-office-report-table th,
.back-office-report-table td {
  padding: 10px;
  border-bottom: 1px solid var(--line);
  white-space: nowrap;
}

.back-office-report-table th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: #f7f8f7;
  color: var(--muted);
  font-weight: 600;
}

.back-office-report-table tbody tr:hover {
  background: #f8faf8;
}

.back-office-category-sticky {
  position: sticky;
  left: 0;
  background: var(--surface);
  box-shadow: 1px 0 0 var(--line);
  z-index: 1;
}

.back-office-report-table th.back-office-category-sticky {
  z-index: 2;
}

.back-office-table-sort {
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.back-office-report-table td:first-child {
  white-space: normal;
  min-width: 220px;
}

.back-office-report-table input {
  width: 110px;
  padding: 7px 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  color: var(--ink);
  font: inherit;
}

.back-office-count-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
}

.back-office-count-history {
  margin-top: 24px;
}

.back-office-count-history .back-office-data-card-heading {
  margin-bottom: 8px;
}

.inventory-count-form-field {
  display: grid;
  gap: 6px;
  margin: 12px 0;
  color: var(--muted);
  font-size: 11px;
}

.inventory-count-form-field > span {
  display: flex;
  justify-content: space-between;
}

.inventory-count-form-field input,
.inventory-count-form-field select,
.inventory-count-form-field textarea {
  width: 100%;
  min-height: 36px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  font: inherit;
}

.inventory-count-form-field textarea {
  resize: vertical;
}

.inventory-count-selection-filters {
  align-items: end;
}

.inventory-count-selection-filters > span {
  padding: 10px 0;
  color: var(--muted);
  font-size: 11px;
}

.inventory-count-product-picker {
  max-height: 280px;
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: 8px;
}

.inventory-count-product-picker > label {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 9px 11px;
  border-bottom: 1px solid var(--line);
  font-size: 11px;
}

.inventory-count-product-picker > label:last-of-type {
  border-bottom: 0;
}

.inventory-count-product-picker > label small {
  color: var(--muted);
}

.inventory-count-product-picker input {
  accent-color: var(--green);
}

.back-office-count-history h4 {
  margin: 0 0 8px;
}

@media print {
  :global(body *) {
    visibility: hidden !important;
  }

  .back-office-inventory-count-detail-backdrop,
  .back-office-inventory-count-detail-backdrop * {
    visibility: visible !important;
  }

  .back-office-inventory-count-detail-backdrop {
    position: fixed;
    inset: 0;
    z-index: 9999;
    display: block;
    padding: 0;
    background: #fff;
  }

  .back-office-inventory-count-detail {
    width: 100%;
    max-height: none;
    overflow: visible;
    padding: 0;
    border: 0;
    box-shadow: none;
  }

  .back-office-inventory-count-detail [data-print-hide] {
    display: none !important;
  }
}

.back-office-data-empty,
.back-office-data-note {
  margin: 12px 0 0;
  line-height: 1.5;
}

.back-office-data-error {
  margin: 12px 0;
  color: #a33832;
  font-size: 12px;
}

.back-office-export {
  padding: 7px 10px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  cursor: pointer;
  font: inherit;
  font-size: 11px;
}

.back-office-export:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.back-office-report-stores {
  display: flex;
  flex-wrap: wrap;
  gap: 7px 14px;
  min-width: 220px;
  margin: 0;
  padding: 8px 11px;
  border: 1px solid var(--line);
  border-radius: 7px;
}

.back-office-report-stores legend {
  padding: 0 4px;
  color: var(--muted);
  font-size: 11px;
}

.back-office-report-stores label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ink);
  font-size: 12px;
}

.back-office-report-stores input {
  accent-color: var(--green);
}

.back-office-csv-input {
  display: none;
}

.back-office-period-comparison {
  display: grid;
  gap: 12px;
  margin-bottom: 14px;
}

.back-office-period-card {
  padding: 15px;
  border: 1px solid var(--line);
  border-radius: 9px;
  background: #fff;
}

.back-office-period-card > header {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 11px;
}

.back-office-period-card h3 {
  margin: 0;
  font-size: 14px;
}

.back-office-period-card > header > span {
  color: var(--muted);
  font-size: 11px;
}

.back-office-period-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(155px, 1fr));
  gap: 8px;
}

.back-office-period-metrics article {
  display: grid;
  gap: 5px;
  min-width: 0;
  padding: 10px;
  border: 1px solid #edf0ed;
  border-radius: 7px;
  background: #fbfcfb;
}

.back-office-period-metrics article > span {
  color: var(--muted);
  font-size: 11px;
}

.back-office-period-metrics article > strong {
  font-size: 17px;
}

.back-office-period-metrics article > small {
  color: var(--muted);
  font-size: 10px;
  line-height: 1.4;
}

.back-office-config-form {
  display: grid;
  gap: 10px;
  margin: 12px 0;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #f8f9f8;
}

.back-office-config-form > label,
.back-office-config-line > label,
.back-office-config-field {
  display: grid;
  gap: 5px;
  color: var(--muted);
  font-size: 11px;
}

.back-office-config-form input,
.back-office-config-form select,
.back-office-config-line input,
.back-office-config-line select,
.back-office-config-field input {
  width: 100%;
  min-height: 36px;
  padding: 7px 9px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  font: inherit;
}

.back-office-config-line {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(140px, .7fr) auto auto;
  align-items: end;
  gap: 8px;
  margin-top: 8px;
}

.back-office-permission-editor {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}

.back-office-role-permissions {
  margin-top: 12px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
}

.back-office-role-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}

.back-office-permission-option {
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 34px;
  border-top: 1px solid #f0f2f0;
  color: var(--ink);
  font-size: 12px;
}

.back-office-permission-option input {
  accent-color: var(--green);
}

.back-office-production-filters,
.back-office-production-pagination,
.back-office-production-search {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 10px;
}

.back-office-production-filters {
  margin: 14px 0 12px;
  padding: 11px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: #f8f9f8;
}

.back-office-production-filters label,
.back-office-production-pagination label {
  display: grid;
  gap: 5px;
  color: var(--muted);
  font-size: 11px;
}

.back-office-production-filters input,
.back-office-production-filters select,
.back-office-production-pagination select {
  min-height: 36px;
  padding: 7px 9px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  font: inherit;
}

.back-office-production-search {
  flex: 1 1 320px;
}

.back-office-production-search label {
  flex: 1;
}

.back-office-production-pagination {
  justify-content: space-between;
  margin-top: 12px;
  color: var(--muted);
  font-size: 11px;
}

.back-office-receipt-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 14px 0;
}

.back-office-receipt-tabs button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 11px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: #fff;
  color: var(--ink);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
}

.back-office-receipt-tabs button[aria-pressed="true"] {
  border-color: var(--green);
  background: #eef7f0;
}

.back-office-receipt-grid {
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: 8px;
}

.back-office-receipt-row {
  display: grid;
  grid-template-columns: minmax(100px, .8fr) minmax(140px, 1fr) minmax(120px, 1fr) minmax(110px, 1fr) minmax(120px, 1fr) minmax(90px, .7fr) minmax(100px, .7fr);
  align-items: center;
  gap: 10px;
  width: 100%;
  min-width: 860px;
  padding: 10px 12px;
  border: 0;
  border-bottom: 1px solid var(--line);
  background: #fff;
  color: var(--ink);
  text-align: left;
  font: inherit;
  font-size: 11px;
}

button.back-office-receipt-row {
  cursor: pointer;
}

button.back-office-receipt-row:hover {
  background: #f7faf7;
}

.back-office-receipt-row:last-child {
  border-bottom: 0;
}

.back-office-receipt-row > span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.back-office-receipt-row > span:first-child {
  display: grid;
  gap: 3px;
}

.back-office-receipt-row small {
  color: var(--muted);
}

.back-office-receipt-head {
  background: #f7f9f7;
  color: var(--muted);
  font-weight: 700;
}

.back-office-receipt-backdrop {
  position: fixed;
  z-index: 25;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 18px;
  background: rgb(20 30 22 / 48%);
}

.back-office-receipt-detail {
  width: min(680px, 100%);
  max-height: min(86vh, 850px);
  overflow: auto;
  padding: 18px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 18px 60px rgb(0 0 0 / 20%);
}

.back-office-receipt-detail > header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.back-office-receipt-detail > header h3 {
  margin: 0;
}

.back-office-receipt-detail > header span,
.back-office-receipt-detail-summary > span {
  color: var(--muted);
  font-size: 11px;
}

.back-office-receipt-detail > header button {
  width: 34px;
  height: 34px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: #fff;
  cursor: pointer;
  font-size: 20px;
}

.back-office-receipt-detail-summary {
  display: grid;
  gap: 6px;
  margin: 14px 0;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
}

.back-office-receipt-detail-summary > strong {
  font-size: 22px;
}

.back-office-receipt-detail h4 {
  margin: 18px 0 8px;
  font-size: 13px;
}

.back-office-receipt-detail-lines,
.back-office-receipt-detail-payments {
  display: grid;
  gap: 8px;
}

.back-office-receipt-detail-lines article,
.back-office-receipt-detail-payments > div {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 0;
  border-bottom: 1px solid var(--line);
}

.back-office-receipt-detail-lines article > div {
  display: grid;
  gap: 4px;
}

.back-office-receipt-detail-lines small {
  color: var(--muted);
}

.back-office-production-detail-page {
  position: relative;
  width: min(760px, 100%);
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 2px 8px rgb(20 30 22 / 8%);
}

.back-office-production-detail-toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 12px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--line);
}

.back-office-production-detail-toolbar > .back-office-action-secondary {
  justify-self: start;
}

.back-office-production-detail-toolbar h3 {
  margin: 0;
  font-size: 13px;
  text-align: center;
}

.back-office-production-actions-menu {
  position: relative;
  justify-self: end;
}

.back-office-production-actions-menu summary {
  padding: 8px 10px;
  border-radius: 5px;
  color: var(--text);
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  list-style: none;
}

.back-office-production-actions-menu summary::-webkit-details-marker {
  display: none;
}

.back-office-production-actions-menu summary:hover,
.back-office-production-actions-menu[open] summary {
  background: #f1f5f2;
}

.back-office-production-actions-list {
  position: absolute;
  z-index: 2;
  top: calc(100% + 4px);
  right: 0;
  display: grid;
  min-width: 190px;
  padding: 5px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 8px 24px rgb(20 30 22 / 16%);
}

.back-office-production-actions-list button {
  padding: 8px 10px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--text);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  text-align: left;
  white-space: nowrap;
}

.back-office-production-actions-list button:hover {
  background: #f1f5f2;
}

.back-office-production-actions-list button.danger {
  color: #a42f26;
}

.back-office-production-detail {
  width: 100%;
  padding: 18px 20px;
}

.back-office-production-analytics {
  display: grid;
  gap: 14px;
  margin: 18px 0 22px;
  padding: 15px;
  border: 1px solid var(--line);
  border-radius: 9px;
  background: linear-gradient(145deg, #f7faf6, #fff 58%);
}

.back-office-production-analytics-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.back-office-production-analytics-heading > div {
  display: grid;
  gap: 3px;
}

.back-office-production-analytics-heading > div > span {
  color: var(--muted);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: .06em;
  text-transform: uppercase;
}

.back-office-production-analytics-heading h3 {
  margin: 0;
  font-size: 16px;
}

.back-office-production-analytics-heading > strong {
  flex: none;
  padding: 5px 9px;
  border: 1px solid #d5e4d1;
  border-radius: 999px;
  background: #f1f8ee;
  color: #426d38;
  font-size: 10px;
}

.back-office-production-analytics-metrics {
  grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
}

.back-office-production-analytics-metrics article {
  min-height: 88px;
  padding: 11px;
}

.back-office-production-analytics-metrics article strong {
  overflow-wrap: anywhere;
  font-size: 15px;
}

.back-office-production-analytics-sections {
  display: grid;
  gap: 12px;
}

.back-office-production-analytics-sections > section {
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: #fff;
}

.back-office-production-analytics-sections h4 {
  margin: 0 0 9px;
  font-size: 12px;
}

.back-office-production-flow {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
  gap: 10px;
}

.back-office-production-flow > div {
  display: grid;
  align-content: start;
  gap: 5px;
  padding: 10px;
  border-radius: 6px;
  background: #f7f9f7;
}

.back-office-production-flow strong {
  color: var(--muted);
  font-size: 10px;
}

.back-office-production-flow p {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.back-office-production-analytics .back-office-data-note {
  margin: 0;
  line-height: 1.5;
}

.back-office-production-record-heading {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 14px;
}

.back-office-production-record-heading h2 {
  margin: 0;
  font-size: 24px;
  font-weight: 500;
}

.back-office-production-record-heading span {
  color: var(--muted);
  font-size: 12px;
}

.back-office-production-detail h4 {
  margin: 18px 0 8px;
  font-size: 13px;
}

.back-office-production-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin: 12px 0;
}

.back-office-production-meta div {
  min-width: 0;
  padding: 9px;
  border: 1px solid var(--line);
  border-radius: 6px;
}

.back-office-production-meta dt {
  margin-bottom: 4px;
  color: var(--muted);
  font-size: 10px;
}

.back-office-production-meta dd {
  margin: 0;
  overflow-wrap: anywhere;
  font-size: 12px;
}

@media (max-width: 760px) {
  .back-office-data,
  .back-office-data-section {
    min-width: 0;
  }

  .back-office-filter-guide ol {
    grid-template-columns: minmax(0, 1fr);
  }

  .back-office-filter-guide li {
    align-items: center;
  }

  .back-office-data {
    margin-top: 12px;
  }

  .back-office-data-card {
    min-width: 0;
    padding: 12px;
  }

  .back-office-data-row,
  .back-office-record {
    min-width: 0;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: 6px 8px;
    padding: 10px 0;
  }

  .back-office-record time {
    grid-column: 1 / -1;
  }

  .back-office-data-row > span:nth-child(2) {
    max-width: none;
    overflow-wrap: anywhere;
  }

  .back-office-data-card-heading {
    align-items: flex-start;
    flex-wrap: wrap;
  }

  .back-office-data-card-heading .back-office-actions,
  .back-office-actions {
    width: 100%;
    justify-content: flex-start;
  }

  .back-office-actions > button,
  .back-office-action-primary,
  .back-office-action-secondary,
  .back-office-row-action,
  .back-office-export,
  .back-office-summary-presets button,
  .back-office-summary-pagination button,
  .back-office-sales-period-navigation button,
  .back-office-receipt-tabs button {
    min-height: 40px;
  }

  .back-office-data :deep(.back-office-action-primary),
  .back-office-data :deep(.back-office-action-secondary),
  .back-office-data :deep(.back-office-row-action) {
    min-height: 40px;
  }

  .back-office-filters > label,
  .back-office-employee-filters > label,
  .back-office-item-list-filters > label,
  .back-office-production-filters > label,
  .back-office-valuation-filters > label {
    flex: 1 1 145px;
    min-width: 0;
  }

  .back-office-filters input,
  .back-office-filters select,
  .back-office-employee-filters select,
  .back-office-item-list-filters select,
  .back-office-production-filters input,
  .back-office-production-filters select {
    width: 100%;
    min-width: 0;
    min-height: 42px;
  }

  .back-office-search {
    flex: 1 1 100%;
  }

  .back-office-search input {
    width: 100%;
  }

  .back-office-data-card-heading .back-office-actions select {
    min-height: 42px;
    max-width: 100%;
  }

  .back-office-actions,
  .back-office-tax-rate-form,
  .back-office-count-actions,
  .back-office-valuation-pagination,
  .back-office-transfer-pagination,
  .back-office-production-pagination,
  .back-office-role-heading {
    flex-wrap: wrap;
    justify-content: flex-start;
  }

  .back-office-report-stores {
    min-width: 100%;
  }

  .back-office-report-table-wrap,
  .back-office-transfer-table-wrap,
  .back-office-transfer-detail-table-wrap,
  .back-office-employee-table-wrap,
  .back-office-valuation-table-wrap,
  .back-office-receipt-grid,
  .inventory-count-product-picker,
  .back-office-sales-chart-scroll {
    max-width: 100%;
    overscroll-behavior-inline: contain;
    -webkit-overflow-scrolling: touch;
  }

  .back-office-report-table {
    min-width: 560px;
  }

  .back-office-transfer-table {
    min-width: 600px;
  }

  .back-office-employee-table {
    min-width: 680px;
  }

  .back-office-valuation-table {
    min-width: 520px;
  }

  .back-office-period-metrics {
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  }

  .back-office-config-line {
    grid-template-columns: minmax(0, 1fr);
  }

  .back-office-config-line > button {
    min-height: 40px;
  }

  .back-office-config-form input,
  .back-office-config-form select,
  .back-office-config-line input,
  .back-office-config-line select,
  .back-office-tax-rate-form input {
    width: 100%;
    min-width: 0;
    min-height: 42px;
  }

  .back-office-tax-rate-form label {
    flex: 1 1 145px;
  }

  .back-office-item-list-filters select {
    min-width: 0;
  }

  .back-office-item-sales-pie-layout {
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    gap: 12px;
    padding: 8px 0;
  }

  .back-office-item-sales-pie-legend {
    width: 100%;
  }

  .back-office-sales-chart-heading {
    align-items: flex-start;
    flex-wrap: wrap;
  }

  .back-office-receipt-tabs {
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: 4px;
  }

  .back-office-receipt-tabs button {
    flex: 0 0 auto;
    white-space: nowrap;
  }

  .back-office-transfer-detail-backdrop,
  .back-office-receipt-backdrop {
    padding: 10px;
  }

  .back-office-transfer-detail,
  .back-office-receipt-detail {
    max-height: calc(100dvh - 20px);
    padding: 14px;
  }

  .back-office-production-detail-toolbar {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .back-office-production-detail-toolbar h3 {
    grid-column: 1 / -1;
    grid-row: 2;
  }

  .back-office-production-detail {
    padding: 14px;
  }

  .back-office-production-meta {
    grid-template-columns: minmax(0, 1fr);
  }

  .back-office-production-pagination {
    align-items: flex-start;
  }

  .back-office-production-search {
    flex: 1 1 100%;
    min-width: 0;
  }

  .back-office-production-search input,
  .back-office-production-pagination select {
    width: 100%;
    min-width: 0;
    min-height: 42px;
  }
}

@media (max-width: 480px) {
  .back-office-data-card {
    padding: 10px;
  }

  .back-office-summary-presets {
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: 4px;
    overscroll-behavior-inline: contain;
    -webkit-overflow-scrolling: touch;
  }

  .back-office-summary-presets button {
    flex: 0 0 auto;
    white-space: nowrap;
  }

  .back-office-filters > label,
  .back-office-employee-filters > label,
  .back-office-item-list-filters > label,
  .back-office-production-filters > label {
    flex-basis: 100%;
  }

  .back-office-period-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .back-office-period-metrics article {
    padding: 8px;
  }

  .back-office-data-metrics article {
    min-height: 82px;
    padding: 10px;
  }

  .back-office-payment-method-option {
    grid-template-columns: 34px minmax(0, 1fr) auto;
    gap: 8px;
  }

  .back-office-permission-option {
    min-height: 42px;
  }

  .back-office-receipt-detail-lines article,
  .back-office-receipt-detail-payments > div {
    flex-wrap: wrap;
    gap: 6px 10px;
  }
}

@media (max-width: 360px) {
  .back-office-period-metrics {
    grid-template-columns: minmax(0, 1fr);
  }
}

.back-office-production-labels {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 12px;
  margin-top: 16px;
}

.back-office-production-labels article {
  display: grid;
  gap: 6px;
  min-height: 100px;
  padding: 14px;
  border: 1px dashed #707875;
}

.back-office-production-steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 0 0 12px;
  padding: 0;
  list-style: none;
}

.back-office-production-steps li {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: #fff;
  color: var(--muted);
  font-size: 11px;
  transition: border-color 160ms ease, background-color 160ms ease, color 160ms ease;
}

.back-office-production-steps li.active {
  border-color: var(--green);
  background: var(--green-light);
  color: var(--green-dark);
  font-weight: 700;
}

.back-office-production-steps li.complete {
  color: var(--green-dark);
}

.back-office-production-step-number,
.back-office-production-guidance-mark {
  display: inline-grid;
  flex: 0 0 22px;
  width: 22px;
  height: 22px;
  place-items: center;
  border-radius: 50%;
  background: #eef0ef;
  color: var(--muted);
  font-size: 11px;
  font-weight: 700;
}

.back-office-production-steps li.active .back-office-production-step-number,
.back-office-production-steps li.complete .back-office-production-step-number {
  background: var(--green);
  color: #fff;
}

.back-office-production-guidance {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin: 10px 0;
  padding: 10px 11px;
  border: 1px solid var(--line);
  border-left: 3px solid #aeb6b1;
  border-radius: 5px;
  background: #f7f8f7;
  color: var(--ink);
}

.back-office-production-guidance.ready {
  border-color: #c9e4cd;
  border-left-color: var(--green);
  background: var(--green-light);
}

.back-office-production-guidance.processing {
  border-left-color: var(--green);
}

.back-office-production-guidance p {
  margin: 2px 0 0;
  font-size: 12px;
  line-height: 1.45;
}

.back-office-data {
  display: grid;
  gap: 16px;
  margin-top: 0;
  min-width: 0;
}

.back-office-filters {
  align-items: end;
  gap: 11px;
  margin: 0;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 2px 8px rgb(20 38 55 / 4%);
}

.back-office-filters label,
.back-office-summary-chart-controls label,
.back-office-summary-pagination label {
  color: #536271;
  font-size: 11px;
  font-weight: 600;
}

.back-office-filters input,
.back-office-filters select,
.back-office-summary-chart-controls select,
.back-office-summary-pagination select,
.back-office-data-card-heading .back-office-actions select {
  min-height: 38px;
  border-color: #d7e0e8;
  border-radius: 8px;
  background-color: #fff;
  color: var(--ink);
}

.back-office-data input:not([type="checkbox"]):not([type="radio"]),
.back-office-data select,
.back-office-data textarea {
  border-color: #d7e0e8;
  border-radius: 8px;
  background-color: #fff;
  color: var(--ink);
}

.back-office-data input:focus-visible,
.back-office-data select:focus-visible,
.back-office-data textarea:focus-visible,
.back-office-data button:focus-visible,
.back-office-data a:focus-visible,
.back-office-navigation-link:focus-visible,
.back-office-navigation-toggle:focus-visible {
  outline: 3px solid rgb(17 118 111 / 28%);
  outline-offset: 2px;
}

.back-office-data-card {
  min-width: 0;
  padding: 18px;
  border-color: var(--line);
  border-radius: 12px;
  box-shadow: 0 2px 9px rgb(20 38 55 / 4%);
}

.back-office-data-card h3 {
  color: #1d2935;
  font-size: 15px;
  letter-spacing: -0.01em;
}

.back-office-data-card-heading {
  gap: 14px;
  margin-bottom: 14px;
  padding-bottom: 12px;
  border-bottom-color: #e8edf2;
}

.back-office-data-card-heading h3 {
  margin-bottom: 3px;
}

.back-office-data-card-heading span,
.back-office-data-note,
.back-office-data-row small {
  line-height: 1.5;
}

.back-office-page-overview {
  margin: 0;
  padding: 12px 15px;
  border-radius: 10px;
  background: #fbfcfd;
  box-shadow: none;
}

.back-office-page-overview .back-office-data-card-heading {
  margin-bottom: 9px;
  padding-bottom: 0;
  border-bottom: 0;
}

.back-office-page-overview .back-office-data-card-heading h3 {
  font-size: 12px;
}

.back-office-page-overview-facts {
  grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
  gap: 8px;
}

.back-office-page-overview-facts article {
  gap: 3px;
  padding: 9px 10px;
  border-color: #e9eef2;
  border-radius: 8px;
  background: #fff;
}

.back-office-page-overview-facts strong {
  color: var(--green-dark);
  font-size: 14px;
}

.back-office-data-metrics article,
.back-office-period-card,
.back-office-period-metrics article {
  border-color: var(--line);
  border-radius: 10px;
  box-shadow: 0 1px 5px rgb(20 38 55 / 3%);
}

.back-office-data-metrics article {
  min-height: 102px;
  border-top: 3px solid #cce5e1;
}

.back-office-data-metrics strong,
.back-office-period-metrics article strong {
  color: #152b36;
  font-variant-numeric: tabular-nums;
}

.back-office-summary-presets button,
.back-office-summary-pagination button,
.back-office-sales-period-navigation button,
.back-office-summary-columns summary {
  border-color: #d7e0e8;
  border-radius: 8px;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}

.back-office-summary-presets button:hover,
.back-office-summary-pagination button:not(:disabled):hover,
.back-office-sales-period-navigation button:not(:disabled):hover,
.back-office-summary-columns summary:hover {
  border-color: #9dcac4;
  background: #edf7f6;
  color: var(--green-dark);
}

.back-office-action-primary,
.back-office-action-secondary,
.back-office-row-action,
.back-office-export {
  min-height: 36px;
  border-radius: 8px;
  font-weight: 600;
}

.back-office-action-primary {
  border-color: var(--green);
  background: var(--green);
}

.back-office-action-primary:hover:not(:disabled) {
  border-color: var(--green-dark);
  background: var(--green-dark);
}

.back-office-action-secondary,
.back-office-row-action,
.back-office-export {
  border-color: #d7e0e8;
  background: #fff;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}

.back-office-action-secondary:hover:not(:disabled),
.back-office-row-action:hover:not(:disabled),
.back-office-export:hover:not(:disabled) {
  border-color: #a9cfc9;
  background: #f0f8f7;
  color: var(--green-dark);
}

.back-office-data-row,
.back-office-record {
  min-height: 48px;
  padding: 11px 9px;
  border-top-color: #edf1f4;
  border-radius: 5px;
  font-size: 12px;
}

.back-office-data-row:hover,
.back-office-record:hover {
  background: #f8fbfb;
}

.back-office-data-row > b,
.back-office-data-row > strong,
.back-office-record > b {
  color: #273746;
}

.back-office-report-table-wrap,
.back-office-transfer-table-wrap,
.back-office-transfer-detail-table-wrap,
.back-office-employee-table-wrap,
.back-office-valuation-table-wrap {
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: #fff;
  -webkit-overflow-scrolling: touch;
}

.back-office-data :deep(table) {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  color: #263544;
  font-size: 12px;
}

.back-office-data :deep(thead th) {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 11px 12px;
  border-bottom: 1px solid #dfe6ec;
  background: #f4f7fa;
  color: #536271;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.035em;
  text-align: left;
  text-transform: uppercase;
  white-space: nowrap;
}

.back-office-data :deep(tbody td) {
  padding: 10px 12px;
  border-bottom: 1px solid #edf1f4;
}

.back-office-data :deep(tbody tr:last-child td) {
  border-bottom: 0;
}

.back-office-data :deep(tbody tr:hover) {
  background: #f7fbfa;
}

.back-office-data-empty,
.back-office-data-note,
.back-office-data-error {
  border-radius: 8px;
}

.back-office-data-empty {
  padding: 15px;
  background: #f7f9fb;
  color: #657280;
  text-align: center;
}

.back-office-data-error {
  padding: 10px 12px;
  border: 1px solid #f0d2cf;
  background: #fff7f6;
  color: #9f3b35;
}

.back-office-data-note {
  line-height: 1.55;
}

.back-office-sales-chart {
  border-color: var(--line);
  border-radius: 10px;
  background: #fbfcfd;
}

.back-office-unavailable-state {
  display: flex;
  align-items: flex-start;
  gap: 13px;
  padding: 18px;
  border: 1px solid #e3eaef;
  border-radius: 10px;
  background: #f8fafc;
}

.back-office-unavailable-state > div {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.back-office-unavailable-state strong {
  color: #273746;
  font-size: 13px;
}

.back-office-unavailable-state p {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.55;
}

.back-office-unavailable-mark {
  display: inline-grid;
  flex: 0 0 30px;
  width: 30px;
  height: 30px;
  place-items: center;
  border: 1px solid #cce5e1;
  border-radius: 50%;
  background: #e8f4f2;
  color: var(--green-dark);
  font-size: 14px;
  font-weight: 700;
}

.back-office-status-pill {
  display: inline-flex;
  align-items: center;
  min-height: 26px;
  padding: 4px 9px;
  border: 1px solid #d9e3ea;
  border-radius: 999px;
  background: #f5f8fa;
  color: #586878;
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
}

.back-office-data :deep(.loyverse-panel),
.back-office-data :deep(.mcp-connection-grid > div),
.back-office-data :deep(.mcp-connection-instructions),
.back-office-data :deep(.mcp-create-form),
.back-office-data :deep(.mcp-issued-credential),
.back-office-data :deep(.mcp-client),
.back-office-data :deep(.mcp-proposal),
.back-office-data :deep(.mcp-metrics-section),
.back-office-data :deep(.mcp-metrics-summary article) {
  border-color: var(--line);
  border-radius: 10px;
  box-shadow: 0 1px 5px rgb(20 38 55 / 3%);
}

.back-office-data :deep(.mcp-metrics-filters) {
  border-color: var(--line);
  border-radius: 10px;
  background: #f8fafc;
}

@media (max-width: 760px) {
  .back-office-data {
    gap: 12px;
  }

  .back-office-filters {
    padding: 11px;
  }

  .back-office-data-card {
    padding: 14px;
  }

  .back-office-page-overview-facts {
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  }

  .back-office-data :deep(thead th) {
    position: static;
  }
}

@media (prefers-reduced-motion: reduce) {
  .back-office-summary-presets button,
  .back-office-summary-pagination button,
  .back-office-sales-period-navigation button,
  .back-office-action-primary,
  .back-office-action-secondary,
  .back-office-row-action,
  .back-office-export,
  .back-office-navigation-link {
    transition: none;
  }
}

.back-office-production-lines {
  position: relative;
  display: grid;
  gap: 8px;
}

.back-office-production-lines > .back-office-config-line {
  margin-top: 0;
}

.back-office-recipe-list {
  position: relative;
}

.back-office-recipe-list > .back-office-data-row.is-archived {
  color: var(--muted);
  background: #fafbfa;
}

.back-office-inline-spinner {
  display: inline-block;
  width: 14px;
  height: 14px;
  margin-right: 6px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: production-spin 700ms linear infinite;
  vertical-align: -2px;
}

.back-office-production-guidance > .back-office-inline-spinner {
  flex: 0 0 14px;
  margin: 3px 4px 0;
}

@keyframes production-spin {
  to { transform: rotate(360deg); }
}

.production-line-enter-active,
.production-line-leave-active,
.production-recipe-enter-active,
.production-recipe-leave-active,
.production-history-enter-active,
.production-history-leave-active {
  transition: opacity 160ms ease, transform 160ms ease;
}

.production-line-move,
.production-recipe-move,
.production-history-move {
  transition: transform 160ms ease;
}

.production-line-enter-from,
.production-recipe-enter-from,
.production-history-enter-from {
  opacity: 0;
  transform: translateY(7px);
}

.production-line-leave-to,
.production-recipe-leave-to,
.production-history-leave-to {
  opacity: 0;
  transform: translateX(8px);
}

.production-section-enter-active,
.production-section-appear-active {
  transition: opacity 220ms ease, transform 220ms ease;
}

.production-section-enter-from,
.production-section-appear-from {
  opacity: 0;
  transform: translateY(10px);
}

.production-status-enter-active,
.production-status-leave-active {
  transition: opacity 150ms ease, transform 150ms ease;
}

.production-status-enter-from,
.production-status-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.production-detail-view-enter-active,
.production-detail-view-leave-active {
  transition: opacity 180ms ease, transform 180ms ease;
}

.production-detail-view-enter-from {
  opacity: 0;
  transform: translateX(12px);
}

.production-detail-view-leave-to {
  opacity: 0;
  transform: translateX(-12px);
}

@media (max-width: 760px) {
  .back-office-production-steps {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .production-line-enter-active,
  .production-line-leave-active,
  .production-line-move,
  .production-recipe-enter-active,
  .production-recipe-leave-active,
  .production-recipe-move,
  .production-history-enter-active,
  .production-history-leave-active,
  .production-history-move,
  .production-section-enter-active,
  .production-section-appear-active,
  .production-status-enter-active,
  .production-status-leave-active,
  .production-detail-view-enter-active,
  .production-detail-view-leave-active {
    transition: none;
  }

  .back-office-inline-spinner {
    animation: none;
  }
}

.back-office-item-list-labels {
  display: none;
}

@media print {
  :global(body *) {
    visibility: hidden !important;
  }

  .back-office-production-detail-page,
  .back-office-production-detail,
  .back-office-production-detail *,
  :global(body.item-list-label-printing .back-office-item-list-labels),
  :global(body.item-list-label-printing .back-office-item-list-labels *) {
    visibility: visible !important;
  }

  .back-office-production-detail-page {
    position: static;
    display: block;
    width: 100%;
    border: 0;
    box-shadow: none;
  }

  .back-office-production-detail-toolbar {
    display: none !important;
  }

  .back-office-production-detail {
    position: absolute;
    inset: 0;
    width: 100%;
    overflow: visible;
    padding: 0;
    border: 0;
    box-shadow: none;
  }

  .back-office-production-detail button,
  .back-office-production-actions-menu {
    display: none !important;
  }

  :global(body.production-label-printing) .back-office-production-detail * {
    visibility: hidden !important;
  }

  :global(body.production-label-printing) .back-office-production-labels,
  :global(body.production-label-printing) .back-office-production-labels * {
    visibility: visible !important;
  }

  :global(body.production-label-printing) .back-office-production-labels {
    position: absolute;
    inset: 0;
    grid-template-columns: repeat(2, 1fr);
  }

  :global(body.item-list-label-printing .back-office-item-list-labels) {
    position: absolute;
    inset: 0;
    display: grid !important;
    align-content: start;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6mm;
    padding: 8mm;
  }

  :global(body.item-list-label-printing .back-office-item-list-labels article) {
    display: grid;
    align-content: center;
    gap: 3mm;
    min-height: 28mm;
    padding: 4mm;
    border: 1px dashed #707875;
    break-inside: avoid;
  }

  :global(body.cash-drawer-report-printing .back-office-receipt-backdrop),
  :global(body.cash-drawer-report-printing .back-office-receipt-detail),
  :global(body.cash-drawer-report-printing .back-office-receipt-detail *) {
    visibility: visible !important;
  }

  :global(body.cash-drawer-report-printing .back-office-receipt-backdrop) {
    position: static;
    display: block;
    padding: 0;
    background: transparent;
  }

  :global(body.cash-drawer-report-printing .back-office-receipt-detail) {
    position: absolute;
    inset: 0;
    width: 100%;
    max-height: none;
    overflow: visible;
    padding: 0;
    border: 0;
    box-shadow: none;
  }

  :global(body.cash-drawer-report-printing .back-office-receipt-detail button) {
    display: none !important;
  }
}

.back-office-data {
  display: grid;
  min-width: 0;
  gap: 16px;
  margin-top: 16px;
  color: var(--ink);
}

.back-office-data-section {
  min-width: 0;
  gap: 16px;
}

.back-office-filter-guide {
  gap: 14px;
  margin: 0;
  padding: clamp(14px, 2vw, 20px);
  border-color: #cfe4dc;
  border-radius: 12px;
  background: linear-gradient(120deg, #f0f8f2, #fff 76%);
}

.back-office-filter-guide ol {
  gap: 10px;
}

.back-office-filter-guide li {
  min-height: 58px;
  align-items: center;
  padding: 10px 12px;
  border-color: #e2ebe2;
  background: rgb(255 255 255 / 84%);
}

.back-office-filters {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr));
  align-items: end;
  gap: 12px;
  margin: 0;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 2px 8px rgb(20 38 55 / 3%);
}

.back-office-filters > label {
  min-width: 0;
}

.back-office-filters input,
.back-office-filters select {
  width: 100%;
  min-width: 0;
  min-height: 40px;
  border-radius: 8px;
}

.back-office-filters > .back-office-search {
  grid-column: span 2;
}

.back-office-filters > .back-office-summary-presets,
.back-office-filters > .back-office-report-stores {
  grid-column: 1 / -1;
  min-width: 0;
}

.back-office-summary-presets {
  gap: 8px;
}

.back-office-summary-presets button,
.back-office-sales-period-navigation button,
.back-office-summary-pagination button,
.back-office-export,
.back-office-data :deep(.back-office-action-primary),
.back-office-data :deep(.back-office-action-secondary),
.back-office-data :deep(.back-office-row-action) {
  min-height: 38px;
  border-radius: 8px;
  font-weight: 600;
}

.back-office-summary-presets button:hover:not(:disabled),
.back-office-sales-period-navigation button:hover:not(:disabled),
.back-office-summary-pagination button:hover:not(:disabled),
.back-office-export:hover:not(:disabled) {
  border-color: #aac7a3;
  background: #f3f8f1;
  color: var(--green-dark);
}

.back-office-report-stores {
  gap: 8px 14px;
  padding: 10px 12px;
  background: #fbfcfb;
}

.back-office-report-stores label {
  min-height: 32px;
  padding: 4px 7px;
  border-radius: 6px;
}

.back-office-report-stores label:hover {
  background: #f0f6ee;
}

.back-office-data-card {
  min-width: 0;
  padding: clamp(14px, 2vw, 20px);
  border-color: #e2e8e2;
  border-radius: 12px;
  box-shadow: 0 4px 16px rgb(20 38 55 / 4%);
}

.back-office-data-card-heading {
  align-items: center;
  gap: 12px 16px;
  margin-bottom: 16px;
  padding-bottom: 12px;
}

.back-office-data-card-heading > div:first-child {
  min-width: 0;
}

.back-office-data-card-heading h3 {
  color: #27382d;
  font-size: 15px;
  line-height: 1.4;
}

.back-office-data-card-heading span {
  display: block;
  margin-top: 4px;
  line-height: 1.45;
}

.back-office-page-overview {
  margin: 0;
  border-color: #dce8dd;
  background: linear-gradient(130deg, #f6faf4, #fff 70%);
}

.back-office-page-overview .back-office-data-card-heading h3 {
  color: #36563b;
}

.back-office-page-overview-facts {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
  gap: 10px;
}

.back-office-page-overview-facts article,
.back-office-data-metrics article,
.back-office-period-metrics article {
  border-color: #e5ebe4;
  border-radius: 9px;
  background: #fff;
}

.back-office-data-metrics {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
  gap: 12px;
}

.back-office-data-metrics article {
  min-height: 108px;
  padding: 14px;
  border: 1px solid #e3ebe1;
  border-radius: 10px;
  background: linear-gradient(145deg, #fff, #f9fbf8);
}

.back-office-data-metrics article > span {
  line-height: 1.4;
}

.back-office-data-metrics strong,
.back-office-period-metrics article > strong {
  overflow-wrap: anywhere;
  color: #2f4934;
  font-variant-numeric: tabular-nums;
}

.back-office-period-card {
  padding: clamp(13px, 1.8vw, 18px);
  border-color: #e2e8e2;
  border-radius: 11px;
  background: linear-gradient(140deg, #fff, #fbfcfb);
}

.back-office-period-metrics {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr));
  gap: 10px;
}

.back-office-data-row,
.back-office-record {
  min-width: 0;
  border-color: #edf0ed;
  line-height: 1.45;
}

.back-office-data-row > *,
.back-office-record > * {
  min-width: 0;
  overflow-wrap: anywhere;
}

.back-office-data-row:hover,
.back-office-record:hover {
  background: #fbfcfa;
}

.back-office-report-table-wrap,
.back-office-transfer-table-wrap,
.back-office-transfer-detail-table-wrap,
.back-office-employee-table-wrap,
.back-office-valuation-table-wrap {
  max-width: 100%;
  border-color: #e1e8e1;
  border-radius: 9px;
  overscroll-behavior-inline: contain;
  scrollbar-color: #c4d2bf transparent;
  scrollbar-width: thin;
  -webkit-overflow-scrolling: touch;
}

.back-office-report-table {
  min-width: 680px;
  font-variant-numeric: tabular-nums;
}

.back-office-report-table th {
  padding-top: 12px;
  padding-bottom: 12px;
  background: #f2f6f1;
  color: #465749;
  font-size: 11px;
}

.back-office-report-table td {
  padding-top: 11px;
  padding-bottom: 11px;
}

.back-office-data-note {
  padding: 10px 12px;
  border-left: 3px solid #a6c59c;
  border-radius: 0 8px 8px 0;
  background: #f6f9f4;
  line-height: 1.55;
}

.back-office-data-error {
  padding: 11px 13px;
  border: 1px solid #f0d4d0;
  border-radius: 9px;
  background: #fff7f5;
  line-height: 1.5;
}

.back-office-data-empty {
  padding: 24px 16px;
  border: 1px dashed #dbe3da;
  border-radius: 9px;
  background: #fafcfa;
  color: #69756c;
  text-align: center;
}

.back-office-config-form,
.back-office-transfer-filters,
.back-office-printer-guidance,
.back-office-count-history,
.back-office-employee-filters,
.back-office-item-list-filters,
.back-office-valuation-filters {
  border-radius: 10px;
}

.back-office-config-form {
  padding: 16px;
  border-color: #e2e8e2;
  background: #f8faf8;
}

.back-office-tax-rate-form {
  gap: 12px;
}

.back-office-tax-rate-form label {
  flex: 1 1 180px;
  min-width: 0;
}

.back-office-tax-rate-form input,
.back-office-tax-rate-form select {
  width: 100%;
  min-width: 0;
  min-height: 40px;
  border-radius: 8px;
}

.back-office-data :deep(.mcp-create-form),
.back-office-data :deep(.mcp-issued-credential),
.back-office-data :deep(.mcp-client),
.back-office-data :deep(.mcp-proposal),
.back-office-data :deep(.mcp-metrics-section),
.back-office-data :deep(.mcp-metrics-summary article) {
  min-width: 0;
}

@media (min-width: 1200px) {
  .back-office-data-section {
    gap: 18px;
  }
}

@media (max-width: 760px) {
  .back-office-data {
    gap: 12px;
    margin-top: 12px;
  }

  .back-office-filter-guide {
    gap: 10px;
    padding: 12px;
  }

  .back-office-filter-guide ol {
    grid-template-columns: minmax(0, 1fr);
  }

  .back-office-filters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    padding: 12px;
  }

  .back-office-filters > .back-office-search,
  .back-office-filters > .back-office-summary-presets,
  .back-office-filters > .back-office-report-stores {
    grid-column: 1 / -1;
  }

  .back-office-summary-presets {
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: 4px;
    overscroll-behavior-inline: contain;
    -webkit-overflow-scrolling: touch;
  }

  .back-office-summary-presets button {
    flex: 0 0 auto;
    white-space: nowrap;
  }

  .back-office-data-card {
    padding: 14px;
    border-radius: 11px;
  }

  .back-office-data-card-heading {
    align-items: flex-start;
  }

  .back-office-summary-chart-controls,
  .back-office-summary-table-actions {
    width: 100%;
    justify-content: flex-start;
  }

  .back-office-summary-chart-controls label {
    flex: 1 1 130px;
    min-width: 0;
  }

  .back-office-summary-chart-controls select {
    width: 100%;
    min-width: 0;
    min-height: 40px;
  }

  .back-office-data-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .back-office-data-metrics article {
    min-height: 90px;
    padding: 11px;
  }

  .back-office-data-metrics strong {
    font-size: 15px;
  }

  .back-office-page-overview-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .back-office-period-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .back-office-report-table {
    min-width: 640px;
  }

  .back-office-data-row,
  .back-office-record {
    grid-template-columns: minmax(0, 1fr) auto;
  }
}

@media (max-width: 480px) {
  .back-office-filters {
    grid-template-columns: minmax(0, 1fr);
  }

  .back-office-filters > .back-office-search,
  .back-office-filters > .back-office-summary-presets,
  .back-office-filters > .back-office-report-stores {
    grid-column: 1;
  }

  .back-office-data-card {
    padding: 12px;
  }

  .back-office-data-card-heading {
    gap: 10px;
  }

  .back-office-data-card-heading > button,
  .back-office-data-card-heading > .back-office-actions,
  .back-office-summary-table-actions > button {
    width: 100%;
  }

  .back-office-summary-table-actions {
    flex-direction: column;
    align-items: stretch;
  }

  .back-office-summary-columns {
    width: 100%;
  }

  .back-office-summary-columns summary {
    text-align: center;
  }

  .back-office-data-metrics,
  .back-office-page-overview-facts,
  .back-office-period-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .back-office-page-overview-facts article {
    padding: 9px;
  }

  .back-office-page-overview-facts strong {
    font-size: 13px;
  }
}

@media (max-width: 360px) {
  .back-office-data-metrics,
  .back-office-page-overview-facts,
  .back-office-period-metrics {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
