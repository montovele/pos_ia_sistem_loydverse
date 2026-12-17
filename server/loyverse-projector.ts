import type { DatabaseSync } from "node:sqlite";
import { getMeasurementUnit, isValidQuantity } from "../src/measurement-units";
import { insertInventoryMovement } from "./inventory-history-utils";

type JsonRecord = Record<string, unknown>;
type StoredRecord = { external_id: string; payload_json: string };
type EntityMapping = { local_entity: string; local_id: number };
type ProjectionIssue = { resource: string; error: string };

export type LoyverseProjectionResult = {
  counts: Record<string, number>;
  issues: ProjectionIssue[];
};

function asRecord(value: unknown): JsonRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function numberValue(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readRecords(db: DatabaseSync, merchantId: string, resource: string): Array<{
  externalId: string;
  value: JsonRecord;
}> {
  const rows = db.prepare(`
    SELECT external_id,payload_json FROM loyverse_sync_records
    WHERE merchant_id=? AND resource=? AND is_present=1
    ORDER BY external_id
  `).all(merchantId, resource) as StoredRecord[];
  return rows.map((row) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.payload_json);
    } catch {
      throw new Error(`El registro ${resource}/${row.external_id} contiene JSON no válido.`);
    }
    const value = asRecord(parsed);
    if (!value) throw new Error(`El registro ${resource}/${row.external_id} no es un objeto válido.`);
    return { externalId: row.external_id, value };
  });
}

function readMapping(db: DatabaseSync, merchantId: string, resource: string, externalId: string) {
  return db.prepare(`
    SELECT local_entity,local_id FROM loyverse_entity_mappings
    WHERE merchant_id=? AND resource=? AND external_id=?
  `).get(merchantId, resource, externalId) as EntityMapping | undefined;
}

function saveMapping(
  db: DatabaseSync,
  merchantId: string,
  resource: string,
  externalId: string,
  localEntity: string,
  localId: number
) {
  db.prepare(`
    INSERT INTO loyverse_entity_mappings(merchant_id,resource,external_id,local_entity,local_id,updated_at)
    VALUES(?,?,?,?,?,?)
    ON CONFLICT(merchant_id,resource,external_id) DO UPDATE SET
      local_entity=excluded.local_entity,local_id=excluded.local_id,updated_at=excluded.updated_at
  `).run(merchantId, resource, externalId, localEntity, localId, new Date().toISOString());
}

function bump(counts: Record<string, number>, key: string, amount = 1) {
  counts[key] = (counts[key] || 0) + amount;
}

function productIdsForSku(db: DatabaseSync, sku: string) {
  return db.prepare(`
    SELECT id AS product_id FROM products WHERE trim(sku)<>'' AND LOWER(trim(sku))=LOWER(trim(?))
    UNION
    SELECT product_id FROM product_variants WHERE trim(sku)<>'' AND LOWER(trim(sku))=LOWER(trim(?))
  `).all(sku, sku) as Array<{ product_id: number }>;
}

function variantPrice(variant: JsonRecord) {
  if (variant.default_pricing_type === "VARIABLE") return null;
  const defaultPrice = numberValue(variant.default_price);
  if (defaultPrice !== null) return defaultPrice;
  const overrides = Array.isArray(variant.stores) ? variant.stores : [];
  for (const candidate of overrides) {
    const store = asRecord(candidate);
    const price = numberValue(store?.price);
    if (price !== null && store?.pricing_type !== "VARIABLE") return price;
  }
  return null;
}

function variantIsVariablePriced(variant: JsonRecord) {
  if (variant.default_pricing_type === "VARIABLE") return true;
  const overrides = Array.isArray(variant.stores)
    ? variant.stores.map(asRecord).filter((store): store is JsonRecord => store !== null)
    : [];
  return overrides.length > 0 && overrides.every((store) => store.pricing_type === "VARIABLE");
}

function variantName(variant: JsonRecord) {
  return ["option1_value", "option2_value", "option3_value"]
    .map((key) => text(variant[key]))
    .filter(Boolean)
    .join(" / ");
}

