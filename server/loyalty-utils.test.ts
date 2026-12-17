import assert from "node:assert/strict";
import test from "node:test";
import { loyaltyDiscountForPoints, maximumLoyaltyRedeemPoints, parseLoyaltyConfigInput } from "./loyalty-utils";

test("loyalty redemption is limited by both the customer balance and eligible subtotal", () => {
  assert.equal(maximumLoyaltyRedeemPoints(500, 1.99, 100, 1), 199);
  assert.equal(maximumLoyaltyRedeemPoints(80, 10, 100, 1), 80);
  assert.equal(maximumLoyaltyRedeemPoints(500, 0, 100, 1), 0);
  assert.equal(loyaltyDiscountForPoints(199, 1.99, 100, 1), 1.99);
  assert.equal(loyaltyDiscountForPoints(500, 1.99, 100, 1), 1.99);
});

test("loyalty configuration requires a boolean enabled flag and valid numeric values", () => {
  const config = { enabled: true, earnAmount: 10, earnPoints: 1, redeemPoints: 100, redeemAmount: 1 };
  assert.deepEqual(parseLoyaltyConfigInput(config), config);
  assert.equal(parseLoyaltyConfigInput({ ...config, enabled: "true" }), null);
  assert.equal(parseLoyaltyConfigInput({ ...config, enabled: undefined }), null);
  assert.equal(parseLoyaltyConfigInput({ ...config, earnPoints: 0 }), null);
  assert.equal(parseLoyaltyConfigInput({ ...config, redeemAmount: "1" }), null);
});
