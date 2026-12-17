export interface ManagedModifierGroup {
  id: number;
  name: string;
  required: number;
  minSelections: number;
  maxSelections: number;
  availableInAllStores: number;
  storeIds: number[];
  active: number;
  options: Array<{
    id: number;
    name: string;
    priceAdjustment: number;
    active: number;
  }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isBinaryInteger(value: unknown): value is number {
  return value === 0 || value === 1;
}

function isManagedModifierGroup(value: unknown): value is ManagedModifierGroup {
  if (!isRecord(value) || !isPositiveInteger(value.id) || typeof value.name !== "string" ||
    !isBinaryInteger(value.required) || !Number.isSafeInteger(value.minSelections) ||
    !Number.isSafeInteger(value.maxSelections) || !isBinaryInteger(value.availableInAllStores) ||
    !isBinaryInteger(value.active) || !Array.isArray(value.storeIds) ||
    !value.storeIds.every(isPositiveInteger) || !Array.isArray(value.options)) return false;

  return value.options.every((option) =>
    isRecord(option) && isPositiveInteger(option.id) && typeof option.name === "string" &&
    typeof option.priceAdjustment === "number" && Number.isFinite(option.priceAdjustment) &&
    isBinaryInteger(option.active)
  );
}

export function parseManagedModifierGroups(value: unknown): ManagedModifierGroup[] {
  if (!Array.isArray(value) || !value.every(isManagedModifierGroup)) {
    throw new Error("El servidor devolvió grupos de modificadores con datos incompletos.");
  }
  return value;
}
