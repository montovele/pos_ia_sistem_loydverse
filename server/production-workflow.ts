import { chromium, type Browser, type Page } from "playwright-core";

export const PRODUCTION_WORKFLOW_ORIGIN = "https://pandemana.ssaxxon.com";
export const PRODUCTION_WORKFLOW_CDP_DEFAULT = "http://127.0.0.1:9222";
export const PRODUCTION_WORKFLOW_PLAN_TTL_MS = 10 * 60 * 1000;

export type ProductionWorkflowMode = "background" | "visual";
export type ProductionWorkflowRunStatus =
  | "planned"
  | "running"
  | "completed"
  | "failed"
  | "needs_review"
  | "reviewed";

export interface WorkflowStore {
  id: number;
  name: string;
}

export interface WorkflowProduct {
  id: number;
  name: string;
  sku?: string | null;
  unitCode: string;
  stock: number;
  active: number;
}

export interface WorkflowRecipe {
  id: number;
  productId: number;
  productName: string;
  unitCode: string;
  active: number;
  ingredients: Array<{
    productId: number;
    name: string;
    quantity: number;
    unitCode: string;
  }>;
}

export interface ProductionWorkflowPlan {
  id: string;
  createdAt: string;
  expiresAt: string;
  originalStoreId: number;
  sourceStore: WorkflowStore;
  destinationStore: WorkflowStore;
  batchProduct: Pick<WorkflowProduct, "id" | "name" | "sku" | "unitCode">;
  finishedProduct: Pick<WorkflowProduct, "id" | "name" | "sku" | "unitCode">;
  recipe: Pick<WorkflowRecipe, "id" | "productId" | "productName" | "unitCode"> & {
    ingredientQuantity: number;
    ingredientUnitCode: string;
  };
  transferQuantity: number;
  sampleQuantity: number;
  pilotQuantity: number;
  sourceStock: number;
  destinationBatchStock: number;
  destinationFinishedStock: number;
  transferReference: string;
}

export interface WorkflowEvent {
  stepId: string;
  title: string;
  status: "running" | "completed" | "failed" | "cancelled";
  view: string;
  message: string;
  fields?: Record<string, string | number>;
  action?: string;
  verification?: string;
  createdAt: string;
  screenshot?: string;
}

type AuthPayload = {
  storeId: number;
  stores: WorkflowStore[];
};

type TransferPayload = {
  id: number;
  source_store_id: number;
  destination_store_id: number;
  reference: string;
  status: "draft" | "dispatched" | "partially_received" | "received" | "cancelled";
  lines: Array<{
    id: number;
    product_id: number;
    product_name: string;
    requested_quantity: number;
    dispatched_quantity: number;
    received_quantity: number;
  }>;
};

type ProductionPayload = {
  id: number;
  storeId: number;
  productId: number;
  quantity: number;
  notes: string;
  operationType: string;
  status: string;
};

export class ProductionWorkflowError extends Error {
  constructor(
    message: string,
    readonly needsReview = false
  ) {
    super(message);
    this.name = "ProductionWorkflowError";
  }
}

export async function disconnectProductionWorkflowBrowser(browser: Browser) {
  try {
    await browser.close();
  } catch (error) {
    console.warn("No se pudo cerrar la conexión CDP del motor de producción:", error);
  }
}

export function isLoopbackCdpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" &&
      (url.hostname === "127.0.0.1" || url.hostname === "[::1]" || url.hostname === "::1") &&
      Boolean(url.port) &&
      !url.username &&
      !url.password &&
      (url.pathname === "/" || url.pathname === "") &&
      !url.search &&
      !url.hash;
  } catch {
    return false;
  }
}

