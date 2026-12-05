const CACHE_NAME = 'oklch-palette-v2.0.0';

// Core local app files using relative paths so GitHub Pages subpaths work cleanly
const APP_SHELL_ASSETS = [
    './',
    './index.html',
    './styles.css',
    './color-math.js',
    './gamut-overlays.js',
    './app-state.js',
    './export-formats.js',
    './editor-2d.js',
    './palette-3d.js',
    './export-ui.js',
    './manifest.webmanifest',
    './favicon--32x32.png',
    './favicon--192x192.png',
    './favicon--512x512.png'
];

// External CDN libraries required for styling and 3D visualization
const CDN_ASSETS = [
    'https://cdn.tailwindcss.com',
    'https://unpkg.com/three@0.128.0/build/three.min.js',
    'https://unpkg.com/three@0.128.0/examples/js/controls/OrbitControls.js'
];

// Install event: cache fresh app shell assets and pre-warm external CDN dependencies
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(async (cache) => {
            await Promise.all(
                APP_SHELL_ASSETS.map(async (asset) => {
                    const response = await fetch(asset, { cache: 'reload' });
                    if (!response || !response.ok) {
                        throw new Error(`Failed to precache ${asset}`);
                    }
                    await cache.put(asset, response);
                })
            );

            // Cache external scripts individually so an opaque response never blocks installation
            await Promise.allSettled(
                CDN_ASSETS.map(async (url) => {
                    const response = await fetch(url, { mode: 'no-cors' });
                    if (response) {
                        await cache.put(url, response);
                    }
                })
            );
        })
    );
});

// Activate event: remove outdated caches when CACHE_NAME is bumped
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) =>
            Promise.all(
                cacheNames
                    .filter((name) => name !== CACHE_NAME)
                    .map((name) => caches.delete(name))
            )
        ).then(() => self.clients.claim())
    );
});

// Allow the app UI to trigger immediate activation once the user accepts an update
self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

function isNavigationOrShellHtml(request, url) {
    if (request.mode === 'navigate') return true;
    if (url.origin !== self.location.origin) return false;
    return url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
}

// Fetch event:
// - Network-First (with offline cache fallback) for HTML navigations so releases appear right away
// - Stale-While-Revalidate for static/CDN assets
self.addEventListener('fetch', (event) => {
    if (event.request.method !== 'GET') return;

    const url = new URL(event.request.url);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

    if (isNavigationOrShellHtml(event.request, url)) {
        event.respondWith(
            (async () => {
                try {
                    const networkResponse = await fetch(event.request.url, { cache: 'no-cache' });
                    if (networkResponse && networkResponse.ok && !networkResponse.redirected) {
                        const cache = await caches.open(CACHE_NAME);
                        await cache.put(event.request, networkResponse.clone());
                        await cache.put('./index.html', networkResponse.clone());
                        return networkResponse;
                    }
                    if (networkResponse && networkResponse.redirected) {
                        return fetch(event.request);
                    }
                } catch (_) {
                    // Offline or network error: fall back to cached shell below
                }

                const cachedMatch =
                    (await caches.match(event.request)) ||
                    (await caches.match('./index.html')) ||
                    (await caches.match('./'));
                if (cachedMatch) return cachedMatch;

                return fetch(event.request);
            })()
        );
        return;
    }

    event.respondWith(
        caches.match(event.request).then((cachedResponse) => {
            const networkFetch = fetch(event.request)
                .then((networkResponse) => {
                    if (networkResponse && (networkResponse.status === 200 || networkResponse.type === 'opaque')) {
                        const responseClone = networkResponse.clone();
                        caches.open(CACHE_NAME).then((cache) => {
                            cache.put(event.request, responseClone);
                        });
                    }
                    return networkResponse;
                })
                .catch(() => cachedResponse);

            if (cachedResponse) {
                event.waitUntil(networkFetch.catch(() => {}));
                return cachedResponse;
            }
            return networkFetch;
        })
    );
});
