import { DatabaseSync } from "node:sqlite";
import type { CurrencyCode } from "./validation";

export function currencyConversionMultiplier(
  from: CurrencyCode,
  to: CurrencyCode,
  usdToMxn: number
) {
  if (!Number.isFinite(usdToMxn) || usdToMxn <= 0) {
    throw new Error("El tipo de cambio USD/MXN debe ser un número positivo.");
  }
  if (from === to) return 1;
  return from === "USD" ? usdToMxn : 1 / usdToMxn;
}

export function convertCatalogPrices(database: DatabaseSync, multiplier: number, updatedAt: string) {
  if (!Number.isFinite(multiplier) || multiplier <= 0) {
    throw new Error("El multiplicador de conversión debe ser un número positivo.");
  }
  const products = database.prepare("UPDATE products SET price=ROUND(price*?,2)").run(multiplier).changes;
  const variants = database.prepare("UPDATE product_variants SET price_adjustment=ROUND(price_adjustment*?,2)").run(multiplier).changes;
  const modifiers = database.prepare("UPDATE modifier_options SET price_adjustment=ROUND(price_adjustment*?,2)").run(multiplier).changes;
  const discounts = database.prepare(`
    UPDATE discounts
    SET value=ROUND(value*?,2),updated_at=?
    WHERE discount_type='amount' AND value IS NOT NULL
  `).run(multiplier, updatedAt).changes;
  return {
    products: Number(products),
    variants: Number(variants),
    modifiers: Number(modifiers),
    discounts: Number(discounts)
  };
}
