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

export function convertCatalogPrices(database: DatabaseSync, multiplier: number, updatedAt: string, accountId?: number | null) {
  if (!Number.isFinite(multiplier) || multiplier <= 0) {
    throw new Error("El multiplicador de conversión debe ser un número positivo.");
  }
  const products = accountId === undefined
    ? database.prepare("UPDATE products SET price=ROUND(price*?,2)").run(multiplier).changes
    : accountId === null
      ? database.prepare("UPDATE products SET price=ROUND(price*?,2) WHERE account_id IS NULL").run(multiplier).changes
      : database.prepare("UPDATE products SET price=ROUND(price*?,2) WHERE account_id=?").run(multiplier, accountId).changes;
  const variants = accountId === undefined
    ? database.prepare("UPDATE product_variants SET price_adjustment=ROUND(price_adjustment*?,2)").run(multiplier).changes
    : accountId === null ? database.prepare(`
      UPDATE product_variants SET price_adjustment=ROUND(price_adjustment*?,2)
      WHERE product_id IN (SELECT id FROM products WHERE account_id IS NULL)
    `).run(multiplier).changes : database.prepare(`
      UPDATE product_variants SET price_adjustment=ROUND(price_adjustment*?,2)
      WHERE product_id IN (SELECT id FROM products WHERE account_id=?)
    `).run(multiplier, accountId).changes;
  const modifiers = accountId === undefined
    ? database.prepare("UPDATE modifier_options SET price_adjustment=ROUND(price_adjustment*?,2)").run(multiplier).changes
    : accountId === null ? database.prepare(`
      UPDATE modifier_options SET price_adjustment=ROUND(price_adjustment*?,2)
      WHERE group_id IN (SELECT id FROM modifier_groups WHERE account_id IS NULL)
    `).run(multiplier).changes : database.prepare(`
      UPDATE modifier_options SET price_adjustment=ROUND(price_adjustment*?,2)
      WHERE group_id IN (SELECT id FROM modifier_groups WHERE account_id=?)
    `).run(multiplier, accountId).changes;
  const discounts = accountId === undefined ? database.prepare(`
    UPDATE discounts
    SET value=ROUND(value*?,2),updated_at=?
    WHERE discount_type='amount' AND value IS NOT NULL
  `).run(multiplier, updatedAt).changes : accountId === null ? database.prepare(`
    UPDATE discounts
    SET value=ROUND(value*?,2),updated_at=?
    WHERE discount_type='amount' AND value IS NOT NULL AND account_id IS NULL
  `).run(multiplier, updatedAt).changes : database.prepare(`
    UPDATE discounts
    SET value=ROUND(value*?,2),updated_at=?
    WHERE discount_type='amount' AND value IS NOT NULL AND account_id=?
  `).run(multiplier, updatedAt, accountId).changes;
  return {
    products: Number(products),
    variants: Number(variants),
    modifiers: Number(modifiers),
    discounts: Number(discounts)
  };
}
