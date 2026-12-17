import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateDiscountAmount,
  validateDiscountIds,
  validateDiscountInput,
  validateEmployeeInput
} from "./validation";

test("discount definitions validate optional values, stores, and restrictions", () => {
  assert.deepEqual(validateDiscountInput({
    name: "  Promoción  ",
    discountType: "percentage",
    value: 15,
    restricted: true,
    storeIds: [1, 2, 1]
  }), {
    ok: true,
    value: {
      name: "Promoción",
      discountType: "percentage",
      value: 15,
      restricted: true,
      storeIds: [1, 2]
    }
  });
  assert.deepEqual(validateDiscountInput({
    name: "Abierto", discountType: "amount", value: null, restricted: false, storeIds: []
  }), {
    ok: true,
    value: { name: "Abierto", discountType: "amount", value: null, restricted: false, storeIds: [] }
  });
  assert.equal(validateDiscountInput({
    name: "Invalido", discountType: "percentage", value: 101, restricted: false, storeIds: []
  }).ok, false);
  assert.equal(validateDiscountInput({
    name: "Invalido", discountType: "amount", value: 10, restricted: false, storeIds: [0]
  }).ok, false);
});

test("discount amounts calculate from eligible subtotal and cannot exceed it", () => {
  assert.deepEqual(calculateDiscountAmount("percentage", 25, 0, 80), { ok: true, value: 20 });
  assert.deepEqual(calculateDiscountAmount("amount", 100, 0, 80), { ok: true, value: 80 });
  assert.deepEqual(calculateDiscountAmount("amount", null, 12.345, 80), { ok: true, value: 12.35 });
  assert.equal(calculateDiscountAmount("amount", null, -1, 80).ok, false);
});

test("bulk discount retirement requires unique positive IDs and caps the batch size", () => {
  assert.deepEqual(validateDiscountIds([3, 5]), { ok: true, value: [3, 5] });
  assert.equal(validateDiscountIds([]).ok, false);
  assert.equal(validateDiscountIds([3, 3]).ok, false);
  assert.equal(validateDiscountIds([0]).ok, false);
  assert.equal(validateDiscountIds(Array.from({ length: 101 }, (_, index) => index + 1)).ok, false);
});

test("employee PINs must contain four to six digits and are optional", () => {
  const employee = { name: "Ana", username: "ana", role: "cashier", password: "A-strong-password-123" };
  assert.equal(validateEmployeeInput({ ...employee, pin: "4821" }, true).ok, true);
  assert.equal(validateEmployeeInput({ ...employee, pin: "123" }, true).ok, false);
  assert.equal(validateEmployeeInput(employee, true).ok, true);
});