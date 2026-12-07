/* ============================================================
   Geolocation control
   - Reuses existing browser permission without prompting on page load
   - Requests access after a deliberate click when permission is still undecided
   - Keeps tracking across visibility changes after permission is granted
   ============================================================ */
(function () {
  'use strict';

  if (window.__WMS_GEOLOCATION_CONTROL__) return;
  window.__WMS_GEOLOCATION_CONTROL__ = true;

  const PERMISSION_KEY = 'map-location-permission-v1';
  const mapObject = map;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'geolocate-button';
  button.title = 'My Location';
  button.setAttribute('aria-label', 'Show my location');
  button.setAttribute('aria-pressed', 'false');

  const control = document.createElement('div');
  control.className = 'ol-unselectable ol-control geolocate';
  control.appendChild(button);
  mapObject.getTargetElement().appendChild(control);

  const accuracyFeature = new ol.Feature();
  const positionFeature = new ol.Feature();
  const directionFeature = new ol.Feature();
  const source = new ol.source.Vector({
    features: [accuracyFeature, directionFeature, positionFeature]
  });
  const locationLayer = new ol.layer.Vector({ source: source });
  locationLayer.setZIndex(1000000);
  const markerElement = document.createElement('div');
  markerElement.className = 'geolocate-marker';
  markerElement.setAttribute('aria-hidden', 'true');
  const markerOverlay = new ol.Overlay({
    element: markerElement,
    positioning: 'center-center',
    stopEvent: false
  });
  mapObject.addOverlay(markerOverlay);

  const location = new ol.Geolocation({
    projection: mapObject.getView().getProjection(),
    trackingOptions: {
      enableHighAccuracy: true,
      maximumAge: 15000,
      timeout: 20000
    }
  });

  let permissionStatus = null;
  let watcherStarted = false;
  let locationLayerVisible = false;
  let centerOnNextFix = false;
  let permissionBlocked = false;
  let heading = 0;
  const fieldOfView = Math.PI / 3;

  function readPermissionState() {
    try { return localStorage.getItem(PERMISSION_KEY); }
    catch (error) { return null; }
  }

  function savePermissionState(state) {
    try { localStorage.setItem(PERMISSION_KEY, state); }
    catch (error) { /* The browser remains the source of permission truth. */ }
  }

  function setButtonState(visible) {
    locationLayerVisible = visible;
    button.setAttribute('aria-pressed', String(visible));
    button.setAttribute('aria-label', visible ? 'Hide my location' : 'Show my location');
    button.title = visible ? 'Hide My Location' : 'My Location';
  }

  function setLayerVisible(visible) {
    const layers = mapObject.getLayers().getArray();
    const alreadyOnMap = layers.indexOf(locationLayer) !== -1;

    if (visible && !alreadyOnMap) mapObject.addLayer(locationLayer);
    if (!visible && alreadyOnMap) mapObject.removeLayer(locationLayer);
    markerOverlay.setPosition(visible ? location.getPosition() : undefined);
    setButtonState(visible);
  }

  // Keep the familiar blue double-ring location marker.
  function markerStyle() {
    return [
      new ol.style.Style({
        image: new ol.style.Circle({
          radius: 20,
          fill: new ol.style.Fill({ color: 'rgba(0,0,0,0)' }),
          stroke: new ol.style.Stroke({ color: '#3399CC', width: 2 })
        })
      }),
      new ol.style.Style({
        image: new ol.style.Circle({
          radius: 19,
          fill: new ol.style.Fill({ color: 'rgba(0,0,0,0)' }),
          stroke: new ol.style.Stroke({ color: '#fff', width: 1 })
        })
      }),
      new ol.style.Style({
        image: new ol.style.Circle({
          radius: 21,
          fill: new ol.style.Fill({ color: 'rgba(0,0,0,0)' }),
          stroke: new ol.style.Stroke({ color: '#fff', width: 1 })
        })
      }),
      new ol.style.Style({
        image: new ol.style.Circle({
          radius: 4,
          fill: new ol.style.Fill({ color: 'rgba(0,0,0,0)' }),
          stroke: new ol.style.Stroke({ color: '#fff', width: 1 })
        })
      }),
      new ol.style.Style({
        image: new ol.style.Circle({
          radius: 2,
          fill: new ol.style.Fill({ color: '#3399CC' })
        })
      })
    ];
  }

  function updateDirectionFeature() {
    const position = location.getPosition();
    const resolution = mapObject.getView().getResolution();
    if (!position || !resolution) {
      directionFeature.setGeometry(null);
      return;
    }

    // Keep the direction wedge a consistent size on screen as the map zooms.
    const radius = 18 * resolution;
    const centerHeading = heading + Math.PI / 2;
    const startAngle = centerHeading - fieldOfView / 2;
    const endAngle = centerHeading + fieldOfView / 2;
    const coordinates = [position];

    for (let index = 0; index <= 40; index += 1) {
      const angle = startAngle + ((endAngle - startAngle) * index) / 40;
      coordinates.push([
        position[0] + radius * Math.cos(angle),
        position[1] + radius * Math.sin(angle)
      ]);
    }
    coordinates.push(position);

    directionFeature.setGeometry(new ol.geom.Polygon([coordinates]));
    directionFeature.setStyle(new ol.style.Style({
      fill: new ol.style.Fill({ color: 'rgba(255,153,0,0.3)' }),
      stroke: new ol.style.Stroke({ color: 'rgba(255,153,0,0.99)', width: 0 })
    }));
  }

  function startWatcher() {
    if (watcherStarted || !navigator.geolocation) return;
    watcherStarted = true;
    savePermissionState(
      permissionStatus && permissionStatus.state === 'granted' ? 'granted' : 'requested'
    );
    location.setTracking(true);
  }

  function stopWatcher() {
    if (!watcherStarted) return;
    watcherStarted = false;
    location.setTracking(false);
  }

  function handlePermissionChange() {
    if (!permissionStatus) return;
    if (permissionStatus.state === 'granted') {
      permissionBlocked = false;
      savePermissionState('granted');
      startWatcher();
    } else if (permissionStatus.state === 'denied') {
      permissionBlocked = true;
      savePermissionState('denied');
      stopWatcher();
    }
    // A transition back to "prompt" never starts a new request automatically.
  }

  async function initializePermission() {
    if (!navigator.geolocation) {
      permissionBlocked = true;
      button.title = 'This browser does not provide location services';
      return;
    }

    const savedState = readPermissionState();
    if (navigator.permissions && navigator.permissions.query) {
      try {
        permissionStatus = await navigator.permissions.query({ name: 'geolocation' });
        if (permissionStatus.addEventListener) {
          permissionStatus.addEventListener('change', handlePermissionChange);
        } else {
          permissionStatus.onchange = handlePermissionChange;
        }

        if (permissionStatus.state === 'granted') {
          permissionBlocked = false;
          savePermissionState('granted');
          startWatcher();
          return;
        }
        if (permissionStatus.state === 'denied') {
          permissionBlocked = true;
          savePermissionState('denied');
          button.title = 'Allow location for this site in browser settings';
          return;
        }

        if (savedState) {
          // A dismissed prompt remains in the "prompt" state. Keep location
          // retryable through a deliberate button press.
          permissionBlocked = false;
          button.title = savedState === 'granted'
            ? 'Tap to retry location access'
            : 'Tap to request location access';
          return;
        }

        // Do not request location while restoring a tab or opening a window.
        // The first permission request happens directly from the location button.
        permissionBlocked = false;
        button.title = 'Tap to enable location';
        return;
      } catch (error) {
        // Continue with the one-time local fallback for browsers without a
        // working Permissions API implementation.
      }
    }

    if (savedState === 'granted') {
      // The browser remembers an earlier grant, but has no Permissions API.
      startWatcher();
    } else if (savedState === 'denied') {
      permissionBlocked = true;
      button.title = 'Location access was already requested; check browser site settings';
    } else {
      permissionBlocked = false;
      button.title = 'Tap to enable location';
    }
  }

  location.on('change:accuracyGeometry', function () {
    const geometry = location.getAccuracyGeometry();
    accuracyFeature.setGeometry(geometry || null);
    if (!geometry) return;
    accuracyFeature.setStyle(new ol.style.Style({
      fill: new ol.style.Fill({ color: 'rgba(51,153,204,0.15)' }),
      stroke: new ol.style.Stroke({ color: '#3399CC', width: 2 })
    }));
  });

  location.on('change:position', function () {
    const position = location.getPosition();
    positionFeature.setGeometry(position ? new ol.geom.Point(position) : null);
    markerOverlay.setPosition(locationLayerVisible ? (position || undefined) : undefined);
    if (position) {
      positionFeature.setStyle(markerStyle());
      savePermissionState('granted');
      if (centerOnNextFix && locationLayerVisible) {
        mapObject.getView().setCenter(position);
        centerOnNextFix = false;
      }
    }
    updateDirectionFeature();
  });

  location.on('error', function (event) {
    const error = event && event.error;
    if (error && error.code === 1) {
      permissionBlocked = true;
      savePermissionState('denied');
      stopWatcher();
      button.title = 'Allow location for this site in browser settings';
    }
  });

  mapObject.getView().on('change:resolution', updateDirectionFeature);

  function handleOrientation(event) {
    if (event.webkitCompassHeading !== undefined) {
      heading = (event.webkitCompassHeading * Math.PI) / 180;
    } else if (event.alpha !== null && event.alpha !== undefined) {
      heading = (event.alpha * Math.PI) / 180;
    } else {
      return;
    }
    updateDirectionFeature();
  }

  if ('ondeviceorientationabsolute' in window) {
    window.addEventListener('deviceorientationabsolute', handleOrientation, true);
  } else {
    window.addEventListener('deviceorientation', handleOrientation, true);
  }

  button.addEventListener('click', function () {
    if (permissionBlocked) return;
    const show = !locationLayerVisible;
    setLayerVisible(show);
    if (show && !watcherStarted) startWatcher();
    centerOnNextFix = show && !location.getPosition();
    if (show && location.getPosition()) {
      mapObject.getView().setCenter(location.getPosition());
    }
    updateDirectionFeature();
  });

  initializePermission();
})();
