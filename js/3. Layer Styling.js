// ============================================================
// 🎨 DYNAMIC LAYER STYLE EDITOR (v2.5)
// QGIS2WEB + OPENLAYERS  —  SINGLE FILE, DROP-IN
//
// v2.5 CHANGELOG
//  ✔ Mobile Width Constraint & Auto-Centering — Floating centered card layout on mobile
//  ✔ Dynamic Max-Height Engine — Automatically limits panel height to fit the screen
//  ✔ Pinned Header & Footer — "Apply & Save" remains permanently visible
//  ✔ Custom styled vertical scrollbars added to panel body & category list
//  ✔ Style Property Overrides — Bypass stylesheet !important rules
//  ✔ Self-registers with MapToolManager (drag + hide + persist)
//  ✔ NO inline position in CSS — Tool Manager controls all
//  ✔ Panel auto-follows the button wherever you drag it
//  ✔ Compact mobile-first UI (collapsible sections)
//  ✔ Touch-friendly controls (larger tap targets)
//  ✔ Closes on maptool:editmode / maptool:visibility / ESC
//  ✔ Click-outside closes the panel
// ============================================================

(function () {
    "use strict";

    /* ========================================================
       1. CONFIGURATION
       ======================================================== */
    var CONFIG = {
        toolId:   "style-btn",
        toolName: "Style Editor",
        toolIcon: "🎨",

        buttonId: "dynamic-style-open-button",
        panelId:  "dynamic-style-editor-panel",

        btnSize:   40,
        panelWidth: 310,
        panelGap:  8,

        defaults: { top: 236, left: 12 },

        storageKey: "QGIS2WEB_DYNAMIC_LAYER_STYLES_V2"
    };

    if (typeof ol === "undefined") {
        console.error("🎨 Style Editor: OpenLayers (ol) not found.");
        return;
    }

    /* ========================================================
       2. STATE
       ======================================================== */
    var mapRef = null;
    var button = null;
    var panel = null;
    var panelOpen = false;
    var currentLayer = null;

    var el = {};  // All form field references

    /* ========================================================
       3. TOOL MANAGER REGISTRATION
       ======================================================== */
    function registerWithToolManager() {
        var descriptor = {
            id:       CONFIG.toolId,
            name:     CONFIG.toolName,
            icon:     CONFIG.toolIcon,
            selector: "#" + CONFIG.buttonId,
            defaults: CONFIG.defaults,
            visible:  true
        };

        window.MapToolRegistry = window.MapToolRegistry || [];
        var exists = window.MapToolRegistry.some(function (c) {
            return c.id === descriptor.id;
        });
        if (!exists) window.MapToolRegistry.push(descriptor);

        if (window.MapToolManager && window.MapToolManager.register) {
            window.MapToolManager.register(descriptor);
        }
    }

    /* ========================================================
       4. STORAGE
       ======================================================== */
    function getSavedStyles() {
        try {
            var saved = localStorage.getItem(CONFIG.storageKey);
            return saved ? JSON.parse(saved) : {};
        } catch (e) { return {}; }
    }

    function saveAllStyles(styles) {
        try { localStorage.setItem(CONFIG.storageKey, JSON.stringify(styles)); }
        catch (e) {}
    }

    /* ========================================================
       5. MAP + LAYERS
       ======================================================== */
    function getMap() {
        if (mapRef) return mapRef;
        if (typeof map !== "undefined" && map && typeof map.getLayers === "function") {
            mapRef = map; return mapRef;
        }
        if (window.map && typeof window.map.getLayers === "function") {
            mapRef = window.map; return mapRef;
        }
        return null;
    }

    function getLayerName(layer) {
        if (!layer) return "Layer";
        return layer.get("popuplayertitle") || layer.get("title") ||
               layer.get("name") || layer.get("layerName") || "Layer";
    }

    function getLayerKey(layer) {
        var name = getLayerName(layer);
        var source = layer.getSource();
        var url = "";
        if (source && typeof source.getUrl === "function") {
            try { url = source.getUrl() || ""; } catch (e) {}
        }
        return name + "|" + url;
    }

    function getVectorLayers() {
        var m = getMap();
        if (!m) return [];

        var layers = [];
        var seen = [];

        m.getLayers().forEach(function (layer) {
            if (!(layer instanceof ol.layer.Vector || layer instanceof ol.layer.VectorImage)) return;

            var excluded = [
                "featureOverlay", "measureLayer", "geolocateOverlay",
                "stage14MeasureLayer", "stage14SnapLayer"
            ];
            var title = getLayerName(layer);
            if (excluded.indexOf(title) !== -1) return;

            var source = layer.getSource();
            if (!source || typeof source.getFeatures !== "function") return;
            var features = source.getFeatures();
            var isPmtilesVector = layer.get("pmtilesType") === "vector" ||
                                  !!layer.get("pmtilesMapLibreMap");
            if ((!features || !features.length) && !isPmtilesVector) return;

            if (!title || title === "Layer") return;

            // Dedupe
            var duplicate = false;
            for (var i = 0; i < seen.length; i++) {
                if (seen[i].layer === layer) { duplicate = true; break; }
                if (seen[i].layer.getSource() === source && getLayerName(seen[i].layer) === title) {
                    duplicate = true; break;
                }
            }
            if (duplicate) return;

            seen.push({ layer: layer });
            layers.push(layer);
        });

        return layers;
    }

    function getLayerFields(layer) {
        var fields = [];
        if (!layer || !layer.getSource()) return fields;

        var cachedFields = layer.get("pmtilesAttributeFields");
        if (Array.isArray(cachedFields)) fields = cachedFields.slice();
        var features = layer.getSource().getFeatures();

        features.some(function (feature) {
            var props = feature.getProperties();
            Object.keys(props).forEach(function (key) {
                if (key !== "geometry" && key !== "layerObject" && key !== "idO" &&
                    key !== "__pmtilesMapLibreHit") {
                    if (fields.indexOf(key) === -1) fields.push(key);
                }
            });
            return fields.length > 0;
        });

        var glMap = layer.get("pmtilesMapLibreMap");
        if (glMap && glMap.isStyleLoaded()) {
            try {
                var sourceId = layer.get("pmtilesMapLibreSource") || "cadastral";
                var sourceLayer = layer.get("pmtilesMapLibreSourceLayer");
                var renderedSourceFeatures = glMap.querySourceFeatures(sourceId, sourceLayer ? { sourceLayer: sourceLayer } : undefined);
                renderedSourceFeatures.forEach(function (feature) {
                    Object.keys(feature.properties || {}).forEach(function (key) {
                        if (fields.indexOf(key) === -1) fields.push(key);
                    });
                });
            } catch (ignore) {}
            ["objectid_1", "objectid"].forEach(function (field) {
                if (fields.indexOf(field) === -1) fields.push(field);
            });
            layer.set("pmtilesAttributeFields", fields.slice());
        }

        return fields.sort();
    }

    function getUniqueValues(layer, field) {
        var values = [];
        if (!layer || !layer.getSource() || !field) return values;

        var features = layer.getSource().getFeatures();
        var map = {};

        features.forEach(function (f) {
            var v = f.get(field);
            if (v !== undefined && v !== null && String(v).trim() !== "") {
                var t = String(v);
                if (!map[t]) { map[t] = true; values.push(t); }
            }
        });

        return values.sort(function (a, b) {
            return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
        });
    }

    /* ========================================================
       6. COLORS
       ======================================================== */
    function randomColor(index) {
        var colors = [
            "#e6194b", "#3cb44b", "#ffe119", "#4363d8", "#f58231",
            "#911eb4", "#46f0f0", "#f032e6", "#bcf60c", "#fabebe",
            "#008080", "#e6beff", "#9a6324", "#fffac8", "#800000",
            "#aaffc3", "#808000", "#ffd8b1", "#000075", "#808080",
            "#42d4f4", "#bfef45", "#469990", "#dcbeff", "#9A6324"
        ];
        return colors[index % colors.length];
    }

    function hexToRgba(hex, opacity) {
        if (!hex) hex = "#ffffff";
        hex = hex.replace("#", "");
        if (hex.length === 3) hex = hex[0]+hex[0]+hex[1]+hex[1]+hex[2]+hex[2];
        var r = parseInt(hex.substring(0, 2), 16);
        var g = parseInt(hex.substring(2, 4), 16);
        var b = parseInt(hex.substring(4, 6), 16);
        return "rgba(" + r + "," + g + "," + b + "," + opacity + ")";
    }

    /* ========================================================
       7. CSS INJECTION (With Custom Scrollbars)
       ======================================================== */
    function injectCSS() {
        if (document.getElementById("dynamic-style-css-v2")) return;

        var css = document.createElement("style");
        css.id = "dynamic-style-css-v2";
        css.textContent = '\
\
/* ============ BUTTON ============ */\
#' + CONFIG.buttonId + ' {\
    position: fixed;\
    top: ' + CONFIG.defaults.top + 'px;\
    left: ' + CONFIG.defaults.left + 'px;\
    right: auto;\
    bottom: auto;\
\
    width: ' + CONFIG.btnSize + 'px;\
    height: ' + CONFIG.btnSize + 'px;\
    min-width: ' + CONFIG.btnSize + 'px;\
    min-height: ' + CONFIG.btnSize + 'px;\
\
    padding: 0;\
    margin: 0;\
\
    border: 1px solid var(--ui-border, #d7dce3);\
    border-radius: var(--ui-radius-sm, 7px);\
    background: var(--ui-bg, #fff);\
    color: var(--ui-text, #1d2430);\
    box-shadow: var(--ui-shadow-sm, 0 1px 4px rgba(16,24,40,.16));\
\
    cursor: pointer;\
    z-index: 17000;\
\
    display: flex;\
    align-items: center;\
    justify-content: center;\
\
    font-size: 18px;\
    line-height: 1;\
\
    box-sizing: border-box;\
    -webkit-tap-highlight-color: transparent;\
\
    transition: background .15s ease, border-color .15s ease;\
}\
\
#' + CONFIG.buttonId + ':hover {\
    background: var(--ui-bg-hover, #eef1f5);\
    border-color: var(--ui-accent, #1f6feb);\
}\
\
#' + CONFIG.buttonId + '.dse-open {\
    background: var(--ui-accent, #1f6feb);\
    border-color: var(--ui-accent, #1f6feb);\
    color: #fff;\
}\
\
body.drag-edit-mode #' + CONFIG.buttonId + ',\
body.drag-edit-mode #' + CONFIG.buttonId + ':hover,\
#' + CONFIG.buttonId + '.is-dragging {\
    transform: none !important;\
}\
\
\
/* ============ PANEL (Flexbox Container) ============ */\
#' + CONFIG.panelId + ' {\
    position: fixed;\
    top: ' + CONFIG.defaults.top + 'px;\
    left: ' + (CONFIG.defaults.left + CONFIG.btnSize + CONFIG.panelGap) + 'px;\
    right: auto;\
    bottom: auto;\
\
    width: ' + CONFIG.panelWidth + 'px;\
    max-width: calc(100vw - 24px);\
    max-height: calc(100vh - 24px);\
\
    overflow: hidden;\
\
    background: var(--ui-bg, #fff);\
    border: 1px solid var(--ui-border, #d7dce3);\
    border-radius: var(--ui-radius, 10px);\
    box-shadow: 0 8px 32px rgba(0,0,0,.25);\
\
    font-family: var(--ui-font, "Segoe UI", Roboto, system-ui, sans-serif);\
    font-size: 12px;\
    color: var(--ui-text, #1d2430);\
\
    z-index: 53000;\
    display: none;\
    flex-direction: column;\
    box-sizing: border-box;\
}\
\
#' + CONFIG.panelId + '.dse-visible {\
    display: flex;\
    animation: dse-fade .16s ease;\
}\
\
@keyframes dse-fade {\
    from { opacity: 0; transform: translateY(6px); }\
    to   { opacity: 1; transform: translateY(0); }\
}\
\
#' + CONFIG.panelId + ' * { box-sizing: border-box; }\
\
\
/* ============ HEADER ============ */\
.dse-head {\
    display: flex;\
    align-items: center;\
    justify-content: space-between;\
    gap: 8px;\
    padding: 10px 12px;\
    background: linear-gradient(135deg, #263238, #37474f);\
    color: #fff;\
    flex-shrink: 0;\
    border-radius: var(--ui-radius, 10px) var(--ui-radius, 10px) 0 0;\
}\
\
.dse-title { font-size: 13px; font-weight: 700; }\
.dse-subtitle { font-size: 10px; opacity: .7; margin-top: 1px; }\
\
.dse-close {\
    width: 26px; height: 26px; flex-shrink: 0;\
    border: none; border-radius: 5px;\
    background: rgba(255,255,255,.15);\
    color: #fff; font-size: 17px; line-height: 1;\
    cursor: pointer;\
    display: flex; align-items: center; justify-content: center;\
}\
\
.dse-close:hover { background: rgba(255,255,255,.3); }\
\
\
/* ============ BODY & CUSTOM SCROLLBAR ============ */\
.dse-body {\
    padding: 10px;\
    overflow-y: auto;\
    -webkit-overflow-scrolling: touch;\
    flex: 1;\
    min-height: 0;\
}\
\
.dse-body::-webkit-scrollbar {\
    width: 6px !important;\
}\
\
.dse-body::-webkit-scrollbar-track {\
    background: rgba(0, 0, 0, 0.02) !important;\
    border-radius: 3px !important;\
}\
\
.dse-body::-webkit-scrollbar-thumb {\
    background: var(--ui-border-strong, #aeb6c2) !important;\
    border-radius: 3px !important;\
}\
\
.dse-body::-webkit-scrollbar-thumb:hover {\
    background: var(--ui-accent, #1f6feb) !important;\
}\
\
.dse-body label {\
    display: block;\
    font-size: 10.5px;\
    font-weight: 700;\
    margin: 0 0 3px;\
    color: var(--ui-text-muted, #5b6472);\
    text-transform: uppercase;\
    letter-spacing: .3px;\
}\
\
.dse-hint {\
    margin: -2px 0 7px;\
    color: var(--ui-text-muted, #687386);\
    font-size: 10px;\
    line-height: 1.35;\
}\
\
.dse-body select,\
.dse-body input[type="number"],\
.dse-body input[type="text"] {\
    width: 100%;\
    height: 30px;\
    padding: 4px 7px;\
    margin-bottom: 7px;\
    border: 1px solid var(--ui-border, #d7dce3);\
    border-radius: var(--ui-radius-sm, 7px);\
    background: var(--ui-bg-subtle, #f5f7fa);\
    color: var(--ui-text, #1d2430);\
    font-family: inherit;\
    font-size: 11px;\
    outline: none;\
}\
\
.dse-body input[type="color"] {\
    width: 100%;\
    height: 30px;\
    padding: 2px;\
    margin-bottom: 7px;\
    border: 1px solid var(--ui-border, #d7dce3);\
    border-radius: var(--ui-radius-sm, 7px);\
    background: var(--ui-bg, #fff);\
    cursor: pointer;\
}\
\
.dse-body select:focus,\
.dse-body input:focus {\
    border-color: var(--ui-accent, #1f6feb);\
    box-shadow: 0 0 0 3px var(--ui-accent-soft, rgba(31,111,235,.12));\
}\
\
\
/* ============ SECTIONS (COLLAPSIBLE) ============ */\
.dse-sec {\
    margin-bottom: 8px;\
    border: 1px solid var(--ui-border-soft, #e5e7eb);\
    border-radius: var(--ui-radius-sm, 7px);\
    background: var(--ui-bg-subtle, #fafafa);\
    overflow: hidden;\
}\
\
.dse-sec-head {\
    display: flex;\
    align-items: center;\
    justify-content: space-between;\
    padding: 7px 10px;\
    font-size: 11.5px;\
    font-weight: 700;\
    color: var(--ui-text, #263238);\
    background: var(--ui-bg-subtle, #f0f4f7);\
    cursor: pointer;\
    user-select: none;\
    transition: background .13s ease;\
    border-bottom: 1px solid transparent;\
}\
\
.dse-sec-head:hover { background: var(--ui-bg-hover, #e3e9ee); }\
\
.dse-sec.open .dse-sec-head { border-bottom-color: var(--ui-border-soft, #e5e7eb); }\
\
.dse-sec-caret {\
    font-size: 10px;\
    transition: transform .2s ease;\
    opacity: .6;\
}\
\
.dse-sec.open .dse-sec-caret { transform: rotate(90deg); }\
\
.dse-sec-body {\
    display: none;\
    padding: 10px;\
}\
\
.dse-sec.open .dse-sec-body { display: block; }\
\
\
/* ============ TWO-COLUMN LAYOUT ============ */\
.dse-grid {\
    display: grid;\
    grid-template-columns: 1fr 1fr;\
    gap: 7px;\
}\
\
.dse-grid > div { min-width: 0; }\
\
\
/* ============ RANGE ============ */\
.dse-range-row {\
    display: flex;\
    align-items: center;\
    gap: 7px;\
    margin-bottom: 7px;\
}\
\
.dse-range-row input[type="range"] {\
    flex: 1;\
    height: 4px;\
}\
\
.dse-range-row span {\
    width: 36px;\
    text-align: right;\
    font-size: 10.5px;\
    font-weight: 700;\
    color: var(--ui-text-muted, #5b6472);\
}\
\
\
/* ============ CHECKBOX ============ */\
.dse-check {\
    display: flex !important;\
    align-items: center;\
    gap: 7px;\
    cursor: pointer;\
    margin: 0 0 8px !important;\
    font-size: 11.5px !important;\
    font-weight: 500 !important;\
    text-transform: none !important;\
    letter-spacing: 0 !important;\
    color: var(--ui-text, #1d2430) !important;\
}\
\
.dse-check input {\
    width: auto !important;\
    height: auto !important;\
    margin: 0 !important;\
    cursor: pointer;\
}\
\
\
/* ============ CATEGORY ROWS & SCROLLBAR ============ */\
.dse-cat-list {\
    max-height: 180px;\
    overflow-y: auto;\
    margin-top: 6px;\
    padding: 4px;\
    background: var(--ui-bg, #fff);\
    border: 1px solid var(--ui-border-soft, #e5e7eb);\
    border-radius: var(--ui-radius-sm, 7px);\
}\
\
.dse-cat-list::-webkit-scrollbar {\
    width: 5px !important;\
}\
\
.dse-cat-list::-webkit-scrollbar-track {\
    background: rgba(0, 0, 0, 0.01) !important;\
}\
\
.dse-cat-list::-webkit-scrollbar-thumb {\
    background: var(--ui-border-strong, #aeb6c2) !important;\
    border-radius: 3px !important;\
}\
\
.dse-cat-row {\
    display: flex;\
    align-items: center;\
    justify-content: space-between;\
    gap: 7px;\
    margin-bottom: 3px;\
    padding: 4px 6px;\
    background: var(--ui-bg-subtle, #f5f7fa);\
    border-radius: 4px;\
}\
\
.dse-cat-row:last-child { margin-bottom: 0; }\
\
.dse-cat-name {\
    flex: 1;\
    overflow: hidden;\
    text-overflow: ellipsis;\
    white-space: nowrap;\
    font-size: 11px;\
    font-weight: 500;\
    color: var(--ui-text, #1d2430);\
}\
\
.dse-cat-color {\
    width: 36px !important;\
    height: 24px !important;\
    flex-shrink: 0;\
    margin: 0 !important;\
    padding: 1px !important;\
    border-radius: 4px !important;\
}\
\
\
/* ============ FOOTER BUTTONS ============ */\
.dse-footer {\
    display: flex;\
    gap: 6px;\
    padding: 10px;\
    border-top: 1px solid var(--ui-border-soft, #e5e7eb);\
    background: var(--ui-bg-subtle, #f5f7fa);\
    flex-shrink: 0;\
}\
\
.dse-btn {\
    flex: 1;\
    height: 34px;\
    border: 1px solid var(--ui-border, #d7dce3);\
    border-radius: var(--ui-radius-sm, 7px);\
    background: var(--ui-bg, #fff);\
    color: var(--ui-text, #374151);\
    font-family: inherit;\
    font-size: 11.5px;\
    font-weight: 700;\
    cursor: pointer;\
    display: flex;\
    align-items: center;\
    justify-content: center;\
    gap: 4px;\
    transition: background .13s ease, border-color .13s ease;\
    -webkit-tap-highlight-color: transparent;\
}\
\
.dse-btn:hover {\
    background: var(--ui-bg-hover, #f3f4f6);\
    border-color: var(--ui-accent, #1f6feb);\
}\
\
.dse-btn.primary {\
    background: var(--ui-success, #2e7d32);\
    border-color: var(--ui-success, #2e7d32);\
    color: #fff;\
}\
\
.dse-btn.primary:hover {\
    background: #1b5e20;\
    border-color: #1b5e20;\
}\
\
.dse-btn.danger {\
    color: var(--ui-danger, #dc2626);\
    border-color: rgba(220,38,38,.3);\
}\
\
.dse-btn.danger:hover {\
    background: rgba(220,38,38,.08);\
    border-color: var(--ui-danger, #dc2626);\
}\
\
\
/* ============ STATUS ============ */\
.dse-status {\
    padding: 0 10px 8px;\
    font-size: 11px;\
    font-weight: 600;\
    text-align: center;\
    min-height: 14px;\
    color: var(--ui-text-muted, #5b6472);\
}\
\
.dse-status.ok { color: var(--ui-success, #2e7d32); }\
.dse-status.err { color: var(--ui-danger, #d32f2f); }\
\
\
/* ============ MOBILE ============ */\
@media (max-width: 600px) {\
\
    #' + CONFIG.panelId + ' {\
        width: auto !important;\
        max-width: none !important;\
    }\
\
    .dse-body select,\
    .dse-body input[type="number"],\
    .dse-body input[type="color"],\
    .dse-body input[type="text"] {\
        height: 34px;\
        font-size: 12px;\
    }\
\
    .dse-btn { height: 38px; font-size: 12px; }\
    .dse-cat-list { max-height: 140px; }\
}\
';

        document.head.appendChild(css);
    }

    /* ========================================================
       8. BUILD BUTTON
       ======================================================== */
    function createButton() {
        var existing = document.getElementById(CONFIG.buttonId);
        if (existing) { button = existing; return; }

        button = document.createElement("button");
        button.id = CONFIG.buttonId;
        button.type = "button";
        button.title = "Layer Style Editor";
        button.textContent = "🎨";

        button.addEventListener("click", function (e) {
            e.preventDefault(); e.stopPropagation();
            if (document.body.classList.contains("drag-edit-mode")) return;
            togglePanel();
        });

        document.body.appendChild(button);
    }

    /* ========================================================
       9. BUILD PANEL
       ======================================================== */
    function createPanel() {
        var existing = document.getElementById(CONFIG.panelId);
        if (existing) { panel = existing; return; }

        panel = document.createElement("div");
        panel.id = CONFIG.panelId;

        panel.innerHTML =
'<div class="dse-head">' +
'  <div><div class="dse-title">🎨 Style Editor</div>' +
'  <div class="dse-subtitle">Fill · Border · Labels</div></div>' +
'  <button type="button" class="dse-close" id="dse-close-btn">×</button>' +
'</div>' +

'<div class="dse-body">' +

/* === LAYER + STYLE TYPE === */
'  <label>Layer</label>' +
'  <select id="dse-layer"></select>' +

'  <label>Style Type</label>' +
'  <select id="dse-type">' +
'    <option value="single">Single Symbol</option>' +
'    <option value="categorized">Categorized</option>' +
'  </select>' +

/* === FILL SECTION === */
'  <div class="dse-sec open" id="dse-sec-fill">' +
'    <div class="dse-sec-head" data-target="fill">' +
'      <span>🎨 Fill</span><span class="dse-sec-caret">▶</span>' +
'    </div>' +
'    <div class="dse-sec-body">' +
'      <label>Color</label>' +
'      <input type="color" id="dse-fill-color" value="#4CAF50">' +
'      <label>Opacity</label>' +
'      <div class="dse-range-row">' +
'        <input type="range" id="dse-fill-opacity" min="0" max="1" step="0.01" value="0.45">' +
'        <span id="dse-fill-opacity-val">45%</span>' +
'      </div>' +
'    </div>' +
'  </div>' +

/* === BORDER SECTION === */
'  <div class="dse-sec open" id="dse-sec-border">' +
'    <div class="dse-sec-head" data-target="border">' +
'      <span>🖊 Border</span><span class="dse-sec-caret">▶</span>' +
'    </div>' +
'    <div class="dse-sec-body">' +
'      <div class="dse-grid">' +
'        <div>' +
'          <label>Color</label>' +
'          <input type="color" id="dse-stroke-color" value="#000000">' +
'        </div>' +
'        <div>' +
'          <label>Width</label>' +
'          <input type="number" id="dse-stroke-width" min="0" max="20" step="0.5" value="1">' +
'        </div>' +
'      </div>' +
'    </div>' +
'  </div>' +

/* === POINT MARKER SECTION === */
'  <div class="dse-sec open" id="dse-sec-point">' +
'    <div class="dse-sec-head" data-target="point">' +
'      <span>📍 Point Markers</span><span class="dse-sec-caret">▶</span>' +
'    </div>' +
'    <div class="dse-sec-body">' +
'      <label>Marker shape</label>' +
'      <select id="dse-point-shape">' +
'        <option value="circle">Circle</option>' +
'        <option value="square">Square</option>' +
'        <option value="triangle">Triangle</option>' +
'        <option value="diamond">Diamond</option>' +
'        <option value="star">Star</option>' +
'      </select>' +
'      <label>Marker radius (px)</label>' +
'      <input type="number" id="dse-point-radius" min="0" max="30" step="1" value="6">' +
'      <div class="dse-hint">Set radius to 0 to hide point markers.</div>' +
'      <div class="dse-hint">Point and MultiPoint features use the fill and border colors above.</div>' +
'    </div>' +
'  </div>' +

/* === CATEGORIZED SECTION === */
'  <div class="dse-sec" id="dse-sec-category">' +
'    <div class="dse-sec-head" data-target="category">' +
'      <span>🏷 Categories</span><span class="dse-sec-caret">▶</span>' +
'    </div>' +
'    <div class="dse-sec-body">' +
'      <label>Category Field</label>' +
'      <select id="dse-cat-field"></select>' +
'      <div id="dse-cat-list" class="dse-cat-list"></div>' +
'    </div>' +
'  </div>' +

/* === LABELS SECTION === */
'  <div class="dse-sec" id="dse-sec-label">' +
'    <div class="dse-sec-head" data-target="label">' +
'      <span>🔤 Labels</span><span class="dse-sec-caret">▶</span>' +
'    </div>' +
'    <div class="dse-sec-body">' +
'      <label class="dse-check">' +
'        <input type="checkbox" id="dse-label-enabled">' +
'        <span>Show labels on map</span>' +
'      </label>' +
'      <label>Label Field</label>' +
'      <select id="dse-label-field"></select>' +
'      <div class="dse-grid">' +
'        <div>' +
'          <label>Color</label>' +
'          <input type="color" id="dse-label-color" value="#000000">' +
'        </div>' +
'        <div>' +
'          <label>Size</label>' +
'          <input type="number" id="dse-label-size" min="6" max="50" step="1" value="12">' +
'        </div>' +
'      </div>' +
'      <label>Rotation (degrees)</label>' +
'      <input type="number" id="dse-label-rot" min="-180" max="180" step="1" value="0">' +
'      <div class="dse-grid">' +
'        <div><label>Outline color</label><input type="color" id="dse-label-stroke-color" value="#ffffff"></div>' +
'        <div><label>Outline width</label><input type="number" id="dse-label-stroke-width" min="0" max="12" step="0.5" value="3"></div>' +
'      </div>' +
'      <div class="dse-grid">' +
'        <div><label>Font family</label><select id="dse-label-font"><option value="Arial">Arial</option><option value="Verdana">Verdana</option><option value="Georgia">Georgia</option><option value="serif">Serif</option><option value="sans-serif">Sans serif</option><option value="monospace">Monospace</option></select></div>' +
'        <div><label>Font weight</label><select id="dse-label-weight"><option value="normal">Normal</option><option value="bold">Bold</option></select></div>' +
'      </div>' +
'      <label>Placement</label>' +
'      <select id="dse-label-placement"><option value="point">Feature center</option><option value="visible-center">Visible part center</option><option value="line">Along line</option></select>' +
'      <div class="dse-grid">' +
'        <div><label>Offset X (px)</label><input type="number" id="dse-label-offset-x" min="-100" max="100" step="1" value="0"></div>' +
'        <div><label>Offset Y (px)</label><input type="number" id="dse-label-offset-y" min="-100" max="100" step="1" value="0"></div>' +
'      </div>' +
'      <label class="dse-check"><input type="checkbox" id="dse-label-bg-enabled"><span>Label background</span></label>' +
'      <div class="dse-grid">' +
'        <div><label>Background color</label><input type="color" id="dse-label-bg-color" value="#ffffff"></div>' +
'        <div><label>Background padding</label><input type="number" id="dse-label-bg-padding" min="0" max="20" step="1" value="2"></div>' +
'      </div>' +
'      <label>Show labels from zoom level</label>' +
'      <div class="dse-range-row">' +
'        <input type="range" id="dse-label-min-zoom" min="0" max="30" step="0.5" value="0">' +
'        <span id="dse-label-min-zoom-val">0</span>' +
'      </div>' +
'      <label>Hide labels above zoom level (optional)</label>' +
'      <input type="number" id="dse-label-max-zoom" min="0" max="30" step="0.5" placeholder="No limit">' +
'    </div>' +
'  </div>' +

'</div>' +

/* === STATUS === */
'<div class="dse-status" id="dse-status"></div>' +

/* === FOOTER === */
'<div class="dse-footer">' +
'  <button type="button" class="dse-btn primary" id="dse-apply">✓ Apply &amp; Save</button>' +
'  <button type="button" class="dse-btn danger" id="dse-reset">↺ Reset</button>' +
'</div>';

        document.body.appendChild(panel);
        cacheElements();
        bindPanelEvents();
    }

    /* ========================================================
       10. CACHE ELEMENT REFERENCES
       ======================================================== */
    function cacheElements() {
        el.layerSelect   = document.getElementById("dse-layer");
        el.styleType     = document.getElementById("dse-type");
        el.fillColor     = document.getElementById("dse-fill-color");
        el.fillOpacity   = document.getElementById("dse-fill-opacity");
        el.fillOpacityVal= document.getElementById("dse-fill-opacity-val");
        el.strokeColor   = document.getElementById("dse-stroke-color");
        el.strokeWidth   = document.getElementById("dse-stroke-width");
        el.pointShape    = document.getElementById("dse-point-shape");
        el.pointRadius   = document.getElementById("dse-point-radius");
        el.catField      = document.getElementById("dse-cat-field");
        el.catList       = document.getElementById("dse-cat-list");
        el.catSection    = document.getElementById("dse-sec-category");
        el.labelEnabled  = document.getElementById("dse-label-enabled");
        el.labelField    = document.getElementById("dse-label-field");
        el.labelColor    = document.getElementById("dse-label-color");
        el.labelSize     = document.getElementById("dse-label-size");
        el.labelRot      = document.getElementById("dse-label-rot");
        el.labelStrokeColor = document.getElementById("dse-label-stroke-color");
        el.labelStrokeWidth = document.getElementById("dse-label-stroke-width");
        el.labelFont     = document.getElementById("dse-label-font");
        el.labelWeight   = document.getElementById("dse-label-weight");
        el.labelPlacement = document.getElementById("dse-label-placement");
        el.labelOffsetX  = document.getElementById("dse-label-offset-x");
        el.labelOffsetY  = document.getElementById("dse-label-offset-y");
        el.labelBgEnabled = document.getElementById("dse-label-bg-enabled");
        el.labelBgColor  = document.getElementById("dse-label-bg-color");
        el.labelBgPadding = document.getElementById("dse-label-bg-padding");
        el.labelMinZoom  = document.getElementById("dse-label-min-zoom");
        el.labelMinZoomVal = document.getElementById("dse-label-min-zoom-val");
        el.labelMaxZoom  = document.getElementById("dse-label-max-zoom");
        el.applyBtn      = document.getElementById("dse-apply");
        el.resetBtn      = document.getElementById("dse-reset");
        el.status        = document.getElementById("dse-status");
    }

    /* ========================================================
       11. SECTION TOGGLE
       ======================================================== */
    function toggleSection(sectionEl) {
        if (!sectionEl) return;
        sectionEl.classList.toggle("open");
    }

    /* ========================================================
       12. PANEL EVENTS
       ======================================================== */
    function bindPanelEvents() {
        document.getElementById("dse-close-btn").onclick = closePanel;

        // Section toggles
        panel.querySelectorAll(".dse-sec-head").forEach(function (head) {
            head.addEventListener("click", function () {
                toggleSection(head.parentElement);
            });
        });

        el.layerSelect.onchange = function () {
            var layers = getVectorLayers();
            currentLayer = layers[parseInt(this.value, 10)];
            loadLayer(currentLayer);
        };

        el.styleType.onchange = function () {
            updateCategoryVisibility();
            if (this.value === "categorized") populateCategoryValues();
        };

        el.catField.onchange = populateCategoryValues;

        el.fillOpacity.oninput = function () {
            el.fillOpacityVal.textContent =
                Math.round(parseFloat(this.value) * 100) + "%";
        };

        el.labelMinZoom.oninput = function () {
            el.labelMinZoomVal.textContent = this.value;
        };

        el.applyBtn.onclick = applyCurrentStyle;
        el.resetBtn.onclick = resetCurrentStyle;

        panel.addEventListener("click", function (e) { e.stopPropagation(); });
    }

    /* ========================================================
       13. POPULATE
       ======================================================== */
    function populateLayers() {
        if (!el.layerSelect) return;
        el.layerSelect.innerHTML = "";

        var layers = getVectorLayers();
        layers.forEach(function (layer, index) {
            var opt = document.createElement("option");
            opt.value = index;
            opt.textContent = getLayerName(layer);
            el.layerSelect.appendChild(opt);
        });

        if (layers.length) {
            currentLayer = layers[0];
            el.layerSelect.value = "0";
            loadLayer(layers[0]);
        }
    }

    function populateFields(layer) {
        var fields = getLayerFields(layer);
        var selectedLabelField = el.labelField.value;
        var selectedCategoryField = el.catField.value;

        el.labelField.innerHTML = '<option value="">-- Select --</option>';
        el.catField.innerHTML = '<option value="">-- Select --</option>';

        fields.forEach(function (field) {
            var o1 = document.createElement("option");
            o1.value = field; o1.textContent = field;
            el.labelField.appendChild(o1);

            var o2 = document.createElement("option");
            o2.value = field; o2.textContent = field;
            el.catField.appendChild(o2);
        });
        if (fields.indexOf(selectedLabelField) !== -1) el.labelField.value = selectedLabelField;
        if (fields.indexOf(selectedCategoryField) !== -1) el.catField.value = selectedCategoryField;

        if (layer && layer.get("pmtilesMapLibreMap")) {
            var pmMap = layer.get("pmtilesMapLibreMap");
            var fieldListener = layer.get("pmtilesFieldsVisibilityListener");
            if (!fieldListener) {
                fieldListener = function () {
                    if (!layer.getVisible()) return;
                    var refresh = function () {
                        if (currentLayer !== layer) return;
                        var savedConfig = getSavedStyles()[getLayerKey(layer)] || {};
                        var labelField = el.labelField.value || savedConfig.labelField;
                        var categoryField = el.catField.value || savedConfig.categoryField;
                        populateFields(layer);
                        if (Array.prototype.some.call(el.labelField.options, function (option) { return option.value === labelField; })) el.labelField.value = labelField;
                        if (Array.prototype.some.call(el.catField.options, function (option) { return option.value === categoryField; })) el.catField.value = categoryField;
                    };
                    if (pmMap.isStyleLoaded()) pmMap.once("idle", refresh);
                };
                layer.on("change:visible", fieldListener);
                layer.set("pmtilesFieldsVisibilityListener", fieldListener);
            }
            if (layer.getVisible() && pmMap.isStyleLoaded() && !layer.get("pmtilesFieldsCacheWarm")) {
                var warmFields = function () {
                    layer.set("pmtilesFieldsCacheWarm", true);
                    if (currentLayer !== layer) return;
                    var savedConfig = getSavedStyles()[getLayerKey(layer)] || {};
                    var labelField = el.labelField.value || savedConfig.labelField;
                    var categoryField = el.catField.value || savedConfig.categoryField;
                    populateFields(layer);
                    if (Array.prototype.some.call(el.labelField.options, function (option) { return option.value === labelField; })) el.labelField.value = labelField;
                    if (Array.prototype.some.call(el.catField.options, function (option) { return option.value === categoryField; })) el.catField.value = categoryField;
                };
                pmMap.once("idle", warmFields);
            }
        }
    }

    function populateCategoryValues() {
        if (!currentLayer || !el.catList) return;

        var field = el.catField.value;
        el.catList.innerHTML = "";
        if (!field) return;

        var values = getUniqueValues(currentLayer, field);
        var saved = getSavedStyles();
        var key = getLayerKey(currentLayer);
        var savedColors = (saved[key] && saved[key].categoryColors) || {};

        values.forEach(function (value, index) {
            var row = document.createElement("div");
            row.className = "dse-cat-row";

            var label = document.createElement("span");
            label.className = "dse-cat-name";
            label.textContent = value;
            label.title = value;

            var color = document.createElement("input");
            color.type = "color";
            color.className = "dse-cat-color";
            color.dataset.value = value;
            color.value = savedColors[value] || randomColor(index);

            row.appendChild(label);
            row.appendChild(color);
            el.catList.appendChild(row);
        });
    }

    function updateCategoryVisibility() {
        if (el.styleType.value === "categorized") {
            el.catSection.classList.add("open");
            el.catSection.style.display = "";
            populateCategoryValues();
        } else {
            el.catSection.style.display = "none";
        }
    }

    /* ========================================================
       14. STYLE CONFIG & APPLY
       ======================================================== */
    function normalizePointRadius(value, fallback) {
        var radius = value === "" || value === null || value === undefined ? NaN : Number(value);
        if (!isFinite(radius)) radius = fallback === undefined ? 6 : fallback;
        return Math.max(0, Math.min(30, radius));
    }

    function getCurrentStyleConfig() {
        var config = {
            styleType: el.styleType.value,
            fillColor: el.fillColor.value,
            fillOpacity: parseFloat(el.fillOpacity.value),
            strokeColor: el.strokeColor.value,
            strokeWidth: parseFloat(el.strokeWidth.value),
            pointShape: el.pointShape.value || "circle",
            pointRadius: normalizePointRadius(el.pointRadius.value, 6),
            categoryField: el.catField.value,
            categoryColors: {},
            labelEnabled: el.labelEnabled.checked,
            labelField: el.labelField.value,
            labelColor: el.labelColor.value,
            labelSize: parseFloat(el.labelSize.value),
            labelRotation: parseFloat(el.labelRot.value),
            labelStrokeColor: el.labelStrokeColor.value,
            labelStrokeWidth: parseFloat(el.labelStrokeWidth.value),
            labelFont: el.labelFont.value,
            labelWeight: el.labelWeight.value,
            labelPlacement: el.labelPlacement.value,
            labelOffsetX: parseFloat(el.labelOffsetX.value),
            labelOffsetY: parseFloat(el.labelOffsetY.value),
            labelBgEnabled: el.labelBgEnabled.checked,
            labelBgColor: el.labelBgColor.value,
            labelBgPadding: parseFloat(el.labelBgPadding.value),
            labelMinZoom: parseFloat(el.labelMinZoom.value) || 0,
            labelMaxZoom: el.labelMaxZoom.value === "" ? null : parseFloat(el.labelMaxZoom.value)
        };

        el.catList.querySelectorAll(".dse-cat-color").forEach(function (input) {
            config.categoryColors[input.dataset.value] = input.value;
        });

        return config;
    }

    function clipRingToExtent(ring, extent) {
        var points = ring.slice(0, -1).map(function (coordinate) { return coordinate.slice(0, 2); });
        var boundaries = [
            { inside: function (p) { return p[0] >= extent[0]; }, intersect: function (a, b) { var t = (extent[0] - a[0]) / (b[0] - a[0]); return [extent[0], a[1] + t * (b[1] - a[1])]; } },
            { inside: function (p) { return p[0] <= extent[2]; }, intersect: function (a, b) { var t = (extent[2] - a[0]) / (b[0] - a[0]); return [extent[2], a[1] + t * (b[1] - a[1])]; } },
            { inside: function (p) { return p[1] >= extent[1]; }, intersect: function (a, b) { var t = (extent[1] - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), extent[1]]; } },
            { inside: function (p) { return p[1] <= extent[3]; }, intersect: function (a, b) { var t = (extent[3] - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), extent[3]]; } }
        ];
        boundaries.forEach(function (boundary) {
            var output = [];
            if (!points.length) return;
            var previous = points[points.length - 1];
            points.forEach(function (current) {
                var previousInside = boundary.inside(previous), currentInside = boundary.inside(current);
                if (currentInside) {
                    if (!previousInside) output.push(boundary.intersect(previous, current));
                    output.push(current);
                } else if (previousInside) output.push(boundary.intersect(previous, current));
                previous = current;
            });
            points = output;
        });
        if (points.length < 3) return null;
        points.push(points[0].slice());
        return points;
    }

    function visibleLabelGeometry(feature) {
        var m = getMap(), geometry = feature.getGeometry();
        if (!m || !geometry) return geometry;
        var size = m.getSize();
        if (!size) return geometry;
        var extent = m.getView().calculateExtent(size), type = geometry.getType();
        if (type !== "Polygon" && type !== "MultiPolygon") return geometry;
        var coordinates = geometry.getCoordinates();
        var polygons = type === "Polygon" ? [coordinates] : coordinates;
        var visible = [];
        polygons.forEach(function (rings) {
            var clippedOuter = clipRingToExtent(rings[0], extent);
            if (!clippedOuter) return;
            var clippedRings = [clippedOuter];
            for (var i = 1; i < rings.length; i++) {
                var clippedHole = clipRingToExtent(rings[i], extent);
                if (clippedHole) clippedRings.push(clippedHole);
            }
            visible.push(clippedRings);
        });
        if (!visible.length) return null;
        return type === "Polygon" ? new ol.geom.Polygon(visible[0]) : new ol.geom.MultiPolygon(visible);
    }

    function visiblePolygonInteriorPoint(rings, extent) {
        if (!rings || !rings.length) return null;
        var clipped = rings.map(function (ring) { return clipRingToExtent(ring, extent); });
        if (!clipped[0]) return null;
        clipped = clipped.filter(Boolean);
        var outer = clipped[0], minY = extent[3], maxY = extent[1];
        outer.forEach(function (p) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); });
        function ringCentroid(ring) {
            var twiceArea = 0, x = 0, y = 0;
            for (var i = 1; i < ring.length; i++) {
                var cross = ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
                twiceArea += cross;
                x += (ring[i - 1][0] + ring[i][0]) * cross;
                y += (ring[i - 1][1] + ring[i][1]) * cross;
            }
            return Math.abs(twiceArea) < 1e-8 ? null : { point: [x / (3 * twiceArea), y / (3 * twiceArea)], area: Math.abs(twiceArea / 2) };
        }
        function inRing(point, ring) {
            var inside = false;
            for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
                var a = ring[i], b = ring[j];
                if ((a[1] > point[1]) !== (b[1] > point[1]) && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
            }
            return inside;
        }
        var centroid = ringCentroid(clipped[0]);
        if (centroid) {
            var weightedX = centroid.point[0] * centroid.area, weightedY = centroid.point[1] * centroid.area, netArea = centroid.area;
            for (var holeIndex = 1; holeIndex < clipped.length; holeIndex++) {
                var hole = ringCentroid(clipped[holeIndex]);
                if (hole) { weightedX -= hole.point[0] * hole.area; weightedY -= hole.point[1] * hole.area; netArea -= hole.area; }
            }
            var center = netArea > 1e-8 ? [weightedX / netArea, weightedY / netArea] : centroid.point;
            if (inRing(center, clipped[0]) && !clipped.slice(1).some(function (ring) { return inRing(center, ring); })) return center;
        }
        var scanYs = [];
        clipped.forEach(function (ring) { ring.forEach(function (p) { if (p[1] > minY && p[1] < maxY) scanYs.push(p[1]); }); });
        scanYs.push(minY, maxY);
        scanYs.sort(function (a, b) { return a - b; });
        var uniqueYs = scanYs.filter(function (y, i) { return !i || y - scanYs[i - 1] > 0.01; });
        var best = null, bestWidth = 0;
        for (var band = 1; band < uniqueYs.length; band++) {
            var y = (uniqueYs[band - 1] + uniqueYs[band]) / 2, intersections = [];
            clipped.forEach(function (ring) {
                for (var i = 1; i < ring.length; i++) {
                    var a = ring[i - 1], b = ring[i];
                    if ((a[1] > y) !== (b[1] > y)) intersections.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
                }
            });
            intersections.sort(function (a, b) { return a - b; });
            for (var j = 1; j < intersections.length; j += 2) {
                var width = intersections[j] - intersections[j - 1];
                if (width > bestWidth) { bestWidth = width; best = [(intersections[j] + intersections[j - 1]) / 2, y]; }
            }
        }
        return best;
    }

    function createLabelStyle(feature, config) {
        if (!config.labelEnabled || !config.labelField) return null;
        var view = getMap() && getMap().getView();
        var zoom = view && typeof view.getZoom === "function" ? view.getZoom() : undefined;
        if (typeof zoom === "number" && isFinite(zoom)) {
            if (isFinite(config.labelMinZoom) && zoom < config.labelMinZoom) return null;
            if (config.labelMaxZoom !== null && config.labelMaxZoom !== undefined && isFinite(config.labelMaxZoom) && zoom > config.labelMaxZoom) return null;
        }
        var value = feature.get(config.labelField);
        if (value === undefined || value === null || String(value).trim() === "") return null;

        var textOptions = {
            text: String(value),
            font: (config.labelWeight || "normal") + " " + (config.labelSize || 12) + "px " + (config.labelFont || "Arial"),
            fill: new ol.style.Fill({ color: config.labelColor || "#000000" }),
            textAlign: "center",
            textBaseline: "middle",
            placement: config.labelPlacement === "line" ? "line" : "point",
            overflow: true,
            rotation: ((config.labelRotation || 0) * Math.PI) / 180,
            offsetX: config.labelOffsetX || 0,
            offsetY: config.labelOffsetY || 0
        };
        if ((config.labelStrokeWidth || 0) > 0) {
            textOptions.stroke = new ol.style.Stroke({ color: config.labelStrokeColor || "#ffffff", width: config.labelStrokeWidth });
        }
        if (config.labelBgEnabled) {
            textOptions.backgroundFill = new ol.style.Fill({ color: config.labelBgColor || "#ffffff" });
            var padding = Math.max(0, config.labelBgPadding || 0);
            textOptions.padding = [padding, padding, padding, padding];
        }

        var styleOptions = { text: new ol.style.Text(textOptions) };
        if (config.labelPlacement === "visible-center") {
            styleOptions.geometry = function (item) { return visibleLabelGeometry(item); };
        }
        return new ol.style.Style(styleOptions);
    }

    function createFeatureStyles(feature, config, fillColor) {
        var markerFill = new ol.style.Fill({ color: hexToRgba(fillColor, config.fillOpacity) });
        var markerStroke = new ol.style.Stroke({ color: config.strokeColor, width: config.strokeWidth });
        var markerRadius = normalizePointRadius(config.pointRadius, 6);
        var markerShape = config.pointShape || "circle";
        var markerImage = null;
        if (markerRadius > 0) {
            if (markerShape === "circle") {
                markerImage = new ol.style.Circle({ radius: markerRadius, fill: markerFill, stroke: markerStroke });
            } else {
                var regularShapeOptions = {
                    points: markerShape === "triangle" ? 3 : markerShape === "star" ? 5 : 4,
                    radius: markerRadius,
                    fill: markerFill,
                    stroke: markerStroke
                };
                if (markerShape === "star") regularShapeOptions.radius2 = markerRadius * 0.48;
                if (markerShape === "square") regularShapeOptions.angle = Math.PI / 4;
                markerImage = new ol.style.RegularShape(regularShapeOptions);
            }
        }
        var styles = [new ol.style.Style({
            fill: markerFill,
            stroke: markerStroke,
            image: markerImage
        })];
        var labelStyle = createLabelStyle(feature, config);
        if (labelStyle) styles.push(labelStyle);
        return styles;
    }

    function createMapLibreMarkerImage(shape) {
        var size = 64, center = size / 2, radius = 18;
        var canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        var context = canvas.getContext("2d");
        context.fillStyle = "#ffffff";
        context.beginPath();

        if (shape === "square") {
            context.rect(center - radius, center - radius, radius * 2, radius * 2);
        } else if (shape === "triangle") {
            context.moveTo(center, center - radius);
            context.lineTo(center + radius, center + radius * 0.8);
            context.lineTo(center - radius, center + radius * 0.8);
            context.closePath();
        } else if (shape === "diamond") {
            context.moveTo(center, center - radius);
            context.lineTo(center + radius, center);
            context.lineTo(center, center + radius);
            context.lineTo(center - radius, center);
            context.closePath();
        } else {
            var points = shape === "star" ? 10 : 32;
            for (var i = 0; i < points; i++) {
                var angle = -Math.PI / 2 + (i * Math.PI * 2) / points;
                var pointRadius = shape === "star" && i % 2 ? radius * 0.48 : radius;
                var x = center + Math.cos(angle) * pointRadius;
                var y = center + Math.sin(angle) * pointRadius;
                if (i === 0) context.moveTo(x, y); else context.lineTo(x, y);
            }
            context.closePath();
        }

        context.fill();
        return {
            width: size,
            height: size,
            data: context.getImageData(0, 0, size, size).data
        };
    }

    function createSingleStyle(config) {
        return function (feature) { return createFeatureStyles(feature, config, config.fillColor); };
    }

    function createCategorizedStyle(config) {
        return function (feature) {
            var value = feature.get(config.categoryField);
            var key = (value === undefined || value === null) ? "" : String(value);
            return createFeatureStyles(feature, config, config.categoryColors[key] || config.fillColor);
        };
    }

    function applyStyleConfig(layer, config) {
        if (!layer || !config) return;

        // PMTiles are rendered by the MapLibre overlay attached by the layer manager,
        // so OpenLayers setStyle alone cannot affect their visible appearance.
        var glMap = layer.get("pmtilesMapLibreMap");
        var glFillId = layer.get("pmtilesMapLibreLayerId");
        var glSourceLayer = layer.get("pmtilesMapLibreSourceLayer");

        // Keep the OpenLayers interaction layer's original hit-test style intact.
        if (!(glMap && glFillId && glSourceLayer)) {
            if (typeof layer.setDeclutter === "function") layer.setDeclutter(false);
            layer.setStyle(
                config.styleType === "categorized" ? createCategorizedStyle(config) : createSingleStyle(config)
            );
            var src = layer.getSource();
            if (src && typeof src.changed === "function") src.changed();
            if (typeof layer.changed === "function") layer.changed();
        }

        if (glMap && glFillId && glSourceLayer) {
            var pointId = glFillId + "-points";
            var previousRefreshLabels = layer.get("pmtilesVisibleCenterListener");
            if (previousRefreshLabels) {
                glMap.off("idle", previousRefreshLabels);
                layer.set("pmtilesVisibleCenterListener", null);
            }
            var syncVisibility = function () {
                if (!glMap.isStyleLoaded()) return;
                var visibility = layer.getVisible() ? "visible" : "none";
                [glFillId, glFillId + "-outline", glFillId + "-points", glFillId + "-labels", glFillId + "-visible-labels"].forEach(function (id) {
                    if (glMap.getLayer(id)) glMap.setLayoutProperty(id, "visibility", visibility);
                });
            };
            if (!layer.get("pmtilesStyleVisibilityListener")) {
                layer.on("change:visible", syncVisibility);
                layer.set("pmtilesStyleVisibilityListener", syncVisibility);
            }

            function updateVisibleCenterLabels() {
                if (!glMap.isStyleLoaded() || !glMap.getLayer(glFillId)) return;
                var sourceId = glFillId + "-visible-label-source";
                var source = glMap.getSource(sourceId);
                if (!source) return;
                var size = glMap.getCanvas().getBoundingClientRect();
                var renderedLayerIds = [glFillId];
                if (glMap.getLayer(pointId)) renderedLayerIds.push(pointId);
                var features = glMap.queryRenderedFeatures([[0, 0], [size.width, size.height]], { layers: renderedLayerIds });
                var labels = [], seen = Object.create(null);
                features.forEach(function (feature) {
                    var value = feature.properties && feature.properties[config.labelField];
                    if (value === undefined || value === null || String(value).trim() === "") return;
                    var key = String(feature.id != null ? feature.id : value + ":" + JSON.stringify(feature.geometry));
                    if (seen[key]) return;
                    seen[key] = true;
                    var geometryType = feature.geometry && feature.geometry.type;
                    if (geometryType === "Point" || geometryType === "MultiPoint") {
                        var pointCoordinates = geometryType === "Point" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
                        pointCoordinates.forEach(function (coordinate) {
                            var screenPoint = glMap.project(coordinate);
                            if (screenPoint.x < 0 || screenPoint.x > size.width || screenPoint.y < 0 || screenPoint.y > size.height) return;
                            var ll = glMap.unproject(screenPoint);
                            var pointProperties = {}; pointProperties[config.labelField] = String(value);
                            labels.push({ type: "Feature", geometry: { type: "Point", coordinates: [ll.lng, ll.lat] }, properties: pointProperties });
                        });
                        return;
                    }
                    var polygons = feature.geometry && feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] :
                        feature.geometry && feature.geometry.type === "MultiPolygon" ? feature.geometry.coordinates : [];
                    var bestPoint = null, bestArea = 0;
                    polygons.forEach(function (rings) {
                        if (!rings.length) return;
                        var projected = rings.map(function (ring) {
                            return ring.map(function (coord) { var p = glMap.project(coord); return [p.x, p.y]; });
                        });
                        var labelExtent = [0, 0, size.width, size.height];
                        if (config.labelPlacement === "point") {
                            labelExtent = [Infinity, Infinity, -Infinity, -Infinity];
                            projected[0].forEach(function (p) {
                                labelExtent[0] = Math.min(labelExtent[0], p[0]);
                                labelExtent[1] = Math.min(labelExtent[1], p[1]);
                                labelExtent[2] = Math.max(labelExtent[2], p[0]);
                                labelExtent[3] = Math.max(labelExtent[3], p[1]);
                            });
                        }
                        var clippedOuter = clipRingToExtent(projected[0], labelExtent);
                        if (!clippedOuter || clippedOuter.length < 3) return;
                        var point = visiblePolygonInteriorPoint(projected, labelExtent);
                        if (!point) return;
                        var twiceArea = 0;
                        for (var i = 0, j = clippedOuter.length - 1; i < clippedOuter.length; j = i++) {
                            twiceArea += clippedOuter[j][0] * clippedOuter[i][1] - clippedOuter[i][0] * clippedOuter[j][1];
                        }
                        var area = Math.abs(twiceArea / 2);
                        if (area > bestArea) { bestArea = area; bestPoint = point; }
                    });
                    if (bestPoint) {
                        var ll = glMap.unproject(bestPoint);
                        var properties = {}; properties[config.labelField] = String(value);
                        labels.push({ type: "Feature", geometry: { type: "Point", coordinates: [ll.lng, ll.lat] }, properties: properties });
                    }
                });
                var dataKey = config.labelPlacement + ":" + config.labelField + ":" + labels.map(function (feature) {
                    return feature.properties[config.labelField] + "@" + feature.geometry.coordinates[0].toFixed(2) + "," + feature.geometry.coordinates[1].toFixed(2);
                }).join("|");
                if (layer.get("pmtilesVisibleCenterDataKey") !== dataKey) {
                    layer.set("pmtilesVisibleCenterDataKey", dataKey);
                    source.setData({ type: "FeatureCollection", features: labels });
                }
            }

            var setMapLibreStyle = function () {
                if (!glMap.getLayer(glFillId)) return;

                var labelMinZoom = Math.max(0, Math.min(24, Number(config.labelMinZoom) || 0));
                var requestedMaxZoom = Number(config.labelMaxZoom);
                var labelMaxZoom = config.labelMaxZoom === null || config.labelMaxZoom === undefined || config.labelMaxZoom === "" || !isFinite(requestedMaxZoom)
                    ? 24 : Math.max(labelMinZoom, Math.min(24, requestedMaxZoom));
                function applyLabelZoomRange(labelLayerId) {
                    if (glMap.getLayer(labelLayerId)) {
                        glMap.setLayerZoomRange(labelLayerId, labelMinZoom, Math.min(24, labelMaxZoom > labelMinZoom ? labelMaxZoom + 0.01 : labelMinZoom + 0.01));
                    }
                }

                var fillColor = config.fillColor || "#4CAF50";
                if (config.styleType === "categorized" && config.categoryField) {
                    var colorMatch = ["match", ["to-string", ["get", config.categoryField]]];
                    Object.keys(config.categoryColors || {}).forEach(function (value) {
                        colorMatch.push(value, config.categoryColors[value]);
                    });
                    colorMatch.push(fillColor);
                    fillColor = colorMatch;
                }

                glMap.setPaintProperty(glFillId, "fill-color", fillColor);
                glMap.setPaintProperty(glFillId, "fill-opacity", config.fillOpacity == null ? 0.45 : config.fillOpacity);
                glMap.setPaintProperty(glFillId, "fill-outline-color", "rgba(0,0,0,0)");

                var lineId = glFillId + "-outline";
                if (!glMap.getLayer(lineId)) {
                    glMap.addLayer({
                        id: lineId,
                        type: "line",
                        source: layer.get("pmtilesMapLibreSource") || "cadastral",
                        "source-layer": glSourceLayer
                    });
                }
                glMap.setPaintProperty(lineId, "line-color", config.strokeColor || "#000000");
                glMap.setPaintProperty(lineId, "line-width", config.strokeWidth == null ? 1 : config.strokeWidth);

                // Point overlays are style layers in the browser; they do not
                // add or modify anything in the PMTiles archive/server.
                // Remove the overlay entirely at radius 0 so its stroke cannot
                // leave a one-pixel dot behind.
                var markerRadius = normalizePointRadius(config.pointRadius, 6);
                var markerShape = ["circle", "square", "triangle", "diamond", "star"].indexOf(config.pointShape) >= 0
                    ? config.pointShape : "circle";
                var desiredPointLayerType = markerShape === "circle" ? "circle" : "symbol";
                var existingPointLayer = glMap.getLayer(pointId);

                if (markerRadius === 0) {
                    if (existingPointLayer) glMap.removeLayer(pointId);
                } else {
                    var markerImageId = desiredPointLayerType === "symbol"
                        ? pointId + "-icon-" + markerShape : null;
                    if (markerImageId && !glMap.hasImage(markerImageId)) {
                        glMap.addImage(markerImageId, createMapLibreMarkerImage(markerShape), { sdf: true });
                    }
                    if (existingPointLayer && existingPointLayer.type !== desiredPointLayerType) {
                        glMap.removeLayer(pointId);
                        existingPointLayer = null;
                    }

                    if (!existingPointLayer) {
                        var pointLayerDefinition = {
                            id: pointId,
                            type: desiredPointLayerType,
                            source: layer.get("pmtilesMapLibreSource") || "cadastral",
                            "source-layer": glSourceLayer
                        };
                        if (desiredPointLayerType === "symbol") {
                            pointLayerDefinition.filter = ["==", "$type", "Point"];
                            pointLayerDefinition.layout = {
                                "icon-image": markerImageId,
                                "icon-size": 1,
                                "icon-allow-overlap": true,
                                "icon-ignore-placement": true
                            };
                        }
                        glMap.addLayer(pointLayerDefinition);
                    }

                    if (desiredPointLayerType === "circle") {
                        glMap.setPaintProperty(pointId, "circle-color", fillColor);
                        glMap.setPaintProperty(pointId, "circle-opacity", config.fillOpacity == null ? 0.45 : config.fillOpacity);
                        glMap.setPaintProperty(pointId, "circle-radius", markerRadius);
                        glMap.setPaintProperty(pointId, "circle-stroke-color", config.strokeColor || "#000000");
                        glMap.setPaintProperty(pointId, "circle-stroke-width", config.strokeWidth == null ? 1 : config.strokeWidth);
                    } else {
                        glMap.setLayoutProperty(pointId, "icon-image", markerImageId);
                        glMap.setLayoutProperty(pointId, "icon-size", markerRadius / 18);
                        glMap.setPaintProperty(pointId, "icon-color", fillColor);
                        glMap.setPaintProperty(pointId, "icon-opacity", config.fillOpacity == null ? 0.45 : config.fillOpacity);
                        glMap.setPaintProperty(pointId, "icon-halo-color", config.strokeColor || "#000000");
                        glMap.setPaintProperty(pointId, "icon-halo-width", config.strokeWidth == null ? 1 : config.strokeWidth);
                        glMap.setPaintProperty(pointId, "icon-halo-blur", 0);
                    }
                    glMap.setLayoutProperty(pointId, "visibility", layer.getVisible() ? "visible" : "none");
                }

                var labelId = glFillId + "-labels";
                var visibleLabelId = glFillId + "-visible-labels";
                if (config.labelEnabled && config.labelField) {
                    if (config.labelPlacement === "visible-center" || config.labelPlacement === "point") {
                        if (!glMap.getSource(glFillId + "-visible-label-source")) {
                            glMap.addSource(glFillId + "-visible-label-source", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
                            layer.set("pmtilesVisibleCenterDataKey", null);
                        }
                        if (glMap.getLayer(labelId)) glMap.removeLayer(labelId);
                        if (!glMap.getLayer(visibleLabelId)) glMap.addLayer({
                            id: visibleLabelId, type: "symbol", source: glFillId + "-visible-label-source",
                            layout: { "text-field": ["to-string", ["get", config.labelField]], "symbol-placement": "point", "text-allow-overlap": true }
                        });
                        glMap.setLayoutProperty(visibleLabelId, "text-field", ["to-string", ["get", config.labelField]]);
                        glMap.setLayoutProperty(visibleLabelId, "text-size", config.labelSize || 12);
                        glMap.setLayoutProperty(visibleLabelId, "text-font", ["Open Sans Regular"]);
                        glMap.setLayoutProperty(visibleLabelId, "text-allow-overlap", true);
                        applyLabelZoomRange(visibleLabelId);
                        glMap.setPaintProperty(visibleLabelId, "text-color", config.labelColor || "#000000");
                        glMap.setPaintProperty(visibleLabelId, "text-halo-color", config.labelStrokeColor || "#ffffff");
                        glMap.setPaintProperty(visibleLabelId, "text-halo-width", config.labelStrokeWidth == null ? 3 : config.labelStrokeWidth);
                        glMap.setPaintProperty(visibleLabelId, "text-halo-blur", config.labelBgEnabled ? (config.labelBgPadding || 2) : 0);
                        glMap.setLayoutProperty(visibleLabelId, "visibility", layer.getVisible() ? "visible" : "none");
                        updateVisibleCenterLabels();
                        if (!layer.get("pmtilesVisibleCenterListener")) {
                            var refreshLabels = function () { updateVisibleCenterLabels(); };
                            glMap.on("idle", refreshLabels);
                            layer.set("pmtilesVisibleCenterListener", refreshLabels);
                        }
                        if (glMap.getLayer(lineId)) glMap.setLayoutProperty(lineId, "visibility", layer.getVisible() ? "visible" : "none");
                        glMap.setLayoutProperty(glFillId, "visibility", layer.getVisible() ? "visible" : "none");
                        return;
                    }
                    if (glMap.getLayer(visibleLabelId)) glMap.removeLayer(visibleLabelId);
                    var oldVisibleCenterListener = layer.get("pmtilesVisibleCenterListener");
                    if (oldVisibleCenterListener) {
                        glMap.off("idle", oldVisibleCenterListener);
                        layer.set("pmtilesVisibleCenterListener", null);
                    }
                    if (!glMap.getLayer(labelId)) {
                        glMap.addLayer({
                            id: labelId,
                            type: "symbol",
                            source: layer.get("pmtilesMapLibreSource") || "cadastral",
                            "source-layer": glSourceLayer,
                            layout: {
                                "text-field": ["to-string", ["get", config.labelField]],
                                "symbol-placement": config.labelPlacement === "line" ? "line-center" : "point",
                                "symbol-avoid-edges": config.labelPlacement === "line"
                            }
                        });
                    }
                    glMap.setLayoutProperty(labelId, "text-field", ["to-string", ["get", config.labelField]]);
                    glMap.setLayoutProperty(labelId, "text-size", config.labelSize || 12);
                    glMap.setLayoutProperty(labelId, "text-font", ["Open Sans Regular"]);
                    glMap.setLayoutProperty(labelId, "text-allow-overlap", true);
                    glMap.setLayoutProperty(labelId, "symbol-placement", config.labelPlacement === "line" ? "line-center" : "point");
                    glMap.setLayoutProperty(labelId, "symbol-avoid-edges", config.labelPlacement === "line");
                    applyLabelZoomRange(labelId);
                    glMap.setPaintProperty(labelId, "text-color", config.labelColor || "#000000");
                    glMap.setPaintProperty(labelId, "text-halo-color", config.labelStrokeColor || "#ffffff");
                    glMap.setPaintProperty(labelId, "text-halo-width", config.labelStrokeWidth == null ? 3 : config.labelStrokeWidth);
                    glMap.setPaintProperty(labelId, "text-halo-blur", config.labelBgEnabled ? (config.labelBgPadding || 2) : 0);
                    glMap.setLayoutProperty(labelId, "visibility", "visible");
                } else if (glMap.getLayer(labelId)) {
                    glMap.setLayoutProperty(labelId, "visibility", "none");
                }
                if (glMap.getLayer(glFillId + "-visible-labels")) glMap.setLayoutProperty(glFillId + "-visible-labels", "visibility", "none");
                syncVisibility();
            };
            if (glMap.isStyleLoaded()) setMapLibreStyle();
            else glMap.once("load", setMapLibreStyle);
        }

        var m = getMap();
        if (m && typeof m.renderSync === "function") m.renderSync();
    }

    function applyCurrentStyle() {
        if (!currentLayer) { setStatus("No layer selected.", "err"); return; }
        var config = getCurrentStyleConfig();
        applyStyleConfig(currentLayer, config);

        var saved = getSavedStyles();
        saved[getLayerKey(currentLayer)] = config;
        saveAllStyles(saved);
        setStatus("✓ Style applied and saved.", "ok");
    }

    function resetCurrentStyle() {
        if (!currentLayer) return;

        var saved = getSavedStyles();
        delete saved[getLayerKey(currentLayer)];
        saveAllStyles(saved);

        var glMap = currentLayer.get("pmtilesMapLibreMap");
        var glFillId = currentLayer.get("pmtilesMapLibreLayerId");
        var glSourceLayer = currentLayer.get("pmtilesMapLibreSourceLayer");
        if (!(glMap && glFillId && glSourceLayer)) currentLayer.setStyle(null);
        if (glMap && glFillId && glMap.isStyleLoaded() && glMap.getLayer(glFillId)) {
            glMap.setPaintProperty(glFillId, "fill-color", "#2563eb");
            glMap.setPaintProperty(glFillId, "fill-opacity", 0.18 * currentLayer.getOpacity());
            glMap.setPaintProperty(glFillId, "fill-outline-color", "#2563eb");
            var labelId = glFillId + "-labels";
            if (glMap.getLayer(labelId)) glMap.removeLayer(labelId);
            var visibleLabelId = glFillId + "-visible-labels";
            if (glMap.getLayer(visibleLabelId)) glMap.removeLayer(visibleLabelId);
            var visibleCenterSourceId = glFillId + "-visible-label-source";
            if (glMap.getSource(visibleCenterSourceId)) glMap.removeSource(visibleCenterSourceId);
            var visibleCenterListener = currentLayer.get("pmtilesVisibleCenterListener");
            if (visibleCenterListener) {
                glMap.off("idle", visibleCenterListener);
                currentLayer.set("pmtilesVisibleCenterListener", null);
            }
            currentLayer.set("pmtilesVisibleCenterDataKey", null);
            var lineId = glFillId + "-outline";
            if (glMap.getLayer(lineId)) glMap.removeLayer(lineId);
            var pointId = glFillId + "-points";
            if (glMap.getLayer(pointId)) glMap.removeLayer(pointId);
        }
        if (!(glMap && glFillId && glSourceLayer)) {
            var src = currentLayer.getSource();
            if (src && typeof src.changed === "function") src.changed();
            if (typeof currentLayer.changed === "function") currentLayer.changed();
        }
        var m = getMap();
        if (m && typeof m.renderSync === "function") m.renderSync();

        loadLayer(currentLayer);
        setStatus("↺ Style reset.", "ok");
    }

    /* ========================================================
       15. LOAD LAYER
       ======================================================== */
    function loadLayer(layer) {
        if (!layer) return;
        currentLayer = layer;
        populateFields(layer);

        // Defaults
        el.styleType.value = "single";
        el.fillColor.value = "#4CAF50";
        el.fillOpacity.value = "0.45";
        el.strokeColor.value = "#000000";
        el.strokeWidth.value = "1";
        el.pointShape.value = "circle";
        el.pointRadius.value = "6";
        el.labelEnabled.checked = false;
        el.labelColor.value = "#000000";
        el.labelSize.value = "12";
        el.labelRot.value = "0";
        el.labelStrokeColor.value = "#ffffff";
        el.labelStrokeWidth.value = "3";
        el.labelFont.value = "Arial";
        el.labelWeight.value = "normal";
        el.labelPlacement.value = "point";
        el.labelOffsetX.value = "0";
        el.labelOffsetY.value = "0";
        el.labelBgEnabled.checked = false;
        el.labelBgColor.value = "#ffffff";
        el.labelBgPadding.value = "2";
        el.labelMinZoom.value = "0";
        el.labelMinZoomVal.textContent = "0";
        el.labelMaxZoom.value = "";
        el.catField.value = "";
        el.labelField.value = "";
        el.fillOpacityVal.textContent = "45%";

        var saved = getSavedStyles();
        var config = saved[getLayerKey(layer)];

        // Migrate styles saved against the temporary PMTiles hit-test flag.
        if (config && layer.get("pmtilesType") === "vector" &&
            config.labelField === "__pmtilesMapLibreHit") {
            config = Object.assign({}, config, { labelField: "objectid_1" });
            saved[getLayerKey(layer)] = config;
            saveAllStyles(saved);
        }

        if (config) {
            if (config.styleType) el.styleType.value = config.styleType;
            if (config.fillColor) el.fillColor.value = config.fillColor;
            if (config.fillOpacity !== undefined) {
                el.fillOpacity.value = config.fillOpacity;
                el.fillOpacityVal.textContent = Math.round(config.fillOpacity * 100) + "%";
            }
            if (config.strokeColor) el.strokeColor.value = config.strokeColor;
            if (config.strokeWidth !== undefined) el.strokeWidth.value = config.strokeWidth;
            if (config.pointShape) el.pointShape.value = config.pointShape;
            if (config.pointRadius !== undefined) el.pointRadius.value = normalizePointRadius(config.pointRadius, 6);
            if (config.categoryField) el.catField.value = config.categoryField;
            if (config.labelEnabled !== undefined) el.labelEnabled.checked = config.labelEnabled;
            if (config.labelField) el.labelField.value = config.labelField;
            if (config.labelColor) el.labelColor.value = config.labelColor;
            if (config.labelSize !== undefined) el.labelSize.value = config.labelSize;
            if (config.labelRotation !== undefined) el.labelRot.value = config.labelRotation;
            if (config.labelStrokeColor) el.labelStrokeColor.value = config.labelStrokeColor;
            if (config.labelStrokeWidth !== undefined) el.labelStrokeWidth.value = config.labelStrokeWidth;
            if (config.labelFont) el.labelFont.value = config.labelFont;
            if (config.labelWeight) el.labelWeight.value = config.labelWeight;
            if (config.labelPlacement) el.labelPlacement.value = config.labelPlacement;
            if (config.labelOffsetX !== undefined) el.labelOffsetX.value = config.labelOffsetX;
            if (config.labelOffsetY !== undefined) el.labelOffsetY.value = config.labelOffsetY;
            if (config.labelBgEnabled !== undefined) el.labelBgEnabled.checked = config.labelBgEnabled;
            if (config.labelBgColor) el.labelBgColor.value = config.labelBgColor;
            if (config.labelBgPadding !== undefined) el.labelBgPadding.value = config.labelBgPadding;
            if (config.labelMinZoom !== undefined) {
                el.labelMinZoom.value = Math.max(0, Math.min(30, config.labelMinZoom));
                el.labelMinZoomVal.textContent = el.labelMinZoom.value;
            }
            if (config.labelMaxZoom !== undefined && config.labelMaxZoom !== null) el.labelMaxZoom.value = config.labelMaxZoom;

            updateCategoryVisibility();
            if (config.styleType === "categorized") populateCategoryValues();
            applyStyleConfig(layer, config);
            return;
        }

        updateCategoryVisibility();
    }

    /* ========================================================
       16. STATUS
       ======================================================== */
    function setStatus(msg, type) {
        if (!el.status) return;
        el.status.textContent = msg;
        el.status.className = "dse-status " + (type || "");
        setTimeout(function () {
            el.status.textContent = "";
            el.status.className = "dse-status";
        }, 3000);
    }

    /* ========================================================
       17. PANEL POSITIONING  ★ Bypasses !important locks
       ======================================================== */
    function positionPanel() {
        if (!panel || !button || !panelOpen) return;
        if (window.MapToolManager && typeof window.MapToolManager.layoutPanels === 'function') {
            window.MapToolManager.layoutPanels();
            return;
        }
        var pad = 8, vw = window.innerWidth, vh = window.innerHeight;
        var b = button.getBoundingClientRect();

        // Mobile → centered floating card (constrained to max 310px wide)
        if (vw <= 600) {
            var targetWidth = Math.min(CONFIG.panelWidth, vw - 16);
            var leftPos = (vw - targetWidth) / 2;

            panel.style.setProperty('width', targetWidth + 'px', 'important');
            panel.style.setProperty('left', Math.round(leftPos) + 'px', 'important');
            panel.style.setProperty('right', 'auto', 'important');
            panel.style.setProperty('top', '8px', 'important');
            panel.style.setProperty('bottom', 'auto', 'important');
            panel.style.setProperty('max-height', (vh - 16) + 'px', 'important');
            return;
        }

        panel.style.setProperty('width', CONFIG.panelWidth + 'px', 'important');
        panel.style.setProperty('right', 'auto', 'important');
        panel.style.setProperty('bottom', 'auto', 'important');

        var pw = panel.offsetWidth || CONFIG.panelWidth;
        var ph = panel.offsetHeight || 500;
        var spaceRight = vw - b.right, spaceLeft = b.left, left;

        if (spaceRight >= pw + CONFIG.panelGap + pad) left = b.right + CONFIG.panelGap;
        else if (spaceLeft >= pw + CONFIG.panelGap + pad) left = b.left - CONFIG.panelGap - pw;
        else left = Math.max(pad, (vw - pw) / 2);

        left = Math.max(pad, Math.min(left, vw - pw - pad));
        var top = Math.max(pad, Math.min(b.top, vh - ph - pad));
        if (ph > vh - pad * 2) top = pad;

        // ★ DYNAMIC REMAINING HEIGHT MATH: Enforces strict panel height within visible screen boundaries
        var maxPh = vh - top - pad;

        panel.style.setProperty('left', Math.round(left) + 'px', 'important');
        panel.style.setProperty('top', Math.round(top) + 'px', 'important');
        panel.style.setProperty('max-height', Math.round(maxPh) + 'px', 'important');
    }

    /* ========================================================
       18. OPEN / CLOSE
       ======================================================== */
    function openPanel() {
        if (!panel) createPanel();
        panelOpen = true;
        panel.classList.add("dse-visible");
        if (button) button.classList.add("dse-open");
        populateLayers();
        requestAnimationFrame(function () { requestAnimationFrame(positionPanel); });
    }

    function closePanel() {
        panelOpen = false;
        if (panel) panel.classList.remove("dse-visible");
        if (button) button.classList.remove("dse-open");
    }

    function togglePanel() { panelOpen ? closePanel() : openPanel(); }

    /* ========================================================
       19. GLOBAL EVENTS
       ======================================================== */
    function bindGlobalEvents() {
        window.addEventListener("resize", positionPanel);
        window.addEventListener("orientationchange", function () { setTimeout(positionPanel, 250); });

        document.addEventListener("maptool:moved", function (e) {
            if (e.detail && e.detail.id === CONFIG.toolId) positionPanel();
        });

        document.addEventListener("maptool:editmode", function (e) {
            if (e.detail && e.detail.active) closePanel();
        });

        document.addEventListener("maptool:visibility", function (e) {
            if (e.detail && e.detail.id === CONFIG.toolId && !e.detail.visible) closePanel();
        });

        document.addEventListener("keydown", function (e) {
            if (e.key === "Escape" && panelOpen) closePanel();
        });

        document.addEventListener("click", function (e) {
            if (!panelOpen) return;
            if (!panel) return;
            if (panel.contains(e.target)) return;
            if (button && button.contains(e.target)) return;
            closePanel();
        });
    }

    /* ========================================================
       20. RESTORE SAVED STYLES
       ======================================================== */
    function restoreAllSavedStyles() {
        var saved = getSavedStyles();
        var layers = getVectorLayers();
        layers.forEach(function (layer) {
            var config = saved[getLayerKey(layer)];
            if (config) applyStyleConfig(layer, config);
        });
    }

    /* ========================================================
       21. PUBLIC API
       ======================================================== */
    window.DynamicStyleEditor = {
        open: openPanel,
        close: closePanel,
        toggle: togglePanel,
        restoreAll: restoreAllSavedStyles
    };

    /* ========================================================
       22. INITIALIZE
       ======================================================== */
    function initialize() {
        injectCSS();
        createButton();
        createPanel();
        closePanel();

        registerWithToolManager();
        bindGlobalEvents();

        setTimeout(restoreAllSavedStyles, 1000);
        setTimeout(restoreAllSavedStyles, 3000);

        console.log("🎨 Dynamic Style Editor v2.5 READY.");
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialize);
    } else {
        initialize();
    }

})();
