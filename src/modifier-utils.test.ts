import assert from "node:assert/strict";
import test from "node:test";
import { parseManagedModifierGroups } from "./modifier-utils";

test("modifier manager data requires store assignments and valid options", () => {
  const groups = [{
    id: 8,
    name: "Leche",
    required: 0,
    minSelections: 0,
    maxSelections: 2,
    availableInAllStores: 0,
    storeIds: [1, 3],
    active: 1,
    options: [{ id: 12, name: "Avena", priceAdjustment: 5, active: 1 }]
  }];
  assert.deepEqual(parseManagedModifierGroups(groups), groups);
  assert.throws(
    () => parseManagedModifierGroups([{ ...groups[0], storeIds: undefined }]),
    /datos incompletos/
  );
  assert.throws(
    () => parseManagedModifierGroups([{ ...groups[0], options: [{ ...groups[0].options[0], active: 2 }] }]),
    /datos incompletos/
  );
});
