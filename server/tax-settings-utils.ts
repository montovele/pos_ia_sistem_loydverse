export const DEFAULT_TAX_RATE = 0.08;

export type TaxInclusionMode = "added" | "included";

export type TaxDefinitionInput = {
  name: string;
  rate: number;
  type: TaxInclusionMode;
  applyByOrderType: boolean;
  orderTypes: string[];
  allStores: boolean;
  storeIds: number[];
};

export function validateTaxDefinitionInput(value: unknown): { ok:true; value:TaxDefinitionInput } | { ok:false; error:string } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok:false, error:"La definición del impuesto no es válida." };
  }
  const input = value as Record<string, unknown>;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 80) {
    return { ok:false, error:"El nombre del impuesto debe tener entre 1 y 80 caracteres." };
  }
  const rateResult = validateTaxRate(input.rate);
  if (!rateResult.ok) return rateResult;
  if (input.type !== "added" && input.type !== "included") {
    return { ok:false, error:"El tipo del impuesto debe ser agregado o incluido en el precio." };
  }
  if (typeof input.applyByOrderType !== "boolean" ||
      typeof input.allStores !== "boolean" ||
      !Array.isArray(input.storeIds)) {
    return { ok:false, error:"La configuración de tiendas y tipos de pedido no es válida." };
  }
  const rawOrderTypes = input.orderTypes === undefined ? [] : input.orderTypes;
  if (!Array.isArray(rawOrderTypes) ||
      rawOrderTypes.some((orderType) => typeof orderType !== "string" || !orderType.trim() || orderType.trim().length > 30)) {
    return { ok:false, error:"La selección de tipos de pedido no es válida." };
  }
  const orderTypes = rawOrderTypes.map((orderType) => (orderType as string).trim());
  if (new Set(orderTypes.map((orderType) => orderType.toLocaleLowerCase())).size !== orderTypes.length) {
    return { ok:false, error:"Los tipos de pedido deben ser únicos." };
  }
  if (input.applyByOrderType && orderTypes.length === 0) {
    return { ok:false, error:"Selecciona al menos un tipo de pedido." };
  }
  const storeIds = input.storeIds;
  if (storeIds.some((id) => !Number.isSafeInteger(id) || Number(id) <= 0) ||
      new Set(storeIds).size !== storeIds.length) {
    return { ok:false, error:"La selección de tiendas no es válida." };
  }
  if (!input.allStores && storeIds.length === 0) {
    return { ok:false, error:"Selecciona al menos una tienda o aplica el impuesto a todas." };
  }
  return {
    ok:true,
    value:{
      name,
      rate:rateResult.value,
      type:input.type,
      applyByOrderType:input.applyByOrderType,
      orderTypes:input.applyByOrderType ? orderTypes : [],
      allStores:input.allStores,
      storeIds:input.allStores ? [] : storeIds as number[]
    }
  };
}

export function taxAmountForPrice(price: number, rate: number, type: TaxInclusionMode) {
  if (!Number.isFinite(price) || price < 0 || !Number.isFinite(rate) || rate < 0 || rate > 0.5) return 0;
  const amount = type === "included"
    ? price - price / (1 + rate)
    : price * rate;
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function validateTaxRate(value: unknown):
  | { ok: true; value: number }
  | { ok: false; error: string } {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 0.5) {
    return { ok: false, error: "La tasa de impuesto debe estar entre 0 y 50 por ciento." };
  }
  return { ok: true, value };
}
