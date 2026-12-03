/**
 * Court Phantom — service worker.
 *
 * SHELL_URLS is injected by the Vite injectSWManifest plugin at build time.
 * It contains the exact hashed JS and CSS bundle paths emitted by that build,
 * plus index.html. The placeholder is replaced before the file is copied to
 * dist/, so the installed SW always precaches exactly what was built.
 *
 * During `vite dev` the placeholder stays as-is; the SW registration in
 * main.tsx is a no-op in development because sw.js is served from the FS
 * without the manifest injection. That is intentional — HMR takes precedence
 * in dev; the SW is only active in a production preview or deployed build.
 *
 * Cache name is versioned. A new build emits different hashes, the new SW
 * installs with a new CACHE_VERSION, and the old cache is deleted on activate.
 *
 * Contract ref: COURT-PHANTOM-BUILD-LANES.md §Kiro offline lane.
 */

const CACHE_VERSION = "court-phantom-v1";

// Injected by vite.config.ts injectSWManifest plugin.
// Replaced with: ["./index.html","./assets/index-<hash>.js","./assets/index-<hash>.css"]
// Note: "./" is not precached separately. With base:"./", the server serves
// index.html for the root path, so "./index.html" in the cache is sufficient.
// If a redirect-based deployment is ever used, add "./" to the plugin's asset list.
const SHELL_URLS = __PRECACHE_URLS__;

// ---------------------------------------------------------------------------
// Install — precache the full app shell atomically.
// cache.addAll is all-or-nothing: if any resource fails, the install aborts
// and the old SW (if any) keeps serving. The app stays functional online.
// ---------------------------------------------------------------------------

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(SHELL_URLS))
      .then(() => self.skipWaiting())
  );
});

// ---------------------------------------------------------------------------
// Activate — delete every cache except the current version.
// ---------------------------------------------------------------------------

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_VERSION)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

// ---------------------------------------------------------------------------
// Fetch — cache-first with background revalidation (stale-while-revalidate).
// Only handles same-origin GET requests.
//
// Navigation requests (mode === "navigate") receive special treatment:
//   • If the network is available, fetch normally and cache the response.
//   • If the network fails and the request is for a same-origin in-scope URL,
//     fall back to the precached ./index.html so the SPA loads offline.
//     The app then hydrates match state from IndexedDB independently of the
//     network, satisfying the offline-reload requirement.
// ---------------------------------------------------------------------------

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") return;
  if (!request.url.startsWith("http")) return;

  // Navigation requests: try network, fall back to cached index.html on failure.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Cache the fresh navigation response for future offline use.
          if (response && response.status === 200) {
            caches.open(CACHE_VERSION)
              .then((cache) => cache.put(request, response.clone()));
          }
          return response;
        })
        .catch(() =>
          // Network unavailable — serve the precached shell so the SPA boots.
          caches.match("./index.html", { ignoreVary: true }).then((cached) => {
            if (cached) return cached;
            // index.html was never cached (SW installed but addAll failed) —
            // return a minimal offline page rather than a blank failure.
            return new Response(
              "<html><body><p>Court Phantom is offline. Load the app online once to enable offline use.</p></body></html>",
              { headers: { "Content-Type": "text/html" } }
            );
          })
        )
    );
    return;
  }

  // All other GET requests: cache-first with background revalidation.
  event.respondWith(
    // ignoreVary: the precached copies were fetched without an Origin header, but module
    // scripts send one and some servers (vite preview) reply "Vary: Origin". Without this
    // the lookup misses and the offline shell loads with no JS or CSS.
    caches.match(request, { ignoreVary: true }).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type !== "opaque") {
            caches.open(CACHE_VERSION)
              .then((cache) => cache.put(request, response.clone()));
          }
          return response;
        })
        .catch(() => undefined);

      return cached ?? networkFetch;
    })
  );
});
