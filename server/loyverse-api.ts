import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const LOYVERSE_API_BASE = "https://api.loyverse.com/v1.0";
export const LOYVERSE_READ_SCOPES = [
  "CUSTOMERS_READ",
  "EMPLOYEES_READ",
  "ITEMS_READ",
  "INVENTORY_READ",
  "MERCHANT_READ",
  "PAYMENT_TYPES_READ",
  "POS_DEVICES_READ",
  "RECEIPTS_READ",
  "SHIFTS_READ",
  "STORES_READ",
  "SUPPLIERS_READ",
  "TAXES_READ"
] as const;

export interface LoyverseResource {
  id: string;
  label: string;
  path: string;
  collectionKey?: string;
  single?: boolean;
  paginated?: boolean;
  showDeleted?: boolean;
  purgeMissing?: boolean;
}

export const loyverseResources: readonly LoyverseResource[] = [
  { id: "categories", label: "Categorías", path: "/categories", collectionKey: "categories", paginated: true, showDeleted: true },
  { id: "customers", label: "Clientes", path: "/customers", collectionKey: "customers", paginated: true, purgeMissing: true },
  { id: "discounts", label: "Descuentos", path: "/discounts", collectionKey: "discounts", showDeleted: true },
  { id: "employees", label: "Empleados", path: "/employees", collectionKey: "employees", paginated: true, showDeleted: true },
  { id: "inventory_levels", label: "Niveles de inventario", path: "/inventory", collectionKey: "inventory_levels", paginated: true },
  { id: "items", label: "Artículos", path: "/items", collectionKey: "items", paginated: true, showDeleted: true },
  { id: "merchant", label: "Comercio", path: "/merchant/", single: true },
  { id: "modifiers", label: "Modificadores", path: "/modifiers", collectionKey: "modifiers", paginated: true, showDeleted: true },
  { id: "payment_types", label: "Métodos de pago", path: "/payment_types", collectionKey: "payment_types", showDeleted: true },
  { id: "pos_devices", label: "Dispositivos TPV", path: "/pos_devices", collectionKey: "pos_devices", showDeleted: true },
  { id: "receipts", label: "Recibos", path: "/receipts", collectionKey: "receipts", paginated: true },
  { id: "shifts", label: "Turnos", path: "/shifts", collectionKey: "shifts", paginated: true },
  { id: "stores", label: "Tiendas", path: "/stores", collectionKey: "stores", showDeleted: true },
  { id: "suppliers", label: "Proveedores", path: "/suppliers/", collectionKey: "suppliers", paginated: true, showDeleted: true },
  { id: "taxes", label: "Impuestos", path: "/taxes", collectionKey: "taxes", showDeleted: true },
  { id: "variants", label: "Variantes", path: "/variants", collectionKey: "variants", paginated: true, showDeleted: true },
  { id: "webhooks", label: "Webhooks", path: "/webhooks/", collectionKey: "webhooks" }
];

export interface LoyverseTokenResponse {
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
  scope: string;
}

export class LoyverseApiError extends Error {
  constructor(message: string, readonly status: number | null = null) {
    super(message);
  }
}

function decodeEncryptionKey(value: string) {
  const trimmed = value.trim();
  const isHex = /^[0-9a-f]{64}$/i.test(trimmed);
  const key = isHex ? Buffer.from(trimmed, "hex") : Buffer.from(trimmed, "base64");
  const canonicalBase64 = key.toString("base64").replace(/=+$/, "");
  const validBase64 = /^[A-Za-z0-9+/]+={0,2}$/.test(trimmed);
  const hasValidPadding = !trimmed.includes("=") || key.toString("base64") === trimmed;
  if (key.length !== 32 || (!isHex && (!validBase64 || !hasValidPadding || canonicalBase64 !== trimmed.replace(/=+$/, "")))) {
    throw new Error("LOYVERSE_TOKEN_ENCRYPTION_KEY debe codificar exactamente 32 bytes.");
  }
  return key;
}

export function encryptLoyverseSecret(value: string, encryptionKey: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", decodeEncryptionKey(encryptionKey), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".");
}

export function decryptLoyverseSecret(value: string, encryptionKey: string) {
  const [encodedIv, encodedTag, encodedData, ...extra] = value.split(".");
  if (!encodedIv || !encodedTag || !encodedData || extra.length) {
    throw new Error("El secreto Loyverse almacenado no tiene un formato válido.");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    decodeEncryptionKey(encryptionKey),
    Buffer.from(encodedIv, "base64url")
  );
  decipher.setAuthTag(Buffer.from(encodedTag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encodedData, "base64url")),
    decipher.final()
  ]).toString("utf8");
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

async function readJsonResponse(response: Response, description: string) {
  const text = await response.text();
  let payload: unknown;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    throw new LoyverseApiError(`${description}: Loyverse devolvió una respuesta no válida.`, response.status);
  }
  if (!response.ok) {
    const record = asRecord(payload);
    const errors = Array.isArray(record?.errors) ? record.errors : [];
    const detail = errors.map((entry) => {
      const error = asRecord(entry);
      return typeof error?.details === "string" ? error.details : "";
    }).filter(Boolean).join("; ");
    throw new LoyverseApiError(
      `${description}: HTTP ${response.status}${detail ? ` — ${detail.slice(0, 300)}` : ""}.`,
      response.status
    );
  }
  return payload;
}

