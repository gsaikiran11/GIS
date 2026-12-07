
/* ================================================================
   FIELD NOTES TOOL — QGIS2WEB / OPENLAYERS
   Version: 1.0.0

   Features:
   - GPS and map-tap locations
   - Dynamic vector parcel-layer detection
   - Parcel attribute capture
   - IndexedDB notes and photo storage
   - Add, edit, delete and search notes
   - Map markers and note navigation
   - CSV, GeoJSON, full JSON backup and restore
   - Mobile-friendly, isolated UI and CSS
   - No external dependencies

   Installation: load after OpenLayers and QGIS2Web map creation.
================================================================ */

(function () {
    "use strict";

    // Prevent duplicate installation.
    if (window.FieldNotesTool &&
        window.FieldNotesTool.initialized) {
        console.warn("Field Notes Tool is already installed.");
        return;
    }

    const APP = "field-notes-tool";
    const DB_NAME = "WebMapSurvey_FieldNotes";
    const DB_VERSION = 1;
    const STORE = "notes";
    const MAX_PHOTO_SIZE = 12 * 1024 * 1024;
    const MAX_BACKUP_SIZE = 100 * 1024 * 1024;

    const state = {
        map: null,
        db: null,
        initialized: false,
        active: false,
        mode: "gps",
        editId: null,
        selectedFeature: null,
        selectedLayer: null,
        coordinate: null, // [longitude, latitude]
        parcel: null,
        photo: null,
        notes: [],
        markerLayer: null,
        mapClickHandler: null,
        objectUrls: [],
        busy: false
    };

    const $ = (id) => document.getElementById(APP + "-" + id);

    // ------------------------------------------------------------
    // 1. Find the existing QGIS2Web OpenLayers map.
    // ------------------------------------------------------------

    function findMap() {
        const candidates = [
            window.map,
            window.map_1,
            window.mapInstance,
            window.olMap
        ];

        try {
            if (typeof map !== "undefined") {
                candidates.unshift(map);
            }
        } catch (_) {}

        for (const candidate of candidates) {
            if (candidate &&
                typeof candidate.getView === "function" &&
                typeof candidate.getLayers === "function" &&
                typeof candidate.on === "function") {
                return candidate;
            }
        }

        return null;
    }

    function getOL() {
        return window.ol || null;
    }

    function getProjection() {
        const ol = getOL();
        if (!ol || !state.map) return null;

        try {
            return state.map.getView().getProjection();
        } catch (_) {
            return null;
        }
    }

    function toLonLat(coordinate) {
        const ol = getOL();
        const projection = getProjection();

        if (!ol || !projection || !coordinate) return null;

        try {
            const result = ol.proj.transform(
                coordinate,
                projection,
                "EPSG:4326"
            );

            if (!result ||
                !Number.isFinite(result[0]) ||
                !Number.isFinite(result[1])) {
                return null;
            }

            return [
                Number(result[0]),
                Number(result[1])
            ];
        } catch (error) {
            console.error("Coordinate conversion failed:", error);
            return null;
        }
    }

    function fromLonLat(coordinate) {
        const ol = getOL();
        const projection = getProjection();

        if (!ol || !projection || !coordinate) return null;

        try {
            return ol.proj.transform(
                coordinate,
                "EPSG:4326",
                projection
            );
        } catch (_) {
            return null;
        }
    }

    function formatCoordinate(value) {
        return Number.isFinite(value)
            ? value.toFixed(7)
            : "—";
    }

    function nowISO() {
        return new Date().toISOString();
    }

    function uid() {
        return "fn-" +
            Date.now().toString(36) + "-" +
            Math.random().toString(36).slice(2, 10);
    }

    function escapeHTML(value) {
        return String(value == null ? "" : value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function safeFileName(value) {
        return String(value || "field-notes")
            .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
            .slice(0, 90);
    }

    function downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");

        a.href = url;
        a.download = filename;
        a.style.display = "none";

        document.body.appendChild(a);
        a.click();
        a.remove();

        setTimeout(() => URL.revokeObjectURL(url), 30000);
    }

    function downloadText(text, filename, type) {
        downloadBlob(
            new Blob([text], {
                type: type || "text/plain;charset=utf-8"
            }),
            filename
        );
    }

    function setStatus(message, error) {
        const el = $("status");
        if (!el) return;

        el.textContent = message;
        el.style.color = error ? "#b42318" : "#167044";
    }

    // ------------------------------------------------------------
    // 2. IndexedDB
    // ------------------------------------------------------------

    function openDatabase() {
        return new Promise((resolve, reject) => {
            if (!("indexedDB" in window)) {
                reject(new Error(
                    "IndexedDB is unavailable in this browser."
                ));
                return;
            }

            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onupgradeneeded = function (event) {
                const db = event.target.result;

                if (!db.objectStoreNames.contains(STORE)) {
                    const store = db.createObjectStore(STORE, {
                        keyPath: "id"
                    });

                    store.createIndex(
                        "updatedAt",
                        "updatedAt",
                        { unique: false }
                    );

                    store.createIndex(
                        "category",
                        "category",
                        { unique: false }
                    );
                }
            };

            request.onsuccess = function () {
                state.db = request.result;

                state.db.onversionchange = function () {
                    state.db.close();
                    setStatus(
                        "Database changed. Reload the map.",
                        true
                    );
                };

                resolve(state.db);
            };

            request.onerror = function () {
                reject(request.error || new Error(
                    "Could not open IndexedDB."
                ));
            };

            request.onblocked = function () {
                setStatus(
                    "Database upgrade blocked by another open tab.",
                    true
                );
            };
        });
    }

    function dbRequest(mode, operation) {
        return new Promise((resolve, reject) => {
            if (!state.db) {
                reject(new Error("Database is not ready."));
                return;
            }

            let transaction;

            try {
                transaction = state.db.transaction(STORE, mode);
                const store = transaction.objectStore(STORE);
                const request = operation(store);

                let result;

                if (request) {
                    request.onsuccess = () => {
                        result = request.result;
                    };

                    request.onerror = () => {
                        reject(request.error || new Error(
                            "Database request failed."
                        ));
                    };
                }

                transaction.oncomplete = () => resolve(result);

                transaction.onerror = () => reject(
                    transaction.error || new Error(
                        "Database transaction failed."
                    )
                );

                transaction.onabort = () => reject(
                    transaction.error || new Error(
                        "Database transaction aborted."
                    )
                );
            } catch (error) {
                reject(error);
            }
        });
    }

    function dbGetAll() {
        return dbRequest("readonly", store => store.getAll());
    }

    function dbGet(id) {
        return dbRequest("readonly", store => store.get(id));
    }

    function dbPut(note) {
        return dbRequest("readwrite", store => store.put(note));
    }

    function dbDelete(id) {
        return dbRequest("readwrite", store => store.delete(id));
    }

    async function refreshNotes() {
        state.notes = await dbGetAll();

        state.notes.sort((a, b) =>
            String(b.updatedAt || b.createdAt || "").localeCompare(
                String(a.updatedAt || a.createdAt || "")
            )
        );

        renderNotes();
        renderMarkers();
        updateCount();
    }

    // ------------------------------------------------------------
    // 3. Dynamically inspect the existing vector layers.
    // ------------------------------------------------------------

    function getLayerTree(collection, result) {
        if (!collection || typeof collection.getArray !== "function") {
            return;
        }

        collection.getArray().forEach(layer => {
            if (!layer) return;

            if (typeof layer.getLayers === "function") {
                getLayerTree(layer.getLayers(), result);
                return;
            }

            if (typeof layer.getSource === "function") {
                const source = layer.getSource();

                if (source &&
                    typeof source.getFeatures === "function") {
                    result.push(layer);
                }
            }
        });
    }

    function getVectorLayers() {
        if (!state.map) return [];

        const result = [];
        getLayerTree(state.map.getLayers(), result);
        return result;
    }

    function layerTitle(layer, index) {
        const name = layer.get("title") ||
            layer.get("name") ||
            layer.get("layerName") ||
            layer.get("display_name");

        return String(name || ("Vector layer " + (index + 1)));
    }

    function getFeatureProperties(feature) {
        if (!feature || typeof feature.getProperties !== "function") {
            return {};
        }

        const props = feature.getProperties();
        const output = {};

        Object.keys(props || {}).forEach(key => {
            if (key === "geometry") return;

            const value = props[key];

            if (value == null ||
                typeof value === "string" ||
                typeof value === "number" ||
                typeof value === "boolean") {
                output[key] = value;
            } else if (Array.isArray(value)) {
                output[key] = JSON.stringify(value);
            } else {
                try {
                    output[key] = JSON.stringify(value);
                } catch (_) {
                    output[key] = String(value);
                }
            }
        });

        return output;
    }

    function getParcelIdentifier(properties) {
        const keys = Object.keys(properties || {});
        const preferred = [
            "Katha No", "Katha_No", "KathaNo",
            "Parcel_num", "Parcel_No", "Parcel No",
            "ParcelNo", "Parcel Number", "Parcel_ID",
            "Sy.No", "Sy.No.", "Sy No", "Sy_No",
            "Survey No", "Survey_No", "Survey Number",
            "LPM No", "LPM_No", "LP No", "LP_No",
            "Name", "name", "ID", "id"
        ];

        for (const wanted of preferred) {
            const match = keys.find(
                key => key.toLowerCase() === wanted.toLowerCase()
            );

            if (match && properties[match] != null &&
                String(properties[match]).trim() !== "") {
                return {
                    field: match,
                    value: String(properties[match])
                };
            }
        }

        for (const key of keys) {
            if (properties[key] != null &&
                String(properties[key]).trim() !== "") {
                return {
                    field: key,
                    value: String(properties[key])
                };
            }
        }

        return { field: "", value: "" };
    }

    function makeParcelData(feature, layer) {
        if (!feature) return null;

        const properties = getFeatureProperties(feature);
        const identifier = getParcelIdentifier(properties);

        return {
            layer: layer ? layerTitle(
                layer,
                getVectorLayers().indexOf(layer)
            ) : "",
            layerId: layer && layer.get("id") != null
                ? String(layer.get("id"))
                : "",
            identifierField: identifier.field,
            identifier: identifier.value,
            properties: properties
        };
    }

    function refreshParcelLayerOptions() {
        const select = $("parcel-layer");
        if (!select) return;

        const previous = select.value;
        const layers = getVectorLayers();

        select.innerHTML = "";

        const automatic = document.createElement("option");
        automatic.value = "";
        automatic.textContent = "Auto-detect parcel at location";
        select.appendChild(automatic);

        layers.forEach((layer, index) => {
            const option = document.createElement("option");
            option.value = String(index);
            option.textContent = layerTitle(layer, index);
            select.appendChild(option);
        });

        if (previous && Number(previous) < layers.length) {
            select.value = previous;
        }
    }

    function detectFeatureAtCoordinate(coordinate) {
        if (!state.map || !coordinate) return null;

        const pixel = state.map.getPixelFromCoordinate(coordinate);
        if (!pixel) return null;

        let found = null;

        try {
            state.map.forEachFeatureAtPixel(
                pixel,
                function (feature, layer) {
                    if (!feature || !layer) return undefined;

                    const source = typeof layer.getSource === "function"
                        ? layer.getSource()
                        : null;

                    if (!source ||
                        typeof source.getFeatures !== "function") {
                        return undefined;
                    }

                    found = { feature, layer };
                    return feature;
                },
                {
                    hitTolerance: 8,
                    layerFilter: layer => {
                        const source = layer &&
                            typeof layer.getSource === "function"
                            ? layer.getSource()
                            : null;

                        return !!source &&
                            typeof source.getFeatures === "function";
                    }
                }
            );
        } catch (error) {
            console.warn("Parcel hit test failed:", error);
        }

        return found;
    }

    function getSelectedLayer() {
        const value = $("parcel-layer")?.value;

        if (value === "" || value == null) return null;

        const layers = getVectorLayers();
        const index = Number(value);

        return Number.isInteger(index) ? layers[index] || null : null;
    }

    function detectParcelAtCoordinate(coordinate) {
        const hit = detectFeatureAtCoordinate(coordinate);

        if (hit) {
            state.selectedFeature = hit.feature;
            state.selectedLayer = hit.layer;
            state.parcel = makeParcelData(hit.feature, hit.layer);
            renderParcelStatus();
            return state.parcel;
        }

        state.selectedFeature = null;
        state.selectedLayer = null;
        state.parcel = null;

        // If a layer is selected, show that no feature was hit
        // rather than inventing a parcel association.
        renderParcelStatus();
        return null;
    }

    function renderParcelStatus() {
        const el = $("parcel-status");
        if (!el) return;

        if (state.parcel) {
            const p = state.parcel;
            el.textContent = p.identifier
                ? "Linked: " + p.identifier +
                  " (" + p.layer + ")"
                : "Parcel feature linked: " + p.layer;
            return;
        }

        el.textContent =
            "No parcel linked. Tap inside a visible vector parcel.";
    }

    // ------------------------------------------------------------
    // 4. CSS and UI
    // ------------------------------------------------------------

    function installCSS() {
        if (document.getElementById(APP + "-css")) return;

        const css = `
#${APP}-button {
  position:fixed; right:16px; bottom:24px; z-index:25000;
  width:54px; height:54px; border:0; border-radius:50%;
  background:#1f6feb; color:#fff; font-size:23px;
  box-shadow:0 3px 14px #0003; cursor:pointer;
}
#${APP}-button:focus-visible,
#${APP}-panel button:focus-visible,
#${APP}-panel input:focus-visible,
#${APP}-panel select:focus-visible,
#${APP}-panel textarea:focus-visible {
  outline:3px solid #84b6ff; outline-offset:2px;
}
#${APP}-panel {
  position:fixed; right:12px; bottom:88px; z-index:25001;
  width:min(390px, calc(100vw - 24px));
  max-height:min(78vh, 760px); overflow:auto;
  background:#fff; color:#1f2937;
  border:1px solid #d8dee8; border-radius:14px;
  box-shadow:0 8px 32px #0003;
  font:14px/1.45 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
  display:none; overscroll-behavior:contain;
}
#${APP}-panel * { box-sizing:border-box; }
#${APP}-panel .fn-header {
  position:sticky; top:0; z-index:2; background:#fff;
  border-bottom:1px solid #e5e7eb; padding:12px 14px;
  display:flex; align-items:center; justify-content:space-between; gap:8px;
}
#${APP}-panel .fn-heading { font-size:17px; font-weight:750; }
#${APP}-panel .fn-body { padding:12px; }
#${APP}-panel .fn-row { display:flex; gap:8px; flex-wrap:wrap; }
#${APP}-panel .fn-field { margin:0 0 11px; min-width:0; }
#${APP}-panel label {
  display:block; font-weight:650; margin-bottom:4px;
}
#${APP}-panel input:not([type=checkbox]):not([type=file]),
#${APP}-panel select,
#${APP}-panel textarea {
  width:100%; min-width:0; border:1px solid #cbd5e1;
  border-radius:8px; padding:9px 10px; background:#fff;
  color:#111827; font:inherit;
}
#${APP}-panel textarea { resize:vertical; min-height:76px; }
#${APP}-panel button {
  border:1px solid #cbd5e1; background:#fff; color:#1f2937;
  border-radius:8px; padding:8px 10px; font:inherit;
  font-weight:600; cursor:pointer;
}
#${APP}-panel button.fn-primary {
  background:#1f6feb; color:#fff; border-color:#1f6feb;
}
#${APP}-panel button.fn-danger {
  color:#b42318; border-color:#f0b7b2;
}
#${APP}-panel button:disabled { opacity:.5; cursor:not-allowed; }
#${APP}-panel .fn-tabs { display:flex; gap:6px; margin-bottom:12px; }
#${APP}-panel .fn-tabs button { flex:1; }
#${APP}-panel .fn-tabs button[aria-pressed=true] {
  color:#fff; background:#1f6feb; border-color:#1f6feb;
}
#${APP}-panel .fn-muted { color:#64748b; font-size:12px; }
#${APP}-panel .fn-status {
  padding:8px 9px; background:#f8fafc; border-radius:8px;
  overflow-wrap:anywhere; margin:8px 0 12px;
}
#${APP}-panel .fn-note {
  padding:10px; border:1px solid #e2e8f0; border-radius:10px;
  margin:8px 0; overflow-wrap:anywhere;
}
#${APP}-panel .fn-note-title { font-weight:750; }
#${APP}-panel .fn-note-meta { font-size:12px; color:#64748b; margin:3px 0 7px; }
#${APP}-panel .fn-note-actions { display:flex; flex-wrap:wrap; gap:6px; }
#${APP}-panel .fn-photo-preview {
  display:block; max-width:100%; max-height:180px;
  border-radius:8px; margin-top:8px; object-fit:contain;
}
#${APP}-panel .fn-hidden { display:none !important; }
#${APP}-panel .fn-count { font-size:12px; color:#64748b; }
#${APP}-panel .fn-divider { border:0; border-top:1px solid #e5e7eb; margin:14px 0; }
@media(max-width:520px) {
  #${APP}-button { right:12px; bottom:14px; width:50px; height:50px; }
  #${APP}-panel {
    left:8px; right:8px; bottom:72px;
    width:auto; max-height:calc(100dvh - 90px);
  }
  #${APP}-panel .fn-header { padding:10px 12px; }
  #${APP}-panel .fn-body { padding:10px; }
}
`;
        const style = document.createElement("style");
        style.id = APP + "-css";
        style.textContent = css;
        document.head.appendChild(style);
    }

    function installUI() {
        if ($( "panel" )) return;

        const button = document.createElement("button");
        button.id = APP + "-button";
        button.type = "button";
        button.title = "Field Notes";
        button.setAttribute("aria-label", "Open Field Notes");
        button.textContent = "📝";
        document.body.appendChild(button);

        const panel = document.createElement("section");
        panel.id = APP + "-panel";
        panel.setAttribute("aria-label", "Field Notes Tool");

        panel.innerHTML = `
<div class="fn-header">
  <div>
    <div class="fn-heading">📝 Field Notes</div>
    <div class="fn-muted">Offline field observations</div>
  </div>
  <button type="button" id="${APP}-close" aria-label="Close panel">✕</button>
</div>
<div class="fn-body">
  <div class="fn-tabs">
    <button type="button" id="${APP}-tab-new" aria-pressed="true">New note</button>
    <button type="button" id="${APP}-tab-list" aria-pressed="false">Saved notes</button>
    <button type="button" id="${APP}-tab-export" aria-pressed="false">Export</button>
  </div>

  <div id="${APP}-status" class="fn-status" role="status">
    Initializing local database…
  </div>

  <div id="${APP}-view-new">
    <div class="fn-row" style="margin-bottom:10px">
      <button type="button" id="${APP}-gps" class="fn-primary">📍 Get GPS</button>
      <button type="button" id="${APP}-tap">⌖ Tap map to locate</button>
    </div>
    <div class="fn-field">
      <label>Location</label>
      <div id="${APP}-coordinates" class="fn-status">No location selected</div>
      <div class="fn-muted">Coordinates are stored in longitude/latitude (WGS84).</div>
    </div>

    <div class="fn-field">
      <label for="${APP}-parcel-layer">Parcel layer</label>
      <select id="${APP}-parcel-layer">
        <option value="">Auto-detect parcel at location</option>
      </select>
      <div id="${APP}-parcel-status" class="fn-status">
        No parcel linked yet.
      </div>
      <div class="fn-muted">
        A parcel is linked only when a feature is actually detected.
        Use map tapping inside a parcel to link it.
      </div>
    </div>

    <div class="fn-field">
      <label for="${APP}-title">Note title *</label>
      <input id="${APP}-title" maxlength="180"
        placeholder="e.g. Western boundary stone missing">
    </div>

    <div class="fn-field">
      <label for="${APP}-category">Category</label>
      <select id="${APP}-category">
        <option>Boundary</option>
        <option>Ownership</option>
        <option>Encroachment</option>
        <option>Crop / Cultivation</option>
        <option>Access / Road</option>
        <option>Water / Irrigation</option>
        <option>Measurement</option>
        <option>Dispute</option>
        <option>General</option>
      </select>
    </div>

    <div class="fn-field">
      <label for="${APP}-description">Observation / details</label>
      <textarea id="${APP}-description" maxlength="12000"
        placeholder="Enter field observations, measurements, landmarks, or follow-up actions…"></textarea>
    </div>

    <div class="fn-field">
      <label for="${APP}-photo">Field photograph (optional)</label>
      <input id="${APP}-photo" type="file"
        accept="image/*" capture="environment">
      <div class="fn-muted">One photo per note. Maximum ${MAX_PHOTO_SIZE / 1024 / 1024} MB.
        The image is stored locally in IndexedDB.</div>
      <img id="${APP}-photo-preview" class="fn-photo-preview fn-hidden"
        alt="Selected field photograph">
      <button type="button" id="${APP}-remove-photo" class="fn-hidden"
        style="margin-top:6px">Remove photo</button>
    </div>

    <div class="fn-row">
      <button type="button" id="${APP}-save" class="fn-primary">Save note</button>
      <button type="button" id="${APP}-reset">Clear form</button>
      <button type="button" id="${APP}-cancel-edit" class="fn-hidden">Cancel edit</button>
    </div>
  </div>

  <div id="${APP}-view-list" class="fn-hidden">
    <div class="fn-field">
      <label for="${APP}-search">Search notes</label>
      <input id="${APP}-search" placeholder="Title, category, survey number…">
    </div>
    <div id="${APP}-count" class="fn-count">0 notes</div>
    <div id="${APP}-notes-list"></div>
  </div>

  <div id="${APP}-view-export" class="fn-hidden">
    <p>Export your saved notes or restore a backup. Keep backups safe because
    browser storage can be cleared.</p>
    <div class="fn-row">
      <button type="button" id="${APP}-csv">Export CSV</button>
      <button type="button" id="${APP}-geojson">Export GeoJSON</button>
      <button type="button" id="${APP}-backup" class="fn-primary">Full backup</button>
    </div>
    <hr class="fn-divider">
    <div class="fn-field">
      <label for="${APP}-restore">Restore from backup</label>
      <input id="${APP}-restore" type="file" accept=".json,application/json">
      <div class="fn-muted">Restore adds notes to this device. Existing notes with
      the same IDs will be replaced.</div>
    </div>
    <button type="button" id="${APP}-restore-button">Restore backup</button>
    <hr class="fn-divider">
    <button type="button" id="${APP}-refresh-layers">Refresh parcel layers</button>
    <div class="fn-muted" style="margin-top:8px">
      This tool stores records on this browser and device. It does not sync
      automatically to other devices.
    </div>
  </div>
</div>`;

        document.body.appendChild(panel);

        button.addEventListener("click", () => {
            const isOpen = panel.style.display === "block";
            panel.style.display = isOpen ? "none" : "block";

            if (!isOpen) {
                refreshParcelLayerOptions();
                refreshNotes().catch(showError);
            }
        });

        $("close").addEventListener("click", closePanel);
        $("tab-new").addEventListener("click", () => showTab("new"));
        $("tab-list").addEventListener("click", () => showTab("list"));
        $("tab-export").addEventListener("click", () => showTab("export"));

        $("gps").addEventListener("click", getGPS);
        $("tap").addEventListener("click", activateMapTap);
        $("save").addEventListener("click", saveCurrentNote);
        $("reset").addEventListener("click", resetForm);
        $("cancel-edit").addEventListener("click", resetForm);

        $("photo").addEventListener("change", onPhotoSelected);
        $("remove-photo").addEventListener("click", removePhoto);

        $("search").addEventListener("input", renderNotes);
        $("csv").addEventListener("click", exportCSV);
        $("geojson").addEventListener("click", exportGeoJSON);
        $("backup").addEventListener("click", exportBackup);
        $("restore-button").addEventListener("click", restoreBackup);
        $("refresh-layers").addEventListener(
            "click", refreshParcelLayerOptions
        );

        $("parcel-layer").addEventListener("change", () => {
            state.selectedFeature = null;
            state.selectedLayer = null;
            state.parcel = null;
            renderParcelStatus();

            // If the last known point lies inside a feature of the chosen
            // layer, attempt a fresh hit test.
            if (state.coordinate) {
                const coordinate = fromLonLat(state.coordinate);
                const hit = detectFeatureAtCoordinate(coordinate);

                if (hit) {
                    const chosen = getSelectedLayer();
                    if (!chosen || chosen === hit.layer) {
                        state.selectedFeature = hit.feature;
                        state.selectedLayer = hit.layer;
                        state.parcel = makeParcelData(
                            hit.feature, hit.layer
                        );
                        renderParcelStatus();
                    }
                }
            }
        });
    }

    function closePanel() {
        const panel = $("panel");
        if (panel) panel.style.display = "none";
        deactivateMapTap();
    }

    function showTab(tab) {
        ["new", "list", "export"].forEach(name => {
            $("view-" + name).classList.toggle(
                "fn-hidden", name !== tab
            );

            $("tab-" + name).setAttribute(
                "aria-pressed",
                name === tab ? "true" : "false"
            );
        });

        if (tab === "list") {
            refreshNotes().catch(showError);
        }

        if (tab === "new") {
            refreshParcelLayerOptions();
        }
    }

    // ------------------------------------------------------------
    // 5. GPS and map-tap location selection.
    // ------------------------------------------------------------

    function setLocation(lonLat, source) {
        if (!lonLat ||
            !Number.isFinite(lonLat[0]) ||
            !Number.isFinite(lonLat[1])) {
            setStatus("Invalid coordinates.", true);
            return;
        }

        state.coordinate = [
            Number(lonLat[0]),
            Number(lonLat[1])
        ];

        const accuracy = source && source.accuracy != null
            ? " | Accuracy: ±" + Math.round(source.accuracy) + " m"
            : "";

        $("coordinates").textContent =
            "Lon: " + formatCoordinate(state.coordinate[0]) +
            " | Lat: " + formatCoordinate(state.coordinate[1]) +
            accuracy;

        if (source && source.label) {
            $("coordinates").textContent += " | " + source.label;
        }

        const projected = fromLonLat(state.coordinate);

        if (projected) {
            const hit = detectFeatureAtCoordinate(projected);
            const selected = getSelectedLayer();

            if (hit && (!selected || selected === hit.layer)) {
                state.selectedFeature = hit.feature;
                state.selectedLayer = hit.layer;
                state.parcel = makeParcelData(
                    hit.feature, hit.layer
                );
            } else {
                state.selectedFeature = null;
                state.selectedLayer = null;
                state.parcel = null;
            }
        }

        renderParcelStatus();
        setStatus("Location selected.", false);
    }

    function getGPS() {
        if (!navigator.geolocation) {
            setStatus("GPS location is not supported by this browser.", true);
            return;
        }

        setStatus("Requesting GPS location…", false);

        navigator.geolocation.getCurrentPosition(
            position => {
                setLocation(
                    [
                        position.coords.longitude,
                        position.coords.latitude
                    ],
                    {
                        accuracy: position.coords.accuracy,
                        label: "GPS"
                    }
                );

                // GPS location may be outside the current map view.
                // Do not force a zoom or change the map view.
            },
            error => {
                const messages = {
                    1: "Location permission denied. Allow location access.",
                    2: "GPS location is currently unavailable.",
                    3: "GPS request timed out. Try again outdoors."
                };

                setStatus(
                    messages[error.code] ||
                    "Could not obtain GPS location.",
                    true
                );
            },
            {
                enableHighAccuracy: true,
                timeout: 20000,
                maximumAge: 0
            }
        );
    }

    function activateMapTap() {
        if (!state.map) {
            setStatus("OpenLayers map is not available.", true);
            return;
        }

        deactivateMapTap();
        state.active = true;
        state.mode = "tap";

        $("tap").textContent = "Tap the map…";
        $("tap").classList.add("fn-primary");
        setStatus("Tap inside a parcel or at an observation point.", false);

        state.mapClickHandler = function (event) {
            if (!state.active) return;

            // Avoid accidentally triggering map tools that listen to
            // the same click. OpenLayers interactions may still respond
            // depending on their own event conditions.
            try {
                if (event.originalEvent) {
                    event.originalEvent.preventDefault();
                    event.originalEvent.stopPropagation();
                }
            } catch (_) {}

            const lonLat = toLonLat(event.coordinate);

            if (lonLat) {
                setLocation(lonLat, { label: "Map tap" });

                // Prefer the hit-tested feature from this exact tap.
                const hit = detectFeatureAtCoordinate(event.coordinate);
                const selected = getSelectedLayer();

                if (hit && (!selected || selected === hit.layer)) {
                    state.selectedFeature = hit.feature;
                    state.selectedLayer = hit.layer;
                    state.parcel = makeParcelData(
                        hit.feature, hit.layer
                    );
                    renderParcelStatus();
                }
            }

            deactivateMapTap();
        };

        state.map.on("singleclick", state.mapClickHandler);
    }

    function deactivateMapTap() {
        state.active = false;

        if (state.map && state.mapClickHandler) {
            try {
                state.map.un("singleclick", state.mapClickHandler);
            } catch (_) {}
        }

        state.mapClickHandler = null;

        if ($("tap")) {
            $("tap").textContent = "⌖ Tap map to locate";
            $("tap").classList.remove("fn-primary");
        }
    }

    // ------------------------------------------------------------
    // 6. Photo handling.
    // ------------------------------------------------------------

    function clearPhotoPreview() {
        const img = $("photo-preview");
        if (img && img.src && img.src.startsWith("blob:")) {
            try { URL.revokeObjectURL(img.src); } catch (_) {}
        }

        if (img) {
            img.removeAttribute("src");
            img.classList.add("fn-hidden");
        }

        if ($("remove-photo")) {
            $("remove-photo").classList.add("fn-hidden");
        }
    }

    function showPhotoPreview(blob) {
        clearPhotoPreview();
        if (!blob) return;

        const url = URL.createObjectURL(blob);
        $("photo-preview").src = url;
        $("photo-preview").classList.remove("fn-hidden");
        $("remove-photo").classList.remove("fn-hidden");
    }

    async function onPhotoSelected(event) {
        const file = event.target.files && event.target.files[0];
        if (!file) return;

        if (!file.type || !file.type.startsWith("image/")) {
            setStatus("Please select an image file.", true);
            event.target.value = "";
            return;
        }

        if (file.size > MAX_PHOTO_SIZE) {
            setStatus(
                "Photo exceeds " +
                (MAX_PHOTO_SIZE / 1024 / 1024) +
                " MB. Choose a smaller image.",
                true
            );
            event.target.value = "";
            return;
        }

        state.photo = file;
        showPhotoPreview(file);
        setStatus("Photo attached. It will be saved with the note.", false);
    }

    function removePhoto() {
        state.photo = null;
        $("photo").value = "";
        clearPhotoPreview();
        setStatus("Photo removed from the form.", false);
    }

    // ------------------------------------------------------------
    // 7. Create, edit and save notes.
    // ------------------------------------------------------------

    function resetForm() {
        state.editId = null;
        state.selectedFeature = null;
        state.selectedLayer = null;
        state.parcel = null;
        state.coordinate = null;
        state.photo = null;

        $("title").value = "";
        $("description").value = "";
        $("category").value = "Boundary";
        $("photo").value = "";
        $("coordinates").textContent = "No location selected";

        clearPhotoPreview();
        renderParcelStatus();

        $("save").textContent = "Save note";
        $("cancel-edit").classList.add("fn-hidden");

        setStatus("Ready to create a new field note.", false);
    }

    function validateForm() {
        const title = $("title").value.trim();

        if (!title) {
            setStatus("Enter a title before saving.", true);
            $("title").focus();
            return false;
        }

        if (!state.coordinate) {
            setStatus(
                "Set a location using GPS or map tapping first.",
                true
            );
            return false;
        }

        return true;
    }

    async function saveCurrentNote() {
        if (state.busy) return;
        if (!validateForm()) return;

        state.busy = true;
        $("save").disabled = true;

        try {
            const old = state.editId
                ? await dbGet(state.editId)
                : null;

            const timestamp = nowISO();

            const note = {
                id: state.editId || uid(),
                title: $("title").value.trim(),
                category: $("category").value,
                description: $("description").value.trim(),

                // Coordinates always stored in WGS84.
                coordinates: [
                    Number(state.coordinate[0]),
                    Number(state.coordinate[1])
                ],

                locationSource:
                    $("coordinates").textContent.includes("GPS")
                        ? "GPS"
                        : "GPS or map",

                parcel: state.parcel
                    ? JSON.parse(JSON.stringify(state.parcel))
                    : (old && old.parcel ? old.parcel : null),

                // Preserve an existing photo when editing and no new
                // photo was selected. Removing a photo clears it.
                photo: state.photo
                    ? state.photo
                    : (old ? old.photo || null : null),

                photoName: state.photo
                    ? (state.photo.name || "field-photo")
                    : (old ? old.photoName || "" : ""),

                createdAt: old ? old.createdAt : timestamp,
                updatedAt: timestamp,
                schemaVersion: 1
            };

            await dbPut(note);
            await refreshNotes();

            setStatus("Field note saved on this device.", false);
            resetForm();
            showTab("list");
        } catch (error) {
            console.error(error);
            setStatus(
                "Could not save note. Browser storage may be full or unavailable.",
                true
            );
        } finally {
            state.busy = false;
            $("save").disabled = false;
        }
    }

    async function editNote(id) {
        const note = await dbGet(id);
        if (!note) {
            setStatus("That note no longer exists.", true);
            return;
        }

        showTab("new");

        state.editId = note.id;
        state.coordinate = note.coordinates
            ? note.coordinates.slice()
            : null;
        state.parcel = note.parcel || null;
        state.photo = null;

        $("title").value = note.title || "";
        $("category").value = note.category || "General";
        $("description").value = note.description || "";
        $("photo").value = "";

        $("coordinates").textContent = note.coordinates
            ? "Lon: " + formatCoordinate(note.coordinates[0]) +
              " | Lat: " + formatCoordinate(note.coordinates[1])
            : "No location selected";

        renderParcelStatus();

        if (note.photo) showPhotoPreview(note.photo);
        else clearPhotoPreview();

        $("save").textContent = "Update note";
        $("cancel-edit").classList.remove("fn-hidden");

        setStatus(
            "Editing note. Leave the photo unchanged to keep it.",
            false
        );
    }

    async function deleteNote(id) {
        const note = await dbGet(id);
        if (!note) return;

        if (!window.confirm(
            'Delete field note "' + (note.title || "Untitled") +
            '"? This cannot be undone.'
        )) return;

        try {
            await dbDelete(id);

            if (state.editId === id) resetForm();

            await refreshNotes();
            setStatus("Field note deleted.", false);
        } catch (error) {
            showError(error);
        }
    }

    // ------------------------------------------------------------
    // 8. Saved-note list and navigation.
    // ------------------------------------------------------------

    function updateCount() {
        const el = $("count");
        if (el) {
            el.textContent = state.notes.length +
                (state.notes.length === 1 ? " note" : " notes");
        }
    }

    function renderNotes() {
        const container = $("notes-list");
        if (!container) return;

        const query = ($("search")?.value || "").trim().toLowerCase();

        const filtered = state.notes.filter(note => {
            const parcel = note.parcel || {};

            const text = [
                note.title,
                note.category,
                note.description,
                parcel.identifier,
                parcel.layer,
                JSON.stringify(parcel.properties || {})
            ].join(" ").toLowerCase();

            return !query || text.includes(query);
        });

        $("count").textContent =
            filtered.length + " shown / " + state.notes.length + " total";

        if (!filtered.length) {
            container.innerHTML =
                '<div class="fn-status">No matching field notes.</div>';
            return;
        }

        container.innerHTML = filtered.map(note => {
            const parcel = note.parcel || {};
            const parcelText = parcel.identifier
                ? escapeHTML(parcel.identifier) +
                  " · " + escapeHTML(parcel.layer || "")
                : "No parcel linked";

            const photoText = note.photo ? " · 📷 Photo" : "";
            const coords = note.coordinates
                ? formatCoordinate(note.coordinates[1]) + ", " +
                  formatCoordinate(note.coordinates[0])
                : "No coordinates";

            return `
<div class="fn-note" data-note="${escapeHTML(note.id)}">
  <div class="fn-note-title">${escapeHTML(note.title || "Untitled")}</div>
  <div class="fn-note-meta">
    ${escapeHTML(note.category || "General")} ·
    ${escapeHTML(new Date(note.updatedAt || note.createdAt).toLocaleString())}
  </div>
  <div>${escapeHTML((note.description || "").slice(0, 220))}</div>
  <div class="fn-note-meta">${parcelText}${photoText}</div>
  <div class="fn-note-meta">${escapeHTML(coords)}</div>
  <div class="fn-note-actions">
    <button type="button" data-action="show">Show on map</button>
    <button type="button" data-action="edit">Edit</button>
    <button type="button" data-action="delete" class="fn-danger">Delete</button>
  </div>
</div>`;
        }).join("");

        container.querySelectorAll("[data-note]").forEach(card => {
            const id = card.getAttribute("data-note");

            card.querySelectorAll("button[data-action]").forEach(button => {
                button.addEventListener("click", () => {
                    const action = button.getAttribute("data-action");

                    if (action === "show") showNoteOnMap(id);
                    if (action === "edit") editNote(id).catch(showError);
                    if (action === "delete") deleteNote(id).catch(showError);
                });
            });
        });
    }

    function showNoteOnMap(id) {
        const note = state.notes.find(item => item.id === id);
        if (!note || !note.coordinates || !state.map) return;

        const coordinate = fromLonLat(note.coordinates);
        if (!coordinate) return;

        const view = state.map.getView();

        view.animate({
            center: coordinate,
            duration: 350
        });

        const currentZoom = view.getZoom();
        const maxZoom = view.getMaxZoom
            ? view.getMaxZoom()
            : 28;

        if (currentZoom == null || currentZoom < 18) {
            view.animate({
                zoom: Math.min(18, maxZoom || 18),
                duration: 250
            });
        }

        showTab("list");
        setStatus("Moved map to: " + note.title, false);
    }

    // ------------------------------------------------------------
    // 9. Map marker layer.
    // ------------------------------------------------------------

    function createMarkerLayer() {
        const ol = getOL();
        if (!ol || !state.map || !ol.layer || !ol.source ||
            !ol.Feature || !ol.geom || !ol.style) {
            console.warn("OpenLayers marker APIs are unavailable.");
            return;
        }

        const source = new ol.source.Vector();

        state.markerLayer = new ol.layer.Vector({
            source: source,
            visible: true,
            zIndex: 24000,
            style: function (feature) {
                const category = feature.get("category") || "General";

                let fill = "#1f6feb";
                if (category === "Encroachment") fill = "#dc2626";
                if (category === "Boundary") fill = "#15803d";
                if (category === "Ownership") fill = "#7c3aed";

                return new ol.style.Style({
                    image: new ol.style.Circle({
                        radius: 7,
                        fill: new ol.style.Fill({ color: fill }),
                        stroke: new ol.style.Stroke({
                            color: "#ffffff",
                            width: 2
                        })
                    }),
                    text: new ol.style.Text({
                        text: String(feature.get("shortTitle") || ""),
                        offsetY: -14,
                        font: "bold 12px sans-serif",
                        fill: new ol.style.Fill({ color: "#111827" }),
                        stroke: new ol.style.Stroke({
                            color: "#ffffff",
                            width: 3
                        })
                    })
                });
            }
        });

        state.markerLayer.set("title", "Field Notes");
        state.markerLayer.set("name", "Field Notes");
        state.markerLayer.set("fieldNotesToolLayer", true);

        state.map.addLayer(state.markerLayer);

        // Keep the marker layer out of parcel auto-detection because
        // it is a dedicated note layer rather than a parcel layer.
    }

    function renderMarkers() {
        if (!state.markerLayer || !getOL()) return;

        const ol = getOL();
        const source = state.markerLayer.getSource();
        source.clear();

        state.notes.forEach(note => {
            if (!note.coordinates) return;

            const coordinate = fromLonLat(note.coordinates);
            if (!coordinate) return;

            const feature = new ol.Feature({
                geometry: new ol.geom.Point(coordinate),
                noteId: note.id,
                title: note.title || "",
                category: note.category || "General",
                shortTitle: (note.title || "").slice(0, 24)
            });

            source.addFeature(feature);
        });
    }

    function installMarkerClick() {
        if (!state.map) return;

        state.map.on("singleclick", function (event) {
            // If the user is placing a note, the placement handler owns
            // this click.
            if (state.active) return;

            let found = null;

            try {
                state.map.forEachFeatureAtPixel(
                    event.pixel,
                    feature => {
                        if (feature.get("noteId")) {
                            found = feature;
                            return feature;
                        }
                        return undefined;
                    },
                    {
                        hitTolerance: 8,
                        layerFilter: layer =>
                            layer === state.markerLayer
                    }
                );
            } catch (_) {}

            if (found) {
                const noteId = found.get("noteId");
                const note = state.notes.find(
                    item => item.id === noteId
                );

                if (note) {
                    $("panel").style.display = "block";
                    showTab("list");

                    setStatus(
                        (note.title || "Field note") +
                        (note.description
                            ? ": " + note.description.slice(0, 180)
                            : ""),
                        false
                    );
                }
            }
        });
    }

    // ------------------------------------------------------------
    // 10. CSV export.
    // ------------------------------------------------------------

    function csvEscape(value) {
        if (value == null) return "";

        let text = typeof value === "object"
            ? JSON.stringify(value)
            : String(value);

        // Prevent spreadsheet formula injection when opening CSV files.
        if (/^[\s]*[=+\-@]/.test(text)) {
            text = "'" + text;
        }

        return '"' + text.replace(/"/g, '""') + '"';
    }

    async function exportCSV() {
        try {
            const notes = await dbGetAll();

            const columns = [
                "id", "title", "category", "description",
                "longitude", "latitude", "parcel_layer",
                "parcel_identifier_field", "parcel_identifier",
                "parcel_properties", "createdAt", "updatedAt",
                "photo_present", "photo_name"
            ];

            const rows = notes.map(note => {
                const parcel = note.parcel || {};

                return [
                    note.id,
                    note.title,
                    note.category,
                    note.description,
                    note.coordinates?.[0],
                    note.coordinates?.[1],
                    parcel.layer,
                    parcel.identifierField,
                    parcel.identifier,
                    parcel.properties || {},
                    note.createdAt,
                    note.updatedAt,
                    note.photo ? "yes" : "no",
                    note.photoName || ""
                ];
            });

            const csv = [
                columns.map(csvEscape).join(","),
                ...rows.map(row => row.map(csvEscape).join(","))
            ].join("\r\n");

            downloadText(
                "\uFEFF" + csv,
                "field-notes-" + new Date().toISOString().slice(0, 10) + ".csv",
                "text/csv;charset=utf-8"
            );

            setStatus("CSV export created.", false);
        } catch (error) {
            showError(error);
        }
    }

    // ------------------------------------------------------------
    // 11. GeoJSON export.
    // ------------------------------------------------------------

    async function exportGeoJSON() {
        try {
            const notes = await dbGetAll();

            const geojson = {
                type: "FeatureCollection",
                name: "Field Notes",
                features: notes
                    .filter(note =>
                        note.coordinates &&
                        note.coordinates.length >= 2
                    )
                    .map(note => ({
                        type: "Feature",
                        id: note.id,
                        geometry: {
                            type: "Point",
                            coordinates: [
                                Number(note.coordinates[0]),
                                Number(note.coordinates[1])
                            ]
                        },
                        properties: {
                            id: note.id,
                            title: note.title || "",
                            category: note.category || "",
                            description: note.description || "",
                            parcel_layer: note.parcel?.layer || "",
                            parcel_identifier:
                                note.parcel?.identifier || "",
                            parcel_identifier_field:
                                note.parcel?.identifierField || "",
                            parcel_properties:
                                note.parcel?.properties || {},
                            createdAt: note.createdAt || "",
                            updatedAt: note.updatedAt || "",
                            photo_present: !!note.photo,
                            photo_name: note.photoName || ""
                        }
                    })),
                crs: {
                    type: "name",
                    properties: {
                        name: "urn:ogc:def:crs:OGC:1.3:CRS84"
                    }
                }
            };

            downloadText(
                JSON.stringify(geojson, null, 2),
                "field-notes-" + new Date().toISOString().slice(0, 10) + ".geojson",
                "application/geo+json;charset=utf-8"
            );

            setStatus("GeoJSON export created.", false);
        } catch (error) {
            showError(error);
        }
    }

    // ------------------------------------------------------------
    // 12. Full JSON backup with embedded photos.
    // ------------------------------------------------------------

    function blobToDataURL(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(
                reader.error || new Error("Could not read photo.")
            );
            reader.readAsDataURL(blob);
        });
    }

    function dataURLToBlob(dataURL) {
        const parts = String(dataURL).split(",");
        if (parts.length < 2) throw new Error("Invalid photo data.");

        const match = parts[0].match(/data:([^;]+);base64/i);
        if (!match) throw new Error("Unsupported photo encoding.");

        const mime = match[1];
        const binary = atob(parts[1]);
        const bytes = new Uint8Array(binary.length);

        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }

        return new Blob([bytes], { type: mime });
    }

    async function exportBackup() {
        try {
            setStatus("Preparing backup, including photos…", false);

            const notes = await dbGetAll();
            const output = [];

            for (const note of notes) {
                const copy = { ...note };

                if (note.photo instanceof Blob) {
                    copy.photoDataURL = await blobToDataURL(note.photo);
                    copy.photo = null;
                } else {
                    copy.photoDataURL = null;
                    copy.photo = null;
                }

                output.push(copy);
            }

            const backup = {
                application: "Web Map Survey Field Notes",
                format: "field-notes-backup",
                version: 1,
                exportedAt: nowISO(),
                count: output.length,
                notes: output
            };

            const text = JSON.stringify(backup);

            if (text.length > MAX_BACKUP_SIZE) {
                setStatus(
                    "Backup exceeds the configured 100 MB safety limit. " +
                    "Export fewer/lower-size photos or reduce the number of notes.",
                    true
                );
                return;
            }

            downloadText(
                JSON.stringify(backup, null, 2),
                "field-notes-backup-" +
                    new Date().toISOString().slice(0, 10) + ".json",
                "application/json;charset=utf-8"
            );

            setStatus("Full backup created, including attached photos.", false);
        } catch (error) {
            showError(error);
        }
    }

    async function restoreBackup() {
        const input = $("restore");
        const file = input.files && input.files[0];

        if (!file) {
            setStatus("Choose a JSON backup file first.", true);
            return;
        }

        if (file.size > MAX_BACKUP_SIZE) {
            setStatus("Backup file is larger than the 100 MB safety limit.", true);
            return;
        }

        if (!window.confirm(
            "Restore this backup? Notes with matching IDs will be replaced."
        )) return;

        try {
            setStatus("Reading backup…", false);

            const raw = await file.text();
            const backup = JSON.parse(raw);

            if (!backup ||
                backup.format !== "field-notes-backup" ||
                !Array.isArray(backup.notes)) {
                throw new Error("This is not a valid Field Notes backup.");
            }

            let restored = 0;

            for (const item of backup.notes) {
                if (!item || !item.id || !Array.isArray(item.coordinates)) {
                    continue;
                }

                const lon = Number(item.coordinates[0]);
                const lat = Number(item.coordinates[1]);

                if (!Number.isFinite(lon) || !Number.isFinite(lat) ||
                    lon < -180 || lon > 180 ||
                    lat < -90 || lat > 90) {
                    continue;
                }

                const note = {
                    id: String(item.id),
                    title: String(item.title || "Untitled"),
                    category: String(item.category || "General"),
                    description: String(item.description || ""),
                    coordinates: [lon, lat],
                    locationSource: String(item.locationSource || "Restored"),
                    parcel: item.parcel && typeof item.parcel === "object"
                        ? item.parcel
                        : null,
                    photo: item.photoDataURL
                        ? dataURLToBlob(item.photoDataURL)
                        : null,
                    photoName: String(item.photoName || ""),
                    createdAt: item.createdAt || nowISO(),
                    updatedAt: item.updatedAt || nowISO(),
                    schemaVersion: 1
                };

                await dbPut(note);
                restored++;
            }

            await refreshNotes();

            setStatus(
                "Restore complete. " + restored + " note(s) imported.",
                false
            );

            input.value = "";
        } catch (error) {
            showError(error);
        }
    }

    // ------------------------------------------------------------
    // 13. Errors, initialization and public API.
    // ------------------------------------------------------------

    function showError(error) {
        console.error("[Field Notes Tool]", error);

        const message = error && error.message
            ? error.message
            : String(error || "Unknown error");

        setStatus("Error: " + message, true);
    }

    async function initialize() {
        installCSS();
        installUI();

        state.map = findMap();

        if (!state.map) {
            setStatus(
                "OpenLayers map not found. Load this script after QGIS2Web creates the map.",
                true
            );
            console.error(
                "Field Notes Tool: could not find a global OpenLayers map."
            );
            return;
        }

        if (!getOL()) {
            setStatus("OpenLayers library not found.", true);
            return;
        }

        try {
            await openDatabase();

            createMarkerLayer();
            installMarkerClick();

            refreshParcelLayerOptions();
            await refreshNotes();

            state.initialized = true;

            setStatus(
                "Ready. GPS, map tapping and local storage are available.",
                false
            );

            console.info("Field Notes Tool initialized.");
        } catch (error) {
            showError(error);
        }
    }

    window.FieldNotesTool = {
        initialized: false,

        open: function () {
            if ($("panel")) $("panel").style.display = "block";
        },

        close: closePanel,

        refresh: function () {
            return refreshNotes();
        },

        refreshParcelLayers: refreshParcelLayerOptions,

        exportCSV: exportCSV,
        exportGeoJSON: exportGeoJSON,
        exportBackup: exportBackup,

        // Diagnostic helper: returns a summary, not the full photo data.
        diagnostics: function () {
            return {
                initialized: state.initialized,
                mapFound: !!state.map,
                databaseReady: !!state.db,
                vectorLayerCount: getVectorLayers().length,
                noteCount: state.notes.length,
                markerLayerReady: !!state.markerLayer,
                currentProjection: getProjection()
                    ? getProjection().getCode()
                    : null
            };
        }
    };

    // Retry briefly if this script was included before the map finished
    // loading. No timer loop continues after the bounded retry count.
    let attempts = 0;

    function startWhenReady() {
        if (findMap()) {
            initialize().catch(showError);
            return;
        }

        attempts++;

        if (attempts < 20) {
            setTimeout(startWhenReady, 500);
        } else {
            installCSS();
            installUI();
            setStatus(
                "Map not detected. Include this script after the QGIS2Web map script.",
                true
            );
        }
    }

    startWhenReady();

})();