function runTransaction(db: DatabaseSync, action: () => void) {
  db.exec("BEGIN IMMEDIATE");
  try {
    action();
    db.exec("COMMIT");
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch {}
    throw error;
  }
}

function projectCategories(
  db: DatabaseSync,
  merchantId: string,
  categories: Array<{ externalId: string; value: JsonRecord }>,
  result: LoyverseProjectionResult
) {
  for (const { externalId, value } of categories) {
    const name = text(value.name);
    if (!name || value.deleted_at) continue;
    const mapping = readMapping(db, merchantId, "categories", externalId);
    const mappedCategory = mapping?.local_entity === "category"
      ? db.prepare("SELECT id,name FROM categories WHERE id=?").get(mapping.local_id) as
        { id: number; name: string } | undefined
      : undefined;
    const matches = db.prepare("SELECT id,name FROM categories WHERE name=? COLLATE NOCASE").all(name) as
      Array<{ id: number; name: string }>;
    if (!mappedCategory && matches.length > 1) {
      result.issues.push({ resource: "categories", error: `La categoría "${name}" coincide con varias categorías locales.` });
      continue;
    }
    let localId = mappedCategory?.id ?? matches[0]?.id;
    if (localId === undefined) {
      const inserted = db.prepare("INSERT INTO categories(name,active) VALUES(?,1)").run(name);
      localId = Number(inserted.lastInsertRowid);
      bump(result.counts, "pos_categories_created");
    } else {
      db.prepare("UPDATE categories SET name=?,active=1 WHERE id=?").run(name, localId);
      bump(result.counts, "pos_categories_updated");
    }
    saveMapping(db, merchantId, "categories", externalId, "category", localId);
  }
}

function projectStores(
  db: DatabaseSync,
  merchantId: string,
  userId: number,
  stores: Array<{ externalId: string; value: JsonRecord }>,
  result: LoyverseProjectionResult
) {
  for (const { externalId, value } of stores) {
    if (value.deleted_at) continue;
    const name = text(value.name) || text(value.store_name);
    if (!name) {
      result.issues.push({ resource: "stores", error: `La tienda ${externalId} no contiene nombre.` });
      continue;
    }
    const address = text(value.address);
    const mapping = readMapping(db, merchantId, "stores", externalId);
    const mappedStore = mapping?.local_entity === "store"
      ? db.prepare("SELECT id FROM stores WHERE id=?").get(mapping.local_id) as { id: number } | undefined
      : undefined;
    const matches = db.prepare("SELECT id FROM stores WHERE name=? COLLATE NOCASE").all(name) as Array<{ id: number }>;
    if (!mappedStore && matches.length > 1) {
      result.issues.push({ resource: "stores", error: `La tienda "${name}" coincide con varias tiendas locales.` });
      continue;
    }
    let localId = mappedStore?.id ?? matches[0]?.id;
    if (localId === undefined) {
      const inserted = db.prepare("INSERT INTO stores(name,address,active) VALUES(?,?,1)").run(name, address);
      localId = Number(inserted.lastInsertRowid);
      db.prepare("INSERT OR IGNORE INTO user_stores(user_id,store_id) VALUES(?,?)").run(userId, localId);
      bump(result.counts, "pos_stores_created");
    } else {
      db.prepare("UPDATE stores SET name=?,address=? WHERE id=?").run(name, address, localId);
      bump(result.counts, "pos_stores_updated");
    }
    db.prepare("INSERT OR IGNORE INTO user_stores(user_id,store_id) VALUES(?,?)").run(userId, localId);
    saveMapping(db, merchantId, "stores", externalId, "store", localId);
  }
}

