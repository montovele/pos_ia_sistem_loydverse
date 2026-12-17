import assert from "node:assert/strict";
import test from "node:test";
import { convertCurrencyAmount, currencyMultiplier } from "./pos-currency-utils";

test("converts between MXN and USD using the quoted USD/MXN rate", () => {
  assert.equal(currencyMultiplier("USD", "MXN", 17.25), 17.25);
  assert.equal(currencyMultiplier("MXN", "USD", 17.25), 1 / 17.25);
  assert.equal(convertCurrencyAmount(10, "USD", "MXN", 17.25), 172.5);
  assert.equal(convertCurrencyAmount(172.5, "MXN", "USD", 17.25), 10);
});

test("rounds converted amounts to cents and rejects invalid amounts or rates", () => {
  assert.equal(convertCurrencyAmount(1, "USD", "MXN", 17.123), 17.12);
  assert.throws(() => convertCurrencyAmount(-1, "MXN", "USD", 17), /importe/i);
  assert.throws(() => currencyMultiplier("USD", "MXN", 0), /tipo de cambio/i);
});
