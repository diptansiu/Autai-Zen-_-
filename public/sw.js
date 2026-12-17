/**
 * AUTAI-_- ZEN: MASTER OFFLINE SERVICE WORKER
 * FULL CODE FORMAT [cite: 2026-02-28]
 */

const CACHE_NAME = "autai-zen-v5";
const ASSETS_TO_CACHE = [
    "./",
    "index.html",
    "style.css",
    "script.js",
    "manifest.json",
    "sw.js",
    "Nevera-Regular.otf"
];

// Install: Save files to iPad memory
self.addEventListener("install", function(event) {
    event.waitUntil(
        caches.open(CACHE_NAME).then(function(cache) {
            console.log("AOD_SYSTEM: LOCAL_STORAGE_SYNCED");
            return cache.addAll(ASSETS_TO_CACHE);
        })
    );
    self.skipWaiting();
});

// Activate: Clean up old versions to stay lightweight [cite: 2026-02-27]
self.addEventListener("activate", function(event) {
    event.waitUntil(
        caches.keys().then(function(cacheNames) {
            return Promise.all(
                cacheNames.map(function(cacheName) {
                    if (cacheName !== CACHE_NAME) {
                        return caches.delete(cacheName);
                    }
                })
            );
        })
    );
    return self.clients.claim();
});

// Fetch: INTERCEPT NETWORK ERRORS [cite: 2025-10-02]
self.addEventListener("fetch", function(event) {
    event.respondWith(
        caches.match(event.request).then(function(cachedResponse) {
            // Return cached file immediately if found (instantly offline)
            if (cachedResponse) {
                return cachedResponse;
            }
            // Fallback to network only if not in cache
            return fetch(event.request);
        })
    );
});
