import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultPaymentMethodSettings,
  validateCustomPaymentMethodInput,
  validatePaymentMethodSettings
} from "./payment-method-utils";

test("payment methods default to existing options and allow any nonempty supported subset", () => {
  assert.deepEqual(defaultPaymentMethodSettings, { Cash: true, Card: true, Other: true });
  assert.deepEqual(validatePaymentMethodSettings({ Cash: true, Card: false, Other: true }), {
    ok: true,
    value: { Cash: true, Card: false, Other: true }
  });
  assert.equal(validatePaymentMethodSettings({ Cash: false, Card: false, Other: false }).ok, false);
  assert.equal(validatePaymentMethodSettings({ Cash: true, Card: 1, Other: true }).ok, false);
  assert.equal(validatePaymentMethodSettings(null).ok, false);
});

test("custom payment methods validate type and store availability", () => {
  assert.deepEqual(validateCustomPaymentMethodInput({
    name: "Transferencia",
    type: "other",
    active: true,
    allStores: false,
    storeIds: [2]
  }, [1, 2]), {
    ok: true,
    value: {
      name: "Transferencia",
      type: "other",
      active: true,
      allStores: false,
      storeIds: [2]
    }
  });
  assert.equal(validateCustomPaymentMethodInput({
    name: "Tarjeta",
    type: "card",
    active: true,
    allStores: true,
    storeIds: []
  }, [1]).ok, false);
  assert.equal(validateCustomPaymentMethodInput({
    name: "Cheque",
    type: "cheque",
    active: true,
    allStores: false,
    storeIds: []
  }, [1]).ok, false);
  assert.equal(validateCustomPaymentMethodInput({
    name: "Cheque",
    type: "cheque",
    active: true,
    allStores: false,
    storeIds: [3]
  }, [1]).ok, false);
});