function buildItemVariants(
  item: JsonRecord,
  itemExternalId: string,
  apiVariants: Array<{ externalId: string; value: JsonRecord }>
) {
  const byId = new Map<string, JsonRecord>();
  const embedded = Array.isArray(item.variants) ? item.variants : [];
  for (const candidate of embedded) {
    const variant = asRecord(candidate);
    if (!variant) continue;
    const id = text(variant.variant_id) || text(variant.id);
    if (id) byId.set(id, variant);
  }
  for (const { externalId, value } of apiVariants) {
    if (text(value.item_id) === itemExternalId || text(value.item_id) === text(item.id)) {
      byId.set(externalId, value);
    }
  }
  return [...byId]
    .filter(([, value]) => !value.deleted_at)
    .map(([externalId, value]) => ({ externalId, value }));
}

function projectItems(
  db: DatabaseSync,
  merchantId: string,
  items: Array<{ externalId: string; value: JsonRecord }>,
  apiVariants: Array<{ externalId: string; value: JsonRecord }>,
  inventory: Array<{ externalId: string; value: JsonRecord }>,
  result: LoyverseProjectionResult
) {
  const skuOwners = new Map<string, Set<string>>();
  for (const { externalId, value } of items) {
    for (const variant of buildItemVariants(value, externalId, apiVariants)) {
      const sku = text(variant.value.sku).toLocaleLowerCase();
      if (!sku) continue;
      const owners = skuOwners.get(sku) || new Set<string>();
      owners.add(externalId);
      skuOwners.set(sku, owners);
    }
  }

  for (const { externalId, value } of items) {
    const name = text(value.item_name);
    const variants = buildItemVariants(value, externalId, apiVariants);
    if (value.deleted_at) {
      continue;
    }
    if (!name || variants.length === 0) {
      result.issues.push({ resource: "items", error: `El artículo ${externalId} no tiene nombre o variantes importables.` });
      bump(result.counts, "pos_products_skipped");
      continue;
    }
    const duplicateRemoteSku = variants.some((variant) => {
      const sku = text(variant.value.sku).toLocaleLowerCase();
      return sku && (skuOwners.get(sku)?.size || 0) > 1;
    });
    if (duplicateRemoteSku) {
      result.issues.push({ resource: "items", error: `El artículo "${name}" comparte SKU con otro artículo Loyverse.` });
      bump(result.counts, "pos_products_conflicts");
      continue;
    }
    const variablePrices = variants.map(({ value: variant }) => variantIsVariablePriced(variant));
    const prices = variants.map(({ value: variant }) => variantPrice(variant));
    if (prices.some((price, index) =>
      (price === null && !variablePrices[index]) || (price !== null && price < 0)
    )) {
      result.issues.push({ resource: "items", error: `El artículo "${name}" usa precio variable o no tiene precio fijo; permanece en el espejo.` });
      bump(result.counts, "pos_products_skipped");
      continue;
    }
    const fixedPrices = prices.filter((price): price is number => price !== null);
    const basePrice = fixedPrices.length ? Math.min(...fixedPrices) : 0;
    const mapping = readMapping(db, merchantId, "items", externalId);
    let productId = mapping?.local_entity === "product"
      ? Number((db.prepare("SELECT id FROM products WHERE id=?").get(mapping.local_id) as { id: number } | undefined)?.id)
      : NaN;
    if (!Number.isSafeInteger(productId) || productId < 1) {
      productId = NaN;
      const matchedProductIds = new Set<number>();
      let localSkuConflict = false;
      for (const { value: variant } of variants) {
        const sku = text(variant.sku);
        if (!sku) continue;
        const ids = productIdsForSku(db, sku);
        if (ids.length > 1) {
          result.issues.push({ resource: "items", error: `El SKU "${sku}" está duplicado en el catálogo local.` });
          localSkuConflict = true;
          break;
        }
        if (ids[0]) matchedProductIds.add(ids[0].product_id);
      }
      if (localSkuConflict) {
        bump(result.counts, "pos_products_conflicts");
        continue;
      }
      if (matchedProductIds.size > 1) {
        result.issues.push({ resource: "items", error: `Las variantes de "${name}" coinciden con artículos locales diferentes.` });
        bump(result.counts, "pos_products_conflicts");
        continue;
      }
      productId = [...matchedProductIds][0] ?? NaN;
    }
    let mappedUnit = value.sold_by_weight === true ? "kg" : "piece";
    if (Number.isSafeInteger(productId) && productId > 0) {
      const localProduct = db.prepare("SELECT unit_code AS unitCode FROM products WHERE id=?")
        .get(productId) as { unitCode?: string } | undefined;
      mappedUnit = localProduct?.unitCode || mappedUnit;
      if (value.sold_by_weight === true && mappedUnit !== "kg") {
        result.issues.push({
          resource: "items",
          error: `El artículo "${name}" se vende por peso y la regla de importación configurada usa kg; cambia su unidad local de ${mappedUnit} a kg antes de sincronizarlo.`
        });
        bump(result.counts, "pos_products_conflicts");
        continue;
      }
    } else if (value.sold_by_weight === true && getMeasurementUnit(mappedUnit)?.dimension !== "mass") {
      result.issues.push({
        resource: "items",
        error: `El artículo "${name}" se vende por peso. Configura una unidad base de masa antes de sincronizarlo.`
      });
      bump(result.counts, "pos_products_conflicts");
      continue;
    }
    if (value.sold_by_weight === true && Number.isSafeInteger(productId) && productId > 0) {
      const conflictingSku = variants.find(({ value: variant }) =>
        text(variant.sku) && productIdsForSku(db, text(variant.sku)).some((match) => match.product_id !== productId)
      );
      if (conflictingSku) {
        result.issues.push({
          resource: "items",
          error: `No se actualizó "${name}": una de sus variantes tiene un SKU asignado a otro artículo local.`
        });
        bump(result.counts, "pos_products_conflicts");
        continue;
      }
    }

    let categoryId: number | null = null;
    const categoryExternalId = text(value.category_id);
    if (categoryExternalId) {
      const categoryMapping = readMapping(db, merchantId, "categories", categoryExternalId);
      if (categoryMapping?.local_entity === "category") categoryId = categoryMapping.local_id;
    }
    const trackStock = value.track_stock === false ? 0 : 1;
    const variantExternalIds = new Set(variants.map((variant) => variant.externalId));
    const hasInvalidStock = trackStock === 1 && inventory.some(({ value: level }) => {
      const stock = numberValue(level.in_stock);
      return variantExternalIds.has(text(level.variant_id)) &&
        stock !== null && !isValidQuantity(stock, mappedUnit);
    });
    if (hasInvalidStock) {
      result.issues.push({ resource: "items", error: `El artículo "${name}" tiene existencias que no son válidas para su unidad local ${mappedUnit}; permanece en el espejo.` });
      bump(result.counts, "pos_products_conflicts");
      continue;
    }
    const now = new Date().toISOString();
    let legacySkuToMigrate = "";
    let hadLocalVariants = false;
    if (!Number.isSafeInteger(productId) || productId < 1) {
      const firstSku = variants.length === 1 ? text(variants[0].value.sku) : "";
      const insert = db.prepare(`
        INSERT INTO products(name,sku,price,track_stock,category_id,unit_code,color1,color2,stock,active,created_at)
        VALUES(?,?,?,?,?,?,'#d9e4cf','#91a783',0,1,?)
      `).run(name, firstSku, basePrice, trackStock, categoryId, mappedUnit, now);
      productId = Number(insert.lastInsertRowid);
      bump(result.counts, "pos_products_created");
    } else {
      const existing = db.prepare("SELECT id,sku FROM products WHERE id=?").get(productId) as
        { id: number; sku: string } | undefined;
      if (!existing) {
        result.issues.push({ resource: "items", error: `No se encontró el artículo local asociado a "${name}".` });
        bump(result.counts, "pos_products_conflicts");
        continue;
      }
      const localVariantCount = (db.prepare("SELECT COUNT(*) AS count FROM product_variants WHERE product_id=?")
        .get(productId) as { count: number }).count;
      const useVariants = variants.length > 1 || localVariantCount > 0;
      hadLocalVariants = localVariantCount > 0;
      legacySkuToMigrate = existing.sku;
      const incomingSkus = new Set(variants.map(({ value: variant }) => text(variant.sku).toLocaleLowerCase()).filter(Boolean));
      if (useVariants && existing.sku && !incomingSkus.has(existing.sku.toLocaleLowerCase())) {
        result.issues.push({ resource: "items", error: `No se actualizó "${name}": su SKU local no está entre las variantes de Loyverse.` });
        bump(result.counts, "pos_products_conflicts");
        continue;
      }
      const productSku = useVariants ? "" : text(variants[0].value.sku);
      db.prepare(`
        UPDATE products SET name=?,sku=?,price=?,track_stock=?,category_id=COALESCE(?,category_id) WHERE id=?
      `).run(name, productSku, basePrice, trackStock, categoryId, productId);
      bump(result.counts, "pos_products_updated");
    }

    const currentVariants = db.prepare("SELECT id,sku,name FROM product_variants WHERE product_id=?")
      .all(productId) as Array<{ id: number; sku: string; name: string }>;
    const useVariants = variants.length > 1 || currentVariants.length > 0;
    db.prepare("UPDATE products SET variable_price=? WHERE id=?")
      .run(!useVariants && variablePrices[0] ? 1 : 0, productId);
    let migrationTargetVariantId: number | null = null;
    if (useVariants) {
      const productSku = (db.prepare("SELECT sku FROM products WHERE id=?").get(productId) as { sku: string }).sku;
      if (productSku) {
        const matchingIncoming = variants.find(({ value: variant }) =>
          text(variant.sku).toLocaleLowerCase() === productSku.toLocaleLowerCase()
        );
        if (!matchingIncoming) {
          result.issues.push({ resource: "items", error: `No se convirtió "${name}" a variantes para conservar su SKU local.` });
          bump(result.counts, "pos_products_conflicts");
          continue;
        }
      }
      db.prepare("UPDATE products SET sku='' WHERE id=?").run(productId);
      for (let index = 0; index < variants.length; index += 1) {
        const { externalId: variantExternalId, value: variant } = variants[index];
        const sku = text(variant.sku);
        const nameForVariant = variantName(variant) || (variants.length === 1 ? "General" : `Variante ${index + 1}`);
        const priceAdjustment = prices[index] === null ? 0 : prices[index]! - basePrice;
        const variantMapping = readMapping(db, merchantId, "variants", variantExternalId);
        let variantId = variantMapping?.local_entity === "variant"
          ? Number((db.prepare("SELECT id FROM product_variants WHERE id=? AND product_id=?")
            .get(variantMapping.local_id, productId) as { id: number } | undefined)?.id)
          : NaN;
        if (!Number.isSafeInteger(variantId) || variantId < 1) {
          const skuMatch = sku ? db.prepare(`
            SELECT id FROM product_variants
            WHERE product_id=? AND trim(sku)<>'' AND LOWER(trim(sku))=LOWER(trim(?))
          `).get(productId, sku) as { id: number } | undefined : undefined;
          variantId = skuMatch?.id ?? NaN;
        }
        if (!Number.isSafeInteger(variantId) || variantId < 1) {
          const nameMatch = db.prepare("SELECT id FROM product_variants WHERE product_id=? AND name=? COLLATE NOCASE")
            .get(productId, nameForVariant) as { id: number } | undefined;
          variantId = nameMatch?.id ?? NaN;
        }
        if (!Number.isSafeInteger(variantId) || variantId < 1) {
          const inserted = db.prepare(`
            INSERT INTO product_variants(product_id,name,sku,price_adjustment,variable_price,stock,active,created_at)
            VALUES(?,?,?,?,?,0,1,?)
          `).run(productId, nameForVariant, sku, priceAdjustment, variablePrices[index] ? 1 : 0, now);
          variantId = Number(inserted.lastInsertRowid);
          bump(result.counts, "pos_variants_created");
        } else {
          db.prepare("UPDATE product_variants SET name=?,sku=?,price_adjustment=?,variable_price=? WHERE id=?")
            .run(nameForVariant, sku, priceAdjustment, variablePrices[index] ? 1 : 0, variantId);
          bump(result.counts, "pos_variants_updated");
        }
        if (legacySkuToMigrate && !hadLocalVariants &&
          sku.toLocaleLowerCase() === legacySkuToMigrate.toLocaleLowerCase()) {
          migrationTargetVariantId = variantId;
        }
        saveMapping(db, merchantId, "variants", variantExternalId, "variant", variantId);
      }
      if (migrationTargetVariantId !== null) {
        const stockRows = db.prepare("SELECT store_id,quantity FROM store_stock WHERE product_id=?")
          .all(productId) as Array<{ store_id: number; quantity: number }>;
        const moveStock = db.prepare(`
          INSERT INTO variant_stock(variant_id,store_id,quantity) VALUES(?,?,?)
          ON CONFLICT(variant_id,store_id) DO UPDATE SET quantity=variant_stock.quantity+excluded.quantity
        `);
        for (const row of stockRows) moveStock.run(migrationTargetVariantId, row.store_id, row.quantity);
        db.prepare("UPDATE store_stock SET quantity=0 WHERE product_id=?").run(productId);
      }
    } else {
      saveMapping(db, merchantId, "variants", variants[0].externalId, "product", productId);
    }
    saveMapping(db, merchantId, "items", externalId, "product", productId);
  }
}

