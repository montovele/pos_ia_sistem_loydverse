import type { DatabaseSync } from "node:sqlite";

type DemoCatalogDatabase = Pick<DatabaseSync, "prepare">;

export const demoCatalogItems = [
  { name: "Espresso", sku: "DEMO-ESPRESSO", price: 2.5, category: "Coffee", color1: "#d8c2ad", color2: "#9d7356", stock: 42 },
  { name: "Americano", sku: "DEMO-AMERICANO", price: 3.25, category: "Coffee", color1: "#ded0bf", color2: "#9a7a60", stock: 38 },
  { name: "Cappuccino", sku: "DEMO-CAPPUCCINO", price: 4, category: "Coffee", color1: "#eee3d4", color2: "#b89a7c", stock: 30 },
  { name: "Iced Coffee", sku: "DEMO-ICED-COFFEE", price: 4.25, category: "Cold Drinks", color1: "#cbdce2", color2: "#7e9da7", stock: 24 },
  { name: "Iced Tea", sku: "DEMO-ICED-TEA", price: 3.5, category: "Cold Drinks", color1: "#e9d9b4", color2: "#c69b54", stock: 35 },
  { name: "Orange Juice", sku: "DEMO-ORANGE-JUICE", price: 4, category: "Cold Drinks", color1: "#f5c47e", color2: "#dc8a3a", stock: 20 },
  { name: "Croissant", sku: "DEMO-CROISSANT", price: 3.75, category: "Food", color1: "#edc88d", color2: "#b67d3e", stock: 18 },
  { name: "Avocado Toast", sku: "DEMO-AVOCADO-TOAST", price: 7.5, category: "Food", color1: "#bcd1a3", color2: "#708c50", stock: 16 },
  { name: "Cheesecake", sku: "DEMO-CHEESECAKE", price: 5.5, category: "Desserts", color1: "#e9dcc0", color2: "#bd9c70", stock: 12 },
  { name: "Chocolate Cake", sku: "DEMO-CHOCOLATE-CAKE", price: 5.75, category: "Desserts", color1: "#bda799", color2: "#73584c", stock: 10 },
  { name: "Cookie", sku: "DEMO-COOKIE", price: 2.25, category: "Desserts", color1: "#d9b98a", color2: "#986338", stock: 40 }
] as const;

export function ensureDemoCatalogForAccount(
  db: DemoCatalogDatabase,
  accountId: number,
  storeId: number,
  createdAt: string
) {
  const existingDemoProducts = db.prepare(`
    SELECT COUNT(*) AS count FROM products WHERE account_id=? AND is_demo=1
  `).get(accountId) as { count: number };
  if (existingDemoProducts.count === 0) {
    seedDemoCatalogForAccount(db, accountId, storeId, createdAt);
  }
}

export function seedDemoCatalogForAccount(
  db: DemoCatalogDatabase,
  accountId: number,
  storeId: number,
  createdAt: string
) {
  const insertCategory = db.prepare(`
    INSERT OR IGNORE INTO categories(name,account_id) VALUES(?,?)
  `);
  const findCategory = db.prepare(`
    SELECT id FROM categories WHERE name=? COLLATE NOCASE AND account_id=?
  `);
  const insertProduct = db.prepare(`
    INSERT INTO products(name,sku,price,category_id,color1,color2,stock,created_at,account_id,is_demo)
    VALUES(?,?,?,?,?,?,?,?,?,1)
  `);
  const findProduct = db.prepare(`
    SELECT id FROM products WHERE account_id=? AND is_demo=1 AND sku=? COLLATE NOCASE
  `);
  const insertStoreStock = db.prepare(`
    INSERT OR IGNORE INTO store_stock(product_id,store_id,quantity) VALUES(?,?,?)
  `);

  for (const item of demoCatalogItems) {
    insertCategory.run(item.category, accountId);
    const category = findCategory.get(item.category, accountId) as { id: number } | undefined;
    if (!category) throw new Error(`No se pudo crear la categoría demo "${item.category}".`);

    let product = findProduct.get(accountId, item.sku) as { id: number } | undefined;
    if (!product) {
      const result = insertProduct.run(
        item.name, item.sku, item.price, category.id, item.color1, item.color2, item.stock, createdAt, accountId
      );
      product = { id: Number(result.lastInsertRowid) };
    }
    insertStoreStock.run(product.id, storeId, item.stock);
  }
}

export function archiveDemoProducts(db: DemoCatalogDatabase, accountId: number | null) {
  const result = accountId === null
    ? db.prepare("UPDATE products SET active=0 WHERE account_id IS NULL AND is_demo=1 AND active=1").run()
    : db.prepare("UPDATE products SET active=0 WHERE account_id=? AND is_demo=1 AND active=1").run(accountId);
  return Number(result.changes);
}
