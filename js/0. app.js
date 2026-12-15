const GITHUB_OWNER = "gsaikiran11",
  GITHUB_REPO = "GIS",
  GITHUB_BRANCH = "main",
  GITHUB_LAYER_FOLDER = "layers",
  PMTILES_CADASTRAL_URL =
    "https://pub-f9d4d8c3e04d4318832ab39d095575b6.r2.dev/APSAC_AP_Cadastrals.pmtiles",
  PMTILES_CADASTRAL_MIN_ZOOM = 11,
  PMTILES_CADASTRAL_MAX_ZOOM = 13;
let DATA_PROJECTION =
    localStorage.getItem("lm3-data-projection") || "EPSG:32643",
  MAP_PROJECTION = localStorage.getItem("lm3-map-projection") || "EPSG:32643";
if (window.proj4 && ol.proj.proj4) {
  for (var utmZone = 42; utmZone <= 45; utmZone++) {
    var utmCode = "EPSG:326" + utmZone;
    window.proj4.defs(utmCode) ||
      window.proj4.defs(
        utmCode,
        "+proj=utm +zone=" + utmZone + " +datum=WGS84 +units=m +no_defs",
      );
  }
  for (var projIndex = 0; projIndex < localStorage.length; projIndex++) {
    var projKey = localStorage.key(projIndex);
    if (projKey && 0 === projKey.indexOf("lm3-proj-def-EPSG:")) {
      var storedCode = projKey.substring(13),
        storedDefinition = localStorage.getItem(projKey);
      storedDefinition &&
        !window.proj4.defs(storedCode) &&
        window.proj4.defs(storedCode, storedDefinition);
    }
  }
  ol.proj.proj4.register(window.proj4);
}
const osmLayer = new ol.layer.Tile({
    title: "OpenStreetMap",
    type: "base",
    visible: !0,
    zIndex: -1e3,
    source: new ol.source.XYZ({
      url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      attributions: "&copy; OpenStreetMap contributors",
    }),
  }),
  googleHybridLayer = new ol.layer.Tile({
    title: "Google Hybrid",
    type: "base",
    visible: !1,
    zIndex: -1e3,
    source: new ol.source.XYZ({
      url: "https://mt1.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}",
      attributions: "© Google",
    }),
  }),
  map = new ol.Map({
    target: "map",
    layers: [osmLayer, googleHybridLayer],
    view: new ol.View({
      projection: MAP_PROJECTION,
      center: ol.proj.transform([78, 15.8], "EPSG:4326", MAP_PROJECTION),
      zoom: 7,
    }),
    controls: ol.control.defaults.defaults({ attribution: false }).extend([
      new ol.control.Attribution({
        collapsible: true,
        collapsed: true,
        label: "?",
        collapseLabel: "×",
        tipLabel: "Help and map credits",
      }),
      new ol.control.ScaleLine(),
      new ol.control.FullScreen(),
      new ol.control.Control({
        element: (() => {
          const e = document.createElement("div");
          e.className = "ol-unselectable ol-control ol-refresh-control";
          const b = document.createElement("button");
          b.type = "button";
          b.className = "ol-refresh-button";
          b.title = "Refresh page";
          b.setAttribute("aria-label", "Refresh page");
          b.textContent = String.fromCharCode(8635);
          b.addEventListener("click", () => window.location.reload());
          e.appendChild(b);
          return e;
        })(),
      }),
    ]),
  });
