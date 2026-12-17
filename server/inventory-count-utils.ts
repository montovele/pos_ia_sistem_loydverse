export interface InventoryCountLineInput {
  id: number;
  countedQuantity: number;
}

export type InventoryCountType = "partial" | "complete";

export interface InventoryCountStartInput {
  countType: InventoryCountType;
  notes: string;
  productIds: number[];
}

export type InventoryCountStartValidation =
  | { ok: true; value: InventoryCountStartInput }
  | { ok: false; error: string };

export function validateInventoryCountStart(payload: unknown): InventoryCountStartValidation {
  if (payload === undefined) {
    return { ok: true, value: { countType: "complete", notes: "", productIds: [] } };
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, error: "Los datos del recuento no son válidos." };
  }
  const input = payload as Record<string, unknown>;
  const countType = input.countType === undefined ? "complete" : input.countType;
  if (countType !== "partial" && countType !== "complete") {
    return { ok: false, error: "Selecciona un tipo de recuento válido." };
  }
  const notes = input.notes === undefined ? "" : input.notes;
  if (typeof notes !== "string" || notes.trim().length > 500) {
    return { ok: false, error: "Las anotaciones deben ser texto de hasta 500 caracteres." };
  }
  const productIds = input.productIds === undefined ? [] : input.productIds;
  if (!Array.isArray(productIds) || productIds.length > 5000) {
    return { ok: false, error: "La selección de artículos no es válida." };
  }
  const uniqueProductIds = new Set<number>();
  for (const productId of productIds) {
    if (!Number.isSafeInteger(productId) || Number(productId) < 1 || uniqueProductIds.has(Number(productId))) {
      return { ok: false, error: "Cada artículo debe ser válido y aparecer una sola vez." };
    }
    uniqueProductIds.add(Number(productId));
  }
  if (countType === "partial" && uniqueProductIds.size === 0) {
    return { ok: false, error: "Selecciona al menos un artículo para el recuento parcial." };
  }
  if (countType === "complete" && uniqueProductIds.size > 0) {
    return { ok: false, error: "Un recuento completo no debe incluir una selección parcial de artículos." };
  }
  return {
    ok: true,
    value: { countType, notes: notes.trim(), productIds: Array.from(uniqueProductIds) }
  };
}

export type InventoryCountLineValidation =
  | { ok: true; value: InventoryCountLineInput[] }
  | { ok: false; error: string };

export function validateInventoryCountLines(payload: unknown): InventoryCountLineValidation {
  if (!Array.isArray(payload) || payload.length === 0 || payload.length > 10000) {
    return { ok: false, error: "Incluye las cantidades contadas para los artículos del recuento." };
  }

  const lines: InventoryCountLineInput[] = [];
  const seenIds = new Set<number>();
  for (const value of payload as unknown[]) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return { ok: false, error: "Una de las líneas del recuento no es válida." };
    }
    const line = value as Record<string, unknown>;
    if (
      !Number.isSafeInteger(line.id) || Number(line.id) < 1 ||
      !isQuantityAtPrecision(line.countedQuantity) || Number(line.countedQuantity) < 0 ||
      seenIds.has(Number(line.id))
    ) {
      return {
        ok: false,
        error: "Las cantidades deben ser no negativas, tener como máximo cinco decimales y cada línea debe aparecer una sola vez."
      };
    }
    const id = Number(line.id);
    seenIds.add(id);
    lines.push({ id, countedQuantity: Number(line.countedQuantity) });
  }
  return { ok: true, value: lines };
}

export function calculateInventoryCountAdjustment(
  expectedQuantity: number,
  currentQuantity: number,
  countedQuantity: number
) {
  return {
    adjustment: countedQuantity - currentQuantity,
    variance: countedQuantity - expectedQuantity
  };
}

export function calculateInventoryCountCostDifference(
  variance: number,
  unitCost: number | null,
  currency: "MXN" | "USD" | null
) {
  if (unitCost === null || currency === null) return null;
  return Math.round((variance * unitCost + Number.EPSILON) * 100) / 100;
}
import { isQuantityAtPrecision } from "../src/measurement-units";