function projectInventory(
  db: DatabaseSync,
  merchantId: string,
  inventory: Array<{ externalId: string; value: JsonRecord }>,
  deletedStoreIds: ReadonlySet<string>,
  deletedVariantIds: ReadonlySet<string>,
  result: LoyverseProjectionResult
) {
  for (const { externalId, value } of inventory) {
    const variantId = text(value.variant_id);
    const storeId = text(value.store_id);
    if (deletedStoreIds.has(storeId) || deletedVariantIds.has(variantId)) {
      bump(result.counts, "pos_stock_skipped");
      continue;
    }
    const stock = numberValue(value.in_stock);
    const variantMapping = readMapping(db, merchantId, "variants", variantId);
    const storeMapping = readMapping(db, merchantId, "stores", storeId);
    if (!variantMapping || !storeMapping || storeMapping.local_entity !== "store" || stock === null || stock < 0) {
      bump(result.counts, "pos_stock_skipped");
      continue;
    }
    const localStoreId = storeMapping.local_id;
    if (variantMapping.local_entity === "product") {
      const productId = variantMapping.local_id;
      const product = db.prepare("SELECT track_stock,active,unit_code AS unitCode FROM products WHERE id=?").get(productId) as
        { track_stock: number; active: number; unitCode: string } | undefined;
      if (!product || product.track_stock !== 1 || product.active !== 1) continue;
      if (!isValidQuantity(stock, product.unitCode)) {
        result.issues.push({ resource: "inventory_levels", error: `El inventario ${externalId} no es válido para la unidad ${product.unitCode}.` });
        bump(result.counts, "pos_stock_skipped");
        continue;
      }
      const previous = db.prepare("SELECT quantity FROM store_stock WHERE product_id=? AND store_id=?")
        .get(productId, localStoreId) as { quantity: number } | undefined;
      db.prepare(`
        INSERT INTO store_stock(product_id,store_id,quantity) VALUES(?,?,?)
        ON CONFLICT(product_id,store_id) DO UPDATE SET quantity=excluded.quantity
      `).run(productId, localStoreId, stock);
      if ((previous?.quantity ?? 0) !== stock) {
        insertInventoryMovement(db, {
          productId, storeId: localStoreId,
          movementType: stock > (previous?.quantity ?? 0) ? "adjustment_in" : "adjustment_out",
          quantity: stock - (previous?.quantity ?? 0), reason: "Sincronización de inventario Loyverse",
          userId: null, createdAt: new Date().toISOString(), unitCode: product.unitCode
        });
      }
      bump(result.counts, "pos_stock_updated");
    } else if (variantMapping.local_entity === "variant") {
      const variant = db.prepare(`
        SELECT v.id,v.product_id,v.name,p.track_stock,p.unit_code AS unitCode,p.active AS product_active,v.active AS variant_active FROM product_variants v
        JOIN products p ON p.id=v.product_id WHERE v.id=?
      `).get(variantMapping.local_id) as {
        id: number; product_id: number; name: string; track_stock: number; unitCode: string; product_active: number; variant_active: number;
      } | undefined;
      if (!variant || variant.track_stock !== 1 || variant.product_active !== 1 || variant.variant_active !== 1) continue;
      if (!isValidQuantity(stock, variant.unitCode)) {
        result.issues.push({ resource: "inventory_levels", error: `El inventario ${externalId} no es válido para la unidad ${variant.unitCode}.` });
        bump(result.counts, "pos_stock_skipped");
        continue;
      }
      const previous = db.prepare("SELECT quantity FROM variant_stock WHERE variant_id=? AND store_id=?")
        .get(variant.id, localStoreId) as { quantity: number } | undefined;
      db.prepare(`
        INSERT INTO variant_stock(variant_id,store_id,quantity) VALUES(?,?,?)
        ON CONFLICT(variant_id,store_id) DO UPDATE SET quantity=excluded.quantity
      `).run(variant.id, localStoreId, stock);
      if ((previous?.quantity ?? 0) !== stock) {
        insertInventoryMovement(db, {
          productId: variant.product_id, storeId: localStoreId,
          movementType: stock > (previous?.quantity ?? 0) ? "adjustment_in" : "adjustment_out",
          quantity: stock - (previous?.quantity ?? 0), reason: `Sincronización Loyverse: variante ${variant.id}`,
          userId: null, createdAt: new Date().toISOString(), unitCode: variant.unitCode, variantId: variant.id
        });
      }
      bump(result.counts, "pos_stock_updated");
    } else {
      bump(result.counts, "pos_stock_skipped");
    }
  }
}

