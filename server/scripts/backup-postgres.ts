import "dotenv/config";
import { createWriteStream } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupDir = path.resolve(process.cwd(), "server", "backups");
await mkdir(backupDir, { recursive: true });
const target = path.resolve(backupDir, `postgres-${stamp}.sql`);

await new Promise<void>((resolve, reject) => {
  const dump = spawn("docker", [
    "exec", "lloydverse-postgres",
    "pg_dump", "-U", "lloydverse", "-d", "lloydverse",
    "--clean", "--if-exists", "--no-owner", "--no-privileges",
  ], { stdio: ["ignore", "pipe", "inherit"] });
  const output = createWriteStream(target, { flags: "wx" });
  dump.stdout.pipe(output);
  dump.on("error", reject);
  dump.on("close", (code) => {
    if (code === 0) resolve();
    else reject(new Error(`pg_dump terminó con código ${code}`));
  });
});

const info = await stat(target);
console.log(JSON.stringify({ ok: true, backup: target, bytes: info.size }, null, 2));
