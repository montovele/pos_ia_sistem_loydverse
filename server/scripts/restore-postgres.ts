import "dotenv/config";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";

const file = process.argv[2];
if (!file) throw new Error("Uso: npm run db:restore:postgres -- <archivo.sql>");

const sql = await readFile(file);
await new Promise<void>((resolve, reject) => {
  const restore = spawn("docker", [
    "exec", "-i", "lloydverse-postgres",
    "psql", "-v", "ON_ERROR_STOP=1", "-U", "lloydverse", "-d", "lloydverse",
  ], { stdio: ["pipe", "inherit", "inherit"] });
  restore.stdin.end(sql);
  restore.on("error", reject);
  restore.on("close", (code) => {
    if (code === 0) resolve();
    else reject(new Error(`psql terminó con código ${code}`));
  });
});

console.log(JSON.stringify({ ok: true, restored: file }, null, 2));
