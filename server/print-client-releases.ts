import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readFile } from "node:fs/promises";
import path from "node:path";

type PrintClientPlatform = "android" | "windows";
type PrintClientChannel = "pilot";

type ManifestEntry = {
  id: string;
  platform: PrintClientPlatform;
  channel?: PrintClientChannel;
  version: string;
  fileName: string;
  minOs: string;
  updatedAt: string;
  description: string;
};

export type PrintClientRelease = ManifestEntry & {
  fileSizeBytes: number;
  sha256: string;
  downloadUrl: string;
};

export type AvailablePrintClientRelease = PrintClientRelease & {
  filePath: string;
};

const releaseIdPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
const versionPattern = /^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/;
const fileNamePattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}\.(apk|exe|msi|msix|zip)$/i;
const maxReleaseBytes = 500 * 1024 * 1024;
const hashCache = new Map<string, { size: number; modifiedAt: number; sha256: string }>();

async function sha256File(filePath: string, size: number, modifiedAt: number): Promise<string> {
  const cached = hashCache.get(filePath);
  if (cached?.size === size && cached.modifiedAt === modifiedAt) return cached.sha256;
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  const sha256 = hash.digest("hex");
  const fileInfo = await lstat(filePath);
  if (!fileInfo.isFile() || fileInfo.size !== size || fileInfo.mtimeMs !== modifiedAt) {
    hashCache.delete(filePath);
    throw new Error("Un archivo de instalación cambió durante la verificación.");
  }
  hashCache.set(filePath, { size, modifiedAt, sha256 });
  return sha256;
}

function isManifestEntry(value: unknown): value is ManifestEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  const extension = typeof entry.fileName === "string"
    ? path.extname(entry.fileName).toLowerCase()
    : "";
  const platformExtensionAllowed = entry.platform === "android"
    ? extension === ".apk"
    : entry.platform === "windows"
      ? [".exe", ".msi", ".msix", ".zip"].includes(extension)
      : false;
  const isPilot = entry.channel === "pilot";
  return typeof entry.id === "string" &&
    releaseIdPattern.test(entry.id) &&
    (entry.platform === "android" || entry.platform === "windows") &&
    (entry.channel === undefined || isPilot) &&
    typeof entry.version === "string" &&
    versionPattern.test(entry.version) &&
    typeof entry.fileName === "string" &&
    fileNamePattern.test(entry.fileName) &&
    (isPilot || !/debug/i.test(entry.fileName)) &&
    platformExtensionAllowed &&
    typeof entry.minOs === "string" &&
    entry.minOs.length > 0 &&
    typeof entry.updatedAt === "string" &&
    !Number.isNaN(Date.parse(entry.updatedAt)) &&
    typeof entry.description === "string";
}

export async function listAvailablePrintClientReleases(
  releaseDirectory: string
): Promise<AvailablePrintClientRelease[]> {
  const manifestPath = path.resolve(releaseDirectory, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as { releases?: unknown };
  if (!manifest || !Array.isArray(manifest.releases)) {
    throw new Error("El catálogo de instaladores debe contener una lista releases.");
  }

  const seenIds = new Set<string>();
  const seenFiles = new Set<string>();
  const releases: AvailablePrintClientRelease[] = [];
  for (const candidate of manifest.releases) {
    if (!isManifestEntry(candidate)) {
      throw new Error("El catálogo contiene metadatos de un instalador no válidos.");
    }
    if (seenIds.has(candidate.id) || seenFiles.has(candidate.fileName.toLowerCase())) {
      throw new Error("El catálogo contiene identificadores o archivos duplicados.");
    }
    seenIds.add(candidate.id);
    seenFiles.add(candidate.fileName.toLowerCase());

    const filePath = path.resolve(releaseDirectory, candidate.fileName);
    if (path.dirname(filePath) !== path.resolve(releaseDirectory)) {
      throw new Error("La ruta del instalador no es válida.");
    }
    const fileInfo = await lstat(filePath);
    if (!fileInfo.isFile() || fileInfo.size < 1 || fileInfo.size > maxReleaseBytes) {
      throw new Error(`El archivo de instalación ${candidate.fileName} no es válido.`);
    }
    releases.push({
      ...candidate,
      fileSizeBytes: fileInfo.size,
      sha256: await sha256File(filePath, fileInfo.size, fileInfo.mtimeMs),
      downloadUrl: `/api/print-clients/releases/${candidate.id}/download`,
      filePath
    });
  }
  return releases;
}

