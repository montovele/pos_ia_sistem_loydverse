import "dotenv/config";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { Pool } from "pg";
import path from "node:path";

const databaseUrl = process.env.POS_DATABASE_URL;
if (!databaseUrl) {
  throw new Error("POS_DATABASE_URL no está configurado. Añádelo al archivo .env de la raíz del proyecto (no solo a .env.example) o defínelo en el entorno del proceso.");
}

const sqlitePath = path.resolve(process.cwd(), "server", "pos.sqlite");
const sqlite = new DatabaseSync(sqlitePath);
sqlite.exec("PRAGMA foreign_keys=OFF");

const pool = new Pool({ connectionString: databaseUrl });
const client = await pool.connect();

function quoteIdentifier(value: string) {
  return `"${value.replace(/"/g, '""')}"`;
}

function tableExists(name: string) {
  return sqlite.prepare(
    "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
  ).get(name) !== undefined;
}

function transformSqliteSchema(sql: string) {
  let pg = sql
    .replace(/\bAUTOINCREMENT\b/gi, "")
    .replace(/\bINTEGER\s+PRIMARY\s+KEY\b/gi, "BIGSERIAL PRIMARY KEY")
    .replace(/\bINTEGER\b/gi, "BIGINT")
    .replace(/\bREAL\b/gi, "DOUBLE PRECISION");
  pg = pg.replace(/\s*COLLATE\s+\w+/gi, "");
  return pg;
}

function baselineSql(row: { name: string; sql: string }) {
  if (row.name !== "customers") return row.sql;
  return row.sql.replace(
    /^[ \t]*(?:customer_code|address|city|state|postal_code|country|note) TEXT NOT NULL DEFAULT '',\r?\n/gm,
    "",
  );
}

function tableDependencies(table: string) {
  const pragma = sqlite.prepare(`PRAGMA foreign_key_list(${quoteIdentifier(table)})`).all() as Array<{ table: string }>;
  return [...new Set(pragma.map((row) => row.table).filter((name) => tableExists(name)))];
}

const tableRows = sqlite.prepare(
  "SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
).all() as Array<{ name: string; sql: string }>;
const timeClockIndexRows = sqlite.prepare(
  "SELECT name, sql FROM sqlite_master WHERE type='index' AND tbl_name='time_clock_entries' AND sql IS NOT NULL ORDER BY name",
).all() as Array<{ name: string; sql: string }>;
const discountIndexRows = sqlite.prepare(`
  SELECT name, sql FROM sqlite_master
  WHERE type='index'
    AND tbl_name IN ('employee_pins','discounts','discount_store_assignments','sale_discount_usage')
    AND sql IS NOT NULL
  ORDER BY tbl_name,name
`).all() as Array<{ name: string; sql: string }>;
const inventoryCountIndexRows = sqlite.prepare(`
  SELECT name, sql FROM sqlite_master
  WHERE type='index'
    AND tbl_name IN ('inventory_count_sessions','inventory_count_lines')
    AND sql IS NOT NULL
  ORDER BY tbl_name,name
`).all() as Array<{ name: string; sql: string }>;
const customPaymentMethodIndexRows = sqlite.prepare(`
  SELECT name, sql FROM sqlite_master
  WHERE type='index'
    AND tbl_name IN ('custom_payment_methods','custom_payment_method_stores')
    AND sql IS NOT NULL
  ORDER BY tbl_name,name
`).all() as Array<{ name: string; sql: string }>;

const tables = new Map(tableRows.map((row) => [row.name, row]));
const ordered: string[] = [];
const visiting = new Set<string>();
const visited = new Set<string>();

function visit(name: string) {
  if (visited.has(name) || !tables.has(name)) return;
  if (visiting.has(name)) return;
  visiting.add(name);
  for (const dependency of tableDependencies(name)) visit(dependency);
  visiting.delete(name);
  visited.add(name);
  ordered.push(name);
}

for (const table of tables.keys()) visit(table);

