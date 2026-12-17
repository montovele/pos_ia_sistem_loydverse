import { defineConfig, type Plugin } from "vite";
import vue from "@vitejs/plugin-vue";

const offlineShellPlugin: Plugin = {
  name: "offline-shell",
  apply: "build",
  generateBundle(_options, bundle) {
    const assets = Object.keys(bundle)
      .filter((fileName) => !fileName.endsWith(".map"))
      .map((fileName) => `/${fileName}`);
    const precache = [...new Set(["/", "/index.html", ...assets])];
    const source = `
const CACHE_NAME = "pandemana-pos-shell-v1";
const PRECACHE_URLS = ${JSON.stringify(precache)};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith("pandemana-pos-shell-") && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/index.html")));
    return;
  }
  if (!PRECACHE_URLS.includes(url.pathname)) return;
  event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
});
`;
    this.emitFile({ type: "asset", fileName: "sw.js", source });
  }
};

export default defineConfig({
  plugins: [vue(), offlineShellPlugin],
  server: {
    port: 4173,
    proxy: {
      "/api": "http://127.0.0.1:4174"
    }
  }
});
