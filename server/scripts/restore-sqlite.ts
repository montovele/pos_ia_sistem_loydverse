import { mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { backup, DatabaseSync } from "node:sqlite";

const source = process.argv[2];
const applyRestore = process.argv.includes("--apply");
const unexpectedArguments = process.argv.slice(3).filter((argument) => argument !== "--apply");
if (!source || unexpectedArguments.length > 0) {
  throw new Error("Uso: npm run db:restore:sqlite -- <archivo.sqlite> [--apply]");
}
if (applyRestore && process.env.POS_RESTORE_CONFIRM !== "replace-pos-database") {
  throw new Error("Para aplicar la restauración, detén el servidor y define POS_RESTORE_CONFIRM=replace-pos-database.");
}

const root = process.cwd();
const backupPath = path.resolve(root, source);
const targetPath = path.resolve(root, "server", "pos.sqlite");
const backupDir = path.resolve(root, "server", "backups");
const stagingPath = path.resolve(path.dirname(targetPath), `.pos-restore-${randomUUID()}.sqlite`);
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const rollbackPath = path.resolve(backupDir, `pos-pre-restore-${stamp}.sqlite`);

async function assertDatabaseIntegrity(databasePath: string) {
  const database = new DatabaseSync(databasePath, { readOnly: true });
  try {
    const checks = database.prepare("PRAGMA integrity_check").all() as Array<{ integrity_check: string }>;
    if (checks.length !== 1 || checks[0].integrity_check !== "ok") {
      throw new Error(`La base SQLite no superó integrity_check: ${databasePath}`);
    }
  } finally {
    database.close();
  }
}

const sourceInfo = await stat(backupPath);
if (!sourceInfo.isFile()) throw new Error("El respaldo indicado no es un archivo.");
try {
  const sourceDatabase = new DatabaseSync(backupPath, { readOnly: true });
  try {
    await backup(sourceDatabase, stagingPath);
  } finally {
    sourceDatabase.close();
  }
  await assertDatabaseIntegrity(stagingPath);
  if (!applyRestore) {
    console.log(JSON.stringify({
      ok: true,
      validated: true,
      restore_applied: false,
      backup: backupPath,
      target: targetPath
    }, null, 2));
  } else {
    const targetInfo = await stat(targetPath);
    if (!targetInfo.isFile()) throw new Error("No existe la base SQLite destino que se va a reemplazar.");
    await mkdir(backupDir, { recursive: true });
    const currentDatabase = new DatabaseSync(targetPath, { readOnly: true });
    try {
      await backup(currentDatabase, rollbackPath);
    } finally {
      currentDatabase.close();
    }
    await assertDatabaseIntegrity(rollbackPath);

    try {
      const stagedDatabase = new DatabaseSync(stagingPath, { readOnly: true });
      try {
        await backup(stagedDatabase, targetPath);
      } finally {
        stagedDatabase.close();
      }
      await assertDatabaseIntegrity(targetPath);
    } catch (restoreError) {
      try {
        const rollbackDatabase = new DatabaseSync(rollbackPath, { readOnly: true });
        try {
          await backup(rollbackDatabase, targetPath);
        } finally {
          rollbackDatabase.close();
        }
        await assertDatabaseIntegrity(targetPath);
      } catch (rollbackError) {
        throw new AggregateError(
          [restoreError, rollbackError],
          `Falló la restauración y también la recuperación. Conserva el respaldo anterior: ${rollbackPath}`
        );
      }
      throw restoreError;
    }

    console.log(JSON.stringify({
      ok: true,
      validated: true,
      restore_applied: true,
      backup: backupPath,
      target: targetPath,
      rollback_backup: rollbackPath
    }, null, 2));
  }
} finally {
  await rm(stagingPath, { force: true });
}
