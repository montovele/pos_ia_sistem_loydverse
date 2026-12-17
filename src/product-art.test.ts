import assert from "node:assert/strict";
import test from "node:test";
import { productArtworkForCategory } from "./product-art";

test("product artwork follows common POS categories in English and Spanish", () => {
  assert.equal(productArtworkForCategory("Coffee"), "coffee");
  assert.equal(productArtworkForCategory("Café"), "coffee");
  assert.equal(productArtworkForCategory("Cold Drinks"), "drinks");
  assert.equal(productArtworkForCategory("Bebidas frías"), "drinks");
  assert.equal(productArtworkForCategory("Food"), "food");
  assert.equal(productArtworkForCategory("Alimentos"), "food");
  assert.equal(productArtworkForCategory("Desserts"), "dessert");
  assert.equal(productArtworkForCategory("Postres"), "dessert");
});

test("unknown categories receive neutral artwork", () => {
  assert.equal(productArtworkForCategory("Temporada"), "default");
  assert.equal(productArtworkForCategory(null), "default");
  assert.equal(productArtworkForCategory(undefined), "default");
});
