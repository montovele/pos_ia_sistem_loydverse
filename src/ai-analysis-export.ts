import { strToU8, zipSync } from "fflate";

export type AiAnalysisExportFormat = "csv" | "json" | "docx" | "xlsx" | "pptx" | "pdf";

export interface AiAnalysisExportSource {
  id: string | number;
  integration: string;
  operation: string;
  storeId?: string;
  params?: Record<string, string>;
}

export interface AiAnalysisDataRow {
  storeId?: string;
  date?: string;
  currency?: string;
  section: string;
  item: string;
  indicator: string;
  value: string | number;
}

export interface AiAnalysisExportRecord {
  reportId: number;
  section: string;
  title: string;
  question: string;
  model: string;
  generatedAt: string;
  analysis: string;
  sources: AiAnalysisExportSource[];
  context?: Record<string, unknown>;
  structuredData?: AiAnalysisDataRow[];
}

function csvCell(value: string | number) {
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  const text = String(value);
  const safeText = typeof value === "string" && /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function spreadsheetCell(value: string | number) {
  const text = String(value).replace(/[\t\r\n]+/g, " ");
  return typeof value === "string" && /^[=+\-@]/.test(text) ? `'${text}` : text;
}

function cleanMarkdown(value: string) {
  return value
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/__|~~/g, "")
    .trim();
}

function markdownTableCells(line: string) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "")
    .replace(/\\\|/g, "\u0000")
    .split("|")
    .map((cell) => cleanMarkdown(cell.replace(/\u0000/g, "|")));
}

function isMarkdownTableSeparator(line: string) {
  const cells = markdownTableCells(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function parseLabeledValue(value: string) {
  const separator = value.indexOf(":");
  if (separator <= 0) return null;
  const indicator = cleanMarkdown(value.slice(0, separator)).replace(/^[*_]+|[*_]+$/g, "");
  const data = cleanMarkdown(value.slice(separator + 1));
  if (!indicator || !data || indicator.length > 100) return null;
  return { indicator, value: data };
}

export function extractAiAnalysisRows(record: AiAnalysisExportRecord): AiAnalysisDataRow[] {
  if (record.section === "IA Back Office") return record.structuredData || [];

  const rows: AiAnalysisDataRow[] = [];
  const seen = new Set<string>();
  const addRow = (row: AiAnalysisDataRow) => {
    if (!String(row.value).trim()) return;
    const key = JSON.stringify(row);
    if (!seen.has(key)) {
      seen.add(key);
      rows.push(row);
    }
  };
  const lines = record.analysis.replace(/\r\n?/g, "\n").split("\n");
  let section = "General";
  let inCodeBlock = false;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (line.startsWith("```")) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (!line || inCodeBlock || line.startsWith(">")) continue;

    const heading = line.match(/^#{1,6}\s+(.+)$/);
    if (heading) {
      section = cleanMarkdown(heading[1]);
      continue;
    }

    const nextLine = lines[index + 1]?.trim() || "";
    if (line.includes("|") && isMarkdownTableSeparator(nextLine)) {
      const headers = markdownTableCells(line);
      index += 2;
      while (index < lines.length && lines[index].trim().includes("|")) {
        const values = markdownTableCells(lines[index]);
        const item = headers.length > 1 ? values[0] || "" : "";
        if (headers.length === 1 && values[0]) {
          addRow({ section, item, indicator: headers[0], value: values[0] });
        } else {
          for (let column = 1; column < Math.min(headers.length, values.length); column += 1) {
            if (headers[column] && values[column]) {
              addRow({ section, item, indicator: headers[column], value: values[column] });
            }
          }
        }
        index += 1;
      }
      index -= 1;
      continue;
    }

    const bullet = line.match(/^(?:[-*+]|\d+[.)])\s+(.+)$/);
    const text = cleanMarkdown(bullet ? bullet[1] : line);
    const labeledValue = parseLabeledValue(text);
    if (labeledValue) {
      addRow({ section, item: "", ...labeledValue });
    } else if (bullet && text) {
      addRow({ section, item: "", indicator: "Hallazgo", value: text });
    }
  }

  return rows.length ? rows : (record.structuredData || []);
}

function structuredTable(rows: AiAnalysisDataRow[]) {
  const hasStore = rows.some((row) => row.storeId);
  const hasDate = rows.some((row) => row.date);
  const hasCurrency = rows.some((row) => row.currency);
  const columns = [
    ...(hasStore ? ["sucursal"] : []),
    ...(hasDate ? ["fecha"] : []),
    ...(hasCurrency ? ["moneda"] : []),
    "seccion", "elemento", "indicador", "dato"
  ];
  return [
    columns,
    ...rows.map((row) => [
      ...(hasStore ? [row.storeId || ""] : []),
      ...(hasDate ? [row.date || ""] : []),
      ...(hasCurrency ? [row.currency || ""] : []),
      row.section,
      row.item,
      row.indicator,
      row.value
    ])
  ];
}

function escapeXml(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function spreadsheetColumnName(index: number) {
  let column = "";
  for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) {
    column = String.fromCharCode(65 + (value - 1) % 26) + column;
  }
  return column;
}

export function createAiAnalysisXlsx(record: AiAnalysisExportRecord) {
  const rows = extractAiAnalysisRows(record);
  if (!rows.length) {
    throw new Error("No hay datos estructurados exportables. Genera un análisis con tablas, indicadores o viñetas con datos.");
  }
  const table = structuredTable(rows);
  const columnCount = table[0].length;
  const lastColumn = spreadsheetColumnName(columnCount - 1);
  const columnDefinitions = table[0].map((_, columnIndex) => {
    const width = Math.min(42, Math.max(12, ...table.map((row) => String(row[columnIndex] ?? "").length + 2)));
    return `<col min="${columnIndex + 1}" max="${columnIndex + 1}" width="${width}" customWidth="1"/>`;
  }).join("");
  const sheetRows = table.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      const reference = `${spreadsheetColumnName(columnIndex)}${rowIndex + 1}`;
      const style = rowIndex === 0 ? ' s="1"' : "";
      if (typeof value === "number" && Number.isFinite(value)) {
        return `<c r="${reference}"${style}><v>${value}</v></c>`;
      }
      return `<c r="${reference}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(value))}</t></is></c>`;
    }).join("");
    return `<row r="${rowIndex + 1}"${rowIndex === 0 ? ' ht="26" customHeight="1"' : ""}>${cells}</row>`;
  }).join("");
  const files = {
    "[Content_Types].xml": strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '</Types>'
    ),
    "_rels/.rels": strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>'
    ),
    "xl/workbook.xml": strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="Datos" sheetId="1" r:id="rId1"/></sheets></workbook>'
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>'
    ),
    "xl/worksheets/sheet1.xml": strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      `<cols>${columnDefinitions}</cols><sheetData>${sheetRows}</sheetData>` +
      `<autoFilter ref="A1:${lastColumn}${table.length}"/></worksheet>`
    ),
    "xl/styles.xml": strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF3F6B43"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD7E1D5"/></left><right style="thin"><color rgb="FFD7E1D5"/></right><top style="thin"><color rgb="FFD7E1D5"/></top><bottom style="thin"><color rgb="FFD7E1D5"/></bottom><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>'
    )
  };
  return zipSync(files);
}

