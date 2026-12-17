import assert from "node:assert/strict";
import test from "node:test";
import { validateRecipeDefinition } from "./recipe-utils";

test("recipe definitions require unique positive ingredients and exclude the output product", () => {
  assert.deepEqual(validateRecipeDefinition({
    productId: 1,
    ingredients: [{ productId: 2, quantity: 3 }, { productId: 3, quantity: 1 }]
  }), {
    ok: true,
    productId: 1,
    yieldQuantity: 1,
    ingredients: [{ productId: 2, quantity: 3 }, { productId: 3, quantity: 1 }]
  });
  assert.equal(validateRecipeDefinition({
    productId: 1, ingredients: [{ productId: 1, quantity: 1 }]
  }).ok, false);
  assert.equal(validateRecipeDefinition({
    productId: 1,
    ingredients: [{ productId: 2, quantity: 1 }, { productId: 2, quantity: 2 }]
  }).ok, false);
  assert.equal(validateRecipeDefinition({
    productId: 1,
    yieldQuantity: 0,
    ingredients: [{ productId: 2, quantity: 1 }]
  }).ok, false);
});

test("recipe definitions accept a positive fixed batch yield and its unit", () => {
  assert.deepEqual(validateRecipeDefinition({
    productId: 1,
    yieldQuantity: 1000,
    yieldUnitCode: "g",
    ingredients: [{ productId: 2, quantity: 250, unitCode: "g" }]
  }), {
    ok: true,
    productId: 1,
    yieldQuantity: 1000,
    yieldUnitCode: "g",
    ingredients: [{ productId: 2, quantity: 250, unitCode: "g" }]
  });
});
