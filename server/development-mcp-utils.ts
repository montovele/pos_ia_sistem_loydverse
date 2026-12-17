import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, readFile, readdir, realpath, stat, writeFile } from "node:fs/promises";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";

const allowedExtensions = new Set([".css", ".html", ".js", ".json", ".md", ".ts", ".vue"]);
const allowedRootDocuments = new Set(["README.md"]);
const deniedSegments = new Set([".git", "backups", "dist", "node_modules", "print_pos", "releases"]);
const maximumFileBytes = 1_000_000;
const maximumSearchBytes = 25_000_000;

function isWithinRoot(root: string, target: string) {
  const pathFromRoot = relative(root, target);
  return pathFromRoot === "" ||
    (pathFromRoot !== ".." && !pathFromRoot.startsWith(`..${sep}`) && !isAbsolute(pathFromRoot));
}

export function normalizeDevelopmentPath(value: string) {
  if (!value.trim() || value.includes("\0")) throw new Error("A relative workspace path is required.");
  const normalized = value.replaceAll("\\", "/");
  if (normalized.startsWith("/") || /^[a-z]:/i.test(normalized)) {
    throw new Error("Absolute paths are not allowed.");
  }
  const segments = normalized.split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === ".." || segment.startsWith("."))) {
    throw new Error("Hidden, empty, and parent path segments are not allowed.");
  }
  if (segments.some((segment) => deniedSegments.has(segment.toLocaleLowerCase()))) {
    throw new Error("This workspace path is excluded from development-agent access.");
  }
  const isSourcePath = segments[0] === "src" || segments[0] === "server";
  const isRootReadme = segments.length === 1 && allowedRootDocuments.has(segments[0]);
  if (!isSourcePath && !isRootReadme) {
    throw new Error("Only src/, server/, and README.md are available to the development agent.");
  }
  if (!allowedExtensions.has(extname(segments[segments.length - 1]).toLocaleLowerCase())) {
    throw new Error("This file type is not available to the development agent.");
  }
  return segments.join("/");
}

export async function resolveDevelopmentFile(workspaceRoot: string, value: string, mustExist = true) {
  const normalized = normalizeDevelopmentPath(value);
  const root = await realpath(workspaceRoot);
  const candidate = resolve(root, normalized);
  if (!isWithinRoot(root, candidate)) throw new Error("The requested path is outside the workspace.");

  const parentPath = await realpath(resolve(candidate, ".."));
  if (!isWithinRoot(root, parentPath)) throw new Error("The requested path resolves outside the workspace.");

  if (mustExist) {
    const filePath = await realpath(candidate);
    if (!isWithinRoot(root, filePath)) throw new Error("The requested file resolves outside the workspace.");
    const fileStats = await stat(filePath);
    if (!fileStats.isFile()) throw new Error("The requested path is not a file.");
    if (fileStats.size > maximumFileBytes) throw new Error("Files larger than 1 MB are not available.");
    return { normalized, filePath };
  }

  try {
    const fileStats = await lstat(candidate);
    if (fileStats.isSymbolicLink()) throw new Error("Symbolic links cannot be modified.");
    if (!fileStats.isFile()) throw new Error("The requested path is not a file.");
    if (fileStats.size > maximumFileBytes) throw new Error("Files larger than 1 MB cannot be modified.");
  } catch (error) {
    if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
  }
  return { normalized, filePath: candidate };
}

async function collectFiles(workspaceRoot: string, directory: string) {
  const files: string[] = [];
  async function visit(relativeDirectory: string, depth: number) {
    if (depth > 12 || files.length >= 5000) return;
    const absoluteDirectory = relativeDirectory
      ? (await resolveDevelopmentFile(workspaceRoot, `${relativeDirectory}/placeholder.ts`, false)).filePath.replace(/[\\/]placeholder\.ts$/, "")
      : await realpath(workspaceRoot);
    const entries = await readdir(absoluteDirectory, { withFileTypes: true });
    for (const entry of entries) {
      if (files.length >= 5000) return;
      if (entry.isSymbolicLink() || entry.name.startsWith(".") || deniedSegments.has(entry.name.toLocaleLowerCase())) continue;
      const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (relativeDirectory === "" && entry.name !== "src" && entry.name !== "server") continue;
        if (entry.name === "src" || entry.name === "server" || relativeDirectory === "src" ||
          relativeDirectory === "server" || relativeDirectory.startsWith("src/") || relativeDirectory.startsWith("server/")) {
          await visit(relativePath, depth + 1);
        }
      } else if (entry.isFile() && allowedExtensions.has(extname(entry.name).toLocaleLowerCase())) {
        try {
          normalizeDevelopmentPath(relativePath);
          const fileStats = await stat(resolve(absoluteDirectory, entry.name));
          if (fileStats.size <= maximumFileBytes) files.push(relativePath);
        } catch {
          continue;
        }
      }
    }
  }
  const normalizedDirectory = directory ? normalizeDevelopmentPath(`${directory}/placeholder.ts`).replace(/\/placeholder\.ts$/, "") : "";
  if (normalizedDirectory && normalizedDirectory !== "src" && normalizedDirectory !== "server" &&
    !normalizedDirectory.startsWith("src/") && !normalizedDirectory.startsWith("server/")) {
    throw new Error("File listing is limited to src/ and server/.");
  }
  await visit(normalizedDirectory, 0);
  return files.sort((left, right) => left.localeCompare(right));
}

