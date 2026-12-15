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
    const LAYOUT_KEY = 'map-ctrl-default-layout-v4';
    const THEME_KEY = 'map-tool-panel-theme-v1';
    const THEME_PANEL_SELECTOR = ':is(.tm-tool-panel,#tool-manager-panel,#stage14-panel,#dynamic-style-editor-panel,#stage16-map-services-panel,#stage6-search-panel,#msd-panel,#stage17-export-panel,#gis-import-panel,#wms-shp-repair-panel,#wms-topology-panel,#jat-panel,#bhunaksha-compact-tool .bn-panel,.prt-panel,#prt-designer,#wms-team-tracker-panel,.wtt-panel,#lm3-panel,.s16-root,#stage16-coordinate-hud,.stage15-north-symbol,#feature-info-popup,#popup,.ol-popup,.ol-popup-content,#popup-content,.popup-content,.feature-popup,.feature-popup-content,#map-help-credits)';
    const THEME_LAUNCHER_SELECTOR = ':is(.map-tool-launcher:not(.ol-zoom),.ol-zoom button,.ol-attribution button,.geolocate-button,#toolbar-toggle,#stage14-measure-button,#stage6-search-button,#dynamic-style-open-button,#stage16-map-services-button,#stage17-export-button,#gis-import-button,#wms-shp-repair-button,#wms-topology-button,#wms-team-tracker-button,#jat-join-button,#msd-toggle-btn,#lm3-btn)';
    const PANEL_THEMES = {
        sunlight: {
            scheme: 'light', panel: '#fff8eb', surface: '#eef2f7', hover: '#e2eaf5',
            text: '#172033', muted: '#4b5a6d', border: '#9aa9bd', soft: '#d3dce8',
            accent: '#2457c5', accentText: '#ffffff', header: '#e8f0fc',
            headerText: '#18345b', launcher: '#fff8eb', launcherText: '#172033',
            launcherBorder: '#aab7c8', input: '#f7f2e8', button: '#f2efe8',
            buttonText: '#253750', buttonBorder: '#b8c5d6'
        },
        'high-contrast': {
            scheme: 'light', panel: '#f3f4f6', surface: '#e5e7eb', hover: '#d8dde5',
            text: '#111827', muted: '#374151', border: '#4b5563', soft: '#c2c9d3',
            accent: '#123f91', accentText: '#ffffff', header: '#111827',
            headerText: '#ffffff', launcher: '#f3f4f6', launcherText: '#111827',
            launcherBorder: '#111827', input: '#eef0f3', button: '#f8fafc',
            buttonText: '#111827', buttonBorder: '#4b5563'
        },
        dark: {
            scheme: 'dark', panel: '#171c24', surface: '#222b38', hover: '#303c4c',
            text: '#f3f6fb', muted: '#c2ccd8', border: '#657387', soft: '#3b4757',
            accent: '#8ab4f8', accentText: '#111827', header: '#202b3a',
            headerText: '#f8fafc', launcher: '#202b3a', launcherText: '#f8fafc',
            launcherBorder: '#718096', input: '#1c2531', button: '#283445',
            buttonText: '#f3f6fb', buttonBorder: '#5a687b'
        },
        ocean: {
            scheme: 'dark', panel: '#10212b', surface: '#19333f', hover: '#254b59',
            text: '#edf7fa', muted: '#b8d0d8', border: '#577783', soft: '#344e59',
            accent: '#61d3dd', accentText: '#0b1d24', header: '#173b49',
            headerText: '#effcff', launcher: '#173b49', launcherText: '#effcff',
            launcherBorder: '#598896', input: '#18313b', button: '#204452',
            buttonText: '#effcff', buttonBorder: '#587987'
        },
        forest: {
            scheme: 'dark', panel: '#14221a', surface: '#20352a', hover: '#2e4a39',
            text: '#eef7f0', muted: '#c2d5c6', border: '#657d6d', soft: '#3c5343',
            accent: '#9addaf', accentText: '#132019', header: '#20392a',
            headerText: '#f2fff5', launcher: '#20392a', launcherText: '#f2fff5',
            launcherBorder: '#718b78', input: '#1e3026', button: '#293f31',
            buttonText: '#f0f7f1', buttonBorder: '#607869'
        }
    };
    let themeTrigger = null;
    let themeMenu = null;
    let themeControl = null;
    let themeOptionItems = [];
    let panelThemeStyle = null;

    function closeThemeMenu(restoreFocus) {
        if (!themeMenu || themeMenu.hidden) return;
        themeMenu.hidden = true;
        if (themeControl) themeControl.classList.remove('is-open');
        if (themeTrigger) {
            themeTrigger.setAttribute('aria-expanded', 'false');
            if (restoreFocus) themeTrigger.focus();
        }
    }

    function openThemeMenu(focusSelected) {
        if (!themeMenu || !themeTrigger || !themeControl || !panel) return;
        const panelRect = panel.getBoundingClientRect();
        const controlRect = themeControl.getBoundingClientRect();
        const availableAbove = Math.max(
            0,
            Math.floor(controlRect.top - panelRect.top - 8)
        );
        themeMenu.style.maxHeight = availableAbove + 'px';
        themeMenu.hidden = false;
        themeControl.classList.add('is-open');
        themeTrigger.setAttribute('aria-expanded', 'true');

        if (focusSelected) {
            const selected = themeOptionItems.find(item =>
                item.getAttribute('aria-selected') === 'true'
            );
            if (selected) selected.focus();
            else if (themeOptionItems[0]) themeOptionItems[0].focus();
        }
    }

    function focusThemeOption(index) {
        if (!themeOptionItems.length) return;
        const wrappedIndex =
            (index + themeOptionItems.length) % themeOptionItems.length;
        themeOptionItems[wrappedIndex].focus();
    }

    function applyPanelTheme(theme, persist) {
        if (theme !== 'original' && !Object.prototype.hasOwnProperty.call(PANEL_THEMES, theme)) {
            theme = 'original';
        }
        const selected = themeOptionItems.find(item => item.dataset.theme === theme);
        const value = themeTrigger && themeTrigger.querySelector('.tm-theme-value');
        if (value) value.textContent = selected ? selected.textContent : 'Original theme';
        themeOptionItems.forEach(item => {
            item.setAttribute('aria-selected', String(item.dataset.theme === theme));
        });
        if (persist !== false) {
            try { localStorage.setItem(THEME_KEY, theme); } catch (error) {}
        }
        if (theme === 'original') {
            document.documentElement.removeAttribute('data-tool-panel-theme');
            if (panelThemeStyle) panelThemeStyle.textContent = '';
            return;
        }

        const colors = PANEL_THEMES[theme];
        document.documentElement.setAttribute('data-tool-panel-theme', theme);
        if (!panelThemeStyle) {
            panelThemeStyle = document.createElement('style');
            panelThemeStyle.id = 'map-tool-panel-theme-overrides';
            document.head.appendChild(panelThemeStyle);
        }
        panelThemeStyle.textContent = `
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} {
  color-scheme:${colors.scheme} !important;
  --ui-bg:${colors.panel}; --ui-bg-subtle:${colors.surface}; --ui-bg-hover:${colors.hover};
  --ui-text:${colors.text}; --ui-text-muted:${colors.muted}; --ui-border:${colors.border};
  --ui-border-soft:${colors.soft}; --ui-accent:${colors.accent};
  background-color:${colors.panel} !important; color:${colors.text} !important; border-color:${colors.border} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} :is(input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),select,textarea) {
  color-scheme:${colors.scheme} !important; background-color:${colors.input} !important;
  color:${colors.text} !important; border-color:${colors.border} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} select option {
  background-color:${colors.input} !important; color:${colors.text} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} :is(p,label,b,strong,span,div,li,td,th,legend,output,h1,h2,h3,h4) {
  color:${colors.text} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} :is([class*="subtitle"],[class*="hint"],[class*="muted"],[class*="meta"],[class*="secondary"],.lm3-sh-cnt,.lm3-op-val) {
  color:${colors.muted} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} a {
  color:${colors.accent} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} button {
  background-color:${colors.button} !important; color:${colors.buttonText} !important;
  border-color:${colors.buttonBorder} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} button * { color:inherit !important; }
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} :is(.tm-panel-close-control,.tm-manager-minimize,.tm-manager-close) {
  background-color:${colors.button} !important; color:${colors.buttonText} !important;
  border-color:${colors.buttonBorder} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} :is(.tm-panel-header,.tm-header,.s14-head,.dse-head,.stage16-header,.s6-header,.mh,.s17-head,.gis-imp-head,.prt-panel-header,.bn-header,.wte-head,#jat-header,.lm3-ph,.wtt-head,.fp-header,.s16-bar) {
  background:${colors.header} !important; background-image:none !important;
  color:${colors.headerText} !important; border-color:${colors.soft} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} :is(.tm-panel-header,.tm-header,.s14-head,.dse-head,.stage16-header,.s6-header,.mh,.s17-head,.gis-imp-head,.prt-panel-header,.bn-header,.wte-head,#jat-header,.lm3-ph,.wtt-head,.fp-header,.s16-bar) * {
  color:${colors.headerText} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} :is(.s6-header,#jat-header) .s6-header-icon {
  background:${colors.accent} !important; color:${colors.accentText} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} :is(.s6-header,#jat-header) .s6-header-icon svg {
  color:${colors.accentText} !important; stroke:${colors.accentText} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} :is(.tm-panel-header,.tm-header,.s14-head,.dse-head,.stage16-header,.s6-header,.mh,.s17-head,.gis-imp-head,.prt-panel-header,.bn-header,.wte-head,#jat-header,.lm3-ph,.wtt-head,.fp-header,.s16-bar) button {
  background-color:${colors.button} !important; color:${colors.buttonText} !important;
  border-color:${colors.buttonBorder} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} :is(.tm-panel-header,.tm-header,.s14-head,.dse-head,.stage16-header,.s6-header,.mh,.s17-head,.gis-imp-head,.prt-panel-header,.bn-header,.wte-head,#jat-header,.lm3-ph,.wtt-head,.fp-header,.s16-bar) button * {
  color:inherit !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} :is(.tm-body,.s14-body,.dse-body,.stage16-tab-content,.s6-content,.s17-body,.gis-imp-body,.bn-body,.wte-body,.prt-body,.prt-panel-body,.tm-footer,.wtt-body,#jat-content,.s16-tbx,.s16-psc,.fp-body) {
  background-color:${colors.panel} !important; color:${colors.text} !important; border-color:${colors.soft} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} :is(.tm-tool-row,.tm-card,.tm-section,.s14-setting,.s6-section,.s6-condition,.s6-empty,.s6-result-card,.s6-suggestions,.s6-status,.s6-number-dot,.s6-and-pill,.s6-result-count,.s6-result-pin,.s17-map-selection,.s17-selected-options,.gis-imp-csv-config,.wsr-drop,.wsr-status,.wsr-report,.wte-fields,.wte-check-grid,.wte-status,.wte-list,.wte-error,.prt-section,.prt-card,.bn-result,.bn-fields,.bn-log,.bn-db-info,.wtt-card,.wtt-role,.wtt-guest-toggle,.wtt-team-toggle,.ms,.mf,.sc,.pcard,.snapbox,.sd-box,.sd-item,.sd-part,.s16-tbs,.s16-rcd,.s16-cgr,.s16-snap-toggle,.s16-utb,.s16-pki,.s16-snap-info,.fp-nav-bar,.fp-footer,.fp-item,.jat-empty-pairs) {
  background-color:${colors.surface} !important; color:${colors.text} !important; border-color:${colors.soft} !important;
}
html[data-tool-panel-theme="${theme}"] #jat-panel section,
html[data-tool-panel-theme="${theme}"] #jat-panel th,
html[data-tool-panel-theme="${theme}"] #jat-panel td {
  background-color:${colors.surface} !important; color:${colors.text} !important; border-color:${colors.soft} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} .s6-status :is(svg,span),
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} .s6-result-count,
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} .s6-number-dot,
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} .s6-and-pill,
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} .fp-nav-text {
  color:${colors.accent} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} .s16-tbn.on,
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} .fp-copy-btn {
  background-color:${colors.accent} !important; color:${colors.accentText} !important;
  border-color:${colors.accent} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} .s6-result-card:hover,
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} .sd-item:hover,
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} .fp-item:hover {
  background-color:${colors.hover} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} .fp-label {
  color:${colors.muted} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} :is(.lm3-tb,.lm3-fbar,.lm3-projections,.lm3-sh,.lm3-br,.lm3-vr,.lm3-op,.lm3-empty) {
  background-color:${colors.surface} !important; color:${colors.text} !important; border-color:${colors.soft} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} .lm3-br.on {
  background-color:${colors.hover} !important; color:${colors.text} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} .lm3-tag.local {
  background-color:${colors.accent} !important; color:${colors.accentText} !important;
  border-color:${colors.accent} !important;
}
html[data-tool-panel-theme="${theme}"] #lm3-panel .lm3-ph #lm3n {
  background-color:${colors.accent} !important; color:${colors.accentText} !important;
  border-color:${colors.accent} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} .lm3-tag.server {
  background-color:${colors.surface} !important; color:${colors.muted} !important;
  border-color:${colors.soft} !important;
}
html[data-tool-panel-theme="${theme}"] #lm3-panel .lm3-ph #lm3savedot {
  background-color:${colors.surface} !important; color:${colors.muted} !important;
  border-color:${colors.soft} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_PANEL_SELECTOR} button:is([class*="primary"],[class*="accent"],[class*="active"],[aria-pressed="true"],[aria-selected="true"]) {
  background-color:${colors.accent} !important; color:${colors.accentText} !important; border-color:${colors.accent} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_LAUNCHER_SELECTOR} {
  background:${colors.launcher} !important; background-color:${colors.launcher} !important;
  color:${colors.launcherText} !important; border-color:${colors.launcherBorder} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_LAUNCHER_SELECTOR}:hover,
html[data-tool-panel-theme="${theme}"] ${THEME_LAUNCHER_SELECTOR}.open,
html[data-tool-panel-theme="${theme}"] ${THEME_LAUNCHER_SELECTOR}.active {
  background:${colors.hover} !important; background-color:${colors.hover} !important;
  color:${colors.text} !important; border-color:${colors.accent} !important;
}
html[data-tool-panel-theme="${theme}"] ${THEME_LAUNCHER_SELECTOR} svg { color:${colors.launcherText} !important; stroke:currentColor; }
`;
    }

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
            id: 'tool-manager',
            name: 'Tool Manager',
            icon: '⚙',
            selector: '#toolbar-toggle',
            defaults: { bottom: 12, right: 12 },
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

    const DEFAULT_POSITION_OVERRIDES = {
        zoom: { top: 12, left: 12 },
        geolocate: { top: 112, left: 12 },
        measure: { top: 164, left: 12 },
        search: { top: 212, left: 12 },
        import: { top: 260, left: 12 },
        'style-btn': { top: 312, left: 12 },
        msd: { top: 360, left: 12 },
        stage17: { top: 408, left: 12 },
        'join-attributes': { top: 460, left: 12 },
        'topology-error-tool': { top: 512, left: 12 },
        'shapefile-repair': { top: 564, left: 12 },
        bhunaksha: { top: 180, right: 12 },
        north: { top: 12, right: 12 },
        layers: { top: 76, right: 12 },
        stage16: { top: 128, right: 12 },
        'plot-report': { top: 232, right: 12 },
        'auto-tool-wms-team-tracker-button': { top: 284, right: 12 },
        coords: { bottom: 14, left: 14 }
    };

    const TOOL_PANELS = {
        layers: { selector: '#lm3-panel', header: '.lm3-ph', openClass: 'show' },
        measure: { selector: '#stage14-panel', header: '.s14-head', openClass: 's14-visible' },
        'style-btn': { selector: '#dynamic-style-editor-panel', header: '.dse-head', openClass: 'dse-visible' },
        stage16: { selector: '#stage16-map-services-panel', header: '.stage16-header', openClass: 'stage16-visible' },
        search: { selector: '#stage6-search-panel', header: '.s6-header', openClass: 's6-open' },
        msd: { selector: '#msd-panel', header: '.mh', closedClass: 'hide' },
        stage17: { selector: '#stage17-export-panel', header: '.s17-head', openClass: 'stage17-visible' },
        import: { selector: '#gis-import-panel', header: '.gis-imp-head', openClass: 'gis-import-visible' },
        'plot-report': { selector: '.prt-panel', header: '.prt-panel-header', openClass: 'open' },
        bhunaksha: { selector: '#bhunaksha-compact-tool .bn-panel', header: '.bn-header', openClass: 'bn-visible' },
        'join-attributes': { selector: '#jat-panel', header: '#jat-header', openSelector: '#jat-join-modal' },
        'shapefile-repair': { selector: '#wms-shp-repair-panel', header: '.wsr-head', openClass: 'open' },
        'topology-error-tool': { selector: '#wms-topology-panel', header: '.wte-head', openClass: 'open' }
    };

    function applyDefaultPosition(cfg) {
        if (cfg && DEFAULT_POSITION_OVERRIDES[cfg.id]) {
            const ultraCompact = window.innerHeight <= 520;
            const narrow = window.innerWidth <= 600;
            const compact = narrow || window.innerHeight <= 720;
            const desktop = DEFAULT_POSITION_OVERRIDES[cfg.id];
            const compactPositions = {
                zoom: { top: 12, left: 12 },
                geolocate: { top: narrow ? 112 : 104, left: 12 },
                measure: { top: narrow ? 164 : 152, left: 12 },
                search: { top: narrow ? 216 : 200, left: 12 },
                import: { top: narrow ? 268 : 248, left: 12 },
                'style-btn': { top: narrow ? 320 : 296, left: 12 },
                msd: { top: narrow ? 372 : 344, left: 12 },
                stage17: { top: narrow ? 424 : 392, left: 12 },
                'join-attributes': { top: narrow ? 476 : 440, left: 12 },
                'topology-error-tool': { top: narrow ? 528 : 488, left: 12 },
                'shapefile-repair': { top: narrow ? 580 : 536, left: 12 },
                north: { top: 12, right: 12 },
                layers: { top: narrow ? 68 : 76, right: 12 },
                stage16: { top: narrow ? 120 : 124, right: 12 },
                bhunaksha: { top: narrow ? 172 : 172, right: 12 },
                'plot-report': { top: narrow ? 224 : 220, right: 12 },
                'auto-tool-wms-team-tracker-button': { top: narrow ? 272 : 268, right: 12 },
                coords: { bottom: 14, left: 56 }
            };
            const ultraCompactPositions = {
                zoom: { top: 12, left: 12 },
                geolocate: { top: 88, left: 12 },
                measure: { top: 128, left: 12 },
                search: { top: 168, left: 12 },
                import: { top: 208, left: 12 },
                'style-btn': { top: 248, left: 12 },
                msd: { top: 288, left: 12 },
                stage17: { top: 328, left: 12 },
                'join-attributes': { top: 368, left: 12 },
                'topology-error-tool': { top: 408, left: 12 },
                'shapefile-repair': { top: 448, left: 12 },
                north: { top: 12, right: 12 },
                layers: { top: narrow ? 68 : 76, right: 12 },
                stage16: { top: narrow ? 108 : 116, right: 12 },
                bhunaksha: { top: narrow ? 148 : 156, right: 12 },
                'plot-report': { top: narrow ? 188 : 196, right: 12 },
                'auto-tool-wms-team-tracker-button': { top: narrow ? 228 : 236, right: 12 },
                coords: { bottom: 14, left: 48 }
            };
            cfg.defaults = Object.assign({}, ultraCompact && ultraCompactPositions[cfg.id]
                ? ultraCompactPositions[cfg.id]
                : compact && compactPositions[cfg.id]
                    ? compactPositions[cfg.id]
                    : desktop);
        }
        return cfg;
    }

    CONTROLS.forEach(applyDefaultPosition);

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
        applyDefaultPosition(CONTROLS[index >= 0 ? index : CONTROLS.length - 1]);
    });

    function publishToolRegistry() {
        window.MapToolRegistry = CONTROLS;
        document.dispatchEvent(new CustomEvent('map-tool-registry-updated', {
            detail: { tools: CONTROLS }
        }));
    }

    publishToolRegistry();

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
    let panelObserver = null;
    let panelObserved = new WeakSet();
    let panelOriginalStyles = new WeakMap();
    const minimizedPanelControls = new WeakSet();
    let panelLayoutTimer = null;

    function emit(name, detail) {
        document.dispatchEvent(
            new CustomEvent(name, { detail })
        );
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

.map-tool-launcher {
    width: 44px !important;
    height: 44px !important;
    min-width: 44px !important;
    min-height: 44px !important;
    box-sizing: border-box !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    padding: 0 !important;
    margin: 0 !important;
    border: 1px solid var(--ui-border, #d7dce3) !important;
    border-radius: 9px !important;
    background: #fff !important;
    color: var(--ui-text, #1d2430) !important;
    box-shadow: 0 1px 4px rgba(16,24,40,.16) !important;
    font-size: 18px !important;
    line-height: 1 !important;
    pointer-events: auto !important;
    z-index: 18400 !important;
}

.map-tool-launcher:not(.ol-zoom):not(.ol-control) > button {
    width: 100% !important;
    height: 100% !important;
    min-width: 0 !important;
    min-height: 0 !important;
    margin: 0 !important;
    border: 0 !important;
    border-radius: inherit !important;
    background: transparent !important;
    color: inherit !important;
    font: inherit !important;
}

.map-tool-launcher.ol-zoom {
    width: 44px !important;
    height: auto !important;
    min-height: 0 !important;
    flex-direction: column !important;
    gap: 4px !important;
    overflow: visible !important;
    border: 0 !important;
    border-radius: 0 !important;
    background: transparent !important;
    box-shadow: none !important;
    z-index: 18400 !important;
    pointer-events: auto !important;
}

.map-tool-launcher.ol-zoom button {
    width: 44px !important;
    height: 44px !important;
    min-width: 44px !important;
    min-height: 44px !important;
    margin: 0 !important;
    border: 1px solid var(--ui-border, #d7dce3) !important;
    border-radius: 9px !important;
    background: #fff !important;
    color: var(--ui-text, #1d2430) !important;
    box-shadow: 0 1px 4px rgba(16,24,40,.16) !important;
    font-size: 18px !important;
    cursor: pointer !important;
    pointer-events: auto !important;
    position: relative !important;
}

.map-tool-launcher:hover,
.map-tool-launcher.ol-zoom button:hover {
    border-color: var(--ui-accent, #1f6feb) !important;
    background: #f4f8ff !important;
}

.map-tool-launcher.ol-zoom:hover {
    border: 0 !important;
    background: transparent !important;
}

/* Keep the plot report launcher circular after the manager styles it. */
.prt-main-btn.map-tool-launcher { border-radius: 50% !important; }

/* Shared light appearance for tool panels and their headers. */
#stage14-panel, #dynamic-style-editor-panel, #stage16-map-services-panel,
#stage6-search-panel, #msd-panel, #stage17-export-panel, #gis-import-panel,
#wms-shp-repair-panel, #wms-topology-panel, #jat-panel,
#bhunaksha-compact-tool .bn-panel, .prt-panel, #feature-info-popup {
    color-scheme: light !important;
    background: #fff !important;
    color: #1d2430 !important;
}

#stage14-panel input, #stage14-panel select, #stage14-panel textarea,
#dynamic-style-editor-panel input, #dynamic-style-editor-panel select,
#dynamic-style-editor-panel textarea, #stage16-map-services-panel input,
#stage16-map-services-panel select, #stage16-map-services-panel textarea,
#stage6-search-panel input, #stage6-search-panel select, #stage6-search-panel textarea,
#msd-panel input, #msd-panel select, #msd-panel textarea,
#stage17-export-panel input, #stage17-export-panel select, #stage17-export-panel textarea,
#gis-import-panel input, #gis-import-panel select, #gis-import-panel textarea,
#wms-shp-repair-panel input, #wms-shp-repair-panel select, #wms-shp-repair-panel textarea,
#wms-topology-panel input, #wms-topology-panel select, #wms-topology-panel textarea,
#jat-panel input, #jat-panel select, #jat-panel textarea,
#bhunaksha-compact-tool .bn-panel input, #bhunaksha-compact-tool .bn-panel select,
#bhunaksha-compact-tool .bn-panel textarea, .prt-panel input, .prt-panel select,
.prt-panel textarea, #feature-info-popup input, #feature-info-popup select,
#feature-info-popup textarea {
    color-scheme: light !important;
    background-color: #fff !important;
    color: #1d2430 !important;
}

.s14-head, .dse-head, .stage16-header, #stage6-search-panel .s6-header,
#msd-panel .mh, .s17-head, .gis-imp-head, .wsr-head, .wte-head,
#jat-header, #bhunaksha-compact-tool .bn-header, .prt-panel-header,
#feature-info-popup .fp-header {
    background: #eff6ff !important;
    background-image: none !important;
    color: #1e3a8a !important;
    border-bottom: 1px solid #dbeafe !important;
}

.s14-head *, .dse-head *, .stage16-header *,
#stage6-search-panel .s6-header *, #msd-panel .mh *, .s17-head *,
.gis-imp-head *, .wsr-head *, .wte-head *, #jat-header *,
#bhunaksha-compact-tool .bn-header *, .prt-panel-header *,
#feature-info-popup .fp-header * {
    color: #1e3a8a !important;
}

#msd-panel .mh button, .s14-head button, .dse-head button,
.stage16-header button, #stage6-search-panel .s6-header button,
.s17-head button, .gis-imp-head button, .wsr-head button,
.wte-head button, #jat-header button,
#bhunaksha-compact-tool .bn-header button, .prt-panel-header button,
#stage14-panel .s14-close, #dynamic-style-editor-panel .dse-close,
#feature-info-popup .fp-header button {
    color: #1e3a8a !important;
    background: transparent !important;
}

#fp-toast {
    background: #f1f5f9 !important;
    color: #1d2430 !important;
    border: 1px solid #d7dce3 !important;
}

