import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateInventoryCountAdjustment,
  calculateInventoryCountCostDifference,
  validateInventoryCountLines,
  validateInventoryCountStart
} from "./inventory-count-utils";

test("inventory count start supports full defaults and validates partial selections", () => {
  assert.deepEqual(validateInventoryCountStart(undefined), {
    ok: true,
    value: { countType: "complete", notes: "", productIds: [] }
  });
  assert.deepEqual(validateInventoryCountStart({
    countType: "partial",
    notes: "Recuento de pan",
    productIds: [4, 8]
  }), {
    ok: true,
    value: { countType: "partial", notes: "Recuento de pan", productIds: [4, 8] }
  });
  assert.equal(validateInventoryCountStart({ countType: "partial", productIds: [] }).ok, false);
  assert.equal(validateInventoryCountStart({ countType: "partial", productIds: [4, 4] }).ok, false);
  assert.equal(validateInventoryCountStart({ countType: "unknown", productIds: [] }).ok, false);
  assert.equal(validateInventoryCountStart({ countType: "complete", notes: "n".repeat(501) }).ok, false);
  assert.equal(validateInventoryCountStart({ countType: "complete", productIds: [4] }).ok, false);
});

test("inventory count accepts fractional quantities and rejects incomplete or duplicate lines", () => {
  assert.deepEqual(validateInventoryCountLines([
    { id: 1, countedQuantity: 0 },
    { id: 2, countedQuantity: 4.125 }
  ]), {
    ok: true,
    value: [{ id: 1, countedQuantity: 0 }, { id: 2, countedQuantity: 4.125 }]
  });
  assert.equal(validateInventoryCountLines([]).ok, false);
  assert.equal(validateInventoryCountLines([
    { id: 1, countedQuantity: 2 },
    { id: 1, countedQuantity: 3 }
  ]).ok, false);
  assert.equal(validateInventoryCountLines([{ id: 1, countedQuantity: -1 }]).ok, false);
  assert.equal(validateInventoryCountLines([{ id: 1, countedQuantity: 1.123456 }]).ok, false);
});

test("inventory count separates adjustment from variance against the starting snapshot", () => {
  assert.deepEqual(calculateInventoryCountAdjustment(10, 12, 8), {
    adjustment: -4,
    variance: -2
  });
  assert.deepEqual(calculateInventoryCountAdjustment(10, 10, 10), {
    adjustment: 0,
    variance: 0
  });
});

test("inventory count cost difference uses the snapshotted unit cost and currency", () => {
  assert.equal(calculateInventoryCountCostDifference(1.5, 6.145, "MXN"), 9.22);
  assert.equal(calculateInventoryCountCostDifference(-2, 4, "USD"), -8);
  assert.equal(calculateInventoryCountCostDifference(1, null, null), null);
});
