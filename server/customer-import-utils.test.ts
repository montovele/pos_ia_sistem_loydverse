import assert from "node:assert/strict";
import test from "node:test";
import { validateCustomerImportRows } from "./customer-import-utils";

test("customer import trims and validates names and optional contact details", () => {
  assert.deepEqual(validateCustomerImportRows([
    {
      name: "  Ana Pérez ", phone: " 555-0101 ", email: " ana@example.com ",
      customerCode: "  A-10 ", address: "  Calle 1 ", city: " Puebla "
    },
    { name: "Luis", phone: "", email: "" }
  ]), [
    {
      name: "Ana Pérez", phone: "555-0101", email: "ana@example.com",
      customerCode: "A-10", address: "Calle 1", city: "Puebla",
      state: "", postalCode: "", country: "", note: ""
    },
    {
      name: "Luis", phone: "", email: "", customerCode: "", address: "",
      city: "", state: "", postalCode: "", country: "", note: ""
    }
  ]);
});

test("customer import rejects invalid rows, invalid emails and duplicate contact details or codes", () => {
  assert.throws(() => validateCustomerImportRows([{ name: "A", phone: "", email: "" }]), /fila 2/);
  assert.throws(() => validateCustomerImportRows([{ name: "Ana", phone: "", email: "invalid" }]), /correo/);
  assert.throws(() => validateCustomerImportRows([
    { name: "Ana", phone: "555-0101", email: "" },
    { name: "Luis", phone: "555-0101", email: "" }
  ]), /repetido/);
  assert.throws(() => validateCustomerImportRows([
    { name: "Ana", customerCode: "C-1" },
    { name: "Luis", customerCode: "c-1" }
  ]), /repetido/);
  assert.throws(() => validateCustomerImportRows([
    { name: "Ana", note: "x".repeat(256) }
  ]), /nota/);
  assert.throws(() => validateCustomerImportRows([
    { name: "Ana", phone: 123 }
  ]), /teléfono debe ser texto/);
});

test("customer import enforces batch size limits", () => {
  assert.throws(() => validateCustomerImportRows([]), /1 y 1,000/);
  assert.throws(() => validateCustomerImportRows(Array.from({ length: 1001 }, () => ({
    name: "Cliente",
    phone: "",
    email: ""
  }))), /1 y 1,000/);
});
