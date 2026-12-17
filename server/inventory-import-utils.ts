export type InventoryImportField = "name" | "stock" | "sku" | "price" | "category";
export type InventoryImportMapping = Record<InventoryImportField, string>;
export type InventoryCsvRecord = { recordNumber: number; values: string[] };
export type InventoryCsvTable = { delimiter: string; headers: string[]; records: InventoryCsvRecord[] };
export type InventoryImportProduct = {
  id: number; name: string; sku: string; active: number; unitCode?: string
};
export type InventoryImportCategory = { id: number; name: string };
export type InventoryImportPlanRow = {
  recordNumber: number;
  name: string;
  sku: string;
  quantity: number | null;
  productId: number | null;
  action: "create" | "update" | null;
  error: string | null;
  price: number | null;
  categoryId: number | null;
};

const maximumCsvCharacters = 1_000_000;
const maximumCsvRecords = 5_000;

export function normalizeInventoryImportText(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase();
}

function normalizeInventoryImportSku(value: string) {
  return value.trim().normalize("NFKC").toUpperCase();
}

function firstRecordDelimiter(value: string) {
  const counts = new Map([[",", 0], [";", 0], ["\t", 0]]);
  let quoted = false;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (character === '"') {
      if (quoted && value[index + 1] === '"') {
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && (character === "\n" || character === "\r")) {
      break;
    } else if (!quoted && counts.has(character)) {
      counts.set(character, counts.get(character)! + 1);
    }
  }
  return [...counts.entries()].sort((left, right) => right[1] - left[1])[0] as [string, number];
}

function parseRecords(value: string, delimiter: string) {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  let quoteClosed = false;

  const finishField = () => {
    record.push(field);
    field = "";
    quoteClosed = false;
  };
  const finishRecord = () => {
    finishField();
    if (record.some((item) => item.trim() !== "")) records.push(record);
    record = [];
  };

  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (quoted) {
      if (character === '"' && value[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
        quoteClosed = true;
      } else {
        field += character;
      }
      continue;
    }

    if (quoteClosed) {
      if (character === delimiter) {
        finishField();
      } else if (character === "\n" || character === "\r") {
        if (character === "\r" && value[index + 1] === "\n") index += 1;
        finishRecord();
      } else if (!/\s/.test(character)) {
        throw new Error("El CSV contiene texto inesperado después de una comilla de cierre.");
      }
      continue;
    }

    if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === delimiter) {
      finishField();
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && value[index + 1] === "\n") index += 1;
      finishRecord();
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error("El CSV contiene una comilla sin cerrar.");
  if (field.length || record.length) finishRecord();
  return records;
}

export function parseInventoryCsv(input: unknown): InventoryCsvTable {
  if (typeof input !== "string" || input.trim() === "") {
    throw new Error("Selecciona un archivo CSV con contenido.");
  }
  if (input.length > maximumCsvCharacters) {
    throw new Error("El CSV supera el límite de 1 MB.");
  }

  const source = input.replace(/^\uFEFF/, "");
  const [delimiter] = firstRecordDelimiter(source);
  const rows = parseRecords(source, delimiter);
  if (rows.length < 2) throw new Error("El CSV debe incluir encabezados y al menos una fila de productos.");
  if (rows.length - 1 > maximumCsvRecords) {
    throw new Error(`El CSV supera el límite de ${maximumCsvRecords} productos por importación.`);
  }

  const headers = rows[0].map((header) => header.trim());
  if (headers.length < 2 || headers.some((header) => !header)) {
    throw new Error("Cada columna del CSV debe tener un encabezado.");
  }
  const normalizedHeaders = headers.map(normalizeInventoryImportText);
  if (new Set(normalizedHeaders).size !== normalizedHeaders.length) {
    throw new Error("El CSV contiene encabezados duplicados.");
  }

  return {
    delimiter,
    headers,
    records: rows.slice(1).map((values, index) => ({ recordNumber: index + 2, values }))
  };
}

const headerAliases: Record<InventoryImportField, string[]> = {
  name: ["producto", "articulo", "nombre", "product", "item", "descripcion", "description"],
  stock: ["existencias", "existencia", "stock", "inventario", "cantidad", "unidades", "quantity", "qty"],
  sku: ["sku", "codigo", "clave", "ean", "barcode", "codigo de barras"],
  price: ["precio", "price", "precio de venta", "unit price", "sale price"],
  category: ["categoria", "category", "rubro", "departamento"]
};

export function suggestInventoryImportMapping(headers: string[]): InventoryImportMapping {
  const normalizedHeaders = headers.map((header) => normalizeInventoryImportText(header));
  const mapping = { name: "", stock: "", sku: "", price: "", category: "" };
  for (const field of Object.keys(headerAliases) as InventoryImportField[]) {
    const index = normalizedHeaders.findIndex((header) =>
      headerAliases[field].some((alias) => normalizeInventoryImportText(alias) === header)
    );
    if (index >= 0) mapping[field] = headers[index];
  }
  return mapping;
}

export function parseInventoryImportPrice(value: string) {
  let normalized = value.trim().replace(/[$€£\s]/g, "");
  if (!normalized) return null;
  const commaIndex = normalized.lastIndexOf(",");
  const dotIndex = normalized.lastIndexOf(".");
  if (commaIndex >= 0 && dotIndex >= 0) {
    normalized = commaIndex > dotIndex
      ? normalized.replace(/\./g, "").replace(",", ".")
      : normalized.replace(/,/g, "");
  } else if (commaIndex >= 0) {
    const decimalDigits = normalized.length - commaIndex - 1;
    normalized = decimalDigits === 3 && commaIndex <= 3
      ? normalized.replace(",", "")
      : normalized.replace(",", ".");
  }
  const price = Number(normalized);
  return Number.isFinite(price) && price >= 0 && price <= 100_000_000
    ? Math.round((price + Number.EPSILON) * 100) / 100
    : null;
}