function formatExportContext(context: Record<string, unknown> | undefined) {
  if (!context || Object.keys(context).length === 0) return "Sin contexto adicional.";
  return Object.entries(context)
    .map(([key, value]) => `- ${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`)
    .join("\n");
}

export function serializeAiAnalysisJson(record: AiAnalysisExportRecord) {
  return JSON.stringify({
    schema_version: 2,
    report_id: record.reportId,
    section: record.section,
    title: record.title,
    question: record.question,
    model: record.model,
    generated_at: record.generatedAt,
    context: record.context || {},
    sources: record.sources.map((source) => ({
      id: source.id,
      integration: source.integration,
      operation: source.operation,
      store_id: source.storeId || null,
      parameters: source.params || {}
    })),
    analysis: record.analysis
  }, null, 2);
}

export function serializeAiAnalysisCsv(record: AiAnalysisExportRecord) {
  const rows = extractAiAnalysisRows(record);
  if (!rows.length) {
    throw new Error("No hay datos estructurados exportables. Genera un análisis con tablas, indicadores o viñetas con datos.");
  }
  return `\uFEFF${structuredTable(rows)
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n")}`;
}

export function formatAiAnalysisForExport(record: AiAnalysisExportRecord, format: AiAnalysisExportFormat) {
  if (format === "xlsx") {
    const rows = extractAiAnalysisRows(record);
    if (!rows.length) {
      throw new Error("No hay datos estructurados exportables. Genera un análisis con tablas, indicadores o viñetas con datos.");
    }
    return structuredTable(rows)
      .map((row) => row.map(spreadsheetCell).join("\t"))
      .join("\n");
  }

  const metadata = [
    `Sección: ${record.section}`,
    `Reporte: ${record.reportId}`,
    `Generado: ${record.generatedAt}`,
    `Modelo: ${record.model}`
  ].join("\n");
  const context = formatExportContext(record.context);
  const sources = record.sources.length
    ? record.sources.map((source) => {
      const filters = Object.entries(source.params || {})
        .map(([key, value]) => `${key}=${value}`)
        .join(", ");
      return `- ${source.integration} · ${source.operation} (fuente ${source.id})${source.storeId ? ` · sucursal ${source.storeId}` : ""}${filters ? ` · filtros: ${filters}` : ""}`;
    }).join("\n")
    : "- No se registraron fuentes.";

  if (format === "pptx") {
    return [
      `PORTADA\n${record.title}\n${record.section} · Reporte ${record.reportId} · ${record.generatedAt}`,
      `PREGUNTA\n${record.question}`,
      `ANÁLISIS\n${record.analysis}`,
      `CONTEXTO Y FUENTES\n${context}\n${sources}`
    ].join("\n\n");
  }

  return [
    `# ${record.title}`,
    `## Datos del análisis\n${metadata}`,
    `## Pregunta\n${record.question}`,
    `## Resultado\n${record.analysis}`,
    `## Contexto\n${context}`,
    `## Fuentes consultadas\n${sources}`
  ].join("\n\n");
}

export function buildAiAnalysisSourceReferences(record: AiAnalysisExportRecord) {
  return record.sources.map((source) => {
    const filters = Object.entries(source.params || {})
      .map(([key, value]) => `${key}=${value}`)
      .join(", ");
    const details = [
      source.storeId ? `Sucursal ${source.storeId}` : "",
      filters ? `Filtros: ${filters}` : ""
    ].filter(Boolean).join(" · ");
    return {
      title: `${source.integration} · ${source.operation}`,
      path: `POS · ${record.section} · fuente [${source.id}]${details ? ` · ${details}` : ""}`
    };
  });
}