(function installMapHelpAndCredits() {
  const attributionElement = document.querySelector(".ol-attribution");
  const attributionButton = attributionElement?.querySelector("button");
  const creditsList = attributionElement?.querySelector("ul");
  if (!attributionElement || !attributionButton || !creditsList) {
    console.error("[Map Help] Could not initialize the help and credits control.");
    return;
  }

  const helpPanel = document.createElement("section");
  helpPanel.id = "map-help-credits";
  helpPanel.className = "ol-attribution-help";
  helpPanel.setAttribute("role", "region");
  helpPanel.setAttribute("aria-labelledby", "map-help-credits-title");
  helpPanel.innerHTML = `
    <h2 id="map-help-credits-title">Map Help &amp; Tool Guides</h2>
    <p class="ol-attribution-help-hint">Select a tool name to expand its purpose and usage guide.</p>
    <div id="map-help-tool-list" class="ol-attribution-help-tools"></div>
    <h3 class="ol-attribution-help-credits-title">Map Credits</h3>
  `;
  helpPanel.appendChild(creditsList);
  document.body.appendChild(helpPanel);
  attributionButton.setAttribute("aria-label", "Toggle map help and credits");
  attributionButton.setAttribute("aria-controls", helpPanel.id);

  function positionHelpPanel() {
    if (!helpPanel.classList.contains("is-open")) return;
    const buttonRect = attributionButton.getBoundingClientRect();
    const compactViewport = window.innerWidth <= 600 && window.innerHeight <= 520;
    helpPanel.style.top = "auto";
    helpPanel.style.bottom = "auto";
    helpPanel.style.left = "8px";
    const panelWidth = helpPanel.getBoundingClientRect().width;
    const maxLeft = Math.max(8, window.innerWidth - panelWidth - 8);
    const left = Math.max(8, Math.min(buttonRect.left, maxLeft));
    helpPanel.style.left = `${left}px`;
    if (compactViewport) {
      helpPanel.style.top = `${buttonRect.bottom + 8}px`;
    } else {
      helpPanel.style.bottom = `${Math.max(8, window.innerHeight - buttonRect.top + 8)}px`;
    }
  }

  attributionButton.addEventListener("click", () => {
    window.requestAnimationFrame(() => {
      const expanded = attributionButton.getAttribute("aria-expanded") === "true";
      helpPanel.classList.toggle("is-open", expanded);
      positionHelpPanel();
    });
  });
  window.addEventListener("resize", positionHelpPanel);

  const toolGuides = {
    zoom: {
      purpose: "Navigate the map and change its scale.",
      steps: ["Use + or − to zoom.", "Drag to pan; on touchscreens, pinch to zoom."],
    },
    "tool-manager": {
      purpose: "Show or hide map tools, adjust their positions, and choose a panel theme.",
      steps: ["Open the gear button.", "Use the checkboxes to show or hide tools.", "Choose a panel theme, or open Positions to reposition controls and reset their layout."],
    },
    measure: {
      purpose: "Measure distances and areas directly on the map.",
      steps: ["Open Measure and press Measure.", "Click points on the map; segment lengths update as you draw, and 3 or more points also show area and perimeter.", "Press Finish when done. Choose length or area units as needed; use Undo or Clear to adjust the drawing."],
    },
    geolocate: {
      purpose: "Center the map on your device's current location.",
      steps: ["Press My Location.", "Allow location access when the browser asks.", "If prompted, enable device location services and try again."],
    },
    "style-btn": {
      purpose: "Change how a map layer's features are drawn.",
      steps: ["Open Style Editor and select a layer.", "Adjust the available fill, line, marker, or label settings.", "Apply the style and review it on the map."],
    },
    search: {
      purpose: "Find parcels and features by their attributes.",
      steps: ["Choose a searchable layer.", "Enter a parcel number, survey number, owner name, or another attribute value.", "Run the search and select a result to locate it on the map."],
    },
    msd: {
      purpose: "Create subdivisions from a selected polygon or parcel.",
      steps: ["Open Polygon Division and select the target polygon or parcel.", "Choose the division method and enter its requested measurements or counts.", "Review the proposed split before applying it."],
    },
    stage17: {
      purpose: "Export vector features into common GIS formats.",
      steps: ["Choose the layer and features to export.", "Select an output format and coordinate system; adjust any format-specific options.", "Press Export and save the generated file."],
    },
    import: {
      purpose: "Load supported GIS files and tables into the map.",
      steps: ["Open Import and choose or drop a supported file.", "Confirm any format or coordinate-system options shown.", "Check the imported layer in the Layer Switcher; use Style Editor if you want to change its appearance."],
    },
    "plot-report": {
      purpose: "Design a plot report and export it as a PDF.",
      steps: ["Open Plot Report Tool and choose the plot or map data.", "Arrange the report elements and configure the page or labels in the designer.", "Preview the layout, then generate the PDF."],
    },
    bhunaksha: {
      purpose: "Cache and search Adangal land records by village and parcel.",
      steps: ["In View, add search conditions and press Search Cache to look up locally cached records.", "If records are missing, open Cache, enter a Village Code and parcel range, then press Start; pause or stop the job as needed.", "Use Import/Export to move cached JSON or CSV data, or Copy Details for a selected result."],
    },
    north: {
      purpose: "Show map orientation and provide a quick way to return to north-up.",
      steps: ["Use the north symbol to check the current orientation.", "Click the symbol to reset map rotation so north points to the top."],
    },
    layers: {
      purpose: "Manage map layers, background maps, and the active map coordinate reference system.",
      steps: ["Open Layer Switcher.", "Toggle layer visibility or reorder layers using the controls shown.", "Choose a background map or CRS from the relevant section."],
    },
    stage16: {
      purpose: "Add external map sources such as WMS, WMTS, XYZ, MBTiles, or GeoTIFF.",
      steps: ["Open External Maps and choose the source type.", "Enter or select the source details and set any required layer or projection options.", "Validate and add the source, then manage its visibility in Layer Switcher."],
    },
    coords: {
      purpose: "Read map coordinates in the active CRS, view latitude/longitude, and convert or pick coordinates.",
      steps: ["Read the live coordinates from the HUD.", "Expand the coordinate tool to choose a conversion CRS or enter coordinates.", "Use the map-pick action when you want to fill the converter from a point on the map."],
    },
    "join-attributes": {
      purpose: "Join a CSV or spreadsheet table to a map layer using matching fields.",
      steps: ["Open Join Attributes and import a CSV, TSV, or Excel table.", "Add a join-field pair and select the matching field from each dataset.", "Preview the join, adjust options if needed, then create the joined layer."],
    },
    "shapefile-repair": {
      purpose: "Diagnose and repair supported shapefile archives locally.",
      steps: ["Open Shapefile Repair and add a shapefile ZIP.", "Choose Diagnose & Repair and review the generated report.", "Download the repaired ZIP if the report indicates a repaired result."],
    },
    "auto-tool-wms-team-tracker-button": {
      purpose: "Share team locations and collaborate using a team invite or guest tracking.",
      steps: ["Open Team Tracker and sign in, create a team, or join with an invite code.", "Grant location permission when you want to share your device position.", "Use the panel's tracking and team controls to manage sharing or stop it."],
    },
    "topology-error-tool": {
      purpose: "Find and review topology issues in map data.",
      steps: ["Open Topology Error Handler and choose the layer or data to check.", "Select the error types and run the topology check.", "Review the listed issues on the map and use the offered correction or removal actions."],
    },
  };

  function renderToolGuides(tools) {
    const toolList = helpPanel.querySelector("#map-help-tool-list");
    const uniqueTools = new Map();
    tools.forEach((tool) => {
      if (tool && tool.id && tool.name && !uniqueTools.has(tool.id)) {
        uniqueTools.set(tool.id, tool);
      }
    });

    toolList.replaceChildren();
    if (!uniqueTools.size) {
      toolList.textContent = "The Tool Manager has not registered any tools yet.";
      return;
    }

    uniqueTools.forEach((tool) => {
      const name = String(tool.name);
      const guide = toolGuides[tool.id] || {
        purpose: `Open ${name} from the map to use its specific workflow.`,
        steps: ["Press the matching map control.", "Follow the options and status messages shown by the tool."],
      };
      const details = document.createElement("details");
      details.className = "ol-attribution-help-tool";
      details.dataset.toolId = tool.id;

      const summary = document.createElement("summary");
      summary.textContent = name;
      details.appendChild(summary);

      const content = document.createElement("div");
      content.className = "ol-attribution-help-tool-content";
      const purpose = document.createElement("p");
      const purposeLabel = document.createElement("strong");
      purposeLabel.textContent = "Purpose: ";
      purpose.append(purposeLabel, document.createTextNode(guide.purpose));
      content.appendChild(purpose);

      const usageLabel = document.createElement("strong");
      usageLabel.textContent = "How to use";
      content.appendChild(usageLabel);
      const steps = document.createElement("ol");
      guide.steps.forEach((step) => {
        const item = document.createElement("li");
        item.textContent = step;
        steps.appendChild(item);
      });
      content.appendChild(steps);
      details.appendChild(content);
      toolList.appendChild(details);
    });
  }

  document.addEventListener("map-tool-registry-updated", (event) => {
    const tools = event.detail && event.detail.tools;
    const registeredTools = Array.isArray(window.MapToolRegistry)
      ? window.MapToolRegistry
      : [];
    renderToolGuides(Array.isArray(tools) ? tools : registeredTools);
  });
  if (Array.isArray(window.MapToolRegistry)) {
    renderToolGuides(window.MapToolRegistry);
  }
})();
let vectorLayers = [];
!(function () {
  "use strict";
  [".layer-switcher", "#lm3-btn", "#lm3-panel", "#lm3-toast"].forEach(
    function (e) {
      var t = document.querySelector(e);
      t && t.remove();
    },
  );
  var e = document.getElementById("lm3-css");
  e && e.remove();
  var t = "folder_handles",
    r = "active_gis_folder",
    n = "lm3-ui-state",
    o = void 0 !== DATA_PROJECTION ? DATA_PROJECTION : "EPSG:4326",
    a = void 0 !== MAP_PROJECTION ? MAP_PROJECTION : "EPSG:3857",
    i = new WeakMap(),
    l = new WeakSet(),
    s = new WeakMap(),
    c = null,
    d = !1,
    p = document.createElement("style");
  ((p.id = "lm3-css"),
    (p.textContent =
      '\n/* === TRIGGER BUTTON — Solid White Theme === */\n#lm3-btn.layer-switcher {\n    position: fixed; top: 78px; right: 12px;\n    width: 44px; height: 44px;\n    background: #ffffff !important; /* Strictly white */\n    color: var(--ui-text, #1d2430);\n    border: 1px solid var(--ui-border, #d7dce3);\n    border-radius: 50%;\n    box-shadow: 0 1px 4px rgba(16,24,40,0.16);\n    cursor: pointer; z-index: 52000;\n    display: flex; align-items: center; justify-content: center;\n    -webkit-tap-highlight-color: transparent;\n    user-select: none; box-sizing: border-box; padding: 0;\n    transition: background .15s ease, border-color .15s ease, transform .15s ease, color .15s;\n}\n#lm3-btn.layer-switcher:hover {\n    background: #f8fafc !important; /* Subtle off-white hover */\n    border-color: var(--ui-accent, #1f6feb);\n    color: var(--ui-accent, #1f6feb);\n    transform: scale(1.08);\n}\n#lm3-btn.layer-switcher.open {\n    background: #ffffff !important; /* Retains solid white background */\n    border-color: var(--ui-accent, #1f6feb);\n    color: var(--ui-accent, #1f6feb);\n}\n#lm3-btn svg {\n    width: 20px; height: 20px;\n    stroke: currentColor;\n    fill: none;\n    transition: stroke 0.15s;\n    pointer-events: none;\n}\n#lm3-btn-badge {\n    position: absolute; top: -4px; right: -4px;\n    background: #ef4444; color: #fff; font-size: 9px; font-weight: 800;\n    padding: 2px 6px; border-radius: 10px; min-width: 18px;\n    text-align: center; line-height: 1.3;\n    box-shadow: 0 1px 3px rgba(0,0,0,.25);\n    font-family: -apple-system, system-ui, sans-serif; pointer-events: none;\n}\n\n/* === FLOATING PANEL === */\n#lm3-panel {\n    position: fixed; width: 320px; max-width: calc(100vw - 20px);\n    max-height: calc(100vh - 100px);\n    background: #fff; border: 1px solid #dce1e8; border-radius: 12px;\n    box-shadow: 0 10px 36px rgba(0,0,0,.18), 0 2px 6px rgba(0,0,0,.08);\n    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;\n    font-size: 12px; color: #1e293b; z-index: 52500; box-sizing: border-box;\n    display: none; flex-direction: column; overflow: hidden;\n    user-select: none; animation: lm3-in .18s ease;\n}\n#lm3-panel.show { display: flex; }\n#lm3-panel * { box-sizing: border-box; }\n@keyframes lm3-in {\n    from { opacity: 0; transform: translateY(-6px) scale(.98); }\n    to { opacity: 1; transform: translateY(0) scale(1); }\n}\n\n.lm3-ph {\n    display: flex; align-items: center; gap: 9px;\n    padding: 11px 13px; background: #f8fafc;\n    border-bottom: 1px solid #e2e8f0; flex-shrink: 0; min-height: 46px;\n    position: relative;\n}\n.lm3-ph svg {\n    width: 18px; height: 18px;\n    stroke: #1f6feb;\n    fill: none;\n}\n.lm3-ph-title { flex: 1; font-size: 14px; font-weight: 700; color: #0f172a; letter-spacing: -.01em; }\n.lm3-ph-n {\n    font-size: 10px; font-weight: 700; color: #fff; background: #1f6feb;\n    padding: 2px 8px; border-radius: 10px; min-width: 22px;\n    text-align: center; line-height: 1.4;\n}\n.lm3-ph-close {\n    width: 28px; height: 28px; border: none; background: transparent;\n    cursor: pointer; font-size: 18px; color: #64748b; border-radius: 6px;\n    display: flex; align-items: center; justify-content: center; line-height: 1;\n    -webkit-tap-highlight-color: transparent; transition: all .12s;\n}\n.lm3-ph-close:hover { background: #e2e8f0; color: #0f172a; }\n\n/* AUTO-SAVE INDICATOR */\n.lm3-savedot {\n    position: absolute; bottom: 4px; right: 44px;\n    font-size: 9px; font-weight: 700; color: #16a34a;\n    opacity: 0; transition: opacity .2s;\n    pointer-events: none;\n    display: flex; align-items: center; gap: 3px;\n}\n.lm3-savedot.show { opacity: 1; }\n\n/* TOOLBAR */\n.lm3-tb {\n    display: flex; gap: 5px; padding: 7px 10px;\n    background: #fff; border-bottom: 1px solid #e2e8f0; flex-shrink: 0;\n}\n.lm3-tb-btn {\n    flex: 1; min-height: 32px; padding: 6px 8px;\n    border: 1px solid #e2e8f0; border-radius: 7px;\n    background: #fff; color: #475569;\n    font-size: 11px; font-weight: 700; cursor: pointer;\n    display: flex; align-items: center; justify-content: center; gap: 4px;\n    transition: all .12s; -webkit-tap-highlight-color: transparent;\n    white-space: nowrap; font-family: inherit;\n}\n.lm3-tb-btn:hover { background: #f1f5f9; border-color: #cbd5e1; color: #0f172a; }\n.lm3-tb-btn:active { transform: scale(.97); }\n.lm3-tb-btn.primary { background: #2563eb; border-color: #2563eb; color: #fff; }\n.lm3-tb-btn.primary:hover { background: #1d4ed8; color: #fff; }\n.lm3-tb-btn.danger { color: #dc2626; border-color: #fecaca; }\n.lm3-tb-btn.danger:hover { background: #fef2f2; border-color: #dc2626; }\n.lm3-tb-btn:disabled { opacity: .4; cursor: default; pointer-events: none; }\n\n.lm3-fbar {\n    padding:6px 12px; background:#eff6ff;\n    border-bottom: 1px solid #bfdbfe;\n    font-size:10px; font-weight:600; color:#1e40af;\n    display:none; align-items:center; justify-content:space-between;\n    flex-shrink:0; line-height:1.4;\n}\n.lm3-fbar.show { display: flex; }\n.lm3-fbar-name {\n    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 220px;\n}\n\n.lm3-projections {\n    padding: 8px 10px; background: #fff; border-bottom: 1px solid #e2e8f0;\n    flex-shrink: 0;\n}\n.lm3-proj-row {\n    display: grid; grid-template-columns: 72px 1fr auto; gap: 6px;\n    align-items: center; margin-bottom: 6px;\n}\n.lm3-proj-row:last-child { margin-bottom: 0; }\n.lm3-proj-row label { font-size: 11px; font-weight: 700; color: #475569; }\n.lm3-proj-value {\n    min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;\n    font: 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;\n    color: #1e293b;\n}\n.lm3-proj-row button {\n    height: 30px; border: 1px solid #2563eb; border-radius: 6px;\n    background: #2563eb; color: #fff; padding: 0 8px;\n    cursor: pointer; font: 700 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;\n}\n.lm3-crs-overlay {\n    position: fixed; inset: 0; z-index: 62000; display: flex;\n    align-items: center; justify-content: center; padding: 16px;\n    background: rgba(15, 23, 42, .48);\n}\n.lm3-crs-dialog {\n    width: 340px; max-width: 100%; padding: 16px;\n    background: #fff; border: 1px solid #dce1e8; border-radius: 12px;\n    box-shadow: 0 12px 40px rgba(0, 0, 0, .24);\n    color: #1e293b; font: 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;\n}\n.lm3-crs-title { margin: 0 0 5px; font-size: 15px; font-weight: 700; color: #0f172a; }\n.lm3-crs-name { margin-bottom: 12px; color: #64748b; overflow-wrap: anywhere; }\n.lm3-crs-dialog label { display: block; margin-bottom: 5px; font-weight: 700; }\n.lm3-crs-help { margin-top: 7px; color: #64748b; font-size: 10px; }\n.lm3-crs-dialog select,\n.lm3-crs-dialog input {\n    width: 100%; height: 36px; padding: 6px 9px;\n    border: 1px solid #cbd5e1; border-radius: 7px;\n    background: #fff; color: #1e293b; font: inherit;\n}\n.lm3-crs-custom { margin-top: 8px; }\n.lm3-crs-actions { display: flex; justify-content: flex-end; gap: 7px; margin-top: 14px; }\n.lm3-crs-actions button {\n    min-height: 32px; padding: 0 12px; border: 1px solid #cbd5e1;\n    border-radius: 7px; background: #fff; color: #475569;\n    cursor: pointer; font-family: inherit; font-size: 11px; font-weight: 700;\n}\n.lm3-crs-actions button.primary { border-color: #2563eb; background: #2563eb; color: #fff; }\n.lm3-crs-actions button:disabled { opacity: .55; cursor: wait; }\n.lm3-attr-dialog {\n    width: min(900px, 100%); max-height: 85vh; display: flex;\n    flex-direction: column; padding: 14px; background: #fff;\n    border: 1px solid #dce1e8; border-radius: 12px;\n    box-shadow: 0 12px 40px rgba(0, 0, 0, .24);\n    color: #1e293b; font: 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;\n}\n.lm3-attr-header { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }\n.lm3-attr-title { flex: 1; margin: 0; font-size: 15px; color: #0f172a; }\n.lm3-attr-close { border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; padding: 5px 9px; cursor: pointer; }\n.lm3-attr-note { color: #64748b; font-size: 11px; margin-bottom: 8px; }\n.lm3-attr-scroll { overflow: auto; border: 1px solid #e2e8f0; border-radius: 7px; }\n.lm3-attr-table { border-collapse: collapse; width: 100%; font-size: 11px; }\n.lm3-attr-table th, .lm3-attr-table td {\n    padding: 6px 8px; border-bottom: 1px solid #e2e8f0;\n    border-right: 1px solid #f1f5f9; text-align: left; vertical-align: top;\n    max-width: 280px; overflow-wrap: anywhere;\n}\n.lm3-attr-table th { position: sticky; top: 0; background: #f8fafc; font-weight: 700; }\n\n.lm3-scroll {\n    flex: 1; overflow-y: auto;\n    -webkit-overflow-scrolling: touch; overscroll-behavior: contain;\n    scrollbar-width: thin; scrollbar-color: #cbd5e1 transparent;\n}\n.lm3-scroll::-webkit-scrollbar { width: 6px; }\n.lm3-scroll::-webkit-scrollbar-track { background: transparent; }\n.lm3-scroll::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 3px; }\n\n/* SECTIONS */\n.lm3-sh {\n    display: flex; align-items: center; gap: 6px;\n    padding: 8px 13px; background: #f8fafc;\n    border-bottom: 1px solid #e2e8f0;\n    font-size: 10px; font-weight: 800; color: #64748b;\n    text-transform: uppercase; letter-spacing: .06em;\n    position: sticky; top: 0; z-index: 2; cursor: pointer;\n    -webkit-tap-highlight-color: transparent; transition: background .1s;\n}\n.lm3-sh:hover { background: #f1f5f9; }\n.lm3-sh-chev {\n    font-size: 8px; color: #94a3b8; transition: transform .2s;\n    width: 12px; display: flex; align-items: center; justify-content: center;\n}\n.lm3-sh.closed .lm3-sh-chev { transform: rotate(-90deg); }\n.lm3-sh-title { flex: 1; }\n.lm3-sh-cnt { font-size: 10px; font-weight: 700; color: #94a3b8; }\n.lm3-sh-btn {\n    width: 24px; height: 24px; border: none; background: transparent;\n    cursor: pointer; font-size: 12px; color: #94a3b8; border-radius: 5px;\n    display: flex; align-items: center; justify-content: center;\n    -webkit-tap-highlight-color: transparent; transition: all .12s;\n}\n.lm3-sh-btn:hover { background: #e2e8f0; color: #0f172a; }\n\n.lm3-sb { display: flex; flex-direction: column; }\n.lm3-sh.closed + .lm3-sb { display: none; }\n\n/* BASE MAP ROW */\n.lm3-br {\n    display: flex; align-items: center; gap: 10px;\n    padding: 10px 15px; cursor: pointer;\n    border-bottom: 1px solid #f1f5f9; min-height: 42px;\n    -webkit-tap-highlight-color: transparent; transition: background .1s;\n}\n.lm3-br:hover { background: #f8fafc; }\n.lm3-br.on { background: #eff6ff; }\n.lm3-br:last-child { border-bottom: none; }\n.lm3-dot {\n    width: 16px; height: 16px; border: 2px solid #cbd5e1; border-radius: 50%;\n    flex-shrink: 0; display: flex; align-items: center; justify-content: center;\n    transition: border-color .15s;\n}\n.lm3-br.on .lm3-dot { border-color: #1f6feb; }\n.lm3-br.on .lm3-dot::after {\n    content: \'\'; width: 8px; height: 8px; background: #1f6feb; border-radius: 50%;\n}\n.lm3-br-name { flex: 1; font-size: 12.5px; font-weight: 600; color: #1e293b; }\n\n/* VECTOR ROW */\n.lm3-vr {\n    display: flex; flex-direction: column;\n    padding: 8px 8px 8px 11px;\n    border-bottom: 1px solid #f1f5f9; background: #fff; transition: background .1s;\n}\n.lm3-vr:last-child { border-bottom: none; }\n.lm3-vr:hover { background: #fafbfd; }\n.lm3-vr.off { opacity: .5; }\n.lm3-vr.off:hover { opacity: .7; }\n.lm3-vr-top { display: flex; align-items: center; gap: 6px; }\n\n.lm3-eye {\n    width: 26px; height: 26px; border: none; background: transparent;\n    cursor: pointer; font-size: 13px; color: #b0b8c4; border-radius: 6px;\n    display: flex; align-items: center; justify-content: center; flex-shrink: 0;\n    -webkit-tap-highlight-color: transparent; transition: all .12s;\n}\n.lm3-eye:hover { background: #f1f5f9; }\n.lm3-eye:active { transform: scale(.9); }\n.lm3-eye.on { color: #1f6feb; }\n\n.lm3-vr-info { flex: 1; min-width: 0; }\n.lm3-vr-name {\n    font-size: 12px; font-weight: 700; color: #0f172a;\n    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.35;\n}\n.lm3-vr-meta {\n    font-size: 9px; color: #94a3b8; font-weight: 600;\n    margin-top: 1px; letter-spacing: .02em;\n    display: flex; align-items: center; gap: 4px;\n}\n.lm3-tag {\n    padding: 1px 4px; border-radius: 3px; font-size: 8px; font-weight: 800;\n}\n.lm3-tag.local { background: #dbeafe; color: #1e40af; }\n.lm3-tag.server { background: #f1f5f9; color: #475569; }\n\n.lm3-btns { display: flex; gap: 1px; flex-shrink: 0; }\n.lm3-b {\n    width: 24px; height: 24px; border: none; background: transparent;\n    cursor: pointer; font-size: 10.5px; color: #94a3b8; border-radius: 5px;\n    display: flex; align-items: center; justify-content: center;\n    -webkit-tap-highlight-color: transparent; transition: all .12s;\n}\n.lm3-b:hover { background: #f1f5f9; color: #1e293b; }\n.lm3-b:active { transform: scale(.88); }\n.lm3-b:disabled { opacity: .2; cursor: default; pointer-events: none; }\n.lm3-b.del:hover { background: #fef2f2; color: #dc2626; }\n.lm3-b.crs { width: auto; min-width: 29px; padding: 0 4px; font-size: 9px; font-weight: 800; color: #2563eb; }\n\n/* OPACITY */\n.lm3-op { display: none; align-items: center; gap: 8px; padding: 6px 2px 2px 32px; }\n.lm3-op.show { display: flex; }\n.lm3-op input[type="range"] {\n    flex: 1; height: 14px; cursor: pointer;\n    -webkit-appearance: none; appearance: none; background: transparent;\n}\n.lm3-op input[type="range"]::-webkit-slider-runnable-track {\n    height: 4px; background: #e2e8f0; border-radius: 2px;\n}\n.lm3-op input[type="range"]::-webkit-slider-thumb {\n    -webkit-appearance: none; width: 14px; height: 14px;\n    background: #1f6feb; border-radius: 50%; margin-top: -5px;\n    cursor: pointer; box-shadow: 0 1px 3px rgba(31,111,235,.3);\n}\n.lm3-op input[type="range"]::-moz-range-track {\n    height: 4px; background: #e2e8f0; border-radius: 2px; border: none;\n}\n.lm3-op input[type="range"]::-moz-range-thumb {\n    width: 14px; height: 14px; background: #1f6feb;\n    border-radius: 50%; cursor: pointer; border: none;\n}\n.lm3-op-val {\n    font-size: 10px; font-weight: 700; color: #64748b;\n    min-width: 30px; text-align: right; font-variant-numeric: tabular-nums;\n}\n\n.lm3-empty {\n    padding: 20px 14px; text-align: center;\n    color: #b0b8c4; font-size: 11.5px; font-style: italic;\n}\n\n#lm3-toast {\n    position: fixed; bottom: 80px; left: 50%;\n    transform: translateX(-50%) translateY(10px);\n    background: #0f172a; color: #fff;\n    font-weight: 700; font-size: 11.5px;\n    padding: 9px 18px; border-radius: 8px;\n    box-shadow: 0 6px 20px rgba(0,0,0,.28);\n    z-index: 61000; opacity: 0;\n    transition: opacity .2s, transform .2s;\n    pointer-events: none;\n    font-family: -apple-system, system-ui, sans-serif;\n    white-space: nowrap; max-width: 90vw; overflow: hidden; text-overflow: ellipsis;\n}\n#lm3-toast.sh { opacity: 1; transform: translateX(-50%) translateY(0); }\n\n@media (max-width: 640px) {\n    #lm3-panel { width: calc(100vw - 20px); }\n    .lm3-ph { min-height: 50px; padding: 12px 15px; }\n    .lm3-ph-title { font-size: 15px; }\n    .lm3-ph-close { width: 34px; height: 34px; font-size: 20px; }\n    .lm3-tb-btn { min-height: 38px; font-size: 12px; }\n    .lm3-br { min-height: 46px; padding: 12px 15px; }\n    .lm3-vr { padding: 10px 8px 10px 11px; }\n    .lm3-eye { width: 30px; height: 30px; font-size: 15px; }\n    .lm3-b { width: 28px; height: 28px; font-size: 12px; }\n    .lm3-vr-name { font-size: 13px; }\n}\n    '),
    document.head.appendChild(p));
  var u = [
      '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">',
      '  <polygon points="12 2 2 7 12 12 22 7 12 2"/>',
      '  <polyline points="2 17 12 22 22 17"/>',
      '  <polyline points="2 12 12 17 22 12"/>',
      "</svg>",
    ].join(""),
    m = document.createElement("button");
  ((m.id = "lm3-btn"),
    (m.className = "layer-switcher"),
    (m.type = "button"),
    (m.title = "Layers"),
    (m.innerHTML = u + '<span id="lm3-btn-badge">0</span>'),
    document.body.appendChild(m));
  var f = document.getElementById("lm3-btn-badge"),
    g = document.createElement("div");
  ((g.id = "lm3-panel"),
    (g.innerHTML = [
      '<div class="lm3-ph">',
      '  <span class="lm3-ph-icon">' + u + "</span>",
      '  <span class="lm3-ph-title">Layers</span>',
      '  <span class="lm3-ph-n" id="lm3n">0</span>',
      '  <button type="button" class="lm3-ph-close" id="lm3close" title="Close">×</button>',
      '  <span class="lm3-savedot" id="lm3savedot">⚙ saved</span>',
      "</div>",
      '<div class="lm3-tb">',
      '  <button type="button" class="lm3-tb-btn primary" id="lm3openfolder">📁 Open Folder</button>',
      '  <button type="button" class="lm3-tb-btn danger" id="lm3clearfolder" disabled>🧹 Disconnect</button>',
      "</div>",
      '<div class="lm3-fbar" id="lm3fbar">',
      '  <span class="lm3-fbar-name" id="lm3fname">📁 Connected Folder</span>',
      '  <span style="font-size:9px;color:#2563eb;cursor:pointer;" id="lm3reloadfolder">🔄 Reload</span>',
      "</div>",
      '<div class="lm3-projections">',
      '  <div class="lm3-proj-row">',
      "    <label>Map CRS</label>",
      '    <span class="lm3-proj-value" id="lm3mapcrsvalue"></span>',
      '    <button type="button" id="lm3changemapcrs">Change</button>',
      "  </div>",
      "</div>",
      '<div class="lm3-scroll" id="lm3sc"></div>',
    ].join("")),
    document.body.appendChild(g));
  var h = document.getElementById("lm3n"),
    v = document.getElementById("lm3sc"),
    y = document.getElementById("lm3close"),
    b = document.getElementById("lm3openfolder"),
    w = document.getElementById("lm3clearfolder"),
    x = document.getElementById("lm3fbar"),
    E = document.getElementById("lm3fname"),
    S = document.getElementById("lm3reloadfolder"),
    P = document.getElementById("lm3savedot"),
    j = document.getElementById("lm3mapcrsvalue"),
    L = document.getElementById("lm3changemapcrs");
  j.textContent = MAP_PROJECTION;
  var C = document.createElement("div");
  ((C.id = "lm3-toast"), document.body.appendChild(C));
  var M = null;
  function k(e) {
    (clearTimeout(M),
      (C.textContent = e),
      C.classList.add("sh"),
      (M = setTimeout(function () {
        C.classList.remove("sh");
      }, 2600)));
  }
  function T(e) {
    var t = String(e || "")
      .trim()
      .toUpperCase()
      .match(/^EPSG\s*:\s*(\d+)$/);
    return t ? "EPSG:" + t[1] : "";
  }
  async function A(e) {
    if (!(e = T(e)))
      throw new Error("Enter a valid EPSG code, e.g. EPSG:32644.");
    if (window.proj4 && ol.proj.proj4) {
      var t = e.match(/^EPSG:(\d+)$/),
        r = t ? Number(t[1]) : 0;
      if (!window.proj4.defs(e) && r >= 32601 && r <= 32660)
        window.proj4.defs(
          e,
          "+proj=utm +zone=" + (r - 32600) + " +datum=WGS84 +units=m +no_defs",
        );
      else if (!window.proj4.defs(e) && r >= 32701 && r <= 32760)
        window.proj4.defs(
          e,
          "+proj=utm +zone=" +
            (r - 32700) +
            " +south +datum=WGS84 +units=m +no_defs",
        );
      else if (
        !window.proj4.defs(e) &&
        "EPSG:4326" !== e &&
        "EPSG:3857" !== e
      ) {
        var n = await fetch("https://epsg.io/" + r + ".proj4");
        if (!n.ok) throw new Error("Projection " + e + " was not found.");
        var o = (await n.text()).trim();
        if (!o) throw new Error("Projection " + e + " has no definition.");
        window.proj4.defs(e, o);
      }
      var a = window.proj4.defs(e);
      (a && localStorage.setItem("lm3-proj-def-" + e, a),
        ol.proj.proj4.register(window.proj4));
    }
    var i = ol.proj.get(e);
    if (!i) throw new Error("Projection " + e + " could not be registered.");
    return i;
  }
  function G(e, t) {
    l.add(e);
    try {
      e.setGeometry(t);
    } finally {
      l.delete(e);
    }
  }
  function R(e) {
    return (
      !(
        "function" != typeof e.getCoordinates ||
        !(function e(t) {
          return (
            !!Array.isArray(t) &&
            (("number" == typeof t[0] && "number" == typeof t[1]) || t.some(e))
          );
        })(e.getCoordinates())
      ) ||
      ("function" == typeof e.getGeometries && e.getGeometries().some(R))
    );
  }
  function O(e, t) {
    var r = e.get("dataProjection") || o;
    if (t !== r) {
      if (!ol.proj.get(r) || !ol.proj.get(t))
        throw new Error("The current or selected layer CRS is not registered.");
      var n = e.getSource(),
        c = e.get("rasterImageExtent");
      if (c) {
        if (!n || "function" != typeof n.getUrl || !n.getUrl())
          throw new Error("The raster image source cannot be reprojected.");
        (e.setSource(
          new ol.source.ImageStatic({
            url: n.getUrl(),
            imageExtent: c,
            projection: t,
            crossOrigin: "anonymous",
          }),
        ),
          e.set("importExtent", ol.proj.transformExtent(c, t, a)));
      } else if (n && "function" == typeof n.getFeatures) {
        var d = n.getFeatures(),
          p = d.map(function (e) {
            var n = e.getGeometry();
            if (!n) return null;
            !(function (e) {
              if (!s.has(e)) {
                var t = {
                  geometry: null,
                  geometryChangeHandler: function () {
                    l.has(e) || i.delete(e);
                  },
                  featureGeometryHandler: null,
                };
                ((t.featureGeometryHandler = function () {
                  (t.geometryChangeHandler(),
                    t.geometry &&
                      t.geometry.un("change", t.geometryChangeHandler),
                    (t.geometry = e.getGeometry()),
                    t.geometry &&
                      t.geometry.on("change", t.geometryChangeHandler));
                }),
                  s.set(e, t),
                  e.on("change:geometry", t.featureGeometryHandler),
                  t.featureGeometryHandler());
              }
            })(e);
            var o = i.get(e);
            o || ((o = n.clone().transform(a, r)), i.set(e, o));
            var c = o.clone().transform(t, a);
            if (R(c) && !c.getExtent().every(Number.isFinite))
              throw new Error(
                "The selected layer CRS cannot transform this geometry.",
              );
            return c;
          });
        d.forEach(function (e, t) {
          p[t] && G(e, p[t]);
        });
      }
      e.set("dataProjection", t);
    }
  }
  function N(e, t, r, n, o) {
    var a = document.createElement("div");
    a.className = "lm3-crs-overlay";
    var i = document.createElement("div");
    ((i.className = "lm3-crs-dialog"),
      i.setAttribute("role", "dialog"),
      i.setAttribute("aria-modal", "true"),
      i.setAttribute("aria-labelledby", "lm3-crs-dialog-title"),
      (i.innerHTML = [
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
        "</select>",
        '<input class="lm3-crs-custom" id="lm3-crs-custom" type="text" placeholder="EPSG:32644" style="display:none;">',
        '<div class="lm3-crs-help"></div>',
        '<div class="lm3-crs-actions">',
        '  <button type="button" id="lm3-crs-cancel">Cancel</button>',
        '  <button type="button" class="primary" id="lm3-crs-apply">Apply CRS</button>',
        "</div>",
      ].join("")),
      a.appendChild(i),
      (i.querySelector(".lm3-crs-title").textContent = e),
      (i.querySelector(".lm3-crs-name").textContent = t),
      (i.querySelector(".lm3-crs-help").textContent = n));
    var l = i.querySelector("#lm3-crs-select"),
      s = i.querySelector("#lm3-crs-custom"),
      c = i.querySelector("#lm3-crs-cancel"),
      d = i.querySelector("#lm3-crs-apply");
    function p() {
      (document.removeEventListener("keydown", u), a.remove());
    }
    function u(e) {
      "Escape" === e.key && p();
    }
    (Array.prototype.some.call(l.options, function (e) {
      return e.value === r;
    })
      ? (l.value = r)
      : ((l.value = "custom"), (s.value = r), (s.style.display = "block")),
      l.addEventListener("change", function () {
        s.style.display = "custom" === l.value ? "block" : "none";
      }),
      c.addEventListener("click", p),
      a.addEventListener("click", function (e) {
        e.target === a && p();
      }),
      d.addEventListener("click", async function () {
        var e = T("custom" === l.value ? s.value : l.value);
        if (e) {
          d.disabled = !0;
          try {
            var t = await A(e);
            (await o(e, t), p());
          } catch (e) {
            ((d.disabled = !1), k("❌ " + e.message));
          }
        } else k("❌ Enter a valid EPSG code, e.g. EPSG:32643.");
      }),
      document.addEventListener("keydown", u),
      document.body.appendChild(a));
  }
  function I() {
    var e = { v: 1, savedAt: Date.now(), base: null, layers: [] };
    return (
      void 0 !== osmLayer && osmLayer.getVisible()
        ? (e.base = "osm")
        : void 0 !== googleHybridLayer &&
          googleHybridLayer.getVisible() &&
          (e.base = "google"),
      vectorLayers.forEach(function (t, r) {
        e.layers.push({
          name: U(t),
          visible: t.getVisible(),
          opacity: t.getOpacity(),
          projection: t.get("dataProjection") || o,
          order: r,
        });
      }),
      e
    );
  }
  function F() {
    (clearTimeout(c),
      (d = !0),
      (c = setTimeout(function () {
        try {
          var e = I();
          (localStorage.setItem(n, JSON.stringify(e)),
            (d = !1),
            P &&
              (P.classList.add("show"),
              setTimeout(function () {
                P.classList.remove("show");
              }, 900)));
        } catch (e) {
          (console.warn("lm3: autosave failed", e), (d = !1));
        }
      }, 300)));
  }
  function z() {
    var e = (function () {
      try {
        var e = localStorage.getItem(n);
        if (!e) return null;
        var t = JSON.parse(e);
        return t && Array.isArray(t.layers) ? t : null;
      } catch (e) {
        try {
          localStorage.removeItem(n);
        } catch (e) {}
        return null;
      }
    })();
    if (!e) return !1;
    if (
      ("osm" === e.base
        ? (void 0 !== osmLayer && osmLayer.setVisible(!0),
          void 0 !== googleHybridLayer && googleHybridLayer.setVisible(!1))
        : "google" === e.base &&
          (void 0 !== osmLayer && osmLayer.setVisible(!1),
          void 0 !== googleHybridLayer && googleHybridLayer.setVisible(!0)),
      e.layers && e.layers.length)
    ) {
      var t = {};
      (e.layers.forEach(function (e, r) {
        t[e.name] = {
          order: "number" == typeof e.order ? e.order : r,
          visible: e.visible,
          opacity: e.opacity,
          projection: e.projection,
        };
      }),
        vectorLayers.forEach(function (e) {
          var r = t[U(e)];
          if (
            r &&
            ("boolean" == typeof r.visible && e.setVisible(r.visible),
            "number" == typeof r.opacity && e.setOpacity(r.opacity),
            "string" == typeof r.projection &&
              r.projection !== (e.get("dataProjection") || o))
          )
            try {
              O(e, r.projection);
            } catch (t) {
              (console.error("lm3: could not restore layer CRS", U(e), t),
                k("⚠ Could not restore CRS for " + U(e)));
            }
        }),
        vectorLayers.sort(function (e, r) {
          var n = t[U(e)],
            o = t[U(r)];
          return (n ? n.order : 9999) - (o ? o.order : 9999);
        }),
        W());
    }
    return !0;
  }
  function _() {
    return new Promise(function (e, r) {
      var n = indexedDB.open("LM3_FileSystemDB", 1);
      ((n.onupgradeneeded = function (e) {
        var r = e.target.result;
        r.objectStoreNames.contains(t) || r.createObjectStore(t);
      }),
        (n.onsuccess = function (t) {
          e(t.target.result);
        }),
        (n.onerror = function (e) {
          r(e);
        }));
    });
  }
  async function q() {
    try {
      var e = await _();
      return new Promise(function (n) {
        var o = e.transaction(t, "readonly").objectStore(t).get(r);
        ((o.onsuccess = function () {
          n(o.result || null);
        }),
          (o.onerror = function () {
            n(null);
          }));
      });
    } catch (e) {
      return null;
    }
  }
  async function V(e) {
    try {
      if (
        !(await (async function (e) {
          var t = { mode: "read" };
          return (
            "granted" === (await e.queryPermission(t)) ||
            "granted" === (await e.requestPermission(t))
          );
        })(e))
      )
        return void k("⚠ Permission denied");
      ((E.textContent = "📁 " + e.name),
        x.classList.add("show"),
        (w.disabled = !1));
      var t = 0,
        r = 0;
      for await (var n of e.values())
        if ("file" === n.kind && K(n.name)) {
          var o = Q(n.name);
          if (
            vectorLayers.some(function (e) {
              return U(e) === o;
            })
          )
            continue;
          try {
            t += await Se(await n.getFile(), o, !0);
          } catch (e) {
            (r++, console.error("lm3: could not load " + n.name, e));
          }
        }
      t > 0
        ? (W(),
          z(),
          H(),
          k(
            "✓ Loaded " +
              t +
              " local layer(s)" +
              (r ? "; " + r + " failed" : ""),
          ))
        : k(
            r
              ? "❌ Could not load " + r + " supported file(s)"
              : "ℹ No new supported layer files found",
          );
    } catch (e) {
      (console.error(e), k("❌ Failed to read folder"));
    }
  }
  function U(e) {
    return e.get("title") || e.get("name") || "Unnamed";
  }
  function B(e, t, r) {
    var n = document.createElement("button");
    return (
      (n.type = "button"),
      (n.className = "lm3-b" + (r ? " " + r : "")),
      (n.textContent = e),
      (n.title = t),
      n
    );
  }
  function H() {
    ((v.innerHTML = ""),
      (function () {
        var e = document.createElement("div");
        ((e.className = "lm3-sh"),
          (e.innerHTML =
            '<span class="lm3-sh-chev">▶</span><span class="lm3-sh-title">Base Maps</span>'),
          e.addEventListener("click", function () {
            e.classList.toggle("closed");
          }),
          v.appendChild(e));
        var t = document.createElement("div");
        t.className = "lm3-sb";
        var r = [];
        (void 0 !== osmLayer &&
          r.push({ layer: osmLayer, name: "OpenStreetMap" }),
          void 0 !== googleHybridLayer &&
            r.push({ layer: googleHybridLayer, name: "Google Hybrid" }),
          r.forEach(function (e) {
            var n = document.createElement("div");
            ((n.className = "lm3-br" + (e.layer.getVisible() ? " on" : "")),
              (n.innerHTML =
                '<div class="lm3-dot"></div><div class="lm3-br-name">' +
                e.name +
                "</div>"),
              n.addEventListener("click", function () {
                (r.forEach(function (e) {
                  e.layer.setVisible(!1);
                }),
                  e.layer.setVisible(!0),
                  H(),
                  F());
              }),
              t.appendChild(n));
          }),
          v.appendChild(t));
      })(),
      (function () {
        var e = document.createElement("div");
        ((e.className = "lm3-sh"),
          (e.innerHTML = [
            '<span class="lm3-sh-chev">▶</span>',
            '<span class="lm3-sh-title">Map Layers</span>',
            '<span class="lm3-sh-cnt">' + vectorLayers.length + "</span>",
            '<button type="button" class="lm3-sh-btn" id="lm3ta" title="Toggle all">👁</button>',
          ].join("")),
          e.addEventListener("click", function (t) {
            t.target.closest("#lm3ta") || e.classList.toggle("closed");
          }),
          v.appendChild(e),
          e.querySelector("#lm3ta").addEventListener("click", function (e) {
            e.stopPropagation();
            var t = vectorLayers.every(function (e) {
              return e.getVisible();
            });
            (vectorLayers.forEach(function (e) {
              e.setVisible(!t);
            }),
              H(),
              F());
          }));
        var t = document.createElement("div");
        ((t.className = "lm3-sb"),
          0 === vectorLayers.length
            ? (t.innerHTML = '<div class="lm3-empty">No layers loaded</div>')
            : vectorLayers.forEach(function (e, r) {
                t.appendChild(
                  (function (e, t) {
                    var r,
                      n = e.getVisible(),
                      a = Math.round(100 * e.getOpacity()),
                      i = (function (e) {
                        if (Array.isArray(e.get("tableRows")))
                          return e.get("tableRows").length;
                        if (!0 === e.get("parquetViewport"))
                          return e.get("parquetRowCount") || 0;
                        try {
                          return e.getSource().getFeatures().length;
                        } catch (e) {
                          return 0;
                        }
                      })(e),
                      l = U(e),
                      s =
                        !0 === (r = e).get("isLocal") ||
                        !0 === r.get("imported"),
                      c = e.get("pmtilesType")
                        ? "PMTiles · " + e.get("pmtilesType") + " tiles"
                        : !0 === e.get("parquetViewport")
                          ? i.toLocaleString() + " features · viewport loaded"
                          : Array.isArray(e.get("tableRows"))
                            ? i + " records · table"
                            : i + " feature" + (1 !== i ? "s" : ""),
                      d = document.createElement("div");
                    d.className = "lm3-vr" + (n ? "" : " off");
                    var p = document.createElement("div");
                    p.className = "lm3-vr-top";
                    var u = document.createElement("button");
                    ((u.type = "button"),
                      (u.className = "lm3-eye" + (n ? " on" : "")),
                      (u.textContent = n ? "👁" : "🚫"),
                      (u.title = n ? "Hide" : "Show"),
                      u.addEventListener("click", function (t) {
                        (t.stopPropagation(),
                          e.setVisible(!e.getVisible()),
                          H(),
                          F());
                      }));
                    var m = s
                        ? '<span class="lm3-tag local">LOCAL</span>'
                        : '<span class="lm3-tag server">SERVER</span>',
                      f = document.createElement("div");
                    ((f.className = "lm3-vr-info"),
                      (f.innerHTML =
                        '<div class="lm3-vr-name" title="' +
                        l +
                        '">' +
                        l +
                        '</div><div class="lm3-vr-meta"><span>' +
                        c +
                        "</span>" +
                        m +
                        "</div>"));
                    var g = document.createElement("div");
                    g.className = "lm3-btns";
                    var h = B("🔍", "Zoom to layer");
                    h.addEventListener("click", function (t) {
                      (t.stopPropagation(), J(e));
                    });
                    var v = B("↑", "Move up");
                    (0 === t && (v.disabled = !0),
                      v.addEventListener("click", function (e) {
                        (e.stopPropagation(), D(t, t - 1));
                      }));
                    var y = B("↓", "Move down");
                    (t === vectorLayers.length - 1 && (y.disabled = !0),
                      y.addEventListener("click", function (e) {
                        (e.stopPropagation(), D(t, t + 1));
                      }));
                    var b = B("◐", "Opacity");
                    if (
                      (b.addEventListener("click", function (e) {
                        (e.stopPropagation(),
                          d.querySelector(".lm3-op").classList.toggle("show"),
                          Y && requestAnimationFrame(Z));
                      }),
                      g.appendChild(h),
                      g.appendChild(v),
                      g.appendChild(y),
                      g.appendChild(b),
                      Array.isArray(e.get("tableRows")))
                    ) {
                      var w = B("▤", "View attribute table");
                      (w.addEventListener("click", function (t) {
                        (t.stopPropagation(),
                          (function (e) {
                            var t = e.get("tableRows") || [],
                              r =
                                e.get("tableColumns") ||
                                Object.keys(t[0] || {}),
                              n = document.createElement("div");
                            n.className = "lm3-crs-overlay";
                            var o = document.createElement("div");
                            ((o.className = "lm3-attr-dialog"),
                              o.setAttribute("role", "dialog"),
                              o.setAttribute("aria-modal", "true"));
                            var a = document.createElement("div");
                            a.className = "lm3-attr-header";
                            var i = document.createElement("h2");
                            ((i.className = "lm3-attr-title"),
                              (i.textContent = U(e)));
                            var l = document.createElement("button");
                            ((l.type = "button"),
                              (l.className = "lm3-attr-close"),
                              (l.textContent = "Close"),
                              a.appendChild(i),
                              a.appendChild(l));
                            var s = document.createElement("div");
                            ((s.className = "lm3-attr-note"),
                              (s.textContent =
                                "Showing " +
                                Math.min(t.length, 100) +
                                " of " +
                                t.length +
                                " records"));
                            var c = document.createElement("div");
                            c.className = "lm3-attr-scroll";
                            var d = document.createElement("table");
                            d.className = "lm3-attr-table";
                            var p = document.createElement("thead"),
                              u = document.createElement("tr");
                            (r.forEach(function (e) {
                              var t = document.createElement("th");
                              ((t.textContent = e), u.appendChild(t));
                            }),
                              p.appendChild(u));
                            var m = document.createElement("tbody");
                            function f() {
                              (document.removeEventListener("keydown", g),
                                n.remove());
                            }
                            function g(e) {
                              "Escape" === e.key && f();
                            }
                            (t.slice(0, 100).forEach(function (e) {
                              var t = document.createElement("tr");
                              (r.forEach(function (r) {
                                var n = document.createElement("td"),
                                  o = e[r];
                                if (null == o) n.textContent = "";
                                else if ("string" == typeof o)
                                  n.textContent = o;
                                else
                                  try {
                                    n.textContent = JSON.stringify(o);
                                  } catch (e) {
                                    n.textContent = String(o);
                                  }
                                t.appendChild(n);
                              }),
                                m.appendChild(t));
                            }),
                              d.appendChild(p),
                              d.appendChild(m),
                              c.appendChild(d),
                              o.appendChild(a),
                              o.appendChild(s),
                              o.appendChild(c),
                              n.appendChild(o),
                              l.addEventListener("click", f),
                              n.addEventListener("click", function (e) {
                                e.target === n && f();
                              }),
                              document.addEventListener("keydown", g),
                              document.body.appendChild(n));
                          })(e));
                      }),
                        g.appendChild(w));
                    } else if (!e.get("pmtilesType")) {
                      var x = B("CRS", "Change layer CRS", "crs");
                      ((x.title =
                        "Layer CRS: " +
                        (e.get("dataProjection") || o) +
                        " (click to change)"),
                        x.addEventListener("click", function (t) {
                          (t.stopPropagation(),
                            (function (e) {
                              N(
                                "Choose layer CRS",
                                U(e),
                                e.get("dataProjection") || o,
                                "Coordinates will be interpreted in this CRS and transformed to the current map CRS.",
                                function (t) {
                                  (O(e, t),
                                    H(),
                                    J(e),
                                    F(),
                                    k("✓ " + U(e) + " CRS set to " + t));
                                },
                              );
                            })(e));
                        }),
                        g.appendChild(x));
                    }
                    if (s) {
                      var E = B("🗑️", "Remove local layer", "del");
                      (E.addEventListener("click", function (t) {
                        (t.preventDefault(),
                          t.stopPropagation(),
                          (function (e) {
                            var t = U(e),
                              r = vectorLayers.indexOf(e);
                            if (-1 === r) return (k("⚠ Not found"), void H());
                            if (
                              window.confirm(
                                'Remove "' + t + '" from map view?',
                              )
                            ) {
                              vectorLayers.splice(r, 1);
                              var n = e.get("pmtilesDispose");
                              n && n();
                              var o = e.get("parquetDispose");
                              o && o();
                              var a = e.get("importObjectURL");
                              a && URL.revokeObjectURL(a);
                              try {
                                map.removeLayer(e);
                              } catch (e) {}
                              try {
                                var i = e.getSource();
                                i &&
                                  "function" == typeof i.clear &&
                                  i.clear(!0);
                              } catch (e) {}
                              (H(), F(), k("🗑️ Removed: " + t));
                            }
                          })(e));
                      }),
                        g.appendChild(E));
                    }
                    (p.appendChild(u),
                      p.appendChild(f),
                      p.appendChild(g),
                      d.appendChild(p));
                    var S = document.createElement("div");
                    S.className = "lm3-op";
                    var P = document.createElement("input");
                    ((P.type = "range"),
                      (P.min = "0"),
                      (P.max = "100"),
                      (P.value = String(a)));
                    var j = document.createElement("span");
                    return (
                      (j.className = "lm3-op-val"),
                      (j.textContent = a + "%"),
                      P.addEventListener("input", function () {
                        var t = parseInt(P.value, 10);
                        (e.setOpacity(t / 100), (j.textContent = t + "%"), F());
                      }),
                      P.addEventListener("click", function (e) {
                        e.stopPropagation();
                      }),
                      S.appendChild(P),
                      S.appendChild(j),
                      d.appendChild(S),
                      d
                    );
                  })(e, r),
                );
              }),
          v.appendChild(t));
      })());
    var e = vectorLayers.length;
    ((h.textContent = String(e)),
      (f.textContent = String(e)),
      (f.style.display = e > 0 ? "block" : "none"),
      Y && requestAnimationFrame(Z));
  }
  function J(e) {
    if (Array.isArray(e.get("tableRows")))
      k("ℹ This attribute table has no geometry to zoom to");
    else {
      var t = e.getSource();
      if (t) {
        var r = e.get("rasterImageExtent"),
          n = e.get("dataProjection") || "EPSG:4326",
          o = e.get("importExtent"),
          i = e.get("parquetBounds"),
          l = e.get("pmtilesBounds"),
          s = r
            ? ol.proj.transformExtent(r, n, a)
            : i
              ? ol.proj.transformExtent(
                  i,
                  e.get("parquetBoundsProjection") || n,
                  a,
                )
              : o ||
                (l
                  ? ol.proj.transformExtent(l, "EPSG:4326", a)
                  : "function" == typeof t.getExtent
                    ? t.getExtent()
                    : null);
        s && s[0] !== 1 / 0
          ? map.getView().fit(s, {
              padding: [60, 60, 60, 60],
              duration: !0 === e.get("parquetViewport") ? 0 : 600,
              maxZoom: 19,
            })
          : k("⚠ No extent available for this layer");
      }
    }
  }
  function D(e, t) {
    if (!(t < 0 || t >= vectorLayers.length)) {
      var r = vectorLayers[e];
      ((vectorLayers[e] = vectorLayers[t]),
        (vectorLayers[t] = r),
        W(),
        H(),
        F());
    }
  }
  function W() {
    vectorLayers.forEach(function (e) {
      try {
        map.removeLayer(e);
      } catch (e) {}
    });
    for (var e = vectorLayers.length - 1; e >= 0; e--)
      map.addLayer(vectorLayers[e]);
  }
  function Z() {
    if (
      Y &&
      window.MapToolManager &&
      typeof window.MapToolManager.layoutPanels === "function"
    ) {
      window.MapToolManager.layoutPanels();
      return;
    }
    var e,
      t,
      r = m.getBoundingClientRect(),
      n = window.innerWidth,
      o = window.innerHeight,
      a = g.offsetWidth || 320,
      i = Math.min(g.scrollHeight || 400, o - 100);
    ((e =
      r.right - a >= 10
        ? r.right - a
        : r.left + a <= n - 10
          ? r.left
          : Math.max(10, Math.min(n - a - 10, r.left))),
      (t =
        o - r.bottom >= i + 8
          ? r.bottom + 8
          : r.top >= i + 8
            ? r.top - i - 8
            : Math.max(10, Math.min(o - i - 10, r.bottom + 8))),
      n <= 640 &&
        ((e = 10), (t = Math.max(10, Math.min(o - i - 10, r.bottom + 8)))),
      (g.style.left = e + "px"),
      (g.style.top = t + "px"));
  }
  (L.addEventListener("click", function () {
    N(
      "Choose map CRS",
      "Map",
      MAP_PROJECTION,
      "The map view changes to this CRS. Existing vector layers are transformed to preserve their locations.",
      function (e, t) {
        var r = map.getView(),
          n = r.getProjection().getCode();
        if (e !== n) {
          var o = r.getCenter(),
            i = ol.proj.transform(o, n, e),
            l = r.getResolution(),
            s = ol.proj.transform([o[0] + l, o[1]], n, e),
            c = Math.hypot(s[0] - i[0], s[1] - i[1]),
            d = map.getSize();
          if (d && d[0] > 0 && d[1] > 0) {
            var p = ol.proj.transformExtent(r.calculateExtent(d), n, e, 16);
            if (p.every(Number.isFinite) && p[0] < p[2] && p[1] < p[3]) {
              var u = Math.max(
                (2 * Math.max(Math.abs(p[0] - i[0]), Math.abs(p[2] - i[0]))) /
                  d[0],
                (2 * Math.max(Math.abs(p[1] - i[1]), Math.abs(p[3] - i[1]))) /
                  d[1],
              );
              Number.isFinite(u) && u > 0 && (c = Math.max(c, u));
            }
          }
          var m = [];
          vectorLayers.forEach(function (t) {
            var r = t.getSource();
            r &&
              "function" == typeof r.getFeatures &&
              r.getFeatures().forEach(function (t) {
                var r = t.getGeometry();
                r &&
                  m.push({ feature: t, geometry: r.clone().transform(n, e) });
              });
          });
          var f = new ol.View({
            projection: t,
            center: i,
            resolution: Number.isFinite(c) && c > 0 ? c : r.getResolution(),
            rotation: r.getRotation(),
          });
          (map.setView(f),
            m.forEach(function (e) {
              G(e.feature, e.geometry);
            }));
        }
        ((MAP_PROJECTION = e),
          (a = e),
          localStorage.setItem("lm3-map-projection", e),
          (j.textContent = e),
          W(),
          H(),
          k("✓ Map CRS set to " + e));
      },
    );
  }),
    b.addEventListener("click", function (e) {
      (e.stopPropagation(),
        (async function () {
          if ("showDirectoryPicker" in window)
            try {
              var e = await window.showDirectoryPicker({ mode: "read" });
              if (!e) return;
              (await (async function (e) {
                try {
                  return (
                    (await _())
                      .transaction(t, "readwrite")
                      .objectStore(t)
                      .put(e, r),
                    !0
                  );
                } catch (e) {
                  return !1;
                }
              })(e),
                k("📂 Loading from: " + e.name),
                await V(e),
                F());
            } catch (e) {
              "AbortError" !== e.name &&
                (console.error(e), k("❌ Could not open folder"));
            }
          else
            alert(
              "Your browser doesn't support the File System Access API.\nUse Chrome, Edge, or Brave.",
            );
        })());
    }),
    w.addEventListener("click", function (e) {
      (e.stopPropagation(),
        (async function () {
          if (
            confirm(
              "Disconnect local folder?\n\nAll local layers will be removed. Server layers will remain.",
            )
          ) {
            await (async function () {
              try {
                return (
                  (await _())
                    .transaction(t, "readwrite")
                    .objectStore(t)
                    .delete(r),
                  !0
                );
              } catch (e) {
                return !1;
              }
            })();
            var e = [];
            (vectorLayers.forEach(function (t) {
              if (!0 === t.get("isLocal") || !0 === t.get("imported")) {
                var r = t.get("pmtilesDispose");
                r && r();
                var n = t.get("parquetDispose");
                n && n();
                var o = t.get("importObjectURL");
                o && URL.revokeObjectURL(o);
                try {
                  map.removeLayer(t);
                } catch (e) {}
                try {
                  t.getSource().clear(!0);
                } catch (e) {}
              } else e.push(t);
            }),
              (vectorLayers.length = 0),
              e.forEach(function (e) {
                vectorLayers.push(e);
              }),
              x.classList.remove("show"),
              (w.disabled = !0),
              W(),
              H(),
              F(),
              k("🧹 Folder disconnected"));
          }
        })());
    }),
    S.addEventListener("click", async function (e) {
      e.stopPropagation();
      var t = await q();
      t ? await V(t) : k("⚠ No active folder");
    }));
  var Y = !1;
  function X() {
    ((Y = !1), m.classList.remove("open"), g.classList.remove("show"));
  }
  async function $(e, t) {
    try {
      if (
        vectorLayers.some(function (e) {
          return U(e) === t;
        })
      )
        return null;
      var r = await fetch(e);
      if (!r.ok) throw new Error("HTTP " + r.status);
      var n = await r.json(),
        i = new ol.format.GeoJSON({
          dataProjection: o,
          featureProjection: a,
        }).readFeatures(n),
        l = new ol.source.Vector({ features: i }),
        s = new ol.layer.Vector({ source: l, visible: !1 });
      return (
        s.set("title", t),
        s.set("name", t),
        s.set("file", e),
        s.set("isServer", !0),
        s.set("isLocal", !1),
        s.set("dataProjection", o),
        vectorLayers.push(s),
        W(),
        H(),
        s
      );
    } catch (e) {
      return (console.error(e), null);
    }
  }
  function K(e) {
    return (
      /\.(geojson|parquet|pmtiles)$/i.test(e) || /\.geojsonl\.7z$/i.test(e)
    );
  }
  function Q(e) {
    return e.replace(/\.(geojsonl\.7z|geojson|parquet|pmtiles)$/i, "");
  }
  function ee(e, t, r, n, o) {
    return (
      e.set("title", t),
      e.set("name", t),
      e.set("isLocal", r),
      e.set("isServer", !r),
      n && e.set("file", n),
      vectorLayers.push(e),
      o || (W(), H()),
      e
    );
  }
  function te(e, t, r, n, a, i) {
    var l = new ol.layer.Vector({
      source: new ol.source.Vector({ features: e }),
      visible: r,
    });
    return (l.set("dataProjection", n || o), ee(l, t, r, a, i));
  }
  (m.addEventListener("click", function (e) {
    (e.stopPropagation(),
      Y
        ? X()
        : ((Y = !0),
          m.classList.add("open"),
          g.classList.add("show"),
          requestAnimationFrame(Z)));
  }),
    y.addEventListener("click", function (e) {
      (e.stopPropagation(), X());
    }),
    document.addEventListener("click", function (e) {
      Y &&
        (e.target.closest("#lm3-panel") || e.target.closest("#lm3-btn") || X());
    }),
    window.addEventListener("resize", function () {
      Y && Z();
    }),
    new MutationObserver(function () {
      Y && Z();
    }).observe(m, { attributes: !0, attributeFilter: ["style", "class"] }),
    window.addEventListener("beforeunload", function () {
      if (d)
        try {
          var e = I();
          localStorage.setItem(n, JSON.stringify(e));
        } catch (e) {}
    }));
  var re = null,
    ne = null;
  function oe(e) {
    return ol.tilegrid.createXYZ({
      extent: ol.proj.get("EPSG:3857").getExtent(),
      minZoom: e.minZoom,
      maxZoom: e.maxZoom,
      tileSize: [512, 512],
    });
  }
  function ae(e, t, r, n) {
    var o = ol.proj.getTransform("EPSG:3857", n);
    e.applyTransform(function (e, n, a) {
      n = n || e;
      for (var i = 0; i < e.length; i += a)
        ((n[i] = t[0] + (e[i] / r[2]) * (t[2] - t[0])),
          (n[i + 1] = t[3] - (e[i + 1] / r[3]) * (t[3] - t[1])));
      return o(n, n, a);
    });
  }
  function ie(e, t) {
    var r = oe(t),
      n = { 2: "image/png", 3: "image/jpeg", 4: "image/webp", 5: "image/avif" }[
        t.tileType
      ],
      o = "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=";
    return new ol.source.TileImage({
      projection: "EPSG:3857",
      tileGrid: r,
      wrapX: !0,
      tileUrlFunction: function (e) {
        return e ? "pmtiles://" + e[0] + "/" + e[1] + "/" + e[2] : void 0;
      },
      tileLoadFunction: function (t, r) {
        var a = r.match(/^pmtiles:\/\/(\d+)\/(\d+)\/(\d+)$/),
          i = t.getImage();
        a
          ? e
              .getZxy(Number(a[1]), Number(a[2]), Number(a[3]))
              .then(function (e) {
                if (e) {
                  var t = URL.createObjectURL(new Blob([e.data], { type: n }));
                  (i.addEventListener(
                    "load",
                    function () {
                      URL.revokeObjectURL(t);
                    },
                    { once: !0 },
                  ),
                    i.addEventListener(
                      "error",
                      function () {
                        URL.revokeObjectURL(t);
                      },
                      { once: !0 },
                    ),
                    (i.src = t));
                } else i.src = o;
              })
              .catch(function (e) {
                (console.error(
                  "lm3: could not load PMTiles raster tile " + r,
                  e,
                ),
                  (i.src = "data:image/png;base64,invalid"));
              })
          : (i.src = o);
      },
    });
  }
  var le = null,
    se = null;
  function ce(e, t) {
    for (var r = 0; r < t.length; r++) {
      if (null == e) return;
      e = e[t[r]];
    }
    return e;
  }
  function de(e, t) {
    var r = t.join("."),
      n = (e.columns || []).find(function (e) {
        var t = e.meta_data && e.meta_data.path_in_schema;
        return Array.isArray(t) && t.join(".") === r;
      }),
      o = n && n.meta_data && n.meta_data.statistics;
    if (!o) return null;
    var a = Number(void 0 !== o.min_value ? o.min_value : o.min),
      i = Number(void 0 !== o.max_value ? o.max_value : o.max);
    return Number.isFinite(a) && Number.isFinite(i) ? { min: a, max: i } : null;
  }
  function pe(e, t, r) {
    var n = de(e, t.xmin),
      o = de(e, t.ymin),
      a = de(e, t.xmax),
      i = de(e, t.ymax);
    return (
      !(n && o && a && i) ||
      (a.max >= r[0] && n.min <= r[2] && i.max >= r[1] && o.min <= r[3])
    );
  }
  function ue(e, t) {
    return e[0] <= t[2] && e[2] >= t[0] && e[1] <= t[3] && e[3] >= t[1];
  }
  function me(e, t) {
    if (!e.length) return [];
    for (var r = [], n = e[0], o = n, a = 1; a < e.length; a++) {
      var i = e[a];
      (i - o > t + 1 && (r.push([n, o + 1]), (n = i)), (o = i));
    }
    return (r.push([n, o + 1]), r);
  }
  var fe = 1e5,
    ge = 25e3,
    he = 2500;
  async function ve(e, t, r, n, o, a, i, l, s, c, d, p, u) {
    var m = map.getView().getProjection(),
      f = m.getCode(),
      g = l.get("dataProjection") || i,
      h = f + "|" + g + "|",
      v = ol.proj.transformExtent(s, f, i),
      y = l.get("parquetGeometryMetadata"),
      b = y && y.bbox;
    if (Array.isArray(b) && 4 === b.length && !ue(b, v))
      return { features: [], tooMany: !1 };
    for (var w = [], x = 0, E = 0; E < r.row_groups.length; E++) {
      var S = r.row_groups[E],
        P = x + Number(S.num_rows);
      if (pe(S, a, v)) {
        var j = c.get(E);
        if (j) (c.delete(E), c.set(E, j));
        else {
          var L = await e.parquet.parquetReadObjects({
            file: t,
            metadata: r,
            compressors: e.compressors,
            columns: [a.column],
            rowStart: x,
            rowEnd: P,
          });
          j = new Float64Array(4 * L.length);
          for (var C = 0; C < L.length; C++) {
            var M = L[C],
              k = 4 * C;
            ((j[k] = Number(ce(M, a.xmin))),
              (j[k + 1] = Number(ce(M, a.ymin))),
              (j[k + 2] = Number(ce(M, a.xmax))),
              (j[k + 3] = Number(ce(M, a.ymax))));
          }
          for (; c.size >= 8; ) c.delete(c.keys().next().value);
          c.set(E, j);
        }
        for (var T = 0; T < j.length / 4; T++) {
          var G = 4 * T,
            R = [j[G], j[G + 1], j[G + 2], j[G + 3]];
          if (
            R.every(Number.isFinite) &&
            ue(R, v) &&
            (w.push(x + T), w.length > ge)
          )
            return { features: [], tooMany: !0 };
        }
      }
      x = P;
    }
    if (!w.length) return { features: [], tooMany: !1 };
    var O = new Map(),
      N = [];
    if (
      (w.forEach(function (e) {
        var t = h + e,
          r = d.get(t);
        r ? (d.delete(t), d.set(t, r), O.set(e, r)) : N.push(e);
      }),
      N.length)
    ) {
      var I = new Set(N),
        F = me(N, 512);
      await A(g);
      for (var z = new ol.format.GeoJSON(), _ = 0; _ < F.length; _++)
        for (
          var q = F[_],
            V = await e.parquet.parquetReadObjects({
              file: t,
              metadata: r,
              compressors: e.compressors,
              columns: [o],
              rowStart: q[0],
              rowEnd: q[1],
            }),
            U = 0;
          U < V.length;
          U++
        ) {
          var B = q[0] + U;
          if (I.has(B)) {
            var H = V[U][o],
              J = H && "Feature" === H.type ? H.geometry : H;
            if (ye(J)) {
              var D = new ol.Feature({
                geometry: z.readGeometry(J, {
                  dataProjection: g,
                  featureProjection: m,
                }),
              });
              (D.setId(B), O.set(B, D));
              var W = h + B;
              for (d.delete(W), d.set(W, D); d.size > he; )
                d.delete(d.keys().next().value);
            }
          }
        }
    }
    var Z = n.filter(function (e) {
        return e !== o;
      }),
      Y = [];
    w.forEach(function (e) {
      var t = O.get(e);
      Z.length && t && !p.has(t) && !u.has(t) && Y.push(e);
    });
    var X =
      Y.length && Z.length
        ? async function () {
            var n = [];
            if (
              (Y.forEach(function (e) {
                var t = O.get(e);
                !t || p.has(t) || u.has(t) || (u.add(t), n.push(e));
              }),
              n.length)
            ) {
              var o = me(n, 512),
                a = new Set(n);
              try {
                for (var i = 0; i < o.length; i++)
                  for (
                    var l = o[i],
                      s = await e.parquet.parquetReadObjects({
                        file: t,
                        metadata: r,
                        compressors: e.compressors,
                        columns: Z,
                        rowStart: l[0],
                        rowEnd: l[1],
                      }),
                      c = 0;
                    c < s.length;
                    c++
                  ) {
                    var d = l[0] + c;
                    if (a.has(d)) {
                      var m = O.get(d);
                      m && (m.setProperties(s[c]), p.add(m));
                    }
                  }
              } finally {
                n.forEach(function (e) {
                  var t = O.get(e);
                  t && u.delete(t);
                });
              }
            }
          }
        : null;
    return {
      features: w
        .map(function (e) {
          return O.get(e);
        })
        .filter(Boolean),
      loadProperties: X,
      tooMany: !1,
    };
  }
  function ye(e) {
    return !(
      !e ||
      "object" != typeof e ||
      ("Feature" === e.type
        ? !e.geometry
        : -1 ===
          [
            "Point",
            "MultiPoint",
            "LineString",
            "MultiLineString",
            "Polygon",
            "MultiPolygon",
            "GeometryCollection",
          ].indexOf(e.type))
    );
  }
  var be = null,
    we = null,
    xe = null;
  function Ee(e, t, r) {
    var n = [];
    return (
      e.split(/\r?\n/).forEach(function (e, o) {
        if (e.trim()) {
          var i;
          try {
            i = JSON.parse(e);
          } catch (e) {
            throw new Error(
              "Invalid GeoJSONL at line " + (o + 1) + ": " + e.message,
            );
          }
          (i && "FeatureCollection" === i.type ? i.features : [i]).forEach(
            function (e) {
              e && "Feature" === e.type
                ? n.push(
                    t.readFeature(e, {
                      dataProjection: r,
                      featureProjection: a,
                    }),
                  )
                : ye(e) &&
                  n.push(
                    new ol.Feature({
                      geometry: t.readGeometry(e, {
                        dataProjection: r,
                        featureProjection: a,
                      }),
                    }),
                  );
            },
          );
        }
      }),
      n
    );
  }
  async function Se(e, t, r, n, i) {
    n =
      n ||
      ("string" == typeof e ? e.split(/[?#]/)[0].split("/").pop() : e.name);
    var l = String(n || "").toLowerCase(),
      s = "string" == typeof e ? e : "";
    if (l.endsWith(".geojson")) {
      if (!r) return (await $(e, t)) ? 1 : 0;
      var c = JSON.parse(await e.text());
      return (
        te(
          new ol.format.GeoJSON({
            dataProjection: o,
            featureProjection: a,
          }).readFeatures(c),
          t,
          !0,
          o,
          "",
          i,
        ),
        1
      );
    }
    if (l.endsWith(".pmtiles"))
      return vectorLayers.some(function (e) {
        return U(e) === t;
      })
        ? 0
        : (await (async function (e, t, r, n, o) {
            if (!window.pmtiles)
              throw new Error(
                "PMTiles support did not load. Check the PMTiles scripts in index.html.",
              );
            var a,
              i,
              l,
              s =
                e instanceof File
                  ? new window.pmtiles.FileSource(e)
                  : "string" == typeof e
                    ? new window.pmtiles.FetchSource(e)
                    : e,
              c = new window.pmtiles.PMTiles(s),
              d = await c.getHeader(),
              h =
                1 === d.tileType && "function" == typeof c.getMetadata
                  ? await c.getMetadata().catch(function () {
                      return null;
                    })
                  : null,
              p =
                "string" == typeof e && 0 === e.indexOf(PMTILES_CADASTRAL_URL),
              u = p ? Math.max(d.minZoom, 11) : d.minZoom,
              m = p ? Math.min(d.maxZoom, 13) : d.maxZoom,
              f = p ? "APSAC_AP_Cadastrals" : "";
            if (1 === d.tileType)
              ((i = "vector"),
                (l = new WeakMap()),
                (a = new ol.layer.Vector({
                  source: new ol.source.Vector(),
                  style: [
                    new ol.style.Style({
                      fill: new ol.style.Fill({
                        color: "rgba(37, 99, 235, 0.18)",
                      }),
                    }),
                    new ol.style.Style({
                      geometry: function (e) {
                        return l.get(e) || e.getGeometry();
                      },
                      stroke: new ol.style.Stroke({
                        color: "#2563eb",
                        width: 1,
                      }),
                      image: new ol.style.Circle({
                        radius: 3,
                        fill: new ol.style.Fill({ color: "#2563eb" }),
                        stroke: new ol.style.Stroke({
                          color: "#ffffff",
                          width: 1,
                        }),
                      }),
                    }),
                  ],
                })),
                p &&
                  (a.set("pmtilesRenderer", "maplibre"),
                  a.setStyle(
                    new ol.style.Style({
                      fill: new ol.style.Fill({ color: "rgba(0, 0, 0, 0)" }),
                      stroke: new ol.style.Stroke({
                        color: "rgba(0, 0, 0, 0)",
                        width: 1,
                      }),
                    }),
                  ),
                  (function (e, cacheNamespace) {
                    var t = e.getZxy.bind(e),
                      r = new Map(),
                      n = new Map(),
                      o = 0,
                      a = 8388608,
                      dbPromise = null;
                    function i(e) {
                      if (!e || !e.data) return e;
                      var t = e.data;
                      return Object.assign({}, e, {
                        data: t.slice ? t.slice(0) : new Uint8Array(t).slice(),
                      });
                    }
                    function openTileDb() {
                      if (!window.indexedDB) return Promise.resolve(null);
                      if (!dbPromise)
                        dbPromise = new Promise(function (resolve) {
                          var request = indexedDB.open(
                            "lm3-pmtiles-tile-cache",
                            2,
                          );
                          request.onupgradeneeded = function () {
                            var db = request.result;
                            db.objectStoreNames.contains("tiles") ||
                              db.createObjectStore("tiles");
                            db.objectStoreNames.contains("meta") ||
                              db.createObjectStore("meta");
                          };
                          request.onsuccess = function () {
                            resolve(request.result);
                          };
                          request.onerror = function () {
                            resolve(null);
                          };
                          request.onblocked = function () {
                            resolve(null);
                          };
                        });
                      return dbPromise;
                    }
                    function readTileDb(key) {
                      return openTileDb()
                        .then(function (db) {
                          return db
                            ? new Promise(function (resolve) {
                                try {
                                  var request = db
                                    .transaction("tiles", "readonly")
                                    .objectStore("tiles")
                                    .get(key);
                                  request.onsuccess = function () {
                                    resolve(
                                      (request.result && request.result.tile) ||
                                        null,
                                    );
                                  };
                                  request.onerror = function () {
                                    resolve(null);
                                  };
                                } catch (ignore) {
                                  resolve(null);
                                }
                              })
                            : null;
                        })
                        .catch(function () {
                          return null;
                        });
                    }
                    function writeTileDb(key, tile) {
                      return openTileDb()
                        .then(function (db) {
                          if (!db || !tile || !tile.data) return;
                          try {
                            var size =
                                tile.data.byteLength || tile.data.length || 0,
                              limit = 268435456;
                            if (size > limit) return;
                            var savedAt = Date.now(),
                              tx = db.transaction(
                                ["tiles", "meta"],
                                "readwrite",
                              ),
                              tiles = tx.objectStore("tiles"),
                              meta = tx.objectStore("meta");
                            tiles.put({ tile: tile, savedAt: savedAt }, key);
                            meta.put(
                              { key: key, size: size, savedAt: savedAt },
                              key,
                            );
                            var all = meta.getAll();
                            all.onsuccess = function () {
                              var entries = all.result || [],
                                total = entries.reduce(function (sum, entry) {
                                  return sum + (entry.size || 0);
                                }, 0);
                              if (total > limit) {
                                entries.sort(function (a, b) {
                                  return a.savedAt - b.savedAt;
                                });
                                for (
                                  var i = 0;
                                  i < entries.length && total > limit;
                                  i++
                                ) {
                                  tiles.delete(entries[i].key);
                                  meta.delete(entries[i].key);
                                  total -= entries[i].size || 0;
                                }
                              }
                            };
                          } catch (ignore) {}
                        })
                        .catch(function () {});
                    }
                    e.getZxy = function (e, l, s, c) {
                      var d =
                        String(cacheNamespace || "pmtiles") +
                        "/" +
                        e +
                        "/" +
                        l +
                        "/" +
                        s;
                      if (r.has(d)) {
                        var p = r.get(d);
                        return (
                          r.delete(d),
                          r.set(d, p),
                          Promise.resolve(i(p.tile))
                        );
                      }
                      if (c && c.aborted) {
                        var u = new Error("The operation was aborted.");
                        return ((u.name = "AbortError"), Promise.reject(u));
                      }
                      var m = n.get(d);
                      if (
                        (m &&
                          m.controller &&
                          m.controller.signal.aborted &&
                          (n.delete(d), (m = null)),
                        !m)
                      ) {
                        var f =
                          "function" == typeof AbortController
                            ? new AbortController()
                            : null;
                        (((m = {
                          controller: f,
                          consumers: 0,
                          settled: !1,
                        }).promise = readTileDb(d)
                          .then(function (cached) {
                            return cached
                              ? cached
                              : t(e, l, s, f ? f.signal : void 0).then(
                                  function (tile) {
                                    writeTileDb(d, tile);
                                    return tile;
                                  },
                                );
                          })
                          .then(function (e) {
                            var t =
                              (e &&
                                e.data &&
                                (e.data.byteLength || e.data.length)) ||
                              0;
                            if (e && t <= a) {
                              for (; o + t > a && r.size; ) {
                                var n = r.keys().next().value,
                                  i = r.get(n);
                                (r.delete(n), (o -= i.size));
                              }
                              o + t <= a &&
                                (r.set(d, { tile: e, size: t }), (o += t));
                            }
                            return e;
                          })
                          .finally(function () {
                            ((m.settled = !0), n.get(d) === m && n.delete(d));
                          })),
                          n.set(d, m));
                      }
                      return new Promise(function (e, t) {
                        m.consumers++;
                        var r = !0;
                        function n() {
                          r &&
                            ((r = !1),
                            c && c.removeEventListener("abort", o),
                            m.consumers--,
                            m.consumers ||
                              m.settled ||
                              !m.controller ||
                              m.controller.abort());
                        }
                        function o() {
                          n();
                          var e = new Error("The operation was aborted.");
                          ((e.name = "AbortError"), t(e));
                        }
                        c &&
                        (c.addEventListener("abort", o, { once: !0 }),
                        c.aborted)
                          ? o()
                          : m.promise.then(
                              function (t) {
                                r && (n(), e(i(t)));
                              },
                              function (e) {
                                r && (n(), t(e));
                              },
                            );
                      });
                    };
                  })(
                    c,
                    typeof e === "string"
                      ? e
                      : e && e.name
                        ? e.name + ":" + e.size + ":" + e.lastModified
                        : "pmtiles",
                  )));
            else {
              if (!(d.tileType >= 2 && d.tileType <= 5))
                throw new Error("Unsupported PMTiles tile type: " + d.tileType);
              ((i = "raster"), (a = new ol.layer.Tile({ source: ie(c, d) })));
            }
            (a.setVisible(r),
              a.set("pmtilesType", i),
              a.set("pmtilesBounds", [d.minLon, d.minLat, d.maxLon, d.maxLat]),
              h &&
                Array.isArray(h.vector_layers) &&
                a.set(
                  "pmtilesAttributeFields",
                  Array.from(
                    new Set(
                      h.vector_layers.reduce(function (e, t) {
                        return e.concat(Object.keys(t.fields || {}));
                      }, []),
                    ),
                  ),
                ),
              a.set("pmtilesZoomRange", [u, m]),
              "vector" === i &&
                p &&
                (function (e, t, r, n, o) {
                  if (
                    !window.maplibregl ||
                    "function" != typeof window.maplibregl.addProtocol
                  )
                    throw new Error(
                      "MapLibre GL did not load. Check the MapLibre scripts in index.html.",
                    );
                  if (
                    !window.pmtiles ||
                    "function" != typeof window.pmtiles.Protocol
                  )
                    throw new Error("PMTiles MapLibre protocol did not load.");
                  (ne ||
                    ((ne = new window.pmtiles.Protocol()),
                    window.maplibregl.addProtocol("pmtiles", ne.tile)),
                    ne.add(t));
                  var a = map.getViewport(),
                    i = a.querySelector(".ol-overlaycontainer");
                  if (!i)
                    throw new Error(
                      "OpenLayers overlay container is unavailable.",
                    );
                  var l = document.createElement("div");
                  ((l.className = "pmtiles-gl-overlay"),
                    (l.style.position = "absolute"),
                    (l.style.inset = "0"),
                    (l.style.width = "100%"),
                    (l.style.height = "100%"),
                    a.insertBefore(l, i));
                  var s = "apsac-cadastral-fill",
                    c = { loaded: !1, size: null, map: null };
                  try {
                    ((c.map = new window.maplibregl.Map({
                      container: l,
                      style: {
                        version: 8,
                        glyphs:
                          "https://fonts.openmaptiles.org/{fontstack}/{range}.pbf",
                        sources: {
                          cadastral: {
                            type: "vector",
                            url: "pmtiles://" + PMTILES_CADASTRAL_URL,
                            minzoom: r,
                            maxzoom: n,
                            promoteId: { [o]: "objectid_1" },
                          },
                        },
                        layers: [
                          {
                            id: s,
                            type: "fill",
                            source: "cadastral",
                            "source-layer": o,
                            layout: {
                              visibility: e.getVisible() ? "visible" : "none",
                            },
                            paint: {
                              "fill-color": "#edeeed",
                              "fill-opacity": 0,
                            },
                          },
                          {
                            id: s + "-outline",
                            type: "line",
                            source: "cadastral",
                            "source-layer": o,
                            layout: {
                              visibility: e.getVisible() ? "visible" : "none",
                            },
                            paint: {
                              "line-color": "#fbff00",
                              "line-width": 1,
                            },
                          },
                        ],
                      },
                      interactive: !1,
                      attributionControl: !1,
                      renderWorldCopies: !1,
                      maxPitch: 0,
                      fadeDuration: 0,
                    })),
                      e.set("pmtilesMapLibreMap", c.map),
                      e.set("pmtilesMapLibreLayerId", s),
                      e.set("pmtilesMapLibreSource", "cadastral"),
                      e.set("pmtilesMapLibreSourceLayer", o));
                    var d = new Map();
                    function j() {
                      return Math.max(
                        r,
                        Math.min(n, Math.floor(c.map.getZoom())),
                      );
                    }
                    e.set("pmtilesResolveFeature", async function (e, r) {
                      if (!e || !r)
                        throw new Error(
                          "A PMTiles feature and map coordinate are required.",
                        );
                      var n = e.getProperties(),
                        a = e.get("layer") || o,
                        i = n.objectid_1;
                      if (
                        ((null != i && "" !== i) || (i = e.getId()),
                        (null != i && "" !== i) || (i = n.objectid),
                        null == i || "" === i)
                      )
                        throw new Error(
                          "This PMTiles parcel has no stable objectid_1 or feature ID.",
                        );
                      var l = j(),
                        s = a + ":" + String(i) + "@" + l;
                      if (d.has(s)) return d.get(s);
                      var c = ol.proj.transform(
                          r,
                          map.getView().getProjection(),
                          "EPSG:3857",
                        ),
                        p = 40075016.68557849,
                        u = p / Math.pow(2, l),
                        m = Math.pow(2, l),
                        f = p / 2,
                        h = {
                          x: Math.max(
                            0,
                            Math.min(m - 1, Math.floor((c[0] + f) / u)),
                          ),
                          y: Math.max(
                            0,
                            Math.min(m - 1, Math.floor((f - c[1]) / u)),
                          ),
                        },
                        v = new Set(),
                        y = [h],
                        b = [],
                        w = oe(g),
                        x = new ol.format.MVT({ featureClass: ol.Feature }),
                        E = String(i),
                        S = [
                          [-1, -1],
                          [0, -1],
                          [1, -1],
                          [-1, 0],
                          [1, 0],
                          [-1, 1],
                          [0, 1],
                          [1, 1],
                        ];
                      for (
                        v.add(l + "/" + h.x + "/" + h.y);
                        y.length && v.size <= 128;

                      ) {
                        var P = y;
                        ((y = []),
                          (
                            await Promise.all(
                              P.map(async function (e) {
                                var r = l + "/" + e.x + "/" + e.y;
                                try {
                                  var n = await t.getZxy(l, e.x, e.y);
                                  if (!n || !n.data)
                                    return { neighbors: [], pieces: [] };
                                  var o = x.readProjection(n.data),
                                    i = o && o.getExtent();
                                  (!i || i[2] <= i[0] || i[3] <= i[1]) &&
                                    (i = [0, 0, 4096, 4096]);
                                  var s = x.readFeatures(n.data),
                                    c = w.getTileCoordExtent([l, e.x, e.y]),
                                    d = [],
                                    p = [];
                                  return (
                                    s.forEach(function (t) {
                                      if (t.get("layer") === a) {
                                        var r = t.getProperties(),
                                          n = r.objectid_1;
                                        if (
                                          ((null != n && "" !== n) ||
                                            (n = t.getId()),
                                          (null != n && "" !== n) ||
                                            (n = r.objectid),
                                          null != n && String(n) === E)
                                        ) {
                                          var o = t.getGeometry();
                                          o &&
                                            /Polygon$/.test(o.getType()) &&
                                            (S.forEach(function (t) {
                                              d.push({
                                                x: e.x + t[0],
                                                y: e.y + t[1],
                                              });
                                            }),
                                            ae(
                                              (o = o.clone()),
                                              c,
                                              i,
                                              "EPSG:3857",
                                            ),
                                            p.push(o));
                                        }
                                      }
                                    }),
                                    { neighbors: d, pieces: p }
                                  );
                                } catch (e) {
                                  throw (
                                    console.error(
                                      "lm3: could not read PMTiles parcel tile " +
                                        r,
                                      e,
                                    ),
                                    e
                                  );
                                }
                              }),
                            )
                          ).forEach(function (e) {
                            ((b = b.concat(e.pieces)),
                              e.neighbors.forEach(function (e) {
                                var t = l + "/" + e.x + "/" + e.y;
                                e.x >= 0 &&
                                  e.x < m &&
                                  e.y >= 0 &&
                                  e.y < m &&
                                  !v.has(t) &&
                                  (v.add(t), y.push(e));
                              }));
                          }));
                      }
                      if (y.length)
                        throw new Error(
                          "This parcel spans too many PMTiles tiles to resolve safely.",
                        );
                      if (!b.length)
                        throw new Error(
                          "Could not load the complete PMTiles parcel geometry.",
                        );
                      await (window.jsts &&
                      window.jsts.io &&
                      window.jsts.io.GeoJSONReader
                        ? Promise.resolve(window.jsts)
                        : re ||
                          (re = new Promise(function (e, t) {
                            var r = document.createElement("script");
                            ((r.src =
                              "https://cdn.jsdelivr.net/npm/jsts@2.12.1/dist/jsts.min.js"),
                              (r.onload = function () {
                                window.jsts &&
                                window.jsts.io &&
                                window.jsts.io.GeoJSONReader
                                  ? e(window.jsts)
                                  : t(
                                      new Error(
                                        "JSTS geometry support did not initialize.",
                                      ),
                                    );
                              }),
                              (r.onerror = function () {
                                t(
                                  new Error(
                                    "Could not load JSTS geometry support.",
                                  ),
                                );
                              }),
                              document.head.appendChild(r));
                          })));
                      var L = new window.jsts.io.GeoJSONReader(),
                        C = new window.jsts.io.GeoJSONWriter(),
                        M = new ol.format.GeoJSON(),
                        k = null;
                      b.forEach(function (e) {
                        var t = L.read(M.writeGeometry(e));
                        ((t = t.buffer(0)), (k = k ? k.union(t).buffer(0) : t));
                      });
                      var T = M.readGeometry(C.write(k), {
                        dataProjection: "EPSG:3857",
                        featureProjection: map.getView().getProjection(),
                      });
                      return (
                        d.set(s, T),
                        d.size > 64 && d.delete(d.keys().next().value),
                        T
                      );
                    });
                    var p = new WeakMap(),
                      u = new WeakMap();
                    if (
                      (e.set("pmtilesFeatureIsResolved", function (e) {
                        var t = u.get(e);
                        return !!t && t.has(j());
                      }),
                      e.set("pmtilesEnsureFeature", function (t, r) {
                        var n = j(),
                          o = u.get(t);
                        if (o && o.has(n)) return Promise.resolve(t);
                        var a = p.get(t);
                        if ((a || ((a = new Map()), p.set(t, a)), a.has(n)))
                          return a.get(n);
                        var i = e
                          .get("pmtilesResolveFeature")(t, r)
                          .then(function (e) {
                            return (
                              j() === n &&
                                (t.setGeometry(e.clone()),
                                (o = u.get(t)) ||
                                  ((o = new Set()), u.set(t, o)),
                                o.add(n)),
                              t
                            );
                          })
                          .finally(function () {
                            (a.delete(n), a.size || p.delete(t));
                          });
                        return (a.set(n, i), i);
                      }),
                      !map.__pmtilesSelectionGateInstalled)
                    ) {
                      var m = map.dispatchEvent,
                        f = new WeakSet();
                      ((map.dispatchEvent = function (e) {
                        if (
                          !e ||
                          "object" != typeof e ||
                          f.has(e) ||
                          !e.pixel ||
                          !/^(click|singleclick|dblclick)$/.test(e.type)
                        )
                          return m.call(this, e);
                        var t = [];
                        if (
                          (this.forEachFeatureAtPixel(
                            e.pixel,
                            function (e, r) {
                              var n = r && r.get("pmtilesEnsureFeature"),
                                o = r && r.get("pmtilesFeatureIsResolved");
                              "function" != typeof n ||
                                ("function" == typeof o && o(e)) ||
                                t.push({ ensure: n, feature: e, layer: r });
                            },
                            {
                              hitTolerance: 10,
                              layerFilter: function (e) {
                                return (
                                  !!e &&
                                  "function" == typeof e.get &&
                                  "function" ==
                                    typeof e.get("pmtilesEnsureFeature")
                                );
                              },
                            },
                          ),
                          !t.length)
                        )
                          return m.call(this, e);
                        e.propagationStopped = !0;
                        var r =
                            e.coordinate ||
                            this.getCoordinateFromPixel(e.pixel),
                          n = this.getView(),
                          o = n.getRevision();
                        return (
                          Promise.all(
                            t.map(function (e) {
                              return e.ensure(e.feature, r);
                            }),
                          )
                            .then(function () {
                              if (
                                map.getView() !== n ||
                                n.getRevision() !== o ||
                                t.some(function (e) {
                                  return !e.layer.get(
                                    "pmtilesFeatureIsResolved",
                                  )(e.feature);
                                })
                              )
                                return (
                                  (e.propagationStopped = !1),
                                  void k(
                                    "The map changed while loading the parcel. Please click again.",
                                  )
                                );
                              ((e.propagationStopped = !1), f.add(e));
                              try {
                                map.handleMapBrowserEvent(e);
                              } finally {
                                f.delete(e);
                              }
                            })
                            .catch(function (t) {
                              ((e.propagationStopped = !1),
                                console.error(
                                  "Could not resolve complete PMTiles feature geometry before map selection.",
                                  t,
                                ),
                                k(
                                  "Could not load the complete parcel geometry. Please click again.",
                                ));
                            }),
                          !1
                        );
                      }),
                        (map.__pmtilesSelectionGateInstalled = !0));
                    }
                  } catch (e) {
                    throw (l.remove(), e);
                  }
                  function g() {
                    if (c.loaded) {
                      var t = e.getVisible() ? "visible" : "none",
                        r = e.get("pmtilesFillOpacity");
                      ((l.style.display = e.getVisible() ? "" : "none"),
                        e.getVisible() && c.map.resize(),
                        [
                          s,
                          s + "-outline",
                          s + "-labels",
                          s + "-visible-labels",
                        ].forEach(function (id) {
                          c.map.getLayer(id) &&
                            c.map.setLayoutProperty(id, "visibility", t);
                        }),
                        c.map.setPaintProperty(
                          s,
                          "fill-opacity",
                          (null == r ? 0 : r) * e.getOpacity(),
                        ));
                    }
                  }
                  function h() {
                    if (e.getVisible()) {
                      var t = map.getView(),
                        r = t.getCenter();
                      if (r) {
                        var n = ol.proj.transform(
                            r,
                            t.getProjection(),
                            "EPSG:4326",
                          ),
                          o = c.map.getCenter();
                        (Math.abs(o.lng - n[0]) > 1e-8 ||
                          Math.abs(o.lat - n[1]) > 1e-8) &&
                          c.map.jumpTo({ center: n });
                      }
                    }
                  }
                  var v = null,
                    y = new ol.format.GeoJSON();
                  function b() {
                    var t = e.getSource();
                    (t &&
                      "function" == typeof t.getFeatures &&
                      t
                        .getFeatures()
                        .slice()
                        .forEach(function (e) {
                          e.get("__pmtilesMapLibreHit") && t.removeFeature(e);
                        }),
                      (v = null));
                  }
                  function w(e, t) {
                    for (
                      var r = e;
                      Array.isArray(r) && r.length && Array.isArray(r[0]);

                    )
                      r = r[t ? r.length - 1 : 0];
                    return Array.isArray(r) ? r.join(",") : "";
                  }
                  function x(t) {
                    if (e.getVisible() && c.loaded && c.map.isStyleLoaded()) {
                      var r = c.map.queryRenderedFeatures(t, { layers: [s] });
                      if (r.length) {
                        var n = r[0],
                          o = Object.assign({}, n.properties),
                          a = n.id;
                        (null != a && "" !== a) ||
                          (a = o.objectid || o.objectid_1);
                        var i = n.geometry,
                          l = [
                            n.sourceLayer || "",
                            null == a ? "" : a,
                            i && i.type,
                            i && w(i.coordinates, !1),
                            i && w(i.coordinates, !0),
                          ].join("|");
                        if (l !== v) {
                          o.layer = n.sourceLayer;
                          var d = e.getSource(),
                            p = null;
                          if (d && "function" == typeof d.getFeatures) {
                            var u =
                              n.sourceLayer && null != a
                                ? n.sourceLayer + ":" + String(a)
                                : null;
                            d.getFeatures().some(function (e) {
                              if (e.getId() === u) return ((p = e), !0);
                              var t = e.getProperties();
                              return !(
                                !t ||
                                !(
                                  (void 0 !== t.objectid &&
                                    String(t.objectid) === String(a)) ||
                                  (void 0 !== t.objectid_1 &&
                                    String(t.objectid_1) === String(a))
                                ) ||
                                ((p = e), 0)
                              );
                            });
                          }
                          if (p) v = l;
                          else {
                            var m = {
                              type: "Feature",
                              properties: o,
                              geometry: i,
                            };
                            null != a && "" !== a && (m.id = a);
                            var f = y.readFeature(m, {
                              dataProjection: "EPSG:4326",
                              featureProjection: map.getView().getProjection(),
                            });
                            (null != a && "" !== a && f.setId(a),
                              f.set("__pmtilesMapLibreHit", !0),
                              d && d.addFeature(f),
                              (v = l));
                          }
                        }
                      } else b();
                    } else b();
                  }
                  function E() {
                    if (e.getVisible()) {
                      var t = map.getSize();
                      if (t && t[0] && t[1]) {
                        (c.size && c.size[0] === t[0] && c.size[1] === t[1]) ||
                          ((c.size = t.slice()), c.map.resize());
                        var r = map.getView(),
                          n = r.getProjection(),
                          o = [t[0] / 2, t[1] / 2],
                          a = r.getCenter(),
                          i = map.getCoordinateFromPixel(o),
                          l = map.getCoordinateFromPixel([o[0] + 1, o[1]]),
                          s = map.getCoordinateFromPixel([o[0], o[1] + 1]);
                        if (a && i && l && s) {
                          var d = ol.proj.transform(a, n, "EPSG:3857"),
                            p = ol.proj.transform(i, n, "EPSG:3857"),
                            u = ol.proj.transform(l, n, "EPSG:3857"),
                            m = ol.proj.transform(s, n, "EPSG:3857"),
                            f = u[0] - p[0],
                            g = u[1] - p[1],
                            h = m[0] - p[0],
                            v = m[1] - p[1],
                            y = (Math.hypot(f, g) + Math.hypot(h, v)) / 2;
                          if (y && isFinite(y)) {
                            u = [d[0] + f, d[1] + g];
                            var b = ol.proj.transform(
                                d,
                                "EPSG:3857",
                                "EPSG:4326",
                              ),
                              w =
                                (180 * -Math.atan2(u[1] - d[1], u[0] - d[0])) /
                                Math.PI,
                              x = {
                                center: b,
                                zoom: Math.log2(
                                  (2 * Math.PI * 6378137) / (512 * y),
                                ),
                                bearing: w,
                                pitch: 0,
                              },
                              E = c.map.getCenter();
                            (Math.abs(E.lng - b[0]) > 1e-8 ||
                              Math.abs(E.lat - b[1]) > 1e-8 ||
                              Math.abs(c.map.getZoom() - x.zoom) > 1e-5 ||
                              Math.abs(c.map.getBearing() - w) > 0.001) &&
                              c.map.jumpTo(x);
                          }
                        }
                      }
                    }
                  }
                  var S = null;
                  function P() {
                    (S && ol.Observable.unByKey(S),
                      (S = map.getView().on("change", h)),
                      h());
                  }
                  (c.map.on("load", function () {
                    ((c.loaded = !0), g(), E());
                  }),
                    c.map.on("error", function (e) {
                      var t = e.error || e;
                      (t && "AbortError" === t.name) ||
                        console.error(
                          "lm3: MapLibre could not render the cadastral PMTiles layer",
                          t,
                        );
                    }),
                    e.on("change:visible", g),
                    e.on("change:opacity", g),
                    e.on("change:visible", function () {
                      e.getVisible() ? E() : b();
                    }),
                    map.on("pointermove", function (e) {
                      e.dragging ? b() : x(e.pixel);
                    }),
                    map.on("pointerdown", function (e) {
                      x(e.pixel);
                    }),
                    map.on("postrender", E),
                    map.on("change:size", E),
                    map.on("change:view", P),
                    e.set("pmtilesGLMap", c.map),
                    P(),
                    E());
                })(a, c, u, m, f));
            var g = ee(a, t, r, n, o);
            return (
              "vector" !== i ||
                p ||
                (function (e, t, r, n, o, a, i, l) {
                  var s = oe(r),
                    c = new ol.format.MVT({ featureClass: ol.Feature }),
                    d = new ol.format.GeoJSON(),
                    p = 0,
                    u = !1,
                    m = !1,
                    f = new Map(),
                    g = new Map(),
                    h = 0,
                    v = 8388608,
                    y = null,
                    b = null;
                  function w(e, r, n, o) {
                    var a = e + "/" + r + "/" + n;
                    if (f.has(a)) {
                      var i = f.get(a);
                      return (
                        f.delete(a),
                        f.set(a, i),
                        Promise.resolve(i.data)
                      );
                    }
                    var l = g.get(a);
                    if (l && (!l.signal || !l.signal.aborted)) return l.promise;
                    var s = { signal: o };
                    return (
                      (s.promise = t
                        .getZxy(e, r, n, o)
                        .then(function (e) {
                          var t = e ? e.data : null,
                            r = (t && t.byteLength) || 0;
                          if (r <= v) {
                            for (; f.size >= 512 || h + r > v; ) {
                              var n = f.keys().next().value;
                              if (void 0 === n) break;
                              var o = f.get(n);
                              (f.delete(n), (h -= o.byteLength));
                            }
                            (f.set(a, { data: t, byteLength: r }), (h += r));
                          }
                          return t;
                        })
                        .finally(function () {
                          g.get(a) === s && g.delete(a);
                        })),
                      g.set(a, s),
                      s.promise
                    );
                  }
                  function x() {
                    (p++,
                      b && (b.abort(), (b = null)),
                      null !== y && window.clearTimeout(y),
                      (y = window.setTimeout(function () {
                        ((y = null),
                          (function () {
                            var t = ++p;
                            if (
                              (b && (b.abort(), (b = null)), e.getVisible())
                            ) {
                              var f = (b =
                                  "function" == typeof AbortController
                                    ? new AbortController()
                                    : null)
                                  ? b.signal
                                  : void 0,
                                g = map.getView(),
                                h = g.getCenter(),
                                v = g.getResolution(),
                                y = g.getProjection(),
                                x = map.getSize();
                              if (h && v && x) {
                                var E = ol.proj.transform(h, y, "EPSG:3857"),
                                  S = ol.proj.transform(
                                    [h[0] + v, h[1]],
                                    y,
                                    "EPSG:3857",
                                  ),
                                  P = Math.hypot(S[0] - E[0], S[1] - E[1]);
                                if (
                                  Math.log2(
                                    (2 * Math.PI * 6378137) / (512 * P),
                                  ) < o
                                )
                                  (O = e.getSource()).getFeatures().length &&
                                    O.clear(!0);
                                else {
                                  var j = s.getZForResolution(P);
                                  j = Math.max(r.minZoom, Math.min(a, j));
                                  var L = ol.proj.get("EPSG:3857").getExtent(),
                                    C = ol.proj.transformExtent(
                                      g.calculateExtent(x),
                                      y,
                                      "EPSG:3857",
                                    );
                                  if (
                                    ((C[0] = Math.max(L[0], C[0])),
                                    (C[1] = Math.max(L[1], C[1])),
                                    (C[2] = Math.min(L[2], C[2])),
                                    (C[3] = Math.min(L[3], C[3])),
                                    !(C[0] >= C[2] || C[1] >= C[3]))
                                  ) {
                                    var M = s.getTileRangeForExtentAndZ(C, j),
                                      T = Math.pow(2, j) - 1;
                                    if (
                                      ((M.minX = Math.max(0, M.minX - 1)),
                                      (M.minY = Math.max(0, M.minY - 1)),
                                      (M.maxX = Math.min(T, M.maxX + 1)),
                                      (M.maxY = Math.min(T, M.maxY + 1)),
                                      (M.maxX - M.minX + 1) *
                                        (M.maxY - M.minY + 1) >
                                        256)
                                    )
                                      k("Zoom in to load this PMTiles layer");
                                    else {
                                      for (
                                        var A = 0,
                                          G = 0,
                                          R = [],
                                          O = e.getSource(),
                                          N = !1,
                                          I = M.minX;
                                        I <= M.maxX;
                                        I++
                                      )
                                        for (var F = M.minY; F <= M.maxY; F++)
                                          (function (e, t) {
                                            R.push(
                                              w(j, e, t, f)
                                                .then(function (r) {
                                                  if (!z() || !r)
                                                    return {
                                                      polygons: [],
                                                      features: [],
                                                    };
                                                  var n = c.readFeatures(r),
                                                    o = c
                                                      .readProjection(r)
                                                      .getExtent();
                                                  if (
                                                    !o ||
                                                    o[2] <= 0 ||
                                                    o[3] <= 0
                                                  )
                                                    throw new Error(
                                                      "Invalid vector tile extent",
                                                    );
                                                  var a = s.getTileCoordExtent([
                                                      j,
                                                      e,
                                                      t,
                                                    ]),
                                                    d = [],
                                                    p = [],
                                                    u = [];
                                                  return (
                                                    n.forEach(function (r, n) {
                                                      if (
                                                        !i ||
                                                        r.get("layer") === i
                                                      ) {
                                                        var s = r.getGeometry();
                                                        if (s) {
                                                          var c = s.getType();
                                                          if (
                                                            "Polygon" === c ||
                                                            "MultiPolygon" === c
                                                          ) {
                                                            var m =
                                                                j +
                                                                "/" +
                                                                e +
                                                                "/" +
                                                                t +
                                                                "/" +
                                                                n,
                                                              f = l
                                                                ? "__tile__" + m
                                                                : m;
                                                            if (l) {
                                                              var g =
                                                                r.get(
                                                                  "objectid",
                                                                );
                                                              ((null != g &&
                                                                "" !== g) ||
                                                                (g =
                                                                  r.get(
                                                                    "objectid_1",
                                                                  )),
                                                                (null != g &&
                                                                  "" !== g) ||
                                                                  (g =
                                                                    r.getId()));
                                                              var h =
                                                                r.get(
                                                                  "layer",
                                                                ) || "";
                                                              null != g &&
                                                                "" !== g &&
                                                                (f =
                                                                  String(h) +
                                                                  ":" +
                                                                  String(g));
                                                            }
                                                            var v = r.clone(),
                                                              b = s.clone();
                                                            (ae(b, a, o, y),
                                                              v.setGeometry(b),
                                                              v.setId(
                                                                l
                                                                  ? f +
                                                                      "@tile-" +
                                                                      m
                                                                  : m,
                                                              ),
                                                              l &&
                                                                d.push({
                                                                  key: f,
                                                                  feature: r,
                                                                  renderedFeature:
                                                                    v,
                                                                  geometry: s,
                                                                  tileExtent: a,
                                                                  pixelExtent:
                                                                    o,
                                                                }),
                                                              u.push(v));
                                                          } else
                                                            (ae(s, a, o, y),
                                                              l && p.push(r),
                                                              u.push(r));
                                                        }
                                                      }
                                                    }),
                                                    u.length &&
                                                      O.addFeatures(u),
                                                    l
                                                      ? {
                                                          polygons: d,
                                                          features: p,
                                                        }
                                                      : {
                                                          polygons: [],
                                                          features: [],
                                                        }
                                                  );
                                                })
                                                .catch(function (r) {
                                                  return (
                                                    (f && f.aborted) ||
                                                      (A++,
                                                      console.error(
                                                        "lm3: could not load PMTiles vector tile " +
                                                          j +
                                                          "/" +
                                                          e +
                                                          "/" +
                                                          t,
                                                        r,
                                                      )),
                                                    {
                                                      polygons: [],
                                                      features: [],
                                                    }
                                                  );
                                                }),
                                            );
                                          })(I, F);
                                      Promise.all(R).then(async function (r) {
                                        if (t === p && e.getVisible())
                                          if (
                                            (N || (O.clear(!0), (N = !0)), l)
                                          ) {
                                            var o,
                                              a,
                                              i = [],
                                              s = new Map(),
                                              c = !1;
                                            if (
                                              (r.forEach(function (e) {
                                                ((i = i.concat(e.features)),
                                                  e.polygons.forEach(
                                                    function (e) {
                                                      var t = s.get(e.key);
                                                      t
                                                        ? (t.pieces.push(e),
                                                          (c = !0))
                                                        : s.set(e.key, {
                                                            feature: e.feature,
                                                            pieces: [e],
                                                          });
                                                    },
                                                  ));
                                              }),
                                              c)
                                            ) {
                                              try {
                                                (await (window.jsts &&
                                                window.jsts.io &&
                                                window.jsts.io.GeoJSONReader &&
                                                window.jsts.io.GeoJSONWriter
                                                  ? Promise.resolve(window.jsts)
                                                  : (re ||
                                                      (re = new Promise(
                                                        function (e, t) {
                                                          var r =
                                                            document.createElement(
                                                              "script",
                                                            );
                                                          ((r.src =
                                                            "https://cdn.jsdelivr.net/npm/jsts@2.12.1/dist/jsts.min.js"),
                                                            (r.onload =
                                                              function () {
                                                                window.jsts &&
                                                                window.jsts
                                                                  .io &&
                                                                window.jsts.io
                                                                  .GeoJSONReader &&
                                                                window.jsts.io
                                                                  .GeoJSONWriter
                                                                  ? e(
                                                                      window.jsts,
                                                                    )
                                                                  : t(
                                                                      new Error(
                                                                        "JSTS geometry support did not initialize.",
                                                                      ),
                                                                    );
                                                              }),
                                                            (r.onerror =
                                                              function () {
                                                                t(
                                                                  new Error(
                                                                    "Could not load JSTS geometry support.",
                                                                  ),
                                                                );
                                                              }),
                                                            document.head.appendChild(
                                                              r,
                                                            ));
                                                        },
                                                      )),
                                                    re)),
                                                  (o =
                                                    new window.jsts.io.GeoJSONReader()),
                                                  (a =
                                                    new window.jsts.io.GeoJSONWriter()));
                                              } catch (e) {
                                                return (
                                                  console.error(
                                                    "lm3: could not load PMTiles polygon merge support",
                                                    e,
                                                  ),
                                                  void (
                                                    m ||
                                                    ((m = !0),
                                                    k(
                                                      "Could not load PMTiles polygon merge support",
                                                    ))
                                                  )
                                                );
                                              }
                                              if (t !== p || !e.getVisible())
                                                return;
                                            }
                                            (s.forEach(function (e, t) {
                                              try {
                                                var r,
                                                  l,
                                                  s = {
                                                    dataProjection: "EPSG:3857",
                                                    featureProjection: y,
                                                  };
                                                if (1 === e.pieces.length) {
                                                  var c =
                                                    e.pieces[0].renderedFeature;
                                                  return (
                                                    c.setId(t),
                                                    void i.push(c)
                                                  );
                                                }
                                                var p = null;
                                                (e.pieces.forEach(function (e) {
                                                  var t = e.geometry.clone();
                                                  ae(
                                                    t,
                                                    e.tileExtent,
                                                    e.pixelExtent,
                                                    "EPSG:3857",
                                                  );
                                                  var r = o.read(
                                                    d.writeGeometryObject(t),
                                                  );
                                                  ((r =
                                                    "function" ==
                                                    typeof r.buffer
                                                      ? r.buffer(0)
                                                      : r),
                                                    (p = p
                                                      ? p.union(r).buffer(0)
                                                      : r));
                                                }),
                                                  (r = d.readGeometry(
                                                    a.write(p),
                                                    s,
                                                  )),
                                                  (l = d.readGeometry(
                                                    (function (e) {
                                                      var t =
                                                          "Polygon" ===
                                                          e.getGeometryType()
                                                            ? [e]
                                                            : Array.from(
                                                                {
                                                                  length:
                                                                    e.getNumGeometries(),
                                                                },
                                                                function (
                                                                  t,
                                                                  r,
                                                                ) {
                                                                  return e.getGeometryN(
                                                                    r,
                                                                  );
                                                                },
                                                              ),
                                                        r = [];
                                                      return (
                                                        t.forEach(function (e) {
                                                          for (
                                                            var t =
                                                                e.getNumInteriorRing() +
                                                                1,
                                                              n = 0;
                                                            n < t;
                                                            n++
                                                          ) {
                                                            var o =
                                                              0 === n
                                                                ? e.getExteriorRing()
                                                                : e.getInteriorRingN(
                                                                    n - 1,
                                                                  );
                                                            r.push(
                                                              o
                                                                .getCoordinates()
                                                                .map(
                                                                  function (e) {
                                                                    return [
                                                                      e.x,
                                                                      e.y,
                                                                    ];
                                                                  },
                                                                ),
                                                            );
                                                          }
                                                        }),
                                                        {
                                                          type: "MultiLineString",
                                                          coordinates: r,
                                                        }
                                                      );
                                                    })(p),
                                                    s,
                                                  )));
                                                var u = e.feature.clone();
                                                (u.setGeometry(r),
                                                  u.setId(t),
                                                  l && n.set(u, l),
                                                  i.push(u));
                                              } catch (e) {
                                                (G++,
                                                  console.error(
                                                    "lm3: could not create merged PMTiles polygon " +
                                                      t,
                                                    e,
                                                  ));
                                              }
                                            }),
                                              O.clear(!0),
                                              O.addFeatures(i),
                                              G &&
                                                !m &&
                                                ((m = !0),
                                                k(
                                                  "Some PMTiles parcels could not be merged; see the console for details",
                                                )));
                                          } else
                                            A &&
                                              !u &&
                                              ((u = !0),
                                              k(
                                                "Some PMTiles vector tiles could not be loaded; see the console for details",
                                              ));
                                      });
                                    }
                                  }
                                }
                              }
                            }
                            function z() {
                              return !(
                                t !== p ||
                                !e.getVisible() ||
                                (N || (O.clear(!0), (N = !0)), 0)
                              );
                            }
                          })());
                      }, 80)));
                  }
                  (map.on("moveend", x),
                    map.on("change:view", x),
                    e.on("change:visible", x),
                    e.set("pmtilesDispose", function () {
                      (p++,
                        b && b.abort(),
                        (b = null),
                        null !== y && window.clearTimeout(y),
                        (y = null),
                        map.un("moveend", x),
                        map.un("change:view", x),
                        e.un("change:visible", x));
                    }),
                    x());
                })(g, c, d, l, u, m, f, !p),
              g
            );
          })(e, t, r, s, i),
          1);
    if (l.endsWith(".parquet"))
      return vectorLayers.some(function (e) {
        return U(e) === t;
      })
        ? 0
        : (await (async function (e, t, r, n, i) {
            var l,
              s,
              c = await (async function () {
                (le ||
                  (le = import(
                    "https://cdn.jsdelivr.net/npm/hyparquet@1.33.2/+esm"
                  )),
                  se ||
                    (se = import(
                      "https://cdn.jsdelivr.net/npm/hyparquet-compressors@1.1.3/+esm"
                    )));
                try {
                  var e = await Promise.all([le, se]);
                  return { parquet: e[0], compressors: e[1].compressors };
                } catch (e) {
                  throw ((le = null), (se = null), e);
                }
              })();
            l =
              "string" == typeof e
                ? await c.parquet.asyncBufferFromUrl({ url: e })
                : {
                    byteLength: (s = e).size,
                    slice: function (e, t) {
                      return s.slice(e, t).arrayBuffer();
                    },
                  };
            var d = await c.parquet.parquetMetadataAsync(l),
              p = (function (e) {
                for (
                  var t =
                      (e && (e.key_value_metadata || e.keyValueMetadata)) || [],
                    r = 0;
                  r < t.length;
                  r++
                )
                  if ("geo" === t[r].key && t[r].value)
                    try {
                      return JSON.parse(t[r].value);
                    } catch (e) {
                      return null;
                    }
                return null;
              })(d),
              u = (function (e) {
                if (!e || !e.columns) return "EPSG:4326";
                var t = e.primary_column,
                  r = e.columns[t];
                if (!r || null === r.crs || void 0 === r.crs)
                  return "EPSG:4326";
                var n = r.crs,
                  a = [];
                if (
                  n.id &&
                  (a.push(n.id.authority, n.id.code),
                  n.id.authority && n.id.code)
                ) {
                  var i = String(n.id.authority).toUpperCase();
                  if ("EPSG" === i && /^\d+$/.test(String(n.id.code)))
                    return "EPSG:" + n.id.code;
                  if (
                    "OGC" === i &&
                    "CRS84" === String(n.id.code).toUpperCase()
                  )
                    return "EPSG:4326";
                }
                a.push(n.name, n.type);
                for (var l = 0; l < a.length; l++) {
                  if (/CRS84/i.test(String(a[l] || ""))) return "EPSG:4326";
                  var s = String(a[l] || "").match(
                    /(?:EPSG\s*:\s*|EPSG::)(\d+)/i,
                  );
                  if (s) return "EPSG:" + s[1];
                }
                return o;
              })(p),
              m = Number(d.num_rows),
              f = p && p.primary_column,
              g = p && p.columns && p.columns[f],
              h = (function (e) {
                var t = e && e.covering && e.covering.bbox;
                if (!t) return null;
                var r = {};
                if (
                  (["xmin", "ymin", "xmax", "ymax"].forEach(function (e) {
                    Array.isArray(t[e]) && t[e].length && (r[e] = t[e]);
                  }),
                  4 !== Object.keys(r).length)
                )
                  return null;
                var n = r.xmin[0];
                return ["ymin", "xmax", "ymax"].some(function (e) {
                  return r[e][0] !== n;
                })
                  ? null
                  : ((r.column = n), r);
              })(g);
            if (f && m > fe) {
              if (!h)
                throw new Error(
                  "This large GeoParquet has no bbox covering metadata, so its visible features cannot be loaded safely. Add GeoParquet bbox covering metadata or use a smaller file.",
                );
              return (
                await A(u),
                (function (e, t, r, n, o, a, i, l, s, c, d) {
                  var p = new ol.source.Vector(),
                    u = new ol.layer.Vector({ source: p, visible: s }),
                    m = e.parquet.parquetSchema(r).children.map(function (e) {
                      return e.element.name;
                    }),
                    f = Number(r.num_rows),
                    g = !1,
                    h = !1,
                    v = !1,
                    y = 0,
                    b = null,
                    w = null,
                    x = !1,
                    E = new Map(),
                    S = new Map(),
                    P = new WeakSet(),
                    j = new WeakSet();
                  async function L() {
                    if (!g && !v) {
                      for (g = !0; h && !v; ) {
                        h = !1;
                        var o = y,
                          l = map.getView().calculateExtent(map.getSize());
                        try {
                          var s = await ve(
                            e,
                            t,
                            r,
                            m,
                            n,
                            a,
                            i,
                            u,
                            l,
                            E,
                            S,
                            P,
                            j,
                          );
                          if (o !== y || v) continue;
                          if ((p.clear(!0), s.tooMany)) {
                            (u.set("parquetLoadedCount", 0),
                              u.set("parquetViewportLimited", !0),
                              x ||
                                k(
                                  "This view contains more than " +
                                    ge.toLocaleString() +
                                    " Parquet features. Zoom in to load a smaller area.",
                                ),
                              (x = !0));
                            continue;
                          }
                          (s.features.length && p.addFeatures(s.features),
                            s.loadProperties &&
                              setTimeout(function () {
                                s.loadProperties().catch(function (e) {
                                  v ||
                                    (console.error(
                                      "Could not load Parquet feature attributes.",
                                      e,
                                    ),
                                    k(
                                      "Could not load Parquet attributes: " +
                                        e.message,
                                    ));
                                });
                              }, 0),
                            u.set("parquetLoadedCount", s.features.length),
                            u.set("parquetViewportLimited", !1),
                            u.set("parquetLoadError", null),
                            (x = !1));
                        } catch (e) {
                          o !== y ||
                            v ||
                            (p.clear(!0),
                            u.set("parquetLoadedCount", 0),
                            u.set("parquetLoadError", e.message),
                            console.error(
                              "Could not load Parquet features for the visible map area.",
                              e,
                            ),
                            k("Could not load Parquet features: " + e.message));
                        }
                      }
                      g = !1;
                    }
                  }
                  function C() {
                    if (!v) {
                      if (!u.getVisible())
                        return (
                          y++,
                          (h = !1),
                          p.clear(!0),
                          void u.set("parquetLoadedCount", 0)
                        );
                      (y++,
                        (h = !0),
                        b && clearTimeout(b),
                        (b = setTimeout(L, 120)));
                    }
                  }
                  function M() {
                    u.getVisible()
                      ? C()
                      : (y++,
                        (h = !1),
                        p.clear(!0),
                        u.set("parquetLoadedCount", 0));
                  }
                  function T() {
                    (S.clear(), C());
                  }
                  function A() {
                    (S.clear(), C());
                  }
                  return (
                    u.set("dataProjection", i),
                    u.set("parquetViewport", !0),
                    u.set("parquetRowCount", f),
                    u.set("parquetGeometryMetadata", o),
                    Array.isArray(o.bbox) &&
                      4 === o.bbox.length &&
                      (u.set("parquetBounds", o.bbox),
                      u.set("parquetBoundsProjection", i)),
                    ee(u, l, s, c, d),
                    map.on("moveend", C),
                    map.on("change:view", T),
                    u.on("change:visible", M),
                    u.on("change:dataProjection", A),
                    u.set("parquetRefresh", C),
                    u.set("parquetDispose", function () {
                      ((v = !0),
                        y++,
                        (h = !1),
                        b && clearTimeout(b),
                        w && clearTimeout(w),
                        map.un("moveend", C),
                        map.un("change:view", T),
                        u.un("change:visible", M),
                        u.un("change:dataProjection", A),
                        E.clear(),
                        S.clear(),
                        p.clear(!0));
                    }),
                    d || (w = setTimeout(C, 250)),
                    u
                  );
                })(c, l, d, f, g, h, u, t, r, n, i)
              );
            }
            if (!f && m > fe)
              throw new Error(
                "This Parquet table has " +
                  m.toLocaleString() +
                  " rows and no spatial geometry. Split it into smaller files before importing.",
              );
            var v = await c.parquet.parquetReadObjects({
              file: l,
              compressors: c.compressors,
            });
            !f &&
              v.length &&
              (f = Object.keys(v[0]).find(function (e) {
                return ye(v[0][e]);
              }));
            var y = [];
            if (f) {
              await A(u);
              var b = new ol.format.GeoJSON();
              v.forEach(function (e) {
                var t = e[f],
                  r = t && "Feature" === t.type ? t.geometry : t;
                if (ye(r)) {
                  var n = new ol.Feature({
                      geometry: b.readGeometry(r, {
                        dataProjection: u,
                        featureProjection: a,
                      }),
                    }),
                    o = {};
                  (Object.keys(e).forEach(function (t) {
                    t !== f && (o[t] = e[t]);
                  }),
                    n.setProperties(o),
                    y.push(n));
                }
              });
            }
            if (y.length) return te(y, t, r, u, n, i);
            var w = new ol.layer.Vector({
              source: new ol.source.Vector(),
              visible: !1,
            });
            return (
              w.set("tableRows", v),
              w.set("tableColumns", Object.keys(v[0] || {})),
              ee(w, t, r, n, i)
            );
          })(e, t, r, s, i),
          1);
    if (l.endsWith(".geojsonl.7z"))
      return await (async function (e, t, r, n, a) {
        var i = e;
        if ("string" == typeof e) {
          var l = await fetch(e);
          if (!l.ok) throw new Error("HTTP " + l.status);
          i = new File([await l.blob()], n.split("/").pop());
        }
        var s = await (async function () {
            be ||
              (be = (async function () {
                var e =
                    "https://cdn.jsdelivr.net/npm/libarchive.js@2.0.2/dist/",
                  t = await import(e + "libarchive.js"),
                  r = await Promise.all([
                    fetch(e + "worker-bundle.js"),
                    fetch(e + "libarchive.wasm"),
                  ]);
                if (!r[0].ok)
                  throw new Error(
                    "Could not load archive worker: HTTP " + r[0].status,
                  );
                if (!r[1].ok)
                  throw new Error(
                    "Could not load archive WASM: HTTP " + r[1].status,
                  );
                var n = await r[0].text(),
                  o = 'new URL("libarchive.wasm",import.meta.url).href';
                if (-1 === n.indexOf(o))
                  throw new Error(
                    "Could not locate the archive worker WASM URL.",
                  );
                return (
                  (xe = URL.createObjectURL(
                    new Blob([await r[1].arrayBuffer()], {
                      type: "application/wasm",
                    }),
                  )),
                  (n = n.replace(o, JSON.stringify(xe))),
                  (we = URL.createObjectURL(
                    new Blob([n], { type: "text/javascript" }),
                  )),
                  t.Archive.init({ workerUrl: we }),
                  t.Archive
                );
              })());
            try {
              return await be;
            } catch (e) {
              throw (
                (be = null),
                we && URL.revokeObjectURL(we),
                xe && URL.revokeObjectURL(xe),
                (we = null),
                (xe = null),
                e
              );
            }
          })(),
          c = await s.open(i);
        try {
          var d = (await c.getFilesArray()).filter(function (e) {
            return e.file && /\.geojsonl$/i.test(e.file.name);
          });
          if (!d.length)
            throw new Error("The 7z archive contains no .geojsonl files.");
          for (
            var p = 0, u = new ol.format.GeoJSON(), m = 0;
            m < d.length;
            m++
          ) {
            var f = await d[m].file.extract(),
              g = Ee(await f.text(), u, o),
              h = f.name.replace(/\.geojsonl$/i, ""),
              v = 1 === d.length ? t : t + " - " + h;
            vectorLayers.some(function (e) {
              return U(e) === v;
            }) || (te(g, v, r, o, n, !0), p++);
          }
          return (!a && p && (W(), H()), p);
        } finally {
          await c.close();
        }
      })(e, t, r, s, i);
    throw new Error("Unsupported layer file: " + n);
  }
  ((window.createLayerSwitcher = function () {}),
    (window.createBaseLayerControls = function () {
      H();
    }),
    (window.addOverlayToSwitcher = function () {
      (H(), F());
    }),
    (window.zoomToLayer = J),
    (window.moveLayerUp = function (e) {
      var t = vectorLayers.indexOf(e);
      t > 0 && D(t, t - 1);
    }),
    (window.moveLayerDown = function (e) {
      var t = vectorLayers.indexOf(e);
      t < vectorLayers.length - 1 && D(t, t + 1);
    }),
    (window.rebuildMapOrder = W),
    (window.rebuildLayerManager = H),
    (window.loadGeoJSON = $),
    (window.loadGISImportLayer = async function (e) {
      if (!(e instanceof File))
        throw new Error("The importer needs a local file.");
      var t = e.name,
        r = t.toLowerCase();
      if (!r.endsWith(".pmtiles") && !r.endsWith(".parquet"))
        throw new Error(
          "Only PMTiles and Parquet files can use this importer.",
        );
      var n = Q(t),
        o = new Set(vectorLayers);
      await Se(e, n, !0, "", !1);
      var a = vectorLayers.find(function (e) {
        return !o.has(e);
      });
      return a
        ? (a.set("file", t),
          a.set("imported", !0),
          a.set("importType", r.endsWith(".pmtiles") ? "PMTiles" : "Parquet"),
          a)
        : null;
    }),
    (window.lm3Refresh = H),
    (window.lm3AutoSave = F),
    (window.lm3ResetState = function () {
      if (confirm("Reset all auto-saved settings?")) {
        try {
          localStorage.removeItem(n);
        } catch (e) {}
        k("↺ Settings reset. Refresh to see defaults.");
      }
    }),
    (function () {
      var e = {
        id: "layers",
        name: "Layer Switcher",
        icon: "🗂️",
        selector: "#lm3-btn",
        defaults: { top: 78, right: 12 },
        visible: !0,
      };
      if (
        window.MapToolManager &&
        "function" == typeof window.MapToolManager.register
      )
        window.MapToolManager.register(e);
      else {
        ((window.MapToolRegistry = window.MapToolRegistry || []),
          window.MapToolRegistry.some(function (e) {
            return e && "layers" === e.id;
          }) || window.MapToolRegistry.push(e));
        var t = 0,
          r = setInterval(function () {
            (window.MapToolManager &&
              "function" == typeof window.MapToolManager.register &&
              (window.MapToolManager.register(e), clearInterval(r)),
              ++t > 20 && clearInterval(r));
          }, 500);
      }
    })(),
    H(),
    (async function () {
      var e = window.location.hostname.endsWith("github.io")
        ? await (async function () {
            try {
              var e = await fetch(
                "https://api.github.com/repos/gsaikiran11/GIS/contents/layers?ref=main",
              );
              if (!e.ok) throw new Error();
              return (await e.json())
                .filter(function (e) {
                  return "file" === e.type && K(e.name);
                })
                .map(function (e) {
                  return { name: e.name, url: e.download_url };
                });
            } catch (e) {
              return [];
            }
          })()
        : await (async function () {
            try {
              var e = await fetch("layers/");
              if (!e.ok) throw new Error();
              var t = await e.text(),
                r = new DOMParser().parseFromString(t, "text/html"),
                n = [];
              return (
                Array.from(r.querySelectorAll("a")).forEach(function (e) {
                  var t = e.getAttribute("href");
                  if (t) {
                    var r = new URL(
                        t,
                        new URL("layers/", window.location.href),
                      ),
                      o = decodeURIComponent(r.pathname.split("/").pop());
                    K(o) && n.push({ name: o, url: r.href });
                  }
                }),
                n
              );
            } catch (e) {
              return [];
            }
          })();
      for (var t of ((e = e.filter(function (e) {
        return !/^(?:APSAC_)?AP_Cadastrals\.(?:pmtiles|parquet)$/i.test(e.name);
      })).push({
        name: "APSAC_AP_Cadastrals.pmtiles",
        url: PMTILES_CADASTRAL_URL,
      }),
      e))
        try {
          await Se(t.url, Q(t.name), !1, t.name, !1);
        } catch (e) {
          (console.error("lm3: could not load server layer " + t.name, e),
            k("❌ Could not load " + t.name + ": " + e.message));
        }
      var r = await q();
      (r &&
        ((E.textContent = "📁 " + r.name),
        x.classList.add("show"),
        (w.disabled = !1),
        "granted" === (await r.queryPermission({ mode: "read" }))
          ? await V(r)
          : k("👉 Click '🔄 Reload' to re-enable folder")),
        z(),
        H());
      var n = vectorLayers.find(function (e) {
        if (Array.isArray(e.get("tableRows"))) return !1;
        if (e.get("pmtilesBounds")) return !0;
        var t = e.getSource();
        return (
          t && "function" == typeof t.getExtent && t.getExtent()[0] !== 1 / 0
        );
      });
      n && J(n);
    })(),
    console.log("🗂️ Layer Manager v3.8 — Polished + Handshake Enabled"));
})();