/* Tool panels appear immediately without entrance or motion effects. */
.tm-tool-panel, #tool-manager-panel.open, #lm3-panel.show,
#stage14-panel, #dynamic-style-editor-panel, #stage16-map-services-panel,
#stage6-search-panel, #msd-panel, #stage17-export-panel, #gis-import-panel,
#wms-shp-repair-panel, #wms-topology-panel, #jat-panel,
#bhunaksha-compact-tool .bn-panel, .prt-panel, #feature-info-popup {
    animation: none !important;
    transition: none !important;
}

.tm-tool-panel {
    z-index: 31000 !important;
    box-sizing: border-box !important;
    font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important;
    font-size: 12px !important;
    line-height: 1.35 !important;
}

.tm-tool-panel :is(p, label, b, strong, span, div, li, td, th, legend, output) {
    font-family: inherit !important;
    font-size: 12px !important;
    line-height: 1.3 !important;
}

.tm-tool-panel.tm-panel-header,
.tm-tool-panel .tm-panel-header :is(b, strong, span, div) {
    font-size: 13px !important;
}

.tm-tool-panel :is(input:not([type="checkbox"]):not([type="radio"]):not([type="range"]), select, textarea) {
    box-sizing: border-box !important;
    font: 12px/1.35 Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important;
    min-height: 34px !important;
    padding: 5px 8px !important;
    border-radius: 6px !important;
}

