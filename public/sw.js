/**
 * AUTAI-_- ZEN: MASTER OFFLINE SERVICE WORKER (v11)
 * 100% local asset caching (including bundled Nevera & Alexana fonts + circular-wave logo icons),
 * live /api/* and ?probe= bypass, cache diagnostics, and user-controlled update activation.
 */

const CACHE_NAME = 'autai-zen-v11';

const ESSENTIAL_ASSETS = [
    '/',
    '/index.html',
    '/style.css',
    '/zen-core.js',
    '/script.js',
    '/manifest.json',
    '/Nevera-Regular.otf',
    '/Alexana.woff',
    '/favicon.ico',
    '/icon.svg',
    '/icon-192.png',
    '/icon-512.png',
    '/icon-maskable-512.png',
    '/apple-touch-icon.png'
];

const OPTIONAL_ASSETS = [];

self.addEventListener('install', function(event) {
    event.waitUntil(
        caches.open(CACHE_NAME).then(async function(cache) {
            await Promise.all(
                ESSENTIAL_ASSETS.map(function(url) {
                    return cache.add(new Request(url, { cache: 'reload' }));
                })
            );

            await Promise.allSettled(
                OPTIONAL_ASSETS.map(function(url) {
                    return cache.add(new Request(url, { cache: 'reload' })).catch(function(err) {
                        console.warn('AOD_SW: Optional asset skipped:', url, err);
                    });
                })
            );

            if (!self.registration || !self.registration.active) {
                await self.skipWaiting();
            }
        })
    );
});

self.addEventListener('activate', function(event) {
    event.waitUntil(
        caches.keys().then(function(cacheNames) {
            return Promise.all(
                cacheNames.map(function(cacheName) {
                    if (cacheName !== CACHE_NAME && cacheName.startsWith('autai-zen-')) {
                        return caches.delete(cacheName);
                    }
                    return Promise.resolve(false);
                })
            );
        }).then(function() {
            return self.clients.claim();
        }).then(function() {
            return self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        }).then(function(clients) {
            clients.forEach(function(client) {
                client.postMessage({
                    type: 'SW_ACTIVATED',
                    cacheName: CACHE_NAME
                });
            });
        })
    );
});

const collectCacheDiagnostics = async function() {
    const cache = await caches.open(CACHE_NAME);
    const cachedRequests = await cache.keys();
    const cachedPaths = new Set(cachedRequests.map(function(req) {
        return new URL(req.url).pathname;
    }));

    const essentialCached = ESSENTIAL_ASSETS.filter(function(asset) {
        return cachedPaths.has(asset);
    }).length;
    const optionalCached = OPTIONAL_ASSETS.filter(function(asset) {
        return cachedPaths.has(asset);
    }).length;

    return {
        type: 'CACHE_STATUS',
        cacheName: CACHE_NAME,
        essentialTotal: ESSENTIAL_ASSETS.length,
        essentialCached: essentialCached,
        optionalTotal: OPTIONAL_ASSETS.length,
        optionalCached: optionalCached,
        totalCached: cachedPaths.size,
        offlineReady: essentialCached === ESSENTIAL_ASSETS.length
    };
};

self.addEventListener('message', function(event) {
    const data = event.data;
    if (!data || typeof data !== 'object') return;

    if (data.type === 'SKIP_WAITING') {
        self.skipWaiting();
        return;
    }

    if (data.type === 'GET_CACHE_STATUS') {
        const replyPromise = collectCacheDiagnostics().then(function(diagnostics) {
            if (event.ports && event.ports[0]) {
                event.ports[0].postMessage(diagnostics);
            } else if (event.source && typeof event.source.postMessage === 'function') {
                event.source.postMessage(diagnostics);
            }
        }).catch(function(err) {
            const errorPayload = {
                type: 'CACHE_STATUS',
                cacheName: CACHE_NAME,
                offlineReady: false,
                error: err && err.message ? err.message : 'CACHE_CHECK_FAILED'
            };
            if (event.ports && event.ports[0]) {
                event.ports[0].postMessage(errorPayload);
            } else if (event.source && typeof event.source.postMessage === 'function') {
                event.source.postMessage(errorPayload);
            }
        });

        if (typeof event.waitUntil === 'function') {
            event.waitUntil(replyPromise);
        }
    }
});

self.addEventListener('fetch', function(event) {
    const request = event.request;
    if (request.method !== 'GET') {
        return;
    }

    const requestUrl = new URL(request.url);

    // Always let live /api/* and ?probe= RTT checks bypass SW cache
    if (requestUrl.origin === self.location.origin &&
        (requestUrl.pathname.startsWith('/api/') || requestUrl.searchParams.has('probe'))) {
        return;
    }

    // Bypass cross-origin probes cleanly so offline fails honestly
    if (requestUrl.origin !== self.location.origin) {
        return;
    }

    if (request.mode === 'navigate') {
        event.respondWith(
            caches.match('/index.html', { ignoreSearch: true }).then(function(cachedIndex) {
                const networkUpdate = fetch(request).then(function(networkResponse) {
                    if (networkResponse && networkResponse.ok) {
                        const copy = networkResponse.clone();
                        caches.open(CACHE_NAME).then(function(cache) {
                            cache.put('/index.html', copy);
                        });
                    }
                    return networkResponse;
                }).catch(function() {
                    return cachedIndex || new Response('Offline shell unavailable.', {
                        status: 503,
                        statusText: 'Service Unavailable',
                        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
                    });
                });

                return cachedIndex || networkUpdate;
            })
        );
        return;
    }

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
                return cachedResponse || new Response('Asset unavailable offline.', {
                    status: 503,
                    statusText: 'Service Unavailable',
                    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
                });
            });

            return cachedResponse || networkFetch;
        })
    );
});
