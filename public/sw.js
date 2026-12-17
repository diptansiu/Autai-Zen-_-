/**
 * AUTAI-_- ZEN: MASTER OFFLINE SERVICE WORKER (v7)
 * Enables instant offline open, reload, web-font caching, and full command execution.
 */

const CACHE_NAME = "autai-zen-v7";
const ASSETS_TO_CACHE = [
    "/",
    "/index.html",
    "/style.css",
    "/script.js",
    "/manifest.json",
    "/Nevera-Regular.otf",
    "/Alexana.woff",
    "/favicon.ico",
    "/icon.svg",
    "/icon-192.png",
    "/icon-512.png",
    "/icon-maskable-512.png",
    "/apple-touch-icon.png"
];

self.addEventListener("install", function(event) {
    event.waitUntil(
        caches.open(CACHE_NAME).then(function(cache) {
            return Promise.all(
                ASSETS_TO_CACHE.map(function(url) {
                    return cache.add(new Request(url, { cache: "reload" })).catch(function(err) {
                        console.warn("AOD_SW: Precache skipped for", url, err);
                    });
                })
            );
        }).then(function() {
            console.log("AOD_SYSTEM: OFFLINE_CACHE_LOCKED");
            return self.skipWaiting();
        })
    );
});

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
        }).then(function() {
            return self.clients.claim();
        })
    );
});

self.addEventListener("message", function(event) {
    if (event.data && event.data.type === "SKIP_WAITING") {
        self.skipWaiting();
    }
});

self.addEventListener("fetch", function(event) {
    const request = event.request;

    // Only handle GET requests
    if (request.method !== "GET") {
        return;
    }

    const requestUrl = new URL(request.url);

    // Cache-First for external web fonts (Alexana from fonts.cdnfonts.com)
    if (requestUrl.hostname === "fonts.cdnfonts.com") {
        event.respondWith(
            caches.match(request, { ignoreSearch: true }).then(function(cachedFont) {
                if (cachedFont) {
                    return cachedFont;
                }
                return fetch(request).then(function(networkResponse) {
                    if (networkResponse && networkResponse.ok) {
                        const copy = networkResponse.clone();
                        caches.open(CACHE_NAME).then(function(cache) {
                            cache.put(request, copy);
                        });
                    }
                    return networkResponse;
                }).catch(function() {
                    return caches.match("/Alexana.woff");
                });
            })
        );
        return;
    }

    // Let other cross-origin requests (e.g. latency ping) bypass SW so offline fails cleanly without hanging
    if (requestUrl.origin !== self.location.origin) {
        return;
    }

    // Navigation requests: serve cached shell immediately if available, refresh in background
    if (request.mode === "navigate") {
        event.respondWith(
            caches.match("/index.html", { ignoreSearch: true }).then(function(cachedIndex) {
                const networkUpdate = fetch(request).then(function(networkResponse) {
                    if (networkResponse && networkResponse.ok) {
                        const copy = networkResponse.clone();
                        caches.open(CACHE_NAME).then(function(cache) {
                            cache.put("/index.html", copy);
                        });
                    }
                    return networkResponse;
                }).catch(function() {
                    return cachedIndex;
                });

                return cachedIndex || networkUpdate;
            })
        );
        return;
    }

    // Same-origin static assets: Cache-first with background revalidation
    event.respondWith(
        caches.match(request, { ignoreSearch: true }).then(function(cachedResponse) {
            const networkFetch = fetch(request).then(function(networkResponse) {
                if (networkResponse && networkResponse.ok) {
                    const copy = networkResponse.clone();
                    caches.open(CACHE_NAME).then(function(cache) {
                        cache.put(request, copy);
                    });
                }
                return networkResponse;
            }).catch(function() {
                return cachedResponse;
            });

            return cachedResponse || networkFetch;
        })
    );
});