.tm-tool-panel textarea { min-height: 52px !important; }

.tm-tool-panel button:not(.tm-manager-minimize):not(.tm-manager-close):not(.tm-panel-close-control):not(.sd-action-btn):not(.mn):not(.lm3-ph-close) {
    font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important;
    font-size: 12px !important;
    min-height: 32px !important;
    padding: 6px 8px !important;
    line-height: 1.2 !important;
    border-radius: 7px !important;
}

.tm-tool-panel small { font-size: 10px !important; line-height: 1.35 !important; }

.tm-tool-panel :is(.s14-head, .dse-head, .s17-head, .gis-imp-head, .stage16-header, .lm3-ph, .tm-panel-header) {
    gap: 6px !important;
    padding: 8px 10px !important;
}

.tm-tool-panel :is(.s14-body, .dse-body, .s17-body, .gis-imp-body, .stage16-tab-content, .lm3-scroll) {
    padding: 8px !important;
}

#lm3-panel .lm3-ph-title {
    order: 1;
    min-width: 0;
    font-size: 13px !important;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

#lm3-panel .lm3-ph { min-height: 40px !important; padding: 6px 8px !important; gap: 5px !important; }
#lm3-panel .lm3-ph svg { width: 16px; height: 16px; }
#lm3-panel .lm3-ph-n { order: 2; font-size: 10px !important; }

