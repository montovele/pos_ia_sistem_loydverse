export type StockAdjustmentReason = "receive_items" | "inventory_count" | "loss" | "damaged";

export function isStockAdjustmentReason(value: unknown): value is StockAdjustmentReason {
  return value === "receive_items" || value === "inventory_count" || value === "loss" || value === "damaged";
}

export function calculateStockAdjustmentDelta(
  reason: StockAdjustmentReason,
  currentStock: number,
  enteredQuantity: number
): number | null {
  if (!Number.isFinite(currentStock) || currentStock < 0 ||
    !Number.isFinite(enteredQuantity) || enteredQuantity < 0) return null;
  if (reason !== "inventory_count" && enteredQuantity === 0) return null;
  if (reason === "receive_items") return enteredQuantity;
  if (reason === "inventory_count") return enteredQuantity - currentStock;
  return -enteredQuantity;
}
