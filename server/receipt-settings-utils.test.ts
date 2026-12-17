import assert from "node:assert/strict";
import test from "node:test";
import { validateReceiptSettingsInput } from "./receipt-settings-utils";

test("receipt settings require valid store, language and boolean visibility flags", () => {
  const input = {
    storeId: 2,
    header: "PANDEMANA",
    footer: "Gracias",
    showCustomer: true,
    showNotes: false,
    showQr: true,
    language: "es"
  };
  assert.deepEqual(validateReceiptSettingsInput(input), { ok:true, value:input });
  assert.equal(validateReceiptSettingsInput({ ...input, storeId:0 }).ok, false);
  assert.equal(validateReceiptSettingsInput({ ...input, showQr:"true" }).ok, false);
  assert.equal(validateReceiptSettingsInput({ ...input, language:"fr" }).ok, false);
  assert.equal(validateReceiptSettingsInput({ ...input, footer:"x".repeat(501) }).ok, false);
});
