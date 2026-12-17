import "dotenv/config";
import { DatabaseSync } from "node:sqlite";
import { Pool } from "pg";
import path from "node:path";

const databaseUrl = process.env.POS_DATABASE_URL;
if (!databaseUrl) {
  throw new Error("POS_DATABASE_URL no está configurado. Añádelo al archivo .env de la raíz del proyecto (no solo a .env.example) o defínelo en el entorno del proceso.");
}

const sqlite = new DatabaseSync(path.resolve(process.cwd(), "server", "pos.sqlite"));
const pool = new Pool({ connectionString: databaseUrl });
const tableRows = sqlite.prepare(
  "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
).all() as Array<{ name: string }>;

const client = await pool.connect();
try {
  const mismatches: string[] = [];
  for (const { name } of tableRows) {
    const escaped = `"${name.replace(/"/g, '""')}"`;
    const sqliteCount = (sqlite.prepare(
      `SELECT COUNT(*) AS count FROM ${escaped}`,
    ).get() as { count: number }).count;
    const postgresCount = Number((await client.query(
      `SELECT COUNT(*) AS count FROM ${escaped}`,
    )).rows[0].count);
    if (sqliteCount !== postgresCount) mismatches.push(`${name}:${sqliteCount}/${postgresCount}`);
  }
  if (mismatches.length) throw new Error(`Diferencias: ${mismatches.join(", ")}`);
  console.log(JSON.stringify({ ok: true, tables: tableRows.length, mismatchCount: 0 }, null, 2));
} finally {
  client.release();
  await pool.end();
  sqlite.close();
}
