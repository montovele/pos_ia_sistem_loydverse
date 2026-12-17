import assert from "node:assert/strict";
import test from "node:test";
import { validateOpenTicket, validateOpenTicketsEnabled } from "./open-ticket-utils";

test("open ticket validation stores only sale-relevant fields", () => {
  const result = validateOpenTicket({
    name: "  Mesa 4 ",
    orderType: "Dine-in",
    lines: [{ productId: 2, quantity: 1, modifierOptionIds: [4], discount: 0 }],
    discount: 0,
    customerName: "",
    note: "",
    ignored: "not persisted"
  });
  assert.deepEqual(result, {
    ok: true,
    payload: {
      name: "Mesa 4",
      orderType: "Dine-in",
      lines: [{ productId: 2, variantId: null, quantity: 1, unitPriceOverride: null, modifierOptionIds: [4], discount: 0 }],
      discount: 0,
      discountId: null,
      customerName: "",
      note: ""
    }
  });
});

test("open ticket validation rejects duplicate modifier ids and oversized tickets", () => {
  assert.equal(validateOpenTicket({
    name: "Mesa 4", orderType: "Dine-in",
    lines: [{ productId: 2, quantity: 1, modifierOptionIds: [4, 4] }]
  }).ok, false);
  assert.equal(validateOpenTicket({
    name: "Mesa 4", orderType: "Dine-in",
    lines: Array.from({ length: 101 }, () => ({ productId: 2, quantity: 1 }))
  }).ok, false);
});

test("open tickets feature setting accepts only a boolean state", () => {
  assert.deepEqual(validateOpenTicketsEnabled(true), { ok:true, value:true });
  assert.deepEqual(validateOpenTicketsEnabled(false), { ok:true, value:false });
  assert.equal(validateOpenTicketsEnabled("true").ok, false);
});

test("open tickets retain fractional quantities up to five decimal places", () => {
  const result = validateOpenTicket({
    name: "Pedido pesado", orderType: "Takeout",
    lines: [{ productId: 2, quantity: 0.125, modifierOptionIds: [] }]
  });

  test("open tickets retain validated variable-price overrides", () => {
    const result = validateOpenTicket({
      name: "Mesa precio manual", orderType: "Dine-in",
      lines: [{ productId: 2, quantity: 1, unitPriceOverride: 37.5, modifierOptionIds: [] }]
    });
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.payload.lines[0].unitPriceOverride, 37.5);
    assert.equal(validateOpenTicket({
      name: "Mesa precio inválido", orderType: "Dine-in",
      lines: [{ productId: 2, quantity: 1, unitPriceOverride: -1, modifierOptionIds: [] }]
    }).ok, false);
  });
  assert.equal(result.ok, true);
  assert.equal(validateOpenTicket({
    name: "Pedido pesado", orderType: "Takeout",
    lines: [{ productId: 2, quantity: 0.123456, modifierOptionIds: [] }]
  }).ok, false);
});