export async function connectProductionWorkflowPage(cdpUrl = process.env.POS_WORKFLOW_CDP_URL || PRODUCTION_WORKFLOW_CDP_DEFAULT) {
  if (!isLoopbackCdpUrl(cdpUrl)) {
    throw new ProductionWorkflowError("El endpoint CDP debe usar HTTP en 127.0.0.1 o ::1 y no puede contener credenciales, ruta, parámetros ni fragmento.");
  }

  let browser: Browser | undefined;
  try {
    browser = await chromium.connectOverCDP(cdpUrl, { timeout: 5000 });
    const page = browser.contexts()
      .flatMap((context) => context.pages())
      .find((candidate) => {
        try {
          return new URL(candidate.url()).origin === PRODUCTION_WORKFLOW_ORIGIN;
        } catch {
          return false;
        }
      });
    if (!page) {
      await disconnectProductionWorkflowBrowser(browser);
      browser = undefined;
      throw new ProductionWorkflowError(`No hay una pestaña abierta en ${PRODUCTION_WORKFLOW_ORIGIN} dentro del navegador CDP.`);
    }
    return { browser, page };
  } catch (error) {
    if (browser) await disconnectProductionWorkflowBrowser(browser);
    if (error instanceof ProductionWorkflowError) throw error;
    throw new ProductionWorkflowError(
      `No se pudo conectar al navegador CDP local. Inicia Chrome con depuración en ${cdpUrl} y vuelve a comprobar la conexión.`
    );
  }
}

function assertTargetOrigin(page: Page) {
  let origin = "";
  try {
    origin = new URL(page.url()).origin;
  } catch {
    // The following guard reports a useful target-specific error.
  }
  if (origin !== PRODUCTION_WORKFLOW_ORIGIN) {
    throw new ProductionWorkflowError(`La pestaña controlada debe permanecer en ${PRODUCTION_WORKFLOW_ORIGIN}.`);
  }
}

async function apiRequest<T>(
  page: Page,
  path: string,
  method = "GET",
  body?: unknown
): Promise<T> {
  assertTargetOrigin(page);
  if (!path.startsWith("/api/") || path.startsWith("//")) {
    throw new ProductionWorkflowError("La ruta solicitada no es una ruta API relativa permitida.");
  }
  const result = await page.evaluate(async ({ requestPath, requestMethod, requestBody, targetOrigin }) => {
    if (window.location.origin !== targetOrigin) {
      throw new Error("La pestaña controlada dejó el origen de Pandemana.");
    }
    const response = await fetch(requestPath, {
      method: requestMethod,
      credentials: "include",
      cache: "no-store",
      headers: requestBody === undefined ? undefined : { "Content-Type": "application/json" },
      body: requestBody === undefined ? undefined : JSON.stringify(requestBody)
    });
    const text = await response.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    return { status: response.status, ok: response.ok, data };
  }, { requestPath: path, requestMethod: method, requestBody: body, targetOrigin: PRODUCTION_WORKFLOW_ORIGIN });
  if (!result.ok) {
    const message = result.data && typeof result.data === "object" && "error" in result.data
      ? String((result.data as { error: unknown }).error)
      : `El POS respondió HTTP ${result.status}.`;
    throw new ProductionWorkflowError(message);
  }
  if (result.data === null) {
    throw new ProductionWorkflowError("El POS no devolvió JSON; comprueba que la sesión esté iniciada y que la API esté disponible.");
  }
  return result.data as T;
}

async function getAuth(page: Page) {
  return apiRequest<AuthPayload & { id: number }> (page, "/api/auth/me");
}

async function selectStore(page: Page, storeId: number) {
  return apiRequest<AuthPayload>(page, "/api/auth/select-store", "POST", { storeId });
}

function normalizeName(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase();
}

function productByName(products: WorkflowProduct[], name: string) {
  const matches = products.filter((product) => normalizeName(product.name) === normalizeName(name) && product.active === 1);
  if (matches.length !== 1) {
    throw new ProductionWorkflowError(`Se esperaba un artículo activo llamado "${name}" y se encontraron ${matches.length}.`);
  }
  return matches[0];
}

export function validatePilotRecipe(
  recipe: WorkflowRecipe | undefined,
  finishedProduct: WorkflowProduct,
  batchProduct: WorkflowProduct
) {
  if (!recipe || recipe.active !== 1 || recipe.productId !== finishedProduct.id ||
    normalizeName(recipe.productName) !== normalizeName("Bolillo") ||
    recipe.unitCode !== "piece" ||
    recipe.ingredients.length !== 1 ||
    recipe.ingredients[0].productId !== batchProduct.id ||
    normalizeName(recipe.ingredients[0].name) !== normalizeName("Bolillo Batch") ||
    recipe.ingredients[0].unitCode !== "kg" ||
    Math.abs(recipe.ingredients[0].quantity - 0.1) > 0.000001) {
    throw new ProductionWorkflowError(
      "Preflight detenido: la receta activa de Bolillo debe producir en pieza y consumir únicamente 0.1 kg de Bolillo Batch por pieza."
    );
  }
}

