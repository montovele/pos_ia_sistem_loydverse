import type { DiscountRule, Product, Sale } from "./types";

export type BackOfficeCurrency = Sale["currency"];

export interface BackOfficeSalesSummary {
  count: number;
  lowStock: number;
  totalsByCurrency: Array<{
    currency: BackOfficeCurrency;
    count: number;
    grossSales: number;
    refunds: number;
    netSales: number;
    revenue: number;
    tax: number;
    discount: number;
  }>;
  topProducts: Array<{ name: string; quantity: number; revenue: number; currency: BackOfficeCurrency }>;
}

export interface BackOfficeTimeClockState {
  current: {
    id: number;
    userId: number;
    storeId: number;
    clockedInAt: string;
    clockedOutAt: null;
    durationMinutes: number;
  } | null;
  entries: readonly {
    id: number;
    userId: number;
    employeeName: string;
    storeId: number;
    storeName: string;
    clockedInAt: string;
    clockedOutAt: string | null;
    durationMinutes: number;
  }[];
  totalsByEmployee: readonly {
    userId: number;
    employeeName: string;
    storeId: number;
    storeName: string;
    entryCount: number;
    durationMinutes: number;
  }[];
  filters: {
    from: string | null;
    until: string | null;
    storeId: number | null;
    employeeId: number | null;
  };
  pagination: { page: number; limit: number; total: number; totalPages: number };
  loading: boolean;
  actionLoading: boolean;
  actionError: string;
  error: string;
  scope: "store" | "self";
}

export interface BackOfficeTimeClockQuery {
  from: string | null;
  until: string | null;
  storeId: number | null;
  employeeId: number | null;
  page: number;
  limit: number;
}

export interface BackOfficeLoyaltyHistory {
  customer: { id: number; name: string; points: number };
  movements: readonly {
    id: number;
    movementType: "earn" | "redeem" | "refund" | "adjustment";
    saleId: string | null;
    points: number;
    balanceAfter: number;
    reason: string;
    createdAt: string;
  }[];
}

export interface BackOfficePaymentMethodState {
  enabled: { Cash: boolean; Card: boolean; Other: boolean };
  customMethods: readonly {
    id: number;
    name: string;
    type: "card" | "cheque" | "other";
    active: boolean;
    allStores: boolean;
    storeIds: readonly number[];
  }[];
  loading: boolean;
  actionLoading: boolean;
  error: string;
}

export interface BackOfficeTaxSettingsState {
  rate: number;
  showRateInPos: boolean;
  taxes: Array<{
    id: number;
    name: string;
    rate: number;
    type: "added" | "included";
    applyByOrderType: boolean;
    orderTypes: string[];
    assignedProductCount: number;
    allStores: boolean;
    storeIds: number[];
    active: boolean;
  }>;
  loading: boolean;
  actionLoading: boolean;
  error: string;
}

export interface BackOfficeReceiptSettings {
  storeId: number;
  header: string;
  footer: string;
  showCustomer: boolean;
  showNotes: boolean;
  showQr: boolean;
  language: "es"|"en";
  updatedAt: string | null;
  loading: boolean;
  actionLoading: boolean;
  error: string;
}

export interface BackOfficePrinterDeviceStatus {
  available: boolean;
  configured: boolean;
  printerName: string | null;
  transport: string | null;
  paperWidthMm: number | null;
  message: string;
}

export interface BackOfficePrinterAppRelease {
  id: string;
  platform: "android" | "windows";
  channel?: "pilot";
  version: string;
  fileName: string;
  minOs: string;
  updatedAt: string;
  description: string;
  fileSizeBytes: number;
  sha256: string;
  downloadUrl: string;
}

export interface BackOfficeAppError {
  id: number;
  source: string;
  platform: "android" | "web";
  message: string;
  stack: string | null;
  createdAt: string;
  userName: string | null;
  storeName: string | null;
}

