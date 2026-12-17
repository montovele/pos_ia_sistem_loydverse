import assert from "node:assert/strict";
import test from "node:test";
import type { OfflineSaleSnapshot } from "../src/types";
import { offlineSaleConflict } from "./offline-sale-utils";

const snapshot: OfflineSaleSnapshot = {
  version: 1,
  userId: 7,
  storeId: 3,
  receiptNumber: "OFF-123-ABC",
  currency: "MXN",
  expectedLines: [{
    productId: 11,
    productName: "Coffee",
    variantId: null,
    variantName: null,
    modifierOptions: [],
    quantity: 2,
    unitPrice: 25,
    stock: 8
  }],
  subtotal: 50,
  discount: 0,
  tax: 4,
  total: 54,
  stockReviewed: false
};

const actual = {
  lines: [{
    productId: 11,
    productName: "Coffee",
    variantId: null,
    variantName: null,
    modifierOptions: [],
    quantity: 2,
    unitPrice: 25,
    stock: 8
  }],
  subtotal: 50,
  discount: 0,
  tax: 4,
  total: 54,
  currency: "MXN" as const
};

test("accepts an unchanged offline sale snapshot", () => {
  assert.equal(offlineSaleConflict(snapshot, actual), null);
});

test("holds an offline sale when its price or inventory changed", () => {
  assert.match(offlineSaleConflict(snapshot, {
    ...actual,
    lines: [{ ...actual.lines[0], unitPrice: 30 }]
  }) || "", /precio/);
  assert.match(offlineSaleConflict(snapshot, {
    ...actual,
    lines: [{ ...actual.lines[0], stock: 9 }]
  }) || "", /existencias cambiaron/);
  assert.match(offlineSaleConflict(snapshot, {
    ...actual,
    lines: [{ ...actual.lines[0], stock: 1 }]
  }) || "", /no alcanzan/);
});

test("holds an offline sale when printed product or modifier labels changed", () => {
  assert.match(offlineSaleConflict(snapshot, {
    ...actual,
    lines: [{ ...actual.lines[0], productName: "Coffee renamed" }]
  }) || "", /catálogo/);
  const withModifier = {
    ...snapshot,
    expectedLines: [{
      ...snapshot.expectedLines[0],
      modifierOptions: [{ optionId: 2, name: "Oat milk" }]
    }]
  };
  assert.match(offlineSaleConflict(withModifier, {
    ...actual,
    lines: [{
      ...actual.lines[0],
      modifierOptions: [{ optionId: 2, name: "Almond milk" }]
    }]
  }) || "", /configuración de opciones/);
});

test("checks combined quantities when a product appears on multiple lines", () => {
  const duplicateLines = {
    ...snapshot,
    expectedLines: [
      { ...snapshot.expectedLines[0], quantity: 1, stock: 1 },
      { ...snapshot.expectedLines[0], quantity: 1, stock: 1 }
    ]
  };
  assert.match(offlineSaleConflict(duplicateLines, {
    ...actual,
    lines: [
      { ...actual.lines[0], quantity: 1, stock: 1 },
      { ...actual.lines[0], quantity: 1, stock: 1 }
    ],
    subtotal: 50,
    tax: 4,
    total: 54
  }) || "", /todos los artículos/);
});

test("allows a cashier's explicit inventory review but never reprices the sale", () => {
  assert.equal(offlineSaleConflict({ ...snapshot, stockReviewed: true }, {
    ...actual,
    lines: [{ ...actual.lines[0], stock: 12 }]
  }), null);
  assert.match(offlineSaleConflict({ ...snapshot, stockReviewed: true }, {
    ...actual,
    lines: [{ ...actual.lines[0], unitPrice: 30, stock: 12 }]
  }) || "", /precio/);
});

test("holds an offline sale when its final tax or total changed", () => {
  assert.match(offlineSaleConflict(snapshot, { ...actual, tax: 5 }) || "", /impuesto|total/);
});

test("does not enforce stock for untracked items in offline sales", () => {
  const untrackedSnapshot = {
    ...snapshot,
    expectedLines: [{ ...snapshot.expectedLines[0], stock: 0, trackStock: false }]
  };
  assert.equal(offlineSaleConflict(untrackedSnapshot, {
    ...actual,
    lines: [{ ...actual.lines[0], stock: 0, trackStock: false }]
  }), null);
});