try {
  await client.query("BEGIN");
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      checksum TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const discountTableNames = new Set([
    "employee_pins", "discounts", "discount_store_assignments", "sale_discount_usage"
  ]);
  const inventoryCountTableNames = new Set(["inventory_count_sessions", "inventory_count_lines"]);
  const customPaymentMethodTableNames = new Set(["custom_payment_methods", "custom_payment_method_stores"]);
  const baselineTables = tableRows.filter((row) =>
    row.name !== "time_clock_entries" &&
    !discountTableNames.has(row.name) &&
    !inventoryCountTableNames.has(row.name) &&
    !customPaymentMethodTableNames.has(row.name)
  );
  const baselineChecksum = crypto.createHash("sha256")
    .update(baselineTables.map((row) => `${row.name}\n${baselineSql(row)}`).join("\n"))
    .digest("hex");
  const baselineVersion = "001-sqlite-schema";
  const baselineMigration = await client.query(
    "SELECT checksum FROM schema_migrations WHERE version=$1",
    [baselineVersion],
  );

  if (baselineMigration.rowCount === 0) {
    for (const { name } of baselineTables) {
      const schema = tables.get(name);
      if (!schema?.sql) continue;
      await client.query(transformSqliteSchema(baselineSql({ name, sql: schema.sql })));
    }
    await client.query(
      "INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)",
      [baselineVersion, baselineChecksum],
    );
  } else if (baselineMigration.rows[0].checksum !== baselineChecksum) {
    throw new Error("La estructura SQLite cambió desde la migración registrada");
  }

  const timeClockTable = tables.get("time_clock_entries");
  if (!timeClockTable?.sql) throw new Error("No se encontró la tabla SQLite time_clock_entries");
  const timeClockChecksum = crypto.createHash("sha256")
    .update([timeClockTable.sql, ...timeClockIndexRows.map((row) => `${row.name}\n${row.sql}`)].join("\n"))
    .digest("hex");
  const timeClockVersion = "002-time-clock";
  const timeClockMigration = await client.query(
    "SELECT checksum FROM schema_migrations WHERE version=$1",
    [timeClockVersion],
  );
  if (timeClockMigration.rowCount === 0) {
    await client.query(transformSqliteSchema(timeClockTable.sql));
    for (const index of timeClockIndexRows) {
      await client.query(index.sql);
    }
    await client.query(
      "INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)",
      [timeClockVersion, timeClockChecksum],
    );
  } else if (timeClockMigration.rows[0].checksum !== timeClockChecksum) {
    throw new Error("La estructura de time_clock_entries cambió desde la migración registrada");
  }

  const discountTables = tableRows.filter((row) => discountTableNames.has(row.name));
  if (discountTables.length !== discountTableNames.size) {
    throw new Error("No se encontraron todas las tablas de descuentos en SQLite");
  }
  const discountChecksum = crypto.createHash("sha256")
    .update([
      ...discountTables.map((row) => `${row.name}\n${row.sql}`),
      ...discountIndexRows.map((row) => `${row.name}\n${row.sql}`)
    ].join("\n"))
    .digest("hex");
  const discountVersion = "003-discounts";
  const discountMigration = await client.query(
    "SELECT checksum FROM schema_migrations WHERE version=$1",
    [discountVersion],
  );
  if (discountMigration.rowCount === 0) {
    const discountTableSet = new Set(discountTables.map((row) => row.name));
    for (const name of ordered.filter((tableName) => discountTableSet.has(tableName))) {
      const schema = tables.get(name);
      if (!schema?.sql) continue;
      await client.query(transformSqliteSchema(schema.sql));
    }
    for (const index of discountIndexRows) {
      await client.query(index.sql);
    }
    await client.query(
      "INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)",
      [discountVersion, discountChecksum],
    );
  } else if (discountMigration.rows[0].checksum !== discountChecksum) {
    throw new Error("La estructura de descuentos cambió desde la migración registrada");
  }

  const inventoryCountTables = tableRows.filter((row) => inventoryCountTableNames.has(row.name));
  if (inventoryCountTables.length !== inventoryCountTableNames.size) {
    throw new Error("No se encontraron todas las tablas de recuento de inventario en SQLite");
  }
  const inventoryCountChecksum = crypto.createHash("sha256")
    .update([
      ...inventoryCountTables.map((row) => `${row.name}\n${row.sql}`),
      ...inventoryCountIndexRows.map((row) => `${row.name}\n${row.sql}`)
    ].join("\n"))
    .digest("hex");
  const inventoryCountVersion = "004-inventory-counts";
  const inventoryCountMigration = await client.query(
    "SELECT checksum FROM schema_migrations WHERE version=$1",
    [inventoryCountVersion],
  );
  if (inventoryCountMigration.rowCount === 0) {
    const inventoryCountTableSet = new Set(inventoryCountTables.map((row) => row.name));
    for (const name of ordered.filter((tableName) => inventoryCountTableSet.has(tableName))) {
      const schema = tables.get(name);
      if (!schema?.sql) continue;
      await client.query(transformSqliteSchema(schema.sql));
    }
    for (const index of inventoryCountIndexRows) {
      await client.query(index.sql);
    }
    await client.query(
      "INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)",
      [inventoryCountVersion, inventoryCountChecksum],
    );
  } else if (inventoryCountMigration.rows[0].checksum !== inventoryCountChecksum) {
    throw new Error("La estructura de recuentos de inventario cambió desde la migración registrada");
  }

  const customerProfileStatements = [
    "ALTER TABLE customers ADD COLUMN IF NOT EXISTS customer_code TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE customers ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE customers ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE customers ADD COLUMN IF NOT EXISTS state TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE customers ADD COLUMN IF NOT EXISTS postal_code TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE customers ADD COLUMN IF NOT EXISTS country TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE customers ADD COLUMN IF NOT EXISTS note TEXT NOT NULL DEFAULT ''",
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_active_code ON customers (LOWER(customer_code)) WHERE active=1 AND customer_code<>''"
  ];
  const customerProfileVersion = "005-customer-profiles";
  const customerProfileChecksum = crypto.createHash("sha256")
    .update(customerProfileStatements.join("\n"))
    .digest("hex");
  const customerProfileMigration = await client.query(
    "SELECT checksum FROM schema_migrations WHERE version=$1",
    [customerProfileVersion],
  );
  if (customerProfileMigration.rowCount === 0) {
    for (const statement of customerProfileStatements) {
      await client.query(statement);
    }
    await client.query(
      "INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)",
      [customerProfileVersion, customerProfileChecksum],
    );
  } else if (customerProfileMigration.rows[0].checksum !== customerProfileChecksum) {
    throw new Error("La estructura de perfiles de clientes cambió desde la migración registrada");
  }

  const customPaymentMethodTables = tableRows.filter((row) => customPaymentMethodTableNames.has(row.name));
  if (customPaymentMethodTables.length !== customPaymentMethodTableNames.size) {
    throw new Error("No se encontraron todas las tablas de métodos de pago personalizados en SQLite");
  }
  const customPaymentMethodChecksum = crypto.createHash("sha256")
    .update([
      ...customPaymentMethodTables.map((row) => `${row.name}\n${row.sql}`),
      ...customPaymentMethodIndexRows.map((row) => `${row.name}\n${row.sql}`)
    ].join("\n"))
    .digest("hex");
  const customPaymentMethodVersion = "006-custom-payment-methods";
  const customPaymentMethodMigration = await client.query(
    "SELECT checksum FROM schema_migrations WHERE version=$1",
    [customPaymentMethodVersion],
  );
  if (customPaymentMethodMigration.rowCount === 0) {
    for (const name of ordered.filter((tableName) => customPaymentMethodTableNames.has(tableName))) {
      const schema = tables.get(name);
      if (!schema?.sql) continue;
      await client.query(transformSqliteSchema(schema.sql));
    }
    for (const index of customPaymentMethodIndexRows) {
      await client.query(index.sql);
    }
    await client.query(
      "INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)",
      [customPaymentMethodVersion, customPaymentMethodChecksum],
    );
  } else if (customPaymentMethodMigration.rows[0].checksum !== customPaymentMethodChecksum) {
    throw new Error("La estructura de métodos de pago personalizados cambió desde la migración registrada");
  }

  for (const name of ordered) {
    const columns = sqlite.prepare(`PRAGMA table_info(${quoteIdentifier(name)})`).all() as Array<{ name: string }>;
    if (columns.length === 0) continue;
    const rows = sqlite.prepare(`SELECT * FROM ${quoteIdentifier(name)}`).all();
    for (const row of rows) {
      const names = Object.keys(row);
      const placeholders = names.map((_name, index) => `$${index + 1}`).join(",");
      await client.query(
        `INSERT INTO ${quoteIdentifier(name)} (${names.map(quoteIdentifier).join(",")}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
        names.map((columnName) => (row as Record<string, unknown>)[columnName]),
      );
    }

    for (const column of columns) {
      const sequenceName = await client.query(
        "SELECT pg_get_serial_sequence($1,$2) AS sequence",
        [name, column.name],
      );
      if (!sequenceName.rows[0]?.sequence) continue;
      await client.query(
        `SELECT setval($1, COALESCE((SELECT MAX(${quoteIdentifier(column.name)}) FROM ${quoteIdentifier(name)}), 1), EXISTS (SELECT 1 FROM ${quoteIdentifier(name)}))`,
        [sequenceName.rows[0].sequence],
      );
    }
  }

  await client.query("COMMIT");

  const verification: Array<{ table: string; sqlite: number; postgres: number }> = [];
  for (const name of ordered) {
    const sqliteCount = (sqlite.prepare(
      `SELECT COUNT(*) AS count FROM ${quoteIdentifier(name)}`,
    ).get() as { count: number }).count;
    const postgresCount = Number((await client.query(
      `SELECT COUNT(*) AS count FROM ${quoteIdentifier(name)}`,
    )).rows[0].count);
    if (sqliteCount !== postgresCount) {
      throw new Error(`Conteo distinto en ${name}: SQLite=${sqliteCount}, PostgreSQL=${postgresCount}`);
    }
    verification.push({ table: name, sqlite: sqliteCount, postgres: postgresCount });
  }

  console.log(JSON.stringify({
    ok: true,
    migrations: [baselineVersion, timeClockVersion, discountVersion, customerProfileVersion, customPaymentMethodVersion],
    sqlite: sqlitePath,
    tables: verification.length,
    verification
  }, null, 2));
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
  sqlite.close();
}
