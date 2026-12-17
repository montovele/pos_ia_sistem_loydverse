import { getMeasurementUnit, isQuantityAtPrecision } from "../src/measurement-units";

export interface RecipeIngredientInput {
  productId: number;
  quantity: number;
  unitCode?: string;
}

export function validateRecipeDefinition(value: unknown):
  | {
    ok: true;
    productId: number;
    yieldQuantity: number;
    yieldUnitCode?: string;
    ingredients: RecipeIngredientInput[];
  }
  | { ok: false; error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "La receta no tiene un formato válido." };
  }
  const record = value as Record<string, unknown>;
  const productId = Number(record.productId);
  const yieldQuantity = record.yieldQuantity === undefined ? 1 : Number(record.yieldQuantity);
  const yieldUnitCode = record.yieldUnitCode === undefined ? undefined : String(record.yieldUnitCode);
  if (!Number.isSafeInteger(productId) || productId < 1) {
    return { ok: false, error: "Selecciona un artículo válido para la producción." };
  }
  if (
    !isQuantityAtPrecision(yieldQuantity) || yieldQuantity <= 0 || yieldQuantity > 1_000_000 ||
    (yieldUnitCode !== undefined && !getMeasurementUnit(yieldUnitCode))
  ) {
    return { ok: false, error: "El rendimiento del lote debe ser positivo y usar una unidad válida." };
  }
  if (!Array.isArray(record.ingredients) || record.ingredients.length < 1 || record.ingredients.length > 100) {
    return { ok: false, error: "La receta debe contener entre 1 y 100 ingredientes." };
  }
  const ingredients: RecipeIngredientInput[] = [];
  const seen = new Set<number>();
  for (const candidate of record.ingredients) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
      return { ok: false, error: "Una línea de ingrediente no es válida." };
    }
    const line = candidate as Record<string, unknown>;
    const ingredientProductId = Number(line.productId);
    const quantity = Number(line.quantity);
    const unitCode = line.unitCode === undefined ? undefined : String(line.unitCode);
    if (
      !Number.isSafeInteger(ingredientProductId) || ingredientProductId < 1 ||
      seen.has(ingredientProductId) ||
      !isQuantityAtPrecision(quantity) || quantity <= 0 || quantity > 1_000_000 ||
      (unitCode !== undefined && !getMeasurementUnit(unitCode))
    ) {
      return { ok: false, error: "Los ingredientes deben ser únicos y tener cantidades positivas válidas." };
    }
    seen.add(ingredientProductId);
    ingredients.push({ productId: ingredientProductId, quantity, ...(unitCode ? { unitCode } : {}) });
  }
  if (seen.has(productId)) {
    return { ok: false, error: "El artículo producido no puede ser ingrediente de su propia receta." };
  }
  return {
    ok: true,
    productId,
    yieldQuantity,
    ...(yieldUnitCode ? { yieldUnitCode } : {}),
    ingredients
  };
}
