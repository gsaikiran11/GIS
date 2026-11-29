
/* ============================================================
   MAP TOOL MANAGER v3.8
   Web Map Survey — QGIS2Web / OpenLayers
   Features:
   - Drag and reposition controls
   - Show / hide controls
   - Save positions and visibility
   - Dynamic tool registration
   - GitHub Pages-compatible script loading
   - Adangal / BhuNaksha integration
   - Village cache script loading
   ============================================================ */

(function () {
    'use strict';

    if (window.__MAP_TOOL_MANAGER_V38__) return;
    window.__MAP_TOOL_MANAGER_V38__ = true;

    // --------------------------------------------------------
    // CONFIGURATION
    // --------------------------------------------------------

    const POS_KEY = 'map-ctrl-positions-v3';
    const VIS_KEY = 'map-ctrl-visibility-v3';

    const managerScript =
        document.currentScript ||
        Array.from(document.scripts).find(s =>
            /map-tool-manager/i.test(s.src)
        );

    const managerURL = managerScript && managerScript.src
        ? managerScript.src
        : new URL('js/map-tool-manager.js', document.baseURI).href;

    const JS_FOLDER_PATH = new URL('./', managerURL).href;

    // Add new tool filenames here when required.
    const STATIC_FALLBACK_FILES = [
        'stage6-attribute-search.js',
        'stage14-measure-tool.js',
        'stage16-external-basemaps.js',
        'stage17-advanced-export.js',
        'gis-import-tool.js',
        'bhunaksha-tool.js',
        'bhunaksha-village-cache.js'
    ];

    // --------------------------------------------------------
    // TOOL REGISTRY
    // --------------------------------------------------------

    const CONTROLS = [
        {
            id: 'zoom',
            name: 'Zoom',
            icon: '🔍',
            selector: '.ol-zoom',
            defaults: { top: 12, left: 12 },
            visible: true
        },
        {
            id: 'measure',
            name: 'Measure',
            icon: '📏',
            selector: '#stage14-control, #stage14-measure-button',
            defaults: { top: 132, left: 12 },
            visible: true
        },
        {
            id: 'geolocate',
            name: 'My Location',
            icon: '📍',
            selector: '.ol-control.geolocate',
            defaults: { top: 184, left: 12 },
            visible: true
        },
        {
            id: 'style-btn',
            name: 'Style Editor',
            icon: '🎨',
            selector: '#dynamic-style-open-button, .dynamic-style-control',
            defaults: { top: 236, left: 12 },
            visible: true
        },
        {
            id: 'search',
            name: 'Search',
            icon: '🔎',
            selector: '#stage6-search-button, #btn-search',
            defaults: { top: 288, left: 12 },
            visible: true
        },
        {
            id: 'msd',
            name: 'Polygon Division',
            icon: '✂️',
            selector: '#msd-toggle-btn',
            defaults: { top: 340, left: 12 },
            visible: true
        },
        {
            id: 'stage17',
            name: 'Export Layers',
            icon: '📤',
            selector: '#stage17-export-button',
            defaults: { top: 392, left: 12 },
            visible: true
        },
        {
            id: 'import',
            name: 'Import GIS Data',
            icon: '📂',
            selector: '#gis-import-button',
            defaults: { top: 444, left: 12 },
            visible: true
        },
        {
            id: 'plot-report',
            name: 'Plot Report Tool',
            icon: '📋',
            selector: '.prt-main-btn',
            defaults: { bottom: 20, right: 20 },
            visible: true
        },
        {
            id: 'bhunaksha',
            name: 'Adangal / BhuNaksha',
            icon: '🗺️',
            selector:
                '#bhunaksha-compact-tool .bn-open, ' +
                '#bhunaksha-search-tool, ' +
                '#bhunaksha-tool-button, ' +
                '.bhunaksha-tool-button',
            defaults: { bottom: 64, left: 12 },
            visible: true
        },
        {
            id: 'north',
            name: 'North Arrow',
            icon: '🧭',
            selector: '.stage15-north-symbol',
            defaults: { top: 12, right: 12 },
            visible: true
        },
        {
            id: 'layers',
            name: 'Layer Switcher',
            icon: '📑',
            selector: '.layer-switcher',
            defaults: { top: 78, right: 12 },
            visible: true
        },
        {
            id: 'stage16',
            name: 'External Maps',
            icon: '🌐',
            selector: '#stage16-map-services-button',
            defaults: { top: 136, right: 12 },
            visible: true
        },
        {
            id: 'coords',
            name: 'Coordinate HUD',
            icon: '📐',
            selector:
                '#stage16-coordinate-hud, ' +
                '.s16-root, .coordinates-readout',
            defaults: { bottom: 14, left: 14 },
            visible: true
        }
    ];

    // Merge registrations made by tool scripts.
    const initialRegistry = Array.isArray(window.MapToolRegistry)
        ? window.MapToolRegistry
        : [];

    initialRegistry.forEach(cfg => {
        if (!cfg || !cfg.id) return;

        const index = CONTROLS.findIndex(item => item.id === cfg.id);

        if (index >= 0) {
            CONTROLS[index] = Object.assign({}, CONTROLS[index], cfg);
        } else {
            CONTROLS.push(cfg);
        }
    });

    window.MapToolRegistry = CONTROLS;

    // --------------------------------------------------------
    // STATE
    // --------------------------------------------------------

    let editMode = false;
    let panelOpen = false;
    let positions = {};
    let visibility = {};
    let elements = new Map();
    let drag = null;
    let toggleBtn;
    let panel;
    let refreshTimer = null;
    let observer = null;

    const loadedScripts = new Set();

    function emit(name, detail) {
        document.dispatchEvent(
            new CustomEvent(name, { detail })
        );
    }

    // --------------------------------------------------------
    // SCRIPT LOADER
    // --------------------------------------------------------

    function normalizePath(path) {
        try {
            const url = new URL(path, document.baseURI);
            return url.pathname.toLowerCase();
        } catch (error) {
            return String(path || '')
                .split('#')[0]
                .split('?')[0]
                .toLowerCase();
        }
    }

    function loadScripts(files) {
        const existing = Array.from(
            document.querySelectorAll('script[src]')
        ).map(script =>
            normalizePath(script.src || script.getAttribute('src'))
        );

        files.forEach(file => {
            const fullURL = new URL(file, JS_FOLDER_PATH).href;
            const target = normalizePath(fullURL);
            const assetPath = 'js/' + file.replace(/^\.?\//, '');

            if (window.__APP_REMOVED_SCRIPTS__ &&
                window.__APP_REMOVED_SCRIPTS__.indexOf(assetPath) !== -1) return;

            // Do not load scripts already referenced by the page.
            if (existing.some(src =>
                src === target || src.endsWith(target)
            )) return;

            if (loadedScripts.has(target)) return;

            loadedScripts.add(target);

            const script = document.createElement('script');
            const assetVersion = window.__APP_SCRIPT_VERSIONS__ &&
                window.__APP_SCRIPT_VERSIONS__[assetPath];
            script.src = assetVersion
                ? fullURL + '?v=' + encodeURIComponent(assetVersion)
                : fullURL;
            script.async = true;

            script.onload = function () {
                scheduleRefresh();
            };

            script.onerror = function () {
                loadedScripts.delete(target);
                console.warn(
                    '[Map Tool Manager] Could not load:',
                    fullURL
                );
            };

            document.head.appendChild(script);
        });
    }

    function autoHarvestTools() {
        loadScripts(STATIC_FALLBACK_FILES);
    }

    // --------------------------------------------------------
    // CSS
    // --------------------------------------------------------

    function injectCSS() {
        if (document.getElementById('map-tool-manager-css')) return;

        const style = document.createElement('style');
        style.id = 'map-tool-manager-css';

        style.textContent = `
.map-control-hidden {
    display: none !important;
    visibility: hidden !important;
    pointer-events: none !important;
}

body.drag-edit-mode .map-control-hidden {
    display: flex !important;
    visibility: visible !important;
    pointer-events: auto !important;
    opacity: .4 !important;
    filter: grayscale(1);
}

.draggable-control {
    touch-action: none;
    user-select: none;
}

body.drag-edit-mode .draggable-control {
    outline: 2px dashed var(--ui-accent, #1f6feb) !important;
    outline-offset: 3px;
    cursor: grab !important;
    transform: none !important;
}

.draggable-control.is-dragging {
    z-index: 100000 !important;
    opacity: .92 !important;
    cursor: grabbing !important;
    box-shadow: 0 8px 32px rgba(16,24,40,.35) !important;
}

.ctrl-badge {
    position: absolute;
    top: -8px;
    right: -8px;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    border: 2px solid white;
    display: none;
    align-items: center;
    justify-content: center;
    font: 10px/1 system-ui, sans-serif;
    cursor: pointer;
    z-index: 100002;
    pointer-events: auto !important;
    box-shadow: 0 1px 4px rgba(0,0,0,.28);
}

.ctrl-badge--visible {
    background: #dc2626;
    color: white;
}

.ctrl-badge--hidden {
    background: #16a34a;
    color: white;
}

body.drag-edit-mode .ctrl-badge {
    display: flex;
}

#toolbar-toggle {
    position: fixed;
    bottom: 12px;
    left: 12px;
    z-index: 2147483000;
    width: 44px;
    height: 44px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--ui-bg, white);
    color: var(--ui-text, #1d2430);
    border: 1px solid var(--ui-border, #d7dce3);
    border-radius: 50%;
    box-shadow: 0 1px 4px rgba(16,24,40,.16);
    cursor: pointer;
    font-size: 20px;
}

#toolbar-toggle.active {
    background: var(--ui-accent, #1f6feb);
    color: white;
}

#tool-manager-panel {
    position: fixed;
    bottom: 66px;
    left: 12px;
    z-index: 2147482999;
    width: 264px;
    max-width: calc(100vw - 24px);
    max-height: calc(100vh - 100px);
    background: var(--ui-bg, white);
    color: var(--ui-text, #1d2430);
    border: 1px solid var(--ui-border, #d7dce3);
    border-radius: 10px;
    box-shadow: 0 4px 18px rgba(16,24,40,.18);
    font-family: var(--ui-font, "Segoe UI", Roboto, system-ui, sans-serif);
    box-sizing: border-box;
    display: none;
    flex-direction: column;
    overflow: hidden;
}

#tool-manager-panel.open {
    display: flex;
    animation: tm-up .18s ease;
}

#tool-manager-panel * {
    box-sizing: border-box;
}

@keyframes tm-up {
    from { opacity: 0; transform: translateY(10px); }
    to { opacity: 1; transform: translateY(0); }
}

.tm-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    background: var(--ui-accent, #1f6feb);
    color: white;
    font-size: 13px;
    font-weight: 700;
    flex-shrink: 0;
}

.tm-close {
    width: 26px;
    height: 26px;
    border: 0;
    border-radius: 5px;
    background: rgba(255,255,255,.18);
    color: white;
    cursor: pointer;
}

.tm-body {
    flex: 1;
    overflow-y: auto;
    padding: 8px 10px;
    min-height: 0;
}

.tm-tool-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 8px;
    margin-bottom: 4px;
    border: 1px solid var(--ui-border-soft, #e9edf2);
    border-radius: 7px;
    background: var(--ui-bg-subtle, #f5f7fa);
}

.tm-switch {
    position: relative;
    width: 36px;
    height: 20px;
    flex-shrink: 0;
    cursor: pointer;
}

.tm-switch input {
    position: absolute;
    opacity: 0;
    width: 0;
    height: 0;
}

.tm-switch-track {
    position: absolute;
    inset: 0;
    background: #aeb6c2;
    border-radius: 10px;
}

.tm-switch input:checked + .tm-switch-track {
    background: var(--ui-accent, #1f6feb);
}

.tm-switch-thumb {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 16px;
    height: 16px;
    background: white;
    border-radius: 50%;
    pointer-events: none;
    transition: transform .2s;
}

.tm-switch input:checked ~ .tm-switch-thumb {
    transform: translateX(16px);
}

.tm-tool-icon {
    width: 26px;
    height: 26px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 14px;
    border-radius: 5px;
    background: white;
    border: 1px solid var(--ui-border-soft, #e9edf2);
}

.tm-tool-name {
    flex: 1;
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.tm-tool-row.is-hidden .tm-tool-name {
    color: #8b93a1;
    text-decoration: line-through;
}

.tm-tool-row.missing .tm-tool-name {
    color: #8b93a1;
    font-style: italic;
}

.tm-footer {
    display: flex;
    gap: 6px;
    padding: 8px 10px;
    border-top: 1px solid var(--ui-border-soft, #e9edf2);
    flex-shrink: 0;
}

.tm-footer-btn {
    flex: 1;
    min-width: 0;
    min-height: 32px;
    border: 1px solid var(--ui-border, #d7dce3);
    border-radius: 7px;
    background: var(--ui-bg, white);
    color: var(--ui-text, #1d2430);
    font: 700 10.5px system-ui, sans-serif;
    cursor: pointer;
}

.tm-footer-btn--accent {
    background: var(--ui-accent, #1f6feb);
    border-color: var(--ui-accent, #1f6feb);
    color: white;
}

.tm-footer-btn--danger {
    color: #dc2626;
}

#drag-mode-banner {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: 34px;
    display: none;
    align-items: center;
    justify-content: center;
    background: var(--ui-accent, #1f6feb);
    color: white;
    font: 700 12px system-ui, sans-serif;
    z-index: 2147483001;
    padding: 0 8px;
    text-align: center;
}

body.drag-edit-mode #drag-mode-banner {
    display: flex;
}

@media (max-width: 600px) {
    #toolbar-toggle {
        width: 40px;
        height: 40px;
        font-size: 18px;
        bottom: 8px;
        left: 8px;
    }

    #tool-manager-panel {
        bottom: 56px;
        left: 8px;
        width: calc(100vw - 16px);
    }

    #drag-mode-banner {
        font-size: 10.5px;
        height: 32px;
    }
}
`;

        document.head.appendChild(style);
    }

    // --------------------------------------------------------
    // SAVE / LOAD SETTINGS
    // --------------------------------------------------------

    function loadState() {
        try {
            positions = JSON.parse(
                localStorage.getItem(POS_KEY) || '{}'
            ) || {};
        } catch (error) {
            positions = {};
        }

        try {
            visibility = JSON.parse(
                localStorage.getItem(VIS_KEY) || '{}'
            ) || {};
        } catch (error) {
            visibility = {};
        }

        // Migrate old Style Editor IDs.
        if (
            positions['style-control'] &&
            !positions['style-btn']
        ) {
            positions['style-btn'] = positions['style-control'];
        }

        if (
            visibility['style-control'] !== undefined &&
            visibility['style-btn'] === undefined
        ) {
            visibility['style-btn'] = visibility['style-control'];
        }

        delete positions['style-control'];
        delete visibility['style-control'];
    }

    function savePositions() {
        try {
            localStorage.setItem(POS_KEY, JSON.stringify(positions));
        } catch (error) {}
    }

    function saveVisibility() {
        try {
            localStorage.setItem(VIS_KEY, JSON.stringify(visibility));
        } catch (error) {}
    }

    // --------------------------------------------------------
    // FIND AND DISCOVER CONTROLS
    // --------------------------------------------------------

    function findElement(cfg) {
        if (!cfg || !cfg.selector) return null;

        const selectors = String(cfg.selector).split(',');

        for (const selector of selectors) {
            try {
                const element = document.querySelector(selector.trim());
                if (element) return element;
            } catch (error) {
                console.warn(
                    '[Map Tool Manager] Invalid selector:',
                    selector,
                    error
                );
            }
        }

        return null;
    }

    function discover() {
        elements.clear();

        CONTROLS.forEach(cfg => {
            const element = findElement(cfg);

            if (element) {
                elements.set(cfg.id, { el: element, cfg });
            }
        });
    }

    function getPos(cfg) {
        return positions[cfg.id] ||
            Object.assign({}, cfg.defaults || { top: 12, left: 12 });
    }

    function applyPos(element, pos) {
        if (!element || !pos) return;

        ['top', 'left', 'right', 'bottom'].forEach(key => {
            element.style.removeProperty(key);
        });

        if (pos.top !== undefined) {
            element.style.setProperty('top', pos.top + 'px', 'important');
        }

        if (pos.left !== undefined) {
            element.style.setProperty('left', pos.left + 'px', 'important');
        }

        if (pos.right !== undefined) {
            element.style.setProperty('right', pos.right + 'px', 'important');
            element.style.setProperty('left', 'auto', 'important');
        }

        if (pos.bottom !== undefined) {
            element.style.setProperty('bottom', pos.bottom + 'px', 'important');
            element.style.setProperty('top', 'auto', 'important');
        }

        element.style.setProperty('position', 'fixed', 'important');
        element.style.setProperty('margin', '0', 'important');
    }

    function applyAllPositions() {
        elements.forEach(entry => {
            applyPos(entry.el, getPos(entry.cfg));
        });
    }

    function isVisible(id) {
        if (visibility[id] !== undefined) {
            return !!visibility[id];
        }

        const cfg = CONTROLS.find(item => item.id === id);
        return cfg ? cfg.visible !== false : true;
    }

    function paintVisibility(element, show) {
        if (!element) return;

        if (show) {
            element.classList.remove('map-control-hidden');
            element.style.removeProperty('display');
            element.style.removeProperty('visibility');
            element.style.removeProperty('pointer-events');
        } else {
            element.classList.add('map-control-hidden');

            if (!editMode) {
                element.style.setProperty('display', 'none', 'important');
            } else {
                element.style.removeProperty('display');
            }
        }
    }

    function updateBadge(element, id) {
        if (!element) return;

        const badge = element.querySelector('.ctrl-badge');
        if (!badge) return;

        if (isVisible(id)) {
            badge.className = 'ctrl-badge ctrl-badge--visible';
            badge.textContent = '✕';
            badge.title = 'Hide this tool';
        } else {
            badge.className = 'ctrl-badge ctrl-badge--hidden';
            badge.textContent = '✓';
            badge.title = 'Show this tool';
        }
    }

    function setVisible(id, show) {
        visibility[id] = !!show;
        saveVisibility();

        const entry = elements.get(id);

        if (entry) {
            paintVisibility(entry.el, !!show);
            updateBadge(entry.el, id);
        }

        emit('maptool:visibility', {
            id,
            visible: !!show
        });

        refreshPanel();
    }

    function applyAllVisibility() {
        elements.forEach((entry, id) => {
            paintVisibility(entry.el, isVisible(id));
        });
    }

    // --------------------------------------------------------
    // DRAG / POSITION EDITING
    // --------------------------------------------------------

    function pointerPosition(event) {
        const point =
            event.touches && event.touches.length
                ? event.touches[0]
                : event.changedTouches && event.changedTouches.length
                    ? event.changedTouches[0]
                    : event;

        return {
            x: point.clientX,
            y: point.clientY
        };
    }

    function onStart(event) {
        if (!editMode || drag) return;

        const element = event.currentTarget;
        const id = element.dataset.ctrlId;

        if (!id) return;

        if (
            event.target &&
            event.target.closest &&
            event.target.closest('.ctrl-badge')
        ) return;

        event.preventDefault();
        event.stopPropagation();

        const point = pointerPosition(event);
        const rect = element.getBoundingClientRect();

        element.classList.add('is-dragging');

        drag = {
            id,
            el: element,
            offsetX: point.x - rect.left,
            offsetY: point.y - rect.top,
            moved: false
        };

        document.addEventListener('mousemove', onMove, { passive: false });
        document.addEventListener('mouseup', onEnd);
        document.addEventListener('touchmove', onMove, { passive: false });
        document.addEventListener('touchend', onEnd);
        document.addEventListener('touchcancel', onEnd);
    }

    function onMove(event) {
        if (!drag) return;

        event.preventDefault();

        const point = pointerPosition(event);
        const element = drag.el;
        const rect = element.getBoundingClientRect();

        const left = Math.max(
            0,
            Math.min(
                point.x - drag.offsetX,
                window.innerWidth - rect.width
            )
        );

        const top = Math.max(
            0,
            Math.min(
                point.y - drag.offsetY,
                window.innerHeight - rect.height
            )
        );

        if (
            Math.abs(left - rect.left) > 1 ||
            Math.abs(top - rect.top) > 1
        ) {
            drag.moved = true;
        }

        element.style.setProperty('top', top + 'px', 'important');
        element.style.setProperty('left', left + 'px', 'important');
        element.style.setProperty('right', 'auto', 'important');
        element.style.setProperty('bottom', 'auto', 'important');
    }

    function onEnd() {
        if (!drag) return;

        const current = drag;
        const element = current.el;

        element.classList.remove('is-dragging');

        if (current.moved) {
            const rect = element.getBoundingClientRect();

            const right = window.innerWidth - rect.right;
            const bottom = window.innerHeight - rect.bottom;

            const pos = {};

            if (right < rect.left) {
                pos.right = Math.round(right);
            } else {
                pos.left = Math.round(rect.left);
            }

            if (bottom < rect.top) {
                pos.bottom = Math.round(bottom);
            } else {
                pos.top = Math.round(rect.top);
            }

            positions[current.id] = pos;
            savePositions();
            applyPos(element, pos);

            emit('maptool:moved', {
                id: current.id,
                position: pos
            });
        }

        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onEnd);
        document.removeEventListener('touchmove', onMove);
        document.removeEventListener('touchend', onEnd);
        document.removeEventListener('touchcancel', onEnd);

        drag = null;
    }

    function enterEdit() {
        if (editMode) return;

        editMode = true;
        document.body.classList.add('drag-edit-mode');

        discover();

        elements.forEach(entry => {
            const element = entry.el;
            const id = entry.cfg.id;

            element.dataset.ctrlId = id;
            element.classList.add('draggable-control');

            if (isVisible(id)) {
                element.style.removeProperty('display');
            }

            if (!element.querySelector('.ctrl-badge')) {
                const badge = document.createElement('span');

                badge.className = 'ctrl-badge';
                badge.addEventListener('mousedown', e => e.stopPropagation());
                badge.addEventListener('touchstart', e => e.stopPropagation(), {
                    passive: true
                });

                badge.addEventListener('click', event => {
                    event.preventDefault();
                    event.stopPropagation();
                    setVisible(id, !isVisible(id));
                });

                element.appendChild(badge);
            }

            updateBadge(element, id);

            element.removeEventListener('mousedown', onStart);
            element.removeEventListener('touchstart', onStart);

            element.addEventListener('mousedown', onStart);
            element.addEventListener('touchstart', onStart, {
                passive: false
            });
        });

        toggleBtn.classList.add('active');
        toggleBtn.textContent = '🔓';
        toggleBtn.title = 'Finish positioning tools';

        emit('maptool:editmode', { active: true });
    }

    function exitEdit() {
        if (!editMode) return;

        editMode = false;
        document.body.classList.remove('drag-edit-mode');

        elements.forEach(entry => {
            const element = entry.el;

            element.removeEventListener('mousedown', onStart);
            element.removeEventListener('touchstart', onStart);
            element.classList.remove('draggable-control', 'is-dragging');

            const badge = element.querySelector('.ctrl-badge');
            if (badge) badge.remove();

            delete element.dataset.ctrlId;
        });

        if (drag) onEnd();

        applyAllVisibility();

        toggleBtn.classList.remove('active');
        toggleBtn.textContent = '⚙️';
        toggleBtn.title = 'Tool Manager';

        emit('maptool:editmode', { active: false });
    }

    // --------------------------------------------------------
    // MANAGER PANEL
    // --------------------------------------------------------

    function openPanel() {
        panelOpen = true;
        panel.classList.add('open');
        refreshPanel();
    }

    function closePanel() {
        panelOpen = false;
        panel.classList.remove('open');
    }

    function togglePanel() {
        if (panelOpen) closePanel();
        else openPanel();
    }

    function refreshPanel() {
        if (!panel) return;

        const body = panel.querySelector('.tm-body');
        if (!body) return;

        body.innerHTML = '';

        CONTROLS.forEach(cfg => {
            const exists = elements.has(cfg.id);
            const visible = isVisible(cfg.id);

            const row = document.createElement('div');

            row.className =
                'tm-tool-row' +
                (visible ? '' : ' is-hidden') +
                (exists ? '' : ' missing');

            const label = document.createElement('label');
            label.className = 'tm-switch';

            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = visible;
            input.disabled = !exists;
            input.setAttribute('aria-label', 'Show or hide ' + cfg.name);

            input.addEventListener('change', () => {
                setVisible(cfg.id, input.checked);
            });

            const track = document.createElement('span');
            track.className = 'tm-switch-track';

            const thumb = document.createElement('span');
            thumb.className = 'tm-switch-thumb';

            label.append(input, track, thumb);

            const icon = document.createElement('span');
            icon.className = 'tm-tool-icon';
            icon.textContent = cfg.icon || '•';

            const name = document.createElement('span');
            name.className = 'tm-tool-name';
            name.textContent = exists
                ? cfg.name
                : cfg.name + ' (not loaded)';

            row.append(label, icon, name);
            body.appendChild(row);
        });
    }

    // --------------------------------------------------------
    // USER INTERFACE
    // --------------------------------------------------------

    function buildUI() {
        toggleBtn = document.createElement('button');
        toggleBtn.id = 'toolbar-toggle';
        toggleBtn.type = 'button';
        toggleBtn.textContent = '⚙️';
        toggleBtn.title = 'Tool Manager';
        toggleBtn.setAttribute('aria-label', 'Open Tool Manager');

        toggleBtn.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();

            if (editMode) {
                exitEdit();
                closePanel();
            } else {
                discover();
                togglePanel();
            }
        });

        document.body.appendChild(toggleBtn);

        panel = document.createElement('div');
        panel.id = 'tool-manager-panel';

        panel.innerHTML = `
            <div class="tm-header">
                <span>⚙️ Tool Manager</span>
                <button class="tm-close" id="tm-close-btn"
                    type="button" aria-label="Close">✕</button>
            </div>
            <div class="tm-body"></div>
            <div class="tm-footer">
                <button class="tm-footer-btn tm-footer-btn--accent"
                    id="tm-edit-btn" type="button">✋ Positions</button>
                <button class="tm-footer-btn"
                    id="tm-showall-btn" type="button">👁 All</button>
                <button class="tm-footer-btn tm-footer-btn--danger"
                    id="tm-reset-btn" type="button">↺ Reset</button>
            </div>
        `;

        document.body.appendChild(panel);

        const banner = document.createElement('div');
        banner.id = 'drag-mode-banner';
        banner.textContent =
            'EDIT MODE — drag tools to move · ✕ hides · ✓ shows · 🔓 finishes';
        document.body.appendChild(banner);

        document.getElementById('tm-close-btn')
            .addEventListener('click', closePanel);

        document.getElementById('tm-edit-btn')
            .addEventListener('click', () => {
                closePanel();
                enterEdit();
            });

        document.getElementById('tm-showall-btn')
            .addEventListener('click', () => {
                CONTROLS.forEach(cfg => setVisible(cfg.id, true));
            });

        document.getElementById('tm-reset-btn')
            .addEventListener('click', () => {
                if (!confirm('Reset all tool positions and visibility?')) {
                    return;
                }

                positions = {};
                visibility = {};

                try {
                    localStorage.removeItem(POS_KEY);
                    localStorage.removeItem(VIS_KEY);
                } catch (error) {}

                discover();
                applyAllPositions();
                applyAllVisibility();

                elements.forEach(entry => {
                    updateBadge(entry.el, entry.cfg.id);
                });

                refreshPanel();
            });

        panel.addEventListener('click', event => {
            event.stopPropagation();
        });
    }

    // --------------------------------------------------------
    // REFRESH / MUTATION OBSERVER
    // --------------------------------------------------------

    function scheduleRefresh() {
        clearTimeout(refreshTimer);

        refreshTimer = setTimeout(() => {
            discover();

            if (!editMode) {
                applyAllPositions();
                applyAllVisibility();
            }

            if (panelOpen) refreshPanel();
        }, 250);
    }

    function init() {
        if (document.getElementById('toolbar-toggle')) return;

        injectCSS();
        loadState();
        buildUI();
        discover();
        applyAllPositions();
        applyAllVisibility();
        autoHarvestTools();

        setTimeout(scheduleRefresh, 500);
        setTimeout(scheduleRefresh, 1500);
        setTimeout(scheduleRefresh, 3000);
    }

    function startObserver() {
        if (!document.body || observer) return;

        observer = new MutationObserver(() => {
            if (!editMode) scheduleRefresh();
        });

        observer.observe(document.body, {
            childList: true,
            subtree: true
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            setTimeout(init, 100);
            startObserver();
        }, { once: true });
    } else {
        setTimeout(init, 100);
        startObserver();
    }

    window.addEventListener('resize', () => {
        elements.forEach(entry => {
            const rect = entry.el.getBoundingClientRect();

            if (
                rect.right > window.innerWidth ||
                rect.bottom > window.innerHeight ||
                rect.left < 0 ||
                rect.top < 0
            ) {
                applyPos(entry.el, getPos(entry.cfg));
            }
        });
    });

    // --------------------------------------------------------
    // PUBLIC API
    // --------------------------------------------------------

    window.MapToolManager = {
        register(cfg) {
            if (!cfg || !cfg.id) return;

            const index = CONTROLS.findIndex(item => item.id === cfg.id);

            if (index >= 0) {
                CONTROLS[index] = Object.assign({}, CONTROLS[index], cfg);
            } else {
                CONTROLS.push(cfg);
            }

            window.MapToolRegistry = CONTROLS;
            scheduleRefresh();

            if (panelOpen) refreshPanel();
        },

        openPanel,
        closePanel,

        enterEditMode: enterEdit,
        exitEditMode: exitEdit,

        showTool(id) {
            setVisible(id, true);
        },

        hideTool(id) {
            setVisible(id, false);
        },

        isVisible,

        getPositions() {
            return JSON.parse(JSON.stringify(positions));
        },

        setPosition(id, pos) {
            positions[id] = pos;
            savePositions();

            const entry = elements.get(id);

            if (entry) {
                applyPos(entry.el, pos);
                emit('maptool:moved', { id, position: pos });
            }
        },

        refresh() {
            discover();
            applyAllPositions();
            applyAllVisibility();

            if (panelOpen) refreshPanel();
        }
    };

    document.dispatchEvent(new CustomEvent('maptool:manager-ready'));

    console.log('[Map Tool Manager] v3.8 initialized');
})();
