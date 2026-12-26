const CACHE_NAME = "sentinel-ai-shell-v12-active-navigation";
const APP_SHELL = ["/", "/sentinel.css?v=20261220-pwa-csp-1", "/sentinel-dashboard.css?v=20261227-active-nav-2", "/sentinel-app.js?v=20261224-status-fix-1", "/sentinel-actions.js?v=20261227-active-nav-1", "/sentinel-dashboard.js?v=20261226-hero-order-2", "/sentinel-analytics.js", "/pwa.js", "/public/favicon.svg", "/public/pwa-icon.svg", "/public/pwa-icon-maskable.svg", "/manifest.webmanifest"];
const APP_SHELL_PATHS = new Set(APP_SHELL.map(path => new URL(path, self.location.origin).pathname));

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("sentinel-ai-") && key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Keep all account, scanner, API, and unknown dynamic responses out of offline storage.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then(response => {
      if (response.ok && url.pathname === "/") {
        caches.open(CACHE_NAME).then(cache => cache.put("/", response.clone()));
      }
      return response;
    }).catch(async () => (await caches.match("/")) || Response.error()));
    return;
  }

  // Only the explicitly listed static app-shell files may be cached.
  if (!APP_SHELL_PATHS.has(url.pathname) || url.pathname === "/") return;
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok && response.type === "basic") {
      caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone()));
    }
    return response;
  })));
});