#lm3-panel .lm3-savedot {
    position: static !important;
    order: 3;
    margin-left: 0;
    padding: 3px 6px;
    border: 1px solid #bbf7d0;
    border-radius: 999px;
    background: #f0fdf4;
    color: #15803d !important;
    font-size: 10px !important;
    line-height: 1.2 !important;
    white-space: nowrap;
}

#lm3-panel .lm3-ph-close { order: 4; flex: 0 0 28px; min-height: 28px !important; padding: 0 !important; }
#lm3-panel .lm3-tb { gap: 4px !important; padding: 5px 8px !important; }
#lm3-panel .lm3-tb-btn { min-height: 28px !important; padding: 4px 6px !important; font-size: 11px !important; }
#lm3-panel .lm3-scroll { padding: 0 !important; }
#lm3-panel .lm3-projections { padding: 5px 8px !important; }
#lm3-panel .lm3-proj-row { gap: 4px !important; margin-bottom: 4px !important; }
#lm3-panel .lm3-proj-row button { height: 28px !important; }
#lm3-panel .lm3-sh { padding: 5px 8px !important; font-size: 9px !important; }
#lm3-panel .lm3-sh-btn { width: 22px !important; height: 22px !important; }
#lm3-panel .lm3-br { min-height: 36px !important; gap: 8px !important; padding: 6px 10px !important; }
#lm3-panel .lm3-dot { width: 14px; height: 14px; }
#lm3-panel .lm3-br-name { font-size: 11.5px !important; }
#lm3-panel .lm3-vr { padding: 6px 6px 6px 8px !important; }
#lm3-panel .lm3-vr-top { gap: 5px !important; }
#lm3-panel .lm3-eye { width: 24px !important; min-width: 24px !important; height: 28px !important; min-height: 28px !important; padding: 0 !important; font-size: 11px !important; }
#lm3-panel .lm3-vr-name { font-size: 11.5px !important; }
#lm3-panel .lm3-vr-meta { font-size: 8.5px !important; }
#lm3-panel .lm3-btns { gap: 0 !important; }
#lm3-panel .lm3-b { width: 20px !important; min-width: 20px !important; height: 28px !important; min-height: 28px !important; padding: 0 !important; font-size: 10px !important; }
#lm3-panel .lm3-b.crs { width: 24px !important; min-width: 24px !important; padding: 0 !important; font-size: 8px !important; }
#lm3-panel .lm3-op { gap: 6px !important; padding: 4px 2px 0 30px !important; }
#lm3-panel .lm3-empty { padding: 12px 8px !important; }

.tm-panel-actions {
    display: inline-flex !important;
    align-items: center !important;
    gap: 4px !important;
    flex: 0 0 auto !important;
    margin-left: auto !important;
}

#lm3-panel .tm-panel-actions {
    order: 4 !important;
    margin-left: 0 !important;
}

