import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_TAX_RATE, taxAmountForPrice, validateTaxDefinitionInput, validateTaxRate } from "./tax-settings-utils";

test("tax settings retain the existing default and accept rates from zero to fifty percent", () => {
  assert.equal(DEFAULT_TAX_RATE, 0.08);
  assert.deepEqual(validateTaxRate(0), { ok: true, value: 0 });
  assert.deepEqual(validateTaxRate(0.5), { ok: true, value: 0.5 });
  assert.equal(validateTaxRate(0.081).ok, true);
  assert.equal(validateTaxRate(-0.01).ok, false);
  assert.equal(validateTaxRate(0.5001).ok, false);
  assert.equal(validateTaxRate("0.08").ok, false);
});

test("tax definitions match Loyverse name, type, stores and order-type fields", () => {
  assert.deepEqual(validateTaxDefinitionInput({
    name: "IVA",
    rate: 0.16,
    type: "added",
    applyByOrderType: true,
    orderTypes: ["Dine-in", "Takeout"],
    allStores: false,
    storeIds: [1, 2]
  }), {
    ok:true,
    value:{
      name:"IVA",
      rate:0.16,
      type:"added",
      applyByOrderType:true,
      orderTypes:["Dine-in","Takeout"],
      allStores:false,
      storeIds:[1,2]
    }
  });
  assert.equal(validateTaxDefinitionInput({ name:"", rate:0.16, type:"added", applyByOrderType:false, allStores:true, storeIds:[] }).ok, false);
  assert.equal(validateTaxDefinitionInput({ name:"IVA", rate:0.16, type:"included", applyByOrderType:false, allStores:false, storeIds:[] }).ok, false);
  assert.equal(validateTaxDefinitionInput({ name:"IVA", rate:0.16, type:"added", applyByOrderType:true, orderTypes:[], allStores:true, storeIds:[] }).ok, false);
});

test("tax calculation separates taxes added to and included in a price", () => {
  assert.equal(taxAmountForPrice(116, 0.16, "included"), 16);
  assert.equal(taxAmountForPrice(100, 0.16, "added"), 16);
  assert.equal(taxAmountForPrice(100, 0.16, "other" as "added"), 16);
});
