// ============================================================
// 📋 STAGE 5 — FEATURE INFORMATION POPUP v3.0
// OpenLayers 10.x | Modern UI | Floating Card
// ============================================================

(function () {
    "use strict";

    console.log("📋 Initializing Modern Popup v3.0...");

    // --------------------------------------------------------
    // CLEANUP
    // --------------------------------------------------------
    function cleanup() {
        var old = document.getElementById("feature-info-popup");
        if (old) old.remove();
        var oldToast = document.getElementById("fp-toast");
        if (oldToast) oldToast.remove();
        var oldCss = document.getElementById("stage5-popup-css-v23");
        if (oldCss) oldCss.remove();
    }
    cleanup();

    // --------------------------------------------------------
    // STATE
    // --------------------------------------------------------
    var ST = {
        features: [],
        activeIdx: 0,
        highlightLayer: null,
        isMobile: window.innerWidth <= 640
    };

    window.addEventListener("resize", function() {
        ST.isMobile = window.innerWidth <= 640;
    });

    // --------------------------------------------------------
    // CSS - MODERN STYLING
    // --------------------------------------------------------
    var css = document.createElement("style");
    css.id = "stage5-popup-css-v23";
        css.textContent = `
/* COMPACT MODERN POPUP */
#feature-info-popup {
    position: fixed;
    top: 20px;
    right: 20px;
    width: 300px;
    max-height: calc(100vh - 40px);
    background: #ffffff;
    border: 1px solid #d7dce3;
    border-radius: 10px;
    box-shadow: 0 8px 32px rgba(0,0,0,.25);
    font-family: "Segoe UI", Roboto, system-ui, sans-serif;
    color: #1d2430;
    z-index: 54000;
    display: none;
    flex-direction: column;
    overflow: hidden;
    animation: fp-fade .16s ease;
}

@keyframes fp-fade {
    from { opacity: 0; transform: translateY(6px); }
    to   { opacity: 1; transform: translateY(0); }
}

#feature-info-popup.show { display: flex; }
#feature-info-popup * { box-sizing: border-box; }

/* HEADER - Matches Measure Tool Blue Gradient */
.fp-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    background: linear-gradient(135deg, #1565c0, #0d47a1);
    color: #ffffff;
    flex-shrink: 0;
}
.fp-title-area { flex: 1; min-width: 0; }
.fp-main-title { font-size: 13px; font-weight: 700; color: #fff; margin: 0; }
.fp-sub-title { font-size: 10px; opacity: 0.8; text-transform: uppercase; margin-top: 1px; }

.fp-close-btn {
    width: 26px;
    height: 26px;
    border: none;
    background: rgba(255,255,255,.15);
    color: #fff;
    border-radius: 5px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 18px;
    transition: background 0.2s;
}
.fp-close-btn:hover { background: rgba(255,255,255,.3); }

/* NAVIGATION */
.fp-nav-bar {
    padding: 6px 12px;
    background: #f3f6f9;
    border-bottom: 1px solid #e5e7eb;
    display: none;
    align-items: center;
    justify-content: space-between;
}
.fp-nav-bar.active { display: flex; }
.fp-nav-text { font-size: 11px; font-weight: 700; color: #1565c0; }
.fp-nav-btns { display: flex; gap: 4px; }
.fp-nav-btn {
    height: 24px;
    padding: 0 8px;
    border: 1px solid #d7dce3;
    background: #fff;
    border-radius: 4px;
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;
    color: #1565c0;
}
.fp-nav-btn:disabled { opacity: 0.4; cursor: not-allowed; }

/* CONTENT AREA - Compact Rows */
.fp-body {
    flex: 1;
    overflow-y: auto;
    background: #fff;
    scrollbar-width: thin;
}
.fp-body::-webkit-scrollbar { width: 6px; }
.fp-body::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 3px; }

.fp-item {
    padding: 8px 12px;
    border-bottom: 1px solid #f3f6f9;
    cursor: pointer;
    transition: background 0.1s;
}
.fp-item:hover { background: #f8fafc; }
.fp-label { font-size: 9.5px; font-weight: 700; color: #6b7280; text-transform: uppercase; margin-bottom: 2px; }
.fp-value { font-size: 11.5px; font-weight: 500; color: #1d2430; line-height: 1.4; word-break: break-all; }

/* FOOTER / ACTIONS */
.fp-footer {
    padding: 10px 12px;
    background: #f3f6f9;
    border-top: 1px solid #e5e7eb;
}
.fp-copy-btn {
    width: 100%;
    height: 34px;
    background: #1565c0;
    color: #fff;
    border: none;
    border-radius: 6px;
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    transition: background 0.2s;
}
.fp-copy-btn:hover { background: #0d47a1; }

/* TOAST */
#fp-toast {
    position: fixed;
    bottom: 30px;
    left: 50%;
    transform: translateX(-50%) translateY(20px);
    background: #0f172a;
    color: #fff;
    padding: 10px 20px;
    border-radius: 8px;
    font-size: 12px;
    font-weight: 600;
    box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.2);
    opacity: 0;
    transition: all 0.3s ease;
    z-index: 100000;
    pointer-events: none;
}
#fp-toast.visible { opacity: 1; transform: translateX(-50%) translateY(0); }

/* MOBILE - Centered Compact Card */
@media (max-width: 640px) {
    #feature-info-popup {
        top: 10px;
        right: 10px;
        left: 10px;
        width: auto;
        max-height: 60vh;
        border-radius: 10px;
    }
}
    `;
    document.head.appendChild(css);

    // --------------------------------------------------------
    // HTML STRUCTURE
    // --------------------------------------------------------
    var container = document.createElement("div");
    container.id = "feature-info-popup";
    container.innerHTML = `
        <div class="fp-header">
            <div class="fp-title-area">
                <h3 class="fp-main-title">Feature Details</h3>
                <div class="fp-sub-title" id="fp-layer-name">Layer Name</div>
            </div>
            <button class="fp-close-btn" id="fp-close-x">✕</button>
        </div>
        <div class="fp-nav-bar" id="fp-nav-bar">
            <span class="fp-nav-text" id="fp-nav-count">1 of 1 features</span>
            <div class="fp-nav-btns">
                <button class="fp-nav-btn" id="fp-prev-btn">Prev</button>
                <button class="fp-nav-btn" id="fp-next-btn">Next</button>
            </div>
        </div>
        <div class="fp-body" id="fp-body-content"></div>
        <div class="fp-footer">
            <button class="fp-copy-btn" id="fp-copy-all">
                <span>📋</span> Copy All Attributes
            </button>
        </div>
    `;
    document.body.appendChild(container);

    var toast = document.createElement("div");
    toast.id = "fp-toast";
    document.body.appendChild(toast);

    // --------------------------------------------------------
    // LOGIC
    // --------------------------------------------------------
    function showToast(msg) {
        toast.textContent = msg;
        toast.classList.add("visible");
        setTimeout(function() { toast.classList.remove("visible"); }, 2500);
    }

    function highlightFeature(feature) {
        if (!ST.highlightLayer) {
            ST.highlightLayer = new ol.layer.Vector({
                source: new ol.source.Vector(),
                zIndex: 9999,
                style: new ol.style.Style({
                    stroke: new ol.style.Stroke({ color: '#3b82f6', width: 4 }),
                    fill: new ol.style.Fill({ color: 'rgba(59, 130, 246, 0.2)' })
                })
            });
            map.addLayer(ST.highlightLayer);
        }
        ST.highlightLayer.getSource().clear();
        if (feature) {
            ST.highlightLayer.getSource().addFeature(feature);
        }
    }

    function closeFeaturePopup() {
        container.classList.remove("show");
        if (ST.highlightLayer) ST.highlightLayer.getSource().clear();
    }

    window.closeFeaturePopup = closeFeaturePopup;

    function renderActiveFeature() {
        var data = ST.features[ST.activeIdx];
        if (!data) return;

        var feature = data.feature;
        var layer = data.layer;
        
        document.getElementById("fp-layer-name").textContent = layer.get('title') || 'Vector Layer';
        
        var props = feature.getProperties();
        var body = document.getElementById("fp-body-content");
        body.innerHTML = "";

        Object.keys(props).forEach(function(key) {
            if (key === 'geometry' || key.startsWith('_')) return;
            
            var item = document.createElement("div");
            item.className = "fp-item";
            
            var cleanKey = key.replace(/_/g, ' ').toUpperCase();
            var val = props[key] || "—";
            
            item.innerHTML = '<div class="fp-label">' + cleanKey + '</div>' +
                             '<div class="fp-value">' + val + '</div>';
            
            item.onclick = function() {
                if (navigator.clipboard) {
                    navigator.clipboard.writeText(cleanKey + ": " + val);
                    showToast("Copied " + cleanKey);
                }
            };
            
            body.appendChild(item);
        });

        var nav = document.getElementById("fp-nav-bar");
        if (ST.features.length > 1) {
            nav.classList.add("active");
            document.getElementById("fp-nav-count").textContent = (ST.activeIdx + 1) + " of " + ST.features.length + " features";
            document.getElementById("fp-prev-btn").disabled = ST.activeIdx === 0;
            document.getElementById("fp-next-btn").disabled = ST.activeIdx === ST.features.length - 1;
        } else {
            nav.classList.remove("active");
        }

        highlightFeature(feature);
    }

    map.on('singleclick', function (evt) {
        if (window.topologyErrorToolActive ||
            window.stage14MeasureActive ||
            window.parcelSubdivisionToolActive ||
            window.msdDivisionActive) return;

        var found = [];
        map.forEachFeatureAtPixel(evt.pixel, function (feature, layer) {
            if (layer &&
                layer instanceof ol.layer.Vector &&
                !layer.get("__s14internal") &&
                layer !== ST.highlightLayer) {
                found.push({ feature: feature, layer: layer });
            }
        }, { hitTolerance: 5 });

        if (found.length > 0) {
            ST.features = found;
            ST.activeIdx = 0;
            container.classList.add("show");
            renderActiveFeature();
        } else {
            container.classList.remove("show");
            if (ST.highlightLayer) ST.highlightLayer.getSource().clear();
        }
    });

    document.getElementById("fp-close-x").onclick = function() {
        closeFeaturePopup();
    };

    document.getElementById("fp-prev-btn").onclick = function() {
        if (ST.activeIdx > 0) {
            ST.activeIdx--;
            renderActiveFeature();
        }
    };

    document.getElementById("fp-next-btn").onclick = function() {
        if (ST.activeIdx < ST.features.length - 1) {
            ST.activeIdx++;
            renderActiveFeature();
        }
    };

    document.getElementById("fp-copy-all").onclick = function() {
        var data = ST.features[ST.activeIdx];
        var props = data.feature.getProperties();
        var text = Object.keys(props)
            .filter(function(k) { return k !== 'geometry' && !k.startsWith('_'); })
            .map(function(k) { return k + ": " + props[k]; })
            .join('\n');
        
        if (navigator.clipboard) {
            navigator.clipboard.writeText(text);
            showToast("All attributes copied!");
        }
    };

})();
