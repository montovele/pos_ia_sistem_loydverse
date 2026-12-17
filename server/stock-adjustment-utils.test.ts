import test from "node:test";
import assert from "node:assert/strict";
import { calculateStockAdjustmentDelta, isStockAdjustmentReason } from "./stock-adjustment-utils";

test("stock adjustment reasons are restricted to the supported actions", () => {
  assert.equal(isStockAdjustmentReason("damaged"), true);
  assert.equal(isStockAdjustmentReason("manual"), false);
});

test("stock adjustment quantities map to the expected inventory delta", () => {
  assert.equal(calculateStockAdjustmentDelta("receive_items", 4, 3), 3);
  assert.equal(calculateStockAdjustmentDelta("inventory_count", 4, 7), 3);
  assert.equal(calculateStockAdjustmentDelta("inventory_count", 4, 0), -4);
  assert.equal(calculateStockAdjustmentDelta("loss", 4, 2), -2);
  assert.equal(calculateStockAdjustmentDelta("damaged", 4, 2), -2);
});

test("zero adjustments and negative entered quantities are rejected outside physical counts", () => {
  assert.equal(calculateStockAdjustmentDelta("receive_items", 4, 0), null);
  assert.equal(calculateStockAdjustmentDelta("loss", 4, 0), null);
  assert.equal(calculateStockAdjustmentDelta("damaged", 4, -2), null);
  assert.equal(calculateStockAdjustmentDelta("damaged", -1, 2), null);
  assert.equal(calculateStockAdjustmentDelta("inventory_count", 4, Number.NaN), null);
});
