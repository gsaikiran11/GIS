/* ==========================================================================
   SURVEY POINT COLLECTOR — QGIS2Web / OpenLayers
   Standalone add-on. Load AFTER your QGIS2Web scripts and OpenLayers.
   Storage: IndexedDB. Exports: CSV, GeoJSON, KML.
   ========================================================================== */
(() => {
  "use strict";

  const VERSION = "1.0.0";
  const DB_NAME = "WebMapSurveyPointCollector";
  const DB_VERSION = 1;
  const STORE = "points";
  const CONFIG = {
    buttonId: "spc-button",
    panelId: "spc-panel",
    pointLayerName: "Survey Point Collector — Points",
    snapTolerancePx: 14,
    gpsTimeoutMs: 20000,
    gpsMaximumAgeMs: 0,
    defaultAccuracyLimitM: 10,
    defaultSnap: false,
    buttonZIndex: 19050,
    panelZIndex: 19049,
    layerZIndex: 9000
  };

  const state = {
    map: null,
    db: null,
    layer: null,
    source: null,
    points: [],
    selectedId: null,
    currentGps: null,
    pendingPhoto: null,
    mode: "gps",
    snapEnabled: CONFIG.defaultSnap,
    watchId: null,
    panelOpen: false,
    gpsBusy: false,
    clickKey: null,
    initialized: false,
    activeEditId: null
  };

  const $ = (id) => document.getElementById(id);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));
  const uid = () => "SP-" + new Date().toISOString().replace(/\D/g, "").slice(0, 14) +
    "-" + Math.random().toString(36).slice(2, 6).toUpperCase();
  const nowIso = () => new Date().toISOString();

  function findMap() {
    // Standard QGIS2Web output normally exposes a global `map`.
    try { if (typeof map !== "undefined" && map && typeof map.getView === "function") return map; } catch (_) {}
    if (window.map && typeof window.map.getView === "function") return window.map;
    if (window.olMap && typeof window.olMap.getView === "function") return window.olMap;
    return null;
  }

  function getOl() {
    if (!window.ol) throw new Error("OpenLayers was not found. Load this script after the OpenLayers library.");
    return window.ol;
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("IndexedDB is unavailable in this browser."));
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: "id" });
          store.createIndex("createdAt", "createdAt", { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open point database."));
      request.onblocked = () => console.warn("[Survey Point Collector] IndexedDB upgrade blocked by another tab.");
    });
  }

  function dbRequest(mode, operation) {
    return new Promise((resolve, reject) => {
      const tx = state.db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      let req;
      try { req = operation(store); } catch (e) { reject(e); return; }
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error || new Error("Database transaction failed."));
      tx.onabort = () => reject(tx.error || new Error("Database transaction was aborted."));
      if (req) req.onerror = () => reject(req.error || new Error("Database request failed."));
    });
  }

  async function loadPoints() {
    state.points = (await dbRequest("readonly", store => store.getAll())) || [];
    state.points.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    rebuildPointLayer();
    renderPointList();
    updateCount();
  }

  function persistPoint(point) {
    return dbRequest("readwrite", store => store.put(point));
  }

  function deleteStoredPoint(id) {
    return dbRequest("readwrite", store => store.delete(id));
  }

  function mapProjectionCode() {
    const p = state.map.getView().getProjection();
    return p && p.getCode ? p.getCode() : "EPSG:3857";
  }

  function toLonLat(coord) {
    const ol = getOl();
    return ol.proj.transform(coord, mapProjectionCode(), "EPSG:4326");
  }

  function fromLonLat(lonLat) {
    const ol = getOl();
    return ol.proj.transform(lonLat, "EPSG:4326", mapProjectionCode());
  }

  function makeFeature(point) {
    const ol = getOl();
    const feature = new ol.Feature({
      geometry: new ol.geom.Point(point.mapCoord),
      spcId: point.id,
      spcName: point.name || point.id,
      spcAccuracy: point.accuracyM ?? null
    });
    feature.setId(point.id);
    return feature;
  }

  function rebuildPointLayer() {
    if (!state.map) return;
    const ol = getOl();
    if (!state.source) {
      state.source = new ol.source.Vector();
      state.layer = new ol.layer.Vector({
        source: state.source,
        properties: { title: CONFIG.pointLayerName, name: CONFIG.pointLayerName, surveyPointCollector: true },
        style: feature => {
          const selected = feature.getId() === state.selectedId;
          return new ol.style.Style({
            image: new ol.style.Circle({
              radius: selected ? 8 : 6,
              fill: new ol.style.Fill({ color: selected ? "#ff8c00" : "#1769e0" }),
              stroke: new ol.style.Stroke({ color: "#ffffff", width: selected ? 3 : 2 })
            }),
            text: new ol.style.Text({
              text: String(feature.get("spcName") || ""),
              offsetY: -14,
              font: "bold 12px sans-serif",
              fill: new ol.style.Fill({ color: "#172033" }),
              stroke: new ol.style.Stroke({ color: "#ffffff", width: 3 }),
              overflow: true
            })
          });
        }
      });
      state.layer.setZIndex(CONFIG.layerZIndex);
      state.map.addLayer(state.layer);
    }
    state.source.clear();
    state.source.addFeatures(state.points.map(makeFeature));
  }

  function notify(message, type = "info") {
    const node = $("spc-status");
    if (node) {
      node.textContent = message;
      node.dataset.type = type;
    }
  }

  function updateCount() {
    const node = $("spc-count");
    if (node) node.textContent = `${state.points.length} point${state.points.length === 1 ? "" : "s"} saved`;
  }

  function getFormValue(id) {
    const node = $(id);
    return node ? node.value.trim() : "";
  }

  function setFormValue(id, value) {
    const node = $(id);
    if (node) node.value = value ?? "";
  }

  function setMode(mode) {
    state.mode = mode;
    document.querySelectorAll("[data-spc-mode]").forEach(el => {
      el.classList.toggle("spc-active", el.dataset.spcMode === mode);
    });
    notify(mode === "gps"
      ? "GPS mode: capture your current device location."
      : "Map mode: tap the map to capture a point.");
  }

  function getAccuracyLimit() {
    const n = Number($("spc-accuracy-limit")?.value);
    return Number.isFinite(n) && n > 0 ? n : Infinity;
  }

  function renderGpsInfo(position) {
    const box = $("spc-gps-info");
    if (!box) return;
    if (!position) {
      box.textContent = "GPS: not captured";
      return;
    }
    box.textContent = `GPS accuracy: ±${Number(position.coords.accuracy).toFixed(1)} m`;
  }

  function browserPosition(options = {}) {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error("This browser does not provide geolocation."));
      navigator.geolocation.getCurrentPosition(resolve, err => {
        const messages = {
          1: "Location permission denied. Allow location access for this site.",
          2: "Position unavailable. Check GPS/location settings.",
          3: "GPS request timed out. Try again outdoors."
        };
        reject(new Error(messages[err.code] || err.message || "Could not obtain GPS position."));
      }, {
        enableHighAccuracy: true,
        timeout: CONFIG.gpsTimeoutMs,
        maximumAge: CONFIG.gpsMaximumAgeMs,
        ...options
      });
    });
  }

  async function getPositionFromProvider() {
    // Optional integration contract for an external receiver:
    // window.SurveyPointCollectorRTK.getCurrentPosition() must return
    // { latitude, longitude, accuracy, altitude?, timestamp?, provider? }.
    // This intentionally does not pretend that a generic browser can directly
    // read arbitrary Bluetooth GNSS/NMEA devices.
    const adapter = window.SurveyPointCollectorRTK;
    if (adapter && typeof adapter.getCurrentPosition === "function") {
      const fix = await adapter.getCurrentPosition();
      if (!fix || !Number.isFinite(Number(fix.latitude)) || !Number.isFinite(Number(fix.longitude))) {
        throw new Error("External GNSS adapter returned invalid latitude/longitude.");
      }
      return {
        coords: {
          latitude: Number(fix.latitude),
          longitude: Number(fix.longitude),
          accuracy: Number.isFinite(Number(fix.accuracy)) ? Number(fix.accuracy) : NaN,
          altitude: Number.isFinite(Number(fix.altitude)) ? Number(fix.altitude) : null
        },
        timestamp: Number(fix.timestamp) || Date.now(),
        provider: fix.provider || "External GNSS / RTK"
      };
    }
    const p = await browserPosition();
    p.provider = "Browser/device location";
    return p;
  }

  async function captureGps() {
    if (state.gpsBusy) return;
    state.gpsBusy = true;
    const btn = $("spc-capture-gps");
    if (btn) btn.disabled = true;
    notify("Waiting for GPS fix…");
    try {
      const position = await getPositionFromProvider();
      state.currentGps = position;
      renderGpsInfo(position);
      const accuracy = Number(position.coords.accuracy);
      if (Number.isFinite(accuracy) && accuracy > getAccuracyLimit()) {
        const proceed = window.confirm(
          `Reported accuracy is ±${accuracy.toFixed(1)} m, above your limit of ${getAccuracyLimit()} m. Save this point anyway?`
        );
        if (!proceed) {
          notify("Point not saved: accuracy threshold not met.", "warning");
          return;
        }
      }
      const lon = Number(position.coords.longitude);
      const lat = Number(position.coords.latitude);
      const mapCoord = fromLonLat([lon, lat]);
      await saveNewPoint({
        mapCoord,
        lon,
        lat,
        accuracyM: Number.isFinite(accuracy) ? accuracy : null,
        altitudeM: Number.isFinite(Number(position.coords.altitude)) ? Number(position.coords.altitude) : null,
        provider: position.provider || "Browser/device location",
        captureMethod: "GPS",
        capturedAt: new Date(position.timestamp || Date.now()).toISOString()
      });
      state.map.getView().animate({ center: mapCoord, duration: 350 });
    } catch (err) {
      notify(err.message || "GPS capture failed.", "error");
    } finally {
      state.gpsBusy = false;
      if (btn) btn.disabled = false;
    }
  }

  function distancePixels(a, b) {
    const dx = a[0] - b[0], dy = a[1] - b[1];
    return Math.sqrt(dx * dx + dy * dy);
  }

  function nearestSnapCoordinate(mapCoord) {
    const ol = getOl();
    const pixel = state.map.getPixelFromCoordinate(mapCoord);
    if (!pixel) return null;
    let best = null;
    let bestPx = CONFIG.snapTolerancePx;
    state.map.getLayers().forEach(layer => {
      if (layer === state.layer || !(layer instanceof ol.layer.Vector)) return;
      if (layer.getVisible && !layer.getVisible()) return;
      const source = layer.getSource && layer.getSource();
      if (!source || typeof source.getFeatures !== "function") return;
      source.getFeatures().forEach(feature => {
        const geom = feature.getGeometry && feature.getGeometry();
        if (!geom) return;
        const type = geom.getType();
        if (!["Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon", "Circle"].includes(type)) return;
        const candidates = [];
        if (type === "Point") candidates.push(geom.getCoordinates());
        else if (type === "MultiPoint") candidates.push(...geom.getCoordinates());
        else if (type === "LineString") candidates.push(...geom.getCoordinates());
        else if (type === "MultiLineString") geom.getCoordinates().forEach(line => candidates.push(...line));
        else if (type === "Polygon") geom.getCoordinates().forEach(ring => candidates.push(...ring));
        else if (type === "MultiPolygon") geom.getCoordinates().forEach(poly => poly.forEach(ring => candidates.push(...ring)));
        else if (type === "Circle") candidates.push(geom.getClosestPoint(mapCoord));
        candidates.forEach(coord => {
          const p = state.map.getPixelFromCoordinate(coord);
          if (!p) return;
          const d = distancePixels(pixel, p);
          if (d < bestPx) { bestPx = d; best = coord.slice(); }
        });
        // Also snap to the nearest point along line/polygon edges, not just vertices.
        if (["LineString", "MultiLineString", "Polygon", "MultiPolygon"].includes(type)) {
          const closest = geom.getClosestPoint(mapCoord);
          const p = state.map.getPixelFromCoordinate(closest);
          if (p) {
            const d = distancePixels(pixel, p);
            if (d < bestPx) { bestPx = d; best = closest.slice(); }
          }
        }
      });
    });
    return best ? { coordinate: best, pixels: bestPx } : null;
  }

  async function captureMapPoint(mapCoord) {
    let finalCoord = mapCoord.slice();
    let snapped = false;
    if (state.snapEnabled) {
      const snap = nearestSnapCoordinate(mapCoord);
      if (snap) { finalCoord = snap.coordinate; snapped = true; }
    }
    const [lon, lat] = toLonLat(finalCoord);
    await saveNewPoint({
      mapCoord: finalCoord,
      lon, lat,
      accuracyM: null,
      altitudeM: null,
      provider: "Map tap",
      captureMethod: snapped ? "Map tap (snapped)" : "Map tap",
      snapped,
      capturedAt: nowIso()
    });
  }

  async function saveNewPoint(location) {
    const editId = state.activeEditId;
    const existing = editId ? state.points.find(p => p.id === editId) : null;
    const name = getFormValue("spc-name") || `Point ${state.points.length + (existing ? 0 : 1)}`;
    const point = {
      ...(existing || {}),
      id: existing ? existing.id : uid(),
      name,
      surveyNo: getFormValue("spc-survey-no"),
      description: getFormValue("spc-description"),
      remarks: getFormValue("spc-remarks"),
      mapCoord: location.mapCoord,
      lon: location.lon,
      lat: location.lat,
      accuracyM: location.accuracyM ?? null,
      altitudeM: location.altitudeM ?? null,
      provider: location.provider || "Unknown",
      captureMethod: location.captureMethod || "Unknown",
      snapped: Boolean(location.snapped),
      capturedAt: location.capturedAt || nowIso(),
      createdAt: existing?.createdAt || nowIso(),
      updatedAt: nowIso(),
      photo: state.pendingPhoto !== null ? state.pendingPhoto : (existing?.photo || null)
    };
    await persistPoint(point);
    const idx = state.points.findIndex(p => p.id === point.id);
    if (idx >= 0) state.points[idx] = point;
    else state.points.push(point);
    state.points.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    state.selectedId = point.id;
    state.activeEditId = null;
    state.pendingPhoto = null;
    $("spc-photo-input").value = "";
    $("spc-photo-preview").innerHTML = "";
    clearForm();
    rebuildPointLayer();
    renderPointList();
    updateCount();
    notify(`${existing ? "Updated" : "Saved"} ${point.name}.`, "success");
  }

  function clearForm() {
    ["spc-name", "spc-survey-no", "spc-description", "spc-remarks"].forEach(id => setFormValue(id, ""));
    state.activeEditId = null;
    $("spc-save-edit").textContent = "Save details for next point";
  }

  function fillForm(point) {
    state.activeEditId = point.id;
    setFormValue("spc-name", point.name);
    setFormValue("spc-survey-no", point.surveyNo);
    setFormValue("spc-description", point.description);
    setFormValue("spc-remarks", point.remarks);
    $("spc-save-edit").textContent = "Update selected point";
    state.pendingPhoto = null;
    $("spc-photo-input").value = "";
    $("spc-photo-preview").innerHTML = point.photo
      ? `<img alt="Attached point photo" src="${point.photo}" />`
      : "";
    notify(`Editing ${point.name}. Capture buttons will update its location; use Update to save details.`);
  }

  function renderPointList() {
    const list = $("spc-point-list");
    if (!list) return;
    if (!state.points.length) {
      list.innerHTML = '<div class="spc-empty">No points yet. Capture GPS or tap the map.</div>';
      return;
    }
    list.innerHTML = state.points.slice().reverse().map(point => `
      <div class="spc-point-row ${point.id === state.selectedId ? "spc-point-selected" : ""}" data-point-row="${esc(point.id)}">
        <button type="button" class="spc-point-main" data-action="select" data-id="${esc(point.id)}">
          <strong>${esc(point.name || point.id)}</strong>
          <small>${esc(point.surveyNo || "No survey number")} · ${Number(point.lat).toFixed(6)}, ${Number(point.lon).toFixed(6)}</small>
          <small>${esc(point.captureMethod)}${point.accuracyM != null ? ` · ±${Number(point.accuracyM).toFixed(1)} m` : ""}${point.photo ? " · 📷" : ""}</small>
        </button>
        <div class="spc-point-actions">
          <button type="button" title="Zoom to point" data-action="zoom" data-id="${esc(point.id)}">⌖</button>
          <button type="button" title="Edit attributes" data-action="edit" data-id="${esc(point.id)}">✎</button>
          <button type="button" title="Delete point" data-action="delete" data-id="${esc(point.id)}">×</button>
        </div>
      </div>`).join("");
  }

  function selectPoint(id, zoom = false) {
    const point = state.points.find(p => p.id === id);
    if (!point) return;
    state.selectedId = id;
    rebuildPointLayer();
    renderPointList();
    if (zoom) state.map.getView().animate({ center: point.mapCoord, zoom: Math.max(state.map.getView().getZoom() || 1, 19), duration: 350 });
  }

  async function removePoint(id) {
    const point = state.points.find(p => p.id === id);
    if (!point) return;
    if (!window.confirm(`Delete "${point.name}" permanently from this browser?`)) return;
    await deleteStoredPoint(id);
    state.points = state.points.filter(p => p.id !== id);
    if (state.selectedId === id) state.selectedId = null;
    if (state.activeEditId === id) clearForm();
    rebuildPointLayer();
    renderPointList();
    updateCount();
    notify("Point deleted.", "success");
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
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function exportCsv() {
    if (!state.points.length) return notify("There are no points to export.", "warning");
    const columns = ["id","name","surveyNo","description","remarks","latitude","longitude","accuracyM","altitudeM","provider","captureMethod","snapped","capturedAt","createdAt","updatedAt","hasPhoto"];
    const rows = [columns.join(",")];
    state.points.forEach(p => {
      const values = [
        p.id,p.name,p.surveyNo,p.description,p.remarks,p.lat,p.lon,p.accuracyM,p.altitudeM,
        p.provider,p.captureMethod,p.snapped,p.capturedAt,p.createdAt,p.updatedAt,Boolean(p.photo)
      ];
      rows.push(values.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","));
    });
    downloadBlob(new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8" }), "survey-points.csv");
    notify("CSV export created. Photo files are not embedded in CSV.", "success");
  }

  function exportGeoJson() {
    if (!state.points.length) return notify("There are no points to export.", "warning");
    const ol = getOl();
    const features = state.points.map(p => {
      const f = new ol.Feature({
        geometry: new ol.geom.Point(p.mapCoord),
        id: p.id, name: p.name, surveyNo: p.surveyNo, description: p.description,
        remarks: p.remarks, latitude: p.lat, longitude: p.lon, accuracyM: p.accuracyM,
        altitudeM: p.altitudeM, provider: p.provider, captureMethod: p.captureMethod,
        snapped: p.snapped, capturedAt: p.capturedAt, createdAt: p.createdAt,
        hasPhoto: Boolean(p.photo)
      });
      f.setId(p.id);
      return f;
    });
    const fmt = new ol.format.GeoJSON();
    const json = fmt.writeFeatures(features, {
      featureProjection: mapProjectionCode(),
      dataProjection: "EPSG:4326",
      decimals: 8
    });
    downloadBlob(new Blob([json], { type: "application/geo+json;charset=utf-8" }), "survey-points.geojson");
    notify("GeoJSON export created in WGS84 (EPSG:4326). Photos are stored locally, not embedded.", "success");
  }

  function exportKml() {
    if (!state.points.length) return notify("There are no points to export.", "warning");
    const ol = getOl();
    const features = state.points.map(p => {
      const f = new ol.Feature({
        geometry: new ol.geom.Point(p.mapCoord),
        name: p.name || p.id,
        description: [
          `ID: ${p.id}`, `Survey No: ${p.surveyNo || ""}`, `Description: ${p.description || ""}`,
          `Remarks: ${p.remarks || ""}`, `Accuracy: ${p.accuracyM ?? "N/A"} m`,
          `Capture: ${p.captureMethod}`, `Time: ${p.capturedAt}`
        ].join("\n")
      });
      return f;
    });
    const kml = new ol.format.KML({ writeStyles: true }).writeFeatures(features, {
      featureProjection: mapProjectionCode()
    });
    downloadBlob(new Blob([kml], { type: "application/vnd.google-earth.kml+xml;charset=utf-8" }), "survey-points.kml");
    notify("KML export created.", "success");
  }

  async function importGeoJsonFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const ol = getOl();
      const fmt = new ol.format.GeoJSON();
      const features = fmt.readFeatures(text, {
        dataProjection: "EPSG:4326",
        featureProjection: mapProjectionCode()
      });
      let added = 0;
      for (const feature of features) {
        const geom = feature.getGeometry();
        if (!geom || geom.getType() !== "Point") continue;
        const coord = geom.getCoordinates();
        const [lon, lat] = toLonLat(coord);
        const props = feature.getProperties();
        delete props.geometry;
        const point = {
          id: String(props.id || uid()),
          name: String(props.name || `Imported point ${added + 1}`),
          surveyNo: String(props.surveyNo || ""),
          description: String(props.description || ""),
          remarks: String(props.remarks || ""),
          mapCoord: coord,
          lon: Number.isFinite(Number(props.longitude)) ? Number(props.longitude) : lon,
          lat: Number.isFinite(Number(props.latitude)) ? Number(props.latitude) : lat,
          accuracyM: Number.isFinite(Number(props.accuracyM)) ? Number(props.accuracyM) : null,
          altitudeM: Number.isFinite(Number(props.altitudeM)) ? Number(props.altitudeM) : null,
          provider: String(props.provider || "GeoJSON import"),
          captureMethod: String(props.captureMethod || "Import"),
          snapped: Boolean(props.snapped),
          capturedAt: String(props.capturedAt || nowIso()),
          createdAt: nowIso(), updatedAt: nowIso(), photo: null
        };
        // Avoid overwriting a point with the same ID.
        if (state.points.some(p => p.id === point.id)) point.id = uid();
        await persistPoint(point);
        state.points.push(point);
        added++;
      }
      state.points.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
      rebuildPointLayer();
      renderPointList();
      updateCount();
      notify(`Imported ${added} point${added === 1 ? "" : "s"}.`, "success");
    } catch (err) {
      notify(`Import failed: ${err.message}`, "error");
    } finally {
      $("spc-import-input").value = "";
    }
  }

  function startMapClickMode() {
    if (state.clickKey) return;
    state.clickKey = state.map.on("singleclick", async event => {
      if (!state.panelOpen || state.mode !== "map") return;
      // Do not capture a map click when it is on top of a control/panel.
      const target = event.originalEvent && event.originalEvent.target;
      if (target && target.closest && target.closest(".ol-control, #spc-panel, #spc-button")) return;
      try { await captureMapPoint(event.coordinate); }
      catch (err) { notify(`Could not save point: ${err.message}`, "error"); }
    });
  }

  function createUi() {
    if ($(CONFIG.buttonId)) return;
    const css = document.createElement("style");
    css.id = "spc-styles";
    css.textContent = `
      #${CONFIG.buttonId}{position:fixed;right:14px;bottom:145px;z-index:${CONFIG.buttonZIndex};width:48px;height:48px;border:0;border-radius:50%;background:#1769e0;color:#fff;font-size:23px;box-shadow:0 3px 12px #0004;cursor:pointer;touch-action:manipulation}
      #${CONFIG.buttonId}:focus-visible,#spc-panel button:focus-visible,#spc-panel input:focus-visible,#spc-panel textarea:focus-visible{outline:3px solid #ffb020;outline-offset:2px}
      #${CONFIG.panelId}{position:fixed;z-index:${CONFIG.panelZIndex};right:12px;top:12px;bottom:12px;width:min(390px,calc(100vw - 24px));max-height:calc(100dvh - 24px);display:none;flex-direction:column;background:#fff;color:#172033;border:1px solid #d5dce7;border-radius:14px;box-shadow:0 8px 32px #0003;font:14px/1.35 system-ui,-apple-system,Segoe UI,sans-serif;overflow:hidden}
      #${CONFIG.panelId}.spc-open{display:flex}
      #spc-panel *{box-sizing:border-box}
      #spc-panel .spc-head{display:flex;align-items:center;gap:8px;padding:12px 14px;background:#f4f7fb;border-bottom:1px solid #dce3ed}
      #spc-panel .spc-head strong{font-size:16px;flex:1}
      #spc-panel .spc-close{font-size:23px;line-height:1;width:36px;height:36px}
      #spc-panel .spc-scroll{overflow:auto;overscroll-behavior:contain;padding:12px;display:flex;flex-direction:column;gap:12px}
      #spc-panel .spc-section{border:1px solid #dce3ed;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px}
      #spc-panel .spc-section h3{margin:0;font-size:13px;color:#35445a}
      #spc-panel label{display:block;font-weight:600;font-size:12px;color:#344054}
      #spc-panel input[type=text],#spc-panel input[type=number],#spc-panel textarea{display:block;width:100%;margin-top:4px;border:1px solid #c7d0dd;border-radius:7px;padding:9px 10px;font:inherit;color:#172033;background:#fff;min-height:38px}
      #spc-panel textarea{min-height:58px;resize:vertical}
      #spc-panel button{border:1px solid #c7d0dd;border-radius:8px;background:#fff;color:#172033;padding:9px 10px;font:inherit;cursor:pointer;min-height:38px;touch-action:manipulation}
      #spc-panel button:disabled{opacity:.55;cursor:wait}
      #spc-panel .spc-primary{background:#1769e0;border-color:#1769e0;color:#fff;font-weight:650}
      #spc-panel .spc-row{display:flex;gap:7px;align-items:center;flex-wrap:wrap}
      #spc-panel .spc-row>*{flex:1}
      #spc-panel .spc-mode{display:flex;gap:6px}
      #spc-panel .spc-mode button{flex:1}
      #spc-panel .spc-active{background:#e8f1ff!important;border-color:#1769e0!important;color:#0e4ea8!important;font-weight:700}
      #spc-status{padding:8px 10px;border-radius:8px;background:#f2f5f9;color:#344054;overflow-wrap:anywhere}
      #spc-status[data-type=error],#spc-status[data-type=warning]{background:#fff4e5;color:#8a4300}
      #spc-status[data-type=success]{background:#eaf8ef;color:#17663a}
      #spc-gps-info,#spc-count{font-size:12px;color:#475467}
      #spc-snap-wrap{display:flex;align-items:center;gap:8px;font-weight:500!important}
      #spc-snap-wrap input{width:18px;height:18px}
      #spc-photo-preview img{max-width:100%;max-height:130px;border-radius:8px;object-fit:contain}
      #spc-point-list{display:flex;flex-direction:column;gap:6px}
      #spc-panel .spc-point-row{display:flex;gap:4px;border:1px solid #dce3ed;border-radius:9px;padding:5px;align-items:stretch}
      #spc-panel .spc-point-selected{border-color:#1769e0;background:#f2f7ff}
      #spc-panel .spc-point-main{flex:1;text-align:left;border:0!important;background:transparent!important;padding:5px!important;min-width:0}
      #spc-panel .spc-point-main strong,#spc-panel .spc-point-main small{display:block;overflow-wrap:anywhere}
      #spc-panel .spc-point-main small{font-size:11px;color:#667085;margin-top:3px}
      #spc-panel .spc-point-actions{display:flex;flex-direction:column;gap:3px}
      #spc-panel .spc-point-actions button{min-width:34px;padding:4px;font-size:17px}
      #spc-panel .spc-empty{padding:12px;color:#667085;text-align:center}
      #spc-panel .spc-note{font-size:11px;color:#667085;line-height:1.4}
      @media(max-width:600px){#${CONFIG.panelId}{top:8px;right:8px;bottom:8px;width:calc(100vw - 16px);max-height:calc(100dvh - 16px)}#${CONFIG.buttonId}{right:12px;bottom:145px}}
      @media(prefers-reduced-motion:reduce){#spc-panel *{scroll-behavior:auto!important}}
    `;
    document.head.appendChild(css);

    const button = document.createElement("button");
    button.id = CONFIG.buttonId;
    button.type = "button";
    button.title = "Survey Point Collector";
    button.setAttribute("aria-label", "Open Survey Point Collector");
    button.textContent = "📍";
    document.body.appendChild(button);

    const panel = document.createElement("section");
    panel.id = CONFIG.panelId;
    panel.setAttribute("aria-label", "Survey Point Collector");
    panel.innerHTML = `
      <div class="spc-head"><strong>📍 Survey Point Collector</strong><span id="spc-count">0 points saved</span><button type="button" class="spc-close" id="spc-close" aria-label="Close">×</button></div>
      <div class="spc-scroll">
        <div id="spc-status" role="status" aria-live="polite">Opening local point database…</div>
        <div class="spc-section">
          <h3>Capture method</h3>
          <div class="spc-mode">
            <button type="button" data-spc-mode="gps" class="spc-active">📡 GPS</button>
            <button type="button" data-spc-mode="map">🗺️ Tap map</button>
          </div>
          <div class="spc-row"><button type="button" id="spc-capture-gps" class="spc-primary">Capture current GPS</button><button type="button" id="spc-capture-map">Enable map tapping</button></div>
          <label>Maximum reported GPS accuracy (metres; 0 disables filter)
            <input id="spc-accuracy-limit" type="number" min="0" step="0.5" value="${CONFIG.defaultAccuracyLimitM}">
          </label>
          <div id="spc-gps-info">GPS: not captured</div>
          <label id="spc-snap-wrap"><input id="spc-snap" type="checkbox"> Snap map taps to visible vector geometry (within 14 screen pixels)</label>
          <div class="spc-note">GPS is provided by the browser/device or an optional GNSS adapter. A map tap records the map coordinate, not a GPS measurement.</div>
        </div>
        <div class="spc-section">
          <h3>Point attributes</h3>
          <label>Point name / ID label<input id="spc-name" type="text" placeholder="e.g. Boundary corner 1"></label>
          <label>Survey number<input id="spc-survey-no" type="text" placeholder="e.g. Sy.No. 123/4"></label>
          <label>Description<textarea id="spc-description" placeholder="Point type, corner, monument…"></textarea></label>
          <label>Remarks / field notes<textarea id="spc-remarks" placeholder="Optional notes"></textarea></label>
          <label>Photo<input id="spc-photo-input" type="file" accept="image/*" capture="environment"></label>
          <div id="spc-photo-preview"></div>
          <div class="spc-row"><button type="button" id="spc-save-edit" class="spc-primary">Save details for next point</button><button type="button" id="spc-clear-form">Clear form</button></div>
          <div class="spc-note">Choose a photo before capturing a new point to attach it. When editing an existing point, use Update selected point to save changed attributes/photo.</div>
        </div>
        <div class="spc-section">
          <h3>Saved points</h3>
          <div class="spc-row"><button type="button" id="spc-export-csv">Export CSV</button><button type="button" id="spc-export-geojson">Export GeoJSON</button><button type="button" id="spc-export-kml">Export KML</button></div>
          <div class="spc-row"><button type="button" id="spc-import-button">Import GeoJSON</button><button type="button" id="spc-refresh">Refresh list</button></div>
          <input id="spc-import-input" type="file" accept=".geojson,.json,application/geo+json,application/json" hidden>
          <div id="spc-point-list"></div>
        </div>
        <div class="spc-section">
          <h3>External GNSS / RTK</h3>
          <div class="spc-note">If your device/browser exposes the external receiver's corrected location to browser geolocation, Capture GPS may use it. For direct receiver integration, a developer must provide <code>window.SurveyPointCollectorRTK.getCurrentPosition()</code>. Bluetooth support depends on receiver protocol, browser, permissions, and device; generic NMEA-over-Bluetooth is not universally supported.</div>
          <button type="button" id="spc-rtk-test">Test current location provider</button>
        </div>
      </div>`;
    document.body.appendChild(panel);

    button.addEventListener("click", () => {
      state.panelOpen = !panel.classList.contains("spc-open");
      panel.classList.toggle("spc-open", state.panelOpen);
      button.setAttribute("aria-expanded", String(state.panelOpen));
      if (state.panelOpen) startMapClickMode();
    });
    $("spc-close").addEventListener("click", () => {
      state.panelOpen = false;
      panel.classList.remove("spc-open");
      button.setAttribute("aria-expanded", "false");
    });
    document.querySelectorAll("[data-spc-mode]").forEach(el => el.addEventListener("click", () => setMode(el.dataset.spcMode)));
    $("spc-capture-gps").addEventListener("click", captureGps);
    $("spc-capture-map").addEventListener("click", () => {
      setMode("map");
      state.panelOpen = true;
      panel.classList.add("spc-open");
      notify("Tap a location on the map to save a point.");
    });
    $("spc-snap").checked = state.snapEnabled;
    $("spc-snap").addEventListener("change", e => {
      state.snapEnabled = e.target.checked;
      notify(state.snapEnabled ? "Snapping enabled for map taps." : "Snapping disabled.");
    });
    $("spc-photo-input").addEventListener("change", async e => {
      const file = e.target.files && e.target.files[0];
      if (!file) { state.pendingPhoto = null; $("spc-photo-preview").innerHTML = ""; return; }
      if (!file.type.startsWith("image/")) {
        notify("Please choose an image file.", "warning"); e.target.value = ""; return;
      }
      // Resize photos before IndexedDB storage to reduce quota pressure.
      try {
        state.pendingPhoto = await resizeImage(file, 1600, 0.82);
        $("spc-photo-preview").innerHTML = `<img alt="Photo preview" src="${state.pendingPhoto}">`;
        notify("Photo ready. It will be saved with the next capture or point update.");
      } catch (err) { notify(`Could not process photo: ${err.message}`, "error"); }
    });
    $("spc-save-edit").addEventListener("click", async () => {
      if (state.activeEditId) {
        const point = state.points.find(p => p.id === state.activeEditId);
        if (!point) return clearForm();
        point.name = getFormValue("spc-name") || point.name;
        point.surveyNo = getFormValue("spc-survey-no");
        point.description = getFormValue("spc-description");
        point.remarks = getFormValue("spc-remarks");
        if (state.pendingPhoto !== null) point.photo = state.pendingPhoto;
        point.updatedAt = nowIso();
        try {
          await persistPoint(point);
          state.pendingPhoto = null;
          $("spc-photo-input").value = "";
          $("spc-photo-preview").innerHTML = "";
          clearForm(); rebuildPointLayer(); renderPointList(); notify("Point attributes updated.", "success");
        } catch (err) { notify(`Could not update point: ${err.message}`, "error"); }
      } else {
        notify("Enter attributes, then capture GPS or tap the map. The attributes will be saved with that point.");
      }
    });
    $("spc-clear-form").addEventListener("click", () => {
      clearForm(); state.pendingPhoto = null; $("spc-photo-input").value = ""; $("spc-photo-preview").innerHTML = "";
    });
    $("spc-export-csv").addEventListener("click", exportCsv);
    $("spc-export-geojson").addEventListener("click", exportGeoJson);
    $("spc-export-kml").addEventListener("click", exportKml);
    $("spc-import-button").addEventListener("click", () => $("spc-import-input").click());
    $("spc-import-input").addEventListener("change", e => importGeoJsonFile(e.target.files && e.target.files[0]));
    $("spc-refresh").addEventListener("click", () => loadPoints().then(() => notify("Point list refreshed.")));
    $("spc-point-list").addEventListener("click", async e => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;
      const { action, id } = btn.dataset;
      if (action === "select") selectPoint(id);
      if (action === "zoom") selectPoint(id, true);
      if (action === "edit") {
        const point = state.points.find(p => p.id === id);
        if (point) { selectPoint(id); fillForm(point); }
      }
      if (action === "delete") await removePoint(id);
    });
    $("spc-rtk-test").addEventListener("click", async () => {
      try {
        const p = await getPositionFromProvider();
        const c = p.coords;
        notify(`${p.provider || "Location provider"}: ${Number(c.latitude).toFixed(7)}, ${Number(c.longitude).toFixed(7)}; reported accuracy ${Number.isFinite(Number(c.accuracy)) ? "±" + Number(c.accuracy).toFixed(2) + " m" : "not supplied"}.`, "success");
      } catch (err) { notify(err.message, "error"); }
    });
  }

  function resizeImage(file, maxSide, quality) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          // JPEG is smaller for field photos; transparency is not needed for evidence photos.
          resolve(canvas.toDataURL("image/jpeg", quality));
        } catch (e) { reject(e); }
        finally { URL.revokeObjectURL(url); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("The selected image could not be opened.")); };
      img.src = url;
    });
  }

  async function init() {
    if (state.initialized) return;
    state.map = findMap();
    if (!state.map) {
      console.warn("[Survey Point Collector] Map not found yet; retrying.");
      setTimeout(init, 500);
      return;
    }
    try {
      getOl();
      createUi();
      state.db = await openDatabase();
      await loadPoints();
      startMapClickMode();
      state.initialized = true;
      notify(`Ready. ${state.points.length} saved point${state.points.length === 1 ? "" : "s"} loaded from this browser.`, "success");
      console.info(`[Survey Point Collector] v${VERSION} initialized.`);
    } catch (err) {
      console.error("[Survey Point Collector]", err);
      notify(`Initialization failed: ${err.message}`, "error");
    }
  }

  // Public, optional API for integrations/debugging.
  window.SurveyPointCollector = {
    version: VERSION,
    open() {
      const panel = $(CONFIG.panelId);
      if (panel) { state.panelOpen = true; panel.classList.add("spc-open"); startMapClickMode(); }
    },
    close() {
      const panel = $(CONFIG.panelId);
      if (panel) { state.panelOpen = false; panel.classList.remove("spc-open"); }
    },
    async getPoints() {
      if (!state.db) return [];
      return (await dbRequest("readonly", store => store.getAll())).map(p => ({ ...p, photo: p.photo ? "[stored photo]" : null }));
    },
    async clearAll() {
      if (!state.db) throw new Error("Database is not ready.");
      if (!window.confirm("Delete ALL saved survey points from this browser? Export first if needed.")) return false;
      await dbRequest("readwrite", store => store.clear());
      state.points = []; state.selectedId = null; rebuildPointLayer(); renderPointList(); updateCount();
      notify("All local survey points deleted.", "success");
      return true;
    },
    refresh: loadPoints
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
