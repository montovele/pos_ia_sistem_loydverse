import assert from "node:assert/strict";
import test from "node:test";
import {
  convertToProductUnit,
  formatQuantity,
  isValidQuantity,
  quantityStep,
  roundQuantity
} from "./measurement-units";

test("quantity precision rounds measured quantities to five decimals", () => {
  assert.equal(roundQuantity(0.123456), 0.12346);
  assert.equal(isValidQuantity(0.12345, "kg", 0), true);
  assert.equal(isValidQuantity(0.123456, "kg", 0), false);
  assert.equal(isValidQuantity(0.5, "piece", 0), false);
});

test("compatible units convert to the product unit and packaging uses its configured factor", () => {
  assert.equal(convertToProductUnit(500, "g", "kg"), 0.5);
  assert.equal(convertToProductUnit(1, "l", "ml"), 1000);
  assert.equal(convertToProductUnit(2, "bag", "kg", "bag", 0.75), 1.5);
  assert.equal(convertToProductUnit(1, "g", "ml"), null);
});

test("quantity inputs use discrete steps only for countable units", () => {
  assert.equal(quantityStep("kg"), "0.00001");
  assert.equal(quantityStep("piece"), "1");
  assert.equal(formatQuantity(0.125), "0.125");
});
