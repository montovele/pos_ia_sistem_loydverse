import type { DatabaseSync } from "node:sqlite";

export function getInventoryValuation(db: DatabaseSync, storeId: number) {
  const rows = db.prepare(`
    WITH latest_cost AS (
      SELECT product_id,unit_cost,currency,created_at,
             ROW_NUMBER() OVER (PARTITION BY product_id ORDER BY created_at DESC,id DESC) AS position
      FROM inventory_receipts
      WHERE store_id=? AND unit_cost IS NOT NULL AND currency IN ('MXN','USD')
    ),
    valuation_items AS (
      SELECT p.id AS productId,NULL AS variantId,p.name,p.sku,c.id AS categoryId,c.name AS category,
             COALESCE(ss.quantity,0) AS quantity,p.unit_code AS unitCode,
             latest_cost.unit_cost AS unitCost,latest_cost.currency AS currency,
             latest_cost.created_at AS costDate,
             CASE WHEN p.variable_price=1 THEN NULL ELSE p.price END AS salePrice,
             p.variable_price AS variablePrice,0 AS costInherited
      FROM products p
      LEFT JOIN categories c ON c.id=p.category_id
      LEFT JOIN store_stock ss ON ss.product_id=p.id AND ss.store_id=?
      LEFT JOIN latest_cost ON latest_cost.product_id=p.id AND latest_cost.position=1
      WHERE p.active=1 AND NOT EXISTS (
        SELECT 1 FROM product_variants v WHERE v.product_id=p.id AND v.active=1
      )

      UNION ALL

      SELECT p.id AS productId,v.id AS variantId,p.name || ' · ' || v.name AS name,
             COALESCE(NULLIF(v.sku,''),p.sku) AS sku,c.id AS categoryId,c.name AS category,
             COALESCE(vs.quantity,0) AS quantity,p.unit_code AS unitCode,
             latest_cost.unit_cost AS unitCost,latest_cost.currency AS currency,
             latest_cost.created_at AS costDate,
             CASE WHEN p.variable_price=1 OR v.variable_price=1 THEN NULL
                  ELSE p.price+v.price_adjustment END AS salePrice,
             CASE WHEN p.variable_price=1 OR v.variable_price=1 THEN 1 ELSE 0 END AS variablePrice,
             1 AS costInherited
      FROM product_variants v
      JOIN products p ON p.id=v.product_id AND p.active=1
      LEFT JOIN categories c ON c.id=p.category_id
      LEFT JOIN variant_stock vs ON vs.variant_id=v.id AND vs.store_id=?
      LEFT JOIN latest_cost ON latest_cost.product_id=p.id AND latest_cost.position=1
      WHERE v.active=1
    )
    SELECT productId,variantId,name,sku,categoryId,category,quantity,unitCode,
           unitCost,currency,costDate,salePrice,variablePrice,costInherited
    FROM valuation_items
    ORDER BY name COLLATE NOCASE,productId,variantId
  `).all(storeId, storeId, storeId) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    productId: Number(row.productId),
    variantId: row.variantId === null ? null : Number(row.variantId),
    name: String(row.name),
    sku: String(row.sku),
    categoryId: row.categoryId === null ? null : Number(row.categoryId),
    category: row.category === null ? null : String(row.category),
    quantity: Number(row.quantity),
    unitCode: String(row.unitCode),
    unitCost: row.unitCost === null ? null : Number(row.unitCost),
    currency: row.currency === "MXN" || row.currency === "USD" ? row.currency : null,
    costDate: row.costDate === null ? null : String(row.costDate),
    salePrice: row.salePrice === null ? null : Number(row.salePrice),
    variablePrice: Number(row.variablePrice) === 1,
    costInherited: Number(row.costInherited) === 1
  }));
}
