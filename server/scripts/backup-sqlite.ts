import "dotenv/config";
import { copyFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const source = path.resolve(root, "server", "pos.sqlite");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupDir = path.resolve(root, "server", "backups");
const target = path.resolve(backupDir, `pos-${stamp}.sqlite`);

await mkdir(backupDir, { recursive: true });
await copyFile(source, target);
const info = await stat(target);

console.log(JSON.stringify({
  ok: true,
  source,
  backup: target,
  bytes: info.size
}, null, 2));