export interface BackOfficePosSession {
  id: string;
  displayName: string;
  userAgent: string;
  storeId: number|null;
  storeName: string|null;
  createdAt: string|null;
  lastSeenAt: string|null;
  expiresAt: string;
  userId: number;
  userName: string;
  username: string;
  current: boolean;
}

export type BackOfficeManagedRole = "manager" | "cashier";
export type BackOfficePermissionArea = "pos" | "backoffice";

export interface BackOfficeAccessRole {
  id: string;
  name: string;
  baseRole: BackOfficeManagedRole;
  posAccess: boolean;
  backOfficeAccess: boolean;
  permissions: string[];
  employeeCount: number;
}

export interface BackOfficeRoleActionSettings {
  actions: Array<{ id: string; label: string; area: BackOfficePermissionArea }>;
  roles: { manager: string[]; cashier: string[] };
  workspaceAccess: Record<BackOfficeManagedRole, { posAccess: boolean; backOfficeAccess: boolean }>;
  customRoles: BackOfficeAccessRole[];
}

export interface BackOfficeInventoryCountLine {
  id: number;
  productId: number;
  variantId: number | null;
  productName: string;
  variantName: string | null;
  sku: string;
  unitCode: string;
  expectedQuantity: number;
  countedQuantity: number | null;
  unitCost: number | null;
  costCurrency: BackOfficeCurrency | null;
  costDifference: number | null;
}

export type BackOfficeInventoryCountType = "partial" | "complete";

export interface BackOfficeInventoryCountSession {
  id: number;
  storeId: number;
  status: "open" | "completed" | "cancelled";
  countType: BackOfficeInventoryCountType;
  notes: string;
  startedBy: number;
  startedByName: string;
  storeName: string;
  startedAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
  lines: readonly BackOfficeInventoryCountLine[];
}

export interface BackOfficeInventoryCountState {
  current: BackOfficeInventoryCountSession | null;
  detail: BackOfficeInventoryCountSession | null;
  detailLoading: boolean;
  detailError: string;
  history: readonly {
    id: number;
    status: "completed" | "cancelled";
    countType: BackOfficeInventoryCountType;
    notes: string;
    startedAt: string;
    completedAt: string | null;
    cancelledAt: string | null;
    startedByName: string;
    lineCount: number;
    adjustedLines: number;
  }[];
  loading: boolean;
  actionLoading: boolean;
  error: string;
}

export interface BackOfficeInventoryValuationItem {
  productId: number;
  variantId: number | null;
  name: string;
  sku: string;
  categoryId: number | null;
  category: string | null;
  quantity: number;
  unitCode: string;
  unitCost: number | null;
  currency: BackOfficeCurrency | null;
  costDate: string | null;
  salePrice: number | null;
  variablePrice: boolean;
  costInherited: boolean;
}

export interface BackOfficeKitchenPrinter {
  id?: number;
  name: string;
  categoryName: string | null;
  active?: number;
}

export interface BackOfficeRecipe {
  id: number;
  productId: number;
  productName: string;
  unitCode: string;
  yieldQuantity: number;
  packageUnitCode: string;
  packageFactor: number;
  active: number;
  ingredients: Array<{
    productId: number;
    name: string;
    quantity: number;
    unitCode: string;
    packageUnitCode: string;
    packageFactor: number;
  }>;
}

export interface BackOfficeProduction {
  id: number;
  transactionId: number;
  recipeId: number;
  productId: number;
  productName: string;
  quantity: number;
  itemCount: number;
  notes: string;
  createdAt: string;
  storeId: number;
  storeName: string;
  operationType: "production" | "disassembly";
  status: "completed" | "reversed";
  reversedAt: string | null;
  reversedByName?: string | null;
  employeeName?: string;
}

