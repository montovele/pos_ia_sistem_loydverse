import assert from "node:assert/strict";
import test from "node:test";
import { escapeCsvCell, serializeCsvRows } from "./export-utils";

test("CSV cells quote delimiters and protect spreadsheet formulas", () => {
  assert.equal(escapeCsvCell('A, "B"\nC'), '"A, ""B""\nC"');
  assert.equal(escapeCsvCell("  =HYPERLINK(\"https://example.test\")"), '"\'  =HYPERLINK(""https://example.test"")"');
  assert.equal(escapeCsvCell(-12.5), '"-12.5"');
  assert.equal(escapeCsvCell(null), '""');
});

test("CSV exports use UTF-8 BOM and consistent CRLF row endings", () => {
  assert.equal(
    serializeCsvRows([["Artículo", "Cantidad"], ["Café", 2], ["", null]]),
    '\uFEFF"Artículo","Cantidad"\r\n"Café","2"\r\n"",""'
  );
});
