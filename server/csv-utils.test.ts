import assert from "node:assert/strict";
import test from "node:test";
import { escapeCsvCell, serializeCsvRows } from "./csv-utils";

test("CSV escaping quotes fields and neutralizes formula-like strings", () => {
  assert.equal(escapeCsvCell('A, "B"\nC'), '"A, ""B""\nC"');
  assert.equal(escapeCsvCell("\t=1+1"), '"\'\t=1+1"');
  assert.equal(escapeCsvCell(-8), '"-8"');
  assert.equal(escapeCsvCell(undefined), '""');
});

test("CSV serialization consistently emits UTF-8 BOM and CRLF rows", () => {
  assert.equal(
    serializeCsvRows([["Nombre", "Estado"], ["Café", "Activo"]]),
    '\uFEFF"Nombre","Estado"\r\n"Café","Activo"'
  );
});
