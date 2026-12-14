// ============================================================
// GIS PWA — PRODUCTION SERVICE WORKER
// QGIS2WEB + OPENLAYERS
// ============================================================
//
// Scope:
//   The current GitHub Pages project path (for example /GIS/ or /GIS1/).
//
// Designed for:
//   ✔ QGIS2Web
//   ✔ OpenLayers
//   ✔ GitHub Pages / static hosting
//   ✔ Offline application shell
//   ✔ Offline previously visited map resources
//   ✔ Fast repeat loading
//   ✔ Automatic old-cache cleanup
//   ✔ Safe cache updates
//   ✔ HTML/JS/CSS update handling
//   ✔ External tile/WMS resource caching
//   ✔ PWA installation
//
// ============================================================


// ------------------------------------------------------------
// 1. CONFIGURATION
// ------------------------------------------------------------

const APP_ROOT = new URL(".", self.location.href).pathname;
const APP_PREFIX = APP_ROOT.split("/").filter(Boolean).pop() || "GIS";

// IMPORTANT:
// Change this version whenever you make a major structural
// change to the application.
//
// Example:
// v1 → v2 → v3
//
const VERSION = "v7";

const CACHE_NAME = `${APP_PREFIX}-${VERSION}`;

// ------------------------------------------------------------
// 2. APPLICATION SHELL
// ------------------------------------------------------------
//
// These are the minimum files required to start the application.
//
// Keep this list limited to files that definitely exist.
//
// Additional JS/CSS files will be cached automatically when
// requested by the application.
//
const PRECACHE = [
    "",
    "index.html",
    "js/0. app.js",
    "js/1. Measure Tool.js",
    "js/2. Geolocate.js",
    "js/3. Layer Styling.js",
    "js/4. Add Map Services.js",
    "js/5. Advanced Search.js",
    "js/6. Multi-Polygon Sub Division Tool.js",
    "js/7. Export.js",
    "js/8. Co-ordinates.js",
    "js/9. GIS Import tool.js",
    "js/10. North.js",
    "js/11. Popup.js",
    "js/12. Parcel report tool.js",
    "js/13. bhunaksha-Adangal.js",
    "js/14. Attribute Join.js",
    "js/15. shapefile-repair-tool.js",
    "js/16. topology-error-tool.js",
    "js/team-tracker-config.js",
    "js/17. Team Tracker.js",
    "js/DRAGGABLE CONTROL POSITION MANAGER.js",
    "css/style.css",
    "manifest.webmanifest",
    "icons/image_192x192.png",
    "icons/image_512x512.png",
    "https://cdn.jsdelivr.net/npm/proj4@2.19.10/dist/proj4.js",
    "https://cdn.jsdelivr.net/npm/ol@10.6.1/ol.js",
    "https://cdn.jsdelivr.net/npm/ol@10.6.1/ol.css",
    "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js",
    "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css",
    "https://unpkg.com/pmtiles@4.3.0/dist/pmtiles.js"
].map(resource => /^https?:\/\//i.test(resource) ? resource : APP_ROOT + resource);

// Parcel data is cached by the Adangal tool in IndexedDB. Keep live API
// responses network-only so offline map caches do not accumulate stale copies.
const NETWORK_ONLY_HOSTS = new Set([
    "bhunaksha-ap-proxy.gsaikiran11.workers.dev",
    "bhunaksha.ap.gov.in"
]);


// ------------------------------------------------------------
// 3. FILE TYPES
// ------------------------------------------------------------

const HTML_TYPES = [
    "text/html"
];

const STATIC_DESTINATIONS = [
    "script",
    "style",
    "font",
    "manifest"
];


// ------------------------------------------------------------
// 4. INSTALL
// ------------------------------------------------------------
//
// Install the new service worker.
//
// We use Promise.allSettled so one missing file does not break
// the entire installation.
//
self.addEventListener("install", (event) => {

    event.waitUntil(

        caches.open(CACHE_NAME)

            .then(async (cache) => {

                await Promise.allSettled(

                    PRECACHE.map(async (url) => {

                        try {

                            const isCrossOrigin =
                                new URL(url, self.location.origin).origin !== self.location.origin;

                            const response = await fetch(
                                url,
                                {
                                    cache: "no-cache",
                                    mode: isCrossOrigin ? "no-cors" : "same-origin"
                                }
                            );

                            if (!response.ok && response.type !== "opaque") {
                                throw new Error(
                                    `Precache failed: ${url}`
                                );
                            }

                            await cache.put(
                                url,
                                response
                            );

                        } catch (error) {

                            console.warn(
                                "[GIS SW] Could not precache:",
                                url,
                                error
                            );

                        }

                    })

                );

            })

    );

    // Activate the new worker immediately.
    self.skipWaiting();

});


// ------------------------------------------------------------
// 5. ACTIVATE
// ------------------------------------------------------------
//
// Delete old GIS caches.
//
// IMPORTANT:
// Only caches beginning with GIS- are controlled here.
// Other applications on the same domain are untouched.
//
self.addEventListener("activate", (event) => {

    event.waitUntil(

        caches.keys()

            .then((cacheNames) => {

                return Promise.all(

                    cacheNames.map((cacheName) => {

                        if (
                            cacheName.startsWith(
                                `${APP_PREFIX}-`
                            ) &&
                            cacheName !== CACHE_NAME
                        ) {

                            console.log(
                                "[GIS SW] Removing old cache:",
                                cacheName
                            );

                            return caches.delete(
                                cacheName
                            );

                        }

                        return Promise.resolve(false);

                    })

                );

            })

            .then(() => {

                // Take control of already-open pages.
                return self.clients.claim();

            })

    );

});


// ------------------------------------------------------------
// 6. MESSAGE HANDLER
// ------------------------------------------------------------
//
// Allows the application to tell the service worker to:
//   ✔ activate immediately
//   ✔ clear GIS cache
//
// Useful when debugging your QGIS2Web application.
//
self.addEventListener("message", (event) => {

    if (!event.data) {
        return;
    }


    // --------------------------------------------------------
    // FORCE ACTIVATION
    // --------------------------------------------------------

    if (event.data.type === "SKIP_WAITING") {

        self.skipWaiting();

    }


    // --------------------------------------------------------
    // CLEAR GIS CACHE
    // --------------------------------------------------------

    if (event.data.type === "CLEAR_GIS_CACHE") {

        event.waitUntil(

            caches.delete(CACHE_NAME)

        );

    }

});


// ------------------------------------------------------------
// 7. FETCH HANDLER
// ------------------------------------------------------------

self.addEventListener("fetch", (event) => {

    const request = event.request;


    // --------------------------------------------------------
    // ONLY GET REQUESTS
    // --------------------------------------------------------

    if (request.method !== "GET") {
        return;
    }


    const url = new URL(request.url);

    // Adangal stores successful parcel lookups in IndexedDB itself.
    if (NETWORK_ONLY_HOSTS.has(url.hostname)) {
        return;
    }

    // Supabase responses include private profile and location data. Never put
    // auth, REST, or Realtime HTTP responses into the offline GIS cache.
    if (url.hostname.endsWith(".supabase.co")) {
        return;
    }

    // --------------------------------------------------------
    // 8. NAVIGATION / HTML
    // --------------------------------------------------------
    //
    // HTML should be NETWORK-FIRST.
    //
    // Why?
    //
    // Your QGIS2Web application may be updated frequently.
    // We don't want GitHub Pages/browser cache to keep an old
    // index.html forever.
    //
    // If online:
    //     network → update cache → return new HTML
    //
    // If offline:
    //     cached HTML
    //
    // --------------------------------------------------------

    if (
        request.mode === "navigate" ||
        HTML_TYPES.includes(
            request.headers.get("accept")?.split(",")[0]
        )
    ) {

        event.respondWith(

            networkFirstHTML(request)

        );

        return;

    }


    // --------------------------------------------------------
    // 9. SAME-ORIGIN STATIC FILES
    // --------------------------------------------------------
    //
    // JS / CSS / fonts / manifest
    //
    // Network-first is intentionally used here.
    //
    // This means:
    //
    // Online:
    //     newest file
    //
    // Offline:
    //     cached file
    //
    // This is safer for your development workflow because
    // you frequently modify:
    //
    //     0. app.js
    //     style.css
    //
    // --------------------------------------------------------

    if (
        url.origin === location.origin &&
        url.pathname.startsWith(APP_ROOT)
    ) {

        const destination =
            request.destination;

        if (
            STATIC_DESTINATIONS.includes(
                destination
            )
        ) {

            event.respondWith(

                networkFirstStatic(request)

            );

            return;

        }

    }


    // --------------------------------------------------------
    // 10. SAME-ORIGIN OTHER RESOURCES
    // --------------------------------------------------------
    //
    // Images, GeoJSON, KML, icons, etc.
    //
    // Cache-first:
    //
    //     cache → network
    //
    // This provides fast repeat loading and offline access
    // for resources that have already been visited.
    //
    // --------------------------------------------------------

    if (
        url.origin === location.origin &&
        url.pathname.startsWith(APP_ROOT)
    ) {

        event.respondWith(

            cacheFirst(request)

        );

        return;

    }


    // --------------------------------------------------------
    // 11. CROSS-ORIGIN GIS RESOURCES
    // --------------------------------------------------------
    //
    // Examples:
    //
    //   OpenStreetMap
    //   satellite tiles
    //   WMS
    //   WFS
    //   ArcGIS REST
    //   Bhuvan
    //   Bhunaksha
    //   other tile servers
    //
    // We use:
    //
    //     network → cache
    //     offline → cache
    //
    // However, not every external server allows its response
    // to be cached by a service worker.
    //
    // Errors are therefore handled safely.
    //
    // --------------------------------------------------------

    event.respondWith(

        networkWithCacheFallback(request)

    );

});


// ============================================================
// 12. NETWORK-FIRST HTML
// ============================================================

async function networkFirstHTML(request) {

    const cache =
        await caches.open(CACHE_NAME);

    // Email confirmation and password-reset redirects can carry one-time
    // Supabase codes in the query string. Serve those requests from network
    // without saving a token-bearing URL as an offline cache key.
    const requestURL = new URL(request.url);
    const hasAuthMaterial = [
        "code", "access_token", "refresh_token", "token", "token_hash"
    ].some((key) => requestURL.searchParams.has(key));

    try {

        const response =
            await fetch(
                request,
                {
                    cache: "no-cache"
                }
            );


        if (
            response &&
            response.ok &&
            !hasAuthMaterial
        ) {

            // Update cached HTML.
            await safeCachePut(
                cache,
                request,
                response
            );

        }


        return response;

    } catch (error) {

        console.warn(
            "[GIS SW] Offline HTML:",
            error
        );


        const cached =
            await cache.match(request, { ignoreSearch: true });


        if (cached) {
            return cached;
        }


        // Fallback to application shell.
        const fallback =
            await cache.match(
                APP_ROOT + "index.html"
            );


        if (fallback) {
            return fallback;
        }


        return new Response(
            `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <meta name="viewport"
                    content="width=device-width,
                    initial-scale=1.0">
                <title>GIS Offline</title>
            </head>

            <body>

                <h2>GIS Map Offline</h2>

                <p>
                    The GIS application could not be
                    loaded because it has not yet been
                    cached on this device.
                </p>

                <p>
                    Connect to the internet once and
                    reload the application.
                </p>

            </body>
            </html>
            `,
            {
                status: 503,
                headers: {
                    "Content-Type": "text/html"
                }
            }
        );

    }

}


// ============================================================
// 13. NETWORK-FIRST STATIC FILE
// ============================================================

async function networkFirstStatic(request) {

    const cache =
        await caches.open(CACHE_NAME);

    try {

        const response =
            await fetch(
                request,
                {
                    cache: "no-cache"
                }
            );


        if (
            response &&
            (
                response.ok ||
                response.type === "opaque"
            )
        ) {

            await safeCachePut(
                cache,
                request,
                response
            );

        }


        return response;

    } catch (error) {

        console.warn(
            "[GIS SW] Static resource offline:",
            request.url
        );


        const cached =
            await cache.match(request);


        if (cached) {
            return cached;
        }


        throw error;

    }

}


// ============================================================
// 14. CACHE-FIRST
// ============================================================

async function cacheFirst(request) {

    const cache =
        await caches.open(CACHE_NAME);


    const cached =
        await cache.match(request);


    if (cached) {

        return cached;

    }


    try {

        const response =
            await fetch(request);


        if (
            response &&
            (
                response.ok ||
                response.type === "opaque"
            )
        ) {

            await safeCachePut(
                cache,
                request,
                response
            );

        }


        return response;

    } catch (error) {

        console.warn(
            "[GIS SW] Cache-first request failed:",
            request.url
        );


        throw error;

    }

}


// ============================================================
// 15. NETWORK + CACHE FALLBACK
// ============================================================
//
// Primarily used for external GIS resources.
//
// Online:
//     network
//
// Successful response:
//     save to cache
//
// Offline:
//     cached response
//
// ============================================================

async function networkWithCacheFallback(request) {

    const cache =
        await caches.open(CACHE_NAME);


    try {

        const response =
            await fetch(request);


        if (
            response &&
            (
                response.ok ||
                response.type === "opaque"
            )
        ) {

            await safeCachePut(
                cache,
                request,
                response
            );

        }


        return response;

    } catch (error) {

        const cached =
            await cache.match(request);


        if (cached) {

            console.log(
                "[GIS SW] Serving cached external resource:",
                request.url
            );

            return cached;

        }


        throw error;

    }

}


// ============================================================
// 16. SAFE CACHE PUT
// ============================================================
//
// Prevent a cache failure from breaking the actual request.
//
// ============================================================

async function safeCachePut(
    cache,
    request,
    response
) {

    try {

        // Do not consume the original response.
        const clone =
            response.clone();

        await cache.put(
            request,
            clone
        );

    } catch (error) {

        console.warn(
            "[GIS SW] Cache write failed:",
            request.url,
            error
        );

    }

}