async function fetchWithRetry(
  url: URL,
  init: RequestInit,
  description: string,
  fetcher: typeof fetch
) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(20000) });
      if ((response.status === 429 || response.status >= 500) && attempt < 3) {
        const retryAfter = Number(response.headers.get("retry-after"));
        const delayMs = Number.isFinite(retryAfter)
          ? Math.min(Math.max(retryAfter * 1000, 500), 30000)
          : Math.min(1000 * (2 ** attempt), 8000);
        await response.body?.cancel();
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      return await readJsonResponse(response, description);
    } catch (error) {
      if (error instanceof LoyverseApiError || attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, Math.min(1000 * (2 ** attempt), 8000)));
    }
  }
  throw new LoyverseApiError(`${description}: se agotaron los intentos de conexión.`);
}

export async function exchangeLoyverseAuthorizationCode(
  input: { clientId: string; clientSecret: string; redirectUri: string; code: string },
  fetcher: typeof fetch = fetch
): Promise<LoyverseTokenResponse> {
  const body = new URLSearchParams({
    client_id: input.clientId,
    client_secret: input.clientSecret,
    redirect_uri: input.redirectUri,
    code: input.code,
    grant_type: "authorization_code"
  });
  const payload = await fetchWithRetry(
    new URL("https://api.loyverse.com/oauth/token"),
    { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body },
    "No se pudo completar OAuth",
    fetcher
  );
  return parseTokenResponse(payload);
}

export async function refreshLoyverseAccessToken(
  input: { clientId: string; clientSecret: string; refreshToken: string },
  fetcher: typeof fetch = fetch
): Promise<LoyverseTokenResponse> {
  const body = new URLSearchParams({
    client_id: input.clientId,
    client_secret: input.clientSecret,
    refresh_token: input.refreshToken,
    grant_type: "refresh_token"
  });
  const payload = await fetchWithRetry(
    new URL("https://api.loyverse.com/oauth/token"),
    { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body },
    "No se pudo renovar la autorización de Loyverse",
    fetcher
  );
  return parseTokenResponse(payload);
}

function parseTokenResponse(payload: unknown): LoyverseTokenResponse {
  const token = asRecord(payload);
  if (typeof token?.access_token !== "string" || !token.access_token ||
    (token.refresh_token !== undefined && typeof token.refresh_token !== "string") ||
    typeof token.expires_in !== "number" || !Number.isFinite(token.expires_in) || token.expires_in <= 0 ||
    (token.scope !== undefined && typeof token.scope !== "string")) {
    throw new LoyverseApiError("La respuesta OAuth de Loyverse no contiene los campos esperados.");
  }
  return {
    accessToken: token.access_token,
    refreshToken: typeof token.refresh_token === "string" ? token.refresh_token : undefined,
    expiresIn: token.expires_in,
    scope: typeof token.scope === "string" ? token.scope : ""
  };
}

function redactReceiptPaymentDetails(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactReceiptPaymentDetails);
  const record = asRecord(value);
  if (!record) return value;
  const result: Record<string, unknown> = {};
  for (const [key, nestedValue] of Object.entries(record)) {
    if (key === "payment_details" || key === "card_number" || key === "authorization_code") continue;
    result[key] = redactReceiptPaymentDetails(nestedValue);
  }
  return result;
}

export function externalLoyverseId(resource: string, value: unknown) {
  const record = asRecord(value);
  if (!record) throw new LoyverseApiError(`Un registro de ${resource} no es un objeto válido.`);
  if (resource === "inventory_levels" &&
    typeof record.variant_id === "string" && typeof record.store_id === "string") {
    return `${record.variant_id}:${record.store_id}`;
  }
  if (resource === "merchant") return "merchant";
  const id = resource === "receipts"
    ? record.receipt_number
    : resource === "variants"
      ? record.variant_id ?? record.id
      : record.id;
  if (typeof id !== "string" && typeof id !== "number") {
    throw new LoyverseApiError(`Un registro de ${resource} no incluye un identificador externo.`);
  }
  return String(id);
}

export function serializeLoyverseRecord(resource: string, value: unknown) {
  const sanitized = resource === "receipts" ? redactReceiptPaymentDetails(value) : value;
  return JSON.stringify(sanitized);
}

export async function* fetchLoyverseResourcePages(
  resource: LoyverseResource,
  accessToken: string,
  fetcher: typeof fetch = fetch
): AsyncGenerator<unknown[]> {
  let cursor: string | null = null;
  const seenCursors = new Set<string>();
  for (let pageNumber = 0; pageNumber < 10000; pageNumber++) {
    const url = new URL(`${LOYVERSE_API_BASE}${resource.path}`);
    if (resource.paginated) url.searchParams.set("limit", "250");
    if (resource.showDeleted) url.searchParams.set("show_deleted", "true");
    if (resource.paginated && cursor) url.searchParams.set("cursor", cursor);
    const payload = await fetchWithRetry(
      url,
      { headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" } },
      `No se pudo consultar ${resource.label}`,
      fetcher
    );
    if (resource.single) {
      if (!asRecord(payload)) throw new LoyverseApiError(`La respuesta de ${resource.label} no es válida.`);
      yield [payload];
      return;
    }
    const response = asRecord(payload);
    const records = Array.isArray(payload)
      ? payload
      : resource.collectionKey && Array.isArray(response?.[resource.collectionKey])
        ? response[resource.collectionKey] as unknown[]
        : null;
    if (!records) {
      throw new LoyverseApiError(`La respuesta de ${resource.label} no contiene la colección esperada.`);
    }
    yield records;
    const nextCursor = resource.paginated && response && typeof response.cursor === "string" && response.cursor
      ? response.cursor
      : null;
    if (!nextCursor) return;
    if (seenCursors.has(nextCursor)) {
      throw new LoyverseApiError(`Loyverse repitió el cursor al consultar ${resource.label}.`);
    }
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }
  throw new LoyverseApiError(`La consulta de ${resource.label} superó el máximo de páginas permitido.`);
}