export function planInventoryImport(
  table: InventoryCsvTable,
  mapping: InventoryImportMapping,
  products: InventoryImportProduct[],
  categories: InventoryImportCategory[]
) {
  const columnIndex = Object.fromEntries(table.headers.map((header, index) => [header, index]));
  const bySku = new Map<string, InventoryImportProduct[]>();
  const byName = new Map<string, InventoryImportProduct[]>();
  for (const product of products) {
    const sku = normalizeInventoryImportSku(product.sku || "");
    const name = normalizeInventoryImportText(product.name);
    if (sku) bySku.set(sku, [...(bySku.get(sku) || []), product]);
    byName.set(name, [...(byName.get(name) || []), product]);
  }
  const categoryIds = new Map(categories.map((category) => [
    normalizeInventoryImportText(category.name),
    category.id
  ]));
  const seenRows = new Set<string>();

  const rows = table.records.map((record): InventoryImportPlanRow => {
    const errors: string[] = [];
    if (record.values.length !== table.headers.length) {
      return {
        recordNumber: record.recordNumber,
        name: "",
        sku: "",
        quantity: null,
        productId: null,
        action: null,
        error: "El número de celdas no coincide con los encabezados.",
        price: null,
        categoryId: null
      };
    }

    const valueFor = (field: InventoryImportField) => {
      const header = mapping[field];
      return header ? record.values[columnIndex[header]].trim() : "";
    };
    const name = valueFor("name");
    const sku = valueFor("sku");
    const quantityText = valueFor("stock");
    const priceText = valueFor("price");
    const categoryText = valueFor("category");
    if (name.length < 2 || name.length > 80) errors.push("El nombre debe tener entre 2 y 80 caracteres.");
    if (sku.length > 80) errors.push("El SKU no debe superar 80 caracteres.");
    const quantityValue = quantityText === "" ? Number.NaN : Number(quantityText);
    const quantity = Number.isFinite(quantityValue) && quantityValue >= 0 &&
      Math.abs(quantityValue - Math.round(quantityValue * 100000) / 100000) < 0.00000001
      ? quantityValue
      : null;
    if (quantity === null) errors.push("Las existencias deben ser un número no negativo con hasta cinco decimales.");
    const price = priceText ? parseInventoryImportPrice(priceText) : null;
    if (priceText && price === null) errors.push("El precio no es válido.");

    const normalizedName = normalizeInventoryImportText(name);
    const normalizedSku = normalizeInventoryImportSku(sku);
    const duplicateKey = normalizedSku ? `sku:${normalizedSku}` : `name:${normalizedName}`;
    if (normalizedName && seenRows.has(duplicateKey)) errors.push("El producto está duplicado dentro del archivo.");
    if (normalizedName) seenRows.add(duplicateKey);

    let existing: InventoryImportProduct | undefined;
    if (normalizedSku) {
      const skuMatches = bySku.get(normalizedSku) || [];
      if (skuMatches.length > 1) {
        errors.push("El SKU coincide con más de un artículo del catálogo.");
      } else if (skuMatches.length === 1) {
        existing = skuMatches[0];
        if (normalizedName && normalizeInventoryImportText(existing.name) !== normalizedName) {
          errors.push("El nombre no coincide con el artículo identificado por el SKU.");
        }
      }
    }
    if (!existing && normalizedName) {
      const nameMatches = byName.get(normalizedName) || [];
      if (nameMatches.length > 1) {
        errors.push("El nombre coincide con varios artículos; agrega un SKU para identificarlo.");
      } else if (nameMatches.length === 1) {
        existing = nameMatches[0];
        if (normalizedSku && existing.sku && normalizeInventoryImportSku(existing.sku) !== normalizedSku) {
          errors.push("El nombre coincide con un artículo que ya tiene otro SKU.");
        }
      }
    }
    if (existing && existing.active !== 1) errors.push("El artículo existente está inactivo; reactívalo antes de importar.");
    if (quantity !== null && !isValidQuantity(quantity, existing?.unitCode || "piece")) {
      errors.push(`Las existencias deben ser válidas para la unidad ${existing?.unitCode || "pieza"}.`);
    }
    if (!existing && price === null) errors.push("Un artículo nuevo requiere precio para crearse.");
    const categoryId = categoryText ? categoryIds.get(normalizeInventoryImportText(categoryText)) ?? null : null;
    if (!existing && categoryText && categoryId === null) errors.push("La categoría no existe en el catálogo.");

    return {
      recordNumber: record.recordNumber,
      name,
      sku,
      quantity,
      productId: existing?.id ?? null,
      action: existing ? "update" : "create",
      error: errors.length ? errors.join(" ") : null,
      price,
      categoryId
    };
  });

  return {
    rows,
    summary: {
      total: rows.length,
      ready: rows.filter((row) => !row.error).length,
      errors: rows.filter((row) => Boolean(row.error)).length,
      toCreate: rows.filter((row) => !row.error && row.action === "create").length,
      toUpdate: rows.filter((row) => !row.error && row.action === "update").length
    }
  };
}
import { isValidQuantity } from "../src/measurement-units";

