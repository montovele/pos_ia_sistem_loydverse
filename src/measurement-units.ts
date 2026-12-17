export const QUANTITY_DECIMAL_PLACES = 5;
const QUANTITY_SCALE = 10 ** QUANTITY_DECIMAL_PLACES;

export type UnitDimension = "mass" | "volume" | "count" | "package";

export interface MeasurementUnit {
  code: string;
  label: string;
  dimension: UnitDimension;
  toBase: number | null;
  allowsFraction: boolean;
}

export const MEASUREMENT_UNITS: MeasurementUnit[] = [
  { code: "mg", label: "mg", dimension: "mass", toBase: 0.001, allowsFraction: true },
  { code: "g", label: "g", dimension: "mass", toBase: 1, allowsFraction: true },
  { code: "kg", label: "kg", dimension: "mass", toBase: 1000, allowsFraction: true },
  { code: "oz", label: "oz", dimension: "mass", toBase: 28.349523125, allowsFraction: true },
  { code: "lb", label: "lb", dimension: "mass", toBase: 453.59237, allowsFraction: true },
  { code: "ml", label: "mL", dimension: "volume", toBase: 1, allowsFraction: true },
  { code: "l", label: "L", dimension: "volume", toBase: 1000, allowsFraction: true },
  { code: "tsp", label: "cucharadita", dimension: "volume", toBase: 4.92892159375, allowsFraction: true },
  { code: "tbsp", label: "cucharada", dimension: "volume", toBase: 14.78676478125, allowsFraction: true },
  { code: "cup", label: "taza", dimension: "volume", toBase: 236.5882365, allowsFraction: true },
  { code: "fl_oz", label: "fl oz", dimension: "volume", toBase: 29.5735295625, allowsFraction: true },
  { code: "piece", label: "pieza", dimension: "count", toBase: 1, allowsFraction: false },
  { code: "unit", label: "unidad", dimension: "count", toBase: 1, allowsFraction: false },
  { code: "dozen", label: "docena", dimension: "count", toBase: 12, allowsFraction: true },
  { code: "bag", label: "bolsa", dimension: "package", toBase: null, allowsFraction: false },
  { code: "package", label: "paquete", dimension: "package", toBase: null, allowsFraction: false },
  { code: "box", label: "caja", dimension: "package", toBase: null, allowsFraction: false },
  { code: "tray", label: "charola", dimension: "package", toBase: null, allowsFraction: false },
  { code: "pan", label: "molde", dimension: "package", toBase: null, allowsFraction: false },
  { code: "batch", label: "lote", dimension: "package", toBase: null, allowsFraction: false }
];

export const PRODUCT_UNITS = MEASUREMENT_UNITS.filter((unit) => unit.dimension !== "package");
export const PACKAGE_UNITS = MEASUREMENT_UNITS.filter((unit) => unit.dimension === "package");

export function getMeasurementUnit(code: unknown): MeasurementUnit | undefined {
  return typeof code === "string" ? MEASUREMENT_UNITS.find((unit) => unit.code === code) : undefined;
}

export function roundQuantity(value: number): number {
  return Math.round((value + Number.EPSILON) * QUANTITY_SCALE) / QUANTITY_SCALE;
}

export function isQuantityAtPrecision(value: unknown): value is number {
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  return Math.abs(value - roundQuantity(value)) < 0.00000001;
}

export function isValidQuantity(value: unknown, unitCode: unknown, minimum = 0): value is number {
  if (!isQuantityAtPrecision(value) || value < minimum) return false;
  const unit = getMeasurementUnit(unitCode);
  return Boolean(unit && (unit.allowsFraction || Number.isInteger(value)));
}

export function convertToProductUnit(
  quantity: number,
  inputUnitCode: string,
  productUnitCode: string,
  packageUnitCode = "",
  packageFactor = 0
): number | null {
  if (!isQuantityAtPrecision(quantity)) return null;
  if (inputUnitCode === productUnitCode) return roundQuantity(quantity);
  if (inputUnitCode === packageUnitCode && packageFactor > 0) {
    return roundQuantity(quantity * packageFactor);
  }
  const inputUnit = getMeasurementUnit(inputUnitCode);
  const productUnit = getMeasurementUnit(productUnitCode);
  if (
    !inputUnit ||
    !productUnit ||
    inputUnit.dimension !== productUnit.dimension ||
    inputUnit.toBase === null ||
    productUnit.toBase === null
  ) {
    return null;
  }
  return roundQuantity(quantity * inputUnit.toBase / productUnit.toBase);
}

export function quantityStep(unitCode: unknown): string {
  const unit = getMeasurementUnit(unitCode);
  return unit?.allowsFraction ? "0.00001" : "1";
}

export function allowsFractionalQuantity(unitCode: unknown): boolean {
  return getMeasurementUnit(unitCode)?.allowsFraction === true;
}

export function measurementUnitLabel(unitCode: unknown): string {
  return getMeasurementUnit(unitCode)?.label || "unidad";
}

export function formatQuantity(value: number): string {
  return new Intl.NumberFormat("es-MX", { maximumFractionDigits: QUANTITY_DECIMAL_PLACES }).format(value);
}
