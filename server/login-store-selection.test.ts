import assert from "node:assert/strict";
import test from "node:test";
import { shouldRequireLoginStoreSelection } from "./login-store-selection";

test("superadmins can sign in without selecting one of their accessible stores", () => {
  assert.equal(shouldRequireLoginStoreSelection(true, null, 3), false);
});

test("regular users still choose a store when they have multiple accessible stores", () => {
  assert.equal(shouldRequireLoginStoreSelection(false, null, 3), true);
});

test("an explicit store choice and a single accessible store do not require selection", () => {
  assert.equal(shouldRequireLoginStoreSelection(false, 12, 3), false);
  assert.equal(shouldRequireLoginStoreSelection(false, null, 1), false);
});
