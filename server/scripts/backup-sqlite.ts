import "dotenv/config";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { backup, DatabaseSync } from "node:sqlite";

const root = process.cwd();
const source = path.resolve(root, "server", "pos.sqlite");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupDir = path.resolve(root, "server", "backups");
const target = path.resolve(backupDir, `pos-${stamp}.sqlite`);
const temporaryTarget = `${target}.tmp`;

await mkdir(backupDir, { recursive: true });
try {
  const database = new DatabaseSync(source, { readOnly: true });
  try {
    await backup(database, temporaryTarget);
  } finally {
    database.close();
  }
  const validation = new DatabaseSync(temporaryTarget, { readOnly: true });
  try {
    const checks = validation.prepare("PRAGMA integrity_check").all() as Array<{ integrity_check: string }>;
    if (checks.length !== 1 || checks[0].integrity_check !== "ok") {
      throw new Error("La copia SQLite no superó integrity_check.");
    }
  } finally {
    validation.close();
  }
  await rename(temporaryTarget, target);
} catch (error) {
  await rm(temporaryTarget, { force: true });
  throw error;
}
const info = await stat(target);

console.log(JSON.stringify({
  ok: true,
  source,
  backup: target,
  bytes: info.size
}, null, 2));