export async function prepareProductionWorkflowPlan(page: Page, id: string): Promise<ProductionWorkflowPlan> {
  assertTargetOrigin(page);
  const auth = await getAuth(page);
  const sourceStore = auth.stores.find((store) => normalizeName(store.name) === normalizeName("Bodega"));
  const destinationStore = auth.stores.find((store) => normalizeName(store.name) === normalizeName("Panaderia Manà"));
  if (!sourceStore || !destinationStore || sourceStore.id === destinationStore.id) {
    throw new ProductionWorkflowError("La sesión de Pandemana no tiene acceso a Bodega y Panaderia Manà.");
  }
  const createdAt = new Date();
  let sourceStock = 0;
  let destinationBatchStock = 0;
  let destinationFinishedStock = 0;
  let batchProduct: WorkflowProduct | undefined;
  let finishedProduct: WorkflowProduct | undefined;
  let recipe: WorkflowRecipe | undefined;
  try {
    await selectStore(page, sourceStore.id);
    const sourceProducts = await apiRequest<WorkflowProduct[]>(page, "/api/products");
    batchProduct = productByName(sourceProducts, "Bolillo Batch");
    sourceStock = batchProduct.stock;

    await selectStore(page, destinationStore.id);
    const [destinationProducts, recipes] = await Promise.all([
      apiRequest<WorkflowProduct[]>(page, "/api/products"),
      apiRequest<WorkflowRecipe[]>(page, "/api/recipes")
    ]);
    const destinationBatch = productByName(destinationProducts, "Bolillo Batch");
    finishedProduct = productByName(destinationProducts, "Bolillo");
    destinationBatchStock = destinationBatch.stock;
    destinationFinishedStock = finishedProduct.stock;
    recipe = recipes.find((entry) => entry.productId === finishedProduct?.id);
    validatePilotRecipe(recipe, finishedProduct, batchProduct);
  } finally {
    await selectStore(page, auth.storeId);
  }

  if (!batchProduct || !finishedProduct || !recipe) {
    throw new ProductionWorkflowError("No se pudieron resolver los artículos y la receta del piloto.");
  }
  if (batchProduct.unitCode !== "kg" || finishedProduct.unitCode !== "piece") {
    throw new ProductionWorkflowError("Las unidades del piloto deben ser kg para Bolillo Batch y pieza para Bolillo.");
  }
  if (!Number.isFinite(sourceStock) || sourceStock < 0.3) {
    throw new ProductionWorkflowError(`Preflight detenido: Bodega tiene ${sourceStock} kg de Bolillo Batch; se requieren al menos 0.3 kg.`);
  }

  return {
    id,
    createdAt: createdAt.toISOString(),
    expiresAt: new Date(createdAt.getTime() + PRODUCTION_WORKFLOW_PLAN_TTL_MS).toISOString(),
    originalStoreId: auth.storeId,
    sourceStore,
    destinationStore,
    batchProduct: {
      id: batchProduct.id,
      name: batchProduct.name,
      sku: batchProduct.sku,
      unitCode: batchProduct.unitCode
    },
    finishedProduct: {
      id: finishedProduct.id,
      name: finishedProduct.name,
      sku: finishedProduct.sku,
      unitCode: finishedProduct.unitCode
    },
    recipe: {
      id: recipe.id,
      productId: recipe.productId,
      productName: recipe.productName,
      unitCode: recipe.unitCode,
      ingredientQuantity: recipe.ingredients[0].quantity,
      ingredientUnitCode: recipe.ingredients[0].unitCode
    },
    transferQuantity: 0.3,
    sampleQuantity: 1,
    pilotQuantity: 2,
    sourceStock,
    destinationBatchStock,
    destinationFinishedStock,
    transferReference: `PILOTO-BOLILLO-AI-${id.slice(0, 8)}`
  };
}

async function navigateVisualView(page: Page, view: string) {
  assertTargetOrigin(page);
  await page.reload({ waitUntil: "domcontentloaded", timeout: 15000 });
  const clickVisibleButton = async (name: string) => {
    const buttons = page.getByRole("button", { name, exact: true });
    for (let index = 0; index < await buttons.count(); index += 1) {
      const button = buttons.nth(index);
      if (await button.isVisible()) {
        await button.click();
        return true;
      }
    }
    return false;
  };
  if (!await clickVisibleButton("Back Office")) {
    throw new ProductionWorkflowError("No se encontró la navegación Back Office en la sesión visual.");
  }
  const sectionName = view === "Órdenes de transferencia" ? "Órdenes de transferencia" : "Producciones";
  if (!await clickVisibleButton(sectionName)) {
    throw new ProductionWorkflowError(`No se encontró la vista "${sectionName}" en el Back Office visual.`);
  }
  await page.getByRole("heading", { name: sectionName, exact: true }).first()
    .waitFor({ state: "visible", timeout: 5000 });
}

