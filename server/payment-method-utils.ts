export const paymentMethodCodes = ["Cash", "Card", "Other"] as const;
export type PaymentMethodCode = typeof paymentMethodCodes[number];

export type PaymentMethodSettings = Record<PaymentMethodCode, boolean>;
export type CustomPaymentMethodType = "card" | "cheque" | "other";

export interface CustomPaymentMethodInput {
  name: string;
  type: CustomPaymentMethodType;
  active: boolean;
  allStores: boolean;
  storeIds: number[];
}

export const defaultPaymentMethodSettings: PaymentMethodSettings = {
  Cash: true,
  Card: true,
  Other: true
};

export function isPaymentMethodCode(value: unknown): value is PaymentMethodCode {
  return typeof value === "string" && paymentMethodCodes.some((code) => code === value);
}

export function validateCustomPaymentMethodInput(
  value: unknown,
  activeStoreIds: readonly number[]
): { ok: true; value: CustomPaymentMethodInput } | { ok: false; error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "Los datos del método de pago no son válidos." };
  }
  const input = value as Record<string, unknown>;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name.length < 2 || name.length > 60) {
    return { ok: false, error: "El nombre debe tener entre 2 y 60 caracteres." };
  }
  if (["cash", "card", "other", "efectivo", "tarjeta", "otro"].includes(name.toLocaleLowerCase())) {
    return { ok: false, error: "El nombre está reservado para un método integrado." };
  }
  if (input.type !== "card" && input.type !== "cheque" && input.type !== "other") {
    return { ok: false, error: "Selecciona un tipo de método de pago válido." };
  }
  if (typeof input.active !== "boolean" || typeof input.allStores !== "boolean") {
    return { ok: false, error: "Indica el estado y la disponibilidad del método." };
  }
  if (!Array.isArray(input.storeIds) || input.storeIds.length > 100) {
    return { ok: false, error: "Selecciona sucursales válidas para el método." };
  }
  const storeIds: number[] = [];
  for (const candidate of input.storeIds) {
    if (!Number.isSafeInteger(candidate) || Number(candidate) <= 0 ||
      !activeStoreIds.includes(Number(candidate)) || storeIds.includes(Number(candidate))) {
      return { ok: false, error: "Una o más sucursales seleccionadas no son válidas." };
    }
    storeIds.push(Number(candidate));
  }
  if (!input.allStores && storeIds.length === 0) {
    return { ok: false, error: "Selecciona al menos una sucursal o habilita todas las sucursales." };
  }
  return {
    ok: true,
    value: {
      name,
      type: input.type,
      active: input.active,
      allStores: input.allStores,
      storeIds: input.allStores ? [] : storeIds
    }
  };
}

export function validatePaymentMethodSettings(value: unknown):
  | { ok: true; value: PaymentMethodSettings }
  | { ok: false; error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "La configuración de métodos de pago no es válida." };
  }
  const settings = value as Record<string, unknown>;
  if (!paymentMethodCodes.every((code) => typeof settings[code] === "boolean")) {
    return { ok: false, error: "Activa o desactiva cada método de pago con un valor válido." };
  }
  const normalized = Object.fromEntries(
    paymentMethodCodes.map((code) => [code, settings[code]])
  ) as PaymentMethodSettings;
  if (!paymentMethodCodes.some((code) => normalized[code])) {
    return { ok: false, error: "Debe quedar activo al menos un método de pago." };
  }
  return { ok: true, value: normalized };
}