export interface BackOfficeProductionDetail extends BackOfficeProduction {
  reversalReason: string;
  items: Array<{
    id: number;
    recipeId: number;
    productId: number;
    productName: string;
    sku: string;
    quantity: number;
    unitCost: number | null;
    currency: BackOfficeCurrency | null;
  }>;
  producedItems: Array<{
    productId: number;
    productName: string;
    sku: string;
    quantity: number;
    unitCost: number | null;
    currency: BackOfficeCurrency | null;
  }>;
  ingredients: Array<{
    productId: number;
    productName: string;
    sku: string;
    quantity: number;
    unitCost: number | null;
    currency: BackOfficeCurrency | null;
  }>;
  movements: Array<{
    id: number;
    productId: number;
    productName: string;
    unitCode: string;
    movementType: string;
    quantity: number;
    reason: string;
    employeeName: string | null;
    createdAt: string;
  }>;
}

export interface BackOfficeProductionPagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  loading: boolean;
  error: string;
}

export interface BackOfficeViewData {
  products: readonly Product[];
  categories: readonly string[];
  categoryColors: readonly { name: string; color: string }[];
  categoryColorsError: string;
  sales: readonly Sale[];
  salesSummary: BackOfficeSalesSummary;
  discounts: readonly DiscountRule[];
  discountsError: string;
  customers: readonly {
    id: number; name: string; phone: string; email: string; customerCode: string; address: string;
    city: string; state: string; postalCode: string; country: string; note: string; points: number;
  }[];
  customerDatabaseError: string;
  employees: readonly {
    id: number; name: string; username: string; role: "admin" | "manager" | "cashier"; active: number; storeIds: number[];
    accessRoleId: string | null; accessRoleName: string | null;
  }[];
  suppliers: readonly {
    id: number; name: string; contact: string; phone: string; email: string; website: string; address: string;
    address_line_1: string; address_line_2: string; city: string; region: string; postal_code: string;
    country: string; notes: string; active: number;
  }[];
  purchaseOrders: readonly {
    id: number; supplier_id: number; supplier_name: string; store_id: number; reference: string;
    currency: BackOfficeCurrency; status: string; notes: string; created_at: string;
    lines: Array<{
      id: number; product_id: number; product_name: string; unit_code: string; ordered_quantity: number;
      received_quantity: number; expected_unit_cost: number;
    }>;
  }[];
  transfers: readonly {
    id: number; source_store_id: number; source_store_name: string; destination_store_id: number;
    destination_store_name: string; reference: string; status: string; notes: string; created_at: string;
    transfer_date: string; dispatched_at: string | null; last_received_at: string | null;
    received_at: string | null; created_by: string | null;
    lines: Array<{
      id: number; product_id: number; product_name: string; sku: string | null; unit_code: string; requested_quantity: number;
      dispatched_quantity: number; received_quantity: number;
    }>;
  }[];
  inventoryReceipts: readonly {
    id: number; product_id: number; product_name: string; quantity: number; unit_cost: number | null;
    currency: BackOfficeCurrency; supplier: string; reference: string; created_at: string;
  }[];
  inventoryMovements: readonly {
    id: number; adjustment_id: number | null; product_id: number; product_name: string; unit_code: string; movement_type: string;
    quantity: number; reason: string; user_name: string | null; created_at: string;
  }[];
  inventoryMovementsError: string;
  inventoryAdjustments: readonly {
    id: number; store_id: number; store_name: string; reason: string; notes: string;
    created_at: string; user_name: string | null;
    lines: Array<{
      id: number; adjustment_id: number; product_id: number; product_name: string; sku: string;
      unit_code: string; quantity: number; stock_before: number; stock_after: number;
    }>;
  }[];
  inventoryAdjustmentsError: string;
  inventoryReceiptsError: string;
  inventoryCount: BackOfficeInventoryCountState;
  inventoryValuation: readonly BackOfficeInventoryValuationItem[];
  inventoryValuationError: string;
  modifiers: readonly {
    id: number; name: string; required: boolean;
    options: Array<{ id: number; name: string; priceAdjustment: number }>;
  }[];
  stores: readonly { id: number; name: string; address: string }[];
  loyaltyConfig: {
    enabled: boolean; earn_amount: number; earn_points: number;
    redeem_points: number; redeem_amount: number;
  };
  loyaltyHistory: BackOfficeLoyaltyHistory | null;
  loyaltyHistoryLoading: boolean;
  loyaltyHistoryError: string;
  systemCurrency: BackOfficeCurrency;
  currentStoreId: number | null;
  timeClock: BackOfficeTimeClockState;
  paymentMethods: BackOfficePaymentMethodState;
  taxSettings: BackOfficeTaxSettingsState;
  receiptSettings: BackOfficeReceiptSettings;
  openTicketsEnabled: boolean;
  openTicketsFeatureLoading: boolean;
  openTicketsFeatureSaving: boolean;
  openTicketsFeatureError: string;
  posSessions: readonly BackOfficePosSession[];
  posSessionsLoading: boolean;
  posSessionsActionLoading: boolean;
  posSessionsError: string;
  isAdmin: boolean;
  demoProductsActionLoading: boolean;
  demoProductsActionError: string;
  canManageEmployees: boolean;
  userPermissions: readonly string[];
  roleActionSettings: BackOfficeRoleActionSettings;
  roleActionSettingsError: string;
  roleActionSettingsSaving: boolean;
  orderTypes: readonly string[];
  orderTypeSettingsError: string;
  orderTypeSettingsSaving: boolean;
  kitchenPrinters: readonly BackOfficeKitchenPrinter[];
  kitchenPrintersError: string;
  kitchenPrintersSaving: boolean;
  printerDeviceStatus: BackOfficePrinterDeviceStatus;
  printerAppReleases: readonly BackOfficePrinterAppRelease[];
  printerAppLoading: boolean;
  printerAppError: string;
  appErrorLogs: readonly BackOfficeAppError[];
  appErrorLogsLoading: boolean;
  appErrorLogsError: string;
  recipes: readonly BackOfficeRecipe[];
  productionOrders: readonly BackOfficeProduction[];
  productionPagination: BackOfficeProductionPagination;
  productionDetail: BackOfficeProductionDetail | null;
  productionDetailLoading: boolean;
  productionDetailError: string;
  recipeSaveError: string;
  recipeSaving: boolean;
  productionError: string;
  productionSaving: boolean;
  canManageDemoProducts: boolean;
}

