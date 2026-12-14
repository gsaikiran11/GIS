/* =====================================================================
   TEAM TRACKER — shared, consent-based team locations for Web Map Survey
   Requires the Supabase schema in ../supabase/team-tracker.sql.
   ===================================================================== */
(function () {
  "use strict";

  if (window.TeamTrackerTool && window.TeamTrackerTool.initialized) return;

  const APP = "wms-team-tracker";
  const MASTER_ADMIN_EMAIL = "gsaikiran11@gmail.com";
  const CONFIG = window.TEAM_TRACKER_CONFIG || {};
  const SDK_URL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js";
  const FRESH_MS = 5 * 60 * 1000;
  const SEND_INTERVAL_MS = 12000;
  const HELPERS = {
    normalizeInviteCode(value) {
      return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 32);
    },
    isFreshLocation(value, now) {
      const timestamp = Date.parse(value || "");
      return Number.isFinite(timestamp) && timestamp <= (now || Date.now()) && (now || Date.now()) - timestamp <= FRESH_MS;
    },
    formatAge(value, now) {
      const timestamp = Date.parse(value || "");
      if (!Number.isFinite(timestamp)) return "No recent location";
      const age = Math.max(0, (now || Date.now()) - timestamp);
      if (age < 60000) return "Just now";
      if (age < 3600000) return Math.floor(age / 60000) + " min ago";
      if (age < 86400000) return Math.floor(age / 3600000) + " hr ago";
      return Math.floor(age / 86400000) + " d ago";
    },
    escapeHTML(value) {
      return String(value == null ? "" : value).replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
      })[c]);
    }
  };
  window.TeamTrackerToolUtils = HELPERS;

  const state = {
    initialized: false,
    open: false,
    busy: false,
    screen: "welcome",
    selectedRole: "member",
    pendingLoginRole: null,
    supabase: null,
    authInitPromise: null,
    session: null,
    profile: null,
    privatePeople: [],
    team: null,
    people: [],
    teams: [],
    locations: [],
    guests: [],
    layer: null,
    source: null,
    watchId: null,
    lastSentAt: 0,
    inviteCode: "",
    realtime: null,
    refreshTimer: null,
    pollTimer: null,
    statusTimer: null,
    guestWatchId: null,
    guestLastSentAt: 0,
    guestTrackingPromise: null,
    guestWriteInFlight: false,
    guestGeneration: 0,
    status: "",
    statusKind: "info",
    expandedTeamId: "",
    selectedUserId: ""
  };

  if (typeof document === "undefined") return;

  const mapObject = findMap();
  const button = document.createElement("button");
  button.type = "button";
  button.id = APP + "-button";
  button.className = "wtt-launch";
  button.title = "Team Tracker";
  button.setAttribute("aria-label", "Open Team Tracker");
  button.textContent = "⌖";

  const panel = document.createElement("section");
  panel.id = APP + "-panel";
  panel.className = "wtt-panel";
  panel.setAttribute("aria-label", "Team Tracker");
  panel.setAttribute("aria-hidden", "true");

  const style = document.createElement("style");
  style.textContent = `
    #${APP}-button{position:fixed;right:14px;bottom:205px;z-index:99990;width:48px;height:48px;border:0;border-radius:50%;background:#153e75;color:#fff;font:700 25px/1 system-ui,sans-serif;box-shadow:0 3px 14px #0004;cursor:pointer;touch-action:manipulation}
    #${APP}-button:hover{background:#0f2f59} #${APP}-button:focus-visible,#${APP}-panel button:focus-visible,#${APP}-panel input:focus-visible{outline:3px solid #65a8ff;outline-offset:2px}
    #${APP}-panel{position:fixed;z-index:99991;right:12px;top:12px;bottom:12px;width:min(410px,calc(100vw - 24px));display:none;flex-direction:column;background:#fff;color:#172033;border:1px solid #d5dce7;border-radius:16px;box-shadow:0 8px 32px #0003;font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;overflow:hidden}
    #${APP}-panel[data-open="true"]{display:flex} #${APP}-panel *{box-sizing:border-box}
    .wtt-head{display:flex;align-items:center;gap:10px;padding:15px 16px;border-bottom:1px solid #e5eaf0;background:#f8fafc}.wtt-brand{flex:1}.wtt-title{font-weight:750;font-size:16px}.wtt-subtitle{font-size:12px;color:#64748b}.wtt-close{border:0;background:transparent;color:#64748b;font-size:23px;cursor:pointer;width:34px;height:34px;border-radius:8px}
    .wtt-body{padding:16px;overflow:auto;overscroll-behavior:contain}.wtt-footer{padding:10px 16px;border-top:1px solid #e5eaf0;color:#64748b;font-size:11px}
    .wtt-status{padding:10px 12px;border-radius:9px;margin:0 0 13px;background:#eff6ff;color:#1e40af;font-size:13px}.wtt-status[data-kind="error"]{background:#fef2f2;color:#b91c1c}.wtt-status[data-kind="success"]{background:#ecfdf5;color:#047857}.wtt-status:empty{display:none}
    .wtt-h{font-size:18px;line-height:1.25;margin:2px 0 7px}.wtt-muted{color:#64748b;font-size:13px}.wtt-label{display:block;font-size:12px;font-weight:650;margin:12px 0 5px;color:#344256}.wtt-input{width:100%;min-height:42px;border:1px solid #cbd5e1;border-radius:9px;padding:9px 11px;font:inherit;background:#fff;color:#172033}.wtt-select{width:112px;min-height:36px;border:1px solid #cbd5e1;border-radius:8px;padding:5px 7px;font:12px system-ui,sans-serif;background:#fff;color:#172033}.wtt-select:disabled{background:#f2f4f7;color:#667085}.wtt-row{display:flex;gap:9px}.wtt-row>*{flex:1;min-width:0}.wtt-btn{width:100%;min-height:42px;border:0;border-radius:9px;padding:10px 13px;margin-top:11px;background:#155eef;color:#fff;font:650 14px system-ui,sans-serif;cursor:pointer}.wtt-btn:hover{background:#124fca}.wtt-btn:disabled{opacity:.55;cursor:wait}.wtt-btn.secondary{background:#edf2f7;color:#253248}.wtt-btn.danger{background:#b42318}.wtt-link{border:0;background:transparent;color:#155eef;font:600 13px system-ui,sans-serif;cursor:pointer;padding:12px 4px}.wtt-role-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:18px 0}.wtt-role{border:1px solid #d5dce7;background:#fff;border-radius:12px;padding:14px 12px;text-align:left;cursor:pointer;color:#172033}.wtt-role:hover{border-color:#155eef;background:#f8fbff}.wtt-role strong{display:block;font-size:14px;margin-bottom:4px}.wtt-role span{color:#64748b;font-size:12px}
    .wtt-card{border:1px solid #e1e7ef;border-radius:12px;padding:13px;margin:12px 0;background:#fff}.wtt-card h3{font-size:14px;margin:0 0 5px}.wtt-inline{display:flex;align-items:center;justify-content:space-between;gap:10px}.wtt-chip{display:inline-flex;align-items:center;border-radius:999px;padding:4px 9px;font-size:11px;font-weight:700;background:#eaf2ff;color:#1849a9}.wtt-chip.ok{background:#dcfae6;color:#067647}.wtt-chip.warn{background:#fff4e5;color:#b54708}.wtt-person{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:10px 0;border-bottom:1px solid #eef1f4}.wtt-person:last-child{border-bottom:0}.wtt-avatar{width:34px;height:34px;flex:none;border-radius:50%;display:grid;place-items:center;background:#e8efff;color:#194185;font-weight:750}.wtt-person-main{flex:1;min-width:120px}.wtt-person-name{font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wtt-person-meta{font-size:11px;color:#64748b;overflow-wrap:anywhere}.wtt-person-action{border:0;border-radius:7px;background:#fff0ef;color:#b42318;padding:7px 8px;cursor:pointer;font-size:11px}.wtt-switch{display:flex;align-items:center;gap:10px}.wtt-switch input{width:18px;height:18px;accent-color:#155eef}.wtt-code{font:700 18px ui-monospace,SFMono-Regular,Consolas,monospace;letter-spacing:.12em;word-break:break-all;color:#153e75}.wtt-divider{border:0;border-top:1px solid #e5eaf0;margin:16px 0}.wtt-note{font-size:12px;color:#667085;line-height:1.5}.wtt-count{font-size:12px;color:#475467;margin:10px 0}
    .wtt-guest-toggle{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;margin:8px 0;border:1px solid #e1e7ef;border-radius:10px;background:#fff;color:#172033;font-weight:600}.wtt-toggle{min-width:54px;padding:6px 10px;border:0;border-radius:999px;background:#e4e7ec;color:#344054;font:700 12px system-ui,sans-serif;cursor:pointer}.wtt-toggle[aria-pressed="true"]{background:#067647;color:#fff}
    .wtt-team-toggle{width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;border:0;background:#f8fafc;color:#172033;text-align:left;padding:12px;border-radius:9px;cursor:pointer;font:inherit}.wtt-team-toggle:hover{background:#eff6ff}.wtt-team-toggle strong{display:block}.wtt-team-details{padding:5px 4px 8px}.wtt-managed{padding:10px 0;border-bottom:1px solid #eef1f4}.wtt-managed:last-child{border-bottom:0}.wtt-managed-trigger{width:100%;display:flex;align-items:center;gap:9px;border:0;background:transparent;color:#172033;text-align:left;padding:5px 0;cursor:pointer;font:inherit}.wtt-managed-tools{padding:8px 0 2px 43px}.wtt-managed-tools .wtt-select{margin:5px 5px 5px 0}.wtt-actions{display:flex;flex-wrap:wrap;gap:7px}.wtt-actions .wtt-person-action{margin-top:4px}
    @media(max-width:560px){#${APP}-panel{right:0;top:auto;bottom:0;width:100%;height:min(82dvh,720px);max-height:calc(100dvh - 8px);border-radius:16px 16px 0 0}#${APP}-button{right:12px;bottom:205px}}
  `;
  document.head.appendChild(style);
  panel.innerHTML = '<header class="wtt-head"><div class="wtt-brand"><div class="wtt-title">Team Tracker</div><div class="wtt-subtitle">Team location sharing</div></div><button type="button" class="wtt-close" data-action="close" aria-label="Close Team Tracker">×</button></header><main class="wtt-body"></main><footer class="wtt-footer"></footer>';
  document.body.appendChild(button);
  document.body.appendChild(panel);
  const body = panel.querySelector(".wtt-body");
  if (mapObject && window.ol) {
    state.source = new ol.source.Vector();
    state.layer = new ol.layer.Vector({ source: state.source, zIndex: 1000001 });
    state.layer.set("title", "Team Tracker");
  }

  button.addEventListener("click", openPanel);
  panel.addEventListener("click", onPanelClick);
  panel.addEventListener("submit", onPanelSubmit);
  panel.addEventListener("change", onPanelChange);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && state.open) closePanel();
  });

  state.initialized = true;
  render();
  window.setTimeout(() => initializeAuth().catch(error => {
    showGuestError(error);
    if (state.open) showError(error);
  }), 900);
  window.TeamTrackerTool = {
    initialized: true,
    open: openPanel,
    close: closePanel,
    refresh: refreshData,
    diagnostics() {
      return {
        initialized: state.initialized,
        mapFound: !!mapObject,
        supabaseConfigured: !!(CONFIG.url && CONFIG.publishableKey),
        signedIn: !!state.session,
        role: state.profile && state.profile.account_role,
        sharing: !!(state.profile && state.profile.sharing_enabled),
        visibleLocationCount: state.locations.length
      };
    }
  };

  function findMap() {
    try { if (typeof map !== "undefined" && map && typeof map.getView === "function") return map; } catch (_) {}
    return window.map && typeof window.map.getView === "function" ? window.map : null;
  }

  function configured() {
    return typeof CONFIG.url === "string" && /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(CONFIG.url)
      && typeof CONFIG.publishableKey === "string" && CONFIG.publishableKey.startsWith("sb_publishable_");
  }

  function openPanel() {
    state.open = true;
    panel.dataset.open = "true";
    panel.setAttribute("aria-hidden", "false");
    button.setAttribute("aria-expanded", "true");
    render();
    if (!state.session && configured()) ensureClient().then(initializeAuth).catch(showError);
  }

  function closePanel() {
    state.open = false;
    panel.dataset.open = "false";
    panel.setAttribute("aria-hidden", "true");
    button.setAttribute("aria-expanded", "false");
  }

  function setStatus(message, kind) {
    window.clearTimeout(state.statusTimer);
    state.statusTimer = null;
    state.status = message || "";
    state.statusKind = kind || "info";
    if (state.open) render();
    if (state.status) {
      state.statusTimer = window.setTimeout(() => {
        state.status = "";
        state.statusTimer = null;
        if (state.open) render();
      }, 5000);
    }
  }

  function showError(error) {
    console.error("[Team Tracker]", error);
    const message = error && error.message ? error.message : String(error || "Something went wrong.");
    setStatus(message.replace(/^.*\|/, "").trim(), "error");
  }

  function showGuestError(error) {
    let message = error && error.message ? error.message : String(error || "Guest location sharing could not start.");
    if (error && error.code === 1) message = "Location permission was denied. Allow it in browser settings to appear as an anonymous guest.";
    else if (error && error.code === 2) message = "Your device could not determine a location. Check device location services and retry.";
    else if (error && error.code === 3) message = "Getting a location fix took too long. Check location services and turn guest sharing on again to retry.";
    else if (/anonymous_provider_disabled/i.test(message)) message = "Guest tracking is not enabled in Supabase. The master admin must enable anonymous sign-ins.";
    setStatus(message, "error");
  }

  function guestOptedOut() {
    try { return localStorage.getItem("wtt-guest-location-paused") === "true"; } catch (_) { return false; }
  }

  // Guest sharing defaults to On for each new page visit. An Off choice
  // pauses sharing for this visit and resets when the page is opened again.
  try { localStorage.removeItem("wtt-guest-location-paused"); } catch (_) {}

  function ensureClient() {
    if (state.supabase) return Promise.resolve(state.supabase);
    if (!configured()) return Promise.reject(new Error("Add your Supabase project URL and publishable key to TEAM_TRACKER_CONFIG in 17. Team Tracker.js."));
    const create = () => {
      if (!window.supabase || !window.supabase.createClient) throw new Error("Supabase client library did not load. Check your internet connection.");
      state.supabase = window.supabase.createClient(CONFIG.url, CONFIG.publishableKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
      return state.supabase;
    };
    if (window.supabase && window.supabase.createClient) return Promise.resolve(create());
    return new Promise((resolve, reject) => {
      let script = document.querySelector('script[data-wtt-supabase="true"]');
      if (script) {
        script.addEventListener("load", () => { try { resolve(create()); } catch (e) { reject(e); } }, { once: true });
        script.addEventListener("error", () => reject(new Error("Could not load Supabase client library.")), { once: true });
        return;
      }
      script = document.createElement("script");
      script.src = SDK_URL;
      script.async = true;
      script.dataset.wttSupabase = "true";
      script.onload = () => { try { resolve(create()); } catch (e) { reject(e); } };
      script.onerror = () => reject(new Error("Could not load Supabase client library."));
      document.head.appendChild(script);
    });
  }

  async function initializeAuth() {
    if (state.authInitPromise) return state.authInitPromise;
    state.authInitPromise = (async () => {
      const client = await ensureClient();
      const result = await client.auth.getSession();
      if (result.error) throw result.error;
      state.session = result.data.session;
      client.auth.onAuthStateChange((event, session) => {
        const previousSession = state.session;
        state.session = session;
        if (!session) {
          stopWatcher();
          stopGuestWatcher();
          clearRealtime();
          window.clearInterval(state.pollTimer);
          state.pollTimer = null;
          state.profile = null;
          state.team = null;
          state.people = [];
          state.locations = [];
          state.guests = [];
          state.screen = "welcome";
          drawLocations();
          render();
          if (!guestOptedOut()) window.setTimeout(() => startGuestTracking().catch(showGuestError), 0);
        } else if (session.user && session.user.is_anonymous) {
          stopWatcher();
          state.profile = null;
          state.screen = "guest";
          render();
          window.setTimeout(() => startGuestTracking().catch(showGuestError), 0);
        } else if (["SIGNED_IN", "PASSWORD_RECOVERY"].includes(event)) {
          if (previousSession && previousSession.user && previousSession.user.is_anonymous && !session.user.is_anonymous) {
            deleteGuestLocationWithToken(previousSession.access_token);
          }
          stopGuestWatcher();
          if (event === "PASSWORD_RECOVERY") state.screen = "reset-password";
          window.setTimeout(() => {
            if (event === "PASSWORD_RECOVERY") render();
            else connectUser(state.pendingLoginRole || undefined).catch(showError);
          }, 0);
        }
      });
      if (state.session && state.session.user && state.session.user.is_anonymous) {
        state.screen = "guest";
        await startGuestTracking();
      } else if (state.session) {
        await connectUser();
      } else {
        state.screen = "welcome";
        render();
        if (!guestOptedOut()) await startGuestTracking();
      }
    })();
    try { return await state.authInitPromise; }
    catch (error) { state.authInitPromise = null; throw error; }
  }

  async function connectUser(expectedRole) {
    const session = state.session;
    if (!session || !session.user) {
      state.profile = null;
      state.screen = "welcome";
      render();
      return;
    }
    const { data, error } = await state.supabase.from("team_tracker_profiles")
      .select("user_id,display_name,account_role,team_id,sharing_enabled,suspended_at")
      .eq("user_id", session.user.id).maybeSingle();
    if (error) throw error;
    if (!hasSameSignedInUser(session)) return;
    if (!data || data.suspended_at) {
      await signOutCurrentUser();
      throw new Error("This account is suspended or unavailable. Contact the master admin.");
    }
    const requestedRole = session.user.user_metadata && session.user.user_metadata.requested_role;
    const pendingAdmin = data.account_role === "member" && !data.team_id && requestedRole === "admin";
    if (expectedRole === "admin" && data.account_role !== "admin" && data.account_role !== "master_admin" && !pendingAdmin) {
      const message = String(session.user.email || "").toLowerCase() === MASTER_ADMIN_EMAIL
        ? "Master role is not set for this account yet. Rerun the Team Tracker SQL in Supabase, then sign in again."
        : "This account is not registered for Admin access.";
      await signOutCurrentUser();
      throw new Error(message);
    }
    if (expectedRole === "member" && data.account_role !== "member") {
      await signOutCurrentUser();
      throw new Error("This account is not registered for Member access. Use the Admin section.");
    }
    state.profile = data;
    const privateProfile = await state.supabase.from("team_tracker_private_profiles")
      .select("phone").eq("user_id", session.user.id).single();
    if (privateProfile.error) throw privateProfile.error;
    if (!hasSameSignedInUser(session)) return;
    state.profile.phone = privateProfile.data.phone;
    state.profile.email = privateProfile.data.email;
    if (data.account_role === "master_admin") {
      // Master admins manage the tracker but do not publish a personal marker.
      const { error: sharingError } = await state.supabase.rpc("team_tracker_set_sharing", { should_share: false });
      if (sharingError) throw sharingError;
      state.profile.sharing_enabled = false;
    }
    state.screen = data.account_role === "member" && !data.team_id ? "setup" : "dashboard";
    await refreshData();
    if (!hasSameSignedInUser(session)) return;
    subscribeRealtime();
    startPoller();
    if (state.profile.sharing_enabled) startLocationWatch(false);
    else if (data.account_role !== "master_admin" && data.team_id) await enableSharing();
    render();
  }

  function hasSameSignedInUser(session) {
    return !!(session && session.user && state.session && state.session.user && session.user.id === state.session.user.id);
  }

  async function refreshData() {
    if (!state.session || !state.profile) return;
    const client = state.supabase;
    const cleanup = await client.rpc("team_tracker_cleanup_stale_locations");
    if (cleanup.error) throw cleanup.error;
    const requests = [
      client.from("team_tracker_profiles").select("user_id,display_name,account_role,team_id,sharing_enabled,suspended_at,created_at").order("display_name"),
      client.from("team_tracker_locations").select("user_id,team_id,latitude,longitude,accuracy_m,recorded_at")
    ];
    let teamResultIndex = -1;
    let privatePeopleIndex = -1;
    let guestResultIndex = -1;
    if (state.profile.account_role === "master_admin") {
      teamResultIndex = requests.length;
      requests.push(client.from("team_tracker_teams").select("id,name,admin_id,created_at").order("name"));
      privatePeopleIndex = requests.length;
      requests.push(client.from("team_tracker_private_profiles").select("user_id,email,phone").order("email"));
      guestResultIndex = requests.length;
      requests.push(client.from("team_tracker_guest_locations").select("guest_id,latitude,longitude,accuracy_m,recorded_at,expires_at").gt("expires_at", new Date().toISOString()).order("recorded_at", { ascending: false }));
    } else if (state.profile.team_id) {
      teamResultIndex = requests.length;
      requests.push(client.from("team_tracker_teams").select("id,name,admin_id,created_at").eq("id", state.profile.team_id).maybeSingle());
    }
    const results = await Promise.all(requests);
    results.forEach(result => { if (result.error) throw result.error; });
    state.people = (results[0].data || []).filter(person => state.profile.account_role === "master_admin" || person.account_role !== "master_admin" || person.user_id === state.profile.user_id);
    const visibleUserIds = new Set(state.people.map(person => person.user_id));
    state.locations = (results[1].data || []).filter(location => visibleUserIds.has(location.user_id));
    state.team = teamResultIndex >= 0 && state.profile.account_role !== "master_admin" ? results[teamResultIndex].data : null;
    state.teams = teamResultIndex >= 0 && state.profile.account_role === "master_admin" ? results[teamResultIndex].data || [] : (state.team ? [state.team] : []);
    state.privatePeople = privatePeopleIndex >= 0 ? results[privatePeopleIndex].data || [] : [];
    state.guests = guestResultIndex >= 0 ? results[guestResultIndex].data || [] : [];
    drawLocations();
    render();
    return state.people.length;
  }

  function subscribeRealtime() {
    clearRealtime();
    if (!state.supabase || !state.session) return;
    let channel = state.supabase.channel("team-tracker-locations-" + state.session.user.id)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "team_tracker_locations" }, handleLocationChange)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "team_tracker_locations" }, handleLocationChange)
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "team_tracker_locations" }, handleLocationChange)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "team_tracker_profiles", filter: "user_id=eq." + state.session.user.id }, handleOwnProfileChange);
    if (state.profile.account_role === "master_admin") {
      channel = channel
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "team_tracker_guest_locations" }, handleLocationChange)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "team_tracker_guest_locations" }, handleLocationChange)
        .on("postgres_changes", { event: "DELETE", schema: "public", table: "team_tracker_guest_locations" }, handleLocationChange);
    }
    state.realtime = channel.subscribe();
  }

  function handleOwnProfileChange() {
    connectUser().catch(showError);
  }

  function handleLocationChange() {
        window.clearTimeout(state.refreshTimer);
        state.refreshTimer = window.setTimeout(() => refreshData().catch(showError), 400);
  }

  function startPoller() {
    if (state.pollTimer || !state.session) return;
    // Realtime events handle live updates; polling also recovers missed changes.
    state.pollTimer = window.setInterval(() => {
      if (state.session) refreshData().catch(showError);
    }, state.profile && state.profile.account_role === "master_admin" ? 10000 : 30000);
  }

  function clearRealtime() {
    if (state.realtime && state.supabase) state.supabase.removeChannel(state.realtime);
    state.realtime = null;
  }

  function drawLocations() {
    if (!state.source || !mapObject) return;
    state.source.clear();
    state.locations.forEach(location => {
      const person = state.people.find(p => p.user_id === location.user_id);
      // Master-admin locations are temporarily omitted from the map.
      if (!person || person.account_role === "master_admin"
        || person.suspended_at || !person.sharing_enabled || !HELPERS.isFreshLocation(location.recorded_at)) return;
      if (person.account_role === "admin" && state.profile && state.profile.account_role === "member") return;
      try {
        const coordinate = ol.proj.transform([location.longitude, location.latitude], "EPSG:4326", mapObject.getView().getProjection());
        const feature = new ol.Feature({ geometry: new ol.geom.Point(coordinate) });
        feature.setId(location.user_id);
        feature.setProperties({ trackerUserId: location.user_id, trackerName: person.display_name });
        const initials = String(person.display_name || "?").trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
        feature.setStyle(new ol.style.Style({
          image: new ol.style.Circle({ radius: 13, fill: new ol.style.Fill({ color: person.account_role === "master_admin" ? "#6f42c1" : person.account_role === "admin" ? "#155eef" : "#078547" }), stroke: new ol.style.Stroke({ color: "#fff", width: 3 }) }),
          text: new ol.style.Text({ text: initials || "?", font: "700 10px system-ui,sans-serif", fill: new ol.style.Fill({ color: "#fff" }), offsetY: 1 })
        }));
        state.source.addFeature(feature);
      } catch (error) { console.warn("[Team Tracker] Skipped a location that could not be projected.", error); }
    });
    if (state.profile && state.profile.account_role === "master_admin") state.guests.forEach(guest => {
      if (!HELPERS.isFreshLocation(guest.recorded_at)) return;
      try {
        const coordinate = ol.proj.transform([guest.longitude, guest.latitude], "EPSG:4326", mapObject.getView().getProjection());
        const feature = new ol.Feature({ geometry: new ol.geom.Point(coordinate) });
        feature.setId("guest-" + guest.guest_id);
        feature.setProperties({ trackerUserId: guest.guest_id, trackerName: "Anonymous guest" });
        feature.setStyle(new ol.style.Style({
          image: new ol.style.Circle({ radius: 12, fill: new ol.style.Fill({ color: "#d97706" }), stroke: new ol.style.Stroke({ color: "#fff", width: 3 }) }),
          text: new ol.style.Text({ text: "G", font: "700 10px system-ui,sans-serif", fill: new ol.style.Fill({ color: "#fff" }), offsetY: 1 })
        }));
        state.source.addFeature(feature);
      } catch (error) { console.warn("[Team Tracker] Skipped a guest location that could not be projected.", error); }
    });
    if (state.source.getFeatures().length && !mapObject.getLayers().getArray().includes(state.layer)) mapObject.addLayer(state.layer);
    if (!state.source.getFeatures().length && mapObject.getLayers().getArray().includes(state.layer)) mapObject.removeLayer(state.layer);
  }

  function render() {
    if (!body) return;
    let html = state.status ? '<div class="wtt-status" data-kind="' + HELPERS.escapeHTML(state.statusKind) + '" role="status">' + HELPERS.escapeHTML(state.status) + '</div>' : '<div class="wtt-status" role="status"></div>';
    if (!configured()) {
      html += '<h2 class="wtt-h">Connect the tracker</h2><p class="wtt-muted">The tool is installed, but needs your Supabase project settings.</p><div class="wtt-card"><h3>Setup required</h3><p class="wtt-note">Set <code>url</code> and <code>publishableKey</code> in <code>js/team-tracker-config.js</code>, then run the SQL setup in <code>supabase/team-tracker.sql</code>.</p><p class="wtt-note">Use only the publishable key here. Never put a Supabase secret key in this website.</p></div>';
      body.innerHTML = html;
      return;
    }
    if (!state.supabase) {
      html += renderGuestToggle(!guestOptedOut()) + '<h2 class="wtt-h">Team location, with consent</h2><p class="wtt-muted">Create an account or sign in to open your team map.</p><button class="wtt-btn" data-action="start">Continue</button>';
    } else if (!state.session) {
      html += renderGuestToggle(!guestOptedOut());
      html += renderAuth();
    } else if (state.session.user && state.session.user.is_anonymous && ["admin-entry", "member-entry", "login", "register-form", "reset-password"].includes(state.screen)) {
      html += renderGuestToggle(!guestOptedOut()) + renderAuth();
    } else if (state.session.user && state.session.user.is_anonymous) {
      html += renderGuestToggle(!guestOptedOut()) + '<p class="wtt-muted">Choose your account type to sign in or register. After you join a team, location sharing starts when you grant device permission. Location updates require the app to remain open.</p><div class="wtt-role-grid"><button class="wtt-role" data-action="guest-admin-login"><strong>Admin login</strong><span>Sign in or register</span></button><button class="wtt-role" data-action="guest-member-login"><strong>Member login</strong><span>Sign in or register</span></button></div>';
    } else if (state.screen === "setup") {
      html += renderSetup();
    } else {
      html += renderDashboard();
    }
    body.innerHTML = html;
    if (state.busy) body.querySelectorAll("button").forEach(control => { control.disabled = true; });
  }

  function renderAuth() {
    if (state.screen === "welcome" || state.screen === "role-choice") return '<p class="wtt-muted">Choose your account type to sign in or register. After you join a team, location sharing starts when you grant device permission. Location updates require the app to remain open.</p><div class="wtt-role-grid"><button class="wtt-role" data-action="role" data-role="admin"><strong>Admin</strong><span>Admin and master-admin accounts</span></button><button class="wtt-role" data-action="role" data-role="member"><strong>Member</strong><span>Sign in or join a team</span></button></div>' + (state.screen === "welcome" ? '' : '<button class="wtt-link" data-action="login">Back</button>');
    if (state.screen === "admin-entry") return '<h2 class="wtt-h">Admin access</h2><p class="wtt-muted">Master-admin and team-admin accounts both sign in here.</p><button class="wtt-btn" data-action="admin-login">Sign in</button><button class="wtt-btn secondary" data-action="admin-register">Register new admin</button><button class="wtt-link" data-action="role-choice">Back</button>';
    if (state.screen === "member-entry") return '<h2 class="wtt-h">Member access</h2><p class="wtt-muted">Sign in to your account or register to join a team.</p><button class="wtt-btn" data-action="member-login">Sign in</button><button class="wtt-btn secondary" data-action="member-register">Register new member</button><button class="wtt-link" data-action="role-choice">Back</button>';
    if (state.screen === "register-form") return '<h2 class="wtt-h">Register as ' + (state.selectedRole === "admin" ? "Admin" : "Member") + '</h2><p class="wtt-muted">Enter your account and contact details.</p><form data-form="register"><label class="wtt-label">Full name<input class="wtt-input" name="display_name" autocomplete="name" maxlength="80" required></label><label class="wtt-label">Email address<input class="wtt-input" name="email" type="email" autocomplete="email" maxlength="254" required></label><label class="wtt-label">Mobile number<input class="wtt-input" name="phone" type="tel" autocomplete="tel" maxlength="32" required></label><label class="wtt-label">Password<input class="wtt-input" name="password" type="password" autocomplete="new-password" minlength="10" required></label><p class="wtt-note">Use at least 10 characters. Email confirmation may be required by your Supabase settings.</p><button class="wtt-btn" type="submit">Register as ' + (state.selectedRole === "admin" ? "Admin" : "Member") + '</button></form><button class="wtt-link" data-action="role-choice">Back</button>';
    if (state.screen === "reset-password") return '<h2 class="wtt-h">Set a new password</h2><form data-form="reset-password"><label class="wtt-label">New password<input class="wtt-input" name="password" type="password" minlength="10" autocomplete="new-password" required></label><button class="wtt-btn" type="submit">Save new password</button></form>';
    return '<h2 class="wtt-h">' + (state.selectedRole === "admin" ? "Admin sign in" : "Member sign in") + '</h2><p class="wtt-muted">Use the account email and password. Master admins sign in through the Admin section.</p><form data-form="login"><label class="wtt-label">Email address<input class="wtt-input" name="email" type="email" autocomplete="email" maxlength="254" required></label><label class="wtt-label">Password<input class="wtt-input" name="password" type="password" autocomplete="current-password" required></label><button class="wtt-btn" type="submit">Sign in</button></form><button class="wtt-link" data-action="forgot">Forgot password?</button><button class="wtt-link" data-action="role-choice">Back</button>';
  }

   function renderGuestToggle(active) {
   return '<div class="wtt-guest-toggle"><span>Anonymous guest sharing</span><button class="wtt-toggle" type="button" data-action="toggle-guest-sharing" aria-pressed="' + active + '" aria-label="' + (active ? 'Turn off' : 'Turn on') + ' anonymous guest sharing">' + (active ? 'On' : 'Off') + '</button></div>';
  }

  function renderSetup() {
    if (!state.session || !state.session.user) return renderAuth();
    const requested = state.session.user.user_metadata && state.session.user.user_metadata.requested_role;
    if (state.screen === "adminSetup" || requested === "admin") return '<h2 class="wtt-h">Create your team</h2><p class="wtt-muted">Choose a team name. You can share its invite code with members.</p><form data-form="create-team"><label class="wtt-label">Team name<input class="wtt-input" name="team_name" minlength="2" maxlength="100" required></label><button class="wtt-btn" type="submit">Create team</button></form><button class="wtt-link" data-action="member-setup">I have an invite code</button>';
    return '<h2 class="wtt-h">Join a team</h2><p class="wtt-muted">Enter the invite code shared by your team admin.</p><form data-form="join-team"><label class="wtt-label">Invite code<input class="wtt-input" name="invite_code" autocomplete="off" autocapitalize="characters" minlength="8" maxlength="32" required></label><button class="wtt-btn" type="submit">Join team</button></form><button class="wtt-link" data-action="admin-setup">I am creating a team</button>';
  }

  function renderDashboard() {
    const profile = state.profile;
    const roleLabel = profile.account_role === "master_admin" ? "Master admin" : profile.account_role === "admin" ? "Admin" : "Member";
    let html = '<div class="wtt-inline"><div><h2 class="wtt-h">Welcome, ' + HELPERS.escapeHTML(profile.display_name) + '</h2><div class="wtt-muted">' + roleLabel + (state.team ? ' · ' + HELPERS.escapeHTML(state.team.name) : "") + '</div></div><span class="wtt-chip ' + (profile.sharing_enabled ? "ok" : "warn") + '">' + (profile.sharing_enabled ? "Sharing active" : "Sharing pending") + '</span></div>';
    if (profile.account_role === "master_admin") html = html.replace(/<span class="wtt-chip (?:ok|warn)">Sharing (?:active|pending)<\/span>/, "");
    if (profile.account_role === "admin" && state.team) {
      html += '<div class="wtt-card"><div class="wtt-inline"><div><h3>Team invite</h3><div class="wtt-note">Rotate this code to invalidate the previous one.</div></div></div>';
      html += state.inviteCode ? '<p class="wtt-code">' + HELPERS.escapeHTML(state.inviteCode) + '</p><button class="wtt-btn secondary" data-action="copy-code">Copy code</button>' : '<button class="wtt-btn secondary" data-action="new-code">Generate invite code</button>';
      html += '</div>';
      html += '<div class="wtt-card"><div class="wtt-inline"><div><h3>Team settings</h3><div class="wtt-note">' + HELPERS.escapeHTML(state.team.name) + '</div></div><button class="wtt-btn secondary" data-action="rename-team">Rename</button></div></div>';
    }
    if (profile.account_role !== "master_admin") {
    html += '<div class="wtt-card"><strong>Location sharing</strong><p class="wtt-note">Sharing starts automatically after device permission is granted. Updates are sent only while this app is open. You can revoke location permission in your browser or device settings.</p>';
    const audience = profile.account_role === "admin"
      ? "The master admin can see your location. Members of your team cannot see an admin’s location."
      : "Your team members and the master admin can see your location while sharing is on.";
    html += '<div class="wtt-note" style="margin:9px 0 0 28px">' + audience + '</div>';
    if (!profile.sharing_enabled && profile.team_id) html += '<button class="wtt-btn secondary" data-action="retry-sharing">Try location permission again</button>';
    html += '</div>';
    }
    if (profile.account_role === "master_admin") html += renderMasterPanel();
    else html += renderTeamPeople();
    if (state.source && state.source.getFeatures().length) html += '<button class="wtt-btn secondary" data-action="fit">Fit visible locations on map</button>';
    html += '<div class="wtt-row"><button class="wtt-btn secondary" data-action="refresh">Refresh map</button><button class="wtt-btn secondary" data-action="profile">My details</button></div><button class="wtt-link" data-action="signout">Sign out</button>';
    return html;
  }

  function renderTeamPeople() {
    const roster = state.people.filter(person => person.team_id === state.profile.team_id);
    if (!state.team) return '<div class="wtt-card"><h3>Team is not available</h3><p class="wtt-note">Check your account membership or contact the master admin.</p></div>';
    let html = '<div class="wtt-inline"><h3>Team members</h3><span class="wtt-chip">' + roster.filter(p => p.account_role !== "master_admin").length + '</span></div><div class="wtt-count">Markers update while team members are sharing and connected.</div>';
    if (!roster.length) html += '<p class="wtt-muted">No team members found yet.</p>';
    roster.forEach(person => {
      const loc = state.locations.find(item => item.user_id === person.user_id && HELPERS.isFreshLocation(item.recorded_at));
      const role = person.account_role === "master_admin" ? "Master admin" : person.account_role === "admin" ? "Admin" : "Member";
      const locationText = person.suspended_at ? "Account suspended" : loc ? "Location · " + HELPERS.formatAge(loc.recorded_at) : person.sharing_enabled ? "Waiting for location" : "Location sharing off";
      html += '<div class="wtt-person"><div class="wtt-avatar">' + HELPERS.escapeHTML(String(person.display_name || "?").trim().slice(0, 1).toUpperCase()) + '</div><div class="wtt-person-main"><div class="wtt-person-name">' + HELPERS.escapeHTML(person.display_name) + '</div><div class="wtt-person-meta">' + role + ' · ' + locationText + '</div></div>';
      if (state.profile.account_role === "admin" && person.account_role === "member" && !person.suspended_at) html += '<button class="wtt-person-action" data-action="remove-user" data-user="' + HELPERS.escapeHTML(person.user_id) + '">Remove</button>';
      html += '</div>';
    });
    return html;
  }

  function renderMasterPanel() {
    let html = '<hr class="wtt-divider"><h3>Master admin · all teams</h3><p class="wtt-note">Select a team to view its admins and members, then select a person to manage their account.</p>';
    if (state.inviteCode) html += '<div class="wtt-card"><h3>New admin team invite</h3><p class="wtt-code">' + HELPERS.escapeHTML(state.inviteCode) + '</p><button class="wtt-btn secondary" data-action="copy-code">Copy invite code</button></div>';
    html += '<div class="wtt-card"><h3>Teams</h3>';
    if (!state.teams.length) html += '<p class="wtt-muted">No teams have been created yet.</p>';
    state.teams.forEach(team => {
      const teamPeople = state.people.filter(person => person.team_id === team.id && person.account_role !== "master_admin")
        .sort((a, b) => (a.account_role === "admin" ? 0 : 1) - (b.account_role === "admin" ? 0 : 1) || String(a.display_name).localeCompare(String(b.display_name)));
      const admin = teamPeople.find(person => person.user_id === team.admin_id) || teamPeople.find(person => person.account_role === "admin");
      const open = state.expandedTeamId === team.id;
      html += '<div class="wtt-card"><button class="wtt-team-toggle" data-action="toggle-team" data-team="' + HELPERS.escapeHTML(team.id) + '" aria-expanded="' + open + '"><span><strong>' + HELPERS.escapeHTML(team.name) + '</strong><span class="wtt-person-meta">' + HELPERS.escapeHTML(admin ? admin.display_name : "Admin unavailable") + ' · ' + teamPeople.length + ' account(s)</span></span><span aria-hidden="true">' + (open ? '⌃' : '⌄') + '</span></button>';
      if (open) {
        html += '<div class="wtt-team-details"><button class="wtt-person-action" style="background:#edf2f7;color:#253248" data-action="rename-team" data-team="' + HELPERS.escapeHTML(team.id) + '">Rename team</button>';
        if (!teamPeople.length) html += '<p class="wtt-muted">No admins or members in this team.</p>';
        teamPeople.forEach(person => { html += renderManagedUser(person); });
        html += '</div>';
      }
      html += '</div>';
    });
    html += '</div>';
    html += '<div class="wtt-card"><h3>Anonymous guests · live</h3><p class="wtt-note">Guest markers are visible only to the master admin. They disappear when a session closes, or expire one minute after its last update if the browser closes abruptly.</p>';
    if (!state.guests.length) html += '<p class="wtt-muted">No active guest locations.</p>';
    state.guests.forEach(guest => {
      html += '<div class="wtt-person"><div class="wtt-avatar" style="background:#fff4e5;color:#b54708">G</div><div class="wtt-person-main"><div class="wtt-person-name">Anonymous guest</div><div class="wtt-person-meta">Location · ' + HELPERS.escapeHTML(HELPERS.formatAge(guest.recorded_at)) + ' · ID …' + HELPERS.escapeHTML(String(guest.guest_id).slice(-6)) + '</div></div></div>';
    });
    html += '</div>';
    const unassigned = state.people.filter(person => !person.team_id && person.account_role !== "master_admin");
    if (unassigned.length) {
      const open = state.expandedTeamId === "unassigned";
      html += '<div class="wtt-card"><button class="wtt-team-toggle" data-action="toggle-team" data-team="unassigned" aria-expanded="' + open + '"><span><strong>Unassigned accounts</strong><span class="wtt-person-meta">' + unassigned.length + ' account(s)</span></span><span aria-hidden="true">' + (open ? '⌃' : '⌄') + '</span></button>';
      if (open) html += '<div class="wtt-team-details">' + unassigned.map(renderManagedUser).join("") + '</div>';
      html += '</div>';
    }
    return html;
  }

  function renderManagedUser(person) {
    const loc = state.locations.find(item => item.user_id === person.user_id && HELPERS.isFreshLocation(item.recorded_at));
    const contact = state.privatePeople.find(item => item.user_id === person.user_id);
    const selected = state.selectedUserId === person.user_id;
    const self = person.user_id === state.profile.user_id;
    const role = person.account_role === "admin" ? "Admin" : person.account_role === "master_admin" ? "Master admin" : "Member";
    const details = 'Email: ' + HELPERS.escapeHTML(contact ? contact.email : "—") + ' · Mobile: ' + HELPERS.escapeHTML(contact ? contact.phone : "—") + '<br>Location: ' + HELPERS.escapeHTML(loc ? HELPERS.formatAge(loc.recorded_at) : person.suspended_at ? "Suspended" : "No recent location");
    let html = '<div class="wtt-managed"><button class="wtt-managed-trigger" data-action="toggle-managed-user" data-user="' + HELPERS.escapeHTML(person.user_id) + '" aria-expanded="' + selected + '"><span class="wtt-avatar">' + HELPERS.escapeHTML(String(person.display_name || "?").trim().slice(0, 1).toUpperCase()) + '</span><span class="wtt-person-main"><span class="wtt-person-name">' + HELPERS.escapeHTML(person.display_name) + '</span><span class="wtt-person-meta">' + role + (person.suspended_at ? ' · Suspended' : '') + '</span></span><span aria-hidden="true">' + (selected ? '⌃' : '⌄') + '</span></button>';
    if (selected) {
      html += '<div class="wtt-managed-tools"><div class="wtt-person-meta">' + details + '</div><label class="wtt-label">Role<select class="wtt-select" data-action="set-role" data-user="' + HELPERS.escapeHTML(person.user_id) + '" aria-label="Role for ' + HELPERS.escapeHTML(person.display_name) + '" ' + (self || person.account_role === 'master_admin' ? 'disabled' : '') + '>';
      [["master_admin", "Master admin"], ["admin", "Admin"], ["member", "Member"]].forEach(([value, label]) => {
        html += '<option value="' + value + '" ' + (person.account_role === value ? 'selected' : '') + '>' + label + '</option>';
      });
      html += '</select></label>';
      if (!self && person.account_role !== "master_admin") {
        html += '<div class="wtt-actions"><button class="wtt-person-action" data-action="suspend-user" data-user="' + HELPERS.escapeHTML(person.user_id) + '" data-suspend="' + (!person.suspended_at) + '">' + (person.suspended_at ? 'Restore account' : 'Suspend account') + '</button><button class="wtt-person-action" data-action="edit-user" data-user="' + HELPERS.escapeHTML(person.user_id) + '">Edit details</button><button class="wtt-person-action" data-action="remove-user" data-user="' + HELPERS.escapeHTML(person.user_id) + '">Remove from team</button></div>';
      }
      html += '</div>';
    }
    return html + '</div>';
  }

  async function onPanelClick(event) {
    const control = event.target.closest("[data-action]");
    if (!control) return;
    const action = control.dataset.action;
    try {
      if (action === "close") closePanel();
      else if (action === "start") { state.screen = "welcome"; await initializeAuth(); }
      else if (action === "register") { state.screen = "role-choice"; state.selectedRole = "member"; render(); }
      else if (action === "login") { state.screen = "role-choice"; render(); }
      else if (action === "role") { state.selectedRole = control.dataset.role === "admin" ? "admin" : "member"; state.screen = state.selectedRole === "admin" ? "admin-entry" : "member-entry"; render(); }
      else if (action === "admin-login") { state.selectedRole = "admin"; state.screen = "login"; render(); }
      else if (action === "member-login") { state.selectedRole = "member"; state.screen = "login"; render(); }
      else if (action === "admin-register") { state.selectedRole = "admin"; state.screen = "register-form"; render(); }
      else if (action === "member-register") { state.selectedRole = "member"; state.screen = "register-form"; render(); }
      else if (action === "role-choice") { state.screen = "role-choice"; render(); }
      else if (action === "forgot") { await requestPasswordReset(); }
      else if (action === "admin-setup") { state.screen = "adminSetup"; render(); }
      else if (action === "member-setup") { state.screen = "memberSetup"; render(); }
      else if (action === "new-code") await rotateInvite();
      else if (action === "copy-code") await copyInvite();
      else if (action === "refresh") await refreshData();
      else if (action === "retry-sharing") await enableSharing();
      else if (action === "stop-guest") await stopGuestTracking();
      else if (action === "resume-guest") await resumeGuestTracking();
      else if (action === "toggle-guest-sharing") {
        if (guestOptedOut()) await resumeGuestTracking();
        else await stopGuestTracking();
      }
      else if (action === "guest-admin-login" || action === "guest-member-login") {
        const role = action === "guest-admin-login" ? "admin" : "member";
        state.selectedRole = role;
        state.screen = role === "admin" ? "admin-entry" : "member-entry";
        render();
      }
      else if (action === "fit") fitLocations();
      else if (action === "toggle-team") {
        state.expandedTeamId = state.expandedTeamId === control.dataset.team ? "" : control.dataset.team;
        state.selectedUserId = "";
        render();
      }
      else if (action === "toggle-managed-user") {
        state.selectedUserId = state.selectedUserId === control.dataset.user ? "" : control.dataset.user;
        render();
      }
      else if (action === "signout") await signOutCurrentUser();
      else if (action === "remove-user") await removeUser(control.dataset.user);
      else if (action === "suspend-user") await suspendUser(control.dataset.user, control.dataset.suspend === "true");
      else if (action === "edit-user") await editManagedProfile(control.dataset.user);
      else if (action === "rename-team") await renameTeam(control.dataset.team || (state.team && state.team.id));
      else if (action === "profile") await editProfile();
    } catch (error) { showError(error); }
  }

  async function onPanelSubmit(event) {
    const form = event.target.closest("form[data-form]");
    if (!form) return;
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form).entries());
    setBusy(true);
    try {
      if (form.dataset.form === "register") await register(values);
      else if (form.dataset.form === "login") await login(values);
      else if (form.dataset.form === "reset-password") {
        if (String(values.password || "").length < 10) throw new Error("Use a password with at least 10 characters.");
        const { error } = await state.supabase.auth.updateUser({ password: String(values.password) });
        if (error) throw error;
        await connectUser();
        setStatus("Password updated.", "success");
      }
      else if (form.dataset.form === "create-team") await createTeam(values.team_name);
      else if (form.dataset.form === "join-team") await joinTeam(values.invite_code);
    } catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  async function onPanelChange(event) {
    try {
      if (event.target.dataset.action === "set-role") {
        await changeUserRole(event.target.dataset.user, event.target.value);
      }
    } catch (error) { showError(error); }
  }

  async function register(values) {
    const name = String(values.display_name || "").trim();
    const email = String(values.email || "").trim().toLowerCase();
    const phone = String(values.phone || "").trim();
    const password = String(values.password || "");
    if (email === MASTER_ADMIN_EMAIL && state.selectedRole !== "admin") throw new Error("Register this account through the Admin section.");
    if (name.length < 2 || name.length > 80) throw new Error("Enter a name between 2 and 80 characters.");
    if (!/^\+?[0-9 ()-]{7,32}$/.test(phone)) throw new Error("Enter a valid mobile number, including country code if possible.");
    if (password.length < 10) throw new Error("Use a password with at least 10 characters.");
    const { data, error } = await state.supabase.auth.signUp({
      email, password,
      options: {
        emailRedirectTo: window.location.origin + window.location.pathname,
        data: { display_name: name, phone, requested_role: state.selectedRole }
      }
    });
    if (error) throw error;
    if (!data.session) {
      state.screen = "login";
      setStatus("Check your email to confirm your account, then sign in to finish setting up your team.", "success");
      return;
    }
    state.session = data.session;
    await connectUser();
    setStatus("Account created. Finish your team setup below.", "success");
  }

  async function login(values) {
    state.pendingLoginRole = state.selectedRole;
    const guestAccessToken = state.session && state.session.user && state.session.user.is_anonymous ? state.session.access_token : null;
    try {
      const { data, error } = await state.supabase.auth.signInWithPassword({ email: String(values.email || "").trim().toLowerCase(), password: String(values.password || "") });
      if (error) throw error;
      if (guestAccessToken) {
        stopGuestWatcher();
        deleteGuestLocationWithToken(guestAccessToken);
      }
      state.session = data.session;
      await connectUser(state.pendingLoginRole);
      setStatus("Signed in.", "success");
    } finally {
      state.pendingLoginRole = null;
    }
  }

  async function requestPasswordReset() {
    const email = window.prompt("Enter the email address for your account:");
    if (!email) return;
    const { error } = await state.supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: window.location.origin + window.location.pathname
    });
    if (error) throw error;
    setStatus("If the account exists, a password reset email has been sent.", "success");
  }

  async function createTeam(name) {
    const { data, error } = await state.supabase.rpc("team_tracker_register_admin", { requested_team_name: String(name || "").trim() });
    if (error) throw error;
    const result = Array.isArray(data) ? data[0] : data;
    state.inviteCode = result && result.invite_code ? result.invite_code : "";
    await connectUser();
    setStatus("Team created. Save or copy the invite code before leaving this screen.", "success");
  }

  async function joinTeam(code) {
    const normalized = HELPERS.normalizeInviteCode(code);
    if (normalized.length < 8) throw new Error("Enter the invite code shared by your admin.");
    const { error } = await state.supabase.rpc("team_tracker_join_team", { invite_code: normalized });
    if (error) throw error;
    await connectUser();
    setStatus("You joined the team.", "success");
  }

  async function rotateInvite() {
    if (!state.team) throw new Error("Team details are not available.");
    const { data, error } = await state.supabase.rpc("team_tracker_new_invite", { target_team: state.team.id });
    if (error) throw error;
    state.inviteCode = String(data || "");
    setStatus("New invite generated. The previous invite no longer works.", "success");
    render();
  }

  async function copyInvite() {
    if (!state.inviteCode) return;
    await navigator.clipboard.writeText(state.inviteCode);
    setStatus("Invite code copied.", "success");
  }

  async function removeUser(userId) {
    const target = state.people.find(person => person.user_id === userId);
    const isMaster = state.profile && state.profile.account_role === "master_admin";
    const message = isMaster && target && target.account_role === "admin"
      ? "Remove this admin? Their team, invite, member assignments, and saved team locations will be removed. The accounts will remain and members can join another team."
      : (isMaster ? "Remove this account from its team? Its saved location will be deleted." : "Remove this member from your team? Their saved location will be deleted.");
    if (!window.confirm(message)) return;
    const { error } = await state.supabase.rpc("team_tracker_remove_user", { target_user: userId });
    if (error) throw error;
    await refreshData();
    setStatus("Member removed from the team.", "success");
  }

  async function suspendUser(userId, shouldSuspend) {
    if (!window.confirm((shouldSuspend ? "Suspend" : "Restore") + " this account?")) return;
    const { error } = await state.supabase.rpc("team_tracker_set_suspended", { target_user: userId, should_suspend: shouldSuspend });
    if (error) throw error;
    await refreshData();
    setStatus(shouldSuspend ? "Account suspended and location sharing stopped." : "Account restored.", "success");
  }

  async function changeUserRole(userId, role) {
    const person = state.people.find(item => item.user_id === userId);
    if (!person || !["master_admin", "admin", "member"].includes(role)) throw new Error("Invalid user or role.");
    if (person.account_role === role) return;
    const label = role === "master_admin" ? "Master admin" : role === "admin" ? "Admin" : "Member";
    if (!window.confirm("Change " + person.display_name + " to " + label + "?")) { render(); return; }
    setBusy(true);
    try {
      const { data, error } = await state.supabase.rpc("team_tracker_master_set_role", {
        target_user: userId, requested_role: role
      });
      if (error) throw error;
      state.inviteCode = typeof data === "string" ? data : "";
      await refreshData();
      setStatus("Role updated to " + label + ". Eligible signed-in accounts resume location sharing after device permission is granted." + (state.inviteCode ? " Share the new team invite code with the admin." : ""), "success");
    } finally { setBusy(false); }
  }

  async function editProfile() {
    const currentName = state.profile.display_name;
    const currentPhone = state.profile.phone;
    const displayName = window.prompt("Display name:", currentName);
    if (displayName === null) return;
    const phone = window.prompt("Mobile number:", currentPhone);
    if (phone === null) return;
    const { error } = await state.supabase.rpc("team_tracker_update_own_profile", { new_name: displayName.trim(), new_phone: phone.trim() });
    if (error) throw error;
    await connectUser();
    setStatus("Profile updated.", "success");
  }

  function fitLocations() {
    if (!mapObject || !state.source || !state.source.getFeatures().length) return;
    const extent = state.source.getExtent();
    mapObject.getView().fit(extent, {
      padding: window.innerWidth <= 560
        ? [60, 30, Math.round(window.innerHeight * 0.82), 30]
        : [80, 430, 80, 70],
      maxZoom: 17,
      duration: 500
    });
  }

  async function editManagedProfile(userId) {
    const person = state.people.find(item => item.user_id === userId);
    if (!person) throw new Error("Account is no longer available.");
    const contact = await state.supabase.from("team_tracker_private_profiles").select("phone").eq("user_id", userId).single();
    if (contact.error) throw contact.error;
    const name = window.prompt("Display name:", person.display_name);
    if (name === null) return;
    const phone = window.prompt("Mobile number:", contact.data.phone);
    if (phone === null) return;
    const { error } = await state.supabase.rpc("team_tracker_master_update_profile", {
      target_user: userId, new_name: name.trim(), new_phone: phone.trim()
    });
    if (error) throw error;
    await refreshData();
    setStatus("Account details updated.", "success");
  }

  async function renameTeam(teamId) {
    const team = state.teams.find(item => item.id === teamId) || state.team;
    if (!team) throw new Error("Team is not available.");
    const name = window.prompt("Team name:", team.name);
    if (name === null) return;
    const { error } = await state.supabase.rpc("team_tracker_rename_team", { target_team: team.id, new_name: name.trim() });
    if (error) throw error;
    await refreshData();
    setStatus("Team name updated.", "success");
  }

  async function enableSharing() {
    if (!navigator.geolocation) { setStatus("This browser does not provide location services.", "error"); render(); return; }
    if (!state.profile || (state.profile.account_role !== "master_admin" && !state.profile.team_id)) {
      setStatus("Create or join a team before sharing your location.", "error"); render(); return;
    }
    if (!window.isSecureContext) { setStatus("Location sharing requires HTTPS.", "error"); render(); return; }
    startLocationWatch(false, async () => {
      const { error } = await state.supabase.rpc("team_tracker_set_sharing", { should_share: true });
      if (error) throw error;
      state.profile.sharing_enabled = true;
      setStatus("Location sharing is on. Your team can see your latest location.", "success");
      await refreshData();
    });
  }

  async function startGuestTracking() {
    if (state.guestTrackingPromise) return state.guestTrackingPromise;
    state.guestTrackingPromise = Promise.resolve().then(() => {
      if (guestOptedOut()) return false;
      if (state.session && state.session.user && !state.session.user.is_anonymous) return false;
      if (state.guestWatchId !== null) return true;
      if (!navigator.geolocation) {
        showGuestError(new Error("This browser does not provide location services."));
        return false;
      }
      if (!window.isSecureContext) {
        showGuestError(new Error("Anonymous location sharing requires HTTPS."));
        return false;
      }
      state.guestWatchId = navigator.geolocation.watchPosition(async position => {
        if (state.guestWriteInFlight || guestOptedOut()) return;
        if (state.guestLastSentAt && Date.now() - state.guestLastSentAt < SEND_INTERVAL_MS) return;
        state.guestWriteInFlight = true;
        try {
          let session = state.session;
          if (!session) {
            const { data, error } = await state.supabase.auth.signInAnonymously();
            if (error) throw error;
            session = data.session;
            state.session = session;
          }
          if (!session || !session.user || !session.user.is_anonymous) {
            stopGuestWatcher();
            return;
          }
          if (["welcome", "guest"].includes(state.screen)) state.screen = "guest";
          await writeGuestLocation(position, session);
          if (guestOptedOut() || !state.session || !state.session.user || !state.session.user.is_anonymous) {
            stopGuestWatcher();
            return;
          }
          render();
        } catch (error) {
          stopGuestWatcher();
          showGuestError(error);
        } finally {
          state.guestWriteInFlight = false;
        }
      }, error => {
        stopGuestWatcher();
        showGuestError(error);
      }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 60000 });
      // Return after the watcher starts instead of waiting for a GPS fix.
      render();
      return true;
    }).catch(error => {
      showGuestError(error);
      return false;
    }).finally(() => { state.guestTrackingPromise = null; });
    return state.guestTrackingPromise;
  }

  async function writeGuestLocation(position, session) {
    if (guestOptedOut() || !session || !session.user || !session.user.is_anonymous) return;
    const coords = position.coords;
    if (!Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) return;
    const { error } = await state.supabase.rpc("team_tracker_write_guest_location", {
      new_latitude: coords.latitude,
      new_longitude: coords.longitude,
      new_accuracy_m: Number.isFinite(coords.accuracy) ? Math.min(100000, Math.max(0, coords.accuracy)) : null
    });
    if (error) throw error;
    state.guestLastSentAt = Date.now();
  }

  function stopGuestWatcher() {
    if (state.guestWatchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(state.guestWatchId);
    state.guestWatchId = null;
  }

  async function clearGuestLocation() {
    if (!state.session || !state.session.user || !state.session.user.is_anonymous || !state.supabase) return;
    const { error } = await state.supabase.rpc("team_tracker_delete_guest_location");
    if (error) throw error;
  }

  async function signOutCurrentUser() {
    const session = state.session;
    if (session && session.user && !session.user.is_anonymous) {
      // Remove the saved marker before the auth token is invalidated. The SQL
      // RPC intentionally allows only the caller's own row to be deleted.
      const { error } = await state.supabase.rpc("team_tracker_clear_own_location");
      if (error) {
        // Older installs do not have the dedicated cleanup RPC yet. The
        // existing sharing RPC deletes the row; restore the preference after.
        if (!/team_tracker_clear_own_location|schema cache|could not find the function/i.test(String(error.message || error))) throw error;
        const sharingWasEnabled = !!(state.profile && state.profile.sharing_enabled);
        const { error: disableError } = await state.supabase.rpc("team_tracker_set_sharing", { should_share: false });
        if (disableError) throw disableError;
        if (sharingWasEnabled) {
          const { error: restoreError } = await state.supabase.rpc("team_tracker_set_sharing", { should_share: true });
          if (restoreError) throw restoreError;
        }
      }
    }
    const { error } = await state.supabase.auth.signOut();
    if (error) throw error;
  }

  function deleteGuestLocationWithToken(accessToken) {
    if (!accessToken || !CONFIG.url || !CONFIG.publishableKey) return;
    window.fetch(CONFIG.url + "/rest/v1/rpc/team_tracker_delete_guest_location", {
      method: "POST",
      keepalive: true,
      headers: {
        apikey: CONFIG.publishableKey,
        Authorization: "Bearer " + accessToken,
        "Content-Type": "application/json"
      },
      body: "{}"
    }).catch(error => console.warn("[Team Tracker] Guest location cleanup will expire automatically.", error));
  }

  async function stopGuestTracking() {
    try { localStorage.setItem("wtt-guest-location-paused", "true"); } catch (_) {}
    stopGuestWatcher();
    try { await clearGuestLocation(); } catch (error) { console.warn("[Team Tracker] Guest location will expire automatically.", error); }
    if (state.session && state.session.user && state.session.user.is_anonymous) await state.supabase.auth.signOut();
    state.session = null;
    state.profile = null;
    state.screen = "welcome";
    render();
  }

  async function resumeGuestTracking() {
    try { localStorage.removeItem("wtt-guest-location-paused"); } catch (_) {}
    await ensureClient();
    if (state.authInitPromise) await state.authInitPromise;
    else await initializeAuth();
    await startGuestTracking();
  }

  function startLocationWatch(sendImmediately, onFirstPosition) {
    if (!navigator.geolocation || state.watchId !== null) return;
    state.watchId = navigator.geolocation.watchPosition(position => {
      if (onFirstPosition) {
        const initializeSharing = onFirstPosition;
        onFirstPosition = null;
        Promise.resolve(initializeSharing()).then(() => sendLocation(position)).catch(error => {
          stopWatcher();
          showError(error);
        });
        return;
      }
      const now = Date.now();
      if (!sendImmediately && now - state.lastSentAt < SEND_INTERVAL_MS) return;
      sendImmediately = false;
      state.lastSentAt = now;
      sendLocation(position).catch(showError);
    }, error => {
      const messages = { 1: "Location permission was denied. Allow it in browser settings to share.", 2: "Your device could not determine a location.", 3: "Location request timed out. The app will keep trying." };
      setStatus(messages[error.code] || "Location is temporarily unavailable.", "error");
    }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 60000 });
  }

  function stopWatcher() {
    if (state.watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(state.watchId);
    state.watchId = null;
  }

  async function sendLocation(position) {
    if (!state.profile || !state.profile.sharing_enabled || !state.session) return;
    const coords = position.coords;
    if (!Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) return;
    const { error } = await state.supabase.rpc("team_tracker_write_location", {
      new_latitude: coords.latitude,
      new_longitude: coords.longitude,
      new_accuracy_m: Number.isFinite(coords.accuracy) ? Math.min(100000, Math.max(0, coords.accuracy)) : null
    });
    if (error) throw error;
  }

  function setBusy(value) {
    state.busy = value;
    if (value) {
      window.clearTimeout(state.statusTimer);
      state.statusTimer = null;
      state.status = "Working…";
    }
    render();
  }

  function onVisibilityChange() {
    if (document.visibilityState === "visible" && state.profile && state.profile.sharing_enabled && state.watchId === null) startLocationWatch(true);
  }
  window.addEventListener("pagehide", () => {
    const session = state.session;
    if (!session || !session.user || !session.user.is_anonymous) return;
    stopGuestWatcher();
    if (!session.access_token || !CONFIG.url || !CONFIG.publishableKey) return;
    window.fetch(CONFIG.url + "/rest/v1/rpc/team_tracker_delete_guest_location", {
      method: "POST",
      keepalive: true,
      headers: {
        apikey: CONFIG.publishableKey,
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json"
      },
      body: "{}"
    }).catch(() => {});
  });
  window.addEventListener("pageshow", () => {
    if (state.session && state.session.user && state.session.user.is_anonymous && !guestOptedOut()) {
      startGuestTracking().catch(showGuestError);
    }
  });
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("online", () => { if (state.session) refreshData().catch(showError); });
})();
