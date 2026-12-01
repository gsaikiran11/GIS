<!DOCTYPE html>
<html lang="en">

<head>

    <meta charset="UTF-8">

    <meta name="viewport"
          content="width=device-width, initial-scale=1.0">

    <title>Web Map Survey</title>

    <!-- OpenLayers CSS -->
    <link rel="stylesheet"
          href="https://cdn.jsdelivr.net/npm/ol@10.6.1/ol.css">

    <!-- MapLibre GL renders the cadastral PMTiles directly from vector tiles. -->
    <link rel="stylesheet"
          href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css">

    <!-- Our CSS -->
    <link rel="stylesheet"
          href="css/style.css">

</head>

<body>

    <!-- MAP -->
    <div id="map"></div>


    <!-- OpenLayers JavaScript -->
    <script src="https://cdn.jsdelivr.net/npm/proj4@2.19.10/dist/proj4.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/ol@10.6.1/dist/ol.js"></script>
    <script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script>
    <script src="https://unpkg.com/pmtiles@4.3.0/dist/pmtiles.js"></script>

    <!-- Our JavaScript -->
    <script>
        (function () {
            var repository = "gsaikiran11/GIS";
            // First check compares changes made after this deployed baseline.
            var initialCommit = "68bd4b1ce29a8ba2d958c7e55b1cfea2095cbc08";
            var updateStateKey = "web-map-survey-repo-update-v1";
            var checkInterval = 7 * 24 * 60 * 60 * 1000;
            var retryInterval = 60 * 60 * 1000;
            var scripts = [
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
                

                "js/DRAGGABLE CONTROL POSITION MANAGER.js"
            ];
            var state = {};

            try {
                state = JSON.parse(localStorage.getItem(updateStateKey) || "{}");
            } catch (error) {
                console.warn("[App updates] Could not read update state.", error);
            }

            if (!state || typeof state !== "object" || Array.isArray(state)) {
                state = {};
            }
            if (!state.assetVersions || typeof state.assetVersions !== "object" ||
                Array.isArray(state.assetVersions)) {
                state.assetVersions = {};
            }
            if (!Array.isArray(state.removedScripts)) state.removedScripts = [];

            var legacyVersion = localStorage.getItem("web-map-survey-js-cache-version");
            if (!state.commit && legacyVersion) {
                scripts.forEach(function (src) {
                    if (!state.assetVersions[src]) {
                        state.assetVersions[src] = legacyVersion;
                    }
                });
            }

            scripts = scripts.filter(function (src) {
                return state.removedScripts.indexOf(src) === -1;
            });
            window.__APP_SCRIPT_VERSIONS__ = state.assetVersions;
            window.__APP_REMOVED_SCRIPTS__ = state.removedScripts;
            if (!state.commit) state.commit = initialCommit;

            var pageURL = new URL(window.location.href);
            if (pageURL.searchParams.has("__app_update")) {
                pageURL.searchParams.delete("__app_update");
                window.history.replaceState(null, "", pageURL.href);
            }

            scripts.forEach(function (src) {
                var version = state.assetVersions[src];
                var scriptURL = version
                    ? src + "?v=" + encodeURIComponent(version)
                    : src;
                document.write(
                    '<script src="' + scriptURL + '"><\/script>'
                );
            });

            function saveState() {
                localStorage.setItem(updateStateKey, JSON.stringify(state));
            }

            async function fetchGitHubJSON(url) {
                var response = await fetch(url, {
                    cache: "no-store",
                    headers: { Accept: "application/vnd.github+json" }
                });
                if (!response.ok) {
                    throw new Error("GitHub update check failed with HTTP " +
                        response.status);
                }
                return response.json();
            }

            function scheduleCheck(delay) {
                window.setTimeout(checkForUpdates, delay);
            }

            async function checkForUpdates() {
                try {
                    var latest = await fetchGitHubJSON(
                        "https://api.github.com/repos/" + repository +
                        "/commits/main"
                    );
                    if (!latest.sha) {
                        throw new Error("GitHub returned no latest commit SHA.");
                    }

                    var now = Date.now();
                    if (latest.sha === state.commit) {
                        state.checkedAt = now;
                        saveState();
                        scheduleCheck(checkInterval);
                        return;
                    }

                    var comparison = await fetchGitHubJSON(
                        "https://api.github.com/repos/" + repository +
                        "/compare/" + encodeURIComponent(state.commit) +
                        "..." + encodeURIComponent(latest.sha)
                    );
                    if (!Array.isArray(comparison.files)) {
                        throw new Error("GitHub returned no changed-file list.");
                    }

                    var changedScripts = [];
                    var indexChanged = false;
                    comparison.files.forEach(function (file) {
                        if (!file || typeof file.filename !== "string") return;
                        if (file.filename === "index.html") {
                            indexChanged = true;
                        }
                        if (!/^js\/.+\.js$/i.test(file.filename)) return;

                        if (file.status === "removed") {
                            delete state.assetVersions[file.filename];
                            if (state.removedScripts.indexOf(file.filename) === -1) {
                                state.removedScripts.push(file.filename);
                            }
                            changedScripts.push(file.filename + " (removed)");
                        } else {
                            state.assetVersions[file.filename] = latest.sha;
                            state.removedScripts = state.removedScripts.filter(
                                function (src) { return src !== file.filename; }
                            );
                            changedScripts.push(file.filename);
                        }
                    });

                    window.__APP_REMOVED_SCRIPTS__ = state.removedScripts;
                    state.commit = latest.sha;
                    state.checkedAt = now;
                    saveState();

                    if (changedScripts.length || indexChanged) {
                        console.info("[App updates] Applying repository changes.", {
                            scripts: changedScripts,
                            indexChanged: indexChanged
                        });
                        var reloadURL = new URL(window.location.href);
                        if (indexChanged) {
                            reloadURL.searchParams.set("__app_update", latest.sha);
                        }
                        window.location.replace(reloadURL.href);
                        return;
                    }

                    scheduleCheck(checkInterval);
                } catch (error) {
                    console.warn("[App updates] Update check failed; will retry.", error);
                    scheduleCheck(retryInterval);
                }
            }

            var lastCheckedAt = Number(state.checkedAt) || 0;
            var remainingTime = checkInterval - (Date.now() - lastCheckedAt);
            scheduleCheck(Math.max(1000, remainingTime));
        })();
    </script>



</body>

</html>
