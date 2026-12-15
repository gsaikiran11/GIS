(function () {
    "use strict";

    if (window.__WMS_TOPOLOGY_ERROR_TOOL__) return;
    window.__WMS_TOPOLOGY_ERROR_TOOL__ = true;
    window.topologyErrorToolActive = false;

    var CONFIG = {
        id: "topology-error-tool",
        name: "Topology Error Handler",
        buttonId: "wms-topology-button",
        panelId: "wms-topology-panel",
        defaults: { top: 496, left: 64 }
    };
    var JSTS_URLS = [
        "https://cdn.jsdelivr.net/npm/jsts@2.12.1/dist/jsts.min.js",
        "https://unpkg.com/jsts@2.12.1/dist/jsts.min.js"
    ];
    var ICONS = {
        analyze: '<svg viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.5"/><path d="m16 16 5 5M8 10.8h5.6M10.8 8v5.6"/></svg>',
        clean: '<svg viewBox="0 0 24 24"><path d="M4 20h16M7 16l8-8 3 3-8 8H7zM14 5l2-2 4 4-2 2M5 8l1-3 3 1M18 15l2 1-1 2"/></svg>',
        suggest: '<svg viewBox="0 0 24 24"><path d="m12 3 1.6 5.4L19 10l-5.4 1.6L12 17l-1.6-5.4L5 10l5.4-1.6L12 3zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/></svg>',
        edit: '<svg viewBox="0 0 24 24"><path d="m4 16.5-.8 4.3 4.3-.8L19 8.5 15.5 5 4 16.5zM13.8 6.7l3.5 3.5M4 21h16"/></svg>',
        move: '<svg viewBox="0 0 24 24"><path d="M12 2v20M2 12h20M12 2l-3 3m3-3 3 3m-3 17-3-3m3 3 3-3M2 12l3-3m-3 3 3 3m17-3-3-3m3 3-3 3"/></svg>',
        vertex: '<svg viewBox="0 0 24 24"><path d="m4 18 5-12 6 8 5-9"/><circle cx="4" cy="18" r="2"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="14" r="2"/><circle cx="20" cy="5" r="2"/></svg>',
        polygon: '<svg viewBox="0 0 24 24"><path d="m12 3 9 6-3 11H6L3 9l9-6z"/></svg>',
        split: '<svg viewBox="0 0 24 24"><path d="M4 4 20 20M20 4 4 20M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5"/></svg>',
        merge: '<svg viewBox="0 0 24 24"><path d="M4 4h6v6H4zM14 14h6v6h-6zM7 10v4a4 4 0 0 0 4 4h3m-3-3 3 3-3 3"/></svg>',
        snap: '<svg viewBox="0 0 24 24"><path d="M7 3v6a5 5 0 0 0 10 0V3M7 6H4v3a8 8 0 0 0 16 0V6h-3M12 14v7m-4 0h8"/></svg>',
        remove: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v7m4-7v7M6 7l1 14h10l1-14M9 7V4h6v3"/></svg>',
        undo: '<svg viewBox="0 0 24 24"><path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6"/></svg>',
        redo: '<svg viewBox="0 0 24 24"><path d="m15 7 5 5-5 5m5-5H10a6 6 0 0 0-6 6"/></svg>',
        previous: '<svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>',
        next: '<svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg>',
        download: '<svg viewBox="0 0 24 24"><path d="M12 3v12m0 0 5-5m-5 5-5-5M4 17v4h16v-4"/></svg>',
        save: '<svg viewBox="0 0 24 24"><path d="m4 12 5 5L20 6"/></svg>',
        cancel: '<svg viewBox="0 0 24 24"><path d="m5 5 14 14M19 5 5 19"/></svg>',
        close: '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>'
    };

    var mapRef = null;
    var button = null;
    var panel = null;
    var layerSelect = null;
    var thresholdInput = null;
    var toleranceInput = null;
    var statusEl = null;
    var resultsEl = null;
    var countEl = null;
    var removeAllErrorsButton = null;
    var downloadButton = null;
    var undoPanelButton = null;
    var progressEl = null;
    var typeCheckboxes = [];
    var thresholdField = null;
    var toleranceField = null;
    var completedCount = 0;
    var analysisCurrent = false;
    var totalIssueCount = 0;
    var progressContext = null;
    var featureIdentity = new WeakMap();
    var nextFeatureIdentity = 1;
    var actionBar = null;
    var editorBar = null;
    var suggestionBar = null;
    var gapSelectionInteraction = null;
    var gapExpansionFeature = null;
    var vectorLayers = [];
    var currentLayer = null;
    var errors = [];
    var selectedError = null;
    var advanceAfterAnalysis = false;
    var lastAttemptedIssue = null;
    var committedUndo = [];
    var highlightLayer = null;
    var highlightSource = null;
    var vertexGuideLayer = null;
    var vertexGuideSource = null;
    var vertexDeleteMode = false;
    var editSession = null;
    var selectionInteraction = null;
    var modeInteractions = [];
    var snapInteraction = null;
    var modifyStartState = null;
    var jstsReader = null;
    var jstsWriter = null;
    var busy = false;
    var originalLayerVisibility = null;
    var savedCorrectionLayer = null;
    var popupStateObserver = null;

    function syncPopupBlocking() {
        var active = [panel, actionBar, suggestionBar, editorBar].some(function (element) {
            return element && element.classList.contains("open");
        });
        window.topologyErrorToolActive = active;
        if (active && typeof window.closeFeaturePopup === "function") window.closeFeaturePopup();
    }

    function observePopupBlocking() {
        if (popupStateObserver) return;
        popupStateObserver = new MutationObserver(syncPopupBlocking);
        [panel, actionBar, suggestionBar, editorBar].forEach(function (element) {
            if (element) popupStateObserver.observe(element, { attributes: true, attributeFilter: ["class"] });
        });
        syncPopupBlocking();
    }

    function getMap() {
        if (mapRef) return mapRef;
        if (typeof map !== "undefined" && map && typeof map.getLayers === "function") return (mapRef = map);
        if (window.map && typeof window.map.getLayers === "function") return (mapRef = window.map);
        if (window.map_1 && typeof window.map_1.getLayers === "function") return (mapRef = window.map_1);
        return null;
    }

    function createButton(icon, title, className) {
        var el = document.createElement("button");
        el.type = "button";
        el.className = className || "wte-icon";
        el.innerHTML = ICONS[icon];
        el.title = title;
        el.setAttribute("aria-label", title);
        return el;
    }

    function loadJSTS() {
        if (window.jsts) return Promise.resolve(window.jsts);
        if (window.__WMS_JSTS_PROMISE__) return window.__WMS_JSTS_PROMISE__;
        window.__WMS_JSTS_PROMISE__ = new Promise(function (resolve, reject) {
            var index = 0;
            function tryNext(lastError) {
                if (window.jsts) return resolve(window.jsts);
                if (index >= JSTS_URLS.length) {
                    window.__WMS_JSTS_PROMISE__ = null;
                    return reject(lastError || new Error("The topology geometry engine could not be loaded."));
                }
                var script = document.createElement("script");
                script.src = JSTS_URLS[index++];
                script.async = true;
                script.onload = function () {
                    if (window.jsts) resolve(window.jsts);
                    else tryNext(new Error("The topology geometry engine did not initialize."));
                };
                script.onerror = function () {
                    script.remove();
                    tryNext(new Error("Could not load the topology geometry engine."));
                };
                document.head.appendChild(script);
            }
            tryNext();
        });
        return window.__WMS_JSTS_PROMISE__;
    }

    function collectVectorLayers(group, output) {
        if (!group || typeof group.getLayers !== "function") return;
        group.getLayers().forEach(function (layer) {
            if (layer === highlightLayer) return;
            if (layer && typeof layer.getLayers === "function") {
                collectVectorLayers(layer, output);
                return;
            }
            var source = layer && typeof layer.getSource === "function" ? layer.getSource() : null;
            if (source && typeof source.getFeatures === "function") output.push(layer);
        });
    }

    function layerLabel(layer, index) {
        return layer.get("title") || layer.get("name") || layer.get("file") || ("Vector layer " + (index + 1));
    }

    function refreshLayerChoices() {
        var map = getMap();
        vectorLayers = [];
        if (map) collectVectorLayers(map, vectorLayers);
        fillSelect(layerSelect, vectorLayers);
        if (vectorLayers.length && layerSelect.value === "") layerSelect.value = "0";
        updateSelectedLayers();
    }

    function fillSelect(select, layers) {
        var previous = select.value;
        select.innerHTML = "";
        var first = document.createElement("option");
        first.value = "-1";
        first.textContent = "Select vector layer";
        select.appendChild(first);
        layers.forEach(function (layer, index) {
            var option = document.createElement("option");
            option.value = String(index);
            option.textContent = layerLabel(layer, index);
            select.appendChild(option);
        });
        if (previous !== "" && Number(previous) >= 0 && Number(previous) < layers.length) select.value = previous;
        else select.value = first.value;
    }

    function updateSelectedLayers() {
        currentLayer = layerSelect && Number(layerSelect.value) >= 0 ? vectorLayers[Number(layerSelect.value)] : null;
    }

    function isErrorTypeChecked(type) {
        return typeCheckboxes.some(function (checkbox) {
            return checkbox.checked && checkbox.value === type;
        });
    }

    function objectIdentity(object) {
        if (!object || (typeof object !== "object" && typeof object !== "function")) return String(object);
        if (!featureIdentity.has(object)) featureIdentity.set(object, nextFeatureIdentity++);
        return "object-" + featureIdentity.get(object);
    }

    function issueSnapshot(error) {
        var features = (error.features || []).slice();
        var featureKeys = features.map(objectIdentity).sort();
        var extent = error.geometry && error.geometry.getExtent ? error.geometry.getExtent() : [];
        var key = error.type + ":" + (featureKeys.length ? featureKeys.join(",") : extent.map(function (value) {
            return Number(value).toFixed(6);
        }).join(","));
        if (error.type === "dangle") key += ":" + extent.map(function (value) { return Number(value).toFixed(6); }).join(",");
        return { key: key, type: error.type, features: features, extent: extent.slice() };
    }

    function sameIssue(snapshot, error) {
        if (!snapshot || !error || snapshot.type !== error.type) return false;
        var candidateFeatures = error.features || [];
        if (snapshot.features.length || candidateFeatures.length) {
            if (snapshot.features.length !== candidateFeatures.length) return false;
            var expected = snapshot.features.map(objectIdentity).sort();
            var actual = candidateFeatures.map(objectIdentity).sort();
            if (!expected.every(function (key, index) { return key === actual[index]; })) return false;
            if (snapshot.type === "dangle" && snapshot.extent.length === 4 && error.geometry && error.geometry.getExtent) {
                var endpoint = error.geometry.getExtent();
                var distance = Math.hypot(snapshot.extent[0] - endpoint[0], snapshot.extent[1] - endpoint[1]);
                var tolerance = Number(toleranceInput && toleranceInput.value);
                return distance <= (Number.isFinite(tolerance) && tolerance > 0 ? tolerance : 0.01);
            }
            return true;
        }
        var currentExtent = error.geometry && error.geometry.getExtent ? error.geometry.getExtent() : [];
        if (snapshot.extent.length !== 4 || currentExtent.length !== 4) return snapshot.key === issueSnapshot(error).key;
        var width = Math.max(0, Math.min(snapshot.extent[2], currentExtent[2]) - Math.max(snapshot.extent[0], currentExtent[0]));
        var height = Math.max(0, Math.min(snapshot.extent[3], currentExtent[3]) - Math.max(snapshot.extent[1], currentExtent[1]));
        return width * height > 0;
    }

    function activeProgressContext() {
        return [objectIdentity(currentLayer),
            typeCheckboxes.filter(function (checkbox) { return checkbox.checked; }).map(function (checkbox) { return checkbox.value; }).sort().join(","),
            thresholdInput && thresholdInput.value, toleranceInput && toleranceInput.value].join("|");
    }

    function recomputeProgress() {
        var source = currentLayer && currentLayer.getSource();
        var records = new Map();
        committedUndo.forEach(function (commit) {
            if (commit.source !== source) return;
            (commit.issues || []).forEach(function (issue) {
                if (isErrorTypeChecked(issue.type) && !records.has(issue.key)) records.set(issue.key, issue);
            });
        });
        completedCount = 0;
        records.forEach(function (issue) {
            if (!errors.some(function (error) { return sameIssue(issue, error); })) completedCount++;
        });
        var context = activeProgressContext();
        if (context !== progressContext) {
            progressContext = context;
            totalIssueCount = completedCount + errors.length;
        } else {
            totalIssueCount = Math.max(totalIssueCount, completedCount + errors.length);
        }
    }

    function progressText() {
        return completedCount + " corrected | " + errors.length + " pending of " + totalIssueCount;
    }

    function updateThresholdVisibility() {
        var showSliverSettings = isErrorTypeChecked("sliver");
        if (thresholdField) thresholdField.style.display = showSliverSettings ? "" : "none";
        if (toleranceField) toleranceField.style.display = showSliverSettings ? "" : "none";
        updateAutoButtonVisibility();
    }

    function updateAutoButtonVisibility() {
        if (removeAllErrorsButton) {
            removeAllErrorsButton.style.display = errors.length ? "" : "none";
            removeAllErrorsButton.disabled = !errors.length;
        }
    }

    function injectCSS() {
        if (document.getElementById("wms-topology-css")) return;
        var style = document.createElement("style");
        style.id = "wms-topology-css";
        style.textContent = `
#${CONFIG.buttonId}{position:fixed;top:${CONFIG.defaults.top}px;left:${CONFIG.defaults.left}px;width:40px;height:40px;z-index:18400;display:flex;align-items:center;justify-content:center;padding:0;border:1px solid var(--ui-border,#d7dce3);border-radius:7px;background:var(--ui-bg,#fff);color:var(--ui-text,#1d2430);box-shadow:0 1px 4px rgba(16,24,40,.16);font-size:18px;cursor:pointer}
#${CONFIG.buttonId}:hover,#${CONFIG.buttonId}.is-open{border-color:var(--ui-accent,#1f6feb);background:var(--ui-bg-hover,#eef1f5)}
#${CONFIG.panelId}{position:fixed;top:${CONFIG.defaults.top}px;left:60px;width:min(470px,calc(100vw - 76px));max-height:calc(100dvh - 16px);box-sizing:border-box;z-index:55100;display:none;flex-direction:column;overflow:hidden;background:var(--ui-bg,#fff);color:var(--ui-text,#1d2430);border:1px solid var(--ui-border,#d7dce3);border-radius:11px;box-shadow:0 10px 40px rgba(0,0,0,.25);font:12px/1.45 var(--ui-font,"Segoe UI",Roboto,system-ui,sans-serif)}
#${CONFIG.panelId}.open{display:flex}
#${CONFIG.panelId} *{box-sizing:border-box}
.wte-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;background:linear-gradient(135deg,#7c2d12,#c2410c);color:#fff;flex-shrink:0}
.wte-title{font-size:14px;font-weight:700}.wte-sub{font-size:10px;opacity:.85}
.wte-body{padding:12px;overflow:auto;min-height:0}
.wte-fields{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.wte-check-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:8px;border:1px solid var(--ui-border,#d7dce3);border-radius:8px;background:var(--ui-bg-subtle,#f8fafc)}
.wte-check-grid label{display:flex;align-items:center;gap:7px;min-height:30px;padding:5px 7px;border:1px solid transparent;border-radius:6px;background:var(--ui-bg,#fff);color:var(--ui-text,#1d2430);font-size:11px;font-weight:500;cursor:pointer;transition:background .15s,border-color .15s,color .15s}
.wte-check-grid label:hover{border-color:var(--ui-border,#d7dce3);background:var(--ui-bg-hover,#eef1f5)}
.wte-check-grid label:has(input:checked){border-color:color-mix(in srgb,var(--ui-accent,#1f6feb) 28%,transparent);background:color-mix(in srgb,var(--ui-accent,#1f6feb) 8%,var(--ui-bg,#fff));color:var(--ui-accent,#1f6feb)}
.wte-check-grid input[type=checkbox]{appearance:auto;width:14px;height:14px;min-width:14px;min-height:14px;margin:0;padding:0;border:0;accent-color:var(--ui-accent,#1f6feb);cursor:pointer}
.wte-check-grid input[type=checkbox]:focus-visible{outline:2px solid var(--ui-accent,#1f6feb);outline-offset:2px}
.wte-field{display:flex;flex-direction:column;gap:4px;min-width:0}.wte-field.wide{grid-column:1/-1}
.wte-field label{font-size:10px;font-weight:700;color:var(--ui-text-muted,#687386)}
.wte-field select,.wte-field input{width:100%;min-height:34px;padding:6px 8px;border:1px solid var(--ui-border,#d7dce3);border-radius:6px;background:var(--ui-bg,#fff);color:var(--ui-text,#1d2430);font:inherit}
.wte-actions{display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin-top:9px}
.wte-download-button{display:inline-flex;align-items:center;gap:7px;flex:0 0 auto;width:auto;padding:0 11px;font-weight:700}
.wte-icon.wte-download-button{width:auto;padding:0 11px}
#wte-main-actions .wte-icon.wte-download-button{flex:0 0 100%;width:100%;min-height:36px;justify-content:center;white-space:nowrap}
.wte-download-button svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.wte-choice{min-width:150px;max-width:min(280px,60vw);min-height:34px;padding:5px 8px;border:1px solid var(--ui-border,#d7dce3);border-radius:6px;background:var(--ui-bg,#fff);color:var(--ui-text,#1d2430);font:inherit}
.wte-crs-backdrop{position:fixed;inset:0;z-index:60000;display:grid;place-items:center;padding:16px;background:rgba(15,23,42,.48)}
.wte-crs-dialog{width:min(380px,100%);padding:18px;border:1px solid var(--ui-border,#d7dce3);border-radius:10px;background:var(--ui-bg,#fff);color:var(--ui-text,#1d2430);box-shadow:0 12px 36px rgba(0,0,0,.3);font:13px/1.4 system-ui,sans-serif}
.wte-crs-dialog h3{margin:0 0 6px;font-size:16px}.wte-crs-dialog p{margin:0 0 12px;color:var(--ui-text-muted,#687386)}
.wte-crs-dialog select{box-sizing:border-box;width:100%;min-height:38px;padding:7px;border:1px solid var(--ui-border,#d7dce3);border-radius:6px;background:var(--ui-bg,#fff);color:var(--ui-text,#1d2430);font:inherit}
.wte-crs-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:14px}.wte-crs-actions button{min-height:34px;padding:6px 12px;border:1px solid var(--ui-border,#d7dce3);border-radius:6px;background:var(--ui-bg,#fff);color:var(--ui-text,#1d2430);font:inherit;font-weight:600;cursor:pointer}.wte-crs-actions button.primary{background:var(--ui-accent,#1f6feb);border-color:var(--ui-accent,#1f6feb);color:#fff}
.wte-map-prompt{max-width:min(340px,55vw);padding:5px 8px;border-radius:6px;background:var(--ui-bg-subtle,#f5f7fa);font-size:11px}
.wte-icon{display:inline-flex;align-items:center;justify-content:center;flex:0 0 36px;width:36px;height:36px;padding:0;border:1px solid var(--ui-border,#d7dce3);border-radius:7px;background:var(--ui-bg,#fff);color:var(--ui-text,#1d2430);cursor:pointer}
.wte-icon svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.wte-icon:hover:not(:disabled){border-color:var(--ui-accent,#1f6feb);background:var(--ui-bg-hover,#eef1f5)}
.wte-icon.active{border-color:var(--ui-accent,#1f6feb);background:var(--ui-bg-hover,#eef1f5);color:var(--ui-accent,#1f6feb)}
.wte-icon:disabled{opacity:.42;cursor:not-allowed}
.wte-primary{background:var(--ui-accent,#1f6feb);border-color:var(--ui-accent,#1f6feb);color:#fff}
.wte-status{margin-top:8px;padding:8px;border-radius:6px;background:var(--ui-bg-subtle,#f5f7fa);overflow-wrap:anywhere;white-space:pre-wrap}
.wte-count{margin:8px 0 4px;font-size:11px;font-weight:700}
.wte-progress{padding:3px 8px;white-space:nowrap;font-size:11px;font-weight:700;color:var(--ui-text,#1d2430)}
.wte-progress{padding:3px 8px;white-space:nowrap;font-size:11px;font-weight:700;color:var(--ui-text,#1d2430)}
.wte-list{max-height:min(42vh,360px);overflow:auto;border:1px solid var(--ui-border,#d7dce3);border-radius:7px}
.wte-error{display:flex;width:100%;align-items:center;gap:8px;padding:8px;border:0;border-bottom:1px solid var(--ui-border-soft,#e9edf2);background:transparent;color:var(--ui-text,#1d2430);text-align:left;cursor:pointer}
.wte-error:last-child{border-bottom:0}.wte-error:hover{background:var(--ui-bg-hover,#eef1f5)}
.wte-error-icon{flex:0 0 22px;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:#fee2e2;color:#991b1b;font-weight:800}
.wte-error-text{min-width:0;overflow-wrap:anywhere}.wte-error-sub{display:block;color:var(--ui-text-muted,#687386);font-size:10px}
.wte-empty{padding:12px;color:var(--ui-text-muted,#687386);text-align:center}
#wms-topology-actions,#wms-topology-editor,#wms-topology-suggestion{position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:55200;display:none;align-items:center;gap:6px;max-width:calc(100vw - 16px);padding:5px;border:1px solid var(--ui-border,#d7dce3);border-radius:9px;background:var(--ui-bg,#fff);box-shadow:0 5px 20px rgba(0,0,0,.25)}
#wms-topology-actions.open,#wms-topology-editor.open,#wms-topology-suggestion.open{display:flex}
#wms-topology-actions{overflow-x:auto}
#wms-topology-editor{overflow-x:auto;justify-content:flex-start}
.wte-toolbar-separator{width:1px;height:25px;background:var(--ui-border,#d7dce3);flex:0 0 1px}
.wte-suggestion-text{max-width:min(360px,55vw);padding:0 5px;font-size:11px;line-height:1.3}
@media(max-width:600px){#${CONFIG.buttonId}{top:496px;left:64px}#${CONFIG.panelId}{top:8px;left:8px;width:calc(100vw - 16px);max-height:calc(100dvh - 16px)}.wte-fields{grid-template-columns:1fr}.wte-field.wide{grid-column:auto}.wte-list{max-height:36vh}.wte-suggestion-text{max-width:52vw}.wte-check-grid{grid-template-columns:1fr 1fr}}
`;
        document.head.appendChild(style);
    }

    function createUI() {
        if (document.getElementById(CONFIG.buttonId)) return;
        button = document.createElement("button");
        button.id = CONFIG.buttonId;
        button.type = "button";
        button.title = CONFIG.name;
        button.setAttribute("aria-label", CONFIG.name);
        button.textContent = "⚠️";
        document.body.appendChild(button);

        panel = document.createElement("section");
        panel.id = CONFIG.panelId;
        panel.innerHTML = `
          <div class="wte-head"><div><div class="wte-title">Topology Error Handler</div><div class="wte-sub">ANALYZE · REVIEW · REPAIR</div></div></div>
          <div class="wte-body">
            <div class="wte-fields">
              <div class="wte-field wide"><label for="wte-layer">Vector layer</label><select id="wte-layer"></select></div>
              <div class="wte-field wide"><label>Types of errors to check</label><div class="wte-check-grid" id="wte-error-types">
                <label><input type="checkbox" value="gap"> Gaps</label>
                <label><input type="checkbox" value="overlap"> Overlaps</label>
                <label><input type="checkbox" value="multipart"> Multipart geometry</label>
                <label><input type="checkbox" value="duplicate"> Duplicates</label>
                <label><input type="checkbox" value="sliver"> Sliver polygons</label>
                <label><input type="checkbox" value="invalid"> Invalid geometry</label>
                <label><input type="checkbox" value="dangle"> Dangling lines</label>
              </div></div>
              <div class="wte-field" id="wte-threshold-field"><label for="wte-threshold">Sliver area threshold (<span id="wte-area-unit">map units^2</span>)</label><input id="wte-threshold" type="number" min="0" step="0.1" value="1" title="Polygons at or below this area are reported as slivers."></div>
              <div class="wte-field" id="wte-tolerance-field"><label for="wte-tolerance">Line connection tolerance (<span id="wte-distance-unit">map units</span>)</label><input id="wte-tolerance" type="number" min="0" step="0.01" value="0.5"></div>
            </div>
            <div class="wte-actions" id="wte-main-actions"></div>
            <div class="wte-status" aria-live="polite">Choose a vector layer to inspect.</div>
            <div class="wte-count"></div>
            <div class="wte-list"></div>
          </div>`;
        document.body.appendChild(panel);
        actionBar = document.createElement("div");
        actionBar.id = "wms-topology-actions";
        var previousIssueButton = createButton("previous", "Previous issue");
        previousIssueButton.dataset.action = "previous";
        var nextIssueButton = createButton("next", "Next issue");
        nextIssueButton.dataset.action = "next";
        progressEl = document.createElement("span");
        progressEl.className = "wte-progress";
        var undoSavedButton = createButton("undo", "Undo the last saved correction");
        undoSavedButton.dataset.action = "undo-saved";
        var suggestButton = createButton("suggest", "Show repair options");
        suggestButton.dataset.action = "suggest";
        var manualButton = createButton("edit", "Manual correction");
        manualButton.dataset.action = "manual";
        var finishReviewButton = createButton("close", "Finish reviewing and return to the panel");
        finishReviewButton.dataset.action = "finish";
        finishReviewButton.appendChild(document.createTextNode("Finish"));
        finishReviewButton.classList.add("wte-download-button");
        actionBar.append(previousIssueButton, nextIssueButton, progressEl, undoSavedButton, suggestButton, manualButton, finishReviewButton);
        document.body.appendChild(actionBar);

        editorBar = document.createElement("div");
        editorBar.id = "wms-topology-editor";
        document.body.appendChild(editorBar);
        suggestionBar = document.createElement("div");
        suggestionBar.id = "wms-topology-suggestion";
        document.body.appendChild(suggestionBar);

        layerSelect = panel.querySelector("#wte-layer");
        thresholdInput = panel.querySelector("#wte-threshold");
        toleranceInput = panel.querySelector("#wte-tolerance");
        thresholdField = panel.querySelector("#wte-threshold-field");
        toleranceField = panel.querySelector("#wte-tolerance-field");
        typeCheckboxes = Array.from(panel.querySelectorAll("#wte-error-types input[type=checkbox]"));
        var multipartCheckbox = typeCheckboxes.find(function (checkbox) { return checkbox.value === "multipart"; });
        if (multipartCheckbox) multipartCheckbox.checked = true;
        var units = getUnitsLabel();
        panel.querySelector("#wte-area-unit").textContent = units.area;
        panel.querySelector("#wte-distance-unit").textContent = units.distance;
        statusEl = panel.querySelector(".wte-status");
        resultsEl = panel.querySelector(".wte-list");
        countEl = panel.querySelector(".wte-count");
        removeAllErrorsButton = createButton("clean", "Automatically resolve all detected errors using safe defaults", "wte-icon wte-primary wte-download-button");
        removeAllErrorsButton.appendChild(document.createTextNode("Remove all errors automatically"));
        removeAllErrorsButton.style.display = "none";
        var analyzeButton = createButton("analyze", "Analyze selected layer", "wte-icon wte-primary");
        var refreshButton = createButton("undo", "Refresh layer list");
        undoPanelButton = createButton("undo", "Undo the last saved correction");
        undoPanelButton.disabled = true;
        downloadButton = createButton("download", "Download the latest saved corrections", "wte-icon wte-primary wte-download-button");
        downloadButton.appendChild(document.createTextNode("Download corrected layer"));
        downloadButton.disabled = true;
        panel.querySelector("#wte-main-actions").append(analyzeButton, removeAllErrorsButton, refreshButton, undoPanelButton, downloadButton);
        button.addEventListener("click", togglePanel);
        layerSelect.addEventListener("change", function () {
            updateSelectedLayers();
            clearResults();
        });
        thresholdInput.addEventListener("change", clearResults);
        toleranceInput.addEventListener("change", clearResults);
        typeCheckboxes.forEach(function (checkbox) {
            checkbox.addEventListener("change", function () {
                updateThresholdVisibility();
                clearResults();
                setStatus("Error types changed. Click Analyze to check the selected types.");
            });
        });
        analyzeButton.addEventListener("click", analyzeLayer);
        removeAllErrorsButton.addEventListener("click", function () { autoCorrectSelectedErrors(true); });
        refreshButton.addEventListener("click", refreshLayerChoices);
        undoPanelButton.addEventListener("click", undoLastCommittedCorrection);
        downloadButton.addEventListener("click", function () {
            if (savedCorrectionLayer) showCrsDialog(savedCorrectionLayer);
        });
        previousIssueButton.addEventListener("click", function () { navigateIssue(-1); });
        nextIssueButton.addEventListener("click", function () { navigateIssue(1); });
        undoSavedButton.addEventListener("click", undoLastCommittedCorrection);
        suggestButton.addEventListener("click", suggestAutoCorrection);
        manualButton.addEventListener("click", startManualCorrection);
        finishReviewButton.addEventListener("click", finishReview);
        document.addEventListener("keydown", function (event) {
            if (event.key !== "Escape") return;
            event.preventDefault();
            if (suggestionBar.classList.contains("open")) {
                stopGapPolygonSelection();
                suggestionBar.classList.remove("open");
                actionBar.classList.add("open");
                return;
            }
            if (!panel.classList.contains("open")) return;
            if (editSession) cancelEdit();
            else closePanel();
        });
        document.addEventListener("maptool:editmode", closePanel);
        document.addEventListener("maptool:deactivate", function (event) {
            if (!event.detail || event.detail.id !== CONFIG.id) return;
            if (editSession) cancelEdit();
            closePanel();
        });
        window.addEventListener("resize", positionPanel);
        refreshLayerChoices();
        updateThresholdVisibility();
        observePopupBlocking();
    }

    function setStatus(message) {
        if (statusEl) statusEl.textContent = message;
        positionPanel();
    }

    function positionPanel() {
        if (!panel || !panel.classList.contains("open")) return;
        if (window.MapToolManager && typeof window.MapToolManager.layoutPanels === "function") {
            window.MapToolManager.layoutPanels();
            return;
        }
        var preferredTop = window.matchMedia("(max-width: 600px)").matches ? 8 : CONFIG.defaults.top;
        var maxTop = Math.max(8, window.innerHeight - panel.getBoundingClientRect().height - 8);
        panel.style.top = Math.min(preferredTop, maxTop) + "px";
    }

    function togglePanel() {
        if (!panel) return;
        // The panel manager keeps minimized panels logically open. Restore it
        // on a second tool-button click instead of toggling it closed.
        if (panel.classList.contains("tm-panel-minimized")) {
            panel.classList.remove("tm-panel-minimized");
            if (panel.classList.contains("open")) {
                if (window.MapToolManager && window.MapToolManager.layoutPanels) {
                    window.MapToolManager.layoutPanels();
                }
                return;
            }
        }
        if (!panel.classList.contains("open") && suggestionBar && suggestionBar.classList.contains("open")) {
            stopGapPolygonSelection();
            suggestionBar.classList.remove("open");
            actionBar.classList.add("open");
        }
        if (panel.classList.contains("open")) closePanel();
        else {
            refreshLayerChoices();
            panel.classList.add("open");
            button.classList.add("is-open");
            positionPanel();
        }
    }

    function closePanel() {
        stopGapPolygonSelection();
        if (panel) {
            panel.classList.remove("open");
            panel.style.top = "";
        }
        if (button) button.classList.remove("is-open");
    }

    function clearResults() {
        errors = [];
        selectedError = null;
        analysisCurrent = false;
        resultsEl.innerHTML = "";
        countEl.textContent = "";
        updateAutoButtonVisibility();
        if (progressEl) progressEl.textContent = completedCount + " corrected | analysis needed";
        updateReviewControls();
        clearHighlight();
    }

    function projectionCode() {
        var map = getMap();
        var projection = map && map.getView().getProjection();
        return projection ? projection.getCode() : "EPSG:3857";
    }

    function getUnitsLabel() {
        var projection = ol.proj.get(projectionCode());
        var units = projection && projection.getUnits();
        if (units === "m") return { area: "m²", distance: "m" };
        if (units === "ft") return { area: "ft²", distance: "ft" };
        return { area: "map units²", distance: "map units" };
    }

    function featureIdentifier(feature, index) {
        var id = feature.getId();
        if (id !== undefined && id !== null) return String(id);
        var properties = feature.getProperties();
        var candidates = ["Survey_No_", "survey_no", "OBJECTID", "FID", "id", "ID"];
        for (var i = 0; i < candidates.length; i++) {
            if (properties[candidates[i]] !== undefined && properties[candidates[i]] !== null && properties[candidates[i]] !== "") {
                return String(properties[candidates[i]]);
            }
        }
        return "#" + (index + 1);
    }

    function addError(list, type, title, details, features, geometry, area, indexes) {
        if (!geometry) return;
        list.push({
            id: "topo-" + list.length,
            type: type,
            title: title,
            details: details || "",
            features: (features || []).filter(Boolean),
            geometry: geometry,
            area: Number.isFinite(area) ? area : null,
            indexes: indexes || []
        });
    }

    function isPolygonType(type) {
        return type === "Polygon" || type === "MultiPolygon";
    }

    function isLineType(type) {
        return type === "LineString" || type === "MultiLineString";
    }

    function multiGeometryPartCount(geometry, type) {
        if (!geometry || type.indexOf("Multi") !== 0) return 0;
        var coordinates = geometry.getCoordinates && geometry.getCoordinates();
        if (Array.isArray(coordinates)) return coordinates.length;
        var parts = geometry.getGeometries && geometry.getGeometries();
        return Array.isArray(parts) ? parts.length : 0;
    }

    function fromOlGeometry(geometry, reader) {
        var format = new ol.format.GeoJSON();
        return reader.read(format.writeGeometryObject(geometry, {
            featureProjection: projectionCode(),
            dataProjection: projectionCode()
        }));
    }

    function toOlGeometry(geometry) {
        var format = new ol.format.GeoJSON();
        return format.readGeometry(jstsWriter.write(geometry), {
            dataProjection: projectionCode(),
            featureProjection: projectionCode()
        });
    }

    function geometryParts(geometry, targetType) {
        var parts = [];
        var type = geometry.getGeometryType();
        if (type === targetType) return [geometry];
        if (type === "GeometryCollection" || type.indexOf("Multi") === 0) {
            for (var i = 0; i < geometry.getNumGeometries(); i++) {
                parts = parts.concat(geometryParts(geometry.getGeometryN(i), targetType));
            }
        }
        return parts;
    }

    function unionGeometries(geometries) {
        if (!geometries.length) return null;
        if (geometries.length === 1) return geometries[0];
        var collection = jstsReader.read({
            type: "GeometryCollection",
            geometries: geometries.map(function (geometry) { return jstsWriter.write(geometry); })
        });
        return window.jsts.operation.union.UnaryUnionOp.union(collection);
    }

    function analyzeLayer() {
        if (busy) return;
        refreshLayerChoices();
        if (!currentLayer) {
            setStatus("Select a vector layer first.");
            return;
        }
        if (!typeCheckboxes.some(function (checkbox) { return checkbox.checked; })) {
            clearResults();
            setStatus("Select at least one error type to check.");
            return;
        }
        var source = currentLayer.getSource();
        var sourceFeatures = source.getFeatures();
        var sourceFeatureOrder = currentLayer.get("sourceFeatureOrder");
        if (sourceFeatureOrder && sourceFeatures.every(function (feature) {
            return sourceFeatureOrder.has(feature);
        })) {
            sourceFeatures.sort(function (a, b) {
                return sourceFeatureOrder.get(a) - sourceFeatureOrder.get(b);
            });
        } else if (sourceFeatures.every(function (feature) {
            return Number.isInteger(Number(feature.getId()));
        })) {
            sourceFeatures.sort(function (a, b) {
                return Number(a.getId()) - Number(b.getId());
            });
        }
        if (!sourceFeatures.length) {
            errors = [];
            analysisCurrent = true;
            recomputeProgress();
            renderErrors({}, 0, []);
            setStatus("The selected layer contains no features.");
            return;
        }
        var sliverSettingsEnabled = isErrorTypeChecked("sliver");
        var threshold = sliverSettingsEnabled ? Number(thresholdInput.value) : 1;
        var tolerance = sliverSettingsEnabled ? Number(toleranceInput.value) : 0.5;
        if (sliverSettingsEnabled && (!Number.isFinite(threshold) || threshold < 0 || !Number.isFinite(tolerance) || tolerance < 0)) {
            setStatus("Enter non-negative values for the area threshold and connection tolerance.");
            return;
        }
        busy = true;
        clearResults();
        setStatus("Loading topology engine…");
        loadJSTS().then(function (engine) {
            window.jsts = engine;
            jstsReader = new engine.io.GeoJSONReader();
            jstsWriter = new engine.io.GeoJSONWriter();
            setStatus("Checking " + sourceFeatures.length + " feature(s)…");
            window.setTimeout(function () {
                try {
                    runAnalysis(sourceFeatures, threshold, tolerance);
                } catch (error) {
                    setStatus("Topology analysis failed: " + error.message);
                } finally {
                    busy = false;
                }
            }, 0);
        }).catch(function (error) {
            busy = false;
            setStatus("Topology engine unavailable: " + error.message);
        });
    }

    function runAnalysis(sourceFeatures, areaThreshold, lineTolerance) {
        var found = [];
        var polygons = [];
        var lines = [];
        var all = [];
        var warnings = [];
        var typeCounts = {};
        var invalidOp = window.jsts.operation.valid.IsValidOp;

        sourceFeatures.forEach(function (feature, index) {
            var geometry = feature.getGeometry && feature.getGeometry();
            if (!geometry) return;
            var geometryType = geometry.getType();
            typeCounts[geometryType] = (typeCounts[geometryType] || 0) + 1;
            var partCount = multiGeometryPartCount(geometry, geometryType);
            if (partCount > 1) {
                addError(found, "multipart", "Multipart geometry",
                    geometryType + " has " + partCount + " parts.",
                    [feature], geometry.clone(), null, [index]);
            }
            var jstsGeometry;
            try {
                jstsGeometry = fromOlGeometry(geometry, jstsReader);
            } catch (error) {
                if (isPolygonType(geometryType)) {
                    var unreadableExtent = geometry.getExtent();
                    if (ol.extent.getArea(unreadableExtent) === 0) {
                        addError(found, "sliver", "Zero-area sliver polygon", "Polygon extent has zero area.", [feature], geometry.clone(), 0, [index]);
                    }
                }
                addError(found, "invalid", "Unreadable geometry", error.message, [feature], geometry.clone(), null, [index]);
                return;
            }
            if (isPolygonType(geometryType)) {
                var extentArea = ol.extent.getArea(geometry.getExtent());
                var polygonArea = jstsGeometry.getArea();
                if (extentArea === 0 || polygonArea === 0 || polygonArea <= areaThreshold) {
                    addError(found, "sliver", extentArea === 0 || polygonArea === 0 ? "Zero-area sliver polygon" : "Small / sliver polygon",
                        "Area: " + formatNumber(polygonArea), [feature], geometry.clone(), polygonArea, [index]);
                }
            }
            var validation = new invalidOp(jstsGeometry).getValidationError();
            if (validation) {
                var validationGeometry = geometry.clone();
                var validationCoordinate = validation.getCoordinate && validation.getCoordinate();
                if (validationCoordinate) validationGeometry = new ol.geom.Point([validationCoordinate.x, validationCoordinate.y]);
                addError(found, "invalid", "Invalid geometry", validation.getMessage(), [feature], validationGeometry, null, [index]);
                return;
            }
            var entry = {
                feature: feature,
                geometry: geometry,
                jsts: jstsGeometry,
                index: index,
                type: geometryType,
                id: featureIdentifier(feature, index)
            };
            all.push(entry);
            if (isPolygonType(geometryType)) {
                polygons.push(entry);
            }
            if (isLineType(geometryType)) lines.push(entry);
        });

        detectDuplicatesAndOverlaps(all, polygons, found, areaThreshold, warnings);
        detectDangles(lines, found, lineTolerance);
        detectGaps(polygons, found, areaThreshold, warnings);
        errors = found.filter(function (error) { return isErrorTypeChecked(error.type); });
        analysisCurrent = true;
        recomputeProgress();
        renderErrors(typeCounts, sourceFeatures.length, warnings);
        if (advanceAfterAnalysis) {
            advanceAfterAnalysis = false;
            var nextIssue = errors.find(function (error) {
                return !lastAttemptedIssue || !sameIssue(lastAttemptedIssue, error);
            });
            if (nextIssue) {
                lastAttemptedIssue = null;
                selectError(nextIssue);
            } else {
                var attemptedIssueRemains = lastAttemptedIssue && errors.some(function (error) {
                    return sameIssue(lastAttemptedIssue, error);
                });
                lastAttemptedIssue = null;
                finishReview();
                if (attemptedIssueRemains) setStatus("The correction was saved, but that issue is still present. It remains pending for review.");
            }
        }
    }

    function detectDuplicatesAndOverlaps(all, polygons, found, areaThreshold, warnings) {
        var tree = new ol.structs.RBush();
        all.forEach(function (entry) { tree.insert(entry.geometry.getExtent(), entry); });
        var seen = Object.create(null);
        all.forEach(function (entry) {
            var candidates = tree.getInExtent(entry.geometry.getExtent());
            candidates.forEach(function (other) {
                if (other.index <= entry.index) return;
                var pairKey = entry.index + ":" + other.index;
                if (seen[pairKey]) return;
                seen[pairKey] = true;
                try {
                    if (entry.jsts.equalsTopo(other.jsts)) {
                        addError(found, "duplicate", "Duplicate geometry",
                            "Features " + entry.id + " and " + other.id + " have the same geometry.",
                            [entry.feature, other.feature], entry.geometry.clone(), entry.jsts.getArea(), [entry.index, other.index]);
                    }
                } catch (error) {
                    warnings.push("Could not compare features " + entry.id + " and " + other.id + ": " + error.message);
                }
            });
        });

        var polygonTree = new ol.structs.RBush();
        polygons.forEach(function (entry) { polygonTree.insert(entry.geometry.getExtent(), entry); });
        polygons.forEach(function (entry) {
            polygonTree.getInExtent(entry.geometry.getExtent()).forEach(function (other) {
                if (other.index === entry.index) return;
                if (other.index < entry.index) return;
                try {
                    if (!entry.jsts.overlaps(other.jsts)) return;
                    var intersection = entry.jsts.intersection(other.jsts);
                    var area = intersection.getArea();
                    addError(found, "overlap", "Polygon overlap",
                        "Features " + entry.id + " and " + other.id + " overlap by " + formatNumber(area) + " area units.",
                        [entry.feature, other.feature], toOlGeometry(intersection), area, [entry.index, other.index]);
                } catch (error) {
                    warnings.push("Could not test overlap between features " + entry.id + " and " + other.id + ": " + error.message);
                }
            });
        });
    }

    function detectDangles(lines, found, tolerance) {
        if (!lines.length) return;
        var endpoints = [];
        lines.forEach(function (entry) {
            var coords = entry.geometry.getType() === "LineString"
                ? [entry.geometry.getCoordinates()]
                : entry.geometry.getCoordinates();
            coords.forEach(function (part, partIndex) {
                if (!part || part.length < 2) return;
                var first = part[0], last = part[part.length - 1];
                if (first[0] === last[0] && first[1] === last[1]) return;
                endpoints.push({ entry: entry, coord: first, part: partIndex });
                endpoints.push({ entry: entry, coord: last, part: partIndex });
            });
        });
        var tree = new ol.structs.RBush();
        endpoints.forEach(function (endpoint) {
            var x = endpoint.coord[0], y = endpoint.coord[1];
            tree.insert([x - tolerance, y - tolerance, x + tolerance, y + tolerance], endpoint);
        });
        endpoints.forEach(function (endpoint) {
            var x = endpoint.coord[0], y = endpoint.coord[1];
            var connected = tree.getInExtent([x - tolerance, y - tolerance, x + tolerance, y + tolerance])
                .some(function (candidate) {
                    if (candidate === endpoint || candidate.entry.feature === endpoint.entry.feature) return false;
                    return Math.hypot(candidate.coord[0] - x, candidate.coord[1] - y) <= tolerance;
                });
            if (!connected) {
                addError(found, "dangle", "Dangling line endpoint",
                    "Unconnected endpoint on feature " + endpoint.entry.id + ".",
                    [endpoint.entry.feature], new ol.geom.Point(endpoint.coord.slice()), null, [endpoint.entry.index]);
            }
        });
    }

    function detectGaps(polygons, found, areaThreshold, warnings) {
        var projection = ol.proj.get(projectionCode());
        var units = projection && projection.getUnits();
        var precisionScale = units === "m" ? 10000
            : units === "ft" ? 3048
                : units === "degrees" ? 1000000000
                    : 0;
        var precisionReducer = precisionScale
            ? new window.jsts.precision.GeometryPrecisionReducer(
                new window.jsts.geom.PrecisionModel(precisionScale)
            )
            : null;
        if (precisionReducer) precisionReducer.setRemoveCollapsedComponents(true);
        function reduceForGap(geometry) {
            return precisionReducer ? precisionReducer.reduce(geometry) : geometry;
        }
        if (!polygons.length) {
            warnings.push("The selected layer contains no valid polygon geometry; gap checks were skipped.");
            return;
        }
        try {
            var coverage = unionGeometries(polygons.map(function (entry) {
                return reduceForGap(entry.jsts);
            }));
            geometryParts(coverage, "Polygon").forEach(function (polygon) {
                for (var i = 0; i < polygon.getNumInteriorRing(); i++) {
                    var hole = polygon.getFactory().createPolygon(polygon.getInteriorRingN(i));
                    addGapErrors(hole, found, areaThreshold);
                }
            });
        } catch (error) {
            warnings.push("Internal gap detection failed: " + error.message);
        }
    }

    function addGapErrors(uncovered, found, areaThreshold) {
        geometryParts(uncovered, "Polygon").forEach(function (gap) {
            var area = gap.getArea();
            if (area > 0) {
                addError(found, "gap", "Coverage gap", "Uncovered area: " + formatNumber(area), [],
                    toOlGeometry(gap), area, []);
            }
        });
    }

    function formatNumber(value) {
        return Number(value).toLocaleString(undefined, { maximumFractionDigits: 3 });
    }

    function renderErrors(typeCounts, featureCount, warnings) {
        resultsEl.innerHTML = "";
        var countsByType = {};
        errors.forEach(function (error) {
            countsByType[error.type] = (countsByType[error.type] || 0) + 1;
        });
        var typeNames = {
            gap: "gaps",
            overlap: "overlaps",
            invalid: "invalid",
            dangle: "dangling",
            duplicate: "duplicates",
            multipart: "multipart",
            sliver: "slivers"
        };
        var breakdown = Object.keys(typeNames).filter(function (type) {
            return countsByType[type];
        }).map(function (type) {
            return typeNames[type] + ": " + countsByType[type];
        });
        countEl.textContent = progressText() + "." +
            (errors.length ? " Found in " + featureCount + " feature(s)." +
                (breakdown.length ? " " + breakdown.join(" | ") + "." : "")
                : " No selected error types remain in " + featureCount + " feature(s).");
        if (progressEl) progressEl.textContent = analysisCurrent ? progressText() : completedCount + " corrected | analysis needed";
        updateReviewControls();
        updateAutoButtonVisibility();
        if (!errors.length) {
            var empty = document.createElement("div");
            empty.className = "wte-empty";
            empty.textContent = completedCount
                ? "No pending errors match the selected checks. Your corrections are saved in memory."
                : "No errors matched the selected checks.";
            resultsEl.appendChild(empty);
        }
        var typeLabels = {
            invalid: "Invalid",
            gap: "Gap",
            overlap: "Overlap",
            dangle: "Dangling",
            duplicate: "Duplicate",
            multipart: "Multipart",
            sliver: "Sliver"
        };
        errors.forEach(function (error) {
            var row = document.createElement("button");
            row.type = "button";
            row.className = "wte-error";
            row.title = "Zoom to " + error.title.toLowerCase();
            var icon = document.createElement("span");
            icon.className = "wte-error-icon";
            icon.textContent = typeLabels[error.type].slice(0, 1);
            var text = document.createElement("span");
            text.className = "wte-error-text";
            text.appendChild(document.createTextNode(error.title));
            var sub = document.createElement("span");
            sub.className = "wte-error-sub";
            sub.textContent = error.details;
            text.appendChild(sub);
            row.append(icon, text);
            row.addEventListener("click", function () { selectError(error); });
            resultsEl.appendChild(row);
        });
        if (warnings.length) {
            var warning = document.createElement("div");
            warning.className = "wte-empty";
            warning.textContent = warnings.join(" ");
            resultsEl.appendChild(warning);
        }
        setStatus("Analysis complete. " + Object.keys(typeCounts).length + " geometry type(s) checked." +
            (savedCorrectionLayer === currentLayer ? " Saved corrections are ready to download." : ""));
        updateAutoButtonVisibility();
    }

    function selectError(error) {
        selectedError = error;
        updateAutoButtonVisibility();
        var layer = currentLayer;
        originalLayerVisibility = layer ? layer.getVisible() : null;
        if (layer && !layer.getVisible()) layer.setVisible(true);
        closePanel();
        showHighlight(error);
        actionBar.classList.add("open");
        updateReviewControls();
    }

    function navigateIssue(offset) {
        if (!errors.length || !selectedError) return;
        var index = errors.indexOf(selectedError);
        if (index < 0) index = 0;
        var nextIndex = (index + offset + errors.length) % errors.length;
        selectError(errors[nextIndex]);
    }

    function updateReviewControls() {
        if (!actionBar) return;
        var index = errors.indexOf(selectedError);
        var previous = actionBar.querySelector('[data-action="previous"]');
        var next = actionBar.querySelector('[data-action="next"]');
        var undo = actionBar.querySelector('[data-action="undo-saved"]');
        if (previous) previous.disabled = errors.length < 2;
        if (next) next.disabled = errors.length < 2;
        if (undo) undo.disabled = committedUndo.length === 0;
        if (undoPanelButton) undoPanelButton.disabled = committedUndo.length === 0 || !!editSession;
        if (progressEl) progressEl.textContent = analysisCurrent ? progressText() : completedCount + " corrected | analysis needed";
        actionBar.setAttribute("aria-label", index >= 0
            ? "Issue " + (index + 1) + " of " + errors.length
            : "Topology issue review");
    }

    function finishReview() {
        stopGapPolygonSelection();
        if (editSession) {
            finishEdit(true, true);
            return;
        }
        selectedError = null;
        actionBar.classList.remove("open");
        suggestionBar.classList.remove("open");
        editorBar.classList.remove("open");
        clearHighlight();
        restoreLayerVisibility();
        panel.classList.add("open");
        button.classList.add("is-open");
        positionPanel();
    }

    function undoLastCommittedCorrection() {
        if (editSession || !committedUndo.length) return;
        var entry = committedUndo.pop();
        applyStatesToSource(entry.source, entry.states);
        lastAttemptedIssue = null;
        updateReviewControls();
        advanceAfterAnalysis = actionBar.classList.contains("open");
        analyzeLayer();
        setStatus("Last correction undone in the in-memory layer.");
    }

    function applyStatesToSource(source, states) {
        states.forEach(function (state) {
            var present = source.getFeatures().indexOf(state.feature) !== -1;
            if (state.present) {
                if (!present) source.addFeature(state.feature);
                if (state.geometry) state.feature.setGeometry(state.geometry.clone());
            } else if (present) source.removeFeature(state.feature);
        });
    }

    function clearHighlight() {
        if (highlightSource) highlightSource.clear();
    }

    function ensureHighlightLayer() {
        var map = getMap();
        if (!map || highlightLayer) return;
        highlightSource = new ol.source.Vector();
        var baseHighlightStyle = new ol.style.Style({
            fill: new ol.style.Fill({ color: "rgba(239,68,68,0.22)" }),
            stroke: new ol.style.Stroke({ color: "#dc2626", width: 3 }),
            image: new ol.style.Circle({
                radius: 8,
                fill: new ol.style.Fill({ color: "#ef4444" }),
                stroke: new ol.style.Stroke({ color: "#ffffff", width: 2 })
            })
        });
        highlightLayer = new ol.layer.Vector({
            source: highlightSource,
            style: function (feature) {
                var label = feature.get("topologyReviewLabel");
                if (label === undefined) return baseHighlightStyle;
                return new ol.style.Style({
                    fill: new ol.style.Fill({ color: "rgba(239,68,68,0.10)" }),
                    stroke: new ol.style.Stroke({ color: "#b91c1c", width: 3 }),
                    text: new ol.style.Text({
                        text: String(label), font: "bold 16px sans-serif",
                        fill: new ol.style.Fill({ color: "#ffffff" }),
                        stroke: new ol.style.Stroke({ color: "#7f1d1d", width: 4 }),
                        backgroundFill: new ol.style.Fill({ color: "#b91c1c" }),
                        padding: [3, 6, 3, 6]
                    })
                });
            }
        });
        highlightLayer.setZIndex(1000000);
        map.addLayer(highlightLayer);
    }

    function showHighlight(error) {
        var map = getMap();
        if (!map || !error || !error.geometry) return;
        ensureHighlightLayer();
        clearHighlight();
        highlightSource.addFeature(new ol.Feature(error.geometry.clone()));
        error.features.forEach(function (feature, index) {
            var geometry = feature.getGeometry && feature.getGeometry();
            if (geometry) {
                var highlighted = new ol.Feature(geometry.clone());
                if (error.type === "overlap") highlighted.set("topologyReviewLabel", String(index + 1));
                highlightSource.addFeature(highlighted);
            }
        });
        var extent = error.geometry.getExtent();
        if (extent[0] === extent[2] && extent[1] === extent[3]) {
            map.getView().animate({ center: extent.slice(0, 2), zoom: Math.min(20, map.getView().getZoom() + 2), duration: 350 });
        } else {
            map.getView().fit(extent, { padding: [100, 90, 90, 90], duration: 450, maxZoom: 20 });
        }
    }

    function clearSelectedError() {
        if (editSession) return;
        selectedError = null;
        actionBar.classList.remove("open");
        suggestionBar.classList.remove("open");
        clearHighlight();
        restoreLayerVisibility();
        panel.classList.add("open");
        button.classList.add("is-open");
        positionPanel();
    }

    function restoreLayerVisibility() {
        if (currentLayer && originalLayerVisibility !== null && currentLayer.getVisible() !== originalLayerVisibility) {
            currentLayer.setVisible(originalLayerVisibility);
        }
        originalLayerVisibility = null;
    }

    function autoPlan(error) {
        var source = currentLayer && currentLayer.getSource();
        if (!source) return null;
        if (error.type === "sliver") {
            return {
                text: "Remove this polygon because its area is at or below the selected threshold.",
                apply: function () {
                    recordMutation([error.features[0]], function () { source.removeFeature(error.features[0]); });
                }
            };
        }
        if (error.type === "duplicate") {
            return {
                text: "Choose which duplicate feature to keep. The other feature and its attributes will be removed.",
                choiceType: "duplicate",
                apply: function (keepIndex) {
                    var duplicate = error.features[Number(keepIndex) === 0 ? 1 : 0];
                    recordMutation([duplicate], function () { source.removeFeature(duplicate); });
                }
            };
        }
        if (error.type === "overlap") {
            return {
                text: "Choose which polygon keeps the shared area. The overlap will be removed from the other polygon.",
                choiceType: "overlap",
                apply: function (keepIndex) {
                    var keep = error.features[Number(keepIndex) === 0 ? 0 : 1];
                    var trim = error.features[Number(keepIndex) === 0 ? 1 : 0];
                    var keepGeom = fromOlGeometry(keep.getGeometry(), jstsReader);
                    var trimGeom = fromOlGeometry(trim.getGeometry(), jstsReader);
                    var corrected = trimGeom.difference(keepGeom);
                    recordMutation([trim], function () {
                        if (corrected.isEmpty()) source.removeFeature(trim);
                        else trim.setGeometry(toOlGeometry(corrected));
                    });
                }
            };
        }
        if (error.type === "multipart") {
            var feature = error.features[0];
            return {
                text: "Explode this multipart feature into separate features, copying its attributes.",
                apply: function () {
                    var originalGeometry = fromOlGeometry(feature.getGeometry(), jstsReader);
                    var componentType = originalGeometry.getGeometryType().replace(/^Multi/, "");
                    var components = geometryParts(originalGeometry, componentType);
                    if (components.length < 2) throw new Error("No multipart components were found.");
                    var additions = components.slice(1).map(function (component, index) {
                        return cloneFeatureWithGeometry(feature, toOlGeometry(component), "part-" + (index + 2));
                    });
                    recordMutation([feature].concat(additions), function () {
                        feature.setGeometry(toOlGeometry(components[0]));
                        additions.forEach(function (item) { source.addFeature(item); });
                    });
                }
            };
        }
        if (error.type === "gap") {
            return {
                text: "Choose whether to create a new gap polygon or expand an existing polygon to cover it.",
                needsGapChoice: true,
                apply: function (mode, targetFeature) {
                    if (mode === "expand") {
                        if (!targetFeature) throw new Error("Select a polygon to expand.");
                        var targetGeometry = fromOlGeometry(targetFeature.getGeometry(), jstsReader);
                        var gapGeometry = fromOlGeometry(error.geometry, jstsReader);
                        var projection = ol.proj.get(projectionCode());
                        var units = projection && projection.getUnits();
                        var precisionScale = units === "m" ? 10000
                            : units === "ft" ? 3048
                                : units === "degrees" ? 1000000000
                                    : 0;
                        if (precisionScale) {
                            var reducer = new window.jsts.precision.GeometryPrecisionReducer(
                                new window.jsts.geom.PrecisionModel(precisionScale)
                            );
                            reducer.setRemoveCollapsedComponents(true);
                            targetGeometry = reducer.reduce(targetGeometry);
                            gapGeometry = reducer.reduce(gapGeometry);
                        }
                        var expanded = window.jsts.operation.buffer.BufferOp.bufferOp(
                            unionGeometries([targetGeometry, gapGeometry]), 0
                        );
                        if (!expanded || expanded.isEmpty() || !new window.jsts.operation.valid.IsValidOp(expanded).isValid()) {
                            throw new Error("Could not merge the gap into a valid polygon boundary.");
                        }
                        recordMutation([targetFeature], function () { targetFeature.setGeometry(toOlGeometry(expanded)); });
                    } else {
                        var feature = new ol.Feature({
                            geometry: error.geometry.clone(),
                            topology_auto_fix: "coverage-gap"
                        });
                        recordMutation([feature], function () { source.addFeature(feature); });
                    }
                }
            };
        }
        if (error.type === "invalid") {
            return {
                text: "Try a zero-width buffer to repair this geometry. Review the result before saving.",
                apply: function () {
                    var feature = error.features[0];
                    var geometry = fromOlGeometry(feature.getGeometry(), jstsReader);
                    var fixed = window.jsts.operation.buffer.BufferOp.bufferOp(geometry, 0);
                    if (!fixed || fixed.isEmpty() || !new window.jsts.operation.valid.IsValidOp(fixed).isValid()) {
                        throw new Error("The automatic geometry repair did not produce a valid geometry.");
                    }
                    recordMutation([feature], function () { feature.setGeometry(toOlGeometry(fixed)); });
                }
            };
        }
        if (error.type === "dangle") {
            return {
                text: "Delete the entire line feature containing this dangling endpoint. This removes the feature and its attributes.",
                apply: function () {
                    var lineFeature = error.features[0];
                    recordMutation([lineFeature], function () { source.removeFeature(lineFeature); });
                }
            };
        }
        return null;
    }

    function suggestAutoCorrection() {
        if (!selectedError) return;
        var plan = autoPlan(selectedError);
        if (!plan) {
            showSuggestion("No automatic correction is available for this issue.", null);
            return;
        }
        showSuggestion(plan.text, plan.apply, plan.choiceType || (plan.needsGapChoice ? "gap" : null));
    }

    function stopGapPolygonSelection() {
        var map = getMap();
        if (map && gapSelectionInteraction) map.removeInteraction(gapSelectionInteraction);
        gapSelectionInteraction = null;
        gapExpansionFeature = null;
    }

    function startGapPolygonSelection(promptEl, applyButton) {
        stopGapPolygonSelection();
        var map = getMap();
        if (!map || !currentLayer) {
            promptEl.textContent = "Map unavailable. Close and reopen this repair option.";
            applyButton.disabled = true;
            return;
        }
        var candidates = currentLayer.getSource().getFeatures().filter(function (feature) {
            var geometry = feature.getGeometry && feature.getGeometry();
            return geometry && isPolygonType(geometry.getType());
        });
        if (!candidates.length) {
            promptEl.textContent = "No polygon features are available to expand. Choose the new-polygon option instead.";
            applyButton.disabled = true;
            return;
        }
        gapSelectionInteraction = new ol.interaction.Select({
            layers: [currentLayer],
            hitTolerance: 6,
            filter: function (feature) {
                var geometry = feature.getGeometry && feature.getGeometry();
                return geometry && isPolygonType(geometry.getType());
            },
            style: new ol.style.Style({
                fill: new ol.style.Fill({ color: "rgba(37,99,235,0.28)" }),
                stroke: new ol.style.Stroke({ color: "#1d4ed8", width: 4 }),
                text: new ol.style.Text({
                    text: "EXPAND",
                    font: "bold 12px sans-serif",
                    fill: new ol.style.Fill({ color: "#ffffff" }),
                    stroke: new ol.style.Stroke({ color: "#1e3a8a", width: 4 })
                })
            })
        });
        gapSelectionInteraction.on("select", function (event) {
            gapExpansionFeature = event.selected && event.selected.length ? event.selected[0] : null;
            applyButton.disabled = !gapExpansionFeature;
            promptEl.textContent = gapExpansionFeature
                ? "Selected polygon " + featureIdentifier(gapExpansionFeature, currentLayer.getSource().getFeatures().indexOf(gapExpansionFeature)) + ". Click Apply and continue to expand it."
                : "Click the polygon on the map that should expand into this gap.";
        });
        map.addInteraction(gapSelectionInteraction);
        applyButton.disabled = true;
        promptEl.textContent = "Click the polygon on the map that should expand into this gap.";
    }

    function showSuggestion(text, apply, choiceType) {
        stopGapPolygonSelection();
        actionBar.classList.remove("open");
        suggestionBar.innerHTML = "";
        var description = document.createElement("div");
        description.className = "wte-suggestion-text";
        description.textContent = text;
        suggestionBar.appendChild(description);
        var choiceSelect = null;
        var gapPrompt = null;
        var applyButton = null;
        if (choiceType) {
            choiceSelect = document.createElement("select");
            choiceSelect.className = "wte-choice";
            function addChoiceOption(value, label) {
                var option = document.createElement("option");
                option.value = value;
                option.textContent = label;
                choiceSelect.appendChild(option);
            }
            if (choiceType === "gap") {
                addChoiceOption("fill", "Add the gap as a new polygon");
                addChoiceOption("expand", "Expand an existing polygon");
            } else if (choiceType === "overlap") {
                addChoiceOption("0", "Keep polygon 1 (" + featureIdentifier(selectedError.features[0], 0) + "); trim polygon 2 (" + featureIdentifier(selectedError.features[1], 1) + ")");
                addChoiceOption("1", "Keep polygon 2 (" + featureIdentifier(selectedError.features[1], 1) + "); trim polygon 1 (" + featureIdentifier(selectedError.features[0], 0) + ")");
            } else if (choiceType === "duplicate") {
                addChoiceOption("0", "Keep feature " + featureIdentifier(selectedError.features[0], 0));
                addChoiceOption("1", "Keep feature " + featureIdentifier(selectedError.features[1], 1));
            }
            suggestionBar.appendChild(choiceSelect);
        }
        if (choiceType === "gap") {
            gapPrompt = document.createElement("div");
            gapPrompt.className = "wte-map-prompt";
            gapPrompt.setAttribute("aria-live", "polite");
            gapPrompt.style.display = "none";
            choiceSelect.addEventListener("change", function () {
                if (choiceSelect.value === "expand") {
                    gapPrompt.style.display = "block";
                    startGapPolygonSelection(gapPrompt, applyButton);
                } else {
                    stopGapPolygonSelection();
                    gapPrompt.style.display = "none";
                }
            });
            suggestionBar.appendChild(gapPrompt);
        }
        if (apply) {
            applyButton = createButton("save", "Apply suggested correction");
            applyButton.classList.add("wte-download-button");
            applyButton.appendChild(document.createTextNode("Apply and continue"));
            applyButton.disabled = choiceType === "gap" && choiceSelect.value === "expand";
            applyButton.addEventListener("click", function () {
                suggestionBar.classList.remove("open");
                try {
                    if (choiceType === "gap" && choiceSelect.value === "expand" && !gapExpansionFeature) {
                        throw new Error("Click the polygon you want to expand on the map first.");
                    }
                    var target = choiceType === "gap" && choiceSelect.value === "expand" ? gapExpansionFeature : null;
                    stopGapPolygonSelection();
                    beginEditSession(selectedError);
                    apply(choiceSelect ? choiceSelect.value : null, target);
                    lastAttemptedIssue = issueSnapshot(selectedError);
                    advanceAfterAnalysis = true;
                    finishEdit(true, false);
                } catch (error) {
                    if (editSession) finishEdit(false, false);
                    showSuggestion("Could not apply the suggestion: " + error.message, null);
                }
            });
            suggestionBar.appendChild(applyButton);
        }
        var cancel = createButton("cancel", "Close suggestion");
        cancel.addEventListener("click", function () {
            stopGapPolygonSelection();
            suggestionBar.classList.remove("open");
            actionBar.classList.add("open");
        });
        suggestionBar.appendChild(cancel);
        suggestionBar.classList.add("open");
    }

    function autoCorrectSelectedErrors(allErrors) {
        var targets = allErrors ? errors.slice() : (selectedError ? [selectedError] : []);
        if (!targets.length) return;
        actionBar.classList.remove("open");
        suggestionBar.innerHTML = "";
        var description = document.createElement("div");
        description.className = "wte-suggestion-text";
        var counts = {};
        targets.forEach(function (error) { counts[error.type] = (counts[error.type] || 0) + 1; });
        description.textContent = (allErrors ? "Automatically resolve all " : "Automatically correct the selected ") + targets.length +
            (allErrors ? " detected issue(s) " : " issue ") + "using safe defaults? " +
            "Slivers and dangling lines will be removed; overlaps will keep polygon 1; duplicates will keep the first feature; " +
            "gaps will be filled as new polygons; multipart features will be split; invalid geometries will use a zero-width buffer. " +
            "Affected types: " + Object.keys(counts).map(function (type) { return type + " " + counts[type]; }).join(", ") + ".";
        suggestionBar.appendChild(description);
        var accept = createButton("save", allErrors ? "Apply automatic corrections to all detected issues" : "Apply the automatic correction to this issue");
        accept.classList.add("wte-download-button");
        accept.appendChild(document.createTextNode(allErrors ? "Resolve all errors" : "Correct selected issue"));
        accept.addEventListener("click", function () {
            suggestionBar.classList.remove("open");
            try {
                beginEditSession(null);
                var source = currentLayer.getSource();
                var completed = 0;
                targets.forEach(function (error) {
                    var featureRefs = error.features || [];
                    if (featureRefs.length && featureRefs.some(function (feature) {
                        return source.getFeatures().indexOf(feature) === -1;
                    })) return;
                    var plan = autoPlan(error);
                    if (!plan || typeof plan.apply !== "function") return;
                    var choice = plan.choiceType === "overlap" || plan.choiceType === "duplicate" ? "0"
                        : plan.needsGapChoice ? "fill" : null;
                    plan.apply(choice, null);
                    rememberIssueForSession(error);
                    completed++;
                });
                if (!completed) throw new Error("No selected issues had an available automatic correction.");
                finishEdit(true, true);
            } catch (error) {
                if (editSession) cancelEdit();
                setStatus("Automatic correction failed; no batch changes were kept. " + error.message);
                panel.classList.add("open");
                button.classList.add("is-open");
                positionPanel();
            }
        });
        suggestionBar.appendChild(accept);
        var cancel = createButton("cancel", "Cancel automatic corrections");
        cancel.addEventListener("click", function () {
            suggestionBar.classList.remove("open");
            panel.classList.add("open");
            button.classList.add("is-open");
            positionPanel();
        });
        suggestionBar.appendChild(cancel);
        suggestionBar.classList.add("open");
    }

    function showEditorToolbar() {
        editorBar.innerHTML = "";
        var tools = [
            ["move", "Move selected feature", activateMove],
            ["vertex", "Edit vertices", activateModify],
            ["polygon", "Draw or replace geometry", activateDraw],
            ["split", "Split polygon", activateSplit],
            ["merge", "Merge selected polygons", mergeSelected],
            ["snap", "Toggle snapping", toggleSnap],
            ["remove", "Delete selected feature(s)", deleteSelected],
            ["undo", "Undo edit", undoEdit],
            ["redo", "Redo edit", redoEdit]
        ];
        tools.forEach(function (tool, index) {
            if (index === 3 || index === 5 || index === 7) {
                var separator = document.createElement("span");
                separator.className = "wte-toolbar-separator";
                editorBar.appendChild(separator);
            }
            var control = createButton(tool[0], tool[1]);
            control.dataset.tool = tool[0];
            control.addEventListener("click", tool[2]);
            editorBar.appendChild(control);
        });
        var deleteVertex = createButton("remove", "Toggle node deletion, then click a highlighted node", "wte-icon");
        deleteVertex.dataset.tool = "delete-vertex";
        deleteVertex.addEventListener("click", toggleVertexDelete);
        editorBar.appendChild(deleteVertex);
        var separator = document.createElement("span");
        separator.className = "wte-toolbar-separator";
        editorBar.appendChild(separator);
        var save = createButton("save", "Save this correction to the layer and continue to the next issue", "wte-icon wte-primary");
        save.dataset.tool = "save";
        save.addEventListener("click", saveEdit);
        editorBar.appendChild(save);
        var cancel = createButton("cancel", "Cancel and discard unsaved changes");
        cancel.dataset.tool = "cancel";
        cancel.addEventListener("click", cancelEdit);
        editorBar.appendChild(cancel);
        var finish = createButton("close", "Finish and return to the topology panel");
        finish.dataset.tool = "finish";
        finish.appendChild(document.createTextNode("Finish"));
        finish.classList.add("wte-download-button");
        finish.addEventListener("click", finishReview);
        editorBar.appendChild(finish);
        editorBar.classList.add("open");
        updateUndoRedoButtons();
    }

    function setEditorMessage(message) {
        if (!statusEl) return;
        statusEl.textContent = message;
    }

    function setActiveTool(toolName) {
        editorBar.querySelectorAll(".wte-icon.active").forEach(function (control) {
            control.classList.remove("active");
        });
        var active = editorBar.querySelector('[data-tool="' + toolName + '"]');
        if (active) active.classList.add("active");
    }

    function beginEditSession(issue) {
        var map = getMap();
        if (!map || !currentLayer) throw new Error("The map or selected vector layer is unavailable.");
        if (editSession) throw new Error("An edit session is already active.");
        var source = currentLayer.getSource();
        editSession = {
            map: map,
            layer: currentLayer,
            source: source,
            originals: new Map(),
            created: new Set(),
            history: [],
            historyIndex: 0,
            completedCount: 0,
            issueSnapshots: issue ? [issueSnapshot(issue)] : [],
            issue: issue,
            primary: issue && issue.features.length ? issue.features[0] : null
        };
        downloadButton.disabled = true;
        if (issue) issue.features.forEach(rememberOriginal);
        selectionInteraction = new ol.interaction.Select({
            layers: [currentLayer],
            hitTolerance: 6,
            style: new ol.style.Style({
                fill: new ol.style.Fill({ color: "rgba(37,99,235,0.2)" }),
                stroke: new ol.style.Stroke({ color: "#2563eb", width: 3 }),
                image: new ol.style.Circle({
                    radius: 7,
                    fill: new ol.style.Fill({ color: "#2563eb" }),
                    stroke: new ol.style.Stroke({ color: "#ffffff", width: 2 })
                })
            })
        });
        selectionInteraction.getFeatures().on("add", function (event) { rememberOriginal(event.element); refreshVertexGuides(); });
        selectionInteraction.getFeatures().on("remove", refreshVertexGuides);
        map.addInteraction(selectionInteraction);
        if (issue) issue.features.forEach(function (feature) { selectionInteraction.getFeatures().push(feature); });
        selectedError = issue || selectedError;
        actionBar.classList.remove("open");
        suggestionBar.classList.remove("open");
    }

    function startManualCorrection() {
        if (!selectedError) return;
        try {
            beginEditSession(selectedError);
            showEditorToolbar();
            setEditorMessage("Select a tool, edit the geometry, then save or cancel.");
        } catch (error) {
            setStatus("Could not start editing: " + error.message);
            panel.classList.add("open");
            button.classList.add("is-open");
            positionPanel();
        }
    }

    function featureExists(source, feature) {
        return source.getFeatures().indexOf(feature) !== -1;
    }

    function captureState(feature) {
        var source = editSession.source;
        var geometry = feature.getGeometry && feature.getGeometry();
        return {
            feature: feature,
            present: featureExists(source, feature),
            geometry: geometry ? geometry.clone() : null
        };
    }

    function captureStates(features) {
        var seen = new Set();
        return features.filter(function (feature) {
            if (!feature || seen.has(feature)) return false;
            seen.add(feature);
            return true;
        }).map(captureState);
    }

    function rememberOriginal(feature) {
        if (!editSession || !feature || editSession.originals.has(feature)) return;
        editSession.originals.set(feature, captureState(feature));
    }

    function rememberIssueForSession(error) {
        if (!editSession || !error) return;
        var snapshot = issueSnapshot(error);
        if (!editSession.issueSnapshots.some(function (item) { return item.key === snapshot.key; })) {
            editSession.issueSnapshots.push(snapshot);
        }
    }

    function applyStates(states) {
        var source = editSession.source;
        states.forEach(function (state) {
            var present = featureExists(source, state.feature);
            if (state.present) {
                if (!present) source.addFeature(state.feature);
                if (state.geometry) state.feature.setGeometry(state.geometry.clone());
            } else if (present) {
                source.removeFeature(state.feature);
            }
        });
    }

    function recordMutation(features, mutation) {
        var before = captureStates(features);
        before.forEach(function (state) { rememberOriginal(state.feature); });
        errors.forEach(function (error) {
            if ((error.features || []).some(function (feature) { return features.indexOf(feature) !== -1; })) {
                rememberIssueForSession(error);
            }
        });
        mutation();
        var after = captureStates(features);
        editSession.history = editSession.history.slice(0, editSession.historyIndex);
        editSession.history.push({ before: before, after: after });
        editSession.historyIndex++;
        updateUndoRedoButtons();
    }

    function restoreInteractionList() {
        modeInteractions.forEach(function (interaction) {
            editSession.map.removeInteraction(interaction);
        });
        modeInteractions = [];
    }

    function addModeInteraction(interaction) {
        restoreInteractionList();
        modeInteractions.push(interaction);
        editSession.map.addInteraction(interaction);
    }

    function activateMove() {
        if (!editSession) return;
        var interaction = new ol.interaction.Translate({ features: selectionInteraction.getFeatures() });
        interaction.on("translatestart", function (event) {
            var features = event.features.getArray();
            features.forEach(rememberOriginal);
            modifyStartState = captureStates(features);
        });
        interaction.on("translateend", function (event) {
            if (modifyStartState) recordCompletedMutation(modifyStartState, event.features.getArray());
            modifyStartState = null;
        });
        addModeInteraction(interaction);
        setActiveTool("move");
        setEditorMessage("Move mode active.");
    }

    function activateModify() {
        if (!editSession) return;
        ensureVertexGuides();
        refreshVertexGuides();
        var interaction = new ol.interaction.Modify({
            features: selectionInteraction.getFeatures(),
            pixelTolerance: 10,
            insertVertexCondition: function () { return !vertexDeleteMode; },
            deleteCondition: function (event) {
                return vertexDeleteMode && ol.events.condition.singleClick(event);
            },
            style: function (feature) {
                if (feature.get("existing")) {
                    return new ol.style.Style({ image: new ol.style.Circle({ radius: 8, fill: new ol.style.Fill({ color: "#ffffff" }), stroke: new ol.style.Stroke({ color: "#2563eb", width: 3 }) }) });
                }
                return new ol.style.Style({
                    image: new ol.style.Circle({ radius: 8, fill: new ol.style.Fill({ color: "rgba(255,255,255,0.95)" }), stroke: new ol.style.Stroke({ color: "#f97316", width: 2 }) }),
                    text: new ol.style.Text({ text: "+", font: "bold 16px sans-serif", fill: new ol.style.Fill({ color: "#c2410c" }), stroke: new ol.style.Stroke({ color: "#ffffff", width: 3 }) })
                });
            }
        });
        interaction.on("modifystart", function (event) {
            var features = event.features.getArray();
            features.forEach(rememberOriginal);
            modifyStartState = captureStates(features);
        });
        interaction.on("modifyend", function (event) {
            if (modifyStartState) recordCompletedMutation(modifyStartState, event.features.getArray());
            modifyStartState = null;
            refreshVertexGuides();
        });
        addModeInteraction(interaction);
        setActiveTool("vertex");
        setEditorMessage(vertexDeleteMode
            ? "Delete vertex mode is on. Click a highlighted node to remove it."
            : "Vertex editing active. Click and drag a node to move it; click a + on a segment to add a node.");
    }

    function toggleVertexDelete() {
        vertexDeleteMode = !vertexDeleteMode;
        activateModify();
        var control = editorBar && editorBar.querySelector('[data-tool="delete-vertex"]');
        if (control) control.classList.toggle("active", vertexDeleteMode);
    }

    function ensureVertexGuides() {
        if (vertexGuideLayer || !editSession) return;
        vertexGuideSource = new ol.source.Vector();
        vertexGuideLayer = new ol.layer.Vector({
            source: vertexGuideSource,
            style: function (feature) {
                if (feature.get("wteGuide") === "midpoint") {
                    return new ol.style.Style({
                        image: new ol.style.Circle({ radius: 8, fill: new ol.style.Fill({ color: "rgba(255,255,255,0.95)" }), stroke: new ol.style.Stroke({ color: "#f97316", width: 2 }) }),
                        text: new ol.style.Text({ text: "+", font: "bold 16px sans-serif", fill: new ol.style.Fill({ color: "#c2410c" }), stroke: new ol.style.Stroke({ color: "#ffffff", width: 3 }) })
                    });
                }
                return new ol.style.Style({ image: new ol.style.Circle({ radius: 5, fill: new ol.style.Fill({ color: "#ffffff" }), stroke: new ol.style.Stroke({ color: "#1d4ed8", width: 2 }) }) });
            }
        });
        vertexGuideLayer.setZIndex(100000);
        editSession.map.addLayer(vertexGuideLayer);
    }

    function refreshVertexGuides() {
        if (!vertexGuideSource || !selectionInteraction) return;
        vertexGuideSource.clear(true);
        selectionInteraction.getFeatures().forEach(function (feature) {
            var geometry = feature.getGeometry && feature.getGeometry();
            if (!geometry || !geometry.getCoordinates) return;
            var type = geometry.getType();
            var coords = geometry.getCoordinates();
            if (type === "Point" || type === "MultiPoint") {
                (type === "Point" ? [coords] : coords).forEach(function (coordinate) {
                    vertexGuideSource.addFeature(new ol.Feature({ geometry: new ol.geom.Point(coordinate.slice()), wteGuide: "vertex" }));
                });
                return;
            }
            var lines = [];
            function collect(value) {
                if (!Array.isArray(value) || !value.length || typeof value[0] === "number") return;
                if (Array.isArray(value[0]) && typeof value[0][0] === "number") lines.push(value);
                else value.forEach(collect);
            }
            collect(coords);
            lines.forEach(function (line) {
                var count = line.length;
                var closed = count > 2 && line[0][0] === line[count - 1][0] && line[0][1] === line[count - 1][1];
                if (closed) count--;
                for (var i = 0; i < count; i++) {
                    var point = line[i];
                    vertexGuideSource.addFeature(new ol.Feature({ geometry: new ol.geom.Point(point.slice()), wteGuide: "vertex" }));
                    if (i + 1 < count || closed) {
                        var next = line[(i + 1) % count];
                        vertexGuideSource.addFeature(new ol.Feature({
                            geometry: new ol.geom.Point([(point[0] + next[0]) / 2, (point[1] + next[1]) / 2]),
                            wteGuide: "midpoint"
                        }));
                    }
                }
            });
        });
    }

    function recordCompletedMutation(before, features) {
        var after = captureStates(features);
        editSession.history = editSession.history.slice(0, editSession.historyIndex);
        editSession.history.push({ before: before, after: after });
        editSession.historyIndex++;
        updateUndoRedoButtons();
    }

    function drawGeometryType() {
        if (!selectedError || !selectedError.features.length) return "Polygon";
        var type = selectedError.features[0].getGeometry().getType();
        if (type === "MultiPolygon") return "Polygon";
        if (type === "MultiLineString") return "LineString";
        if (type === "MultiPoint") return "Point";
        return type;
    }

    function activateDraw() {
        if (!editSession) return;
        var draw = new ol.interaction.Draw({ type: drawGeometryType() });
        draw.on("drawend", function (event) {
            var drawn = event.feature.getGeometry().clone();
            if (editSession.primary) {
                recordMutation([editSession.primary], function () { editSession.primary.setGeometry(drawn); });
            } else {
                var added = new ol.Feature({ geometry: drawn, topology_auto_fix: "manual-gap-fill" });
                recordMutation([added], function () { editSession.source.addFeature(added); });
                editSession.primary = added;
                selectionInteraction.getFeatures().clear();
                selectionInteraction.getFeatures().push(added);
            }
            setEditorMessage("New geometry captured. Continue editing or save/cancel.");
        });
        addModeInteraction(draw);
        setActiveTool("polygon");
        setEditorMessage("Draw the replacement geometry on the map.");
    }

    function activateSplit() {
        if (!editSession || !editSession.primary) {
            setEditorMessage("Select a polygon feature before splitting.");
            return;
        }
        var geometryType = editSession.primary.getGeometry().getType();
        if (geometryType !== "Polygon" && geometryType !== "MultiPolygon") {
            setEditorMessage("Split is available for polygon features.");
            return;
        }
        var draw = new ol.interaction.Draw({ type: "LineString" });
        draw.on("drawend", function (event) {
            try {
                splitFeature(editSession.primary, event.feature.getGeometry());
                setEditorMessage("Polygon split. Save or cancel the edit.");
            } catch (error) {
                setEditorMessage("Split failed: " + error.message);
            }
        });
        addModeInteraction(draw);
        setActiveTool("split");
        setEditorMessage("Draw a line across the polygon to split it.");
    }

    function splitFeature(feature, cutLine) {
        var polygon = fromOlGeometry(feature.getGeometry(), jstsReader);
        var line = fromOlGeometry(cutLine, jstsReader);
        var polygonizer = new window.jsts.operation.polygonize.Polygonizer();
        polygonizer.add(polygon.getBoundary().union(line));
        var polygons = polygonizer.getPolygons();
        var pieces = [];
        for (var i = 0; i < polygons.size(); i++) {
            var candidate = polygons.get(i);
            if (candidate.getArea() > 0 && candidate.intersection(polygon).getArea() > 0) pieces.push(candidate);
        }
        if (pieces.length < 2) throw new Error("The cut line did not divide the polygon into two areas.");
        var summedArea = pieces.reduce(function (sum, item) { return sum + item.getArea(); }, 0);
        if (Math.abs(summedArea - polygon.getArea()) > Math.max(1e-8, polygon.getArea() * 1e-6)) {
            throw new Error("The split did not preserve the polygon area; no changes were made.");
        }
        var additions = pieces.slice(1).map(function (piece, index) {
            return cloneFeatureWithGeometry(feature, toOlGeometry(piece), "split-" + (index + 2));
        });
        var affected = [feature].concat(additions);
        recordMutation(affected, function () {
            feature.setGeometry(toOlGeometry(pieces[0]));
            additions.forEach(function (added) { editSession.source.addFeature(added); });
        });
        selectionInteraction.getFeatures().clear();
        affected.forEach(function (item) { selectionInteraction.getFeatures().push(item); });
    }

    function cloneFeatureWithGeometry(template, geometry, suffix) {
        var clone = template.clone();
        clone.setGeometry(geometry);
        var id = template.getId();
        if (id !== undefined && id !== null) clone.setId(String(id) + "_" + suffix);
        return clone;
    }

    function mergeSelected() {
        if (!editSession) return;
        var selected = selectionInteraction.getFeatures().getArray().slice();
        if (selected.length < 2) {
            setEditorMessage("Select two or more polygon features to merge (Shift-click to add).");
            return;
        }
        if (selected.some(function (feature) {
            var type = feature.getGeometry().getType();
            return type !== "Polygon" && type !== "MultiPolygon";
        })) {
            setEditorMessage("Only polygon features can be merged.");
            return;
        }
        try {
            var merged = fromOlGeometry(selected[0].getGeometry(), jstsReader);
            for (var i = 1; i < selected.length; i++) {
                merged = merged.union(fromOlGeometry(selected[i].getGeometry(), jstsReader));
            }
            var affected = selected.slice();
            recordMutation(affected, function () {
                selected[0].setGeometry(toOlGeometry(merged));
                selected.slice(1).forEach(function (feature) { editSession.source.removeFeature(feature); });
            });
            selectionInteraction.getFeatures().clear();
            selectionInteraction.getFeatures().push(selected[0]);
            setEditorMessage("Selected polygons merged. Attributes from the first feature were retained.");
        } catch (error) {
            setEditorMessage("Merge failed: " + error.message);
        }
    }

    function toggleSnap() {
        if (!editSession) return;
        if (snapInteraction) {
            editSession.map.removeInteraction(snapInteraction);
            snapInteraction = null;
            var snapButton = editorBar.querySelector('[data-tool="snap"]');
            if (snapButton) snapButton.classList.remove("active");
            setEditorMessage("Snapping is off.");
            return;
        }
        snapInteraction = new ol.interaction.Snap({ source: editSession.source, pixelTolerance: 10 });
        editSession.map.addInteraction(snapInteraction);
        setActiveTool("snap");
        setEditorMessage("Snapping is on.");
    }

    function deleteSelected() {
        if (!editSession) return;
        var selected = selectionInteraction.getFeatures().getArray().slice();
        if (!selected.length) {
            setEditorMessage("Select one or more features to delete.");
            return;
        }
        recordMutation(selected, function () {
            selected.forEach(function (feature) { editSession.source.removeFeature(feature); });
        });
        selectionInteraction.getFeatures().clear();
        setEditorMessage(selected.length + " feature(s) removed. Save or cancel.");
    }

    function undoEdit() {
        if (!editSession || editSession.historyIndex < 1) return;
        editSession.historyIndex--;
        applyStates(editSession.history[editSession.historyIndex].before);
        updateUndoRedoButtons();
    }

    function redoEdit() {
        if (!editSession || editSession.historyIndex >= editSession.history.length) return;
        applyStates(editSession.history[editSession.historyIndex].after);
        editSession.historyIndex++;
        updateUndoRedoButtons();
    }

    function updateUndoRedoButtons() {
        if (!editorBar) return;
        var undo = editorBar.querySelector('[data-tool="undo"]');
        var redo = editorBar.querySelector('[data-tool="redo"]');
        if (undo) undo.disabled = !editSession || editSession.historyIndex < 1;
        if (redo) redo.disabled = !editSession || editSession.historyIndex >= editSession.history.length;
    }

    function saveEdit() {
        if (editSession && editSession.issue) lastAttemptedIssue = issueSnapshot(editSession.issue);
        advanceAfterAnalysis = true;
        finishEdit(true, false);
    }

    function cancelEdit() {
        finishEdit(false);
    }

    function finishEdit(save, returnToPanel) {
        if (!editSession) return;
        var session = editSession;
        if (returnToPanel === undefined) returnToPanel = true;
        if (!save) {
            applyStates(Array.from(session.originals.values()));
        } else if (session.originals.size) {
            committedUndo.push({ source: session.source, states: Array.from(session.originals.values()), issues: session.issueSnapshots || [] });
            updateReviewControls();
        }
        session.map.removeInteraction(selectionInteraction);
        restoreModeInteractions();
        if (vertexGuideLayer) session.map.removeLayer(vertexGuideLayer);
        vertexGuideLayer = null;
        vertexGuideSource = null;
        vertexDeleteMode = false;
        if (snapInteraction) {
            session.map.removeInteraction(snapInteraction);
            snapInteraction = null;
        }
        selectionInteraction = null;
        editSession = null;
        updateReviewControls();
        downloadButton.disabled = !savedCorrectionLayer;
        modeInteractions = [];
        modifyStartState = null;
        editorBar.classList.remove("open");
        suggestionBar.classList.remove("open");
        if (returnToPanel) actionBar.classList.remove("open");
        clearHighlight();
        restoreLayerVisibility();
        if (returnToPanel) {
            panel.classList.add("open");
            button.classList.add("is-open");
            positionPanel();
        }
        if (save) {
            savedCorrectionLayer = session.layer;
            downloadButton.disabled = false;
            downloadButton.title = "Download the latest saved corrections for " + layerLabel(session.layer, 0);
            downloadButton.lastChild.textContent = "Download " + layerLabel(session.layer, 0);
            setStatus("Correction saved to the in-memory layer. Use Undo if needed, or continue to the next issue.");
        }
        if (save && !returnToPanel) advanceAfterAnalysis = true;
        analyzeLayer();
    }

    function restoreModeInteractions() {
        if (!editSession) return;
        modeInteractions.forEach(function (interaction) {
            editSession.map.removeInteraction(interaction);
        });
    }

    function downloadCorrectedLayer(layer, targetProjection) {
        try {
            var sourceProjection = projectionCode();
            if (!targetProjection || !ol.proj.get(targetProjection)) {
                setStatus("Export failed: the selected CRS is not registered in the map.");
                return;
            }
            var format = new ol.format.GeoJSON();
            var geojson = format.writeFeatures(layer.getSource().getFeatures(), {
                featureProjection: sourceProjection,
                dataProjection: targetProjection
            });
            var layerName = layerLabel(layer, 0).replace(/[<>:"/\\|?*]+/g, "_");
            var summary = {
                layer: layerName,
                exportedAt: new Date().toISOString(),
                featureCount: layer.getSource().getFeatures().length,
                crs: targetProjection,
                note: "Edited in the map using Topology Error Handler."
            };
            var archive = createZip([
                { name: layerName + "_corrected.geojson", data: new TextEncoder().encode(geojson) },
                { name: "topology-report.json", data: new TextEncoder().encode(JSON.stringify(summary, null, 2)) }
            ]);
            var blob = new Blob([archive], { type: "application/zip" });
            var url = URL.createObjectURL(blob);
            var link = document.createElement("a");
            link.href = url;
            link.download = layerName + "_corrected.zip";
            link.style.display = "none";
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
            setStatus("Corrected GeoJSON ZIP download started for " + layerName + " in " + targetProjection + ".");
        } catch (error) {
            setStatus("Edits were saved to the map layer, but export failed: " + error.message);
        }
    }

    function showCrsDialog(layer) {
        var sourceProjection = projectionCode();
        var choices = [
            { code: sourceProjection, label: sourceProjection + " (current map CRS)" },
            { code: "EPSG:4326", label: "EPSG:4326 — WGS 84" },
            { code: "EPSG:3857", label: "EPSG:3857 — Web Mercator" },
            { code: "EPSG:32643", label: "EPSG:32643 — WGS 84 / UTM zone 43N" },
            { code: "EPSG:32644", label: "EPSG:32644 — WGS 84 / UTM zone 44N" },
            { code: "EPSG:32645", label: "EPSG:32645 — WGS 84 / UTM zone 45N" }
        ];
        var seen = new Set();
        choices = choices.filter(function (choice) {
            if (seen.has(choice.code) || !ol.proj.get(choice.code)) return false;
            seen.add(choice.code);
            return true;
        });

        var backdrop = document.createElement("div");
        backdrop.className = "wte-crs-backdrop";
        backdrop.setAttribute("role", "presentation");
        var dialog = document.createElement("div");
        dialog.className = "wte-crs-dialog";
        dialog.setAttribute("role", "dialog");
        dialog.setAttribute("aria-modal", "true");
        dialog.setAttribute("aria-labelledby", "wte-crs-title");
        var title = document.createElement("h3");
        title.id = "wte-crs-title";
        title.textContent = "Choose output CRS";
        var description = document.createElement("p");
        description.textContent = "Select the coordinate reference system for the downloaded GeoJSON.";
        var select = document.createElement("select");
        select.setAttribute("aria-label", "Output CRS");
        choices.forEach(function (choice) {
            var option = document.createElement("option");
            option.value = choice.code;
            option.textContent = choice.label;
            select.appendChild(option);
        });
        if (choices.some(function (choice) { return choice.code === "EPSG:4326"; })) select.value = "EPSG:4326";
        var actions = document.createElement("div");
        actions.className = "wte-crs-actions";
        var cancel = document.createElement("button");
        cancel.type = "button";
        cancel.textContent = "Cancel";
        var download = document.createElement("button");
        download.type = "button";
        download.className = "primary";
        download.textContent = "Download";
        function closeDialog() { backdrop.remove(); }
        cancel.addEventListener("click", closeDialog);
        backdrop.addEventListener("click", function (event) {
            if (event.target === backdrop) closeDialog();
        });
        download.addEventListener("click", function () {
            var targetProjection = select.value;
            closeDialog();
            downloadCorrectedLayer(layer, targetProjection);
        });
        actions.append(cancel, download);
        dialog.append(title, description, select, actions);
        backdrop.appendChild(dialog);
        document.body.appendChild(backdrop);
        select.focus();
    }

    function createZip(files) {
        var table = makeCrcTable();
        var localParts = [], centralParts = [], offset = 0;
        files.forEach(function (file) {
            var name = new TextEncoder().encode(file.name);
            var data = file.data;
            var crc = crc32(data, table);
            var local = new Uint8Array(30 + name.length + data.length);
            var lv = new DataView(local.buffer);
            lv.setUint32(0, 0x04034B50, true);
            lv.setUint16(4, 20, true);
            lv.setUint16(6, 0x0800, true);
            lv.setUint16(8, 0, true);
            lv.setUint32(14, crc, true);
            lv.setUint32(18, data.length, true);
            lv.setUint32(22, data.length, true);
            lv.setUint16(26, name.length, true);
            local.set(name, 30);
            local.set(data, 30 + name.length);
            localParts.push(local);

            var central = new Uint8Array(46 + name.length);
            var cv = new DataView(central.buffer);
            cv.setUint32(0, 0x02014B50, true);
            cv.setUint16(4, 20, true);
            cv.setUint16(6, 20, true);
            cv.setUint16(8, 0x0800, true);
            cv.setUint32(16, crc, true);
            cv.setUint32(20, data.length, true);
            cv.setUint32(24, data.length, true);
            cv.setUint16(28, name.length, true);
            cv.setUint32(42, offset, true);
            central.set(name, 46);
            centralParts.push(central);
            offset += local.length;
        });
        var centralSize = centralParts.reduce(function (sum, part) { return sum + part.length; }, 0);
        if (offset + centralSize + 22 > 0xFFFFFFFF) throw new Error("Corrected ZIP exceeds the classic ZIP size limit.");
        var end = new Uint8Array(22), ev = new DataView(end.buffer);
        ev.setUint32(0, 0x06054B50, true);
        ev.setUint16(8, files.length, true);
        ev.setUint16(10, files.length, true);
        ev.setUint32(12, centralSize, true);
        ev.setUint32(16, offset, true);
        var result = new Uint8Array(offset + centralSize + end.length), position = 0;
        localParts.forEach(function (part) { result.set(part, position); position += part.length; });
        centralParts.forEach(function (part) { result.set(part, position); position += part.length; });
        result.set(end, position);
        return result;
    }

    function makeCrcTable() {
        var table = new Uint32Array(256);
        for (var n = 0; n < 256; n++) {
            var value = n;
            for (var k = 0; k < 8; k++) value = (value & 1) ? (0xEDB88320 ^ (value >>> 1)) : (value >>> 1);
            table[n] = value >>> 0;
        }
        return table;
    }

    function crc32(bytes, table) {
        var crc = 0xFFFFFFFF;
        for (var i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
        return (crc ^ 0xFFFFFFFF) >>> 0;
    }

    function registerWithToolManager() {
        var descriptor = {
            id: CONFIG.id,
            name: CONFIG.name,
            icon: "⚠️",
            selector: "#" + CONFIG.buttonId,
            defaults: CONFIG.defaults,
            visible: true
        };
        window.MapToolRegistry = window.MapToolRegistry || [];
        var index = window.MapToolRegistry.findIndex(function (item) { return item.id === descriptor.id; });
        if (index < 0) window.MapToolRegistry.push(descriptor);
        else window.MapToolRegistry[index] = Object.assign({}, window.MapToolRegistry[index], descriptor);
        if (window.MapToolManager && typeof window.MapToolManager.register === "function") {
            window.MapToolManager.register(descriptor);
            if (typeof window.MapToolManager.refresh === "function") window.MapToolManager.refresh();
        }
    }

    function init() {
        if (!window.ol) {
            console.error("[Topology Error Handler] OpenLayers is required.");
            return;
        }
        injectCSS();
        createUI();
        registerWithToolManager();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init, { once: true });
    } else {
        init();
    }
})();
