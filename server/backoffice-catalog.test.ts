import assert from "node:assert/strict";
import test from "node:test";
import { backOfficeSections, findBackOfficePage } from "../src/backoffice-catalog";

test("Back Office catalog contains every confirmed section and option", () => {
  assert.deepEqual(
    backOfficeSections.map((section) => [section.label, section.pages.length]),
    [
      ["Informes", 10],
      ["Artículos", 4],
      ["Administración de inventario", 9],
      ["Empleados", 4],
      ["Clientes", 1],
      ["Integraciones", 3],
      ["Configuración", 12],
      ["Logs", 1]
    ]
  );
  assert.equal(backOfficeSections.reduce((total, section) => total + section.pages.length, 0), 44);
  assert.deepEqual(findBackOfficePage("loyverse-sync")?.page.label, "Loyverse");
  assert.deepEqual(findBackOfficePage("mcp-approvals")?.page.label, "Aprobaciones MCP");
  assert.deepEqual(findBackOfficePage("mcp-metrics")?.page.label, "Métricas MCP");
  assert.deepEqual(findBackOfficePage("app-logs")?.page.label, "Errores de la app");
  assert.deepEqual(findBackOfficePage("printers")?.page.label, "Impresoras");
  assert.deepEqual(findBackOfficePage("production-engine")?.page.label, "Motor IA de producción");
  assert.deepEqual(findBackOfficePage("demo-products")?.page.label, "Productos de prueba");
});

test("every Back Office option has a unique navigable ID and resolves to its section", () => {
  const pages = backOfficeSections.flatMap((section) =>
    section.pages.map((page) => ({ section, page }))
  );
  const ids = pages.map(({ page }) => page.id);

  assert.equal(new Set(ids).size, ids.length);
  for (const { section, page } of pages) {
    assert.deepEqual(findBackOfficePage(page.id), { section, page });
  }
  assert.equal(findBackOfficePage("not-a-back-office-page"), undefined);
});
