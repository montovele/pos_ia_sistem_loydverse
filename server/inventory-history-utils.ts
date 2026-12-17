import type { DatabaseSync } from "node:sqlite";

export type InventoryHistoryReason =
  | "sold"
  | "returned"
  | "received"
  | "transferred"
  | "recounted"
  | "damaged"
  | "loss"
  | "production"
  | "edited"
  | "adjustment"
  | "other";

export const inventoryHistoryReasonOptions: ReadonlyArray<{
  value: InventoryHistoryReason;
  label: string;
}> = [
  { value: "sold", label: "Vendido" },
  { value: "returned", label: "Devuelto" },
  { value: "received", label: "Recibido" },
  { value: "transferred", label: "Transferido" },
  { value: "recounted", label: "Recontado" },
  { value: "damaged", label: "Dañado" },
  { value: "loss", label: "Pérdida" },
  { value: "production", label: "Producción" },
  { value: "edited", label: "Artículo editado" },
  { value: "adjustment", label: "Otros ajustes" },
  { value: "other", label: "Otro" }
];

export const inventoryHistoryReasonSql = `CASE
  WHEN m.movement_type='sale' THEN 'sold'
  WHEN m.movement_type='refund' THEN 'returned'
  WHEN m.movement_type IN ('receipt','purchase_receipt') THEN 'received'
  WHEN m.movement_type IN ('transfer_in','transfer_out') THEN 'transferred'
  WHEN m.movement_type IN (
    'production_consumption','production_output','disassembly_consumption',
    'disassembly_output','production_reversal'
  ) THEN 'production'
  WHEN a.reason='inventory_count' OR m.reason LIKE 'Recuento físico #%'
    OR m.reason='Recuento de inventario' THEN 'recounted'
  WHEN a.reason='damaged' OR m.reason IN ('Dañado','dañado','Damaged','damaged') THEN 'damaged'
  WHEN a.reason='loss' OR m.reason IN ('Pérdida','pérdida','Loss','loss') THEN 'loss'
  WHEN a.reason='receive_items' THEN 'received'
  WHEN m.movement_type IN ('adjustment_in','adjustment_out')
    AND (
      m.reason IN ('Manual stock edit','Manual adjustment','Importación de inventario','Sincronización de inventario')
      OR m.reason LIKE 'Sincronización Loyverse:%'
    )
    THEN 'edited'
  WHEN m.movement_type IN ('adjustment_in','adjustment_out') THEN 'adjustment'
  ELSE 'other'
END`;

export interface InventoryMovementInput {
  productId: number;
  storeId: number;
  movementType: string;
  quantity: number;
  reason: string | null;
  userId: number | null;
  createdAt: string;
  unitCode?: string;
  adjustmentId?: number | null;
  variantId?: number | null;
}

export function insertInventoryMovement(db: DatabaseSync, input: InventoryMovementInput) {
  const product = db.prepare(`
    SELECT p.unit_code AS unitCode,COALESCE(stock.quantity,0) AS stockAfter
    FROM products p
    LEFT JOIN store_stock stock ON stock.product_id=p.id AND stock.store_id=?
    WHERE p.id=?
  `).get(input.storeId, input.productId) as { unitCode: string; stockAfter: number } | undefined;
  if (!product) throw new Error(`No se encontró el artículo ${input.productId} al registrar su movimiento.`);

  let stockAfter = product.stockAfter;
  let variantName: string | null = null;
  if (input.variantId !== undefined && input.variantId !== null) {
    const variant = db.prepare(`
      SELECT v.name,COALESCE(stock.quantity,0) AS stockAfter
      FROM product_variants v
      LEFT JOIN variant_stock stock ON stock.variant_id=v.id AND stock.store_id=?
      WHERE v.id=? AND v.product_id=?
    `).get(input.storeId, input.variantId, input.productId) as { name: string; stockAfter: number } | undefined;
    if (!variant) throw new Error(`No se encontró la variante ${input.variantId} al registrar su movimiento.`);
    variantName = variant.name;
    stockAfter = variant.stockAfter;
  }

  return db.prepare(`
    INSERT INTO inventory_movements(
      product_id,store_id,movement_type,quantity,reason,user_id,created_at,adjustment_id,
      variant_id,variant_name,unit_code,stock_after
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    input.productId,
    input.storeId,
    input.movementType,
    input.quantity,
    input.reason,
    input.userId,
    input.createdAt,
    input.adjustmentId ?? null,
    input.variantId ?? null,
    variantName,
    input.unitCode ?? product.unitCode,
    stockAfter
  );
}
