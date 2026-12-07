!function() {
    "use strict";
    var e = {
        toolId: "import",
        toolName: "Import",
        toolIcon: "📂",
        buttonId: "gis-import-button",
        panelId: "gis-import-panel",
        btnSize: 40,
        panelWidth: 340,
        panelGap: 8,
        defaults: {
            top: 444,
            left: 12
        },
        maxFeatures: 0,
        acceptedExtensions: ".kml,.kmz,.zip,.geojson,.json,.dxf,.csv,.pmtiles,.parquet,.gpkg",
        acceptedMime: [ "application/vnd.google-earth.kml+xml", "application/vnd.google-earth.kmz", "application/zip", "application/x-zip-compressed", "application/geo+json", "application/json", "application/dxf", "text/csv", "text/plain", "application/vnd.apache.parquet", "application/vnd.pmtiles", "application/geopackage+sqlite3", "application/x-sqlite3" ].join(","),
        jszipCDN: [ "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js", "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js" ],
        shpjsCDN: [ "https://unpkg.com/shpjs@latest/dist/shp.js" ],
        csvLatNames: [ "lat", "latitude", "y", "lat_y", "point_y", "ycoord", "y_coord" ],
        csvLonNames: [ "lon", "lng", "long", "longitude", "x", "lat_x", "point_x", "xcoord", "x_coord" ],
        styles: {
            kml: {
                fill: "rgba(255,165,0,0.20)",
                stroke: "#ff6600",
                width: 2,
                pointColor: "#ff6600"
            },
            shapefile: {
                fill: "rgba(0,153,255,0.20)",
                stroke: "#0066cc",
                width: 2,
                pointColor: "#0066cc"
            },
            geojson: {
                fill: "rgba(76,175,80,0.20)",
                stroke: "#2e7d32",
                width: 2,
                pointColor: "#2e7d32"
            },
            dxf: {
                fill: "rgba(156,39,176,0.20)",
                stroke: "#7b1fa2",
                width: 2,
                pointColor: "#7b1fa2"
            },
            csv: {
                fill: "rgba(233,30,99,0.20)",
                stroke: "#c2185b",
                width: 2,
                pointColor: "#c2185b"
            }
        }
    };
    if ("undefined" != typeof ol) {
        var t = null, r = null, o = !1, n = null, i = [], a = null, s = null;
        window.GISImport = {
            open: R,
            close: D,
            toggle: A,
            importFile: O,
            removeLayer: function(e) {
                if (e && !0 === e.get("imported")) {
                    var t = e.get("pmtilesDispose");
                    t && t();
                    var r = e.get("parquetDispose");
                    r && r();
                    var o = e.get("importObjectURL");
                    o && URL.revokeObjectURL(o);
                    var n = l();
                    if (n && n.removeLayer(e), "undefined" != typeof vectorLayers && Array.isArray(vectorLayers)) {
                        var i = vectorLayers.indexOf(e);
                        -1 !== i && vectorLayers.splice(i, 1);
                    }
                    if ("function" == typeof rebuildLayerManager) try {
                        rebuildLayerManager();
                    } catch (e) {}
                }
            },
            removeAll: function() {
                var e = l();
                if (e) {
                    var t = [];
                    e.getLayers().forEach(function(e) {
                        e && !0 === e.get("imported") && t.push(e);
                    }), t.forEach(function(e) {
                        GISImport.removeLayer(e);
                    });
                }
            },
            getHistory: function() {
                return i.slice();
            }
        }, "loading" === document.readyState ? document.addEventListener("DOMContentLoaded", Z) : Z();
    } else console.error("📂 Import Tool: OpenLayers (ol) not found.");
    function l() {
        return a || ("undefined" != typeof map && map && "function" == typeof map.getLayers ? a = map : window.map && "function" == typeof window.map.getLayers ? a = window.map : null);
    }
    function d() {
        var e = l();
        if (!e) return "EPSG:3857";
        if ("undefined" != typeof MAP_PROJECTION && MAP_PROJECTION) return MAP_PROJECTION;
        var t = e.getView().getProjection();
        return t ? t.getCode() : "EPSG:3857";
    }
    function c(e) {
        return e && e.replace(/\.(kml|kmz|zip|geojson|json|dxf|csv|pmtiles|parquet|gpkg)$/i, "").replace(/[_-]+/g, " ").trim() || "Imported Layer";
    }
    function u(e) {
        return new ol.style.Style({
            fill: new ol.style.Fill({
                color: e.fill
            }),
            stroke: new ol.style.Stroke({
                color: e.stroke,
                width: e.width
            }),
            image: new ol.style.Circle({
                radius: 6,
                fill: new ol.style.Fill({
                    color: e.pointColor
                }),
                stroke: new ol.style.Stroke({
                    color: "#ffffff",
                    width: 2
                })
            })
        });
    }
    function p(e, t) {
        return new Promise(function(r, o) {
            if (window[t]) return r(window[t]);
            var n = 0;
            !function i() {
                if (n >= e.length) return o(new Error("Could not load " + t));
                var a = document.createElement("script");
                a.src = e[n++], a.async = !0, a.onload = function() {
                    window[t] ? r(window[t]) : i();
                }, a.onerror = i, document.head.appendChild(a);
            }();
        });
    }
    function f(e, t, r, o) {
        e.set("title", t), e.set("name", t), e.set("file", r), e.set("imported", !0), e.set("importType", o), 
        e.set("popuplayertitle", t), e.get("dataProjection") || e.set("dataProjection", d()), 
        "undefined" != typeof vectorLayers && Array.isArray(vectorLayers) && vectorLayers.push(e);
        var n = l();
        if (n && n.addLayer(e), "function" == typeof addOverlayToSwitcher && addOverlayToSwitcher(e), 
        "function" == typeof rebuildLayerManager) try {
            rebuildLayerManager();
        } catch (e) {
            console.warn("Could not rebuild layer manager:", e);
        }
        return e;
    }
    function m(e, fastFit) {
        var t = l();
        if (t && e) {
            var r = e.getSource && e.getSource(), o = e.get("rasterImageExtent"), n = e.get("dataProjection") || "EPSG:4326", i = e.get("parquetBounds"), a = o ? ol.proj.transformExtent(o, n, d()) : i ? ol.proj.transformExtent(i, e.get("parquetBoundsProjection") || n, d()) : e.get("importExtent"), s = e.get("pmtilesBounds");
            !a && s && (a = ol.proj.transformExtent(s, "EPSG:4326", d())), !a && r && "function" == typeof r.getExtent && (a = r.getExtent()), 
            a && a[0] !== 1 / 0 && t.getView().fit(a, {
                padding: [ 80, 80, 80, 80 ],
                duration: !0 === e.get("parquetViewport") || fastFit ? 0 : 800,
                maxZoom: 19
            });
        }
    }
    function g(e, t, r, o) {
        i.unshift({
            name: e,
            type: t,
            count: r,
            layer: o,
            time: new Date
        }), i.length > 20 && i.pop(), _();
    }
    function h(e, t) {
        var r = e.getElementsByTagNameNS ? e.getElementsByTagNameNS("*", t) : e.getElementsByTagName(t);
        return !r.length && e.getElementsByTagName && (r = e.getElementsByTagName(t)), Array.prototype.slice.call(r);
    }
    function v(e, t) {
        var r = h(e, t)[0];
        return r ? r.textContent.trim() : "";
    }
    function y(e) {
        return /^(https?:|data:|blob:|file:)/i.test(e) || 0 === e.indexOf("//") ? Promise.resolve({
            url: e,
            objectUrl: null
        }) : Promise.reject(new Error("Standalone KML relative GroundOverlay images are not accessible. Package the KML and image together as KMZ or use an absolute image URL."));
    }
    function w(e) {
        var t = [];
        return String(e).replace(/\\/g, "/").split("/").forEach(function(e) {
            e && "." !== e && (".." !== e ? t.push(e) : t.length && t.pop());
        }), t.join("/");
    }
    function b(e) {
        return new Promise(function(t, r) {
            var o = new Image;
            o.crossOrigin = "anonymous", o.onload = function() {
                t(o);
            }, o.onerror = function() {
                r(new Error("Could not load GroundOverlay image: " + e));
            }, o.src = e;
        });
    }
    function x(e, t, r, o, n, i) {
        var a = i * Math.PI / 180, s = (t + o) / 2, l = (r + n) / 2, d = (o - t) / 2, c = (n - r) / 2, u = [ [ -d, -c ], [ -d, c ], [ d, -c ], [ d, c ] ].map(function(e) {
            return [ s + e[0] * Math.cos(a) - e[1] * Math.sin(a), l + e[0] * Math.sin(a) + e[1] * Math.cos(a) ];
        }), p = [ Math.min.apply(null, u.map(function(e) {
            return e[0];
        })), Math.min.apply(null, u.map(function(e) {
            return e[1];
        })), Math.max.apply(null, u.map(function(e) {
            return e[0];
        })), Math.max.apply(null, u.map(function(e) {
            return e[1];
        })) ], f = p[2] - p[0], m = p[3] - p[1], g = Math.max(e.naturalWidth / (o - t), e.naturalHeight / (n - r)), h = Math.min(g, 16384 / Math.max(f, m)), v = Math.max(1, Math.round((o - t) * h)), y = Math.max(1, Math.round((n - r) * h)), w = document.createElement("canvas");
        w.width = Math.max(1, Math.ceil(f * h)), w.height = Math.max(1, Math.ceil(m * h));
        var b = w.getContext("2d");
        return b ? (b.translate(w.width / 2, w.height / 2), b.rotate(-a), b.drawImage(e, -v / 2, -y / 2, v, y), 
        new Promise(function(e, t) {
            "function" == typeof w.toBlob ? w.toBlob(function(r) {
                if (r) try {
                    var o = URL.createObjectURL(r);
                    e({
                        url: o,
                        objectUrl: o,
                        imageExtent: p
                    });
                } catch (e) {
                    t(e);
                } else t(new Error("Could not encode the rotated raster overlay."));
            }, "image/png") : t(new Error("This browser cannot rotate raster KML overlays."));
        })) : Promise.reject(new Error("Could not prepare the rotated raster overlay."));
    }
    async function S(t, r, o, n, i) {
        var a = [], s = [];
        try {
            B("⏳ Parsing " + n + " features…", "info"), await new Promise(function(e) {
                requestAnimationFrame(e);
            });
            var l = (new DOMParser).parseFromString(t, "application/xml");
            if (l.getElementsByTagName("parsererror").length) throw new Error("The KML document is not valid XML.");
            var c = new ol.format.KML({
                extractStyles: !1,
                showPointNames: !1
            }).readFeatures(l, {
                dataProjection: "EPSG:4326",
                featureProjection: d()
            });
            if (e.maxFeatures > 0 && c.length > e.maxFeatures) throw new Error("File has " + c.length + " features (max " + e.maxFeatures + ").");
            if (c.length) {
                var p = new ol.layer.Vector({
                    source: new ol.source.Vector({
                        features: c
                    }),
                    visible: !0,
                    style: u(e.styles.kml)
                });
                p.set("dataProjection", "EPSG:4326"), f(p, r, o, n), a.push(p);
            }
            for (var w = h(l, "GroundOverlay"), S = 0; S < w.length; S++) {
                var P = null;
                try {
                    if (h(w[S], "LatLonQuad").length) throw new Error("Raster KML LatLonQuad overlays are not supported yet.");
                    var E = h(w[S], "LatLonBox")[0];
                    if (!E) throw new Error("GroundOverlay is missing a LatLonBox.");
                    var L = v(w[S], "href");
                    if (!L) throw new Error("GroundOverlay is missing its image href.");
                    var j = Number(v(E, "west")), I = Number(v(E, "east")), M = Number(v(E, "south")), k = Number(v(E, "north")), C = v(E, "rotation"), F = C ? Number(C) : 0;
                    if (![ j, I, M, k, F ].every(Number.isFinite) || j < -180 || I > 180 || M < -90 || k > 90 || j >= I || M >= k) throw new Error("GroundOverlay has invalid LatLonBox bounds.");
                    P = await (i || y)(L);
                    var N = await b(P.url), G = [ j, M, I, k ];
                    if (Math.abs(F) > 1e-8) {
                        var z = P;
                        G = (P = await x(N, j, M, I, k, F)).imageExtent, z.objectUrl && URL.revokeObjectURL(z.objectUrl);
                    }
                    var O = new ol.layer.Image({
                        source: new ol.source.ImageStatic({
                            url: P.url,
                            imageExtent: G,
                            projection: "EPSG:4326",
                            crossOrigin: "anonymous"
                        }),
                        visible: !0
                    }), T = w.length > 1 ? r + " - Raster " + (S + 1) : r;
                    O.set("importExtent", ol.proj.transformExtent(G, "EPSG:4326", d())), O.set("rasterImageExtent", G.slice()), 
                    O.set("dataProjection", "EPSG:4326"), P.objectUrl && O.set("importObjectURL", P.objectUrl), 
                    f(O, T, o, n + " Raster"), a.push(O);
                } catch (e) {
                    P && P.objectUrl && URL.revokeObjectURL(P.objectUrl), s.push(e), console.error("KML GroundOverlay import error:", e);
                }
            }
            if (!a.length) {
                if (s.length) throw s[0];
                return B("No features or raster overlays found in " + n + " file.", "err"), null;
            }
            return m(a[0], !0), g(r, n, c.length + a.length - (c.length ? 1 : 0), a[0]), s.length ? B((c.length ? "Imported " + c.length + " feature(s), but " : "Failed to import ") + s.length + " raster overlay(s): " + s[0].message, "err") : B("✅ Imported " + c.length + " feature(s) and " + w.length + " raster overlay(s) from " + o, "ok"), 
            1 === a.length ? a[0] : a;
        } catch (e) {
            return console.error(n + " import error:", e), B("❌ " + e.message, "err"), null;
        }
    }
    function P(e) {
        if (!e) return "";
        if (ol.proj.get(e)) return e;
        var t = e.match(/^EPSG:(326|327)(\d{2})$/);
        if (t && window.proj4 && ol.proj.proj4 && ol.proj.proj4.register) {
            var r = Number(t[2]);
            r >= 1 && r <= 60 && (window.proj4.defs(e, "+proj=utm +zone=" + r + ("327" === t[1] ? " +south" : "") + " +datum=WGS84 +units=m +no_defs"), 
            ol.proj.proj4.register(window.proj4));
        }
        return ol.proj.get(e) ? e : "";
    }
    function E(e, t, r) {
        for (var o = {
            endIndex: t + 2
        }, n = t + 2; n < e.length; ) {
            var i = parseInt(e[n] ? e[n].trim() : "", 10), a = n + 1 < e.length ? e[n + 1].trim() : "";
            if (0 === i) {
                o.endIndex = n;
                break;
            }
            8 === i && (o.layer = a), 10 === i && (o.x = parseFloat(a)), 20 === i && (o.y = parseFloat(a)), 
            30 === i && (o.z = parseFloat(a)), 11 === i && (o.x2 = parseFloat(a)), 21 === i && (o.y2 = parseFloat(a)), 
            40 === i && (o.radius = parseFloat(a)), 62 === i && (o.color = parseInt(a, 10)), 
            n += 2, o.endIndex = n;
        }
        return o;
    }
    function L(e, t, r) {
        for (var o = {
            coords: [],
            closed: !1,
            layer: "",
            endIndex: t + 2
        }, n = t + 2, i = [], a = null, s = null; n < e.length; ) {
            var l = parseInt(e[n] ? e[n].trim() : "", 10), d = n + 1 < e.length ? e[n + 1].trim() : "";
            if (isNaN(l)) n += 2; else {
                if (0 === l) {
                    if ("LWPOLYLINE" === r) {
                        null !== a && null !== s && (i.push([ a, s ]), a = null, s = null), o.coords = i, 
                        o.endIndex = n;
                        break;
                    }
                    if ("VERTEX" === d.toUpperCase()) {
                        n += 2;
                        continue;
                    }
                    if ("SEQEND" === d.toUpperCase()) {
                        o.endIndex = n + 2;
                        break;
                    }
                    null !== a && null !== s && i.push([ a, s ]), o.coords = i, o.endIndex = n;
                    break;
                }
                8 === l && (o.layer = d), 70 === l && 1 & parseInt(d, 10) && (o.closed = !0), 10 === l && (null !== a && null !== s && i.push([ a, s ]), 
                a = parseFloat(d), s = null), 20 === l && (s = parseFloat(d)), n += 2, o.endIndex = n;
            }
        }
        return null !== a && null !== s && i.push([ a, s ]), o.coords.length || (o.coords = i), 
        o;
    }
    function j(e, t) {
        for (var r = {
            coords: [],
            layer: "",
            endIndex: t + 2
        }, o = [ {}, {}, {}, {} ], n = t + 2; n < e.length; ) {
            var i = parseInt(e[n] ? e[n].trim() : "", 10), a = n + 1 < e.length ? e[n + 1].trim() : "";
            if (0 === i) {
                r.endIndex = n;
                break;
            }
            8 === i && (r.layer = a), 10 === i && (o[0].x = parseFloat(a)), 20 === i && (o[0].y = parseFloat(a)), 
            11 === i && (o[1].x = parseFloat(a)), 21 === i && (o[1].y = parseFloat(a)), 12 === i && (o[2].x = parseFloat(a)), 
            22 === i && (o[2].y = parseFloat(a)), 13 === i && (o[3].x = parseFloat(a)), 23 === i && (o[3].y = parseFloat(a)), 
            n += 2, r.endIndex = n;
        }
        for (var s = 0; s < 4; s++) void 0 !== o[s].x && void 0 !== o[s].y && r.coords.push([ o[s].x, o[s].y ]);
        return r;
    }
    function I(e, t) {
        t.layer && e.set("DXF_Layer", t.layer), void 0 !== t.color && e.set("DXF_Color", t.color);
    }
    function M(e, t) {
        for (var r = [], o = "", n = !1, i = 0; i < e.length; i++) {
            var a = e[i];
            '"' === a ? n && i + 1 < e.length && '"' === e[i + 1] ? (o += '"', i++) : n = !n : a !== t || n ? o += a : (r.push(o.trim()), 
            o = "");
        }
        return r.push(o.trim()), r;
    }
    function k(e, t) {
        for (var r = 0; r < e.length; r++) for (var o = e[r].toLowerCase().trim(), n = 0; n < t.length; n++) if (o === t[n].toLowerCase()) return r;
        return null;
    }
    function C(t, r, o, n) {
        for (var i = [], a = d(), l = t.headers, p = function(e, t, r) {
            var o = String(e.headers[t] || "").trim().toLowerCase(), n = String(e.headers[r] || "").trim().toLowerCase();
            if (/^(lat|latitude|lat_y)$/.test(o) && /^(lon|lng|long|longitude|lat_x)$/.test(n)) return !0;
            for (var i = 0, a = 0; a < e.rows.length && i < 100; a++) {
                var s = parseFloat(e.rows[a][t]), l = parseFloat(e.rows[a][r]);
                if (Number.isFinite(l) && Number.isFinite(s) && (i++, l < -180 || l > 180 || s < -90 || s > 90)) return !1;
            }
            return i > 0;
        }(t, r, o), h = 0; h < t.rows.length; h++) {
            var v = t.rows[h], y = parseFloat(v[r]), w = parseFloat(v[o]);
            if (Number.isFinite(w) && Number.isFinite(y)) {
                for (var b = p ? ol.proj.transform([ w, y ], "EPSG:4326", a) : [ w, y ], x = new ol.Feature({
                    geometry: new ol.geom.Point(b)
                }), S = 0; S < l.length; S++) S !== r && S !== o && S < v.length && x.set(l[S], v[S]);
                p && (x.set("Latitude", y), x.set("Longitude", w)), i.push(x);
            }
        }
        if (i.length) {
            var P = c(n.name), E = new ol.layer.Vector({
                source: new ol.source.Vector({
                    features: i
                }),
                visible: !0,
                style: u(e.styles.csv)
            });
            E.set("dataProjection", a), f(E, P, n.name, "CSV"), m(E, !0), g(P, "CSV", i.length, E), 
            B("✅ Imported " + i.length + " point(s) from " + n.name + " using " + (p ? "WGS 84" : a) + " coordinates.", "ok");
            var L = document.getElementById("gis-imp-csv-config");
            L && L.classList.remove("show"), s = null;
        } else B("No valid coordinate rows found in CSV.", "err");
    }
    function F(e, t) {
        if ("function" == typeof window.loadGISImportLayer) return B("⏳ Loading " + t + "…", "info"), 
        Promise.resolve().then(function() {
            return window.loadGISImportLayer(e);
        }).then(async function(r) {
            if (r) {
                "PMTiles" === t && "vector" === r.get("pmtilesType") && (r = await async function(e, t, r) {
                    if (!window.pmtiles || "function" != typeof window.pmtiles.Protocol || !window.maplibregl || "function" != typeof window.maplibregl.addProtocol) throw new Error("MapLibre PMTiles support did not load.");
                    var o = new window.pmtiles.FileSource(e), n = new window.pmtiles.PMTiles(o), i = await n.getHeader(), a = await n.getMetadata(), s = a && Array.isArray(a.vector_layers) ? a.vector_layers.map(function(e) {
                        return e && e.id;
                    }).filter(Boolean) : [ a && a.name ? a.name : t ], d = window.__gisImportPmtilesProtocol || (window.__gisImportPmtilesProtocol = new window.pmtiles.Protocol);
                    window.__gisImportPmtilesProtocolInstalled || (window.maplibregl.addProtocol("pmtiles", d.tile), 
                    window.__gisImportPmtilesProtocolInstalled = !0), d.add(n);
                    var c = r && r.get("pmtilesDispose");
                    c && c();
                    var u = l();
                    if (u && r && u.removeLayer(r), "undefined" != typeof vectorLayers && Array.isArray(vectorLayers)) {
                        var p = vectorLayers.indexOf(r);
                        p >= 0 && vectorLayers.splice(p, 1);
                    }
                    var g = u.getViewport(), h = g.querySelector(".ol-overlaycontainer");
                    if (!h) throw new Error("OpenLayers overlay container is unavailable.");
                    var v = document.createElement("div");
                    v.className = "gis-import-pmtiles-gl", v.style.position = "absolute", v.style.inset = "0", 
                    v.style.width = "100%", v.style.height = "100%", v.style.pointerEvents = "none", 
                    v.style.zIndex = "1", g.insertBefore(v, h);
                    var y = "gis-pmtiles-" + Date.now(), w = null, b = {
                        version: 8,
                        sources: {},
                        layers: []
                    };
                    b.sources[y] = {
                        type: "vector",
                        url: "pmtiles://" + o.getKey(),
                        minzoom: i.minZoom,
                        maxzoom: i.maxZoom
                    }, s.forEach(function(e, t) {
                        var r = y + "-fill-" + t, o = y + "-line-" + t;
                        b.layers.push({
                            id: r,
                            type: "fill",
                            source: y,
                            "source-layer": e,
                            paint: {
                                "fill-color": "#2563eb",
                                "fill-opacity": .18
                            }
                        }), b.layers.push({
                            id: o,
                            type: "line",
                            source: y,
                            "source-layer": e,
                            paint: {
                                "line-color": "#2563eb",
                                "line-width": 1
                            }
                        });
                    }), w = new window.maplibregl.Map({
                        container: v,
                        style: b,
                        interactive: !1,
                        attributionControl: !1,
                        renderWorldCopies: !1,
                        maxPitch: 0,
                        fadeDuration: 0,
                        preserveDrawingBuffer: !1
                    });
                    var x = new ol.layer.Vector({
                        source: new ol.source.Vector,
                        visible: !0
                    });
                    x.setStyle(new ol.style.Style({
                        fill: new ol.style.Fill({
                            color: "rgba(0, 0, 0, 0)"
                        }),
                        stroke: new ol.style.Stroke({
                            color: "rgba(0, 0, 0, 0)",
                            width: 1
                        })
                    })), x.set("pmtilesType", "vector"), x.set("pmtilesRenderer", "maplibre"), x.set("pmtilesGLMap", w), 
                    x.set("pmtilesBounds", [ i.minLon, i.minLat, i.maxLon, i.maxLat ]), x.set("pmtilesZoomRange", [ i.minZoom, i.maxZoom ]), 
                    x.set("dataProjection", "EPSG:4326"), x.set("pmtilesDispose", function() {
                        "function" == typeof d.remove && d.remove(n), w && w.remove(), v.remove();
                    }), f(x, t, e.name, "PMTiles");
                    var S = null, P = null, E = x.getSource(), L = null, j = new ol.format.GeoJSON, I = new ol.format.MVT({
                        featureClass: ol.Feature
                    }), M = new ol.format.GeoJSON, k = b.layers.map(function(e) {
                        return e.id;
                    }), C = new Map, F = new Map, N = new WeakMap, G = null, z = 0, O = ol.proj.get("EPSG:3857").getExtent(), T = O[2] - O[0], R = [ [ -1, -1 ], [ 0, -1 ], [ 1, -1 ], [ -1, 0 ], [ 1, 0 ], [ -1, 1 ], [ 0, 1 ], [ 1, 1 ] ];
                    function D(e) {
                        var t = e.getProperties(), r = t.objectid_1;
                        null != r && "" !== r || (r = e.getId()), null != r && "" !== r || (r = t.objectid);
                        var o = e.get("layer");
                        if (null == r || "" === r || !o) return null;
                        var n = Math.max(i.minZoom, Math.min(i.maxZoom, Math.floor(w.getZoom()))), a = u.getView().getProjection();
                        return {
                            id: String(r),
                            sourceLayer: o,
                            zoom: n,
                            projection: a,
                            key: [ o, String(r), n, a.getCode() ].join(":")
                        };
                    }
                    async function A(e, t, r) {
                        if (!t) throw new Error("A PMTiles feature and map coordinate are required.");
                        for (var o = ol.proj.transform(t, r.projection, "EPSG:3857"), i = Math.pow(2, r.zoom), a = T / i, s = {
                            x: Math.max(0, Math.min(i - 1, Math.floor((o[0] - O[0]) / a))),
                            y: Math.max(0, Math.min(i - 1, Math.floor((O[3] - o[1]) / a)))
                        }, l = new Set([ r.zoom + "/" + s.x + "/" + s.y ]), d = [ s ], c = []; d.length && l.size <= 128; ) {
                            var u = d;
                            d = [], (await Promise.all(u.map(async function(e) {
                                var t = await n.getZxy(r.zoom, e.x, e.y);
                                if (!t || !t.data) return {
                                    neighbors: [],
                                    pieces: []
                                };
                                var o = I.readProjection(t.data);
                                (!(o = o && o.getExtent()) || o[2] <= o[0] || o[3] <= o[1]) && (o = [ 0, 0, 4096, 4096 ]);
                                var i = O[0] + e.x * a, s = O[3] - e.y * a, l = [ i, s - a, i + a, s ], d = [], c = [];
                                return I.readFeatures(t.data).forEach(function(t) {
                                    if (t.get("layer") === r.sourceLayer) {
                                        var n = t.getProperties(), i = n.objectid_1;
                                        if (null != i && "" !== i || (i = t.getId()), null != i && "" !== i || (i = n.objectid), 
                                        null != i && String(i) === r.id) {
                                            var a = t.getGeometry();
                                            a && ((a = a.clone()).applyTransform(function(e, t, r) {
                                                t = t || e;
                                                for (var n = 0; n < e.length; n += r) t[n] = l[0] + e[n] / o[2] * (l[2] - l[0]), 
                                                t[n + 1] = l[3] - e[n + 1] / o[3] * (l[3] - l[1]);
                                                return t;
                                            }), c.push(a), R.forEach(function(t) {
                                                d.push({
                                                    x: e.x + t[0],
                                                    y: e.y + t[1]
                                                });
                                            }));
                                        }
                                    }
                                }), {
                                    neighbors: d,
                                    pieces: c
                                };
                            }))).forEach(function(e) {
                                c = c.concat(e.pieces), e.neighbors.forEach(function(e) {
                                    var t = r.zoom + "/" + e.x + "/" + e.y;
                                    e.x >= 0 && e.x < i && e.y >= 0 && e.y < i && !l.has(t) && (l.add(t), d.push(e));
                                });
                            });
                        }
                        if (d.length) throw new Error("This PMTiles feature spans too many tiles to resolve safely.");
                        if (!c.length) throw new Error("Could not load the complete PMTiles feature geometry.");
                        if (1 === c.length) return c[0].transform("EPSG:3857", r.projection);
                        var p = await (window.jsts && window.jsts.io && window.jsts.io.GeoJSONReader && window.jsts.io.GeoJSONWriter ? Promise.resolve(window.jsts) : (G || (G = new Promise(function(e, t) {
                            var r = document.createElement("script");
                            r.src = "https://cdn.jsdelivr.net/npm/jsts@2.12.1/dist/jsts.min.js", r.onload = function() {
                                window.jsts && window.jsts.io && window.jsts.io.GeoJSONReader && window.jsts.io.GeoJSONWriter ? e(window.jsts) : t(new Error("JSTS geometry support did not initialize."));
                            }, r.onerror = function() {
                                t(new Error("Could not load JSTS geometry support."));
                            }, document.head.appendChild(r);
                        })), G)), f = new p.io.GeoJSONReader, m = new p.io.GeoJSONWriter, g = /Polygon$/.test(c[0].getType()), h = null;
                        return c.forEach(function(e) {
                            var t = f.read(M.writeGeometry(e));
                            g && (t = t.buffer(0)), h = h ? h.union(t) : t, g && (h = h.buffer(0));
                        }), M.readGeometry(m.write(h), {
                            dataProjection: "EPSG:3857",
                            featureProjection: r.projection
                        });
                    }
                    function B(e, t, r) {
                        var o = C.get(r.key);
                        if (o) return C.delete(r.key), C.set(r.key, o), Promise.resolve(o.clone());
                        var n = F.get(r.key);
                        return n || (n = A(0, t, r).then(function(e) {
                            return C.set(r.key, e.clone()), C.size > 64 && C.delete(C.keys().next().value), 
                            e;
                        }), F.set(r.key, n)), n.then(function(e) {
                            return F.get(r.key) === n && F.delete(r.key), e.clone();
                        }, function(e) {
                            throw F.get(r.key) === n && F.delete(r.key), e;
                        });
                    }
                    function V() {
                        null !== L && (E.clear(!0), L = null);
                    }
                    function U(e, t) {
                        for (;Array.isArray(e) && e.length && Array.isArray(e[0]); ) e = e[t ? e.length - 1 : 0];
                        return Array.isArray(e) ? e.join(",") : "";
                    }
                    function _(e) {
                        if (!z) if (e && x.getVisible() && w.isStyleLoaded()) {
                            var t = w.queryRenderedFeatures(e, {
                                layers: k
                            }).find(function(e) {
                                return e.geometry;
                            });
                            if (t) {
                                var r = Object.assign({}, t.properties), o = t.id;
                                null != o && "" !== o || null != (o = r.objectid) && "" !== o || (o = r.objectid_1), 
                                r.layer = t.sourceLayer;
                                var n = u.getView().getProjection(), i = [ t.sourceLayer || "", null == o ? "" : o, t.geometry.type, U(t.geometry.coordinates, !1), U(t.geometry.coordinates, !0), n.getCode() ].join("|");
                                if (i !== L) {
                                    var a = j.readFeature({
                                        type: "Feature",
                                        id: o,
                                        properties: r,
                                        geometry: t.geometry
                                    }, {
                                        dataProjection: "EPSG:4326",
                                        featureProjection: n
                                    });
                                    a.set("__pmtilesMapLibreHit", !0), E.clear(!0), E.addFeature(a), L = i;
                                }
                            } else V();
                        } else V();
                    }
                    function J(e) {
                        e.dragging ? V() : _(e.pixel);
                    }
                    function Z(e) {
                        _(e.pixel);
                    }
                    function K() {
                        V();
                    }
                    function W() {
                        if (w && u) {
                            x.getVisible() && (e = u.getSize()) && e[0] && e[1] && (!P || e[0] !== P[0] || e[1] !== P[1]) && (P = e.slice(), 
                            w.resize());
                            var e, t = u.getView().getProjection();
                            if ((e = u.getSize()) && e[0] && e[1]) {
                                var r = [ e[0] / 2, e[1] / 2 ], o = u.getCoordinateFromPixel(r), n = u.getCoordinateFromPixel([ r[0] + 1, r[1] ]), i = u.getCoordinateFromPixel([ r[0], r[1] + 1 ]);
                                if (o && n && i) {
                                    var a = ol.proj.transform(o, t, "EPSG:3857"), s = ol.proj.transform(n, t, "EPSG:3857"), l = ol.proj.transform(i, t, "EPSG:3857"), d = (Math.hypot(s[0] - a[0], s[1] - a[1]) + Math.hypot(l[0] - a[0], l[1] - a[1])) / 2;
                                    if (Number.isFinite(d) && !(d <= 0)) {
                                        var c = Math.log2(2 * Math.PI * 6378137 / (512 * d)), p = ol.proj.transform(a, "EPSG:3857", "EPSG:4326"), f = -180 * Math.atan2(s[1] - a[1], s[0] - a[0]) / Math.PI;
                                        S && Math.abs(S.center[0] - p[0]) < 1e-8 && Math.abs(S.center[1] - p[1]) < 1e-8 && Math.abs(S.zoom - c) < 1e-5 && Math.abs(S.bearing - f) < .001 || (S = {
                                            center: p,
                                            zoom: c,
                                            bearing: f
                                        }, w.jumpTo({
                                            center: p,
                                            zoom: c,
                                            bearing: f,
                                            pitch: 0
                                        }));
                                    }
                                }
                            }
                        }
                    }
                    x.set("pmtilesResolveFeature", function(e, t) {
                        var r = D(e);
                        return r ? B(0, t, r) : Promise.reject(new Error("This PMTiles feature has no stable ID or source layer."));
                    }), x.set("pmtilesFeatureIsResolved", function(e) {
                        var t = D(e), r = t && N.get(e);
                        return !!r && r.has(t.key);
                    }), x.set("pmtilesEnsureFeature", function(e, t) {
                        var r = D(e);
                        if (!r) return Promise.reject(new Error("This PMTiles feature has no stable ID or source layer."));
                        var o = N.get(e);
                        return o && o.has(r.key) ? Promise.resolve(e) : (z++, B(0, t, r).then(function(t) {
                            var n = D(e);
                            return n && n.key === r.key && (e.setGeometry(t), (o || (o = new Set)).add(r.key), 
                            N.set(e, o)), e;
                        }).finally(function() {
                            z--;
                        }));
                    });
                    var q = null;
                    function H() {
                        q && clearTimeout(q), q = setTimeout(W, 16);
                    }
                    x.on("change:visible", function() {
                        var e = x.getVisible() ? "visible" : "none";
                        x.getVisible() || V(), w && w.isStyleLoaded() && b.layers.forEach(function(t) {
                            w.setLayoutProperty(t.id, "visibility", e);
                        });
                    }), x.on("change:opacity", function() {
                        if (w && w.isStyleLoaded()) {
                            var e = x.getOpacity();
                            b.layers.forEach(function(t) {
                                "fill" === t.type && w.setPaintProperty(t.id, "fill-opacity", .18 * e);
                            });
                        }
                    }), w.on("load", H), u.on("postrender", W), u.on("pointermove", J), u.on("pointerdown", Z), 
                    g.addEventListener("pointerleave", K), u.on("moveend", H), u.on("change:view", H), 
                    u.on("change:size", H);
                    var X = x.get("pmtilesDispose");
                    return x.set("pmtilesDispose", function() {
                        u.un("moveend", H), u.un("postrender", W), u.un("pointermove", J), u.un("pointerdown", Z), 
                        g.removeEventListener("pointerleave", K), u.un("change:view", H), u.un("change:size", H), 
                        q && clearTimeout(q), X();
                    }), H(), m(x, !0), x;
                }(e, c(e.name), r));
                var o = "tiles";
                if ("Parquet" === t) {
                    var n = r.get("tableRows"), i = r.get("parquetRowCount"), a = r.getSource && r.getSource();
                    o = "number" == typeof i ? i : Array.isArray(n) ? n.length : a && "function" == typeof a.getFeatures ? a.getFeatures().length : 0;
                }
                g(c(e.name), t, o, r);
                var s = "PMTiles" === t && e.size >= 134217728;
                s || m(r, !0), B("✅ Imported " + e.name + ("PMTiles" === t ? s ? ". Large archive loaded without auto-zoom; use the layer's zoom control when needed." : ". Tiles load as you pan and zoom." : "."), "ok");
            } else B("A layer with this name is already loaded.", "err");
        }).catch(function(e) {
            console.error(t + " import error:", e), B("❌ " + e.message, "err");
        });
        B("The map layer loader is unavailable. Reload the map and try again.", "err");
    }
    function N(e) {
        return String(e || "").replace(/\\/g, "/").replace(/\.[^/.]+$/, "").toLowerCase();
    }
    function G(e) {
        return N(e).split("/").pop();
    }
    function gpkgQuotedIdentifier(name) {
        return '"' + String(name).replace(/"/g, '""') + '"';
    }
    function gpkgReadGeometry(value) {
        var bytes = value instanceof Uint8Array ? value : new Uint8Array(value && value.buffer ? value.buffer : value);
        if (bytes.length < 8 || bytes[0] !== 0x47 || bytes[1] !== 0x50 || bytes[2] !== 0) throw new Error("Invalid GeoPackage geometry blob.");
        var flags = bytes[3], envelope = (flags >> 1) & 7, envelopeBytes = envelope === 0 ? 0 : envelope === 1 ? 32 : envelope === 2 || envelope === 3 ? 48 : envelope === 4 ? 64 : -1;
        if (envelopeBytes < 0) throw new Error("Unsupported GeoPackage geometry envelope.");
        var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), cursor = { offset: 8 + envelopeBytes };
        function readGeometry() {
            if (cursor.offset + 5 > view.byteLength) throw new Error("GeoPackage geometry is incomplete.");
            var little = view.getUint8(cursor.offset++) === 1, encodedType = view.getUint32(cursor.offset, little); cursor.offset += 4;
            var dimensionCode = Math.floor(encodedType / 1000), type = encodedType % 1000, dimensions = dimensionCode === 3 ? 4 : dimensionCode ? 3 : 2, hasZ = dimensionCode === 1 || dimensionCode === 3;
            function uint() { var n = view.getUint32(cursor.offset, little); cursor.offset += 4; return n; }
            function point() {
                var c = [];
                for (var i = 0; i < dimensions; i++) { c.push(view.getFloat64(cursor.offset, little)); cursor.offset += 8; }
                return hasZ ? c.slice(0, 3) : c.slice(0, 2);
            }
            function line() { var n = uint(), coords = []; for (var i = 0; i < n; i++) coords.push(point()); return coords; }
            var geometry;
            if (type === 1) geometry = { type: "Point", coordinates: point() };
            else if (type === 2) geometry = { type: "LineString", coordinates: line() };
            else if (type === 3) { var rings = [], count = uint(); for (var r = 0; r < count; r++) rings.push(line()); geometry = { type: "Polygon", coordinates: rings }; }
            else if (type >= 4 && type <= 7) {
                var count = uint(), children = [];
                for (var j = 0; j < count; j++) children.push(readGeometry());
                if (type === 4) geometry = { type: "MultiPoint", coordinates: children.map(function (child) { return child.coordinates; }) };
                else if (type === 5) geometry = { type: "MultiLineString", coordinates: children.map(function (child) { return child.coordinates; }) };
                else if (type === 6) geometry = { type: "MultiPolygon", coordinates: children.map(function (child) { return child.coordinates; }) };
                else geometry = { type: "GeometryCollection", geometries: children };
            } else throw new Error("Unsupported GeoPackage geometry type " + type + ".");
            return geometry;
        }
        var result = readGeometry();
        if (cursor.offset > view.byteLength) throw new Error("GeoPackage geometry is incomplete.");
        return result;
    }
    async function importGeoPackage(file) {
        B("⏳ Reading GeoPackage…", "info");
        await p(["https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.js", "https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/sql-wasm.js"], "initSqlJs");
        var SQL = await window.initSqlJs({ locateFile: function (name) { return "https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/" + name; } });
        var db = new SQL.Database(new Uint8Array(await file.arrayBuffer())), total = 0, importedLayers = [];
        try {
            var tablesResult = db.exec("SELECT c.table_name, COALESCE(c.identifier,c.table_name), g.column_name, g.srs_id, s.organization, s.organization_coordsys_id FROM gpkg_contents c JOIN gpkg_geometry_columns g ON c.table_name=g.table_name LEFT JOIN gpkg_spatial_ref_sys s ON g.srs_id=s.srs_id WHERE c.data_type='features'");
            var tables = tablesResult.length ? tablesResult[0].values : [];
            if (!tables.length) throw new Error("This GeoPackage contains no feature tables.");
            for (var ti = 0; ti < tables.length; ti++) {
                var meta = tables[ti], tableName = meta[0], identifier = meta[1], geometryColumn = meta[2], srsId = Number(meta[3]), organization = String(meta[4] || "").toUpperCase(), organizationId = Number(meta[5]), projection = "";
                if (organization === "EPSG" && organizationId > 0) projection = P("EPSG:" + organizationId);
                if (!projection && srsId === 4326) projection = "EPSG:4326";
                if (!projection && (srsId === -1 || srsId === 0)) projection = d();
                if (!projection) throw new Error("GeoPackage table '" + identifier + "' uses an unsupported coordinate reference system (SRS " + srsId + ").");
                var result = db.exec("SELECT * FROM " + gpkgQuotedIdentifier(tableName)), rows = result.length ? result[0] : null;
                if (!rows || !rows.values.length) continue;
                var geomIndex = rows.columns.indexOf(geometryColumn), geojsonFeatures = [];
                if (geomIndex < 0) throw new Error("GeoPackage geometry column '" + geometryColumn + "' was not found in table '" + identifier + "'.");
                rows.values.forEach(function (values) {
                    var rawGeometry = values[geomIndex];
                    if (!rawGeometry) return;
                    var geometry = gpkgReadGeometry(rawGeometry);
                    if (!geometry || geometry.type === "Point" && (!isFinite(geometry.coordinates[0]) || !isFinite(geometry.coordinates[1]))) return;
                    var properties = {};
                    rows.columns.forEach(function (column, index) {
                        if (index === geomIndex) return;
                        var value = values[index];
                        if (value instanceof Uint8Array) value = "base64:" + btoa(String.fromCharCode.apply(null, value));
                        properties[column] = value;
                    });
                    geojsonFeatures.push({ type: "Feature", geometry: geometry, properties: properties });
                });
                if (!geojsonFeatures.length) continue;
                var format = new ol.format.GeoJSON(), features = format.readFeatures({ type: "FeatureCollection", features: geojsonFeatures }, { dataProjection: projection, featureProjection: d() });
                var layer = new ol.layer.Vector({ source: new ol.source.Vector({ features: features }), visible: true, style: u(e.styles.geojson) });
                var layerName = c(file.name) + (tables.length > 1 ? " - " + identifier : "");
                layer.set("dataProjection", projection); f(layer, layerName, file.name, "GeoPackage"); m(layer, !0); g(layerName, "GeoPackage", features.length, layer);
                total += features.length; importedLayers.push(layer);
            }
            if (!total) throw new Error("No features were found in the GeoPackage feature tables.");
            B("✅ Imported " + total + " feature(s) from " + file.name + ". Use Layer Styling to style the imported layer.", "ok");
            return importedLayers.length === 1 ? importedLayers[0] : importedLayers;
        } finally { db.close(); }
    }
    function z(e, t, r, o) {
        var n = e.filter(function(e) {
            return e.toLowerCase().endsWith(t) && G(e) === o;
        }), i = n.filter(function(e) {
            return N(e) === r;
        });
        return 1 === i.length ? i[0] : 0 === i.length && 1 === n.length ? n[0] : null;
    }
    function O(t) {
        if (t) {
            var r = t.name.toLowerCase(), o = document.getElementById("gis-imp-csv-config");
            return o && o.classList.remove("show"), s = null, r.endsWith(".kml") ? function(e) {
                B("⏳ Reading KML…", "info");
                var t = new FileReader;
                t.onload = function(t) {
                    S(t.target.result, c(e.name), e.name, "KML");
                }, t.onerror = function() {
                    B("Could not read the KML file.", "err");
                }, t.readAsText(e);
            }(t) : r.endsWith(".kmz") ? function(t) {
                B("⏳ Loading KMZ…", "info"), p(e.jszipCDN, "JSZip").then(function() {
                    return JSZip.loadAsync(t);
                }).then(function(e) {
                    var t = e.files["doc.kml"];
                    if (!t) for (var r = Object.keys(e.files), o = 0; o < r.length; o++) if (r[o].toLowerCase().endsWith(".kml")) {
                        t = e.files[r[o]];
                        break;
                    }
                    if (!t) throw new Error("No KML file found inside KMZ.");
                    return t.async("text").then(function(r) {
                        return {
                            zip: e,
                            kmlPath: t.name,
                            kmlText: r
                        };
                    });
                }).then(function(e) {
                    return S(e.kmlText, c(t.name), t.name, "KMZ", function(t) {
                        return function(e, t, r) {
                            if (/^(https?:|data:|blob:)/i.test(e) || 0 === e.indexOf("//")) return Promise.resolve({
                                url: e,
                                objectUrl: null
                            });
                            var o;
                            try {
                                o = decodeURIComponent(e.split(/[?#]/)[0]);
                            } catch (t) {
                                o = e.split(/[?#]/)[0];
                            }
                            var n = w((-1 === r.indexOf("/") ? "" : r.substring(0, r.lastIndexOf("/") + 1)) + o), i = w(o), a = t.file(n) || t.file(i);
                            if (!a) {
                                var s = n.toLowerCase(), l = Object.keys(t.files).find(function(e) {
                                    return !t.files[e].dir && w(e).toLowerCase() === s;
                                });
                                l && (a = t.files[l]);
                            }
                            return !a || a.dir ? Promise.reject(new Error("GroundOverlay image was not found in KMZ: " + e)) : a.async("uint8array").then(function(e) {
                                var t, r = URL.createObjectURL(new Blob([ e ], {
                                    type: (t = a.name, {
                                        png: "image/png",
                                        jpg: "image/jpeg",
                                        jpeg: "image/jpeg",
                                        gif: "image/gif",
                                        webp: "image/webp",
                                        bmp: "image/bmp",
                                        tif: "image/tiff",
                                        tiff: "image/tiff",
                                        svg: "image/svg+xml"
                                    }[String(t).toLowerCase().split(".").pop()] || "application/octet-stream")
                                }));
                                return {
                                    url: r,
                                    objectUrl: r
                                };
                            });
                        }(t, e.zip, e.kmlPath);
                    });
                }).catch(function(e) {
                    console.error("KMZ import error:", e), B("❌ " + e.message, "err");
                });
            }(t) : r.endsWith(".zip") ? async function(t) {
                B("⏳ Reading Shapefile ZIP…", "info"), await Promise.all([ p(e.shpjsCDN, "shp"), p(e.jszipCDN, "JSZip") ]);
                var r = await t.arrayBuffer(), o = await JSZip.loadAsync(r);
                r = null;
                var n = Object.keys(o.files).filter(function(e) {
                    return !o.files[e].dir && -1 === e.indexOf("__MACOSX");
                }), i = n.filter(function(e) {
                    return /\.shp$/i.test(e);
                }), a = n.filter(function(e) {
                    return /\.(shp|geojson|json)$/i.test(e);
                });
                if (!a.length) throw new Error("No Shapefile or GeoJSON data found in the ZIP archive.");
                B("⏳ Parsing Shapefile records…", "info"), await new Promise(function(e) {
                    requestAnimationFrame(e);
                });
                var s = [], l = Object.create(null), h = !1, v = !1, y = await Promise.all(a.map(async function(e) {
                    var t = N(e), r = G(e);
                    if (!/\.shp$/i.test(e)) {
                        var a = JSON.parse(await o.file(e).async("string"));
                        return a.fileName = t, l[r] = {
                            projection: "EPSG:4326",
                            sourceOrder: !1
                        }, a;
                    }
                    var c, u = i.filter(function(e) {
                        return G(e) === r;
                    }), p = n.filter(function(e) {
                        return /\.prj$/i.test(e) && G(e) === r;
                    }), f = z(n, ".prj", t, r), m = z(n, ".dbf", t, r), g = z(n, ".cpg", t, r), y = await Promise.all([ o.file(e).async("arraybuffer"), m ? o.file(m).async("arraybuffer") : Promise.resolve(null), f ? o.file(f).async("string") : Promise.resolve(""), g ? o.file(g).async("string") : Promise.resolve("") ]), w = f ? P(function(e) {
                        var t = String(e || ""), r = t.match(/(?:AUTHORITY|ID)\s*\[\s*["']EPSG["']\s*,\s*["']?(\d+)["']?\s*\]/gi);
                        if (r && r.length) {
                            var o = r[r.length - 1].match(/(\d+)["']?\s*\]\s*$/);
                            if (o) return "EPSG:" + o[1];
                        }
                        if (/WGS[_ ]*(?:1984|84)/i.test(t)) {
                            var n = t.match(/UTM[_ ]+Zone[_ ]+(\d{1,2})[_ ]*([NS])/i);
                            if (n) {
                                var i = Number(n[1]);
                                if (i >= 1 && i <= 60) return "EPSG:" + ("S" === n[2].toUpperCase() ? "327" : "326") + ("0" + i).slice(-2);
                            }
                        }
                        return "";
                    }(y[2])) : "", b = "EPSG:4326", x = !1;
                    if (1 === u.length && 1 === p.length && f) if (w) c = shp.parseShp(y[0]), b = w, 
                    x = !0; else try {
                        c = shp.parseShp(y[0], y[2]), s.push("The CRS in the .prj for " + e + " was not recognized; WGS 84 coordinates were used.");
                    } catch (e) {
                        if (!/source\.inverse is not a function/i.test(e.message || "")) throw e;
                        c = shp.parseShp(y[0]), b = w || d(), x = !0, h = !0, v = !w;
                    } else c = shp.parseShp(y[0]), s.push("Could not identify one matching .shp/.prj pair for " + e + ".");
                    var S = y[1] ? shp.parseDbf(y[1], y[3]) : [], E = shp.combine([ c, S ]);
                    return E.fileName = t, l[r] = {
                        projection: b,
                        sourceOrder: x
                    }, E;
                }));
                if (!y.length) throw new Error("No data found in Shapefile.");
                for (var w = 0, b = new ol.format.GeoJSON, x = 0; x < y.length; x++) {
                    var S = y[x];
                    if (S && Array.isArray(S.features)) {
                        var E = l[G(S.fileName)] || {}, L = E.projection || "EPSG:4326", j = b.readFeatures(S, {
                            dataProjection: L,
                            featureProjection: d()
                        });
                        if (j.length) {
                            var I = c(t.name);
                            y.length > 1 && (I += " " + (x + 1));
                            var M = new ol.layer.Vector({
                                source: new ol.source.Vector({
                                    features: j
                                }),
                                visible: !0,
                                style: u(e.styles.shapefile)
                            });
                            if (M.set("dataProjection", L), E.sourceOrder) {
                                var k = new WeakMap;
                                j.forEach(function(e, t) {
                                    k.set(e, t);
                                }), M.set("sourceFeatureOrder", k);
                            }
                            f(M, I, t.name, "Shapefile"), m(M, !0), g(I, "SHP", j.length, M), w += j.length;
                        }
                    }
                }
                v ? B("⚠️ Imported " + w + " feature(s) with raw coordinates. The .prj CRS was not recognized; the current map CRS was assumed. Use the layer CRS button to assign the correct CRS.", "info") : h ? B("⚠️ Imported " + w + " feature(s) using the EPSG CRS found in the .prj file.", "info") : s.length ? B("⚠️ Imported " + w + " feature(s). " + s.join(" "), "info") : B("✅ Imported " + w + " feature(s) from " + t.name, "ok");
            }(t).catch(function(e) {
                console.error("Shapefile import error:", e), B("❌ " + e.message, "err");
            }) : r.endsWith(".geojson") || r.endsWith(".json") ? function(t) {
                var r = new FileReader;
                r.onload = function(r) {
                    try {
                        var o = JSON.parse(r.target.result), n = function(e) {
                            var t = e && e.crs;
                            if (!t) return "EPSG:4326";
                            var r = t.properties || {}, o = "string" == typeof t ? t : r.name || r.href || "";
                            if (/CRS:?84/i.test(o)) return "EPSG:4326";
                            var n = String(o).match(/EPSG[^0-9]*(\d+)$/i);
                            if (!n) throw new Error("Unsupported GeoJSON CRS: " + (o || "missing CRS name") + ".");
                            var i = "EPSG:" + n[1], a = P(i);
                            if (!a) throw new Error("GeoJSON CRS " + i + " is not registered in this map.");
                            return a;
                        }(o), i = new ol.format.GeoJSON, a = i.readFeatures(o, {
                            dataProjection: n,
                            featureProjection: d()
                        });
                        if (a && a.length || (a = i.readFeatures(o, {
                            featureProjection: d()
                        })), !a || !a.length) return void B("No features found in GeoJSON file.", "err");
                        if (e.maxFeatures > 0 && a.length > e.maxFeatures) return void B("File has " + a.length + " features (max " + e.maxFeatures + ").", "err");
                        var s = c(t.name), l = new ol.layer.Vector({
                            source: new ol.source.Vector({
                                features: a
                            }),
                            visible: !0,
                            style: u(e.styles.geojson)
                        });
                        l.set("dataProjection", n), f(l, s, t.name, "GeoJSON"), m(l, !0), g(s, "GeoJSON", a.length, l), 
                        B("✅ Imported " + a.length + " feature(s) from " + t.name, "ok");
                    } catch (e) {
                        console.error("GeoJSON import error:", e), B("❌ " + e.message, "err");
                    }
                }, r.onerror = function() {
                    B("Could not read the GeoJSON file.", "err");
                }, r.readAsText(t);
            }(t) : r.endsWith(".dxf") ? function(t) {
                var r = new FileReader;
                r.onload = function(r) {
                    try {
                        var o = function(e) {
                            for (var t = e.split(/\r?\n/), r = [], o = !1, n = 0; n < t.length; ) {
                                if ("SECTION" === t[n].trim() && n + 2 < t.length && "ENTITIES" === t[n + 2].trim()) {
                                    o = !0, n += 3;
                                    break;
                                }
                                n++;
                            }
                            if (!o) return r;
                            for (;n < t.length; ) {
                                var i = t[n] ? t[n].trim() : "", a = n + 1 < t.length ? t[n + 1].trim() : "";
                                if ("0" === i && "ENDSEC" === a) break;
                                if ("0" === i) {
                                    var s = a.toUpperCase();
                                    if ("POINT" === s) {
                                        var l = E(t, n);
                                        if (void 0 !== l.x && void 0 !== l.y) {
                                            var d = new ol.Feature({
                                                geometry: new ol.geom.Point([ l.x, l.y ])
                                            });
                                            I(d, l), r.push(d);
                                        }
                                        n = l.endIndex;
                                        continue;
                                    }
                                    if ("LINE" === s) {
                                        var c = E(t, n);
                                        if (void 0 !== c.x && void 0 !== c.x2) {
                                            var u = new ol.Feature({
                                                geometry: new ol.geom.LineString([ [ c.x, c.y ], [ c.x2, c.y2 ] ])
                                            });
                                            I(u, c), r.push(u);
                                        }
                                        n = c.endIndex;
                                        continue;
                                    }
                                    if ("CIRCLE" === s) {
                                        var p = E(t, n);
                                        if (void 0 !== p.x && p.radius) {
                                            var f = new ol.Feature({
                                                geometry: ol.geom.Polygon.circular([ p.x, p.y ], p.radius, 64)
                                            });
                                            I(f, p), r.push(f);
                                        }
                                        n = p.endIndex;
                                        continue;
                                    }
                                    if ("LWPOLYLINE" === s || "POLYLINE" === s) {
                                        var m = L(t, n, s);
                                        if (m.coords.length >= 2) {
                                            var g;
                                            if (m.closed && m.coords.length >= 3) {
                                                var h = m.coords.slice(), v = h[0], y = h[h.length - 1];
                                                v[0] === y[0] && v[1] === y[1] || h.push([ v[0], v[1] ]), g = new ol.geom.Polygon([ h ]);
                                            } else g = new ol.geom.LineString(m.coords);
                                            var w = new ol.Feature({
                                                geometry: g
                                            });
                                            m.layer && w.set("DXF_Layer", m.layer), r.push(w);
                                        }
                                        n = m.endIndex;
                                        continue;
                                    }
                                    if ("3DFACE" === s) {
                                        var b = j(t, n);
                                        if (b.coords.length >= 3) {
                                            var x = b.coords.slice(), S = x[0], P = x[x.length - 1];
                                            S[0] === P[0] && S[1] === P[1] || x.push([ S[0], S[1] ]);
                                            var M = new ol.Feature({
                                                geometry: new ol.geom.Polygon([ x ])
                                            });
                                            b.layer && M.set("DXF_Layer", b.layer), r.push(M);
                                        }
                                        n = b.endIndex;
                                        continue;
                                    }
                                }
                                n += 2;
                            }
                            return r;
                        }(r.target.result);
                        if (!o.length) return void B("No geometry found in DXF file.", "err");
                        var n = function(e, t) {
                            var r = String(e || "").match(/EPSG\s*[:=]?\s*(4326|3857|326\d{2}|327\d{2})/i);
                            if (r) return P("EPSG:" + r[1]);
                            var o = [ 1 / 0, 1 / 0, -1 / 0, -1 / 0 ];
                            t.forEach(function(e) {
                                var t = e.getGeometry();
                                if (t) {
                                    var r = t.getExtent();
                                    o[0] = Math.min(o[0], r[0]), o[1] = Math.min(o[1], r[1]), o[2] = Math.max(o[2], r[2]), 
                                    o[3] = Math.max(o[3], r[3]);
                                }
                            });
                            var n = o[2] - o[0], i = o[3] - o[1];
                            if (n > 0 && i > 0 && o[0] >= -180 && o[2] <= 180 && o[1] >= -90 && o[3] <= 90) {
                                return "EPSG:4326";
                            }
                            return P("EPSG:32643") || d();
                        }(r.target.result, o), i = d();
                        o.forEach(function(e) {
                            n && i && n !== i && e.getGeometry().transform(n, i);
                        });
                        var a = c(t.name), s = new ol.layer.Vector({
                            source: new ol.source.Vector({
                                features: o
                            }),
                            visible: !0,
                            style: u(e.styles.dxf)
                        });
                        s.set("dataProjection", n), f(s, a, t.name, "DXF"), m(s, !0), g(a, "DXF", o.length, s), 
                        B("✅ Imported " + o.length + " entity(s) from " + t.name, "ok");
                    } catch (e) {
                        console.error("DXF import error:", e), B("❌ " + e.message, "err");
                    }
                }, r.onerror = function() {
                    B("Could not read the DXF file.", "err");
                }, r.readAsText(t);
            }(t) : r.endsWith(".csv") ? function(t) {
                var r = new FileReader;
                r.onload = function(r) {
                    try {
                        var o = function(e) {
                            var t = e.split(/\r?\n/).filter(function(e) {
                                return e.trim();
                            });
                            if (!t.length) return {
                                headers: [],
                                rows: []
                            };
                            var r = ",";
                            -1 !== t[0].indexOf("\t") ? r = "\t" : -1 !== t[0].indexOf(";") && -1 === t[0].indexOf(",") && (r = ";");
                            for (var o = M(t[0], r), n = [], i = 1; i < t.length; i++) {
                                var a = M(t[i], r);
                                a.length && n.push(a);
                            }
                            return {
                                headers: o,
                                rows: n,
                                separator: r
                            };
                        }(r.target.result);
                        if (!o.headers.length) return void B("CSV file appears empty or has no headers.", "err");
                        var n = k(o.headers, e.csvLatNames), i = k(o.headers, e.csvLonNames);
                        null !== n && null !== i ? C(o, n, i, t) : (s = {
                            parsed: o,
                            file: t
                        }, function(e, t, r) {
                            var o = document.getElementById("gis-imp-csv-config");
                            if (o) {
                                var n = document.getElementById("gis-imp-csv-lat"), i = document.getElementById("gis-imp-csv-lon");
                                n.innerHTML = "", i.innerHTML = "", e.forEach(function(e, o) {
                                    var a = document.createElement("option");
                                    a.value = o, a.textContent = e, t === o && (a.selected = !0), n.appendChild(a);
                                    var s = document.createElement("option");
                                    s.value = o, s.textContent = e, r === o && (s.selected = !0), i.appendChild(s);
                                }), o.classList.add("show"), B("Select the Latitude and Longitude columns, then click 'Import CSV'.", "info");
                            }
                        }(o.headers, n, i));
                    } catch (e) {
                        console.error("CSV import error:", e), B("❌ " + e.message, "err");
                    }
                }, r.onerror = function() {
                    B("Could not read the CSV file.", "err");
                }, r.readAsText(t);
            }(t) : r.endsWith(".gpkg") ? importGeoPackage(t).catch(function(e) { console.error("GeoPackage import error:", e); B("❌ " + e.message, "err"); }) : r.endsWith(".pmtiles") ? F(t, "PMTiles") : r.endsWith(".parquet") ? F(t, "Parquet") : void B("Unsupported file type. Use KML, KMZ, SHP ZIP, GeoJSON, DXF, CSV, PMTiles, Parquet or GeoPackage.", "err");
        }
    }
    function T() {
        if (r && t && o) {
            if (window.MapToolManager && "function" == typeof window.MapToolManager.layoutPanels) {
                window.MapToolManager.layoutPanels();
                return;
            }
            var n = window.innerWidth, i = window.innerHeight, a = t.getBoundingClientRect();
            if (n <= 600) return r.style.width = n - 16 + "px", r.style.left = "8px", r.style.right = "auto", 
            r.style.top = "8px", r.style.bottom = "auto", void (r.style.maxHeight = i - 16 + "px");
            r.style.width = e.panelWidth + "px", r.style.right = "auto", r.style.bottom = "auto", 
            r.style.maxHeight = i - 16 + "px";
            var s, l = r.offsetWidth || e.panelWidth, d = r.offsetHeight || 400, c = n - a.right, u = a.left;
            s = c >= l + e.panelGap + 8 ? a.right + e.panelGap : u >= l + e.panelGap + 8 ? a.left - e.panelGap - l : Math.max(8, (n - l) / 2), 
            s = Math.max(8, Math.min(s, n - l - 8));
            var p = Math.max(8, Math.min(a.top, i - d - 8));
            d > i - 16 && (p = 8), r.style.left = Math.round(s) + "px", r.style.top = Math.round(p) + "px";
        }
    }
    function R() {
        r || U(), o = !0, r.classList.add("gis-import-visible"), t && t.classList.add("gis-import-open"), 
        _(), requestAnimationFrame(function() {
            requestAnimationFrame(T);
        });
    }
    function D() {
        o = !1, r && r.classList.remove("gis-import-visible"), t && t.classList.remove("gis-import-open");
    }
    function A() {
        o ? D() : R();
    }
    function B(e, t) {
        var r = document.getElementById("gis-imp-status");
        r && (r.textContent = e, r.className = "gis-imp-status show" + (t ? " " + t : ""));
    }
    function V() {
        return n || ((n = document.createElement("input")).type = "file", n.accept = e.acceptedExtensions + "," + e.acceptedMime, 
        n.style.display = "none", document.body.appendChild(n), n.addEventListener("change", function(e) {
            var t = e.target.files;
            t && t.length && (O(t[0]), e.target.value = "");
        }), n);
    }
    function U() {
        var t = document.getElementById(e.panelId);
        t ? r = t : ((r = document.createElement("div")).id = e.panelId, r.innerHTML = '<div class="gis-imp-head">  <div><div class="gis-imp-t">📂 Import GIS Data</div>  <div class="gis-imp-st">KML · KMZ · SHP · GeoJSON · DXF · CSV · PMTiles · Parquet · GeoPackage</div></div>  <button type="button" class="gis-imp-x" id="gis-imp-close">×</button></div><div class="gis-imp-body">  <div class="gis-imp-dropzone" id="gis-imp-dropzone">    <div class="gis-imp-dropzone-icon">📁</div>    <div class="gis-imp-dropzone-text">Click to browse or drag &amp; drop a file</div>    <div class="gis-imp-dropzone-hint">Supported: KML/KMZ rasters, Shapefile ZIP, GeoJSON, DXF, CSV, PMTiles, Parquet, GeoPackage</div>  </div>  <div class="gis-imp-formats">    <span class="gis-imp-badge kml">KML</span>    <span class="gis-imp-badge kmz">KMZ</span>    <span class="gis-imp-badge shp">SHP ZIP</span>    <span class="gis-imp-badge geojson">GeoJSON</span>    <span class="gis-imp-badge dxf">DXF</span>    <span class="gis-imp-badge csv">CSV</span>    <span class="gis-imp-badge pmtiles">PMTiles</span>    <span class="gis-imp-badge parquet">Parquet</span>    <span class="gis-imp-badge gpkg">GeoPackage</span>  </div>  <div class="gis-imp-csv-config" id="gis-imp-csv-config">    <label>Latitude column</label>    <select id="gis-imp-csv-lat"></select>    <label>Longitude column</label>    <select id="gis-imp-csv-lon"></select>    <button type="button" class="gis-imp-csv-go" id="gis-imp-csv-go"       style="width:100%;height:30px;border:1px solid var(--ui-accent,#1f6feb);      border-radius:7px;background:var(--ui-accent,#1f6feb);color:#fff;      font-weight:700;font-size:11px;cursor:pointer;margin-top:4px;">      Import CSV Points    </button>  </div>  <div class="gis-imp-history-title" id="gis-imp-history-title" style="display:none;">Recent Imports</div>  <div id="gis-imp-history"></div>  <div class="gis-imp-status" id="gis-imp-status"></div></div>', 
        document.body.appendChild(r), function() {
            var e = V();
            document.getElementById("gis-imp-close").onclick = D;
            var t = document.getElementById("gis-imp-dropzone");
            t.addEventListener("click", function() {
                e.click();
            }), t.addEventListener("dragenter", function(e) {
                e.preventDefault(), e.stopPropagation(), t.classList.add("dragover");
            }), t.addEventListener("dragover", function(e) {
                e.preventDefault(), e.stopPropagation(), t.classList.add("dragover");
            }), t.addEventListener("dragleave", function(e) {
                e.preventDefault(), e.stopPropagation(), t.classList.remove("dragover");
            }), t.addEventListener("drop", function(e) {
                e.preventDefault(), e.stopPropagation(), t.classList.remove("dragover"), e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length && O(e.dataTransfer.files[0]);
            }), document.getElementById("gis-imp-csv-go").addEventListener("click", function() {
                if (s) {
                    var e = parseInt(document.getElementById("gis-imp-csv-lat").value, 10), t = parseInt(document.getElementById("gis-imp-csv-lon").value, 10);
                    isNaN(e) || isNaN(t) ? B("Please select both Latitude and Longitude columns.", "err") : e !== t ? C(s.parsed, e, t, s.file) : B("Latitude and Longitude must be different columns.", "err");
                }
            }), r.addEventListener("click", function(e) {
                e.stopPropagation();
            });
        }());
    }
    function _() {
        var e = document.getElementById("gis-imp-history"), t = document.getElementById("gis-imp-history-title");
        if (e) if (e.innerHTML = "", i.length) {
            t && (t.style.display = "block");
            var r = {
                KML: "#e65100",
                KMZ: "#bf360c",
                Shapefile: "#1565c0",
                SHP: "#1565c0",
                GeoJSON: "#2e7d32",
                DXF: "#7b1fa2",
                CSV: "#c2185b",
                PMTiles: "#455a64",
                Parquet: "#00695c",
                "GeoPackage": "#795548"
            };
            i.forEach(function(t) {
                var o = document.createElement("div");
                o.className = "gis-imp-history-item";
                var n = r[t.type] || "#666";
                o.innerHTML = '<span class="gis-imp-history-name" title="' + J(t.name) + '">' + J(t.name) + '</span><span class="gis-imp-history-type" style="background:' + n + ';">' + J(t.type) + '</span><span class="gis-imp-history-count">' + t.count + '</span><button type="button" class="gis-imp-history-zoom" title="Zoom to layer">🔍</button>', 
                o.querySelector(".gis-imp-history-zoom").addEventListener("click", function(e) {
                    e.stopPropagation(), t.layer && m(t.layer);
                }), e.appendChild(o);
            });
        } else t && (t.style.display = "none");
    }
    function J(e) {
        return String(e || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
    }
    function Z() {
        var n, i;
        !function() {
            if (!document.getElementById("gis-import-css-v2")) {
                var t = document.createElement("style");
                t.id = "gis-import-css-v2", t.textContent = "/* ============ BUTTON ============ */#" + e.buttonId + " {    position: fixed;    top: " + e.defaults.top + "px;    left: " + e.defaults.left + "px;    right: auto;    bottom: auto;    width: " + e.btnSize + "px;    height: " + e.btnSize + "px;    min-width: " + e.btnSize + "px;    min-height: " + e.btnSize + "px;    padding: 0;    margin: 0;    border: 1px solid var(--ui-border, #d7dce3);    border-radius: var(--ui-radius-sm, 7px);    background: var(--ui-bg, #fff);    color: var(--ui-text, #1d2430);    box-shadow: var(--ui-shadow-sm, 0 1px 4px rgba(16,24,40,.16));    cursor: pointer;    z-index: 18400;    display: flex;    align-items: center;    justify-content: center;    font-size: 18px;    line-height: 1;    box-sizing: border-box;    -webkit-tap-highlight-color: transparent;    transition:        background .15s ease,        border-color .15s ease,        transform .15s ease;}#" + e.buttonId + ":hover {    background: var(--ui-bg-hover, #eef1f5);    border-color: var(--ui-accent, #1f6feb);}#" + e.buttonId + ".gis-import-open {    background: var(--ui-accent, #1f6feb);    border-color: var(--ui-accent, #1f6feb);    color: #fff;}body.drag-edit-mode #" + e.buttonId + ",body.drag-edit-mode #" + e.buttonId + ":hover,#" + e.buttonId + ".is-dragging {    transform: none !important;}/* ============ PANEL ============ */#" + e.panelId + " {    position: fixed;    top: " + e.defaults.top + "px;    left: " + (e.defaults.left + e.btnSize + e.panelGap) + "px;    right: auto;    bottom: auto;    width: " + e.panelWidth + 'px;    max-width: calc(100vw - 24px);    max-height: calc(100vh - 24px);    overflow: hidden;    background: var(--ui-bg, #fff);    border: 1px solid var(--ui-border, #d7dce3);    border-radius: var(--ui-radius, 10px);    box-shadow: 0 10px 40px rgba(0,0,0,.28);    font-family: var(--ui-font, "Segoe UI", Roboto, system-ui, sans-serif);    font-size: 12px;    color: var(--ui-text, #1d2430);    z-index: 55100;    display: none;    flex-direction: column;    box-sizing: border-box;}#' + e.panelId + ".gis-import-visible {    display: flex;    animation: gis-import-fade .16s ease;}@keyframes gis-import-fade {    from { opacity: 0; transform: translateY(6px); }    to   { opacity: 1; transform: translateY(0); }}#" + e.panelId + " * { box-sizing: border-box; }/* ============ HEADER ============ */.gis-imp-head {    display: flex;    align-items: center;    justify-content: space-between;    gap: 8px;    padding: 11px 13px;    background: linear-gradient(135deg, #1565c0, #0d47a1);    color: #fff;    flex-shrink: 0;    border-radius: var(--ui-radius, 10px) var(--ui-radius, 10px) 0 0;}.gis-imp-t { font-size: 14px; font-weight: 700; }.gis-imp-st { font-size: 10px; opacity: .7; margin-top: 1px; }.gis-imp-x {    width: 26px; height: 26px; flex-shrink: 0;    border: none; border-radius: 5px;    background: rgba(255,255,255,.15);    color: #fff; font-size: 18px; line-height: 1;    cursor: pointer;    display: flex; align-items: center; justify-content: center;    transition: background .13s ease;}.gis-imp-x:hover { background: rgba(255,255,255,.3); }/* ============ BODY ============ */.gis-imp-body {    padding: 12px;    overflow-y: auto;    -webkit-overflow-scrolling: touch;    flex: 1;    min-height: 0;}/* ============ DROP ZONE ============ */.gis-imp-dropzone {    padding: 22px 16px;    border: 2px dashed var(--ui-border-strong, #aeb6c2);    border-radius: var(--ui-radius-sm, 7px);    background: var(--ui-bg-subtle, #f5f7fa);    text-align: center;    cursor: pointer;    transition: border-color .2s ease, background .2s ease;    margin-bottom: 12px;}.gis-imp-dropzone:hover,.gis-imp-dropzone.dragover {    border-color: var(--ui-accent, #1f6feb);    background: var(--ui-accent-soft, rgba(31,111,235,.08));}.gis-imp-dropzone-icon {    font-size: 28px;    margin-bottom: 6px;}.gis-imp-dropzone-text {    font-size: 12px;    font-weight: 600;    color: var(--ui-text, #1d2430);    margin-bottom: 4px;}.gis-imp-dropzone-hint {    font-size: 10px;    color: var(--ui-text-faint, #8b93a1);    line-height: 1.4;}/* ============ FORMAT BADGES ============ */.gis-imp-formats {    display: flex;    flex-wrap: wrap;    gap: 4px;    margin-bottom: 12px;    justify-content: center;}.gis-imp-badge {    padding: 3px 7px;    border-radius: 4px;    font-size: 9.5px;    font-weight: 700;    letter-spacing: .3px;    color: #fff;    user-select: none;}.gis-imp-badge.kml     { background: #e65100; }.gis-imp-badge.kmz     { background: #bf360c; }.gis-imp-badge.shp     { background: #1565c0; }.gis-imp-badge.geojson { background: #2e7d32; }.gis-imp-badge.dxf     { background: #7b1fa2; }.gis-imp-badge.csv     { background: #c2185b; }.gis-imp-badge.pmtiles { background: #455a64; }.gis-imp-badge.parquet { background: #00695c; }.gis-imp-badge.gpkg { background: #795548; }/* ============ CSV CONFIG ============ */.gis-imp-csv-config {    padding: 10px;    margin-bottom: 10px;    border: 1px solid var(--ui-border-soft, #e9edf2);    border-radius: var(--ui-radius-sm, 7px);    background: var(--ui-bg-subtle, #f8fafc);    display: none;}.gis-imp-csv-config.show { display: block; }.gis-imp-csv-config label {    display: block;    font-size: 10.5px;    font-weight: 700;    color: var(--ui-text-muted, #5b6472);    margin: 0 0 3px;    text-transform: uppercase;    letter-spacing: .3px;}.gis-imp-csv-config select {    width: 100%;    height: 30px;    padding: 4px 7px;    margin-bottom: 8px;    border: 1px solid var(--ui-border, #d7dce3);    border-radius: var(--ui-radius-sm, 7px);    background: var(--ui-bg, #fff);    color: var(--ui-text, #1d2430);    font-family: inherit;    font-size: 11px;    outline: none;}/* ============ HISTORY ============ */.gis-imp-history-title {    font-size: 10.5px;    font-weight: 800;    text-transform: uppercase;    letter-spacing: .4px;    color: var(--ui-text-muted, #6b7280);    margin: 10px 0 6px;    padding-top: 8px;    border-top: 1px solid var(--ui-border-soft, #e5e7eb);}.gis-imp-history-item {    display: flex;    align-items: center;    justify-content: space-between;    gap: 6px;    padding: 6px 8px;    margin-bottom: 4px;    border: 1px solid var(--ui-border-soft, #e9edf2);    border-radius: var(--ui-radius-sm, 7px);    background: var(--ui-bg-subtle, #f5f7fa);    font-size: 11px;}.gis-imp-history-name {    flex: 1;    font-weight: 600;    overflow: hidden;    text-overflow: ellipsis;    white-space: nowrap;    color: var(--ui-text, #1d2430);}.gis-imp-history-type {    flex: 0 0 auto;    padding: 1px 5px;    border-radius: 3px;    font-size: 9px;    font-weight: 700;    color: #fff;}.gis-imp-history-count {    flex: 0 0 auto;    font-size: 10px;    color: var(--ui-text-faint, #8b93a1);}.gis-imp-history-zoom {    width: 24px; height: 24px;    flex: 0 0 auto;    border: 1px solid var(--ui-border, #d7dce3);    border-radius: 4px;    background: var(--ui-bg, #fff);    cursor: pointer;    display: flex; align-items: center; justify-content: center;    font-size: 12px;    transition: background .13s ease;}.gis-imp-history-zoom:hover {    background: var(--ui-bg-hover, #eef1f5);    border-color: var(--ui-accent, #1f6feb);}/* ============ STATUS ============ */.gis-imp-status {    padding: 7px 9px;    margin: 8px 0 0;    border-radius: var(--ui-radius-sm, 7px);    font-size: 11px;    line-height: 1.4;    display: none;}.gis-imp-status.show { display: block; }.gis-imp-status.ok   { background: rgba(22,163,74,.10); color: var(--ui-success, #16a34a); }.gis-imp-status.err  { background: rgba(220,38,38,.10);  color: var(--ui-danger,  #dc2626); }.gis-imp-status.info { background: var(--ui-bg-subtle, #f3f4f6); color: var(--ui-text-muted, #5b6472); }/* ============ MOBILE ============ */@media (max-width: 600px) {    #" + e.panelId + " {        width: calc(100vw - 16px);        max-width: calc(100vw - 16px);        max-height: calc(100vh - 16px);    }}", 
                document.head.appendChild(t);
            }
        }(), (n = document.getElementById(e.buttonId)) ? t = n : ((t = document.createElement("button")).id = e.buttonId, 
        t.type = "button", t.title = "Import GIS Files (KML, KMZ, SHP, GeoJSON, DXF, CSV, PMTiles, Parquet)", 
        t.textContent = e.toolIcon, t.addEventListener("click", function(e) {
            e.preventDefault(), e.stopPropagation(), document.body.classList.contains("drag-edit-mode") || A();
        }), document.body.appendChild(t)), U(), D(), V(), i = {
            id: e.toolId,
            name: e.toolName,
            icon: e.toolIcon,
            selector: "#" + e.buttonId,
            defaults: e.defaults,
            visible: !0
        }, window.MapToolRegistry = window.MapToolRegistry || [], window.MapToolRegistry.some(function(e) {
            return e.id === i.id;
        }) || window.MapToolRegistry.push(i), window.MapToolManager && window.MapToolManager.register && window.MapToolManager.register(i), 
        window.addEventListener("resize", T), window.addEventListener("orientationchange", function() {
            setTimeout(T, 250);
        }), document.addEventListener("maptool:moved", function(t) {
            t.detail && t.detail.id === e.toolId && T();
        }), document.addEventListener("maptool:editmode", function(e) {
            e.detail && e.detail.active && D();
        }), document.addEventListener("maptool:visibility", function(t) {
            t.detail && t.detail.id === e.toolId && !t.detail.visible && D();
        }), document.addEventListener("keydown", function(e) {
            "Escape" === e.key && o && D();
        }), document.addEventListener("click", function(e) {
            o && r && (r.contains(e.target) || t && t.contains(e.target) || D());
        }), console.log("📂 Universal GIS Import Tool v2.0 READY.");
    }
}();
