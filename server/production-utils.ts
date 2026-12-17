import type { DatabaseSync } from "node:sqlite";
import { isValidQuantity, roundQuantity } from "../src/measurement-units";
import { insertInventoryMovement } from "./inventory-history-utils";

export class ProductionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export type ProductionOperationType = "production" | "disassembly";

export interface ProductionResult {
  id: number;
  transactionId: number;
  recipeId: number;
  productId: number;
  productName: string;
  storeId: number;
  quantity: number;
  notes: string;
  createdAt: string;
  operationType: ProductionOperationType;
  status: "completed" | "reversed";
  reversedAt: string | null;
  unitCost: number | null;
  currency: string | null;
  items: Array<{
    id: number;
    recipeId: number;
    productId: number;
    productName: string;
    sku: string;
    quantity: number;
    unitCost: number | null;
    currency: string | null;
  }>;
}

type OperationInput = {
  recipeId: number;
  quantity: number;
};

type BatchInput = {
  operationType: ProductionOperationType;
  items: OperationInput[];
  notes: string;
  storeId: number;
  userId: number;
  createdAt: string;
};

function getStock(db: DatabaseSync, productId: number, storeId: number) {
  return (db.prepare("SELECT quantity FROM store_stock WHERE product_id=? AND store_id=?")
    .get(productId, storeId) as { quantity: number } | undefined)?.quantity ?? 0;
}

function setStock(db: DatabaseSync, productId: number, storeId: number, quantity: number) {
  db.prepare(`
    INSERT INTO store_stock(product_id,store_id,quantity) VALUES(?,?,?)
    ON CONFLICT(product_id,store_id) DO UPDATE SET quantity=excluded.quantity
  `).run(productId, storeId, quantity);
}

function latestReceiptCost(db: DatabaseSync, productId: number, storeId: number) {
  return db.prepare(`
    SELECT unit_cost AS unitCost,currency FROM inventory_receipts
    WHERE product_id=? AND store_id=? AND unit_cost IS NOT NULL AND currency IS NOT NULL
    ORDER BY created_at DESC,id DESC LIMIT 1
  `).get(productId, storeId) as { unitCost: number; currency: string } | undefined;
}

