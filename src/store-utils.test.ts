import assert from "node:assert/strict";
import test from "node:test";
import { defaultLoginStoreId } from "./store-utils";

test("login defaults to the matrix branch regardless of its position", () => {
  assert.equal(defaultLoginStoreId([
    { id: 2, name: "Sucursal Norte" },
    { id: 7, name: "Sucursal Matriz" }
  ]), 7);
});

test("login falls back to the first branch when no matrix is named", () => {
  assert.equal(defaultLoginStoreId([
    { id: 3, name: "Sucursal Centro" },
    { id: 9, name: "Sucursal Norte" }
  ]), 3);
});

test("login has no default when there are no active branches", () => {
  assert.equal(defaultLoginStoreId([]), null);
});