export function projectLoyverseData(
  db: DatabaseSync,
  merchantId: string,
  userId: number,
  successfulResources: ReadonlySet<string>
): LoyverseProjectionResult {
  const result: LoyverseProjectionResult = { counts: {}, issues: [] };
  const items = successfulResources.has("items") ? readRecords(db, merchantId, "items") : [];
  const apiVariants = successfulResources.has("variants") ? readRecords(db, merchantId, "variants") : [];
  const categories = successfulResources.has("categories") ? readRecords(db, merchantId, "categories") : [];
  const stores = successfulResources.has("stores") ? readRecords(db, merchantId, "stores") : [];
  const inventory = successfulResources.has("inventory_levels") ? readRecords(db, merchantId, "inventory_levels") : [];
  const deletedStoreIds = new Set(stores.filter(({ value }) => Boolean(value.deleted_at)).map(({ externalId }) => externalId));
  const deletedVariantIds = new Set(apiVariants.filter(({ value }) => Boolean(value.deleted_at)).map(({ externalId }) => externalId));
  for (const { externalId, value } of items) {
    if (value.deleted_at) {
      for (const variant of buildItemVariants(value, externalId, apiVariants)) {
        deletedVariantIds.add(variant.externalId);
      }
    } else {
      const embeddedVariants = Array.isArray(value.variants) ? value.variants : [];
      for (const candidate of embeddedVariants) {
        const variant = asRecord(candidate);
        const id = text(variant?.variant_id) || text(variant?.id);
        if (id && variant?.deleted_at) deletedVariantIds.add(id);
      }
    }
  }

  runTransaction(db, () => {
    if (successfulResources.has("categories")) projectCategories(db, merchantId, categories, result);
    if (successfulResources.has("stores")) projectStores(db, merchantId, userId, stores, result);
    if (successfulResources.has("items")) projectItems(db, merchantId, items, apiVariants, inventory, result);
    if (successfulResources.has("inventory_levels") && successfulResources.has("stores") &&
      successfulResources.has("items")) {
      projectInventory(db, merchantId, inventory, deletedStoreIds, deletedVariantIds, result);
    }
  });
  return result;
}
