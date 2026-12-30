import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAiAnalysisSourceReferences,
  createAiAnalysisXlsx,
  extractAiAnalysisRows,
  formatAiAnalysisForExport,
  serializeAiAnalysisCsv,
  serializeAiAnalysisJson,
  type AiAnalysisExportRecord
} from "./ai-analysis-export";

const record: AiAnalysisExportRecord = {
  reportId: 42,
  section: "Asistente de IA",
  title: "Resumen de sucursales",
  question: "Compara ventas y existencias",
  model: "local-model",
  generatedAt: "2026-12-06T12:00:00.000Z",
  analysis: [
    "## Ventas",
    "| Sucursal | Ventas | Tickets |",
    "| --- | ---: | ---: |",
    "| Centro | $1,200 | 24 |",
    "| Norte | $900 | 18 |",
    "",
    "## Inventario",
    "- Productos con bajo stock: 3"
  ].join("\n"),
  context: { stores: ["SUC001"], date: "2026-12-06" },
  sources: [
    {
      id: 1,
      integration: "POS Operaciones",
      operation: "Resumen",
      storeId: "SUC001",
      params: { date: "2026-12-06" }
    },
    {
      id: 2,
      integration: "POS Operaciones",
      operation: "Inventario",
      storeId: "SUC001",
      params: { date: "2026-12-06" }
    }
  ]
};

test("CSV exports only normalized analysis data, without chat or redundant metadata", () => {
  const csv = serializeAiAnalysisCsv(record);
  const rows = csv.split("\r\n");
  assert.equal(rows.length, 6);
  assert.equal(rows[0], '\uFEFF"seccion","elemento","indicador","dato"');
  assert.match(csv, /"Ventas","Centro","Ventas","\$1,200"/);
  assert.match(csv, /"Inventario","","Productos con bajo stock","3"/);
  assert.doesNotMatch(csv, /Compara ventas|local-model|POS Operaciones|2026-12-06/);
});

test("XLSX input contains only a structured table and protects formula-like cells", () => {
  const content = formatAiAnalysisForExport({
    ...record,
    analysis: "| Indicador | Dato |\n| --- | --- |\n| Riesgo | =HYPERLINK(\"https://example.test\") |"
  }, "xlsx");
  assert.match(content, /^seccion\telemento\tindicador\tdato/);
  assert.match(content, /'\=HYPERLINK/);
  assert.doesNotMatch(content, /Compara ventas|local-model|POS Operaciones|fuente/);
});

test("structured forecast metrics are used if the AI text has no tabular data", () => {
  const rows = extractAiAnalysisRows({
    ...record,
    analysis: "Solo una respuesta conversacional sin estructura.",
    structuredData: [{
      section: "Pronóstico",
      item: "Centro",
      indicator: "Ventas 7 días",
      value: 1250
    }]
  });
  assert.deepEqual(rows, [{
    section: "Pronóstico",
    item: "Centro",
    indicator: "Ventas 7 días",
    value: 1250
  }]);
});

test("Back Office CSV and XLSX prefer clean POS metrics over AI prose", () => {
  const backOfficeRecord = {
    ...record,
    section: "IA Back Office",
    analysis: "Resumen ejecutivo: las ventas muestran un comportamiento favorable con varias recomendaciones.",
    structuredData: [{
      storeId: "SUC001",
      date: "2026-12-06",
      currency: "MXN",
      section: "Ventas",
      item: "Total",
      indicator: "Ventas netas",
      value: 7200
    }]
  };
  const csv = serializeAiAnalysisCsv(backOfficeRecord);
  const xlsx = formatAiAnalysisForExport(backOfficeRecord, "xlsx");
  assert.match(csv, /"sucursal","fecha","moneda","seccion","elemento","indicador","dato"/);
  assert.match(csv, /"SUC001","2026-12-06","MXN","Ventas","Total","Ventas netas",7200/);
  assert.match(xlsx, /^sucursal\tfecha\tmoneda\tseccion\telemento\tindicador\tdato/);
  assert.match(xlsx, /SUC001\t2026-12-06\tMXN\tVentas\tTotal\tVentas netas\t7200/);
  assert.doesNotMatch(csv, /comportamiento favorable|recomendaciones|Compara ventas|POS Operaciones/);
  assert.doesNotMatch(xlsx, /comportamiento favorable|recomendaciones|Compara ventas|POS Operaciones/);
});

test("XLSX is a real workbook with typed numeric cells and no narrative rows", async () => {
  const { strFromU8, unzipSync } = await import("fflate");
  const workbook = createAiAnalysisXlsx({
    ...record,
    section: "IA Back Office",
    analysis: "Una explicación extensa que no debe entrar en la hoja.",
    structuredData: [{
      storeId: "SUC001",
      date: "2026-12-06",
      currency: "MXN",
      section: "Ventas",
      item: "Total",
      indicator: "Ventas netas",
      value: 7200
    }]
  });
  const files = unzipSync(workbook);
  const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]);
  const styles = strFromU8(files["xl/styles.xml"]);
  assert.match(strFromU8(files["xl/workbook.xml"]), /sheet name="Datos"/);
  assert.match(sheet, /<row r="1" ht="26" customHeight="1"><c r="A1" s="1" t="inlineStr">.*sucursal.*<\/c>/);
  assert.match(sheet, /<c r="G2"><v>7200<\/v><\/c>/);
  assert.match(sheet, /<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"\/>/);
  assert.match(sheet, /<autoFilter ref="A1:G2"\/>/);
  assert.match(styles, /<cellXfs count="2">.*<xf numFmtId="0" fontId="1" fillId="2"/);
  assert.equal((sheet.match(/<row r="/g) || []).length, 2);
  assert.doesNotMatch(sheet, /explicación extensa|HYPERLINK|<f>/);
});

test("CSV and XLSX refuse to export conversational text as data", () => {
  const unstructured = { ...record, analysis: "Hola, aquí tienes mi análisis." };
  assert.throws(() => serializeAiAnalysisCsv(unstructured), /No hay datos estructurados exportables/);
  assert.throws(() => formatAiAnalysisForExport(unstructured, "xlsx"), /No hay datos estructurados exportables/);
});

test("JSON export includes section, context, source parameters, and analysis", () => {
  const json = JSON.parse(serializeAiAnalysisJson(record));
  assert.equal(json.section, "Asistente de IA");
  assert.deepEqual(json.context, record.context);
  assert.deepEqual(json.sources[0].parameters, { date: "2026-12-06" });
  assert.equal(json.analysis, record.analysis);
});

test("document exports include the question, context, and source details", () => {
  for (const format of ["pdf", "docx", "pptx"] as const) {
    const content = formatAiAnalysisForExport(record, format);
    assert.match(content, /Compara ventas y existencias/);
    assert.match(content, /SUC001/);
    assert.match(content, /2026-12-06/);
  }
  assert.match(formatAiAnalysisForExport(record, "pptx"), /PORTADA/);
});

test("source references send section, branch, and filters to the export service", () => {
  assert.deepEqual(buildAiAnalysisSourceReferences(record)[0], {
    title: "POS Operaciones · Resumen",
    path: "POS · Asistente de IA · fuente [1] · Sucursal SUC001 · Filtros: date=2026-12-06"
  });
});
