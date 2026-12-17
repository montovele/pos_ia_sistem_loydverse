import assert from "node:assert/strict";
import test from "node:test";
import { mergeSupplierInput, validateSupplierInput } from "./supplier-utils";

test("supplier details accept and normalize contact and structured address fields", () => {
  const result = validateSupplierInput({
    name: "  Molino Central  ",
    contact: "  Ana Pérez ",
    phone: " 555-1234 ",
    email: " compras@example.com ",
    website: " https://example.com ",
    addressLine1: " Calle 1 ",
    addressLine2: " Local 2 ",
    city: " Centro ",
    region: " Norte ",
    postalCode: " 12345 ",
    country: " México ",
    notes: " Entrega los lunes "
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.value, {
    name: "Molino Central",
    contact: "Ana Pérez",
    phone: "555-1234",
    email: "compras@example.com",
    website: "https://example.com",
    address: "Calle 1",
    addressLine1: "Calle 1",
    addressLine2: "Local 2",
    city: "Centro",
    region: "Norte",
    postalCode: "12345",
    country: "México",
    notes: "Entrega los lunes"
  });
});

test("supplier validation preserves legacy addresses and rejects invalid contacts", () => {
  const legacy = validateSupplierInput({ name: "Proveedor", address: "Domicilio anterior" });
  assert.equal(legacy.ok, true);
  if (legacy.ok) {
    assert.equal(legacy.value.address, "Domicilio anterior");
    assert.equal(legacy.value.addressLine1, "");
  }

  assert.equal(validateSupplierInput({ name: "Proveedor", email: "not-an-email" }).ok, false);
  assert.equal(validateSupplierInput({ name: "Proveedor", notes: "x".repeat(501) }).ok, false);
  assert.equal(validateSupplierInput({ name: " P " }).ok, false);
});

test("legacy supplier updates preserve extended fields and update the main address", () => {
  const existing = validateSupplierInput({
    name: "Proveedor",
    contact: "Ana",
    phone: "555",
    email: "ana@example.com",
    website: "https://example.com",
    addressLine1: "Calle anterior",
    addressLine2: "Local 2",
    city: "Centro",
    region: "Norte",
    postalCode: "12345",
    country: "México",
    notes: "Entrega por la mañana"
  });
  const update = validateSupplierInput({
    name: "Proveedor actualizado",
    phone: "777",
    address: "Calle nueva"
  });

  assert.equal(existing.ok, true);
  assert.equal(update.ok, true);
  if (!existing.ok || !update.ok) return;

  const result = mergeSupplierInput(
    { name: "Proveedor actualizado", phone: "777", address: "Calle nueva" },
    update.value,
    existing.value
  );
  assert.equal(result.contact, "Ana");
  assert.equal(result.phone, "777");
  assert.equal(result.city, "Centro");
  assert.equal(result.notes, "Entrega por la mañana");
  assert.equal(result.address, "Calle nueva");
  assert.equal(result.addressLine1, "Calle nueva");
});
