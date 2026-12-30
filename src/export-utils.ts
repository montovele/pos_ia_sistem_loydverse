export type CsvValue = string | number | boolean | null | undefined;

export function escapeCsvCell(value: CsvValue) {
  let text = value === null || value === undefined ? "" : String(value);
  if (typeof value === "string" && /^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function serializeCsvRows(rows: readonly (readonly CsvValue[])[]) {
  return `\uFEFF${rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n")}`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsvRows(rows: readonly (readonly CsvValue[])[], filename: string) {
  downloadBlob(
    new Blob([serializeCsvRows(rows)], { type: "text/csv;charset=utf-8" }),
    filename
  );
}
