// ============================================================
// OPENLAYERS MAP
// STAGE 2 - LAYER MANAGER
// ============================================================

// ------------------------------------------------------------
// GITHUB SETTINGS
// ------------------------------------------------------------

const GITHUB_OWNER = "gsaikiran11";
const GITHUB_REPO = "GIS";
const GITHUB_BRANCH = "main";
const GITHUB_LAYER_FOLDER = "layers";

// ------------------------------------------------------------
// PROJECTIONS
// ------------------------------------------------------------

let DATA_PROJECTION = localStorage.getItem("lm3-data-projection") || "EPSG:32643";
let MAP_PROJECTION = localStorage.getItem("lm3-map-projection") || "EPSG:32643";

if (window.proj4 && ol.proj.proj4) {
    for (var utmZone = 42; utmZone <= 45; utmZone++) {
        var utmCode = "EPSG:326" + utmZone;
        if (!window.proj4.defs(utmCode)) {
            window.proj4.defs(utmCode, "+proj=utm +zone=" + utmZone + " +datum=WGS84 +units=m +no_defs");
        }
    }
    for (var projIndex = 0; projIndex < localStorage.length; projIndex++) {
        var projKey = localStorage.key(projIndex);
        if (projKey && projKey.indexOf("lm3-proj-def-EPSG:") === 0) {
            var storedCode = projKey.substring("lm3-proj-def-".length);
            var storedDefinition = localStorage.getItem(projKey);
            if (storedDefinition && !window.proj4.defs(storedCode)) {
                window.proj4.defs(storedCode, storedDefinition);
            }
        }
    }
    ol.proj.proj4.register(window.proj4);
}

// ------------------------------------------------------------
// BASE LAYERS
// ------------------------------------------------------------

// OpenStreetMap
const osmLayer = new ol.layer.Tile({
    title: "OpenStreetMap",
    type: "base",
    visible: true,
    zIndex: -1000,
    source: new ol.source.XYZ({
        url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        attributions: '&copy; OpenStreetMap contributors'
    })
});

// Google Hybrid
const googleHybridLayer = new ol.layer.Tile({
    title: "Google Hybrid",
    type: "base",
    visible: false,
    zIndex: -1000,
    source: new ol.source.XYZ({
        url: "https://mt1.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}",
        attributions: "© Google"
    })
});

// ------------------------------------------------------------
// MAP
// ------------------------------------------------------------

const map = new ol.Map({

    target: "map",

    layers: [
        osmLayer,
        googleHybridLayer
    ],

    view: new ol.View({

        projection: MAP_PROJECTION,

        center: ol.proj.transform([
            78.0,
            15.8
        ], "EPSG:4326", MAP_PROJECTION),

        zoom: 7

    }),

    controls: ol.control.defaults.defaults().extend([

        new ol.control.ScaleLine(),

        new ol.control.FullScreen()

    ])

});

// ------------------------------------------------------------
// VECTOR LAYER ARRAY
// ------------------------------------------------------------

let vectorLayers = [];

// ============================================================
// 🗂️ LAYER MANAGER v3.8 — SOLID WHITE BUTTON THEME
// ============================================================
// ✔ Solid White Button Background across all states (Idle, Hover, Open)
// ✔ Professional SVG Layers Stack Icon (inherits theme colors)
// ✔ Auto-saves layer order, opacity, visibility, and base map
// ✔ Local Folder Access via Native File System Access API
// ✔ Remembers folder access across browser reloads (IndexedDB)
// ✔ Delete (🗑️) button ONLY on local/imported layers
// ✔ Server layers always load fresh from 'layers/' directory
// ✔ Disconnect button clears local folder + resets
// ============================================================