function applyOperation(
  db: DatabaseSync,
  transactionId: number,
  input: BatchInput,
  operation: OperationInput
) {
  const recipe = db.prepare(`
    SELECT id,product_id AS productId,yield_quantity AS yieldQuantity
    FROM recipes WHERE id=? AND active=1
  `).get(operation.recipeId) as { id: number; productId: number; yieldQuantity: number } | undefined;
  if (!recipe) throw new ProductionError("La receta no existe o está archivada.", 404);
  const product = db.prepare("SELECT name,sku,active,unit_code AS unitCode FROM products WHERE id=?").get(recipe.productId) as
    | { name: string; sku: string; active: number; unitCode: string }
    | undefined;
  if (!product || product.active !== 1) throw new ProductionError("El artículo de la receta no está activo.", 409);
  if (!isValidQuantity(operation.quantity, product.unitCode)) {
    throw new ProductionError(`La cantidad de ${product.name} no es válida para ${product.unitCode}.`, 400);
  }
  if (!isValidQuantity(recipe.yieldQuantity, product.unitCode) || recipe.yieldQuantity <= 0) {
    throw new ProductionError(`El rendimiento de la receta de ${product.name} no es válido.`, 409);
  }
  const recipeMultiplier = operation.quantity / recipe.yieldQuantity;
  const scaleIngredientQuantity = (quantity: number) => roundQuantity(quantity * recipeMultiplier);
  if (db.prepare("SELECT id FROM product_variants WHERE product_id=? AND active=1 LIMIT 1").get(recipe.productId)) {
    throw new ProductionError("Los artículos con variantes no se pueden producir o desmontar mediante una receta.", 409);
  }
  const ingredients = db.prepare(`
    SELECT line.ingredient_product_id AS productId,line.quantity,product.name,product.sku,product.active,
           product.unit_code AS unitCode
    FROM recipe_lines line JOIN products product ON product.id=line.ingredient_product_id
    WHERE line.recipe_id=? ORDER BY line.id
  `).all(operation.recipeId) as Array<{
    productId: number; quantity: number; name: string; sku: string; active: number; unitCode: string
  }>;
  if (!ingredients.length) throw new ProductionError("La receta no tiene ingredientes.", 409);
  if (ingredients.some((ingredient) => ingredient.active !== 1 || !isValidQuantity(ingredient.quantity, ingredient.unitCode))) {
    throw new ProductionError("Todos los ingredientes de la receta deben estar activos.", 409);
  }
  for (const ingredient of ingredients) {
    if (db.prepare("SELECT id FROM product_variants WHERE product_id=? AND active=1 LIMIT 1").get(ingredient.productId)) {
      throw new ProductionError(`El ingrediente ${ingredient.name} tiene variantes y no se puede manejar como stock simple.`, 409);
    }
    if (!isValidQuantity(scaleIngredientQuantity(ingredient.quantity), ingredient.unitCode)) {
      throw new ProductionError("La cantidad de la operación supera el límite permitido.", 400);
    }
  }

  const insertLine = db.prepare(`
    INSERT INTO production_order_lines(production_id,product_id,product_name,sku,quantity,unit_cost,currency,direction)
    VALUES(?,?,?,?,?,?,?,?)
  `);
  const orderInsert = db.prepare(`
    INSERT INTO production_orders(
      transaction_id,recipe_id,product_id,product_sku,store_id,quantity,notes,user_id,created_at,
      status,reversed_at,reversed_by,reversal_reason,unit_cost,currency
    ) VALUES(?,?,?,?,?,?,?,?,?,'completed',NULL,NULL,'',?,?)
  `);
  const reason = `${input.operationType === "production" ? "Producción" : "Desmontaje"} #${transactionId}`;
  const outputCostParts: Array<{ amount: number; currency: string }> = [];
  for (const ingredient of ingredients) {
    const required = scaleIngredientQuantity(ingredient.quantity);
    const cost = latestReceiptCost(db, ingredient.productId, input.storeId);
    if (cost) outputCostParts.push({ amount: cost.unitCost * required, currency: cost.currency });
  }
  const knownCost = outputCostParts.length === ingredients.length &&
    outputCostParts.every((cost) => cost.currency === outputCostParts[0].currency);
  const totalCost = knownCost
    ? outputCostParts.reduce((sum, cost) => sum + cost.amount, 0)
    : null;
  const outputUnitCost = input.operationType === "production" && totalCost !== null
    ? Math.round((totalCost / operation.quantity) * 10000) / 10000
    : null;
  const outputCurrency = knownCost ? outputCostParts[0].currency : null;
  const orderResult = orderInsert.run(
    transactionId, operation.recipeId, recipe.productId, product.sku, input.storeId, operation.quantity,
    input.notes, input.userId, input.createdAt, outputUnitCost, outputCurrency
  );
  const orderId = Number(orderResult.lastInsertRowid);

  if (input.operationType === "production") {
    const outputStock = getStock(db, recipe.productId, input.storeId);
    if (!isValidQuantity(roundQuantity(outputStock + operation.quantity), product.unitCode)) {
      throw new ProductionError("Las existencias resultantes superan el límite permitido.", 409);
    }
    for (const ingredient of ingredients) {
      const required = scaleIngredientQuantity(ingredient.quantity);
      if (getStock(db, ingredient.productId, input.storeId) < required) {
        throw new ProductionError(`Existencias insuficientes de ${ingredient.name}; se requieren ${required}.`, 409);
      }
    }
    for (const ingredient of ingredients) {
      const consumed = scaleIngredientQuantity(ingredient.quantity);
      const cost = latestReceiptCost(db, ingredient.productId, input.storeId);
      insertLine.run(orderId, ingredient.productId, ingredient.name, ingredient.sku, consumed, cost?.unitCost ?? null,
        cost?.currency ?? null, "consumed");
      setStock(db, ingredient.productId, input.storeId, roundQuantity(getStock(db, ingredient.productId, input.storeId) - consumed));
      insertInventoryMovement(db, {
        productId: ingredient.productId, storeId: input.storeId, movementType: "production_consumption",
        quantity: -consumed, reason, userId: input.userId, createdAt: input.createdAt, unitCode: ingredient.unitCode
      });
    }
    setStock(db, recipe.productId, input.storeId, roundQuantity(outputStock + operation.quantity));
    insertInventoryMovement(db, {
      productId: recipe.productId, storeId: input.storeId, movementType: "production_output",
      quantity: operation.quantity, reason, userId: input.userId, createdAt: input.createdAt, unitCode: product.unitCode
    });
  } else {
    const inputStock = getStock(db, recipe.productId, input.storeId);
    if (inputStock < operation.quantity) {
      throw new ProductionError(`Existencias insuficientes de ${product.name}; se requieren ${operation.quantity}.`, 409);
    }
    const inputCost = latestReceiptCost(db, recipe.productId, input.storeId);
    insertLine.run(orderId, recipe.productId, product.name, product.sku, operation.quantity, inputCost?.unitCost ?? null,
      inputCost?.currency ?? null, "consumed");
    setStock(db, recipe.productId, input.storeId, roundQuantity(inputStock - operation.quantity));
    insertInventoryMovement(db, {
      productId: recipe.productId, storeId: input.storeId, movementType: "disassembly_consumption",
      quantity: -operation.quantity, reason, userId: input.userId, createdAt: input.createdAt, unitCode: product.unitCode
    });
    for (const ingredient of ingredients) {
      const produced = scaleIngredientQuantity(ingredient.quantity);
      const stock = getStock(db, ingredient.productId, input.storeId);
      if (!isValidQuantity(roundQuantity(stock + produced), ingredient.unitCode)) {
        throw new ProductionError(`Las existencias resultantes de ${ingredient.name} superan el límite permitido.`, 409);
      }
    }
    for (const ingredient of ingredients) {
      const produced = scaleIngredientQuantity(ingredient.quantity);
      insertLine.run(orderId, ingredient.productId, ingredient.name, ingredient.sku, produced, null, null, "produced");
      setStock(db, ingredient.productId, input.storeId, roundQuantity(getStock(db, ingredient.productId, input.storeId) + produced));
      insertInventoryMovement(db, {
        productId: ingredient.productId, storeId: input.storeId, movementType: "disassembly_output",
        quantity: produced, reason, userId: input.userId, createdAt: input.createdAt, unitCode: ingredient.unitCode
      });
    }
  }
  return {
    id: orderId,
    recipeId: operation.recipeId,
    productId: recipe.productId,
    productName: product.name,
    sku: product.sku,
    quantity: operation.quantity,
    unitCost: outputUnitCost,
    currency: outputCurrency
  };
}

