/*
 * plotReportTool.js — QGIS2WEB / OpenLayers Plot Report Tool
 *
 * Setup:
 * 1. Save this file as plotReportTool.js.
 * 2. Include it at the bottom of the exported qgis2web HTML, after the map is initialized:
 *      <script src="plotReportTool.js"></script>
 * 3. PDF export requires html2canvas 1.4.1 and jsPDF 2.5.1; QR requires qrcode-generator 1.4.4.
 *    This file attempts to load missing libraries from jsDelivr. Offline use requires the libraries
 *    to be hosted locally and their URLs below adjusted.
 * 4. Add plugins later with window.PlotReportTool.registerPlugin(pluginDef).
 *
 * Notes:
 * - Uses a private closure; the only public global created is window.PlotReportTool.
 * - Measurements are calculated in the selected projected CRS. Choose a suitable metric CRS
 *   (typically the local UTM zone) for accurate ground distances/areas.
 * - OpenStreetMap tiles are subject to tile.openstreetmap.org usage policy and may fail due to
 *   network/CORS/browser restrictions. A graceful placeholder is used if unavailable.
 */
(function () {
  'use strict';

  if (window.PlotReportTool && window.PlotReportTool.__installed) return;

  var VERSION = '1.0.0';
  var CSS_ID = 'prt-styles';
  var ROOT_ID = 'prt-root';
  var BUTTON_ID = 'prt-main-button';
  var DEFAULT_PROJECTION = 'EPSG:32643';
  var PROJECTIONS = ['EPSG:32642', 'EPSG:32643', 'EPSG:32644', 'EPSG:32645', 'EPSG:3857', 'EPSG:4326'];
  var UNITS = {
    length: {
      m: { label: 'm', factor: 1 }, km: { label: 'km', factor: 0.001 },
      ft: { label: 'ft', factor: 3.280839895 }, yd: { label: 'yd', factor: 1.093613298 },
      mi: { label: 'mi', factor: 0.000621371192 }
    },
    area: {
      'm²': { label: 'm²', factor: 1 }, 'km²': { label: 'km²', factor: 0.000001 },
      ha: { label: 'ha', factor: 0.0001 }, acre: { label: 'acre', factor: 0.000247105381 },
      'ft²': { label: 'ft²', factor: 10.763910417 }, 'yd²': { label: 'yd²', factor: 1.195990046 }
    }
  };
  var plugins = [];
  var current = null;
  var savedMap = null;
  var scriptLoads = {};
  var uid = 0;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function id(prefix) { uid += 1; return (prefix || 'prt') + '-' + uid; }
  function isFiniteNum(n) { return typeof n === 'number' && isFinite(n); }
  function debounce(fn, delay) {
    var t;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, delay);
    };
  }
  function toast(message, duration) {
    ensureRoot();
    var host = $('#prt-toasts');
    if (!host) return;
    var el = document.createElement('div');
    el.className = 'prt-toast';
    el.textContent = message;
    host.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, duration || 3400);
  }
  function loadScript(url, key) {
    if (key && scriptLoads[key]) return scriptLoads[key];
    var promise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.onload = function () { resolve(true); };
      s.onerror = function () { reject(new Error('Could not load ' + url)); };
      document.head.appendChild(s);
    });
    if (key) scriptLoads[key] = promise;
    return promise;
  }
  function ensureLibraries() {
    var tasks = [];
    if (typeof window.html2canvas !== 'function') {
      tasks.push(loadScript('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js', 'html2canvas')
        .catch(function () { return false; }));
    }
    if (!(window.jspdf && window.jspdf.jsPDF) && typeof window.jsPDF !== 'function') {
      tasks.push(loadScript('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js', 'jspdf')
        .catch(function () { return false; }));
    }
    if (typeof window.qrcode !== 'function') {
      tasks.push(loadScript('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js', 'qrcode')
        .catch(function () { return false; }));
    }
    return Promise.all(tasks);
  }
  function getJsPDF() {
    return (window.jspdf && window.jspdf.jsPDF) || window.jsPDF || null;
  }
  function ensureRoot() {
    if ($('#' + ROOT_ID)) return $('#' + ROOT_ID);
    var root = document.createElement('div');
    root.id = ROOT_ID;
    root.innerHTML = '<div id="prt-toasts" aria-live="polite"></div>';
    document.body.appendChild(root);
    injectCSS();
    return root;
  }
  function injectCSS() {
    if ($('#' + CSS_ID)) return;
    var css = document.createElement('style');
    css.id = CSS_ID;
    css.textContent = `
#${ROOT_ID}{font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#f3f4f6}
#${BUTTON_ID}{position:fixed;right:16px;bottom:18px;z-index:2147483000;min-height:50px;padding:12px 16px;border:0;border-radius:14px;background:#1f6feb;color:#fff;font-size:15px;font-weight:750;box-shadow:0 5px 22px #0005;cursor:pointer}
#${BUTTON_ID}:hover{filter:brightness(1.08)} #${BUTTON_ID}:focus-visible{outline:3px solid #facc15;outline-offset:3px}
.prt-toast-host{position:fixed;right:12px;top:12px;z-index:2147483647;display:flex;flex-direction:column;gap:8px;pointer-events:none}
#prt-toasts{position:fixed;right:12px;top:12px;z-index:2147483647;display:flex;flex-direction:column;gap:8px;pointer-events:none;max-width:min(380px,calc(100vw - 24px))}
.prt-toast{background:#111827;color:white;border:1px solid #4b5563;border-radius:10px;padding:11px 14px;box-shadow:0 8px 28px #0005;font-size:14px}
#prt-selectbar{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147482000;background:#111827;color:white;border:1px solid #64748b;border-radius:12px;padding:10px 14px;box-shadow:0 4px 18px #0005;max-width:calc(100vw - 24px);font-size:14px}
#prt-modal-backdrop{position:fixed;inset:0;background:#0009;z-index:2147482500;display:flex;align-items:center;justify-content:center;padding:16px}
.prt-modal{background:#111827;color:#f9fafb;width:min(560px,100%);max-height:90vh;overflow:auto;border:1px solid #4b5563;border-radius:16px;padding:20px;box-shadow:0 18px 50px #0008}
.prt-modal h2{margin:0 0 12px;font-size:20px}.prt-modal p{color:#cbd5e1;line-height:1.45}
.prt-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.prt-btn{min-height:42px;padding:9px 12px;border-radius:9px;border:1px solid #64748b;background:#263244;color:white;cursor:pointer;font-weight:650}
.prt-btn.primary{background:#1d4ed8;border-color:#3b82f6}.prt-btn.danger{background:#7f1d1d}.prt-btn:disabled{opacity:.45;cursor:not-allowed}
#prt-designer{position:fixed;inset:0;z-index:2147481000;background:#171b23;color:#f8fafc;display:flex;flex-direction:column;overflow:hidden}
#prt-toolbar{display:flex;align-items:center;gap:7px;padding:8px;background:#0b1220;border-bottom:1px solid #374151;overflow-x:auto;flex-shrink:0}
#prt-toolbar .prt-btn{white-space:nowrap;flex-shrink:0}
#prt-designer-body{display:flex;flex:1;min-height:0;overflow:hidden}
#prt-workspace{flex:1;min-width:0;min-height:0;overflow:auto;background:#343b46;padding:22px;position:relative}
#prt-pages-tabs{display:flex;gap:6px;margin-bottom:14px;flex-wrap:wrap}
.prt-page-tab{background:#1f2937;border:1px solid #64748b;color:#fff;border-radius:8px;padding:7px 11px;cursor:pointer}
.prt-page-tab.active{background:#1d4ed8}
#prt-zoom-wrap{width:max-content;margin:0 auto;transform-origin:top center}
.prt-page{position:relative;background:#fff;color:#111827;box-shadow:0 8px 28px #0006;overflow:hidden;touch-action:pan-x pan-y;user-select:none}
.prt-element{position:absolute;box-sizing:border-box;overflow:hidden}
.prt-element.selected{outline:2px solid #2563eb;outline-offset:1px}
.prt-element .prt-el-label{position:absolute;left:4px;top:2px;background:#1d4ed8;color:#fff;font-size:10px;padding:2px 4px;border-radius:3px;z-index:2;opacity:.9}
#prt-properties{width:310px;flex:0 0 310px;background:#111827;border-left:1px solid #374151;display:flex;flex-direction:column;min-height:0;overflow:hidden}
#prt-properties-head{padding:14px;border-bottom:1px solid #374151;display:flex;align-items:center;justify-content:space-between;flex-shrink:0}
#prt-properties-body{padding:12px;overflow-y:auto;overscroll-behavior:contain;min-height:0;flex:1}
.prt-section{border:1px solid #374151;border-radius:10px;margin-bottom:10px;overflow:hidden}
.prt-section summary{padding:11px;background:#1f2937;cursor:pointer;font-weight:700}
.prt-section-content{padding:10px;display:grid;gap:10px}
.prt-field{display:grid;gap:5px;font-size:13px;color:#d1d5db}
.prt-field input:not([type=checkbox]):not([type=color]),.prt-field select,.prt-field textarea{width:100%;box-sizing:border-box;min-height:38px;background:#0b1220;color:white;border:1px solid #4b5563;border-radius:7px;padding:7px}
.prt-field input[type=color]{width:100%;height:38px;background:#0b1220;border:1px solid #4b5563;border-radius:7px}
.prt-field input[type=range]{width:100%}.prt-check{display:flex;gap:8px;align-items:center;font-size:13px}
.prt-page-header{position:absolute;left:5%;top:1.5%;width:90%;text-align:center;font-weight:700;overflow:hidden}
.prt-sketch{position:absolute;inset:0}.prt-sketch svg{width:100%;height:100%;display:block}
.prt-details{font-size:12px;overflow:hidden;padding:5px;white-space:pre-wrap;overflow-wrap:anywhere}
.prt-qr{width:100%;height:100%;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:3px}
.prt-qr img{max-width:88%;max-height:85%;object-fit:contain}
.prt-linemode{cursor:crosshair!important}
#prt-mobile-gear{display:none;position:fixed;right:12px;bottom:12px;z-index:2147482000;width:50px;height:50px;border:0;border-radius:50%;background:#1d4ed8;color:#fff;font-size:22px;box-shadow:0 4px 18px #0007}
.prt-properties-handle{display:none}
.prt-handle{stroke:#fff;stroke-width:1.5;fill:#2563eb;cursor:grab}
.prt-hitline{stroke:transparent;stroke-width:24;pointer-events:stroke;cursor:move}
.prt-visibleline{pointer-events:none}
.prt-mini-map{width:100%;height:100%;object-fit:cover;display:block}
@media(max-width:760px){
#prt-toolbar .prt-btn .prt-word{display:none}#prt-toolbar{gap:5px;padding:6px}
#prt-designer-body{display:block;position:relative}
#prt-workspace{height:100%;box-sizing:border-box;padding:12px}
#prt-properties{position:absolute;left:0;right:0;bottom:0;width:100%;height:min(62vh,560px);border:1px solid #475569;border-radius:18px 18px 0 0;z-index:20;transform:translateY(calc(100% - 48px));transition:transform .22s ease;box-shadow:0 -8px 30px #0005}
#prt-properties.open{transform:translateY(0)}
.prt-properties-handle{display:block;width:52px;height:5px;background:#94a3b8;border-radius:5px;margin:8px auto 2px}
#prt-properties-head{padding:8px 12px}
#prt-properties-body{padding:10px}
#prt-mobile-gear{display:block}
#prt-selectbar{top:6px;font-size:12px}
}
@media print{#${BUTTON_ID},#prt-toolbar,#prt-properties,#prt-pages-tabs{display:none!important}}
`;
    document.head.appendChild(css);
  }
  function ensureButton() {
    ensureRoot();
    var btn = $('#' + BUTTON_ID);
    if (!btn) {
      btn = document.createElement('button');
      btn.id = BUTTON_ID;
      btn.type = 'button';
      btn.textContent = '📐 Plot Report';
      btn.addEventListener('click', startSelection);
      document.body.appendChild(btn);
    }
    btn.style.display = 'block';
    return btn;
  }
  function detectMap() {
    if (window.map && typeof window.map.forEachFeatureAtPixel === 'function') return window.map;
    try {
      var viewports = $all('.ol-viewport');
      for (var i = 0; i < viewports.length; i++) {
        var el = viewports[i];
        if (el.__ol_map && typeof el.__ol_map.forEachFeatureAtPixel === 'function') return el.__ol_map;
      }
    } catch (_) {}
    // Do not enumerate arbitrary globals: modern browsers may throw for cross-origin properties.
    return savedMap && typeof savedMap.forEachFeatureAtPixel === 'function' ? savedMap : null;
  }
  function sourceFeatures(source) {
    try { return source && typeof source.getFeatures === 'function' ? source.getFeatures() : []; }
    catch (_) { return []; }
  }
  function collectPolygonFeatures(map) {
    var out = [];
    if (!map || !map.getLayers) return out;
    try {
      map.getLayers().forEach(function (layer) {
        try {
          if (layer.getLayers) {
            layer.getLayers().forEach(function (sub) { collectFromLayer(sub, out); });
          } else collectFromLayer(layer, out);
        } catch (_) {}
      });
    } catch (_) {}
    return out.filter(function (x) { return x.feature && x.geom; });
  }
  function collectFromLayer(layer, out) {
    if (!layer || !layer.getSource) return;
    var source = layer.getSource();
    sourceFeatures(source).forEach(function (feature) {
      try {
        var geom = feature.getGeometry && feature.getGeometry();
        if (geom && (geom.getType() === 'Polygon' || geom.getType() === 'MultiPolygon')) {
          out.push({ feature: feature, geom: geom, layer: layer });
        }
      } catch (_) {}
    });
  }
  function getViewProjection(map) {
    try { return map.getView().getProjection().getCode(); } catch (_) { return 'EPSG:3857'; }
  }
  function getLonLatRing(geom, sourceProjection) {
    var ol = window.ol;
    var coords = geom.getType() === 'Polygon' ? geom.getCoordinates()[0] : geom.getCoordinates()[0][0];
    if (!coords || !coords.length) return [];
    var transformed = coords.map(function (c) {
      try { return ol.proj.transform(c.slice(0, 2), sourceProjection, 'EPSG:4326'); }
      catch (_) { return c.slice(0, 2); }
    });
    if (transformed.length > 1) {
      var a = transformed[0], b = transformed[transformed.length - 1];
      if (Math.abs(a[0] - b[0]) < 1e-10 && Math.abs(a[1] - b[1]) < 1e-10) transformed.pop();
    }
    return transformed;
  }
  function featureAttributes(feature) {
    var props = {};
    try {
      var raw = feature.getProperties ? feature.getProperties() : {};
      Object.keys(raw || {}).forEach(function (k) {
        if (k !== 'geometry' && typeof raw[k] !== 'function' && (raw[k] == null || ['string','number','boolean'].indexOf(typeof raw[k]) >= 0)) {
          props[k] = raw[k];
        }
      });
    } catch (_) {}
    return props;
  }
  function polygonArea(coords) {
    var s = 0;
    for (var i = 0, j = coords.length - 1; i < coords.length; j = i++) {
      s += coords[j][0] * coords[i][1] - coords[i][0] * coords[j][1];
    }
    return Math.abs(s / 2);
  }
  function polygonLength(coords) {
    var len = 0;
    for (var i = 0; i < coords.length; i++) {
      var a = coords[i], b = coords[(i + 1) % coords.length];
      len += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    return len;
  }
  function centroid(coords) {
    var x = 0, y = 0;
    coords.forEach(function (c) { x += c[0]; y += c[1]; });
    return coords.length ? [x / coords.length, y / coords.length] : [0, 0];
  }
  function makePolygonData(item, map, projection) {
    var sourceProjection = getViewProjection(map);
    var lonlat = getLonLatRing(item.geom, sourceProjection);
    var coordsProj = lonlat.map(function (ll) {
      try { return window.ol.proj.transform(ll, 'EPSG:4326', projection); }
      catch (_) { return ll.slice(); }
    });
    var area = projection === 'EPSG:4326' ? NaN : polygonArea(coordsProj);
    var perimeter = projection === 'EPSG:4326' ? NaN : polygonLength(coordsProj);
    return {
      id: id('plot'), lonlat: lonlat, coordsProj: coordsProj,
      attributes: featureAttributes(item.feature), area: area, perimeter: perimeter,
      centerLonLat: centroid(lonlat), sourceProjection: sourceProjection,
      projection: projection, label: ''
    };
  }
  function normalizeProjection(code) {
    code = String(code || '').trim().toUpperCase();
    if (!/^EPSG:\d+$/.test(code)) throw new Error('Projection must look like EPSG:32643.');
    var ol = window.ol;
    if (ol && ol.proj && ol.proj.get && !ol.proj.get(code)) {
      throw new Error(code + ' is not registered in this OpenLayers page. Load/register its projection first.');
    }
    return code;
  }
  function recalcPlot(plot, projection) {
    plot.coordsProj = plot.lonlat.map(function (ll) {
      return window.ol.proj.transform(ll, 'EPSG:4326', projection);
    });
    plot.projection = projection;
    if (projection === 'EPSG:4326') {
      plot.area = NaN; plot.perimeter = NaN;
    } else {
      plot.area = polygonArea(plot.coordsProj);
      plot.perimeter = polygonLength(plot.coordsProj);
    }
  }
  function fmt(value, digits) {
    return isFiniteNum(value) ? value.toLocaleString(undefined, { maximumFractionDigits: digits == null ? 2 : digits }) : '—';
  }
  function lengthValue(plot, unit) {
    var u = UNITS.length[unit] || UNITS.length.m;
    return isFiniteNum(plot.perimeter) ? fmt(plot.perimeter * u.factor, 2) + ' ' + u.label : 'Unavailable in EPSG:4326';
  }
  function areaValue(plot, unit) {
    var u = UNITS.area[unit] || UNITS.area['m²'];
    return isFiniteNum(plot.area) ? fmt(plot.area * u.factor, 2) + ' ' + u.label : 'Unavailable in EPSG:4326';
  }
  function showModal(title, content, buttons) {
    var backdrop = document.createElement('div');
    backdrop.id = 'prt-modal-backdrop';
    backdrop.innerHTML = '<div class="prt-modal" role="dialog" aria-modal="true"><h2>' + esc(title) + '</h2><div class="prt-modal-content">' + content + '</div><div class="prt-row" style="justify-content:flex-end;margin-top:18px" id="prt-modal-actions"></div></div>';
    document.body.appendChild(backdrop);
    var actions = $('#prt-modal-actions', backdrop);
    buttons.forEach(function (b) {
      var btn = document.createElement('button');
      btn.className = 'prt-btn ' + (b.primary ? 'primary' : '') + (b.danger ? ' danger' : '');
      btn.textContent = b.label;
      btn.addEventListener('click', function () {
        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
        try { b.action(); } catch (e) { console.error(e); toast('Action failed: ' + e.message); }
      });
      actions.appendChild(btn);
    });
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) backdrop.remove(); });
    return backdrop;
  }

  function startSelection() {
    ensureButton();
    if (!window.ol) { toast('OpenLayers (ol) was not found on this page.'); return; }
    var map = detectMap();
    if (!map) { toast('Map not detected. Make sure the qgis2web map has initialized.'); return; }
    savedMap = map;
    var polygons = collectPolygonFeatures(map);
    if (!polygons.length) { toast('No polygon features found in loaded vector layers.'); return; }
    if (current) { toast('Close the current Plot Report designer first.'); return; }

    var selection = {
      map: map, polygons: polygons, selected: [], overlays: [], disabledSelect: [],
      oldCursor: map.getTargetElement && map.getTargetElement().style.cursor,
      keyHandler: null, clickKey: null, pointerKey: null, popstateHandler: null, done: false
    };
    current = { mode: 'selection', selection: selection, map: map };
    suppressPopups(selection, true);
    selection.bar = document.createElement('div');
    selection.bar.id = 'prt-selectbar';
    selection.bar.innerHTML = 'Click polygons to select. Shift for multi-select. Enter to finish. Esc to cancel. <b id="prt-selected-count">0 selected</b> <button class="prt-btn primary" id="prt-select-done" style="min-height:32px;padding:4px 9px;margin-left:6px">Done</button> <button class="prt-btn" id="prt-select-cancel" style="min-height:32px;padding:4px 9px">Cancel</button>';
    document.body.appendChild(selection.bar);
    $('#prt-select-done').addEventListener('click', finishSelection);
    $('#prt-select-cancel').addEventListener('click', cancelSelection);
    selection.clickKey = map.on('click', function (evt) {
      if (selection.done) return;
      var hit = null;
      try {
        map.forEachFeatureAtPixel(evt.pixel, function (feature, layer) {
          var geom = feature.getGeometry && feature.getGeometry();
          if (geom && (geom.getType() === 'Polygon' || geom.getType() === 'MultiPolygon')) {
            hit = { feature: feature, geom: geom, layer: layer }; return true;
          }
          return false;
        }, { hitTolerance: 8 });
      } catch (_) {}
      if (!hit) return;
      var idx = selection.selected.findIndex(function (x) { return x.feature === hit.feature; });
      if (evt.originalEvent && evt.originalEvent.shiftKey) {
        if (idx >= 0) selection.selected.splice(idx, 1); else selection.selected.push(hit);
      } else {
        if (idx >= 0 && selection.selected.length === 1) selection.selected = [];
        else selection.selected = [hit];
      }
      $('#prt-selected-count').textContent = selection.selected.length + ' selected';
      try { evt.preventDefault && evt.preventDefault(); } catch (_) {}
    });
    selection.pointerKey = map.on('pointermove', function (evt) {
      try {
        var hit = false;
        map.forEachFeatureAtPixel(evt.pixel, function (feature) {
          var g = feature.getGeometry && feature.getGeometry();
          if (g && (g.getType() === 'Polygon' || g.getType() === 'MultiPolygon')) { hit = true; return true; }
          return false;
        }, { hitTolerance: 6 });
        var target = map.getTargetElement && map.getTargetElement();
        if (target) target.style.cursor = hit ? 'pointer' : (selection.oldCursor || '');
      } catch (_) {}
    });
    selection.keyHandler = function (e) {
      if (e.key === 'Escape') { e.preventDefault(); cancelSelection(); }
      else if (e.key === 'Enter') { e.preventDefault(); finishSelection(); }
    };
    document.addEventListener('keydown', selection.keyHandler, true);
    selection.popstateHandler = function () { cancelSelection(true); };
    history.pushState({ prt: 'selection' }, '');
    window.addEventListener('popstate', selection.popstateHandler);
  }
  function suppressPopups(sel, on) {
    var map = sel.map;
    if (!map) return;
    if (on) {
      try {
        map.getOverlays().forEach(function (overlay) {
          var el = overlay.getElement && overlay.getElement();
          if (el) { sel.overlays.push({ el: el, display: el.style.display }); el.style.display = 'none'; }
        });
      } catch (_) {}
      try {
        map.getInteractions().forEach(function (interaction) {
          if (window.ol.interaction && window.ol.interaction.Select && interaction instanceof window.ol.interaction.Select) {
            sel.disabledSelect.push({ interaction: interaction, active: interaction.getActive() });
            interaction.setActive(false);
          }
        });
      } catch (_) {}
    } else {
      sel.overlays.forEach(function (x) { try { x.el.style.display = x.display; } catch (_) {} });
      sel.disabledSelect.forEach(function (x) { try { x.interaction.setActive(x.active); } catch (_) {} });
    }
  }
  function cleanupSelection(sel) {
    if (!sel) return;
    sel.done = true;
    try { if (sel.clickKey && window.ol.Observable && window.ol.Observable.unByKey) window.ol.Observable.unByKey(sel.clickKey); } catch (_) {}
    try { if (sel.pointerKey && window.ol.Observable && window.ol.Observable.unByKey) window.ol.Observable.unByKey(sel.pointerKey); } catch (_) {}
    try { document.removeEventListener('keydown', sel.keyHandler, true); } catch (_) {}
    try { window.removeEventListener('popstate', sel.popstateHandler); } catch (_) {}
    try { if (sel.bar) sel.bar.remove(); } catch (_) {}
    try { if (sel.map && sel.map.getTargetElement) sel.map.getTargetElement().style.cursor = sel.oldCursor || ''; } catch (_) {}
    suppressPopups(sel, false);
  }
  function cancelSelection(fromPop) {
    if (!current || current.mode !== 'selection') return;
    var sel = current.selection;
    cleanupSelection(sel);
    current = null;
    ensureButton();
    if (!fromPop) toast('Plot selection cancelled.');
  }
  function finishSelection() {
    if (!current || current.mode !== 'selection') return;
    var sel = current.selection;
    if (!sel.selected.length) { toast('Select at least one polygon.'); return; }
    cleanupSelection(sel);
    current = { mode: 'building', map: sel.map };
    var plots = sel.selected.map(function (x) { return makePolygonData(x, sel.map, DEFAULT_PROJECTION); });
    if (plots.length > 1) {
      showModal('Create Plot Report', '<p>You selected ' + plots.length + ' polygons. Choose how they should be arranged.</p>', [
        { label: 'Cancel', action: function () { current = null; ensureButton(); } },
        { label: 'Combined — one page', primary: true, action: function () { openDesigner(plots, 'combined'); } },
        { label: 'One per page', primary: true, action: function () { openDesigner(plots, 'per-page'); } }
      ]);
    } else openDesigner(plots, 'single');
  }

  function pageSize(name, orientation) {
    var sizes = {
      A4: [210, 297], A3: [297, 420], A2: [420, 594],
      Letter: [215.9, 279.4], Legal: [215.9, 355.6]
    };
    var a = (sizes[name] || sizes.A4).slice();
    if (orientation === 'Landscape') a.reverse();
    return a;
  }
  function createPage(plots, title) {
    var p = {
      id: id('page'), title: title || 'Page', size: 'A4', orientation: 'Portrait',
      width: 210, height: 297, projection: DEFAULT_PROJECTION, lengthUnit: 'm', areaUnit: 'm²',
      headerOn: true, header: 'PLOT REPORT', headerSize: 18, detailFontSize: 10,
      labelField: firstLabelField(plots[0]), labelSize: 12, labelColor: '#111827',
      boundaryColor: '#111827', boundaryWidth: 1.2, boundaryDash: 'solid',
      fillColor: '#60a5fa', fillOpacity: 0.12, dimensionStyle: 'arrows',
      dimensionColor: '#b91c1c', dimensionSize: 8, dimensionOffset: 4, arrowSize: 2,
      verticesOn: true, vertexSize: 2, vertexShape: 'circle', vertexColor: '#1d4ed8',
      details: [], elements: [], plots: plots, selectedElement: null
    };
    var sketch = { id: id('el'), type: 'sketch', x: 5, y: 8, w: 90, h: 53, title: 'Sketch' };
    var details = { id: id('el'), type: 'details', x: 5, y: 63, w: 55, h: 31, title: 'Details', plotIndex: 0 };
    var qr = { id: id('el'), type: 'qr', x: 69, y: 66, w: 24, h: 25, title: 'QR Code', plotIndex: 0 };
    p.elements = [sketch, details, qr];
    if (plots.length > 1) {
      p.details = Object.keys(plots[0].attributes).slice(0, 8).map(function (k) { return { key: k, label: k, enabled: true }; });
    } else {
      p.details = Object.keys(plots[0].attributes).slice(0, 10).map(function (k) { return { key: k, label: k, enabled: true }; });
    }
    return p;
  }
  function firstLabelField(plot) {
    var keys = Object.keys(plot.attributes || {});
    var preferred = ['Parcel_num','parcel_num','parcel_no','LPM_No','LPM No','Sy.No','Sy_No','Katha No','name','Name'];
    for (var i = 0; i < preferred.length; i++) if (keys.indexOf(preferred[i]) >= 0) return preferred[i];
    return keys[0] || '';
  }
  function openDesigner(plots, mode) {
    var pages = mode === 'per-page' ? plots.map(function (plot, i) { return createPage([plot], 'Plot ' + (i + 1)); }) : [createPage(plots, mode === 'combined' ? 'Combined report' : 'Plot report')];
    var designer = {
      map: current && current.map, plots: plots, pages: pages, pageIndex: 0, zoom: 1,
      mode: mode, history: [], historyIndex: -1, commitTimer: null, selected: null,
      drawing: null, pointerCleanup: [], originalTitle: document.title
    };
    current = { mode: 'designer', designer: designer, map: designer.map };
    designer.pushHistory(true);
    renderDesigner();
    history.pushState({ prt: 'designer' }, '');
    designer.popstateHandler = function () { closeDesigner(true); };
    window.addEventListener('popstate', designer.popstateHandler);
  }
  function activePage(d) { return d.pages[d.pageIndex]; }
  function serializableState(d) {
    return {
      pageIndex: d.pageIndex,
      pages: d.pages.map(function (p) {
        var q = clone(p);
        q.elements.forEach(function (el) { delete el._cachedImg; delete el.qrData; });
        return q;
      })
    };
  }
  function pushHistory(d, immediate) {
    var commit = function () {
      var state = serializableState(d);
      if (d.historyIndex < d.history.length - 1) d.history = d.history.slice(0, d.historyIndex + 1);
      d.history.push(state);
      if (d.history.length > 100) d.history.shift();
      d.historyIndex = d.history.length - 1;
      updateUndoButtons(d);
    };
    if (d.commitTimer) clearTimeout(d.commitTimer);
    if (immediate) commit();
    else d.commitTimer = setTimeout(commit, 400);
  }
  function restoreHistory(d, state) {
    d.pages = clone(state.pages);
    d.pageIndex = Math.min(state.pageIndex, d.pages.length - 1);
    d.selected = null;
    renderDesigner();
  }
  function undo() {
    var d = current && current.designer;
    if (!d || d.historyIndex <= 0) return;
    d.historyIndex--; restoreHistory(d, d.history[d.historyIndex]); updateUndoButtons(d);
  }
  function redo() {
    var d = current && current.designer;
    if (!d || d.historyIndex >= d.history.length - 1) return;
    d.historyIndex++; restoreHistory(d, d.history[d.historyIndex]); updateUndoButtons(d);
  }
  function updateUndoButtons(d) {
    var u = $('#prt-undo'), r = $('#prt-redo');
    if (u) u.disabled = d.historyIndex <= 0;
    if (r) r.disabled = d.historyIndex >= d.history.length - 1;
  }
  function changed(d, immediate) {
    renderPage(d);
    pushHistory(d, !!immediate);
  }
  function renderDesigner() {
    var old = $('#prt-designer'); if (old) old.remove();
    var d = current.designer;
    var host = document.createElement('div');
    host.id = 'prt-designer';
    host.innerHTML = `
      <div id="prt-toolbar">
        <button class="prt-btn" id="prt-close">✕ <span class="prt-word">Close</span></button>
        <button class="prt-btn" id="prt-undo">↶ <span class="prt-word">Undo</span></button>
        <button class="prt-btn" id="prt-redo">↷ <span class="prt-word">Redo</span></button>
        <button class="prt-btn" id="prt-zoom-out">−</button><button class="prt-btn" id="prt-zoom-label">100%</button><button class="prt-btn" id="prt-zoom-in">+</button><button class="prt-btn" id="prt-fit">Fit</button>
        <button class="prt-btn" id="prt-insert-details">☷ <span class="prt-word">Insert Details</span></button>
        <button class="prt-btn" id="prt-add-line">／ <span class="prt-word">Line</span></button>
        <button class="prt-btn" id="prt-add-arrow">➜ <span class="prt-word">Arrow</span></button>
        <button class="prt-btn" id="prt-add-photo">▧ <span class="prt-word">Photo</span></button>
        <button class="prt-btn" id="prt-add-map">🗺 <span class="prt-word">Location Map</span></button>
        <button class="prt-btn" id="prt-add-scale">↔ <span class="prt-word">Scale Bar</span></button>
        <button class="prt-btn" id="prt-add-north">↑ <span class="prt-word">North Arrow</span></button>
        <button class="prt-btn" id="prt-export">⬇ <span class="prt-word">Export PDF</span></button>
        <button class="prt-btn" id="prt-print">▣ <span class="prt-word">Print</span></button>
      </div>
      <div id="prt-designer-body">
        <div id="prt-workspace"><div id="prt-pages-tabs"></div><div id="prt-zoom-wrap"><div class="prt-page" id="prt-page"></div></div></div>
        <aside id="prt-properties">
          <div class="prt-properties-handle"></div>
          <div id="prt-properties-head"><strong>Properties</strong><button class="prt-btn" id="prt-prop-close" style="min-height:32px">Hide</button></div>
          <div id="prt-properties-body"></div>
        </aside>
      </div>
      <button id="prt-mobile-gear" aria-label="Toggle properties">⚙</button>
      <input id="prt-photo-input" type="file" accept="image/*" hidden>
    `;
    document.body.appendChild(host);
    $('#prt-close').onclick = function () { closeDesigner(false); };
    $('#prt-undo').onclick = undo; $('#prt-redo').onclick = redo;
    $('#prt-zoom-in').onclick = function () { setZoom(d, Math.min(2.5, d.zoom + .1)); };
    $('#prt-zoom-out').onclick = function () { setZoom(d, Math.max(.25, d.zoom - .1)); };
    $('#prt-zoom-label').onclick = function () { setZoom(d, 1); };
    $('#prt-fit').onclick = function () { fitPage(d); };
    $('#prt-insert-details').onclick = showDetailsPicker;
    $('#prt-add-line').onclick = function () { beginLineDraw('line'); };
    $('#prt-add-arrow').onclick = function () { beginLineDraw('arrow'); };
    $('#prt-add-photo').onclick = function () { $('#prt-photo-input').click(); };
    $('#prt-photo-input').onchange = handlePhotoUpload;
    $('#prt-add-map').onclick = insertMiniMap;
    $('#prt-add-scale').onclick = function () { addElement({ type: 'scale', title: 'Scale Bar', x: 8, y: 88, w: 28, h: 5 }); };
    $('#prt-add-north').onclick = function () { addElement({ type: 'north', title: 'North Arrow', x: 85, y: 7, w: 8, h: 12 }); };
    $('#prt-export').onclick = exportPDF;
    $('#prt-print').onclick = printReport;
    $('#prt-mobile-gear').onclick = toggleProperties;
    $('#prt-prop-close').onclick = toggleProperties;
    $('#prt-properties').addEventListener('click', function (e) {
      if (e.target.classList.contains('prt-properties-handle')) toggleProperties();
    });
    host.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && d.drawing) { d.drawing = null; renderPage(d); toast('Drawing cancelled.'); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    });
    renderTabs(d); renderPage(d); renderProperties(d); updateUndoButtons(d);
    setTimeout(function () { fitPage(d); }, 80);
  }
  function closeDesigner(fromPop) {
    if (!current || current.mode !== 'designer') return;
    var d = current.designer;
    if (d.commitTimer) clearTimeout(d.commitTimer);
    try { window.removeEventListener('popstate', d.popstateHandler); } catch (_) {}
    d.pointerCleanup.forEach(function (fn) { try { fn(); } catch (_) {} });
    var el = $('#prt-designer'); if (el) el.remove();
    current = null; ensureButton();
    if (!fromPop) {
      try { if (history.state && history.state.prt === 'designer') history.back(); } catch (_) {}
    }
  }
  function toggleProperties() {
    var p = $('#prt-properties'); if (p) p.classList.toggle('open');
  }
  function renderTabs(d) {
    var host = $('#prt-pages-tabs'); if (!host) return;
    host.innerHTML = '';
    d.pages.forEach(function (p, i) {
      var b = document.createElement('button');
      b.className = 'prt-page-tab' + (i === d.pageIndex ? ' active' : '');
      b.textContent = p.title || ('Page ' + (i + 1));
      b.onclick = function () { d.pageIndex = i; d.selected = null; renderTabs(d); renderPage(d); renderProperties(d); };
      host.appendChild(b);
    });
    if (d.pages.length > 1) {
      var add = document.createElement('button'); add.className = 'prt-page-tab'; add.textContent = '+ Page';
      add.onclick = function () {
        var source = activePage(d), p = clone(source); p.id = id('page'); p.title = 'Page ' + (d.pages.length + 1);
        p.elements = p.elements.map(function (el) { el.id = id('el'); return el; });
        d.pages.push(p); d.pageIndex = d.pages.length - 1; renderTabs(d); renderPage(d); renderProperties(d); pushHistory(d, true);
      };
      host.appendChild(add);
    }
  }
  function setZoom(d, z) {
    d.zoom = z;
    var label = $('#prt-zoom-label'); if (label) label.textContent = Math.round(z * 100) + '%';
    var wrap = $('#prt-zoom-wrap'); if (wrap) wrap.style.transform = 'scale(' + z + ')';
    if (wrap) wrap.style.marginBottom = (activePage(d).height * 3.7795 * (z - 1)) + 'px';
  }
  function fitPage(d) {
    var ws = $('#prt-workspace'); if (!ws) return;
    var p = activePage(d), dims = pageSize(p.size, p.orientation);
    var pxW = dims[0] * 3.7795, pxH = dims[1] * 3.7795;
    var z = Math.min((ws.clientWidth - 32) / pxW, (ws.clientHeight - 75) / pxH, 1);
    setZoom(d, Math.max(.25, Math.min(1, z)));
  }
  function renderPage(d) {
    var p = activePage(d), page = $('#prt-page'); if (!page) return;
    var dims = pageSize(p.size, p.orientation);
    p.width = dims[0]; p.height = dims[1];
    page.style.width = (p.width * 3.7795) + 'px';
    page.style.height = (p.height * 3.7795) + 'px';
    page.innerHTML = '';
    if (p.headerOn) {
      var h = document.createElement('div'); h.className = 'prt-page-header';
      h.textContent = p.header; h.style.fontSize = (p.headerSize * 1.333) + 'px'; page.appendChild(h);
    }
    p.elements.forEach(function (el) {
      var node = renderElementDOM(el, p, d);
      if (!node) return;
      node.classList.add('prt-element');
      node.dataset.elementId = el.id;
      node.style.left = el.x + '%'; node.style.top = el.y + '%'; node.style.width = el.w + '%'; node.style.height = el.h + '%';
      if (d.selected === el.id) node.classList.add('selected');
      if (el.type !== 'line' && el.type !== 'arrow') {
        var lab = document.createElement('span'); lab.className = 'prt-el-label'; lab.textContent = el.title || el.type; node.appendChild(lab);
      }
      node.addEventListener('click', function (e) {
        if (d.drawing) return;
        if (e.target.closest && e.target.closest('[data-line-handle]')) return;
        d.selected = el.id; renderPage(d); renderProperties(d); e.stopPropagation();
      });
      attachElementDrag(node, el, d);
      page.appendChild(node);
    });
    page.onclick = function (e) {
      if (!d.drawing) { d.selected = null; renderPage(d); renderProperties(d); }
      else handleDrawingClick(e, d);
    };
    if (d.drawing) page.classList.add('prt-linemode'); else page.classList.remove('prt-linemode');
    renderProperties(d);
    setZoom(d, d.zoom);
  }
  function elementStyle(el) {
    return 'box-sizing:border-box;';
  }
  function renderElementDOM(el, p, d) {
    var node = document.createElement('div');
    node.style.cssText = elementStyle(el);
    if (el.type === 'sketch') {
      node.className = 'prt-sketch';
      node.innerHTML = renderSketchSVG(p, el);
    } else if (el.type === 'details') {
      node.className = 'prt-details';
      node.style.fontSize = (p.detailFontSize * 1.333) + 'px';
      node.innerHTML = renderDetails(p, el);
    } else if (el.type === 'qr') {
      node.className = 'prt-qr';
      var qr = makeQRData(p, el);
      if (qr) {
        var img = document.createElement('img'); img.src = qr; img.alt = 'Plot QR code'; node.appendChild(img);
      } else node.innerHTML = '<div style="font-size:11px;text-align:center">QR library unavailable</div>';
    } else if (el.type === 'line' || el.type === 'arrow') {
      node.style.overflow = 'visible';
      node.innerHTML = renderLineSVG(el);
    } else if (el.type === 'photo') {
      if (el.src) {
        var img2 = document.createElement('img'); img2.src = el.src; img2.style.width = '100%'; img2.style.height = '100%';
        img2.style.objectFit = el.fit || 'contain'; img2.style.opacity = el.opacity == null ? 1 : el.opacity;
        img2.style.borderRadius = (el.radius || 0) + 'px'; img2.style.border = (el.borderWidth || 0) + 'px solid ' + (el.borderColor || '#111827'); node.appendChild(img2);
      } else node.textContent = 'Photo';
    } else if (el.type === 'minimap') {
      if (el._cachedImg) {
        var m = document.createElement('img'); m.className = 'prt-mini-map'; m.src = el._cachedImg; m.style.border = (el.borderWidth || 1) + 'px solid ' + (el.borderColor || '#111827'); node.appendChild(m);
      } else {
        node.style.background = '#e5e7eb'; node.style.color = '#374151'; node.style.display = 'grid'; node.style.placeItems = 'center'; node.textContent = 'Location map — use Refresh in properties';
      }
    } else if (el.type === 'scale') {
      node.innerHTML = '<div style="position:absolute;left:8%;right:8%;bottom:22%;height:3px;background:' + esc(el.color || '#111827') + '"></div><div style="position:absolute;left:8%;bottom:0;font-size:10px;color:' + esc(el.color || '#111827') + '">' + esc(el.label || '0     100 m') + '</div>';
    } else if (el.type === 'north') {
      var style = el.style || 'classic', color = el.color || '#111827';
      node.innerHTML = style === 'compass'
        ? '<svg viewBox="0 0 100 120" width="100%" height="100%"><circle cx="50" cy="60" r="36" fill="none" stroke="' + color + '" stroke-width="3"/><path d="M50 12 L64 62 L50 52 L36 62 Z" fill="' + color + '"/><text x="50" y="9" text-anchor="middle" font-size="14" fill="' + color + '">N</text></svg>'
        : '<svg viewBox="0 0 100 120" width="100%" height="100%"><path d="M50 8 L82 92 L50 73 L18 92 Z" fill="' + color + '"/><text x="50" y="112" text-anchor="middle" font-size="18" fill="' + color + '">N</text></svg>';
    } else {
      var plug = plugins.find(function (x) { return x.elementType === el.type; });
      if (plug && typeof plug.renderDOM === 'function') {
        try { return plug.renderDOM(el, 1, d) || node; } catch (e) { console.warn('PlotReportTool plugin render failed', e); }
      }
      node.textContent = el.title || el.type;
    }
    return node;
  }
  function renderSketchSVG(p, el) {
    var plots = p.plots || [];
    var all = [];
    plots.forEach(function (plot) { (plot.coordsProj || []).forEach(function (c) { all.push(c); }); });
    if (!all.length) return '';
    var minX = Math.min.apply(null, all.map(function (c) { return c[0]; }));
    var maxX = Math.max.apply(null, all.map(function (c) { return c[0]; }));
    var minY = Math.min.apply(null, all.map(function (c) { return c[1]; }));
    var maxY = Math.max.apply(null, all.map(function (c) { return c[1]; }));
    var spanX = maxX - minX || 1, spanY = maxY - minY || 1;
    var pad = 45, W = 1000, H = 650;
    var scale = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanY);
    var ox = (W - spanX * scale) / 2, oy = (H - spanY * scale) / 2;
    function xy(c) { return [ox + (c[0] - minX) * scale, H - (oy + (c[1] - minY) * scale)]; }
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '">';
    svg += '<rect width="100%" height="100%" fill="#fff"/>';
    plots.forEach(function (plot, pi) {
      var pts = plot.coordsProj.map(xy);
      var points = pts.map(function (c) { return c[0] + ',' + c[1]; }).join(' ');
      svg += '<polygon points="' + points + '" fill="' + esc(p.fillColor) + '" fill-opacity="' + p.fillOpacity + '" stroke="' + esc(p.boundaryColor) + '" stroke-width="' + (p.boundaryWidth * 2) + '" ' + (p.boundaryDash !== 'solid' ? 'stroke-dasharray="' + esc(p.boundaryDash === 'dashed' ? '12 8' : '2 7') + '"' : '') + '/>';
      if (p.verticesOn) pts.forEach(function (c) {
        if (p.vertexShape === 'square') svg += '<rect x="' + (c[0] - p.vertexSize * 3) + '" y="' + (c[1] - p.vertexSize * 3) + '" width="' + (p.vertexSize * 6) + '" height="' + (p.vertexSize * 6) + '" fill="' + esc(p.vertexColor) + '" stroke="#fff" stroke-width="2"/>';
        else if (p.vertexShape === 'diamond') svg += '<rect x="' + (c[0] - p.vertexSize * 3) + '" y="' + (c[1] - p.vertexSize * 3) + '" width="' + (p.vertexSize * 6) + '" height="' + (p.vertexSize * 6) + '" transform="rotate(45 ' + c[0] + ' ' + c[1] + ')" fill="' + esc(p.vertexColor) + '" stroke="#fff" stroke-width="2"/>';
        else svg += '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="' + (p.vertexSize * 3) + '" fill="' + esc(p.vertexColor) + '" stroke="#fff" stroke-width="2"/>';
      });
      if (p.labelField) {
        var vals = plot.attributes[p.labelField];
        var cxy = xy(centroid(plot.coordsProj));
        var yoff = p.labelPosition === 'above' ? -15 : (p.labelPosition === 'below' ? 25 : 5);
        svg += '<text x="' + cxy[0] + '" y="' + (cxy[1] + yoff) + '" text-anchor="middle" font-family="Arial,sans-serif" font-size="' + (p.labelSize * 2) + '" fill="' + esc(p.labelColor) + '">' + esc(vals == null ? '' : vals) + '</text>';
      }
      if (p.dimensionStyle !== 'none' && pts.length > 1) {
        for (var i = 0; i < pts.length; i++) {
          var a = pts[i], b = pts[(i + 1) % pts.length];
          var midX = (a[0] + b[0]) / 2, midY = (a[1] + b[1]) / 2;
          var len = Math.hypot(plot.coordsProj[(i + 1) % pts.length][0] - plot.coordsProj[i][0], plot.coordsProj[(i + 1) % pts.length][1] - plot.coordsProj[i][1]);
          var text = fmt(len * (UNITS.length[p.lengthUnit] || UNITS.length.m).factor, 1);
          var dx = b[0] - a[0], dy = b[1] - a[1], norm = Math.hypot(dx, dy) || 1;
          var nx = dy / norm, ny = -dx / norm;
          var tx = midX + nx * p.dimensionOffset * 5, ty = midY + ny * p.dimensionOffset * 5;
          if (p.dimensionStyle === 'arrows') {
            svg += '<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '" stroke="' + esc(p.dimensionColor) + '" stroke-width="1.2" opacity=".6"/>';
          } else if (p.dimensionStyle === 'ticks') {
            svg += '<line x1="' + (midX - nx * 7) + '" y1="' + (midY - ny * 7) + '" x2="' + (midX + nx * 7) + '" y2="' + (midY + ny * 7) + '" stroke="' + esc(p.dimensionColor) + '" stroke-width="2"/>';
          }
          if (p.dimensionStyle !== 'text') svg += '<text x="' + tx + '" y="' + ty + '" text-anchor="middle" font-family="Arial,sans-serif" font-size="' + (p.dimensionSize * 1.8) + '" fill="' + esc(p.dimensionColor) + '" stroke="#fff" stroke-width="4" paint-order="stroke">' + esc(text) + '</text>';
          else svg += '<text x="' + tx + '" y="' + ty + '" text-anchor="middle" font-family="Arial,sans-serif" font-size="' + (p.dimensionSize * 1.8) + '" fill="' + esc(p.dimensionColor) + '">' + esc(text) + '</text>';
        }
      }
    });
    svg += '</svg>';
    return svg;
  }
  function renderDetails(p, el) {
    var plot = p.plots[Math.min(el.plotIndex || 0, p.plots.length - 1)];
    if (!plot) return '';
    var rows = p.details.filter(function (d) { return d.enabled; }).map(function (d) {
      var v = plot.attributes[d.key];
      return '<div style="display:flex;gap:6px;border-bottom:1px solid #e5e7eb;padding:3px 0"><strong style="min-width:38%;font-weight:650">' + esc(d.label || d.key) + '</strong><span>' + esc(v == null ? '' : v) + '</span></div>';
    }).join('');
    rows += '<div style="display:flex;gap:6px;border-bottom:1px solid #e5e7eb;padding:3px 0"><strong style="min-width:38%">Perimeter</strong><span>' + esc(lengthValue(plot, p.lengthUnit)) + '</span></div>';
    rows += '<div style="display:flex;gap:6px;padding:3px 0"><strong style="min-width:38%">Area</strong><span>' + esc(areaValue(plot, p.areaUnit)) + '</span></div>';
    return rows;
  }
  function makeQRData(p, el) {
    if (el.qrData) return el.qrData;
    if (typeof window.qrcode !== 'function') return '';
    var plot = p.plots[Math.min(el.plotIndex || 0, p.plots.length - 1)];
    if (!plot) return '';
    var text = [];
    Object.keys(plot.attributes).forEach(function (k) { text.push(k + ': ' + plot.attributes[k]); });
    text.push('Longitude: ' + plot.centerLonLat[0], 'Latitude: ' + plot.centerLonLat[1]);
    text.push('Area: ' + areaValue(plot, p.areaUnit), 'Perimeter: ' + lengthValue(plot, p.lengthUnit));
    try {
      var qr = window.qrcode(0, 'M');
      if (window.qrcode.stringToBytesFuncs && window.qrcode.stringToBytesFuncs['UTF-8']) {
        window.qrcode.stringToBytes = window.qrcode.stringToBytesFuncs['UTF-8'];
      }
      qr.addData(text.join('\n'), 'Byte'); qr.make();
      return qr.createDataURL(5, 2);
    } catch (e) { console.warn('QR generation failed', e); return ''; }
  }
  function renderLineSVG(el) {
    var x1 = el.x1 == null ? 5 : el.x1, y1 = el.y1 == null ? 5 : el.y1;
    var x2 = el.x2 == null ? 95 : el.x2, y2 = el.y2 == null ? 95 : el.y2;
    var color = esc(el.color || '#dc2626'), width = Number(el.lineWidth || 2);
    var dash = el.dash && el.dash !== 'solid' ? (el.dash === 'dashed' ? '8 5' : '2 4') : '';
    var marker = el.type === 'arrow' ? '<marker id="prt-arrow-' + esc(el.id) + '" markerWidth="' + (el.headSize || 8) + '" markerHeight="' + (el.headSize || 8) + '" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="' + color + '"/></marker>' : '';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%" style="overflow:visible"><defs>' + marker + '</defs><line class="prt-hitline" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke-linecap="round"/><line class="prt-visibleline" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + color + '" stroke-width="' + width + '" stroke-dasharray="' + dash + '" ' + (el.type === 'arrow' ? 'marker-end="url(#prt-arrow-' + esc(el.id) + ')"' : '') + '/><circle class="prt-handle" data-line-handle="start" cx="' + x1 + '" cy="' + y1 + '" r="3"/><circle class="prt-handle" data-line-handle="end" cx="' + x2 + '" cy="' + y2 + '" r="3"/></svg>';
  }
  function attachElementDrag(node, el, d) {
    if (el.type === 'line' || el.type === 'arrow') {
      var svg = $('svg', node);
      if (!svg) return;
      var drag = null;
      svg.addEventListener('pointerdown', function (e) {
        var handle = e.target.getAttribute && e.target.getAttribute('data-line-handle');
        if (!handle && !e.target.classList.contains('prt-hitline') && !e.target.classList.contains('prt-visibleline')) return;
        e.preventDefault(); e.stopPropagation();
        d.selected = el.id;
        var page = $('#prt-page'), rect = page.getBoundingClientRect();
        drag = { handle: handle || 'move', x: e.clientX, y: e.clientY, x1: el.x1, y1: el.y1, x2: el.x2, y2: el.y2, rect: rect };
        try { svg.setPointerCapture(e.pointerId); } catch (_) {}
        renderProperties(d);
      });
      svg.addEventListener('pointermove', function (e) {
        if (!drag) return;
        var dx = (e.clientX - drag.x) / drag.rect.width * 100;
        var dy = (e.clientY - drag.y) / drag.rect.height * 100;
        if (drag.handle === 'start') { el.x1 = clamp(drag.x1 + dx, 0, 100); el.y1 = clamp(drag.y1 + dy, 0, 100); }
        else if (drag.handle === 'end') { el.x2 = clamp(drag.x2 + dx, 0, 100); el.y2 = clamp(drag.y2 + dy, 0, 100); }
        else { el.x1 = clamp(drag.x1 + dx, 0, 100); el.y1 = clamp(drag.y1 + dy, 0, 100); el.x2 = clamp(drag.x2 + dx, 0, 100); el.y2 = clamp(drag.y2 + dy, 0, 100); }
        renderPage(d);
      });
      var end = function () { if (drag) { drag = null; pushHistory(d, true); } };
      svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
      return;
    }
    var start = null;
    node.addEventListener('pointerdown', function (e) {
      if (d.drawing || e.target.closest && e.target.closest('[data-line-handle]')) return;
      if (e.target.closest && e.target.closest('button,input,select,textarea')) return;
      if (e.button != null && e.button !== 0) return;
      start = { x: e.clientX, y: e.clientY, left: el.x, top: el.y, moved: false };
      try { node.setPointerCapture(e.pointerId); } catch (_) {}
    });
    node.addEventListener('pointermove', function (e) {
      if (!start) return;
      var rect = $('#prt-page').getBoundingClientRect();
      var dx = (e.clientX - start.x) / rect.width * 100, dy = (e.clientY - start.y) / rect.height * 100;
      if (Math.abs(dx) + Math.abs(dy) > .3) start.moved = true;
      if (!start.moved) return;
      el.x = clamp(start.left + dx, 0, 100 - el.w);
      el.y = clamp(start.top + dy, 0, 100 - el.h);
      node.style.left = el.x + '%'; node.style.top = el.y + '%';
    });
    var finish = function () { if (start && start.moved) { pushHistory(d, true); renderProperties(d); } start = null; };
    node.addEventListener('pointerup', finish); node.addEventListener('pointercancel', finish);
  }
  function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }
  function addElement(el) {
    var d = current && current.designer; if (!d) return;
    el.id = id('el'); activePage(d).elements.push(el); d.selected = el.id;
    renderPage(d); renderProperties(d); pushHistory(d, true);
  }
  function beginLineDraw(type) {
    var d = current && current.designer; if (!d) return;
    d.drawing = { type: type, start: null };
    toast('Click a start point, then an end point. Press Esc to cancel.');
    renderPage(d);
  }
  function handleDrawingClick(e, d) {
    var page = $('#prt-page'), rect = page.getBoundingClientRect();
    var x = clamp((e.clientX - rect.left) / rect.width * 100, 0, 100);
    var y = clamp((e.clientY - rect.top) / rect.height * 100, 0, 100);
    if (!d.drawing.start) { d.drawing.start = [x, y]; toast('Start point set. Click the end point.'); return; }
    var s = d.drawing.start, type = d.drawing.type;
    var el = { id: id('el'), type: type, title: type === 'arrow' ? 'Arrow' : 'Line', x: Math.min(s[0], x), y: Math.min(s[1], y), w: Math.max(4, Math.abs(x - s[0])), h: Math.max(4, Math.abs(y - s[1])), x1: (s[0] <= x ? (s[0] - Math.min(s[0], x)) / Math.max(4, Math.abs(x - s[0])) * 100 : 100), y1: (s[1] <= y ? (s[1] - Math.min(s[1], y)) / Math.max(4, Math.abs(y - s[1])) * 100 : 100), x2: (x >= s[0] ? (x - Math.min(s[0], x)) / Math.max(4, Math.abs(x - s[0])) * 100 : 0), y2: (y >= s[1] ? (y - Math.min(s[1], y)) / Math.max(4, Math.abs(y - s[1])) * 100 : 0), color: '#dc2626', lineWidth: 2, dash: 'solid', headSize: 8 };
    activePage(d).elements.push(el); d.selected = el.id; d.drawing = null;
    renderPage(d); renderProperties(d); pushHistory(d, true);
  }
  function showDetailsPicker() {
    var d = current && current.designer; if (!d) return;
    var p = activePage(d), plot = p.plots[0], keys = Object.keys(plot.attributes);
    var html = '<p>Select attributes to display. Labels are editable; selection is saved on this page.</p><div style="max-height:45vh;overflow:auto">';
    keys.forEach(function (key) {
      var item = p.details.find(function (x) { return x.key === key; }) || { key: key, label: key, enabled: false };
      html += '<div class="prt-row" style="margin:7px 0"><label style="display:flex;gap:6px;align-items:center;min-width:26%"><input type="checkbox" data-detail-key="' + esc(key) + '" ' + (item.enabled ? 'checked' : '') + '> ' + esc(key) + '</label><input data-detail-label="' + esc(key) + '" value="' + esc(item.label) + '" style="flex:1;min-width:100px;padding:7px"></div>';
    });
    html += '</div><p id="prt-details-preview" style="background:#0b1220;padding:10px;border-radius:8px">Preview: ' + esc(keys.slice(0, 3).map(function (k) { return k + ': ' + plot.attributes[k]; }).join(' · ')) + '</p>';
    var modal = showModal('Insert Details', html, [
      { label: 'Cancel', action: function () {} },
      { label: 'Apply details', primary: true, action: function () {
        var checks = $all('[data-detail-key]', modal), labels = $all('[data-detail-label]', modal);
        p.details = keys.map(function (key) {
          var check = checks.find(function (x) { return x.getAttribute('data-detail-key') === key; });
          var label = labels.find(function (x) { return x.getAttribute('data-detail-label') === key; });
          return { key: key, label: label ? label.value : key, enabled: !!(check && check.checked) };
        });
        var el = p.elements.find(function (x) { return x.type === 'details'; });
        if (!el) { el = { id: id('el'), type: 'details', title: 'Details', x: 5, y: 63, w: 55, h: 31, plotIndex: 0 }; p.elements.push(el); }
        d.selected = el.id; renderPage(d); renderProperties(d); pushHistory(d, true);
      } }
    ]);
    $all('[data-detail-key], [data-detail-label]', modal).forEach(function (el) {
      el.addEventListener('input', function () {
        var enabled = $all('[data-detail-key]:checked', modal).map(function (x) { return x.getAttribute('data-detail-key') + ': ' + (plot.attributes[x.getAttribute('data-detail-key')] || ''); });
        var preview = $('#prt-details-preview', modal); if (preview) preview.textContent = 'Preview: ' + enabled.join(' · ');
      });
    });
  }
  function handlePhotoUpload(e) {
    var d = current && current.designer, file = e.target.files && e.target.files[0];
    if (!d || !file) return;
    if (!/^image\//.test(file.type)) { toast('Please choose an image file.'); return; }
    var reader = new FileReader();
    reader.onload = function () {
      addElement({ type: 'photo', title: file.name, src: reader.result, fit: 'contain', opacity: 1, radius: 0, borderWidth: 0, borderColor: '#111827', x: 65, y: 62, w: 28, h: 28 });
      e.target.value = '';
    };
    reader.readAsDataURL(file);
  }
  function insertMiniMap() {
    var d = current && current.designer; if (!d) return;
    addElement({ type: 'minimap', title: 'Location Map', x: 66, y: 65, w: 28, h: 27, zoom: 14, marker: true, basemap: true, borderWidth: 1, borderColor: '#111827', _cachedImg: '' });
    refreshMiniMap(activePage(d).elements.find(function (x) { return x.id === d.selected; }), d);
  }
  function refreshMiniMap(el, d) {
    if (!el || !d) return;
    var p = activePage(d), plot = p.plots[Math.min(el.plotIndex || 0, p.plots.length - 1)];
    if (!plot) return;
    var lon = plot.centerLonLat[0], lat = plot.centerLonLat[1], z = clamp(Number(el.zoom || 14), 8, 18);
    var n = Math.pow(2, z), xt = (lon + 180) / 360 * n;
    var latRad = lat * Math.PI / 180, yt = (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * n;
    var tx = Math.floor(xt), ty = Math.floor(yt), px = (xt - tx) * 256, py = (yt - ty) * 256;
    if (!el.basemap) { el._cachedImg = ''; renderPage(d); pushHistory(d, true); return; }
    var canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256;
    var ctx = canvas.getContext('2d'); ctx.fillStyle = '#e5e7eb'; ctx.fillRect(0, 0, 256, 256);
    var centerPx = 256, centerPy = 256;
    var loaded = 0, total = 9, failed = false;
    function finish() {
      loaded++;
      if (loaded < total) return;
      try {
        var crop = document.createElement('canvas'); crop.width = 256; crop.height = 256;
        var c = crop.getContext('2d');
        c.drawImage(canvas, 256 - px, 256 - py, 256, 256, 0, 0, 256, 256);
        if (el.marker) {
          c.fillStyle = '#dc2626'; c.beginPath(); c.arc(128, 128, 6, 0, Math.PI * 2); c.fill();
          c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
        }
        el._cachedImg = crop.toDataURL('image/jpeg', .85);
      } catch (_) { el._cachedImg = ''; failed = true; }
      renderPage(d); pushHistory(d, true);
      if (failed) toast('Map tiles could not be rasterized (network/CORS restriction).');
      else toast('Location map refreshed.');
    }
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      (function (x, y) {
        var img = new Image(); img.crossOrigin = 'anonymous';
        img.onload = function () { try { ctx.drawImage(img, (x + 1) * 256, (y + 1) * 256); } catch (_) {} finish(); };
        img.onerror = function () { finish(); };
        img.src = 'https://tile.openstreetmap.org/' + z + '/' + (tx + x) + '/' + (ty + y) + '.png';
      })(dx, dy);
    }
  }
  function renderProperties(d) {
    var body = $('#prt-properties-body'); if (!body) return;
    var p = activePage(d), el = p.elements.find(function (x) { return x.id === d.selected; });
    var html = '';
    html += section('Page setup', [
      selectField('Paper size', 'page-size', p.size, ['A4','A3','A2','Letter','Legal']),
      selectField('Orientation', 'page-orientation', p.orientation, ['Portrait','Landscape']),
      selectField('Projection', 'projection', p.projection, PROJECTIONS.concat(['Custom EPSG…'])),
      selectField('Length unit', 'length-unit', p.lengthUnit, Object.keys(UNITS.length)),
      selectField('Area unit', 'area-unit', p.areaUnit, Object.keys(UNITS.area)),
      checkField('Show page header', 'header-on', p.headerOn),
      textField('Header text', 'header-text', p.header),
      rangeField('Header font size', 'header-size', p.headerSize, 8, 32, 1)
    ]);
    html += section('Sketch style', [
      selectField('Label field', 'label-field', p.labelField, Object.keys(p.plots[0].attributes)),
      selectField('Label position', 'label-position', p.labelPosition || 'center', ['center','above','below']),
      rangeField('Label font size', 'label-size', p.labelSize, 6, 24, 1),
      colorField('Label color', 'label-color', p.labelColor),
      colorField('Boundary color', 'boundary-color', p.boundaryColor),
      rangeField('Boundary width', 'boundary-width', p.boundaryWidth, .3, 5, .1),
      selectField('Boundary pattern', 'boundary-dash', p.boundaryDash, ['solid','dashed','dotted']),
      colorField('Fill color', 'fill-color', p.fillColor),
      rangeField('Fill opacity', 'fill-opacity', p.fillOpacity, 0, .8, .02),
      selectField('Dimensions', 'dimension-style', p.dimensionStyle, ['arrows','ticks','text','none']),
      colorField('Dimension color', 'dimension-color', p.dimensionColor),
      rangeField('Dimension font size', 'dimension-size', p.dimensionSize, 5, 16, 1),
      rangeField('Dimension offset', 'dimension-offset', p.dimensionOffset, 0, 15, 1),
      rangeField('Arrow head size', 'arrow-size', p.arrowSize, 1, 8, 1),
      checkField('Show vertices', 'vertices-on', p.verticesOn),
      rangeField('Vertex size', 'vertex-size', p.vertexSize, 1, 5, .5),
      selectField('Vertex shape', 'vertex-shape', p.vertexShape, ['circle','square','diamond']),
      colorField('Vertex color', 'vertex-color', p.vertexColor),
      rangeField('Details font size', 'detail-font-size', p.detailFontSize, 6, 18, 1)
    ]);
    if (el) {
      html += section('Selected element: ' + (el.title || el.type), [
        textField('Title', 'el-title', el.title || ''),
        rangeField('Left (%)', 'el-x', el.x, 0, 95, 1),
        rangeField('Top (%)', 'el-y', el.y, 0, 95, 1),
        rangeField('Width (%)', 'el-w', el.w, 3, 100, 1),
        rangeField('Height (%)', 'el-h', el.h, 3, 100, 1)
      ]);
      if (el.type === 'line' || el.type === 'arrow') {
        html += section('Line / arrow', [
          colorField('Color', 'el-color', el.color || '#dc2626'),
          rangeField('Width', 'el-line-width', el.lineWidth || 2, .5, 8, .5),
          selectField('Dash', 'el-dash', el.dash || 'solid', ['solid','dashed','dotted']),
          rangeField('Arrow head size', 'el-head-size', el.headSize || 8, 3, 16, 1)
        ]);
      }
      if (el.type === 'photo') {
        html += section('Photo', [
          selectField('Object fit', 'photo-fit', el.fit || 'contain', ['contain','cover','fill']),
          rangeField('Opacity', 'photo-opacity', el.opacity == null ? 1 : el.opacity, 0, 1, .05),
          rangeField('Border radius', 'photo-radius', el.radius || 0, 0, 30, 1),
          rangeField('Border width', 'photo-border-width', el.borderWidth || 0, 0, 8, 1),
          colorField('Border color', 'photo-border-color', el.borderColor || '#111827')
        ]);
      }
      if (el.type === 'minimap') {
        html += section('Location map', [
          rangeField('Zoom', 'map-zoom', el.zoom || 14, 8, 18, 1),
          checkField('Show marker', 'map-marker', el.marker !== false),
          checkField('Use OSM basemap', 'map-basemap', el.basemap !== false),
          rangeField('Border width', 'map-border-width', el.borderWidth || 1, 0, 8, 1),
          colorField('Border color', 'map-border-color', el.borderColor || '#111827'),
          '<button class="prt-btn primary" id="prt-refresh-map">↻ Refresh location map</button>'
        ]);
      }
      if (el.type === 'north') {
        html += section('North arrow', [
          selectField('Style', 'north-style', el.style || 'classic', ['classic','simple','compass']),
          colorField('Color', 'north-color', el.color || '#111827')
        ]);
      }
      if (el.type === 'scale') {
        html += section('Scale bar', [
          selectField('Style', 'scale-style', el.style || 'simple', ['simple','alternating']),
          rangeField('Segments', 'scale-segments', el.segments || 4, 2, 8, 1),
          colorField('Color', 'scale-color', el.color || '#111827'),
          selectField('Unit', 'scale-unit', el.unit || 'm', ['m','km','ft','mi']),
          textField('Label', 'scale-label', el.label || '0     100 m')
        ]);
      }
      html += '<div class="prt-row"><button class="prt-btn danger" id="prt-delete-element">Delete element</button></div>';
    } else {
      html += '<p style="color:#9ca3af;font-size:13px">Select an element on the page to edit its position and style. Drag elements directly on the page.</p>';
    }
    body.innerHTML = html;
    bindProperties(d, p, el);
  }
  function section(title, fields) {
    return '<details class="prt-section" open><summary>' + esc(title) + '</summary><div class="prt-section-content">' + fields.join('') + '</div></details>';
  }
  function textField(label, name, value) {
    return '<label class="prt-field">' + esc(label) + '<input type="text" data-prop="' + name + '" value="' + esc(value == null ? '' : value) + '"></label>';
  }
  function rangeField(label, name, value, min, max, step) {
    return '<label class="prt-field">' + esc(label) + ' <span data-range-label="' + name + '">' + esc(value) + '</span><input type="range" data-prop="' + name + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + Number(value) + '"></label>';
  }
  function colorField(label, name, value) {
    return '<label class="prt-field">' + esc(label) + '<input type="color" data-prop="' + name + '" value="' + esc(value || '#111827') + '"></label>';
  }
  function checkField(label, name, checked) {
    return '<label class="prt-check"><input type="checkbox" data-prop="' + name + '" ' + (checked ? 'checked' : '') + '> ' + esc(label) + '</label>';
  }
  function selectField(label, name, value, options) {
    return '<label class="prt-field">' + esc(label) + '<select data-prop="' + name + '">' + options.map(function (o) { return '<option value="' + esc(o) + '" ' + (String(o) === String(value) ? 'selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></label>';
  }
  function bindProperties(d, p, el) {
    var body = $('#prt-properties-body');
    $all('[data-prop]', body).forEach(function (input) {
      input.addEventListener('input', function () { applyProperty(input, d, p, el, false); });
      input.addEventListener('change', function () { applyProperty(input, d, p, el, true); });
    });
    var refresh = $('#prt-refresh-map', body);
    if (refresh) refresh.onclick = function () { refreshMiniMap(el, d); };
    var del = $('#prt-delete-element', body);
    if (del) del.onclick = function () {
      p.elements = p.elements.filter(function (x) { return x.id !== el.id; }); d.selected = null; renderPage(d); renderProperties(d); pushHistory(d, true);
    };
  }
  function applyProperty(input, d, p, el, commit) {
    var key = input.getAttribute('data-prop'), value = input.type === 'checkbox' ? input.checked : (input.type === 'range' ? Number(input.value) : input.value);
    var map = {
      'page-size': ['size', p], 'page-orientation': ['orientation', p],
      'length-unit': ['lengthUnit', p], 'area-unit': ['areaUnit', p],
      'header-on': ['headerOn', p], 'header-text': ['header', p], 'header-size': ['headerSize', p],
      'label-field': ['labelField', p], 'label-position': ['labelPosition', p], 'label-size': ['labelSize', p], 'label-color': ['labelColor', p],
      'boundary-color': ['boundaryColor', p], 'boundary-width': ['boundaryWidth', p], 'boundary-dash': ['boundaryDash', p],
      'fill-color': ['fillColor', p], 'fill-opacity': ['fillOpacity', p],
      'dimension-style': ['dimensionStyle', p], 'dimension-color': ['dimensionColor', p], 'dimension-size': ['dimensionSize', p],
      'dimension-offset': ['dimensionOffset', p], 'arrow-size': ['arrowSize', p],
      'vertices-on': ['verticesOn', p], 'vertex-size': ['vertexSize', p], 'vertex-shape': ['vertexShape', p], 'vertex-color': ['vertexColor', p],
      'detail-font-size': ['detailFontSize', p],
      'el-title': ['title', el], 'el-x': ['x', el], 'el-y': ['y', el], 'el-w': ['w', el], 'el-h': ['h', el],
      'el-color': ['color', el], 'el-line-width': ['lineWidth', el], 'el-dash': ['dash', el], 'el-head-size': ['headSize', el],
      'photo-fit': ['fit', el], 'photo-opacity': ['opacity', el], 'photo-radius': ['radius', el], 'photo-border-width': ['borderWidth', el], 'photo-border-color': ['borderColor', el],
      'map-zoom': ['zoom', el], 'map-marker': ['marker', el], 'map-basemap': ['basemap', el], 'map-border-width': ['borderWidth', el], 'map-border-color': ['borderColor', el],
      'north-style': ['style', el], 'north-color': ['color', el],
      'scale-style': ['style', el], 'scale-segments': ['segments', el], 'scale-color': ['color', el], 'scale-unit': ['unit', el], 'scale-label': ['label', el]
    };
    if (key === 'projection') {
      var code = value;
      if (code === 'Custom EPSG…') {
        code = window.prompt('Enter a registered projection code, e.g. EPSG:32643', p.projection);
        if (!code) { input.value = p.projection; return; }
      }
      try {
        code = normalizeProjection(code);
        p.projection = code;
        p.plots.forEach(function (plot) { recalcPlot(plot, code); });
        toast('Projection set to ' + code + '. Measurements recalculated.');
        renderPage(d); renderProperties(d);
      } catch (e) { toast(e.message); input.value = p.projection; }
      if (commit) pushHistory(d, true); else pushHistory(d, false);
      return;
    }
    if (map[key]) {
      map[key][1][map[key][0]] = value;
      if (key === 'page-size' || key === 'page-orientation') { renderPage(d); fitPage(d); }
      else renderPage(d);
      var label = $('[data-range-label="' + key + '"]', $('#prt-properties-body'));
      if (label) label.textContent = value;
      if (el && el.type === 'minimap' && (key === 'map-zoom' || key === 'map-marker' || key === 'map-basemap')) el._cachedImg = '';
    }
    if (commit) pushHistory(d, true); else pushHistory(d, false);
  }

  function canvasPage(d, index) {
    return new Promise(function (resolve, reject) {
      var p = d.pages[index];
      var livePage = $('#prt-page');
      var previous = d.pageIndex;
      d.pageIndex = index; renderTabs(d); renderPage(d);
      var page = $('#prt-page');
      if (!page || typeof window.html2canvas !== 'function') {
        d.pageIndex = previous; renderTabs(d); renderPage(d);
        reject(new Error('html2canvas is not available.')); return;
      }
      window.html2canvas(page, { scale: 1.5, backgroundColor: '#ffffff', useCORS: true, allowTaint: false, logging: false })
        .then(function (canvas) {
          var data = canvas.toDataURL('image/jpeg', .82);
          d.pageIndex = previous; renderTabs(d); renderPage(d);
          resolve({ data: data, width: p.width, height: p.height });
        }).catch(function (err) {
          d.pageIndex = previous; renderTabs(d); renderPage(d); reject(err);
        });
    });
  }
  async function exportPDF() {
    var d = current && current.designer; if (!d) return;
    if (typeof window.html2canvas !== 'function' || !getJsPDF()) {
      toast('PDF libraries unavailable. Check your internet connection or include html2canvas and jsPDF locally.'); return;
    }
    var button = $('#prt-export'); if (button) { button.disabled = true; button.textContent = 'Exporting…'; }
    try {
      var pages = [];
      for (var i = 0; i < d.pages.length; i++) pages.push(await canvasPage(d, i));
      var JsPDF = getJsPDF();
      var first = d.pages[0], dims = pageSize(first.size, first.orientation);
      var pdf = new JsPDF({ orientation: first.orientation.toLowerCase(), unit: 'mm', format: [dims[0], dims[1]], compress: true });
      pages.forEach(function (pg, idx) {
        var p = d.pages[idx], size = pageSize(p.size, p.orientation);
        if (idx > 0) pdf.addPage([size[0], size[1]], p.orientation.toLowerCase());
        pdf.addImage(pg.data, 'JPEG', 0, 0, size[0], size[1], undefined, 'FAST');
      });
      pdf.save('Plot-Report.pdf');
      toast('PDF export started.');
    } catch (e) {
      console.error(e); toast('PDF export failed: ' + (e && e.message ? e.message : 'unknown error'));
    } finally {
      if (button) { button.disabled = false; button.innerHTML = '⬇ <span class="prt-word">Export PDF</span>'; }
    }
  }
  async function printReport() {
    var d = current && current.designer; if (!d) return;
    if (typeof window.html2canvas !== 'function') { toast('html2canvas is unavailable; print cannot be prepared.'); return; }
    try {
      var images = [];
      for (var i = 0; i < d.pages.length; i++) images.push((await canvasPage(d, i)).data);
      var w = window.open('', '_blank');
      if (!w) { toast('Allow pop-ups to print the report.'); return; }
      w.document.write('<!doctype html><html><head><title>Plot Report</title><style>@page{margin:0}body{margin:0}img{display:block;width:100%;height:auto;page-break-after:always}img:last-child{page-break-after:auto}</style></head><body>' + images.map(function (src) { return '<img src="' + src + '">'; }).join('') + '<script>window.onload=function(){window.print()}<\/script></body></html>');
      w.document.close();
    } catch (e) { toast('Print preparation failed: ' + e.message); }
  }

  function registerPlugin(pluginDef) {
    if (!pluginDef || !pluginDef.name || !pluginDef.elementType) throw new Error('Plugin needs name and elementType.');
    if (plugins.some(function (p) { return p.name === pluginDef.name; })) throw new Error('Plugin name already registered: ' + pluginDef.name);
    plugins.push(pluginDef);
    var d = current && current.designer;
    if (d && pluginDef.toolbar && pluginDef.toolbar.label) {
      var b = document.createElement('button'); b.className = 'prt-btn';
      b.innerHTML = esc(pluginDef.toolbar.icon || '＋') + ' <span class="prt-word">' + esc(pluginDef.toolbar.label) + '</span>';
      b.onclick = function () { try { pluginDef.toolbar.action(d); } catch (e) { toast('Plugin action failed: ' + e.message); } };
      var toolbar = $('#prt-toolbar'); if (toolbar) toolbar.insertBefore(b, $('#prt-export'));
    }
    return pluginDef;
  }
  var api = {
    __installed: true,
    version: VERSION,
    registerPlugin: registerPlugin,
    Utils: {
      toast: toast, clamp: clamp, formatNumber: fmt,
      addElement: addElement,
      getCurrent: function () { return current; }
    },
    Projection: {
      supported: PROJECTIONS.slice(),
      normalize: normalizeProjection,
      recalculate: recalcPlot
    },
    UNITS: UNITS,
    get instance() { return current; },
    open: startSelection,
    close: function () { if (current && current.mode === 'selection') cancelSelection(); else if (current && current.mode === 'designer') closeDesigner(false); }
  };
  window.PlotReportTool = api;

  function boot() {
    ensureRoot();
    ensureButton();
    ensureLibraries().then(function () {
      if (typeof window.qrcode === 'function' && window.qrcode.stringToBytesFuncs && window.qrcode.stringToBytesFuncs['UTF-8']) {
        window.qrcode.stringToBytes = window.qrcode.stringToBytesFuncs['UTF-8'];
      }
    }).catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();

  // A final guard ensures the floating entry point is restored if another tool hides it.
  // No timers or observers are kept running; the button is restored on every tool close/cancel.
})();