.tm-manager-minimize {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    flex: 0 0 28px !important;
    width: 28px !important;
    height: 28px !important;
    min-width: 28px !important;
    min-height: 28px !important;
    margin-left: 0 !important;
    padding: 0 !important;
    border: 1px solid #cbd5e1 !important;
    border-radius: 6px !important;
    background: #fff !important;
    color: #1e3a8a !important;
    font: 700 17px/1 system-ui, sans-serif !important;
    cursor: pointer !important;
}

.tm-manager-minimize:hover,
.tm-manager-minimize:focus-visible {
    background: #dbeafe !important;
    outline: 2px solid #93c5fd;
    outline-offset: 1px;
}

.tm-manager-close {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    flex: 0 0 30px !important;
    width: 30px !important;
    height: 30px !important;
    min-width: 30px !important;
    min-height: 30px !important;
    margin-left: 0 !important;
    padding: 0 !important;
    border: 1px solid #cbd5e1 !important;
    border-radius: 7px !important;
    background: #fff !important;
    color: #334155 !important;
    font: 600 18px/1 system-ui, sans-serif !important;
    cursor: pointer !important;
}

.tm-panel-close-control {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    flex: 0 0 30px !important;
    width: 30px !important;
    height: 30px !important;
    min-width: 30px !important;
    min-height: 30px !important;
    margin-left: 0 !important;
    padding: 0 !important;
    border: 1px solid #cbd5e1 !important;
    border-radius: 7px !important;
    background: #fff !important;
    color: #334155 !important;
    font: 600 18px/1 system-ui, sans-serif !important;
    cursor: pointer !important;
}

.tm-manager-close:hover,
.tm-manager-close:focus-visible,
.tm-panel-close-control:hover,
.tm-panel-close-control:focus-visible {
    background: #fee2e2 !important;
    color: #b91c1c !important;
    outline: 2px solid #fecaca;
    outline-offset: 1px;
}

.tm-tool-panel.tm-panel-minimized {
    height: auto !important;
    min-height: 0 !important;
    max-height: none !important;
    overflow: visible !important;
}

.tm-tool-panel.tm-panel-minimized > :not(.tm-panel-header) {
    display: none !important;
}

#msd-topbar {
    background: #eff6ff !important;
    color: #1e3a8a !important;
    border: 1px solid #dbeafe !important;
    box-shadow: 0 4px 16px rgba(16,24,40,.12) !important;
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
    right: 12px;
    z-index: 40001;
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
    right: 12px;
    z-index: 40002;
    width: 320px !important;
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

#tool-manager-panel.tm-panel-minimized > :not(.tm-panel-header) {
    display: none !important;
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

.tm-header-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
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

