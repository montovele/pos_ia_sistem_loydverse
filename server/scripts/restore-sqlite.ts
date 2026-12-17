import "dotenv/config";
import { copyFile, stat } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const source = process.argv[2];
if (!source) throw new Error("Uso: npm run db:restore:sqlite -- <archivo.sqlite>");

const backupPath = path.resolve(process.cwd(), source);
const targetPath = path.resolve(process.cwd(), "server", "pos.sqlite");
const info = await stat(backupPath);
if (!info.isFile()) throw new Error("El respaldo indicado no es un archivo.");

const database = new DatabaseSync(backupPath, { readOnly: true });
try {
  const integrity = database.prepare("PRAGMA integrity_check").get() as { integrity_check?: string };
  if (integrity.integrity_check !== "ok") {
    throw new Error("El respaldo SQLite no supera integrity_check.");
  }
} finally {
  database.close();
}

await copyFile(backupPath, targetPath);

console.log(JSON.stringify({
  ok: true,
  backup: backupPath,
  target: targetPath
}, null, 2));