export interface BackOfficeViewProps extends BackOfficeViewData {
  pageId: string;
}

export interface BackOfficeViewEvents {
  createProduct: [];
  editProduct: [product: Product];
  adjustStock: [product?: Product];
  receiveInventory: [productId?: number];
  manageCategories: [];
  manageModifiers: [];
  createSupplier: [];
  editSupplier: [supplier: BackOfficeViewData["suppliers"][number]];
  archiveSupplier: [supplier: BackOfficeViewData["suppliers"][number]];
  createPurchaseOrder: [];
  sendPurchaseOrder: [order: BackOfficeViewData["purchaseOrders"][number]];
  receivePurchaseOrder: [order: BackOfficeViewData["purchaseOrders"][number]];
  cancelPurchaseOrder: [order: BackOfficeViewData["purchaseOrders"][number]];
  createTransfer: [];
  dispatchTransfer: [transfer: BackOfficeViewData["transfers"][number]];
  receiveTransfer: [
    transfer: BackOfficeViewData["transfers"][number],
    lines?: Array<{ lineId: number; quantity: number }>
  ];
  cancelTransfer: [transfer: BackOfficeViewData["transfers"][number]];
  createCustomer: [];
  importCustomers: [file: File];
  exportCustomers: [];
  editCustomer: [customer: BackOfficeViewData["customers"][number]];
  archiveCustomer: [customer: BackOfficeViewData["customers"][number]];
  createEmployee: [];
  editEmployee: [employee: BackOfficeViewData["employees"][number]];
  toggleEmployeeStatus: [employee: BackOfficeViewData["employees"][number]];
  bulkEmployeeStatusChange: [employeeIds: number[], active: boolean];
  configureLoyalty: [];
  viewCustomerLoyalty: [customerId: number];
  clearCustomerLoyalty: [];
  clearDemoProducts: [];
  createStore: [];
  editStore: [store: BackOfficeViewData["stores"][number]];
  archiveStore: [store: BackOfficeViewData["stores"][number]];
  createDiscount: [];
  editDiscount: [discount: DiscountRule];
  toggleDiscountStatus: [discount: DiscountRule];
  archiveDiscounts: [discountIds: number[]];
  clockIn: [];
  clockOut: [];
  refreshTimeClock: [query: BackOfficeTimeClockQuery];
  createTimeClockEntry: [input: {
    userId: number;
    storeId: number;
    clockedInAt: string;
    clockedOutAt: string;
  }];
  refreshInventoryCount: [];
  startInventoryCount: [input: {
    countType: BackOfficeInventoryCountType;
    notes: string;
    productIds: number[];
  }];
  viewInventoryCount: [sessionId: number];
  cancelInventoryCount: [];
  saveInventoryCount: [lines: Array<{ id: number; countedQuantity: number }>];
  completeInventoryCount: [];
  savePaymentMethods: [enabled: BackOfficePaymentMethodState["enabled"]];
  saveCustomPaymentMethod: [method: {
    id: number | null;
    name: string;
    type: "card" | "cheque" | "other";
    active: boolean;
    allStores: boolean;
    storeIds: number[];
  }];
  saveTaxRate: [rate: number];
  saveTaxRateVisibility: [enabled: boolean];
  loadReceiptSettings: [storeId: number];
  saveReceiptSettings: [settings: Omit<BackOfficeReceiptSettings, "loading"|"actionLoading"|"error"|"updatedAt">];
  saveOpenTicketsFeature: [enabled: boolean];
  loadPosSessions: [];
  revokePosSession: [sessionId: string];
  revokeOtherPosSessions: [];
  saveTax: [tax: {
    id: number | null;
    name: string;
    rate: number;
    type: "added" | "included";
    applyByOrderType: boolean;
    orderTypes: string[];
    allStores: boolean;
    storeIds: number[];
  }];
  archiveTax: [taxId: number];
  saveRolePermissions: [
    role: "manager" | "cashier",
    permissions: string[],
    workspaceAccess: { posAccess: boolean; backOfficeAccess: boolean }
  ];
  saveAccessRole: [role: Omit<BackOfficeAccessRole, "employeeCount"> & { id: string | null }];
  deleteAccessRole: [roleId: string];
  saveOrderTypes: [types: string[]];
  saveKitchenPrinters: [printers: BackOfficeKitchenPrinter[]];
  testKitchenPrinter: [printer: BackOfficeKitchenPrinter];
  refreshPrinterStatus: [];
  configurePrinter: [];
  printTestReceipt: [];
  loadPrinterAppReleases: [];
  loadAppErrorLogs: [];
  saveRecipe: [recipe: {
    id: number | null;
    productId: number;
    yieldQuantity: number;
    yieldUnitCode: string;
    ingredients: Array<{ productId: number; quantity: number; unitCode: string }>;
  }];
  archiveRecipe: [recipe: BackOfficeRecipe];
  completeProduction: [production: {
    operationType: "production" | "disassembly";
    items: Array<{ recipeId: number; quantity: number; unitCode: string }>;
    notes: string;
    storeId: number;
  }];
  loadProductions: [query: {
    storeId: number;
    page: number;
    limit: number;
    status: "all" | "completed" | "reversed";
    operationType: "all" | "production" | "disassembly";
    search: string;
  }];
  exportProductions: [];
  viewProduction: [productionId: number];
  reverseProduction: [productionId: number, storeId: number];
}
