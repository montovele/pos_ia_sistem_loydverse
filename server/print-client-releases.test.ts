import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { listAvailablePrintClientReleases } from "./print-client-releases";

test("returns an empty list when no production installers are published", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "print-client-releases-"));
  try {
    await writeFile(path.join(directory, "manifest.json"), JSON.stringify({ releases: [] }));
    assert.deepEqual(await listAvailablePrintClientReleases(directory), []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("returns only catalogued packages with verified file metadata", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "print-client-releases-"));
  try {
    const contents = Buffer.from("release package test data");
    await writeFile(path.join(directory, "pandemana-android-1.0.0.apk"), contents);
    await writeFile(path.join(directory, "manifest.json"), JSON.stringify({
      releases: [{
        id: "android-stable",
        platform: "android",
        version: "1.0.0",
        fileName: "pandemana-android-1.0.0.apk",
        minOs: "Android 8.0",
        updatedAt: "2026-03-01T00:00:00.000Z",
        description: "Impresión Bluetooth y USB."
      }]
    }));

    const releases = await listAvailablePrintClientReleases(directory);
    assert.equal(releases.length, 1);
    assert.equal(releases[0].fileSizeBytes, contents.length);
    assert.match(releases[0].sha256, /^[a-f0-9]{64}$/);
    assert.equal(releases[0].downloadUrl, "/api/print-clients/releases/android-stable/download");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("allows a debug APK only when the catalog explicitly marks it as a pilot", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "print-client-releases-"));
  try {
    const contents = Buffer.from("pilot package test data");
    await writeFile(path.join(directory, "pandemana-print-pilot-debug.apk"), contents);
    await writeFile(path.join(directory, "manifest.json"), JSON.stringify({
      releases: [{
        id: "android-print-pilot",
        platform: "android",
        channel: "pilot",
        version: "1.0.3-pilot",
        fileName: "pandemana-print-pilot-debug.apk",
        minOs: "Android 8.0",
        updatedAt: "2026-12-10T04:33:00.000Z",
        description: "Piloto de impresión."
      }]
    }));

    const releases = await listAvailablePrintClientReleases(directory);
    assert.equal(releases.length, 1);
    assert.equal(releases[0].channel, "pilot");
    assert.equal(releases[0].fileSizeBytes, contents.length);
    assert.equal(releases[0].downloadUrl, "/api/print-clients/releases/android-print-pilot/download");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rejects debug packages and unsafe manifest entries", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "print-client-releases-"));
  try {
    for (const fileName of ["app-debug.apk", "..\\outside.apk"]) {
      await writeFile(path.join(directory, "manifest.json"), JSON.stringify({
        releases: [{
          id: "android-preview",
          platform: "android",
          version: "1.0.0",
          fileName,
          minOs: "Android 8.0",
          updatedAt: "2026-03-01T00:00:00.000Z",
          description: "Preview build"
        }]
      }));
      await assert.rejects(listAvailablePrintClientReleases(directory), /metadatos.*no válidos/);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

