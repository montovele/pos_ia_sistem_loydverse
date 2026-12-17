import { timingSafeEqual } from "node:crypto";

export interface AiReportCredential {
  organizationId: string;
  token: string;
  storeIds: readonly number[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function parseAiReportCredentials(value: string | undefined): AiReportCredential[] {
  if (!value?.trim()) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("POS_AI_READ_CREDENTIALS debe contener JSON válido.");
  }
  if (!Array.isArray(parsed) || parsed.length > 100) {
    throw new Error("POS_AI_READ_CREDENTIALS debe ser una lista de hasta 100 credenciales.");
  }

  const credentials: AiReportCredential[] = [];
  const tokens = new Set<string>();
  for (const entry of parsed) {
    if (!isRecord(entry) ||
      typeof entry.organization_id !== "string" ||
      !/^[A-Za-z0-9._:-]{1,120}$/.test(entry.organization_id) ||
      typeof entry.token !== "string" ||
      entry.token.length < 32 ||
      entry.token.length > 512 ||
      !Array.isArray(entry.store_ids) ||
      entry.store_ids.length < 1 ||
      entry.store_ids.length > 100 ||
      !entry.store_ids.every((id) => Number.isSafeInteger(id) && Number(id) > 0) ||
      new Set(entry.store_ids).size !== entry.store_ids.length) {
      throw new Error("POS_AI_READ_CREDENTIALS contiene una credencial o alcance no válido.");
    }
    if (tokens.has(entry.token)) {
      throw new Error("POS_AI_READ_CREDENTIALS no puede reutilizar tokens entre organizaciones.");
    }
    tokens.add(entry.token);
    credentials.push({
      organizationId: entry.organization_id,
      token: entry.token,
      storeIds: [...entry.store_ids] as number[]
    });
  }
  return credentials;
}

export function findAiReportCredential(
  authorization: string,
  credentials: readonly AiReportCredential[]
): AiReportCredential | null {
  const supplied = Buffer.from(authorization.startsWith("Bearer ") ? authorization.slice(7) : "");
  let match: AiReportCredential | null = null;
  for (const credential of credentials) {
    const expected = Buffer.from(credential.token);
    if (supplied.length === expected.length && timingSafeEqual(supplied, expected)) {
      match = credential;
    }
  }
  return match;
}

export function aiCredentialAllowsStore(credential: AiReportCredential, storeId: number): boolean {
  return Number.isSafeInteger(storeId) && credential.storeIds.includes(storeId);
}

export function parseReportStoreId(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^SUC(\d{1,15})$/.exec(value);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
