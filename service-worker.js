"use strict";

const SHELL_CACHE = "pdf-tool-shell-v1";
const RUNTIME_CACHE = "pdf-tool-runtime-v1";
const SHELL_FILES = [
  "./pdf.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png"
];
const LIBRARY_URLS = [
  "https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"
];
const LIBRARY_HOSTS = new Set(["unpkg.com", "cdnjs.cloudflare.com"]);

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    await shell.addAll(SHELL_FILES);

    const runtime = await caches.open(RUNTIME_CACHE);
    await Promise.all(LIBRARY_URLS.map(async url => {
      try {
        const response = await fetch(url, { mode: "cors" });
        if (response.ok && response.type !== "opaque") {
          await runtime.put(url, response);
        }
      } catch (error) {
        console.warn("Could not pre-cache library:", url, error);
      }
    }));

    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key =>
        (key.startsWith("pdf-tool-shell-") && key !== SHELL_CACHE) ||
        (key.startsWith("pdf-tool-runtime-") && key !== RUNTIME_CACHE)
      )
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    if (!LIBRARY_HOSTS.has(url.hostname)) return;
    event.respondWith((async () => {
      const cache = await caches.open(RUNTIME_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;

      const response = await fetch(request);
      if (response.ok && response.type !== "opaque") {
        await cache.put(request, response.clone());
      }
      return response;
    })());
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        return await fetch(request);
      } catch (error) {
        const shell = await caches.open(SHELL_CACHE);
        return await shell.match(request) || await shell.match("./pdf.html");
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const shell = await caches.open(SHELL_CACHE);
    const cached = await shell.match(request);
    if (cached) return cached;

    const response = await fetch(request);
    if (response.ok) await shell.put(request, response.clone());
    return response;
  })());
});
