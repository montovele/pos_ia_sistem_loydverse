import type { OfflineSaleSnapshot } from "../src/types";

export interface OfflineSaleActuals {
  lines: Array<{
    productId: number;
    productName: string;
    variantId: number | null;
    variantName: string | null;
    modifierOptions: Array<{ optionId: number; name: string }>;
    quantity: number;
    unitPrice: number;
    stock: number;
    trackStock?: boolean;
  }>;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  currency: "MXN" | "USD";
}

function moneyMatches(expected: number, actual: number) {
  return Number.isFinite(expected) && Number.isFinite(actual) &&
    Math.abs(expected - actual) < 0.005;
}

export function offlineSaleConflict(
  snapshot: OfflineSaleSnapshot,
  actual: OfflineSaleActuals
): string | null {
  if (snapshot.stockReviewed !== true && snapshot.stockReviewed !== false) {
    return "La revisión de existencias no es válida.";
  }
  if (!Array.isArray(snapshot.expectedLines) || snapshot.expectedLines.length !== actual.lines.length) {
    return "La cantidad de artículos cambió. Revisa la venta antes de sincronizarla.";
  }
  for (let index = 0; index < actual.lines.length; index += 1) {
    const expected = snapshot.expectedLines[index];
    const line = actual.lines[index];
    if (
      !expected ||
      expected.productId !== line.productId ||
      expected.productName !== line.productName ||
      expected.variantId !== line.variantId ||
      expected.variantName !== line.variantName ||
      expected.quantity !== line.quantity
    ) {
      return "Los artículos de la venta ya no coinciden con el catálogo actual.";
    }
    if ((expected.trackStock ?? true) !== (line.trackStock ?? true)) {
      return "Cambió el seguimiento de existencias del artículo. Revisa la venta antes de reintentar.";
    }
    if (
      !Array.isArray(expected.modifierOptions) ||
      expected.modifierOptions.length !== line.modifierOptions.length ||
      expected.modifierOptions.some((modifier, modifierIndex) =>
        !modifier ||
        typeof modifier !== "object" ||
        modifier.optionId !== line.modifierOptions[modifierIndex]?.optionId ||
        modifier.name !== line.modifierOptions[modifierIndex]?.name
      )
    ) {
      return "Cambió la configuración de opciones de un artículo. Revisa la venta antes de reintentar.";
    }
    if (!moneyMatches(expected.unitPrice, line.unitPrice)) {
      return `Cambió el precio de ${line.productId}. Corrígelo y vuelve a intentar la sincronización.`;
    }
    const trackStock = line.trackStock ?? true;
    if (trackStock && line.stock < line.quantity) {
      return "Las existencias actuales no alcanzan para esta venta. Corrige el inventario antes de reintentar.";
    }
    if (trackStock && !snapshot.stockReviewed && expected.stock !== line.stock) {
      return "Las existencias cambiaron desde que se registró la venta. Revisa el inventario antes de reintentar.";
    }
  }
  const groupedQuantities = new Map<string, { quantity: number; stock: number }>();
  for (const line of actual.lines) {
    if (line.trackStock === false) continue;
    const key = `${line.productId}:${line.variantId ?? "product"}`;
    const previous = groupedQuantities.get(key);
    groupedQuantities.set(key, {
      quantity: (previous?.quantity || 0) + line.quantity,
      stock: line.stock
    });
  }
  for (const inventory of groupedQuantities.values()) {
    if (inventory.quantity > inventory.stock) {
      return "Las existencias actuales no alcanzan para todos los artículos de esta venta.";
    }
  }
  if (
    snapshot.currency !== actual.currency ||
    !moneyMatches(snapshot.subtotal, actual.subtotal) ||
    !moneyMatches(snapshot.discount, actual.discount) ||
    !moneyMatches(snapshot.tax, actual.tax) ||
    !moneyMatches(snapshot.total, actual.total)
  ) {
    return "Cambió el precio, descuento, impuesto o total. Revisa los datos de la venta antes de sincronizarla.";
  }
  return null;
}