export async function listDevelopmentFiles(workspaceRoot: string, directory = "") {
  const files = await collectFiles(workspaceRoot, directory);
  return { files, truncated: files.length >= 5000 };
}

export async function readDevelopmentFile(workspaceRoot: string, path: string) {
  const { normalized, filePath } = await resolveDevelopmentFile(workspaceRoot, path);
  const content = await readFile(filePath, "utf8");
  return {
    path: normalized,
    content,
    sha256: createHash("sha256").update(content).digest("hex")
  };
}

export async function searchDevelopmentFiles(
  workspaceRoot: string,
  query: string,
  options: { caseSensitive?: boolean; maxResults?: number } = {}
) {
  const searchText = query.trim();
  if (!searchText || searchText.length > 200) throw new Error("Search text must be between 1 and 200 characters.");
  const maxResults = options.maxResults ?? 50;
  const files = await collectFiles(workspaceRoot, "");
  const matches: Array<{ path: string; line: number; text: string }> = [];
  let bytesScanned = 0;
  const needle = options.caseSensitive ? searchText : searchText.toLocaleLowerCase();
  for (const path of files) {
    const { filePath } = await resolveDevelopmentFile(workspaceRoot, path);
    const fileContents = await readFile(filePath, "utf8");
    bytesScanned += Buffer.byteLength(fileContents, "utf8");
    if (bytesScanned > maximumSearchBytes) return { matches, truncated: true };
    const lines = fileContents.split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const haystack = options.caseSensitive ? line : line.toLocaleLowerCase();
      if (!haystack.includes(needle)) continue;
      matches.push({ path, line: index + 1, text: line.slice(0, 300) });
      if (matches.length >= maxResults) return { matches, truncated: true };
    }
  }
  return { matches, truncated: false };
}

export async function writeDevelopmentFile(
  workspaceRoot: string,
  path: string,
  content: string,
  expectedSha256: string | null
) {
  if (Buffer.byteLength(content, "utf8") > maximumFileBytes) throw new Error("Files larger than 1 MB cannot be written.");
  const { normalized, filePath } = await resolveDevelopmentFile(workspaceRoot, path, false);
  let existingContent: string | null = null;
  try {
    existingContent = await readFile(filePath, "utf8");
  } catch (error) {
    if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
  }

  if (existingContent === null && expectedSha256 !== null) {
    throw new Error("The file no longer exists; read the workspace and propose a new file without a prior hash.");
  }
  if (existingContent !== null) {
    const currentHash = createHash("sha256").update(existingContent).digest("hex");
    if (!expectedSha256 || currentHash !== expectedSha256.toLocaleLowerCase()) {
      throw new Error("The file changed since it was read; read it again before writing.");
    }
  }

  await writeFile(filePath, content, { encoding: "utf8" });
  return {
    path: normalized,
    sha256: createHash("sha256").update(content).digest("hex"),
    bytesWritten: Buffer.byteLength(content, "utf8")
  };
}

export async function validateDevelopmentWorktree(workspaceRoot: string) {
  const root = await realpath(workspaceRoot);
  const packagePath = resolve(root, "package.json");
  await stat(packagePath);
  await stat(resolve(root, "src"));
  await stat(resolve(root, "server"));

  let topLevel = "";
  let branch = "";
  let status = "";
  try {
    topLevel = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    }).trim();
    branch = execFileSync("git", ["branch", "--show-current"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    }).trim();
    status = execFileSync("git", ["status", "--porcelain", "--untracked-files=all"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    }).trim();
  } catch {
    throw new Error("The development workspace must be a Git worktree on a feature branch.");
  }
  if ((await realpath(topLevel)).toLocaleLowerCase() !== root.toLocaleLowerCase()) {
    throw new Error("The configured workspace must be the root of its Git worktree.");
  }
  if (!branch || ["main", "master"].includes(branch.toLocaleLowerCase())) {
    throw new Error("The development MCP refuses to edit the main or master branch.");
  }
  if (status) throw new Error("The development worktree must be clean when the MCP server starts.");
  return { root, branch };
}

export const developmentFileLimitBytes = maximumFileBytes;
