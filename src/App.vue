<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import BackOfficeView from "./components/BackOfficeView.vue";
import BackOfficeSearchSelect from "./components/BackOfficeSearchSelect.vue";
import GlobalLoader from "./components/GlobalLoader.vue";
import SuperadminErrorLogPanel from "./components/SuperadminErrorLogPanel.vue";
import SuperadminEmailLogPanel from "./components/SuperadminEmailLogPanel.vue";
import coffeeProductArt from "./assets/product-defaults/coffee.svg";
import drinkProductArt from "./assets/product-defaults/drinks.svg";
import foodProductArt from "./assets/product-defaults/food.svg";
import dessertProductArt from "./assets/product-defaults/dessert.svg";
import defaultProductArt from "./assets/product-defaults/default.svg";
import { productArtworkForCategory } from "./product-art";
import { reportHandledApplicationError } from "./app-error-logger";
import { canOpenView } from "./ai-availability";
import { saasFeatureNoticeAppliesToView } from "./saas-feature-notice";
import { downloadBlob } from "./export-utils";
import { filterPosProducts, resolvePosSearchResult } from "./pos-catalog-utils";
import { convertCurrencyAmount, currencyMultiplier } from "./pos-currency-utils";
import {
  allocateRefundPayments,
  calculateRefundTotals,
  validateRefundPaymentAllocations
} from "./sales-refund-utils";
import { parseManagedModifierGroups } from "./modifier-utils";
import type { ManagedModifierGroup } from "./modifier-utils";
import { demoCatalogItems } from "../server/demo-catalog";
import { loyaltyDiscountForPoints, maximumLoyaltyRedeemPoints } from "../server/loyalty-utils";
import { taxAmountForPrice } from "../server/tax-settings-utils";
import QRCode from "qrcode";
import {
  allowsFractionalQuantity,
  convertToProductUnit,
  formatQuantity,
  measurementUnitLabel,
  PRODUCT_UNITS,
  PACKAGE_UNITS,
  getMeasurementUnit,
  quantityStep,
  isValidQuantity
} from "./measurement-units";
import {
  createOfflineReceiptNumber,
  deleteOfflineSale,
  getOfflineProductConfiguration,
  listOfflineSales,
  offlineSalesScope,
  saveOfflineProductConfiguration,
  saveOfflineSale,
  type OfflineProductConfiguration
} from "./offline-sales";
import type {
  BackOfficeInventoryCountLine,
  BackOfficeInventoryCountType,
  BackOfficeInventoryCountState,
  BackOfficeInventoryValuationItem,
  BackOfficeLoyaltyHistory,
  BackOfficeAccessRole,
  BackOfficePaymentMethodState,
  BackOfficeKitchenPrinter,
  BackOfficeAppError,
  BackOfficePrinterDeviceStatus,
  BackOfficeProduction,
  BackOfficeProductionDetail,
  BackOfficeRecipe,
  BackOfficeTaxSettingsState,
  BackOfficeReceiptSettings,
  BackOfficePosSession,
  BackOfficeTimeClockState,
  BackOfficeTimeClockQuery,
  BackOfficeRoleActionSettings
} from "./backoffice-types";
import type {
  CartLine,
  DiscountRule,
  OfflineSalePayload,
  OfflineSaleRecord,
  OfflineSaleSnapshot,
  Product,
  ProductVariant,
  Sale
} from "./types";
import type { InventoryImportField, InventoryImportMapping } from "../server/inventory-import-utils";
import { normalizeInventoryImportText, parseInventoryCsv, suggestInventoryImportMapping } from "../server/inventory-import-utils";
import type { OpenTicketPayload } from "../server/open-ticket-utils";
import {
  buildAiAnalysisSourceReferences,
  createAiAnalysisXlsx,
  formatAiAnalysisForExport,
  serializeAiAnalysisCsv,
  serializeAiAnalysisJson,
  type AiAnalysisDataRow,
  type AiAnalysisExportFormat,
  type AiAnalysisExportRecord
} from "./ai-analysis-export";

const fallbackProducts: Product[] = demoCatalogItems.map((item, index) => ({
  ...item,
  id: index + 1,
  isDemo: true
}));

const products = ref<Product[]>(fallbackProducts);
const demoProductsActionLoading = ref(false);
const demoProductsActionError = ref("");
function productInputUnits(productId: number) {
  const product = products.value.find((entry) => entry.id === productId);
  const baseUnit = getMeasurementUnit(product?.unitCode || "piece");
  return [
    ...PRODUCT_UNITS.filter((unit) => unit.dimension === baseUnit?.dimension),
    ...PACKAGE_UNITS.filter((unit) => unit.code === product?.packageUnitCode)
  ];
}
const categories = ref(["All", "Coffee", "Cold Drinks", "Food", "Desserts"]);
const categoryColors = ref<Array<{ name: string; color: string }>>([]);
const categoryColorsError = ref("");
const activeCategory = ref("All");
const searchQuery = ref("");
const cart = ref<CartLine[]>([]);
const selectedCartLineKeys = ref<string[]>([]);
const bulkDiscountPercent = ref<number | null>(null);
type ModifierOption = {id:number;name:string;priceAdjustment:number};
type ModifierGroup = {id:number;name:string;required:boolean;minSelections:number;maxSelections:number;options:ModifierOption[]};
const variablePriceOpen = ref(false);
const variablePriceProduct = ref<Product|null>(null);
const variablePriceVariant = ref<ProductVariant|null>(null);
const variablePriceModifiers = ref<CartLine["modifiers"]>([]);
const variablePriceInput = ref<number|null>(null);
const modifierGroups = ref<ModifierGroup[]>([]);
const modifierManagerOpen = ref(false);
const modifierManagerGroups = ref<ManagedModifierGroup[]>([]);
const modifierForm = ref({
  id: null as number | null,
  name: "",
  required: false,
  minSelections: 0,
  maxSelections: 1,
  availableInAllStores: true,
  storeIds: [] as number[],
  options: [{ name: "", priceAdjustment: 0 }] as Array<{ id?: number; name: string; priceAdjustment: number }>
});
const modifierSaving = ref(false);
const activeModifierManagerGroups = computed(() => modifierManagerGroups.value.filter((group) => group.active === 1));
const modifierProductOpen = ref(false);
const modifierProductId = ref(0);
const modifierProductGroups = ref<number[]>([]);
const modifierSelectionOpen = ref(false);
const modifierSelectionProduct = ref<Product|null>(null);
const modifierSelectionGroups = ref<ModifierGroup[]>([]);
const modifierSelections = ref<Record<number, number[]>>({});
const variantSelectionOpen = ref(false);
const variantSelectionProduct = ref<Product|null>(null);
const variantSelectionOptions = ref<ProductVariant[]>([]);
const selectedVariant = ref<ProductVariant|null>(null);
const variantManagerOpen = ref(false);
const variantManagerProduct = ref<Product|null>(null);
const variantManagerOptions = ref<ProductVariant[]>([]);
const variantForm = ref({ id:null as number|null, name:"", sku:"", priceAdjustment:0, stock:0 });
const discount = ref(0);
const discounts = ref<DiscountRule[]>([]);
const discountsError = ref("");
const selectedDiscountId = ref<number | null>(null);
const selectedDiscountPin = ref("");
const manualDiscountValue = ref<number | null>(null);
const discountSelection = computed({
  get: () => selectedDiscountId.value?.toString() || "",
  set: (value: string) => selectDiscountRule(value ? Number(value) : null)
});
const checkoutOpen = ref(false);
const cartOpen = ref(false);
const sidebarOpen = ref(false);
type PaymentMethodCode = string;
const paymentMethodState = ref<BackOfficePaymentMethodState>({
  enabled: { Cash: true, Card: true, Other: true },
  customMethods: [],
  loading: false,
  actionLoading: false,
  error: ""
});
const paymentMethod = ref<PaymentMethodCode>("Cash");
type CheckoutCurrencyQuote = {
  quoteId:string;
  baseCurrency:CurrencyCode;
  alternateCurrency:CurrencyCode;
  usdToMxn:number;
  conversionMultiplier:number;
  rateDate:string;
  expiresAt:string;
};
type CheckoutPayment = {
  method:PaymentMethodCode;
  currency:CurrencyCode;
  amount:number|null;
  cashReceived:number|null;
};
const checkoutCurrency = ref<CurrencyCode>("MXN");
const checkoutCurrencyQuote = ref<CheckoutCurrencyQuote|null>(null);
const checkoutCurrencyQuoteLoading = ref(false);
const checkoutCurrencyQuoteError = ref("");
const builtInPaymentMethodOptions: Array<{ code: PaymentMethodCode; symbol: string; description: string; label: string }> = [
  { code: "Cash", symbol: "$", description: "Recibe efectivo y calcula el cambio.", label: "Efectivo" },
  { code: "Card", symbol: "▰", description: "Crédito o débito", label: "Tarjeta" },
  { code: "Other", symbol: "•••", description: "Método personalizado", label: "Otro" }
];
const paymentMethodOptions = computed(() => {
  const builtIn = builtInPaymentMethodOptions.filter((option) => paymentMethodState.value.enabled[option.code as "Cash" | "Card" | "Other"]);
  const storeId = selectedStoreId.value;
  const custom = paymentMethodState.value.customMethods
    .filter((method) => method.active && (method.allStores || (storeId !== null && method.storeIds.includes(storeId))))
    .map((method) => ({
      code: method.name,
      symbol: method.type === "card" ? "▰" : method.type === "cheque" ? "▤" : "•••",
      description: `Método personalizado · ${method.type === "card" ? "Tarjeta" : method.type === "cheque" ? "Cheque" : "Otro"}`,
      label: method.name
    }));
  return [...builtIn, ...custom];
});
const enabledPaymentMethodOptions = computed(() => paymentMethodOptions.value);
const cashReceived = ref<number | null>(null);
const splitPayments = ref<CheckoutPayment[]>([]);
const splitPaymentOptionsOpen = ref(false);
const taxRate = ref(0.08);
const taxSettingsState = ref<BackOfficeTaxSettingsState>({
  rate: 0.08,
  showRateInPos: false,
  taxes: [],
  loading: false,
  actionLoading: false,
  error: ""
});
const receiptSettingsState = ref<BackOfficeReceiptSettings>({
  storeId:0,
  header:"",
  footer:"",
  showCustomer:false,
  showNotes:false,
  showQr:false,
  language:"es",
  updatedAt:null,
  loading:false,
  actionLoading:false,
  error:""
});
const backOfficeReceiptSettingsState = ref<BackOfficeReceiptSettings>({
  storeId:0,
  header:"",
  footer:"",
  showCustomer:false,
  showNotes:false,
  showQr:false,
  language:"es",
  updatedAt:null,
  loading:false,
  actionLoading:false,
  error:""
});
let receiptSettingsRequestSequence = 0;
const receiptQrDataUrl = ref("");
const toast = ref("");
const toastTimer = ref<number | null>(null);
const saasFeatureNoticeOpen = ref(false);
const saasFeatureNoticeMessage = ref("La función solicitada no está incluida en el plan de esta organización.");
let saasFeatureNoticeTimer: number | null = null;
let originalWindowFetch: typeof window.fetch | null = null;
const sales = ref<Sale[]>([]);
const receiptToPrint = ref<Sale | null>(null);
const kitchenPrintMode = ref(false);
const kitchenPrintDestination = ref("");
const activeView = ref<"pos"|"items"|"inventory-import"|"purchasing"|"receipts"|"stores"|"customers"|"employees"|"reports"|"integrations"|"backoffice-ai"|"shifts"|"backups"|"settings"|"forecasts"|"print-downloads"|"back-office"|"superadmin"|"subscription">("pos");
let viewBeforeSaasPlans: typeof activeView.value = "pos";
const saasPlans = ref<SaasPlan[]>([]);
const saasPlanSelection = ref("starter");
const saasBillingLoading = ref(false);
const saasBillingError = ref("");
const subscriptionRequired = computed(() =>
  Boolean(authUser.value?.organization && authUser.value.subscription?.access_allowed !== true)
);
const workspaceAccess = ref({ posAccess: false, backOfficeAccess: false });
const apiFeatures = ref<string[]>([]);

function hasApiFeature(feature: string) {
  return apiFeatures.value.includes(feature);
}

function hasSaasEntitlement(entitlement: string) {
  const user = authUser.value;
  return !user?.organization || user.subscription?.entitlements?.[entitlement] === true;
}

function isPosWorkspaceView(view: typeof activeView.value) {
  return view === "pos" || view === "receipts" || view === "shifts";
}

function applyWorkspaceAccess(access: { posAccess: boolean; backOfficeAccess: boolean }) {
  workspaceAccess.value = access;
  if (isPosWorkspaceView(activeView.value) && !access.posAccess) {
    activeView.value = access.backOfficeAccess ? "back-office" : "pos";
  } else if (!isPosWorkspaceView(activeView.value) && !access.backOfficeAccess) {
    activeView.value = access.posAccess ? "pos" : "back-office";
  }
}

function scrollActiveViewToTop() {
  void nextTick(() => {
    const scrollableView = document.querySelector<HTMLElement>(
      ".pos-content .management-panel, .pos-content .catalog-panel, .pos-content .back-office-page"
    );
    if (scrollableView) scrollableView.scrollTop = 0;
  });
}

watch(activeView, scrollActiveViewToTop);

function selectView(view: typeof activeView.value) {
  if (authUser.value?.posMode && !isPosWorkspaceView(view)) return;
  if (!canOpenView(view, officeConnectionStatus.value)) return;
  const allowed = isPosWorkspaceView(view) ? workspaceAccess.value.posAccess : workspaceAccess.value.backOfficeAccess;
  if (!allowed) {
    showToast(`Tu perfil no tiene acceso al ${isPosWorkspaceView(view) ? "TPV" : "Back Office"}.`);
    return;
  }
  const viewWasAlreadyActive = activeView.value === view;
  activeView.value = view;
  if (viewWasAlreadyActive) scrollActiveViewToTop();
  sidebarOpen.value = false;
  if (view === "superadmin") void loadSuperadminConsole();
  if (view === "print-downloads") void loadPrintClientReleases();
  if (view === "forecasts") void generateForecasts();
  if (view === "backoffice-ai") {
    selectedOfficeSources.value = officeOperations.value
      .filter((entry) => entry.operation.id === "backoffice-summary")
      .map((entry) => entry.key);
    selectedOfficeStoreIds.value = selectedStoreId.value
      ? [officeStoreCode(selectedStoreId.value)]
      : [];
  }
}
type PrintClientRelease = {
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
};
type ForecastConfidence = "high"|"medium"|"low"|"insufficient";
type ForecastMetricKey = "sales-MXN"|"sales-USD"|"transactions"|"registeredVisits"|"cashFlow-MXN"|"cashFlow-USD";
type ForecastMetric = {
  key: ForecastMetricKey;
  label: string;
  currency?: CurrencyCode;
  forecast: {
    historyDays:number;
    activeDays:number;
    confidence:ForecastConfidence;
    historyAveragePerDay:number;
    trendPercent:number;
    projections:Record<7|30,{total:number;averagePerDay:number}>;
  };
};
type ForecastInventoryProduct = {
  productId:number;
  name:string;
  stock:number;
  averageDailyDemand:number;
  forecast7:number;
  forecast30:number;
  daysOfStock:number|null;
  confidence:ForecastConfidence;
  risk:"high"|"medium"|"normal";
};
type ForecastBranch = {
  storeId:number;
  storeName:string;
  historyStart:string;
  historyEnd:string;
  metrics:ForecastMetric[];
  inventory:ForecastInventoryProduct[];
};
type ForecastResponse = {
  generatedAt:string;
  referenceDate:string;
  historyDays:number;
  branches:ForecastBranch[];
};
type InventoryRiskAlertItem = Omit<ForecastInventoryProduct,"risk"> & {risk:"high"|"medium";storeId:number;storeName:string};
const printClientReleases = ref<PrintClientRelease[]>([]);
const printClientReleaseLoading = ref(false);
const printClientReleaseError = ref("");
const appErrorLogs = ref<BackOfficeAppError[]>([]);
const appErrorLogsLoading = ref(false);
const appErrorLogsError = ref("");

async function loadPrintClientReleases() {
  printClientReleaseLoading.value = true;
  printClientReleaseError.value = "";
  try {
    const response = await fetch("/api/print-clients/releases", { credentials: "include" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `No se pudieron cargar los instaladores (HTTP ${response.status}).`);
    printClientReleases.value = data.releases;
  } catch (error) {
    printClientReleaseError.value = error instanceof Error ? error.message : "No se pudieron cargar los instaladores.";
  } finally {
    printClientReleaseLoading.value = false;
  }
}

async function loadAppErrorLogs() {
  appErrorLogsLoading.value = true;
  appErrorLogsError.value = "";
  try {
    const response = await fetch("/api/app-errors", { credentials: "include" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `No se pudieron cargar los logs (HTTP ${response.status}).`);
    appErrorLogs.value = Array.isArray(data.logs) ? data.logs : [];
  } catch (error) {
    appErrorLogsError.value = error instanceof Error ? error.message : "No se pudieron cargar los logs.";
  } finally {
    appErrorLogsLoading.value = false;
  }
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
type OfficeOperation = { id: string; name: string; description?: string; query_params?: string[] };
type OfficeIntegration = { id: string; name: string; operations?: OfficeOperation[] };
type OfficeQuerySource = { integration_id: string; operation_id: string; params: Record<string, string> };
type OfficeAnswerSource = { id:number;integration_id:string;integration:string;operation_id:string;operation:string;store_id?:string };
const aiAnalysisExportFormats: AiAnalysisExportFormat[] = ["pdf", "docx", "xlsx", "pptx", "csv", "json"];
type OfficeConversationTurn = { role:"user"|"assistant";content:string };
type OfficeHistoryEntry = {
  id:string;
  question:string;
  answer:string;
  model:string;
  reportId:number;
  savedAt:string;
  sources:OfficeAnswerSource[];
  structuredData?:AiAnalysisDataRow[];
  section?: "integrations" | "backoffice-ai";
  sourceKeys:string[];
  storeIds:string[];
  sourceParams:Record<string,Record<string,string>>;
  querySources:OfficeQuerySource[];
  contextKey:string;
  conversation:OfficeConversationTurn[];
};
type OfficeFavorite = {
  id:string;
  question:string;
  savedAt:string;
  sourceKeys:string[];
  storeIds:string[];
  sourceParams:Record<string,Record<string,string>>;
};
type OfficeAssistantLibrary = { history:OfficeHistoryEntry[];favorites:OfficeFavorite[] };
type OfficeModel = {
  name: string;
  size?: number;
  parameter_size?: string;
  capabilities?: string[];
  chat_supported?: boolean;
};
type CurrencyCode = "MXN" | "USD";
type BackupSettings = { enabled:boolean; scheduled_time:string; retention_days:number; last_scheduled_date:string|null; updated_at:string; timezone:string };
type BackupRun = { id:number; trigger_type:"scheduled"|"manual"; status:"running"|"completed"|"failed"; report_date:string; snapshot_count:number; deleted_count:number; started_at:string; completed_at:string|null; error:string|null };
type StoreOption = {id:number;name:string;address:string};
type SaasPlan = {id:string;nombre:string;descripcion:string;precio:number|null;moneda:string;intervalo:string};
type SaasSubscription = {status:string;plan:{id:string;name:string}|null;current_period_end:string|null;access_allowed:boolean;billing_portal_available:boolean;can_checkout:boolean;entitlements:Record<string,boolean>};
type SessionUser = {
  id:number;name:string;username:string;role:string;isSuperadmin?:boolean;accessRoleId:string|null;
  storeId:number;stores:StoreOption[];posMode:boolean;
  organization?:{id:number;name:string;role:"admin"|"member"}|null;
  subscription?:SaasSubscription|null;
};
const authUser = ref<SessionUser|null>(null);
const saasPlanViewHidden = computed(() =>
  Boolean(authUser.value?.posMode && authUser.value.subscription?.access_allowed === true)
);
watch(saasPlanViewHidden, (hidden) => {
  if (hidden && activeView.value === "subscription") activeView.value = "pos";
});
const globalLoading = ref(true);
let globalLoadingTasks = 0;
function beginGlobalLoading() {
  globalLoadingTasks += 1;
  globalLoading.value = true;
}
function finishGlobalLoading() {
  globalLoadingTasks -= 1;
  globalLoading.value = globalLoadingTasks > 0;
}
const networkOnline = ref(typeof navigator === "undefined" || navigator.onLine);
const offlineSales = ref<OfflineSaleRecord[]>([]);
const otherScopeOfflineSalesCount = ref(0);
const offlineSalesSyncing = ref(false);
const offlineSyncAuthRequired = ref(false);
const offlineStorageError = ref("");
const offlineQueueOpen = ref(false);
const productCatalogScope = ref("");
const saleSubmitting = ref(false);
const serviceOnline = ref(false);
const selectedStoreId = ref<number|null>(null);
const isLoginView = ref(typeof window !== "undefined" && window.location.hash === "#landing-login");
const modifierGroupsAvailableInCurrentStore = computed(() => activeModifierManagerGroups.value.filter((group) =>
  group.availableInAllStores === 1 || (selectedStoreId.value !== null && group.storeIds.includes(selectedStoreId.value))
));
const currentYear = new Date().getFullYear();
type LandingPrinter = {
  name: string;
  connections: string[];
  format: "Mostrador" | "Portátil" | "Cocina";
  featured?: boolean;
  summary?: string;
};
const landingPrinterCatalog: LandingPrinter[] = [
  { name: "Star mPOP", connections: ["Bluetooth"], format: "Mostrador", featured: true, summary: "Impresora y cajón de efectivo reunidos en un solo equipo." },
  { name: "Star TSP143IIIU", connections: ["USB"], format: "Mostrador" },
  { name: "Star TSP654IILAN", connections: ["Ethernet"], format: "Mostrador" },
  { name: "Star SP742", connections: ["Ethernet"], format: "Cocina" },
  { name: "Star mC-Print3", connections: ["USB", "Bluetooth", "Ethernet"], format: "Mostrador", featured: true, summary: "Ofrece tres opciones de conexión para adaptarse a diferentes instalaciones." },
  { name: "Star TSP143IIILAN", connections: ["Ethernet"], format: "Mostrador" },
  { name: "Star TSP654IIBl", connections: ["Bluetooth"], format: "Mostrador" },
  { name: "Epson TM-m30II-SL", connections: ["USB", "Bluetooth", "Ethernet"], format: "Mostrador", featured: true, summary: "Impresora de mostrador con soporte de tableta integrado." },
  { name: "Epson TM-T20II", connections: ["Ethernet"], format: "Mostrador", featured: true, summary: "Modelo de mostrador con conexión Ethernet." },
  { name: "Epson TM-T88IV", connections: ["Ethernet"], format: "Mostrador" },
  { name: "Epson TM-T88V", connections: ["Ethernet"], format: "Mostrador" },
  { name: "Epson TM-T88VI-i", connections: ["Ethernet"], format: "Mostrador" },
  { name: "Epson TM-m30", connections: ["USB", "Bluetooth", "Ethernet"], format: "Mostrador" },
  { name: "Sam4s GIANT-100D", connections: ["Ethernet"], format: "Mostrador" },
  { name: "Citizen CT-E651ET", connections: ["Ethernet"], format: "Mostrador" },
  { name: "Citizen CT-E651BT", connections: ["Bluetooth"], format: "Mostrador" },
  { name: "Seiko RP-F10 LAN", connections: ["Ethernet"], format: "Mostrador" },
  { name: "SPRT SP-POS890", connections: ["Ethernet"], format: "Mostrador" },
  { name: "GP-U80300I", connections: ["Ethernet"], format: "Mostrador" },
  { name: "GP-58130IIC", connections: ["Ethernet", "Bluetooth"], format: "Mostrador" },
  { name: "GP-L80250II", connections: ["Ethernet"], format: "Mostrador" },
  { name: "Xprinter XP-Q200", connections: ["Ethernet"], format: "Mostrador" },
  { name: "Xprinter XP-Q800", connections: ["Ethernet"], format: "Mostrador" },
  { name: "Posiflex Aura 6900", connections: ["Ethernet"], format: "Mostrador" },
  { name: "Bematech LR2000", connections: ["Ethernet"], format: "Mostrador" },
  { name: "Star SM-T300i", connections: ["Bluetooth"], format: "Portátil" },
  { name: "Star SM-S210i", connections: ["Bluetooth"], format: "Portátil" },
  { name: "Epson TM-P20", connections: ["Bluetooth"], format: "Portátil", featured: true, summary: "Formato portátil para emitir tickets sin depender de una caja fija." },
  { name: "Seiko MP-B20", connections: ["Bluetooth"], format: "Portátil" },
  { name: "Seiko MP-B30", connections: ["Bluetooth"], format: "Portátil", featured: true, summary: "Impresora móvil Bluetooth de 3 pulgadas." },
  { name: "EastRoyce ER-58A", connections: ["Bluetooth"], format: "Portátil" },
  { name: "EastRoyce ER-80WF", connections: ["Bluetooth"], format: "Portátil" }
];
const landingFeaturedPrinters = landingPrinterCatalog.filter((printer) => printer.featured);
const loginForm = ref({ storeId: null as number|null, username: "", password: "" });
const loginMode = ref<"account" | "cashier-pin">("account");
const authPanel = ref<"login" | "recover" | "verify-email" | "register">("login");
const recoveryStep = ref<"request" | "reset" | "done">("request");
const recoveryForm = ref({ username: "", email: "", code: "", password: "" });
const recoveryMessage = ref("");
const recoveryError = ref("");
const recoverySubmitting = ref(false);
const registrationStep = ref<"details" | "verify">("details");
const registrationForm = ref({
  name: "", organizationName: "", username: "", email: "", password: "", confirmPassword: "", code: ""
});
const registrationMessage = ref("");
const registrationError = ref("");
const registrationSubmitting = ref(false);
const emailVerificationStep = ref<"request" | "confirm" | "done">("request");
const emailVerificationForm = ref({ username: "", email: "", code: "" });
const emailVerificationMessage = ref("");
const emailVerificationError = ref("");
const emailVerificationSubmitting = ref(false);
const loginNeedsStoreSelection = ref(false);
const loginAvailableStores = ref<Array<{id:number;name:string}>>([]);
const cashierPin = ref("");
const loginError = ref("");
type LoginTerminalSession = {
  id: string;
  displayName: string;
  storeName: string | null;
  userName: string;
  lastSeenAt: string | null;
  expiresAt: string;
};
const terminalLimitSessions = ref<LoginTerminalSession[]>([]);
const terminalRevocationToken = ref("");
const terminalRevokingSessionId = ref("");
const showTerminalSessionOptions = ref(false);
const loginSubmitting = ref(false);
let cashierPinLoginTimer: number | null = null;
type SuperadminStatus = {
  superadmin: string;
  accounts: number;
  subscriptions: number;
  active_subscriptions: number;
};
type SuperadminAccount = {
  id: number;
  owner_user_id: number;
  name: string;
  status: string;
  owner_name: string;
  owner_username: string;
  owner_active: number;
  tenant_role: string | null;
  store_count: number;
  created_at: string;
  updated_at: string;
};
type SuperadminSubscription = {
  id: number;
  account_id: number;
  account_name: string;
  owner_name: string;
  plan_name: string;
  plan_code: string;
  status: string;
  current_period_end: string|null;
  cancel_at_period_end: boolean;
};
type SuperadminPlan = {
  id: number;
  code: string;
  name: string;
  description: string;
  amount: number|null;
  status: string;
  created_at: string;
  updated_at: string;
};
type SuperadminUser = {
  id: number;
  name: string;
  username: string;
  role: string;
  active: number;
};
const superadminStatus = ref<SuperadminStatus|null>(null);
const superadminAccounts = ref<SuperadminAccount[]>([]);
const superadminSubscriptions = ref<SuperadminSubscription[]>([]);
const superadminPlans = ref<SuperadminPlan[]>([]);
const superadminUsers = ref<SuperadminUser[]>([]);
const superadminLoading = ref(false);
const superadminError = ref("");
const superadminTab = ref<"overview"|"accounts"|"plans"|"subscriptions"|"logs">("overview");
const superadminLogsTab = ref<"api"|"email">("api");
const superadminAccountForm = ref({ id: null as number|null, ownerUserId: null as number|null, name: "", status: "active" });
const superadminPlanForm = ref({ code: "", name: "", description: "", amount: null as number|null, status: "active" });
const superadminSubscriptionForm = ref({
  id: null as number|null,
  accountId: null as number|null,
  planCode: "",
  status: "active",
  currentPeriodEnd: "",
  cancelAtPeriodEnd: false
});

async function loadSuperadminConsole() {
  if (!authUser.value?.isSuperadmin) return;
  superadminLoading.value = true;
  superadminError.value = "";
  try {
    const [statusResponse, accountsResponse, subscriptionsResponse, plansResponse, usersResponse] = await Promise.all([
      fetch("/api/superadmin/status", { credentials: "include", cache: "no-store" }),
      fetch("/api/superadmin/accounts", { credentials: "include", cache: "no-store" }),
      fetch("/api/saas/admin/subscriptions", { credentials: "include", cache: "no-store" }),
      fetch("/api/superadmin/plans", { credentials: "include", cache: "no-store" }),
      fetch("/api/superadmin/users", { credentials: "include", cache: "no-store" })
    ]);
    const statusPayload = await statusResponse.json().catch(() => ({}));
    const accountsPayload = await accountsResponse.json().catch(() => ({}));
    const subscriptionsPayload = await subscriptionsResponse.json().catch(() => ({}));
    const plansPayload = await plansResponse.json().catch(() => ({}));
    const usersPayload = await usersResponse.json().catch(() => ({}));
    if (!statusResponse.ok) throw new Error(statusPayload.error || "No se pudo consultar el estado global.");
    if (!accountsResponse.ok) throw new Error(accountsPayload.error || "No se pudieron consultar las cuentas SaaS.");
    if (!subscriptionsResponse.ok) throw new Error(subscriptionsPayload.error || "No se pudieron consultar las suscripciones.");
    if (!plansResponse.ok) throw new Error(plansPayload.error || "No se pudieron consultar los planes.");
    if (!usersResponse.ok) throw new Error(usersPayload.error || "No se pudieron consultar los usuarios.");
    superadminStatus.value = statusPayload.data;
    superadminAccounts.value = Array.isArray(accountsPayload.data) ? accountsPayload.data : [];
    superadminSubscriptions.value = Array.isArray(subscriptionsPayload.data) ? subscriptionsPayload.data : [];
    superadminPlans.value = Array.isArray(plansPayload.data) ? plansPayload.data : [];
    superadminUsers.value = Array.isArray(usersPayload.data) ? usersPayload.data : [];
  } catch (error) {
    superadminError.value = error instanceof Error ? error.message : "No se pudo cargar la consola de superadministrador.";
  } finally {
    superadminLoading.value = false;
  }
}

async function setSuperadminSubscriptionState(subscriptionId: number, state: "suspend"|"reactivate") {
    superadminLoading.value = true;
    superadminError.value = "";
    try {
      const response = await fetch(`/api/superadmin/subscriptions/${subscriptionId}/${state}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: state === "suspend" ? "Suspensión manual desde consola global" : "Reactivación manual desde consola global" })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error?.message || payload.error || "No se pudo actualizar la suscripción.");
      await loadSuperadminConsole();
      showToast(state === "suspend" ? "Suscripción suspendida." : "Suscripción reactivada.");
    } catch (error) {
      superadminError.value = error instanceof Error ? error.message : "No se pudo actualizar la suscripción.";
    } finally {
      superadminLoading.value = false;
    }
  }

function editSuperadminAccount(account: SuperadminAccount) {
    superadminAccountForm.value = {
      id: account.id,
      ownerUserId: account.owner_user_id,
      name: account.name,
      status: account.status
    };
  }

function resetSuperadminAccountForm() {
    superadminAccountForm.value = { id: null, ownerUserId: null, name: "", status: "active" };
  }

async function saveSuperadminAccount() {
    if (!superadminAccountForm.value.name.trim()) {
      superadminError.value = "El nombre de la cuenta es obligatorio.";
      return;
    }
    if (superadminAccountForm.value.id === null && superadminAccountForm.value.ownerUserId === null) {
      superadminError.value = "Selecciona el usuario propietario.";
      return;
    }
    superadminLoading.value = true;
    superadminError.value = "";
    try {
      const id = superadminAccountForm.value.id;
      const response = await fetch(id === null ? "/api/superadmin/accounts" : `/api/superadmin/accounts/${id}`, {
        method: id === null ? "POST" : "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner_user_id: superadminAccountForm.value.ownerUserId,
          name: superadminAccountForm.value.name,
          status: superadminAccountForm.value.status
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error?.message || payload.error || "No se pudo guardar la cuenta.");
      resetSuperadminAccountForm();
      await loadSuperadminConsole();
      showToast(id === null ? "Cuenta SaaS creada." : "Cuenta SaaS actualizada.");
    } catch (error) {
      superadminError.value = error instanceof Error ? error.message : "No se pudo guardar la cuenta.";
    } finally {
      superadminLoading.value = false;
    }
  }

async function deleteSuperadminAccount(accountId: number) {
    superadminLoading.value = true;
    superadminError.value = "";
    try {
      const response = await fetch(`/api/superadmin/accounts/${accountId}`, {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Eliminacion logica desde la consola SaaS" })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error?.message || payload.error || "No se pudo suspender la cuenta.");
      await loadSuperadminConsole();
      showToast("Cuenta SaaS suspendida.");
    } catch (error) {
      superadminError.value = error instanceof Error ? error.message : "No se pudo suspender la cuenta.";
    } finally {
      superadminLoading.value = false;
    }
  }

function editSuperadminPlan(plan: SuperadminPlan) {
    superadminPlanForm.value = {
      code: plan.code,
      name: plan.name,
      description: plan.description,
      amount: plan.amount,
      status: plan.status
    };
  }

function resetSuperadminPlanForm() {
    superadminPlanForm.value = { code: "", name: "", description: "", amount: null, status: "active" };
  }

async function saveSuperadminPlan() {
    if (!superadminPlanForm.value.name.trim()) {
      superadminError.value = "El nombre del plan es obligatorio.";
      return;
    }
    if (!superadminPlanForm.value.code.trim()) {
      superadminError.value = "El codigo del plan es obligatorio.";
      return;
    }
    const existing = superadminPlans.value.some((plan) => plan.code === superadminPlanForm.value.code);
    superadminLoading.value = true;
    superadminError.value = "";
    try {
      const response = await fetch(existing ? `/api/superadmin/plans/${encodeURIComponent(superadminPlanForm.value.code)}` : "/api/superadmin/plans", {
        method: existing ? "PUT" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: superadminPlanForm.value.code,
          name: superadminPlanForm.value.name,
          description: superadminPlanForm.value.description,
          amount: superadminPlanForm.value.amount,
          status: superadminPlanForm.value.status
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error?.message || payload.error || "No se pudo guardar el plan.");
      resetSuperadminPlanForm();
      await loadSuperadminConsole();
      showToast(existing ? "Plan actualizado." : "Plan creado.");
    } catch (error) {
      superadminError.value = error instanceof Error ? error.message : "No se pudo guardar el plan.";
    } finally {
      superadminLoading.value = false;
    }
  }

async function deleteSuperadminPlan(planCode: string) {
    superadminLoading.value = true;
    superadminError.value = "";
    try {
      const response = await fetch(`/api/superadmin/plans/${encodeURIComponent(planCode)}`, {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Archivado desde la consola SaaS" })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error?.message || payload.error || "No se pudo archivar el plan.");
      await loadSuperadminConsole();
      showToast("Plan archivado.");
    } catch (error) {
      superadminError.value = error instanceof Error ? error.message : "No se pudo archivar el plan.";
    } finally {
      superadminLoading.value = false;
    }
  }

function editSuperadminSubscription(subscription: SuperadminSubscription) {
    superadminSubscriptionForm.value = {
      id: subscription.id,
      accountId: subscription.account_id,
      planCode: subscription.plan_code,
      status: subscription.status,
      currentPeriodEnd: subscription.current_period_end ? String(subscription.current_period_end).slice(0, 16) : "",
      cancelAtPeriodEnd: subscription.cancel_at_period_end
    };
  }

function resetSuperadminSubscriptionForm() {
    superadminSubscriptionForm.value = {
      id: null,
      accountId: null,
      planCode: "",
      status: "active",
      currentPeriodEnd: "",
      cancelAtPeriodEnd: false
    };
  }

async function saveSuperadminSubscription() {
    if (superadminSubscriptionForm.value.accountId === null || !superadminSubscriptionForm.value.planCode) {
      superadminError.value = "Selecciona una cuenta y un plan.";
      return;
    }
    superadminLoading.value = true;
    superadminError.value = "";
    try {
      const id = superadminSubscriptionForm.value.id;
      const response = await fetch(id === null ? "/api/saas/admin/subscriptions" : `/api/saas/admin/subscriptions/${id}`, {
        method: id === null ? "POST" : "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          account_id: superadminSubscriptionForm.value.accountId,
          plan_id: superadminSubscriptionForm.value.planCode,
          status: superadminSubscriptionForm.value.status,
          current_period_end: superadminSubscriptionForm.value.currentPeriodEnd
            ? new Date(superadminSubscriptionForm.value.currentPeriodEnd).toISOString()
            : null,
          cancel_at_period_end: superadminSubscriptionForm.value.cancelAtPeriodEnd
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error?.message || payload.error || "No se pudo guardar la suscripción.");
      resetSuperadminSubscriptionForm();
      await loadSuperadminConsole();
      showToast(id === null ? "Suscripción creada." : "Suscripción actualizada.");
    } catch (error) {
      superadminError.value = error instanceof Error ? error.message : "No se pudo guardar la suscripción.";
    } finally {
      superadminLoading.value = false;
    }
  }

async function deleteSuperadminSubscription(subscriptionId: number) {
    superadminLoading.value = true;
    superadminError.value = "";
    try {
      const response = await fetch(`/api/saas/admin/subscriptions/${subscriptionId}`, {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Cancelacion logica desde la consola SaaS" })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error?.message || payload.error || "No se pudo cancelar la suscripción.");
      await loadSuperadminConsole();
      showToast("Suscripción cancelada.");
    } catch (error) {
      superadminError.value = error instanceof Error ? error.message : "No se pudo cancelar la suscripción.";
    } finally {
      superadminLoading.value = false;
    }
}
const stores = ref<StoreOption[]>([]);
const selectedForecastStoreIds = ref<number[]>([]);
const forecastData = ref<ForecastResponse|null>(null);
const forecastLoading = ref(false);
const forecastError = ref("");
const forecastAiLoading = ref(false);
const forecastAiError = ref("");
const forecastAiMessage = ref("");
const forecastAiSources = ref<OfficeAnswerSource[]>([]);
const forecastAiReportId = ref<number|null>(null);
const forecastAiExportRecord = ref<AiAnalysisExportRecord|null>(null);
const inventoryRiskAlertOpen = ref(false);
const inventoryRiskAlertItems = ref<InventoryRiskAlertItem[]>([]);
const inventoryRiskAlertTotal = ref(0);
const inventoryRiskAlertSignature = ref("");
let dismissedInventoryRiskSignature = "";
type Employee = {
  id:number;name:string;username:string;email:string;emailVerifiedAt?:string|null;role:"admin"|"manager"|"cashier";isSuperadmin?:boolean;active:number;created_at?:string;
  storeIds:number[];accessRoleId:string|null;accessRoleName:string|null;loginPinConfigured?:number;
};
type OpenTicketSummary = {id:string;name:string;orderType:string;updatedAt:string;lineCount:number};
type OpenTicketDetails = OpenTicketSummary & OpenTicketPayload;
type Recipe = {id:number;productId:number;productName:string;active:number;ingredients:Array<{productId:number;name:string;quantity:number}>};
type ProductionOrder = BackOfficeProduction;
type KitchenPrinter = {id?:number;name:string;categoryName:string|null;active?:number;updatedAt?:string};
type RoleActionSettings = BackOfficeRoleActionSettings;
type ManagedCategory = {id:number;name:string;color:string;active:number;productCount:number;printerCount:number};
type InventoryReceipt = {id:number;product_id:number;product_name:string;quantity:number;unit_cost:number|null;currency:CurrencyCode;supplier:string;reference:string;received_by:string|null;created_at:string};
type InventoryMovement = {id:number;adjustment_id:number|null;product_id:number;store_id:number;movement_type:string;quantity:number;reason:string;user_id:number|null;product_name:string;unit_code:string;user_name:string|null;created_at:string};
type InventoryAdjustmentReason = "receive_items" | "inventory_count" | "loss" | "damaged";
type InventoryAdjustmentLineForm = {key:number;productId:number;quantity:number | "";unitCode:string};
type InventoryAdjustment = {
  id:number; store_id:number; store_name:string; reason:InventoryAdjustmentReason; notes:string;
  created_at:string; user_name:string|null;
  lines:Array<{
    id:number; adjustment_id:number; product_id:number; product_name:string; sku:string;
    unit_code:string; quantity:number; stock_before:number; stock_after:number;
  }>;
};
type Supplier = {
  id:number;name:string;contact:string;phone:string;email:string;website:string;address:string;
  address_line_1:string;address_line_2:string;city:string;region:string;postal_code:string;
  country:string;notes:string;active:number
};
type PurchaseOrderLine = {id:number;product_id:number;product_name:string;unit_code:string;ordered_quantity:number;received_quantity:number;expected_unit_cost:number};
type PurchaseOrder = {id:number;supplier_id:number;supplier_name:string;store_id:number;reference:string;currency:CurrencyCode;status:string;notes:string;lines:PurchaseOrderLine[];created_at:string};
type TransferLine = {id:number;product_id:number;product_name:string;sku:string|null;unit_code:string;requested_quantity:number;dispatched_quantity:number;received_quantity:number};
type StockTransfer = {id:number;source_store_id:number;source_store_name:string;destination_store_id:number;destination_store_name:string;reference:string;status:string;notes:string;lines:TransferLine[];created_at:string;transfer_date:string;dispatched_at:string|null;last_received_at:string|null;received_at:string|null;created_by:string|null};
type StoreNotification = {id:number;eventType:string;title:string;message:string;transferId:number|null;createdAt:string;readAt:string|null};
type CashShiftSummary = {cashSales:number;cashRefunds:number;cashIn:number;cashOut:number;expectedCash:number;countedCash:number|null;difference:number|null};
type ShiftState = {
  shift: {id:number;opening_cash:number;closing_cash:number|null;close_reason:string;currency:CurrencyCode;status:string;opened_at:string;closed_at:string|null}|null;
  summary: CashShiftSummary|null;
  movements: Array<{id:number;type:"cash_in"|"cash_out";amount:number;reason:string;created_at:string}>;
};
type ClosedShiftReceipt = {
  shift: NonNullable<ShiftState["shift"]>;
  summary: CashShiftSummary;
};
const users = ref<Employee[]>([]);
const currentActionPermissions = ref<string[]>([]);
const roleActionSettings = ref<RoleActionSettings>({
  actions: [],
  roles: { manager: [], cashier: [] },
  workspaceAccess: {
    manager: { posAccess: true, backOfficeAccess: true },
    cashier: { posAccess: true, backOfficeAccess: true }
  },
  customRoles: []
});
const roleActionSettingsLoading = ref(false);
const roleActionSettingsSaving = ref(false);
const roleActionSettingsError = ref("");
const orderTypes = ref<string[]>(["Dine-in", "Takeout", "Delivery"]);
const selectedOrderType = ref("Dine-in");
const orderTypeSettingsError = ref("");
const orderTypeSettingsSaving = ref(false);
const kitchenPrinters = ref<KitchenPrinter[]>([]);
const kitchenPrintersError = ref("");
const kitchenPrintersSaving = ref(false);
const printerDeviceStatus = ref<BackOfficePrinterDeviceStatus>({
  available: false,
  configured: false,
  printerName: null,
  transport: null,
  paperWidthMm: null,
  message: "La impresión directa requiere la aplicación nativa Pandemana Print POS."
});
const recipes = ref<Recipe[]>([]);
const productionOrders = ref<ProductionOrder[]>([]);
const productionPagination = ref({
  total: 0, page: 1, limit: 10, totalPages: 0, loading: false, error: ""
});
const productionQuery = ref({
  storeId: selectedStoreId.value ?? 0,
  page: 1,
  limit: 10,
  status: "all" as "all" | "completed" | "reversed",
  operationType: "all" as "all" | "production" | "disassembly",
  search: ""
});
const productionDetail = ref<BackOfficeProductionDetail | null>(null);
const productionDetailLoading = ref(false);
const productionDetailError = ref("");
let productionPageRequestId = 0;
let productionDetailRequestId = 0;
const recipeSaveError = ref("");
const recipeSaving = ref(false);
const productionError = ref("");
const productionSaving = ref(false);
const openTickets = ref<OpenTicketSummary[]>([]);
const openTicketsEnabled = ref(true);
const openTicketsFeatureLoading = ref(false);
const openTicketsFeatureSaving = ref(false);
const openTicketsFeatureError = ref("");
const posSessions = ref<BackOfficePosSession[]>([]);
const posSessionsLoading = ref(false);
const posSessionsActionLoading = ref(false);
const posSessionsError = ref("");
const openTicketsOpen = ref(false);
const openTicketsLoading = ref(false);
const openTicketBusy = ref(false);
const openTicketError = ref("");
const currentOpenTicketId = ref<string | null>(null);
const openTicketSaveOpen = ref(false);
const openTicketName = ref("");
const categoryManagerOpen = ref(false);
const managedCategories = ref<ManagedCategory[]>([]);
const categoryForm = ref({ id: null as number | null, name: "", color: "#9e9e9e" });
const selectedCategoryIds = ref<number[]>([]);
const categoryArchiveBusy = ref(false);
const archivableCategories = computed(() => managedCategories.value.filter((category) =>
  category.active === 1 && category.productCount === 0 && category.printerCount === 0
));
const selectedArchivableCategories = computed(() => archivableCategories.value.filter((category) =>
  selectedCategoryIds.value.includes(category.id)
));
const employeeFormOpen = ref(false);
const employeeForm = ref({
  id: null as number | null, name: "", username: "", email: "", initialEmail: "", emailVerifiedAt: null as string|null,
  role: "cashier" as Employee["role"],
  accessRoleId: null as string | null, password: "", pin: "", loginPin: "", clearLoginPin: false,
  loginPinConfigured: false, active: true, storeIds: [] as number[]
});
const discountFormOpen = ref(false);
const discountDefinitionForm = ref({
  id: null as number | null,
  name: "",
  discountType: "percentage" as DiscountRule["discountType"],
  value: "",
  restricted: false,
  allStores: true,
  storeIds: [] as number[]
});
const inventoryReceipts = ref<InventoryReceipt[]>([]);
const inventoryMovements = ref<InventoryMovement[]>([]);
const inventoryAdjustments = ref<InventoryAdjustment[]>([]);
const inventoryValuation = ref<BackOfficeInventoryValuationItem[]>([]);
const inventoryReceiptsError = ref("");
const inventoryMovementsError = ref("");
const inventoryAdjustmentsError = ref("");
const inventoryValuationError = ref("");
const inventoryCountState = ref<BackOfficeInventoryCountState>({
  current: null,
  detail: null,
  detailLoading: false,
  detailError: "",
  history: [],
  loading: false,
  actionLoading: false,
  error: ""
});
let inventoryCountDetailRequestId = 0;
let timeClockRequestSequence = 0;
const timeClockState = ref<BackOfficeTimeClockState>({
  current: null,
  entries: [],
  totalsByEmployee: [],
  filters: { from: null, until: null, storeId: null, employeeId: null },
  pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
  loading: false,
  actionLoading: false,
  actionError: "",
  error: "",
  scope: "self"
});
const inventoryReceiptOpen = ref(false);
const inventoryReceiptForm = ref({ productId: 0, quantity: 1, unitCode: "piece", unitCost: null as number | null, supplier: "", reference: "" });
const suppliers = ref<Supplier[]>([]);
const purchaseOrders = ref<PurchaseOrder[]>([]);
const stockTransfers = ref<StockTransfer[]>([]);
const storeNotifications = ref<StoreNotification[]>([]);
const notificationUnreadCount = ref(0);
const notificationsOpen = ref(false);
const notificationsLoading = ref(false);
const notificationsError = ref("");
let notificationScopeKey = "";
let notificationHydratedScopeKey = "";
let notificationRequestSequence = 0;
let notificationPollTimer: number|null = null;
let offlineSyncPollTimer: number|null = null;
let refreshingWorkspaceAccess = false;
const supplierFormOpen = ref(false);
const supplierSaving = ref(false);
const supplierForm = ref({
  id: null as number|null, name: "", contact: "", phone: "", email: "", website: "",
  addressLine1: "", addressLine2: "", city: "", region: "", postalCode: "", country: "", notes: ""
});
const purchaseOrderOpen = ref(false);
const purchaseOrderForm = ref({
  supplierId: 0,
  storeId: 1,
  reference: "",
  notes: "",
  lines: [] as Array<{productId:number;quantity:number;unitCost:number}>
});
const transferOpen = ref(false);
const transferForm = ref({
  sourceStoreId: 1,
  destinationStoreId: 0,
  transferDate: "",
  reference: "",
  notes: "",
  lines: [] as Array<{productId:number;quantity:number}>
});
type TransferStockPreview = {id:number;name:string;sku:string|null;unitCode:string;sourceStock:number;destinationStock:number};
const transferStockPreview = ref<TransferStockPreview[]>([]);
const transferStockPreviewLoading = ref(false);
const transferImportInput = ref<HTMLInputElement|null>(null);
let transferStockPreviewSequence = 0;
const currentShift = ref<ShiftState>({ shift: null, summary: null, movements: [] });
const shiftOpeningCash = ref<number | null>(0);
const shiftClosingCash = ref<number | null>(null);
const shiftCloseReason = ref("");
const shiftOpenSaving = ref(false);
const shiftCloseSaving = ref(false);
const closedShiftReceipt = ref<ClosedShiftReceipt | null>(null);
const shiftCloseDifference = computed(() => {
  const expected = currentShift.value.summary?.expectedCash;
  const counted = shiftClosingCash.value;
  if (expected === undefined || counted === null || !Number.isFinite(counted)) return null;
  return Math.round((counted - expected + Number.EPSILON) * 100) / 100;
});
const cashMovementForm = ref({ type: "cash_in" as "cash_in"|"cash_out", amount: null as number|null, reason: "" });
const refundSaleSelection = ref<Sale|null>(null);
const refundQuantities = ref<Record<number, number>>({});
const refundPaymentAmounts = ref<Record<PaymentMethodCode, number>>({ Cash: 0, Card: 0, Other: 0 });
const refundPaymentAmountsDirty = ref(false);
const refundSubmitting = ref(false);
function selectedRefundAmount(sale: Sale, quantities: Record<number, number>) {
  const selectedLines = sale.lines.map((line) => ({
    line,
    quantity: Number(quantities[line.saleLineId] || 0)
  })).filter(({ quantity }) => quantity > 0);
  if (!selectedLines.length) return 0;
  const refundSubtotal = selectedLines.reduce((sum, { line, quantity }) => sum + line.unitPrice * quantity, 0);
  const finalRefund = sale.lines.every((line) =>
    line.refundedQuantity + Number(quantities[line.saleLineId] || 0) === line.quantity
  );
  return calculateRefundTotals(sale, refundSubtotal, sale.refundedAmount || 0, finalRefund).amount;
}
const refundAmountPreview = computed(() => {
  const sale = refundSaleSelection.value;
  return sale ? selectedRefundAmount(sale, refundQuantities.value) : 0;
});
const refundPaymentAmountTotal = computed(() =>
  Math.round(Object.values(refundPaymentAmounts.value).reduce((sum, amount) =>
    sum + (Number.isFinite(amount) ? amount : 0), 0) * 100 + Number.EPSILON) / 100
);
const refundPaymentAmountsValid = computed(() =>
  refundAmountPreview.value > 0 && refundPaymentAmountTotal.value === refundAmountPreview.value
);
function defaultRefundPaymentAmounts(sale: Sale, amount: number): Record<PaymentMethodCode, number> {
  const originalPayments = sale.payments?.length
    ? sale.payments
    : [{ method: sale.paymentMethod, amount: sale.total }];
  const allocations = allocateRefundPayments(amount, originalPayments);
  const amounts: Record<PaymentMethodCode, number> = { Cash: 0, Card: 0, Other: 0 };
  for (const allocation of allocations) amounts[allocation.method] = allocation.amount;
  return amounts;
}
const refundPaymentOptions = computed(() => {
  const options = new Map<string, { code: string; label: string }>();
  for (const option of builtInPaymentMethodOptions) options.set(option.code, option);
  for (const option of paymentMethodOptions.value) options.set(option.code, option);
  for (const payment of refundSaleSelection.value?.payments || []) {
    if (payment.method && !options.has(payment.method)) {
      options.set(payment.method, { code: payment.method, label: paymentLabel(payment.method) });
    }
  }
  return [...options.values()];
});
watch(refundAmountPreview, (amount) => {
  const sale = refundSaleSelection.value;
  if (sale && !refundPaymentAmountsDirty.value) {
    refundPaymentAmounts.value = defaultRefundPaymentAmounts(sale, amount);
  }
});
const report = ref({
  count: 0,
  totalsByCurrency: [] as Array<{
    currency:CurrencyCode;count:number;grossSales:number;refunds:number;netSales:number;
    revenue:number;tax:number;discount:number;
  }>,
  lowStock: 0,
  topProducts: [] as Array<{name:string;quantity:number;revenue:number;currency:CurrencyCode}>
});
const reportProductChart = computed(() => {
  const products = report.value.topProducts;
  const quantities = products.map((product) =>
    Number.isFinite(product.quantity) ? Math.max(0, product.quantity) : 0
  );
  const maximumQuantity = Math.max(0, ...quantities);
  return products.map((product, index) => ({
    ...product,
    barWidth: maximumQuantity > 0 ? `${quantities[index] / maximumQuantity * 100}%` : "0%"
  }));
});
const backupSettings = ref<BackupSettings>({ enabled:true, scheduled_time:"23:00", retention_days:90, last_scheduled_date:null, updated_at:"", timezone:"local" });
const backupRuns = ref<BackupRun[]>([]);
const backupSettingsSaving = ref(false);
const backupRunning = ref(false);
const backupError = ref("");
const systemCurrency = ref<CurrencyCode>("MXN");
const systemCurrencySelection = ref<CurrencyCode>("MXN");
const systemCurrencySaving = ref(false);
const systemCurrencyError = ref("");
const systemCurrencyQuote = ref<{
  quoteId:string;
  fromCurrency:CurrencyCode;
  toCurrency:CurrencyCode;
  usdToMxn:number;
  conversionMultiplier:number;
  rateDate:string;
  expiresAt:string;
  openShiftCount:number;
  affectedCounts:{products:number;variants:number;modifiers:number;discounts:number};
}|null>(null);
const currencyQuoteLoading = ref(false);
const officeSystems = ref<OfficeIntegration[]>([]);
const officeQuestion = ref("");
const officeAnswer = ref<{
  message:string;
  model:string;
  reportId:number;
  savedAt:string;
  question:string;
  sources:OfficeAnswerSource[];
  section:"integrations"|"backoffice-ai";
  storeIds:string[];
  querySources:OfficeQuerySource[];
  structuredData?:AiAnalysisDataRow[];
}|null>(null);
const officeAnswerElement = ref<HTMLElement|null>(null);
const officeModels = ref<OfficeModel[]>([]);
const officeModelError = ref("");
const officeConnectionStatus = ref<"checking"|"connected"|"unavailable">("checking");
const localAiAvailable = computed(() => officeConnectionStatus.value === "connected");
const officeConnectionError = ref("");
const officeSourceError = ref("");
const officeQueryError = ref("");
const officeExportError = ref("");
const officeSetupError = ref("");
const officeSetupMessage = ref("");
const officeSetupLoading = ref(false);
const selectedOfficeSources = ref<string[]>([]);
const selectedOfficeStoreIds = ref<string[]>([]);
const officeSourceParams = ref<Record<string,Record<string,string>>>({});
const officeHistory = ref<OfficeHistoryEntry[]>([]);
const officeFavorites = ref<OfficeFavorite[]>([]);
const officeLibraryError = ref("");
const officeLibraryUserId = ref<number|null>(null);
const officeConversationTurns = ref<OfficeConversationTurn[]>([]);
const officeConversationKey = ref("");
const officeQueryLoading = ref(false);
const officeQueryStage = ref<"sources"|"thinking">("sources");
const officeExporting = ref<AiAnalysisExportFormat | null>(null);
const customers = ref<Array<{
  id: number; name: string; phone: string; email: string; customerCode: string; address: string;
  city: string; state: string; postalCode: string; country: string; note: string; points: number;
}>>([]);
const customerDatabaseError = ref("");
const customerImportLoading = ref(false);
const customerOpen = ref(false);
const customerFormOpen = ref(false);
const customerForm = ref({
  id: null as number | null, name: "", phone: "", email: "", customerCode: "",
  address: "", city: "", state: "", postalCode: "", country: "", note: ""
});
type LoyaltyConfig = {
  enabled: boolean;
  earn_amount: number;
  earn_points: number;
  redeem_points: number;
  redeem_amount: number;
  updated_at: string;
};
const loyaltyConfig = ref<LoyaltyConfig>({enabled:true,earn_amount:10,earn_points:1,redeem_points:100,redeem_amount:1,updated_at:""});
const loyaltyConfigOpen = ref(false);
const loyaltyConfigSaving = ref(false);
const loyaltyConfigError = ref("");
const loyaltyConfigFormValid = computed(() => {
  const config = loyaltyConfig.value;
  return typeof config.enabled === "boolean" &&
    Number.isFinite(config.earn_amount) && config.earn_amount > 0 && config.earn_amount <= 1000000 &&
    Number.isSafeInteger(config.earn_points) && config.earn_points >= 1 && config.earn_points <= 100000 &&
    Number.isSafeInteger(config.redeem_points) && config.redeem_points >= 1 && config.redeem_points <= 1000000 &&
    Number.isFinite(config.redeem_amount) && config.redeem_amount > 0 && config.redeem_amount <= 1000000;
});
const loyaltyHistory = ref<BackOfficeLoyaltyHistory | null>(null);
const loyaltyHistoryLoading = ref(false);
const loyaltyHistoryError = ref("");
let loyaltyHistoryRequestSequence = 0;
const loyaltyRedeemPoints = ref(0);
const noteOpen = ref(false);
const selectedCustomer = ref("");
const saleNote = ref("");
const itemFormOpen = ref(false);
const itemForm = ref({
  id: null as number | null,
  name: "",
  sku: "",
  price: 0,
  variablePrice: false,
  category: "Coffee",
  stock: 0,
  unitCode: "piece",
  packageUnitCode: "",
  packageFactor: 0,
  taxIds: [] as number[],
  color1: "#d9e4cf",
  color2: "#91a783"
});
const productColorPresets = [
  { name: "Salvia", color1: "#d9e4cf", color2: "#91a783" },
  { name: "Arena", color1: "#eddfc9", color2: "#b7a079" },
  { name: "Cielo", color1: "#d4edf0", color2: "#91bdc4" },
  { name: "Durazno", color1: "#f5c47e", color2: "#dc8a3a" },
  { name: "Rosa", color1: "#edc8cc", color2: "#c77f8b" },
  { name: "Lavanda", color1: "#d9d0eb", color2: "#9b84c2" },
  { name: "Cacao", color1: "#d9b98a", color2: "#986338" },
  { name: "Pizarra", color1: "#cbd2d5", color2: "#718188" }
];
type InventoryImportPreviewRow = {
  recordNumber: number;
  name: string;
  sku: string;
  quantity: number | null;
  productId: number | null;
  action: "create" | "update" | null;
  error: string | null;
};
const inventoryImportFileName = ref("");
const inventoryImportCsv = ref("");
const inventoryImportHeaders = ref<string[]>([]);
const inventoryImportMapping = ref<InventoryImportMapping>({ name: "", stock: "", sku: "", price: "", category: "" });
const inventoryImportPreviewRows = ref<InventoryImportPreviewRow[]>([]);
const inventoryImportSummary = ref<{ total: number; ready: number; errors: number; toCreate: number; toUpdate: number } | null>(null);
const inventoryImportFingerprint = ref("");
const inventoryImportError = ref("");
const inventoryImportNotice = ref("");
const inventoryImportBusy = ref(false);
const inventoryImportPage = ref(0);
const inventoryImportPageSize = 100;
const inventoryImportPageCount = computed(() => Math.max(1, Math.ceil(inventoryImportPreviewRows.value.length / inventoryImportPageSize)));
const inventoryImportVisibleRows = computed(() =>
  inventoryImportPreviewRows.value.slice(
    inventoryImportPage.value * inventoryImportPageSize,
    (inventoryImportPage.value + 1) * inventoryImportPageSize
  )
);
const inventoryImportFields: Array<{ key: InventoryImportField; label: string; required: boolean }> = [
  { key: "name", label: "Nombre del producto", required: true },
  { key: "stock", label: "Existencias reales", required: true },
  { key: "sku", label: "SKU / código", required: false },
  { key: "price", label: "Precio (solo para productos nuevos)", required: false },
  { key: "category", label: "Categoría", required: false }
];
const inventoryAdjustOpen = ref(false);
const inventoryAdjustSubmitting = ref(false);
let inventoryAdjustmentLineSequence = 0;
const inventoryAdjustForm = ref({
  reason: "receive_items" as InventoryAdjustmentReason,
  notes: "",
  lines: [] as InventoryAdjustmentLineForm[]
});
const inventoryAdjustmentReasons: Array<{ code: InventoryAdjustmentReason; label: string; quantityLabel: string }> = [
  { code: "receive_items", label: "Recibir artículos", quantityLabel: "Añadir stock" },
  { code: "inventory_count", label: "Recuento de inventario", quantityLabel: "Stock contado" },
  { code: "loss", label: "Pérdida", quantityLabel: "Retirar stock" },
  { code: "damaged", label: "Dañado", quantityLabel: "Retirar stock" }
];
const storeFormOpen = ref(false);
const storeForm = ref({ id: null as number|null, name: "", address: "" });
function localDateInputValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
const reportDate = ref(localDateInputValue());
const reportStoreId = ref("SUC001");
const availableCategories = computed(() => categories.value.filter((category) => category !== "All"));
const activeStore = computed(() => stores.value.find((store) => store.id === selectedStoreId.value) || null);
const currentOfflineScope = computed(() =>
  authUser.value && selectedStoreId.value !== null
    ? offlineSalesScope(authUser.value.id, selectedStoreId.value)
    : ""
);
const currentScopeOfflineSales = computed(() =>
  offlineSales.value.filter((sale) => sale.scope === currentOfflineScope.value)
);
const pendingOfflineSales = computed(() =>
  currentScopeOfflineSales.value.filter((sale) => sale.status === "pending")
);
const reviewOfflineSales = computed(() =>
  currentScopeOfflineSales.value.filter((sale) => sale.status === "review")
);
const selectedCustomerRecord = computed(() =>
  customers.value.find((customer) => customer.name === selectedCustomer.value) || null
);
const eligibleSubtotalBeforeLoyalty = computed(() => {
  const discounts = roundedSaleAmount(roundedSaleAmount(lineDiscountTotal.value) + discountAmount.value);
  return roundedSaleAmount(Math.max(0, subtotal.value - discounts));
});
const maxRedeemableLoyaltyPoints = computed(() => {
  const customer = selectedCustomerRecord.value;
  const config = loyaltyConfig.value;
  if (!customer || !config.enabled) return 0;
  return maximumLoyaltyRedeemPoints(
    customer.points,
    eligibleSubtotalBeforeLoyalty.value,
    config.redeem_points,
    config.redeem_amount
  );
});
const appliedLoyaltyRedeemPoints = computed(() =>
  Math.min(maxRedeemableLoyaltyPoints.value, Math.max(0, Math.floor(Number(loyaltyRedeemPoints.value) || 0)))
);
watch(selectedCustomer, () => {
  loyaltyRedeemPoints.value = 0;
});
watch(maxRedeemableLoyaltyPoints, (maximum) => {
  if (loyaltyRedeemPoints.value > maximum) loyaltyRedeemPoints.value = maximum;
});
function normalizeLoyaltyRedeemPoints() {
  const points = Number(loyaltyRedeemPoints.value);
  loyaltyRedeemPoints.value = Number.isFinite(points)
    ? Math.min(maxRedeemableLoyaltyPoints.value, Math.max(0, Math.floor(points)))
    : 0;
}
const applicableDiscounts = computed(() => discounts.value.filter((rule) =>
  rule.active === 1 && (!rule.storeIds.length || (selectedStoreId.value !== null && rule.storeIds.includes(selectedStoreId.value)))
));
const selectedDiscountRule = computed(() =>
  applicableDiscounts.value.find((rule) => rule.id === selectedDiscountId.value) || null
);
watch(applicableDiscounts, () => {
  if (selectedDiscountId.value !== null && !selectedDiscountRule.value) selectDiscountRule(null);
});

const visibleProducts = computed(() =>
  filterPosProducts(products.value, activeCategory.value, searchQuery.value)
);

function cartLineSelectionKey(line: CartLine) {
  const modifierIds = line.modifiers.map((modifier) => modifier.optionId).sort((left, right) => left - right);
  return JSON.stringify([line.product.id, line.variant?.id ?? null, line.unitPriceOverride ?? null, modifierIds]);
}
const selectedCartLineCount = computed(() =>
  cart.value.filter((line) => selectedCartLineKeys.value.includes(cartLineSelectionKey(line))).length
);
const allCartLinesSelected = computed(() =>
  cart.value.length > 0 && selectedCartLineCount.value === cart.value.length
);
watch(
  () => cart.value.map(cartLineSelectionKey),
  (keys) => {
    const activeKeys = new Set(keys);
    selectedCartLineKeys.value = selectedCartLineKeys.value.filter((key) => activeKeys.has(key));
  }
);

function isCartLineSelected(line: CartLine) {
  return selectedCartLineKeys.value.includes(cartLineSelectionKey(line));
}

function toggleCartLineSelection(line: CartLine) {
  const key = cartLineSelectionKey(line);
  selectedCartLineKeys.value = isCartLineSelected(line)
    ? selectedCartLineKeys.value.filter((selectedKey) => selectedKey !== key)
    : [...selectedCartLineKeys.value, key];
}

function selectAllCartLines() {
  selectedCartLineKeys.value = cart.value.map(cartLineSelectionKey);
}

function clearCartLineSelection() {
  selectedCartLineKeys.value = [];
}

function applyBulkDiscount() {
  const percentage = Number(bulkDiscountPercent.value);
  if (!selectedCartLineCount.value) {
    showToast("Selecciona al menos un producto para aplicar el descuento.");
    return;
  }
  if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
    showToast("Ingresa un descuento entre 0 y 100 por ciento.");
    return;
  }
  const selectedKeys = new Set(selectedCartLineKeys.value);
  for (const line of cart.value) {
    if (!selectedKeys.has(cartLineSelectionKey(line))) continue;
    line.discount = roundedSaleAmount(lineUnitPrice(line) * line.quantity * percentage / 100);
  }
  showToast(`Se aplicó un descuento de ${percentage}% a ${selectedCartLineCount.value} producto(s).`);
}

function resetProductFilters() {
  activeCategory.value = "All";
  searchQuery.value = "";
}

function addSearchResult() {
  const result = resolvePosSearchResult(products.value, visibleProducts.value, searchQuery.value);
  if (result.status === "match") {
    void addToCart(result.product);
  } else if (result.status === "ambiguous") {
    showToast("Hay varios artículos. Selecciona el que deseas agregar.");
  }
}
const productArtwork = {
  coffee: coffeeProductArt,
  drinks: drinkProductArt,
  food: foodProductArt,
  dessert: dessertProductArt,
  default: defaultProductArt
} as const;
function defaultProductImage(category: string | null) {
  return productArtwork[productArtworkForCategory(category)];
}

function lineUnitPrice(line: CartLine) {
  return Math.max(0, (line.unitPriceOverride ?? line.product.price
    + (line.variant?.priceAdjustment || 0))
    + line.modifiers.reduce((sum, modifier) => sum + modifier.priceAdjustment, 0));
}

function isVariablePricedLine(line: CartLine) {
  return line.product.variablePrice === true || line.variant?.variablePrice === true;
}

function addCartLine(
  product: Product,
  variant: ProductVariant | null,
  modifiers: CartLine["modifiers"],
  unitPriceOverride: number | null = null
) {
  if (product.variablePrice || variant?.variablePrice) {
    variablePriceProduct.value = product;
    variablePriceVariant.value = variant;
    variablePriceModifiers.value = modifiers;
    variablePriceInput.value = null;
    variablePriceOpen.value = true;
    return;
  }
  commitCartLine(product, variant, modifiers, unitPriceOverride);
}

function commitCartLine(
  product: Product,
  variant: ProductVariant | null,
  modifiers: CartLine["modifiers"],
  unitPriceOverride: number | null
) {
  const signature = modifiers.map((modifier) => modifier.optionId).sort((a,b) => a-b).join(",");
  const line = cart.value.find((item) =>
    item.product.id === product.id &&
    (item.variant?.id ?? null) === (variant?.id ?? null) &&
    item.modifiers.map((modifier) => modifier.optionId).sort((a,b) => a-b).join(",") === signature &&
    (item.unitPriceOverride ?? null) === unitPriceOverride
  );
  if (line) line.quantity += 1;
  else cart.value.push({ product, quantity: 1, unitPriceOverride, discount: 0, modifiers, variant });
  showToast(`Se agregó ${product.name} al carrito.`);
}

function confirmVariablePrice() {
  const product = variablePriceProduct.value;
  const amount = variablePriceInput.value;
  if (!product || amount === null || !Number.isFinite(amount) || amount < 0 || amount > 100000000) {
    showToast("Ingresa un precio válido, igual o mayor que cero.");
    return;
  }
  commitCartLine(
    product,
    variablePriceVariant.value,
    variablePriceModifiers.value,
    roundedSaleAmount(amount)
  );
  variablePriceOpen.value = false;
  variablePriceProduct.value = null;
  variablePriceVariant.value = null;
  variablePriceModifiers.value = [];
  variablePriceInput.value = null;
}

function cancelVariablePrice() {
  variablePriceOpen.value = false;
  variablePriceProduct.value = null;
  variablePriceVariant.value = null;
  variablePriceModifiers.value = [];
  variablePriceInput.value = null;
  selectedVariant.value = null;
}
const lineDiscountTotal = computed(() => cart.value.reduce((sum, line) => sum + Math.min(Math.max(line.discount || 0, 0), lineUnitPrice(line) * line.quantity), 0));
const subtotal = computed(() => cart.value.reduce((sum, line) => sum + lineUnitPrice(line) * line.quantity, 0));
const discountAmount = computed(() => {
  const rule = selectedDiscountRule.value;
  const eligibleAmount = Math.max(0, subtotal.value - lineDiscountTotal.value);
  if (!rule) return Math.min(discount.value, eligibleAmount);
  const rawAmount = rule.value === null
    ? Number(manualDiscountValue.value || 0)
    : rule.discountType === "percentage"
      ? eligibleAmount * rule.value / 100
      : rule.value;
  return Math.round((Math.min(Math.max(rawAmount, 0), eligibleAmount) + Number.EPSILON) * 100) / 100;
});
const loyaltyRedeemDiscount = computed(() => {
  if (!loyaltyConfig.value.enabled || appliedLoyaltyRedeemPoints.value <= 0) return 0;
  return loyaltyDiscountForPoints(
    appliedLoyaltyRedeemPoints.value,
    eligibleSubtotalBeforeLoyalty.value,
    loyaltyConfig.value.redeem_points,
    loyaltyConfig.value.redeem_amount
  );
});
const taxCalculation = computed(() => {
  const lineNetTotal = Math.round((cart.value.reduce((sum, line) =>
    sum + Math.max(0, lineUnitPrice(line) * line.quantity - line.discount), 0) + Number.EPSILON) * 100) / 100;
  let taxAmount = 0;
  let addedAmount = 0;
  for (const line of cart.value) {
    const lineNet = Math.round((Math.max(0, lineUnitPrice(line) * line.quantity - line.discount) + Number.EPSILON) * 100) / 100;
    const globalDiscountShare = lineNetTotal > 0
      ? Math.round((discountAmount.value * lineNet / lineNetTotal + Number.EPSILON) * 100) / 100
      : 0;
    const taxableBase = Math.round((Math.max(0, lineNet - globalDiscountShare) + Number.EPSILON) * 100) / 100;
    if (taxableBase <= 0) continue;
    const namedTaxes = taxSettingsState.value.taxes.filter((tax) =>
      tax.active &&
      (tax.allStores || (selectedStoreId.value !== null && tax.storeIds.includes(selectedStoreId.value))) &&
      (!tax.applyByOrderType || tax.orderTypes.includes(selectedOrderType.value)) &&
      ((line.product.taxIds || []).includes(tax.id) || tax.assignedProductCount === 0)
    );
    if (namedTaxes.length === 0) {
      const fallback = Math.round((taxableBase * taxRate.value + Number.EPSILON) * 100) / 100;
      taxAmount = Math.round((taxAmount + fallback + Number.EPSILON) * 100) / 100;
      addedAmount = Math.round((addedAmount + fallback + Number.EPSILON) * 100) / 100;
      continue;
    }
    for (const tax of namedTaxes) {
      const amount = taxAmountForPrice(taxableBase, tax.rate, tax.type);
      taxAmount = Math.round((taxAmount + amount + Number.EPSILON) * 100) / 100;
      if (tax.type === "added") addedAmount = Math.round((addedAmount + amount + Number.EPSILON) * 100) / 100;
    }
  }
  return { tax:taxAmount, added:addedAmount };
});
const tax = computed(() => taxCalculation.value.tax);
const addedTax = computed(() => taxCalculation.value.added);
const total = computed(() => Math.round((Math.max(0, eligibleSubtotalBeforeLoyalty.value + addedTax.value - loyaltyRedeemDiscount.value) + Number.EPSILON) * 100) / 100);
const cartCount = computed(() => cart.value.reduce((sum, line) => sum + line.quantity, 0));
const checkoutDueAmount = computed(() =>
  convertPrimaryAmountToCheckout(total.value, checkoutCurrency.value) ?? 0
);
const change = computed(() => {
  const due = convertPrimaryAmountToCheckout(total.value, checkoutCurrency.value);
  return due === null ? null : Math.max(0, (cashReceived.value || 0) - due);
});
const officeOperations = computed(() => officeSystems.value.flatMap((integration) =>
  (integration.operations || []).map((operation) => ({
    key: `${integration.id}:${operation.id}`,
    integration,
    operation
  }))
));
const selectedOfficeOperations = computed(() =>
  officeOperations.value.filter((entry) => selectedOfficeSources.value.includes(entry.key))
);
const visibleOfficeOperations = computed(() => activeView.value === "backoffice-ai"
  ? officeOperations.value.filter((entry) => entry.operation.id === "backoffice-summary")
  : officeOperations.value);
const officeQuerySourceLimit = 10;
const officeSelectedQueryCount = computed(() => officeQuerySourceCount());
const officePreviousConversation = computed(() => officeConversationTurns.value.slice(0, -2));
type OfficePromptTemplate = {
  label: string;
  question: string;
  operations: readonly string[];
};
const officePromptGroups: Array<{ label: string; templates: OfficePromptTemplate[] }> = [
  {
    label: "Ventas diarias",
    templates: [
      { label: "Resumen ejecutivo", question: "Resume ventas netas, tickets, descuentos, devoluciones e impuestos por sucursal y moneda. Señala las variaciones más relevantes sin mezclar monedas.", operations: ["sales-daily"] },
      { label: "Comparar sucursales", question: "Compara las ventas netas y el número de tickets de las sucursales seleccionadas. Ordénalas por ventas netas y muestra la diferencia absoluta, manteniendo cada moneda por separado.", operations: ["sales-daily"] },
      { label: "Medios de pago", question: "Desglosa los cobros por método de pago, moneda y sucursal. Comprueba si la suma de pagos coincide con los totales reportados y señala cualquier diferencia.", operations: ["sales-daily"] },
      { label: "Descuentos y devoluciones", question: "Resume descuentos y devoluciones por sucursal y moneda. Calcula su proporción de las ventas brutas solo cuando el denominador sea mayor que cero; no infieras motivos.", operations: ["sales-daily"] },
      { label: "Venta neta por ticket", question: "Calcula la venta neta promedio por ticket para cada sucursal y moneda usando ventas netas y cantidad de tickets. Si no hay tickets, indícalo sin dividir entre cero.", operations: ["sales-daily"] }
    ]
  },
  {
    label: "Cierres de caja",
    templates: [
      { label: "Estado de los cierres", question: "Resume cuántos turnos aparecen cerrados o abiertos por sucursal. Lista únicamente estados y totales disponibles, sin incluir nombres de empleados.", operations: ["cash-closures"] },
      { label: "Turnos sin cierre", question: "Identifica registros cuyo estado siga abierto o no tengan efectivo de cierre registrado. Indica sucursal y hora de apertura si existe; no asumas horarios programados.", operations: ["cash-closures"] },
      { label: "Cambio entre apertura y cierre", question: "Para los turnos con ambos importes, calcula efectivo de cierre menos fondo de apertura y preséntalo como cambio entre importes, no como faltante o sobrante de caja.", operations: ["cash-closures"] },
      { label: "Duración de turnos", question: "Calcula la duración de cada turno cerrado a partir de sus marcas de apertura y cierre. Agrupa por sucursal y excluye registros con fechas inválidas o incompletas.", operations: ["cash-closures"] },
      { label: "Revisar datos de cierre", question: "Revisa si los registros de cierre tienen estado, fechas e importes de apertura y cierre coherentes. Separa problemas observables de datos simplemente ausentes; no incluyas nombres personales.", operations: ["cash-closures"] }
    ]
  },
  {
    label: "Inventario",
    templates: [
      { label: "Productos bajo mínimo", question: "Lista por sucursal los productos con existencias por debajo del mínimo indicado en la fuente. Incluye artículo, categoría y unidades disponibles; ordénalos de menor a mayor stock.", operations: ["inventory-status"] },
      { label: "Productos agotados", question: "Identifica los productos con existencias iguales a cero en cada sucursal. No confundas cero con datos faltantes y conserva las unidades tal como aparecen.", operations: ["inventory-status"] },
      { label: "Menor existencia", question: "Ordena los productos por unidades disponibles en cada sucursal y destaca los que están más cerca de agotarse, usando solo las existencias actuales y el mínimo de la fuente.", operations: ["inventory-status"] },
      { label: "Inventario por categoría", question: "Agrupa artículos por categoría y sucursal. Muestra cantidad de productos y suma de unidades disponibles; deja explícitas las categorías faltantes.", operations: ["inventory-status"] },
      { label: "Estimación a precio de venta", question: "Estima por sucursal el valor de existencias multiplicando unidades por precio de venta. Mantén monedas separadas y aclara que no es costo de compra ni valoración contable.", operations: ["inventory-status"] }
    ]
  },
  {
    label: "Estado operativo",
    templates: [
      { label: "Resumen operativo", question: "Resume por sucursal los turnos abiertos, productos bajo mínimo e incidencias registradas. Distingue cero de información no disponible y no inventes causas.", operations: ["operations-status"] },
      { label: "Sucursales con turnos abiertos", question: "Compara el número de turnos abiertos por sucursal. Destaca dónde hay turnos pendientes y limita las recomendaciones a revisar su estado en el POS.", operations: ["operations-status"] },
      { label: "Alertas de inventario", question: "Compara el conteo de productos bajo mínimo por sucursal y ordénalas de mayor a menor. No listes artículos concretos porque esta fuente solo proporciona el conteo.", operations: ["operations-status"] },
      { label: "Incidencias registradas", question: "Resume las incidencias que la fuente registra para cada sucursal. Si la lista está vacía, indica que no hay incidencias registradas en este reporte, no que se haya comprobado que no ocurrieron.", operations: ["operations-status"] },
      { label: "Prioridades de revisión", question: "Prepara una lista breve de sucursales que requieren revisión según turnos abiertos, productos bajo mínimo e incidencias registradas. Cita el indicador que motiva cada prioridad y no infieras información ausente.", operations: ["operations-status"] }
    ]
  }
];
const officePromptCount = officePromptGroups.reduce((count, group) => count + group.templates.length, 0);
const backofficePromptGroups: Array<{ label: string; templates: OfficePromptTemplate[] }> = [
  {
    label: "Resumen y ventas",
    templates: [
      { label: "Resumen ejecutivo", question: "Prepara un resumen ejecutivo de este día y sucursal usando únicamente los agregados recibidos. Separa monedas y módulos, distingue cero de datos ausentes y cita las limitaciones de cobertura.", operations: ["backoffice-summary"] },
      { label: "Ventas y devoluciones", question: "Analiza tickets, ventas brutas, descuentos, devoluciones, impuestos, cobros y venta neta por moneda. Comprueba las relaciones aritméticas cuando los datos lo permitan y no combines monedas.", operations: ["backoffice-summary"] },
      { label: "Señales del día", question: "Identifica los indicadores que ameritan revisión humana en los módulos disponibles. Para cada uno cita el valor y fuente; no atribuyas causas ni sugieras ejecutar cambios.", operations: ["backoffice-summary"] }
    ]
  },
  {
    label: "Inventario y recuentos",
    templates: [
      { label: "Riesgo de agotamiento", question: "Resume productos agotados y bajo mínimo por categoría, unidades disponibles y umbral aplicado. Señala que el inventario es una fotografía actual, no una proyección.", operations: ["backoffice-summary"] },
      { label: "Recuentos físicos", question: "Analiza sesiones de recuento, líneas y variaciones agregadas. Distingue sesiones abiertas de completadas y no inventes artículos o responsables.", operations: ["backoffice-summary"] },
      { label: "Calidad del inventario", question: "Evalúa los agregados de inventario y recuentos disponibles, identifica datos faltantes o señales observables y propone solo verificaciones manuales en Back Office.", operations: ["backoffice-summary"] }
    ]
  },
  {
    label: "Compras y traspasos",
    templates: [
      { label: "Órdenes de compra", question: "Resume órdenes por estado, unidades ordenadas y recibidas, y costo esperado separado por moneda. No interpretes el costo esperado como gasto contabilizado.", operations: ["backoffice-summary"] },
      { label: "Traspasos", question: "Resume traspasos entrantes y salientes por estado. Destaca pendientes para revisión y limita las conclusiones a los conteos de esta sucursal.", operations: ["backoffice-summary"] },
      { label: "Abastecimiento", question: "Relaciona los agregados de bajo inventario con órdenes y traspasos del periodo cuando existan datos. Explica qué indicadores coinciden y qué información no permite concluir una causa.", operations: ["backoffice-summary"] }
    ]
  },
  {
    label: "Caja y equipo",
    templates: [
      { label: "Cierres de caja", question: "Resume turnos por estado, cierres contados y efectivo de apertura/cierre por moneda. No infieras faltantes ni diferencias contables a partir de esos totales.", operations: ["backoffice-summary"] },
      { label: "Jornada agregada", question: "Resume horas completadas, registros abiertos y personal activo asignado como conteos. No incluyas ni infieras identidades individuales.", operations: ["backoffice-summary"] },
      { label: "Descuentos y lealtad", question: "Analiza usos e importes de descuentos por moneda y movimientos de puntos por tipo. No identifiques clientes o empleados ni infieras motivos.", operations: ["backoffice-summary"] }
    ]
  },
  {
    label: "Revisión operativa",
    templates: [
      { label: "Prioridades de revisión", question: "Ordena los indicadores agregados que requieren verificación manual en ventas, inventario, compras, caja, traspasos y recuentos. Señala su valor, periodo y módulo, sin ejecutar acciones.", operations: ["backoffice-summary"] },
      { label: "Contrastar módulos", question: "Contrasta inventario bajo mínimo con recuentos, compras y traspasos, y cierres con turnos reportados. Separa hechos observables de hipótesis y no combines datos de monedas distintas.", operations: ["backoffice-summary"] },
      { label: "Datos faltantes", question: "Indica qué módulos tienen datos, cuáles están vacíos y qué limitaciones impiden una conclusión. No interpretes un arreglo vacío como prueba de que no ocurrieron eventos.", operations: ["backoffice-summary"] }
    ]
  }
];
const backofficePromptCount = backofficePromptGroups.reduce((count, group) => count + group.templates.length, 0);
const officeModel = computed(() => recommendOfficeModel(officeModels.value)?.name || "");
const officeAnswerHtml = computed(() =>
  officeAnswer.value ? renderOfficeAnswer(officeAnswer.value.message) : ""
);
const forecastAiHtml = computed(() =>
  forecastAiMessage.value ? renderOfficeAnswer(forecastAiMessage.value) : ""
);
let forecastInsightSequence = 0;

function reconcileForecastStoreSelection(availableStores: StoreOption[]) {
  const allowedIds = new Set(availableStores.map((store) => store.id));
  const retained = selectedForecastStoreIds.value.filter((id) => allowedIds.has(id));
  selectedForecastStoreIds.value = retained.length
    ? retained.slice(0, officeQuerySourceLimit)
    : availableStores.slice(0, officeQuerySourceLimit).map((store) => store.id);
}

function toggleForecastStore(storeId: number) {
  const selected = selectedForecastStoreIds.value;
  if (selected.includes(storeId)) {
    if (selected.length === 1) {
      showToast("Mantén al menos una sucursal seleccionada.");
      return;
    }
    selectedForecastStoreIds.value = selected.filter((id) => id !== storeId);
  } else {
    if (selected.length >= officeQuerySourceLimit) {
      showToast("Puedes comparar hasta 10 sucursales por pronóstico.");
      return;
    }
    selectedForecastStoreIds.value = [...selected, storeId];
  }
  forecastInsightSequence += 1;
  forecastData.value = null;
  forecastError.value = "";
  forecastAiLoading.value = false;
  forecastAiError.value = "";
  forecastAiMessage.value = "";
  forecastAiSources.value = [];
  forecastAiReportId.value = null;
  forecastAiExportRecord.value = null;
}

function forecastStoreSelected(storeId: number) {
  return selectedForecastStoreIds.value.includes(storeId);
}

function forecastConfidenceLabel(confidence: ForecastConfidence) {
  return confidence === "high" ? "Alta" :
    confidence === "medium" ? "Media" :
      confidence === "low" ? "Baja" : "Historial insuficiente";
}

function forecastMetricValue(key: ForecastMetricKey, value: number, currency?: CurrencyCode) {
  if (key.startsWith("sales-") || key.startsWith("cashFlow-")) return money(value, currency);
  return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 0 }).format(Math.max(0, value));
}

function forecastChartBars(metric: ForecastMetric) {
  const values = [
    { label: "Histórico · promedio diario", value: metric.forecast.historyAveragePerDay },
    { label: "Pronóstico · próximos 7 días", value: metric.forecast.projections[7].averagePerDay },
    { label: "Pronóstico · próximos 30 días", value: metric.forecast.projections[30].averagePerDay }
  ].map((entry) => ({
    ...entry,
    value: Number.isFinite(entry.value) ? entry.value : 0
  }));
  const maximumMagnitude = Math.max(0, ...values.map((entry) => Math.abs(entry.value)));
  return values.map((entry) => ({
    ...entry,
    displayValue: metric.key.startsWith("sales-") || metric.key.startsWith("cashFlow-")
      ? money(entry.value, metric.currency)
      : new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 }).format(Math.max(0, entry.value)),
    barWidth: maximumMagnitude > 0 ? `${Math.abs(entry.value) / maximumMagnitude * 100}%` : "0%",
    negative: entry.value < 0
  }));
}

function forecastQuantity(value: number) {
  return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1 }).format(value);
}

function forecastTrendLabel(value: number) {
  if (Math.abs(value) < 0.1) return "Sin cambio medible";
  return `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
}

function forecastRiskLabel(risk: ForecastInventoryProduct["risk"]) {
  return risk === "high" ? "Reabastecer pronto" : risk === "medium" ? "Vigilar" : "En rango";
}

function getOfficeArray<T>(payload: unknown, key: string): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (payload && typeof payload === "object") {
    const value = (payload as Record<string, unknown>)[key];
    if (Array.isArray(value)) return value as T[];
  }
  throw new Error(`Centro de Control IA devolvió una respuesta inválida para ${key}.`);
}

async function readOfficeQueryResponse(response: Response): Promise<Record<string, unknown>> {
  const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() || "";
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    const format = contentType === "text/html" ? "una página HTML" : "contenido no JSON";
    const requestId = response.headers.get("cf-ray") || response.headers.get("x-request-id");
    throw new Error(
      `El servicio de IA respondió HTTP ${response.status} con ${format}.${requestId ? ` Referencia: ${requestId}.` : ""}`
    );
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error(`El servicio de IA respondió HTTP ${response.status} con un formato JSON inválido.`);
  }
  return payload as Record<string, unknown>;
}

async function loadOfficeData() {
  officeConnectionStatus.value = "checking";
  officeConnectionError.value = "";
  officeSourceError.value = "";
  officeModelError.value = "";

  const [statusResult, sourcesResult, modelsResult] = await Promise.allSettled([
    fetch("/api/office-systems/status", { credentials: "include" }),
    fetch("/api/office-systems", { credentials: "include" }),
    fetch("/api/office-systems/models", { credentials: "include" })
  ]);

  if (statusResult.status === "fulfilled") {
    const response = statusResult.value;
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.available === true) {
      officeConnectionStatus.value = "connected";
    } else {
      officeConnectionStatus.value = "unavailable";
      officeConnectionError.value = typeof data.error === "string"
        ? data.error
        : `Centro de Control IA no está disponible (HTTP ${response.status}).`;
    }
  } else {
    officeConnectionStatus.value = "unavailable";
    officeConnectionError.value = statusResult.reason instanceof Error
      ? statusResult.reason.message
      : "No se pudo consultar el estado de Centro de Control IA.";
  }
  if (!canOpenView(activeView.value, officeConnectionStatus.value)) {
    activeView.value = "back-office";
  }

  if (sourcesResult.status === "fulfilled") {
    const response = sourcesResult.value;
    if (response.ok) {
      try {
        officeSystems.value = getOfficeArray<OfficeIntegration>(await response.json(), "integrations");
        selectedOfficeSources.value = selectedOfficeSources.value.filter((key) =>
          officeOperations.value.some((entry) => entry.key === key)
        );
        if (activeView.value === "backoffice-ai" && selectedOfficeSources.value.length === 0) {
          selectedOfficeSources.value = officeOperations.value
            .filter((entry) => entry.operation.id === "backoffice-summary")
            .map((entry) => entry.key);
        }
      } catch (error) {
        officeSourceError.value = error instanceof Error ? error.message : "No se pudieron cargar las fuentes.";
      }
    } else {
      const data = await response.json().catch(() => ({}));
      officeSourceError.value = typeof data.error === "string"
        ? data.error
        : `No se pudieron cargar las fuentes (HTTP ${response.status}).`;
    }
  } else {
    officeSourceError.value = sourcesResult.reason instanceof Error
      ? sourcesResult.reason.message
      : "No se pudieron cargar las fuentes de contexto.";
  }

  if (modelsResult.status === "fulfilled") {
    const response = modelsResult.value;
    if (response.ok) {
      try {
        officeModels.value = getOfficeArray<OfficeModel>(await response.json(), "models").filter(isOfficeModel);
        if (!officeModel.value) officeModelError.value = "No hay un modelo de chat disponible en Centro de Control IA.";
      } catch (error) {
        officeModelError.value = error instanceof Error ? error.message : "No se pudieron cargar los modelos.";
      }
    } else {
      const data = await response.json().catch(() => ({}));
      officeModelError.value = typeof data.error === "string"
        ? data.error
        : `No se pudieron cargar los modelos (HTTP ${response.status}).`;
    }
  } else {
    officeModelError.value = modelsResult.reason instanceof Error
      ? modelsResult.reason.message
      : "No se pudieron cargar los modelos de IA.";
  }
}

async function generateForecasts() {
  if (forecastLoading.value || !authUser.value) return;
  if (!selectedForecastStoreIds.value.length) reconcileForecastStoreSelection(stores.value);
  if (!selectedForecastStoreIds.value.length) {
    forecastError.value = "Tu cuenta no tiene sucursales disponibles para generar pronósticos.";
    return;
  }

  const requestedStoreIds = [...selectedForecastStoreIds.value];
  const requestId = ++forecastInsightSequence;
  forecastData.value = null;
  forecastError.value = "";
  forecastAiError.value = "";
  forecastAiMessage.value = "";
  forecastAiSources.value = [];
  forecastAiReportId.value = null;
  forecastAiExportRecord.value = null;
  forecastAiLoading.value = false;
  forecastLoading.value = true;
  let shouldAnalyzeWithAi = false;
  try {
    const response = await fetch("/api/analytics/forecasts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ store_ids: requestedStoreIds })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `No se pudieron calcular los pronósticos (HTTP ${response.status}).`);
    if (
      !Array.isArray(data.branches) ||
      data.branches.length !== requestedStoreIds.length ||
      !data.branches.every((branch: {storeId?:number}) => requestedStoreIds.includes(branch.storeId || 0))
    ) {
      throw new Error("El servidor devolvió un conjunto de sucursales incompleto o inesperado.");
    }
    if (requestId !== forecastInsightSequence) return;
    forecastData.value = data as ForecastResponse;
    shouldAnalyzeWithAi = true;
  } catch (error) {
    if (requestId === forecastInsightSequence) {
      forecastError.value = error instanceof Error ? error.message : "No se pudieron calcular los pronósticos.";
    }
  } finally {
    forecastLoading.value = false;
  }
  if (shouldAnalyzeWithAi && requestId === forecastInsightSequence) {
    await analyzeForecastWithAi(requestId);
    if (requestId === forecastInsightSequence && forecastData.value) {
      presentInventoryRiskAlert(forecastData.value);
    }
  }
}

function presentInventoryRiskAlert(forecast: ForecastResponse) {
  const risks = forecast.branches.flatMap((branch) => branch.inventory
    .map((product): InventoryRiskAlertItem | null => {
      const risk = product.risk === "normal" && product.stock < 15 ? "medium" : product.risk;
      return risk === "normal" ? null : { ...product, risk, storeId: branch.storeId, storeName: branch.storeName };
    })
    .filter((product): product is InventoryRiskAlertItem => product !== null))
    .sort((left, right) => {
      const priority = (risk: InventoryRiskAlertItem["risk"]) => risk === "high" ? 0 : 1;
      return priority(left.risk) - priority(right.risk) ||
        (left.daysOfStock ?? Number.POSITIVE_INFINITY) - (right.daysOfStock ?? Number.POSITIVE_INFINITY) ||
        left.name.localeCompare(right.name);
    });

  if (!risks.length) {
    dismissedInventoryRiskSignature = "";
    inventoryRiskAlertOpen.value = false;
    inventoryRiskAlertItems.value = [];
    inventoryRiskAlertTotal.value = 0;
    inventoryRiskAlertSignature.value = "";
    return;
  }

  const signature = JSON.stringify(risks.map(({ storeId, productId, stock, risk }) => [storeId, productId, stock, risk]));
  inventoryRiskAlertItems.value = risks.slice(0, 12);
  inventoryRiskAlertTotal.value = risks.length;
  inventoryRiskAlertSignature.value = signature;
  if (signature !== dismissedInventoryRiskSignature) inventoryRiskAlertOpen.value = true;
}

function dismissInventoryRiskAlert() {
  dismissedInventoryRiskSignature = inventoryRiskAlertSignature.value;
  inventoryRiskAlertOpen.value = false;
}

function reviewInventoryRiskPurchases() {
  dismissInventoryRiskAlert();
  selectView("purchasing");
}

async function analyzeForecastWithAi(requestId: number) {
  const forecast = forecastData.value;
  if (!forecast || requestId !== forecastInsightSequence) return;
  forecastAiLoading.value = true;
  forecastAiError.value = "";
  forecastAiMessage.value = "";
  forecastAiSources.value = [];
  forecastAiReportId.value = null;
  forecastAiExportRecord.value = null;

  try {
    if (officeConnectionStatus.value !== "connected" || !officeSystems.value.length || !officeModels.value.length) {
      await Promise.all([systemSettingsLoad, loadOfficeData()]);
    }
    if (officeConnectionStatus.value !== "connected") {
      throw new Error(officeConnectionError.value || "Centro de Control IA no está disponible.");
    }
    if (!officeModel.value) {
      throw new Error(officeModelError.value || "No hay un modelo de chat disponible en Centro de Control IA.");
    }
    const inventorySource = officeOperations.value.find((entry) =>
      entry.integration.name === "POS Operaciones" &&
      entry.operation.id === "inventory-status" &&
      (entry.operation.query_params || []).includes("date") &&
      (entry.operation.query_params || []).includes("store_id")
    );
    if (!inventorySource) {
      throw new Error(officeSourceError.value || "No está disponible la fuente de inventario del POS para el análisis de IA.");
    }

    const sources: OfficeQuerySource[] = forecast.branches.map((branch) => ({
      integration_id: inventorySource.integration.id,
      operation_id: inventorySource.operation.id,
      params: {
        date: forecast.referenceDate,
        store_id: officeStoreCode(branch.storeId)
      }
    }));
    const summary = forecast.branches.map((branch) => ({
      branch: branch.storeName,
      metrics: branch.metrics.map((metric) => ({
        metric: metric.label,
        forecast7Days: metric.forecast.projections[7].total,
        forecast30Days: metric.forecast.projections[30].total,
        averagePerDay: metric.forecast.historyAveragePerDay,
        trendPercent: metric.forecast.trendPercent,
        confidence: metric.forecast.confidence
      })),
      inventoryRisks: branch.inventory.filter((product) => product.risk !== "normal" || product.stock < 15).slice(0, 5).map((product) => ({
        product: product.name,
        currentStock: product.stock,
        estimatedDemand7Days: product.forecast7,
        estimatedDemand30Days: product.forecast30,
        risk: product.risk === "normal" ? "medium" : product.risk
      }))
    }));
    const question = [
      "Interpreta las proyecciones cuantitativas calculadas por el POS y los datos actuales de inventario por sucursal.",
      "Responde en español usando Markdown, con estos apartados en este orden: ## Resumen ejecutivo, ## Comparativa por sucursal, ## Ventas, clientes y efectivo, ## Riesgos de inventario, ## Recomendaciones, ## Confianza y límites.",
      "Usa viñetas breves y una tabla para comparar sucursales cuando sea útil. No presentes proyecciones como datos reales, no alteres ni inventes cifras, prioriza riesgos y advierte explícitamente cuando la confianza sea baja o falte historial.",
      "Ventas netas excluyen impuestos. El flujo neto de efectivo incluye ventas en efectivo, reembolsos de ventas pagadas en efectivo y movimientos manuales de caja. Las visitas de clientes registrados son tickets vinculados a una cuenta, no personas únicas.",
      `Pronósticos calculados el ${forecast.referenceDate} con ${forecast.historyDays} días históricos: ${JSON.stringify(summary)}`
    ].join(" ");
    const response = await fetch("/api/office-systems/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ model: officeModel.value, question, sources })
    });
    const data = await readOfficeQueryResponse(response);
    if (!response.ok) {
      throw new Error(typeof data.error === "string"
        ? data.error
        : `El análisis de IA falló (HTTP ${response.status}).`);
    }
    const returnedSources = Array.isArray(data.sources) ? data.sources : [];
    const returnedSourceCounts = new Map<string, number>();
    for (const source of returnedSources) {
      const key = JSON.stringify([source?.integration_id, source?.operation_id]);
      returnedSourceCounts.set(key, (returnedSourceCounts.get(key) || 0) + 1);
    }
    const expectedKey = JSON.stringify([inventorySource.integration.id, inventorySource.operation.id]);
    if (
      typeof data.message !== "string" || !data.message.trim() ||
      !Number.isSafeInteger(data.report_id) ||
      returnedSources.length !== sources.length ||
      returnedSourceCounts.get(expectedKey) !== sources.length
    ) {
      throw new Error("La IA no confirmó el análisis y todas las fuentes de sucursal.");
    }
    if (requestId !== forecastInsightSequence) return;
    forecastAiMessage.value = data.message;
    forecastAiReportId.value = data.report_id;
    const savedAt = typeof data.saved_at === "string" ? data.saved_at : new Date().toISOString();
    const generatedSources = returnedSources as OfficeAnswerSource[];
    forecastAiSources.value = generatedSources.map((source, index) => {
      const request = sources.find((entry) => entry.params.store_id === source.store_id) || sources[index];
      return {
        ...source,
        ...(!source.store_id && request?.params.store_id ? { store_id: request.params.store_id } : {})
      };
    });
    forecastAiExportRecord.value = {
      reportId: data.report_id,
      section: "Pronósticos",
      title: "Pronóstico y riesgos por sucursal",
      question: "Interpreta las proyecciones cuantitativas calculadas por el POS y los datos actuales de inventario por sucursal.",
      model: typeof data.model === "string" && data.model ? data.model : officeModel.value,
      generatedAt: savedAt,
      analysis: data.message,
      context: {
        fecha: forecast.referenceDate,
        diasHistoricos: forecast.historyDays,
        sucursales: summary
      },
      structuredData: summary.flatMap((branch): AiAnalysisDataRow[] => [
        ...branch.metrics.flatMap((metric) => [
          { section: "Pronóstico", item: branch.branch, indicator: `${metric.metric} · 7 días`, value: metric.forecast7Days },
          { section: "Pronóstico", item: branch.branch, indicator: `${metric.metric} · 30 días`, value: metric.forecast30Days },
          { section: "Pronóstico", item: branch.branch, indicator: `${metric.metric} · promedio diario`, value: metric.averagePerDay },
          { section: "Pronóstico", item: branch.branch, indicator: `${metric.metric} · tendencia %`, value: metric.trendPercent },
          { section: "Pronóstico", item: branch.branch, indicator: `${metric.metric} · confianza`, value: metric.confidence }
        ]),
        ...branch.inventoryRisks.flatMap((product) => [
          { section: "Riesgo de inventario", item: product.product, indicator: "Existencias actuales", value: product.currentStock },
          { section: "Riesgo de inventario", item: product.product, indicator: "Demanda estimada · 7 días", value: product.estimatedDemand7Days },
          { section: "Riesgo de inventario", item: product.product, indicator: "Demanda estimada · 30 días", value: product.estimatedDemand30Days },
          { section: "Riesgo de inventario", item: product.product, indicator: "Nivel de riesgo", value: product.risk }
        ])
      ]),
      sources: forecastAiSources.value.map((source, index) => {
        const request = sources.find((entry) => entry.params.store_id === source.store_id) || sources[index];
        return {
          id: source.id,
          integration: source.integration,
          operation: source.operation,
          storeId: request?.params.store_id,
          params: request?.params
        };
      })
    };
  } catch (error) {
    if (requestId === forecastInsightSequence) {
      forecastAiError.value = error instanceof Error ? error.message : "No se pudo completar el análisis de IA.";
    }
  } finally {
    if (requestId === forecastInsightSequence) forecastAiLoading.value = false;
  }
}

function modelParameterCount(model: OfficeModel) {
  const identifier = model.parameter_size || model.name;
  const match = identifier.match(/(?:^|[.:_-])(\d+(?:\.\d+)?)\s*b(?:$|[.:_-])/i);
  return match ? Number(match[1]) : 0;
}

function recommendOfficeModel(models: OfficeModel[]) {
  return models
    .filter((model) =>
      model.chat_supported === true ||
      (model.chat_supported !== false && model.capabilities?.some((capability) =>
        capability === "chat" || capability === "completion"
      ))
    )
    .sort((left, right) => {
      const leftReasoning = left.capabilities?.includes("thinking") ? 1 : 0;
      const rightReasoning = right.capabilities?.includes("thinking") ? 1 : 0;
      if (leftReasoning !== rightReasoning) return rightReasoning - leftReasoning;

      const parameterDifference = modelParameterCount(right) - modelParameterCount(left);
      if (parameterDifference) return parameterDifference;
      return (right.size || 0) - (left.size || 0);
    })[0] || null;
}

function isOfficeModel(value: unknown): value is OfficeModel {
  if (!value || typeof value !== "object") return false;
  const model = value as Record<string, unknown>;
  return typeof model.name === "string" &&
    (model.size === undefined || typeof model.size === "number") &&
    (model.parameter_size === undefined || typeof model.parameter_size === "string") &&
    (model.chat_supported === undefined || typeof model.chat_supported === "boolean") &&
    (model.capabilities === undefined ||
      (Array.isArray(model.capabilities) && model.capabilities.every((capability) => typeof capability === "string")));
}

function renderOfficeAnswer(content: string) {
  const escapeHtml = (value: string) => value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
  const inline = (value: string) => escapeHtml(value)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
  const blocks: string[] = [];
  let listTag: "ol" | "ul" | null = null;
  let listItems: string[] = [];
  const flushList = () => {
    if (listTag) blocks.push(`<${listTag}>${listItems.join("")}</${listTag}>`);
    listTag = null;
    listItems = [];
  };
  const tableCells = (line: string) => line.trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
  const isTableSeparator = (line: string) =>
    tableCells(line).length > 1 &&
    tableCells(line).every((cell) => /^:?-{3,}:?$/.test(cell.replace(/\s/g, "")));

  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) {
      flushList();
      continue;
    }
    if (line.includes("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1].trim())) {
      flushList();
      const headers = tableCells(line);
      const rows: string[][] = [];
      index += 2;
      while (index < lines.length && lines[index].includes("|")) {
        rows.push(tableCells(lines[index]));
        index += 1;
      }
      index -= 1;
      const headerHtml = headers.map((cell) => `<th>${inline(cell)}</th>`).join("");
      const rowHtml = rows.map((row) =>
        `<tr>${headers.map((_, cellIndex) => `<td>${inline(row[cellIndex] || "")}</td>`).join("")}</tr>`
      ).join("");
      blocks.push(`<div class="ai-markdown-table-wrapper"><table><thead><tr>${headerHtml}</tr></thead><tbody>${rowHtml}</tbody></table></div>`);
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushList();
      const level = heading[1].length + 3;
      blocks.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }
    const unorderedItem = line.match(/^[-*•]\s+(.+)$/);
    const orderedItem = line.match(/^\d+[.)]\s+(.+)$/);
    const item = unorderedItem || orderedItem;
    if (item) {
      const nextTag = unorderedItem ? "ul" : "ol";
      if (listTag !== nextTag) flushList();
      listTag = nextTag;
      listItems.push(`<li>${inline(item[1])}</li>`);
      continue;
    }
    flushList();
    blocks.push(`<p>${inline(line)}</p>`);
  }
  flushList();
  return blocks.join("");
}

function isOfficeSourceSelected(key: string) {
  return selectedOfficeSources.value.includes(key);
}

function officeStoreCode(storeId: number) {
  return `SUC${String(storeId).padStart(3, "0")}`;
}

function officeStoreName(storeCode: string) {
  return stores.value.find((store) => officeStoreCode(store.id) === storeCode)?.name || storeCode;
}

function officeOperationUsesStore(entry: { operation: OfficeOperation }) {
  return (entry.operation.query_params || []).includes("store_id");
}

function officeQuerySourceCount(sourceKeys = selectedOfficeSources.value, storeCodes = selectedOfficeStoreIds.value) {
  return sourceKeys.reduce((total, key) => {
    const selected = officeOperations.value.find((entry) => entry.key === key);
    return total + (selected && officeOperationUsesStore(selected) ? storeCodes.length : 1);
  }, 0);
}

function isOfficeStoreSelected(storeId: number) {
  return selectedOfficeStoreIds.value.includes(officeStoreCode(storeId));
}

function toggleOfficeStore(storeId: number) {
  const storeCode = officeStoreCode(storeId);
  const next = selectedOfficeStoreIds.value.includes(storeCode)
    ? selectedOfficeStoreIds.value.filter((code) => code !== storeCode)
    : [...selectedOfficeStoreIds.value, storeCode];
  if (!next.length) {
    showToast("Mantén al menos una sucursal seleccionada.");
    return;
  }
  if (next.length > officeQuerySourceLimit || officeQuerySourceCount(selectedOfficeSources.value, next) > officeQuerySourceLimit) {
    showToast("La solicitud admite hasta 10 combinaciones de fuente y sucursal. Reduce las fuentes o sucursales.");
    return;
  }
  selectedOfficeStoreIds.value = next;
}

function reconcileOfficeStoreSelection(availableStores: StoreOption[], activeStoreId: number) {
  const availableCodes = new Set(availableStores.map((store) => officeStoreCode(store.id)));
  const retained = selectedOfficeStoreIds.value.filter((code) => availableCodes.has(code));
  const activeCode = officeStoreCode(activeStoreId);
  selectedOfficeStoreIds.value = retained.length
    ? retained
    : availableCodes.has(activeCode) ? [activeCode] : [];
}

function toggleOfficeSource(key: string) {
  if (isOfficeSourceSelected(key)) {
    selectedOfficeSources.value = selectedOfficeSources.value.filter((source) => source !== key);
    return;
  }
  const next = [...selectedOfficeSources.value, key];
  if (next.length > officeQuerySourceLimit || officeQuerySourceCount(next) > officeQuerySourceLimit) {
    showToast("La solicitud admite hasta 10 combinaciones de fuente y sucursal. Reduce las fuentes o sucursales.");
    return;
  }
  selectedOfficeSources.value = next;
}

function officeParamValue(key: string, param: string) {
  const params = officeSourceParams.value[key] || {};
  if (params[param] !== undefined) return params[param];
  if (param === "date") return reportDate.value;
  if (param === "store_id") return reportStoreId.value;
  return "";
}

function buildOfficeQuerySources(): OfficeQuerySource[] {
  return selectedOfficeSources.value.flatMap((key) => {
    const selected = officeOperations.value.find((entry) => entry.key === key);
    if (!selected) throw new Error("Una de las fuentes seleccionadas ya no está disponible.");

    const queryParams = selected.operation.query_params || [];
    const storeCodes = queryParams.includes("store_id") ? selectedOfficeStoreIds.value : [""];
    if (queryParams.includes("store_id") && storeCodes.length === 0) {
      throw new Error("Selecciona al menos una sucursal para consultar esta fuente.");
    }

    return storeCodes.map((storeCode) => {
      const params: Record<string, string> = {};
      for (const param of queryParams) {
        const value = (param === "store_id" ? storeCode : officeParamValue(key, param)).trim();
        if ((param === "date" || param === "store_id") && !value) {
          throw new Error(`Completa el parámetro requerido: ${param}.`);
        }
        if (value) params[param] = value;
      }

      return {
        integration_id: selected.integration.id,
        operation_id: selected.operation.id,
        params
      };
    });
  });
}

function officeSourceStoreSummary(entry: { operation: OfficeOperation }) {
  if (!officeOperationUsesStore(entry)) return "No aplica";
  return selectedOfficeStoreIds.value.map(officeStoreName).join(", ");
}

function officeSelectedStoreSummary() {
  return selectedOfficeStoreIds.value.map(officeStoreName).join(", ") || "Ninguna";
}

function buildOfficeQuestionPrompt(
  question: string,
  previousTurns: OfficeConversationTurn[],
  branchCodes: string[]
) {
  const sections: string[] = [];
  if (previousTurns.length) {
    sections.push([
      "Contexto de la conversación anterior; úsalo solo como referencia y responde la nueva pregunta:",
      ...previousTurns.slice(-6).map((turn) =>
        `${turn.role === "user" ? "Usuario" : "Asistente"}: ${turn.content.slice(-2200)}`
      )
    ].join("\n"));
  }
  sections.push(`Pregunta actual: ${question}`);
  if (branchCodes.length > 1) {
    sections.push(`Para las fuentes con parámetro store_id, el mapeo de sucursales es: ${branchCodes.map((code) => `${code} = ${officeStoreName(code)}`).join("; ")}.`);
  }
  sections.push([
    "Responde en español usando Markdown y organiza la respuesta con estos apartados: ## Resumen ejecutivo, ## Resultados, ## Hallazgos y recomendaciones, ## Calidad y limitaciones.",
    "Usa listas breves y una tabla Markdown para comparar sucursales cuando aplique; incluye valores por sucursal y diferencias.",
    "Calcula porcentajes solo si los datos lo permiten. No inventes cifras, periodos ni fechas de actualización.",
    "Indica el periodo y las unidades. Señala fuentes o valores faltantes."
  ].join(" "));
  if (branchCodes.length > 1) {
    sections.push("Organiza los resultados por sucursal y termina con una comparación directa; no mezcles cifras entre sucursales.");
  }
  return sections.join("\n\n");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isOfficeSourceParams(value: unknown): value is Record<string,Record<string,string>> {
  return isRecord(value) && Object.values(value).every((params) =>
    isRecord(params) && Object.values(params).every((item) => typeof item === "string")
  );
}

function isOfficeAnswerSource(value: unknown): value is OfficeAnswerSource {
  return isRecord(value) &&
    typeof value.id === "number" &&
    typeof value.integration_id === "string" &&
    typeof value.integration === "string" &&
    typeof value.operation_id === "string" &&
    typeof value.operation === "string" &&
    (value.store_id === undefined || typeof value.store_id === "string");
}

function isOfficeQuerySource(value: unknown): value is OfficeQuerySource {
  return isRecord(value) &&
    typeof value.integration_id === "string" &&
    typeof value.operation_id === "string" &&
    isRecord(value.params) &&
    Object.values(value.params).every((item) => typeof item === "string");
}

function isAiAnalysisDataRow(value: unknown): value is AiAnalysisDataRow {
  return isRecord(value) &&
    (value.storeId === undefined || typeof value.storeId === "string") &&
    (value.date === undefined || typeof value.date === "string") &&
    (value.currency === undefined || typeof value.currency === "string") &&
    typeof value.section === "string" &&
    typeof value.item === "string" &&
    typeof value.indicator === "string" &&
    (typeof value.value === "string" || typeof value.value === "number");
}

function readBackOfficeDataRows(value: unknown, sources: OfficeQuerySource[]): AiAnalysisDataRow[] | null {
  if (!isRecord(value) || !Array.isArray(value.reports) || value.reports.length !== sources.length) return null;
  const unmatchedReports = [...value.reports];
  const rows: AiAnalysisDataRow[] = [];
  for (const source of sources) {
    const index = unmatchedReports.findIndex((report) =>
      isRecord(report) &&
      report.storeId === source.params.store_id &&
      report.date === source.params.date
    );
    if (index < 0) return null;
    const [report] = unmatchedReports.splice(index, 1);
    if (
      !isRecord(report) ||
      typeof report.storeId !== "string" ||
      typeof report.date !== "string" ||
      !Array.isArray(report.rows) ||
      !report.rows.every((row) =>
        isAiAnalysisDataRow(row) &&
        row.storeId === report.storeId &&
        row.date === report.date
      )
    ) return null;
    rows.push(...report.rows);
  }
  return rows.length ? rows : null;
}

function isOfficeConversationTurn(value: unknown): value is OfficeConversationTurn {
  return isRecord(value) &&
    (value.role === "user" || value.role === "assistant") &&
    typeof value.content === "string";
}

function isOfficeHistoryEntry(value: unknown): value is OfficeHistoryEntry {
  return isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.question === "string" &&
    typeof value.answer === "string" &&
    typeof value.model === "string" &&
    Number.isSafeInteger(value.reportId) &&
    typeof value.savedAt === "string" &&
    Array.isArray(value.sources) && value.sources.every(isOfficeAnswerSource) &&
    (value.structuredData === undefined || (
      Array.isArray(value.structuredData) && value.structuredData.every(isAiAnalysisDataRow)
    )) &&
    (value.section === undefined || value.section === "integrations" || value.section === "backoffice-ai") &&
    Array.isArray(value.sourceKeys) && value.sourceKeys.every((key) => typeof key === "string") &&
    Array.isArray(value.storeIds) && value.storeIds.every((storeId) => typeof storeId === "string") &&
    isOfficeSourceParams(value.sourceParams) &&
    Array.isArray(value.querySources) && value.querySources.every(isOfficeQuerySource) &&
    typeof value.contextKey === "string" &&
    Array.isArray(value.conversation) && value.conversation.every(isOfficeConversationTurn);
}

function isOfficeFavorite(value: unknown): value is OfficeFavorite {
  return isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.question === "string" &&
    typeof value.savedAt === "string" &&
    Array.isArray(value.sourceKeys) && value.sourceKeys.every((key) => typeof key === "string") &&
    Array.isArray(value.storeIds) && value.storeIds.every((storeId) => typeof storeId === "string") &&
    isOfficeSourceParams(value.sourceParams);
}

function isOfficeAssistantLibrary(value: unknown): value is OfficeAssistantLibrary {
  return isRecord(value) &&
    Array.isArray(value.history) && value.history.every(isOfficeHistoryEntry) &&
    Array.isArray(value.favorites) && value.favorites.every(isOfficeFavorite);
}

function officeLibraryStorageKey(userId: number) {
  return `lloydverse:office-assistant:v1:${userId}`;
}

function loadOfficeLibrary(userId: number) {
  officeLibraryUserId.value = userId;
  officeLibraryError.value = "";
  officeHistory.value = [];
  officeFavorites.value = [];
  try {
    const saved = window.localStorage.getItem(officeLibraryStorageKey(userId));
    if (!saved) return;
    const parsed: unknown = JSON.parse(saved);
    if (!isOfficeAssistantLibrary(parsed)) {
      throw new Error("El historial guardado tiene un formato no reconocido.");
    }
    officeHistory.value = parsed.history.slice(0, 20);
    officeFavorites.value = parsed.favorites.slice(0, 20);
  } catch (error) {
    officeLibraryError.value = error instanceof Error
      ? `No se pudo cargar el historial local: ${error.message}`
      : "No se pudo cargar el historial local.";
  }
}

function persistOfficeLibrary() {
  const userId = authUser.value?.id;
  if (!userId) {
    officeLibraryError.value = "No se pudo guardar: no hay una cuenta autenticada.";
    return false;
  }
  try {
    window.localStorage.setItem(officeLibraryStorageKey(userId), JSON.stringify({
      history: officeHistory.value.slice(0, 20),
      favorites: officeFavorites.value.slice(0, 20)
    }));
    officeLibraryError.value = "";
    return true;
  } catch (error) {
    officeLibraryError.value = error instanceof Error
      ? `No se pudieron guardar historial y favoritas en este navegador: ${error.message}`
      : "No se pudieron guardar historial y favoritas en este navegador.";
    return false;
  }
}

function resetOfficeLibraryMemory() {
  officeLibraryUserId.value = null;
  officeHistory.value = [];
  officeFavorites.value = [];
  officeLibraryError.value = "";
  officeConversationTurns.value = [];
  officeConversationKey.value = "";
  officeAnswer.value = null;
  officeQuestion.value = "";
  selectedOfficeSources.value = [];
  selectedOfficeStoreIds.value = [];
  officeSourceParams.value = {};
}

function officeSourceParamsSnapshot() {
  const snapshot: Record<string,Record<string,string>> = {};
  for (const key of selectedOfficeSources.value) {
    const selected = officeOperations.value.find((entry) => entry.key === key);
    if (!selected) continue;
    const params: Record<string,string> = {};
    for (const param of selected.operation.query_params || []) {
      if (param === "store_id") continue;
      const value = officeParamValue(key, param).trim();
      if (value) params[param] = value;
    }
    snapshot[key] = params;
  }
  return snapshot;
}

function officeContextKey(model: string, sources: OfficeQuerySource[]) {
  return JSON.stringify({ model, sources });
}

function newOfficeItemId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function startNewOfficeConversation() {
  officeConversationTurns.value = [];
  officeConversationKey.value = "";
  officeAnswer.value = null;
  officeQuestion.value = "";
  officeQueryError.value = "";
}

function selectAllOfficeSources() {
  const keys = visibleOfficeOperations.value.map((entry) => entry.key);
  if (!keys.length) return;
  if (keys.length > officeQuerySourceLimit || officeQuerySourceCount(keys) > officeQuerySourceLimit) {
    showToast("No caben todas las fuentes en el límite de 10 combinaciones. Selecciona solo las que necesitas.");
    return;
  }
  selectedOfficeSources.value = keys;
}

function clearOfficeSources() {
  selectedOfficeSources.value = [];
}

function applyOfficePromptTemplate(template: OfficePromptTemplate) {
  const matchingEntries = officeOperations.value.filter((entry) =>
    template.operations.includes(entry.operation.id) &&
      (activeView.value === "backoffice-ai"
        ? entry.operation.id === "backoffice-summary"
        : entry.integration.name === "POS Operaciones")
  );
  const keys = matchingEntries.map((entry) => entry.key);
  if (!keys.length) {
    showToast("La fuente necesaria para esta pregunta no está disponible.");
    return;
  }
  if (officeQuerySourceCount(keys) > officeQuerySourceLimit) {
    showToast("La selección supera el límite de 10 combinaciones de fuente y sucursal.");
    return;
  }
  selectedOfficeSources.value = keys;
  const updatedParams = { ...officeSourceParams.value };
  for (const entry of matchingEntries) {
    if ((entry.operation.query_params || []).includes("date")) {
      updatedParams[entry.key] = { ...(updatedParams[entry.key] || {}), date: reportDate.value };
    }
  }
  officeSourceParams.value = updatedParams;
  officeQuestion.value = template.question;
  officeQueryError.value = "";
}

function officeLastQueryForSource(sourceKey: string) {
  return officeHistory.value.find((entry) => entry.sourceKeys.includes(sourceKey))?.savedAt || "";
}

function applyOfficeSavedFilters(
  sourceKeys: string[],
  storeIds: string[],
  sourceParams: Record<string,Record<string,string>>
) {
  const availableKeys = sourceKeys.filter((key) => officeOperations.value.some((entry) => entry.key === key));
  const availableStoreIds = new Set(stores.value.map((store) => officeStoreCode(store.id)));
  const authorizedStoreIds = storeIds.filter((storeId) => availableStoreIds.has(storeId));
  const filtersAreAvailable = availableKeys.length === sourceKeys.length &&
    authorizedStoreIds.length === storeIds.length &&
    authorizedStoreIds.length > 0;
  selectedOfficeSources.value = availableKeys;
  selectedOfficeStoreIds.value = authorizedStoreIds.length
    ? authorizedStoreIds
    : selectedStoreId.value ? [officeStoreCode(selectedStoreId.value)] : [];
  officeSourceParams.value = sourceParams;
  return filtersAreAvailable;
}

function openOfficeHistory(entry: OfficeHistoryEntry) {
  const filtersAvailable = applyOfficeSavedFilters(entry.sourceKeys, entry.storeIds, entry.sourceParams);
  officeQuestion.value = entry.question;
  officeAnswer.value = {
    message: entry.answer,
    model: entry.model,
    reportId: entry.reportId,
    savedAt: entry.savedAt,
    question: entry.question,
    sources: entry.sources,
    structuredData: entry.structuredData,
    section: entry.section || (entry.querySources.some((source) => source.operation_id === "backoffice-summary")
      ? "backoffice-ai"
      : "integrations"),
    storeIds: entry.storeIds,
    querySources: entry.querySources
  };
  officeConversationTurns.value = filtersAvailable ? entry.conversation : [];
  officeConversationKey.value = filtersAvailable ? entry.contextKey : "";
  if (!filtersAvailable) {
    showToast("Se abrió el resultado guardado; algunos filtros ya no están disponibles para continuar.");
  }
}

function repeatOfficeHistory(entry: OfficeHistoryEntry) {
  const filtersAvailable = applyOfficeSavedFilters(entry.sourceKeys, entry.storeIds, entry.sourceParams);
  officeQuestion.value = entry.question;
  officeAnswer.value = null;
  officeConversationTurns.value = [];
  officeConversationKey.value = "";
  if (!filtersAvailable) {
    officeQueryError.value = "No se puede repetir: alguna fuente o sucursal ya no está disponible para esta cuenta.";
    return;
  }
  void askOfficeSystems();
}

function saveOfficeFavorite() {
  const question = officeQuestion.value.trim();
  if (!question || !selectedOfficeSources.value.length) {
    showToast("Escribe una pregunta y selecciona sus fuentes antes de guardarla.");
    return;
  }
  const favorite: OfficeFavorite = {
    id: newOfficeItemId(),
    question,
    savedAt: new Date().toISOString(),
    sourceKeys: [...selectedOfficeSources.value],
    storeIds: [...selectedOfficeStoreIds.value],
    sourceParams: officeSourceParamsSnapshot()
  };
  officeFavorites.value = [favorite, ...officeFavorites.value.filter((saved) =>
    saved.question !== favorite.question ||
    JSON.stringify(saved.sourceKeys) !== JSON.stringify(favorite.sourceKeys) ||
    JSON.stringify(saved.storeIds) !== JSON.stringify(favorite.storeIds) ||
    JSON.stringify(saved.sourceParams) !== JSON.stringify(favorite.sourceParams)
  )].slice(0, 20);
  if (persistOfficeLibrary()) {
    showToast("Pregunta guardada en favoritas para esta cuenta y este navegador.");
  }
}

function useOfficeFavorite(favorite: OfficeFavorite) {
  const filtersAvailable = applyOfficeSavedFilters(favorite.sourceKeys, favorite.storeIds, favorite.sourceParams);
  officeQuestion.value = favorite.question;
  startNewOfficeConversation();
  officeQuestion.value = favorite.question;
  if (!filtersAvailable) {
    showToast("La favorita se cargó con los filtros disponibles; revisa sucursales o fuentes antes de consultar.");
  }
}

function removeOfficeFavorite(id: string) {
  officeFavorites.value = officeFavorites.value.filter((favorite) => favorite.id !== id);
  persistOfficeLibrary();
}

function clearOfficeHistory() {
  if (!officeHistory.value.length) return;
  if (!window.confirm("¿Borrar el historial guardado de esta cuenta en este navegador?")) return;
  officeHistory.value = [];
  if (persistOfficeLibrary()) showToast("Se borró el historial local de esta cuenta.");
}

function setOfficeParam(key: string, param: string, value: string) {
  officeSourceParams.value = {
    ...officeSourceParams.value,
    [key]: { ...(officeSourceParams.value[key] || {}), [param]: value }
  };
}

function money(value: number, currency: CurrencyCode = systemCurrency.value) {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency,
    currencyDisplay: "code",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

function checkoutConversionRate(currency: CurrencyCode) {
  if (currency === systemCurrency.value) return 1;
  const quote = checkoutCurrencyQuote.value;
  if (
    !quote ||
    quote.baseCurrency !== systemCurrency.value ||
    quote.alternateCurrency !== currency ||
    Date.parse(quote.expiresAt) <= Date.now()
  ) return null;
  return quote.usdToMxn;
}

function convertCheckoutAmountToPrimary(amount: number, currency: CurrencyCode) {
  const rate = checkoutConversionRate(currency);
  if (rate === null) return null;
  return convertCurrencyAmount(amount, currency, systemCurrency.value, rate);
}

function convertPrimaryAmountToCheckout(amount: number, currency: CurrencyCode) {
  const rate = checkoutConversionRate(currency);
  if (rate === null) return null;
  return convertCurrencyAmount(amount, systemCurrency.value, currency, rate);
}

async function loadCheckoutCurrencyQuote() {
  checkoutCurrencyQuote.value = null;
  checkoutCurrencyQuoteError.value = "";
  checkoutCurrencyQuoteLoading.value = true;
  try {
    const response = await fetch("/api/sales/currency-quote", {
      method: "POST",
      credentials: "include"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `No se pudo consultar la cotización (HTTP ${response.status}).`);
    const expectedAlternate = systemCurrency.value === "MXN" ? "USD" : "MXN";
    if (
      typeof data.quoteId !== "string" ||
      data.baseCurrency !== systemCurrency.value ||
      data.alternateCurrency !== expectedAlternate ||
      !Number.isFinite(data.usdToMxn) ||
      data.usdToMxn <= 0 ||
      !Number.isFinite(data.conversionMultiplier) ||
      data.conversionMultiplier <= 0 ||
      Math.abs(data.conversionMultiplier - currencyMultiplier(data.alternateCurrency, data.baseCurrency, data.usdToMxn)) > 1e-10 ||
      typeof data.rateDate !== "string" ||
      typeof data.expiresAt !== "string" ||
      Date.parse(data.expiresAt) <= Date.now()
    ) {
      throw new Error("El servidor devolvió una cotización incompleta o vencida.");
    }
    checkoutCurrencyQuote.value = data;
  } catch (error) {
    checkoutCurrencyQuoteError.value = error instanceof Error
      ? error.message
      : "No se pudo consultar el tipo de cambio.";
  } finally {
    checkoutCurrencyQuoteLoading.value = false;
  }
}

function openCheckout() {
  checkoutCurrency.value = systemCurrency.value;
  cashReceived.value = null;
  splitPayments.value = [];
  splitPaymentOptionsOpen.value = false;
  checkoutOpen.value = true;
  void loadCheckoutCurrencyQuote();
}

function setCheckoutCurrency(currency: CurrencyCode) {
  if (currency !== systemCurrency.value && checkoutConversionRate(currency) === null) {
    showToast("Actualiza la cotización antes de usar la moneda alternativa.");
    void loadCheckoutCurrencyQuote();
    return;
  }
  checkoutCurrency.value = currency;
  cashReceived.value = null;
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("es-MX");
}

function paymentLabel(method: string) {
  return ({ Cash: "Efectivo", Card: "Tarjeta", Other: "Otro" } as Record<string, string>)[method] || method;
}

function isPaymentMethodEnabled(method: string) {
  if (method === "Cash" || method === "Card" || method === "Other") {
    return paymentMethodState.value.enabled[method];
  }
  return paymentMethodOptions.value.some((option) => option.code === method);
}

function categoryLabel(category: string | null) {
  return ({
    All: "Todas",
    Coffee: "Café",
    "Cold Drinks": "Bebidas frías",
    Food: "Alimentos",
    Desserts: "Postres"
  } as Record<string, string>)[category || ""] || category || "Sin categoría";
}

function roleLabel(role: string) {
  return ({ cashier: "Cajero", manager: "Gerente", admin: "Administrador" } as Record<string, string>)[role] || role;
}

function canPerformAction(permission: string) {
  return authUser.value?.role === "admin" || currentActionPermissions.value.includes(permission);
}

function parameterLabel(param: string) {
  return ({ date: "Fecha", store_id: "Sucursal" } as Record<string, string>)[param] || param;
}

function statusLabel(status: string) {
  return ({
    completed: "Completada",
    partially_refunded: "Reembolsada parcialmente",
    refunded: "Reembolsada",
    active: "Activo",
    inactive: "Inactivo",
    draft: "Borrador",
    sent: "Enviada",
    partially_received: "Recibida parcialmente",
    received: "Recibida",
    closed: "Cerrada",
    cancelled: "Cancelada",
    dispatched: "En tránsito",
    running: "En curso",
    failed: "Fallida"
  } as Record<string, string>)[status] || status.replaceAll("_", " ");
}

function showToast(message: string) {
  toast.value = message;
  if (toastTimer.value) window.clearTimeout(toastTimer.value);
  toastTimer.value = window.setTimeout(() => { toast.value = ""; }, 2200);
}

function showSaasFeatureNotice(message?: string) {
  saasFeatureNoticeMessage.value = message || "La función solicitada no está incluida en el plan de esta organización.";
  saasFeatureNoticeOpen.value = true;
  if (saasFeatureNoticeTimer !== null) window.clearTimeout(saasFeatureNoticeTimer);
  saasFeatureNoticeTimer = window.setTimeout(() => {
    saasFeatureNoticeOpen.value = false;
    saasFeatureNoticeTimer = null;
  }, 7000);
}

function dismissSaasFeatureNotice() {
  saasFeatureNoticeOpen.value = false;
  if (saasFeatureNoticeTimer !== null) window.clearTimeout(saasFeatureNoticeTimer);
  saasFeatureNoticeTimer = null;
}

function installSaasFeatureNoticeInterceptor() {
  if (originalWindowFetch !== null) return;
  originalWindowFetch = window.fetch;
  const nativeFetch = originalWindowFetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await nativeFetch(input, init);
    if (response.status !== 403 || !response.headers.get("content-type")?.includes("application/json")) return response;
    try {
      const payload: unknown = await response.clone().json();
      if (
        isObjectRecord(payload) &&
        payload.code === "SAAS_FEATURE_NOT_INCLUDED" &&
        typeof payload.entitlement === "string" &&
        saasFeatureNoticeAppliesToView(payload.entitlement, activeView.value)
      ) {
        showSaasFeatureNotice(typeof payload.error === "string" ? payload.error : undefined);
      }
    } catch {
      return response;
    }
    return response;
  };
}

function openSaasPlans() {
  if (saasPlanViewHidden.value) {
    activeView.value = "pos";
    dismissSaasFeatureNotice();
    return;
  }
  viewBeforeSaasPlans = activeView.value;
  dismissSaasFeatureNotice();
  activeView.value = "subscription";
  sidebarOpen.value = false;
  void loadSaasPlans();
}

function closeSaasPlans() {
  activeView.value = viewBeforeSaasPlans === "subscription" ? "pos" : viewBeforeSaasPlans;
}

async function openSaasBillingPortal() {
  if (!authUser.value?.organization || authUser.value.organization.role !== "admin" || saasBillingLoading.value) return;
  saasBillingLoading.value = true;
  saasBillingError.value = "";
  try {
    const response = await fetch("/api/saas/subscription/portal", {
      method: "POST",
      credentials: "include"
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error?.message || payload.error || "No se pudo abrir la gestión de suscripción.");
    if (typeof payload.data?.portal_url !== "string") throw new Error("Stripe no devolvió un enlace de facturación válido.");
    window.location.assign(payload.data.portal_url);
  } catch (error) {
    saasBillingError.value = error instanceof Error ? error.message : "No se pudo abrir la gestión de suscripción.";
  } finally {
    saasBillingLoading.value = false;
  }
}

function roundedSaleAmount(amount: number) {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

async function refreshOfflineSales() {
  try {
    const records = await listOfflineSales();
    offlineSales.value = records.filter((sale) => sale.scope === currentOfflineScope.value);
    otherScopeOfflineSalesCount.value = records.length - offlineSales.value.length;
    offlineStorageError.value = "";
  } catch (error) {
    offlineStorageError.value = error instanceof Error
      ? error.message
      : "No se pudo consultar la cola de ventas offline.";
    console.error(offlineStorageError.value, error);
  }
}

function createOfflineSalePayload(): OfflineSalePayload {
  return {
    lines: cart.value.map((line) => ({
      productId: line.product.id,
      ...(line.variant ? { variantId: line.variant.id } : {}),
      ...(line.unitPriceOverride !== undefined && line.unitPriceOverride !== null
        ? { unitPriceOverride: roundedSaleAmount(line.unitPriceOverride) }
        : {}),
      quantity: line.quantity,
      modifierOptionIds: line.modifiers.map((modifier) => modifier.optionId),
      discount: line.discount
    })),
    discount: discountAmount.value,
    discountId: selectedDiscountId.value,
    paymentMethod: "Cash",
    payments: splitPayments.value.length
      ? splitPayments.value
        .filter((payment) => payment.amount !== null && payment.amount > 0)
        .map((payment) => ({
          method: "Cash" as const,
          amount: payment.amount || 0,
          ...(payment.cashReceived !== null ? { cashReceived: payment.cashReceived } : {})
        }))
      : undefined,
    taxRate: taxRate.value,
    customerName: selectedCustomer.value,
    currency: systemCurrency.value,
    note: saleNote.value,
    cashReceived: cashReceived.value,
    loyaltyRedeemPoints: 0,
    orderType: selectedOrderType.value
  };
}

function createOfflineSaleRecord(idempotencyKey: string, payload: OfflineSalePayload): OfflineSaleRecord {
  if (!authUser.value || selectedStoreId.value === null) {
    throw new Error("Inicia sesión y selecciona una sucursal antes de guardar una venta offline.");
  }
  const timestamp = Date.now();
  const receiptNumber = createOfflineReceiptNumber(timestamp, crypto.randomUUID());
  const snapshot: OfflineSaleSnapshot = {
    version: 1,
    userId: authUser.value.id,
    storeId: selectedStoreId.value,
    receiptNumber,
    currency: systemCurrency.value,
    expectedLines: cart.value.map((line) => ({
      productId: line.product.id,
      productName: line.product.name,
      variantId: line.variant?.id ?? null,
      variantName: line.variant?.name ?? null,
      modifierOptions: line.modifiers.map((modifier) => ({
        optionId: modifier.optionId,
        name: modifier.name
      })),
      quantity: line.quantity,
      unitPrice: roundedSaleAmount(lineUnitPrice(line)),
      stock: line.variant?.stock ?? line.product.stock,
      trackStock: line.product.trackStock !== false
    })),
    subtotal: roundedSaleAmount(subtotal.value),
    discount: roundedSaleAmount(lineDiscountTotal.value + discountAmount.value + loyaltyRedeemDiscount.value),
    tax: roundedSaleAmount(tax.value),
    total: roundedSaleAmount(total.value),
    stockReviewed: false
  };
  return {
    idempotencyKey,
    scope: offlineSalesScope(authUser.value.id, selectedStoreId.value),
    userId: authUser.value.id,
    storeId: selectedStoreId.value,
    createdAt: new Date(timestamp).toISOString(),
    status: "pending",
    payload,
    snapshot
  };
}

function createPendingReceipt(record: OfflineSaleRecord): Sale {
  const receiptNumber = record.snapshot.receiptNumber;
  const localNote = [
    `VENTA OFFLINE PENDIENTE DE SINCRONIZACIÓN · Referencia ${receiptNumber}`,
    record.payload.note
  ].filter(Boolean).join(" · ");
  return {
    id: `offline-${record.idempotencyKey}`,
    storeId: record.storeId,
    receiptNumber,
    currency: record.snapshot.currency,
    lines: cart.value.map((line, index) => ({
      saleLineId: index + 1,
      productId: line.product.id,
      name: line.product.name,
      quantity: line.quantity,
      unitPrice: roundedSaleAmount(lineUnitPrice(line)),
      discount: line.discount,
      refundedQuantity: 0,
      modifiers: line.modifiers.map((modifier) => ({
        optionId: modifier.optionId,
        name: modifier.name,
        priceAdjustment: modifier.priceAdjustment
      })),
      variant: line.variant ? {
        variantId: line.variant.id,
        name: line.variant.name,
        sku: line.variant.sku,
        priceAdjustment: line.variant.priceAdjustment
      } : null
    })),
    subtotal: record.snapshot.subtotal,
    discount: roundedSaleAmount(discountAmount.value + loyaltyRedeemDiscount.value),
    tax: record.snapshot.tax,
    total: record.snapshot.total,
    paymentMethod: "Cash",
    orderType: record.payload.orderType,
    payments: record.payload.payments?.map((payment) => ({
      method: payment.method,
      amount: payment.amount,
      cashReceived: payment.cashReceived ?? payment.amount,
      changeGiven: roundedSaleAmount((payment.cashReceived ?? payment.amount) - payment.amount)
    })) || [{
      method: "Cash",
      amount: record.snapshot.total,
      cashReceived: record.payload.cashReceived ?? record.snapshot.total,
      changeGiven: roundedSaleAmount((record.payload.cashReceived ?? record.snapshot.total) - record.snapshot.total)
    }],
    status: "completed",
    createdAt: record.createdAt,
    customerName: record.payload.customerName || undefined,
    note: localNote,
    employeeId: record.userId,
    employeeName: authUser.value?.name || null,
    offlinePending: true
  };
}

function clearPaidSaleDraft() {
  cart.value = [];
  currentOpenTicketId.value = null;
  openTicketName.value = "";
  resetCartDiscount();
  cashReceived.value = null;
  splitPayments.value = [];
  loyaltyRedeemPoints.value = 0;
  checkoutOpen.value = false;
  cartOpen.value = false;
}

async function finalizeQueuedCashSale(
  record: OfflineSaleRecord,
  message: string,
  status: "pending" | "review",
  lastError?: string
) {
  record.status = status;
  if (lastError) record.lastError = lastError;
  else delete record.lastError;
  await saveOfflineSale(record);
  const pendingReceipt = createPendingReceipt(record);
  await updateLocalStockAfterOfflineSale(record);
  clearPaidSaleDraft();
  showToast(message);
  await refreshOfflineSales();
  await printReceipt(pendingReceipt);
}

async function updateLocalStockAfterOfflineSale(record: OfflineSaleRecord) {
  const standardProductQuantities = new Map<number, number>();
  const variantQuantities = new Map<string, { productId: number; variantId: number; quantity: number }>();
  for (const line of record.snapshot.expectedLines) {
    if (line.variantId === null) {
      standardProductQuantities.set(line.productId, (standardProductQuantities.get(line.productId) || 0) + line.quantity);
    } else {
      const key = `${line.productId}:${line.variantId}`;
      const existing = variantQuantities.get(key);
      variantQuantities.set(key, {
        productId: line.productId,
        variantId: line.variantId,
        quantity: (existing?.quantity || 0) + line.quantity
      });
    }
  }
  for (const [productId, quantity] of standardProductQuantities) {
    const product = products.value.find((item) => item.id === productId);
    if (product) product.stock = Math.max(0, product.stock - quantity);
  }
  for (const { productId, variantId, quantity } of variantQuantities.values()) {
    if (currentOfflineScope.value !== record.scope) continue;
    try {
      const configuration = await getOfflineProductConfiguration(record.scope, productId);
      const variant = configuration?.variants.find((item) => item.id === variantId);
      if (variant && configuration) {
        variant.stock = Math.max(0, variant.stock - quantity);
        await saveOfflineProductConfiguration(configuration);
      }
      const selectedVariantOption = variantSelectionOptions.value.find((item) => item.id === variantId);
      if (selectedVariantOption) selectedVariantOption.stock = Math.max(0, selectedVariantOption.stock - quantity);
    } catch (error) {
      console.error("No se pudo actualizar la existencia local de la variante.", error);
    }
  }
}

async function syncPendingOfflineSales() {
  if (
    !networkOnline.value ||
    !authUser.value ||
    selectedStoreId.value === null ||
    offlineSyncAuthRequired.value ||
    offlineSalesSyncing.value
  ) return;
  offlineSalesSyncing.value = true;
  try {
    await refreshOfflineSales();
    const records = offlineSales.value
      .filter((sale) => sale.scope === currentOfflineScope.value && sale.status === "pending")
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    for (const record of records) {
      if (!networkOnline.value || !authUser.value || authUser.value.id !== record.userId ||
        selectedStoreId.value !== record.storeId) break;
      let response: Response;
      try {
        response = await fetch("/api/sales", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": record.idempotencyKey
          },
          credentials: "include",
          body: JSON.stringify({ ...record.payload, offlineSnapshot: record.snapshot, offlineSync: true })
        });
      } catch {
        showToast("La venta sigue guardada en este dispositivo; se reintentará cuando el servicio responda.");
        break;
      }
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 401 || result.code === "OFFLINE_OWNER_MISMATCH") {
          offlineSyncAuthRequired.value = true;
          showToast("Inicia sesión online con la misma cuenta y sucursal para sincronizar estas ventas.");
          break;
        }
        if (response.status >= 500) {
          showToast("El servidor no pudo confirmar la venta; se conservará para reintentar sin duplicarla.");
          break;
        }
        record.status = "review";
        record.lastError = result.error || `La venta requiere revisión (HTTP ${response.status}).`;
        try {
          await saveOfflineSale(record);
        } catch (error) {
          offlineStorageError.value = error instanceof Error ? error.message : "No se pudo guardar el estado de revisión.";
          console.error(offlineStorageError.value, error);
          break;
        }
        showToast(`Venta ${record.snapshot.receiptNumber} requiere revisión.`);
        continue;
      }
      if (
        typeof result !== "object" ||
        result === null ||
        typeof result.id !== "string" ||
        typeof result.receiptNumber !== "string"
      ) {
        record.status = "review";
        record.lastError = "El servidor devolvió una confirmación de venta no válida.";
        await saveOfflineSale(record);
        continue;
      }
      const completedSale = result as Sale;
      if (!sales.value.some((sale) => sale.id === completedSale.id)) sales.value.unshift(completedSale);
      try {
        await deleteOfflineSale(record.idempotencyKey);
      } catch (error) {
        offlineStorageError.value = error instanceof Error ? error.message : "La venta se sincronizó, pero no se pudo retirar de la cola local.";
        console.error(offlineStorageError.value, error);
      }
      await refreshOfflineSales();
      showToast(`Venta ${completedSale.receiptNumber} sincronizada.`);
    }
    if (records.length) {
      try {
        const response = await fetch("/api/products", { credentials: "include" });
        if (response.ok && authUser.value && selectedStoreId.value !== null) {
          products.value = await response.json() as Product[];
          productCatalogScope.value = offlineSalesScope(authUser.value.id, selectedStoreId.value);
        }
      } catch (error) {
        console.error("No se pudo actualizar el catálogo después de sincronizar ventas offline.", error);
      }
      void refreshShiftStatus().catch((error) => {
        console.error("No se pudo actualizar el resumen del turno tras sincronizar ventas.", error);
      });
    }
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudieron sincronizar las ventas offline.");
    console.error("Falló la sincronización de ventas offline.", error);
  } finally {
    offlineSalesSyncing.value = false;
  }
}

async function retryOfflineSale(record: OfflineSaleRecord) {
  if (!networkOnline.value || authUser.value?.id !== record.userId || selectedStoreId.value !== record.storeId) {
    showToast("La venta solo puede reintentarse online con la cuenta y sucursal originales.");
    return;
  }
  record.snapshot.stockReviewed = true;
  record.status = "pending";
  delete record.lastError;
  try {
    await saveOfflineSale(record);
    await syncPendingOfflineSales();
  } catch (error) {
    offlineStorageError.value = error instanceof Error ? error.message : "No se pudo preparar el reintento.";
    showToast(offlineStorageError.value);
  }
}

async function addToCart(product: Product) {
  try {
    let groups: ModifierGroup[];
    let variants: ProductVariant[];
    if (networkOnline.value) {
      try {
        const [modifierResponse, variantResponse] = await Promise.all([
          fetch(`/api/products/${product.id}/modifiers`, { credentials:"include" }),
          fetch(`/api/products/${product.id}/variants`, { credentials:"include" })
        ]);
        if (!modifierResponse.ok) throw new Error("No se pudieron cargar las opciones del artículo.");
        groups = await modifierResponse.json() as ModifierGroup[];
        variants = variantResponse.ok ? await variantResponse.json() as ProductVariant[] : [];
        if (currentOfflineScope.value) {
          const configuration: OfflineProductConfiguration = {
            key: `${currentOfflineScope.value}:${product.id}`,
            scope: currentOfflineScope.value,
            productId: product.id,
            modifierGroups: groups,
            variants
          };
          try {
            await saveOfflineProductConfiguration(configuration);
          } catch (error) {
            offlineStorageError.value = error instanceof Error ? error.message : "No se pudieron guardar las opciones offline.";
            console.error(offlineStorageError.value, error);
          }
        }
      } catch (error) {
        const configuration = currentOfflineScope.value
          ? await getOfflineProductConfiguration(currentOfflineScope.value, product.id)
          : undefined;
        if (!configuration) throw error;
        groups = configuration.modifierGroups;
        variants = configuration.variants;
      }
    } else {
      const configuration = currentOfflineScope.value
        ? await getOfflineProductConfiguration(currentOfflineScope.value, product.id)
        : undefined;
      if (!configuration) {
        throw new Error("Las opciones de este producto no se guardaron antes de perder la conexión.");
      }
      groups = configuration.modifierGroups;
      variants = configuration.variants;
    }
    if (variants.length > 0) {
      variantSelectionProduct.value = product;
      variantSelectionOptions.value = variants;
      modifierSelectionGroups.value = groups;
      variantSelectionOpen.value = true;
      return;
    }
    if (groups.length === 0) {
      addCartLine(product, null, []);
      return;
    }
    modifierSelectionProduct.value = product;
    modifierSelectionGroups.value = groups;
    modifierSelections.value = Object.fromEntries(groups.map((group) => [group.id, []]));
    modifierSelectionOpen.value = true;
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo agregar el artículo.");
  }
}

function toggleModifierOption(group: ModifierGroup, option: ModifierOption) {
  const current = modifierSelections.value[group.id] || [];
  if (current.includes(option.id)) {
    modifierSelections.value[group.id] = current.filter((id) => id !== option.id);
    return;
  }
  if (group.maxSelections === 1) {
    modifierSelections.value[group.id] = [option.id];
  } else if (current.length < group.maxSelections) {
    modifierSelections.value[group.id] = [...current, option.id];
  }
}

function selectVariant(variant: ProductVariant) {
  const product = variantSelectionProduct.value;
  if (!product) return;
  if (product.trackStock !== false && variant.stock < 1) {
    showToast("Esta variante está agotada.");
    return;
  }
  selectedVariant.value = variant;
  variantSelectionOpen.value = false;
  if (modifierSelectionGroups.value.length === 0) {
    addCartLine(product, variant, []);
    selectedVariant.value = null;
    return;
  }
  modifierSelectionProduct.value = product;
  modifierSelections.value = Object.fromEntries(modifierSelectionGroups.value.map((group) => [group.id, []]));
  modifierSelectionOpen.value = true;
}

function confirmModifierSelection() {
  const product = modifierSelectionProduct.value;
  if (!product) return;
  for (const group of modifierSelectionGroups.value) {
    const count = (modifierSelections.value[group.id] || []).length;
    if (count < group.minSelections || (group.required && count < 1)) {
      showToast(`Selecciona al menos ${Math.max(1, group.minSelections)} opción(es) para ${group.name}.`);
      return;
    }
  }
  const modifiers = modifierSelectionGroups.value.flatMap((group) =>
    (modifierSelections.value[group.id] || []).map((optionId) => {
      const option = group.options.find((candidate) => candidate.id === optionId);
      return option ? {optionId: option.id, name: option.name, priceAdjustment: option.priceAdjustment} : null;
    }).filter((modifier): modifier is {optionId:number;name:string;priceAdjustment:number} => modifier !== null)
  );
  addCartLine(product, selectedVariant.value, modifiers);
  modifierSelectionOpen.value = false;
  selectedVariant.value = null;
}

function addSplitPayment(method: PaymentMethodCode = "Cash") {
  if (!isPaymentMethodEnabled(method)) {
    showToast("Ese método de pago está desactivado.");
    return;
  }
  if (splitPayments.value.length >= 4) {
    showToast("Puedes agregar hasta 4 formas de pago.");
    return;
  }
  const allocated = splitPaymentSum.value;
  const remaining = Math.max(0, total.value - allocated);
  splitPaymentOptionsOpen.value = true;
  splitPayments.value.push({
    method,
    currency: systemCurrency.value,
    amount: remaining,
    cashReceived: method === "Cash" ? remaining : null
  });
}

function removeSplitPayment(index: number) {
  splitPayments.value.splice(index, 1);
  if (splitPayments.value.length === 0) splitPaymentOptionsOpen.value = false;
}

const splitPaymentSum = computed(() =>
  splitPayments.value.reduce((sum, payment) =>
    sum + (payment.amount === null ? 0 : convertCheckoutAmountToPrimary(payment.amount, payment.currency) || 0), 0)
);

function changeSplitPaymentCurrency(payment: CheckoutPayment, currency: CurrencyCode) {
  const amountInPrimary = payment.amount === null
    ? 0
    : convertCheckoutAmountToPrimary(payment.amount, payment.currency);
  const convertedAmount = amountInPrimary === null
    ? null
    : convertPrimaryAmountToCheckout(amountInPrimary, currency);
  if (convertedAmount === null) {
    showToast("Actualiza la cotización antes de usar USD.");
    return;
  }
  payment.currency = currency;
  payment.amount = convertedAmount;
  if (payment.method === "Cash") payment.cashReceived = convertedAmount;
}

function changeQuantity(line: CartLine, delta: number) {
  line.quantity += delta;
  if (line.quantity <= 0) cart.value = cart.value.filter((item) => item !== line);
}

function toggleDiscount() {
  if (subtotal.value === 0) return;
  selectedDiscountId.value = null;
  selectedDiscountPin.value = "";
  manualDiscountValue.value = null;
  discount.value = discount.value === 0 ? Number((subtotal.value * 0.1).toFixed(2)) : 0;
  showToast(discount.value ? "Se aplicó un descuento del 10%." : "Se quitó el descuento.");
}

function resetCartDiscount() {
  discount.value = 0;
  selectedDiscountId.value = null;
  selectedDiscountPin.value = "";
  manualDiscountValue.value = null;
}

function selectDiscountRule(id: number | null) {
  selectedDiscountId.value = id;
  discount.value = 0;
  selectedDiscountPin.value = "";
  manualDiscountValue.value = null;
}

async function completeLogin(data: SessionUser) {
  clearLoyaltyHistory();
  authUser.value = data;
  selectedStoreId.value = data.storeId;
  if (data.posMode === true) activeView.value = "pos";
  sidebarOpen.value = false;
  productionQuery.value.storeId = data.storeId;
  productionQuery.value.page = 1;
  stores.value = data.stores;
  selectedOfficeStoreIds.value = [officeStoreCode(data.storeId)];
  loadOfficeLibrary(data.id);
  loginForm.value.password = "";
  cashierPin.value = "";
  reportStoreId.value = officeStoreCode(data.storeId);
  await loadData();
  if (data.isSuperadmin === true) {
    activeView.value = "superadmin";
    await loadSuperadminConsole();
  }
  showToast(`¡Bienvenido(a), ${data.name}!`);
}

async function login(autoPin = false) {
  if (loginSubmitting.value) return;
  if (cashierPinLoginTimer !== null) window.clearTimeout(cashierPinLoginTimer);
  cashierPinLoginTimer = null;
  loginError.value = "";
  terminalLimitSessions.value = [];
  terminalRevocationToken.value = "";
  showTerminalSessionOptions.value = false;
  if (loginNeedsStoreSelection.value && !loginForm.value.storeId) {
    loginError.value = "Selecciona una de tus sucursales para continuar.";
    return;
  }
  if (loginMode.value === "cashier-pin" &&
    (!loginForm.value.username.trim() || !/^\d{4,6}$/.test(cashierPin.value))) {
    loginError.value = "Ingresa tu nombre de usuario y un PIN de 4 a 6 dígitos.";
    return;
  }
  loginSubmitting.value = true;
  const submittedPin = loginMode.value === "cashier-pin" ? cashierPin.value : "";
  try {
    const endpoint = loginMode.value === "cashier-pin" ? "/api/auth/pin-login" : "/api/auth/login";
    const body = loginMode.value === "cashier-pin"
      ? {
        username: loginForm.value.username,
        pin: cashierPin.value,
        ...(loginNeedsStoreSelection.value ? { storeId: loginForm.value.storeId } : {}),
        deviceName: `POS · ${navigator.platform || "Navegador"}`
      }
      : {
        username: loginForm.value.username,
        password: loginForm.value.password,
        ...(loginNeedsStoreSelection.value ? { storeId: loginForm.value.storeId } : {}),
        deviceName: `Web · ${navigator.platform || "Navegador"}`
      };
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (data.code === "SAAS_LIMIT_REACHED" &&
        typeof data.terminalRevocationToken === "string" &&
        Array.isArray(data.activeTerminals) &&
        data.activeTerminals.every((session: unknown) =>
          isObjectRecord(session) &&
          typeof session.id === "string" &&
          typeof session.displayName === "string" &&
          (session.storeName === null || typeof session.storeName === "string") &&
          typeof session.userName === "string" &&
          (session.lastSeenAt === null || typeof session.lastSeenAt === "string") &&
          typeof session.expiresAt === "string"
        )) {
        terminalRevocationToken.value = data.terminalRevocationToken;
        terminalLimitSessions.value = data.activeTerminals as LoginTerminalSession[];
      }
      if (!autoPin || cashierPin.value === submittedPin || response.status !== 401) {
        loginError.value = data.error || "No se pudo iniciar sesión.";
      }
      return;
    }
    if (data.requiresStoreSelection === true && Array.isArray(data.stores)) {
      loginAvailableStores.value = data.stores.filter((store): store is {id:number;name:string} =>
        Number.isSafeInteger(store?.id) && typeof store?.name === "string"
      );
      if (loginAvailableStores.value.length === 0) {
        loginError.value = "No tienes sucursales activas asignadas.";
        return;
      }
      loginNeedsStoreSelection.value = true;
      loginForm.value.storeId = null;
      return;
    }
    loginNeedsStoreSelection.value = false;
    loginAvailableStores.value = [];
    await completeLogin(data as SessionUser);
  } catch {
    loginError.value = "No se pudo conectar con el POS. Comprueba tu conexión e inténtalo de nuevo.";
  } finally {
    loginSubmitting.value = false;
    if (autoPin && cashierPin.value !== submittedPin) scheduleCashierPinLogin();
  }
}

async function revokeTerminalAtLogin(sessionId: string) {
  if (!sessionId || !terminalRevocationToken.value || terminalRevokingSessionId.value) return;
  terminalRevokingSessionId.value = sessionId;
  loginError.value = "";
  try {
    const response = await fetch(`/api/auth/terminal-sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
      headers: { "X-Terminal-Revocation-Token": terminalRevocationToken.value },
      credentials: "include"
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : "No se pudo cerrar esa sesión.");
    }
    terminalLimitSessions.value = [];
    terminalRevocationToken.value = "";
    showTerminalSessionOptions.value = false;
    await login();
  } catch (error) {
    loginError.value = error instanceof Error ? error.message : "No se pudo cerrar esa sesión.";
    terminalLimitSessions.value = [];
    terminalRevocationToken.value = "";
    showTerminalSessionOptions.value = false;
  } finally {
    terminalRevokingSessionId.value = "";
  }
}

function scheduleCashierPinLogin() {
  if (cashierPinLoginTimer !== null) window.clearTimeout(cashierPinLoginTimer);
  cashierPinLoginTimer = null;
  if (
    authUser.value ||
    loginMode.value !== "cashier-pin" ||
    loginNeedsStoreSelection.value ||
    !loginForm.value.username.trim() ||
    !/^\d{4,6}$/.test(cashierPin.value)
  ) return;
  cashierPinLoginTimer = window.setTimeout(() => {
    cashierPinLoginTimer = null;
    void login(true);
  }, 450);
}

function setLoginMode(mode: "account" | "cashier-pin") {
  if (cashierPinLoginTimer !== null) window.clearTimeout(cashierPinLoginTimer);
  cashierPinLoginTimer = null;
  loginMode.value = mode;
  loginError.value = "";
  cashierPin.value = "";
  loginNeedsStoreSelection.value = false;
  loginAvailableStores.value = [];
  loginForm.value.storeId = null;
}

function backToAccountCredentials() {
  if (cashierPinLoginTimer !== null) window.clearTimeout(cashierPinLoginTimer);
  cashierPinLoginTimer = null;
  loginNeedsStoreSelection.value = false;
  loginAvailableStores.value = [];
  loginForm.value.storeId = null;
  cashierPin.value = "";
  loginError.value = "";
}

function openPasswordRecovery() {
  recoveryForm.value = { username: loginForm.value.username, email: "", code: "", password: "" };
  recoveryStep.value = "request";
  recoveryMessage.value = "";
  recoveryError.value = "";
  authPanel.value = "recover";
}

function closePasswordRecovery() {
  authPanel.value = "login";
  recoveryStep.value = "request";
  recoveryMessage.value = "";
  recoveryError.value = "";
  recoveryForm.value = { username: loginForm.value.username, email: "", code: "", password: "" };
}

function openRegistration() {
  registrationStep.value = "details";
  registrationMessage.value = "";
  registrationError.value = "";
  authPanel.value = "register";
}

function openEmailVerification() {
  emailVerificationStep.value = "request";
  emailVerificationForm.value = { username: loginForm.value.username, email: "", code: "" };
  emailVerificationMessage.value = "";
  emailVerificationError.value = "";
  authPanel.value = "verify-email";
}

function returnToLogin() {
  authPanel.value = "login";
}

async function submitRegistration() {
  if (registrationSubmitting.value) return;
  registrationError.value = "";
  registrationMessage.value = "";
  if (registrationForm.value.password !== registrationForm.value.confirmPassword) {
    registrationError.value = "Las contraseñas no coinciden.";
    return;
  }
  registrationSubmitting.value = true;
  try {
    const response = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: registrationForm.value.name,
        organizationName: registrationForm.value.organizationName,
        username: registrationForm.value.username,
        email: registrationForm.value.email,
        password: registrationForm.value.password
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      registrationError.value = data.error || "No se pudo iniciar el registro.";
      return;
    }
    registrationStep.value = "verify";
    registrationMessage.value = data.message || "Si los datos permiten continuar, enviaremos un código al correo indicado.";
  } catch {
    registrationError.value = "No se pudo conectar con el POS. Inténtalo de nuevo.";
  } finally {
    registrationSubmitting.value = false;
  }
}

async function resendRegistrationCode() {
  if (registrationSubmitting.value) return;
  registrationError.value = "";
  registrationMessage.value = "";
  registrationSubmitting.value = true;
  try {
    const response = await fetch("/api/auth/register/resend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: registrationForm.value.username,
        email: registrationForm.value.email
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      registrationError.value = data.error || "No se pudo reenviar el código.";
      return;
    }
    registrationMessage.value = data.message || "Si el registro pendiente coincide, enviaremos un nuevo código.";
  } catch {
    registrationError.value = "No se pudo conectar con el POS. Inténtalo de nuevo.";
  } finally {
    registrationSubmitting.value = false;
  }
}

async function verifyRegistration() {
  if (registrationSubmitting.value) return;
  registrationError.value = "";
  registrationMessage.value = "";
  registrationSubmitting.value = true;
  try {
    const response = await fetch("/api/auth/register/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        username: registrationForm.value.username,
        email: registrationForm.value.email,
        code: registrationForm.value.code
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      registrationError.value = data.error || "No se pudo verificar el código.";
      return;
    }
    authPanel.value = "login";
    await completeLogin(data as SessionUser);
    registrationForm.value.password = "";
    registrationForm.value.confirmPassword = "";
    registrationForm.value.code = "";
  } catch {
    registrationError.value = "No se pudo completar el registro. Inténtalo de nuevo.";
  } finally {
    registrationSubmitting.value = false;
  }
}

async function requestEmailVerification() {
  if (emailVerificationSubmitting.value) return;
  emailVerificationError.value = "";
  emailVerificationMessage.value = "";
  emailVerificationSubmitting.value = true;
  try {
    const response = await fetch("/api/auth/email-verification/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: emailVerificationForm.value.username,
        email: emailVerificationForm.value.email
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      emailVerificationError.value = data.error || "No se pudo solicitar la verificación.";
      return;
    }
    emailVerificationStep.value = "confirm";
    emailVerificationMessage.value = data.message || "Si la cuenta necesita verificar ese correo, enviaremos un código.";
  } catch {
    emailVerificationError.value = "No se pudo conectar con el POS. Inténtalo de nuevo.";
  } finally {
    emailVerificationSubmitting.value = false;
  }
}

async function confirmEmailVerification() {
  if (emailVerificationSubmitting.value) return;
  emailVerificationError.value = "";
  emailVerificationMessage.value = "";
  emailVerificationSubmitting.value = true;
  try {
    const response = await fetch("/api/auth/email-verification/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(emailVerificationForm.value)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      emailVerificationError.value = data.error || "No se pudo verificar el correo.";
      return;
    }
    emailVerificationStep.value = "done";
    emailVerificationMessage.value = data.message || "Correo verificado. Ya puedes iniciar sesión.";
  } catch {
    emailVerificationError.value = "No se pudo conectar con el POS. Inténtalo de nuevo.";
  } finally {
    emailVerificationSubmitting.value = false;
  }
}

async function requestPasswordRecovery() {
  if (recoverySubmitting.value) return;
  recoveryError.value = "";
  recoveryMessage.value = "";
  recoverySubmitting.value = true;
  try {
    const response = await fetch("/api/auth/recovery/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: recoveryForm.value.username,
        email: recoveryForm.value.email
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      recoveryError.value = data.error || "No se pudo procesar la solicitud.";
      return;
    }
    recoveryStep.value = "reset";
    recoveryMessage.value = data.message || "Si los datos coinciden con una cuenta activa, recibirás un código en el correo registrado.";
  } catch {
    recoveryError.value = "No se pudo conectar con el POS. Inténtalo de nuevo.";
  } finally {
    recoverySubmitting.value = false;
  }
}

async function resetPasswordWithRecoveryCode() {
  if (recoverySubmitting.value) return;
  recoveryError.value = "";
  recoveryMessage.value = "";
  recoverySubmitting.value = true;
  try {
    const response = await fetch("/api/auth/recovery/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: recoveryForm.value.username,
        email: recoveryForm.value.email,
        code: recoveryForm.value.code,
        password: recoveryForm.value.password
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      recoveryError.value = data.error || "No se pudo cambiar la contraseña.";
      return;
    }
    recoveryStep.value = "done";
    recoveryMessage.value = data.message || "La contraseña se cambió correctamente. Inicia sesión con tu nueva contraseña.";
    loginForm.value.username = recoveryForm.value.username;
    loginForm.value.password = "";
    recoveryForm.value.code = "";
    recoveryForm.value.password = "";
  } catch {
    recoveryError.value = "No se pudo conectar con el POS. Inténtalo de nuevo.";
  } finally {
    recoverySubmitting.value = false;
  }
}

function addCashierPinDigit(digit: string) {
  if (!/^\d$/.test(digit) || cashierPin.value.length >= 6) return;
  cashierPin.value += digit;
  loginError.value = "";
  scheduleCashierPinLogin();
}

function updateCashierPin(event: Event) {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  const pin = input.value.replace(/\D/g, "").slice(0, 6);
  input.value = pin;
  cashierPin.value = pin;
  loginError.value = "";
  scheduleCashierPinLogin();
}

function removeCashierPinDigit() {
  cashierPin.value = cashierPin.value.slice(0, -1);
  loginError.value = "";
  scheduleCashierPinLogin();
}

function clearCashierPin() {
  cashierPin.value = "";
  loginError.value = "";
  if (cashierPinLoginTimer !== null) window.clearTimeout(cashierPinLoginTimer);
  cashierPinLoginTimer = null;
}

function loginStoreChanged() {
  loginError.value = "";
}

async function logout() {
  await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
  clearLoyaltyHistory();
  authUser.value = null;
  cashierPin.value = "";
  storeNotifications.value = [];
  notificationUnreadCount.value = 0;
  notificationsOpen.value = false;
  categoryColors.value = [];
  categoryColorsError.value = "";
  customers.value = [];
  customerDatabaseError.value = "";
  inventoryReceipts.value = [];
  inventoryMovements.value = [];
  inventoryAdjustments.value = [];
  discounts.value = [];
  discountsError.value = "";
  currentActionPermissions.value = [];
  workspaceAccess.value = { posAccess: false, backOfficeAccess: false };
  roleActionSettings.value.actions = [];
  roleActionSettings.value.roles = { manager: [], cashier: [] };
  roleActionSettings.value.workspaceAccess = {
    manager: { posAccess: true, backOfficeAccess: true },
    cashier: { posAccess: true, backOfficeAccess: true }
  };
  roleActionSettings.value.customRoles = [];
  openTickets.value = [];
  currentOpenTicketId.value = null;
  openTicketName.value = "";
  openTicketSaveOpen.value = false;
  openTicketsOpen.value = false;
  selectedOrderType.value = orderTypes.value[0] || "Dine-in";
  recipes.value = [];
  productionOrders.value = [];
  productionDetail.value = null;
  productionPageRequestId += 1;
  productionDetailRequestId += 1;
  productionPagination.value = { total: 0, page: 1, limit: 10, totalPages: 0, loading: false, error: "" };
  resetCartDiscount();
  inventoryReceiptsError.value = "";
  inventoryMovementsError.value = "";
  inventoryAdjustmentsError.value = "";
  inventoryCountState.value = {
    current: null,
    detail: null,
    detailLoading: false,
    detailError: "",
    history: [],
    loading: false,
    actionLoading: false,
    error: ""
  };
  await loadReceiptSettings(data.storeId);
  paymentMethodState.value = {
    enabled: { Cash: true, Card: true, Other: true },
    customMethods: [],
    loading: false,
    actionLoading: false,
    error: ""
  };
  taxRate.value = 0.08;
  taxSettingsState.value = { rate: 0.08, showRateInPos: false, taxes: [], loading: false, actionLoading: false, error: "" };
  receiptQrDataUrl.value = "";
  receiptQrDataUrl.value = "";
  timeClockState.value = {
    current: null,
    entries: [],
    totalsByEmployee: [],
    filters: { from: null, until: null, storeId: null, employeeId: null },
    pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
    loading: false,
    actionLoading: false,
    actionError: "",
    error: "",
    scope: "self"
  };
  notificationsLoading.value = false;
  notificationsError.value = "";
  notificationScopeKey = "";
  notificationHydratedScopeKey = "";
  notificationRequestSequence += 1;
  selectedStoreId.value = null;
  productCatalogScope.value = "";
  offlineQueueOpen.value = false;
  selectedOfficeStoreIds.value = [];
  selectedForecastStoreIds.value = [];
  forecastInsightSequence += 1;
  forecastData.value = null;
  forecastError.value = "";
  forecastLoading.value = false;
  forecastAiLoading.value = false;
  forecastAiError.value = "";
  forecastAiMessage.value = "";
  forecastAiSources.value = [];
  forecastAiReportId.value = null;
  forecastAiExportRecord.value = null;
  inventoryRiskAlertOpen.value = false;
  inventoryRiskAlertItems.value = [];
  inventoryRiskAlertTotal.value = 0;
  inventoryRiskAlertSignature.value = "";
  dismissedInventoryRiskSignature = "";
  resetOfficeLibraryMemory();
  loginForm.value.password = "";
  cart.value = [];
  currentShift.value = { shift: null, summary: null, movements: [] };
  await loadPublicSystemStatus();
}

async function loadPublicSystemStatus() {
  beginGlobalLoading();
  try {
    const healthResponse = await fetch("/api/health", { cache: "no-store" });
    if (!healthResponse.ok) throw new Error(`El servicio respondió HTTP ${healthResponse.status}.`);
    const healthPayload: unknown = await healthResponse.json().catch(() => null);
    apiFeatures.value = isObjectRecord(healthPayload) && Array.isArray(healthPayload.features)
      ? healthPayload.features.filter((feature): feature is string => typeof feature === "string")
      : [];
    serviceOnline.value = true;
  } catch {
    serviceOnline.value = false;
  } finally {
    finishGlobalLoading();
  }
}

async function changeStore(event:Event) {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  const requestedStoreId = Number(target.value);
  if (!Number.isSafeInteger(requestedStoreId) || requestedStoreId === authUser.value?.storeId) return;
  try {
    const response = await fetch("/api/auth/select-store", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ storeId: requestedStoreId })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "No se pudo cambiar de sucursal.");
    authUser.value = data as SessionUser;
    selectedStoreId.value = data.storeId;
    productionQuery.value.storeId = data.storeId;
    productionQuery.value.page = 1;
    productCatalogScope.value = "";
    stores.value = data.stores;
    inventoryCountState.value = {
      current: null,
      detail: null,
      detailLoading: false,
      detailError: "",
      history: [],
      loading: true,
      actionLoading: false,
      error: ""
    };
    reportStoreId.value = `SUC${String(data.storeId).padStart(3, "0")}`;
    clearInventoryImportPreview();
    cart.value = [];
    currentOpenTicketId.value = null;
    openTicketName.value = "";
    openTicketSaveOpen.value = false;
    openTicketsOpen.value = false;
    selectedOrderType.value = orderTypes.value[0] || "Dine-in";
    resetCartDiscount();
    selectedCustomer.value = "";
    saleNote.value = "";
    currentShift.value = { shift: null, summary: null, movements: [] };
    await loadData();
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo cambiar de sucursal.");
  }
}

async function loadSystemSettings() {
  const response = await fetch("/api/system-settings", { credentials: "include" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `No se pudo cargar la configuración (HTTP ${response.status}).`);
  if (data.currency !== "MXN" && data.currency !== "USD") {
    throw new Error("El servidor devolvió un tipo de moneda no válido.");
  }
  systemCurrency.value = data.currency;
  systemCurrencySelection.value = data.currency;
  checkoutCurrency.value = data.currency;
  checkoutCurrencyQuote.value = null;
  systemCurrencyQuote.value = null;
  systemCurrencyError.value = "";
}

async function loadCurrencyQuote() {
  const targetCurrency = systemCurrencySelection.value;
  systemCurrencyQuote.value = null;
  systemCurrencyError.value = "";
  if (targetCurrency === systemCurrency.value) return;
  currencyQuoteLoading.value = true;
  try {
    const response = await fetch("/api/system-settings/currency-quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ currency: targetCurrency })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `No se pudo consultar la cotización (HTTP ${response.status}).`);
    if (
      data.fromCurrency !== systemCurrency.value ||
      data.toCurrency !== targetCurrency ||
      !Number.isFinite(data.usdToMxn) ||
      !Number.isFinite(data.conversionMultiplier) ||
      typeof data.quoteId !== "string" ||
      typeof data.rateDate !== "string" ||
      !Number.isSafeInteger(data.openShiftCount) ||
      !data.affectedCounts ||
      !Number.isSafeInteger(data.affectedCounts.products) ||
      !Number.isSafeInteger(data.affectedCounts.variants) ||
      !Number.isSafeInteger(data.affectedCounts.modifiers) ||
      !Number.isSafeInteger(data.affectedCounts.discounts)
    ) {
      throw new Error("El servidor devolvió una cotización incompleta o no válida.");
    }
    systemCurrencyQuote.value = data;
  } catch (error) {
    systemCurrencyError.value = error instanceof Error ? error.message : "No se pudo consultar el tipo de cambio.";
  } finally {
    currencyQuoteLoading.value = false;
  }
}

async function saveSystemCurrency() {
  const quote = systemCurrencyQuote.value;
  if (!quote || quote.toCurrency !== systemCurrencySelection.value) {
    systemCurrencyError.value = "Actualiza el tipo de cambio antes de aplicar la conversión.";
    return;
  }
  const productCount = quote.affectedCounts.products + quote.affectedCounts.variants + quote.affectedCounts.modifiers;
  const confirmed = window.confirm(
    `Se convertirán ${productCount} precios del catálogo de ${quote.fromCurrency} a ${quote.toCurrency}.\n\n` +
    `También se convertirán ${quote.affectedCounts.discounts} descuentos de importe fijo.\n\n` +
    `Cotización de ${quote.rateDate}: 1 USD = ${quote.usdToMxn.toFixed(4)} MXN.\n` +
    "Las ventas, compras y cierres históricos conservarán su moneda original. Esta acción no se puede deshacer automáticamente."
  );
  if (!confirmed) return;
  systemCurrencySaving.value = true;
  systemCurrencyError.value = "";
  try {
    const response = await fetch("/api/system-settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ currency: systemCurrencySelection.value, quoteId: quote.quoteId })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `No se pudo convertir la moneda (HTTP ${response.status}).`);
    if (data.currency !== systemCurrencySelection.value) {
      throw new Error("El servidor no confirmó la moneda seleccionada.");
    }
    const cartWasCleared = cart.value.length > 0;
    if (cartWasCleared) {
      cart.value = [];
      resetCartDiscount();
      cashReceived.value = null;
      splitPayments.value = [];
      checkoutOpen.value = false;
      cartOpen.value = false;
    }
    systemCurrency.value = data.currency;
    systemCurrencySelection.value = data.currency;
    checkoutCurrency.value = data.currency;
    checkoutCurrencyQuote.value = null;
    systemCurrencyQuote.value = null;
    await loadData();
    showToast(`Moneda del sistema actualizada a ${data.currency}.${cartWasCleared ? " Se vació el carrito con precios anteriores." : ""}`);
  } catch (error) {
    systemCurrencyQuote.value = null;
    systemCurrencyError.value = error instanceof Error ? error.message : "No se pudo guardar la moneda.";
  } finally {
    systemCurrencySaving.value = false;
  }
}

async function loadBackups() {
  const response = await fetch("/api/backups", { credentials: "include" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `No se pudo cargar respaldos (HTTP ${response.status}).`);
  backupSettings.value = data.settings;
  backupRuns.value = Array.isArray(data.runs) ? data.runs : [];
}

async function refreshBackups() {
  try {
    await loadBackups();
    backupError.value = "";
  } catch (error) {
    backupError.value = error instanceof Error ? error.message : "No se pudo actualizar el historial.";
  }
}

async function saveBackupSettings() {
  backupError.value = "";
  backupSettingsSaving.value = true;
  try {
    const response = await fetch("/api/backups/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        enabled: backupSettings.value.enabled,
        scheduled_time: backupSettings.value.scheduled_time
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `No se pudo guardar la programación (HTTP ${response.status}).`);
    await loadBackups();
    showToast("Se guardó la programación de respaldos.");
  } catch (error) {
    backupError.value = error instanceof Error ? error.message : "No se pudo guardar la programación.";
  } finally {
    backupSettingsSaving.value = false;
  }
}

async function runBackupNow() {
  backupError.value = "";
  backupRunning.value = true;
  try {
    const response = await fetch("/api/backups/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `No se pudieron generar los respaldos (HTTP ${response.status}).`);
    await loadBackups();
    showToast(`Se generaron ${data.snapshot_count} respaldos operativos.`);
  } catch (error) {
    backupError.value = error instanceof Error ? error.message : "No se pudieron generar los respaldos.";
    try {
      await loadBackups();
    } catch (refreshError) {
      backupError.value += ` ${refreshError instanceof Error ? refreshError.message : "No se pudo actualizar el historial."}`;
    }
  } finally {
    backupRunning.value = false;
  }
}

async function loadStoreNotifications() {
  const user = authUser.value;
  if (!user) return;
  const scopeKey = `${user.id}:${user.storeId}`;
  const scopeChanged = scopeKey !== notificationScopeKey;
  if (scopeChanged) {
    notificationScopeKey = scopeKey;
    notificationHydratedScopeKey = "";
    storeNotifications.value = [];
    notificationUnreadCount.value = 0;
    notificationsOpen.value = false;
    notificationsLoading.value = false;
    notificationsError.value = "";
    notificationsError.value = "";
  }
  const requestId = ++notificationRequestSequence;
  notificationsLoading.value = true;
  try {
    const response = await fetch("/api/notifications", { credentials: "include" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `No se pudieron cargar las notificaciones (HTTP ${response.status}).`);
    if (!Array.isArray(data.notifications) || !Number.isSafeInteger(data.unreadCount)) {
      throw new Error("El servidor devolvió notificaciones incompletas.");
    }
    if (
      requestId !== notificationRequestSequence ||
      !authUser.value ||
      `${authUser.value.id}:${authUser.value.storeId}` !== scopeKey
    ) return;
    const existingIds = new Set(storeNotifications.value.map((notification) => notification.id));
    const arriving = notificationHydratedScopeKey !== scopeKey
      ? []
      : (data.notifications as StoreNotification[]).filter((notification) => !existingIds.has(notification.id));
    storeNotifications.value = data.notifications as StoreNotification[];
    notificationUnreadCount.value = data.unreadCount;
    notificationHydratedScopeKey = scopeKey;
    notificationsError.value = "";
    if (arriving.length) {
      showToast(arriving.length === 1
        ? `Nuevo aviso de sucursal: ${arriving[0].title}.`
        : `Llegaron ${arriving.length} nuevos avisos de sucursal.`);
    }
  } catch (error) {
    if (requestId === notificationRequestSequence) {
      notificationsError.value = error instanceof Error ? error.message : "No se pudieron cargar las notificaciones.";
    }
  } finally {
    if (requestId === notificationRequestSequence) notificationsLoading.value = false;
  }
}

async function markStoreNotificationRead(notification: StoreNotification) {
  if (notification.readAt) return;
  try {
    const response = await fetch(`/api/notifications/${notification.id}/read`, {
      method: "POST",
      credentials: "include"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `No se pudo actualizar la notificación (HTTP ${response.status}).`);
    if (!Number.isSafeInteger(data.unreadCount) || typeof data.readAt !== "string") {
      throw new Error("El servidor devolvió una confirmación de lectura no válida.");
    }
    notificationRequestSequence += 1;
    notificationsLoading.value = false;
    notification.readAt = data.readAt;
    notificationUnreadCount.value = data.unreadCount;
    notificationsError.value = "";
  } catch (error) {
    notificationsError.value = error instanceof Error ? error.message : "No se pudo marcar la notificación.";
    showToast(notificationsError.value);
  }
}

async function markAllStoreNotificationsRead() {
  try {
    const response = await fetch("/api/notifications/read-all", {
      method: "POST",
      credentials: "include"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `No se pudieron marcar las notificaciones (HTTP ${response.status}).`);
    if (!Number.isSafeInteger(data.unreadCount) || data.unreadCount !== 0) {
      throw new Error("El servidor no confirmó la lectura de las notificaciones.");
    }
    notificationRequestSequence += 1;
    notificationsLoading.value = false;
    const readAt = new Date().toISOString();
    storeNotifications.value = storeNotifications.value.map((notification) => ({
      ...notification,
      readAt: notification.readAt || readAt
    }));
    notificationUnreadCount.value = 0;
    notificationsError.value = "";
  } catch (error) {
    notificationsError.value = error instanceof Error ? error.message : "No se pudieron marcar las notificaciones.";
  }
}

async function openStoreNotification(notification: StoreNotification) {
  await markStoreNotificationRead(notification);
  notificationsOpen.value = false;
  if (!notification.transferId) return;
  try {
    const response = await fetch("/api/stock-transfers", { credentials: "include" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `No se pudieron cargar los traspasos (HTTP ${response.status}).`);
    if (!Array.isArray(data)) throw new Error("El servidor devolvió una lista de traspasos no válida.");
    stockTransfers.value = data as StockTransfer[];
    selectView("purchasing");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo abrir el traspaso notificado.");
  }
}

function toggleStoreNotifications() {
  notificationsOpen.value = !notificationsOpen.value;
  if (notificationsOpen.value) {
    sidebarOpen.value = false;
    void loadStoreNotifications();
  }
}

type TimeClockCurrent = Exclude<BackOfficeTimeClockState["current"], null>;
type TimeClockEntry = BackOfficeTimeClockState["entries"][number];

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseLoyaltyConfig(value: unknown): LoyaltyConfig | null {
  if (!isObjectRecord(value) ||
    (value.enabled !== true && value.enabled !== false && value.enabled !== 0 && value.enabled !== 1) ||
    typeof value.earn_amount !== "number" || !Number.isFinite(value.earn_amount) ||
    typeof value.earn_points !== "number" || !Number.isSafeInteger(value.earn_points) ||
    typeof value.redeem_points !== "number" || !Number.isSafeInteger(value.redeem_points) ||
    typeof value.redeem_amount !== "number" || !Number.isFinite(value.redeem_amount) ||
    typeof value.updated_at !== "string") return null;
  return {
    enabled: value.enabled === true || value.enabled === 1,
    earn_amount: value.earn_amount,
    earn_points: value.earn_points,
    redeem_points: value.redeem_points,
    redeem_amount: value.redeem_amount,
    updated_at: value.updated_at
  };
}

function isLoyaltyHistory(value: unknown): value is BackOfficeLoyaltyHistory {
  if (!isObjectRecord(value) || !isObjectRecord(value.customer) || !Array.isArray(value.movements)) return false;
  const customer = value.customer;
  return Number.isSafeInteger(customer.id) && Number(customer.id) > 0 &&
    typeof customer.name === "string" &&
    Number.isSafeInteger(customer.points) &&
    value.movements.every((movement) =>
      isObjectRecord(movement) &&
      Number.isSafeInteger(movement.id) && Number(movement.id) > 0 &&
      (movement.movementType === "earn" || movement.movementType === "redeem" ||
        movement.movementType === "refund" || movement.movementType === "adjustment") &&
      (movement.saleId === null || typeof movement.saleId === "string") &&
      Number.isSafeInteger(movement.points) &&
      Number.isSafeInteger(movement.balanceAfter) &&
      typeof movement.reason === "string" &&
      typeof movement.createdAt === "string"
    );
}

function isAccessRole(value: unknown): value is BackOfficeAccessRole {
  return isObjectRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    (value.baseRole === "manager" || value.baseRole === "cashier") &&
    typeof value.posAccess === "boolean" &&
    typeof value.backOfficeAccess === "boolean" &&
    Array.isArray(value.permissions) &&
    value.permissions.every((permission) => typeof permission === "string") &&
    typeof value.employeeCount === "number";
}

function isRoleActionSettings(value: unknown): value is RoleActionSettings {
  const isWorkspaceAccess = (entry: unknown) =>
    isObjectRecord(entry) && typeof entry.posAccess === "boolean" && typeof entry.backOfficeAccess === "boolean";
  return isObjectRecord(value) &&
    Array.isArray(value.actions) &&
    value.actions.every((action) =>
      isObjectRecord(action) &&
      typeof action.id === "string" &&
      typeof action.label === "string" &&
      (action.area === "pos" || action.area === "backoffice")
    ) &&
    isObjectRecord(value.roles) &&
    Array.isArray(value.roles.manager) &&
    value.roles.manager.every((permission) => typeof permission === "string") &&
    Array.isArray(value.roles.cashier) &&
    value.roles.cashier.every((permission) => typeof permission === "string") &&
    isObjectRecord(value.workspaceAccess) &&
    isWorkspaceAccess(value.workspaceAccess.manager) &&
    isWorkspaceAccess(value.workspaceAccess.cashier) &&
    Array.isArray(value.customRoles) &&
    value.customRoles.every(isAccessRole);
}

function isCurrentActionAccess(value: unknown): value is {
  permissions: string[];
  posAccess?: boolean;
  backOfficeAccess?: boolean;
  role?: string;
} {
  return isObjectRecord(value) &&
    Array.isArray(value.permissions) &&
    value.permissions.every((permission) => typeof permission === "string") &&
    (value.posAccess === undefined || typeof value.posAccess === "boolean") &&
    (value.backOfficeAccess === undefined || typeof value.backOfficeAccess === "boolean") &&
    (value.role === undefined || typeof value.role === "string");
}

function normalizedWorkspaceAccess(value: {
  permissions: string[];
  posAccess?: boolean;
  backOfficeAccess?: boolean;
  role?: string;
}): { posAccess: boolean; backOfficeAccess: boolean } {
  if (typeof value.posAccess === "boolean" || typeof value.backOfficeAccess === "boolean") {
    return {
      posAccess: value.posAccess ?? true,
      backOfficeAccess: value.backOfficeAccess ?? true
    };
  }
  return { posAccess: true, backOfficeAccess: true };
}

function isDiscountRule(value: unknown): value is DiscountRule {
  if (!isObjectRecord(value)) return false;
  return Number.isSafeInteger(value.id) &&
    typeof value.name === "string" &&
    (value.discountType === "percentage" || value.discountType === "amount") &&
    (value.value === null || (typeof value.value === "number" && Number.isFinite(value.value))) &&
    typeof value.restricted === "boolean" &&
    (value.active === 0 || value.active === 1) &&
    Array.isArray(value.storeIds) &&
    value.storeIds.every((id) => Number.isSafeInteger(id) && Number(id) > 0) &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string";
}

function isTimeClockCurrent(value: unknown): value is TimeClockCurrent {
  if (!isObjectRecord(value)) return false;
  return Number.isSafeInteger(value.id) &&
    Number.isSafeInteger(value.userId) &&
    Number.isSafeInteger(value.storeId) &&
    typeof value.clockedInAt === "string" &&
    value.clockedOutAt === null;
}

function isTimeClockEntry(value: unknown): value is TimeClockEntry {
  if (!isObjectRecord(value)) return false;
  return Number.isSafeInteger(value.id) &&
    Number.isSafeInteger(value.userId) &&
    typeof value.employeeName === "string" &&
    Number.isSafeInteger(value.storeId) &&
    typeof value.storeName === "string" &&
    typeof value.clockedInAt === "string" &&
    (value.clockedOutAt === null || typeof value.clockedOutAt === "string") &&
    Number.isSafeInteger(value.durationMinutes) &&
    Number(value.durationMinutes) >= 0;
}

function isTimeClockTotals(value: unknown): value is BackOfficeTimeClockState["totalsByEmployee"] {
  return Array.isArray(value) && value.every((entry) =>
    isObjectRecord(entry) &&
    Number.isSafeInteger(entry.userId) &&
    typeof entry.employeeName === "string" &&
    Number.isSafeInteger(entry.storeId) &&
    typeof entry.storeName === "string" &&
    Number.isSafeInteger(entry.entryCount) &&
    Number.isSafeInteger(entry.durationMinutes) &&
    Number(entry.durationMinutes) >= 0
  );
}

function isInventoryCountLine(value: unknown): value is BackOfficeInventoryCountLine {
  if (!isObjectRecord(value)) return false;
  return Number.isSafeInteger(value.id) &&
    Number(value.id) > 0 &&
    Number.isSafeInteger(value.productId) &&
    Number(value.productId) > 0 &&
    (value.variantId === null || (Number.isSafeInteger(value.variantId) && Number(value.variantId) > 0)) &&
    typeof value.productName === "string" &&
    (value.variantName === null || typeof value.variantName === "string") &&
    typeof value.sku === "string" &&
    typeof value.unitCode === "string" &&
    Number.isFinite(value.expectedQuantity) &&
    Number(value.expectedQuantity) >= 0 &&
    (value.countedQuantity === null ||
      (Number.isFinite(value.countedQuantity) && Number(value.countedQuantity) >= 0)) &&
    (value.unitCost === null || (Number.isFinite(value.unitCost) && Number(value.unitCost) >= 0)) &&
    (value.costCurrency === null || value.costCurrency === "MXN" || value.costCurrency === "USD") &&
    (value.costDifference === null || Number.isFinite(value.costDifference));
}

function isInventoryValuationItem(value: unknown): value is BackOfficeInventoryValuationItem {
  if (!isObjectRecord(value)) return false;
  return Number.isSafeInteger(value.productId) &&
    Number(value.productId) > 0 &&
    (value.variantId === null || (Number.isSafeInteger(value.variantId) && Number(value.variantId) > 0)) &&
    typeof value.name === "string" &&
    typeof value.sku === "string" &&
    (value.categoryId === null || (Number.isSafeInteger(value.categoryId) && Number(value.categoryId) > 0)) &&
    (value.category === null || typeof value.category === "string") &&
    Number.isFinite(value.quantity) &&
    typeof value.unitCode === "string" &&
    (value.unitCost === null || (typeof value.unitCost === "number" && Number.isFinite(value.unitCost) && value.unitCost >= 0)) &&
    (value.currency === null || value.currency === "MXN" || value.currency === "USD") &&
    (value.costDate === null || typeof value.costDate === "string") &&
    (value.salePrice === null || (typeof value.salePrice === "number" && Number.isFinite(value.salePrice))) &&
    typeof value.variablePrice === "boolean" &&
    typeof value.costInherited === "boolean";
}

function isInventoryCountSession(value: unknown): value is NonNullable<BackOfficeInventoryCountState["current"]> {
  if (!isObjectRecord(value)) return false;
  return Number.isSafeInteger(value.id) &&
    Number(value.id) > 0 &&
    Number.isSafeInteger(value.storeId) &&
    Number(value.storeId) > 0 &&
    (value.status === "open" || value.status === "completed" || value.status === "cancelled") &&
    (value.countType === "partial" || value.countType === "complete") &&
    typeof value.notes === "string" &&
    Number.isSafeInteger(value.startedBy) &&
    typeof value.startedByName === "string" &&
    typeof value.storeName === "string" &&
    typeof value.startedAt === "string" &&
    (value.completedAt === null || typeof value.completedAt === "string") &&
    (value.cancelledAt === null || typeof value.cancelledAt === "string") &&
    Array.isArray(value.lines) &&
    value.lines.every(isInventoryCountLine);
}

function isInventoryCountHistoryEntry(value: unknown): value is BackOfficeInventoryCountState["history"][number] {
  if (!isObjectRecord(value)) return false;
  return Number.isSafeInteger(value.id) &&
    Number(value.id) > 0 &&
    (value.status === "completed" || value.status === "cancelled") &&
    (value.countType === "partial" || value.countType === "complete") &&
    typeof value.notes === "string" &&
    typeof value.startedAt === "string" &&
    (value.completedAt === null || typeof value.completedAt === "string") &&
    (value.cancelledAt === null || typeof value.cancelledAt === "string") &&
    typeof value.startedByName === "string" &&
    Number.isSafeInteger(value.lineCount) &&
    Number(value.lineCount) >= 0 &&
    Number.isSafeInteger(value.adjustedLines) &&
    Number(value.adjustedLines) >= 0 &&
    (value.status === "cancelled" ? value.cancelledAt !== null : value.completedAt !== null);
}

function isEnabledPaymentMethods(value: unknown): value is BackOfficePaymentMethodState["enabled"] {
  if (!isObjectRecord(value)) return false;
  return typeof value.Cash === "boolean" &&
    typeof value.Card === "boolean" &&
    typeof value.Other === "boolean" &&
    (value.Cash || value.Card || value.Other);
}

function isCustomPaymentMethods(value: unknown): value is BackOfficePaymentMethodState["customMethods"] {
  return Array.isArray(value) && value.every((method) =>
    isObjectRecord(method) &&
    Number.isSafeInteger(method.id) && Number(method.id) > 0 &&
    typeof method.name === "string" && method.name.trim().length > 0 &&
    (method.type === "card" || method.type === "cheque" || method.type === "other") &&
    typeof method.active === "boolean" &&
    typeof method.allStores === "boolean" &&
    Array.isArray(method.storeIds) &&
    method.storeIds.every((storeId) => Number.isSafeInteger(storeId) && Number(storeId) > 0)
  );
}

function isValidTaxRate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 0.5;
}

function parseTaxDefinitions(value: unknown): BackOfficeTaxSettingsState["taxes"] | null {
  if (!Array.isArray(value)) return null;
  const taxes: BackOfficeTaxSettingsState["taxes"] = [];
  for (const item of value) {
    if (!isObjectRecord(item) ||
      typeof item.id !== "number" || !Number.isSafeInteger(item.id) || item.id < 1 ||
      typeof item.name !== "string" ||
      !isValidTaxRate(item.rate) ||
      (item.type !== "added" && item.type !== "included") ||
      typeof item.applyByOrderType !== "boolean" ||
      !Array.isArray(item.orderTypes) ||
      item.orderTypes.some((orderType) => typeof orderType !== "string") ||
      typeof item.allStores !== "boolean" ||
      typeof item.active !== "boolean" ||
      typeof item.assignedProductCount !== "number" ||
      !Array.isArray(item.storeIds) ||
      item.storeIds.some((storeId) => typeof storeId !== "number" || !Number.isSafeInteger(storeId) || storeId < 1)) {
      return null;
    }
    taxes.push({
      id:item.id,
      name:item.name,
      rate:item.rate,
      type:item.type,
      applyByOrderType:item.applyByOrderType,
      orderTypes:[...item.orderTypes],
      assignedProductCount:item.assignedProductCount,
      allStores:item.allStores,
      storeIds:[...item.storeIds],
      active:item.active
    });
  }
  return taxes;
}

async function loadTaxSettings() {
  taxSettingsState.value.loading = true;
  taxSettingsState.value.error = "";
  try {
    const response = await fetch("/api/tax-settings", { credentials: "include" });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : `No se pudo cargar la tasa de impuesto (HTTP ${response.status}).`;
      throw new Error(error);
    }
    if (!isObjectRecord(payload) || !isValidTaxRate(payload.rate)) {
      throw new Error("El servidor devolvió una tasa de impuesto no válida.");
    }
    if (payload.showRateInPos !== undefined && typeof payload.showRateInPos !== "boolean") {
      throw new Error("El servidor devolvió una configuración de visualización no válida.");
    }
    const taxes = payload.taxes === undefined ? [] : parseTaxDefinitions(payload.taxes);
    if (taxes === null) throw new Error("El servidor devolvió impuestos no válidos.");
    taxRate.value = payload.rate;
    taxSettingsState.value.rate = payload.rate;
    taxSettingsState.value.showRateInPos = payload.showRateInPos === true;
    taxSettingsState.value.taxes = taxes;
  } catch (error) {
    taxSettingsState.value.error = error instanceof Error ? error.message : "No se pudo cargar la tasa de impuesto.";
  } finally {
    taxSettingsState.value.loading = false;
  }
}

async function saveTaxRate(rate: number) {
  if (taxSettingsState.value.actionLoading) return;
  if (!isValidTaxRate(rate)) {
    taxSettingsState.value.error = "La tasa debe estar entre 0 y 50 por ciento.";
    return;
  }
  taxSettingsState.value.actionLoading = true;
  taxSettingsState.value.error = "";
  try {
    const response = await fetch("/api/tax-settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ rate })
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : `No se pudo guardar la tasa de impuesto (HTTP ${response.status}).`;
      throw new Error(error);
    }
    if (!isObjectRecord(payload) || !isValidTaxRate(payload.rate)) {
      throw new Error("El servidor devolvió una tasa de impuesto no válida.");
    }
    if (payload.showRateInPos !== undefined && typeof payload.showRateInPos !== "boolean") {
      throw new Error("El servidor devolvió una configuración de visualización no válida.");
    }
    const taxes = payload.taxes === undefined ? taxSettingsState.value.taxes : parseTaxDefinitions(payload.taxes);
    if (taxes === null) throw new Error("El servidor devolvió impuestos no válidos.");
    taxRate.value = payload.rate;
    taxSettingsState.value.rate = payload.rate;
    if (payload.showRateInPos !== undefined) taxSettingsState.value.showRateInPos = payload.showRateInPos;
    taxSettingsState.value.taxes = taxes;
    showToast(`La tasa de impuesto se actualizó a ${(payload.rate * 100).toLocaleString("es-MX") }%.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo guardar la tasa de impuesto.";
    taxSettingsState.value.error = message;
    showToast(message);
  } finally {
    taxSettingsState.value.actionLoading = false;
  }
}

async function saveTaxRateVisibility(enabled: boolean) {
  if (taxSettingsState.value.actionLoading) return;
  taxSettingsState.value.actionLoading = true;
  taxSettingsState.value.error = "";
  try {
    const response = await fetch("/api/tax-settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ showRateInPos: enabled })
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : `No se pudo guardar la visualización de la tasa (HTTP ${response.status}).`;
      throw new Error(error);
    }
    if (!isObjectRecord(payload) || !isValidTaxRate(payload.rate) || typeof payload.showRateInPos !== "boolean") {
      throw new Error("El servidor devolvió una configuración de tasa no válida.");
    }
    taxSettingsState.value.rate = payload.rate;
    taxRate.value = payload.rate;
    taxSettingsState.value.showRateInPos = payload.showRateInPos;
    showToast(payload.showRateInPos
      ? "La tasa de impuesto se mostrará en Venta actual."
      : "La tasa de impuesto se ocultará en Venta actual.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo guardar la visualización de la tasa.";
    taxSettingsState.value.error = message;
    showToast(message);
  } finally {
    taxSettingsState.value.actionLoading = false;
  }
}

async function saveTax(tax: {
  id: number | null;
  name: string;
  rate: number;
  type: "added" | "included";
  applyByOrderType: boolean;
  orderTypes: string[];
  allStores: boolean;
  storeIds: number[];
}) {
  if (taxSettingsState.value.actionLoading) return;
  taxSettingsState.value.actionLoading = true;
  taxSettingsState.value.error = "";
  try {
    const response = await fetch(tax.id === null ? "/api/taxes" : `/api/taxes/${tax.id}`, {
      method: tax.id === null ? "POST" : "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        name: tax.name,
        rate: tax.rate,
        type: tax.type,
        applyByOrderType: tax.applyByOrderType,
        orderTypes: tax.orderTypes,
        allStores: tax.allStores,
        storeIds: tax.storeIds
      })
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : "No se pudo guardar el impuesto.";
      throw new Error(error);
    }
    const taxes = parseTaxDefinitions([payload]);
    if (!taxes || taxes.length !== 1) throw new Error("El servidor devolvió un impuesto no válido.");
    taxSettingsState.value.taxes = taxSettingsState.value.taxes
      .filter((item) => item.id !== taxes[0].id)
      .concat(taxes[0])
      .sort((left, right) => left.name.localeCompare(right.name, "es-MX"));
    showToast("Se guardó la definición del impuesto.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo guardar el impuesto.";
    taxSettingsState.value.error = message;
    showToast(message);
  } finally {
    taxSettingsState.value.actionLoading = false;
  }
}

async function loadReceiptSettings(storeId: number) {
  if (!hasApiFeature("receipt-settings")) {
    backOfficeReceiptSettingsState.value = {
      ...backOfficeReceiptSettingsState.value,
      storeId,
      loading:false,
      actionLoading:false,
      error:""
    };
    return;
  }
  if (!Number.isSafeInteger(storeId) || storeId < 1) return;
  const requestSequence = ++receiptSettingsRequestSequence;
  backOfficeReceiptSettingsState.value.loading = true;
  backOfficeReceiptSettingsState.value.error = "";
  try {
    const response = await fetch(`/api/pos-settings/receipt?storeId=${storeId}`, { credentials:"include" });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : "No se pudo cargar la configuración del recibo.";
      throw new Error(error);
    }
    if (!isObjectRecord(payload) ||
      typeof payload.storeId !== "number" ||
      typeof payload.header !== "string" ||
      typeof payload.footer !== "string" ||
      typeof payload.showCustomer !== "boolean" ||
      typeof payload.showNotes !== "boolean" ||
      typeof payload.showQr !== "boolean" ||
      (payload.language !== "es" && payload.language !== "en")) {
      throw new Error("El servidor devolvió una configuración de recibo no válida.");
    }
    if (requestSequence !== receiptSettingsRequestSequence) return;
    const settings: BackOfficeReceiptSettings = {
      storeId: payload.storeId,
      header: payload.header,
      footer: payload.footer,
      showCustomer: payload.showCustomer,
      showNotes: payload.showNotes,
      showQr: payload.showQr,
      language: payload.language,
      updatedAt: typeof payload.updatedAt === "string" ? payload.updatedAt : null,
      loading:false,
      actionLoading:false,
      error:""
    };
    backOfficeReceiptSettingsState.value = settings;
    if (payload.storeId === selectedStoreId.value) {
      receiptSettingsState.value = { ...settings };
    }
  } catch (error) {
    if (requestSequence !== receiptSettingsRequestSequence) return;
    backOfficeReceiptSettingsState.value.error = error instanceof Error ? error.message : "No se pudo cargar la configuración del recibo.";
  } finally {
    if (requestSequence === receiptSettingsRequestSequence) backOfficeReceiptSettingsState.value.loading = false;
  }
}

async function saveReceiptSettings(settings: Omit<BackOfficeReceiptSettings, "loading"|"actionLoading"|"error"|"updatedAt">) {
  if (!hasApiFeature("receipt-settings")) {
    backOfficeReceiptSettingsState.value.error = "El servidor publicado todavía no admite esta configuración.";
    showToast(backOfficeReceiptSettingsState.value.error);
    return;
  }
  if (backOfficeReceiptSettingsState.value.actionLoading) return;
  backOfficeReceiptSettingsState.value.actionLoading = true;
  backOfficeReceiptSettingsState.value.error = "";
  try {
    const response = await fetch("/api/pos-settings/receipt", {
      method:"PUT",
      headers:{ "Content-Type":"application/json" },
      credentials:"include",
      body:JSON.stringify(settings)
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : "No se pudo guardar la configuración del recibo.";
      throw new Error(error);
    }
    await loadReceiptSettings(settings.storeId);
    showToast("Se actualizó la configuración del recibo.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo guardar la configuración del recibo.";
    backOfficeReceiptSettingsState.value.error = message;
    showToast(message);
  } finally {
    backOfficeReceiptSettingsState.value.actionLoading = false;
  }
}

async function archiveTax(taxId: number) {
  if (taxSettingsState.value.actionLoading) return;
  taxSettingsState.value.actionLoading = true;
  taxSettingsState.value.error = "";
  try {
    const response = await fetch(`/api/taxes/${taxId}`, { method: "DELETE", credentials: "include" });
    if (!response.ok) {
      const payload: unknown = await response.json().catch(() => null);
      const error = isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : "No se pudo retirar el impuesto.";
      throw new Error(error);
    }
    taxSettingsState.value.taxes = taxSettingsState.value.taxes.filter((tax) => tax.id !== taxId);
    showToast("Se retiró el impuesto.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo retirar el impuesto.";
    taxSettingsState.value.error = message;
    showToast(message);
  } finally {
    taxSettingsState.value.actionLoading = false;
  }
}

async function loadPaymentMethodSettings() {
  paymentMethodState.value.loading = true;
  paymentMethodState.value.error = "";
  try {
    const response = await fetch("/api/payment-methods", { credentials: "include" });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : `No se pudieron cargar los métodos de pago (HTTP ${response.status}).`;
      throw new Error(error);
    }
    if (!isObjectRecord(payload) || !isEnabledPaymentMethods(payload.enabled) ||
      !isCustomPaymentMethods(payload.customMethods)) {
      throw new Error("El servidor devolvió una configuración de pago no válida.");
    }
    paymentMethodState.value.enabled = payload.enabled;
    paymentMethodState.value.customMethods = payload.customMethods;
    if (!isPaymentMethodEnabled(paymentMethod.value)) {
      const fallbackMethod = paymentMethodOptions.value[0];
      if (fallbackMethod) paymentMethod.value = fallbackMethod.code;
    }
  } catch (error) {
    paymentMethodState.value.error = error instanceof Error
      ? error.message
      : "No se pudieron cargar los métodos de pago.";
  } finally {
    paymentMethodState.value.loading = false;
  }
}

async function savePaymentMethodSettings(enabled: BackOfficePaymentMethodState["enabled"]) {
  if (paymentMethodState.value.actionLoading) return;
  if (!isEnabledPaymentMethods(enabled)) {
    paymentMethodState.value.error = "Mantén al menos un método de pago activo.";
    return;
  }
  paymentMethodState.value.actionLoading = true;
  paymentMethodState.value.error = "";
  try {
    const response = await fetch("/api/payment-methods", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ enabled })
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : `No se pudieron guardar los métodos de pago (HTTP ${response.status}).`;
      throw new Error(error);
    }
    if (!isObjectRecord(payload) || !isEnabledPaymentMethods(payload.enabled)) {
      throw new Error("El servidor devolvió una configuración de pago no válida.");
    }
    paymentMethodState.value.enabled = payload.enabled;
    splitPayments.value = splitPayments.value.filter((payment) => isPaymentMethodEnabled(payment.method));
    if (!isPaymentMethodEnabled(paymentMethod.value)) {
      const fallbackMethod = paymentMethodOptions.value[0];
      if (fallbackMethod) paymentMethod.value = fallbackMethod.code;
    }
    showToast("Se actualizaron los métodos de pago disponibles.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudieron guardar los métodos de pago.";
    paymentMethodState.value.error = message;
    showToast(message);
  } finally {
    paymentMethodState.value.actionLoading = false;
  }
}

async function saveCustomPaymentMethod(method: {
  id: number | null;
  name: string;
  type: "card" | "cheque" | "other";
  active: boolean;
  allStores: boolean;
  storeIds: number[];
}) {
  if (paymentMethodState.value.actionLoading) return;
  paymentMethodState.value.actionLoading = true;
  paymentMethodState.value.error = "";
  try {
    const response = await fetch(
      method.id === null ? "/api/payment-methods/custom" : `/api/payment-methods/custom/${method.id}`,
      {
        method: method.id === null ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(method)
      }
    );
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : `No se pudo guardar el método personalizado (HTTP ${response.status}).`;
      throw new Error(error);
    }
    await loadPaymentMethodSettings();
    if (paymentMethodState.value.error) throw new Error(paymentMethodState.value.error);
    splitPayments.value = splitPayments.value.filter((payment) => isPaymentMethodEnabled(payment.method));
    if (!isPaymentMethodEnabled(paymentMethod.value)) {
      const fallbackMethod = paymentMethodOptions.value[0];
      if (fallbackMethod) paymentMethod.value = fallbackMethod.code;
    }
    showToast("Se guardó el método personalizado.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo guardar el método personalizado.";
    paymentMethodState.value.error = message;
    showToast(message);
  } finally {
    paymentMethodState.value.actionLoading = false;
  }
}

async function loadInventoryCount() {
  if (!hasSaasEntitlement("inventory.basic")) {
    inventoryCountState.value.current = null;
    inventoryCountState.value.detail = null;
    inventoryCountState.value.history = [];
    inventoryCountState.value.loading = false;
    inventoryCountState.value.detailLoading = false;
    inventoryCountState.value.error = "";
    inventoryCountState.value.detailError = "";
    return;
  }
  inventoryCountState.value.loading = true;
  inventoryCountState.value.error = "";
  try {
    const response = await fetch("/api/inventory/counts", { credentials: "include" });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : `No se pudo cargar el recuento físico (HTTP ${response.status}).`;
      throw new Error(error);
    }
    if (!isObjectRecord(payload) ||
      !(payload.current === null ||
        (isInventoryCountSession(payload.current) && payload.current.status === "open")) ||
      !Array.isArray(payload.history) ||
      !payload.history.every(isInventoryCountHistoryEntry)) {
      throw new Error("El servidor devolvió datos de recuento físico no válidos.");
    }
    inventoryCountState.value.current = payload.current;
    inventoryCountState.value.history = payload.history;
  } catch (error) {
    inventoryCountState.value.current = null;
    inventoryCountState.value.history = [];
    inventoryCountState.value.error = error instanceof Error
      ? error.message
      : "No se pudo cargar el recuento físico.";
  } finally {
    inventoryCountState.value.loading = false;
  }
}

async function loadInventoryCountDetail(sessionId: number) {
  const requestId = ++inventoryCountDetailRequestId;
  const storeIdAtRequestStart = selectedStoreId.value;
  inventoryCountState.value.detailLoading = true;
  inventoryCountState.value.detailError = "";
  inventoryCountState.value.detail = null;
  try {
    const response = await fetch(`/api/inventory/counts/${sessionId}`, { credentials: "include" });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : `No se pudo cargar el detalle del recuento (HTTP ${response.status}).`;
      throw new Error(error);
    }
    if (requestId !== inventoryCountDetailRequestId ||
      !authUser.value ||
      selectedStoreId.value !== storeIdAtRequestStart) return;
    if (!isInventoryCountSession(payload) ||
      payload.id !== sessionId ||
      (payload.status !== "completed" && payload.status !== "cancelled")) {
      throw new Error("El servidor devolvió un detalle de recuento no válido.");
    }
    inventoryCountState.value.detail = payload;
  } catch (error) {
    if (requestId !== inventoryCountDetailRequestId ||
      !authUser.value ||
      selectedStoreId.value !== storeIdAtRequestStart) return;
    inventoryCountState.value.detailError = error instanceof Error
      ? error.message
      : "No se pudo cargar el detalle del recuento.";
  } finally {
    if (requestId === inventoryCountDetailRequestId &&
      authUser.value &&
      selectedStoreId.value === storeIdAtRequestStart) {
      inventoryCountState.value.detailLoading = false;
    }
  }
}

async function sendInventoryCountAction(path: string, method: "POST" | "PUT", body?: unknown) {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    credentials: "include",
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = isObjectRecord(payload) && typeof payload.error === "string"
      ? payload.error
      : `No se pudo actualizar el recuento físico (HTTP ${response.status}).`;
    throw new Error(error);
  }
  return payload;
}

async function startInventoryCount(input: {
  countType: BackOfficeInventoryCountType;
  notes: string;
  productIds: number[];
}) {
  if (inventoryCountState.value.actionLoading) return;
  inventoryCountState.value.actionLoading = true;
  inventoryCountState.value.error = "";
  try {
    const payload = await sendInventoryCountAction("/api/inventory/counts", "POST", input);
    if (!isInventoryCountSession(payload) || payload.status !== "open") {
      throw new Error("El servidor devolvió una sesión de recuento no válida.");
    }
    inventoryCountState.value.current = payload;
    await loadInventoryCount();
    if (inventoryCountState.value.error) throw new Error(inventoryCountState.value.error);
    showToast("Se inició el recuento físico.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo iniciar el recuento físico.";
    inventoryCountState.value.error = message;
    showToast(message);
  } finally {
    inventoryCountState.value.actionLoading = false;
  }
}

async function saveInventoryCount(lines: Array<{ id: number; countedQuantity: number }>) {
  const sessionId = inventoryCountState.value.current?.id;
  if (!sessionId || inventoryCountState.value.actionLoading) return;
  inventoryCountState.value.actionLoading = true;
  inventoryCountState.value.error = "";
  try {
    const payload = await sendInventoryCountAction(`/api/inventory/counts/${sessionId}`, "PUT", { lines });
    if (!isInventoryCountSession(payload) || payload.status !== "open" || payload.id !== sessionId) {
      throw new Error("El servidor devolvió una sesión de recuento no válida.");
    }
    inventoryCountState.value.current = payload;
    showToast("Se guardaron las cantidades del recuento.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudieron guardar las cantidades.";
    inventoryCountState.value.error = message;
    showToast(message);
  } finally {
    inventoryCountState.value.actionLoading = false;
  }
}

async function completeInventoryCount() {
  const sessionId = inventoryCountState.value.current?.id;
  if (!sessionId || inventoryCountState.value.actionLoading) return;
  if (!window.confirm("Al finalizar, el inventario de esta sucursal se ajustará a las cantidades guardadas. ¿Continuar?")) return;
  inventoryCountState.value.actionLoading = true;
  inventoryCountState.value.error = "";
  try {
    const payload = await sendInventoryCountAction(`/api/inventory/counts/${sessionId}/complete`, "POST");
    if (!isObjectRecord(payload) ||
      payload.id !== sessionId ||
      payload.status !== "completed" ||
      !Number.isSafeInteger(payload.lineCount) ||
      !Number.isSafeInteger(payload.adjustedLines) ||
      !Array.isArray(payload.varianceByUnit) ||
      !payload.varianceByUnit.every((entry: unknown) =>
        isObjectRecord(entry) && typeof entry.unitCode === "string" && Number.isFinite(entry.quantity)) ||
      !Array.isArray(payload.costVarianceByCurrency) ||
      !payload.costVarianceByCurrency.every((entry: unknown) =>
        isObjectRecord(entry) &&
        (entry.currency === "MXN" || entry.currency === "USD") &&
        Number.isFinite(entry.amount))) {
      throw new Error("El servidor devolvió un resultado de recuento no válido.");
    }
    await loadData();
    showToast(`Recuento finalizado: ${Number(payload.adjustedLines)} líneas ajustadas.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo finalizar el recuento físico.";
    inventoryCountState.value.error = message;
    showToast(message);
  } finally {
    inventoryCountState.value.actionLoading = false;
  }
}

async function cancelInventoryCount() {
  const sessionId = inventoryCountState.value.current?.id;
  if (!sessionId || inventoryCountState.value.actionLoading) return;
  if (!window.confirm("Se descartarán las cantidades guardadas y no se modificarán las existencias. ¿Cancelar este recuento?")) return;
  inventoryCountState.value.actionLoading = true;
  inventoryCountState.value.error = "";
  try {
    const payload = await sendInventoryCountAction(`/api/inventory/counts/${sessionId}/cancel`, "POST");
    if (!isObjectRecord(payload) ||
      payload.id !== sessionId ||
      payload.status !== "cancelled" ||
      typeof payload.cancelledAt !== "string") {
      throw new Error("El servidor devolvió un resultado de cancelación no válido.");
    }
    inventoryCountState.value.current = null;
    await loadInventoryCount();
    if (inventoryCountState.value.error) {
      showToast(`Se canceló el recuento, pero no se pudo actualizar la lista: ${inventoryCountState.value.error}`);
      return;
    }
    showToast("Se canceló el recuento sin modificar las existencias.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo cancelar el recuento.";
    inventoryCountState.value.error = message;
    showToast(message);
  } finally {
    inventoryCountState.value.actionLoading = false;
  }
}

async function loadTimeClock(query: BackOfficeTimeClockQuery = {
  ...timeClockState.value.filters,
  page: timeClockState.value.pagination.page || 1,
  limit: timeClockState.value.pagination.limit || 10
}) {
  const requestId = ++timeClockRequestSequence;
  timeClockState.value.loading = true;
  timeClockState.value.error = "";
  try {
    const params = new URLSearchParams({
      page: String(query.page),
      limit: String(query.limit)
    });
    if (query.from) params.set("from", query.from);
    if (query.until) params.set("until", query.until);
    if (query.storeId !== null) params.set("storeId", String(query.storeId));
    if (query.employeeId !== null) params.set("employeeId", String(query.employeeId));
    const [currentResponse, entriesResponse] = await Promise.all([
      fetch("/api/timeclock/current", { credentials: "include" }),
      fetch(`/api/timeclock/entries?${params}`, { credentials: "include" })
    ]);
    if (requestId !== timeClockRequestSequence) return;
    const currentPayload: unknown = await currentResponse.json().catch(() => null);
    const entriesPayload: unknown = await entriesResponse.json().catch(() => null);
    if (!currentResponse.ok) {
      const error = isObjectRecord(currentPayload) && typeof currentPayload.error === "string"
        ? currentPayload.error
        : `No se pudo cargar el estado de asistencia (HTTP ${currentResponse.status}).`;
      throw new Error(error);
    }
    if (!entriesResponse.ok) {
      const error = isObjectRecord(entriesPayload) && typeof entriesPayload.error === "string"
        ? entriesPayload.error
        : `No se pudieron cargar las tarjetas de asistencia (HTTP ${entriesResponse.status}).`;
      throw new Error(error);
    }
    if (!isObjectRecord(currentPayload) ||
      !(currentPayload.entry === null || isTimeClockCurrent(currentPayload.entry)) ||
      (currentPayload.entry !== null &&
        (!Number.isSafeInteger(currentPayload.durationMinutes) || Number(currentPayload.durationMinutes) < 0))) {
      throw new Error("El servidor devolvió un estado de asistencia no válido.");
    }
    if (!isObjectRecord(entriesPayload) ||
      !Array.isArray(entriesPayload.entries) ||
      !entriesPayload.entries.every(isTimeClockEntry) ||
      (entriesPayload.scope !== "store" && entriesPayload.scope !== "self") ||
      !isTimeClockTotals(entriesPayload.totalsByEmployee) ||
      !isObjectRecord(entriesPayload.pagination) ||
      !Number.isSafeInteger(entriesPayload.pagination.page) ||
      !Number.isSafeInteger(entriesPayload.pagination.limit) ||
      !Number.isSafeInteger(entriesPayload.pagination.total) ||
      !Number.isSafeInteger(entriesPayload.pagination.totalPages) ||
      !isObjectRecord(entriesPayload.filters)) {
      throw new Error("El servidor devolvió tarjetas de asistencia no válidas.");
    }
    const filters = entriesPayload.filters;
    if (
      !(filters.from === null || typeof filters.from === "string") ||
      !(filters.until === null || typeof filters.until === "string") ||
      !(filters.storeId === null || (Number.isSafeInteger(filters.storeId) && Number(filters.storeId) > 0)) ||
      !(filters.employeeId === null || (Number.isSafeInteger(filters.employeeId) && Number(filters.employeeId) > 0))
    ) {
      throw new Error("El servidor devolvió filtros de asistencia no válidos.");
    }
    const current = currentPayload.entry
      ? { ...currentPayload.entry, durationMinutes: Number(currentPayload.durationMinutes) }
      : null;
    timeClockState.value.current = current;
    timeClockState.value.entries = entriesPayload.entries;
    timeClockState.value.totalsByEmployee = entriesPayload.totalsByEmployee;
    timeClockState.value.filters = {
      from: filters.from,
      until: filters.until,
      storeId: filters.storeId,
      employeeId: filters.employeeId
    };
    timeClockState.value.pagination = {
      page: Number(entriesPayload.pagination.page),
      limit: Number(entriesPayload.pagination.limit),
      total: Number(entriesPayload.pagination.total),
      totalPages: Number(entriesPayload.pagination.totalPages)
    };
    timeClockState.value.scope = entriesPayload.scope;
  } catch (error) {
    if (requestId !== timeClockRequestSequence) return;
    timeClockState.value.current = null;
    timeClockState.value.entries = [];
    timeClockState.value.totalsByEmployee = [];
    timeClockState.value.error = error instanceof Error
      ? error.message
      : "No se pudieron cargar los registros de asistencia.";
  } finally {
    if (requestId === timeClockRequestSequence) timeClockState.value.loading = false;
  }
}

async function recordTimeClock(action: "clock-in" | "clock-out") {
  if (timeClockState.value.actionLoading) return;
  timeClockState.value.actionLoading = true;
  timeClockState.value.error = "";
  timeClockState.value.actionError = "";
  try {
    const response = await fetch(`/api/timeclock/${action}`, {
      method: "POST",
      credentials: "include"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `No se pudo registrar la ${action === "clock-in" ? "entrada" : "salida"} (HTTP ${response.status}).`);
    }
    await loadTimeClock();
    if (timeClockState.value.error) throw new Error(timeClockState.value.error);
    showToast(action === "clock-in" ? "Se registró tu entrada." : "Se registró tu salida.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo actualizar tu asistencia.";
    timeClockState.value.error = message;
    showToast(message);
  } finally {
    timeClockState.value.actionLoading = false;
  }
}

async function createTimeClockEntry(input: {
  userId: number;
  storeId: number;
  clockedInAt: string;
  clockedOutAt: string;
}) {
  if (timeClockState.value.actionLoading) return;
  timeClockState.value.actionLoading = true;
  timeClockState.value.actionError = "";
  try {
    const response = await fetch("/api/timeclock/manual", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input)
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : `No se pudo crear la tarjeta de asistencia (HTTP ${response.status}).`;
      throw new Error(error);
    }
    if (!isObjectRecord(payload) || !isObjectRecord(payload.entry) ||
      typeof payload.durationMinutes !== "number" ||
      !isTimeClockEntry({ ...payload.entry, durationMinutes: payload.durationMinutes })) {
      throw new Error("El servidor devolvió una tarjeta de asistencia no válida.");
    }
    const query: BackOfficeTimeClockQuery = {
      ...timeClockState.value.filters,
      page: 1,
      limit: timeClockState.value.pagination.limit || 10
    };
    await loadTimeClock(query);
    if (timeClockState.value.error) {
      showToast(`Se creó la tarjeta, pero no se pudo actualizar la lista: ${timeClockState.value.error}`);
      return;
    }
    showToast("Se creó la tarjeta de asistencia.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo crear la tarjeta de asistencia.";
    timeClockState.value.actionError = message;
    showToast(message);
  } finally {
    timeClockState.value.actionLoading = false;
  }
}

async function loadSaasPlans() {
  saasBillingLoading.value = true;
  saasBillingError.value = "";
  try {
    const response = await fetch("/api/saas/plans", { credentials: "include", cache: "no-store" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error?.message || payload.error || "No se pudieron cargar los planes.");
    if (!Array.isArray(payload.data)) throw new Error("La lista de planes recibida no es válida.");
    saasPlans.value = payload.data.filter((plan: unknown): plan is SaasPlan =>
      isObjectRecord(plan) && typeof plan.id === "string" &&
      typeof plan.nombre === "string" && typeof plan.descripcion === "string" &&
      (typeof plan.precio === "number" || plan.precio === null) &&
      typeof plan.moneda === "string" && typeof plan.intervalo === "string"
    );
    if (!saasPlans.value.some(plan => plan.id === saasPlanSelection.value)) {
      saasPlanSelection.value = saasPlans.value[0]?.id || "";
    }
  } catch (error) {
    saasBillingError.value = error instanceof Error ? error.message : "No se pudieron cargar los planes.";
  } finally {
    saasBillingLoading.value = false;
  }
}

async function startSaasTrial() {
  if (!authUser.value?.organization || authUser.value.organization.role !== "admin" || !saasPlanSelection.value) return;
  saasBillingLoading.value = true;
  saasBillingError.value = "";
  try {
    const response = await fetch("/api/saas/subscription/trial", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ plan_id: saasPlanSelection.value })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error?.message || payload.error || "No se pudo iniciar la prueba.");
    await loadData();
  } catch (error) {
    saasBillingError.value = error instanceof Error ? error.message : "No se pudo iniciar la prueba.";
  } finally {
    saasBillingLoading.value = false;
  }
}

async function startSaasCheckout() {
  if (!authUser.value?.organization || authUser.value.organization.role !== "admin" || !saasPlanSelection.value) return;
  saasBillingLoading.value = true;
  saasBillingError.value = "";
  try {
    const response = await fetch("/api/saas/subscription/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ plan_id: saasPlanSelection.value })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error?.message || payload.error || "No se pudo iniciar el pago.");
    if (typeof payload.data?.checkout_url !== "string") throw new Error("Stripe no devolvió un enlace de pago válido.");
    window.location.assign(payload.data.checkout_url);
  } catch (error) {
    saasBillingError.value = error instanceof Error ? error.message : "No se pudo iniciar el pago.";
  } finally {
    saasBillingLoading.value = false;
  }
}

async function loadData() {
  beginGlobalLoading();
  const userAtRequestStart = authUser.value;
  const currencyAtRequestStart = systemCurrency.value;
  try {
    const meResponse = await fetch("/api/auth/me", { credentials: "include" });
    if (!meResponse.ok) {
      if (authUser.value !== userAtRequestStart) return;
      clearLoyaltyHistory();
      authUser.value = null;
      workspaceAccess.value = { posAccess: false, backOfficeAccess: false };
      storeNotifications.value = [];
      notificationUnreadCount.value = 0;
      notificationsOpen.value = false;
      categoryColors.value = [];
      categoryColorsError.value = "";
      inventoryReceipts.value = [];
      inventoryMovements.value = [];
      inventoryAdjustments.value = [];
      discounts.value = [];
      discountsError.value = "";
      resetCartDiscount();
      inventoryReceiptsError.value = "";
      inventoryMovementsError.value = "";
      inventoryAdjustmentsError.value = "";
      inventoryCountState.value = {
        current: null,
        detail: null,
        detailLoading: false,
        detailError: "",
        history: [],
        loading: false,
        actionLoading: false,
        error: ""
      };
      paymentMethodState.value = {
        enabled: { Cash: true, Card: true, Other: true },
        customMethods: [],
        loading: false,
        actionLoading: false,
        error: ""
      };
      taxRate.value = 0.08;
      taxSettingsState.value = { rate: 0.08, showRateInPos: false, taxes: [], loading: false, actionLoading: false, error: "" };
      timeClockState.value = {
        current: null,
        entries: [],
        totalsByEmployee: [],
        filters: { from: null, until: null, storeId: null, employeeId: null },
        pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
        loading: false,
        actionLoading: false,
        actionError: "",
        error: "",
        scope: "self"
      };
      notificationScopeKey = "";
      notificationHydratedScopeKey = "";
      notificationRequestSequence += 1;
      selectedStoreId.value = null;
      productCatalogScope.value = "";
      selectedOfficeStoreIds.value = [];
      selectedForecastStoreIds.value = [];
      forecastInsightSequence += 1;
      forecastData.value = null;
      forecastError.value = "";
      forecastLoading.value = false;
      forecastAiLoading.value = false;
      forecastAiError.value = "";
      forecastAiMessage.value = "";
      forecastAiSources.value = [];
      forecastAiReportId.value = null;
      forecastAiExportRecord.value = null;
      inventoryRiskAlertOpen.value = false;
      inventoryRiskAlertItems.value = [];
      inventoryRiskAlertTotal.value = 0;
      inventoryRiskAlertSignature.value = "";
      dismissedInventoryRiskSignature = "";
      resetOfficeLibraryMemory();
      return;
    }
    let user = await meResponse.json() as SessionUser;
    if (authUser.value !== userAtRequestStart) return;
    let checkoutReturnNotice = "";
    const checkoutReturnUrl = new URL(window.location.href);
    const checkoutSessionId = checkoutReturnUrl.searchParams.get("session_id");
    if (checkoutReturnUrl.searchParams.get("subscription") === "success" && checkoutSessionId) {
      try {
        const confirmationResponse = await fetch("/api/saas/subscription/checkout/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ session_id: checkoutSessionId })
        });
        const confirmationPayload = await confirmationResponse.json().catch(() => ({}));
        if (confirmationResponse.status === 202) {
          checkoutReturnNotice = confirmationPayload.error?.message ||
            "Stripe está confirmando el pago. Actualiza esta página en un momento.";
        } else if (!confirmationResponse.ok) {
          throw new Error(confirmationPayload.error?.message || "No se pudo confirmar la activación del plan.");
        } else if (confirmationPayload.data?.access_allowed === true) {
          const refreshedMeResponse = await fetch("/api/auth/me", { credentials: "include", cache: "no-store" });
          if (!refreshedMeResponse.ok) throw new Error("El pago se confirmó, pero no se pudo actualizar la sesión.");
          user = await refreshedMeResponse.json() as SessionUser;
          checkoutReturnNotice = "Pago confirmado y plan activado.";
          checkoutReturnUrl.searchParams.delete("subscription");
          checkoutReturnUrl.searchParams.delete("session_id");
          window.history.replaceState(
            window.history.state,
            "",
            `${checkoutReturnUrl.pathname}${checkoutReturnUrl.search}${checkoutReturnUrl.hash}`
          );
        } else {
          checkoutReturnNotice = "Stripe está confirmando la activación. Actualiza esta página en un momento.";
        }
      } catch (error) {
        checkoutReturnNotice = error instanceof Error
          ? error.message
          : "No se pudo confirmar la activación del plan.";
      }
    }
    if (authUser.value !== userAtRequestStart) return;
    authUser.value = user;
    if (user.isSuperadmin === true) activeView.value = "superadmin";
    selectedStoreId.value = user.storeId;
    stores.value = user.stores;
    if (subscriptionRequired.value) {
      activeView.value = "subscription";
      await loadSaasPlans();
      if (checkoutReturnNotice) saasBillingError.value = checkoutReturnNotice;
      return;
    }
    if (checkoutReturnNotice) showToast(checkoutReturnNotice);
    if (activeView.value === "subscription") activeView.value = user.isSuperadmin ? "superadmin" : "pos";
    workspaceAccess.value = { posAccess: false, backOfficeAccess: false };
    const actionPermissionsResponse = await fetch("/api/action-permissions/me", { credentials: "include" });
    if (!actionPermissionsResponse.ok) {
      const errorPayload = await actionPermissionsResponse.json().catch(() => ({}));
      if (user.role === "admin") {
        currentActionPermissions.value = [];
        applyWorkspaceAccess({ posAccess: true, backOfficeAccess: true });
      }
      showToast(errorPayload.error || `No se pudieron cargar los permisos (HTTP ${actionPermissionsResponse.status}).`);
    } else {
      const actionPermissionPayload: unknown = await actionPermissionsResponse.json();
      if (!isCurrentActionAccess(actionPermissionPayload)) {
        currentActionPermissions.value = [];
        applyWorkspaceAccess(user.role === "admin"
          ? { posAccess: true, backOfficeAccess: true }
          : { posAccess: false, backOfficeAccess: false });
        showToast("El servidor devolvió una configuración de permisos no válida.");
      } else {
        currentActionPermissions.value = actionPermissionPayload.permissions;
        applyWorkspaceAccess(normalizedWorkspaceAccess(actionPermissionPayload));
      }
    }
    if (user.role === "admin") {
      const roleSettingsResponse = await fetch("/api/action-permissions", { credentials: "include" });
      if (!roleSettingsResponse.ok) {
        const errorPayload = await roleSettingsResponse.json().catch(() => ({}));
        roleActionSettingsError.value = errorPayload.error || `No se pudieron cargar los permisos por rol (HTTP ${roleSettingsResponse.status}).`;
      } else {
        const roleSettingsPayload: unknown = await roleSettingsResponse.json();
        if (!isRoleActionSettings(roleSettingsPayload)) {
          roleActionSettingsError.value = "El servidor devolvió una configuración de roles no válida.";
        } else {
          roleActionSettings.value = roleSettingsPayload;
          roleActionSettingsError.value = "";
        }
      }
    }
    paymentMethodState.value.loading = true;
    paymentMethodState.value.error = "";
    taxSettingsState.value.loading = true;
    taxSettingsState.value.error = "";
    customerDatabaseError.value = "";
    void loadStoreNotifications();
    reconcileOfficeStoreSelection(user.stores, user.storeId);
    reconcileForecastStoreSelection(user.stores);
    if (officeLibraryUserId.value !== user.id) loadOfficeLibrary(user.id);
    reportStoreId.value = officeStoreCode(user.storeId);
    const systemSettingsLoad = loadSystemSettings().catch((error) => {
      systemCurrencyError.value = error instanceof Error ? error.message : "No se pudo cargar la configuración del sistema.";
    });
    try {
      const healthResponse = await fetch("/api/health", { credentials:"include", cache:"no-store" });
      const healthPayload: unknown = await healthResponse.json().catch(() => null);
      apiFeatures.value = healthResponse.ok && isObjectRecord(healthPayload) && Array.isArray(healthPayload.features)
        ? healthPayload.features.filter((feature): feature is string => typeof feature === "string")
        : [];
    } catch {
      apiFeatures.value = [];
    }
    const [productResponse, categoryResponse, salesResponse, customerResponse, storeResponse, reportResponse, shiftResponse, supplierResponse, purchaseOrderResponse, transferResponse, modifierResponse, modifierManageResponse, loyaltyConfigResponse, inventoryMovementResponse, inventoryAdjustmentResponse, discountResponse, inventoryValuationResponse, orderTypesResponse, kitchenPrintersResponse, recipesResponse, openTicketsResponse, inventoryReceiptsResponse, categoryColorsResponse] = await Promise.all([
      fetch("/api/products", { credentials: "include" }),
      fetch("/api/categories", { credentials: "include" }),
      fetch("/api/sales", { credentials: "include" }),
      fetch("/api/customers", { credentials: "include" }).catch((error) => {
        customers.value = [];
        customerDatabaseError.value = error instanceof Error
          ? error.message
          : "No se pudo cargar la base de clientes.";
        return null;
      }),
      fetch("/api/stores", { credentials: "include" }),
      fetch("/api/reports/summary", { credentials: "include" }),
      fetch("/api/shifts/current", { credentials: "include" }),
      fetch("/api/suppliers", { credentials: "include" }),
      fetch("/api/purchase-orders", { credentials: "include" }),
      fetch("/api/stock-transfers", { credentials: "include" }),
      fetch("/api/modifiers", { credentials: "include" }),
      fetch("/api/modifiers/manage", { credentials: "include" }).catch(() => null),
      fetch("/api/loyalty/config", { credentials: "include" }).catch((error) => {
        loyaltyConfigError.value = error instanceof Error ? error.message : "No se pudo cargar la configuración de lealtad.";
        return null;
      }),
      fetch("/api/inventory/movements", { credentials: "include" }).catch((error) => {
        inventoryMovements.value = [];
        inventoryMovementsError.value = error instanceof Error
          ? error.message
          : "No se pudo cargar el historial de inventario.";
        return null;
      }),
      (hasApiFeature("inventory-adjustments") && hasSaasEntitlement("inventory.advanced")
        ? fetch("/api/inventory/adjustments", { credentials: "include" })
        : Promise.resolve(null)).catch((error) => {
        inventoryAdjustments.value = [];
        inventoryAdjustmentsError.value = error instanceof Error
          ? error.message
          : "No se pudieron cargar los ajustes de stock.";
        return null;
      }),
      fetch("/api/discounts", { credentials: "include" }).catch((error) => {
        discounts.value = [];
        discountsError.value = error instanceof Error
          ? error.message
          : "No se pudieron cargar los descuentos.";
        return null;
      }),
      (hasSaasEntitlement("inventory.advanced")
        ? fetch("/api/inventory/valuation", { credentials: "include" })
        : Promise.resolve(null)).catch((error) => {
        inventoryValuation.value = [];
        inventoryValuationError.value = error instanceof Error
          ? error.message
          : "No se pudo cargar la valoración de inventario.";
        return null;
      }),
      fetch("/api/pos-settings/order-types", { credentials: "include" }),
      fetch("/api/pos-settings/kitchen-printers", { credentials: "include" }),
      (hasSaasEntitlement("inventory.advanced")
        ? fetch("/api/recipes", { credentials: "include" })
        : Promise.resolve(null)),
      (hasSaasEntitlement("pos.access")
        ? fetch("/api/open-tickets", { credentials: "include" })
        : Promise.resolve(null)).catch((error) => {
        openTickets.value = [];
        openTicketError.value = error instanceof Error
          ? error.message
          : "No se pudieron cargar los tickets abiertos.";
        return null;
      }),
      (hasSaasEntitlement("inventory.basic")
        ? fetch("/api/inventory/receipts", { credentials: "include" })
        : Promise.resolve(null)).catch((error) => {
        inventoryReceipts.value = [];
        inventoryReceiptsError.value = error instanceof Error
          ? error.message
          : "No se pudo cargar el historial de entradas.";
        return null;
      }),
      fetch("/api/categories/colors", { credentials: "include" }).catch((error) => {
        categoryColors.value = [];
        categoryColorsError.value = error instanceof Error
          ? error.message
          : "No se pudieron cargar los colores de categorías.";
        return null;
      })
    ]);
    if (productResponse.ok) {
      products.value = await productResponse.json();
      if (authUser.value && selectedStoreId.value !== null) {
        productCatalogScope.value = offlineSalesScope(authUser.value.id, selectedStoreId.value);
      }
    }
    if (categoryResponse.ok) categories.value = await categoryResponse.json();
    if (categoryColorsResponse?.ok) {
      const payload: unknown = await categoryColorsResponse.json().catch(() => null);
      if (Array.isArray(payload) && payload.every((entry) =>
        entry && typeof entry === "object" && typeof entry.name === "string" &&
        typeof entry.color === "string" && /^#[0-9a-f]{6}$/i.test(entry.color)
      )) {
        categoryColors.value = payload;
        categoryColorsError.value = "";
      } else {
        categoryColors.value = [];
        categoryColorsError.value = "El servidor devolvió colores de categorías no válidos.";
      }
    } else if (categoryColorsResponse) {
      const payload = await categoryColorsResponse.json().catch(() => ({}));
      categoryColors.value = [];
      categoryColorsError.value = typeof payload.error === "string"
        ? payload.error
        : `No se pudieron cargar los colores de categorías (HTTP ${categoryColorsResponse.status}).`;
    }
    if (salesResponse.ok) sales.value = await salesResponse.json();
    if (customerResponse?.ok) {
      const customerPayload: unknown = await customerResponse.json().catch(() => null);
      try {
        if (!Array.isArray(customerPayload)) throw new Error("El servidor devolvió una lista de clientes no válida.");
        customers.value = customerPayload.map((entry, index) => {
          if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
            throw new Error(`El registro ${index + 1} de clientes no es válido.`);
          }
          const row = entry as Record<string, unknown>;
          const text = (key: string) => {
            const value = row[key];
            if (value === undefined) return "";
            if (typeof value !== "string") {
              throw new Error(`El campo ${key} del registro ${index + 1} no es válido.`);
            }
            return value;
          };
          if (!Number.isSafeInteger(row.id) || typeof row.name !== "string" || !Number.isFinite(row.points)) {
            throw new Error(`El registro ${index + 1} de clientes no contiene datos válidos.`);
          }
          return {
            id: row.id as number,
            name: row.name,
            phone: text("phone"),
            email: text("email"),
            customerCode: text("customerCode"),
            address: text("address"),
            city: text("city"),
            state: text("state"),
            postalCode: text("postalCode"),
            country: text("country"),
            note: text("note"),
            points: row.points
          };
        });
        customerDatabaseError.value = "";
      } catch (error) {
        customers.value = [];
        customerDatabaseError.value = error instanceof Error
          ? error.message
          : "El servidor devolvió datos de clientes no válidos.";
      }
    } else {
      customers.value = [];
      if (customerResponse) {
        const customerErrorPayload = await customerResponse.json().catch(() => ({}));
        customerDatabaseError.value = typeof customerErrorPayload.error === "string"
          ? customerErrorPayload.error
          : `No se pudo cargar la base de clientes (HTTP ${customerResponse.status}).`;
      } else if (!customerDatabaseError.value) {
        customerDatabaseError.value = "No se pudo cargar la base de clientes.";
      }
    }
    if (storeResponse.ok) {
      stores.value = await storeResponse.json();
      reconcileForecastStoreSelection(stores.value);
    }
    if (reportResponse.ok) report.value = await reportResponse.json();
    if (discountResponse?.ok) {
      const discountData: unknown = await discountResponse.json();
      if (Array.isArray(discountData) && discountData.every(isDiscountRule)) {
        discounts.value = discountData;
        discountsError.value = "";
      } else {
        discounts.value = [];
        discountsError.value = "El servidor devolvió una lista de descuentos no válida.";
      }
    } else if (discountResponse) {
      const errorData = await discountResponse.json().catch(() => ({}));
      discounts.value = [];
      discountsError.value = errorData.error || `No se pudieron cargar los descuentos (HTTP ${discountResponse.status}).`;
    }
    if (shiftResponse.ok) {
      currentShift.value = await shiftResponse.json();
      if (user.posMode && !currentShift.value.shift) activeView.value = "shifts";
    }
    if (orderTypesResponse.ok) {
      const orderTypeData: unknown = await orderTypesResponse.json();
      if (typeof orderTypeData === "object" && orderTypeData !== null &&
        "orderTypes" in orderTypeData && Array.isArray(orderTypeData.orderTypes) &&
        orderTypeData.orderTypes.length > 0 && orderTypeData.orderTypes.every((entry) => typeof entry === "string")) {
        orderTypes.value = orderTypeData.orderTypes;
        if (!orderTypes.value.includes(selectedOrderType.value)) selectedOrderType.value = orderTypes.value[0];
      } else {
        orderTypeSettingsError.value = "El servidor devolvió tipos de pedido no válidos.";
      }
    } else {
      orderTypeSettingsError.value = `No se pudieron cargar los tipos de pedido (HTTP ${orderTypesResponse.status}).`;
    }
    if (kitchenPrintersResponse.ok) kitchenPrinters.value = await kitchenPrintersResponse.json();
    else kitchenPrintersError.value = `No se pudieron cargar las impresoras de cocina (HTTP ${kitchenPrintersResponse.status}).`;
    if (recipesResponse?.ok) recipes.value = await recipesResponse.json();
    else if (!recipesResponse) recipes.value = [];
    await fetchProductionPage(productionQuery.value);
    if (openTicketsResponse?.ok) {
      openTickets.value = await openTicketsResponse.json();
      openTicketError.value = "";
    } else if (openTicketsResponse) {
      const errorPayload = await openTicketsResponse.json().catch(() => ({}));
      openTickets.value = [];
      openTicketError.value = errorPayload.error || `No se pudieron cargar los tickets (HTTP ${openTicketsResponse.status}).`;
    } else {
      openTickets.value = [];
      openTicketError.value = "";
    }
    if (inventoryReceiptsResponse?.ok) {
      inventoryReceipts.value = await inventoryReceiptsResponse.json();
      inventoryReceiptsError.value = "";
    } else if (inventoryReceiptsResponse) {
      const errorPayload = await inventoryReceiptsResponse.json().catch(() => ({}));
      inventoryReceipts.value = [];
      inventoryReceiptsError.value = errorPayload.error || `No se pudo cargar el historial de entradas (HTTP ${inventoryReceiptsResponse.status}).`;
    } else {
      inventoryReceipts.value = [];
      inventoryReceiptsError.value = "";
    }
    if (inventoryValuationResponse?.ok) {
      const valuationData: unknown = await inventoryValuationResponse.json();
      if (
        Array.isArray(valuationData) &&
        valuationData.every(isInventoryValuationItem)
      ) {
        inventoryValuation.value = valuationData;
        inventoryValuationError.value = "";
      } else {
        inventoryValuation.value = [];
        inventoryValuationError.value = "El servidor devolvió datos de valoración no válidos.";
      }
    } else if (inventoryValuationResponse) {
      inventoryValuation.value = [];
      inventoryValuationError.value = `No se pudo cargar la valoración de inventario (HTTP ${inventoryValuationResponse.status}).`;
    } else {
      inventoryValuation.value = [];
      inventoryValuationError.value = "";
    }
    if (supplierResponse.ok) suppliers.value = await supplierResponse.json();
    if (purchaseOrderResponse.ok) purchaseOrders.value = await purchaseOrderResponse.json();
    if (transferResponse.ok) stockTransfers.value = await transferResponse.json();
    if (inventoryMovementResponse?.ok) {
      const movementData = await inventoryMovementResponse.json();
      if (Array.isArray(movementData)) {
        inventoryMovements.value = movementData;
        inventoryMovementsError.value = "";
      } else {
        inventoryMovements.value = [];
        inventoryMovementsError.value = "El servidor devolvió un historial de inventario no válido.";
      }
    } else if (inventoryMovementResponse) {
      inventoryMovements.value = [];
      inventoryMovementsError.value = `No se pudo cargar el historial de inventario (HTTP ${inventoryMovementResponse.status}).`;
    }
    if (inventoryAdjustmentResponse?.ok) {
      const adjustmentData: unknown = await inventoryAdjustmentResponse.json();
      if (Array.isArray(adjustmentData)) {
        inventoryAdjustments.value = adjustmentData as InventoryAdjustment[];
        inventoryAdjustmentsError.value = "";
      } else {
        inventoryAdjustments.value = [];
        inventoryAdjustmentsError.value = "El servidor devolvió datos de ajustes no válidos.";
      }
    } else if (inventoryAdjustmentResponse) {
      inventoryAdjustments.value = [];
      inventoryAdjustmentsError.value = inventoryAdjustmentResponse.status === 404
        ? "El servidor publicado todavía no incluye la ruta de ajustes de stock."
        : `No se pudieron cargar los ajustes de stock (HTTP ${inventoryAdjustmentResponse.status}).`;
    } else {
      inventoryAdjustments.value = [];
      inventoryAdjustmentsError.value = "";
    }
    if (modifierResponse.ok) modifierGroups.value = await modifierResponse.json();
    if (modifierManageResponse?.ok) {
      const modifierData: unknown = await modifierManageResponse.json();
      try {
        modifierManagerGroups.value = parseManagedModifierGroups(modifierData);
      } catch (error) {
        modifierManagerGroups.value = [];
        showToast(error instanceof Error ? error.message : "No se pudieron cargar los grupos de modificadores.");
      }
    }
    if (loyaltyConfigResponse?.ok) {
      const config = parseLoyaltyConfig(await loyaltyConfigResponse.json().catch(() => null));
      if (config) {
        loyaltyConfig.value = config;
        loyaltyConfigError.value = "";
      } else {
        loyaltyConfigError.value = "El servidor devolvió una configuración de lealtad no válida.";
      }
    } else if (loyaltyConfigResponse) {
      loyaltyConfigError.value = `No se pudo cargar la configuración de lealtad (HTTP ${loyaltyConfigResponse.status}).`;
    }
    if (canPerformAction("manage_employees") || authUser.value?.role === "admin") {
      const [usersResponse, backupsResponse] = await Promise.all([
        fetch("/api/users", { credentials: "include" }),
        authUser.value?.role === "admin"
          ? fetch("/api/backups", { credentials: "include" })
          : Promise.resolve(null)
      ]);
      if (usersResponse.ok) users.value = await usersResponse.json();
      if (backupsResponse?.ok) {
        const backupData = await backupsResponse.json();
        backupSettings.value = backupData.settings;
        backupRuns.value = Array.isArray(backupData.runs) ? backupData.runs : [];
        backupError.value = "";
      } else if (authUser.value?.role === "admin" && backupsResponse) {
        backupError.value = `No se pudo cargar la administración de respaldos (HTTP ${backupsResponse.status}).`;
      }
    } else {
      backupRuns.value = [];
    }
    await Promise.all([
      systemSettingsLoad,
      loadOfficeData(),
      loadTimeClock(),
      loadInventoryCount(),
      loadPaymentMethodSettings(),
      loadTaxSettings(),
      loadOpenTicketsFeature(),
      authUser.value?.role === "admin" ? loadPosSessions() : Promise.resolve(),
      selectedStoreId.value === null ? Promise.resolve() : loadReceiptSettings(selectedStoreId.value)
    ]);
    if (currencyAtRequestStart !== systemCurrency.value && cart.value.length) {
      cart.value = [];
      checkoutOpen.value = false;
      cashReceived.value = null;
      splitPayments.value = [];
      showToast("La moneda del sistema cambió; el carrito se vació para evitar cobrar importes anteriores.");
    }
    await refreshOfflineSales();
    if (networkOnline.value) void syncPendingOfflineSales();
  } catch {
    showToast(authUser.value
      ? "Sin conexión: puedes registrar ventas en efectivo con los datos ya cargados."
      : "No se pudo conectar con el POS. Inicia sesión cuando vuelva la conexión.");
  } finally {
    finishGlobalLoading();
  }
}

async function refreshWorkspaceAccess() {
  const userId = authUser.value?.id;
  if (userId === undefined || subscriptionRequired.value || refreshingWorkspaceAccess) return;
  refreshingWorkspaceAccess = true;
  try {
    const response = await fetch("/api/action-permissions/me", { credentials: "include" });
    if (authUser.value?.id !== userId) return;
    if (response.status === 401) {
      await loadData();
      return;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload: unknown = await response.json();
    if (!isCurrentActionAccess(payload)) throw new Error("respuesta no válida");
    currentActionPermissions.value = payload.permissions;
    applyWorkspaceAccess(normalizedWorkspaceAccess(payload));
  } catch (error) {
    if (authUser.value?.id !== userId) return;
    showToast(`No se pudieron verificar los permisos: ${error instanceof Error ? error.message : "error desconocido"}.`);
  } finally {
    refreshingWorkspaceAccess = false;
  }
}

async function saveRoleActionPermissions(
  role: "manager" | "cashier",
  permissions: string[],
  workspaceAccess: { posAccess: boolean; backOfficeAccess: boolean }
) {
  roleActionSettingsSaving.value = true;
  roleActionSettingsError.value = "";
  try {
    const response = await fetch(`/api/action-permissions/${role}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ permissions, ...workspaceAccess })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `No se pudieron guardar los permisos (HTTP ${response.status}).`);
    if (!isObjectRecord(result) || !Array.isArray(result.permissions) ||
      !result.permissions.every((permission) => typeof permission === "string") ||
      !isObjectRecord(result.workspaceAccess) ||
      typeof result.workspaceAccess.posAccess !== "boolean" ||
      typeof result.workspaceAccess.backOfficeAccess !== "boolean") {
      throw new Error("El servidor devolvió permisos de rol no válidos.");
    }
    roleActionSettings.value.roles[role] = result.permissions;
    roleActionSettings.value.workspaceAccess[role] = {
      posAccess: result.workspaceAccess.posAccess,
      backOfficeAccess: result.workspaceAccess.backOfficeAccess
    };
    showToast(`Permisos y accesos del rol ${roleLabel(role)} guardados.`);
  } catch (error) {
    roleActionSettingsError.value = error instanceof Error ? error.message : "No se pudieron guardar los permisos.";
  } finally {
    roleActionSettingsSaving.value = false;
  }
}

async function saveCustomAccessRole(role: Omit<BackOfficeAccessRole, "employeeCount"> & { id: string | null }) {
  roleActionSettingsSaving.value = true;
  roleActionSettingsError.value = "";
  try {
    const response = await fetch(role.id ? `/api/access-roles/${encodeURIComponent(role.id)}` : "/api/access-roles", {
      method: role.id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(role)
    });
    const result: unknown = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = isObjectRecord(result) && typeof result.error === "string"
        ? result.error
        : "No se pudo guardar el rol personalizado.";
      throw new Error(message);
    }
    if (!isAccessRole(result)) throw new Error("El servidor devolvió un rol de acceso no válido.");
    const customRoles = roleActionSettings.value.customRoles.filter((candidate) => candidate.id !== result.id);
    roleActionSettings.value.customRoles = [...customRoles, result]
      .sort((left, right) => left.name.localeCompare(right.name, "es-MX"));
    showToast(`Rol "${result.name}" guardado.`);
  } catch (error) {
    roleActionSettingsError.value = error instanceof Error ? error.message : "No se pudo guardar el rol personalizado.";
  } finally {
    roleActionSettingsSaving.value = false;
  }
}

async function deleteCustomAccessRole(roleId: string) {
  if (!window.confirm("¿Retirar este rol personalizado? Los roles asignados a empleados no se pueden retirar.")) return;
  roleActionSettingsSaving.value = true;
  roleActionSettingsError.value = "";
  try {
    const response = await fetch(`/api/access-roles/${encodeURIComponent(roleId)}`, {
      method: "DELETE",
      credentials: "include"
    });
    const result: unknown = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = isObjectRecord(result) && typeof result.error === "string"
        ? result.error
        : "No se pudo retirar el rol personalizado.";
      throw new Error(message);
    }
    roleActionSettings.value.customRoles = roleActionSettings.value.customRoles
      .filter((role) => role.id !== roleId);
    showToast("Rol personalizado retirado.");
  } catch (error) {
    roleActionSettingsError.value = error instanceof Error ? error.message : "No se pudo retirar el rol personalizado.";
  } finally {
    roleActionSettingsSaving.value = false;
  }
}

async function saveOrderTypeSettings(nextOrderTypes: string[]) {
  orderTypeSettingsSaving.value = true;
  orderTypeSettingsError.value = "";
  try {
    const response = await fetch("/api/pos-settings/order-types", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ orderTypes: nextOrderTypes })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `No se pudieron guardar los tipos (HTTP ${response.status}).`);
    orderTypes.value = result.orderTypes;
    if (!orderTypes.value.includes(selectedOrderType.value)) selectedOrderType.value = orderTypes.value[0];
    showToast("Tipos de pedido actualizados.");
  } catch (error) {
    orderTypeSettingsError.value = error instanceof Error ? error.message : "No se pudieron guardar los tipos de pedido.";
  } finally {
    orderTypeSettingsSaving.value = false;
  }
}

async function saveKitchenPrinterSettings(printers: KitchenPrinter[]) {
  kitchenPrintersSaving.value = true;
  kitchenPrintersError.value = "";
  try {
    const response = await fetch("/api/pos-settings/kitchen-printers", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        printers: printers.map(({ name, categoryName }) => ({ name, categoryName }))
      })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `No se pudieron guardar las impresoras (HTTP ${response.status}).`);
    const readResponse = await fetch("/api/pos-settings/kitchen-printers", { credentials: "include" });
    if (!readResponse.ok) throw new Error(`Se guardó la configuración, pero no se pudo volver a cargar (HTTP ${readResponse.status}).`);
    kitchenPrinters.value = await readResponse.json();
    showToast("Destinos de impresión de cocina guardados.");
  } catch (error) {
    kitchenPrintersError.value = error instanceof Error ? error.message : "No se pudieron guardar las impresoras de cocina.";
  } finally {
    kitchenPrintersSaving.value = false;
  }
}

function isProductionOrder(value: unknown): value is ProductionOrder {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return Number.isSafeInteger(record.id) &&
    Number.isSafeInteger(record.transactionId) &&
    Number.isSafeInteger(record.recipeId) &&
    Number.isSafeInteger(record.productId) &&
    typeof record.productName === "string" &&
    Number.isFinite(record.quantity) &&
    typeof record.notes === "string" &&
    typeof record.createdAt === "string" &&
    Number.isSafeInteger(record.storeId) &&
    typeof record.storeName === "string" &&
    Number.isSafeInteger(record.itemCount) &&
    (record.operationType === "production" || record.operationType === "disassembly") &&
    (record.status === "completed" || record.status === "reversed") &&
    (record.reversedAt === null || typeof record.reversedAt === "string");
}

async function fetchProductionPage(query: typeof productionQuery.value) {
  if (!hasSaasEntitlement("inventory.advanced")) {
    productionPageRequestId++;
    productionOrders.value = [];
    productionPagination.value = {
      ...productionPagination.value,
      loading: false,
      error: "El plan actual no incluye inventario avanzado."
    };
    return;
  }
  const requestId = ++productionPageRequestId;
  productionPagination.value.loading = true;
  productionPagination.value.error = "";
  const params = new URLSearchParams({
    storeId: String(query.storeId),
    page: String(query.page),
    limit: String(query.limit),
    status: query.status,
    operationType: query.operationType,
    search: query.search
  });
  try {
    const response = await fetch(`/api/productions?${params}`, { credentials: "include" });
    const payload: unknown = await response.json();
    if (requestId !== productionPageRequestId) return;
    if (!response.ok) {
      const message = typeof payload === "object" && payload !== null && "error" in payload &&
        typeof payload.error === "string"
        ? payload.error
        : `No se pudieron cargar las producciones (HTTP ${response.status}).`;
      throw new Error(message);
    }
    if (!payload || typeof payload !== "object" || !("items" in payload) ||
      !Array.isArray(payload.items) || !payload.items.every(isProductionOrder) ||
      !("total" in payload) || !Number.isSafeInteger(payload.total) ||
      !("page" in payload) || !Number.isSafeInteger(payload.page) ||
      !("limit" in payload) || !Number.isSafeInteger(payload.limit) ||
      !("totalPages" in payload) || !Number.isSafeInteger(payload.totalPages)) {
      throw new Error("El servidor devolvió un historial de producciones no válido.");
    }
    productionOrders.value = payload.items;
    productionPagination.value = {
      total: payload.total,
      page: payload.page,
      limit: payload.limit,
      totalPages: payload.totalPages,
      loading: false,
      error: ""
    };
  } catch (error) {
    if (requestId !== productionPageRequestId) return;
    productionOrders.value = [];
    productionPagination.value.error = error instanceof Error
      ? error.message
      : "No se pudieron cargar las producciones.";
  } finally {
    if (requestId === productionPageRequestId) productionPagination.value.loading = false;
  }
}

async function loadProductions(query: typeof productionQuery.value) {
  productionQuery.value = { ...query };
  await fetchProductionPage(productionQuery.value);
}

async function viewProduction(productionId: number) {
  const requestId = ++productionDetailRequestId;
  productionDetailLoading.value = true;
  productionDetailError.value = "";
  productionDetail.value = null;
  try {
    const response = await fetch(`/api/productions/${productionId}`, { credentials: "include" });
    const payload: unknown = await response.json();
    if (requestId !== productionDetailRequestId) return;
    if (!response.ok) {
      const message = typeof payload === "object" && payload !== null && "error" in payload &&
        typeof payload.error === "string"
        ? payload.error
        : `No se pudo cargar el detalle (HTTP ${response.status}).`;
      throw new Error(message);
    }
    if (!payload || typeof payload !== "object" || !isProductionOrder(payload) ||
      !("items" in payload) || !Array.isArray(payload.items) ||
      !("ingredients" in payload) || !Array.isArray(payload.ingredients) ||
      !("producedItems" in payload) || !Array.isArray(payload.producedItems) ||
      !payload.items.every((item: unknown) => isObjectRecord(item) && typeof item.sku === "string") ||
      !payload.ingredients.every((item: unknown) => isObjectRecord(item) && typeof item.sku === "string") ||
      !payload.producedItems.every((item: unknown) => isObjectRecord(item) && typeof item.sku === "string") ||
      !("movements" in payload) || !Array.isArray(payload.movements)) {
      throw new Error("El servidor devolvió un detalle de producción no válido.");
    }
    productionDetail.value = payload as BackOfficeProductionDetail;
  } catch (error) {
    if (requestId !== productionDetailRequestId) return;
    productionDetailError.value = error instanceof Error
      ? error.message
      : "No se pudo cargar el detalle de producción.";
  } finally {
    if (requestId === productionDetailRequestId) productionDetailLoading.value = false;
  }
}

async function reverseProduction(productionId: number, storeId: number) {
  const reason = window.prompt("Indica el motivo para revertir esta operación:");
  if (reason === null) return;
  if (reason.trim().length < 3 || reason.trim().length > 300) {
    productionError.value = "El motivo de reversión debe tener entre 3 y 300 caracteres.";
    return;
  }
  productionError.value = "";
  try {
    const response = await fetch(`/api/productions/${productionId}/reverse`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ reason: reason.trim(), storeId })
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const message = typeof payload === "object" && payload !== null && "error" in payload &&
        typeof payload.error === "string"
        ? payload.error
        : `No se pudo revertir la producción (HTTP ${response.status}).`;
      throw new Error(message);
    }
    await loadData();
    if (productionDetail.value?.id === productionId) await viewProduction(productionId);
    showToast(`Operación #${productionId} revertida y movimientos de inventario actualizados.`);
  } catch (error) {
    productionError.value = error instanceof Error ? error.message : "No se pudo revertir la producción.";
  }
}

async function saveRecipe(input: {
  id: number | null;
  productId: number;
  yieldQuantity: number;
  yieldUnitCode: string;
  ingredients: Array<{ productId: number; quantity: number; unitCode: string }>;
}) {
  recipeSaving.value = true;
  recipeSaveError.value = "";
  try {
    const editing = input.id !== null;
    const response = await fetch(editing ? `/api/recipes/${input.id}` : "/api/recipes", {
      method: editing ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        productId: input.productId,
        yieldQuantity: input.yieldQuantity,
        yieldUnitCode: input.yieldUnitCode,
        ingredients: input.ingredients
      })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `No se pudo guardar la receta (HTTP ${response.status}).`);
    const index = recipes.value.findIndex((recipe) => recipe.id === result.id);
    if (index >= 0) recipes.value.splice(index, 1, result);
    else recipes.value.unshift(result);
    showToast("Receta guardada.");
  } catch (error) {
    recipeSaveError.value = error instanceof Error ? error.message : "No se pudo guardar la receta.";
  } finally {
    recipeSaving.value = false;
  }
}

async function archiveRecipe(recipe: Recipe) {
  if (!window.confirm(`¿Archivar la receta de ${recipe.productName}?`)) return;
  const response = await fetch(`/api/recipes/${recipe.id}`, { method: "DELETE", credentials: "include" });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    recipeSaveError.value = result.error || `No se pudo archivar la receta (HTTP ${response.status}).`;
    return;
  }
  recipes.value = recipes.value.map((entry) => entry.id === recipe.id ? { ...entry, active: 0 } : entry);
}

async function completeProduction(input: {
  operationType: "production" | "disassembly";
  items: Array<{ recipeId: number; quantity: number; unitCode: string }>;
  notes: string;
  storeId: number;
}) {
  productionSaving.value = true;
  productionError.value = "";
  try {
    const response = await fetch("/api/productions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(input)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `No se pudo completar la producción (HTTP ${response.status}).`);
    if (!isObjectRecord(result) || typeof result.id !== "number" ||
      !Number.isSafeInteger(result.id) || result.id < 1) {
      throw new Error("La operación se registró, pero el servidor no devolvió un identificador válido para abrir su detalle.");
    }
    await Promise.all([
      loadData(),
      viewProduction(result.id)
    ]);
    showToast(input.items.length === 1
      ? `Se registró la ${input.operationType === "production" ? "producción" : "operación de desmontaje"} y se actualizaron las existencias.`
      : `Se registraron ${input.items.length} artículos en ${input.operationType === "production" ? "producción" : "desmontaje"} y se actualizaron las existencias.`);
  } catch (error) {
    productionError.value = error instanceof Error ? error.message : "No se pudo completar la producción.";
  } finally {
    productionSaving.value = false;
  }
}

async function exportProductions() {
  const params = new URLSearchParams({
    storeId: String(productionQuery.value.storeId),
    status: productionQuery.value.status,
    operationType: productionQuery.value.operationType,
    search: productionQuery.value.search
  });
  try {
    const response = await fetch(`/api/productions/export.csv?${params}`, { credentials: "include" });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || `No se pudo exportar el historial (HTTP ${response.status}).`);
    }
    const blob = await response.blob();
    downloadBlob(blob, "operaciones-inventario.csv");
  } catch (error) {
    productionPagination.value.error = error instanceof Error ? error.message : "No se pudo exportar el historial.";
  }
}

function openTicketPayload(name: string): OpenTicketPayload {
  return {
    name,
    orderType: selectedOrderType.value,
    lines: cart.value.map((line) => ({
      productId: line.product.id,
      variantId: line.variant?.id ?? null,
      quantity: line.quantity,
      unitPriceOverride: line.unitPriceOverride ?? null,
      modifierOptionIds: line.modifiers.map((modifier) => modifier.optionId),
      discount: line.discount
    })),
    discount: discountAmount.value,
    discountId: selectedDiscountId.value,
    customerName: selectedCustomer.value,
    note: saleNote.value
  };
}

function beginSaveOpenTicket() {
  if (!openTicketsEnabled.value) {
    showToast("La función de Tickets abiertos está desactivada.");
    return;
  }
  if (!canPerformAction("save_open_tickets")) {
    showToast("Tu rol no tiene permiso para guardar tickets abiertos.");
    return;
  }
  if (cart.value.length === 0) {
    showToast("Agrega artículos antes de guardar el ticket.");
    return;
  }
  if (!openTicketName.value) {
    openTicketName.value = `Pedido ${new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}`;
  }
  openTicketError.value = "";
  openTicketSaveOpen.value = true;
}

async function saveOpenTicket() {
  if (!openTicketsEnabled.value) {
    openTicketError.value = "La función de Tickets abiertos está desactivada.";
    return;
  }
  if (!openTicketName.value.trim() || cart.value.length === 0) return;
  openTicketBusy.value = true;
  openTicketError.value = "";
  try {
    const editing = currentOpenTicketId.value !== null;
    const response = await fetch(editing ? `/api/open-tickets/${currentOpenTicketId.value}` : "/api/open-tickets", {
      method: editing ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(openTicketPayload(openTicketName.value))
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `No se pudo guardar el ticket (HTTP ${response.status}).`);
    currentOpenTicketId.value = null;
    openTicketName.value = "";
    openTicketSaveOpen.value = false;
    cart.value = [];
    resetCartDiscount();
    selectedCustomer.value = "";
    saleNote.value = "";
    loyaltyRedeemPoints.value = 0;
    await loadOpenTickets();
    showToast("Ticket guardado y carrito listo para el siguiente pedido.");
  } catch (error) {
    openTicketError.value = error instanceof Error ? error.message : "No se pudo guardar el ticket abierto.";
  } finally {
    openTicketBusy.value = false;
  }
}

async function loadOpenTicketsFeature() {
  if (!hasApiFeature("open-tickets-settings")) return;
  openTicketsFeatureLoading.value = true;
  openTicketsFeatureError.value = "";
  try {
    const response = await fetch("/api/pos-settings/open-tickets", { credentials:"include" });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) throw new Error(isObjectRecord(payload) && typeof payload.error === "string"
      ? payload.error
      : "No se pudo cargar el estado de Tickets abiertos.");
    if (!isObjectRecord(payload) || typeof payload.enabled !== "boolean") {
      throw new Error("El servidor devolvió un estado de Tickets abiertos no válido.");
    }
    openTicketsEnabled.value = payload.enabled;
  } catch (error) {
    openTicketsFeatureError.value = error instanceof Error ? error.message : "No se pudo cargar el estado de Tickets abiertos.";
  } finally {
    openTicketsFeatureLoading.value = false;
  }
}

function isPosSession(value: unknown): value is BackOfficePosSession {
  if (!isObjectRecord(value)) return false;
  return typeof value.id === "string" &&
    typeof value.displayName === "string" &&
    typeof value.userAgent === "string" &&
    (value.storeId === null || (typeof value.storeId === "number" && Number.isSafeInteger(value.storeId))) &&
    (value.storeName === null || typeof value.storeName === "string") &&
    (value.createdAt === null || typeof value.createdAt === "string") &&
    (value.lastSeenAt === null || typeof value.lastSeenAt === "string") &&
    typeof value.expiresAt === "string" &&
    typeof value.userId === "number" &&
    typeof value.userName === "string" &&
    typeof value.username === "string" &&
    typeof value.current === "boolean";
}

async function loadPosSessions() {
  if (!hasApiFeature("pos-sessions")) {
    posSessions.value = [];
    posSessionsLoading.value = false;
    posSessionsError.value = "";
    return;
  }
  posSessionsLoading.value = true;
  posSessionsError.value = "";
  try {
    const response = await fetch("/api/admin/pos-sessions", { credentials:"include" });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) throw new Error(isObjectRecord(payload) && typeof payload.error === "string"
      ? payload.error
      : "No se pudieron cargar los dispositivos TPV.");
    if (!Array.isArray(payload) || !payload.every(isPosSession)) {
      throw new Error("El servidor devolvió sesiones de dispositivo no válidas.");
    }
    posSessions.value = payload;
  } catch (error) {
    posSessions.value = [];
    posSessionsError.value = error instanceof Error ? error.message : "No se pudieron cargar los dispositivos TPV.";
  } finally {
    posSessionsLoading.value = false;
  }
}

async function revokePosSession(sessionId: string) {
  if (!hasApiFeature("pos-sessions")) return;
  if (!sessionId || posSessionsActionLoading.value) return;
  posSessionsActionLoading.value = true;
  posSessionsError.value = "";
  try {
    const response = await fetch(`/api/admin/pos-sessions/${encodeURIComponent(sessionId)}`, {
      method:"DELETE",
      credentials:"include"
    });
    if (!response.ok) {
      const payload: unknown = await response.json().catch(() => null);
      throw new Error(isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : "No se pudo cerrar la sesión del dispositivo.");
    }
    posSessions.value = posSessions.value.filter((session) => session.id !== sessionId);
    showToast("Sesión de dispositivo cerrada.");
  } catch (error) {
    posSessionsError.value = error instanceof Error ? error.message : "No se pudo cerrar la sesión.";
  } finally {
    posSessionsActionLoading.value = false;
  }
}

async function revokeOtherPosSessions() {
  if (!hasApiFeature("pos-sessions")) return;
  if (posSessionsActionLoading.value) return;
  posSessionsActionLoading.value = true;
  posSessionsError.value = "";
  try {
    const response = await fetch("/api/admin/pos-sessions", { method:"DELETE", credentials:"include" });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) throw new Error(isObjectRecord(payload) && typeof payload.error === "string"
      ? payload.error
      : "No se pudieron cerrar las demás sesiones.");
    posSessions.value = posSessions.value.filter((session) => session.current);
    showToast("Se cerraron las demás sesiones de dispositivos.");
  } catch (error) {
    posSessionsError.value = error instanceof Error ? error.message : "No se pudieron cerrar las demás sesiones.";
  } finally {
    posSessionsActionLoading.value = false;
  }
}

async function saveOpenTicketsFeature(enabled: boolean) {
  if (!hasApiFeature("open-tickets-settings")) {
    openTicketsFeatureError.value = "El servidor publicado todavía no admite esta configuración.";
    showToast(openTicketsFeatureError.value);
    return;
  }
  if (openTicketsFeatureSaving.value) return;
  openTicketsFeatureSaving.value = true;
  openTicketsFeatureError.value = "";
  try {
    const response = await fetch("/api/pos-settings/open-tickets", {
      method:"PUT",
      headers:{ "Content-Type":"application/json" },
      credentials:"include",
      body:JSON.stringify({ enabled })
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) throw new Error(isObjectRecord(payload) && typeof payload.error === "string"
      ? payload.error
      : "No se pudo guardar el estado de Tickets abiertos.");
    if (!isObjectRecord(payload) || typeof payload.enabled !== "boolean") {
      throw new Error("El servidor devolvió un estado de Tickets abiertos no válido.");
    }
    openTicketsEnabled.value = payload.enabled;
    if (!payload.enabled) {
      openTickets.value = [];
      openTicketsOpen.value = false;
      openTicketSaveOpen.value = false;
    }
    showToast(payload.enabled ? "Tickets abiertos activados." : "Tickets abiertos desactivados.");
  } catch (error) {
    openTicketsFeatureError.value = error instanceof Error ? error.message : "No se pudo guardar el estado de Tickets abiertos.";
  } finally {
    openTicketsFeatureSaving.value = false;
  }
}

async function loadOpenTickets() {
  if (!openTicketsEnabled.value) {
    openTickets.value = [];
    openTicketError.value = "La función de Tickets abiertos está desactivada.";
    return;
  }
  openTicketsLoading.value = true;
  openTicketError.value = "";
  try {
    const response = await fetch("/api/open-tickets", { credentials: "include" });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `No se pudieron cargar los tickets (HTTP ${response.status}).`);
    if (!Array.isArray(result)) throw new Error("El servidor devolvió una lista de tickets no válida.");
    openTickets.value = result;
  } catch (error) {
    openTickets.value = [];
    openTicketError.value = error instanceof Error ? error.message : "No se pudieron cargar los tickets abiertos.";
  } finally {
    openTicketsLoading.value = false;
  }
}

async function deleteOpenTicket(ticket: OpenTicketSummary) {
  try {
    const response = await fetch(`/api/open-tickets/${ticket.id}`, { method: "DELETE", credentials: "include" });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      openTicketError.value = result.error || `No se pudo eliminar el ticket (HTTP ${response.status}).`;
      return;
    }
    openTickets.value = openTickets.value.filter((entry) => entry.id !== ticket.id);
    if (currentOpenTicketId.value === ticket.id) {
      currentOpenTicketId.value = null;
      openTicketName.value = "";
    }
  } catch (error) {
    openTicketError.value = error instanceof Error ? error.message : "No se pudo eliminar el ticket.";
  }
}

async function resumeOpenTicket(ticket: OpenTicketSummary) {
  if (cart.value.length) {
    showToast("Guarda o vacía el carrito actual antes de abrir otro ticket.");
    return;
  }
  openTicketBusy.value = true;
  openTicketError.value = "";
  try {
    const response = await fetch(`/api/open-tickets/${ticket.id}`, { credentials: "include" });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `No se pudo recuperar el ticket (HTTP ${response.status}).`);
    const details = result as OpenTicketDetails;
    if (!Array.isArray(details.lines) || !details.lines.length) throw new Error("El ticket guardado no contiene artículos válidos.");
    const restoredLines: CartLine[] = [];
    for (const savedLine of details.lines) {
      const product = products.value.find((entry) => entry.id === savedLine.productId);
      if (!product) throw new Error("Un artículo del ticket ya no está en el catálogo; no se modificó el carrito.");
      const [modifierResponse, variantResponse] = await Promise.all([
        fetch(`/api/products/${product.id}/modifiers`, { credentials: "include" }),
        fetch(`/api/products/${product.id}/variants`, { credentials: "include" })
      ]);
      if (!modifierResponse.ok) throw new Error("No se pudieron cargar las opciones de un artículo del ticket.");
      const groups = await modifierResponse.json() as ModifierGroup[];
      const variants = variantResponse.ok ? await variantResponse.json() as ProductVariant[] : [];
      const optionMap = new Map(groups.flatMap((group) => group.options).map((option) => [option.id, option]));
      const modifiers = savedLine.modifierOptionIds.map((id) => {
        const option = optionMap.get(id);
        if (!option) throw new Error("Una opción del ticket ya no está disponible; no se modificó el carrito.");
        return { optionId: id, name: option.name, priceAdjustment: option.priceAdjustment };
      });
      const variant = savedLine.variantId === null
        ? null
        : variants.find((entry) => entry.id === savedLine.variantId) || null;
      if (savedLine.variantId !== null && !variant) {
        throw new Error("Una variante del ticket ya no está disponible; no se modificó el carrito.");
      }
      const needsPriceOverride = product.variablePrice === true || variant?.variablePrice === true;
      if (needsPriceOverride !== Number.isFinite(savedLine.unitPriceOverride)) {
        throw new Error("Un precio manual del ticket ya no coincide con la configuración del artículo; no se modificó el carrito.");
      }
      restoredLines.push({
        product,
        quantity: savedLine.quantity,
        unitPriceOverride: savedLine.unitPriceOverride,
        discount: savedLine.discount,
        modifiers,
        variant
      });
    }
    cart.value = restoredLines;
    currentOpenTicketId.value = details.id;
    openTicketName.value = details.name;
    selectedOrderType.value = details.orderType;
    selectedCustomer.value = details.customerName;
    saleNote.value = details.note;
    selectedDiscountId.value = details.discountId;
    selectedDiscountPin.value = "";
    if (!details.discountId) discount.value = details.discount;
    loyaltyRedeemPoints.value = 0;
    openTicketsOpen.value = false;
    showToast(`Ticket “${details.name}” recuperado. Revisa precios y opciones antes de cobrar.`);
  } catch (error) {
    openTicketError.value = error instanceof Error ? error.message : "No se pudo recuperar el ticket abierto.";
  } finally {
    openTicketBusy.value = false;
  }
}

function cartKitchenSale(): Sale {
  return {
    id: currentOpenTicketId.value || "draft",
    receiptNumber: currentOpenTicketId.value ? openTicketName.value : "COMANDA",
    currency: systemCurrency.value,
    lines: cart.value.map((line, index) => ({
      saleLineId: index + 1,
      productId: line.product.id,
      name: line.product.name,
      quantity: line.quantity,
      unitPrice: lineUnitPrice(line),
      discount: line.discount,
      refundedQuantity: 0,
      modifiers: line.modifiers,
      variant: line.variant ? {
        variantId: line.variant.id,
        name: line.variant.name,
        sku: line.variant.sku,
        priceAdjustment: line.variant.priceAdjustment
      } : null
    })),
    subtotal: subtotal.value,
    discount: discountAmount.value,
    tax: tax.value,
    total: total.value,
    paymentMethod: "",
    orderType: selectedOrderType.value,
    status: "completed",
    createdAt: new Date().toISOString(),
    customerName: selectedCustomer.value || undefined,
    note: saleNote.value || undefined
  };
}

async function showKitchenPrint(sale: Sale, printer?: BackOfficeKitchenPrinter) {
  if (printer?.categoryName) {
    sale.lines = sale.lines.filter((line) =>
      line.productId === null ||
      products.value.find((product) => product.id === line.productId)?.category === printer.categoryName
    );
    if (!sale.lines.length) {
      showToast(`No hay artículos de la categoría ${printer.categoryName} en este pedido.`);
      return;
    }
  }
  kitchenPrintMode.value = true;
  kitchenPrintDestination.value = printer?.name || "Cocina";
  receiptToPrint.value = sale;
  await nextTick();
  try {
    window.print();
  } catch (error) {
    receiptToPrint.value = null;
    kitchenPrintMode.value = false;
    showToast(error instanceof Error ? `No se pudo abrir la impresión: ${error.message}` : "No se pudo abrir la impresión.");
  }
}

async function printKitchenOrder(printer?: KitchenPrinter) {
  if (!cart.value.length) {
    showToast("Agrega artículos para imprimir la comanda.");
    return;
  }
  await showKitchenPrint(cartKitchenSale(), printer);
}

async function testKitchenPrinter(printer: BackOfficeKitchenPrinter) {
  await showKitchenPrint({
    id: "printer-test",
    receiptNumber: "PRUEBA",
    currency: systemCurrency.value,
    lines: [{
      saleLineId: 1,
      productId: null,
      name: "Prueba de impresión de cocina",
      quantity: 1,
      unitPrice: 0,
      refundedQuantity: 0
    }],
    subtotal: 0,
    discount: 0,
    tax: 0,
    total: 0,
    paymentMethod: "",
    orderType: selectedOrderType.value,
    status: "completed",
    createdAt: new Date().toISOString(),
    note: "Si esta comanda se imprime correctamente, selecciona el destino configurado en el diálogo."
  }, printer);
}

function hasSufficientCachedStock() {
  const groupedStock = new Map<string, { stock: number; quantity: number; name: string }>();
  for (const line of cart.value) {
    if (line.product.trackStock === false) continue;
    const key = line.variant
      ? `variant:${line.variant.id}`
      : `product:${line.product.id}`;
    const existing = groupedStock.get(key);
    groupedStock.set(key, {
      stock: line.variant?.stock ?? line.product.stock,
      quantity: (existing?.quantity || 0) + line.quantity,
      name: line.variant ? `${line.product.name} · ${line.variant.name}` : line.product.name
    });
  }
  const unavailable = [...groupedStock.values()].find((item) => item.quantity > item.stock);
  if (!unavailable) return true;
  showToast(`Existencias locales insuficientes para ${unavailable.name}.`);
  return false;
}

async function completeSale() {
  if (cart.value.length === 0 || saleSubmitting.value) return;
  if (cart.value.some((line) =>
    isVariablePricedLine(line) &&
    (line.unitPriceOverride === undefined || line.unitPriceOverride === null || !Number.isFinite(line.unitPriceOverride))
  )) {
    showToast("Captura el precio de cada artículo con precio variable antes de cobrar.");
    return;
  }
  if (paymentMethodState.value.loading) {
    showToast("Espera a que se cargue la configuración de pagos.");
    return;
  }
  if (taxSettingsState.value.loading) {
    showToast("Espera a que se cargue la configuración de impuestos.");
    return;
  }
  const paymentCurrencies = splitPayments.value.length
    ? splitPayments.value.map((payment) => payment.currency)
    : [checkoutCurrency.value];
  if (paymentCurrencies.some((currency) => currency !== systemCurrency.value) &&
    (!checkoutCurrencyQuote.value || checkoutConversionRate(paymentCurrencies.find((currency) => currency !== systemCurrency.value)!) === null)) {
    showToast("Actualiza la cotización USD/MXN antes de cobrar en la moneda alternativa.");
    void loadCheckoutCurrencyQuote();
    return;
  }
  if (!isPaymentMethodEnabled(paymentMethod.value) ||
    splitPayments.value.some((payment) => !isPaymentMethodEnabled(payment.method))) {
    showToast("Uno de los métodos seleccionados está desactivado. Actualiza los pagos de la venta.");
    return;
  }
  if (splitPayments.value.length > 0 &&
    Math.abs(splitPaymentSum.value - total.value) > splitPayments.value.length * 0.01 + 0.001) {
    showToast("Los importes de pago deben coincidir con el total.");
    return;
  }
  if (splitPayments.value.length > 0) {
    const insufficientCash = splitPayments.value.some((payment) =>
      payment.method === "Cash" && (payment.cashReceived || 0) < (payment.amount || 0)
    );
    if (insufficientCash) {
      showToast("El efectivo recibido debe cubrir cada pago en efectivo.");
      return;
    }
  } else if (paymentMethod.value === "Cash" && (cashReceived.value || 0) < checkoutDueAmount.value) {
    showToast("El efectivo recibido es menor que el total.");
    return;
  }
  const cashOnly = paymentMethod.value === "Cash" &&
    splitPayments.value.every((payment) => payment.method === "Cash");
  const primaryCurrencyOnly = paymentCurrencies.every((currency) => currency === systemCurrency.value);
  const offlineEligible = cashOnly &&
    primaryCurrencyOnly &&
    !selectedDiscountRule.value?.restricted &&
    appliedLoyaltyRedeemPoints.value === 0 &&
    !currentOpenTicketId.value;
  if (!networkOnline.value) {
    if (!primaryCurrencyOnly) {
      showToast("Los pagos en moneda alternativa requieren conexión para validar el tipo de cambio.");
      return;
    }
    if (!cashOnly) {
      showToast("Sin conexión solo se pueden guardar ventas pagadas completamente en efectivo.");
      return;
    }
    if (!offlineEligible) {
      showToast("Esta venta requiere conexión por su descuento con PIN, canje de puntos o ticket abierto.");
      return;
    }
    if (!authUser.value || productCatalogScope.value !== currentOfflineScope.value) {
      showToast("Conéctate y carga el catálogo de esta sucursal antes de vender offline.");
      return;
    }
    if (!hasSufficientCachedStock()) return;
  }
  saleSubmitting.value = true;
  try {
    const idempotencyKey = crypto.randomUUID();
    const checkoutPayments = splitPayments.value.length
      ? splitPayments.value.map((payment) => ({
          method: payment.method,
          currency: payment.currency,
          tenderAmount: payment.amount || 0,
          tenderCashReceived: payment.method === "Cash" ? payment.cashReceived ?? payment.amount ?? 0 : undefined
        }))
      : [{
          method: paymentMethod.value,
          currency: checkoutCurrency.value,
          tenderAmount: checkoutDueAmount.value,
          tenderCashReceived: paymentMethod.value === "Cash" ? cashReceived.value ?? checkoutDueAmount.value : undefined
        }];
    const paymentPayload = checkoutPayments.map((payment) => {
      const amount = convertCheckoutAmountToPrimary(payment.tenderAmount, payment.currency);
      const received = payment.tenderCashReceived === undefined
        ? undefined
        : convertCheckoutAmountToPrimary(payment.tenderCashReceived, payment.currency);
      if (amount === null || (payment.tenderCashReceived !== undefined && received === null)) {
        throw new Error("Actualiza la cotización antes de completar la venta.");
      }
      return {
        method: payment.method,
        amount,
        currency: payment.currency,
        tenderAmount: payment.tenderAmount,
        ...(received !== undefined ? { cashReceived: received, tenderCashReceived: payment.tenderCashReceived } : {})
      };
    });
    const usesAlternateCurrency = paymentPayload.some((payment) => payment.currency !== systemCurrency.value);
    const requestBody = {
        lines: cart.value.map((line) => ({
          productId: line.product.id,
          variantId: line.variant?.id,
          ...(line.unitPriceOverride !== undefined && line.unitPriceOverride !== null
            ? { unitPriceOverride: roundedSaleAmount(line.unitPriceOverride) }
            : {}),
          quantity: line.quantity,
          modifierOptionIds: line.modifiers.map((modifier) => modifier.optionId),
          discount: line.discount
        })),
        discount: discountAmount.value,
        discountId: selectedDiscountId.value,
        discountPin: selectedDiscountPin.value,
        paymentMethod: paymentMethod.value,
        payments: paymentPayload,
        ...(usesAlternateCurrency && checkoutCurrencyQuote.value
          ? { exchangeQuoteId: checkoutCurrencyQuote.value.quoteId }
          : {}),
        taxRate: taxRate.value,
        customerName: selectedCustomer.value,
        currency: systemCurrency.value,
        note: saleNote.value,
        cashReceived: paymentMethod.value === "Cash"
          ? convertCheckoutAmountToPrimary(cashReceived.value ?? checkoutDueAmount.value, checkoutCurrency.value) ?? undefined
          : undefined,
        loyaltyRedeemPoints: appliedLoyaltyRedeemPoints.value,
        orderType: selectedOrderType.value,
        openTicketId: currentOpenTicketId.value || undefined
      };
    const offlinePayload = offlineEligible ? createOfflineSalePayload() : null;
    let stagedRecord: OfflineSaleRecord | null = null;
    if (offlinePayload) {
      try {
        stagedRecord = createOfflineSaleRecord(idempotencyKey, offlinePayload);
        await saveOfflineSale(stagedRecord);
        offlineStorageError.value = "";
      } catch (error) {
        stagedRecord = null;
        offlineStorageError.value = error instanceof Error ? error.message : "No se pudo guardar la venta offline.";
        console.error(offlineStorageError.value, error);
        if (!networkOnline.value) {
          showToast(offlineStorageError.value);
          return;
        }
      }
    }
    if (!networkOnline.value) {
      if (!stagedRecord) {
        showToast("No se pudo guardar la venta de forma segura; no se completó el cobro.");
        return;
      }
      await finalizeQueuedCashSale(
        stagedRecord,
        `Venta guardada offline · ${stagedRecord.snapshot.receiptNumber}.`,
        "pending"
      );
      return;
    }
    let response: Response;
    try {
      response = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
        credentials: "include",
        body: JSON.stringify(stagedRecord
          ? { ...requestBody, offlineSnapshot: stagedRecord.snapshot, offlineSync: false }
          : requestBody)
      });
    } catch (error) {
      if (stagedRecord) {
        await finalizeQueuedCashSale(
          stagedRecord,
          `No se confirmó la conexión; venta guardada para sincronizar · ${stagedRecord.snapshot.receiptNumber}.`,
          "pending"
        );
        return;
      }
      showToast(error instanceof Error ? error.message : "No se pudo confirmar la venta; revisa Tickets antes de repetirla.");
      return;
    }
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      if (response.status >= 500 && stagedRecord) {
        await finalizeQueuedCashSale(
          stagedRecord,
          `El servidor no confirmó la venta; quedó guardada para sincronizar · ${stagedRecord.snapshot.receiptNumber}.`,
          "pending"
        );
        return;
      }
      if (stagedRecord) {
        const requiresReauthentication = response.status === 401 || result.code === "OFFLINE_OWNER_MISMATCH";
        if (requiresReauthentication) offlineSyncAuthRequired.value = true;
        await finalizeQueuedCashSale(
          stagedRecord,
          requiresReauthentication
            ? `Inicia sesión con la misma cuenta para sincronizar · ${stagedRecord.snapshot.receiptNumber}.`
            : `Venta ${stagedRecord.snapshot.receiptNumber} pendiente de revisión.`,
          requiresReauthentication ? "pending" : "review",
          result.error || (requiresReauthentication ? "La sesión requiere autenticación online." : undefined)
        );
        return;
      }
      throw new Error(result.error || "No se pudo completar la venta.");
    }
    const completedSale = await response.json() as Sale;
    if (stagedRecord) {
      try {
        await deleteOfflineSale(stagedRecord.idempotencyKey);
      } catch (error) {
        offlineStorageError.value = error instanceof Error ? error.message : "La venta se completó, pero no se pudo retirar de la cola local.";
        console.error(offlineStorageError.value, error);
      }
      await refreshOfflineSales();
    }
    sales.value.unshift(completedSale);
    clearPaidSaleDraft();
    showToast(`Venta completada · pago en ${paymentLabel(paymentMethod.value)}.`);
    refreshShiftStatus().catch(() => showToast("Venta completada, pero no se pudo actualizar el resumen del turno."));
    void printReceipt(completedSale).catch((error: unknown) => {
      const source = window.AndroidPosPrinter ? "android-print" : "native-webview";
      reportHandledApplicationError(source, error);
      showToast(error instanceof Error
        ? `La venta se completó, pero no se pudo preparar la impresión: ${error.message}`
        : "La venta se completó, pero no se pudo preparar la impresión.");
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("La moneda del sistema cambió")) {
      await loadData();
      showToast("La moneda del sistema cambió. Se actualizó el catálogo y se vació el carrito; agrega los productos otra vez.");
    } else {
      showToast(error instanceof Error ? error.message : "No se pudo completar la venta.");
    }
  } finally {
    saleSubmitting.value = false;
  }
}

async function printReceipt(sale: Sale) {
  kitchenPrintMode.value = false;
  kitchenPrintDestination.value = "";
  receiptQrDataUrl.value = "";
  if (window.AndroidPosPrinter) {
    try {
      const accepted = window.AndroidPosPrinter.printReceipt(JSON.stringify({
        sale,
        storeName: activeStore.value?.name || "Sucursal",
        displayCreatedAt: formatDate(sale.createdAt),
        receiptSettings: receiptSettingsState.value
      }));
      if (!accepted) {
        showToast("Abre Pandemana Print POS y configura una impresora Bluetooth/USB o un servicio de impresión Android.");
      }
    } catch (error) {
      reportHandledApplicationError("android-print", error);
      showToast(error instanceof Error ? error.message : "No se pudo enviar el ticket a la impresora Android.");
    }
    return;
  }

  if (!kitchenPrintMode.value && receiptSettingsState.value.showQr) {
    try {
      receiptQrDataUrl.value = await QRCode.toDataURL(sale.receiptNumber, { width:128, margin:1 });
    } catch {
      receiptQrDataUrl.value = "";
    }
  }
  if (window.WindowsPosPrinter) {
    try {
      await window.WindowsPosPrinter.printReceipt(JSON.stringify({
        sale,
        storeName: activeStore.value?.name || "Sucursal",
        displayCreatedAt: formatDate(sale.createdAt),
        receiptSettings: receiptSettingsState.value,
        qrDataUrl: receiptQrDataUrl.value
      }));
    } catch (error) {
      reportHandledApplicationError("native-webview", error);
      showToast(error instanceof Error ? error.message : "No se pudo enviar el ticket a la impresora de Windows.");
    }
    return;
  }

  receiptToPrint.value = sale;
  await nextTick();
  try {
    window.print();
  } catch (error) {
    receiptToPrint.value = null;
    reportHandledApplicationError("native-webview", error);
    showToast(error instanceof Error ? `No se pudo abrir el diálogo de impresión: ${error.message}` : "No se pudo abrir el diálogo de impresión.");
  }
}

async function refreshPrinterDeviceStatus() {
  if (window.AndroidPosPrinter) {
    if (typeof window.AndroidPosPrinter.getPrinterStatus !== "function") {
      printerDeviceStatus.value = {
        available: false,
        configured: false,
        printerName: null,
        transport: null,
        paperWidthMm: null,
        message: "Actualiza Pandemana Print POS para administrar impresoras desde Back Office."
      };
      return;
    }
    try {
      const payload: unknown = JSON.parse(window.AndroidPosPrinter.getPrinterStatus());
      if (!isObjectRecord(payload)) throw new Error("La app Android devolvió un estado de impresora no válido.");
      const printerName = typeof payload.printerName === "string" ? payload.printerName : null;
      const transport = typeof payload.transport === "string" ? payload.transport : null;
      const paperWidthMm = payload.paperWidthMm === 58 || payload.paperWidthMm === 80 ? payload.paperWidthMm : null;
      printerDeviceStatus.value = {
        available: true,
        configured: payload.configured === true && printerName !== null,
        printerName,
        transport,
        paperWidthMm,
        message: typeof payload.message === "string" ? payload.message : "Estado de impresora disponible."
      };
      return;
    } catch (error) {
      reportHandledApplicationError("android-native", error);
      printerDeviceStatus.value = {
        available: false,
        configured: false,
        printerName: null,
        transport: null,
        paperWidthMm: null,
        message: error instanceof Error ? error.message : "No se pudo consultar la impresora Android."
      };
      return;
    }
  }

  if (window.WindowsPosPrinter) {
    if (typeof window.WindowsPosPrinter.getPrinterStatus !== "function") {
      printerDeviceStatus.value = {
        available: false,
        configured: false,
        printerName: null,
        transport: null,
        paperWidthMm: null,
        message: "Actualiza el cliente de impresión de Windows para consultar el estado desde Back Office."
      };
      return;
    }
    try {
      const status = await window.WindowsPosPrinter.getPrinterStatus();
      printerDeviceStatus.value = {
        available: true,
        configured: Boolean(status.printerName),
        printerName: status.printerName || null,
        transport: "Cola de Windows",
        paperWidthMm: status.paperWidthMm === 58 || status.paperWidthMm === 80 ? status.paperWidthMm : null,
        message: status.message
      };
      return;
    } catch (error) {
      reportHandledApplicationError("native-webview", error);
      printerDeviceStatus.value = {
        available: false,
        configured: false,
        printerName: null,
        transport: null,
        paperWidthMm: null,
        message: error instanceof Error ? error.message : "No se pudo consultar la impresora de Windows."
      };
      return;
    }
  }

  printerDeviceStatus.value = {
    available: false,
    configured: false,
    printerName: null,
    transport: null,
    paperWidthMm: null,
    message: "Chrome no permite configurar ni imprimir silenciosamente en una impresora local. Abre el POS en Pandemana Print POS."
  };
}

function configurePrinterDevice() {
  if (window.AndroidPosPrinter) {
    if (typeof window.AndroidPosPrinter.configurePrinter !== "function") {
      showToast("Actualiza Pandemana Print POS para configurar la impresora desde Back Office.");
      return;
    }
    if (!window.AndroidPosPrinter.configurePrinter()) {
      showToast("No se pudo abrir la configuración de impresoras Android.");
      return;
    }
    showToast("Selecciona una impresora Bluetooth/USB o un servicio Android y el ancho del papel.");
    return;
  }
  if (window.WindowsPosPrinter) {
    if (typeof window.WindowsPosPrinter.configurePrinter !== "function") {
      showToast("Actualiza el cliente de impresión de Windows para configurar desde Back Office.");
      return;
    }
    void window.WindowsPosPrinter.configurePrinter().then((result) => {
      showToast(result.message);
      void refreshPrinterDeviceStatus();
    }).catch((error: unknown) => {
      reportHandledApplicationError("native-webview", error);
      showToast(error instanceof Error ? error.message : "No se pudo abrir la configuración de impresión.");
    });
    return;
  }
  showToast("Para imprimir sin diálogo, abre el POS desde la aplicación nativa Pandemana Print POS.");
}

async function printTestReceipt() {
  if (!printerDeviceStatus.value.configured) {
    showToast("Configura una impresora en este dispositivo antes de imprimir la prueba.");
    return;
  }
  const createdAt = new Date().toISOString();
  const payload = JSON.stringify({
    storeName: activeStore.value?.name || "Sucursal",
    displayCreatedAt: formatDate(createdAt),
    receiptSettings: receiptSettingsState.value,
    qrDataUrl: "",
    sale: {
      id: "printer-test",
      storeId: selectedStoreId.value,
      receiptNumber: "PRUEBA",
      currency: systemCurrency.value,
      lines: [{
        saleLineId: 1,
        productId: null,
        name: "Prueba de impresión",
        quantity: 1,
        unitPrice: 0,
        refundedQuantity: 0,
        modifiers: [],
        variant: null
      }],
      subtotal: 0,
      discount: 0,
      tax: 0,
      total: 0,
      paymentMethod: "Cash",
      payments: [],
      status: "completed",
      createdAt
    }
  });

  try {
    if (window.AndroidPosPrinter) {
      if (!window.AndroidPosPrinter.printReceipt(payload)) {
        throw new Error("La app no aceptó el ticket de prueba. Verifica la impresora configurada.");
      }
      showToast("Ticket de prueba enviado a la impresora.");
      return;
    }
    if (window.WindowsPosPrinter) {
      const result = await window.WindowsPosPrinter.printReceipt(payload);
      showToast(result.message);
      return;
    }
    throw new Error("La impresión directa no está disponible en Chrome. Abre el POS desde Pandemana Print POS.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo imprimir el ticket de prueba.");
  }
}

function receiptLabel(key: "subtotal"|"discount"|"tax"|"total"|"customer"|"note"|"payment"|"thanks"|"offline"|"date"|"receipt") {
  const english = receiptSettingsState.value.language === "en";
  const labels = {
    subtotal:english ? "Subtotal" : "Subtotal",
    discount:english ? "Discount" : "Descuento",
    tax:english ? "Tax" : "Impuestos",
    total:english ? "Total" : "Total",
    customer:english ? "Customer" : "Cliente",
    note:english ? "Note" : "Comentario",
    payment:english ? "Payment method" : "Forma de pago",
    thanks:english ? "Thank you for your purchase!" : "¡Gracias por tu compra!",
    offline:english ? "Provisional receipt. Keep this ticket until synchronization is confirmed." : "Comprobante provisional. Conserva este ticket hasta confirmar la sincronización.",
    date:english ? "Date" : "Fecha",
    receipt:english ? "Receipt" : "Ticket"
  };
  return labels[key];
}

function clearPrintedReceipt() {
  receiptToPrint.value = null;
  kitchenPrintMode.value = false;
  kitchenPrintDestination.value = "";
}

function handleAndroidPrintResult(event: Event) {
  if (event instanceof CustomEvent) {
    const result: unknown = event.detail;
    if (isObjectRecord(result) && typeof result.message === "string") {
      showToast(result.message);
      void refreshPrinterDeviceStatus();
    }
  }
}

async function saveItem() {
  if (
    itemForm.value.name.trim().length < 2 ||
    itemForm.value.name.trim().length > 80 ||
    !Number.isFinite(itemForm.value.price) ||
    itemForm.value.price < 0 ||
    !isValidQuantity(itemForm.value.stock, itemForm.value.unitCode) ||
    (itemForm.value.packageUnitCode !== "" &&
      (!Number.isFinite(itemForm.value.packageFactor) || itemForm.value.packageFactor <= 0))
  ) {
    showToast("Revisa el nombre, precio y existencias del artículo.");
    return;
  }
  const editing = itemForm.value.id !== null;
  try {
    const response = await fetch(editing ? `/api/products/${itemForm.value.id}` : "/api/products", {
      method: editing ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(itemForm.value)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      showToast(data.error || "No se pudo guardar el artículo.");
      return;
    }
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo guardar el artículo.");
    return;
  }
  itemFormOpen.value = false;
  resetItemForm();
  await loadData();
  showToast(editing ? "Artículo actualizado." : "Artículo creado.");
}

function editItem(product: Product) {
  itemForm.value = {
    id: product.id,
    name: product.name,
    sku: product.sku || "",
    price: product.price,
    variablePrice: product.variablePrice === true,
    category: product.category || "",
    stock: product.stock,
    unitCode: product.unitCode || "piece",
    packageUnitCode: product.packageUnitCode || "",
    packageFactor: product.packageFactor || 0,
    taxIds: [...(product.taxIds || [])],
    color1: product.color1,
    color2: product.color2
  };
  itemFormOpen.value = true;
}

function resetItemForm() {
  itemForm.value = {
    id: null,
    name: "",
    sku: "",
    price: 0,
    variablePrice: false,
    category: "Coffee",
    stock: 0,
    unitCode: "piece",
    packageUnitCode: "",
    packageFactor: 0,
    taxIds: [],
    color1: "#d9e4cf",
    color2: "#91a783"
  };
}

function addItem() {
  resetItemForm();
  itemFormOpen.value = true;
}

async function openItemVariants() {
  const product = products.value.find((candidate) => candidate.id === itemForm.value.id);
  if (!product) return;
  await openVariants(product);
}

function openLoyaltyConfig() {
  loyaltyConfigError.value = "";
  loyaltyConfigOpen.value = true;
}

async function saveLoyaltyConfig() {
  if (loyaltyConfigSaving.value) return;
  if (!loyaltyConfigFormValid.value) {
    loyaltyConfigError.value = "Revisa los valores: deben ser positivos y estar dentro de los límites permitidos.";
    return;
  }
  loyaltyConfigSaving.value = true;
  loyaltyConfigError.value = "";
  try {
    const response = await fetch("/api/loyalty/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        enabled: loyaltyConfig.value.enabled,
        earnAmount: loyaltyConfig.value.earn_amount,
        earnPoints: loyaltyConfig.value.earn_points,
        redeemPoints: loyaltyConfig.value.redeem_points,
        redeemAmount: loyaltyConfig.value.redeem_amount
      })
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : `No se pudo guardar la configuración del programa de lealtad (HTTP ${response.status}).`;
      throw new Error(error);
    }
    const config = parseLoyaltyConfig(payload);
    if (!config) throw new Error("El servidor devolvió una configuración de lealtad no válida.");
    loyaltyConfig.value = config;
    loyaltyConfigOpen.value = false;
    showToast("Se actualizó la configuración del programa de lealtad.");
  } catch (error) {
    loyaltyConfigError.value = error instanceof Error
      ? error.message
      : "No se pudo guardar la configuración del programa de lealtad.";
    showToast(loyaltyConfigError.value);
  } finally {
    loyaltyConfigSaving.value = false;
  }
}

async function loadCustomerLoyaltyHistory(customerId: number) {
  if (!Number.isSafeInteger(customerId) || customerId <= 0 || loyaltyHistoryLoading.value) return;
  const requestSequence = ++loyaltyHistoryRequestSequence;
  const requestUserId = authUser.value?.id;
  loyaltyHistoryLoading.value = true;
  loyaltyHistoryError.value = "";
  loyaltyHistory.value = null;
  try {
    const response = await fetch(`/api/customers/${customerId}/loyalty`, { credentials: "include" });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : `No se pudo cargar el historial de puntos (HTTP ${response.status}).`;
      throw new Error(error);
    }
    if (!isLoyaltyHistory(payload)) {
      throw new Error("El servidor devolvió un historial de puntos no válido.");
    }
    if (requestSequence !== loyaltyHistoryRequestSequence || authUser.value?.id !== requestUserId) return;
    loyaltyHistory.value = payload;
  } catch (error) {
    if (requestSequence !== loyaltyHistoryRequestSequence || authUser.value?.id !== requestUserId) return;
    loyaltyHistoryError.value = error instanceof Error
      ? error.message
      : "No se pudo cargar el historial de puntos.";
  } finally {
    if (requestSequence === loyaltyHistoryRequestSequence) loyaltyHistoryLoading.value = false;
  }
}

function clearLoyaltyHistory() {
  loyaltyHistoryRequestSequence += 1;
  loyaltyHistory.value = null;
  loyaltyHistoryLoading.value = false;
  loyaltyHistoryError.value = "";
}

function addInventoryAdjustmentLine(product?: Product) {
  inventoryAdjustForm.value.lines.push({
    key: ++inventoryAdjustmentLineSequence,
    productId: product?.id || 0,
    quantity: 1,
    unitCode: product?.unitCode || "piece"
  });
}

function updateAdjustmentLineProduct(line: InventoryAdjustmentLineForm) {
  const product = products.value.find((candidate) => candidate.id === line.productId);
  line.unitCode = product?.unitCode || "piece";
}

function removeInventoryAdjustmentLine(index: number) {
  inventoryAdjustForm.value.lines.splice(index, 1);
}

function inventoryAdjustmentStockAfter(line: InventoryAdjustmentLineForm): number | null {
  const product = products.value.find((candidate) => candidate.id === line.productId);
  if (!product || line.quantity === "" || !Number.isFinite(Number(line.quantity))) return null;
  const baseQuantity = convertToProductUnit(
    Number(line.quantity),
    line.unitCode,
    product.unitCode || "piece",
    product.packageUnitCode || "",
    product.packageFactor || 0
  );
  if (baseQuantity === null || !isValidQuantity(Math.abs(baseQuantity), product.unitCode || "piece")) return null;
  if (inventoryAdjustForm.value.reason === "inventory_count") return baseQuantity;
  const change = inventoryAdjustForm.value.reason === "receive_items" ? baseQuantity : -baseQuantity;
  return product.stock + change;
}

function inventoryAdjustmentStockLabel(line: InventoryAdjustmentLineForm) {
  const product = products.value.find((candidate) => candidate.id === line.productId);
  const stockAfter = inventoryAdjustmentStockAfter(line);
  return product && stockAfter !== null
    ? `${formatQuantity(stockAfter)} ${measurementUnitLabel(product.unitCode)}`
    : "—";
}

async function adjustInventory() {
  if (inventoryAdjustSubmitting.value) return;
  if (inventoryAdjustForm.value.lines.length === 0) {
    showToast("Agrega al menos un artículo al ajuste.");
    return;
  }
  const selectedProductIds = new Set<number>();
  for (const line of inventoryAdjustForm.value.lines) {
    const product = products.value.find((candidate) => candidate.id === line.productId);
    if (line.quantity === "") {
      showToast(`Ingresa una cantidad para ${product?.name || "cada artículo"}.`);
      return;
    }
    const quantity = Number(line.quantity);
    if (!product || selectedProductIds.has(line.productId)) {
      showToast("Selecciona artículos válidos sin repetir.");
      return;
    }
    selectedProductIds.add(line.productId);
    if (!isValidQuantity(quantity, line.unitCode) ||
      quantity > 1000000000 ||
      (inventoryAdjustForm.value.reason !== "inventory_count" && quantity === 0)) {
      showToast(`La cantidad de ${product.name} debe ser válida para la unidad elegida.`);
      return;
    }
    const stockAfter = inventoryAdjustmentStockAfter(line);
    if (stockAfter === null || stockAfter < 0) {
      showToast(`El ajuste de ${product.name} no puede dejar existencias negativas.`);
      return;
    }
  }
  if (inventoryAdjustForm.value.notes.trim().length > 500) {
    showToast("Las anotaciones no pueden superar 500 caracteres.");
    return;
  }
  inventoryAdjustSubmitting.value = true;
  try {
    const response = await fetch("/api/inventory/adjustments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        reason: inventoryAdjustForm.value.reason,
        notes: inventoryAdjustForm.value.notes,
        lines: inventoryAdjustForm.value.lines.map(({ productId, quantity, unitCode }) => ({ productId, quantity, unitCode }))
      })
    });
    const data = await response.json().catch(() => ({})) as { error?: string; id?: number };
    if (!response.ok) {
      showToast(data.error || `No se pudo guardar el ajuste (HTTP ${response.status}).`);
      return;
    }
    if (!Number.isSafeInteger(data.id) || (data.id || 0) < 1) {
      throw new Error("El servidor no devolvió un identificador válido para el ajuste.");
    }
    inventoryAdjustOpen.value = false;
    await loadData();
    showToast(`Ajuste AJ${data.id} guardado.`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo guardar el ajuste.");
  } finally {
    inventoryAdjustSubmitting.value = false;
  }
}

function openInventoryAdjustment(product?: Product) {
  inventoryAdjustForm.value = {
    reason: "receive_items",
    notes: "",
    lines: []
  };
  if (product) addInventoryAdjustmentLine(product);
  inventoryAdjustOpen.value = true;
}

function resetModifierForm() {
  modifierForm.value = {
    id: null,
    name: "",
    required: false,
    minSelections: 0,
    maxSelections: 1,
    availableInAllStores: true,
    storeIds: [],
    options: [{ name: "", priceAdjustment: 0 }]
  };
}

async function refreshModifierManagerGroups() {
  const response = await fetch("/api/modifiers/manage", { credentials: "include" });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const errorMessage = typeof data === "object" && data !== null && "error" in data &&
      typeof data.error === "string"
      ? data.error
      : `No se pudieron cargar los modificadores (HTTP ${response.status}).`;
    throw new Error(errorMessage);
  }
  modifierManagerGroups.value = parseManagedModifierGroups(data);
}

async function openModifierManager() {
  resetModifierForm();
  try {
    await refreshModifierManagerGroups();
    modifierManagerOpen.value = true;
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudieron cargar los modificadores.");
  }
}

function editModifierGroup(group: ManagedModifierGroup) {
  modifierForm.value = {
    id: group.id,
    name: group.name,
    required: Boolean(group.required),
    minSelections: group.minSelections,
    maxSelections: group.maxSelections,
    availableInAllStores: group.availableInAllStores === 1,
    storeIds: [...group.storeIds],
    options: group.options
      .filter((option) => option.active === 1)
      .map((option) => ({ id: option.id, name: option.name, priceAdjustment: option.priceAdjustment }))
  };
}

function modifierAvailabilityLabel(group: ManagedModifierGroup) {
  if (group.availableInAllStores === 1) return "Todas las tiendas";
  return group.storeIds.map((id) => stores.value.find((store) => store.id === id)?.name || `Tienda ${id}`).join(", ");
}

function addModifierOption() {
  if (modifierForm.value.options.length >= 50) {
    showToast("Un grupo puede tener como máximo 50 opciones.");
    return;
  }
  modifierForm.value.options.push({ name: "", priceAdjustment: 0 });
}

function removeModifierOption(index: number) {
  if (modifierForm.value.options.length <= 1) {
    showToast("Cada grupo debe conservar al menos una opción.");
    return;
  }
  modifierForm.value.options.splice(index, 1);
}

async function saveModifierGroup() {
  if (modifierSaving.value) return;
  const editing = modifierForm.value.id !== null;
  modifierSaving.value = true;
  try {
    const response = await fetch(editing ? `/api/modifiers/${modifierForm.value.id}` : "/api/modifiers", {
      method: editing ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        name: modifierForm.value.name,
        required: modifierForm.value.required,
        minSelections: modifierForm.value.minSelections,
        maxSelections: modifierForm.value.maxSelections,
        availableInAllStores: modifierForm.value.availableInAllStores,
        storeIds: modifierForm.value.storeIds,
        options: modifierForm.value.options
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      showToast(data.error || (editing ? "No se pudo actualizar el grupo de opciones." : "No se pudo crear el grupo de opciones."));
      return;
    }
    resetModifierForm();
    await loadData();
    await refreshModifierManagerGroups();
    showToast(editing ? "Se actualizó el grupo de opciones." : "Se creó el grupo de opciones.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo guardar el grupo de opciones.");
  } finally {
    modifierSaving.value = false;
  }
}

async function archiveModifierGroup(group: ManagedModifierGroup) {
  if (!window.confirm(`¿Retirar el grupo "${group.name}"? Se conservarán su configuración y sus asignaciones para poder restaurarlo.`)) return;
  try {
    const response = await fetch(`/api/modifiers/${group.id}/archive`, { method: "POST", credentials: "include" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      showToast(data.error || "No se pudo retirar el grupo de opciones.");
      return;
    }
    await loadData();
    await refreshModifierManagerGroups();
    showToast(`Se retiró "${group.name}".`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo retirar el grupo de opciones.");
  }
}

async function restoreModifierGroup(group: ManagedModifierGroup) {
  try {
    const response = await fetch(`/api/modifiers/${group.id}/restore`, { method: "POST", credentials: "include" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      showToast(data.error || "No se pudo restaurar el grupo de opciones.");
      return;
    }
    await loadData();
    await refreshModifierManagerGroups();
    showToast(`Se restauró "${group.name}".`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo restaurar el grupo de opciones.");
  }
}

async function openProductModifiers(product: Product) {
  const response = await fetch(`/api/products/${product.id}/modifiers`, { credentials:"include" });
  if (!response.ok) {
    showToast("No se pudieron cargar las opciones del artículo.");
    return;
  }
  const assigned = await response.json() as ModifierGroup[];
  modifierProductId.value = product.id;
  modifierProductGroups.value = assigned.map((group) => group.id);
  modifierProductOpen.value = true;
}

async function openVariants(product: Product) {
  const response = await fetch(`/api/products/${product.id}/variants`, { credentials:"include" });
  if (!response.ok) {
    showToast("No se pudieron cargar las variantes.");
    return;
  }
  variantManagerProduct.value = product;
  variantManagerOptions.value = await response.json() as ProductVariant[];
  variantForm.value = { id:null, name:"", sku:"", priceAdjustment:0, stock:0 };
  variantManagerOpen.value = true;
}

async function saveVariant() {
  const product = variantManagerProduct.value;
  if (!product) return;
  const editing = variantForm.value.id !== null;
  const response = await fetch(editing ? `/api/product-variants/${variantForm.value.id}` : `/api/products/${product.id}/variants`, {
    method: editing ? "PUT" : "POST",
    headers: { "Content-Type": "application/json" },
    credentials:"include",
    body: JSON.stringify({
      name: variantForm.value.name,
      sku: variantForm.value.sku,
      priceAdjustment: variantForm.value.priceAdjustment,
      stock: variantForm.value.stock
    })
  });
  if (!response.ok) {
    const data = await response.json();
    showToast(data.error || "No se pudo guardar la variante.");
    return;
  }
  const saved = await response.json() as ProductVariant;
  if (editing) {
    variantManagerOptions.value = variantManagerOptions.value.map((variant) => variant.id === saved.id ? saved : variant);
  } else {
    variantManagerOptions.value = [...variantManagerOptions.value, saved].sort((left, right) => left.name.localeCompare(right.name));
  }
  variantForm.value = { id:null, name:"", sku:"", priceAdjustment:0, stock:0 };
  showToast(editing ? "Variante actualizada." : "Variante creada.");
}

function editVariant(variant: ProductVariant) {
  variantForm.value = {
    id:variant.id,
    name:variant.name,
    sku:variant.sku,
    priceAdjustment:variant.priceAdjustment,
    stock:variant.stock
  };
}

async function archiveVariant(variant: ProductVariant) {
  const response = await fetch(`/api/product-variants/${variant.id}`, { method:"DELETE", credentials:"include" });
  if (!response.ok) {
    showToast("No se pudo archivar la variante.");
    return;
  }
  variantManagerOptions.value = variantManagerOptions.value.filter((candidate) => candidate.id !== variant.id);
  showToast("Se archivó la variante.");
}

async function saveProductModifiers() {
  for (const group of modifierGroupsAvailableInCurrentStore.value) {
    const groupId = group.id;
    const selected = modifierProductGroups.value.includes(groupId);
    if (!selected) {
      await fetch(`/api/modifiers/${groupId}/assign/${modifierProductId.value}`, {method:"DELETE",credentials:"include"});
      continue;
    }
    const response = await fetch(`/api/modifiers/${groupId}/assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ productIds: [modifierProductId.value] })
    });
    if (!response.ok) {
      const data = await response.json();
      showToast(data.error || "No se pudo asignar el grupo de opciones.");
      return;
    }
  }
  modifierProductOpen.value = false;
  await loadData();
  showToast("Se actualizaron las opciones del artículo.");
}

async function deleteItem(productId: number) {
  await fetch(`/api/products/${productId}`, { method: "DELETE", credentials: "include" });
  await loadData();
  showToast("Se eliminó el artículo.");
}

async function clearDemoProducts() {
  if (demoProductsActionLoading.value) return;
  demoProductsActionLoading.value = true;
  demoProductsActionError.value = "";
  try {
    const response = await fetch("/api/demo-products/clear", { method: "POST", credentials: "include" });
    const data = await response.json().catch(() => ({})) as { archivedCount?: number; error?: string };
    if (!response.ok) throw new Error(data.error || "No se pudieron retirar los productos de prueba.");
    await loadData();
    showToast(`Se retiraron ${data.archivedCount ?? 0} productos de prueba. Se conservó su historial.`);
  } catch (error) {
    demoProductsActionError.value = error instanceof Error ? error.message : "No se pudieron retirar los productos de prueba.";
    showToast(demoProductsActionError.value);
  } finally {
    demoProductsActionLoading.value = false;
  }
}

function openInventoryReceipt(productId = products.value[0]?.id || 0) {
  const product = products.value.find((entry) => entry.id === productId);
  inventoryReceiptForm.value = {
    productId, quantity: 1, unitCode: product?.unitCode || "piece",
    unitCost: null, supplier: "", reference: ""
  };
  inventoryReceiptOpen.value = true;
}

async function receiveInventory() {
  const response = await fetch("/api/inventory/receive", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(inventoryReceiptForm.value)
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "No se pudo registrar la entrada de inventario.");
    return;
  }
  inventoryReceiptOpen.value = false;
  await loadData();
  showToast(`Se registraron ${data.quantity} unidades de ${data.productName}.`);
}

function editSupplier(supplier?: Supplier) {
  supplierForm.value = supplier
    ? {
      id: supplier.id, name: supplier.name, contact: supplier.contact, phone: supplier.phone,
      email: supplier.email, website: supplier.website,
      addressLine1: supplier.address_line_1 || supplier.address,
      addressLine2: supplier.address_line_2, city: supplier.city, region: supplier.region,
      postalCode: supplier.postal_code, country: supplier.country, notes: supplier.notes
    }
    : {
      id: null, name: "", contact: "", phone: "", email: "", website: "",
      addressLine1: "", addressLine2: "", city: "", region: "", postalCode: "", country: "", notes: ""
    };
  supplierFormOpen.value = true;
}

async function saveSupplier() {
  if (supplierSaving.value) return;
  const editing = supplierForm.value.id !== null;
  supplierSaving.value = true;
  try {
    const response = await fetch(editing ? `/api/suppliers/${supplierForm.value.id}` : "/api/suppliers", {
      method: editing ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(supplierForm.value)
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = isObjectRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : `No se pudo guardar el proveedor (HTTP ${response.status}).`;
      throw new Error(error);
    }
    supplierFormOpen.value = false;
    await loadData();
    showToast(editing ? "Proveedor actualizado." : "Proveedor creado.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo guardar el proveedor.");
  } finally {
    supplierSaving.value = false;
  }
}

async function archiveSupplier(supplier: Supplier) {
  if (!window.confirm(`¿Archivar al proveedor "${supplier.name}"?`)) return;
  const response = await fetch(`/api/suppliers/${supplier.id}`, { method: "DELETE", credentials: "include" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    showToast(data.error || "No se pudo archivar el proveedor.");
    return;
  }
  await loadData();
  showToast("Se archivó el proveedor.");
}

function openPurchaseOrder() {
  purchaseOrderForm.value = {
    supplierId: suppliers.value[0]?.id || 0,
    storeId: selectedStoreId.value || 1,
    reference: "",
    notes: "",
    lines: products.value.length ? [{ productId: products.value[0].id, quantity: 1, unitCost: 0 }] : []
  };
  purchaseOrderOpen.value = true;
}

function addPurchaseLine() {
  purchaseOrderForm.value.lines.push({
    productId: products.value[0]?.id || 0,
    quantity: 1,
    unitCost: 0
  });
}

async function createPurchaseOrder() {
  const response = await fetch("/api/purchase-orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(purchaseOrderForm.value)
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "No se pudo crear la orden de compra.");
    return;
  }
  purchaseOrderOpen.value = false;
  await loadData();
  showToast(`Se creó la orden de compra n.º ${data.id}.`);
}

async function sendPurchaseOrder(order: PurchaseOrder) {
  const response = await fetch(`/api/purchase-orders/${order.id}/send`, { method: "POST", credentials: "include" });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "No se pudo enviar la orden de compra.");
    return;
  }
  await loadData();
  showToast(`Se envió la orden de compra n.º ${order.id}.`);
}

async function receivePurchaseOrder(order: PurchaseOrder) {
  const lines = order.lines
    .filter((line) => line.ordered_quantity > line.received_quantity)
    .map((line) => ({ lineId: line.id, quantity: line.ordered_quantity - line.received_quantity }));
  if (!lines.length) return;
  const response = await fetch(`/api/purchase-orders/${order.id}/receive`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ lines })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "No se pudo recibir la orden de compra.");
    return;
  }
  await loadData();
  showToast(`Se recibió la orden de compra n.º ${order.id}.`);
}

async function cancelPurchaseOrder(order: PurchaseOrder) {
  if (!window.confirm(`¿Cancelar la orden de compra n.º ${order.id}?`)) return;
  const response = await fetch(`/api/purchase-orders/${order.id}/cancel`, { method: "POST", credentials: "include" });
  if (!response.ok) {
    const data = await response.json();
    showToast(data.error || "No se pudo cancelar la orden de compra.");
    return;
  }
  await loadData();
  showToast(`Se canceló la orden de compra n.º ${order.id}.`);
}

async function loadTransferStockPreview() {
  const requestSequence = ++transferStockPreviewSequence;
  const destinationStoreId = transferForm.value.destinationStoreId;
  transferStockPreview.value = [];
  if (!destinationStoreId) {
    transferStockPreviewLoading.value = false;
    return;
  }
  transferStockPreviewLoading.value = true;
  try {
    const response = await fetch(`/api/stock-transfers/stock-preview?destinationStoreId=${destinationStoreId}`, { credentials: "include" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "No se pudieron consultar las existencias de ambas sucursales.");
    if (!Array.isArray(data)) throw new Error("El servidor devolvió una vista previa de existencias no válida.");
    if (requestSequence !== transferStockPreviewSequence) return;
    transferStockPreview.value = data as TransferStockPreview[];
  } catch (error) {
    if (requestSequence !== transferStockPreviewSequence) return;
    throw error;
  } finally {
    if (requestSequence === transferStockPreviewSequence) transferStockPreviewLoading.value = false;
  }
}

function transferStockFor(productId: number) {
  return transferStockPreview.value.find((entry) => entry.id === productId);
}

async function handleTransferDestinationChange() {
  try {
    await loadTransferStockPreview();
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudieron consultar las existencias.");
  }
}

async function openTransfer() {
  const source = selectedStoreId.value || 1;
  transferForm.value = {
    sourceStoreId: source,
    destinationStoreId: stores.value.find((store) => store.id !== source)?.id || 0,
    transferDate: localDateInputValue(),
    reference: "",
    notes: "",
    lines: products.value.length ? [{ productId: products.value[0].id, quantity: 1 }] : []
  };
  transferOpen.value = true;
  try {
    await loadTransferStockPreview();
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudieron consultar las existencias.");
  }
}

async function handleTransferImport(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const table = parseInventoryCsv(await file.text());
    const normalizedHeaders = table.headers.map(normalizeInventoryImportText);
    const quantityIndex = normalizedHeaders.findIndex((header) =>
      ["cantidad", "unidades", "quantity", "qty", "stock"].includes(header)
    );
    const skuIndex = normalizedHeaders.findIndex((header) =>
      ["sku", "codigo", "clave", "barcode", "codigo de barras"].includes(header)
    );
    const nameIndex = normalizedHeaders.findIndex((header) =>
      ["producto", "articulo", "nombre", "product", "item", "descripcion"].includes(header)
    );
    if (quantityIndex < 0 || (skuIndex < 0 && nameIndex < 0)) {
      throw new Error("El CSV debe incluir una columna de artículo (SKU o nombre) y otra de cantidad.");
    }
    const quantities = new Map<number, number>();
    for (const record of table.records) {
      if (record.values.every((value) => !value.trim())) continue;
      const sku = skuIndex >= 0 ? normalizeInventoryImportText(record.values[skuIndex] || "") : "";
      const name = nameIndex >= 0 ? normalizeInventoryImportText(record.values[nameIndex] || "") : "";
      const matches = sku
        ? products.value.filter((entry) => normalizeInventoryImportText(entry.sku || "") === sku)
        : products.value.filter((entry) => normalizeInventoryImportText(entry.name) === name);
      if (matches.length !== 1) {
        const identifier = record.values[skuIndex >= 0 && sku ? skuIndex : nameIndex] || "";
        throw new Error(`Fila ${record.recordNumber}: el artículo "${identifier}" ${matches.length ? "coincide con más de un producto" : "no existe en el catálogo local"}.`);
      }
      const product = matches[0];
      const quantityText = (record.values[quantityIndex] || "").trim();
      const quantity = Number(quantityText.replace(",", "."));
      if (!isValidQuantity(quantity, product.unitCode || "piece") || quantity <= 0) {
        throw new Error(`Fila ${record.recordNumber}: la cantidad debe ser positiva y válida para ${product.name}.`);
      }
      const combined = (quantities.get(product.id) || 0) + quantity;
      if (!isValidQuantity(combined, product.unitCode || "piece") || combined > 1000000) {
        throw new Error(`Fila ${record.recordNumber}: la cantidad acumulada de ${product.name} supera el límite permitido.`);
      }
      quantities.set(product.id, combined);
    }
    if (!quantities.size) throw new Error("El CSV no contiene líneas de artículos para importar.");
    transferForm.value.lines = Array.from(quantities, ([productId, quantity]) => ({ productId, quantity }));
    showToast(`Se importaron ${quantities.size} artículos al borrador. Revisa las existencias antes de crearlo.`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo importar el CSV del traspaso.");
  } finally {
    input.value = "";
  }
}

function addTransferLine() {
  const unusedProduct = products.value.find((product) =>
    !transferForm.value.lines.some((line) => line.productId === product.id)
  );
  if (!unusedProduct) {
    showToast("Todos los artículos del catálogo ya están agregados. Modifica sus cantidades o importa el archivo.");
    return;
  }
  transferForm.value.lines.push({ productId: unusedProduct.id, quantity: 1 });
}

function removeTransferLine(index: number) {
  transferForm.value.lines.splice(index, 1);
}

async function createTransfer() {
  if (!transferForm.value.lines.length) {
    showToast("Agrega al menos un artículo al traspaso.");
    return;
  }
  const seenProductIds = new Set<number>();
  for (const line of transferForm.value.lines) {
    const product = products.value.find((entry) => entry.id === line.productId);
    if (!product || !isValidQuantity(line.quantity, product.unitCode || "piece") || line.quantity <= 0) {
      showToast("Revisa los artículos y cantidades antes de crear el traspaso.");
      return;
    }
    if (seenProductIds.has(line.productId)) {
      showToast("Cada artículo debe aparecer una sola vez. Ajusta la cantidad en su única línea.");
      return;
    }
    seenProductIds.add(line.productId);
  }
  if (!transferForm.value.transferDate) {
    showToast("Selecciona la fecha del traspaso.");
    return;
  }
  const response = await fetch("/api/stock-transfers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(transferForm.value)
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "No se pudo crear el traspaso de inventario.");
    return;
  }
  transferOpen.value = false;
  await loadData();
  showToast(`Se creó el traspaso de inventario n.º ${data.id}.`);
}

async function dispatchTransfer(transfer: StockTransfer) {
  const response = await fetch(`/api/stock-transfers/${transfer.id}/dispatch`, { method: "POST", credentials: "include" });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "No se pudo enviar el traspaso de inventario.");
    return;
  }
  await loadData();
  showToast(`Se envió el traspaso de inventario n.º ${transfer.id}.`);
}

async function receiveTransfer(transfer: StockTransfer, requestedLines?: Array<{lineId:number;quantity:number}>) {
  const lines = requestedLines || transfer.lines
    .filter((line) => line.dispatched_quantity > line.received_quantity)
    .map((line) => ({ lineId: line.id, quantity: line.dispatched_quantity - line.received_quantity }));
  if (!lines.length) return;
  const response = await fetch(`/api/stock-transfers/${transfer.id}/receive`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ lines })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "No se pudo recibir el traspaso de inventario.");
    return;
  }
  await loadData();
  showToast(`Se recibió el traspaso de inventario n.º ${transfer.id}.`);
}

async function cancelTransfer(transfer: StockTransfer) {
  if (!window.confirm(`¿Cancelar el traspaso de inventario n.º ${transfer.id}?`)) return;
  const response = await fetch(`/api/stock-transfers/${transfer.id}/cancel`, { method: "POST", credentials: "include" });
  if (!response.ok) {
    const data = await response.json();
    showToast(data.error || "No se pudo cancelar el traspaso de inventario.");
    return;
  }
  await loadData();
  showToast(`Se canceló el traspaso de inventario n.º ${transfer.id}.`);
}

async function refreshManagedCategories() {
  const [managedResponse, categoryResponse, categoryColorsResponse] = await Promise.all([
    fetch("/api/categories/manage", { credentials: "include" }),
    fetch("/api/categories", { credentials: "include" }),
    fetch("/api/categories/colors", { credentials: "include" })
  ]);
  if (!managedResponse.ok || !categoryResponse.ok || !categoryColorsResponse.ok) {
    throw new Error("No se pudieron cargar las categorías y sus colores.");
  }
  const categoryColorPayload: unknown = await categoryColorsResponse.json();
  if (!Array.isArray(categoryColorPayload) || !categoryColorPayload.every((entry) =>
    entry && typeof entry === "object" && typeof entry.name === "string" &&
    typeof entry.color === "string" && /^#[0-9a-f]{6}$/i.test(entry.color)
  )) {
    throw new Error("El servidor devolvió colores de categorías no válidos.");
  }
  managedCategories.value = await managedResponse.json();
  categories.value = await categoryResponse.json();
  categoryColors.value = categoryColorPayload;
  categoryColorsError.value = "";
  selectedCategoryIds.value = selectedCategoryIds.value.filter((id) =>
    managedCategories.value.some((category) => category.id === id && category.active === 1)
  );
}

async function openCategoryManager() {
  try {
    await refreshManagedCategories();
    selectedCategoryIds.value = [];
    categoryManagerOpen.value = true;
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudieron cargar las categorías.");
  }
}

function editCategory(category?: ManagedCategory) {
  categoryForm.value = category
    ? { id: category.id, name: category.name, color: category.color }
    : { id: null, name: "", color: "#9e9e9e" };
}

async function saveCategory() {
  const editingId = categoryForm.value.id;
  const previousName = managedCategories.value.find((category) => category.id === editingId)?.name;
  try {
    const response = await fetch(editingId ? `/api/categories/${editingId}` : "/api/categories", {
      method: editingId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ name: categoryForm.value.name, color: categoryForm.value.color })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      showToast(data.error || "No se pudo guardar la categoría.");
      return;
    }
    await refreshManagedCategories();
    if (previousName && activeCategory.value === previousName) activeCategory.value = data.name;
    editCategory();
    showToast(editingId ? "Categoría actualizada." : "Categoría creada.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo guardar la categoría.");
    return;
  }
}

async function deleteCategory(category: ManagedCategory) {
  if (!window.confirm(`¿Eliminar definitivamente la categoría "${category.name}"? Esta acción no se puede deshacer.`)) return;
  try {
    const response = await fetch(`/api/categories/${category.id}`, { method: "DELETE", credentials: "include" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      showToast(data.error || "No se pudo eliminar la categoría.");
      return;
    }
    await refreshManagedCategories();
    if (activeCategory.value === category.name) activeCategory.value = "All";
    showToast("Se eliminó la categoría.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo eliminar la categoría.");
  }
}

async function archiveSelectedCategories() {
  const categoriesToArchive = selectedArchivableCategories.value;
  if (categoryArchiveBusy.value || categoriesToArchive.length === 0) return;
  const names = categoriesToArchive.map((category) => category.name).join(", ");
  if (!window.confirm(`¿Retirar ${categoriesToArchive.length} categoría(s)?\n${names}`)) return;
  categoryArchiveBusy.value = true;
  try {
    const response = await fetch("/api/categories/archive", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ categoryIds: categoriesToArchive.map((category) => category.id) })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      showToast(data.error || "No se pudieron retirar las categorías.");
      return;
    }
    selectedCategoryIds.value = [];
    await refreshManagedCategories();
    showToast(`Se retiraron ${categoriesToArchive.length} categoría(s).`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudieron retirar las categorías.");
  } finally {
    categoryArchiveBusy.value = false;
  }
}

async function restoreCategory(category: ManagedCategory) {
  try {
    const response = await fetch(`/api/categories/${category.id}/restore`, {
      method: "POST",
      credentials: "include"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      showToast(data.error || "No se pudo restaurar la categoría.");
      return;
    }
    await refreshManagedCategories();
    showToast(`Se restauró "${category.name}".`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo restaurar la categoría.");
  }
}

function editEmployee(employee?: Employee) {
  employeeForm.value = employee
    ? {
      id: employee.id,
      name: employee.name,
      username: employee.username,
      email: employee.email || "",
      initialEmail: employee.email || "",
      emailVerifiedAt: employee.emailVerifiedAt || null,
      role: employee.role,
      accessRoleId: employee.accessRoleId,
      password: "",
      pin: "",
      loginPin: "",
      clearLoginPin: false,
      loginPinConfigured: employee.loginPinConfigured === 1,
      active: employee.active === 1,
      storeIds: employee.storeIds.length ? [...employee.storeIds] : [selectedStoreId.value || 1]
    }
    : {
      id: null,
      name: "",
      username: "",
      email: "",
      initialEmail: "",
      emailVerifiedAt: null,
      role: "cashier",
      accessRoleId: null,
      password: "",
      pin: "",
      loginPin: "",
      clearLoginPin: false,
      loginPinConfigured: false,
      active: true,
      storeIds: [selectedStoreId.value || 1]
    };
  employeeFormOpen.value = true;
}

function setEmployeeAccessRole(choice: string) {
  if (choice === "admin" || choice === "manager" || choice === "cashier") {
    employeeForm.value.role = choice;
    employeeForm.value.accessRoleId = null;
    if (choice !== "cashier") {
      employeeForm.value.loginPin = "";
      employeeForm.value.clearLoginPin = false;
    }
    return;
  }
  const customRole = roleActionSettings.value.customRoles.find((role) => role.id === choice);
  if (!customRole) return;
  employeeForm.value.role = customRole.baseRole;
  employeeForm.value.accessRoleId = customRole.id;
  if (customRole.baseRole !== "cashier") {
    employeeForm.value.loginPin = "";
    employeeForm.value.clearLoginPin = false;
  }
}

function employeeAccessRoleLabel() {
  return roleActionSettings.value.customRoles.find((role) => role.id === employeeForm.value.accessRoleId)?.name
    || roleLabel(employeeForm.value.role);
}

function toggleEmployeeStore(storeId:number) {
  const storeIds = employeeForm.value.storeIds;
  employeeForm.value.storeIds = storeIds.includes(storeId)
    ? storeIds.filter((candidate) => candidate !== storeId)
    : [...storeIds, storeId];
}

async function saveEmployee() {
  const id = employeeForm.value.id;
  const { name, username, email, role, accessRoleId, password, pin, loginPin, clearLoginPin, active, storeIds } = employeeForm.value;
  const response = await fetch(id ? `/api/users/${id}` : "/api/users", {
    method: id ? "PUT" : "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ name, username, email, role, accessRoleId, password, pin, loginPin, clearLoginPin, active, storeIds })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "No se pudo guardar el empleado.");
    return;
  }
  employeeFormOpen.value = false;
  const usersResponse = await fetch("/api/users", { credentials: "include" });
  if (usersResponse.ok) users.value = await usersResponse.json();
  showToast(id ? "Empleado actualizado." : "Empleado creado.");
}

function editDiscount(rule?: DiscountRule) {
  discountDefinitionForm.value = rule
    ? {
      id: rule.id,
      name: rule.name,
      discountType: rule.discountType,
      value: rule.value === null ? "" : String(rule.value),
      restricted: rule.restricted,
      allStores: rule.storeIds.length === 0,
      storeIds: [...rule.storeIds]
    }
    : {
      id: null,
      name: "",
      discountType: "percentage",
      value: "",
      restricted: false,
      allStores: true,
      storeIds: []
    };
  discountFormOpen.value = true;
}

function toggleDiscountStore(storeId: number) {
  const selected = discountDefinitionForm.value.storeIds;
  discountDefinitionForm.value.storeIds = selected.includes(storeId)
    ? selected.filter((id) => id !== storeId)
    : [...selected, storeId];
}

async function saveDiscount() {
  const form = discountDefinitionForm.value;
  const value = form.value.trim() ? Number(form.value) : null;
  if (value !== null && !Number.isFinite(value)) {
    showToast("Ingresa un valor de descuento válido.");
    return;
  }
  if (!form.allStores && form.storeIds.length === 0) {
    showToast("Selecciona al menos una sucursal o elige todas las sucursales.");
    return;
  }
  const editing = form.id !== null;
  try {
    const response = await fetch(editing ? `/api/discounts/${form.id}` : "/api/discounts", {
      method: editing ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        name: form.name,
        discountType: form.discountType,
        value,
        restricted: form.restricted,
        storeIds: form.allStores ? [] : form.storeIds
      })
    });
    const data: unknown = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = isObjectRecord(data) && typeof data.error === "string" ? data.error : "No se pudo guardar el descuento.";
      throw new Error(message);
    }
    if (!isDiscountRule(data)) throw new Error("El servidor devolvió un descuento no válido.");
    discounts.value = editing
      ? discounts.value.map((rule) => rule.id === data.id ? data : rule)
      : [...discounts.value, data].sort((left, right) => left.name.localeCompare(right.name));
    discountsError.value = "";
    discountFormOpen.value = false;
    showToast(editing ? "Descuento actualizado." : "Descuento creado.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo guardar el descuento.");
  }
}

async function toggleDiscountStatus(rule: DiscountRule) {
  try {
    const response = await fetch(`/api/discounts/${rule.id}/status`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ active: rule.active !== 1 })
    });
    const data: unknown = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = isObjectRecord(data) && typeof data.error === "string" ? data.error : "No se pudo cambiar el estado del descuento.";
      throw new Error(message);
    }
    if (!isObjectRecord(data) || data.id !== rule.id || typeof data.active !== "boolean") {
      throw new Error("El servidor devolvió un estado de descuento no válido.");
    }
    discounts.value = discounts.value.map((candidate) => candidate.id === rule.id
      ? { ...candidate, active: data.active ? 1 : 0 }
      : candidate);
    showToast(data.active ? "Descuento activado." : "Descuento desactivado.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo cambiar el estado del descuento.");
  }
}

async function archiveDiscounts(discountIds: number[]) {
  const ids = [...new Set(discountIds)];
  if (ids.length === 0) return;
  try {
    const response = await fetch("/api/discounts/archive", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ discountIds: ids })
    });
    const data: unknown = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = isObjectRecord(data) && typeof data.error === "string"
        ? data.error
        : "No se pudieron retirar los descuentos.";
      throw new Error(message);
    }
    if (!isObjectRecord(data) || !Array.isArray(data.archivedIds) ||
      data.archivedIds.length !== ids.length ||
      !ids.every((id) => data.archivedIds.includes(id))) {
      throw new Error("El servidor devolvió una lista de descuentos retirada no válida.");
    }
    const archivedIds = new Set(ids);
    discounts.value = discounts.value.map((discount) =>
      archivedIds.has(discount.id) ? { ...discount, active: 0 } : discount
    );
    showToast(`Se retiraron ${ids.length} descuento(s).`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudieron retirar los descuentos.");
  }
}

async function toggleEmployeeStatus(employee: Employee) {
  const active = employee.active !== 1;
  const action = active ? "activate" : "deactivate";
  if (!window.confirm(`¿${action === "activate" ? "Activar" : "Desactivar"} a ${employee.name}?`)) return;
  const response = await fetch(`/api/users/${employee.id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({
      name: employee.name,
      username: employee.username,
      role: employee.role,
      active,
      storeIds: employee.storeIds
    })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || `No se pudo ${action === "activate" ? "activar" : "desactivar"} al empleado.`);
    return;
  }
  const usersResponse = await fetch("/api/users", { credentials: "include" });
  if (usersResponse.ok) users.value = await usersResponse.json();
  showToast(`Empleado ${active ? "activado" : "desactivado"}.`);
}

async function setEmployeesStatus(employeeIds: number[], active: boolean) {
  const ids = [...new Set(employeeIds)];
  if (ids.length === 0) return;
  const action = active ? "activar" : "desactivar";
  if (!window.confirm(`¿${active ? "Activar" : "Desactivar"} ${ids.length} empleados seleccionados?`)) return;

  try {
    const response = await fetch("/api/users/bulk-status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ employeeIds: ids, active })
    });
    const data: unknown = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = isObjectRecord(data) && typeof data.error === "string"
        ? data.error
        : `No se pudieron ${action} los empleados seleccionados.`;
      throw new Error(message);
    }
    if (
      !isObjectRecord(data) ||
      data.active !== active ||
      !Array.isArray(data.employeeIds) ||
      data.employeeIds.length !== ids.length ||
      !ids.every((id) => data.employeeIds.includes(id))
    ) {
      throw new Error("El servidor devolvió una actualización de empleados no válida.");
    }

    const selectedIds = new Set(ids);
    users.value = users.value.map((employee) =>
      selectedIds.has(employee.id) ? { ...employee, active: active ? 1 : 0 } : employee
    );
    showToast(`${ids.length} empleado(s) ${active ? "activado(s)" : "desactivado(s)"}.`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : `No se pudieron ${action} los empleados seleccionados.`);
  }
}

function startRefund(sale: Sale) {
  const quantities = Object.fromEntries(sale.lines.map((line) => [
    line.saleLineId,
    Math.max(0, line.quantity - line.refundedQuantity)
  ]));
  refundSaleSelection.value = sale;
  refundQuantities.value = quantities;
  refundPaymentAmountsDirty.value = false;
  refundPaymentAmounts.value = defaultRefundPaymentAmounts(sale, selectedRefundAmount(sale, quantities));
}

async function submitRefund() {
  const sale = refundSaleSelection.value;
  if (!sale || refundSubmitting.value) return;
  const refundCurrency = sale.currency;
  const lines = sale.lines.map((line) => ({
    saleLineId: line.saleLineId,
    quantity: Number(refundQuantities.value[line.saleLineId] || 0)
  })).filter((line) => line.quantity > 0);
  if (!lines.length) {
    showToast("Selecciona la cantidad que se va a reembolsar.");
    return;
  }
  const refundPayments = refundPaymentOptions.value.map(({ code }) => ({
    method: code,
    amount: refundPaymentAmounts.value[code]
  })).filter((payment) => payment.amount > 0);
  const validatedRefundPayments = validateRefundPaymentAllocations(
    refundPayments,
    refundAmountPreview.value,
    new Set(refundPaymentOptions.value.map(({ code }) => code))
  );
  if (!validatedRefundPayments.ok) {
    showToast(validatedRefundPayments.error);
    return;
  }
  refundSubmitting.value = true;
  try {
    const response = await fetch(`/api/sales/${sale.id}/refund`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ lines, refundPayments: validatedRefundPayments.value })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not refund sale");
    refundSaleSelection.value = null;
    await loadData();
    showToast(`Reembolso procesado: ${money(data.refundAmount, refundCurrency)}.`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo procesar el reembolso.");
  } finally {
    refundSubmitting.value = false;
  }
}

async function saveCustomer() {
  const name = customerForm.value.name.trim();
  if (name.length < 2) {
    showToast("Ingresa un nombre de cliente válido.");
    return;
  }
  const editing = customerForm.value.id !== null;
  const response = await fetch(editing ? `/api/customers/${customerForm.value.id}` : "/api/customers", {
    method: editing ? "PUT" : "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(customerForm.value)
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "No se pudo guardar el cliente.");
    return;
  }
  customerFormOpen.value = false;
  customerForm.value = {
    id: null, name: "", phone: "", email: "", customerCode: "",
    address: "", city: "", state: "", postalCode: "", country: "", note: ""
  };
  await loadData();
  showToast(editing ? "Cliente actualizado." : "Cliente creado.");
}

function editCustomer(customer?: typeof customers.value[number]) {
  customerOpen.value = false;
  customerForm.value = customer
    ? {
      id: customer.id, name: customer.name, phone: customer.phone, email: customer.email,
      customerCode: customer.customerCode, address: customer.address, city: customer.city,
      state: customer.state, postalCode: customer.postalCode, country: customer.country, note: customer.note
    }
    : {
      id: null, name: "", phone: "", email: "", customerCode: "",
      address: "", city: "", state: "", postalCode: "", country: "", note: ""
    };
  customerFormOpen.value = true;
}

async function deleteCustomer(customer: {id:number;name:string}) {
  if (!window.confirm(`¿Archivar al cliente "${customer.name}"?`)) return;
  const response = await fetch(`/api/customers/${customer.id}`, { method: "DELETE", credentials: "include" });
  if (!response.ok) {
    const data = await response.json();
    showToast(data.error || "No se pudo archivar el cliente.");
    return;
  }
  await loadData();
  showToast("Se archivó el cliente.");
}

async function importCustomersCsv(file: File) {
  if (customerImportLoading.value) return;
  if (!canPerformAction("import_customers")) {
    showToast("No tienes permiso para importar clientes.");
    return;
  }
  customerImportLoading.value = true;
  try {
    const table = parseInventoryCsv(await file.text());
    const column = (aliases: string[]) => table.headers.findIndex((header) =>
      aliases.includes(normalizeInventoryImportText(header))
    );
    const nameColumn = column(["nombre", "nombre completo", "name", "customer", "cliente"]);
    const phoneColumn = column(["telefono", "tel", "phone", "telephone", "celular", "mobile"]);
    const emailColumn = column(["correo", "correo electronico", "email", "e-mail"]);
    const customerCodeColumn = column(["codigo de cliente", "codigo cliente", "customer code", "customercode", "customer_code", "code"]);
    const addressColumn = column(["direccion", "domicilio", "address", "street"]);
    const cityColumn = column(["ciudad", "city"]);
    const stateColumn = column(["estado", "state", "region"]);
    const postalCodeColumn = column(["codigo postal", "postal code", "postalcode", "postal_code", "zip", "zip code"]);
    const countryColumn = column(["pais", "country"]);
    const noteColumn = column(["nota", "notes", "note"]);
    if (nameColumn < 0) throw new Error("El CSV debe incluir una columna de nombre (name o nombre).");
    const importedRows = table.records.map((record) => {
      if (record.values.length !== table.headers.length) {
        throw new Error(`La fila ${record.recordNumber} no tiene el mismo número de celdas que los encabezados.`);
      }
      return {
        name: record.values[nameColumn] || "",
        phone: phoneColumn < 0 ? "" : record.values[phoneColumn] || "",
        email: emailColumn < 0 ? "" : record.values[emailColumn] || "",
        customerCode: customerCodeColumn < 0 ? "" : record.values[customerCodeColumn] || "",
        address: addressColumn < 0 ? "" : record.values[addressColumn] || "",
        city: cityColumn < 0 ? "" : record.values[cityColumn] || "",
        state: stateColumn < 0 ? "" : record.values[stateColumn] || "",
        postalCode: postalCodeColumn < 0 ? "" : record.values[postalCodeColumn] || "",
        country: countryColumn < 0 ? "" : record.values[countryColumn] || "",
        note: noteColumn < 0 ? "" : record.values[noteColumn] || ""
      };
    });
    const response = await fetch("/api/customers/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ customers: importedRows })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "No se pudieron importar los clientes.");
    await loadData();
    showToast(`Se importaron ${result.imported} clientes; los puntos existentes no se modificaron.`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo importar el archivo de clientes.");
  } finally {
    customerImportLoading.value = false;
  }
}

function handleCustomerCsvInput(event: Event) {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  const file = input.files?.[0];
  if (file) void importCustomersCsv(file);
  input.value = "";
}

function editStore(store?: {id:number;name:string;address:string}) {
  storeForm.value = store
    ? { id: store.id, name: store.name, address: store.address }
    : { id: null, name: "", address: "" };
  storeFormOpen.value = true;
}

async function saveStore() {
  const editing = storeForm.value.id !== null;
  const response = await fetch(editing ? `/api/stores/${storeForm.value.id}` : "/api/stores", {
    method: editing ? "PUT" : "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(storeForm.value)
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "No se pudo guardar la sucursal.");
    return;
  }
  storeFormOpen.value = false;
  storeForm.value = { id: null, name: "", address: "" };
  await loadData();
  showToast(editing ? "Sucursal actualizada." : "Sucursal creada.");
}

async function archiveStore(store: {id:number;name:string}) {
  if (!window.confirm(`¿Archivar la sucursal "${store.name}"?`)) return;
  const response = await fetch(`/api/stores/${store.id}`, { method: "DELETE", credentials: "include" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    showToast(data.error || "No se pudo archivar la sucursal.");
    return;
  }
  await loadData();
  showToast("Se archivó la sucursal.");
}

async function openShift() {
  if (shiftOpeningCash.value === null || !Number.isFinite(shiftOpeningCash.value) || shiftOpeningCash.value < 0) {
    showToast("Ingresa un monto válido para abrir el turno.");
    return;
  }
  shiftOpenSaving.value = true;
  try {
    const response = await fetch("/api/shifts/open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ openingCash: shiftOpeningCash.value })
    });
    const data = await response.json();
    if (!response.ok) {
      showToast(data.error || "No se pudo abrir el turno.");
      return;
    }
    closedShiftReceipt.value = null;
    await refreshShiftStatus();
    if (authUser.value?.posMode) activeView.value = "pos";
    showToast("Se abrió el turno.");
  } finally {
    shiftOpenSaving.value = false;
  }
}

async function closeShift() {
  if (shiftClosingCash.value === null || !Number.isFinite(shiftClosingCash.value) || shiftClosingCash.value < 0) {
    showToast("Ingresa el efectivo contado al cierre.");
    return;
  }
  if (shiftCloseDifference.value !== null && shiftCloseDifference.value !== 0 && !shiftCloseReason.value.trim()) {
    showToast("Describe el motivo del descuadre antes de cerrar el turno.");
    return;
  }
  if (!currentShift.value.shift) {
    showToast("No hay un turno abierto para cerrar.");
    return;
  }
  const shiftCurrency = currentShift.value.shift?.currency || systemCurrency.value;
  shiftCloseSaving.value = true;
  try {
    const response = await fetch("/api/shifts/close", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ closingCash: shiftClosingCash.value, closeReason: shiftCloseReason.value.trim() })
    });
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 400) {
        try {
          await refreshShiftStatus();
        } catch (error) {
          showToast(error instanceof Error ? error.message : "No se pudo actualizar el estado del turno.");
          return;
        }
      }
      showToast(data.error || "No se pudo cerrar el turno.");
      return;
    }
    const shift = data.shift as ClosedShiftReceipt["shift"] | undefined;
    const summary = data.summary as CashShiftSummary | undefined;
    if (!shift || typeof shift.id !== "number" || !summary ||
      typeof summary.expectedCash !== "number" || typeof summary.difference !== "number") {
      currentShift.value = { shift: null, summary: null, movements: [] };
      showToast("El turno se cerró, pero no se pudo preparar el comprobante. Consulta el detalle en Reportes de caja.");
      return;
    }
    closedShiftReceipt.value = { shift, summary };
    currentShift.value = { shift: null, summary: null, movements: [] };
    shiftOpeningCash.value = 0;
    shiftClosingCash.value = null;
    shiftCloseReason.value = "";
    showToast(`Turno cerrado · efectivo esperado: ${money(summary.expectedCash, shiftCurrency)} · diferencia: ${money(summary.difference, shiftCurrency)}.`);
  } finally {
    shiftCloseSaving.value = false;
  }
}

function clearCashShiftPrintMode() {
  document.body.classList.remove("cash-shift-printing");
}

function printCashShiftReceipt() {
  if (!currentShift.value.shift && !closedShiftReceipt.value) return;
  document.body.classList.add("cash-shift-printing");
  window.addEventListener("afterprint", clearCashShiftPrintMode, { once: true });
  void nextTick(() => window.print());
}

async function refreshShiftStatus() {
  const response = await fetch("/api/shifts/current", { credentials: "include" });
  if (!response.ok) throw new Error("No se pudo cargar el turno actual.");
  currentShift.value = await response.json();
}

async function saveCashMovement() {
  const { amount, type, reason } = cashMovementForm.value;
  if (amount === null || !Number.isFinite(amount) || amount <= 0) {
    showToast("Ingresa un monto válido para el movimiento de efectivo.");
    return;
  }
  const response = await fetch("/api/shifts/cash-movements", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ amount, type, reason })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "No se pudo registrar el movimiento de efectivo.");
    return;
  }
  cashMovementForm.value = { type: "cash_in", amount: null, reason: "" };
  await refreshShiftStatus();
  showToast(type === "cash_in" ? "Efectivo agregado a la caja." : "Efectivo retirado de la caja.");
}

async function askOfficeSystems() {
  officeQueryError.value = "";
  officeExportError.value = "";
  if (!officeQuestion.value.trim()) {
    officeQueryError.value = "Escribe una pregunta antes de consultar.";
    return;
  }
  if (!officeModel.value) {
    officeQueryError.value = officeModelError.value || "No hay un modelo de chat disponible en Centro de Control IA.";
    return;
  }
  if (selectedOfficeSources.value.length === 0) {
    officeQueryError.value = "Selecciona al menos una fuente de contexto.";
    return;
  }
  if (
    selectedOfficeOperations.value.some(officeOperationUsesStore) &&
    selectedOfficeStoreIds.value.length === 0
  ) {
    officeQueryError.value = "Selecciona al menos una sucursal para consultar las fuentes del POS.";
    return;
  }
  if (officeQuerySourceCount() > officeQuerySourceLimit) {
    officeQueryError.value = "La solicitud admite hasta 10 combinaciones de fuente y sucursal. Reduce las fuentes o sucursales.";
    return;
  }
  const question = officeQuestion.value.trim();
  const model = officeModel.value.trim();
  const section = activeView.value === "backoffice-ai" ? "backoffice-ai" as const : "integrations" as const;
  const selectedSourceKeys = [...selectedOfficeSources.value];
  const selectedStoreIds = [...selectedOfficeStoreIds.value];
  const selectedSourceParams = officeSourceParamsSnapshot();
  officeQueryLoading.value = true;
  officeQueryStage.value = "sources";
  let shouldScrollToAnswer = false;
  let structuredDataWarning = "";
  let structuredData: AiAnalysisDataRow[] | undefined;
  try {
    const sources = buildOfficeQuerySources();
    const contextKey = officeContextKey(model, sources);
    const previousTurns = officeConversationKey.value === contextKey
      ? officeConversationTurns.value
      : [];
    const branchCodes = selectedOfficeOperations.value.some(officeOperationUsesStore)
      ? selectedStoreIds
      : [];
    const salesSources = sources.filter((source) => {
      const selected = officeOperations.value.find((entry) =>
        entry.integration.id === source.integration_id &&
        entry.operation.id === source.operation_id
      );
      return selected?.integration.name === "POS Operaciones" &&
        selected.operation.id === "sales-daily";
    });
    for (const source of salesSources) {
      const preparationResponse = await fetch("/api/reports/daily/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          date: source.params.date,
          store_id: source.params.store_id
        })
      });
      const preparationData = await preparationResponse.json().catch(() => ({}));
      if (!preparationResponse.ok) {
        throw new Error(
          typeof preparationData.error === "string"
            ? `No se pudo preparar la fuente Ventas diarias: ${preparationData.error}`
            : `No se pudo preparar la fuente Ventas diarias (HTTP ${preparationResponse.status}).`
        );
      }
    }

    officeQueryStage.value = "thinking";
    const response = await fetch("/api/office-systems/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        model,
        question: buildOfficeQuestionPrompt(question, previousTurns, branchCodes),
        sources
      })
    });
    const data = await readOfficeQueryResponse(response);
    if (!response.ok) {
      throw new Error(typeof data.error === "string"
        ? data.error
        : `La consulta falló (HTTP ${response.status}).`);
    }
    const expectedSourceCounts = new Map<string, number>();
    for (const source of sources) {
      const key = JSON.stringify([source.integration_id, source.operation_id]);
      expectedSourceCounts.set(key, (expectedSourceCounts.get(key) || 0) + 1);
    }
    const returnedSourceCounts = new Map<string, number>();
    if (Array.isArray(data.sources)) {
      for (const source of data.sources) {
        const key = JSON.stringify([source?.integration_id, source?.operation_id]);
        returnedSourceCounts.set(key, (returnedSourceCounts.get(key) || 0) + 1);
      }
    }
    const returnedSourcesMatch = Array.isArray(data.sources) &&
      data.sources.length === sources.length &&
      [...expectedSourceCounts].every(([key, count]) => returnedSourceCounts.get(key) === count);
    if (
      typeof data.message !== "string" || !data.message.trim() ||
      !Number.isSafeInteger(data.report_id) ||
      !returnedSourcesMatch
    ) {
      throw new Error("La IA no confirmó el archivo del reporte y todas las fuentes seleccionadas.");
    }
    const unmatchedSources = [...sources];
    const answerSources = data.sources.map((source: OfficeAnswerSource) => {
      const sourceIndex = unmatchedSources.findIndex((requested) =>
        requested.integration_id === source.integration_id &&
        requested.operation_id === source.operation_id &&
        (!source.store_id || !requested.params.store_id || requested.params.store_id === source.store_id)
      );
      if (sourceIndex < 0) throw new Error("La respuesta de IA contiene una fuente no solicitada.");
      const [requested] = unmatchedSources.splice(sourceIndex, 1);
      return {
        ...source,
        ...(requested.params.store_id ? { store_id: requested.params.store_id } : {})
      };
    });
    if (section === "backoffice-ai") {
      try {
        const structuredResponse = await fetch("/api/office-systems/backoffice-data", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ sources })
        });
        const structuredPayload = await structuredResponse.json().catch(() => ({}));
        if (!structuredResponse.ok) {
          const details = isRecord(structuredPayload) && typeof structuredPayload.error === "string"
            ? ` ${structuredPayload.error}`
            : "";
          throw new Error(`HTTP ${structuredResponse.status}.${details}`);
        }
        structuredData = readBackOfficeDataRows(structuredPayload, sources) || undefined;
        if (!structuredData?.length) {
          throw new Error("El servidor no devolvió datos tabulares válidos.");
        }
      } catch (error) {
        const details = error instanceof Error ? error.message : "Error desconocido.";
        structuredDataWarning =
          `La consulta se completó, pero el servidor POS no devolvió datos estructurados para exportar a CSV/XLSX (${details}).`;
      }
    }
    const answer = {
      message: data.message,
      model: data.model || model,
      reportId: data.report_id,
      savedAt: typeof data.saved_at === "string" ? data.saved_at : new Date().toISOString(),
      question,
      sources: answerSources,
      section,
      storeIds: selectedStoreIds,
      querySources: sources,
      structuredData
    };
    const conversation = [
      ...previousTurns,
      { role: "user" as const, content: question },
      { role: "assistant" as const, content: answer.message }
    ].slice(-6);
    officeConversationKey.value = contextKey;
    officeConversationTurns.value = conversation;
    officeAnswer.value = answer;
    officeHistory.value = [{
      id: newOfficeItemId(),
      question,
      answer: answer.message,
      model: answer.model,
      reportId: answer.reportId,
      savedAt: answer.savedAt,
      sources: answer.sources,
      structuredData: answer.structuredData,
      section,
      sourceKeys: selectedSourceKeys,
      storeIds: selectedStoreIds,
      sourceParams: selectedSourceParams,
      querySources: sources,
      contextKey,
      conversation
    }, ...officeHistory.value].slice(0, 20);
    persistOfficeLibrary();
    officeExportError.value = structuredDataWarning;
    shouldScrollToAnswer = true;
  } catch (error) {
    officeQueryError.value = error instanceof Error ? error.message : "No se pudo completar la consulta.";
  } finally {
    officeQueryLoading.value = false;
    officeQueryStage.value = "sources";
  }
  if (shouldScrollToAnswer) {
    await nextTick();
    const answerElement = officeAnswerElement.value;
    if (answerElement && typeof answerElement.scrollIntoView === "function") {
      answerElement.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start"
      });
    }
  }
}

function officeAnswerExportRecord(answer: NonNullable<typeof officeAnswer.value>): AiAnalysisExportRecord {
  const section = answer.section === "backoffice-ai" ? "IA Back Office" : "Asistente de IA";
  const sourceRecords = answer.sources.map((source, index) => ({
    id: source.id,
    integration: source.integration,
    operation: source.operation,
    storeId: source.store_id || answer.querySources[index]?.params.store_id,
    params: answer.querySources[index]?.params || {}
  }));
  const storeNames = answer.storeIds.map((storeId) => {
    const store = stores.value.find((entry) => officeStoreCode(entry.id) === storeId);
    return store ? `${store.name} (${storeId})` : storeId;
  });
  return {
    reportId: answer.reportId,
    section,
    title: answer.question.slice(0, 160) || "Reporte POS contextual",
    question: answer.question,
    model: answer.model,
    generatedAt: answer.savedAt,
    analysis: answer.message,
    structuredData: answer.structuredData,
    context: {
      sucursales: storeNames,
      consultas: answer.querySources.map((source) => ({
        integracion: source.integration_id,
        operacion: source.operation_id,
        parametros: source.params
      }))
    },
    sources: sourceRecords
  };
}

async function exportForecastAnalysis(format: AiAnalysisExportFormat) {
  if (!forecastAiExportRecord.value) return;
  await exportAiAnalysis(forecastAiExportRecord.value, format);
}

async function exportOfficeAnswer(format: AiAnalysisExportFormat) {
  if (!officeAnswer.value) return;
  await exportAiAnalysis(officeAnswerExportRecord(officeAnswer.value), format);
}

async function exportAiAnalysis(record: AiAnalysisExportRecord, format: AiAnalysisExportFormat) {
  officeExportError.value = "";
  officeExporting.value = format;
  try {
    const sectionSlug = record.section.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

    let blob: Blob;
    let filename: string;
    if (format === "json") {
      blob = new Blob([serializeAiAnalysisJson(record)], { type: "application/json;charset=utf-8" });
      filename = `pos-ai-${sectionSlug}-${record.reportId}.json`;
    } else if (format === "csv") {
      blob = new Blob([serializeAiAnalysisCsv(record)], { type: "text/csv;charset=utf-8" });
      filename = `pos-ai-${sectionSlug}-${record.reportId}.csv`;
    } else if (format === "xlsx") {
      blob = new Blob([createAiAnalysisXlsx(record)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      });
      filename = `pos-ai-${sectionSlug}-${record.reportId}.xlsx`;
    } else {
      const response = await fetch("/api/office-systems/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          title: record.title,
          content: formatAiAnalysisForExport(record, format),
          sources: buildAiAnalysisSourceReferences(record),
          format
        })
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || `No se pudo exportar el reporte (HTTP ${response.status}).`);
      }
      blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") || "";
      filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] ||
        `pos-ai-${sectionSlug}-${record.reportId}.${format}`;
    }

    downloadBlob(blob, filename);
  } catch (error) {
    officeExportError.value = error instanceof Error ? error.message : "No se pudo exportar el reporte.";
  } finally {
    officeExporting.value = null;
  }
}

async function configurePosIntegration() {
  officeSetupError.value = "";
  officeSetupMessage.value = "";
  officeSetupLoading.value = true;
  try {
    const response = await fetch("/api/office-systems/configure-pos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({})
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `No se pudo configurar la conexión (HTTP ${response.status}).`);
    const successMessage = data.created
      ? "Conexión POS registrada automáticamente. Las fuentes ya están disponibles."
      : "La conexión POS ya estaba configurada. Las fuentes se actualizaron.";
    await loadData();
    officeSetupMessage.value = officeOperations.value.length > 0
      ? successMessage
      : `Conexión registrada, pero no se cargaron las operaciones. ${officeSourceError || "Comprueba la conexión e inténtalo de nuevo."}`;
  } catch (error) {
    officeSetupError.value = error instanceof Error ? error.message : "No se pudo configurar la conexión con IA.";
  } finally {
    officeSetupLoading.value = false;
  }
}

async function exportData(format: "csv" | "json" = "csv") {
  const csvRoutes: Record<string, string> = {
    pos: "/api/exports/sales/csv",
    receipts: "/api/exports/sales/csv",
    items: "/api/exports/products/csv",
    purchasing: "/api/exports/inventory-movements/csv",
    stores: "/api/exports/stores/csv",
    customers: "/api/exports/customers/csv",
    employees: "/api/exports/users/csv",
    reports: "/api/exports/sales/csv",
    shifts: "/api/exports/sales/csv",
    integrations: "/api/exports/audit/csv",
    "back-office": "/api/exports/customers/csv"
  };
  const jsonRoutes: Record<string, string> = {
    pos: "/api/exports/sales/json",
    receipts: "/api/exports/sales/json",
    reports: "/api/exports/sales/json",
    items: "/api/exports/products/json"
  };
  const route = format === "csv" ? csvRoutes[activeView.value] : jsonRoutes[activeView.value];
  if (!route) return;
  try {
    const response = await fetch(route, { credentials: "include" });
    if (!response.ok) throw new Error("No se pudieron exportar los datos.");
    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename=\"([^\"]+)\"/);
    downloadBlob(blob, match?.[1] || `pandemana-${activeView.value}.${format}`);
    showToast("Se descargó la exportación.");
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo exportar.");
  }
}

async function generateDailyReport() {
  try {
    const response = await fetch("/api/reports/daily/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ date: reportDate.value, store_id: reportStoreId.value })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not generate report");
    showToast(`Se generó el reporte: ${data.file_name}.`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "No se pudo generar el reporte.");
  }
}

function clearInventoryImportPreview() {
  inventoryImportPreviewRows.value = [];
  inventoryImportSummary.value = null;
  inventoryImportFingerprint.value = "";
  inventoryImportPage.value = 0;
}

async function handleInventoryImportFile(event: Event) {
  const fileInput = event.target as HTMLInputElement;
  const file = fileInput.files?.[0];
  fileInput.value = "";
  if (!file) return;
  inventoryImportError.value = "";
  inventoryImportNotice.value = "";
  clearInventoryImportPreview();
  inventoryImportHeaders.value = [];
  inventoryImportCsv.value = "";
  inventoryImportFileName.value = "";
  if (!file.name.toLocaleLowerCase().endsWith(".csv")) {
    inventoryImportError.value = "Selecciona un archivo CSV UTF-8. Puedes guardar una hoja de Excel como CSV.";
    return;
  }
  if (file.size > 1_000_000) {
    inventoryImportError.value = "El archivo supera el límite de 1 MB.";
    return;
  }
  try {
    const csv = await file.text();
    const { headers } = parseInventoryCsv(csv);
    inventoryImportCsv.value = csv;
    inventoryImportFileName.value = file.name;
    inventoryImportHeaders.value = headers;
    inventoryImportMapping.value = suggestInventoryImportMapping(headers);
    inventoryImportNotice.value = "Revisa las columnas sugeridas; el inventario no cambia hasta confirmar la importación.";
  } catch (error) {
    inventoryImportError.value = error instanceof Error ? error.message : "No se pudo leer el archivo CSV.";
  }
}

function handleInventoryImportMappingChange() {
  clearInventoryImportPreview();
  inventoryImportError.value = "";
}

function downloadInventoryImportTemplate() {
  const blob = new Blob(["\uFEFFsku,producto,categoria,precio,existencias\r\n"], { type: "text/csv;charset=utf-8" });
  downloadBlob(blob, "plantilla-inventario.csv");
}

function inventoryImportHeadersValue() {
  return encodeURIComponent(JSON.stringify(inventoryImportMapping.value));
}

async function suggestInventoryImportMappingWithAi() {
  inventoryImportError.value = "";
  inventoryImportNotice.value = "";
  if (!inventoryImportHeaders.value.length) {
    inventoryImportError.value = "Carga un archivo CSV antes de pedir sugerencias.";
    return;
  }
  inventoryImportBusy.value = true;
  try {
    if (!officeModel.value) await loadOfficeData();
    if (!officeModel.value) throw new Error(officeModelError.value || "No hay un modelo de IA disponible.");
    const response = await fetch("/api/inventory-import/suggest-mapping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ headers: inventoryImportHeaders.value, model: officeModel.value })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `No se pudieron sugerir columnas (HTTP ${response.status}).`);
    const mapping = data.mapping as InventoryImportMapping | undefined;
    if (!mapping || inventoryImportFields.some((field) =>
      typeof mapping[field.key] !== "string" ||
      (mapping[field.key] && !inventoryImportHeaders.value.includes(mapping[field.key]))
    )) {
      throw new Error("La respuesta de IA contiene un mapeo inválido.");
    }
    inventoryImportMapping.value = { ...mapping };
    clearInventoryImportPreview();
    inventoryImportNotice.value = "Sugerencia aplicada. Revisa cada columna y genera la vista previa; la IA solo recibió los encabezados.";
  } catch (error) {
    inventoryImportError.value = error instanceof Error ? error.message : "No se pudo contactar a la IA.";
  } finally {
    inventoryImportBusy.value = false;
  }
}

async function previewInventoryImport() {
  inventoryImportError.value = "";
  inventoryImportNotice.value = "";
  clearInventoryImportPreview();
  if (!inventoryImportCsv.value) {
    inventoryImportError.value = "Carga un archivo CSV antes de generar la vista previa.";
    return;
  }
  if (!inventoryImportMapping.value.name || !inventoryImportMapping.value.stock) {
    inventoryImportError.value = "Asigna las columnas de nombre y existencias.";
    return;
  }
  inventoryImportBusy.value = true;
  try {
    const response = await fetch("/api/inventory-import/preview", {
      method: "POST",
      headers: {
        "Content-Type": "text/csv",
        "X-Inventory-Import-Mapping": inventoryImportHeadersValue()
      },
      credentials: "include",
      body: inventoryImportCsv.value
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `No se pudo generar la vista previa (HTTP ${response.status}).`);
    inventoryImportPreviewRows.value = data.rows;
    inventoryImportSummary.value = data.summary;
    inventoryImportFingerprint.value = data.previewFingerprint;
    inventoryImportPage.value = 0;
    inventoryImportNotice.value = "Vista previa lista. Confirma los datos antes de aplicar cambios.";
  } catch (error) {
    inventoryImportError.value = error instanceof Error ? error.message : "No se pudo validar el archivo.";
  } finally {
    inventoryImportBusy.value = false;
  }
}

async function commitInventoryImport() {
  const summary = inventoryImportSummary.value;
  if (!summary || !inventoryImportFingerprint.value || summary.errors > 0) return;
  if (!window.confirm(
    `Se establecerán las existencias de las ${summary.total} filas incluidas en ${activeStore.value?.name || "la sucursal activa"}; los productos ausentes no cambiarán. ` +
    `Se crearán ${summary.toCreate} productos nuevos; los precios existentes se conservarán. ¿Continuar?`
  )) return;

  inventoryImportError.value = "";
  inventoryImportNotice.value = "";
  inventoryImportBusy.value = true;
  try {
    const response = await fetch("/api/inventory-import/commit", {
      method: "POST",
      headers: {
        "Content-Type": "text/csv",
        "X-Inventory-Import-Mapping": inventoryImportHeadersValue(),
        "X-Inventory-Import-Preview": inventoryImportFingerprint.value
      },
      credentials: "include",
      body: inventoryImportCsv.value
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `No se pudo aplicar la importación (HTTP ${response.status}).`);
    inventoryImportNotice.value =
      `Importación aplicada en ${data.storeName}: ${data.updated} actualizados y ${data.created} productos nuevos.`;
    inventoryImportCsv.value = "";
    inventoryImportFileName.value = "";
    inventoryImportHeaders.value = [];
    inventoryImportMapping.value = { name: "", stock: "", sku: "", price: "", category: "" };
    clearInventoryImportPreview();
    await loadData();
  } catch (error) {
    inventoryImportError.value = error instanceof Error ? error.message : "No se pudo aplicar la importación.";
  } finally {
    inventoryImportBusy.value = false;
  }
}

function handleBrowserOnline() {
  networkOnline.value = true;
  void refreshOfflineSales();
  void syncPendingOfflineSales();
}

function handleBrowserOffline() {
  networkOnline.value = false;
}

function handlePublicViewHashChange() {
  const nextIsLoginView = window.location.hash === "#landing-login";
  if (isLoginView.value === nextIsLoginView) return;
  isLoginView.value = nextIsLoginView;
  applySeoMetadata();
  void nextTick(() => document.getElementById("top")?.scrollTo({ top: 0, behavior: "smooth" }));
}

function applySeoMetadata() {
  if (typeof document === "undefined") return;
  let robots = "index, follow, max-image-preview:large";

  if (authUser.value) {
    document.title = "dinamicStation | Área de trabajo";
    setMetaTag("name", "description", "Área de trabajo privada de dinamicStation.");
    robots = "noindex, nofollow";
    setMetaTag("property", "og:title", document.title);
    setMetaTag("property", "og:description", "Área de trabajo privada de dinamicStation.");
    setMetaTag("name", "twitter:title", document.title);
    setMetaTag("name", "twitter:description", "Área de trabajo privada de dinamicStation.");
  } else if (isLoginView.value) {
    document.title = "Iniciar sesión | dinamicStation";
    setMetaTag("name", "description", "Accede a tu cuenta de dinamicStation para gestionar ventas, inventario y sucursales.");
    robots = "noindex, follow";
    setMetaTag("property", "og:title", document.title);
    setMetaTag("property", "og:description", "Accede a tu cuenta de dinamicStation para gestionar ventas, inventario y sucursales.");
    setMetaTag("name", "twitter:title", document.title);
    setMetaTag("name", "twitter:description", "Accede a tu cuenta de dinamicStation para gestionar ventas, inventario y sucursales.");
  } else {
    document.title = "Punto de venta e inventario para negocios | dinamicStation";
    setMetaTag("name", "description", "Controla ventas, inventario, clientes, empleados y sucursales con dinamicStation, un sistema de punto de venta en línea para administrar tu negocio.");
    setMetaTag("property", "og:title", document.title);
    setMetaTag("property", "og:description", "Controla ventas, inventario, clientes, empleados y sucursales con dinamicStation, un sistema de punto de venta en línea para administrar tu negocio.");
    setMetaTag("name", "twitter:title", document.title);
    setMetaTag("name", "twitter:description", "Controla ventas, inventario, clientes, empleados y sucursales con dinamicStation, un sistema de punto de venta en línea para administrar tu negocio.");
  }
  setMetaTag("name", "robots", robots);
  setMetaTag("name", "googlebot", robots);
  setMetaTag("property", "og:url", "https://posdinamic.ssaxxon.com/");
}

function setMetaTag(attribute: "name" | "property", key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute("content", content);
}

watch([authUser, selectedStoreId], () => {
  applySeoMetadata();
  offlineSyncAuthRequired.value = false;
  void refreshOfflineSales();
});
watch(() => loginForm.value.username, () => {
  if (loginMode.value === "cashier-pin") {
    loginError.value = "";
    scheduleCashierPinLogin();
  }
});

onMounted(() => {
  applySeoMetadata();
  installSaasFeatureNoticeInterceptor();
  window.addEventListener("hashchange", handlePublicViewHashChange);
  networkOnline.value = navigator.onLine;
  void loadData();
  void loadPublicSystemStatus();
  void refreshOfflineSales();
  notificationPollTimer = window.setInterval(() => {
    if (authUser.value) {
      void loadStoreNotifications();
      void refreshWorkspaceAccess();
    }
  }, 30000);
  offlineSyncPollTimer = window.setInterval(() => {
    if (networkOnline.value && pendingOfflineSales.value.length) void syncPendingOfflineSales();
  }, 30000);
  window.addEventListener("online", handleBrowserOnline);
  window.addEventListener("offline", handleBrowserOffline);
  window.addEventListener("focus", refreshWorkspaceAccess);
  window.addEventListener("afterprint", clearPrintedReceipt);
  window.addEventListener("android-pos-print-result", handleAndroidPrintResult);
});
onBeforeUnmount(() => {
  if (cashierPinLoginTimer !== null) window.clearTimeout(cashierPinLoginTimer);
  dismissSaasFeatureNotice();
  if (originalWindowFetch !== null) {
    window.fetch = originalWindowFetch;
    originalWindowFetch = null;
  }
  if (notificationPollTimer !== null) window.clearInterval(notificationPollTimer);
  if (offlineSyncPollTimer !== null) window.clearInterval(offlineSyncPollTimer);
  window.removeEventListener("online", handleBrowserOnline);
  window.removeEventListener("offline", handleBrowserOffline);
  window.removeEventListener("hashchange", handlePublicViewHashChange);
  window.removeEventListener("focus", refreshWorkspaceAccess);
  window.removeEventListener("afterprint", clearPrintedReceipt);
  window.removeEventListener("afterprint", clearCashShiftPrintMode);
  window.removeEventListener("android-pos-print-result", handleAndroidPrintResult);
  clearCashShiftPrintMode();
});
</script>

<template>
  <main v-if="!authUser" id="top" class="public-landing" :class="{ 'public-login-page': isLoginView }">
    <header class="landing-nav">
      <a class="landing-brand" :href="isLoginView ? '/' : '#top'" aria-label="dinamicStation">
        <svg class="landing-brand-mark" viewBox="0 0 36 36" aria-hidden="true" focusable="false">
          <rect x="5.5" y="5.5" width="25" height="25" rx="7"></rect>
          <path d="M12 24v-5m6 5V12m6 12v-8"></path>
        </svg>
        <span>dinamicStation <small>PUNTO DE VENTA Y GESTIÓN</small></span>
      </a>
      <nav v-if="!isLoginView" aria-label="Navegación de la página">
        <a href="#landing-features">Funciones</a>
        <a href="#landing-hardware">Hardware</a>
        <a href="#landing-businesses">Negocios</a>
        <a href="#landing-faq">Preguntas</a>
        <a class="landing-nav-cta" href="#landing-login">Iniciar sesión</a>
      </nav>
      <nav v-else aria-label="Navegación de inicio de sesión">
        <a class="landing-nav-cta login-home-link" href="/">Volver al inicio</a>
      </nav>
    </header>

    <div v-if="!isLoginView" class="landing-main">
      <section class="landing-intro">
        <p class="landing-eyebrow"><span class="landing-status-dot" :class="{ offline: !serviceOnline }"></span>{{ serviceOnline ? 'PLATAFORMA EN LÍNEA' : 'SISTEMA DE PUNTO DE VENTA' }}</p>
        <h1>Punto de venta e inventario<br><em>para tu negocio.</em></h1>
        <p class="landing-lead">Vende, administra tu inventario y conoce el movimiento de tus sucursales desde una sola plataforma. Menos tareas dispersas, más claridad para operar.</p>
        <div class="landing-feature-list">
          <article>
            <span class="landing-feature-icon">▣</span>
            <span><b>Ventas y atención</b><small>Cobra, aplica descuentos y consulta tus recibos.</small></span>
          </article>
          <article>
            <span class="landing-feature-icon">◫</span>
            <span><b>Inventario por sucursal</b><small>Controla existencias y registra movimientos.</small></span>
          </article>
          <article>
            <span class="landing-feature-icon">⌁</span>
            <span><b>Decisiones con información</b><small>Consulta reportes, equipo y clientes.</small></span>
          </article>
        </div>
        <div class="landing-system-note">
          <span class="landing-lock">✓</span>
          <span><b>Tu operación, con acceso controlado</b><small>Los permisos y las sucursales disponibles dependen de tu cuenta.</small></span>
        </div>
        <div class="landing-hero-actions">
          <a class="landing-hero-cta" href="#landing-login">Iniciar sesión <span aria-hidden="true">→</span></a>
          <a class="landing-hero-secondary" href="#landing-features">Explorar funciones</a>
        </div>
      </section>

      <section class="landing-visual" aria-label="Vista ilustrativa de la plataforma">
        <div class="landing-visual-glow"></div>
        <div class="landing-visual-window">
          <div class="landing-visual-topbar">
            <span class="landing-visual-brand"><i></i><i></i><i></i><b>Resumen operativo</b></span>
            <span class="landing-visual-period">VISTA GENERAL</span>
          </div>
          <div class="landing-visual-welcome">
            <div><small>DINAMICSTATION</small><h2>Todo en orden.</h2><p>Una vista clara para tu operación diaria.</p></div>
            <span class="landing-visual-mark" aria-hidden="true">✓</span>
          </div>
          <div class="landing-visual-metrics">
            <article><span>Ventas</span><b><i></i> En un solo lugar</b></article>
            <article><span>Inventario</span><b><i></i> Por sucursal</b></article>
            <article><span>Equipo</span><b><i></i> Acceso organizado</b></article>
          </div>
          <div class="landing-visual-chart">
            <div class="landing-chart-heading"><b>Actividad del negocio</b><span>POS · BACK OFFICE</span></div>
            <div class="landing-chart-bars" aria-hidden="true">
              <i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i>
            </div>
            <div class="landing-chart-axis"><span>VENTAS</span><span>INVENTARIO</span><span>REPORTES</span></div>
          </div>
        </div>
        <div class="landing-floating-note"><span>✦</span><div><b>Tu negocio conectado</b><small>Operación, equipo e inventario</small></div></div>
      </section>
    </div>

    <div v-else class="public-login-layout">
      <section class="public-login-aside">
        <p class="public-login-eyebrow"><span class="landing-status-dot" :class="{ offline: !serviceOnline }"></span> ACCESO SEGURO</p>
        <h1>Tu equipo,<br><em>listo para operar.</em></h1>
        <p>Entra a tu espacio de trabajo para continuar con las ventas y la gestión de tu negocio.</p>
        <div class="public-login-benefits">
          <span><i>✓</i> Acceso según tu perfil</span>
          <span><i>✓</i> Sucursales autorizadas</span>
          <span><i>✓</i> Punto de venta y gestión</span>
        </div>
      </section>
      <section id="landing-login" class="landing-login-card" aria-labelledby="landing-login-title">
        <div class="landing-login-brand">
          <svg class="landing-brand-mark" viewBox="0 0 36 36" aria-hidden="true" focusable="false">
            <rect x="5.5" y="5.5" width="25" height="25" rx="7"></rect>
            <path d="M12 24v-5m6 5V12m6 12v-8"></path>
          </svg>
          <span>dinamicStation</span>
        </div>
        <p class="landing-card-eyebrow">{{ authPanel === 'login' ? 'BIENVENIDO DE NUEVO' : 'ACCESO A DINAMICSTATION' }}</p>
        <h2 id="landing-login-title">{{ authPanel === 'login' ? 'Inicia sesión' : authPanel === 'register' ? 'Crea tu organización' : authPanel === 'recover' ? 'Recuperar acceso' : 'Verificar correo' }}</h2>
        <p class="landing-card-description">{{ authPanel === 'login' ? 'Ingresa con tu usuario o accede al punto de venta con tu PIN.' : 'Sigue los pasos para proteger el acceso a tu cuenta.' }}</p>
        <form v-if="authPanel === 'login'" class="landing-login-form" @submit.prevent="login()">
          <div v-if="!loginNeedsStoreSelection" class="login-mode-switch" role="group" aria-label="Tipo de inicio de sesión">
            <button type="button" :class="{ active: loginMode === 'account' }" @click="setLoginMode('account')">Usuario y contraseña</button>
            <button type="button" :class="{ active: loginMode === 'cashier-pin' }" @click="setLoginMode('cashier-pin')">Acceso rápido POS</button>
          </div>
          <label v-if="loginNeedsStoreSelection">
            <span>Sucursal autorizada</span>
            <BackOfficeSearchSelect
              v-model.number="loginForm.storeId"
              name="storeId"
              required
              :disabled="loginAvailableStores.length === 0"
              @change="loginStoreChanged"
            >
              <option :value="null" disabled>Selecciona una sucursal</option>
              <option
                v-for="store in loginAvailableStores"
                :key="store.id"
                :value="store.id"
              >{{ store.name }}</option>
            </BackOfficeSearchSelect>
          </label>
          <button v-if="loginNeedsStoreSelection" class="landing-recovery-link" type="button" @click="backToAccountCredentials">Volver a credenciales</button>
          <template v-if="loginMode === 'account'">
            <label>
              <span>Nombre de usuario</span>
              <input v-model="loginForm.username" type="text" name="username" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required :readonly="loginNeedsStoreSelection">
            </label>
            <label>
              <span>Contraseña</span>
              <input v-model="loginForm.password" type="password" name="password" autocomplete="current-password" required :readonly="loginNeedsStoreSelection">
            </label>
          </template>
          <template v-else>
            <label>
              <span>Nombre de usuario</span>
              <input v-model="loginForm.username" type="text" name="pinUsername" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required :readonly="loginNeedsStoreSelection">
            </label>
            <label>
              <span>PIN de acceso al POS</span>
              <input :value="cashierPin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="off" :readonly="loginNeedsStoreSelection" aria-label="PIN de acceso al POS" @input="updateCashierPin" required>
            </label>
            <div class="cashier-pin-pad" role="group" aria-label="Teclado numérico del PIN">
              <button v-for="digit in ['1','2','3','4','5','6','7','8','9']" :key="digit" type="button" :disabled="cashierPin.length >= 6 || loginNeedsStoreSelection" @click="addCashierPinDigit(digit)">{{ digit }}</button>
              <button class="pin-pad-utility" type="button" :disabled="loginNeedsStoreSelection" @click="clearCashierPin">Limpiar</button>
              <button type="button" :disabled="cashierPin.length >= 6 || loginNeedsStoreSelection" @click="addCashierPinDigit('0')">0</button>
              <button class="pin-pad-utility" type="button" aria-label="Borrar último dígito" :disabled="loginNeedsStoreSelection" @click="removeCashierPinDigit">Borrar</button>
            </div>
            <p class="pin-pad-hint">{{ loginNeedsStoreSelection ? 'El PIN fue validado. Selecciona la sucursal autorizada para continuar.' : 'Ingresa tu usuario y PIN de 4 a 6 dígitos usando el teclado o los botones.' }}</p>
          </template>
          <div v-if="loginError" class="landing-login-error-group">
            <p class="landing-error" role="alert">{{ loginError }}</p>
            <button
              v-if="terminalLimitSessions.length > 0"
              class="landing-terminal-sessions-toggle"
              type="button"
              :aria-expanded="showTerminalSessionOptions"
              aria-controls="landing-terminal-sessions"
              @click="showTerminalSessionOptions = !showTerminalSessionOptions"
            >
              {{ showTerminalSessionOptions ? 'Ocultar sesiones' : 'Cerrar otra sesión' }}
            </button>
          </div>
          <div
            v-if="showTerminalSessionOptions && terminalLimitSessions.length > 0"
            id="landing-terminal-sessions"
            class="landing-terminal-sessions"
            role="group"
            aria-label="Sesiones activas que puedes cerrar"
          >
            <p>Selecciona una sesión para cerrarla y continuar con este inicio de sesión:</p>
            <div v-for="session in terminalLimitSessions" :key="session.id" class="landing-terminal-session-row">
              <span>
                <b>{{ session.displayName }}</b>
                <small>{{ session.userName }} · {{ session.storeName || 'Sucursal' }}</small>
                <small>Última actividad: {{ session.lastSeenAt ? new Date(session.lastSeenAt).toLocaleString('es-MX') : 'No disponible' }}</small>
              </span>
              <button
                type="button"
                :disabled="Boolean(terminalRevokingSessionId)"
                @click="revokeTerminalAtLogin(session.id)"
              >
                {{ terminalRevokingSessionId === session.id ? 'Cerrando…' : 'Cerrar sesión' }}
              </button>
            </div>
          </div>
          <button class="landing-submit" type="submit" :disabled="loginSubmitting || (loginNeedsStoreSelection && loginAvailableStores.length === 0)">
            {{ loginSubmitting ? 'Verificando acceso…' : loginMode === 'cashier-pin' ? loginNeedsStoreSelection ? 'Entrar al punto de venta' : 'Validar PIN y continuar' : loginNeedsStoreSelection ? 'Continuar a mi sucursal' : 'Iniciar sesión' }} <span aria-hidden="true">→</span>
          </button>
          <template v-if="loginMode === 'account'">
            <button class="landing-recovery-link" type="button" @click="openPasswordRecovery">¿Olvidaste tu contraseña?</button>
            <button class="landing-recovery-link" type="button" @click="openEmailVerification">Verificar mi correo</button>
            <button class="landing-recovery-link" type="button" @click="openRegistration">Crear una organización</button>
          </template>
        </form>
        <form v-else-if="authPanel === 'recover' && recoveryStep !== 'done'" class="landing-login-form" @submit.prevent="recoveryStep === 'request' ? requestPasswordRecovery() : resetPasswordWithRecoveryCode()">
          <h3>Recuperar acceso</h3>
          <label>
            <span>Nombre de usuario</span>
            <input v-model="recoveryForm.username" type="text" name="recoveryUsername" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required :readonly="recoveryStep === 'reset'">
          </label>
          <label>
            <span>Correo registrado</span>
            <input v-model="recoveryForm.email" type="email" name="recoveryEmail" autocomplete="email" maxlength="254" required :readonly="recoveryStep === 'reset'">
          </label>
          <template v-if="recoveryStep === 'reset'">
            <label>
              <span>Código de 6 dígitos</span>
              <input v-model="recoveryForm.code" type="text" name="recoveryCode" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="one-time-code" required>
            </label>
            <label>
              <span>Nueva contraseña</span>
              <input v-model="recoveryForm.password" type="password" name="newPassword" minlength="12" maxlength="128" autocomplete="new-password" required>
            </label>
          </template>
          <p v-if="recoveryMessage" class="landing-service-message" role="status">{{ recoveryMessage }}</p>
          <p v-if="recoveryError" class="landing-error" role="alert">{{ recoveryError }}</p>
          <button v-if="recoveryStep === 'request'" class="landing-submit" type="submit" :disabled="recoverySubmitting">
            {{ recoverySubmitting ? 'Enviando…' : 'Enviar código' }} <span aria-hidden="true">→</span>
          </button>
          <button v-else class="landing-submit" type="submit" :disabled="recoverySubmitting">
            {{ recoverySubmitting ? 'Guardando…' : 'Cambiar contraseña' }} <span aria-hidden="true">→</span>
          </button>
          <button class="landing-recovery-link" type="button" @click="returnToLogin">Volver a iniciar sesión</button>
        </form>
        <div v-else-if="authPanel === 'recover'" class="landing-login-form">
          <h3>Contraseña actualizada</h3>
          <p class="landing-service-message" role="status">{{ recoveryMessage }}</p>
          <button class="landing-submit" type="button" @click="closePasswordRecovery">Volver a iniciar sesión</button>
        </div>
        <form v-else-if="authPanel === 'register'" class="landing-login-form" @submit.prevent="registrationStep === 'details' ? submitRegistration() : verifyRegistration()">
          <template v-if="registrationStep === 'details'">
            <label><span>Tu nombre</span><input v-model="registrationForm.name" type="text" maxlength="80" autocomplete="name" required></label>
            <label><span>Nombre de la organización</span><input v-model="registrationForm.organizationName" type="text" maxlength="160" autocomplete="organization" required></label>
            <label><span>Nombre de usuario</span><input v-model="registrationForm.username" type="text" minlength="3" maxlength="32" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required></label>
            <label><span>Correo electrónico</span><input v-model="registrationForm.email" type="email" maxlength="254" autocomplete="email" required></label>
            <label><span>Contraseña (mínimo 12 caracteres)</span><input v-model="registrationForm.password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label>
            <label><span>Confirmar contraseña</span><input v-model="registrationForm.confirmPassword" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label>
            <button class="landing-submit" type="submit" :disabled="registrationSubmitting">
              {{ registrationSubmitting ? 'Enviando código…' : 'Crear cuenta y enviar código' }} <span aria-hidden="true">→</span>
            </button>
          </template>
          <template v-else>
            <p>Enviaremos un código de seis dígitos a <b>{{ registrationForm.email }}</b>. Al verificarlo se creará tu organización y su primera sucursal.</p>
            <label><span>Código de verificación</span><input v-model="registrationForm.code" type="text" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="one-time-code" required></label>
            <button class="landing-submit" type="submit" :disabled="registrationSubmitting">
              {{ registrationSubmitting ? 'Verificando…' : 'Verificar y crear organización' }} <span aria-hidden="true">→</span>
            </button>
            <button class="landing-recovery-link" type="button" :disabled="registrationSubmitting" @click="resendRegistrationCode">Reenviar código</button>
          </template>
          <p v-if="registrationMessage" class="landing-service-message" role="status">{{ registrationMessage }}</p>
          <p v-if="registrationError" class="landing-error" role="alert">{{ registrationError }}</p>
          <button class="landing-recovery-link" type="button" @click="returnToLogin">Volver a iniciar sesión</button>
        </form>
        <form v-else-if="authPanel === 'verify-email' && emailVerificationStep !== 'done'" class="landing-login-form" @submit.prevent="emailVerificationStep === 'request' ? requestEmailVerification() : confirmEmailVerification()">
          <template v-if="emailVerificationStep === 'request'">
            <label><span>Nombre de usuario</span><input v-model="emailVerificationForm.username" type="text" maxlength="32" autocomplete="username" autocapitalize="none" required></label>
            <label><span>Correo registrado</span><input v-model="emailVerificationForm.email" type="email" maxlength="254" autocomplete="email" required></label>
            <button class="landing-submit" type="submit" :disabled="emailVerificationSubmitting">
              {{ emailVerificationSubmitting ? 'Solicitando…' : 'Enviar código de verificación' }} <span aria-hidden="true">→</span>
            </button>
          </template>
          <template v-else>
            <label><span>Código de verificación</span><input v-model="emailVerificationForm.code" type="text" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="one-time-code" required></label>
            <button class="landing-submit" type="submit" :disabled="emailVerificationSubmitting">
              {{ emailVerificationSubmitting ? 'Verificando…' : 'Verificar correo' }} <span aria-hidden="true">→</span>
            </button>
          </template>
          <p v-if="emailVerificationMessage" class="landing-service-message" role="status">{{ emailVerificationMessage }}</p>
          <p v-if="emailVerificationError" class="landing-error" role="alert">{{ emailVerificationError }}</p>
          <button class="landing-recovery-link" type="button" @click="returnToLogin">Volver a iniciar sesión</button>
        </form>
        <div v-else-if="authPanel === 'verify-email'" class="landing-login-form">
          <h3>Correo verificado</h3>
          <p class="landing-service-message" role="status">{{ emailVerificationMessage }}</p>
          <button class="landing-submit" type="button" @click="returnToLogin">Volver a iniciar sesión</button>
        </div>
        <p class="landing-secure-note"><span>●</span> Tu sesión está protegida y es privada.</p>
      </section>
    </div>

    <template v-if="!isLoginView">
    <section class="landing-capability-strip" aria-label="Funciones principales">
      <div><span>01</span><b>Punto de venta</b><small>Ventas, recibos y reembolsos</small></div>
      <div><span>02</span><b>Control de inventario</b><small>Existencias y abastecimiento</small></div>
      <div><span>03</span><b>Equipo y clientes</b><small>Accesos, turnos y lealtad</small></div>
      <div><span>04</span><b>Varias sucursales</b><small>Una vista de tu operación</small></div>
    </section>

    <section id="landing-features" class="landing-platform-section">
      <div class="landing-section-heading">
        <p class="landing-section-eyebrow">HERRAMIENTAS QUE TRABAJAN JUNTAS</p>
        <h2>Todo lo que necesitas<br>para operar tu negocio</h2>
        <p>Desde el cobro hasta el análisis de ventas: organiza las tareas diarias en un solo lugar.</p>
      </div>
      <div class="landing-module-grid">
        <article class="landing-module-card">
          <span class="landing-module-icon">▣</span>
          <h3>Punto de venta</h3>
          <p>Convierte tu equipo compatible en una caja ágil y fácil de usar.</p>
          <ul><li>Emite recibos y aplica descuentos</li><li>Registra reembolsos y distintos métodos de pago</li><li>Continúa registrando ventas sin conexión</li><li>Conecta impresoras y periféricos compatibles</li></ul>
        </article>
        <article class="landing-module-card">
          <span class="landing-module-icon">▰</span>
          <h3>Pagos</h3>
          <p>Registra los métodos de pago que utiliza tu negocio.</p>
          <ul><li>Configura efectivo, tarjeta y otros métodos</li><li>Consulta los pagos en tus recibos y reportes</li><li>El cobro con terminal depende del proveedor y la configuración de tu negocio</li></ul>
        </article>
        <article class="landing-module-card">
          <span class="landing-module-icon">▥</span>
          <h3>Análisis de ventas</h3>
          <p>Consulta el desempeño de tu negocio desde el Back Office.</p>
          <ul><li>Revisa ingresos, ventas y productos destacados</li><li>Filtra información por periodo y sucursal</li><li>Consulta el historial y exporta reportes</li></ul>
        </article>
        <article class="landing-module-card">
          <span class="landing-module-icon">◫</span>
          <h3>Inventario</h3>
          <p>Conoce tus existencias y organiza el abastecimiento.</p>
          <ul><li>Revisa existencias y alertas de stock bajo</li><li>Registra compras y recepciones de inventario</li><li>Realiza traspasos y recuentos entre sucursales</li><li>Administra proveedores y etiquetas de productos</li></ul>
        </article>
        <article class="landing-module-card">
          <span class="landing-module-icon">♙</span>
          <h3>Gestión de empleados</h3>
          <p>Organiza el acceso del equipo y la operación por turnos.</p>
          <ul><li>Define perfiles y permisos</li><li>Registra entradas, salidas y horas trabajadas</li><li>Consulta ventas y actividad por empleado</li></ul>
        </article>
        <article class="landing-module-card">
          <span class="landing-module-icon">♡</span>
          <h3>Clientes y lealtad</h3>
          <p>Conoce mejor a tus clientes y recompensa sus compras.</p>
          <ul><li>Guarda datos e historial de compra</li><li>Consulta puntos y movimientos</li><li>Permite canjear puntos por descuentos</li></ul>
        </article>
        <article class="landing-module-card landing-module-card-wide">
          <span class="landing-module-icon">⌂</span>
          <h3>Administración de sucursales</h3>
          <p>Supervisa varias ubicaciones desde una cuenta, con productos, empleados, clientes y existencias organizados según los permisos de cada sucursal.</p>
          <a href="#landing-login">Accede a tu espacio <span aria-hidden="true">→</span></a>
        </article>
      </div>
    </section>

    <section class="landing-integrations-section">
      <div class="landing-integration-copy">
        <p class="landing-section-eyebrow">CONEXIONES PARA TU OPERACIÓN</p>
        <h2>Trabaja con tus herramientas habituales</h2>
        <p>dinamicStation incluye opciones para conectar servicios y equipos compatibles. La disponibilidad puede depender de la configuración de tu cuenta.</p>
      </div>
      <div class="landing-integration-list">
        <article><span class="landing-integration-symbol">↔</span><div><h3>Sincronización opcional con Loyverse</h3><p>Importa una copia de lectura de los recursos disponibles en Loyverse. Los cambios hechos en dinamicStation no se envían de vuelta.</p></div></article>
        <article><span class="landing-integration-symbol">▤</span><div><h3>Impresión de recibos</h3><p>Usa impresoras compatibles y clientes de impresión disponibles para Windows y Android, según el equipo instalado.</p></div></article>
        <article><span class="landing-integration-symbol">⌘</span><div><h3>Integración con herramientas de operación</h3><p>La conexión con servicios externos se habilita y administra desde el Back Office cuando está disponible para tu organización.</p></div></article>
      </div>
    </section>

    <section id="landing-hardware" class="landing-hardware-section" aria-labelledby="landing-hardware-title">
      <header class="landing-hardware-heading">
        <p class="landing-section-eyebrow">EQUIPOS PARA TU PUNTO DE VENTA</p>
        <h2 id="landing-hardware-title">Impresoras para cada tipo de operación</h2>
        <p>Compara modelos de mostrador y portátiles, y revisa sus opciones de conexión antes de elegir.</p>
      </header>
      <div class="landing-hardware-featured">
        <article v-for="printer in landingFeaturedPrinters" :key="printer.name" class="landing-hardware-card">
          <div class="landing-hardware-art" :class="{ 'is-portable': printer.format === 'Portátil' }">
            <svg v-if="printer.format === 'Portátil'" viewBox="0 0 180 110" aria-hidden="true">
              <path class="hardware-paper" d="M75 10h30v30H75z"></path>
              <path class="hardware-paper-lines" d="M81 19h18m-18 7h18"></path>
              <rect class="hardware-device" x="63" y="34" width="54" height="65" rx="13"></rect>
              <rect class="hardware-slot" x="72" y="44" width="36" height="5" rx="2.5"></rect>
              <circle class="hardware-button" cx="90" cy="85" r="4"></circle>
            </svg>
            <svg v-else viewBox="0 0 180 110" aria-hidden="true">
              <path class="hardware-paper" d="M73 8h34v34H73z"></path>
              <path class="hardware-paper-lines" d="M80 18h20m-20 8h20m-20 8h14"></path>
              <rect class="hardware-device" x="28" y="38" width="124" height="60" rx="12"></rect>
              <rect class="hardware-slot" x="48" y="49" width="84" height="7" rx="3.5"></rect>
              <circle class="hardware-button" cx="137" cy="71" r="4"></circle>
              <path class="hardware-base" d="M43 83h94"></path>
            </svg>
            <span>{{ printer.format === "Portátil" ? "DISEÑO PORTÁTIL" : "EQUIPO DE MOSTRADOR" }}</span>
          </div>
          <div class="landing-hardware-card-copy">
            <h3>{{ printer.name }}</h3>
            <p>{{ printer.summary }}</p>
            <div class="landing-hardware-connections" aria-label="Conexiones indicadas en la referencia">
              <span v-for="connection in printer.connections" :key="connection">{{ connection }}</span>
            </div>
          </div>
        </article>
      </div>
      <details class="landing-hardware-catalog">
        <summary>Consultar los {{ landingPrinterCatalog.length }} modelos de referencia y sus conexiones</summary>
        <p class="landing-hardware-catalog-note">Los nombres y las interfaces se muestran como referencia del catálogo externo. La disponibilidad puede cambiar según modelo, sistema operativo y versión.</p>
        <div class="landing-hardware-catalog-grid">
          <article v-for="printer in landingPrinterCatalog" :key="printer.name">
            <div><strong>{{ printer.name }}</strong><small>{{ printer.format }}</small></div>
            <div class="landing-hardware-connections">
              <span v-for="connection in printer.connections" :key="connection">{{ connection }}</span>
            </div>
          </article>
        </div>
      </details>
      <div class="landing-hardware-disclaimer">
        <p><strong>Antes de comprar:</strong> estos modelos e interfaces son una referencia publicada por Loyverse, no una certificación de compatibilidad con dinamicStation. Confirma la compatibilidad del modelo exacto, su conexión, el sistema operativo y el controlador para tu instalación.</p>
        <div>
          <a href="https://loyverse.com/hardware" target="_blank" rel="noopener noreferrer">Referencia de hardware <span aria-hidden="true">↗</span></a>
          <a href="https://help.loyverse.com/help/supported-printers" target="_blank" rel="noopener noreferrer">Guía de impresoras y conexiones <span aria-hidden="true">↗</span></a>
        </div>
      </div>
    </section>

    <section id="landing-businesses" class="landing-business-section">
      <div class="landing-section-heading">
        <p class="landing-section-eyebrow">DISEÑADO PARA NEGOCIOS COMO EL TUYO</p>
        <h2>Una plataforma flexible<br>para distintos giros</h2>
        <p>Adapta el punto de venta y la gestión al ritmo de tu operación.</p>
      </div>
      <div class="landing-business-grid">
        <article><span>01 / ALIMENTOS Y BEBIDAS</span><h3>Sirve cada pedido con fluidez</h3><p>Restaurantes, cafeterías, bares, panaderías, pizzerías y comida rápida.</p></article>
        <article><span>02 / COMERCIO</span><h3>Controla productos y existencias</h3><p>Abarrotes, tiendas de conveniencia, moda, licores, joyería y kioscos.</p></article>
        <article><span>03 / SERVICIOS</span><h3>Administra ventas y equipo</h3><p>Salones, transporte, lavado de autos, renta y hospedaje.</p></article>
      </div>
    </section>

    <section class="landing-workflow-section">
      <div class="landing-workflow-copy">
        <p class="landing-section-eyebrow">DE LA VENTA AL SIGUIENTE PASO</p>
        <h2>Una operación más clara, de principio a fin</h2>
        <p>Registra una venta, mantén el inventario al día y revisa los resultados sin perder de vista a tu equipo ni a tus clientes.</p>
        <a class="landing-inline-link" href="#landing-login">Entra a dinamicStation <span aria-hidden="true">→</span></a>
      </div>
      <div class="landing-workflow-steps" aria-label="Flujo de operación">
        <article><span>1</span><div><b>Atiende y cobra</b><small>Agrega productos, descuentos y el método de pago.</small></div></article>
        <article><span>2</span><div><b>Mantén el control</b><small>Registra movimientos de inventario, compras y turnos.</small></div></article>
        <article><span>3</span><div><b>Consulta tus resultados</b><small>Revisa ventas e historial en tus reportes.</small></div></article>
      </div>
    </section>

    <section id="landing-faq" class="landing-faq-section">
      <div class="landing-section-heading">
        <p class="landing-section-eyebrow">PREGUNTAS FRECUENTES</p>
        <h2>Conoce dinamicStation</h2>
      </div>
      <div class="landing-faq-list">
        <details><summary>¿Qué puedo hacer con dinamicStation?</summary><p>Gestionar ventas y recibos, inventario, reportes, empleados, clientes, lealtad y varias sucursales, de acuerdo con los permisos de tu cuenta.</p></details>
        <details><summary>¿Puedo seguir vendiendo si se interrumpe internet?</summary><p>El punto de venta puede guardar ventas sin conexión y sincronizarlas cuando regrese la conexión. Algunas funciones de administración y la sincronización necesitan internet.</p></details>
        <details><summary>¿Cómo se aceptan pagos con tarjeta?</summary><p>dinamicStation registra los métodos de pago configurados para tu operación. El procesamiento integrado de tarjetas depende de un proveedor y una configuración compatibles.</p></details>
        <details><summary>¿Puedo administrar más de una sucursal?</summary><p>Sí. Puedes trabajar con varias sucursales desde una cuenta; cada persona verá las ubicaciones y funciones autorizadas para su perfil.</p></details>
        <details><summary>¿Se puede conectar con Loyverse?</summary><p>La integración opcional permite importar una copia de lectura de los datos disponibles en la API de Loyverse. La sincronización se inicia desde el sistema y no envía cambios a Loyverse.</p></details>
        <details><summary>¿Qué dispositivos y periféricos son compatibles?</summary><p>La aplicación funciona en navegadores compatibles. La conexión de impresoras y otros periféricos depende del dispositivo, el sistema operativo y el hardware instalado.</p></details>
      </div>
    </section>

    <section class="landing-final-cta">
      <p class="landing-section-eyebrow">LISTO PARA CONTINUAR</p>
      <h2>Tu negocio, mejor conectado.</h2>
      <p>Entra a dinamicStation y continúa con la operación de tu sucursal.</p>
      <a href="#landing-login">Iniciar sesión <span aria-hidden="true">→</span></a>
    </section>

    <footer class="landing-footer">
      <span>© {{ currentYear }} dinamicStation</span>
      <a href="#top" class="landing-back-to-top">Volver arriba ↑</a>
      <span><i class="landing-status-dot" :class="{ offline: !serviceOnline }"></i>{{ serviceOnline ? 'Servicio disponible' : 'Verificando servicio' }}</span>
    </footer>
    </template>
  </main>

  <div v-else class="app-shell" :class="{ 'cashier-pos-mode': authUser?.posMode }">
    <aside v-if="!subscriptionRequired" id="main-sidebar" class="sidebar" :class="{ open: sidebarOpen }">
      <button class="app-brand" type="button" @click="sidebarOpen = false" aria-label="dinamicStation">
        <span class="brand-symbol" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <span class="brand-copy"><b>dinamicStation</b><small>Gestión de sucursal</small></span>
      </button>
      <nav class="side-nav" aria-label="Navegación del punto de venta">
        <div v-if="authUser?.isSuperadmin" class="side-nav-group">
          <span class="side-nav-label">PLATAFORMA</span>
          <button class="side-link" aria-label="Superadministrador" title="Superadministrador" :class="{ active: activeView === 'superadmin' }" type="button" @click="selectView('superadmin')"><span class="nav-icon back-office-nav-icon"></span><span>Superadministrador</span></button>
        </div>
        <div v-if="authUser?.organization && !saasPlanViewHidden" class="side-nav-group">
          <span class="side-nav-label">CUENTA</span>
          <button class="side-link" aria-label="Planes y facturación" title="Planes y facturación" :class="{ active: activeView === 'subscription' }" type="button" @click="openSaasPlans"><span class="nav-icon back-office-nav-icon"></span><span>Planes y facturación</span></button>
        </div>
        <div v-if="workspaceAccess.posAccess" class="side-nav-group">
          <span class="side-nav-label">VENTAS Y CAJA</span>
          <button class="side-link" aria-label="Punto de venta" title="Punto de venta" :class="{ active: activeView === 'pos' }" type="button" @click="selectView('pos')"><span class="nav-icon pos-nav-icon"></span><span>Punto de venta</span></button>
          <button class="side-link" aria-label="Tickets" title="Tickets" :class="{ active: activeView === 'receipts' }" type="button" @click="selectView('receipts')"><span class="nav-icon receipts-nav-icon"></span><span>Tickets</span></button>
          <button class="side-link" aria-label="Turnos" title="Turnos" :class="{ active: activeView === 'shifts' }" type="button" @click="selectView('shifts')"><span class="nav-icon shift-nav-icon"></span><span>Turnos</span></button>
        </div>
        <div v-if="workspaceAccess.backOfficeAccess" class="side-nav-group">
          <span class="side-nav-label">CATÁLOGO</span>
          <button class="side-link" aria-label="Artículos" title="Artículos" :class="{ active: activeView === 'items' }" type="button" @click="selectView('items')"><span class="nav-icon items-nav-icon"></span><span>Artículos</span></button>
          <button v-if="authUser?.role === 'admin'" class="side-link" aria-label="Importar inventario" title="Importar inventario" :class="{ active: activeView === 'inventory-import' }" type="button" @click="selectView('inventory-import')"><span class="nav-icon items-nav-icon"></span><span>Importar inventario</span></button>
        </div>
        <div v-if="workspaceAccess.backOfficeAccess" class="side-nav-group">
          <span class="side-nav-label">ANÁLISIS</span>
          <button class="side-link" aria-label="Reportes" title="Reportes" :class="{ active: activeView === 'reports' }" type="button" @click="selectView('reports')"><span class="nav-icon report-nav-icon"></span><span>Reportes</span></button>
          <button v-if="localAiAvailable" class="side-link" aria-label="Métricas predictivas" title="Métricas predictivas" :class="{ active: activeView === 'forecasts' }" type="button" @click="selectView('forecasts')"><span class="nav-icon forecast-nav-icon"></span><span>Métricas predictivas</span></button>
        </div>
        <div v-if="workspaceAccess.backOfficeAccess" class="side-nav-group">
          <span class="side-nav-label">BACK OFFICE LOCAL</span>
          <button class="side-link" aria-label="Back Office" title="Back Office" :class="{ active: activeView === 'back-office' }" type="button" @click="selectView('back-office')"><span class="nav-icon back-office-nav-icon"></span><span>Back Office</span></button>
        </div>
        <div v-if="workspaceAccess.backOfficeAccess" class="side-nav-group">
          <span class="side-nav-label">HERRAMIENTAS</span>
          <button v-if="localAiAvailable" class="side-link" aria-label="Asistente de IA" title="Asistente de IA" type="button" :class="{ active: activeView === 'integrations' }" @click="selectView('integrations')"><span class="nav-icon integration-nav-icon"></span><span>Asistente de IA</span></button>
          <button v-if="localAiAvailable" class="side-link" aria-label="IA Back Office" title="IA Back Office" type="button" :class="{ active: activeView === 'backoffice-ai' }" @click="selectView('backoffice-ai')"><span class="nav-icon back-office-nav-icon"></span><span>IA Back Office</span></button>
          <button v-if="authUser?.role === 'admin'" class="side-link" aria-label="Respaldos" title="Respaldos" :class="{ active: activeView === 'backups' }" type="button" @click="selectView('backups')"><span class="nav-icon backup-nav-icon"></span><span>Respaldos</span></button>
          <button v-if="authUser?.role === 'admin'" class="side-link" aria-label="Configuración" title="Configuración" :class="{ active: activeView === 'settings' }" type="button" @click="selectView('settings')"><span class="nav-icon settings-nav-icon"></span><span>Configuración</span></button>
          <button v-if="authUser" class="side-link" aria-label="Impresión móvil" title="Impresión móvil" :class="{ active: activeView === 'print-downloads' }" type="button" @click="selectView('print-downloads')"><span class="nav-icon download-nav-icon"></span><span>Impresión móvil</span></button>
        </div>
      </nav>
      <div class="sidebar-bottom">
        <label v-if="!authUser?.posMode" class="store-button">
          <span class="store-dot"></span>
          <span class="store-button-copy"><b>{{ activeStore?.name || 'Mi sucursal' }}</b><small>Cambiar de sucursal</small></span>
          <BackOfficeSearchSelect class="store-button-select" aria-label="Cambiar sucursal" :value="selectedStoreId" :disabled="stores.length < 2 || inventoryImportBusy" @change="changeStore">
            <option v-for="store in stores" :key="store.id" :value="store.id">{{ store.name }}</option>
          </BackOfficeSearchSelect>
          <span class="chevron">⌄</span>
        </label>
        <div v-else class="pos-mode-store"><span class="store-dot"></span><span><b>{{ activeStore?.name || 'Mi sucursal' }}</b><small>Modo punto de venta</small></span></div>
        <button class="profile-button" type="button" :aria-label="`Cerrar sesión de ${authUser?.name || 'usuario actual'}`" :title="`Cerrar sesión de ${authUser?.name || 'usuario actual'}`" @click="logout">
          <span class="avatar">{{ (authUser?.name || 'I').charAt(0) }}</span><span><b>{{ authUser?.name || 'Invitado' }}</b><small>{{ authUser ? roleLabel(authUser.role) : 'Sin iniciar sesión' }}</small></span>
        </button>
      </div>
    </aside>
    <button
      v-if="sidebarOpen && !subscriptionRequired"
      class="mobile-sidebar-backdrop"
      type="button"
      aria-label="Cerrar menú de navegación"
      @click="sidebarOpen = false"
    ></button>

    <main v-if="subscriptionRequired" class="subscription-required-page">
      <section class="subscription-required-card" aria-labelledby="subscription-required-title">
        <div class="subscription-required-brand">dinamicStation <span>SAAS</span></div>
        <p class="subscription-required-eyebrow">CUENTA · {{ authUser?.organization?.name || "Organización" }}</p>
        <h1 id="subscription-required-title">Activa el acceso de tu organización</h1>
        <p v-if="authUser?.subscription?.status === 'expired'">
          No hay una suscripción activa para esta cuenta. Selecciona un plan para continuar con el POS y el Back Office.
        </p>
        <p v-else>
          La suscripción de esta organización no está activa. El administrador puede iniciar una prueba o completar el pago.
        </p>
        <label class="subscription-required-plan">
          <span>Plan</span>
          <select v-model="saasPlanSelection" :disabled="saasBillingLoading || saasPlans.length === 0">
            <option v-for="plan in saasPlans" :key="plan.id" :value="plan.id">
              {{ plan.nombre }} · {{ plan.precio === null ? "Precio empresarial" : `${money(plan.precio, "MXN")} / mes` }}
            </option>
          </select>
        </label>
        <div v-if="saasPlans.find(plan => plan.id === saasPlanSelection)" class="subscription-required-description">
          {{ saasPlans.find(plan => plan.id === saasPlanSelection)?.descripcion }}
        </div>
        <p v-if="saasBillingError" class="subscription-required-error" role="alert">{{ saasBillingError }}</p>
        <div v-if="authUser?.organization?.role === 'admin'" class="subscription-required-actions">
          <button type="button" class="primary-button" :disabled="saasBillingLoading || !saasPlanSelection" @click="startSaasTrial">
            {{ saasBillingLoading ? "Procesando…" : "Iniciar prueba de 14 días" }}
          </button>
          <button type="button" class="secondary-button" :disabled="saasBillingLoading || !saasPlanSelection" @click="startSaasCheckout">
            Continuar al pago
          </button>
        </div>
        <p v-else class="subscription-required-member">
          Contacta al administrador de tu organización para activar o renovar la suscripción.
        </p>
        <button type="button" class="subscription-required-logout" @click="logout">Cerrar sesión</button>
      </section>
    </main>

    <main v-else-if="activeView === 'subscription' || workspaceAccess.posAccess || workspaceAccess.backOfficeAccess" class="pos-app">
      <header class="pos-header">
        <button class="mobile-menu" type="button" @click="sidebarOpen = !sidebarOpen" :aria-expanded="sidebarOpen" aria-controls="main-sidebar" :aria-label="sidebarOpen ? 'Cerrar menú' : 'Abrir menú'">☰</button>
        <div class="header-title"><h1>{{
          activeView === 'pos' ? 'Punto de venta' :
          activeView === 'items' ? 'Artículos e inventario' :
          activeView === 'inventory-import' ? 'Importar inventario' :
          activeView === 'purchasing' ? 'Compras y traspasos' :
          activeView === 'receipts' ? 'Tickets' :
          activeView === 'stores' ? 'Sucursales' :
          activeView === 'customers' ? 'Clientes' :
          activeView === 'employees' ? 'Personal' :
          activeView === 'reports' ? 'Reportes' :
          activeView === 'shifts' ? 'Turnos de caja' :
          activeView === 'backups' ? 'Administración de respaldos' :
          activeView === 'settings' ? 'Configuración del sistema' :
          activeView === 'superadmin' ? 'Consola de superadministrador' :
          activeView === 'forecasts' ? 'Métricas predictivas' :
          activeView === 'back-office' ? 'Back Office' :
          activeView === 'print-downloads' ? 'Instaladores de impresión' : activeView === 'backoffice-ai' ? 'IA Back Office' : 'Asistente de IA'
        }}</h1><span v-if="authUser?.posMode" class="pos-mode-badge">MODO CAJA</span><span v-else-if="activeView === 'back-office'" class="status">Entorno local</span><span v-else-if="activeView === 'integrations' || activeView === 'backoffice-ai'" class="status">Centro de Control local</span><span v-else-if="activeView === 'forecasts'" class="status" :class="{ 'ai-status-offline': officeConnectionStatus === 'unavailable', 'ai-status-checking': officeConnectionStatus === 'checking' }"><i></i> {{ officeConnectionStatus === 'connected' ? 'IA disponible' : officeConnectionStatus === 'checking' ? 'Verificando IA' : 'IA no disponible' }}</span><span v-else-if="activeView !== 'print-downloads'" class="status" :class="{ 'network-offline': !networkOnline }"><i></i> {{ networkOnline ? 'En línea' : 'Sin conexión' }}</span>
          <button v-if="authUser?.posMode" type="button" class="pos-shift-chip" :class="{ 'needs-opening': !currentShift.shift }" @click="selectView('shifts')">
            <i aria-hidden="true"></i>{{ currentShift.shift ? 'Caja abierta · Ver turno' : 'Abrir caja' }}
          </button>
        </div>
        <div class="header-actions">
          <button v-if="!authUser?.posMode && activeView !== 'back-office' && activeView !== 'integrations' && activeView !== 'backoffice-ai'" class="header-button" type="button" disabled title="Para habilitar el cajón, primero hay que identificar el modelo de la impresora">Cajón pendiente</button>
          <button v-if="!authUser?.posMode && activeView !== 'backups' && activeView !== 'settings' && activeView !== 'forecasts' && activeView !== 'print-downloads' && activeView !== 'inventory-import' && activeView !== 'back-office' && activeView !== 'integrations' && activeView !== 'backoffice-ai'" class="header-button" type="button" @click="exportData('csv')">Exportar CSV</button>
          <div v-if="currentScopeOfflineSales.length || otherScopeOfflineSalesCount" class="offline-queue-control">
            <button
              class="offline-queue-trigger"
              type="button"
              :aria-expanded="offlineQueueOpen"
              aria-controls="offline-sales-panel"
              @click="offlineQueueOpen = !offlineQueueOpen"
            >
              <span aria-hidden="true">↻</span>
              <b>{{ currentScopeOfflineSales.length || otherScopeOfflineSalesCount }}</b>
              <span>{{ currentScopeOfflineSales.length ? 'ventas pendientes' : 'otra sesión' }}</span>
            </button>
            <Transition name="notification-panel">
              <section v-if="offlineQueueOpen" id="offline-sales-panel" class="offline-queue-popover" role="region" aria-label="Ventas offline pendientes">
                <header class="offline-queue-heading">
                  <div><small>{{ activeStore?.name || 'Sucursal activa' }}</small><b>Ventas offline</b></div>
                  <button type="button" aria-label="Cerrar ventas offline" @click="offlineQueueOpen = false">×</button>
                </header>
                <p v-if="!networkOnline" class="offline-queue-message">Sin conexión. Las ventas en efectivo guardadas aquí se sincronizarán al reconectarte.</p>
                <p v-else-if="pendingOfflineSales.length" class="offline-queue-message">Sincronización disponible con la cuenta que registró cada venta.</p>
                <p v-if="otherScopeOfflineSalesCount" class="offline-queue-message">Hay {{ otherScopeOfflineSalesCount }} venta(s) de otra cuenta o sucursal en este dispositivo; inicia sesión con la cuenta original.</p>
                <p v-if="offlineStorageError" class="offline-queue-error" role="alert">{{ offlineStorageError }}</p>
                <div v-for="sale in currentScopeOfflineSales" :key="sale.idempotencyKey" class="offline-queue-item">
                  <div>
                    <b>{{ sale.snapshot.receiptNumber }}</b>
                    <small>{{ money(sale.snapshot.total, sale.snapshot.currency) }} · {{ formatDate(sale.createdAt) }}</small>
                    <small v-if="sale.status === 'review'" class="offline-queue-review">{{ sale.lastError || 'Requiere revisión.' }}</small>
                    <small v-else class="offline-queue-pending">Pendiente de sincronizar</small>
                  </div>
                  <button
                    v-if="sale.status === 'review'"
                    type="button"
                    :disabled="!networkOnline || offlineSalesSyncing"
                    @click="retryOfflineSale(sale)"
                  >Revisar y reintentar</button>
                </div>
                <button
                  v-if="pendingOfflineSales.length"
                  class="offline-queue-sync"
                  type="button"
                  :disabled="!networkOnline || offlineSalesSyncing"
                  @click="syncPendingOfflineSales"
                >{{ offlineSalesSyncing ? 'Sincronizando…' : 'Sincronizar ahora' }}</button>
              </section>
            </Transition>
          </div>
          <div class="notification-control">
            <button
              class="icon-button notification-button"
              type="button"
              :aria-label="notificationUnreadCount ? `Notificaciones, ${notificationUnreadCount} sin leer` : 'Notificaciones'"
              aria-controls="store-notifications"
              :aria-expanded="notificationsOpen"
              @click="toggleStoreNotifications"
            >
              <span class="notification-bell" aria-hidden="true"></span>
              <span v-if="notificationUnreadCount" class="notification-count">{{ notificationUnreadCount > 99 ? '99+' : notificationUnreadCount }}</span>
            </button>
            <Transition name="notification-panel">
              <section v-if="notificationsOpen" id="store-notifications" class="notifications-popover" role="region" aria-label="Notificaciones de sucursal">
                <header class="notifications-heading">
                  <div><small>{{ activeStore?.name || 'Sucursal activa' }}</small><b>Notificaciones</b></div>
                  <button type="button" :disabled="!notificationUnreadCount || notificationsLoading" @click="markAllStoreNotificationsRead">Marcar todas como leídas</button>
                </header>
                <p v-if="notificationsError" class="notifications-error" role="alert">{{ notificationsError }}</p>
                <div v-if="notificationsLoading && !storeNotifications.length" class="notifications-empty" role="status">Cargando notificaciones…</div>
                <div v-else-if="storeNotifications.length" class="notifications-list">
                  <button
                    v-for="notification in storeNotifications"
                    :key="notification.id"
                    class="notification-item"
                    :class="{ unread: !notification.readAt }"
                    type="button"
                    @click="openStoreNotification(notification)"
                  >
                    <span class="notification-item-mark" aria-hidden="true"></span>
                    <span class="notification-item-copy">
                      <b>{{ notification.title }}</b>
                      <small>{{ notification.message }}</small>
                      <time>{{ formatDate(notification.createdAt) }}</time>
                    </span>
                  </button>
                </div>
                <div v-else class="notifications-empty">No hay notificaciones para esta sucursal.</div>
              </section>
            </Transition>
          </div>
          <button class="icon-button" type="button" @click="loadData()" aria-label="Actualizar">↻</button>
          <button class="icon-button" type="button" aria-label="Más opciones">•••</button>
        </div>
      </header>

      <section class="pos-content">
        <section v-if="activeView === 'subscription' && !saasPlanViewHidden" class="management-panel saas-plan-page" aria-labelledby="saas-plan-page-title">
          <header class="saas-plan-page-header">
            <div>
              <p>CUENTA · {{ authUser?.organization?.name || "Organización" }}</p>
              <h2 id="saas-plan-page-title">Planes y facturación</h2>
            </div>
            <button type="button" class="secondary-button" @click="closeSaasPlans">Volver</button>
          </header>
          <p class="saas-plan-page-intro">Consulta los planes disponibles y administra la suscripción de tu organización.</p>
          <p v-if="saasBillingError" class="subscription-required-error" role="alert">{{ saasBillingError }}</p>
          <div v-if="saasPlans.length" class="saas-plan-cards">
            <button
              v-for="plan in saasPlans"
              :key="plan.id"
              type="button"
              class="saas-plan-card"
              :class="{ current: authUser?.subscription?.plan?.id === plan.id, selected: saasPlanSelection === plan.id }"
              :aria-pressed="saasPlanSelection === plan.id"
              @click="saasPlanSelection = plan.id"
            >
              <span v-if="authUser?.subscription?.plan?.id === plan.id" class="saas-current-plan">Plan actual</span>
              <h3>{{ plan.nombre }}</h3>
              <p>{{ plan.descripcion }}</p>
              <strong>{{ plan.precio === null ? "Precio empresarial" : `${money(plan.precio, plan.moneda === "USD" ? "USD" : "MXN")} / ${plan.intervalo === "year" ? "año" : "mes"}` }}</strong>
            </button>
          </div>
          <p v-else-if="saasBillingLoading" class="saas-plan-page-intro" role="status">Cargando planes disponibles…</p>
          <p v-else class="saas-plan-page-intro" role="status">No hay planes disponibles en este momento.</p>
          <div class="saas-plan-management">
            <div>
              <h3>{{ authUser?.subscription?.billing_portal_available ? "Administrar suscripción" : "Contratar el plan seleccionado" }}</h3>
              <p v-if="authUser?.subscription?.billing_portal_available">La gestión de pagos y cambios de plan se realiza de forma segura en Stripe.</p>
              <p v-else-if="authUser?.subscription?.can_checkout">Esta suscripción no tiene un vínculo con Stripe. Puedes seleccionar el plan y contratarlo mediante Checkout.</p>
              <p v-else>Esta suscripción no está vinculada a Stripe. Contacta al administrador de la plataforma para habilitar la facturación.</p>
            </div>
            <button
              v-if="authUser?.organization?.role === 'admin' && authUser?.subscription?.billing_portal_available"
              type="button"
              class="primary-button"
              :disabled="saasBillingLoading"
              @click="openSaasBillingPortal"
            >
              {{ saasBillingLoading ? "Abriendo Stripe…" : "Gestionar plan en Stripe" }}
            </button>
            <button
              v-else-if="authUser?.organization?.role === 'admin' && authUser?.subscription?.can_checkout"
              type="button"
              class="primary-button"
              :disabled="saasBillingLoading || !saasPlanSelection"
              @click="startSaasCheckout"
            >
              {{ saasBillingLoading ? "Preparando pago…" : "Continuar al pago" }}
            </button>
            <p v-else-if="authUser?.organization?.role !== 'admin'" class="subscription-required-member">Solo el administrador de la organización puede gestionar la facturación.</p>
          </div>
          <p class="saas-plan-page-note">Los cambios de una suscripción ya vinculada dependen de la configuración de Billing Portal de Stripe. Las suscripciones locales sin vínculo con Stripe pueden contratarse desde aquí mediante Checkout.</p>
        </section>

        <BackOfficeView
          v-if="activeView === 'back-office'"
          :local-ai-available="localAiAvailable"
          :products="products"
          :categories="categories.filter(category => category !== 'All')"
          :category-colors="categoryColors"
          :category-colors-error="categoryColorsError"
          :sales="sales"
          :sales-summary="report"
          :discounts="discounts"
          :discounts-error="discountsError"
          :customers="customers"
          :customer-database-error="customerDatabaseError"
          :employees="users"
          :suppliers="suppliers"
          :purchase-orders="purchaseOrders"
          :transfers="stockTransfers"
          :inventory-receipts="inventoryReceipts"
          :inventory-movements="inventoryMovements"
          :inventory-adjustments="inventoryAdjustments"
          :inventory-receipts-error="inventoryReceiptsError"
          :inventory-movements-error="inventoryMovementsError"
          :inventory-adjustments-error="inventoryAdjustmentsError"
          :inventory-count="inventoryCountState"
          :inventory-valuation="inventoryValuation"
          :inventory-valuation-error="inventoryValuationError"
          :modifiers="modifierGroups"
          :stores="stores"
          :loyalty-config="loyaltyConfig"
          :loyalty-history="loyaltyHistory"
          :loyalty-history-loading="loyaltyHistoryLoading"
          :loyalty-history-error="loyaltyHistoryError"
          :system-currency="systemCurrency"
          :current-store-id="selectedStoreId"
          :time-clock="timeClockState"
          :payment-methods="paymentMethodState"
          :tax-settings="taxSettingsState"
          :receipt-settings="backOfficeReceiptSettingsState"
          :open-tickets-enabled="openTicketsEnabled"
          :open-tickets-feature-loading="openTicketsFeatureLoading"
          :open-tickets-feature-saving="openTicketsFeatureSaving"
          :open-tickets-feature-error="openTicketsFeatureError"
          :pos-sessions="posSessions"
          :pos-sessions-loading="posSessionsLoading"
          :pos-sessions-action-loading="posSessionsActionLoading"
          :pos-sessions-error="posSessionsError"
          :can-manage-demo-products="authUser?.isSuperadmin === true || (authUser?.role === 'admin' && authUser.organization?.role !== 'member')"
          :demo-products-action-loading="demoProductsActionLoading"
          :demo-products-action-error="demoProductsActionError"
          :is-admin="authUser?.role === 'admin'"
          :can-manage-employees="canPerformAction('manage_employees')"
          :user-permissions="currentActionPermissions"
          :role-action-settings="roleActionSettings"
          :role-action-settings-error="roleActionSettingsError"
          :role-action-settings-saving="roleActionSettingsSaving"
          :order-types="orderTypes"
          :order-type-settings-error="orderTypeSettingsError"
          :order-type-settings-saving="orderTypeSettingsSaving"
          :kitchen-printers="kitchenPrinters"
          :kitchen-printers-error="kitchenPrintersError"
          :kitchen-printers-saving="kitchenPrintersSaving"
          :printer-device-status="printerDeviceStatus"
          :printer-app-releases="printClientReleases"
          :printer-app-loading="printClientReleaseLoading"
          :printer-app-error="printClientReleaseError"
          :app-error-logs="appErrorLogs"
          :app-error-logs-loading="appErrorLogsLoading"
          :app-error-logs-error="appErrorLogsError"
          :recipes="recipes"
          :production-orders="productionOrders"
          :production-pagination="productionPagination"
          :production-detail="productionDetail"
          :production-detail-loading="productionDetailLoading"
          :production-detail-error="productionDetailError"
          :recipe-save-error="recipeSaveError"
          :recipe-saving="recipeSaving"
          :production-error="productionError"
          :production-saving="productionSaving"
          @create-product="addItem"
          @edit-product="editItem"
          @adjust-stock="openInventoryAdjustment"
          @receive-inventory="openInventoryReceipt"
          @manage-categories="openCategoryManager"
          @manage-modifiers="openModifierManager"
          @create-supplier="editSupplier"
          @edit-supplier="editSupplier"
          @archive-supplier="archiveSupplier"
          @create-purchase-order="openPurchaseOrder"
          @send-purchase-order="sendPurchaseOrder"
          @receive-purchase-order="receivePurchaseOrder"
          @cancel-purchase-order="cancelPurchaseOrder"
          @create-transfer="openTransfer"
          @dispatch-transfer="dispatchTransfer"
          @receive-transfer="receiveTransfer"
          @cancel-transfer="cancelTransfer"
          @create-customer="editCustomer"
          @import-customers="importCustomersCsv"
          @export-customers="exportData('csv')"
          @edit-customer="editCustomer"
          @archive-customer="deleteCustomer"
          @create-employee="editEmployee"
          @edit-employee="editEmployee"
          @toggle-employee-status="toggleEmployeeStatus"
          @bulk-employee-status-change="setEmployeesStatus"
          @configure-loyalty="openLoyaltyConfig"
          @view-customer-loyalty="loadCustomerLoyaltyHistory"
          @clear-customer-loyalty="clearLoyaltyHistory"
          @clear-demo-products="clearDemoProducts"
          @create-store="editStore"
          @edit-store="editStore"
          @archive-store="archiveStore"
          @create-discount="editDiscount"
          @edit-discount="editDiscount"
          @toggle-discount-status="toggleDiscountStatus"
          @archive-discounts="archiveDiscounts"
          @clock-in="recordTimeClock('clock-in')"
          @clock-out="recordTimeClock('clock-out')"
          @refresh-time-clock="loadTimeClock"
          @create-time-clock-entry="createTimeClockEntry"
          @refresh-inventory-count="loadInventoryCount"
          @start-inventory-count="startInventoryCount"
          @view-inventory-count="loadInventoryCountDetail"
          @cancel-inventory-count="cancelInventoryCount"
          @save-inventory-count="saveInventoryCount"
          @complete-inventory-count="completeInventoryCount"
          @save-payment-methods="savePaymentMethodSettings"
          @save-custom-payment-method="saveCustomPaymentMethod"
          @save-tax-rate="saveTaxRate"
          @save-tax-rate-visibility="saveTaxRateVisibility"
          @save-tax="saveTax"
          @archive-tax="archiveTax"
          @load-receipt-settings="loadReceiptSettings"
          @save-receipt-settings="saveReceiptSettings"
          @save-open-tickets-feature="saveOpenTicketsFeature"
          @load-pos-sessions="loadPosSessions"
          @revoke-pos-session="revokePosSession"
          @revoke-other-pos-sessions="revokeOtherPosSessions"
          @save-role-permissions="saveRoleActionPermissions"
          @save-access-role="saveCustomAccessRole"
          @delete-access-role="deleteCustomAccessRole"
          @save-order-types="saveOrderTypeSettings"
          @save-kitchen-printers="saveKitchenPrinterSettings"
          @test-kitchen-printer="testKitchenPrinter"
          @refresh-printer-status="refreshPrinterDeviceStatus"
          @configure-printer="configurePrinterDevice"
          @print-test-receipt="printTestReceipt"
          @load-printer-app-releases="loadPrintClientReleases"
          @load-app-error-logs="loadAppErrorLogs"
          @save-recipe="saveRecipe"
          @archive-recipe="archiveRecipe"
          @complete-production="completeProduction"
          @load-productions="loadProductions"
          @export-productions="exportProductions"
          @view-production="viewProduction"
          @reverse-production="reverseProduction"
        />

        <div v-if="activeView === 'pos'" class="catalog-panel">
          <div class="catalog-toolbar">
            <label class="search-box"><span aria-hidden="true">⌕</span><input v-model="searchQuery" type="search" placeholder="Buscar por nombre o SKU" aria-label="Buscar artículos por nombre o SKU" @keydown.enter.prevent="addSearchResult"></label>
            <button v-if="searchQuery || activeCategory !== 'All'" class="category-button clear-pos-filters" type="button" @click="resetProductFilters"><span aria-hidden="true">×</span><span>Limpiar</span></button>
          </div>
          <div class="category-tabs">
            <button v-for="category in categories" :key="category" type="button" class="category-tab" :class="{ active: activeCategory === category }" @click="activeCategory = category">{{ categoryLabel(category) }}</button>
          </div>
          <div v-if="visibleProducts.length" class="products-grid">
            <button
              v-for="(product, index) in visibleProducts"
              :key="product.id"
              type="button"
              class="product-card"
              :style="{ '--tile1': product.color1, '--tile2': product.color2, '--product-delay': `${Math.min(index, 12) * 24}ms` }"
              :aria-label="`Agregar ${product.name} al carrito${product.variablePrice ? ' con precio variable' : ` por ${money(product.price)}${allowsFractionalQuantity(product.unitCode) ? ` por ${measurementUnitLabel(product.unitCode)}` : ''}`}`"
              @click="addToCart(product)"
            >
              <span class="product-visual" aria-hidden="true">
                <img class="product-art" :src="defaultProductImage(product.category)" alt="">
                <span class="product-add">+</span>
              </span>
              <span class="product-details">
                <strong>{{ product.name }}</strong>
                <small v-if="product.variablePrice">Precio variable</small>
                <small v-else>{{ money(product.price) }}<template v-if="allowsFractionalQuantity(product.unitCode)"> / {{ measurementUnitLabel(product.unitCode) }}</template></small>
              </span>
            </button>
          </div>
          <section v-else class="pos-products-empty" role="status">
            <span aria-hidden="true">⌕</span>
            <h2>No se encontraron artículos</h2>
            <p>Prueba con otro nombre o código, o limpia los filtros para ver el catálogo completo.</p>
            <button type="button" class="secondary-button" @click="resetProductFilters">Mostrar todo el catálogo</button>
          </section>
        </div>

        <aside v-if="activeView === 'pos'" class="cart-panel" :class="{ open: cartOpen }">
          <header class="cart-header">
            <button class="close-cart" type="button" @click="cartOpen = false" aria-label="Cerrar carrito">×</button>
            <h2>{{ currentOpenTicketId ? `Ticket · ${openTicketName}` : "Venta actual" }}</h2>
            <span class="cart-currency-badge" :aria-label="`Moneda principal: ${systemCurrency}`">{{ systemCurrency }} <small>principal</small></span>
            <button v-if="openTicketsEnabled && canPerformAction('save_open_tickets')" class="cart-more" type="button" @click="openTicketsOpen = true; loadOpenTickets()">Abiertos {{ openTickets.length }}</button>
          </header>
          <div class="customer-row">
            <button v-if="canPerformAction('manage_customers')" type="button" @click="customerOpen = true"><span class="customer-icon">♙</span><span>{{ selectedCustomer || 'Cliente' }}</span></button>
            <button type="button" @click="noteOpen = true"><span>{{ saleNote ? 'Editar nota' : 'Nota' }}</span></button>
          </div>
          <label class="summary-row tax-row order-type-selector">
            <span>Tipo de pedido</span>
            <BackOfficeSearchSelect v-model="selectedOrderType">
              <option v-for="orderType in orderTypes" :key="orderType" :value="orderType">{{ orderType }}</option>
            </BackOfficeSearchSelect>
          </label>
          <div class="cart-items">
            <div v-if="cart.length === 0" class="empty-cart"><span class="empty-bag"></span><p>No hay artículos seleccionados</p></div>
            <section v-else class="cart-selection-toolbar" aria-label="Descuento para productos seleccionados">
              <div class="cart-selection-actions">
                <span>{{ selectedCartLineCount }} de {{ cart.length }} seleccionados</span>
                <button type="button" :disabled="allCartLinesSelected" @click="selectAllCartLines">Seleccionar todos</button>
                <button type="button" :disabled="selectedCartLineCount === 0" @click="clearCartLineSelection">Limpiar selección</button>
              </div>
              <div class="cart-bulk-discount">
                <label>
                  <span>Descuento (%)</span>
                  <input v-model.number="bulkDiscountPercent" type="number" min="0" max="100" step="0.01" placeholder="10">
                </label>
                <button
                  type="button"
                  :disabled="selectedCartLineCount === 0 || bulkDiscountPercent === null || !Number.isFinite(bulkDiscountPercent) || bulkDiscountPercent < 0 || bulkDiscountPercent > 100"
                  @click="applyBulkDiscount"
                >Aplicar a seleccionados</button>
              </div>
              <small>El porcentaje reemplaza el descuento individual de cada producto seleccionado.</small>
            </section>
            <div v-for="(line, lineIndex) in cart" :key="lineIndex" class="cart-line" :style="{ '--tile1': line.product.color1, '--tile2': line.product.color2 }">
              <input class="cart-line-select" type="checkbox" :checked="isCartLineSelected(line)" :aria-label="`Seleccionar ${line.product.name} para descuento`" @change="toggleCartLineSelection(line)">
              <span class="line-thumb"></span>
              <span class="line-info"><b>{{ line.product.name }}{{ line.variant ? ` · ${line.variant.name}` : '' }}</b><span class="qty-control">
                <template v-if="allowsFractionalQuantity(line.product.unitCode)">
                  <input v-model.number="line.quantity" type="number" min="0.00001" :step="quantityStep(line.product.unitCode)" :aria-label="`Cantidad en ${measurementUnitLabel(line.product.unitCode)} de ${line.product.name}`">
                  <small>{{ measurementUnitLabel(line.product.unitCode) }}</small>
                </template>
                <template v-else>
                  <button type="button" @click="changeQuantity(line, -1)">−</button><span>{{ formatQuantity(line.quantity) }}</span><button type="button" @click="changeQuantity(line, 1)">+</button>
                </template>
              </span></span>
              <span class="line-price">
                <small v-if="line.modifiers.length">{{ line.modifiers.map(modifier => modifier.name).join(', ') }}</small>
                <label>Descuento <input v-model.number="line.discount" type="number" min="0" :max="lineUnitPrice(line) * line.quantity" step="0.01"></label>
                {{ money(lineUnitPrice(line) * line.quantity) }}
              </span>
            </div>
          </div>
          <div class="cart-summary">
            <div class="summary-row"><span>Subtotal</span><strong>{{ money(subtotal) }}</strong></div>
            <button class="discount-row" type="button" @click="toggleDiscount"><span>{{ selectedDiscountRule?.name || 'Descuento manual (10%)' }}</span><strong>{{ money(discountAmount) }}</strong></button>
            <label v-if="applicableDiscounts.length" class="summary-row tax-row discount-catalog-row">
              <span>Descuento del catálogo</span>
              <BackOfficeSearchSelect v-model="discountSelection">
                <option value="">No aplicar</option>
                <option v-for="rule in applicableDiscounts" :key="rule.id" :value="String(rule.id)">
                  {{ rule.name }} · {{ rule.value === null ? 'Importe manual' : rule.discountType === 'percentage' ? `${rule.value}%` : money(rule.value) }}
                </option>
              </BackOfficeSearchSelect>
            </label>
            <label v-if="selectedDiscountRule?.value === null" class="summary-row tax-row">
              <span>Importe del descuento</span>
              <input v-model.number="manualDiscountValue" type="number" min="0" :max="Math.max(0, subtotal - lineDiscountTotal)" step="0.01">
            </label>
            <label v-if="selectedDiscountRule?.restricted" class="summary-row tax-row">
              <span>PIN del empleado</span>
              <input v-model="selectedDiscountPin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="off">
            </label>
            <label v-if="loyaltyConfig.enabled && selectedCustomerRecord" class="summary-row tax-row">
              <span>Canjear puntos ({{ selectedCustomerRecord.points }} disponibles)</span>
              <input v-model.number="loyaltyRedeemPoints" type="number" min="0" :max="maxRedeemableLoyaltyPoints" step="1" @change="normalizeLoyaltyRedeemPoints">
            </label>
            <div v-if="loyaltyRedeemDiscount > 0" class="summary-row"><span>Descuento por puntos</span><strong>-{{ money(loyaltyRedeemDiscount) }}</strong></div>
            <div v-if="taxSettingsState.showRateInPos" class="summary-row tax-row"><span>Tasa de impuesto</span><strong>{{ (taxRate * 100).toLocaleString("es-MX") }}%</strong></div>
            <div class="summary-row tax-row"><span>Impuesto</span><strong>{{ money(tax) }}</strong></div>
            <div class="total-row"><span>Total</span><strong>{{ money(total) }}</strong></div>
            <div class="ticket-action-row">
              <button v-if="openTicketsEnabled && canPerformAction('save_open_tickets')" type="button" class="secondary-button" :disabled="!cart.length || openTicketBusy" @click="beginSaveOpenTicket">
                {{ currentOpenTicketId ? 'Actualizar ticket abierto' : 'Guardar ticket abierto' }}
              </button>
              <button v-for="printer in kitchenPrinters.filter(entry => entry.active)" :key="printer.id || printer.name" type="button" class="secondary-button" :disabled="!cart.length" @click="printKitchenOrder(printer)">
                Comanda · {{ printer.name }}
              </button>
            </div>
            <div v-if="!currentShift.shift" class="shift-required-note" role="status">
              <span>Abre un turno de caja antes de procesar ventas.</span>
              <button type="button" @click="selectView('shifts')">Abrir caja</button>
            </div>
            <button class="charge-button" type="button" :disabled="cart.length === 0 || !currentShift.shift" @click="openCheckout">Cobrar <span>{{ money(total) }}</span></button>
          </div>
        </aside>

        <div v-if="activeView === 'items'" class="management-panel">
          <div class="management-toolbar">
            <div><p>Catálogo</p><h2>{{ products.length }} artículos</h2></div>
            <div class="toolbar-actions">
              <button v-if="canPerformAction('manage_catalog')" type="button" class="secondary-button" @click="openCategoryManager">Administrar categorías</button>
              <button v-if="canPerformAction('manage_catalog')" type="button" class="secondary-button" @click="openModifierManager">Administrar modificadores</button>
              <button v-if="canPerformAction('manage_inventory') && products.length" type="button" class="secondary-button" @click="openInventoryReceipt()">Recibir inventario</button>
              <button v-if="canPerformAction('manage_catalog')" type="button" class="primary-button" @click="addItem">Agregar artículo</button>
            </div>
          </div>
          <div class="inventory-table">
            <div class="table-head inventory-head"><span>Artículo</span><span>Categoría</span><span>Precio</span><span>Existencias</span><span>Acciones</span></div>
            <div v-for="product in products" :key="product.id" class="table-row inventory-row">
              <span class="item-name"><i :style="{ background: `linear-gradient(135deg, ${product.color1}, ${product.color2})` }"></i><b>{{ product.name }}<small v-if="product.sku">SKU {{ product.sku }}</small></b></span>
              <span>{{ categoryLabel(product.category) }}</span><span>{{ product.variablePrice ? "Precio variable" : money(product.price) }}</span>
              <span><b :class="{ low: product.stock < 15 }">{{ product.stock }}</b></span>
              <span class="inventory-actions">
                <button v-if="canPerformAction('manage_catalog')" type="button" class="row-action-button" @click="editItem(product)">Editar</button>
                <button v-if="canPerformAction('manage_catalog')" type="button" class="row-action-button" @click="openProductModifiers(product)">Opciones</button>
                <button v-if="canPerformAction('manage_catalog')" type="button" class="row-action-button" @click="openVariants(product)">Variantes</button>
                <button v-if="canPerformAction('manage_inventory')" type="button" class="row-action-button" @click="openInventoryAdjustment(product)">Ajustar</button>
                <button v-if="canPerformAction('manage_inventory')" type="button" class="row-action-button" @click="openInventoryReceipt(product.id)">Recibir</button>
                <button v-if="canPerformAction('manage_catalog')" type="button" class="delete-button" @click="deleteItem(product.id)">Eliminar</button>
              </span>
            </div>
          </div>
          <section v-if="canPerformAction('manage_inventory')" class="recent-receipts">
            <div class="management-toolbar"><div><p>Historial de inventario</p><h2>Entradas recientes</h2></div></div>
            <div v-if="inventoryReceipts.length" class="inventory-table">
              <div class="table-head receipt-history-head"><span>Fecha de entrada</span><span>Producto</span><span>Cantidad</span><span>Proveedor / referencia</span><span>Costo unitario</span></div>
              <div v-for="receipt in inventoryReceipts.slice(0, 10)" :key="receipt.id" class="table-row receipt-history-row">
                <span>{{ formatDate(receipt.created_at) }}</span>
                <span>{{ receipt.product_name }}</span>
                <span>{{ receipt.quantity }}</span>
                <span>{{ [receipt.supplier, receipt.reference].filter(Boolean).join(' · ') || '—' }}</span>
                <span>{{ receipt.unit_cost === null ? '—' : money(receipt.unit_cost, receipt.currency) }}</span>
              </div>
            </div>
            <div v-else class="empty-management compact">Todavía no hay entradas de inventario.</div>
          </section>
        </div>

        <div v-if="activeView === 'inventory-import' && authUser?.role === 'admin'" class="management-panel inventory-import-panel">
          <div class="management-toolbar">
            <div><p>Inicio asistido</p><h2>Importa el inventario real</h2></div>
            <button type="button" class="secondary-button" @click="downloadInventoryImportTemplate">Descargar plantilla CSV</button>
          </div>
          <p class="inventory-import-intro">
            La carga afecta solo a <b>{{ activeStore?.name || 'la sucursal activa' }}</b>. Las existencias de cada fila incluida se establecen como conteo real; los productos que no aparezcan no cambian. Para productos existentes se conservan precio, nombre y categoría; solo se puede completar un SKU vacío. El catálogo y los SKU son compartidos entre sucursales.
          </p>
          <div class="inventory-import-grid">
            <section class="inventory-import-card">
              <span class="inventory-import-step">01</span>
              <h3>Selecciona tu archivo</h3>
              <p>CSV UTF-8 exportado desde Excel. Máximo 1 MB y 5,000 filas.</p>
              <label class="inventory-import-file">
                <input type="file" accept=".csv,text/csv" :disabled="inventoryImportBusy" @change="handleInventoryImportFile">
                <span>Elegir archivo CSV</span>
              </label>
              <b v-if="inventoryImportFileName" class="inventory-import-filename">{{ inventoryImportFileName }}</b>
            </section>
            <section class="inventory-import-card">
              <span class="inventory-import-step">02</span>
              <h3>Relaciona las columnas</h3>
              <p>Las sugerencias locales usan los encabezados. La IA remota solo recibe esos encabezados, nunca las filas.</p>
              <div v-if="inventoryImportHeaders.length" class="inventory-import-mapping">
                <label v-for="field in inventoryImportFields" :key="field.key">
                  <span>{{ field.label }}<i v-if="field.required"> · obligatorio</i></span>
                  <BackOfficeSearchSelect v-model="inventoryImportMapping[field.key]" :disabled="inventoryImportBusy" @change="handleInventoryImportMappingChange">
                    <option value="">— Selecciona encabezado —</option>
                    <option v-for="header in inventoryImportHeaders" :key="header" :value="header">{{ header }}</option>
                  </BackOfficeSearchSelect>
                </label>
              </div>
              <p v-else class="inventory-import-empty">Carga un archivo para mostrar los encabezados.</p>
              <div class="inventory-import-actions">
                <button type="button" class="secondary-button" :disabled="!inventoryImportHeaders.length || inventoryImportBusy" @click="suggestInventoryImportMappingWithAi">
                  {{ inventoryImportBusy ? 'Procesando…' : 'Sugerir con IA' }}
                </button>
                <button type="button" class="primary-button" :disabled="!inventoryImportHeaders.length || inventoryImportBusy" @click="previewInventoryImport">
                  {{ inventoryImportBusy ? 'Validando…' : 'Generar vista previa' }}
                </button>
              </div>
            </section>
          </div>
          <div v-if="inventoryImportNotice" class="inventory-import-notice" role="status">{{ inventoryImportNotice }}</div>
          <div v-if="inventoryImportError" class="inventory-import-error" role="alert">{{ inventoryImportError }}</div>
          <section v-if="inventoryImportSummary" class="inventory-import-preview">
            <div class="inventory-import-preview-heading">
              <div><p>03 · Revisión</p><h3>Vista previa de importación</h3></div>
              <button
                type="button"
                class="primary-button"
                :disabled="inventoryImportBusy || inventoryImportSummary.errors > 0 || !inventoryImportFingerprint"
                @click="commitInventoryImport"
              >
                {{ inventoryImportBusy ? 'Aplicando…' : 'Confirmar importación' }}
              </button>
            </div>
            <div class="inventory-import-summary">
              <span><b>{{ inventoryImportSummary.total }}</b> filas</span>
              <span><b>{{ inventoryImportSummary.ready }}</b> listas</span>
              <span><b>{{ inventoryImportSummary.toCreate }}</b> nuevos</span>
              <span><b>{{ inventoryImportSummary.toUpdate }}</b> existentes</span>
              <span :class="{ 'has-errors': inventoryImportSummary.errors > 0 }"><b>{{ inventoryImportSummary.errors }}</b> con error</span>
            </div>
            <p v-if="inventoryImportSummary.errors" class="inventory-import-warning">Corrige las filas con error y vuelve a generar la vista previa. No se aplicará ningún cambio mientras haya errores.</p>
            <div class="inventory-import-table-wrap">
              <table class="inventory-import-table">
                <thead><tr><th>Fila</th><th>Producto</th><th>SKU</th><th>Existencia</th><th>Acción</th><th>Validación</th></tr></thead>
                <tbody>
                  <tr v-for="row in inventoryImportVisibleRows" :key="row.recordNumber" :class="{ 'import-row-error': row.error }">
                    <td>{{ row.recordNumber }}</td>
                    <td>{{ row.name || '—' }}</td>
                    <td>{{ row.sku || '—' }}</td>
                    <td>{{ row.quantity ?? '—' }}</td>
                    <td>{{ row.action === 'create' ? 'Crear' : row.action === 'update' ? 'Actualizar' : '—' }}</td>
                    <td>{{ row.error || 'Lista' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div v-if="inventoryImportPreviewRows.length > inventoryImportPageSize" class="inventory-import-pagination">
              <button type="button" class="secondary-button" :disabled="inventoryImportPage === 0" @click="inventoryImportPage--">Anterior</button>
              <span>Filas {{ inventoryImportPage * inventoryImportPageSize + 1 }}–{{ Math.min((inventoryImportPage + 1) * inventoryImportPageSize, inventoryImportPreviewRows.length) }} de {{ inventoryImportPreviewRows.length }} · página {{ inventoryImportPage + 1 }} de {{ inventoryImportPageCount }}</span>
              <button type="button" class="secondary-button" :disabled="inventoryImportPage + 1 >= inventoryImportPageCount" @click="inventoryImportPage++">Siguiente</button>
            </div>
            <p class="inventory-import-footnote">Las filas sin SKU se vinculan por nombre solo cuando hay una coincidencia única. Los productos nuevos requieren precio y las categorías deben existir previamente.</p>
          </section>
        </div>

        <div v-if="activeView === 'purchasing'" class="management-panel">
          <div class="management-toolbar">
            <div><p>Abastecimiento</p><h2>{{ purchaseOrders.length }} órdenes de compra · {{ stockTransfers.length }} traspasos</h2></div>
            <div class="toolbar-actions">
              <button v-if="canPerformAction('manage_inventory')" type="button" class="secondary-button" @click="editSupplier()">Agregar proveedor</button>
              <button v-if="canPerformAction('manage_inventory') && stores.length > 1" type="button" class="secondary-button" @click="openTransfer()">Nuevo traspaso</button>
              <button v-if="canPerformAction('manage_inventory')" type="button" class="primary-button" @click="openPurchaseOrder()">Nueva orden de compra</button>
            </div>
          </div>

          <section class="top-products">
            <h3>Proveedores</h3>
            <div v-for="supplier in suppliers" :key="supplier.id" class="top-product-row">
              <span><b>{{ supplier.name }}</b><small>{{ [supplier.contact, supplier.phone, supplier.email].filter(Boolean).join(' · ') || supplier.website || supplier.address || 'Sin datos de contacto' }}</small></span>
              <span v-if="canPerformAction('manage_inventory')" class="employee-actions">
                <button type="button" class="row-action-button" @click="editSupplier(supplier)">Editar</button>
                <button type="button" class="row-action-button danger" @click="archiveSupplier(supplier)">Archivar</button>
              </span>
            </div>
            <p v-if="suppliers.length === 0">Todavía no hay proveedores registrados.</p>
          </section>

          <section class="top-products">
            <h3>Órdenes de compra</h3>
            <article v-for="order in purchaseOrders" :key="order.id" class="receipt-card">
              <div class="receipt-main"><span class="receipt-icon">OC</span><span><b>Orden n.º {{ order.id }} · {{ order.supplier_name }}</b><small>{{ formatDate(order.created_at) }} · {{ order.reference || 'Sin referencia' }}</small></span></div>
              <div class="receipt-lines">{{ order.lines.map(line => `${line.ordered_quantity} × ${line.product_name} (${line.received_quantity} recibidas)`).join(", ") }}</div>
              <div class="receipt-payment"><span>{{ statusLabel(order.status) }} · {{ order.currency }}</span><b>{{ money(order.lines.reduce((sum, line) => sum + line.ordered_quantity * line.expected_unit_cost, 0), order.currency) }}</b></div>
              <span class="employee-actions">
                <button v-if="order.status === 'draft'" type="button" class="refund-button" @click="sendPurchaseOrder(order)">Enviar</button>
                <button v-if="order.status === 'sent' || order.status === 'partially_received'" type="button" class="refund-button" @click="receivePurchaseOrder(order)">Recibir restante</button>
                <button v-if="order.status !== 'received' && order.status !== 'closed' && order.status !== 'cancelled'" type="button" class="refund-button" @click="cancelPurchaseOrder(order)">Cancelar</button>
              </span>
            </article>
            <p v-if="purchaseOrders.length === 0">Todavía no hay órdenes de compra registradas.</p>
          </section>

          <section class="top-products">
            <h3>Traspasos de inventario</h3>
            <article v-for="transfer in stockTransfers" :key="transfer.id" class="receipt-card">
              <div class="receipt-main"><span class="receipt-icon">TR</span><span><b>Traspaso n.º {{ transfer.id }}</b><small>{{ transfer.source_store_name }} → {{ transfer.destination_store_name }}</small></span></div>
              <div class="receipt-lines">{{ transfer.lines.map(line => `${line.requested_quantity} × ${line.product_name} (${line.received_quantity} recibidas)`).join(", ") }}</div>
              <div class="receipt-payment"><span>{{ statusLabel(transfer.status) }}</span><b>{{ transfer.reference || 'Sin referencia' }}</b></div>
              <span class="employee-actions">
                <button v-if="canPerformAction('manage_inventory') && transfer.status === 'draft' && transfer.source_store_id === selectedStoreId" type="button" class="refund-button" @click="dispatchTransfer(transfer)">Enviar</button>
                <button v-if="canPerformAction('manage_inventory') && (transfer.status === 'dispatched' || transfer.status === 'partially_received') && transfer.destination_store_id === selectedStoreId" type="button" class="refund-button" @click="receiveTransfer(transfer)">Recibir restante</button>
                <button v-if="canPerformAction('manage_inventory') && transfer.status === 'draft' && transfer.source_store_id === selectedStoreId" type="button" class="refund-button" @click="cancelTransfer(transfer)">Cancelar</button>
              </span>
            </article>
            <p v-if="stockTransfers.length === 0">Todavía no hay traspasos registrados.</p>
          </section>
        </div>

        <div v-if="activeView === 'receipts'" class="management-panel">
          <div class="management-toolbar">
            <div><p>Historial de ventas</p><h2>{{ sales.length }} tickets</h2></div>
            <button type="button" class="primary-button" @click="loadData()">Actualizar</button>
          </div>
          <div class="receipt-list">
            <div v-if="sales.length === 0" class="empty-management"><span>⌁</span><h3>Aún no hay tickets</h3><p>Las ventas completadas aparecerán aquí.</p></div>
            <article v-for="sale in sales" :key="sale.id" class="receipt-card">
              <div class="receipt-main"><span class="receipt-icon">▤</span><span><b>{{ sale.receiptNumber }}</b><small>{{ formatDate(sale.createdAt) }}</small></span></div>
              <div class="receipt-lines">{{ sale.lines.map(line => `${formatQuantity(line.quantity)} ${measurementUnitLabel(line.unitCode)} × ${line.name}${line.refundedQuantity ? ` (${formatQuantity(line.refundedQuantity)} reembolsadas)` : ''}`).join(", ") }}</div>
              <div class="receipt-payment"><span>{{ paymentLabel(sale.paymentMethod) }} · {{ sale.currency }} · {{ statusLabel(sale.status) }}</span><b>{{ money(sale.total, sale.currency) }}</b></div>
              <span class="receipt-actions">
                <button type="button" class="refund-button" @click="printReceipt(sale)">Imprimir ticket</button>
                <button type="button" class="refund-button" :disabled="sale.status === 'refunded'" @click="startRefund(sale)">{{ sale.status === 'refunded' ? 'Reembolsado' : 'Reembolsar artículos' }}</button>
              </span>
            </article>
          </div>
        </div>

        <div v-if="activeView === 'stores'" class="management-panel">
          <div class="management-toolbar"><div><p>Sucursales</p><h2>{{ stores.length }} sucursales</h2></div><button v-if="authUser?.role === 'admin'" type="button" class="primary-button" @click="editStore()">Agregar sucursal</button></div>
          <div class="store-grid">
            <article v-for="store in stores" :key="store.id" class="store-card">
              <span class="store-card-icon">⌂</span><b>{{ store.name }}</b><small>{{ store.address || 'Domicilio no configurado' }}</small>
              <span class="status-badge">Activa</span>
              <span v-if="authUser?.role === 'admin'" class="employee-actions">
                <button type="button" class="row-action-button" @click="editStore(store)">Editar</button>
                <button type="button" class="row-action-button danger" @click="archiveStore(store)">Archivar</button>
              </span>
            </article>
          </div>
        </div>

        <div v-if="activeView === 'customers'" class="management-panel">
          <div class="management-toolbar">
            <div><p>Directorio de clientes</p><h2>{{ customers.length }} clientes</h2></div>
            <div class="toolbar-actions">
              <button v-if="authUser?.role === 'admin'" type="button" class="secondary-button" @click="openLoyaltyConfig">Configurar lealtad</button>
              <label v-if="canPerformAction('import_customers')" class="secondary-button customer-import-button" :class="{ disabled: customerImportLoading }">
                {{ customerImportLoading ? 'Importando…' : 'Importar CSV' }}
                <input type="file" accept=".csv,text/csv" :disabled="customerImportLoading" @change="handleCustomerCsvInput">
              </label>
              <button type="button" class="primary-button" @click="editCustomer()">Agregar cliente</button>
            </div>
          </div>
          <div class="inventory-table">
            <div class="table-head employee-head"><span>Nombre</span><span>Teléfono</span><span>Correo electrónico</span><span>Puntos</span><span>Acciones</span></div>
            <div v-for="customer in customers" :key="customer.id" class="table-row employee-row">
              <span class="item-name"><i class="employee-avatar">{{ customer.name.charAt(0) }}</i><b>{{ customer.name }}</b></span>
              <span>{{ customer.phone || '—' }}</span><span>{{ customer.email || '—' }}</span><span>{{ customer.points }}</span>
              <span class="employee-actions">
                <button type="button" class="row-action-button" @click="editCustomer(customer)">Editar</button>
                <button v-if="canPerformAction('delete_customers')" type="button" class="row-action-button danger" @click="deleteCustomer(customer)">Archivar</button>
              </span>
            </div>
            <div v-if="customers.length === 0" class="empty-management">Aún no hay clientes registrados.</div>
          </div>
        </div>

        <div v-if="activeView === 'employees' && canPerformAction('manage_employees')" class="management-panel">
          <div class="management-toolbar">
            <div><p>Equipo</p><h2>{{ users.length }} personas</h2></div>
            <button v-if="canPerformAction('manage_employees')" type="button" class="primary-button" @click="editEmployee()">Agregar empleado</button>
          </div>
          <div class="inventory-table">
            <div class="table-head employee-head"><span>Nombre</span><span>Usuario</span><span>Rol</span><span>Estado</span><span>Acciones</span></div>
            <div v-for="user in users" :key="user.id" class="table-row employee-row">
              <span class="item-name"><i class="employee-avatar">{{ user.name.charAt(0) }}</i><b>{{ user.name }}</b></span>
              <span>{{ user.username }}</span><span>{{ roleLabel(user.role) }}<small>{{ user.role === 'admin' ? 'Todas las sucursales' : user.storeIds.map(id => stores.find(store => store.id === id)?.name).filter(Boolean).join(', ') }}</small></span><span><b :class="{ low: !user.active }">{{ user.active ? 'Activo' : 'Inactivo' }}</b></span>
              <span class="employee-actions">
                <button type="button" class="row-action-button" @click="editEmployee(user)">Editar</button>
                <button type="button" class="row-action-button" @click="toggleEmployeeStatus(user)">{{ user.active ? 'Desactivar' : 'Activar' }}</button>
              </span>
            </div>
            <div v-if="users.length === 0" class="empty-management">{{ authUser?.role === 'admin' ? 'No hay cuentas de empleados registradas.' : 'No hay cajeros administrables asignados exclusivamente a esta sucursal.' }}</div>
          </div>
        </div>
        <div v-else-if="activeView === 'employees'" class="management-panel">
          <div class="empty-management"><h3>Acceso restringido</h3><p>Tu rol no tiene permiso para administrar empleados.</p></div>
        </div>

        <div v-if="activeView === 'reports'" class="management-panel">
          <div class="management-toolbar">
            <div><p>Rendimiento</p><h2>Resumen de ventas</h2></div>
            <div class="report-actions">
              <input v-model="reportDate" type="date" aria-label="Fecha del reporte">
              <input v-model="reportStoreId" type="text" maxlength="40" aria-label="Identificador de sucursal" placeholder="SUC001">
              <button type="button" class="primary-button" @click="generateDailyReport">Generar respaldo</button>
              <button type="button" class="secondary-button" @click="exportData('csv')">Exportar CSV</button>
              <button type="button" class="secondary-button" @click="exportData('json')">Exportar JSON</button>
            </div>
          </div>
          <div class="report-grid">
            <template v-for="totals in report.totalsByCurrency" :key="totals.currency">
              <article><span>Ingresos · {{ totals.currency }}</span><b>{{ money(totals.revenue, totals.currency) }}</b></article>
              <article><span>Impuestos · {{ totals.currency }}</span><b>{{ money(totals.tax, totals.currency) }}</b></article>
              <article><span>Descuentos · {{ totals.currency }}</span><b>{{ money(totals.discount, totals.currency) }}</b></article>
            </template>
            <article><span>Tickets</span><b>{{ report.count }}</b></article>
            <article><span>Pocas existencias</span><b>{{ report.lowStock }}</b></article>
          </div>
          <div class="top-products">
            <div class="report-chart-heading"><h3>Artículos más vendidos</h3><span>Unidades vendidas</span></div>
            <ol v-if="reportProductChart.length" class="report-product-chart">
              <li v-for="product in reportProductChart" :key="`${product.name}-${product.currency}`">
                <span class="report-product-chart-name">{{ product.name }}</span>
                <div class="report-product-chart-track" aria-hidden="true">
                  <span :style="{ width: product.barWidth }"></span>
                </div>
                <b>{{ product.quantity }} {{ product.quantity === 1 ? 'unidad' : 'unidades' }}</b>
                <small>{{ money(product.revenue, product.currency) }} · {{ product.currency }}</small>
              </li>
            </ol>
            <p v-if="report.topProducts.length === 0">Aún no hay ventas completadas.</p>
          </div>
        </div>

        <div v-if="activeView === 'forecasts'" class="management-panel forecast-panel">
          <div class="management-toolbar">
            <div>
              <p>Planeación basada en datos</p>
              <h2>Ventas, caja, clientes e inventario</h2>
            </div>
            <button type="button" class="primary-button" :disabled="forecastLoading || !selectedForecastStoreIds.length" @click="generateForecasts">
              {{ forecastLoading ? 'Calculando…' : 'Actualizar pronósticos' }}
            </button>
          </div>
          <p class="forecast-intro">
            Proyecciones para 7 y 30 días, calculadas con hasta 56 días históricos y patrones semanales.
            La IA agrega contexto y recomendaciones; las cifras proyectadas permanecen calculadas por el POS.
          </p>
          <section class="forecast-store-picker" aria-labelledby="forecast-store-picker-title">
            <div>
              <h3 id="forecast-store-picker-title">Sucursales para comparar</h3>
              <p>Solo se muestran sucursales asignadas a tu cuenta. Esta selección no cambia la sucursal activa del POS. Máximo 10 por consulta.</p>
            </div>
            <div class="forecast-store-options">
              <label v-for="store in stores" :key="store.id" class="forecast-store-option">
                <input type="checkbox" :checked="forecastStoreSelected(store.id)" @change="toggleForecastStore(store.id)">
                <span>{{ store.name }}</span>
              </label>
            </div>
            <small>{{ selectedForecastStoreIds.length }} de 10 sucursales seleccionadas</small>
          </section>
          <p v-if="forecastError" class="ai-query-error" role="alert">{{ forecastError }}</p>
          <div v-if="forecastLoading" class="empty-management compact" role="status">Calculando proyecciones con el historial disponible…</div>
          <div v-else-if="forecastData" class="forecast-results">
            <p class="forecast-generated">
              Generado {{ formatDate(forecastData.generatedAt) }} · Datos completos del {{ forecastData.branches[0]?.historyStart }} al {{ forecastData.branches[0]?.historyEnd }}
            </p>
            <section v-for="branch in forecastData.branches" :key="branch.storeId" class="forecast-branch">
              <div class="forecast-branch-heading">
                <div><p>Sucursal</p><h3>{{ branch.storeName }}</h3></div>
                <span>{{ branch.metrics[0]?.forecast.activeDays || 0 }} días con ventas de {{ forecastData.historyDays }}</span>
              </div>
              <div class="forecast-metric-grid">
                <article v-for="metric in branch.metrics" :key="metric.key" class="forecast-metric-card">
                  <span>{{ metric.label }}</span>
                  <div class="forecast-horizon-values">
                    <div><small>7 días</small><b>{{ forecastMetricValue(metric.key, metric.forecast.projections[7].total, metric.currency) }}</b></div>
                    <div><small>30 días</small><b>{{ forecastMetricValue(metric.key, metric.forecast.projections[30].total, metric.currency) }}</b></div>
                  </div>
                  <small>Promedio diario reciente: {{ forecastMetricValue(metric.key, metric.forecast.historyAveragePerDay, metric.currency) }}</small>
                  <div class="forecast-quality">
                    <span :class="`forecast-confidence ${metric.forecast.confidence}`">Confianza {{ forecastConfidenceLabel(metric.forecast.confidence) }}</span>
                    <span>Tendencia: {{ forecastTrendLabel(metric.forecast.trendPercent) }}</span>
                  </div>
                </article>
              </div>
              <p class="forecast-cash-note">
                Los pronósticos financieros se muestran por separado en MXN y USD. El flujo neto estima efectivo cobrado menos reembolsos, más entradas y menos retiros; no incluye el fondo inicial.
              </p>
              <section class="forecast-charts" :aria-label="`Gráficas de proyección diaria para ${branch.storeName}`">
                <div class="forecast-charts-heading">
                  <div><h4>Comparación de promedios diarios</h4><p>Histórico frente al promedio diario proyectado para cada indicador.</p></div>
                  <small>Escala independiente por indicador · rojo indica flujo negativo</small>
                </div>
                <div class="forecast-chart-grid">
                  <article v-for="metric in branch.metrics" :key="`chart-${metric.key}`" class="forecast-chart-card">
                    <h5>{{ metric.label }}</h5>
                    <ol class="forecast-chart-bars">
                      <li v-for="bar in forecastChartBars(metric)" :key="bar.label">
                        <span>{{ bar.label }}</span><b>{{ bar.displayValue }}</b>
                        <div class="forecast-chart-track" aria-hidden="true">
                          <span :class="{ negative: bar.negative }" :style="{ width: bar.barWidth }"></span>
                        </div>
                      </li>
                    </ol>
                  </article>
                </div>
              </section>
              <section class="forecast-inventory">
                <div class="management-toolbar">
                  <div><p>Demanda estimada de productos</p><h3>Inventario por sucursal</h3></div>
                </div>
                <div v-if="branch.inventory.length" class="inventory-table">
                  <div class="table-head forecast-inventory-head"><span>Producto</span><span>Existencia</span><span>Demanda 7 d</span><span>Demanda 30 d</span><span>Cobertura</span><span>Estado</span></div>
                  <div v-for="product in branch.inventory" :key="product.productId" class="table-row forecast-inventory-row">
                    <span><b>{{ product.name }}</b><small>Confianza {{ forecastConfidenceLabel(product.confidence) }}</small></span>
                    <span>{{ product.stock }}</span>
                    <span>{{ forecastQuantity(product.forecast7) }}</span>
                    <span>{{ forecastQuantity(product.forecast30) }}</span>
                    <span>{{ product.daysOfStock === null ? '—' : `${product.daysOfStock} días` }}</span>
                    <span><b class="forecast-risk" :class="product.risk">{{ forecastRiskLabel(product.risk) }}</b></span>
                  </div>
                </div>
                <div v-else class="empty-management compact">No hay suficiente historial de artículos vendidos para estimar la demanda.</div>
              </section>
            </section>
            <section class="forecast-ai-card">
              <header class="forecast-ai-result-header">
                <span class="forecast-ai-result-icon" aria-hidden="true">✦</span>
                <div>
                  <p>ANÁLISIS INTELIGENTE</p>
                  <h3>Perspectiva y recomendaciones</h3>
                  <small>Lectura de tendencias y riesgos por sucursal</small>
                </div>
                <span v-if="forecastAiReportId" class="forecast-ai-report-chip">Análisis #{{ forecastAiReportId }}</span>
              </header>
              <p v-if="forecastAiError" class="ai-query-error" role="alert">{{ forecastAiError }} Las proyecciones cuantitativas siguen disponibles.</p>
              <div v-else-if="forecastAiMessage" class="forecast-ai-result">
                <div class="forecast-ai-summary">
                  <span class="forecast-ai-summary-mark" aria-hidden="true">✓</span>
                  <span><b>Pronóstico generado</b><small>La IA analizó {{ forecastData?.branches.length || 0 }} sucursales y sus tendencias.</small></span>
                  <span class="forecast-ai-summary-period">7 y 30 días</span>
                </div>
                <section class="forecast-ai-content">
                  <div class="forecast-ai-content-heading">
                    <h4>Informe ejecutivo</h4>
                    <span v-if="forecastData">Generado {{ formatDate(forecastData.generatedAt) }}</span>
                  </div>
                  <div class="forecast-ai-text ai-answer-text" v-html="forecastAiHtml"></div>
                </section>
                <div v-if="forecastAiSources.length" class="forecast-ai-provenance">
                  <span class="forecast-ai-provenance-icon" aria-hidden="true">⌕</span>
                  <span><b>Fuentes verificadas</b><small>Inventario actual de {{ forecastAiSources.length }} sucursales; cifras históricas y proyecciones del POS.</small></span>
                </div>
                <div class="ai-export-actions forecast-ai-export">
                  <b>Exportar este pronóstico</b>
                  <button
                    v-for="format in aiAnalysisExportFormats"
                    :key="format"
                    type="button"
                    class="secondary-button"
                    :disabled="officeExporting !== null"
                    @click="exportForecastAnalysis(format)"
                  >
                    {{ officeExporting === format ? 'Exportando…' : format.toUpperCase() }}
                  </button>
                </div>
                <p v-if="officeExportError" class="ai-query-error" role="alert">{{ officeExportError }}</p>
              </div>
              <div v-else class="forecast-ai-placeholder">
                <span class="forecast-ai-placeholder-icon" aria-hidden="true">✧</span>
                <span><b>El análisis de IA aparecerá aquí</b><small>Al terminar el cálculo, recibirás una lectura estructurada con comparaciones, riesgos y recomendaciones.</small></span>
              </div>
            </section>
            <p class="forecast-disclaimer">
              Las proyecciones son estimaciones, no resultados garantizados. No anticipan promociones, cierres, cambios de precio ni eventos extraordinarios; valida las recomendaciones antes de realizar compras o movimientos de caja.
            </p>
          </div>
          <div v-else-if="!forecastError" class="empty-management compact">Selecciona una o más sucursales para consultar sus proyecciones.</div>
        </div>

        <div v-if="activeView === 'backups' && authUser?.role === 'admin'" class="management-panel backups-panel">
          <div class="management-toolbar">
            <div><p>Respaldos operativos del punto de venta</p><h2>Programación y ejecuciones</h2></div>
            <button type="button" class="secondary-button" @click="refreshBackups">↻ Actualizar</button>
          </div>
          <div class="backup-settings-grid">
            <section class="backup-card">
              <h3>Programación automática</h3>
              <label class="backup-enabled"><input v-model="backupSettings.enabled" type="checkbox"><span>Generar respaldos diariamente</span></label>
              <label class="backup-time-field">Hora local
                <input v-model="backupSettings.scheduled_time" type="time" :disabled="!backupSettings.enabled">
              </label>
              <p>Zona horaria del servidor: {{ backupSettings.timezone }}. Si el servicio se reinicia después de la hora programada, generará el respaldo pendiente al iniciar.</p>
              <div class="backup-actions">
                <button type="button" class="primary-button" :disabled="backupSettingsSaving" @click="saveBackupSettings">{{ backupSettingsSaving ? 'Guardando…' : 'Guardar programación' }}</button>
                <button type="button" class="secondary-button" :disabled="backupRunning" @click="runBackupNow">{{ backupRunning ? 'Generando…' : 'Generar ahora' }}</button>
              </div>
            </section>
            <section class="backup-card backup-retention">
              <h3>Retención</h3>
              <strong>{{ backupSettings.retention_days }} días</strong>
              <p>Los respaldos JSON vencidos se eliminan automáticamente después de una ejecución correcta. Incluyen ventas, cierres de caja, inventario y estado operativo.</p>
              <small>Esto no crea copias de la base de datos.</small>
            </section>
          </div>
          <p v-if="backupError" class="ai-query-error" role="alert">{{ backupError }}</p>
          <section class="backup-history">
            <div class="management-toolbar"><div><p>Historial</p><h2>Últimas ejecuciones</h2></div><small v-if="backupSettings.last_scheduled_date">Última fecha programada: {{ backupSettings.last_scheduled_date }}</small></div>
            <div v-if="backupRuns.length" class="inventory-table">
              <div class="table-head backup-run-head"><span>Inicio</span><span>Origen</span><span>Fecha</span><span>Estado</span><span>Respaldos</span><span>Eliminados</span></div>
              <div v-for="run in backupRuns" :key="run.id" class="table-row backup-run-row">
                <span>{{ formatDate(run.started_at) }}</span>
                <span>{{ run.trigger_type === 'scheduled' ? 'Programado' : 'Manual' }}</span>
                <span>{{ run.report_date }}</span>
                <span><b :class="{ low: run.status === 'failed' }">{{ run.status === 'completed' ? 'Completado' : run.status === 'running' ? 'En curso' : 'Fallido' }}</b></span>
                <span>{{ run.snapshot_count }}</span>
                <span>{{ run.deleted_count }}</span>
                <small v-if="run.error" class="backup-run-error">{{ run.error }}</small>
              </div>
            </div>
            <div v-else class="empty-management compact">Todavía no hay ejecuciones registradas.</div>
          </section>
        </div>

        <div v-if="activeView === 'superadmin' && authUser?.isSuperadmin" class="management-panel superadmin-console">
          <header class="superadmin-header">
            <div><p>CONTROL GLOBAL SAAS</p><h2>Superadministrador</h2><span>{{ superadminStatus?.superadmin || authUser.username }}</span></div>
            <button type="button" class="secondary-button" :disabled="superadminLoading" @click="loadSuperadminConsole">{{ superadminLoading ? 'Actualizando…' : 'Actualizar datos' }}</button>
          </header>
          <p v-if="superadminError" class="superadmin-alert" role="alert">{{ superadminError }}</p>
          <nav class="superadmin-tabs" aria-label="Secciones SaaS">
            <button type="button" :class="{ active: superadminTab === 'overview' }" @click="superadminTab = 'overview'">Resumen</button>
            <button type="button" :class="{ active: superadminTab === 'accounts' }" @click="superadminTab = 'accounts'">Cuentas <b>{{ superadminStatus?.accounts ?? 0 }}</b></button>
            <button type="button" :class="{ active: superadminTab === 'plans' }" @click="superadminTab = 'plans'">Planes <b>{{ superadminPlans.length }}</b></button>
            <button type="button" :class="{ active: superadminTab === 'subscriptions' }" @click="superadminTab = 'subscriptions'">Suscripciones <b>{{ superadminStatus?.subscriptions ?? 0 }}</b></button>
            <button type="button" :class="{ active: superadminTab === 'logs' }" @click="superadminTab = 'logs'">Logs</button>
          </nav>

          <section v-if="superadminTab === 'overview'" class="superadmin-overview">
            <div class="superadmin-metrics">
              <button type="button" @click="superadminTab = 'accounts'"><span>SA</span><small>CUENTAS SAAS</small><strong>{{ superadminStatus?.accounts ?? 0 }}</strong><i>›</i></button>
              <button type="button" @click="superadminTab = 'subscriptions'"><span>SU</span><small>SUSCRIPCIONES</small><strong>{{ superadminStatus?.subscriptions ?? 0 }}</strong><i>›</i></button>
              <button type="button" @click="superadminTab = 'subscriptions'"><span>OK</span><small>ACTIVAS</small><strong>{{ superadminStatus?.active_subscriptions ?? 0 }}</strong><i>›</i></button>
            </div>
            <div class="superadmin-overview-grid">
              <article class="superadmin-card"><header><div><p>Actividad reciente</p><h3>Cuentas SaaS</h3></div></header>
                <div v-if="superadminAccounts.length" class="superadmin-record-list">
                  <button v-for="account in superadminAccounts.slice(0, 5)" :key="account.id" type="button" @click="superadminTab = 'accounts'; editSuperadminAccount(account)">
                    <span class="superadmin-avatar">{{ account.name.charAt(0).toUpperCase() }}</span><span><b>{{ account.name }}</b><small>{{ account.owner_name }} · {{ account.owner_username }} · {{ account.tenant_role === 'admin' ? 'Administrador' : 'Sin administrador' }} · {{ account.store_count }} sucursales</small></span><em :class="{ suspended: account.status === 'suspended' }">{{ account.status }}</em>
                  </button>
                </div><p v-else class="superadmin-empty">No hay cuentas SaaS registradas.</p>
              </article>
              <article class="superadmin-card"><header><div><p>Catálogo</p><h3>Planes comerciales</h3></div></header>
                <div v-if="superadminPlans.length" class="superadmin-plan-list">
                  <button v-for="plan in superadminPlans.slice(0, 5)" :key="plan.id" type="button" @click="superadminTab = 'plans'; editSuperadminPlan(plan)">
                    <span><b>{{ plan.name }}</b><small>{{ plan.code }}</small></span><strong>{{ plan.amount === null ? 'Cotización' : `${plan.amount} MXN` }}</strong>
                  </button>
                </div><p v-else class="superadmin-empty">No hay planes registrados.</p>
              </article>
            </div>
          </section>

          <section v-if="superadminTab === 'logs'" class="superadmin-logs-section">
            <nav class="superadmin-tabs" aria-label="Tipo de logs">
              <button type="button" :class="{ active: superadminLogsTab === 'api' }" @click="superadminLogsTab = 'api'">Errores API</button>
              <button type="button" :class="{ active: superadminLogsTab === 'email' }" @click="superadminLogsTab = 'email'">Correo</button>
            </nav>
            <SuperadminErrorLogPanel v-if="superadminLogsTab === 'api'" />
            <SuperadminEmailLogPanel v-else />
          </section>

          <section v-if="superadminTab === 'accounts'" class="superadmin-section">
            <div class="superadmin-section-grid">
              <form class="superadmin-card superadmin-form" @submit.prevent="saveSuperadminAccount">
                <header><div><p>{{ superadminAccountForm.id === null ? 'Nueva cuenta' : `Cuenta #${superadminAccountForm.id}` }}</p><h3>{{ superadminAccountForm.id === null ? 'Crear cuenta SaaS' : 'Editar cuenta SaaS' }}</h3></div></header>
                <label v-if="superadminAccountForm.id === null">Usuario propietario<BackOfficeSearchSelect v-model="superadminAccountForm.ownerUserId"><option :value="null">Selecciona un usuario</option><option v-for="user in superadminUsers" :key="user.id" :value="user.id">{{ user.name }} · {{ user.username }}</option></BackOfficeSearchSelect></label>
                <label>Nombre comercial<input v-model="superadminAccountForm.name" type="text" maxlength="160" placeholder="Ej. Panadería Central"></label>
                <label>Estado<BackOfficeSearchSelect v-model="superadminAccountForm.status"><option value="active">Activa</option><option value="suspended">Suspendida</option></BackOfficeSearchSelect></label>
                <div class="superadmin-form-actions"><button type="submit" class="primary-button" :disabled="superadminLoading">{{ superadminAccountForm.id === null ? 'Crear cuenta' : 'Guardar cambios' }}</button><button v-if="superadminAccountForm.id !== null" type="button" class="secondary-button" @click="resetSuperadminAccountForm">Cancelar</button></div>
              </form>
              <article class="superadmin-card superadmin-list-card"><header><div><p>Directorio</p><h3>Cuentas SaaS</h3></div><span>{{ superadminAccounts.length }}</span></header>
                <div v-if="superadminAccounts.length" class="superadmin-record-list">
                  <article v-for="account in superadminAccounts" :key="account.id" class="superadmin-record">
                    <span class="superadmin-avatar">{{ account.name.charAt(0).toUpperCase() }}</span><span><b>{{ account.name }}</b><small>{{ account.owner_name }} · {{ account.owner_username }} · {{ account.tenant_role === 'admin' ? 'Administrador' : 'Sin administrador' }} · {{ account.store_count }} sucursales</small></span><em :class="{ suspended: account.status === 'suspended' }">{{ account.status }}</em>
                    <div><button type="button" @click="editSuperadminAccount(account)">Editar</button><button type="button" :disabled="superadminLoading || account.status === 'suspended'" @click="deleteSuperadminAccount(account.id)">Suspender</button></div>
                  </article>
                </div><p v-else class="superadmin-empty">No hay cuentas SaaS registradas.</p>
              </article>
            </div>
          </section>

          <section v-if="superadminTab === 'plans'" class="superadmin-section">
            <div class="superadmin-section-grid">
              <form class="superadmin-card superadmin-form" @submit.prevent="saveSuperadminPlan">
                <header><div><p>Catálogo comercial</p><h3>{{ superadminPlans.some(plan => plan.code === superadminPlanForm.code) ? 'Editar plan' : 'Crear plan' }}</h3></div></header>
                <label>Código<input v-model="superadminPlanForm.code" type="text" maxlength="80" pattern="[a-z0-9_-]+" placeholder="starter" :disabled="superadminPlans.some(plan => plan.code === superadminPlanForm.code)"></label>
                <label>Nombre<input v-model="superadminPlanForm.name" type="text" maxlength="160" placeholder="Starter"></label>
                <label>Descripción<input v-model="superadminPlanForm.description" type="text" maxlength="500" placeholder="Descripción comercial"></label>
                <label>Precio mensual MXN<input v-model.number="superadminPlanForm.amount" type="number" min="0" step="0.01" placeholder="249"></label>
                <label>Estado<BackOfficeSearchSelect v-model="superadminPlanForm.status"><option value="active">Activo</option><option value="draft">Borrador</option><option value="archived">Archivado</option></BackOfficeSearchSelect></label>
                <div class="superadmin-form-actions"><button type="submit" class="primary-button" :disabled="superadminLoading">Guardar plan</button><button type="button" class="secondary-button" @click="resetSuperadminPlanForm">Limpiar</button></div>
              </form>
              <article class="superadmin-card superadmin-list-card"><header><div><p>Oferta disponible</p><h3>Planes comerciales</h3></div><span>{{ superadminPlans.length }}</span></header>
                <div v-if="superadminPlans.length" class="superadmin-plan-list large">
                  <article v-for="plan in superadminPlans" :key="plan.id" class="superadmin-plan-row"><span class="superadmin-plan-code">{{ plan.code.slice(0, 2).toUpperCase() }}</span><span><b>{{ plan.name }}</b><small>{{ plan.description || 'Sin descripción' }}</small></span><strong>{{ plan.amount === null ? 'Cotización' : `${plan.amount} MXN` }}</strong><em :class="{ suspended: plan.status !== 'active' }">{{ plan.status }}</em><div><button type="button" @click="editSuperadminPlan(plan)">Editar</button><button type="button" :disabled="superadminLoading || plan.status === 'archived'" @click="deleteSuperadminPlan(plan.code)">Archivar</button></div></article>
                </div><p v-else class="superadmin-empty">No hay planes registrados.</p>
              </article>
            </div>
          </section>

          <section v-if="superadminTab === 'subscriptions'" class="superadmin-section">
            <div class="superadmin-section-grid">
              <form class="superadmin-card superadmin-form" @submit.prevent="saveSuperadminSubscription">
                <header><div><p>{{ superadminSubscriptionForm.id === null ? 'Nueva suscripción' : `Suscripción #${superadminSubscriptionForm.id}` }}</p><h3>{{ superadminSubscriptionForm.id === null ? 'Crear contrato' : 'Editar contrato' }}</h3></div></header>
                <label>Cuenta<BackOfficeSearchSelect v-model="superadminSubscriptionForm.accountId"><option :value="null">Selecciona una cuenta</option><option v-for="account in superadminAccounts" :key="account.id" :value="account.id">{{ account.name }} · #{{ account.id }}</option></BackOfficeSearchSelect></label>
                <label>Plan<BackOfficeSearchSelect v-model="superadminSubscriptionForm.planCode"><option value="">Selecciona un plan</option><option v-for="plan in superadminPlans.filter(item => item.status === 'active')" :key="plan.code" :value="plan.code">{{ plan.name }}</option></BackOfficeSearchSelect></label>
                <label>Estado<BackOfficeSearchSelect v-model="superadminSubscriptionForm.status"><option value="trialing">Prueba</option><option value="active">Activa</option><option value="past_due">Pago vencido</option><option value="grace_period">Periodo de gracia</option><option value="canceled">Cancelada</option><option value="expired">Expirada</option><option value="incomplete">Incompleta</option><option value="suspended">Suspendida</option></BackOfficeSearchSelect></label>
                <label>Fin del periodo<input v-model="superadminSubscriptionForm.currentPeriodEnd" type="datetime-local"></label>
                <label class="backup-enabled"><input v-model="superadminSubscriptionForm.cancelAtPeriodEnd" type="checkbox"><span>Cancelar al finalizar el periodo</span></label>
                <div class="superadmin-form-actions"><button type="submit" class="primary-button" :disabled="superadminLoading">{{ superadminSubscriptionForm.id === null ? 'Crear suscripción' : 'Guardar cambios' }}</button><button v-if="superadminSubscriptionForm.id !== null" type="button" class="secondary-button" @click="resetSuperadminSubscriptionForm">Cancelar</button></div>
              </form>
              <article class="superadmin-card superadmin-list-card"><header><div><p>Contratos vigentes</p><h3>Suscripciones</h3></div><span>{{ superadminSubscriptions.length }}</span></header>
                <div v-if="superadminSubscriptions.length" class="superadmin-record-list">
                  <article v-for="subscription in superadminSubscriptions" :key="subscription.id" class="superadmin-subscription-row">
                    <span class="superadmin-avatar">{{ (subscription.account_name || 'C').charAt(0).toUpperCase() }}</span><span><b>{{ subscription.account_name || `Cuenta #${subscription.account_id}` }}</b><small>{{ subscription.plan_name || subscription.plan_code }}</small></span><em :class="{ suspended: subscription.status === 'suspended' || subscription.status === 'canceled' || subscription.status === 'expired' }">{{ subscription.status }}</em><small v-if="subscription.current_period_end">{{ formatDate(subscription.current_period_end) }}</small>
                    <div><button type="button" @click="editSuperadminSubscription(subscription)">Editar</button><button v-if="subscription.status !== 'suspended' && subscription.status !== 'canceled'" type="button" :disabled="superadminLoading" @click="setSuperadminSubscriptionState(subscription.id, 'suspend')">Suspender</button><button v-else type="button" :disabled="superadminLoading" @click="setSuperadminSubscriptionState(subscription.id, 'reactivate')">Reactivar</button><button type="button" :disabled="superadminLoading || subscription.status === 'canceled'" @click="deleteSuperadminSubscription(subscription.id)">Cancelar</button></div>
                  </article>
                </div><p v-else class="superadmin-empty">No hay suscripciones registradas.</p>
              </article>
            </div>
          </section>
        </div>

        <div v-if="activeView === 'settings' && authUser?.role === 'admin'" class="management-panel">
          <div class="management-toolbar">
            <div><p>Preferencias generales</p><h2>Moneda principal</h2></div>
            <span class="status"><i></i> Actual: {{ systemCurrency }}</span>
          </div>
          <section class="backup-card system-currency-card">
            <h3>Tipo de moneda</h3>
            <p>Selecciona la moneda principal. Se consultará una cotización en línea y se convertirán los precios vigentes de productos, variantes y modificadores antes de aplicarla.</p>
            <label class="backup-time-field" for="system-currency">Moneda del sistema
              <BackOfficeSearchSelect id="system-currency" aria-label="Moneda del sistema" v-model="systemCurrencySelection" class="system-currency-select" :disabled="currencyQuoteLoading || systemCurrencySaving" @change="loadCurrencyQuote">
                <option value="MXN">MXN — Peso mexicano</option>
                <option value="USD">USD — Dólar estadounidense</option>
              </BackOfficeSearchSelect>
            </label>
            <div v-if="systemCurrencySelection === systemCurrency" class="system-currency-guidance" role="status">
              <b>No hay cambios pendientes</b>
              <span>Elige una moneda distinta para consultar el tipo de cambio e iniciar la conversión.</span>
            </div>
            <div v-else-if="currencyQuoteLoading" class="system-currency-quote" role="status">Consultando la tasa de referencia…</div>
            <div v-else-if="systemCurrencyQuote" class="system-currency-quote" aria-live="polite">
              <b>Tipo de cambio de referencia · Frankfurter</b>
              <span v-if="systemCurrencyQuote.fromCurrency === 'USD'">1 USD = {{ systemCurrencyQuote.usdToMxn.toFixed(4) }} MXN · fecha {{ systemCurrencyQuote.rateDate }}</span>
              <span v-else>1 MXN = {{ (1 / systemCurrencyQuote.usdToMxn).toFixed(6) }} USD · fecha {{ systemCurrencyQuote.rateDate }}</span>
              <small>Se actualizarán {{ systemCurrencyQuote.affectedCounts.products }} productos, {{ systemCurrencyQuote.affectedCounts.variants }} variantes, {{ systemCurrencyQuote.affectedCounts.modifiers }} modificadores y {{ systemCurrencyQuote.affectedCounts.discounts }} descuentos de importe fijo.</small>
              <small v-if="systemCurrencyQuote.openShiftCount > 0" class="system-currency-blocker">No se puede guardar todavía: hay {{ systemCurrencyQuote.openShiftCount }} turnos abiertos en el sistema. Cierra todos los turnos de todas las sucursales y vuelve a consultar la cotización.</small>
              <small v-else class="system-currency-ready">Cotización lista. Al aplicar, se convertirán los precios actuales del catálogo en todas las sucursales.</small>
              <button type="button" class="secondary-button" :disabled="systemCurrencySaving" @click="loadCurrencyQuote">Actualizar cotización</button>
            </div>
            <div v-else-if="systemCurrencySelection !== systemCurrency" class="system-currency-quote">
              <span>Primero consulta la cotización para habilitar la conversión.</span>
              <button type="button" class="secondary-button" :disabled="currencyQuoteLoading || systemCurrencySaving" @click="loadCurrencyQuote">Consultar tipo de cambio</button>
            </div>
            <p class="system-currency-note">Las ventas, compras, costos recibidos y cierres ya registrados conservarán su importe y moneda originales. Los reportes separan los totales por moneda. Cierra todos los turnos antes de aplicar el cambio.</p>
            <p v-if="systemCurrencyError" class="ai-query-error" role="alert">{{ systemCurrencyError }}</p>
            <div class="backup-actions">
              <button type="button" class="primary-button" :disabled="systemCurrencySaving || currencyQuoteLoading || systemCurrencySelection === systemCurrency || !systemCurrencyQuote || systemCurrencyQuote.openShiftCount > 0" @click="saveSystemCurrency">
                {{ systemCurrencySaving ? 'Convirtiendo…' : 'Convertir precios y aplicar' }}
              </button>
            </div>
          </section>
        </div>

        <div v-if="activeView === 'shifts'" class="management-panel">
          <div class="management-toolbar">
            <div>
              <p>{{ authUser?.posMode && !currentShift.shift ? 'PASO 1 · INICIAR TURNO' : 'Control de caja' }}</p>
              <h2>{{ currentShift.shift ? 'Turno actual' : authUser?.posMode ? 'Abre tu caja para comenzar' : 'No hay un turno abierto' }}</h2>
              <small v-if="authUser?.posMode && !currentShift.shift" class="pos-shift-guidance">Registra el efectivo inicial. Al abrir el turno, volverás directamente a ventas.</small>
            </div>
            <button v-if="authUser?.posMode && currentShift.shift" type="button" class="secondary-button" @click="selectView('pos')">Volver a ventas</button>
          </div>
          <div v-if="currentShift.shift && currentShift.summary" class="shift-summary-grid">
          <article><span>Fondo inicial · {{ currentShift.shift.currency }}</span><b>{{ money(currentShift.shift.opening_cash, currentShift.shift.currency) }}</b></article>
          <article><span>Ventas en efectivo</span><b>{{ money(currentShift.summary.cashSales, currentShift.shift.currency) }}</b></article>
          <article><span>Reembolsos en efectivo</span><b>{{ money(currentShift.summary.cashRefunds, currentShift.shift.currency) }}</b></article>
          <article><span>Entradas / retiros</span><b>{{ money(currentShift.summary.cashIn, currentShift.shift.currency) }} / {{ money(currentShift.summary.cashOut, currentShift.shift.currency) }}</b></article>
          <article class="shift-expected"><span>Efectivo esperado en caja · {{ currentShift.shift.currency }}</span><b>{{ money(currentShift.summary.expectedCash, currentShift.shift.currency) }}</b></article>
          </div>
          <div v-if="currentShift.shift" class="shift-actions">
            <article class="shift-cash-form">
              <div><b>Movimiento de efectivo</b><small>Registra el efectivo que entra o sale de la caja.</small></div>
              <label>Tipo<BackOfficeSearchSelect v-model="cashMovementForm.type"><option value="cash_in">Entrada de efectivo</option><option value="cash_out">Retiro de efectivo</option></BackOfficeSearchSelect></label>
              <label>Monto ({{ currentShift.shift.currency }})<input v-model.number="cashMovementForm.amount" type="number" min="0.01" step="0.01"></label>
              <label>Motivo<input v-model="cashMovementForm.reason" type="text" maxlength="200" placeholder="Motivo (opcional)"></label>
              <button type="button" class="primary-button" @click="saveCashMovement">Registrar movimiento</button>
            </article>
            <article class="shift-cash-form">
              <div><b>Cerrar turno</b><small>Cuenta el efectivo y compáralo con el saldo esperado.</small></div>
              <label>Efectivo contado al cierre ({{ currentShift.shift.currency }})<input v-model.number="shiftClosingCash" type="number" min="0" step="0.01"></label>
              <p v-if="shiftCloseDifference !== null" :class="{ 'shift-discrepancy': shiftCloseDifference !== 0 }">
                {{ shiftCloseDifference === 0 ? 'Sin descuadre' : `Descuadre: ${money(shiftCloseDifference, currentShift.shift.currency)}` }}
              </p>
              <label v-if="shiftCloseDifference !== null && shiftCloseDifference !== 0">
                Motivo del descuadre
                <input v-model="shiftCloseReason" type="text" maxlength="500" required placeholder="Describe brevemente la diferencia">
              </label>
              <button type="button" class="secondary-button" :disabled="shiftCloseSaving || shiftClosingCash === null || (shiftCloseDifference !== null && shiftCloseDifference !== 0 && !shiftCloseReason.trim())" @click="closeShift">
                {{ shiftCloseSaving ? 'Cerrando turno…' : 'Cerrar y conciliar' }}
              </button>
            </article>
          </div>
          <article v-else class="shift-open-card">
            <div v-if="authUser?.posMode"><b>Fondo inicial de caja</b><small>Ingresa el efectivo disponible al iniciar tu turno.</small></div>
            <label>Fondo inicial ({{ systemCurrency }})<input v-model.number="shiftOpeningCash" type="number" min="0" step="0.01"></label>
            <button type="button" class="primary-button" :disabled="shiftOpenSaving" @click="openShift">{{ shiftOpenSaving ? 'Abriendo turno…' : authUser?.posMode ? 'Abrir caja y comenzar ventas' : 'Abrir turno' }}</button>
          </article>
          <div v-if="currentShift.shift" class="shift-document-actions">
            <button type="button" class="secondary-button" @click="printCashShiftReceipt">Imprimir comprobante de apertura / Guardar PDF</button>
          </div>
          <article v-if="closedShiftReceipt" class="shift-close-result" role="status">
            <div>
              <b>Turno #{{ closedShiftReceipt.shift.id }} cerrado</b>
              <small>Efectivo esperado: {{ money(closedShiftReceipt.summary.expectedCash, closedShiftReceipt.shift.currency) }} · contado: {{ money(closedShiftReceipt.summary.countedCash ?? closedShiftReceipt.shift.closing_cash ?? 0, closedShiftReceipt.shift.currency) }}</small>
              <small :class="{ 'shift-discrepancy': closedShiftReceipt.summary.difference !== 0 }">
                {{ closedShiftReceipt.summary.difference === 0 ? 'Cierre conciliado' : `Descuadre: ${money(closedShiftReceipt.summary.difference, closedShiftReceipt.shift.currency)}` }}
              </small>
            </div>
            <button type="button" class="primary-button" @click="printCashShiftReceipt">Imprimir comprobante / Guardar PDF</button>
          </article>
          <article v-if="currentShift.shift || closedShiftReceipt" class="cash-shift-print-document">
            <template v-if="closedShiftReceipt">
              <h1>Comprobante de cierre de caja</h1>
              <p>Turno #{{ closedShiftReceipt.shift.id }}</p>
              <p>Apertura: {{ new Date(closedShiftReceipt.shift.opened_at).toLocaleString('es-MX') }}</p>
              <p>Cierre: {{ closedShiftReceipt.shift.closed_at ? new Date(closedShiftReceipt.shift.closed_at).toLocaleString('es-MX') : '—' }}</p>
              <hr>
              <p>Fondo inicial: {{ money(closedShiftReceipt.shift.opening_cash, closedShiftReceipt.shift.currency) }}</p>
              <p>Ventas en efectivo: {{ money(closedShiftReceipt.summary.cashSales, closedShiftReceipt.shift.currency) }}</p>
              <p>Reembolsos en efectivo: {{ money(closedShiftReceipt.summary.cashRefunds, closedShiftReceipt.shift.currency) }}</p>
              <p>Entradas: {{ money(closedShiftReceipt.summary.cashIn, closedShiftReceipt.shift.currency) }}</p>
              <p>Salidas: {{ money(closedShiftReceipt.summary.cashOut, closedShiftReceipt.shift.currency) }}</p>
              <p>Efectivo esperado: {{ money(closedShiftReceipt.summary.expectedCash, closedShiftReceipt.shift.currency) }}</p>
              <p>Efectivo contado: {{ money(closedShiftReceipt.summary.countedCash ?? closedShiftReceipt.shift.closing_cash ?? 0, closedShiftReceipt.shift.currency) }}</p>
              <p>Diferencia: {{ money(closedShiftReceipt.summary.difference ?? 0, closedShiftReceipt.shift.currency) }}</p>
              <p v-if="closedShiftReceipt.shift.close_reason">Motivo del descuadre: {{ closedShiftReceipt.shift.close_reason }}</p>
            </template>
            <template v-else-if="currentShift.shift">
              <h1>Comprobante de apertura de caja</h1>
              <p>Turno #{{ currentShift.shift.id }}</p>
              <p>Apertura: {{ new Date(currentShift.shift.opened_at).toLocaleString('es-MX') }}</p>
              <p>Fondo inicial: {{ money(currentShift.shift.opening_cash, currentShift.shift.currency) }}</p>
            </template>
            <hr>
            <p>Documento generado por dinamicStation</p>
          </article>
          <div v-if="currentShift.movements.length" class="shift-movement-list">
            <h3>Historial de movimientos de efectivo</h3>
            <div v-for="movement in currentShift.movements" :key="movement.id">
              <span>{{ movement.type === 'cash_in' ? 'Entrada de efectivo' : 'Retiro de efectivo' }} · {{ movement.reason || 'Sin motivo indicado' }}</span>
              <b>{{ movement.type === 'cash_in' ? '+' : '−' }}{{ money(movement.amount, currentShift.shift.currency) }}</b>
            </div>
          </div>
        </div>

        <div v-if="activeView === 'integrations' || activeView === 'backoffice-ai'" class="management-panel ai-management-panel" :class="{ 'ai-backoffice-theme': activeView === 'backoffice-ai' }">
          <header class="ai-page-hero">
            <div class="ai-page-hero-copy">
              <span class="ai-page-icon" aria-hidden="true">{{ activeView === 'backoffice-ai' ? '▥' : '✦' }}</span>
              <div>
                <p class="ai-page-eyebrow">{{ activeView === 'backoffice-ai' ? 'IA · ANÁLISIS DE BACK OFFICE' : 'IA · ASISTENTE DE OPERACIÓN' }}</p>
                <h2>{{ activeView === 'backoffice-ai' ? 'Entiende tu operación' : 'Pregunta sobre tu negocio' }}</h2>
                <p class="ai-page-description">
                  {{ activeView === 'backoffice-ai'
                    ? 'Explora indicadores agregados de ventas, caja, inventario, compras y equipo. Solo lectura y sin datos personales.'
                    : 'Elige fuentes y sucursales, escribe tu pregunta y recibe una respuesta basada en los datos disponibles.' }}
                </p>
              </div>
            </div>
            <div class="ai-page-hero-actions">
              <span class="ai-connection-pill" :class="{
                connected: officeConnectionStatus === 'connected',
                checking: officeConnectionStatus === 'checking',
                disconnected: officeConnectionStatus === 'unavailable'
              }" role="status">
                <i aria-hidden="true"></i>
                {{ officeConnectionStatus === 'checking' ? 'Conectando' : officeConnectionStatus === 'connected' ? 'IA disponible' : 'Sin conexión' }}
              </span>
              <button
                type="button"
                class="secondary-button ai-connection-refresh"
                :disabled="officeConnectionStatus === 'checking'"
                @click="loadOfficeData"
              >
                <span aria-hidden="true">↻</span>
                {{ officeConnectionStatus === 'checking' ? 'Actualizando…' : 'Actualizar conexión' }}
              </button>
            </div>
          </header>
          <div class="ai-connection-banner" :class="{ disconnected: officeConnectionStatus === 'unavailable' }" role="status">
            <span class="ai-connection-indicator"></span>
            <div>
              <b>{{ officeConnectionStatus === 'checking' ? 'Verificando el servicio' : officeConnectionStatus === 'connected' ? 'Listo para ayudarte' : 'No se pudo conectar con IA' }}</b>
              <small>{{ officeConnectionStatus === 'unavailable' ? officeConnectionError : officeConnectionStatus === 'connected' ? 'Las consultas se envían al Centro de Control IA local y usan sus integraciones registradas.' : 'Consultando el servicio de IA local.' }}</small>
            </div>
          </div>
          <p v-if="officeSetupMessage" class="ai-setup-message">{{ officeSetupMessage }}</p>
          <p v-if="officeSetupError" class="ai-query-error" role="alert">{{ officeSetupError }}</p>
          <div v-if="activeView === 'backoffice-ai'" class="ai-connection-banner ai-scope-banner" role="note">
            <span class="ai-connection-indicator"></span>
            <div><b>Alcance de datos</b><small>Consulta únicamente agregados del día y sucursales autorizadas. Para comparar periodos, usa consultas separadas; la fuente no contiene datos personales ni cubre todos los campos detallados de cada vista.</small></div>
          </div>
          <section class="integration-layout ai-layout">
            <aside class="ai-sources">
              <header class="ai-section-heading">
                <span class="ai-step-number">01</span>
                <div><p>PASO 1</p><h3>{{ activeView === 'backoffice-ai' ? 'Elige qué analizar' : 'Elige tus fuentes' }}</h3></div>
                <span class="ai-selection-count">{{ selectedOfficeSources.length }}</span>
              </header>
              <p class="ai-helper">{{ activeView === 'backoffice-ai' ? 'Selecciona los indicadores que quieres incluir.' : 'Combina una o más fuentes para construir tu consulta.' }}</p>
              <div class="ai-source-actions">
                <button type="button" class="secondary-button" :disabled="!visibleOfficeOperations.length" @click="selectAllOfficeSources">Seleccionar todas</button>
                <button type="button" class="secondary-button" :disabled="!selectedOfficeSources.length" @click="clearOfficeSources">Limpiar</button>
              </div>
              <p v-if="officeSourceError" class="ai-query-error" role="alert">{{ officeSourceError }}</p>
              <section class="ai-branch-selector" aria-labelledby="ai-branch-selector-title">
                <h4 id="ai-branch-selector-title">Sucursales para comparar</h4>
                <p>Solo puedes consultar sucursales asignadas a tu cuenta. Esta selección no cambia la sucursal activa del POS. Máximo 10 combinaciones por consulta.</p>
                <label v-for="store in stores" :key="store.id" class="ai-branch-option">
                  <input type="checkbox" :checked="isOfficeStoreSelected(store.id)" @change="toggleOfficeStore(store.id)">
                  <span>{{ store.name }}</span>
                </label>
              </section>
              <div v-for="entry in visibleOfficeOperations" :key="entry.key" class="integration-card ai-source-card">
                <label class="ai-source-heading">
                  <input type="checkbox" :checked="isOfficeSourceSelected(entry.key)" @change="toggleOfficeSource(entry.key)">
                  <span><b>{{ entry.operation.name }}</b><small>{{ entry.integration.name }}<template v-if="entry.operation.description"> · {{ entry.operation.description }}</template></small></span>
                </label>
                <div v-if="isOfficeSourceSelected(entry.key)" class="ai-params">
                  <label v-for="param in (entry.operation.query_params || []).filter(param => param !== 'store_id')" :key="param">
                    {{ param === 'date' ? 'Fecha' : param }}
                    <input
                      :type="param === 'date' ? 'date' : 'text'"
                      :value="officeParamValue(entry.key, param)"
                      @input="setOfficeParam(entry.key, param, ($event.target as HTMLInputElement).value)"
                    >
                  </label>
                </div>
                <small v-if="officeLastQueryForSource(entry.key)" class="ai-source-freshness">
                  Última consulta guardada: {{ formatDate(officeLastQueryForSource(entry.key)) }}
                </small>
              </div>
              <div v-if="!visibleOfficeOperations.length && !officeSourceError" class="empty-management compact">{{ activeView === 'backoffice-ai' ? 'No está registrada la operación backoffice-summary en POS Operaciones del Centro de Control local.' : 'No hay fuentes disponibles en Centro de Control IA local.' }}</div>
            </aside>
            <section class="office-query ai-query">
              <header class="ai-section-heading">
                <span class="ai-step-number">02</span>
                <div><p>PASO 2</p><h3>{{ activeView === 'backoffice-ai' ? 'Pide tu análisis' : 'Haz tu pregunta' }}</h3></div>
              </header>
              <p class="ai-helper">Sé concreto: indica qué quieres comparar, resumir o entender.</p>
              <div class="ai-query-context" role="status">
                <b>Contexto de esta consulta</b>
                <span>Sucursales: {{ officeSelectedStoreSummary() }}</span>
                <span>Fuentes: {{ selectedOfficeOperations.length }} · Consultas fuente/sucursal: {{ officeSelectedQueryCount }} de 10</span>
              </div>
              <details class="ai-prompt-templates" :class="{ 'ai-prompt-templates-backoffice': activeView === 'backoffice-ai' }">
                <summary>
                  <span class="ai-prompt-icon" aria-hidden="true">{{ activeView === 'backoffice-ai' ? '▥' : '✦' }}</span>
                  <span class="ai-prompt-summary-copy">
                    <b>Preguntas rápidas</b>
                    <small>{{ activeView === 'backoffice-ai' ? 'Atajos para revisar indicadores del back office.' : 'Elige una pregunta para empezar tu consulta.' }}</small>
                  </span>
                  <span class="ai-prompt-count">{{ activeView === 'backoffice-ai' ? backofficePromptCount : officePromptCount }}</span>
                  <span class="ai-prompt-chevron" aria-hidden="true">⌄</span>
                </summary>
                <div class="ai-prompt-content">
                  <p class="ai-prompt-intro">{{ activeView === 'backoffice-ai' ? 'Usa una pregunta preparada para explorar los agregados disponibles.' : 'Las sugerencias se adaptan a las fuentes operativas de la consulta.' }}</p>
                  <section v-for="group in (activeView === 'backoffice-ai' ? backofficePromptGroups : officePromptGroups)" :key="group.label" class="ai-prompt-group">
                    <b>{{ group.label }}</b>
                    <div>
                      <button v-for="template in group.templates" :key="template.label" type="button" class="ai-prompt-chip" @click="applyOfficePromptTemplate(template)">
                        {{ template.label }}
                      </button>
                    </div>
                  </section>
                </div>
              </details>
              <details v-if="officePreviousConversation.length" class="ai-conversation-history">
                <summary>Conversación previa · {{ officePreviousConversation.length }} mensajes</summary>
                <div v-for="(turn, index) in officePreviousConversation" :key="`${index}-${turn.role}`" :class="`ai-conversation-turn ${turn.role}`">
                  <b>{{ turn.role === 'user' ? 'Tú' : 'IA' }}</b>
                  <p>{{ turn.content }}</p>
                </div>
                <small>El contexto previo solo se reutiliza si permanecen iguales la sucursal, las fuentes y sus filtros.</small>
              </details>
              <div v-if="selectedOfficeOperations.length" class="ai-selected-context">
                <b>Fuentes seleccionadas</b>
                <span v-for="entry in selectedOfficeOperations" :key="entry.key">
                  {{ entry.operation.name }} · {{ entry.integration.name }}
                  <small>Fecha: {{ officeParamValue(entry.key, 'date') || '—' }} · Sucursales: {{ officeSourceStoreSummary(entry) }}</small>
                </span>
              </div>
              <label class="ai-question-field">
                {{ officeConversationTurns.length ? 'Pregunta o seguimiento' : '¿Qué deseas saber?' }}
                <textarea v-model="officeQuestion" rows="5" :placeholder="officeConversationTurns.length ? 'Ejemplo: ¿Qué sucursal tuvo el mayor cambio y por qué?' : activeView === 'backoffice-ai' ? 'Ejemplo: Resume los indicadores del día y destaca qué conviene revisar.' : 'Ejemplo: Resume las ventas del día y señala los principales cambios.'"></textarea>
              </label>
              <div class="ai-query-actions">
                <button type="button" class="primary-button" :disabled="officeQueryLoading" @click="askOfficeSystems">
                  {{ officeQueryLoading ? 'Consultando…' : officeConversationTurns.length ? 'Enviar seguimiento' : activeView === 'backoffice-ai' ? 'Generar análisis' : 'Consultar a la IA' }}
                </button>
                <button type="button" class="secondary-button" :disabled="!officeQuestion.trim() || !selectedOfficeSources.length" @click="saveOfficeFavorite">
                  Guardar favorita
                </button>
                <button v-if="officeConversationTurns.length" type="button" class="secondary-button" :disabled="officeQueryLoading" @click="startNewOfficeConversation">
                  Nueva conversación
                </button>
              </div>
              <p v-if="officeQueryError" class="ai-query-error" role="alert">{{ officeQueryError }}</p>
              <p v-if="officeLibraryError" class="ai-query-error" role="alert">{{ officeLibraryError }}</p>
              <details class="ai-library">
                <summary>Historial y favoritas · {{ officeHistory.length }} análisis · {{ officeFavorites.length }} preguntas</summary>
                <p class="ai-library-note">Se guardan únicamente en este navegador y quedan separados por cuenta.</p>
                <section>
                  <h4>Favoritas</h4>
                  <div v-for="favorite in officeFavorites" :key="favorite.id" class="ai-library-row">
                    <span>{{ favorite.question }}</span>
                    <button type="button" class="secondary-button" @click="useOfficeFavorite(favorite)">Usar</button>
                    <button type="button" class="secondary-button" @click="removeOfficeFavorite(favorite.id)">Quitar</button>
                  </div>
                  <p v-if="!officeFavorites.length" class="ai-library-empty">Todavía no hay preguntas favoritas.</p>
                </section>
                <section>
                  <div class="ai-library-heading"><h4>Historial reciente</h4><button type="button" class="secondary-button" :disabled="!officeHistory.length" @click="clearOfficeHistory">Borrar historial</button></div>
                  <div v-for="entry in officeHistory" :key="entry.id" class="ai-library-row">
                    <span><b>{{ entry.question }}</b><small>{{ formatDate(entry.savedAt) }} · Reporte {{ entry.reportId }}</small></span>
                    <button type="button" class="secondary-button" @click="openOfficeHistory(entry)">Ver</button>
                    <button type="button" class="secondary-button" :disabled="officeQueryLoading" @click="repeatOfficeHistory(entry)">Repetir</button>
                  </div>
                  <p v-if="!officeHistory.length" class="ai-library-empty">Todavía no hay análisis guardados.</p>
                </section>
              </details>
            </section>
          </section>
          <section v-if="officeAnswer" :key="officeAnswer.reportId" ref="officeAnswerElement" class="ai-answer">
            <header class="ai-answer-header">
              <div class="ai-answer-identity">
                <span class="ai-answer-mark">✦</span>
                <div><p>ANÁLISIS DEL POS</p><h2>Respuesta de la IA</h2><small>Reporte {{ officeAnswer.reportId }} · Consulta: {{ formatDate(officeAnswer.savedAt) }}</small></div>
              </div>
              <div class="ai-answer-meta"><span class="ai-model-chip">{{ officeAnswer.model }}</span></div>
            </header>
            <p v-if="officeQueryLoading" class="ai-analysis-progress" role="status">Consultando nuevos datos; se conserva visible el último análisis correcto.</p>
            <div class="ai-answer-content">
              <div class="ai-content-heading"><h3>Resultado</h3><time>{{ formatDate(officeAnswer.savedAt) }}</time></div>
              <div class="ai-answer-text" v-html="officeAnswerHtml"></div>
            </div>
            <div class="ai-citations">
              <div class="ai-content-heading"><h3>Fuentes consultadas</h3></div>
              <div class="ai-source-tags">
                <span v-for="source in officeAnswer.sources" :key="source.id"><i>{{ source.id }}</i>{{ source.integration }} · {{ source.operation }}<small v-if="source.store_id"> · {{ officeStoreName(source.store_id) }}</small></span>
              </div>
              <small class="ai-freshness-note">La hora indica cuándo se generó esta consulta; la fecha de actualización de los datos depende de cada sistema de origen.</small>
            </div>
            <footer class="ai-answer-footer">
              <div class="ai-export-label"><b>Guardar este análisis</b><small>Exporta la respuesta y sus fuentes.</small></div>
              <div class="ai-export-actions">
                <button v-for="format in aiAnalysisExportFormats" :key="format" type="button" class="secondary-button" :disabled="officeExporting !== null" @click="exportOfficeAnswer(format)">
                  {{ officeExporting === format ? 'Exportando…' : format.toUpperCase() }}
                </button>
              </div>
              <p v-if="officeExportError" class="ai-query-error" role="alert">{{ officeExportError }}</p>
            </footer>
          </section>
          <section v-else class="ai-answer-empty">
            <span class="ai-answer-empty-icon">✦</span>
            <div><h3>{{ officeQueryLoading ? 'Consultando tus fuentes…' : 'Tu análisis aparecerá aquí' }}</h3><p>{{ officeQueryLoading ? 'Se están reuniendo los datos seleccionados. Puedes revisar el contexto elegido mientras se prepara la respuesta.' : 'Selecciona fuentes, escribe una pregunta o elige una pregunta rápida.' }}</p></div>
          </section>
        </div>
        <div v-if="activeView === 'print-downloads'" class="management-panel print-downloads-panel">
          <div class="management-toolbar">
            <div><p>Aplicaciones de impresión</p><h2>Instaladores por plataforma</h2></div>
            <button type="button" class="secondary-button" :disabled="printClientReleaseLoading" @click="loadPrintClientReleases">
              {{ printClientReleaseLoading ? 'Actualizando…' : 'Actualizar' }}
            </button>
          </div>
          <p class="print-downloads-intro">En Android, abre el POS desde Pandemana Print POS y selecciona Bluetooth/USB para envío directo o un servicio de impresión Android como RawBT (instalado y habilitado en Ajustes de impresión). Chrome conserva su diálogo de impresión si se usa fuera del cliente nativo. En Windows, instala el cliente de impresión correspondiente.</p>
          <p v-if="printClientReleaseError" class="ai-query-error" role="alert">{{ printClientReleaseError }}</p>
          <p v-if="printClientReleaseLoading && !printClientReleases.length" class="empty-management compact" role="status">Consultando instaladores disponibles…</p>
          <div v-else-if="printClientReleases.length" class="print-release-grid">
            <article v-for="release in printClientReleases" :key="release.id" class="print-release-card">
              <span class="print-release-platform">{{ release.platform === 'android' ? 'ANDROID' : 'WINDOWS' }}{{ release.channel === 'pilot' ? ' · PILOTO' : '' }}</span>
              <h3>{{ release.platform === 'android' ? 'Tableta Android' : 'Equipo Windows' }}</h3>
              <p class="print-release-description">{{ release.description }}</p>
              <dl>
                <div><dt>Versión</dt><dd>{{ release.version }}</dd></div>
                <div><dt>Sistema mínimo</dt><dd>{{ release.minOs }}</dd></div>
                <div><dt>Archivo</dt><dd>{{ release.fileName }} · {{ formatFileSize(release.fileSizeBytes) }}</dd></div>
                <div><dt>Publicado</dt><dd>{{ formatDate(release.updatedAt) }}</dd></div>
              </dl>
              <p class="print-release-checksum"><b>SHA-256</b><code>{{ release.sha256 }}</code></p>
              <a class="primary-button print-release-download" :href="release.downloadUrl">{{ release.channel === 'pilot' ? 'Descargar APK piloto' : 'Descargar e instalar' }}</a>
            </article>
          </div>
          <div v-else-if="!printClientReleaseLoading && !printClientReleaseError" class="empty-management print-downloads-empty">
            <span>↓</span>
            <h3>Aún no hay instaladores de producción publicados</h3>
            <p>Los enlaces aparecerán aquí cuando los paquetes de Android y Windows estén compilados, verificados y cargados en el servidor.</p>
          </div>
        </div>
      </section>
    </main>
    <main v-else class="pos-app workspace-access-error" role="alert">
      <h1>Acceso no disponible</h1>
      <p>No se pudo verificar el acceso a TPV o Back Office. Intenta cargar tus permisos nuevamente.</p>
      <button class="primary-button" type="button" @click="loadData">Reintentar</button>
    </main>

    <Transition name="ai-processing">
      <div v-if="officeQueryLoading || forecastLoading || forecastAiLoading" class="ai-processing-backdrop">
        <section class="ai-processing-modal" role="status" aria-live="polite" aria-atomic="true">
          <div class="ai-processing-orbit" aria-hidden="true"><span>✦</span><i></i><b></b></div>
          <p class="ai-processing-eyebrow">{{ officeQueryLoading ? 'ASISTENTE DE IA' : 'MÉTRICAS PREDICTIVAS' }}</p>
          <h2>
            {{ officeQueryLoading
              ? officeQueryStage === 'thinking' ? 'La IA está pensando' : 'Consultando tus fuentes'
              : forecastAiLoading ? 'La IA está pensando' : 'Preparando tu pronóstico' }}
          </h2>
          <p class="ai-processing-copy">
            {{ officeQueryLoading
              ? officeQueryStage === 'thinking'
                ? 'La IA está organizando los resultados y preparando una respuesta clara para tu consulta.'
                : 'Estamos reuniendo los datos de las fuentes y sucursales seleccionadas.'
              : forecastAiLoading
                ? 'Estamos analizando tendencias, sucursales e inventario para generar recomendaciones.'
                : 'Estamos procesando el historial y calculando las proyecciones para tus sucursales.' }}
          </p>
          <div class="ai-processing-progress" aria-hidden="true"><span></span></div>
          <div class="ai-processing-steps">
            <span :class="{
              complete: officeQueryLoading ? officeQueryStage === 'thinking' : forecastAiLoading,
              active: officeQueryLoading ? officeQueryStage === 'sources' : forecastLoading
            }">
              <i>{{ officeQueryLoading ? officeQueryStage === 'thinking' ? '✓' : '01' : forecastAiLoading ? '✓' : '01' }}</i>
              <b>{{ officeQueryLoading ? 'Consultando fuentes' : 'Proyección de datos' }}</b>
            </span>
            <span :class="{ active: officeQueryLoading ? officeQueryStage === 'thinking' : forecastAiLoading }">
              <i>02</i><b>{{ officeQueryLoading ? 'Respuesta de IA' : 'Análisis de IA' }}</b>
            </span>
          </div>
          <div class="ai-processing-dots" aria-hidden="true"><i></i><i></i><i></i></div>
        </section>
      </div>
    </Transition>

    <button v-if="activeView === 'pos' && !sidebarOpen" class="mobile-cart-button" type="button" @click="cartOpen = true">
      <span>Carrito</span><strong>{{ cartCount }}</strong><b>{{ money(total) }}</b>
    </button>
  </div>

  <template v-if="authUser">
  <Transition name="inventory-alert">
    <div v-if="inventoryRiskAlertOpen" class="inventory-alert-backdrop" @click.self="dismissInventoryRiskAlert">
      <section class="inventory-alert-modal" role="dialog" aria-modal="true" aria-labelledby="inventory-alert-title">
        <header class="inventory-alert-header">
          <span class="inventory-alert-symbol" aria-hidden="true">✦</span>
          <div><small>{{ forecastAiMessage ? 'ANÁLISIS IA COMPLETADO' : 'ALERTA PREDICTIVA DE INVENTARIO' }}</small><h2 id="inventory-alert-title">Inventario en riesgo</h2></div>
          <button type="button" aria-label="Cerrar alerta de inventario" @click="dismissInventoryRiskAlert">×</button>
        </header>
        <p class="inventory-alert-intro">La proyección detectó artículos que conviene revisar para evitar faltantes.</p>
        <div class="inventory-alert-list">
          <article
            v-for="product in inventoryRiskAlertItems"
            :key="`${product.storeId}-${product.productId}`"
            class="inventory-alert-item"
            :class="product.risk"
          >
            <div class="inventory-alert-item-heading">
              <span><b>{{ product.name }}</b><small>{{ product.storeName }}</small></span>
              <strong class="inventory-alert-risk" :class="product.risk">{{ forecastRiskLabel(product.risk) }}</strong>
            </div>
            <div class="inventory-alert-stats">
              <span>Existencia <b>{{ product.stock }}</b></span>
              <span>Demanda 7 d <b>{{ forecastQuantity(product.forecast7) }}</b></span>
              <span>Cobertura <b>{{ product.daysOfStock === null ? '—' : `${product.daysOfStock.toFixed(1)} d` }}</b></span>
            </div>
          </article>
        </div>
        <small v-if="inventoryRiskAlertTotal > inventoryRiskAlertItems.length" class="inventory-alert-more">
          Se muestran {{ inventoryRiskAlertItems.length }} de {{ inventoryRiskAlertTotal }} productos en riesgo.
        </small>
        <footer class="inventory-alert-actions">
          <button type="button" class="secondary-button" @click="dismissInventoryRiskAlert">Revisar después</button>
          <button type="button" class="primary-button" @click="reviewInventoryRiskPurchases">Revisar compras y traspasos</button>
        </footer>
      </section>
    </div>
  </Transition>
  <div class="modal-backdrop" :class="{ open: itemFormOpen }" @click.self="itemFormOpen = false" :aria-hidden="!itemFormOpen">
    <section class="small-modal product-editor-modal" role="dialog" aria-modal="true" :aria-label="itemForm.id ? 'Editar artículo' : 'Crear artículo'">
      <header><h2>{{ itemForm.id ? 'Editar artículo' : 'Agregar artículo' }}</h2><button type="button" @click="itemFormOpen = false">×</button></header>
      <div class="product-editor-layout">
        <div class="product-editor-column">
          <section class="product-editor-section">
            <h3>Información del artículo</h3>
            <div class="product-form-grid">
              <label class="product-form-wide"><span>Nombre</span><input v-model="itemForm.name" type="text" maxlength="80" placeholder="Nombre del artículo" required></label>
              <label><span>Categoría</span><BackOfficeSearchSelect v-model="itemForm.category"><option value="">Sin categoría</option><option v-for="category in availableCategories" :key="category" :value="category">{{ categoryLabel(category) }}</option></BackOfficeSearchSelect></label>
              <label><span>Unidad de venta / inventario</span><BackOfficeSearchSelect v-model="itemForm.unitCode" :disabled="itemForm.id !== null"><option v-for="unit in PRODUCT_UNITS" :key="unit.code" :value="unit.code">{{ unit.label }}</option></BackOfficeSearchSelect></label>
              <label v-if="itemForm.variablePrice"><span>Precio</span><input type="text" value="Se captura en cada venta" readonly></label>
              <label v-else><span>Precio por {{ measurementUnitLabel(itemForm.unitCode) }} · {{ systemCurrency }}</span><input v-model.number="itemForm.price" type="number" min="0" step="0.01" required></label>
              <label class="product-form-wide"><span>REF / SKU</span><input v-model="itemForm.sku" type="text" maxlength="80" placeholder="Identificador opcional"></label>
              <label><span>Empaque alternativo</span><BackOfficeSearchSelect v-model="itemForm.packageUnitCode"><option value="">Sin empaque</option><option v-for="unit in PACKAGE_UNITS" :key="unit.code" :value="unit.code">{{ unit.label }}</option></BackOfficeSearchSelect></label>
              <label v-if="itemForm.packageUnitCode"><span>{{ itemForm.packageUnitCode }} contiene ({{ measurementUnitLabel(itemForm.unitCode) }})</span><input v-model.number="itemForm.packageFactor" type="number" min="0.00001" step="0.00001" required></label>
            </div>
            <p class="product-editor-note">Las unidades compatibles se convierten automáticamente. La unidad base no se puede cambiar al editar un artículo.</p>
          </section>

          <section class="product-editor-section">
            <h3>Impuestos del artículo</h3>
            <label v-for="tax in taxSettingsState.taxes" :key="tax.id" class="back-office-report-store">
              <input v-model="itemForm.taxIds" type="checkbox" :value="tax.id">
              <span>{{ tax.name }} · {{ (tax.rate * 100).toLocaleString("es-MX", { maximumFractionDigits: 4 }) }}%{{ tax.type === "included" ? " · incluido" : "" }}</span>
            </label>
            <p v-if="taxSettingsState.taxes.length === 0" class="product-editor-note">No hay impuestos nombrados configurados. Se utilizará la tasa global heredada.</p>
            <p v-else class="product-editor-note">Si no seleccionas ningún impuesto, el artículo conservará la tasa global heredada.</p>
          </section>

          <section class="product-editor-section">
            <h3>Inventario</h3>
            <div class="product-editor-status"><span>Seguimiento de existencias</span><strong>Activado</strong></div>
            <label class="product-stock-field">
              <span>{{ itemForm.id ? `Existencias en la sucursal activa (${measurementUnitLabel(itemForm.unitCode)})` : `Existencias iniciales · ${activeStore?.name || 'sucursal activa'} (${measurementUnitLabel(itemForm.unitCode)})` }}</span>
              <input v-model.number="itemForm.stock" type="number" min="0" :step="quantityStep(itemForm.unitCode)" required>
            </label>
            <p class="product-editor-note">El inventario se controla por sucursal. El artículo se comparte en el catálogo de las tiendas activas.</p>
            <button v-if="itemForm.id" type="button" class="secondary-button" @click="openItemVariants">Administrar variantes</button>
            <p v-else class="product-editor-note">Guarda el artículo para poder añadir variantes y opciones.</p>
          </section>
        </div>

        <aside class="product-editor-section product-appearance-section">
          <h3>Representación en el TPV</h3>
          <p>Selecciona los colores del mosaico del artículo.</p>
          <div class="product-editor-preview" :style="{ '--tile1': itemForm.color1, '--tile2': itemForm.color2 }">
            <span class="product-editor-preview-tile"></span>
            <strong>{{ itemForm.name.trim() || 'Nombre del artículo' }}</strong>
            <small>{{ money(itemForm.price) }}</small>
          </div>
          <div class="product-color-grid" aria-label="Colores del artículo">
            <button
              v-for="preset in productColorPresets"
              :key="preset.name"
              type="button"
              :aria-label="`Color ${preset.name}`"
              :aria-pressed="itemForm.color1 === preset.color1 && itemForm.color2 === preset.color2"
              :title="preset.name"
              :class="{ selected: itemForm.color1 === preset.color1 && itemForm.color2 === preset.color2 }"
              :style="{ background: `linear-gradient(135deg, ${preset.color1}, ${preset.color2})` }"
              @click="itemForm.color1 = preset.color1; itemForm.color2 = preset.color2"
            ></button>
          </div>
          <p class="product-editor-note">La imagen del artículo no está disponible en este POS.</p>
        </aside>
      </div>
      <p class="product-editor-limits">El precio se registra por unidad base. Los importes conservan dos decimales; las cantidades de masa y volumen admiten hasta cinco.</p>
      <div class="product-editor-actions">
        <button type="button" class="secondary-button" @click="itemFormOpen = false">Cancelar</button>
        <button type="button" class="primary-button" @click="saveItem">Guardar artículo</button>
      </div>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: variantSelectionOpen }" @click.self="variantSelectionOpen = false" :aria-hidden="!variantSelectionOpen">
    <section class="small-modal" role="dialog" aria-modal="true" aria-label="Seleccionar variante">
      <header><h2>{{ variantSelectionProduct?.name || 'Seleccionar variante' }}</h2><button type="button" @click="variantSelectionOpen = false">×</button></header>
      <div class="form-grid">
        <button v-for="variant in variantSelectionOptions" :key="variant.id" type="button" class="category-admin-row" :disabled="variant.stock < 1" @click="selectVariant(variant)">
          <span><b>{{ variant.name }}</b><small v-if="variant.sku">SKU {{ variant.sku }} · </small><small>{{ variant.stock }} en existencia</small></span>
          <strong>{{ variant.variablePrice ? "Precio variable" : money(variantSelectionProduct ? variantSelectionProduct.price + variant.priceAdjustment : variant.priceAdjustment) }}</strong>
        </button>
      </div>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: variablePriceOpen }" @click.self="cancelVariablePrice" :aria-hidden="!variablePriceOpen">
    <section class="small-modal" role="dialog" aria-modal="true" aria-label="Capturar precio de venta">
      <header><h2>Precio de venta</h2><button type="button" @click="cancelVariablePrice">×</button></header>
      <p>{{ variablePriceProduct?.name }}<template v-if="variablePriceVariant"> · {{ variablePriceVariant.name }}</template></p>
      <label class="form-grid">
        <span>Precio por {{ measurementUnitLabel(variablePriceProduct?.unitCode) }} ({{ systemCurrency }})</span>
        <input v-model.number="variablePriceInput" type="number" min="0" max="100000000" step="0.01" required autofocus>
      </label>
      <button type="button" class="primary-button full-button" @click="confirmVariablePrice">Agregar al carrito</button>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: variantManagerOpen }" @click.self="variantManagerOpen = false" :aria-hidden="!variantManagerOpen">
    <section class="small-modal" role="dialog" aria-modal="true" aria-label="Administrar variantes">
      <header><h2>Variantes · {{ variantManagerProduct?.name }}</h2><button type="button" @click="variantManagerOpen = false">×</button></header>
      <div class="category-admin-list">
        <div v-for="variant in variantManagerOptions" :key="variant.id" class="category-admin-row">
          <span><b>{{ variant.name }}</b><small>{{ variant.sku || 'Sin SKU' }} · Existencias: {{ variant.stock }} · {{ variant.priceAdjustment >= 0 ? '+' : '' }}{{ money(variant.priceAdjustment) }}</small></span>
          <span>
            <button type="button" class="row-action-button" @click="editVariant(variant)">Editar</button>
            <button type="button" class="delete-button" @click="archiveVariant(variant)">Archivar</button>
          </span>
        </div>
      </div>
      <div class="form-grid">
        <label><span>Nombre de la variante</span><input v-model="variantForm.name" type="text" maxlength="80"></label>
        <label><span>SKU</span><input v-model="variantForm.sku" type="text" maxlength="80"></label>
        <label><span>Ajuste de precio</span><input v-model.number="variantForm.priceAdjustment" type="number" min="-100000" max="100000" step="0.01"></label>
        <label><span>Existencias ({{ measurementUnitLabel(variantManagerProduct?.unitCode) }})</span><input v-model.number="variantForm.stock" type="number" min="0" :step="quantityStep(variantManagerProduct?.unitCode)"></label>
      </div>
      <button type="button" class="primary-button full-button" @click="saveVariant">{{ variantForm.id ? 'Actualizar variante' : 'Crear variante' }}</button>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: inventoryReceiptOpen }" @click.self="inventoryReceiptOpen = false" :aria-hidden="!inventoryReceiptOpen">
    <section class="small-modal" role="dialog" aria-modal="true" aria-label="Recibir inventario">
      <header><h2>Recibir inventario</h2><button type="button" @click="inventoryReceiptOpen = false">×</button></header>
      <div class="form-grid">
        <label><span>Producto</span><BackOfficeSearchSelect v-model.number="inventoryReceiptForm.productId" required @change="inventoryReceiptForm.unitCode = products.find(product => product.id === inventoryReceiptForm.productId)?.unitCode || 'piece'"><option v-for="product in products" :key="product.id" :value="product.id">{{ product.name }} · {{ formatQuantity(product.stock) }} {{ measurementUnitLabel(product.unitCode) }} en existencia</option></BackOfficeSearchSelect></label>
        <label><span>Unidad de entrada</span><BackOfficeSearchSelect v-model="inventoryReceiptForm.unitCode"><option v-for="unit in productInputUnits(inventoryReceiptForm.productId)" :key="unit.code" :value="unit.code">{{ unit.label }}</option></BackOfficeSearchSelect></label>
        <label><span>Cantidad recibida</span><input v-model.number="inventoryReceiptForm.quantity" type="number" min="0.00001" max="1000000" :step="quantityStep(inventoryReceiptForm.unitCode)" required></label>
        <label><span>Costo por {{ measurementUnitLabel(inventoryReceiptForm.unitCode) }} (opcional)</span><input v-model.number="inventoryReceiptForm.unitCost" type="number" min="0" step="0.01" placeholder="0.00"></label>
        <label><span>Proveedor (opcional)</span><input v-model="inventoryReceiptForm.supplier" type="text" maxlength="120"></label>
        <label><span>Factura / referencia (opcional)</span><input v-model="inventoryReceiptForm.reference" type="text" maxlength="120"></label>
      </div>
      <button type="button" class="primary-button full-button" @click="receiveInventory">Guardar entrada</button>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: refundSaleSelection !== null }" @click.self="refundSaleSelection = null" :aria-hidden="refundSaleSelection === null">
    <section v-if="refundSaleSelection" class="small-modal refund-modal" role="dialog" aria-modal="true" aria-label="Reembolsar artículos">
      <header><h2>Reembolsar artículos · {{ refundSaleSelection.receiptNumber }}</h2><button type="button" @click="refundSaleSelection = null">×</button></header>
      <p class="refund-guidance">Ajusta las cantidades para reembolsar solo los artículos seleccionados. El importe se calcula con el descuento y los impuestos originales.</p>
      <div class="refund-line-list">
        <label v-for="line in refundSaleSelection.lines" :key="line.saleLineId">
          <span><b>{{ line.name }}</b><small>{{ line.refundedQuantity }} de {{ line.quantity }} ya reembolsadas</small></span>
          <input v-model.number="refundQuantities[line.saleLineId]" type="number" min="0" :max="line.quantity - line.refundedQuantity" :step="quantityStep(line.unitCode)" :aria-label="`Cantidad a reembolsar de ${line.name}`">
        </label>
      </div>
      <p class="refund-guidance">Importe a reembolsar: <b>{{ money(refundAmountPreview, refundSaleSelection.currency) }}</b></p>
      <div class="refund-line-list">
        <label v-for="method in refundPaymentOptions" :key="method.code">
          <span><b>{{ method.label }}</b><small>Importe devuelto por este método</small></span>
          <input
            v-model.number="refundPaymentAmounts[method.code]"
            type="number"
            min="0"
            :max="refundAmountPreview"
            step="0.01"
            :aria-label="`Importe de reembolso en ${method.label}`"
            @input="refundPaymentAmountsDirty = true"
          >
        </label>
      </div>
      <button type="button" class="secondary-button full-button" :disabled="refundSubmitting || refundAmountPreview <= 0" @click="refundPaymentAmountsDirty = false; refundPaymentAmounts = defaultRefundPaymentAmounts(refundSaleSelection, refundAmountPreview)">Distribuir según pagos originales</button>
      <p v-if="!refundPaymentAmountsValid" class="error-message" role="alert">
        Los métodos deben sumar {{ money(refundAmountPreview, refundSaleSelection.currency) }}.
        Importe asignado: {{ money(refundPaymentAmountTotal, refundSaleSelection.currency) }}.
      </p>
      <button type="button" class="primary-button full-button" :disabled="refundSubmitting || !refundPaymentAmountsValid" @click="submitRefund">{{ refundSubmitting ? 'Procesando…' : 'Confirmar reembolso' }}</button>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: categoryManagerOpen }" @click.self="categoryManagerOpen = false" :aria-hidden="!categoryManagerOpen">
    <section class="small-modal" role="dialog" aria-modal="true" aria-label="Administrar categorías">
      <header><h2>Administrar categorías</h2><button type="button" @click="categoryManagerOpen = false">×</button></header>
      <form class="category-editor" @submit.prevent="saveCategory">
        <label><span>{{ categoryForm.id ? 'Renombrar categoría' : 'Nueva categoría' }}</span><input v-model="categoryForm.name" type="text" maxlength="60" placeholder="Nombre de la categoría" required></label>
        <label class="category-color-field"><span>Color</span><input v-model="categoryForm.color" type="color" aria-label="Color de la categoría"></label>
        <div class="toolbar-actions">
          <button v-if="categoryForm.id" type="button" class="secondary-button" @click="editCategory()">Cancelar</button>
          <button type="submit" class="primary-button">{{ categoryForm.id ? 'Guardar cambios' : 'Agregar categoría' }}</button>
        </div>
      </form>
      <div class="category-admin-bulk-actions">
        <div>
          <button type="button" class="row-action-button" :disabled="archivableCategories.length === 0" @click="selectedCategoryIds = archivableCategories.slice(0, 100).map(category => category.id)">Seleccionar categorías vacías (máx. 100)</button>
          <button type="button" class="row-action-button" :disabled="selectedCategoryIds.length === 0" @click="selectedCategoryIds = []">Limpiar selección</button>
        </div>
        <button type="button" class="secondary-button" :disabled="categoryArchiveBusy || selectedArchivableCategories.length === 0" @click="archiveSelectedCategories">
          {{ categoryArchiveBusy ? 'Retirando…' : `Retirar seleccionadas (${selectedArchivableCategories.length})` }}
        </button>
      </div>
      <p class="category-admin-note">Solo se pueden retirar categorías sin artículos ni impresoras de cocina asignadas. Las categorías retiradas se pueden restaurar.</p>
      <div class="category-admin-list">
        <div v-for="category in managedCategories" :key="category.id" class="category-admin-row">
          <input
            v-model="selectedCategoryIds"
            type="checkbox"
            :value="category.id"
            :aria-label="`Seleccionar ${category.name} para retirar`"
            :disabled="category.active !== 1 || category.productCount > 0 || category.printerCount > 0 || (selectedCategoryIds.length >= 100 && !selectedCategoryIds.includes(category.id))"
          >
          <span class="category-color-swatch" :style="{ backgroundColor: category.color }" aria-hidden="true"></span>
          <div class="category-admin-details">
            <b>{{ category.name }}</b>
            <small>
              {{ category.active === 1 ? 'Activa' : 'Retirada' }} ·
              {{ category.productCount }} artículos · {{ category.printerCount }} impresoras asignadas
            </small>
          </div>
          <span class="category-admin-row-actions">
            <button type="button" class="row-action-button" @click="editCategory(category)">Renombrar</button>
            <button v-if="category.active !== 1" type="button" class="row-action-button" @click="restoreCategory(category)">Restaurar</button>
            <button type="button" class="row-action-button danger" @click="deleteCategory(category)">Eliminar definitivamente</button>
          </span>
        </div>
        <p v-if="managedCategories.length === 0" class="empty-category-list">Todavía no hay categorías.</p>
      </div>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: employeeFormOpen }" @click.self="employeeFormOpen = false" :aria-hidden="!employeeFormOpen">
    <section class="small-modal" role="dialog" aria-modal="true" :aria-label="employeeForm.id ? 'Editar empleado' : 'Agregar empleado'">
      <header><h2>{{ employeeForm.id ? 'Editar empleado' : 'Agregar empleado' }}</h2><button type="button" @click="employeeFormOpen = false">×</button></header>
      <div class="form-grid">
        <label><span>Nombre completo</span><input v-model="employeeForm.name" type="text" maxlength="80" autocomplete="name" required></label>
        <label><span>Nombre de usuario</span><input v-model="employeeForm.username" type="text" maxlength="32" autocomplete="username" required></label>
        <label><span>Correo para recuperación (opcional)</span><input v-model="employeeForm.email" type="email" maxlength="254" autocomplete="email"></label>
        <p v-if="employeeForm.id && employeeForm.email" class="landing-service-message" role="status">
          {{ employeeForm.email === employeeForm.initialEmail && employeeForm.emailVerifiedAt ? 'Correo verificado.' : 'Correo sin verificar. El empleado puede solicitar el código desde el inicio de sesión; cambiar esta dirección reiniciará la verificación.' }}
        </p>
        <label v-if="authUser?.role === 'admin'">
          <span>Perfil de acceso</span>
          <BackOfficeSearchSelect
            :value="employeeForm.accessRoleId || employeeForm.role"
            @change="setEmployeeAccessRole(($event.target as HTMLSelectElement).value)"
          >
            <option value="cashier">Cajero predeterminado</option>
            <option value="manager">Gerente predeterminado</option>
            <option value="admin">Administrador (acceso total)</option>
            <option
              v-for="role in roleActionSettings.customRoles"
              :key="role.id"
              :value="role.id"
            >
              {{ role.name }} · base {{ roleLabel(role.baseRole) }}
            </option>
          </BackOfficeSearchSelect>
        </label>
        <label v-else><span>Perfil de acceso</span><input type="text" :value="employeeAccessRoleLabel()" disabled></label>
        <label><span>{{ employeeForm.id ? 'Nueva contraseña (opcional, mínimo 4 caracteres)' : 'Contraseña (mínimo 4 caracteres)' }}</span><input v-model="employeeForm.password" type="password" minlength="4" maxlength="128" :required="!employeeForm.id" autocomplete="new-password"></label>
        <label><span>PIN de descuento (opcional)</span><input v-model="employeeForm.pin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="off"></label>
        <small>El PIN se almacena protegido con hash y autoriza descuentos restringidos. Si editas el empleado y lo dejas vacío, conserva el PIN actual.</small>
        <label v-if="employeeForm.role === 'cashier' && !(employeeForm.id && employeeForm.loginPinConfigured && employeeForm.clearLoginPin)"><span>PIN de acceso al POS (opcional)</span><input v-model="employeeForm.loginPin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="new-password"></label>
        <small v-if="employeeForm.role === 'cashier'">Es independiente del PIN de descuento. Al crear un PIN, el cajero podrá iniciar una sesión enfocada en POS; al editar, dejarlo vacío conserva el PIN actual.</small>
        <label v-if="employeeForm.id && employeeForm.role === 'cashier' && employeeForm.loginPinConfigured" class="employee-active-field"><input v-model="employeeForm.clearLoginPin" type="checkbox"><span>Deshabilitar acceso al POS con PIN</span></label>
        <label v-if="employeeForm.id" class="employee-active-field"><input v-model="employeeForm.active" type="checkbox"><span>Cuenta activa</span></label>
        <div v-if="employeeForm.role !== 'admin' && authUser?.role === 'admin'" class="employee-store-select">
          <b>Sucursales autorizadas</b>
          <label v-for="store in stores" :key="store.id">
            <input type="checkbox" :checked="employeeForm.storeIds.includes(store.id)" @change="toggleEmployeeStore(store.id)">
            <span>{{ store.name }}</span>
          </label>
          <small>El perfil conserva su alcance base de Gerente o Cajero y solo podrá operar en las sucursales seleccionadas.</small>
        </div>
        <div v-else-if="authUser?.role !== 'admin'" class="employee-store-select">
          <b>Sucursal</b><span>{{ activeStore?.name || "Sucursal activa" }}</span>
          <small>Los gerentes solo pueden administrar cajeros de su propia sucursal.</small>
        </div>
        <p v-else class="employee-admin-scope">Los administradores pueden seleccionar cualquier sucursal.</p>
      </div>
      <button type="button" class="primary-button full-button" @click="saveEmployee">{{ employeeForm.id ? 'Guardar cambios' : 'Crear empleado' }}</button>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: discountFormOpen }" @click.self="discountFormOpen = false" :aria-hidden="!discountFormOpen">
    <section class="small-modal" role="dialog" aria-modal="true" :aria-label="discountDefinitionForm.id ? 'Editar descuento' : 'Crear descuento'">
      <header><h2>{{ discountDefinitionForm.id ? 'Editar descuento' : 'Crear descuento' }}</h2><button type="button" @click="discountFormOpen = false" aria-label="Cerrar">×</button></header>
      <form class="form-grid" @submit.prevent="saveDiscount">
        <label>
          <span>Nombre</span>
          <input v-model="discountDefinitionForm.name" type="text" maxlength="80" autocomplete="off" required>
        </label>
        <label>
          <span>Tipo de descuento</span>
          <BackOfficeSearchSelect v-model="discountDefinitionForm.discountType">
            <option value="percentage">Porcentaje</option>
            <option value="amount">Cantidad</option>
          </BackOfficeSearchSelect>
        </label>
        <label>
          <span>Valor (opcional)</span>
          <input
            v-model="discountDefinitionForm.value"
            type="number"
            min="0"
            :max="discountDefinitionForm.discountType === 'percentage' ? 100 : 100000000"
            step="0.01"
            :placeholder="discountDefinitionForm.discountType === 'percentage' ? 'Por ejemplo, 10' : 'Por ejemplo, 50.00'"
          >
          <small>Si lo dejas vacío, el cajero indicará el importe al aplicar el descuento.</small>
        </label>
        <label class="employee-active-field">
          <input v-model="discountDefinitionForm.restricted" type="checkbox">
          <span>Restringir descuento con PIN del empleado</span>
        </label>
        <div class="employee-store-select">
          <b>Asignar a sucursales</b>
          <label>
            <input v-model="discountDefinitionForm.allStores" type="checkbox">
            <span>Todas las sucursales</span>
          </label>
          <label v-for="store in stores" :key="store.id">
            <input
              type="checkbox"
              :checked="discountDefinitionForm.storeIds.includes(store.id)"
              :disabled="discountDefinitionForm.allStores"
              @change="toggleDiscountStore(store.id)"
            >
            <span>{{ store.name }}</span>
          </label>
        </div>
        <div class="toolbar-actions">
          <button type="button" class="secondary-button" @click="discountFormOpen = false">Cancelar</button>
          <button type="submit" class="primary-button">Guardar</button>
        </div>
      </form>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: customerOpen }" @click.self="customerOpen = false" :aria-hidden="!customerOpen">
    <section class="small-modal" role="dialog" aria-modal="true" aria-label="Seleccionar cliente">
      <header><h2>Clientes</h2><button type="button" @click="customerOpen = false">×</button></header>
      <div class="customer-list">
        <button v-for="customer in customers" :key="customer.id" type="button" :class="{ selected: selectedCustomer === customer.name }" @click="selectedCustomer = customer.name; customerOpen = false">
          <span class="customer-avatar">{{ customer.name.charAt(0) }}</span><span><b>{{ customer.name }}</b><small>{{ customer.phone || 'Sin teléfono' }}</small></span><strong>{{ customer.points }} puntos</strong>
        </button>
      </div>
      <button v-if="canPerformAction('manage_customers')" type="button" class="primary-button full-button" @click="editCustomer()">Crear cliente</button>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: customerFormOpen }" @click.self="customerFormOpen = false" :aria-hidden="!customerFormOpen">
    <section class="small-modal" role="dialog" aria-modal="true" :aria-label="customerForm.id ? 'Editar cliente' : 'Crear cliente'">
      <header><h2>{{ customerForm.id ? 'Editar cliente' : 'Crear cliente' }}</h2><button type="button" @click="customerFormOpen = false">×</button></header>
      <div class="form-grid">
        <label><span>Nombre completo</span><input v-model="customerForm.name" type="text" maxlength="80" required></label>
        <label><span>Teléfono</span><input v-model="customerForm.phone" type="tel" maxlength="40"></label>
        <label><span>Correo electrónico</span><input v-model="customerForm.email" type="email" maxlength="120"></label>
        <label><span>Código de cliente</span><input v-model="customerForm.customerCode" type="text" maxlength="80"></label>
        <label><span>Dirección</span><input v-model="customerForm.address" type="text" maxlength="200"></label>
        <label><span>Ciudad</span><input v-model="customerForm.city" type="text" maxlength="80"></label>
        <label><span>Estado o región</span><input v-model="customerForm.state" type="text" maxlength="80"></label>
        <label><span>Código postal</span><input v-model="customerForm.postalCode" type="text" maxlength="20"></label>
        <label><span>País</span><input v-model="customerForm.country" type="text" maxlength="80"></label>
        <label><span>Nota</span><textarea v-model="customerForm.note" maxlength="255" rows="3"></textarea></label>
      </div>
      <button type="button" class="primary-button full-button" @click="saveCustomer">{{ customerForm.id ? 'Guardar cambios' : 'Crear cliente' }}</button>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: loyaltyConfigOpen }" @click.self="loyaltyConfigOpen = false" :aria-hidden="!loyaltyConfigOpen">
    <section class="small-modal" role="dialog" aria-modal="true" aria-label="Configuración del programa de lealtad">
      <header><h2>Programa de lealtad</h2><button type="button" :disabled="loyaltyConfigSaving" @click="loyaltyConfigOpen = false">×</button></header>
      <div class="form-grid">
        <label class="employee-active-field"><input v-model="loyaltyConfig.enabled" type="checkbox" :disabled="loyaltyConfigSaving"><span>Programa activo</span></label>
        <label><span>Monto para acumular puntos</span><input v-model.number="loyaltyConfig.earn_amount" type="number" min="0.01" max="1000000" step="0.01" :disabled="loyaltyConfigSaving"></label>
        <label><span>Puntos que se acumulan</span><input v-model.number="loyaltyConfig.earn_points" type="number" min="1" max="100000" step="1" :disabled="loyaltyConfigSaving"></label>
        <label><span>Puntos necesarios para canjear</span><input v-model.number="loyaltyConfig.redeem_points" type="number" min="1" max="1000000" step="1" :disabled="loyaltyConfigSaving"></label>
        <label><span>Monto que se descuenta</span><input v-model.number="loyaltyConfig.redeem_amount" type="number" min="0.01" max="1000000" step="0.01" :disabled="loyaltyConfigSaving"></label>
      </div>
      <p v-if="loyaltyConfigError" class="error-message" role="alert">{{ loyaltyConfigError }}</p>
      <p v-else-if="!loyaltyConfigFormValid" class="error-message" role="alert">Completa valores positivos dentro de los límites indicados.</p>
      <p>La regla se aplica a todas las sucursales. Los puntos se acumulan después de descuentos; el canje no reduce impuestos.</p>
      <button type="button" class="primary-button full-button" :disabled="loyaltyConfigSaving || !loyaltyConfigFormValid" @click="saveLoyaltyConfig">{{ loyaltyConfigSaving ? 'Guardando…' : 'Guardar configuración' }}</button>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: storeFormOpen }" @click.self="storeFormOpen = false" :aria-hidden="!storeFormOpen">
    <section class="small-modal" role="dialog" aria-modal="true" :aria-label="storeForm.id ? 'Editar sucursal' : 'Crear sucursal'">
      <header><h2>{{ storeForm.id ? 'Editar sucursal' : 'Crear sucursal' }}</h2><button type="button" @click="storeFormOpen = false">×</button></header>
      <div class="form-grid">
        <label><span>Nombre de la sucursal</span><input v-model="storeForm.name" type="text" maxlength="80" required></label>
        <label><span>Domicilio</span><input v-model="storeForm.address" type="text" maxlength="200"></label>
      </div>
      <button type="button" class="primary-button full-button" @click="saveStore">{{ storeForm.id ? 'Guardar cambios' : 'Crear sucursal' }}</button>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: inventoryAdjustOpen }" @click.self="inventoryAdjustOpen = false" :aria-hidden="!inventoryAdjustOpen">
    <section class="small-modal stock-adjustment-modal" role="dialog" aria-modal="true" aria-label="Crear ajuste de stock">
      <header><h2>Crear un ajuste de stock</h2><button type="button" aria-label="Cerrar" @click="inventoryAdjustOpen = false">×</button></header>
      <div class="form-grid">
        <label>
          <span>Motivo</span>
          <BackOfficeSearchSelect v-model="inventoryAdjustForm.reason">
            <option v-for="reason in inventoryAdjustmentReasons" :key="reason.code" :value="reason.code">{{ reason.label }}</option>
          </BackOfficeSearchSelect>
        </label>
        <label><span>Tienda</span><input :value="activeStore?.name || 'Sucursal activa'" readonly></label>
        <label class="stock-adjustment-notes"><span>Anotaciones · {{ inventoryAdjustForm.notes.length }} / 500</span><textarea v-model="inventoryAdjustForm.notes" maxlength="500" rows="2"></textarea></label>
      </div>
      <div class="stock-adjustment-lines">
        <h3>Artículos</h3>
        <div v-for="(line, index) in inventoryAdjustForm.lines" :key="line.key" class="stock-adjustment-line">
          <label>
            <span>Artículo</span>
            <BackOfficeSearchSelect v-model.number="line.productId" required @change="updateAdjustmentLineProduct(line)">
              <option :value="0" disabled>Selecciona un artículo</option>
              <option
                v-for="product in products"
                :key="product.id"
                :value="product.id"
                :disabled="inventoryAdjustForm.lines.some((candidate, otherIndex) => otherIndex !== index && candidate.productId === product.id)"
              >
                {{ product.name }} · {{ formatQuantity(product.stock) }} {{ measurementUnitLabel(product.unitCode) }} en stock
              </option>
            </BackOfficeSearchSelect>
          </label>
          <label>
            <span>Unidad</span>
            <BackOfficeSearchSelect v-model="line.unitCode" :disabled="!line.productId">
              <option v-for="unit in productInputUnits(line.productId)" :key="unit.code" :value="unit.code">{{ unit.label }}</option>
            </BackOfficeSearchSelect>
          </label>
          <label>
            <span>{{ inventoryAdjustmentReasons.find((reason) => reason.code === inventoryAdjustForm.reason)?.quantityLabel }}</span>
            <input
              v-model.number="line.quantity"
              type="number"
              :min="inventoryAdjustForm.reason === 'inventory_count' ? 0 : quantityStep(line.unitCode)"
              :step="quantityStep(line.unitCode)"
              :aria-label="`Cantidad de ${products.find((product) => product.id === line.productId)?.name || 'artículo'}`"
            >
          </label>
          <span class="stock-adjustment-preview">
            <small>Stock final</small>
            <b>{{ inventoryAdjustmentStockLabel(line) }}</b>
          </span>
          <button type="button" class="delete-button" :aria-label="`Quitar artículo ${index + 1}`" @click="removeInventoryAdjustmentLine(index)">Quitar</button>
        </div>
        <button type="button" class="back-office-action-secondary" @click="addInventoryAdjustmentLine()">Añadir artículo</button>
      </div>
      <p class="form-help">
        {{ inventoryAdjustForm.reason === "inventory_count"
          ? "Indica el stock físico contado; el sistema calculará la diferencia."
          : inventoryAdjustForm.reason === "receive_items"
            ? "La cantidad indicada se sumará al stock actual."
            : "La cantidad indicada se retirará del stock actual." }}
      </p>
      <footer class="back-office-actions">
        <button type="button" class="back-office-action-secondary" :disabled="inventoryAdjustSubmitting" @click="inventoryAdjustOpen = false">Cancelar</button>
        <button type="button" class="back-office-action-primary" :disabled="inventoryAdjustSubmitting || inventoryAdjustForm.lines.length === 0" @click="adjustInventory">
          {{ inventoryAdjustSubmitting ? "Guardando…" : "Ajustar stock" }}
        </button>
      </footer>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: modifierSelectionOpen }" @click.self="modifierSelectionOpen = false" :aria-hidden="!modifierSelectionOpen">
    <section v-if="modifierSelectionProduct" class="small-modal" role="dialog" aria-modal="true" aria-label="Seleccionar opciones">
      <header><h2>{{ modifierSelectionProduct.name }}</h2><button type="button" @click="modifierSelectionOpen = false">×</button></header>
      <div v-for="group in modifierSelectionGroups" :key="group.id" class="refund-line-list">
        <b>{{ group.name }} <small v-if="group.required">Obligatorio</small></b>
        <label v-for="option in group.options" :key="option.id">
          <span><b>{{ option.name }}</b><small>{{ option.priceAdjustment >= 0 ? '+' : '' }}{{ money(option.priceAdjustment) }}</small></span>
          <input type="checkbox" :checked="(modifierSelections[group.id] || []).includes(option.id)" @change="toggleModifierOption(group, option)">
        </label>
      </div>
      <button type="button" class="primary-button full-button" @click="confirmModifierSelection">Agregar a la venta</button>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: modifierManagerOpen }" @click.self="modifierManagerOpen = false" :aria-hidden="!modifierManagerOpen">
    <section class="small-modal modifier-manager-modal" role="dialog" aria-modal="true" aria-label="Administrar modificadores">
      <header><h2>Administrar modificadores</h2><button type="button" @click="modifierManagerOpen = false">×</button></header>
      <form class="modifier-group-editor" @submit.prevent="saveModifierGroup">
        <div class="form-grid">
          <label><span>Nombre del grupo</span><input v-model="modifierForm.name" type="text" maxlength="80" required></label>
          <label class="employee-active-field"><input v-model="modifierForm.required" type="checkbox"><span>Selección obligatoria</span></label>
          <label><span>Mínimo de selecciones</span><input v-model.number="modifierForm.minSelections" type="number" min="0" required></label>
          <label><span>Máximo de selecciones</span><input v-model.number="modifierForm.maxSelections" type="number" min="1" required></label>
        </div>
        <fieldset class="modifier-store-availability">
          <legend>Disponibilidad por tienda</legend>
          <label class="employee-active-field"><input v-model="modifierForm.availableInAllStores" type="checkbox"><span>Disponible en todas las tiendas</span></label>
          <div v-if="!modifierForm.availableInAllStores" class="modifier-store-options">
            <label v-for="store in stores" :key="store.id" class="employee-active-field">
              <input v-model="modifierForm.storeIds" type="checkbox" :value="store.id">
              <span>{{ store.name }}</span>
            </label>
            <p v-if="stores.length === 0" class="category-admin-note">No hay tiendas disponibles para seleccionar.</p>
          </div>
        </fieldset>
        <div class="modifier-option-editor">
          <div v-for="(option, index) in modifierForm.options" :key="option.id ?? `new-${index}`" class="modifier-option-editor-row">
            <input v-model="option.name" type="text" maxlength="80" :placeholder="`Nombre de opción ${index + 1}`" required>
            <label><span>Ajuste · {{ systemCurrency }}</span><input v-model.number="option.priceAdjustment" type="number" step="0.01" required></label>
            <button type="button" class="row-action-button danger" :disabled="modifierForm.options.length <= 1" :aria-label="`Retirar opción ${option.name || index + 1}`" @click="removeModifierOption(index)">Retirar</button>
          </div>
          <button type="button" class="secondary-button" :disabled="modifierForm.options.length >= 50" @click="addModifierOption">Agregar opción</button>
        </div>
        <div class="toolbar-actions">
          <button v-if="modifierForm.id" type="button" class="secondary-button" @click="resetModifierForm">Cancelar edición</button>
          <button type="submit" class="primary-button" :disabled="modifierSaving">
            {{ modifierSaving ? 'Guardando…' : modifierForm.id ? 'Guardar cambios' : 'Crear grupo de opciones' }}
          </button>
        </div>
      </form>
      <p class="category-admin-note">Las opciones retiradas y los grupos archivados se conservan para respetar el historial de ventas y las asignaciones existentes.</p>
      <div class="category-admin-list modifier-manager-list">
        <div v-for="group in modifierManagerGroups" :key="group.id" class="category-admin-row modifier-manager-row">
          <div class="modifier-group-details">
            <b>{{ group.name }}</b>
            <small>{{ group.active === 1 ? 'Activo' : 'Retirado' }} · {{ group.options.filter(option => option.active === 1).length }} opciones · {{ modifierAvailabilityLabel(group) }}</small>
          </div>
          <span class="category-admin-row-actions">
            <button type="button" class="row-action-button" @click="editModifierGroup(group)">Editar</button>
            <button v-if="group.active === 1" type="button" class="row-action-button danger" @click="archiveModifierGroup(group)">Retirar</button>
            <button v-else type="button" class="row-action-button" @click="restoreModifierGroup(group)">Restaurar</button>
          </span>
        </div>
        <p v-if="modifierManagerGroups.length === 0" class="empty-category-list">Todavía no hay grupos de modificadores.</p>
      </div>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: modifierProductOpen }" @click.self="modifierProductOpen = false" :aria-hidden="!modifierProductOpen">
    <section class="small-modal" role="dialog" aria-modal="true" aria-label="Asignar opciones">
      <header><h2>Asignar opciones</h2><button type="button" @click="modifierProductOpen = false">×</button></header>
      <div class="category-admin-list">
        <label v-for="group in modifierGroupsAvailableInCurrentStore" :key="group.id" class="category-admin-row">
          <b>{{ group.name }}</b>
          <input type="checkbox" :checked="modifierProductGroups.includes(group.id)" @change="modifierProductGroups.includes(group.id) ? modifierProductGroups = modifierProductGroups.filter(id => id !== group.id) : modifierProductGroups = [...modifierProductGroups, group.id]">
        </label>
        <p v-if="modifierGroupsAvailableInCurrentStore.length === 0" class="empty-category-list">Primero crea o restaura un grupo de opciones disponible en esta tienda.</p>
      </div>
      <button type="button" class="primary-button full-button" @click="saveProductModifiers">Guardar asignaciones</button>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: supplierFormOpen }" @click.self="supplierFormOpen = false" :aria-hidden="!supplierFormOpen">
    <section class="small-modal supplier-form-modal" role="dialog" aria-modal="true" :aria-label="supplierForm.id ? 'Editar proveedor' : 'Crear proveedor'">
      <header><h2>{{ supplierForm.id ? 'Editar proveedor' : 'Crear proveedor' }}</h2><button type="button" aria-label="Cerrar formulario de proveedor" @click="supplierFormOpen = false">×</button></header>
      <div class="form-grid">
        <label><span>Nombre</span><input v-model="supplierForm.name" type="text" maxlength="100" required></label>
        <label><span>Contacto</span><input v-model="supplierForm.contact" type="text" maxlength="120"></label>
        <label><span>Teléfono</span><input v-model="supplierForm.phone" type="tel" maxlength="40"></label>
        <label><span>Correo electrónico</span><input v-model="supplierForm.email" type="email" maxlength="120"></label>
        <label><span>Sitio web</span><input v-model="supplierForm.website" type="text" maxlength="200"></label>
        <label><span>Dirección 1</span><input v-model="supplierForm.addressLine1" type="text" maxlength="200" autocomplete="address-line1"></label>
        <label><span>Dirección 2</span><input v-model="supplierForm.addressLine2" type="text" maxlength="200" autocomplete="address-line2"></label>
        <label><span>Ciudad</span><input v-model="supplierForm.city" type="text" maxlength="100" autocomplete="address-level2"></label>
        <label><span>Región</span><input v-model="supplierForm.region" type="text" maxlength="100" autocomplete="address-level1"></label>
        <label><span>Código postal</span><input v-model="supplierForm.postalCode" type="text" maxlength="20" autocomplete="postal-code"></label>
        <label><span>País</span><input v-model="supplierForm.country" type="text" maxlength="100" autocomplete="country-name"></label>
        <label class="supplier-notes-field"><span>Notas <small>{{ supplierForm.notes.length }}/500</small></span><textarea v-model="supplierForm.notes" maxlength="500" rows="3"></textarea></label>
      </div>
      <div class="form-actions">
        <button type="button" class="secondary-button" :disabled="supplierSaving" @click="supplierFormOpen = false">Cancelar</button>
        <button type="button" class="primary-button" :disabled="supplierSaving" @click="saveSupplier">{{ supplierSaving ? 'Guardando…' : supplierForm.id ? 'Guardar cambios' : 'Crear proveedor' }}</button>
      </div>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: purchaseOrderOpen }" @click.self="purchaseOrderOpen = false" :aria-hidden="!purchaseOrderOpen">
    <section class="small-modal" role="dialog" aria-modal="true" aria-label="Crear orden de compra">
      <header><h2>Crear orden de compra</h2><button type="button" @click="purchaseOrderOpen = false">×</button></header>
      <div class="form-grid">
        <label><span>Proveedor</span><BackOfficeSearchSelect v-model.number="purchaseOrderForm.supplierId"><option v-for="supplier in suppliers" :key="supplier.id" :value="supplier.id">{{ supplier.name }}</option></BackOfficeSearchSelect></label>
        <label><span>Sucursal de destino</span><input :value="activeStore?.name || 'Sucursal actual'" readonly></label>
        <label><span>Referencia</span><input v-model="purchaseOrderForm.reference" type="text" maxlength="80"></label>
        <label><span>Notas</span><input v-model="purchaseOrderForm.notes" type="text" maxlength="1000"></label>
      </div>
      <div class="refund-line-list">
        <label v-for="(line, index) in purchaseOrderForm.lines" :key="index">
          <BackOfficeSearchSelect v-model.number="line.productId" :aria-label="`Artículo ${index + 1}`"><option v-for="product in products" :key="product.id" :value="product.id">{{ product.name }} · {{ measurementUnitLabel(product.unitCode) }}</option></BackOfficeSearchSelect>
          <input v-model.number="line.quantity" type="number" min="0.00001" :step="quantityStep(products.find(product => product.id === line.productId)?.unitCode)" aria-label="Cantidad solicitada">
          <input v-model.number="line.unitCost" type="number" min="0" step="0.01" aria-label="Costo unitario estimado">
        </label>
      </div>
      <button type="button" class="secondary-button full-button" @click="addPurchaseLine">Agregar artículo</button>
      <button type="button" class="primary-button full-button" @click="createPurchaseOrder">Crear borrador</button>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: transferOpen }" @click.self="transferOpen = false" :aria-hidden="!transferOpen">
    <section class="small-modal transfer-create-modal" role="dialog" aria-modal="true" aria-label="Crear traspaso de inventario">
      <header><h2>Crear traspaso de inventario</h2><button type="button" @click="transferOpen = false">×</button></header>
      <div class="form-grid">
        <label><span>Sucursal de origen</span><input :value="activeStore?.name || 'Sucursal actual'" readonly></label>
        <label><span>Sucursal de destino</span><BackOfficeSearchSelect v-model.number="transferForm.destinationStoreId" @change="handleTransferDestinationChange"><option v-for="store in stores.filter(candidate => candidate.id !== selectedStoreId)" :key="store.id" :value="store.id">{{ store.name }}</option></BackOfficeSearchSelect></label>
        <label><span>Fecha del traspaso</span><input v-model="transferForm.transferDate" type="date" required></label>
        <label><span>Referencia</span><input v-model="transferForm.reference" type="text" maxlength="80"></label>
        <label><span>Notas</span><input v-model="transferForm.notes" type="text" maxlength="1000"></label>
      </div>
      <div class="back-office-transfer-import">
        <input ref="transferImportInput" type="file" accept=".csv,text/csv" hidden aria-label="Importar artículos del traspaso desde CSV" @change="handleTransferImport">
        <button type="button" class="secondary-button" @click="transferImportInput?.click()">Importar artículos CSV</button>
        <small>El archivo debe tener una columna de artículo (SKU o nombre) y otra de cantidad.</small>
      </div>
      <p v-if="transferStockPreviewLoading" class="form-help">Consultando existencias en ambas sucursales…</p>
      <p v-else class="form-help">Las existencias son una referencia del momento de consulta. Al enviar se volverán a validar en el servidor.</p>
      <div class="refund-line-list">
        <label v-for="(line, index) in transferForm.lines" :key="index">
          <BackOfficeSearchSelect v-model.number="line.productId" :aria-label="`Artículo ${index + 1}`"><option v-for="product in products" :key="product.id" :value="product.id" :disabled="transferForm.lines.some((candidate, otherIndex) => otherIndex !== index && candidate.productId === product.id)">{{ product.name }} · {{ measurementUnitLabel(product.unitCode) }}</option></BackOfficeSearchSelect>
          <input v-model.number="line.quantity" type="number" min="0.00001" :step="quantityStep(products.find(product => product.id === line.productId)?.unitCode)" aria-label="Cantidad para traspasar">
          <small v-if="transferStockFor(line.productId)">Origen: {{ formatQuantity(transferStockFor(line.productId)!.sourceStock) }} · Destino: {{ formatQuantity(transferStockFor(line.productId)!.destinationStock) }}</small>
          <button type="button" class="back-office-transfer-remove-line" :aria-label="`Quitar ${products.find(product => product.id === line.productId)?.name || 'artículo'}`" @click="removeTransferLine(index)">Quitar</button>
        </label>
      </div>
      <button type="button" class="secondary-button full-button" @click="addTransferLine">Agregar artículo</button>
      <button type="button" class="primary-button full-button" @click="createTransfer">Crear borrador</button>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: openTicketSaveOpen }" @click.self="openTicketSaveOpen = false" :aria-hidden="!openTicketSaveOpen">
    <section class="small-modal" role="dialog" aria-modal="true" aria-label="Guardar ticket abierto">
      <header><h2>{{ currentOpenTicketId ? "Actualizar ticket" : "Guardar pedido abierto" }}</h2><button type="button" @click="openTicketSaveOpen = false">×</button></header>
      <label><span>Nombre del pedido</span><input v-model="openTicketName" type="text" maxlength="60" autofocus placeholder="Ej. Mesa 4"></label>
      <p class="form-help">Se guardarán artículos, modificadores, descuentos, cliente, nota y tipo de pedido. El PIN de descuento no se almacena; vuelve a ingresarlo al recuperar un descuento protegido. Revisa existencias y precios antes de cobrar.</p>
      <p v-if="openTicketError" class="ai-query-error" role="alert">{{ openTicketError }}</p>
      <button type="button" class="primary-button full-button" :disabled="openTicketBusy || !openTicketName.trim()" @click="saveOpenTicket">
        {{ openTicketBusy ? "Guardando…" : "Guardar ticket" }}
      </button>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: openTicketsOpen }" @click.self="openTicketsOpen = false" :aria-hidden="!openTicketsOpen">
    <section class="management-modal" role="dialog" aria-modal="true" aria-label="Tickets abiertos">
      <header><div><h2>Tickets abiertos</h2><p>{{ openTickets.length }} pedidos guardados en {{ activeStore?.name || "esta sucursal" }}</p></div><button type="button" @click="openTicketsOpen = false">×</button></header>
      <p v-if="openTicketError" class="ai-query-error" role="alert">{{ openTicketError }}</p>
      <p v-if="openTicketsLoading" class="form-help" role="status">Cargando pedidos abiertos…</p>
      <article v-for="ticket in openTickets" :key="ticket.id" class="receipt-card">
        <div class="receipt-main"><span class="receipt-icon">▤</span><span><b>{{ ticket.name }}</b><small>{{ ticket.orderType }} · {{ ticket.lineCount }} artículos · {{ formatDate(ticket.updatedAt) }}</small></span></div>
        <span class="receipt-actions">
          <button type="button" class="refund-button" :disabled="openTicketBusy || cart.length > 0" @click="resumeOpenTicket(ticket)">Recuperar</button>
          <button type="button" class="refund-button" :disabled="openTicketBusy" @click="deleteOpenTicket(ticket)">Eliminar</button>
        </span>
      </article>
      <p v-if="!openTicketsLoading && !openTickets.length" class="empty-management">No hay pedidos abiertos en esta sucursal.</p>
    </section>
  </div>

  <div class="modal-backdrop" :class="{ open: noteOpen }" @click.self="noteOpen = false" :aria-hidden="!noteOpen">
    <section class="small-modal" role="dialog" aria-modal="true" aria-label="Nota de venta">
      <header><h2>Nota de venta</h2><button type="button" @click="noteOpen = false">×</button></header>
      <textarea v-model="saleNote" rows="5" placeholder="Agrega una nota para esta venta"></textarea>
      <button type="button" class="primary-button full-button" @click="noteOpen = false">Guardar nota</button>
    </section>
  </div>

  <div class="modal-backdrop checkout-backdrop" :class="{ open: checkoutOpen }" @click.self="checkoutOpen = false" :aria-hidden="!checkoutOpen">
    <section class="checkout-modal" role="dialog" aria-modal="true" aria-labelledby="checkout-title">
      <header class="checkout-header">
        <button class="checkout-close" type="button" @click="checkoutOpen = false" aria-label="Cerrar cobro">×</button>
        <div class="checkout-heading">
          <span class="checkout-eyebrow">VENTA ACTUAL · {{ systemCurrency }} PRINCIPAL</span>
          <h2 id="checkout-title">Cobro</h2>
        </div>
        <div class="checkout-total">
          <span>Total a pagar · {{ systemCurrency }}</span>
          <strong>{{ money(total) }}</strong>
        </div>
      </header>
      <div class="checkout-body">
        <section class="checkout-section checkout-currency-section">
          <div class="checkout-section-heading">
            <span class="checkout-step">01</span>
            <div><h3>Moneda de pago</h3><p>Los precios y el total de la venta permanecen en {{ systemCurrency }}.</p></div>
          </div>
          <div class="checkout-currency-options" role="group" aria-label="Moneda para recibir el pago">
            <button
              v-for="currency in [systemCurrency, systemCurrency === 'MXN' ? 'USD' : 'MXN']"
              :key="currency"
              type="button"
              class="checkout-currency-option"
              :class="{ active: checkoutCurrency === currency }"
              :aria-pressed="checkoutCurrency === currency"
              :disabled="currency !== systemCurrency && (checkoutCurrencyQuoteLoading || checkoutConversionRate(currency) === null)"
              @click="setCheckoutCurrency(currency)"
            >
              <b>{{ currency }}</b>
              <small>{{ currency === systemCurrency ? 'Moneda principal' : 'Moneda alternativa' }}</small>
            </button>
          </div>
          <div class="checkout-rate-card" :class="{ error: checkoutCurrencyQuoteError }" aria-live="polite">
            <span class="checkout-rate-icon" aria-hidden="true">↔</span>
            <div>
              <strong v-if="checkoutCurrencyQuoteLoading">Consultando tipo de cambio oficial…</strong>
              <template v-else-if="checkoutCurrencyQuote">
                <strong>1 USD = {{ checkoutCurrencyQuote.usdToMxn.toFixed(4) }} MXN</strong>
                <small>Cotización {{ checkoutCurrencyQuote.rateDate }} · válida por 5 minutos</small>
              </template>
              <template v-else>
                <strong>{{ checkoutCurrencyQuoteError ? 'USD no disponible' : 'Cobro principal en MXN' }}</strong>
                <small>{{ checkoutCurrencyQuoteError || 'La cotización se consulta al abrir el cobro.' }}</small>
              </template>
            </div>
            <button v-if="checkoutCurrencyQuoteError || checkoutCurrencyQuote" type="button" class="checkout-rate-refresh" :disabled="checkoutCurrencyQuoteLoading" @click="loadCheckoutCurrencyQuote">
              {{ checkoutCurrencyQuoteError ? 'Reintentar' : 'Actualizar' }}
            </button>
          </div>
          <div v-if="checkoutCurrency !== systemCurrency && checkoutConversionRate(checkoutCurrency) !== null" class="checkout-currency-equivalent">
            <span>Total equivalente en {{ checkoutCurrency }}</span>
            <strong>{{ money(checkoutDueAmount, checkoutCurrency) }}</strong>
          </div>
          <div v-else-if="checkoutCurrency !== systemCurrency" class="checkout-currency-equivalent checkout-currency-expired" role="status">
            <span>La cotización venció. Actualízala para continuar.</span>
          </div>
        </section>

        <section class="checkout-section">
          <div class="checkout-section-heading">
            <span class="checkout-step">02</span>
            <div><h3>Forma de pago</h3><p>Selecciona cómo recibes el pago.</p></div>
          </div>
          <div class="payment-options">
            <button
              v-for="method in enabledPaymentMethodOptions"
              :key="method.code"
              type="button"
              class="payment-option"
              :class="{ active: paymentMethod === method.code }"
              :aria-pressed="paymentMethod === method.code"
              :disabled="paymentMethodState.loading"
              @click="paymentMethod = method.code"
            >
              <span class="payment-symbol">{{ method.symbol }}</span>
              <span class="payment-option-copy"><b>{{ paymentLabel(method.code) }}</b><small>{{ method.description }}</small></span>
              <span class="payment-option-check" aria-hidden="true">✓</span>
            </button>
          </div>
        </section>

        <p v-if="paymentMethodState.error" class="checkout-payment-error" role="alert">{{ paymentMethodState.error }}</p>

        <section v-if="paymentMethod === 'Cash' && splitPayments.length === 0" class="checkout-cash-panel">
          <div class="checkout-panel-heading">
            <div><h3>Efectivo recibido</h3><p>El cambio se calcula automáticamente.</p></div>
          </div>
          <label class="checkout-amount-field">
            <span class="checkout-currency">{{ checkoutCurrency }}</span>
            <input v-model.number="cashReceived" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" :aria-label="`Efectivo recibido en ${checkoutCurrency}`">
          </label>
          <div class="checkout-change">
            <span>Cambio para el cliente</span>
            <strong v-if="change !== null">{{ money(change, checkoutCurrency) }}</strong>
            <strong v-else>Actualiza la cotización</strong>
          </div>
        </section>

        <section class="split-payment-panel">
          <div class="split-payment-heading">
            <div><h3>Pago dividido</h3><p>Opcional: combina varias formas de pago.</p></div>
            <div class="split-payment-total"><span>Asignado en {{ systemCurrency }}</span><strong>{{ money(splitPaymentSum) }} <small>/ {{ money(total) }}</small></strong></div>
          </div>
          <button
            v-if="splitPayments.length === 0"
            type="button"
            class="split-payment-toggle"
            :aria-expanded="splitPaymentOptionsOpen"
            @click="splitPaymentOptionsOpen = !splitPaymentOptionsOpen"
          >
            <span>{{ splitPaymentOptionsOpen ? 'Ocultar opciones' : 'Agregar otra forma de pago' }}</span>
            <span aria-hidden="true">{{ splitPaymentOptionsOpen ? '−' : '＋' }}</span>
          </button>
          <div v-if="splitPaymentOptionsOpen || splitPayments.length" class="split-payment-content">
            <p v-if="splitPayments.length === 0" class="split-payment-hint">El saldo pendiente se asignará automáticamente.</p>
            <div class="split-payment-actions">
              <button v-for="method in enabledPaymentMethodOptions" :key="method.code" type="button" class="split-add-button" @click="addSplitPayment(method.code)"><span aria-hidden="true">＋</span> {{ paymentLabel(method.code) }}</button>
            </div>
            <div v-if="splitPayments.length" class="split-payment-list">
              <div v-for="(payment, index) in splitPayments" :key="index" class="split-payment-row">
                <div class="split-payment-method">
                  <span class="split-payment-symbol">{{ payment.method === 'Cash' ? '$' : payment.method === 'Card' ? '▰' : '•••' }}</span>
                  <b>{{ paymentLabel(payment.method) }}</b>
                </div>
                <label class="split-payment-amount">
                  <span>Monto</span>
                  <span class="checkout-inline-input"><i>{{ payment.currency }}</i><input v-model.number="payment.amount" type="number" min="0.01" step="0.01" inputmode="decimal" :aria-label="`Monto en ${paymentLabel(payment.method)} (${payment.currency})`"></span>
                  <BackOfficeSearchSelect :value="payment.currency" :aria-label="`Moneda de ${paymentLabel(payment.method)}`" @change="changeSplitPaymentCurrency(payment, ($event.target as HTMLSelectElement).value as CurrencyCode)">
                    <option :value="systemCurrency">{{ systemCurrency }} · principal</option>
                    <option :value="systemCurrency === 'MXN' ? 'USD' : 'MXN'" :disabled="checkoutConversionRate(systemCurrency === 'MXN' ? 'USD' : 'MXN') === null">{{ systemCurrency === 'MXN' ? 'USD' : 'MXN' }}</option>
                  </BackOfficeSearchSelect>
                  <small>Equivale a {{ money(convertCheckoutAmountToPrimary(payment.amount || 0, payment.currency) ?? 0) }}</small>
                </label>
                <label v-if="payment.method === 'Cash'" class="split-payment-amount">
                  <span>Efectivo recibido</span>
                  <span class="checkout-inline-input"><i>{{ payment.currency }}</i><input v-model.number="payment.cashReceived" type="number" min="0" step="0.01" inputmode="decimal" :aria-label="`Efectivo recibido en pago dividido (${payment.currency})`"></span>
                </label>
                <button type="button" class="split-payment-remove" :aria-label="`Quitar pago en ${paymentLabel(payment.method)}`" @click="removeSplitPayment(index)">×</button>
              </div>
            </div>
          </div>
        </section>
      </div>
      <footer class="checkout-footer">
        <span>Revisa el importe antes de confirmar.</span>
        <button class="complete-sale" type="button" :disabled="paymentMethodState.loading || saleSubmitting" @click="completeSale">{{ saleSubmitting ? 'Guardando…' : 'Completar venta' }} <span aria-hidden="true">→</span></button>
      </footer>
    </section>
  </div>
  </template>
  <section v-if="authUser && receiptToPrint" class="print-receipt" aria-hidden="true">
    <header>
      <strong v-if="kitchenPrintMode">COMANDA DE COCINA</strong>
      <strong v-else>{{ receiptSettingsState.header || "dinamicStation" }}</strong>
      <span>{{ activeStore?.name || "Sucursal" }}</span>
      <span>{{ formatDate(receiptToPrint.createdAt) }}</span>
      <b>{{ receiptToPrint.receiptNumber }}</b>
      <strong v-if="receiptToPrint.offlinePending" class="offline-print-status">PENDIENTE DE SINCRONIZAR</strong>
      <span v-if="kitchenPrintMode">Destino: {{ kitchenPrintDestination }} · {{ receiptToPrint.orderType || "Dine-in" }}</span>
    </header>
    <div class="print-receipt-lines">
      <article v-for="line in receiptToPrint.lines" :key="line.saleLineId">
        <div class="print-receipt-line">
          <span><b>{{ line.name }}<template v-if="line.variant"> · {{ line.variant.name }}</template></b><small>{{ line.quantity }} × <template v-if="!kitchenPrintMode">{{ money(line.unitPrice, receiptToPrint.currency) }}</template></small></span>
          <strong v-if="!kitchenPrintMode">{{ money(line.quantity * line.unitPrice, receiptToPrint.currency) }}</strong>
        </div>
        <small v-if="line.modifiers?.length" class="print-receipt-detail">{{ line.modifiers.map(modifier => modifier.name).join(", ") }}</small>
        <small v-if="line.discount && !kitchenPrintMode" class="print-receipt-detail">Descuento del artículo: {{ money(line.discount, receiptToPrint.currency) }}</small>
      </article>
    </div>
    <div v-if="!kitchenPrintMode" class="print-receipt-totals">
      <div><span>{{ receiptLabel("subtotal") }}</span><b>{{ money(receiptToPrint.subtotal, receiptToPrint.currency) }}</b></div>
      <div v-if="receiptToPrint.discount"><span>{{ receiptLabel("discount") }}</span><b>-{{ money(receiptToPrint.discount, receiptToPrint.currency) }}</b></div>
      <div><span>{{ receiptLabel("tax") }}</span><b>{{ money(receiptToPrint.tax, receiptToPrint.currency) }}</b></div>
      <div class="print-receipt-total"><strong>{{ receiptLabel("total") }}</strong><strong>{{ money(receiptToPrint.total, receiptToPrint.currency) }}</strong></div>
    </div>
    <div v-if="!kitchenPrintMode && receiptToPrint.payments?.length" class="print-receipt-payments">
      <div v-for="(payment, index) in receiptToPrint.payments" :key="index">
        <span>{{ paymentLabel(payment.method) }}</span><b>{{ money(payment.amount, receiptToPrint.currency) }}</b>
        <small v-if="payment.tenderCurrency && payment.tenderCurrency !== receiptToPrint.currency">
          Cobrado en {{ payment.tenderCurrency }}: {{ money(payment.tenderAmount || 0, payment.tenderCurrency) }} · 1 USD = {{ (payment.exchangeRate || 0).toFixed(4) }} MXN
        </small>
        <small v-if="payment.method === 'Cash' && payment.tenderCurrency && payment.tenderCashReceived !== null && payment.tenderCashReceived !== undefined">
          Recibido: {{ money(payment.tenderCashReceived, payment.tenderCurrency) }} · Cambio: {{ money(payment.tenderChangeGiven || 0, payment.tenderCurrency) }}
        </small>
        <small v-else-if="payment.method === 'Cash' && payment.cashReceived !== null">
          Recibido: {{ money(payment.cashReceived, receiptToPrint.currency) }} · Cambio: {{ money(payment.changeGiven, receiptToPrint.currency) }}
        </small>
      </div>
    </div>
    <p v-else-if="!kitchenPrintMode">{{ receiptLabel("payment") }}: {{ paymentLabel(receiptToPrint.paymentMethod) }}</p>
    <p v-if="!kitchenPrintMode && receiptSettingsState.showCustomer && receiptToPrint.customerName">{{ receiptLabel("customer") }}: {{ receiptToPrint.customerName }}</p>
    <p v-if="!kitchenPrintMode && receiptSettingsState.showNotes && receiptToPrint.note">{{ receiptLabel("note") }}: {{ receiptToPrint.note }}</p>
    <img v-if="!kitchenPrintMode && receiptSettingsState.showQr && receiptQrDataUrl" class="print-receipt-qr" :src="receiptQrDataUrl" :alt="`Código QR del recibo ${receiptToPrint.receiptNumber}`">
    <footer v-if="!kitchenPrintMode">{{ receiptSettingsState.footer || (receiptToPrint.offlinePending ? receiptLabel("offline") : receiptLabel("thanks")) }}</footer>
  </section>
  <div v-if="saasFeatureNoticeOpen" class="saas-feature-notice-backdrop" @click.self="dismissSaasFeatureNotice">
    <section class="saas-feature-notice" role="dialog" aria-modal="true" aria-labelledby="saas-feature-notice-title" aria-describedby="saas-feature-notice-message">
      <button type="button" class="saas-feature-notice-close" aria-label="Cerrar aviso" @click="dismissSaasFeatureNotice">×</button>
      <span class="saas-feature-notice-icon" aria-hidden="true">!</span>
      <h2 id="saas-feature-notice-title">Función no incluida</h2>
      <p id="saas-feature-notice-message">{{ saasFeatureNoticeMessage }}</p>
      <button v-if="!saasPlanViewHidden" type="button" class="primary-button" @click="openSaasPlans">Ver planes y facturación</button>
      <small>Este aviso se cerrará automáticamente en unos segundos.</small>
    </section>
  </div>
  <div class="toast" :class="{ show: toast }" role="status">{{ toast }}</div>
  <GlobalLoader :visible="globalLoading" label="Cargando tu espacio de trabajo…" />
</template>