export function performProductionBatch(db: DatabaseSync, input: BatchInput): ProductionResult {
  if (!input.items.length || input.items.length > 100) {
    throw new ProductionError("La operación debe contener entre 1 y 100 artículos.", 400);
  }
  const seenRecipeIds = new Set<number>();
  for (const item of input.items) {
    if (!Number.isSafeInteger(item.recipeId) || item.recipeId < 1 ||
      !Number.isFinite(item.quantity) || item.quantity < 0.00001 ||
      Math.abs(roundQuantity(item.quantity) - item.quantity) >= 0.00000001 || item.quantity > 10000 ||
      seenRecipeIds.has(item.recipeId)) {
      throw new ProductionError("Los artículos deben usar recetas únicas y cantidades válidas (máximo cinco decimales, hasta 10,000).", 400);
    }
    seenRecipeIds.add(item.recipeId);
  }
  try {
    db.exec("BEGIN IMMEDIATE");
    const transaction = db.prepare(`
      INSERT INTO production_transactions(store_id,operation_type,notes,user_id,created_at)
      VALUES(?,?,?,?,?)
    `).run(input.storeId, input.operationType, input.notes, input.userId, input.createdAt);
    const transactionId = Number(transaction.lastInsertRowid);
    const items = input.items.map((item) => applyOperation(db, transactionId, input, item));
    db.exec("COMMIT");
    const firstItem = items[0];
    return {
      id: transactionId,
      transactionId,
      recipeId: firstItem.recipeId,
      productId: firstItem.productId,
      productName: firstItem.productName,
      storeId: input.storeId,
      quantity: items.reduce((sum, item) => sum + item.quantity, 0),
      notes: input.notes,
      createdAt: input.createdAt,
      operationType: input.operationType,
      status: "completed",
      reversedAt: null,
      unitCost: items.length === 1 ? firstItem.unitCost : null,
      currency: items.length === 1 ? firstItem.currency : null,
      items
    };
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch {}
    throw error;
  }
}

export function performProduction(
  db: DatabaseSync,
  input: { recipeId: number; quantity: number; notes: string; storeId: number; userId: number; createdAt: string }
): ProductionResult {
  return performProductionBatch(db, {
    ...input,
    operationType: "production",
    items: [{ recipeId: input.recipeId, quantity: input.quantity }]
  });
}