export async function captureProductionWorkflowView(page: Page, view: string) {
  await navigateVisualView(page, view);
  return `data:image/jpeg;base64,${(await page.screenshot({ type: "jpeg", quality: 48 })).toString("base64")}`;
}

interface ExecutionHooks {
  mode: ProductionWorkflowMode;
  onEvent(event: WorkflowEvent): Promise<void>;
  isCancelRequested(): boolean;
}

function closeEnough(actual: number, expected: number) {
  return Number.isFinite(actual) && Math.abs(actual - expected) <= 0.00001;
}

async function remoteProducts(page: Page) {
  return apiRequest<WorkflowProduct[]>(page, "/api/products");
}

async function remoteTransfers(page: Page): Promise<TransferPayload[]> {
  return apiRequest<TransferPayload[]>(page, "/api/stock-transfers");
}

async function remoteProductions(page: Page, storeId: number) {
  const data = await apiRequest<{ items: ProductionPayload[] }>(
    page,
    `/api/productions?storeId=${storeId}&page=1&limit=100`
  );
  return data.items;
}

async function getTransfer(page: Page, reference: string) {
  const matches = (await remoteTransfers(page)).filter((transfer) => transfer.reference === reference);
  if (matches.length > 1) throw new ProductionWorkflowError("Hay más de un traspaso con la referencia del piloto.", true);
  return matches[0];
}

async function getProductionByMarker(page: Page, storeId: number, marker: string) {
  const matches = (await remoteProductions(page, storeId)).filter((entry) => entry.notes.includes(marker));
  if (matches.length > 1) throw new ProductionWorkflowError("Hay producciones duplicadas con el marcador del piloto.", true);
  return matches[0];
}

async function verifyProduction(
  page: Page,
  operation: ProductionPayload,
  plan: ProductionWorkflowPlan,
  quantity: number
) {
  const detail = await apiRequest<{
    id: number;
    status: string;
    storeId: number;
    items: Array<{ productId: number; quantity: number }>;
    ingredients: Array<{ productId: number; quantity: number }>;
  }>(page, `/api/productions/${operation.id}`);
  const ingredientQuantity = quantity * plan.recipe.ingredientQuantity;
  if (detail.status !== "completed" || detail.storeId !== plan.destinationStore.id ||
    !detail.items.some((item) => item.productId === plan.finishedProduct.id && closeEnough(item.quantity, quantity)) ||
    !detail.ingredients.some((line) => line.productId === plan.batchProduct.id && closeEnough(line.quantity, ingredientQuantity))) {
    throw new ProductionWorkflowError(`La operación OP${operation.id} no coincide con la cantidad o consumo esperado; requiere revisión manual.`, true);
  }
  return { id: operation.id, quantity, ingredientQuantity };
}