(function () {

    "use strict";

    // --------------------------------------------------------
    // CLEANUP
    // --------------------------------------------------------
    [".layer-switcher", "#lm3-btn", "#lm3-panel", "#lm3-toast"].forEach(function (sel) {
        var el = document.querySelector(sel);
        if (el) el.remove();
    });
    var oldCss = document.getElementById("lm3-css");
    if (oldCss) oldCss.remove();

    // --------------------------------------------------------
    // CONFIG & STATE
    // --------------------------------------------------------
    var DB_NAME = "LM3_FileSystemDB";
    var DB_STORE = "folder_handles";
    var DB_KEY = "active_gis_folder";
    var STATE_KEY = "lm3-ui-state";

    var DATA_PROJ = typeof DATA_PROJECTION !== "undefined" ? DATA_PROJECTION : "EPSG:4326";
    var MAP_PROJ = typeof MAP_PROJECTION !== "undefined" ? MAP_PROJECTION : "EPSG:3857";
    var layerProjectionGeometries = new WeakMap();
    var layerProjectionGeometryUpdates = new WeakSet();
    var layerProjectionGeometryTrackers = new WeakMap();

    var saveDebounceTmr = null;
    var pendingSave = false;

    // --------------------------------------------------------
    // CSS (Pure Light Theme with Solid White Trigger Button)
    // --------------------------------------------------------
    var css = document.createElement("style");
    css.id = "lm3-css";
    css.textContent = `
/* === TRIGGER BUTTON — Solid White Theme === */
#lm3-btn.layer-switcher {
    position: fixed; top: 78px; right: 12px;
    width: 44px; height: 44px;
    background: #ffffff !important; /* Strictly white */
    color: var(--ui-text, #1d2430);
    border: 1px solid var(--ui-border, #d7dce3);
    border-radius: 50%;
    box-shadow: 0 1px 4px rgba(16,24,40,0.16);
    cursor: pointer; z-index: 52000;
    display: flex; align-items: center; justify-content: center;
    -webkit-tap-highlight-color: transparent;
    user-select: none; box-sizing: border-box; padding: 0;
    transition: background .15s ease, border-color .15s ease, transform .15s ease, color .15s;
}
#lm3-btn.layer-switcher:hover {
    background: #f8fafc !important; /* Subtle off-white hover */
    border-color: var(--ui-accent, #1f6feb);
    color: var(--ui-accent, #1f6feb);
    transform: scale(1.08);
}
#lm3-btn.layer-switcher.open {
    background: #ffffff !important; /* Retains solid white background */
    border-color: var(--ui-accent, #1f6feb);
    color: var(--ui-accent, #1f6feb);
}
#lm3-btn svg {
    width: 20px; height: 20px;
    stroke: currentColor;
    fill: none;
    transition: stroke 0.15s;
    pointer-events: none;
}
#lm3-btn-badge {
    position: absolute; top: -4px; right: -4px;
    background: #ef4444; color: #fff; font-size: 9px; font-weight: 800;
    padding: 2px 6px; border-radius: 10px; min-width: 18px;
    text-align: center; line-height: 1.3;
    box-shadow: 0 1px 3px rgba(0,0,0,.25);
    font-family: -apple-system, system-ui, sans-serif; pointer-events: none;
}

/* === FLOATING PANEL === */
#lm3-panel {
    position: fixed; width: 320px; max-width: calc(100vw - 20px);
    max-height: calc(100vh - 100px);
    background: #fff; border: 1px solid #dce1e8; border-radius: 12px;
    box-shadow: 0 10px 36px rgba(0,0,0,.18), 0 2px 6px rgba(0,0,0,.08);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
    font-size: 12px; color: #1e293b; z-index: 52500; box-sizing: border-box;
    display: none; flex-direction: column; overflow: hidden;
    user-select: none; animation: lm3-in .18s ease;
}
#lm3-panel.show { display: flex; }
#lm3-panel * { box-sizing: border-box; }
@keyframes lm3-in {
    from { opacity: 0; transform: translateY(-6px) scale(.98); }
    to { opacity: 1; transform: translateY(0) scale(1); }
}

.lm3-ph {
    display: flex; align-items: center; gap: 9px;
    padding: 11px 13px; background: #f8fafc;
    border-bottom: 1px solid #e2e8f0; flex-shrink: 0; min-height: 46px;
    position: relative;
}
.lm3-ph svg {
    width: 18px; height: 18px;
    stroke: #1f6feb;
    fill: none;
}
.lm3-ph-title { flex: 1; font-size: 14px; font-weight: 700; color: #0f172a; letter-spacing: -.01em; }
.lm3-ph-n {
    font-size: 10px; font-weight: 700; color: #fff; background: #1f6feb;
    padding: 2px 8px; border-radius: 10px; min-width: 22px;
    text-align: center; line-height: 1.4;
}
.lm3-ph-close {
    width: 28px; height: 28px; border: none; background: transparent;
    cursor: pointer; font-size: 18px; color: #64748b; border-radius: 6px;
    display: flex; align-items: center; justify-content: center; line-height: 1;
    -webkit-tap-highlight-color: transparent; transition: all .12s;
}
.lm3-ph-close:hover { background: #e2e8f0; color: #0f172a; }

/* AUTO-SAVE INDICATOR */
.lm3-savedot {
    position: absolute; bottom: 4px; right: 44px;
    font-size: 9px; font-weight: 700; color: #16a34a;
    opacity: 0; transition: opacity .2s;
    pointer-events: none;
    display: flex; align-items: center; gap: 3px;
}
.lm3-savedot.show { opacity: 1; }

/* TOOLBAR */
.lm3-tb {
    display: flex; gap: 5px; padding: 7px 10px;
    background: #fff; border-bottom: 1px solid #e2e8f0; flex-shrink: 0;
}
.lm3-tb-btn {
    flex: 1; min-height: 32px; padding: 6px 8px;
    border: 1px solid #e2e8f0; border-radius: 7px;
    background: #fff; color: #475569;
    font-size: 11px; font-weight: 700; cursor: pointer;
    display: flex; align-items: center; justify-content: center; gap: 4px;
    transition: all .12s; -webkit-tap-highlight-color: transparent;
    white-space: nowrap; font-family: inherit;
}
.lm3-tb-btn:hover { background: #f1f5f9; border-color: #cbd5e1; color: #0f172a; }
.lm3-tb-btn:active { transform: scale(.97); }
.lm3-tb-btn.primary { background: #2563eb; border-color: #2563eb; color: #fff; }
.lm3-tb-btn.primary:hover { background: #1d4ed8; color: #fff; }
.lm3-tb-btn.danger { color: #dc2626; border-color: #fecaca; }
.lm3-tb-btn.danger:hover { background: #fef2f2; border-color: #dc2626; }
.lm3-tb-btn:disabled { opacity: .4; cursor: default; pointer-events: none; }

.lm3-fbar {
    padding:6px 12px; background:#eff6ff;
    border-bottom: 1px solid #bfdbfe;
    font-size:10px; font-weight:600; color:#1e40af;
    display:none; align-items:center; justify-content:space-between;
    flex-shrink:0; line-height:1.4;
}
.lm3-fbar.show { display: flex; }
.lm3-fbar-name {
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 220px;
}

.lm3-projections {
    padding: 8px 10px; background: #fff; border-bottom: 1px solid #e2e8f0;
    flex-shrink: 0;
}
.lm3-proj-row {
    display: grid; grid-template-columns: 72px 1fr auto; gap: 6px;
    align-items: center; margin-bottom: 6px;
}
.lm3-proj-row:last-child { margin-bottom: 0; }
.lm3-proj-row label { font-size: 11px; font-weight: 700; color: #475569; }
.lm3-proj-value {
    min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    font: 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    color: #1e293b;
}
.lm3-proj-row button {
    height: 30px; border: 1px solid #2563eb; border-radius: 6px;
    background: #2563eb; color: #fff; padding: 0 8px;
    cursor: pointer; font: 700 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
.lm3-crs-overlay {
    position: fixed; inset: 0; z-index: 62000; display: flex;
    align-items: center; justify-content: center; padding: 16px;
    background: rgba(15, 23, 42, .48);
}
.lm3-crs-dialog {
    width: 340px; max-width: 100%; padding: 16px;
    background: #fff; border: 1px solid #dce1e8; border-radius: 12px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, .24);
    color: #1e293b; font: 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
.lm3-crs-title { margin: 0 0 5px; font-size: 15px; font-weight: 700; color: #0f172a; }
.lm3-crs-name { margin-bottom: 12px; color: #64748b; overflow-wrap: anywhere; }
.lm3-crs-dialog label { display: block; margin-bottom: 5px; font-weight: 700; }
.lm3-crs-help { margin-top: 7px; color: #64748b; font-size: 10px; }
.lm3-crs-dialog select,
.lm3-crs-dialog input {
    width: 100%; height: 36px; padding: 6px 9px;
    border: 1px solid #cbd5e1; border-radius: 7px;
    background: #fff; color: #1e293b; font: inherit;
}
.lm3-crs-custom { margin-top: 8px; }
.lm3-crs-actions { display: flex; justify-content: flex-end; gap: 7px; margin-top: 14px; }
.lm3-crs-actions button {
    min-height: 32px; padding: 0 12px; border: 1px solid #cbd5e1;
    border-radius: 7px; background: #fff; color: #475569;
    cursor: pointer; font-family: inherit; font-size: 11px; font-weight: 700;
}
.lm3-crs-actions button.primary { border-color: #2563eb; background: #2563eb; color: #fff; }
.lm3-crs-actions button:disabled { opacity: .55; cursor: wait; }
.lm3-attr-dialog {
    width: min(900px, 100%); max-height: 85vh; display: flex;
    flex-direction: column; padding: 14px; background: #fff;
    border: 1px solid #dce1e8; border-radius: 12px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, .24);
    color: #1e293b; font: 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
.lm3-attr-header { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.lm3-attr-title { flex: 1; margin: 0; font-size: 15px; color: #0f172a; }
.lm3-attr-close { border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; padding: 5px 9px; cursor: pointer; }
.lm3-attr-note { color: #64748b; font-size: 11px; margin-bottom: 8px; }
.lm3-attr-scroll { overflow: auto; border: 1px solid #e2e8f0; border-radius: 7px; }
.lm3-attr-table { border-collapse: collapse; width: 100%; font-size: 11px; }
.lm3-attr-table th, .lm3-attr-table td {
    padding: 6px 8px; border-bottom: 1px solid #e2e8f0;
    border-right: 1px solid #f1f5f9; text-align: left; vertical-align: top;
    max-width: 280px; overflow-wrap: anywhere;
}
.lm3-attr-table th { position: sticky; top: 0; background: #f8fafc; font-weight: 700; }

.lm3-scroll {
    flex: 1; overflow-y: auto;
    -webkit-overflow-scrolling: touch; overscroll-behavior: contain;
    scrollbar-width: thin; scrollbar-color: #cbd5e1 transparent;
}
.lm3-scroll::-webkit-scrollbar { width: 6px; }
.lm3-scroll::-webkit-scrollbar-track { background: transparent; }
.lm3-scroll::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 3px; }

/* SECTIONS */
.lm3-sh {
    display: flex; align-items: center; gap: 6px;
    padding: 8px 13px; background: #f8fafc;
    border-bottom: 1px solid #e2e8f0;
    font-size: 10px; font-weight: 800; color: #64748b;
    text-transform: uppercase; letter-spacing: .06em;
    position: sticky; top: 0; z-index: 2; cursor: pointer;
    -webkit-tap-highlight-color: transparent; transition: background .1s;
}
.lm3-sh:hover { background: #f1f5f9; }
.lm3-sh-chev {
    font-size: 8px; color: #94a3b8; transition: transform .2s;
    width: 12px; display: flex; align-items: center; justify-content: center;
}
.lm3-sh.closed .lm3-sh-chev { transform: rotate(-90deg); }
.lm3-sh-title { flex: 1; }
.lm3-sh-cnt { font-size: 10px; font-weight: 700; color: #94a3b8; }
.lm3-sh-btn {
    width: 24px; height: 24px; border: none; background: transparent;
    cursor: pointer; font-size: 12px; color: #94a3b8; border-radius: 5px;
    display: flex; align-items: center; justify-content: center;
    -webkit-tap-highlight-color: transparent; transition: all .12s;
}
.lm3-sh-btn:hover { background: #e2e8f0; color: #0f172a; }

.lm3-sb { display: flex; flex-direction: column; }
.lm3-sh.closed + .lm3-sb { display: none; }

/* BASE MAP ROW */
.lm3-br {
    display: flex; align-items: center; gap: 10px;
    padding: 10px 15px; cursor: pointer;
    border-bottom: 1px solid #f1f5f9; min-height: 42px;
    -webkit-tap-highlight-color: transparent; transition: background .1s;
}
.lm3-br:hover { background: #f8fafc; }
.lm3-br.on { background: #eff6ff; }
.lm3-br:last-child { border-bottom: none; }
.lm3-dot {
    width: 16px; height: 16px; border: 2px solid #cbd5e1; border-radius: 50%;
    flex-shrink: 0; display: flex; align-items: center; justify-content: center;
    transition: border-color .15s;
}
.lm3-br.on .lm3-dot { border-color: #1f6feb; }
.lm3-br.on .lm3-dot::after {
    content: ''; width: 8px; height: 8px; background: #1f6feb; border-radius: 50%;
}
.lm3-br-name { flex: 1; font-size: 12.5px; font-weight: 600; color: #1e293b; }

/* VECTOR ROW */
.lm3-vr {
    display: flex; flex-direction: column;
    padding: 8px 8px 8px 11px;
    border-bottom: 1px solid #f1f5f9; background: #fff; transition: background .1s;
}
.lm3-vr:last-child { border-bottom: none; }
.lm3-vr:hover { background: #fafbfd; }
.lm3-vr.off { opacity: .5; }
.lm3-vr.off:hover { opacity: .7; }
.lm3-vr-top { display: flex; align-items: center; gap: 6px; }

.lm3-eye {
    width: 26px; height: 26px; border: none; background: transparent;
    cursor: pointer; font-size: 13px; color: #b0b8c4; border-radius: 6px;
    display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    -webkit-tap-highlight-color: transparent; transition: all .12s;
}
.lm3-eye:hover { background: #f1f5f9; }
.lm3-eye:active { transform: scale(.9); }
.lm3-eye.on { color: #1f6feb; }

.lm3-vr-info { flex: 1; min-width: 0; }
.lm3-vr-name {
    font-size: 12px; font-weight: 700; color: #0f172a;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.35;
}
.lm3-vr-meta {
    font-size: 9px; color: #94a3b8; font-weight: 600;
    margin-top: 1px; letter-spacing: .02em;
    display: flex; align-items: center; gap: 4px;
}
.lm3-tag {
    padding: 1px 4px; border-radius: 3px; font-size: 8px; font-weight: 800;
}
.lm3-tag.local { background: #dbeafe; color: #1e40af; }
.lm3-tag.server { background: #f1f5f9; color: #475569; }

.lm3-btns { display: flex; gap: 1px; flex-shrink: 0; }
.lm3-b {
    width: 24px; height: 24px; border: none; background: transparent;
    cursor: pointer; font-size: 10.5px; color: #94a3b8; border-radius: 5px;
    display: flex; align-items: center; justify-content: center;
    -webkit-tap-highlight-color: transparent; transition: all .12s;
}
.lm3-b:hover { background: #f1f5f9; color: #1e293b; }
.lm3-b:active { transform: scale(.88); }
.lm3-b:disabled { opacity: .2; cursor: default; pointer-events: none; }
.lm3-b.del:hover { background: #fef2f2; color: #dc2626; }
.lm3-b.crs { width: auto; min-width: 29px; padding: 0 4px; font-size: 9px; font-weight: 800; color: #2563eb; }

/* OPACITY */
.lm3-op { display: none; align-items: center; gap: 8px; padding: 6px 2px 2px 32px; }
.lm3-op.show { display: flex; }
.lm3-op input[type="range"] {
    flex: 1; height: 14px; cursor: pointer;
    -webkit-appearance: none; appearance: none; background: transparent;
}
.lm3-op input[type="range"]::-webkit-slider-runnable-track {
    height: 4px; background: #e2e8f0; border-radius: 2px;
}
.lm3-op input[type="range"]::-webkit-slider-thumb {
    -webkit-appearance: none; width: 14px; height: 14px;
    background: #1f6feb; border-radius: 50%; margin-top: -5px;
    cursor: pointer; box-shadow: 0 1px 3px rgba(31,111,235,.3);
}
.lm3-op input[type="range"]::-moz-range-track {
    height: 4px; background: #e2e8f0; border-radius: 2px; border: none;
}
.lm3-op input[type="range"]::-moz-range-thumb {
    width: 14px; height: 14px; background: #1f6feb;
    border-radius: 50%; cursor: pointer; border: none;
}
.lm3-op-val {
    font-size: 10px; font-weight: 700; color: #64748b;
    min-width: 30px; text-align: right; font-variant-numeric: tabular-nums;
}

.lm3-empty {
    padding: 20px 14px; text-align: center;
    color: #b0b8c4; font-size: 11.5px; font-style: italic;
}

#lm3-toast {
    position: fixed; bottom: 80px; left: 50%;
    transform: translateX(-50%) translateY(10px);
    background: #0f172a; color: #fff;
    font-weight: 700; font-size: 11.5px;
    padding: 9px 18px; border-radius: 8px;
    box-shadow: 0 6px 20px rgba(0,0,0,.28);
    z-index: 61000; opacity: 0;
    transition: opacity .2s, transform .2s;
    pointer-events: none;
    font-family: -apple-system, system-ui, sans-serif;
    white-space: nowrap; max-width: 90vw; overflow: hidden; text-overflow: ellipsis;
}
#lm3-toast.sh { opacity: 1; transform: translateX(-50%) translateY(0); }

@media (max-width: 640px) {
    #lm3-panel { width: calc(100vw - 20px); }
    .lm3-ph { min-height: 50px; padding: 12px 15px; }
    .lm3-ph-title { font-size: 15px; }
    .lm3-ph-close { width: 34px; height: 34px; font-size: 20px; }
    .lm3-tb-btn { min-height: 38px; font-size: 12px; }
    .lm3-br { min-height: 46px; padding: 12px 15px; }
    .lm3-vr { padding: 10px 8px 10px 11px; }
    .lm3-eye { width: 30px; height: 30px; font-size: 15px; }
    .lm3-b { width: 28px; height: 28px; font-size: 12px; }
    .lm3-vr-name { font-size: 13px; }
}
    `;
    document.head.appendChild(css);

    // --------------------------------------------------------
    // SVG VECTOR LAYERS STACK ICON
    // --------------------------------------------------------
    var LAYERS_SVG_MARKUP = [
        '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">',
        '  <polygon points="12 2 2 7 12 12 22 7 12 2"/>',
        '  <polyline points="2 17 12 22 22 17"/>',
        '  <polyline points="2 12 12 17 22 12"/>',
        '</svg>'
    ].join("");

    // --------------------------------------------------------
    // BUILD TRIGGER BUTTON
    // --------------------------------------------------------
    var btn = document.createElement("button");
    btn.id = "lm3-btn";
    btn.className = "layer-switcher";
    btn.type = "button";
    btn.title = "Layers";
    btn.innerHTML = LAYERS_SVG_MARKUP + '<span id="lm3-btn-badge">0</span>';
    document.body.appendChild(btn);

    var badgeEl = document.getElementById("lm3-btn-badge");

    // --------------------------------------------------------
    // BUILD PANEL
    // --------------------------------------------------------
    var panel = document.createElement("div");
    panel.id = "lm3-panel";
    panel.innerHTML = [
        '<div class="lm3-ph">',
        '  <span class="lm3-ph-icon">' + LAYERS_SVG_MARKUP + '</span>',
        '  <span class="lm3-ph-title">Layers</span>',
        '  <span class="lm3-ph-n" id="lm3n">0</span>',
        '  <button type="button" class="lm3-ph-close" id="lm3close" title="Close">×</button>',
        '  <span class="lm3-savedot" id="lm3savedot">⚙ saved</span>',
        '</div>',
        '<div class="lm3-tb">',
        '  <button type="button" class="lm3-tb-btn primary" id="lm3openfolder">📁 Open Folder</button>',
        '  <button type="button" class="lm3-tb-btn danger" id="lm3clearfolder" disabled>🧹 Disconnect</button>',
        '</div>',
        '<div class="lm3-fbar" id="lm3fbar">',
        '  <span class="lm3-fbar-name" id="lm3fname">📁 Connected Folder</span>',
        '  <span style="font-size:9px;color:#2563eb;cursor:pointer;" id="lm3reloadfolder">🔄 Reload</span>',
        '</div>',
        '<div class="lm3-projections">',
        '  <div class="lm3-proj-row">',
        '    <label>Map CRS</label>',
        '    <span class="lm3-proj-value" id="lm3mapcrsvalue"></span>',
        '    <button type="button" id="lm3changemapcrs">Change</button>',
        '  </div>',
        '</div>',
        '<div class="lm3-scroll" id="lm3sc"></div>'
    ].join("");
    document.body.appendChild(panel);

    var countEl = document.getElementById("lm3n");
    var scrollEl = document.getElementById("lm3sc");
    var closeBtn = document.getElementById("lm3close");
    var openFolderBtn = document.getElementById("lm3openfolder");
    var clearFolderBtn = document.getElementById("lm3clearfolder");
    var fbarEl = document.getElementById("lm3fbar");
    var fnameEl = document.getElementById("lm3fname");
    var reloadFolderBtn = document.getElementById("lm3reloadfolder");
    var saveDotEl = document.getElementById("lm3savedot");
    var mapCRSValue = document.getElementById("lm3mapcrsvalue");
    var mapCRSButton = document.getElementById("lm3changemapcrs");
    mapCRSValue.textContent = MAP_PROJECTION;

    var toast = document.createElement("div");
    toast.id = "lm3-toast";
    document.body.appendChild(toast);

    var toastTmr = null;
    function showToast(m) {
        clearTimeout(toastTmr);
        toast.textContent = m;
        toast.classList.add("sh");
        toastTmr = setTimeout(function () { toast.classList.remove("sh"); }, 2600);
    }

    function normalizeEPSG(value) {
        var match = String(value || "").trim().toUpperCase().match(/^EPSG\s*:\s*(\d+)$/);
        return match ? "EPSG:" + match[1] : "";
    }

    async function ensureProjection(code) {
        code = normalizeEPSG(code);
        if (!code) throw new Error("Enter a valid EPSG code, e.g. EPSG:32644.");
        if (window.proj4 && ol.proj.proj4) {
            var match = code.match(/^EPSG:(\d+)$/);
            var epsgNumber = match ? Number(match[1]) : 0;
            if (!window.proj4.defs(code) && epsgNumber >= 32601 && epsgNumber <= 32660) {
                window.proj4.defs(code, "+proj=utm +zone=" + (epsgNumber - 32600) + " +datum=WGS84 +units=m +no_defs");
            } else if (!window.proj4.defs(code) && epsgNumber >= 32701 && epsgNumber <= 32760) {
                window.proj4.defs(code, "+proj=utm +zone=" + (epsgNumber - 32700) + " +south +datum=WGS84 +units=m +no_defs");
            } else if (!window.proj4.defs(code) && code !== "EPSG:4326" && code !== "EPSG:3857") {
                var response = await fetch("https://epsg.io/" + epsgNumber + ".proj4");
                if (!response.ok) throw new Error("Projection " + code + " was not found.");
                var definition = (await response.text()).trim();
                if (!definition) throw new Error("Projection " + code + " has no definition.");
                window.proj4.defs(code, definition);
            }
            var registeredDefinition = window.proj4.defs(code);
            if (registeredDefinition) {
                localStorage.setItem("lm3-proj-def-" + code, registeredDefinition);
            }
            ol.proj.proj4.register(window.proj4);
        }
        var projection = ol.proj.get(code);
        if (!projection) throw new Error("Projection " + code + " could not be registered.");
        return projection;
    }

    function trackLayerProjectionGeometry(feature) {
        if (layerProjectionGeometryTrackers.has(feature)) return;

        var tracker = {
            geometry: null,
            geometryChangeHandler: function () {
                if (!layerProjectionGeometryUpdates.has(feature)) {
                    layerProjectionGeometries.delete(feature);
                }
            },
            featureGeometryHandler: null
        };
        tracker.featureGeometryHandler = function () {
            tracker.geometryChangeHandler();
            if (tracker.geometry) {
                tracker.geometry.un("change", tracker.geometryChangeHandler);
            }
            tracker.geometry = feature.getGeometry();
            if (tracker.geometry) {
                tracker.geometry.on("change", tracker.geometryChangeHandler);
            }
        };
        layerProjectionGeometryTrackers.set(feature, tracker);
        feature.on("change:geometry", tracker.featureGeometryHandler);
        tracker.featureGeometryHandler();
    }

    function setProjectionGeometry(feature, geometry) {
        layerProjectionGeometryUpdates.add(feature);
        try {
            feature.setGeometry(geometry);
        } finally {
            layerProjectionGeometryUpdates.delete(feature);
        }
    }

    function geometryHasCoordinates(geometry) {
        function hasCoordinatePair(coordinates) {
            if (!Array.isArray(coordinates)) return false;
            if (typeof coordinates[0] === "number" &&
                typeof coordinates[1] === "number") return true;
            return coordinates.some(hasCoordinatePair);
        }

        if (typeof geometry.getCoordinates === "function" &&
            hasCoordinatePair(geometry.getCoordinates())) return true;
        return typeof geometry.getGeometries === "function" &&
            geometry.getGeometries().some(geometryHasCoordinates);
    }

    function reinterpretLayerProjection(layer, code) {
        var oldCode = layer.get("dataProjection") || DATA_PROJ;
        if (code === oldCode) return;
        if (!ol.proj.get(oldCode) || !ol.proj.get(code)) {
            throw new Error("The current or selected layer CRS is not registered.");
        }

        var source = layer.getSource();
        var rasterImageExtent = layer.get("rasterImageExtent");
        if (rasterImageExtent) {
            if (!source || typeof source.getUrl !== "function" || !source.getUrl()) {
                throw new Error("The raster image source cannot be reprojected.");
            }
            layer.setSource(new ol.source.ImageStatic({
                url: source.getUrl(),
                imageExtent: rasterImageExtent,
                projection: code,
                crossOrigin: "anonymous"
            }));
            layer.set("importExtent", ol.proj.transformExtent(
                rasterImageExtent,
                code,
                MAP_PROJ
            ));
        } else if (source && typeof source.getFeatures === "function") {
            var features = source.getFeatures();
            var transformed = features.map(function (feature) {
                var geometry = feature.getGeometry();
                if (!geometry) return null;
                trackLayerProjectionGeometry(feature);
                var sourceGeometry = layerProjectionGeometries.get(feature);
                if (!sourceGeometry) {
                    sourceGeometry = geometry.clone().transform(MAP_PROJ, oldCode);
                    layerProjectionGeometries.set(feature, sourceGeometry);
                }
                var updatedGeometry = sourceGeometry.clone().transform(code, MAP_PROJ);
                if (geometryHasCoordinates(updatedGeometry) &&
                    !updatedGeometry.getExtent().every(Number.isFinite)) {
                    throw new Error("The selected layer CRS cannot transform this geometry.");
                }
                return updatedGeometry;
            });
            features.forEach(function (feature, index) {
                if (transformed[index]) setProjectionGeometry(feature, transformed[index]);
            });
        }
        layer.set("dataProjection", code);
    }

    function openProjectionDialog(dialogTitle, targetName, currentCode, description, applyProjection) {
        var overlay = document.createElement("div");
        overlay.className = "lm3-crs-overlay";

        var dialog = document.createElement("div");
        dialog.className = "lm3-crs-dialog";
        dialog.setAttribute("role", "dialog");
        dialog.setAttribute("aria-modal", "true");
        dialog.setAttribute("aria-labelledby", "lm3-crs-dialog-title");
        dialog.innerHTML = [
            '<h2 class="lm3-crs-title" id="lm3-crs-dialog-title"></h2>',
            '<div class="lm3-crs-name"></div>',
            '<label for="lm3-crs-select">Coordinate reference system</label>',
            '<select id="lm3-crs-select">',
            '  <option value="EPSG:4326">EPSG:4326 - WGS 84</option>',
            '  <option value="EPSG:3857">EPSG:3857 - Web Mercator</option>',
            '  <option value="EPSG:32642">EPSG:32642 - UTM 42N</option>',
            '  <option value="EPSG:32643">EPSG:32643 - UTM 43N</option>',
            '  <option value="EPSG:32644">EPSG:32644 - UTM 44N</option>',
            '  <option value="EPSG:32645">EPSG:32645 - UTM 45N</option>',
            '  <option value="custom">Other EPSG code...</option>',
            '</select>',
            '<input class="lm3-crs-custom" id="lm3-crs-custom" type="text" placeholder="EPSG:32644" style="display:none;">',
            '<div class="lm3-crs-help"></div>',
            '<div class="lm3-crs-actions">',
            '  <button type="button" id="lm3-crs-cancel">Cancel</button>',
            '  <button type="button" class="primary" id="lm3-crs-apply">Apply CRS</button>',
            '</div>'
        ].join("");
        overlay.appendChild(dialog);

        dialog.querySelector(".lm3-crs-title").textContent = dialogTitle;
        dialog.querySelector(".lm3-crs-name").textContent = targetName;
        dialog.querySelector(".lm3-crs-help").textContent = description;
        var select = dialog.querySelector("#lm3-crs-select");
        var customInput = dialog.querySelector("#lm3-crs-custom");
        var cancelButton = dialog.querySelector("#lm3-crs-cancel");
        var applyButton = dialog.querySelector("#lm3-crs-apply");

        var standardOption = Array.prototype.some.call(select.options, function (option) {
            return option.value === currentCode;
        });
        if (standardOption) {
            select.value = currentCode;
        } else {
            select.value = "custom";
            customInput.value = currentCode;
            customInput.style.display = "block";
        }

        function closeDialog() {
            document.removeEventListener("keydown", onDialogKeydown);
            overlay.remove();
        }
        function onDialogKeydown(event) {
            if (event.key === "Escape") closeDialog();
        }

        select.addEventListener("change", function () {
            customInput.style.display = select.value === "custom" ? "block" : "none";
        });
        cancelButton.addEventListener("click", closeDialog);
        overlay.addEventListener("click", function (event) {
            if (event.target === overlay) closeDialog();
        });
        applyButton.addEventListener("click", async function () {
            var code = normalizeEPSG(select.value === "custom" ? customInput.value : select.value);
            if (!code) {
                showToast("❌ Enter a valid EPSG code, e.g. EPSG:32643.");
                return;
            }
            applyButton.disabled = true;
            try {
                var projection = await ensureProjection(code);
                await applyProjection(code, projection);
                closeDialog();
            } catch (error) {
                applyButton.disabled = false;
                showToast("❌ " + error.message);
            }
        });
        document.addEventListener("keydown", onDialogKeydown);
        document.body.appendChild(overlay);
    }

    function changeLayerProjection(layer) {
        openProjectionDialog(
            "Choose layer CRS",
            lName(layer),
            layer.get("dataProjection") || DATA_PROJ,
            "Coordinates will be interpreted in this CRS and transformed to the current map CRS.",
            function (code) {
                reinterpretLayerProjection(layer, code);
                render();
                zoomTo(layer);
                autoSave();
                showToast("✓ " + lName(layer) + " CRS set to " + code);
            }
        );
    }

    function changeMapProjection() {
        openProjectionDialog(
            "Choose map CRS",
            "Map",
            MAP_PROJECTION,
            "The map view changes to this CRS. Existing vector layers are transformed to preserve their locations.",
            function (code, newProjection) {
                var view = map.getView();
                var oldCode = view.getProjection().getCode();
                if (code !== oldCode) {
                    var oldCenter = view.getCenter();
                    var newCenter = ol.proj.transform(oldCenter, oldCode, code);
                    var oldResolution = view.getResolution();
                    var resolutionPoint = ol.proj.transform(
                        [oldCenter[0] + oldResolution, oldCenter[1]],
                        oldCode,
                        code
                    );
                    var newResolution = Math.hypot(
                        resolutionPoint[0] - newCenter[0],
                        resolutionPoint[1] - newCenter[1]
                    );
                    var size = map.getSize();
                    if (size && size[0] > 0 && size[1] > 0) {
                        var candidateExtent = ol.proj.transformExtent(
                            view.calculateExtent(size),
                            oldCode,
                            code,
                            16
                        );
                        if (candidateExtent.every(Number.isFinite) &&
                            candidateExtent[0] < candidateExtent[2] &&
                            candidateExtent[1] < candidateExtent[3]) {
                            var extentResolution = Math.max(
                                Math.max(
                                    Math.abs(candidateExtent[0] - newCenter[0]),
                                    Math.abs(candidateExtent[2] - newCenter[0])
                                ) * 2 / size[0],
                                Math.max(
                                    Math.abs(candidateExtent[1] - newCenter[1]),
                                    Math.abs(candidateExtent[3] - newCenter[1])
                                ) * 2 / size[1]
                            );
                            if (Number.isFinite(extentResolution) && extentResolution > 0) {
                                newResolution = Math.max(newResolution, extentResolution);
                            }
                        }
                    }
                    var geometryUpdates = [];
                    vectorLayers.forEach(function (layer) {
                        var source = layer.getSource();
                        if (source && typeof source.getFeatures === "function") {
                            source.getFeatures().forEach(function (feature) {
                                var geometry = feature.getGeometry();
                                if (geometry) {
                                    geometryUpdates.push({
                                        feature: feature,
                                        geometry: geometry.clone().transform(oldCode, code)
                                    });
                                }
                            });
                        }
                    });
                    var newView = new ol.View({
                        projection: newProjection,
                        center: newCenter,
                        resolution: Number.isFinite(newResolution) && newResolution > 0
                            ? newResolution
                            : view.getResolution(),
                        rotation: view.getRotation()
                    });
                    map.setView(newView);
                    geometryUpdates.forEach(function (update) {
                        setProjectionGeometry(update.feature, update.geometry);
                    });
                }
                MAP_PROJECTION = code;
                MAP_PROJ = code;
                localStorage.setItem("lm3-map-projection", code);
                mapCRSValue.textContent = code;
                rebuildMap();
                render();
                showToast("✓ Map CRS set to " + code);
            }
        );
    }

    mapCRSButton.addEventListener("click", changeMapProjection);

    function openAttributeTable(layer) {
        var rows = layer.get("tableRows") || [];
        var columns = layer.get("tableColumns") || Object.keys(rows[0] || {});
        var overlay = document.createElement("div");
        overlay.className = "lm3-crs-overlay";

        var dialog = document.createElement("div");
        dialog.className = "lm3-attr-dialog";
        dialog.setAttribute("role", "dialog");
        dialog.setAttribute("aria-modal", "true");

        var header = document.createElement("div");
        header.className = "lm3-attr-header";
        var title = document.createElement("h2");
        title.className = "lm3-attr-title";
        title.textContent = lName(layer);
        var closeButton = document.createElement("button");
        closeButton.type = "button";
        closeButton.className = "lm3-attr-close";
        closeButton.textContent = "Close";
        header.appendChild(title);
        header.appendChild(closeButton);

        var note = document.createElement("div");
        note.className = "lm3-attr-note";
        note.textContent = "Showing " + Math.min(rows.length, 100) + " of " + rows.length + " records";
        var scroll = document.createElement("div");
        scroll.className = "lm3-attr-scroll";
        var table = document.createElement("table");
        table.className = "lm3-attr-table";
        var thead = document.createElement("thead");
        var headerRow = document.createElement("tr");
        columns.forEach(function (column) {
            var cell = document.createElement("th");
            cell.textContent = column;
            headerRow.appendChild(cell);
        });
        thead.appendChild(headerRow);
        var tbody = document.createElement("tbody");

        rows.slice(0, 100).forEach(function (row) {
            var tr = document.createElement("tr");
            columns.forEach(function (column) {
                var cell = document.createElement("td");
                var value = row[column];
                if (value === null || typeof value === "undefined") {
                    cell.textContent = "";
                } else if (typeof value === "string") {
                    cell.textContent = value;
                } else {
                    try { cell.textContent = JSON.stringify(value); }
                    catch (e) { cell.textContent = String(value); }
                }
                tr.appendChild(cell);
            });
            tbody.appendChild(tr);
        });

        table.appendChild(thead);
        table.appendChild(tbody);
        scroll.appendChild(table);
        dialog.appendChild(header);
        dialog.appendChild(note);
        dialog.appendChild(scroll);
        overlay.appendChild(dialog);

        function closeDialog() {
            document.removeEventListener("keydown", onDialogKeydown);
            overlay.remove();
        }
        function onDialogKeydown(event) {
            if (event.key === "Escape") closeDialog();
        }
        closeButton.addEventListener("click", closeDialog);
        overlay.addEventListener("click", function (event) {
            if (event.target === overlay) closeDialog();
        });
        document.addEventListener("keydown", onDialogKeydown);
        document.body.appendChild(overlay);
    }

    // ========================================================
    // AUTO-SAVE STATE SYSTEM
    // ========================================================

    function captureState() {
        var state = {
            v: 1,
            savedAt: Date.now(),
            base: null,
            layers: []
        };

        if (typeof osmLayer !== "undefined" && osmLayer.getVisible()) {
            state.base = "osm";
        } else if (typeof googleHybridLayer !== "undefined" && googleHybridLayer.getVisible()) {
            state.base = "google";
        }

        vectorLayers.forEach(function (l, idx) {
            state.layers.push({
                name: lName(l),
                visible: l.getVisible(),
                opacity: l.getOpacity(),
                projection: l.get("dataProjection") || DATA_PROJ,
                order: idx
            });
        });

        return state;
    }

    function autoSave() {
        clearTimeout(saveDebounceTmr);
        pendingSave = true;
        saveDebounceTmr = setTimeout(function () {
            try {
                var state = captureState();
                localStorage.setItem(STATE_KEY, JSON.stringify(state));
                pendingSave = false;
                flashSaveDot();
            } catch (e) {
                console.warn("lm3: autosave failed", e);
                pendingSave = false;
            }
        }, 300);
    }

    function flashSaveDot() {
        if (!saveDotEl) return;
        saveDotEl.classList.add("show");
        setTimeout(function () {
            saveDotEl.classList.remove("show");
        }, 900);
    }

    function readSavedState() {
        try {
            var raw = localStorage.getItem(STATE_KEY);
            if (!raw) return null;
            var parsed = JSON.parse(raw);
            if (!parsed || !Array.isArray(parsed.layers)) return null;
            return parsed;
        } catch (e) {
            try { localStorage.removeItem(STATE_KEY); } catch (e2) {}
            return null;
        }
    }

    function applySavedState() {
        var state = readSavedState();
        if (!state) return false;

        if (state.base === "osm") {
            if (typeof osmLayer !== "undefined") osmLayer.setVisible(true);
            if (typeof googleHybridLayer !== "undefined") googleHybridLayer.setVisible(false);
        } else if (state.base === "google") {
            if (typeof osmLayer !== "undefined") osmLayer.setVisible(false);
            if (typeof googleHybridLayer !== "undefined") googleHybridLayer.setVisible(true);
        }

        if (state.layers && state.layers.length) {
            var orderMap = {};
            state.layers.forEach(function (sl, i) {
                orderMap[sl.name] = {
                    order: typeof sl.order === "number" ? sl.order : i,
                    visible: sl.visible,
                    opacity: sl.opacity,
                    projection: sl.projection
                };
            });

            vectorLayers.forEach(function (l) {
                var saved = orderMap[lName(l)];
                if (!saved) return;
                if (typeof saved.visible === "boolean") l.setVisible(saved.visible);
                if (typeof saved.opacity === "number") l.setOpacity(saved.opacity);
                if (typeof saved.projection === "string" && saved.projection !== (l.get("dataProjection") || DATA_PROJ)) {
                    try {
                        reinterpretLayerProjection(l, saved.projection);
                    } catch (error) {
                        console.error("lm3: could not restore layer CRS", lName(l), error);
                        showToast("⚠ Could not restore CRS for " + lName(l));
                    }
                }
            });

            vectorLayers.sort(function (a, b) {
                var sa = orderMap[lName(a)];
                var sb = orderMap[lName(b)];
                var oa = sa ? sa.order : 9999;
                var ob = sb ? sb.order : 9999;
                return oa - ob;
            });

            rebuildMap();
        }

        return true;
    }

    // ========================================================
    // INDEXEDDB — FOLDER HANDLE PERSISTENCE
    // ========================================================
    function openIDB() {
        return new Promise(function (resolve, reject) {
            var req = indexedDB.open(DB_NAME, 1);
            req.onupgradeneeded = function (e) {
                var db = e.target.result;
                if (!db.objectStoreNames.contains(DB_STORE)) {
                    db.createObjectStore(DB_STORE);
                }
            };
            req.onsuccess = function (e) { resolve(e.target.result); };
            req.onerror = function (e) { reject(e); };
        });
    }
    async function storeDirectoryHandle(handle) {
        try {
            var db = await openIDB();
            var tx = db.transaction(DB_STORE, "readwrite");
            tx.objectStore(DB_STORE).put(handle, DB_KEY);
            return true;
        } catch (e) { return false; }
    }
    async function getStoredDirectoryHandle() {
        try {
            var db = await openIDB();
            return new Promise(function (resolve) {
                var tx = db.transaction(DB_STORE, "readonly");
                var req = tx.objectStore(DB_STORE).get(DB_KEY);
                req.onsuccess = function () { resolve(req.result || null); };
                req.onerror = function () { resolve(null); };
            });
        } catch (e) { return null; }
    }
    async function removeStoredDirectoryHandle() {
        try {
            var db = await openIDB();
            var tx = db.transaction(DB_STORE, "readwrite");
            tx.objectStore(DB_STORE).delete(DB_KEY);
            return true;
        } catch (e) { return false; }
    }

    // ========================================================
    // LOCAL FOLDER ACCESS
    // ========================================================
    async function pickLocalFolder() {
        if (!('showDirectoryPicker' in window)) {
            alert("Your browser doesn't support the File System Access API.\nUse Chrome, Edge, or Brave.");
            return;
        }
        try {
            var dirHandle = await window.showDirectoryPicker({ mode: "read" });
            if (!dirHandle) return;
            await storeDirectoryHandle(dirHandle);
            showToast("📂 Loading from: " + dirHandle.name);
            await loadLayersFromDirectoryHandle(dirHandle);
            autoSave();
        } catch (err) {
            if (err.name !== "AbortError") {
                console.error(err);
                showToast("❌ Could not open folder");
            }
        }
    }

    async function verifyPermission(handle) {
        var opts = { mode: 'read' };
        if ((await handle.queryPermission(opts)) === 'granted') return true;
        if ((await handle.requestPermission(opts)) === 'granted') return true;
        return false;
    }

    async function loadLayersFromDirectoryHandle(dirHandle) {
        try {
            if (!(await verifyPermission(dirHandle))) {
                showToast("⚠ Permission denied");
                return;
            }
            fnameEl.textContent = "📁 " + dirHandle.name;
            fbarEl.classList.add("show");
            clearFolderBtn.disabled = false;

            var count = 0;
            var failures = 0;

            for await (var entry of dirHandle.values()) {
                if (entry.kind === "file" && isSupportedLayerFile(entry.name)) {
                    var layerName = layerNameFromFile(entry.name);
                    if (vectorLayers.some(function (l) { return lName(l) === layerName; })) continue;

                    try {
                        count += await loadSupportedLayer(await entry.getFile(), layerName, true);
                    } catch (error) {
                        failures++;
                        console.error("lm3: could not load " + entry.name, error);
                    }
                }
            }

            if (count > 0) {
                rebuildMap();
                applySavedState();
                render();
                showToast("✓ Loaded " + count + " local layer(s)" + (failures ? "; " + failures + " failed" : ""));
            } else {
                showToast(failures ? "❌ Could not load " + failures + " supported file(s)" : "ℹ No new supported layer files found");
            }
        } catch (e) {
            console.error(e);
            showToast("❌ Failed to read folder");
        }
    }

    async function disconnectFolder() {
        if (!confirm("Disconnect local folder?\n\nAll local layers will be removed. Server layers will remain.")) return;
        await removeStoredDirectoryHandle();
        var remaining = [];
        vectorLayers.forEach(function (layer) {
            if (layer.get("isLocal") === true || layer.get("imported") === true) {
                var disposePMTiles = layer.get("pmtilesDispose");
                if (disposePMTiles) disposePMTiles();
                var disposeParquet = layer.get("parquetDispose");
                if (disposeParquet) disposeParquet();
                var importObjectURL = layer.get("importObjectURL");
                if (importObjectURL) URL.revokeObjectURL(importObjectURL);
                try { map.removeLayer(layer); } catch (e) {}
                try { layer.getSource().clear(true); } catch (e) {}
            } else {
                remaining.push(layer);
            }
        });
        vectorLayers.length = 0;
        remaining.forEach(function (l) { vectorLayers.push(l); });
        fbarEl.classList.remove("show");
        clearFolderBtn.disabled = true;
        rebuildMap();
        render();
        autoSave();
        showToast("🧹 Folder disconnected");
    }

    openFolderBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        pickLocalFolder();
    });
    clearFolderBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        disconnectFolder();
    });
    reloadFolderBtn.addEventListener("click", async function (e) {
        e.stopPropagation();
        var handle = await getStoredDirectoryHandle();
        if (handle) await loadLayersFromDirectoryHandle(handle);
        else showToast("⚠ No active folder");
    });

    // --------------------------------------------------------
    // HELPERS
    // --------------------------------------------------------
    function lName(l) {
        return l.get("title") || l.get("name") || "Unnamed";
    }
    function fCount(l) {
        if (Array.isArray(l.get("tableRows"))) return l.get("tableRows").length;
        if (l.get("parquetViewport") === true) return l.get("parquetRowCount") || 0;
        try { return l.getSource().getFeatures().length; }
        catch (e) { return 0; }
    }
    function isLocalLayer(l) {
        return l.get("isLocal") === true || l.get("imported") === true;
    }
    function mkBtn(text, title, cls) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "lm3-b" + (cls ? " " + cls : "");
        b.textContent = text;
        b.title = title;
        return b;
    }

    // --------------------------------------------------------
    // DELETE LAYER (ONLY LOCAL/IMPORTED)
    // --------------------------------------------------------
    function deleteLayer(layer) {
        var name = lName(layer);
        var idx = vectorLayers.indexOf(layer);
        if (idx === -1) {
            showToast("⚠ Not found");
            render();
            return;
        }
        if (!window.confirm('Remove "' + name + '" from map view?')) return;
        vectorLayers.splice(idx, 1);
        var disposePMTiles = layer.get("pmtilesDispose");
        if (disposePMTiles) disposePMTiles();
        var disposeParquet = layer.get("parquetDispose");
        if (disposeParquet) disposeParquet();
        var importObjectURL = layer.get("importObjectURL");
        if (importObjectURL) URL.revokeObjectURL(importObjectURL);
        try { map.removeLayer(layer); } catch (e) {}
        try {
            var src = layer.getSource();
            if (src && typeof src.clear === "function") src.clear(true);
        } catch (e) {}
        render();
        autoSave();
        showToast("🗑️ Removed: " + name);
    }

    // --------------------------------------------------------
    // RENDER
    // --------------------------------------------------------
    function render() {
        scrollEl.innerHTML = "";
        renderBase();
        renderVector();
        var n = vectorLayers.length;
        countEl.textContent = String(n);
        badgeEl.textContent = String(n);
        badgeEl.style.display = n > 0 ? "block" : "none";
        if (isOpen) requestAnimationFrame(positionPanel);
    }

    function renderBase() {
        var sh = document.createElement("div");
        sh.className = "lm3-sh";
        sh.innerHTML = '<span class="lm3-sh-chev">▶</span><span class="lm3-sh-title">Base Maps</span>';
        sh.addEventListener("click", function () { sh.classList.toggle("closed"); });
        scrollEl.appendChild(sh);

        var sb = document.createElement("div");
        sb.className = "lm3-sb";

        var bases = [];
        if (typeof osmLayer !== "undefined") bases.push({ layer: osmLayer, name: "OpenStreetMap" });
        if (typeof googleHybridLayer !== "undefined") bases.push({ layer: googleHybridLayer, name: "Google Hybrid" });

        bases.forEach(function (b) {
            var row = document.createElement("div");
            row.className = "lm3-br" + (b.layer.getVisible() ? " on" : "");
            row.innerHTML = '<div class="lm3-dot"></div><div class="lm3-br-name">' + b.name + '</div>';
            row.addEventListener("click", function () {
                bases.forEach(function (bb) { bb.layer.setVisible(false); });
                b.layer.setVisible(true);
                render();
                autoSave();
            });
            sb.appendChild(row);
        });
        scrollEl.appendChild(sb);
    }

    function renderVector() {
        var sh = document.createElement("div");
        sh.className = "lm3-sh";
        sh.innerHTML = [
            '<span class="lm3-sh-chev">▶</span>',
            '<span class="lm3-sh-title">Map Layers</span>',
            '<span class="lm3-sh-cnt">' + vectorLayers.length + '</span>',
            '<button type="button" class="lm3-sh-btn" id="lm3ta" title="Toggle all">👁</button>'
        ].join("");
        sh.addEventListener("click", function (e) {
            if (e.target.closest("#lm3ta")) return;
            sh.classList.toggle("closed");
        });
        scrollEl.appendChild(sh);

        sh.querySelector("#lm3ta").addEventListener("click", function (e) {
            e.stopPropagation();
            var allVis = vectorLayers.every(function (l) { return l.getVisible(); });
            vectorLayers.forEach(function (l) { l.setVisible(!allVis); });
            render();
            autoSave();
        });

        var sb = document.createElement("div");
        sb.className = "lm3-sb";

        if (vectorLayers.length === 0) {
            sb.innerHTML = '<div class="lm3-empty">No layers loaded</div>';
        } else {
            vectorLayers.forEach(function (layer, idx) {
                sb.appendChild(buildRow(layer, idx));
            });
        }
        scrollEl.appendChild(sb);
    }

    function buildRow(layer, idx) {
        var vis = layer.getVisible();
        var op = Math.round(layer.getOpacity() * 100);
        var fc = fCount(layer);
        var name = lName(layer);
        var isLocal = isLocalLayer(layer);
        var metaText = layer.get("pmtilesType")
            ? "PMTiles · " + layer.get("pmtilesType") + " tiles"
            : layer.get("parquetViewport") === true
                ? fc.toLocaleString() + " features · viewport loaded"
            : Array.isArray(layer.get("tableRows"))
                ? fc + " records · table"
                : fc + " feature" + (fc !== 1 ? "s" : "");

        var row = document.createElement("div");
        row.className = "lm3-vr" + (vis ? "" : " off");

        var top = document.createElement("div");
        top.className = "lm3-vr-top";

        // Eye toggle
        var eye = document.createElement("button");
        eye.type = "button";
        eye.className = "lm3-eye" + (vis ? " on" : "");
        eye.textContent = vis ? "👁" : "🚫";
        eye.title = vis ? "Hide" : "Show";
        eye.addEventListener("click", function (e) {
            e.stopPropagation();
            layer.setVisible(!layer.getVisible());
            render();
            autoSave();
        });

        var tagHtml = isLocal
            ? '<span class="lm3-tag local">LOCAL</span>'
            : '<span class="lm3-tag server">SERVER</span>';

        var info = document.createElement("div");
        info.className = "lm3-vr-info";
        info.innerHTML =
            '<div class="lm3-vr-name" title="' + name + '">' + name + '</div>' +
            '<div class="lm3-vr-meta">' +
                '<span>' + metaText + '</span>' +
                tagHtml +
            '</div>';

        var btns = document.createElement("div");
        btns.className = "lm3-btns";

        var zb = mkBtn("🔍", "Zoom to layer");
        zb.addEventListener("click", function (e) {
            e.stopPropagation();
            zoomTo(layer);
        });

        var ub = mkBtn("↑", "Move up");
        if (idx === 0) ub.disabled = true;
        ub.addEventListener("click", function (e) {
            e.stopPropagation();
            swap(idx, idx - 1);
        });

        var db = mkBtn("↓", "Move down");
        if (idx === vectorLayers.length - 1) db.disabled = true;
        db.addEventListener("click", function (e) {
            e.stopPropagation();
            swap(idx, idx + 1);
        });

        var ob = mkBtn("◐", "Opacity");
        ob.addEventListener("click", function (e) {
            e.stopPropagation();
            var opRow = row.querySelector(".lm3-op");
            opRow.classList.toggle("show");
            if (isOpen) requestAnimationFrame(positionPanel);
        });

        btns.appendChild(zb);
        btns.appendChild(ub);
        btns.appendChild(db);
        btns.appendChild(ob);

        if (Array.isArray(layer.get("tableRows"))) {
            var tableButton = mkBtn("▤", "View attribute table");
            tableButton.addEventListener("click", function (e) {
                e.stopPropagation();
                openAttributeTable(layer);
            });
            btns.appendChild(tableButton);
        } else if (!layer.get("pmtilesType")) {
            var crsButton = mkBtn("CRS", "Change layer CRS", "crs");
            crsButton.title = "Layer CRS: " + (layer.get("dataProjection") || DATA_PROJ) + " (click to change)";
            crsButton.addEventListener("click", function (e) {
                e.stopPropagation();
                changeLayerProjection(layer);
            });
            btns.appendChild(crsButton);
        }

        if (isLocal) {
            var delb = mkBtn("🗑️", "Remove local layer", "del");
            delb.addEventListener("click", function (e) {
                e.preventDefault();
                e.stopPropagation();
                deleteLayer(layer);
            });
            btns.appendChild(delb);
        }

        top.appendChild(eye);
        top.appendChild(info);
        top.appendChild(btns);
        row.appendChild(top);

        var opRow = document.createElement("div");
        opRow.className = "lm3-op";
        var slider = document.createElement("input");
        slider.type = "range";
        slider.min = "0";
        slider.max = "100";
        slider.value = String(op);
        var valSpan = document.createElement("span");
        valSpan.className = "lm3-op-val";
        valSpan.textContent = op + "%";

        slider.addEventListener("input", function () {
            var v = parseInt(slider.value, 10);
            layer.setOpacity(v / 100);
            valSpan.textContent = v + "%";
            autoSave();
        });
        slider.addEventListener("click", function (e) { e.stopPropagation(); });

        opRow.appendChild(slider);
        opRow.appendChild(valSpan);
        row.appendChild(opRow);

        return row;
    }

    function zoomTo(layer) {
        if (Array.isArray(layer.get("tableRows"))) {
            showToast("ℹ This attribute table has no geometry to zoom to");
            return;
        }
        var src = layer.getSource();
        if (!src) return;
        var rasterImageExtent = layer.get("rasterImageExtent");
        var dataProjection = layer.get("dataProjection") || "EPSG:4326";
        var importExtent = layer.get("importExtent");
        var parquetBounds = layer.get("parquetBounds");
        var pmtilesBounds = layer.get("pmtilesBounds");
        var ext = rasterImageExtent
            ? ol.proj.transformExtent(rasterImageExtent, dataProjection, MAP_PROJ)
            : parquetBounds
                ? ol.proj.transformExtent(
                    parquetBounds,
                    layer.get("parquetBoundsProjection") || dataProjection,
                    MAP_PROJ
                )
            : importExtent || (pmtilesBounds
            ? ol.proj.transformExtent(pmtilesBounds, "EPSG:4326", MAP_PROJ)
            : (typeof src.getExtent === "function" ? src.getExtent() : null));
        if (!ext || ext[0] === Infinity) {
            showToast("⚠ No extent available for this layer");
            return;
        }
        map.getView().fit(ext, {
            padding: [60, 60, 60, 60],
            duration: layer.get("parquetViewport") === true ? 0 : 600,
            maxZoom: 19
        });
    }

    function swap(i, j) {
        if (j < 0 || j >= vectorLayers.length) return;
        var tmp = vectorLayers[i];
        vectorLayers[i] = vectorLayers[j];
        vectorLayers[j] = tmp;
        rebuildMap();
        render();
        autoSave();
    }

    function rebuildMap() {
        vectorLayers.forEach(function (l) {
            try { map.removeLayer(l); } catch (e) {}
        });
        for (var i = vectorLayers.length - 1; i >= 0; i--) {
            map.addLayer(vectorLayers[i]);
        }
    }

    // --------------------------------------------------------
    // PANEL POSITION & TOGGLE LOGIC
    // --------------------------------------------------------
    function positionPanel() {
        var r = btn.getBoundingClientRect();
        var vw = window.innerWidth, vh = window.innerHeight;
        var pw = panel.offsetWidth || 320;
        var ph = Math.min(panel.scrollHeight || 400, vh - 100);
        var gap = 8, left, top;

        if (r.right - pw >= 10) left = r.right - pw;
        else if (r.left + pw <= vw - 10) left = r.left;
        else left = Math.max(10, Math.min(vw - pw - 10, r.left));

        if (vh - r.bottom >= ph + gap) top = r.bottom + gap;
        else if (r.top >= ph + gap) top = r.top - ph - gap;
        else top = Math.max(10, Math.min(vh - ph - 10, r.bottom + gap));

        if (vw <= 640) {
            left = 10;
            top = Math.max(10, Math.min(vh - ph - 10, r.bottom + gap));
        }

        panel.style.left = left + "px";
        panel.style.top = top + "px";
    }

    var isOpen = false;
    function openPanel() {
        isOpen = true;
        btn.classList.add("open");
        panel.classList.add("show");
        requestAnimationFrame(positionPanel);
    }
    function closePanel() {
        isOpen = false;
        btn.classList.remove("open");
        panel.classList.remove("show");
    }

    btn.addEventListener("click", function (e) {
        e.stopPropagation();
        if (isOpen) closePanel(); else openPanel();
    });
    closeBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        closePanel();
    });
    document.addEventListener("click", function (e) {
        if (!isOpen) return;
        if (e.target.closest("#lm3-panel")) return;
        if (e.target.closest("#lm3-btn")) return;
        closePanel();
    });
    window.addEventListener("resize", function () {
        if (isOpen) positionPanel();
    });
    new MutationObserver(function () {
        if (isOpen) positionPanel();
    }).observe(btn, { attributes: true, attributeFilter: ["style", "class"] });

    window.addEventListener("beforeunload", function () {
        if (pendingSave) {
            try {
                var state = captureState();
                localStorage.setItem(STATE_KEY, JSON.stringify(state));
            } catch (e) {}
        }
    });

    // ========================================================
    // SERVER GEOJSON AUTO-LOADER
    // ========================================================
    async function loadGeoJSON(fileUrl, layerName) {
        try {
            if (vectorLayers.some(function (l) { return lName(l) === layerName; })) return null;

            var response = await fetch(fileUrl);
            if (!response.ok) throw new Error("HTTP " + response.status);
            var geojson = await response.json();
            var format = new ol.format.GeoJSON({
                dataProjection: DATA_PROJ,
                featureProjection: MAP_PROJ
            });
            var features = format.readFeatures(geojson);
            var source = new ol.source.Vector({ features: features });
            var layer = new ol.layer.Vector({ source: source, visible: false });
            layer.set("title", layerName);
            layer.set("name", layerName);
            layer.set("file", fileUrl);
            layer.set("isServer", true);
            layer.set("isLocal", false);
            layer.set("dataProjection", DATA_PROJ);
            vectorLayers.push(layer);
            rebuildMap();
            render();
            return layer;
        } catch (error) {
            console.error(error);
            return null;
        }
    }

    function isSupportedLayerFile(name) {
        return /\.(geojson|parquet|pmtiles)$/i.test(name) || /\.geojsonl\.7z$/i.test(name);
    }

    function layerNameFromFile(name) {
        return name.replace(/\.(geojsonl\.7z|geojson|parquet|pmtiles)$/i, "");
    }

    function registerLoadedLayer(layer, layerName, isLocal, fileUrl, deferRefresh) {
        layer.set("title", layerName);
        layer.set("name", layerName);
        layer.set("isLocal", isLocal);
        layer.set("isServer", !isLocal);
        if (fileUrl) layer.set("file", fileUrl);
        vectorLayers.push(layer);
        if (!deferRefresh) {
            rebuildMap();
            render();
        }
        return layer;
    }

    function makeVectorLayer(features, layerName, isLocal, dataProjection, fileUrl, deferRefresh) {
        var layer = new ol.layer.Vector({
            source: new ol.source.Vector({ features: features }),
            visible: isLocal
        });
        layer.set("dataProjection", dataProjection || DATA_PROJ);
        return registerLoadedLayer(layer, layerName, isLocal, fileUrl, deferRefresh);
    }

    var pmtilesGeometryLibraryPromise = null;

    function loadPMTilesGeometryLibrary() {
        if (window.jsts && window.jsts.io && window.jsts.io.GeoJSONReader &&
            window.jsts.io.GeoJSONWriter) {
            return Promise.resolve(window.jsts);
        }
        if (!pmtilesGeometryLibraryPromise) {
            pmtilesGeometryLibraryPromise = new Promise(function (resolve, reject) {
                var script = document.createElement("script");
                script.src = "https://cdn.jsdelivr.net/npm/jsts@2.12.1/dist/jsts.min.js";
                script.onload = function () {
                    if (window.jsts && window.jsts.io && window.jsts.io.GeoJSONReader &&
                        window.jsts.io.GeoJSONWriter) {
                        resolve(window.jsts);
                    } else {
                        reject(new Error("JSTS geometry support did not initialize."));
                    }
                };
                script.onerror = function () {
                    reject(new Error("Could not load JSTS geometry support."));
                };
                document.head.appendChild(script);
            });
        }
        return pmtilesGeometryLibraryPromise;
    }

    async function loadPMTiles(source, layerName, isLocal, fileUrl, deferRefresh) {
        if (!window.pmtiles) {
            throw new Error("PMTiles support did not load. Check the PMTiles scripts in index.html.");
        }
        var pmSource = source instanceof File
            ? new window.pmtiles.FileSource(source)
            : source;
        var archive = new window.pmtiles.PMTiles(pmSource);
        var header = await archive.getHeader();
        if (header.tileType === 1) await loadPMTilesGeometryLibrary();
        var layer;
        var pmType;
        var boundaryGeometries;

        if (header.tileType === 1) {
            pmType = "vector";
            boundaryGeometries = new WeakMap();
            layer = new ol.layer.Vector({
                source: new ol.source.Vector(),
                style: [
                    new ol.style.Style({
                        fill: new ol.style.Fill({ color: "rgba(37, 99, 235, 0.18)" })
                    }),
                    new ol.style.Style({
                        geometry: function (feature) {
                            return boundaryGeometries.get(feature) || feature.getGeometry();
                        },
                        stroke: new ol.style.Stroke({ color: "#2563eb", width: 1 }),
                        image: new ol.style.Circle({
                            radius: 3,
                            fill: new ol.style.Fill({ color: "#2563eb" }),
                            stroke: new ol.style.Stroke({ color: "#ffffff", width: 1 })
                        })
                    })
                ]
            });
        } else if (header.tileType >= 2 && header.tileType <= 5) {
            pmType = "raster";
            layer = new ol.layer.Tile({
                source: createPMTilesRasterSource(archive, header)
            });
        } else {
            throw new Error("Unsupported PMTiles tile type: " + header.tileType);
        }

        layer.setVisible(isLocal);
        layer.set("pmtilesType", pmType);
        layer.set("pmtilesBounds", [header.minLon, header.minLat, header.maxLon, header.maxLat]);
        layer.set("pmtilesZoomRange", [header.minZoom, header.maxZoom]);
        var registeredLayer = registerLoadedLayer(layer, layerName, isLocal, fileUrl, deferRefresh);
        if (pmType === "vector") {
            watchPMTilesVectorLayer(registeredLayer, archive, header, boundaryGeometries);
        }
        return registeredLayer;
    }

    function createPMTilesTileGrid(header) {
        return ol.tilegrid.createXYZ({
            extent: ol.proj.get("EPSG:3857").getExtent(),
            minZoom: header.minZoom,
            maxZoom: header.maxZoom,
            tileSize: [512, 512]
        });
    }

    function transformPMTilesGeometry(geometry, tileExtent, pixelExtent, targetProjection) {
        geometry.applyTransform(function (coordinates, output, stride) {
            output = output || coordinates;
            for (var i = 0; i < coordinates.length; i += stride) {
                var mercatorX = tileExtent[0] +
                    coordinates[i] / pixelExtent[2] * (tileExtent[2] - tileExtent[0]);
                var mercatorY = tileExtent[3] -
                    coordinates[i + 1] / pixelExtent[3] * (tileExtent[3] - tileExtent[1]);
                var projected = ol.proj.transform(
                    [mercatorX, mercatorY],
                    "EPSG:3857",
                    targetProjection
                );
                output[i] = projected[0];
                output[i + 1] = projected[1];
            }
            return output;
        });
    }

    function pmtilesPolygonBoundaryToGeoJSON(geometry) {
        var polygons = geometry.getGeometryType() === "Polygon"
            ? [geometry]
            : Array.from({ length: geometry.getNumGeometries() }, function (_, index) {
                return geometry.getGeometryN(index);
            });
        var coordinates = [];
        polygons.forEach(function (polygon) {
            var ringCount = polygon.getNumInteriorRing() + 1;
            for (var i = 0; i < ringCount; i++) {
                var ring = i === 0 ? polygon.getExteriorRing() : polygon.getInteriorRingN(i - 1);
                coordinates.push(ring.getCoordinates().map(function (coordinate) {
                    return [coordinate.x, coordinate.y];
                }));
            }
        });
        return { type: "MultiLineString", coordinates: coordinates };
    }

    function createPMTilesRasterSource(archive, header) {
        var tileGrid = createPMTilesTileGrid(header);
        var mimeType = {
            2: "image/png",
            3: "image/jpeg",
            4: "image/webp",
            5: "image/avif"
        }[header.tileType];
        var emptyTile = "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=";

        return new ol.source.TileImage({
            projection: "EPSG:3857",
            tileGrid: tileGrid,
            wrapX: true,
            tileUrlFunction: function (tileCoord) {
                return tileCoord
                    ? "pmtiles://" + tileCoord[0] + "/" + tileCoord[1] + "/" + tileCoord[2]
                    : undefined;
            },
            tileLoadFunction: function (tile, tileUrl) {
                var match = tileUrl.match(/^pmtiles:\/\/(\d+)\/(\d+)\/(\d+)$/);
                var image = tile.getImage();
                if (!match) {
                    image.src = emptyTile;
                    return;
                }

                archive.getZxy(Number(match[1]), Number(match[2]), Number(match[3]))
                    .then(function (tileData) {
                        if (!tileData) {
                            image.src = emptyTile;
                            return;
                        }
                        var objectUrl = URL.createObjectURL(new Blob(
                            [tileData.data],
                            { type: mimeType }
                        ));
                        image.addEventListener("load", function () {
                            URL.revokeObjectURL(objectUrl);
                        }, { once: true });
                        image.addEventListener("error", function () {
                            URL.revokeObjectURL(objectUrl);
                        }, { once: true });
                        image.src = objectUrl;
                    })
                    .catch(function (error) {
                        console.error("lm3: could not load PMTiles raster tile " + tileUrl, error);
                        image.src = "data:image/png;base64,invalid";
                    });
            }
        });
    }

    function watchPMTilesVectorLayer(layer, archive, header, boundaryGeometries) {
        var tileGrid = createPMTilesTileGrid(header);
        var format = new ol.format.MVT({ featureClass: ol.Feature });
        var geoJSONFormat = new ol.format.GeoJSON();
        var geometryReader = new window.jsts.io.GeoJSONReader();
        var geometryWriter = new window.jsts.io.GeoJSONWriter();
        var requestId = 0;
        var hasReportedTileError = false;
        var hasReportedMergeError = false;

        function loadVisibleTiles() {
            if (!layer.getVisible()) return;
            var currentRequestId = ++requestId;
            var view = map.getView();
            var viewCenter = view.getCenter();
            var viewResolution = view.getResolution();
            var targetProjection = view.getProjection();
            var size = map.getSize();
            if (!viewCenter || !viewResolution || !size) return;

            var mercatorCenter = ol.proj.transform(viewCenter, targetProjection, "EPSG:3857");
            var mercatorResolutionPoint = ol.proj.transform(
                [viewCenter[0] + viewResolution, viewCenter[1]],
                targetProjection,
                "EPSG:3857"
            );
            var mercatorResolution = Math.hypot(
                mercatorResolutionPoint[0] - mercatorCenter[0],
                mercatorResolutionPoint[1] - mercatorCenter[1]
            );
            var zoom = tileGrid.getZForResolution(mercatorResolution);
            zoom = Math.max(header.minZoom, Math.min(header.maxZoom, zoom));

            var worldExtent = ol.proj.get("EPSG:3857").getExtent();
            var viewExtent = ol.proj.transformExtent(
                view.calculateExtent(size),
                targetProjection,
                "EPSG:3857"
            );
            viewExtent[0] = Math.max(worldExtent[0], viewExtent[0]);
            viewExtent[1] = Math.max(worldExtent[1], viewExtent[1]);
            viewExtent[2] = Math.min(worldExtent[2], viewExtent[2]);
            viewExtent[3] = Math.min(worldExtent[3], viewExtent[3]);
            if (viewExtent[0] >= viewExtent[2] || viewExtent[1] >= viewExtent[3]) return;

            var range = tileGrid.getTileRangeForExtentAndZ(viewExtent, zoom);
            var maxTile = Math.pow(2, zoom) - 1;
            range.minX = Math.max(0, range.minX - 1);
            range.minY = Math.max(0, range.minY - 1);
            range.maxX = Math.min(maxTile, range.maxX + 1);
            range.maxY = Math.min(maxTile, range.maxY + 1);
            var tileCount = (range.maxX - range.minX + 1) * (range.maxY - range.minY + 1);
            if (tileCount > 256) {
                showToast("Zoom in to load this PMTiles layer");
                return;
            }

            var tileErrors = 0;
            var mergeErrors = 0;
            var requests = [];
            for (var x = range.minX; x <= range.maxX; x++) {
                for (var y = range.minY; y <= range.maxY; y++) {
                    (function (tileX, tileY) {
                        requests.push(archive.getZxy(zoom, tileX, tileY).then(function (tileData) {
                            if (!tileData) return { polygons: [], features: [] };

                            var features = format.readFeatures(tileData.data);
                            var pixelExtent = format.readProjection(tileData.data).getExtent();
                            if (!pixelExtent || pixelExtent[2] <= 0 || pixelExtent[3] <= 0) {
                                throw new Error("Invalid vector tile extent");
                            }
                            var tileExtent = tileGrid.getTileCoordExtent([zoom, tileX, tileY]);
                            var polygons = [];
                            var otherFeatures = [];
                            features.forEach(function (feature, featureIndex) {
                                var geometry = feature.getGeometry();
                                if (!geometry) return;
                                var geometryType = geometry.getType();
                                if (geometryType === "Polygon" || geometryType === "MultiPolygon") {
                                    var stableId = feature.get("objectid");
                                    if (stableId === undefined || stableId === null || stableId === "") {
                                        stableId = feature.get("objectid_1");
                                    }
                                    if (stableId === undefined || stableId === null || stableId === "") {
                                        stableId = feature.getId();
                                    }
                                    var layerName = feature.get("layer") || "";
                                    var key = stableId === undefined || stableId === null || stableId === ""
                                        ? "__tile__" + zoom + "/" + tileX + "/" + tileY + "/" + featureIndex
                                        : String(layerName) + ":" + String(stableId);
                                    var mercatorGeometry = geometry.clone();
                                    transformPMTilesGeometry(
                                        mercatorGeometry,
                                        tileExtent,
                                        pixelExtent,
                                        "EPSG:3857"
                                    );
                                    polygons.push({
                                        key: key,
                                        feature: feature,
                                        geometry: geometryReader.read(
                                            geoJSONFormat.writeGeometryObject(mercatorGeometry)
                                        )
                                    });
                                } else {
                                    transformPMTilesGeometry(
                                        geometry,
                                        tileExtent,
                                        pixelExtent,
                                        targetProjection
                                    );
                                    otherFeatures.push(feature);
                                }
                            });
                            return { polygons: polygons, features: otherFeatures };
                        }).catch(function (error) {
                            tileErrors++;
                            console.error("lm3: could not load PMTiles vector tile " +
                                zoom + "/" + tileX + "/" + tileY, error);
                            return { polygons: [], features: [] };
                        }));
                    })(x, y);
                }
            }

            Promise.all(requests).then(function (featureGroups) {
                if (currentRequestId !== requestId || !layer.getVisible()) return;
                var features = [];
                var polygons = new Map();
                featureGroups.forEach(function (group) {
                    features = features.concat(group.features);
                    group.polygons.forEach(function (polygon) {
                        var existing = polygons.get(polygon.key);
                        if (!existing) {
                            polygons.set(polygon.key, {
                                feature: polygon.feature,
                                geometry: polygon.geometry,
                                failed: false
                            });
                        } else if (!existing.failed) {
                            try {
                                existing.geometry = existing.geometry.union(polygon.geometry);
                            } catch (error) {
                                existing.failed = true;
                                mergeErrors++;
                                console.error("lm3: could not merge PMTiles polygon " + polygon.key, error);
                            }
                        }
                    });
                });
                polygons.forEach(function (polygon, key) {
                    if (polygon.failed) return;
                    try {
                        var readOptions = {
                            dataProjection: "EPSG:3857",
                            featureProjection: targetProjection
                        };
                        var geometry = geoJSONFormat.readGeometry(
                            geometryWriter.write(polygon.geometry),
                            readOptions
                        );
                        var boundaryGeometry = geoJSONFormat.readGeometry(
                            pmtilesPolygonBoundaryToGeoJSON(polygon.geometry),
                            readOptions
                        );
                        var feature = polygon.feature.clone();
                        feature.setGeometry(geometry);
                        feature.setId(key);
                        boundaryGeometries.set(feature, boundaryGeometry);
                        features.push(feature);
                    } catch (error) {
                        mergeErrors++;
                        console.error("lm3: could not create merged PMTiles polygon " + key, error);
                    }
                });
                var source = layer.getSource();
                source.clear(true);
                source.addFeatures(features);
                if (tileErrors && !hasReportedTileError) {
                    hasReportedTileError = true;
                    showToast("Some PMTiles vector tiles could not be loaded; see the console for details");
                }
                if (mergeErrors && !hasReportedMergeError) {
                    hasReportedMergeError = true;
                    showToast("Some PMTiles parcels could not be merged; see the console for details");
                }
            });
        }

        map.on("moveend", loadVisibleTiles);
        map.on("change:view", loadVisibleTiles);
        layer.on("change:visible", loadVisibleTiles);
        layer.set("pmtilesDispose", function () {
            requestId++;
            map.un("moveend", loadVisibleTiles);
            map.un("change:view", loadVisibleTiles);
            layer.un("change:visible", loadVisibleTiles);
        });
        loadVisibleTiles();
    }

    var parquetModulePromise = null;
    var parquetCompressorsPromise = null;
    async function loadParquetModule() {
        if (!parquetModulePromise) {
            parquetModulePromise = import("https://cdn.jsdelivr.net/npm/hyparquet@1.33.2/+esm");
        }
        if (!parquetCompressorsPromise) {
            parquetCompressorsPromise = import("https://cdn.jsdelivr.net/npm/hyparquet-compressors@1.1.3/+esm");
        }
        try {
            var modules = await Promise.all([parquetModulePromise, parquetCompressorsPromise]);
            return { parquet: modules[0], compressors: modules[1].compressors };
        } catch (error) {
            parquetModulePromise = null;
            parquetCompressorsPromise = null;
            throw error;
        }
    }

    function asyncBufferFromLocalFile(file) {
        return {
            byteLength: file.size,
            slice: function (start, end) {
                return file.slice(start, end).arrayBuffer();
            }
        };
    }

    function readGeoMetadata(metadata) {
        var entries = metadata && (metadata.key_value_metadata || metadata.keyValueMetadata) || [];
        for (var i = 0; i < entries.length; i++) {
            if (entries[i].key !== "geo" || !entries[i].value) continue;
            try { return JSON.parse(entries[i].value); } catch (e) { return null; }
        }
        return null;
    }

    function projectionFromGeoMetadata(geoMetadata) {
        if (!geoMetadata || !geoMetadata.columns) return "EPSG:4326";
        var primary = geoMetadata.primary_column;
        var column = geoMetadata.columns[primary];
        if (!column || column.crs === null || typeof column.crs === "undefined") return "EPSG:4326";
        var crs = column.crs;
        var candidates = [];
        if (crs.id) {
            candidates.push(crs.id.authority, crs.id.code);
            if (crs.id.authority && crs.id.code) {
                var authority = String(crs.id.authority).toUpperCase();
                if (authority === "EPSG" && /^\d+$/.test(String(crs.id.code))) {
                    return "EPSG:" + crs.id.code;
                }
                if (authority === "OGC" && String(crs.id.code).toUpperCase() === "CRS84") {
                    return "EPSG:4326";
                }
            }
        }
        candidates.push(crs.name, crs.type);
        for (var i = 0; i < candidates.length; i++) {
            if (/CRS84/i.test(String(candidates[i] || ""))) return "EPSG:4326";
            var match = String(candidates[i] || "").match(/(?:EPSG\s*:\s*|EPSG::)(\d+)/i);
            if (match) return "EPSG:" + match[1];
        }
        return DATA_PROJ;
    }

    function getGeoParquetBBoxPaths(geometryMetadata) {
        var bbox = geometryMetadata && geometryMetadata.covering &&
            geometryMetadata.covering.bbox;
        if (!bbox) return null;

        var paths = {};
        ["xmin", "ymin", "xmax", "ymax"].forEach(function (key) {
            if (Array.isArray(bbox[key]) && bbox[key].length) paths[key] = bbox[key];
        });
        if (Object.keys(paths).length !== 4) return null;

        var columns = paths.xmin[0];
        if (["ymin", "xmax", "ymax"].some(function (key) {
            return paths[key][0] !== columns;
        })) return null;

        paths.column = columns;
        return paths;
    }

    function getParquetNestedValue(value, path) {
        for (var i = 0; i < path.length; i++) {
            if (value === null || typeof value === "undefined") return undefined;
            value = value[path[i]];
        }
        return value;
    }

    function getParquetColumnStats(rowGroup, path) {
        var pathName = path.join(".");
        var column = (rowGroup.columns || []).find(function (entry) {
            var columnPath = entry.meta_data && entry.meta_data.path_in_schema;
            return Array.isArray(columnPath) && columnPath.join(".") === pathName;
        });
        var stats = column && column.meta_data && column.meta_data.statistics;
        if (!stats) return null;

        var min = Number(stats.min_value !== undefined ? stats.min_value : stats.min);
        var max = Number(stats.max_value !== undefined ? stats.max_value : stats.max);
        return Number.isFinite(min) && Number.isFinite(max)
            ? { min: min, max: max }
            : null;
    }

    function parquetRowGroupIntersects(rowGroup, paths, extent) {
        var minX = getParquetColumnStats(rowGroup, paths.xmin);
        var minY = getParquetColumnStats(rowGroup, paths.ymin);
        var maxX = getParquetColumnStats(rowGroup, paths.xmax);
        var maxY = getParquetColumnStats(rowGroup, paths.ymax);
        if (!minX || !minY || !maxX || !maxY) return true;

        return maxX.max >= extent[0] && minX.min <= extent[2] &&
            maxY.max >= extent[1] && minY.min <= extent[3];
    }

    function parquetBoundsIntersect(bounds, extent) {
        return bounds[0] <= extent[2] && bounds[2] >= extent[0] &&
            bounds[1] <= extent[3] && bounds[3] >= extent[1];
    }

    function mergeParquetRowRanges(rowIndices, maxGap) {
        if (!rowIndices.length) return [];
        var ranges = [];
        var start = rowIndices[0];
        var previous = start;
        for (var i = 1; i < rowIndices.length; i++) {
            var current = rowIndices[i];
            if (current - previous > maxGap + 1) {
                ranges.push([start, previous + 1]);
                start = current;
            }
            previous = current;
        }
        ranges.push([start, previous + 1]);
        return ranges;
    }

    var MAX_EAGER_PARQUET_ROWS = 100000;
    var MAX_PARQUET_VIEWPORT_FEATURES = 25000;
    var MAX_CACHED_PARQUET_FEATURES = 2500;

    async function readParquetViewportFeatures(
        libs, file, metadata, columnNames, geometryColumn, bboxPaths,
        bboxProjection, layer, mapExtent, bboxCache, featureCache,
        featureAttributesLoaded, featureAttributesLoading
    ) {
        var targetProjection = map.getView().getProjection();
        var mapProjection = targetProjection.getCode();
        var layerProjection = layer.get("dataProjection") || bboxProjection;
        var featureCacheKeyPrefix = mapProjection + "|" + layerProjection + "|";
        var dataExtent = ol.proj.transformExtent(mapExtent, mapProjection, bboxProjection);
        var geometryMetadata = layer.get("parquetGeometryMetadata");
        var totalBounds = geometryMetadata && geometryMetadata.bbox;
        if (Array.isArray(totalBounds) && totalBounds.length === 4 &&
            !parquetBoundsIntersect(totalBounds, dataExtent)) {
            return { features: [], tooMany: false };
        }

        var candidateRows = [];
        var rowStart = 0;
        for (var i = 0; i < metadata.row_groups.length; i++) {
            var rowGroup = metadata.row_groups[i];
            var rowEnd = rowStart + Number(rowGroup.num_rows);
            if (parquetRowGroupIntersects(rowGroup, bboxPaths, dataExtent)) {
                var bboxValues = bboxCache.get(i);
                if (bboxValues) {
                    bboxCache.delete(i);
                    bboxCache.set(i, bboxValues);
                } else {
                    var bboxRows = await libs.parquet.parquetReadObjects({
                        file: file,
                        metadata: metadata,
                        compressors: libs.compressors,
                        columns: [bboxPaths.column],
                        rowStart: rowStart,
                        rowEnd: rowEnd
                    });
                    bboxValues = new Float64Array(bboxRows.length * 4);
                    for (var bboxIndex = 0; bboxIndex < bboxRows.length; bboxIndex++) {
                        var bboxRow = bboxRows[bboxIndex];
                        var bboxOffset = bboxIndex * 4;
                        bboxValues[bboxOffset] = Number(
                            getParquetNestedValue(bboxRow, bboxPaths.xmin)
                        );
                        bboxValues[bboxOffset + 1] = Number(
                            getParquetNestedValue(bboxRow, bboxPaths.ymin)
                        );
                        bboxValues[bboxOffset + 2] = Number(
                            getParquetNestedValue(bboxRow, bboxPaths.xmax)
                        );
                        bboxValues[bboxOffset + 3] = Number(
                            getParquetNestedValue(bboxRow, bboxPaths.ymax)
                        );
                    }
                    while (bboxCache.size >= 8) {
                        bboxCache.delete(bboxCache.keys().next().value);
                    }
                    bboxCache.set(i, bboxValues);
                }

                for (var j = 0; j < bboxValues.length / 4; j++) {
                    var offset = j * 4;
                    var rowBounds = [
                        bboxValues[offset],
                        bboxValues[offset + 1],
                        bboxValues[offset + 2],
                        bboxValues[offset + 3]
                    ];
                    if (rowBounds.every(Number.isFinite) &&
                        parquetBoundsIntersect(rowBounds, dataExtent)) {
                        candidateRows.push(rowStart + j);
                        if (candidateRows.length > MAX_PARQUET_VIEWPORT_FEATURES) {
                            return { features: [], tooMany: true };
                        }
                    }
                }
            }
            rowStart = rowEnd;
        }

        if (!candidateRows.length) return { features: [], tooMany: false };

        var featuresByRow = new Map();
        var rowsToRead = [];
        candidateRows.forEach(function (rowIndex) {
            var cacheKey = featureCacheKeyPrefix + rowIndex;
            var cachedFeature = featureCache.get(cacheKey);
            if (cachedFeature) {
                featureCache.delete(cacheKey);
                featureCache.set(cacheKey, cachedFeature);
                featuresByRow.set(rowIndex, cachedFeature);
            } else {
                rowsToRead.push(rowIndex);
            }
        });

        if (rowsToRead.length) {
            var candidateSet = new Set(rowsToRead);
            var rowRanges = mergeParquetRowRanges(rowsToRead, 512);
            await ensureProjection(layerProjection);
            var format = new ol.format.GeoJSON();
            for (var rangeIndex = 0; rangeIndex < rowRanges.length; rangeIndex++) {
                var range = rowRanges[rangeIndex];
                var geometryRows = await libs.parquet.parquetReadObjects({
                    file: file,
                    metadata: metadata,
                    compressors: libs.compressors,
                    columns: [geometryColumn],
                    rowStart: range[0],
                    rowEnd: range[1]
                });
                for (var rowIndex = 0; rowIndex < geometryRows.length; rowIndex++) {
                    var absoluteRow = range[0] + rowIndex;
                    if (!candidateSet.has(absoluteRow)) continue;
                    var geometryValue = geometryRows[rowIndex][geometryColumn];
                    var geometryObject = geometryValue && geometryValue.type === "Feature"
                        ? geometryValue.geometry
                        : geometryValue;
                    if (!isGeoJSONGeometry(geometryObject)) continue;

                    var feature = new ol.Feature({
                        geometry: format.readGeometry(geometryObject, {
                            dataProjection: layerProjection,
                            featureProjection: targetProjection
                        })
                    });
                    feature.setId(absoluteRow);
                    featuresByRow.set(absoluteRow, feature);
                    var featureCacheKey = featureCacheKeyPrefix + absoluteRow;
                    featureCache.delete(featureCacheKey);
                    featureCache.set(featureCacheKey, feature);
                    while (featureCache.size > MAX_CACHED_PARQUET_FEATURES) {
                        featureCache.delete(featureCache.keys().next().value);
                    }
                }
            }
        }

        var propertyColumns = columnNames.filter(function (name) {
            return name !== geometryColumn;
        });
        var propertyRows = [];
        candidateRows.forEach(function (rowIndex) {
            var feature = featuresByRow.get(rowIndex);
            if (propertyColumns.length && feature && !featureAttributesLoaded.has(feature) &&
                !featureAttributesLoading.has(feature)) {
                propertyRows.push(rowIndex);
            }
        });
        var loadProperties = propertyRows.length && propertyColumns.length
            ? async function () {
                var rowsToLoad = [];
                propertyRows.forEach(function (rowIndex) {
                    var feature = featuresByRow.get(rowIndex);
                    if (feature && !featureAttributesLoaded.has(feature) &&
                        !featureAttributesLoading.has(feature)) {
                        featureAttributesLoading.add(feature);
                        rowsToLoad.push(rowIndex);
                    }
                });
                if (!rowsToLoad.length) return;

                var rowRanges = mergeParquetRowRanges(rowsToLoad, 512);
                var rowSet = new Set(rowsToLoad);
                try {
                    for (var propertyRangeIndex = 0;
                        propertyRangeIndex < rowRanges.length;
                        propertyRangeIndex++) {
                        var propertyRange = rowRanges[propertyRangeIndex];
                        var propertyRowsData = await libs.parquet.parquetReadObjects({
                            file: file,
                            metadata: metadata,
                            compressors: libs.compressors,
                            columns: propertyColumns,
                            rowStart: propertyRange[0],
                            rowEnd: propertyRange[1]
                        });
                        for (var propertyRowIndex = 0;
                            propertyRowIndex < propertyRowsData.length;
                            propertyRowIndex++) {
                            var absolutePropertyRow = propertyRange[0] + propertyRowIndex;
                            if (!rowSet.has(absolutePropertyRow)) continue;
                            var feature = featuresByRow.get(absolutePropertyRow);
                            if (!feature) continue;
                            feature.setProperties(propertyRowsData[propertyRowIndex]);
                            featureAttributesLoaded.add(feature);
                        }
                    }
                } finally {
                    rowsToLoad.forEach(function (rowIndex) {
                        var feature = featuresByRow.get(rowIndex);
                        if (feature) featureAttributesLoading.delete(feature);
                    });
                }
            }
            : null;

        return {
            features: candidateRows.map(function (rowIndex) {
                return featuresByRow.get(rowIndex);
            }).filter(Boolean),
            loadProperties: loadProperties,
            tooMany: false
        };
    }

    function createParquetViewportLayer(
        libs, file, metadata, geometryColumn, geometryMetadata, bboxPaths,
        sourceProjection, layerName, isLocal, fileUrl, deferRefresh
    ) {
        var source = new ol.source.Vector();
        var layer = new ol.layer.Vector({ source: source, visible: isLocal });
        var columnNames = libs.parquet.parquetSchema(metadata).children.map(function (column) {
            return column.element.name;
        });
        var rowCount = Number(metadata.num_rows);
        var processing = false;
        var queued = false;
        var disposed = false;
        var requestVersion = 0;
        var scheduleTimer = null;
        var initialTimer = null;
        var wasLimited = false;
        var bboxCache = new Map();
        var featureCache = new Map();
        var featureAttributesLoaded = new WeakSet();
        var featureAttributesLoading = new WeakSet();

        layer.set("dataProjection", sourceProjection);
        layer.set("parquetViewport", true);
        layer.set("parquetRowCount", rowCount);
        layer.set("parquetGeometryMetadata", geometryMetadata);
        if (Array.isArray(geometryMetadata.bbox) && geometryMetadata.bbox.length === 4) {
            layer.set("parquetBounds", geometryMetadata.bbox);
            layer.set("parquetBoundsProjection", sourceProjection);
        }
        registerLoadedLayer(layer, layerName, isLocal, fileUrl, deferRefresh);

        async function processQueue() {
            if (processing || disposed) return;
            processing = true;
            while (queued && !disposed) {
                queued = false;
                var version = requestVersion;
                var extent = map.getView().calculateExtent(map.getSize());
                try {
                    var result = await readParquetViewportFeatures(
                        libs, file, metadata, columnNames, geometryColumn, bboxPaths,
                        sourceProjection, layer, extent, bboxCache, featureCache,
                        featureAttributesLoaded, featureAttributesLoading
                    );
                    if (version !== requestVersion || disposed) continue;

                    source.clear(true);
                    if (result.tooMany) {
                        layer.set("parquetLoadedCount", 0);
                        layer.set("parquetViewportLimited", true);
                        if (!wasLimited) {
                            showToast("This view contains more than " +
                                MAX_PARQUET_VIEWPORT_FEATURES.toLocaleString() +
                                " Parquet features. Zoom in to load a smaller area.");
                        }
                        wasLimited = true;
                        continue;
                    }

                    if (result.features.length) source.addFeatures(result.features);
                    if (result.loadProperties) {
                        setTimeout(function () {
                            result.loadProperties().catch(function (error) {
                                if (!disposed) {
                                    console.error("Could not load Parquet feature attributes.", error);
                                    showToast("Could not load Parquet attributes: " + error.message);
                                }
                            });
                        }, 0);
                    }
                    layer.set("parquetLoadedCount", result.features.length);
                    layer.set("parquetViewportLimited", false);
                    layer.set("parquetLoadError", null);
                    wasLimited = false;
                } catch (error) {
                    if (version === requestVersion && !disposed) {
                        source.clear(true);
                        layer.set("parquetLoadedCount", 0);
                        layer.set("parquetLoadError", error.message);
                        console.error("Could not load Parquet features for the visible map area.", error);
                        showToast("Could not load Parquet features: " + error.message);
                    }
                }
            }
            processing = false;
        }

        function scheduleLoad() {
            if (disposed) return;
            if (!layer.getVisible()) {
                requestVersion++;
                queued = false;
                source.clear(true);
                layer.set("parquetLoadedCount", 0);
                return;
            }
            requestVersion++;
            queued = true;
            if (scheduleTimer) clearTimeout(scheduleTimer);
            scheduleTimer = setTimeout(processQueue, 120);
        }

        function onVisibilityChange() {
            if (layer.getVisible()) scheduleLoad();
            else {
                requestVersion++;
                queued = false;
                source.clear(true);
                layer.set("parquetLoadedCount", 0);
            }
        }

        function onMapViewChange() {
            featureCache.clear();
            scheduleLoad();
        }

        function onLayerProjectionChange() {
            featureCache.clear();
            scheduleLoad();
        }

        map.on("moveend", scheduleLoad);
        map.on("change:view", onMapViewChange);
        layer.on("change:visible", onVisibilityChange);
        layer.on("change:dataProjection", onLayerProjectionChange);
        layer.set("parquetRefresh", scheduleLoad);
        layer.set("parquetDispose", function () {
            disposed = true;
            requestVersion++;
            queued = false;
            if (scheduleTimer) clearTimeout(scheduleTimer);
            if (initialTimer) clearTimeout(initialTimer);
            map.un("moveend", scheduleLoad);
            map.un("change:view", onMapViewChange);
            layer.un("change:visible", onVisibilityChange);
            layer.un("change:dataProjection", onLayerProjectionChange);
            bboxCache.clear();
            featureCache.clear();
            source.clear(true);
        });

        if (!deferRefresh) {
            initialTimer = setTimeout(scheduleLoad, 250);
        }
        return layer;
    }

    function isGeoJSONGeometry(value) {
        if (!value || typeof value !== "object") return false;
        if (value.type === "Feature") return !!value.geometry;
        return ["Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon", "GeometryCollection"]
            .indexOf(value.type) !== -1;
    }

    async function loadParquet(source, layerName, isLocal, fileUrl, deferRefresh) {
        var libs = await loadParquetModule();
        var parquetFile;
        if (typeof source === "string") {
            parquetFile = await libs.parquet.asyncBufferFromUrl({ url: source });
        } else {
            parquetFile = asyncBufferFromLocalFile(source);
        }
        var metadata = await libs.parquet.parquetMetadataAsync(parquetFile);
        var geoMetadata = readGeoMetadata(metadata);
        var sourceProjection = projectionFromGeoMetadata(geoMetadata);
        var rowCount = Number(metadata.num_rows);
        var geometryColumn = geoMetadata && geoMetadata.primary_column;
        var geometryMetadata = geoMetadata && geoMetadata.columns &&
            geoMetadata.columns[geometryColumn];
        var bboxPaths = getGeoParquetBBoxPaths(geometryMetadata);

        if (geometryColumn && rowCount > MAX_EAGER_PARQUET_ROWS) {
            if (!bboxPaths) {
                throw new Error(
                    "This large GeoParquet has no bbox covering metadata, so its visible features " +
                    "cannot be loaded safely. Add GeoParquet bbox covering metadata or use a smaller file."
                );
            }
            await ensureProjection(sourceProjection);
            return createParquetViewportLayer(
                libs, parquetFile, metadata, geometryColumn, geometryMetadata, bboxPaths,
                sourceProjection, layerName, isLocal, fileUrl, deferRefresh
            );
        }
        if (!geometryColumn && rowCount > MAX_EAGER_PARQUET_ROWS) {
            throw new Error(
                "This Parquet table has " + rowCount.toLocaleString() +
                " rows and no spatial geometry. Split it into smaller files before importing."
            );
        }

        var rows = await libs.parquet.parquetReadObjects({
            file: parquetFile,
            compressors: libs.compressors
        });
        if (!geometryColumn && rows.length) {
            geometryColumn = Object.keys(rows[0]).find(function (key) {
                return isGeoJSONGeometry(rows[0][key]);
            });
        }
        var features = [];
        if (geometryColumn) {
            await ensureProjection(sourceProjection);
            var format = new ol.format.GeoJSON();
            rows.forEach(function (row) {
                var geometryValue = row[geometryColumn];
                var geometryObject = geometryValue && geometryValue.type === "Feature"
                    ? geometryValue.geometry
                    : geometryValue;
                if (!isGeoJSONGeometry(geometryObject)) return;
                var feature = new ol.Feature({
                    geometry: format.readGeometry(geometryObject, {
                        dataProjection: sourceProjection,
                        featureProjection: MAP_PROJ
                    })
                });
                var properties = {};
                Object.keys(row).forEach(function (key) {
                    if (key !== geometryColumn) properties[key] = row[key];
                });
                feature.setProperties(properties);
                features.push(feature);
            });
        }

        if (features.length) {
            return makeVectorLayer(features, layerName, isLocal, sourceProjection, fileUrl, deferRefresh);
        }

        var tableLayer = new ol.layer.Vector({
            source: new ol.source.Vector(),
            visible: false
        });
        tableLayer.set("tableRows", rows);
        tableLayer.set("tableColumns", Object.keys(rows[0] || {}));
        return registerLoadedLayer(tableLayer, layerName, isLocal, fileUrl, deferRefresh);
    }

    var archiveModulePromise = null;
    var archiveWorkerUrl = null;
    var archiveWasmUrl = null;
    async function loadArchiveModule() {
        if (!archiveModulePromise) {
            archiveModulePromise = (async function () {
                var baseUrl = "https://cdn.jsdelivr.net/npm/libarchive.js@2.0.2/dist/";
                var module = await import(baseUrl + "libarchive.js");
                var responses = await Promise.all([
                    fetch(baseUrl + "worker-bundle.js"),
                    fetch(baseUrl + "libarchive.wasm")
                ]);
                if (!responses[0].ok) throw new Error("Could not load archive worker: HTTP " + responses[0].status);
                if (!responses[1].ok) throw new Error("Could not load archive WASM: HTTP " + responses[1].status);

                var workerSource = await responses[0].text();
                var wasmUrlExpression = 'new URL("libarchive.wasm",import.meta.url).href';
                if (workerSource.indexOf(wasmUrlExpression) === -1) {
                    throw new Error("Could not locate the archive worker WASM URL.");
                }

                archiveWasmUrl = URL.createObjectURL(new Blob(
                    [await responses[1].arrayBuffer()],
                    { type: "application/wasm" }
                ));
                workerSource = workerSource.replace(wasmUrlExpression, JSON.stringify(archiveWasmUrl));
                archiveWorkerUrl = URL.createObjectURL(new Blob(
                    [workerSource],
                    { type: "text/javascript" }
                ));
                module.Archive.init({ workerUrl: archiveWorkerUrl });
                return module.Archive;
            })();
        }
        try {
            return await archiveModulePromise;
        } catch (error) {
            archiveModulePromise = null;
            if (archiveWorkerUrl) URL.revokeObjectURL(archiveWorkerUrl);
            if (archiveWasmUrl) URL.revokeObjectURL(archiveWasmUrl);
            archiveWorkerUrl = null;
            archiveWasmUrl = null;
            throw error;
        }
    }

    function parseGeoJSONLines(text, format, sourceProjection) {
        var features = [];
        var lines = text.split(/\r?\n/);
        lines.forEach(function (line, index) {
            if (!line.trim()) return;
            var record;
            try {
                record = JSON.parse(line);
            } catch (error) {
                throw new Error("Invalid GeoJSONL at line " + (index + 1) + ": " + error.message);
            }
            var records = record && record.type === "FeatureCollection" ? record.features : [record];
            records.forEach(function (item) {
                if (item && item.type === "Feature") {
                    features.push(format.readFeature(item, {
                        dataProjection: sourceProjection,
                        featureProjection: MAP_PROJ
                    }));
                } else if (isGeoJSONGeometry(item)) {
                    features.push(new ol.Feature({
                        geometry: format.readGeometry(item, {
                            dataProjection: sourceProjection,
                            featureProjection: MAP_PROJ
                        })
                    }));
                }
            });
        });
        return features;
    }

    async function loadGeoJSONL7z(source, layerName, isLocal, fileUrl, deferRefresh) {
        var file = source;
        if (typeof source === "string") {
            var response = await fetch(source);
            if (!response.ok) throw new Error("HTTP " + response.status);
            file = new File([await response.blob()], fileUrl.split("/").pop());
        }
        var Archive = await loadArchiveModule();
        var archive = await Archive.open(file);
        try {
            var entries = await archive.getFilesArray();
            var targetFiles = entries.filter(function (entry) {
                return entry.file && /\.geojsonl$/i.test(entry.file.name);
            });
            if (!targetFiles.length) throw new Error("The 7z archive contains no .geojsonl files.");
            var count = 0;
            var format = new ol.format.GeoJSON();
            for (var i = 0; i < targetFiles.length; i++) {
                var extracted = await targetFiles[i].file.extract();
                var features = parseGeoJSONLines(await extracted.text(), format, DATA_PROJ);
                var entryName = extracted.name.replace(/\.geojsonl$/i, "");
                var finalName = targetFiles.length === 1 ? layerName : layerName + " - " + entryName;
                if (vectorLayers.some(function (layer) { return lName(layer) === finalName; })) continue;
                makeVectorLayer(features, finalName, isLocal, DATA_PROJ, fileUrl, true);
                count++;
            }
            if (!deferRefresh && count) {
                rebuildMap();
                render();
            }
            return count;
        } finally {
            await archive.close();
        }
    }

    async function loadSupportedLayer(source, layerName, isLocal, fileName, deferRefresh) {
        fileName = fileName || (typeof source === "string" ? source.split(/[?#]/)[0].split("/").pop() : source.name);
        var extension = String(fileName || "").toLowerCase();
        var fileUrl = typeof source === "string" ? source : "";
        if (extension.endsWith(".geojson")) {
            if (!isLocal) return await loadGeoJSON(source, layerName) ? 1 : 0;
            var geojson = JSON.parse(await source.text());
            var geojsonFeatures = new ol.format.GeoJSON({
                dataProjection: DATA_PROJ,
                featureProjection: MAP_PROJ
            }).readFeatures(geojson);
            makeVectorLayer(geojsonFeatures, layerName, true, DATA_PROJ, "", deferRefresh);
            return 1;
        }
        if (extension.endsWith(".pmtiles")) {
            if (vectorLayers.some(function (layer) { return lName(layer) === layerName; })) return 0;
            await loadPMTiles(source, layerName, isLocal, fileUrl, deferRefresh);
            return 1;
        }
        if (extension.endsWith(".parquet")) {
            if (vectorLayers.some(function (layer) { return lName(layer) === layerName; })) return 0;
            await loadParquet(source, layerName, isLocal, fileUrl, deferRefresh);
            return 1;
        }
        if (extension.endsWith(".geojsonl.7z")) {
            return await loadGeoJSONL7z(source, layerName, isLocal, fileUrl, deferRefresh);
        }
        throw new Error("Unsupported layer file: " + fileName);
    }

    async function getLocalLayerFiles() {
        try {
            var response = await fetch("layers/");
            if (!response.ok) throw new Error();
            var html = await response.text();
            var doc = new DOMParser().parseFromString(html, "text/html");
            var files = [];
            Array.from(doc.querySelectorAll("a")).forEach(function (anchor) {
                var href = anchor.getAttribute("href");
                if (!href) return;
                var url = new URL(href, new URL("layers/", window.location.href));
                var name = decodeURIComponent(url.pathname.split("/").pop());
                if (isSupportedLayerFile(name)) files.push({ name: name, url: url.href });
            });
            return files;
        } catch (e) { return []; }
    }
    async function getGitHubLayerFiles() {
        try {
            var url = "https://api.github.com/repos/" + GITHUB_OWNER + "/" +
                GITHUB_REPO + "/contents/" + GITHUB_LAYER_FOLDER + "?ref=" + GITHUB_BRANCH;
            var response = await fetch(url);
            if (!response.ok) throw new Error();
            var files = await response.json();
            return files
                .filter(function (f) { return f.type === "file" && isSupportedLayerFile(f.name); })
                .map(function (f) { return { name: f.name, url: f.download_url }; });
        } catch (e) { return []; }
    }

    async function initLayers() {
        var host = window.location.hostname;
        var serverFiles = host.endsWith("github.io")
            ? await getGitHubLayerFiles()
            : await getLocalLayerFiles();
        if (host.endsWith("github.io") &&
            !serverFiles.some(function (file) {
                return file.name === "AP_Cadastrals.pmtiles";
            })) {
            serverFiles.push({
                name: "APSAC_AP_Cadastrals.pmtiles",
                url: "https://pub-f9d4d8c3e04d4318832ab39d095575b6.r2.dev/APSAC_AP_Cadastrals.pmtiles"
            });
        }
        for (var file of serverFiles) {
            try {
                await loadSupportedLayer(
                    file.url,
                    layerNameFromFile(file.name),
                    false,
                    file.name,
                    false
                );
            } catch (error) {
                console.error("lm3: could not load server layer " + file.name, error);
                showToast("❌ Could not load " + file.name + ": " + error.message);
            }
        }

        var savedHandle = await getStoredDirectoryHandle();
        if (savedHandle) {
            fnameEl.textContent = "📁 " + savedHandle.name;
            fbarEl.classList.add("show");
            clearFolderBtn.disabled = false;
            if ((await savedHandle.queryPermission({ mode: 'read' })) === 'granted') {
                await loadLayersFromDirectoryHandle(savedHandle);
            } else {
                showToast("👉 Click '🔄 Reload' to re-enable folder");
            }
        }

        applySavedState();
        render();

        var firstSpatialLayer = vectorLayers.find(function (layer) {
            if (Array.isArray(layer.get("tableRows"))) return false;
            if (layer.get("pmtilesBounds")) return true;
            var source = layer.getSource();
            return source && typeof source.getExtent === "function" && source.getExtent()[0] !== Infinity;
        });
        if (firstSpatialLayer) {
            zoomTo(firstSpatialLayer);
        }
    }

    // ========================================================
    // PUBLIC API
    // ========================================================
    window.createLayerSwitcher = function () {};
    window.createBaseLayerControls = function () { render(); };
    window.addOverlayToSwitcher = function () { render(); autoSave(); };
    window.zoomToLayer = zoomTo;
    window.moveLayerUp = function (l) {
        var i = vectorLayers.indexOf(l);
        if (i > 0) swap(i, i - 1);
    };
    window.moveLayerDown = function (l) {
        var i = vectorLayers.indexOf(l);
        if (i < vectorLayers.length - 1) swap(i, i + 1);
    };
    window.rebuildMapOrder = rebuildMap;
    window.rebuildLayerManager = render;
    window.loadGeoJSON = loadGeoJSON;
    window.loadGISImportLayer = async function (file) {
        if (!(file instanceof File)) throw new Error("The importer needs a local file.");
        var fileName = file.name;
        var extension = fileName.toLowerCase();
        if (!extension.endsWith(".pmtiles") && !extension.endsWith(".parquet")) {
            throw new Error("Only PMTiles and Parquet files can use this importer.");
        }
        var layerName = layerNameFromFile(fileName);
        var existingLayers = new Set(vectorLayers);
        await loadSupportedLayer(file, layerName, true, "", false);
        var layer = vectorLayers.find(function (item) { return !existingLayers.has(item); });
        if (!layer) return null;
        layer.set("file", fileName);
        layer.set("imported", true);
        layer.set("importType", extension.endsWith(".pmtiles") ? "PMTiles" : "Parquet");
        return layer;
    };
    window.lm3Refresh = render;
    window.lm3AutoSave = autoSave;
    window.lm3ResetState = function () {
        if (!confirm("Reset all auto-saved settings?")) return;
        try { localStorage.removeItem(STATE_KEY); } catch (e) {}
        showToast("↺ Settings reset. Refresh to see defaults.");
    };

    // ========================================================
    // HANDSHAKE — MAP TOOL MANAGER v3.5 Compatibility
    // ========================================================
    (function registerWithToolManager() {
        var toolConfig = {
            id: 'layers',
            name: 'Layer Switcher',
            icon: '🗂️',
            selector: '#lm3-btn',
            defaults: { top: 78, right: 12 },
            visible: true
        };

        if (window.MapToolManager && typeof window.MapToolManager.register === 'function') {
            window.MapToolManager.register(toolConfig);
            return;
        }

        window.MapToolRegistry = window.MapToolRegistry || [];
        var alreadyQueued = window.MapToolRegistry.some(function (c) {
            return c && c.id === 'layers';
        });
        if (!alreadyQueued) {
            window.MapToolRegistry.push(toolConfig);
        }

        var retries = 0;
        var retryTmr = setInterval(function () {
            if (window.MapToolManager && typeof window.MapToolManager.register === 'function') {
                window.MapToolManager.register(toolConfig);
                clearInterval(retryTmr);
            }
            if (++retries > 20) clearInterval(retryTmr);
        }, 500);
    })();

    // ========================================================
    // START
    // ========================================================
    render();
    initLayers();

    console.log("🗂️ Layer Manager v3.8 — Polished + Handshake Enabled");

})();