.tm-theme-control {
    position: relative;
    z-index: 4;
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 8px 10px;
    border-top: 1px solid var(--ui-border-soft, #e9edf2);
    background: var(--ui-bg, white);
    flex-shrink: 0;
}

.tm-theme-control label {
    color: var(--ui-text-muted, #64748b);
    font: 700 10px system-ui, sans-serif;
}

.tm-theme-trigger {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 32px;
    padding: 5px 8px;
    border: 1px solid var(--ui-border, #d7dce3);
    border-radius: 6px;
    background: var(--ui-bg, white);
    color: var(--ui-text, #1d2430);
    font: 600 11px system-ui, sans-serif;
    text-align: left;
    cursor: pointer;
}

.tm-theme-trigger:focus-visible,
.tm-theme-option:focus-visible {
    outline: 2px solid var(--ui-accent, #1f6feb);
    outline-offset: 1px;
}

.tm-theme-chevron {
    flex: 0 0 auto;
    margin-left: 8px;
    transition: transform .15s ease;
}

.tm-theme-control.is-open .tm-theme-chevron {
    transform: rotate(180deg);
}

.tm-theme-options {
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: calc(100% + 4px);
    z-index: 5;
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 220px;
    overflow-y: auto;
    padding: 4px;
    border: 1px solid var(--ui-border, #d7dce3);
    border-radius: 8px;
    background: var(--ui-bg, white);
    box-shadow: 0 4px 16px rgba(16, 24, 40, .2);
}

.tm-theme-options[hidden] {
    display: none !important;
}

.tm-theme-option {
    flex: 0 0 auto;
    min-height: 32px;
    padding: 6px 8px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--ui-text, #1d2430);
    font: 600 11px/1.3 system-ui, sans-serif;
    text-align: left;
    cursor: pointer;
}

.tm-theme-option:hover,
.tm-theme-option[aria-selected="true"] {
    background: var(--ui-bg-subtle, #f3f7fc);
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
    z-index: 40003;
    padding: 0 8px;
    text-align: center;
}

body.drag-edit-mode #drag-mode-banner {
    display: flex;
}

@media (max-width: 600px) {
    .tm-tool-panel:not(.tm-panel-minimized) {
        overflow: auto !important;
        overscroll-behavior: contain;
        -webkit-overflow-scrolling: touch;
    }

    .tm-panel-header { position: sticky; top: 0; z-index: 2; }

    .map-tool-launcher,
    .map-tool-launcher.ol-zoom button {
        width: 40px !important;
        height: 40px !important;
        min-width: 40px !important;
        min-height: 40px !important;
    }

    .map-tool-launcher.ol-zoom {
        width: 40px !important;
        height: auto !important;
    }

    .map-tool-launcher.ol-zoom button { font-size: 17px !important; }

    #toolbar-toggle {
        width: 40px;
        height: 40px;
        font-size: 18px;
        bottom: 12px;
        right: 12px;
    }

    #tool-manager-panel {
        bottom: 56px;
        left: auto;
        right: 12px;
        width: min(280px, calc(100vw - 24px)) !important;
        max-width: calc(100vw - 24px) !important;
    }

    #drag-mode-banner {
        font-size: 10.5px;
        height: 32px;
    }
}

@media (max-height: 720px) {
    .map-tool-launcher,
    .map-tool-launcher.ol-zoom button {
        width: 40px !important;
        height: 40px !important;
        min-width: 40px !important;
        min-height: 40px !important;
    }
    .map-tool-launcher.ol-zoom { width: 40px !important; }
}

@media (max-height: 680px) {
    #toolbar-toggle {
        right: 12px;
        bottom: 12px;
    }
    #tool-manager-panel {
        right: 12px;
        bottom: 56px;
        max-height: calc(100vh - 72px);
    }
}

@media (max-height: 520px) {
    .map-tool-launcher,
    .map-tool-launcher.ol-zoom button {
        width: 32px !important;
        height: 32px !important;
        min-width: 32px !important;
        min-height: 32px !important;
        font-size: 15px !important;
    }
    .map-tool-launcher.ol-zoom { width: 32px !important; }
    .map-tool-launcher.ol-zoom button { font-size: 15px !important; }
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

        try {
            if (localStorage.getItem(LAYOUT_KEY) !== 'ordered-tool-stacks-v3') {
                [
                    'zoom', 'geolocate', 'measure', 'search', 'import', 'style-btn',
                    'msd', 'stage17', 'join-attributes', 'topology-error-tool',
                    'shapefile-repair', 'north', 'layers', 'stage16', 'bhunaksha',
                    'plot-report', 'auto-tool-wms-team-tracker-button'
                ].forEach(id => { delete positions[id]; });
                localStorage.setItem(LAYOUT_KEY, 'ordered-tool-stacks-v3');
            }
        } catch (error) {}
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
                markControlAppearance(element, cfg);
                elements.set(cfg.id, { el: element, cfg });
            }
        });

        discoverUnregisteredButtons();
        syncManagedPanels();
    }

    function markControlAppearance(element, cfg) {
        if (!element || !cfg) return;
        element.classList.add('map-tool-positioned');
        if (cfg.id === 'coords' || cfg.id === 'north') {
            element.classList.remove('map-tool-launcher');
            return;
        }
        element.classList.add('map-tool-launcher');
    }

    function discoverUnregisteredButtons() {
        let registryChanged = false;
        const managedElements = new Set(
            Array.from(elements.values()).map(entry => entry.el)
        );
        const candidates = document.querySelectorAll(
            'button[id][title], button[id][aria-label], [role="button"][id][title], [role="button"][id][aria-label]'
        );

        candidates.forEach(element => {
            if (managedElements.has(element) ||
                element.id === 'toolbar-toggle' ||
                element.closest('#tool-manager-panel, #drag-mode-banner')) return;

            const style = window.getComputedStyle(element);
            const rect = element.getBoundingClientRect();
            if (style.position !== 'fixed' || style.display === 'none' ||
                style.visibility === 'hidden' || rect.width < 1 || rect.height < 1) return;

            const id = 'auto-tool-' + element.id.replace(/[^a-z0-9_-]/gi, '-');
            if (!id || CONTROLS.some(cfg => cfg.id === id)) return;

            const name = element.getAttribute('aria-label') ||
                element.getAttribute('title') || element.id;
            const rectRight = Math.max(0, window.innerWidth - rect.right);
            const rectBottom = Math.max(0, window.innerHeight - rect.bottom);
            const defaults = {};
            if (rect.left <= rectRight) defaults.left = Math.round(rect.left);
            else defaults.right = Math.round(rectRight);
            if (rect.top <= rectBottom) defaults.top = Math.round(rect.top);
            else defaults.bottom = Math.round(rectBottom);

            const cfg = {
                id: id,
                name: name,
                icon: (element.textContent || '').trim().slice(0, 4) || '•',
                selector: '#' + (window.CSS && CSS.escape
                    ? CSS.escape(element.id)
                    : element.id.replace(/([^a-zA-Z0-9_-])/g, '\\$1')),
                defaults: defaults,
                visible: true,
                autoDetected: true
            };
            CONTROLS.push(cfg);
            registryChanged = true;
            markControlAppearance(element, cfg);
            managedElements.add(element);
            elements.set(id, { el: element, cfg });
        });

        if (registryChanged) publishToolRegistry();
        else window.MapToolRegistry = CONTROLS;
    }

    const PANEL_STYLE_PROPERTIES = [
        'position', 'top', 'right', 'bottom', 'left', 'width',
        'max-width', 'max-height', 'height', 'z-index', 'margin'
    ];

    function getManagedPanels() {
        const found = [];
        Object.keys(TOOL_PANELS).forEach(id => {
            const control = elements.get(id);
            if (!control) return;
            const meta = TOOL_PANELS[id];
            let panelElement;
            try { panelElement = document.querySelector(meta.selector); } catch (error) {}
            if (panelElement) found.push({ id, control: control.el, panel: panelElement, meta });
        });
        return found;
    }

    function closeManagedPanel(entry) {
        if (!entry || !panelIsOpen(entry)) return;
        document.dispatchEvent(new CustomEvent('maptool:deactivate', {
            detail: { id: entry.id }
        }));
        if (!panelIsOpen(entry)) {
            entry.panel.classList.remove('tm-panel-minimized');
            schedulePanelLayout();
            return;
        }
        const header = entry.panel.querySelector(entry.meta.header) || entry.panel.firstElementChild;
        const close = header && header.querySelector(
            '[aria-label*="close" i], [title*="close" i], [data-close], [data-action="close"], .s14-close, .dse-close, .bn-close, .prt-panel-close, .wsr-close, .wte-close, .lm3-ph-close, .x, #mcl, .stage16-close, .gis-imp-x, .s17-close, .tm-manager-close, #jat-close'
        );
        if (close) close.click();
        else entry.control.click();

        if (entry.meta.openClass) entry.panel.classList.remove(entry.meta.openClass);
        if (entry.meta.closedClass) entry.panel.classList.add(entry.meta.closedClass);
        if (entry.meta.openSelector) {
            const stateElement = document.querySelector(entry.meta.openSelector);
            if (stateElement) stateElement.style.display = 'none';
        }
        entry.panel.classList.remove('tm-panel-minimized');
    }

    function closeOtherManagedPanels(activeEntry) {
        getManagedPanels().forEach(entry => {
            if (entry.panel !== activeEntry.panel && panelIsOpen(entry)) closeManagedPanel(entry);
        });
        schedulePanelLayout();
    }

    function ensureManagerCloseButton(entry, header) {
        const closeButton = header.querySelector(
            '[aria-label*="close" i], [title*="close" i], [data-close], [data-action="close"], .s14-close, .dse-close, .bn-close, .prt-panel-close, .wsr-close, .wte-close, .lm3-ph-close, .x, #mcl, .stage16-close, .gis-imp-x, .s17-close, .tm-manager-close'
        );
        if (closeButton) {
            if (!closeButton.classList.contains('tm-manager-close')) {
                closeButton.classList.add('tm-panel-close-control');
                closeButton.textContent = '×';
                closeButton.title = 'Close panel';
                closeButton.setAttribute('aria-label', 'Close panel');
            }
            groupPanelActions(header);
            return;
        }

        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'tm-manager-close';
        close.textContent = '×';
        close.title = 'Close panel';
        close.setAttribute('aria-label', 'Close panel');
        close.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            entry.control.click();
            setTimeout(() => {
                if (panelIsOpen(entry)) {
                    if (entry.meta.openClass) entry.panel.classList.remove(entry.meta.openClass);
                    if (entry.meta.closedClass) entry.panel.classList.add(entry.meta.closedClass);
                    if (entry.meta.openSelector) {
                        const stateElement = document.querySelector(entry.meta.openSelector);
                        if (stateElement) stateElement.style.display = 'none';
                    } else if (!entry.meta.openClass && !entry.meta.closedClass) {
                        entry.panel.style.display = 'none';
                    }
                }
                schedulePanelLayout();
            }, 0);
        });
        header.appendChild(close);
        groupPanelActions(header);
    }

    function groupPanelActions(header) {
        const minimize = header.querySelector('.tm-manager-minimize');
        const close = header.querySelector('.tm-manager-close, .tm-panel-close-control');
        if (!minimize || !close) return;

        let actions = Array.from(header.children).find(child =>
            child.classList.contains('tm-panel-actions')
        );
        if (!actions) {
            actions = document.createElement('div');
            actions.className = 'tm-panel-actions';
            header.appendChild(actions);
        }
        actions.append(minimize, close);
    }

    function syncManagedPanels() {
        getManagedPanels().forEach(entry => {
            const panelElement = entry.panel;
            panelElement.classList.add('tm-tool-panel');
            // A minimized panel is still logically open. Clicking its tool button
            // should restore it, rather than letting the tool's toggle handler
            // close it (which made the panel appear to stop responding).
            if (!minimizedPanelControls.has(entry.control)) {
                minimizedPanelControls.add(entry.control);
                entry.control.addEventListener('click', event => {
                    if (!entry.panel.classList.contains('tm-panel-minimized')) return;
                    entry.panel.classList.remove('tm-panel-minimized');
                    if (panelIsOpen(entry)) {
                        event.preventDefault();
                        event.stopImmediatePropagation();
                        schedulePanelLayout();
                    }
                }, true);
            }
            const header = panelElement.querySelector(entry.meta.header) || panelElement.firstElementChild;
            if (!header) return;
            header.classList.add('tm-panel-header');

            const hasNativeMinimize = header.querySelector(
                '.s17-min, .mn, [data-minimize], [aria-label*="minimize" i], [title*="minimize" i]'
            );
            if (hasNativeMinimize) {
                hasNativeMinimize.classList.add('tm-manager-minimize');
                ensureManagerCloseButton(entry, header);
                return;
            }
            if (header.querySelector('.tm-manager-minimize')) {
                ensureManagerCloseButton(entry, header);
                return;
            }

            const minimize = document.createElement('button');
            minimize.type = 'button';
            minimize.className = 'tm-manager-minimize';
            minimize.textContent = '−';
            minimize.title = 'Minimize panel';
            minimize.setAttribute('aria-label', 'Minimize panel');
            minimize.setAttribute('aria-expanded', 'true');
            minimize.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                const minimized = !panelElement.classList.contains('tm-panel-minimized');
                panelElement.classList.toggle('tm-panel-minimized', minimized);
                minimize.textContent = minimized ? '□' : '−';
                minimize.title = minimized ? 'Restore panel' : 'Minimize panel';
                minimize.setAttribute('aria-label', minimized ? 'Restore panel' : 'Minimize panel');
                minimize.setAttribute('aria-expanded', String(!minimized));
                schedulePanelLayout();
            });

            const closeButton = header.querySelector(
                '[aria-label*="close" i], [title*="close" i], [data-close], [data-action="close"], .s14-close, .dse-close, .bn-close, .prt-panel-close, .wsr-close, .wte-close, .lm3-ph-close, .x, #mcl, .stage16-close, .gis-imp-x, .s17-close'
            );
            if (closeButton && closeButton.parentNode) closeButton.parentNode.insertBefore(minimize, closeButton);
            else header.appendChild(minimize);
            ensureManagerCloseButton(entry, header);
        });
        bindPanelObservers();
    }

    function bindPanelObservers() {
        if (!panelObserver) {
            panelObserver = new MutationObserver(schedulePanelLayout);
        }
        getManagedPanels().forEach(entry => {
            if (panelObserved.has(entry.panel)) return;
            panelObserved.add(entry.panel);
            panelObserver.observe(entry.panel, {
                attributes: true,
                attributeFilter: ['class', 'style', 'aria-hidden']
            });
        });
    }

    function schedulePanelLayout() {
        if (panelLayoutTimer) clearTimeout(panelLayoutTimer);
        panelLayoutTimer = setTimeout(() => {
            panelLayoutTimer = null;
            layoutManagedPanels();
        }, 24);
    }

    function panelIsOpen(entry) {
        const panelElement = entry.panel;
        const meta = entry.meta;
        if (panelElement.dataset.tmPreparingPlacement === 'true') return true;
        if (meta.openClass) return panelElement.classList.contains(meta.openClass);
        if (meta.closedClass && panelElement.classList.contains(meta.closedClass)) return false;
        if (meta.openSelector) {
            const stateElement = document.querySelector(meta.openSelector);
            if (!stateElement) return false;
            const stateStyle = window.getComputedStyle(stateElement);
            return stateStyle.display !== 'none' && stateStyle.visibility !== 'hidden';
        }
        const style = window.getComputedStyle(panelElement);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const rect = panelElement.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.right > 0 &&
            rect.bottom > 0 && rect.left < window.innerWidth && rect.top < window.innerHeight;
    }

    function capturePanelStyles(panelElement) {
        if (panelOriginalStyles.has(panelElement)) return;
        const original = {};
        PANEL_STYLE_PROPERTIES.forEach(property => {
            original[property] = {
                value: panelElement.style.getPropertyValue(property),
                priority: panelElement.style.getPropertyPriority(property)
            };
        });
        panelOriginalStyles.set(panelElement, original);
    }

    function setPanelStyle(panelElement, property, value) {
        const normalized = String(value);
        if (panelElement.style.getPropertyValue(property) === normalized &&
            panelElement.style.getPropertyPriority(property) === 'important') return;
        panelElement.style.setProperty(property, normalized, 'important');
    }

    function restorePanelStyles(panelElement) {
        const original = panelOriginalStyles.get(panelElement);
        if (!original) return;
        PANEL_STYLE_PROPERTIES.forEach(property => {
            const saved = original[property];
            if (saved.value) panelElement.style.setProperty(property, saved.value, saved.priority);
            else panelElement.style.removeProperty(property);
        });
        panelOriginalStyles.delete(panelElement);
    }

    // Position a closed panel while it is still hidden, before its tool click handler
    // opens it. This prevents the first frame appearing at the panel's old location.
    function preparePanelPlacement(entry) {
        const panelElement = entry.panel;
        const temporaryProperties = ['display', 'visibility', 'pointer-events'];
        const saved = {};
        temporaryProperties.forEach(property => {
            saved[property] = {
                value: panelElement.style.getPropertyValue(property),
                priority: panelElement.style.getPropertyPriority(property)
            };
        });
        panelElement.dataset.tmPreparingPlacement = 'true';
        panelElement.style.setProperty('display', 'block', 'important');
        panelElement.style.setProperty('visibility', 'hidden', 'important');
        panelElement.style.setProperty('pointer-events', 'none', 'important');
        layoutManagedPanels();
        temporaryProperties.forEach(property => {
            const previous = saved[property];
            if (previous.value) panelElement.style.setProperty(property, previous.value, previous.priority);
            else panelElement.style.removeProperty(property);
        });
        delete panelElement.dataset.tmPreparingPlacement;
    }

    function layoutManagedPanels() {
        getManagedPanels().forEach(entry => {
            const panelElement = entry.panel;
            if (!panelIsOpen(entry)) {
                restorePanelStyles(panelElement);
                panelElement.classList.remove('tm-panel-minimized');
                const minimize = panelElement.querySelector('.tm-manager-minimize');
                if (minimize) {
                    minimize.textContent = '−';
                    minimize.title = 'Minimize panel';
                    minimize.setAttribute('aria-label', 'Minimize panel');
                    minimize.setAttribute('aria-expanded', 'true');
                }
                return;
            }

            capturePanelStyles(panelElement);
            const trigger = entry.control.getBoundingClientRect();
            const compact = window.innerWidth <= 600;
            const padding = compact ? 8 : 12;
            const gap = 8;
            const availableRight = Math.max(0, window.innerWidth - trigger.right - gap - padding);
            const availableLeft = Math.max(0, trigger.left - gap - padding);
            const placeRight = availableRight >= availableLeft;
            const maxPanelWidth = entry.id === 'layers'
                ? (compact ? 260 : 300)
                : (compact ? 280 : 320);
            const width = Math.min(maxPanelWidth, placeRight ? availableRight : availableLeft);
            const preferredLeft = placeRight ? trigger.right + gap : trigger.left - width - gap;
            const left = Math.min(
                Math.max(padding, preferredLeft),
                Math.max(padding, window.innerWidth - width - padding)
            );
            setPanelStyle(panelElement, 'position', 'fixed');
            setPanelStyle(panelElement, 'left', Math.round(left) + 'px');
            setPanelStyle(panelElement, 'right', 'auto');
            setPanelStyle(panelElement, 'bottom', 'auto');
            setPanelStyle(panelElement, 'width', Math.round(width) + 'px');
            setPanelStyle(panelElement, 'max-width', 'calc(100vw - ' + (padding * 2) + 'px)');
            if (!panelElement.classList.contains('tm-panel-minimized')) {
                setPanelStyle(panelElement, 'max-height', 'calc(100vh - ' + (padding * 2) + 'px)');
            } else {
                const original = panelOriginalStyles.get(panelElement) || {};
                const saved = original['max-height'];
                if (saved && saved.value) panelElement.style.setProperty('max-height', saved.value, saved.priority);
                else panelElement.style.removeProperty('max-height');
            }
            setPanelStyle(panelElement, 'margin', '0');
            setPanelStyle(panelElement, 'z-index', '31000');
            const panelHeight = panelElement.getBoundingClientRect().height;
            const maxTop = Math.max(padding, window.innerHeight - panelHeight - padding);
            const top = Math.min(Math.max(padding, trigger.top), maxTop);
            setPanelStyle(panelElement, 'top', Math.round(top) + 'px');
        });
    }

    function getPos(cfg) {
        if (positions[cfg.id]) return positions[cfg.id];
        const responsive = Object.assign({}, cfg);
        applyDefaultPosition(responsive);
        return Object.assign({}, responsive.defaults || { top: 12, left: 12 });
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

        let entry = elements.get(id);
        // Some tools create their launch button after the manager's initial
        // scan. Discover it on demand so hide/show always affects that button.
        if (!entry) {
            discover();
            entry = elements.get(id);
        }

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

        if (event.type !== 'touchstart' || id !== 'tool-manager') {
            event.preventDefault();
        }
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
            const suppressClick = event => {
                if (!element.contains(event.target)) return;
                event.preventDefault();
                event.stopImmediatePropagation();
                document.removeEventListener('click', suppressClick, true);
            };
            document.addEventListener('click', suppressClick, true);
            setTimeout(() => document.removeEventListener('click', suppressClick, true), 500);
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

            if (id !== 'tool-manager' && !element.querySelector('.ctrl-badge')) {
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
        panel.classList.remove('tm-panel-minimized');
        const minimize = panel.querySelector('.tm-manager-minimize');
        if (minimize) {
            minimize.textContent = '−';
            minimize.title = 'Minimize panel';
            minimize.setAttribute('aria-label', 'Minimize panel');
            minimize.setAttribute('aria-expanded', 'true');
        }
        refreshPanel();
    }

    function closePanel() {
        closeThemeMenu(false);
        panelOpen = false;
        panel.classList.remove('open');
    }

    function togglePanel() {
        if (panelOpen && panel.classList.contains('tm-panel-minimized')) {
            panel.classList.remove('tm-panel-minimized');
            const minimize = panel.querySelector('.tm-manager-minimize');
            if (minimize) {
                minimize.textContent = '−';
                minimize.title = 'Minimize panel';
                minimize.setAttribute('aria-label', 'Minimize panel');
                minimize.setAttribute('aria-expanded', 'true');
            }
        } else if (panelOpen) closePanel();
        else openPanel();
    }

    function refreshPanel() {
        if (!panel) return;

        const body = panel.querySelector('.tm-body');
        if (!body) return;

        body.innerHTML = '';

        CONTROLS.forEach(cfg => {
            if (cfg.id === 'tool-manager') return;
            const exists = elements.has(cfg.id);
            if (!exists) return;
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
            name.textContent = cfg.name;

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
            <div class="tm-theme-control">
                <span class="tm-theme-label" id="tm-panel-theme-label">Panel theme</span>
                <button id="tm-panel-theme" class="tm-theme-trigger" type="button"
                    aria-haspopup="listbox" aria-expanded="false"
                    aria-controls="tm-panel-theme-options">
                    <span class="tm-theme-value">Original theme</span>
                    <span class="tm-theme-chevron" aria-hidden="true">⌄</span>
                </button>
                <div id="tm-panel-theme-options" class="tm-theme-options"
                    role="listbox" aria-labelledby="tm-panel-theme-label" hidden>
                    <div class="tm-theme-option" role="option" tabindex="-1"
                        data-theme="original" aria-selected="true">Original theme</div>
                    <div class="tm-theme-option" role="option" tabindex="-1"
                        data-theme="sunlight" aria-selected="false">Sunlight</div>
                    <div class="tm-theme-option" role="option" tabindex="-1"
                        data-theme="high-contrast" aria-selected="false">High contrast</div>
                    <div class="tm-theme-option" role="option" tabindex="-1"
                        data-theme="dark" aria-selected="false">Dark</div>
                    <div class="tm-theme-option" role="option" tabindex="-1"
                        data-theme="ocean" aria-selected="false">Ocean</div>
                    <div class="tm-theme-option" role="option" tabindex="-1"
                        data-theme="forest" aria-selected="false">Forest</div>
                </div>
            </div>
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

        themeTrigger = panel.querySelector('#tm-panel-theme');
        themeMenu = panel.querySelector('#tm-panel-theme-options');
        themeControl = panel.querySelector('.tm-theme-control');
        themeOptionItems = Array.from(themeMenu.querySelectorAll('.tm-theme-option'));
        themeTrigger.addEventListener('click', () => {
            if (themeMenu.hidden) openThemeMenu(false);
            else closeThemeMenu(false);
        });
        themeTrigger.addEventListener('keydown', event => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                openThemeMenu(true);
            } else if (event.key === 'Escape') {
                closeThemeMenu(false);
            }
        });
        themeOptionItems.forEach((item, index) => {
            item.addEventListener('click', () => {
                applyPanelTheme(item.dataset.theme);
                closeThemeMenu(true);
            });
            item.addEventListener('keydown', event => {
                if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    focusThemeOption(index + 1);
                } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    focusThemeOption(index - 1);
                } else if (event.key === 'Home') {
                    event.preventDefault();
                    focusThemeOption(0);
                } else if (event.key === 'End') {
                    event.preventDefault();
                    focusThemeOption(themeOptionItems.length - 1);
                } else if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    item.click();
                } else if (event.key === 'Escape') {
                    event.preventDefault();
                    closeThemeMenu(true);
                }
            });
        });
        document.addEventListener('click', event => {
            if (themeControl && !themeControl.contains(event.target)) {
                closeThemeMenu(false);
            }
        });
        themeControl.addEventListener('focusout', event => {
            if (!event.relatedTarget || !themeControl.contains(event.relatedTarget)) {
                closeThemeMenu(false);
            }
        });
        let savedTheme = 'original';
        try {
            savedTheme = localStorage.getItem(THEME_KEY) || 'original';
        } catch (error) {}
        applyPanelTheme(savedTheme, false);

        const managerHeader = panel.querySelector('.tm-header');
        const managerClose = panel.querySelector('#tm-close-btn');
        managerHeader.classList.add('tm-panel-header');
        managerClose.classList.add('tm-panel-close-control');
        managerClose.textContent = '×';
        managerClose.title = 'Close panel';
        const managerMinimize = document.createElement('button');
        managerMinimize.type = 'button';
        managerMinimize.className = 'tm-manager-minimize';
        managerMinimize.textContent = '−';
        managerMinimize.title = 'Minimize panel';
        managerMinimize.setAttribute('aria-label', 'Minimize panel');
        managerMinimize.setAttribute('aria-expanded', 'true');
        managerMinimize.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            closeThemeMenu(false);
            const minimized = panel.classList.toggle('tm-panel-minimized');
            managerMinimize.textContent = minimized ? '□' : '−';
            managerMinimize.title = minimized ? 'Restore panel' : 'Minimize panel';
            managerMinimize.setAttribute('aria-label', minimized ? 'Restore panel' : 'Minimize panel');
            managerMinimize.setAttribute('aria-expanded', String(!minimized));
        });
        const managerHeaderActions = document.createElement('div');
        managerHeaderActions.className = 'tm-header-actions';
        managerHeaderActions.append(managerMinimize, managerClose);
        managerHeader.appendChild(managerHeaderActions);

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
            schedulePanelLayout();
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
        layoutManagedPanels();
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
        applyAllPositions();
        schedulePanelLayout();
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

    document.addEventListener('click', event => {
        const target = event.target;
        if (!target || !target.closest) return;
        const clickedPanelControl = getManagedPanels().find(entry =>
            entry.control === target || entry.control.contains(target)
        );
        if (clickedPanelControl && !panelIsOpen(clickedPanelControl)) {
            // Close the previous tool before the clicked launcher handles its
            // own click. A delayed close races the new panel's open handler.
            closeOtherManagedPanels(clickedPanelControl);
        }
        const isManagedControl = !!clickedPanelControl || Array.from(elements.values()).some(entry =>
            entry.el === target || entry.el.contains(target) || target.contains(entry.el)
        );
        const isInsideManagedPanel = getManagedPanels().some(entry => {
            if (entry.panel.contains(target)) return true;
            if (!entry.meta.openSelector) return false;
            const stateElement = document.querySelector(entry.meta.openSelector);
            return stateElement && stateElement.contains(target);
        });
        if (clickedPanelControl && !panelIsOpen(clickedPanelControl)) {
            preparePanelPlacement(clickedPanelControl);
        }
        if (isManagedControl || isInsideManagedPanel) {
            Promise.resolve().then(layoutManagedPanels);
            requestAnimationFrame(() => schedulePanelLayout());
            setTimeout(schedulePanelLayout, 100);
        }
    }, true);

    document.addEventListener('maptool:moved', schedulePanelLayout);
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') setTimeout(schedulePanelLayout, 50);
    }, true);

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
            applyDefaultPosition(CONTROLS[index >= 0 ? index : CONTROLS.length - 1]);

            publishToolRegistry();
            scheduleRefresh();

            if (panelOpen) refreshPanel();
        },

        openPanel,
        closePanel,

        layoutPanels() {
            layoutManagedPanels();
        },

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
