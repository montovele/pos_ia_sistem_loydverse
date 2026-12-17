import assert from "node:assert/strict";
import test from "node:test";
import type { Product } from "./types";
import { filterPosProducts, resolvePosSearchResult } from "./pos-catalog-utils";

const coffee: Product = {
  id: 1,
  name: "Café americano",
  sku: "CAF-01",
  price: 45,
  category: "Coffee",
  color1: "#fff",
  color2: "#eee",
  stock: 10
};
const pastry: Product = {
  ...coffee,
  id: 2,
  name: "Croissant",
  sku: "PAN-02",
  category: "Food"
};

test("POS search filters by case-insensitive name or SKU and honors categories", () => {
  assert.deepEqual(filterPosProducts([coffee, pastry], "All", " caf-01 "), [coffee]);
  assert.deepEqual(filterPosProducts([coffee, pastry], "Food", "crois"), [pastry]);
  assert.deepEqual(filterPosProducts([coffee, pastry], "Coffee", "crois"), []);
});

test("scanner resolves an exact SKU even when its category is filtered out", () => {
  assert.deepEqual(resolvePosSearchResult([coffee, pastry], [], " pan-02 "), {
    status: "match",
    product: pastry
  });
});

test("Enter only adds a unique visible match and leaves ambiguous searches unselected", () => {
  assert.deepEqual(resolvePosSearchResult([coffee, pastry], [coffee], "americano"), {
    status: "match",
    product: coffee
  });
  assert.deepEqual(resolvePosSearchResult([coffee, pastry], [coffee, pastry], "a"), {
    status: "ambiguous"
  });
  assert.deepEqual(resolvePosSearchResult([coffee, pastry], [], "unknown"), {
    status: "none"
  });
});
