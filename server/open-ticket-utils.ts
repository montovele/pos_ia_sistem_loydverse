export interface OpenTicketLine {
  productId: number;
  variantId: number | null;
  quantity: number;
  unitPriceOverride: number | null;
  modifierOptionIds: number[];
  discount: number;
}

export interface OpenTicketPayload {
  name: string;
  orderType: string;
  lines: OpenTicketLine[];
  discount: number;
  discountId: number | null;
  customerName: string;
  note: string;
}

export function validateOpenTicket(value: unknown):
  | { ok: true; payload: OpenTicketPayload }
  | { ok: false; error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "El ticket abierto no tiene un formato válido." };
  }
  const record = value as Record<string, unknown>;
  const name = typeof record.name === "string" ? record.name.trim() : "";
  const orderType = typeof record.orderType === "string" ? record.orderType.trim() : "";
  if (!name || name.length > 60 || !orderType || orderType.length > 32) {
    return { ok: false, error: "Indica un nombre de ticket y un tipo de pedido válido." };
  }
  if (!Array.isArray(record.lines) || record.lines.length < 1 || record.lines.length > 100) {
    return { ok: false, error: "El ticket debe contener entre 1 y 100 líneas." };
  }
  const lines: OpenTicketLine[] = [];
  for (const candidate of record.lines) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
      return { ok: false, error: "Una línea del ticket no es válida." };
    }
    const line = candidate as Record<string, unknown>;
    const productId = Number(line.productId);
    const variantId = line.variantId === undefined || line.variantId === null ? null : Number(line.variantId);
    const quantity = Number(line.quantity);
    const unitPriceOverride = line.unitPriceOverride === undefined || line.unitPriceOverride === null
      ? null
      : Number(line.unitPriceOverride);
    const discount = Number(line.discount ?? 0);
    const modifierOptionIds = line.modifierOptionIds === undefined ? [] : line.modifierOptionIds;
    if (
      !Number.isSafeInteger(productId) || productId < 1 ||
      (variantId !== null && (!Number.isSafeInteger(variantId) || variantId < 1)) ||
      !isQuantityAtPrecision(quantity) || quantity < 0.00001 || quantity > 999 ||
      (unitPriceOverride !== null && (!Number.isFinite(unitPriceOverride) || unitPriceOverride < 0 || unitPriceOverride > 100000000)) ||
      !Number.isFinite(discount) || discount < 0 ||
      !Array.isArray(modifierOptionIds) || modifierOptionIds.length > 20 ||
      modifierOptionIds.some((id) => !Number.isSafeInteger(id) || Number(id) < 1) ||
      new Set(modifierOptionIds).size !== modifierOptionIds.length
    ) {
      return { ok: false, error: "Una línea del ticket contiene cantidades u opciones no válidas." };
    }
    lines.push({
      productId,
      variantId,
      quantity,
      unitPriceOverride,
      modifierOptionIds: modifierOptionIds as number[],
      discount
    });
  }
  const discount = Number(record.discount ?? 0);
  const discountId = record.discountId === undefined || record.discountId === null ? null : Number(record.discountId);
  const customerName = typeof record.customerName === "string" ? record.customerName.trim() : "";
  const note = typeof record.note === "string" ? record.note.trim() : "";
  if (
    !Number.isFinite(discount) || discount < 0 ||
    (discountId !== null && (!Number.isSafeInteger(discountId) || discountId < 1)) ||
    customerName.length > 100 || note.length > 500
  ) {
    return { ok: false, error: "El descuento, cliente o nota del ticket no son válidos." };
  }
  return {
    ok: true,
    payload: { name, orderType, lines, discount, discountId, customerName, note }
  };
}

export function validateOpenTicketsEnabled(value: unknown):
  | { ok:true; value:boolean }
  | { ok:false; error:string } {
  if (typeof value !== "boolean") {
    return { ok:false, error:"El estado de Tickets abiertos no es válido." };
  }
  return { ok:true, value };
}
import { isQuantityAtPrecision } from "../src/measurement-units";