export async function executeProductionWorkflow(
  page: Page,
  plan: ProductionWorkflowPlan,
  hooks: ExecutionHooks
) {
  assertTargetOrigin(page);
  let mutationsStarted = false;
  let currentStoreId = plan.originalStoreId;
  const now = () => new Date().toISOString();
  const emit = async (
    stepId: string,
    title: string,
    status: WorkflowEvent["status"],
    view: string,
    message: string,
    fields?: Record<string, string | number>,
    action?: string,
    verification?: string
  ) => {
    if (hooks.isCancelRequested()) {
      throw new ProductionWorkflowError(
        "Se solicitó cancelar el flujo entre operaciones. Comprueba el historial del POS antes de crear otro plan.",
        mutationsStarted
      );
    }
    let screenshot: string | undefined;
    if (hooks.mode === "visual") screenshot = await captureProductionWorkflowView(page, view);
    await hooks.onEvent({
      stepId,
      title,
      status,
      view,
      message,
      fields,
      action,
      verification,
      createdAt: now(),
      screenshot
    });
  };

  try {
    const auth = await getAuth(page);
    if (auth.storeId !== plan.originalStoreId ||
      !auth.stores.some((store) => store.id === plan.sourceStore.id) ||
      !auth.stores.some((store) => store.id === plan.destinationStore.id)) {
      throw new ProductionWorkflowError("La sucursal activa o los permisos cambiaron después del preflight. Genera un plan nuevo.");
    }

    await emit("preflight", "Revalidar plan y receta", "running", "Producciones",
      "Revisando sucursales, stock y receta activa antes de la primera escritura.");
    const currentPlan = await prepareProductionWorkflowPlan(page, plan.id);
    if (currentPlan.sourceStock < plan.transferQuantity ||
      currentPlan.recipe.id !== plan.recipe.id ||
      currentPlan.destinationStore.id !== plan.destinationStore.id ||
      !closeEnough(currentPlan.sourceStock, plan.sourceStock) ||
      !closeEnough(currentPlan.destinationBatchStock, plan.destinationBatchStock) ||
      !closeEnough(currentPlan.destinationFinishedStock, plan.destinationFinishedStock)) {
      throw new ProductionWorkflowError("Cambió el inventario o la receta desde el preflight. No se inició ninguna operación.");
    }
    await emit("preflight", "Revalidar plan y receta", "completed", "Producciones",
      "El plan sigue válido y hay stock suficiente.",
      { origen: currentPlan.sourceStore.name, destino: currentPlan.destinationStore.name, stockOrigenKg: currentPlan.sourceStock },
      "Validar stock y receta", "Bolillo Batch ≥ 0.3 kg; Bolillo consume 0.1 kg por pieza.");

    await selectStore(page, plan.sourceStore.id);
    currentStoreId = plan.sourceStore.id;
    await emit("transfer-create", "Crear o reconciliar traspaso", "running", "Órdenes de transferencia",
      "Preparando el traspaso único para este flujo.",
      { origen: plan.sourceStore.name, destino: plan.destinationStore.name, artículo: plan.batchProduct.name, cantidadKg: plan.transferQuantity, referencia: plan.transferReference },
      "Crear borrador TR", "La referencia única impide duplicar el mismo plan.");
    let transfer = await getTransfer(page, plan.transferReference);
    if (transfer) mutationsStarted = true;
    if (!transfer) {
      mutationsStarted = true;
      try {
        transfer = await apiRequest<TransferPayload>(page, "/api/stock-transfers", "POST", {
          destinationStoreId: plan.destinationStore.id,
          transferDate: new Date().toISOString().slice(0, 10),
          reference: plan.transferReference,
          notes: "Flujo piloto de calidad y producción Bolillo; batch existente, sin fabricar batch automáticamente.",
          lines: [{ productId: plan.batchProduct.id, quantity: plan.transferQuantity }]
        });
      } catch (error) {
        const foundAfterError = await getTransfer(page, plan.transferReference).catch(() => undefined);
        if (!foundAfterError) throw new ProductionWorkflowError(
          `No se pudo confirmar si el borrador se guardó: ${error instanceof Error ? error.message : "error remoto"}. Revisa Pandemana; no se reintentará automáticamente.`,
          true
        );
        transfer = foundAfterError;
      }
    }
    if (transfer.source_store_id !== plan.sourceStore.id ||
      transfer.destination_store_id !== plan.destinationStore.id ||
      transfer.lines.length !== 1 ||
      transfer.lines[0].product_id !== plan.batchProduct.id ||
      !closeEnough(transfer.lines[0].requested_quantity, plan.transferQuantity) ||
      transfer.status === "cancelled") {
      throw new ProductionWorkflowError("El traspaso existente no coincide con el plan y requiere revisión manual.", true);
    }
    await emit("transfer-create", "Crear o reconciliar traspaso", "completed", "Órdenes de transferencia",
      `Traspaso TR${transfer.id} identificado.`,
      { TR: transfer.id, estado: transfer.status, referencia: transfer.reference },
      "Crear borrador TR", "Origen, destino, artículo y 0.3 kg coinciden.");

    if (transfer.status === "draft") {
      await emit("transfer-dispatch", "Enviar traspaso", "running", "Órdenes de transferencia",
        `Validando y enviando TR${transfer.id}.`, { TR: transfer.id, cantidadKg: plan.transferQuantity },
        "Enviar traspaso", "El servidor POS vuelve a validar el stock en origen.");
      try {
        transfer = await apiRequest<TransferPayload>(page, `/api/stock-transfers/${transfer.id}/dispatch`, "POST");
      } catch (error) {
        transfer = (await getTransfer(page, plan.transferReference).catch(() => undefined))!;
        if (!transfer || transfer.status === "draft") throw new ProductionWorkflowError(
          `No se confirmó el envío del traspaso: ${error instanceof Error ? error.message : "error remoto"}. No se reintentará automáticamente.`,
          true
        );
      }
    }
    if (!transfer || !["dispatched", "partially_received", "received"].includes(transfer.status)) {
      throw new ProductionWorkflowError("El traspaso no llegó a un estado enviable o recibido.", true);
    }
    await emit("transfer-dispatch", "Enviar traspaso", "completed", "Órdenes de transferencia",
      `TR${transfer.id} está ${transfer.status}.`, { TR: transfer.id, estado: transfer.status },
      "Enviar traspaso", "La respuesta del POS confirma el estado del TR.");

    await selectStore(page, plan.destinationStore.id);
    currentStoreId = plan.destinationStore.id;
    transfer = (await getTransfer(page, plan.transferReference)) || transfer;
    if (transfer.status === "dispatched" || transfer.status === "partially_received") {
      const receiveLines = transfer.lines
        .filter((line) => line.dispatched_quantity > line.received_quantity)
        .map((line) => ({ lineId: line.id, quantity: line.dispatched_quantity - line.received_quantity }));
      if (receiveLines.length !== 1 || !closeEnough(receiveLines[0].quantity, plan.transferQuantity - transfer.lines[0].received_quantity)) {
        throw new ProductionWorkflowError("La recepción pendiente del TR no coincide con el plan; requiere revisión manual.", true);
      }
      await emit("transfer-receive", "Recibir traspaso", "running", "Órdenes de transferencia",
        `Registrando recepción de TR${transfer.id} en destino.`,
        { sucursal: plan.destinationStore.name, artículo: plan.batchProduct.name, cantidadKg: receiveLines[0].quantity },
        "Registrar recepción", "Se recibirá únicamente la cantidad despachada pendiente.");
      try {
        transfer = await apiRequest<TransferPayload>(page, `/api/stock-transfers/${transfer.id}/receive`, "POST", { lines: receiveLines });
      } catch (error) {
        transfer = (await getTransfer(page, plan.transferReference).catch(() => undefined))!;
        if (!transfer || transfer.status !== "received") throw new ProductionWorkflowError(
          `No se confirmó la recepción: ${error instanceof Error ? error.message : "error remoto"}. Revisa Pandemana; no se reintentará automáticamente.`,
          true
        );
      }
    }
    if (!transfer || transfer.status !== "received" ||
      !closeEnough(transfer.lines[0]?.received_quantity || 0, plan.transferQuantity)) {
      throw new ProductionWorkflowError("El traspaso no quedó recibido por 0.3 kg completos.", true);
    }
    await emit("transfer-receive", "Recibir traspaso", "completed", "Órdenes de transferencia",
      `TR${transfer.id} está recibido por 0.3 kg.`, { TR: transfer.id, estado: transfer.status },
      "Registrar recepción", "Estado recibido y cantidad recibida verificados.");

    const produce = async (stepId: string, title: string, quantity: number, role: "muestra" | "piloto") => {
      await selectStore(page, plan.destinationStore.id);
      const marker = `[WF:${plan.id}:${role}]`;
      await emit(stepId, title, "running", "Producciones",
        `Preparando ${quantity} Bolillo(s) en ${plan.destinationStore.name}.`,
        { sucursal: plan.destinationStore.name, tipo: "Producción", artículo: plan.finishedProduct.name, cantidad: quantity, unidad: "pieza", receta: plan.recipe.id, consumoEsperadoKg: quantity * plan.recipe.ingredientQuantity, nota: marker },
        "Registrar producción", "La receta activa es la validada en preflight.");
      let production = await getProductionByMarker(page, plan.destinationStore.id, marker);
      if (!production) {
        try {
          production = await apiRequest<ProductionPayload>(page, "/api/productions", "POST", {
            operationType: "production",
            items: [{ recipeId: plan.recipe.id, quantity, unitCode: "piece" }],
            notes: `${role === "muestra" ? "Muestra de control de calidad" : "Producción piloto"}: ${quantity} Bolillo(s); inspección física pendiente. ${marker}`,
            storeId: plan.destinationStore.id
          });
        } catch (error) {
          const foundAfterError = await getProductionByMarker(page, plan.destinationStore.id, marker).catch(() => undefined);
          if (!foundAfterError) throw new ProductionWorkflowError(
            `No se confirmó el registro de ${title}: ${error instanceof Error ? error.message : "error remoto"}. No se reintentará automáticamente.`,
            true
          );
          production = foundAfterError;
        }
      }
      if (production.storeId !== plan.destinationStore.id ||
        production.productId !== plan.finishedProduct.id ||
        !closeEnough(production.quantity, quantity) ||
        production.operationType !== "production" ||
        production.status !== "completed") {
        throw new ProductionWorkflowError(`${title} existe pero no coincide con la sucursal o cantidad planeada.`, true);
      }
      const verified = await verifyProduction(page, production, plan, quantity);
      await emit(stepId, title, "completed", "Producciones",
        `OP${production.id} verificada: ${quantity} Bolillo(s), consumo ${verified.ingredientQuantity} kg.`,
        { OP: production.id, producción: quantity, consumoBatchKg: verified.ingredientQuantity },
        "Registrar producción", "Detalle de operación confirma artículo, cantidad, estado y consumo.");
      return { operationId: production.id, ...verified };
    };

    const sample = await produce("sample", "Registrar muestra de calidad", plan.sampleQuantity, "muestra");
    const pilot = await produce("pilot", "Registrar producción piloto", plan.pilotQuantity, "piloto");

    await selectStore(page, plan.destinationStore.id);
    const destinationProducts = await remoteProducts(page);
    const destinationBatchAfter = productByName(destinationProducts, plan.batchProduct.name);
    const destinationFinishedAfter = productByName(destinationProducts, plan.finishedProduct.name);
    await selectStore(page, plan.sourceStore.id);
    const sourceProductsAfter = await remoteProducts(page);
    const sourceBatchAfter = productByName(sourceProductsAfter, plan.batchProduct.name);
    if (!closeEnough(sourceBatchAfter.stock, plan.sourceStock - plan.transferQuantity) ||
      !closeEnough(destinationBatchAfter.stock, plan.destinationBatchStock) ||
      !closeEnough(destinationFinishedAfter.stock, plan.destinationFinishedStock + plan.sampleQuantity + plan.pilotQuantity)) {
      throw new ProductionWorkflowError(
        "Las existencias finales no coinciden con el balance esperado. No se harán ajustes compensatorios automáticos.",
        true
      );
    }
    await selectStore(page, plan.destinationStore.id);
    currentStoreId = plan.destinationStore.id;
    await emit("final-check", "Verificar existencias y operaciones", "completed", "Producciones",
      "El traspaso, las dos operaciones y el balance final coinciden con el plan.",
      {
        bodegaBatchKg: sourceBatchAfter.stock,
        destinoBatchKg: destinationBatchAfter.stock,
        bolillosFinales: destinationFinishedAfter.stock,
        bolillosProducidos: plan.sampleQuantity + plan.pilotQuantity,
        inspeccionFisica: "pendiente"
      },
      "Consultar artículos y detalles OP", "Bodega −0.3 kg; destino batch neto 0 kg; Bolillo +3 piezas.");
    return {
      transferId: transfer.id,
      sampleOperationId: sample.operationId,
      pilotOperationId: pilot.operationId,
      totalProduced: plan.sampleQuantity + plan.pilotQuantity,
      totalBatchConsumed: sample.ingredientQuantity + pilot.ingredientQuantity,
      sourceBatchStock: sourceBatchAfter.stock,
      destinationBatchStock: destinationBatchAfter.stock,
      destinationFinishedStock: destinationFinishedAfter.stock,
      qualityInspection: "pending"
    };
  } catch (error) {
    if (error instanceof ProductionWorkflowError) {
      throw error.needsReview || mutationsStarted
        ? new ProductionWorkflowError(error.message, true)
        : error;
    }
    throw new ProductionWorkflowError(
      error instanceof Error ? error.message : "Error inesperado durante el flujo de producción.",
      mutationsStarted
    );
  } finally {
    if (currentStoreId !== plan.originalStoreId) {
      await selectStore(page, plan.originalStoreId).catch(() => {
        throw new ProductionWorkflowError("No se pudo restaurar la sucursal activa original de la sesión remota.", true);
      });
    }
  }
}