export function reverseProduction(
  db: DatabaseSync,
  input: { productionId: number; storeId: number; userId: number; reason: string; createdAt: string }
) {
  try {
    db.exec("BEGIN IMMEDIATE");
    const transaction = db.prepare(`
      SELECT id,operation_type AS operationType,status FROM production_transactions
      WHERE id=? AND store_id=?
    `).get(input.productionId, input.storeId) as
      | { id: number; operationType: ProductionOperationType; status: string }
      | undefined;
    if (!transaction) throw new ProductionError("No se encontró la operación en esta sucursal.", 404);
    if (transaction.status !== "completed") throw new ProductionError("La operación ya fue revertida.", 409);
    const orders = db.prepare(`
      SELECT id,product_id AS productId,quantity FROM production_orders WHERE transaction_id=? ORDER BY id
    `).all(transaction.id) as Array<{ id: number; productId: number; quantity: number }>;
    if (!orders.length) throw new ProductionError("La operación no contiene artículos para revertir.", 409);
    const lines = db.prepare(`
      SELECT line.product_id AS productId,product.name AS productName,line.quantity,line.direction
      FROM production_order_lines line JOIN products product ON product.id=line.product_id
      JOIN production_orders order_row ON order_row.id=line.production_id
      WHERE order_row.transaction_id=? ORDER BY line.id
    `).all(transaction.id) as Array<{
      productId: number; productName: string; quantity: number; direction: "consumed" | "produced";
    }>;
    if (!lines.length) {
      throw new ProductionError("Esta operación no conserva el desglose original y no puede revertirse con seguridad.", 409);
    }
    const deltas = new Map<number, { name: string; quantity: number }>();
    const addDelta = (productId: number, name: string, quantity: number) => {
      const current = deltas.get(productId) || { name, quantity: 0 };
      current.quantity += quantity;
      deltas.set(productId, current);
    };
    for (const order of orders) {
      if (transaction.operationType !== "production") continue;
      const productName = (db.prepare("SELECT name FROM products WHERE id=?").get(order.productId) as { name: string }).name;
      addDelta(order.productId, productName, order.quantity);
    }
    for (const line of lines) {
      if (line.direction !== "consumed" && line.direction !== "produced") {
        throw new ProductionError("El desglose de inventario de esta operación no es válido.", 409);
      }
      if (transaction.operationType === "production" && line.direction !== "consumed") {
        throw new ProductionError("El desglose de producción de esta operación no es válido.", 409);
      }
      const originallyConsumed = line.direction === "consumed";
      addDelta(line.productId, line.productName, originallyConsumed ? -line.quantity : line.quantity);
    }
    for (const [productId, delta] of deltas) {
      const restoredStock = getStock(db, productId, input.storeId) - delta.quantity;
      const unitCode = (db.prepare("SELECT unit_code AS unitCode FROM products WHERE id=?").get(productId) as
        { unitCode?: string } | undefined)?.unitCode || "piece";
      if (!isValidQuantity(roundQuantity(restoredStock), unitCode) || restoredStock < 0) {
        throw new ProductionError(`No hay existencias suficientes de ${delta.name} para revertir esta operación.`, 409);
      }
    }
    for (const [productId, delta] of deltas) {
      const reverseQuantity = -delta.quantity;
      setStock(db, productId, input.storeId, roundQuantity(getStock(db, productId, input.storeId) + reverseQuantity));
      insertInventoryMovement(db, {
        productId, storeId: input.storeId, movementType: "production_reversal", quantity: reverseQuantity,
        reason: `Reversión de ${transaction.operationType === "production" ? "producción" : "desmontaje"} #${transaction.id}: ${input.reason}`,
        userId: input.userId, createdAt: input.createdAt
      });
    }
    db.prepare(`
      UPDATE production_transactions SET status='reversed',reversed_at=?,reversed_by=?,reversal_reason=?
      WHERE id=?
    `).run(input.createdAt, input.userId, input.reason, transaction.id);
    db.prepare(`
      UPDATE production_orders SET status='reversed',reversed_at=?,reversed_by=?,reversal_reason=?
      WHERE transaction_id=?
    `).run(input.createdAt, input.userId, input.reason, transaction.id);
    db.exec("COMMIT");
    return { id: transaction.id, status: "reversed" as const, reversedAt: input.createdAt };
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch {}
    throw error;
  }
}
