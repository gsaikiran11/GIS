/* =====================================================================
   TEAM TRACKER — shared, consent-based team locations for Web Map Survey
   Requires the Supabase schema in ../supabase/team-tracker.sql.
   ===================================================================== */
(function () {
  "use strict";

  if (window.TeamTrackerTool && window.TeamTrackerTool.initialized) return;

  const APP = "wms-team-tracker";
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
    supabase: null,
    authInitPromise: null,
    session: null,
    profile: null,
    privatePeople: [],
    team: null,
    people: [],
    teams: [],
    locations: [],
    layer: null,
    source: null,
    watchId: null,
    lastSentAt: 0,
    inviteCode: "",
    realtime: null,
    refreshTimer: null,
    pollTimer: null,
    status: "",
    statusKind: "info"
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
    .wtt-h{font-size:18px;line-height:1.25;margin:2px 0 7px}.wtt-muted{color:#64748b;font-size:13px}.wtt-label{display:block;font-size:12px;font-weight:650;margin:12px 0 5px;color:#344256}.wtt-input{width:100%;min-height:42px;border:1px solid #cbd5e1;border-radius:9px;padding:9px 11px;font:inherit;background:#fff;color:#172033}.wtt-row{display:flex;gap:9px}.wtt-row>*{flex:1;min-width:0}.wtt-btn{width:100%;min-height:42px;border:0;border-radius:9px;padding:10px 13px;margin-top:11px;background:#155eef;color:#fff;font:650 14px system-ui,sans-serif;cursor:pointer}.wtt-btn:hover{background:#124fca}.wtt-btn:disabled{opacity:.55;cursor:wait}.wtt-btn.secondary{background:#edf2f7;color:#253248}.wtt-btn.danger{background:#b42318}.wtt-link{border:0;background:transparent;color:#155eef;font:600 13px system-ui,sans-serif;cursor:pointer;padding:12px 4px}.wtt-role-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:18px 0}.wtt-role{border:1px solid #d5dce7;background:#fff;border-radius:12px;padding:14px 12px;text-align:left;cursor:pointer;color:#172033}.wtt-role:hover{border-color:#155eef;background:#f8fbff}.wtt-role strong{display:block;font-size:14px;margin-bottom:4px}.wtt-role span{color:#64748b;font-size:12px}
    .wtt-card{border:1px solid #e1e7ef;border-radius:12px;padding:13px;margin:12px 0;background:#fff}.wtt-card h3{font-size:14px;margin:0 0 5px}.wtt-inline{display:flex;align-items:center;justify-content:space-between;gap:10px}.wtt-chip{display:inline-flex;align-items:center;border-radius:999px;padding:4px 9px;font-size:11px;font-weight:700;background:#eaf2ff;color:#1849a9}.wtt-chip.ok{background:#dcfae6;color:#067647}.wtt-chip.warn{background:#fff4e5;color:#b54708}.wtt-person{display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #eef1f4}.wtt-person:last-child{border-bottom:0}.wtt-avatar{width:34px;height:34px;flex:none;border-radius:50%;display:grid;place-items:center;background:#e8efff;color:#194185;font-weight:750}.wtt-person-main{flex:1;min-width:0}.wtt-person-name{font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wtt-person-meta{font-size:11px;color:#64748b}.wtt-person-action{border:0;border-radius:7px;background:#fff0ef;color:#b42318;padding:7px 8px;cursor:pointer;font-size:11px}.wtt-switch{display:flex;align-items:center;gap:10px}.wtt-switch input{width:18px;height:18px;accent-color:#155eef}.wtt-code{font:700 18px ui-monospace,SFMono-Regular,Consolas,monospace;letter-spacing:.12em;word-break:break-all;color:#153e75}.wtt-divider{border:0;border-top:1px solid #e5eaf0;margin:16px 0}.wtt-note{font-size:12px;color:#667085;line-height:1.5}.wtt-count{font-size:12px;color:#475467;margin:10px 0}
    @media(max-width:560px){#${APP}-panel{right:0;top:auto;bottom:0;width:100%;height:min(82dvh,720px);max-height:calc(100dvh - 8px);border-radius:16px 16px 0 0}#${APP}-button{right:12px;bottom:205px}}
  `;
  document.head.appendChild(style);
  panel.innerHTML = '<header class="wtt-head"><div class="wtt-brand"><div class="wtt-title">Team Tracker</div><div class="wtt-subtitle">Consent-based team location sharing</div></div><button type="button" class="wtt-close" data-action="close" aria-label="Close Team Tracker">×</button></header><main class="wtt-body"></main><footer class="wtt-footer">Sharing is visible and can be stopped at any time.</footer>';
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
  if (window.supabase && window.supabase.createClient) initializeAuth();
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
    state.status = message || "";
    state.statusKind = kind || "info";
    if (state.open) render();
  }

  function showError(error) {
    console.error("[Team Tracker]", error);
    const message = error && error.message ? error.message : String(error || "Something went wrong.");
    setStatus(message.replace(/^.*\|/, "").trim(), "error");
  }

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
        state.session = session;
        if (!session) {
          stopWatcher();
          clearRealtime();
          window.clearInterval(state.pollTimer);
          state.pollTimer = null;
          state.profile = null;
          state.team = null;
          state.people = [];
          state.locations = [];
          state.screen = "welcome";
          drawLocations();
          render();
        } else if (["SIGNED_IN", "TOKEN_REFRESHED", "PASSWORD_RECOVERY"].includes(event)) {
          if (event === "PASSWORD_RECOVERY") state.screen = "reset-password";
          window.setTimeout(() => {
            if (event === "PASSWORD_RECOVERY") render();
            else connectUser().catch(showError);
          }, 0);
        }
      });
      if (state.session) await connectUser();
      else { state.screen = "welcome"; render(); }
    })();
    try { return await state.authInitPromise; }
    catch (error) { state.authInitPromise = null; throw error; }
  }

  async function connectUser() {
    const { data, error } = await state.supabase.from("team_tracker_profiles")
      .select("user_id,display_name,account_role,team_id,sharing_enabled,suspended_at")
      .eq("user_id", state.session.user.id).maybeSingle();
    if (error) throw error;
    if (!data || data.suspended_at) {
      await state.supabase.auth.signOut();
      throw new Error("This account is suspended or unavailable. Contact the master admin.");
    }
    state.profile = data;
    const privateProfile = await state.supabase.from("team_tracker_private_profiles")
      .select("phone").eq("user_id", state.session.user.id).single();
    if (privateProfile.error) throw privateProfile.error;
    state.profile.phone = privateProfile.data.phone;
    state.profile.email = privateProfile.data.email;
    state.screen = data.account_role === "member" && !data.team_id ? "setup" : "dashboard";
    await refreshData();
    subscribeRealtime();
    startPoller();
    if (data.sharing_enabled) startLocationWatch(false);
    render();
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
    if (state.profile.account_role === "master_admin") {
      teamResultIndex = requests.length;
      requests.push(client.from("team_tracker_teams").select("id,name,admin_id,created_at").order("name"));
      privatePeopleIndex = requests.length;
      requests.push(client.from("team_tracker_private_profiles").select("user_id,email,phone").order("email"));
    } else if (state.profile.team_id) {
      teamResultIndex = requests.length;
      requests.push(client.from("team_tracker_teams").select("id,name,admin_id,created_at").eq("id", state.profile.team_id).maybeSingle());
    }
    const results = await Promise.all(requests);
    results.forEach(result => { if (result.error) throw result.error; });
    state.people = results[0].data || [];
    state.locations = results[1].data || [];
    state.team = teamResultIndex >= 0 && state.profile.account_role !== "master_admin" ? results[teamResultIndex].data : null;
    state.teams = teamResultIndex >= 0 && state.profile.account_role === "master_admin" ? results[teamResultIndex].data || [] : (state.team ? [state.team] : []);
    state.privatePeople = privatePeopleIndex >= 0 ? results[privatePeopleIndex].data || [] : [];
    drawLocations();
    render();
    return state.people.length;
  }

  function subscribeRealtime() {
    clearRealtime();
    if (!state.supabase || !state.session) return;
    state.realtime = state.supabase.channel("team-tracker-locations-" + state.session.user.id)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "team_tracker_locations" }, handleLocationChange)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "team_tracker_locations" }, handleLocationChange)
      .subscribe();
  }

  function handleLocationChange() {
        window.clearTimeout(state.refreshTimer);
        state.refreshTimer = window.setTimeout(() => refreshData().catch(showError), 400);
  }

  function startPoller() {
    if (state.pollTimer || !state.session) return;
    // Realtime INSERT/UPDATE events are RLS checked. Periodic refresh also
    // observes opt-out deletions, which Supabase does not authorize per row.
    state.pollTimer = window.setInterval(() => {
      if (state.session) refreshData().catch(showError);
    }, 30000);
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
      if (!person || person.suspended_at || !person.sharing_enabled || !HELPERS.isFreshLocation(location.recorded_at)) return;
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
      html += '<h2 class="wtt-h">Team location, with consent</h2><p class="wtt-muted">Create an account or sign in to open your team map.</p><button class="wtt-btn" data-action="start">Continue</button>';
    } else if (!state.session) {
      html += renderAuth();
    } else if (state.screen === "setup") {
      html += renderSetup();
    } else {
      html += renderDashboard();
    }
    body.innerHTML = html;
    if (state.busy) body.querySelectorAll("button").forEach(control => { control.disabled = true; });
  }

  function renderAuth() {
    if (state.screen === "welcome" || state.screen === "role-choice") return '<h2 class="wtt-h">Choose your role</h2><p class="wtt-muted">Select how you will use Team Tracker.</p><div class="wtt-role-grid"><button class="wtt-role" data-action="role" data-role="admin"><strong>Admin</strong><span>Create and manage a team</span></button><button class="wtt-role" data-action="role" data-role="member"><strong>Member</strong><span>Join with an invite code</span></button></div>' + (state.screen === "welcome" ? '<p class="wtt-note">Already registered? Sign in to continue.</p><button class="wtt-btn secondary" data-action="login">Sign in</button>' : '<button class="wtt-link" data-action="login">Already have an account? Sign in</button>');
    if (state.screen === "register-form") return '<h2 class="wtt-h">Register as ' + (state.selectedRole === "admin" ? "Admin" : "Member") + '</h2><p class="wtt-muted">Enter your account and contact details.</p><form data-form="register"><label class="wtt-label">Full name<input class="wtt-input" name="display_name" autocomplete="name" maxlength="80" required></label><label class="wtt-label">Email address<input class="wtt-input" name="email" type="email" autocomplete="email" maxlength="254" required></label><label class="wtt-label">Mobile number<input class="wtt-input" name="phone" type="tel" autocomplete="tel" maxlength="32" required></label><label class="wtt-label">Password<input class="wtt-input" name="password" type="password" autocomplete="new-password" minlength="10" required></label><p class="wtt-note">Use at least 10 characters. Email confirmation may be required by your Supabase settings.</p><button class="wtt-btn" type="submit">Register as ' + (state.selectedRole === "admin" ? "Admin" : "Member") + '</button></form><button class="wtt-link" data-action="role-choice">Back to role choice</button>';
    if (state.screen === "reset-password") return '<h2 class="wtt-h">Set a new password</h2><form data-form="reset-password"><label class="wtt-label">New password<input class="wtt-input" name="password" type="password" minlength="10" autocomplete="new-password" required></label><button class="wtt-btn" type="submit">Save new password</button></form>';
    return '<h2 class="wtt-h">Sign in</h2><p class="wtt-muted">Use the email and password for your Team Tracker account.</p><form data-form="login"><label class="wtt-label">Email address<input class="wtt-input" name="email" type="email" autocomplete="email" maxlength="254" required></label><label class="wtt-label">Password<input class="wtt-input" name="password" type="password" autocomplete="current-password" required></label><button class="wtt-btn" type="submit">Sign in</button></form><button class="wtt-link" data-action="register">Create an account</button><button class="wtt-link" data-action="forgot">Forgot password?</button>';
  }

  function renderSetup() {
    const requested = state.session.user.user_metadata && state.session.user.user_metadata.requested_role;
    if (state.screen === "adminSetup" || requested === "admin") return '<h2 class="wtt-h">Create your team</h2><p class="wtt-muted">Choose a team name. You can share its invite code with members.</p><form data-form="create-team"><label class="wtt-label">Team name<input class="wtt-input" name="team_name" minlength="2" maxlength="100" required></label><button class="wtt-btn" type="submit">Create team</button></form><button class="wtt-link" data-action="member-setup">I have an invite code</button>';
    return '<h2 class="wtt-h">Join a team</h2><p class="wtt-muted">Enter the invite code shared by your team admin.</p><form data-form="join-team"><label class="wtt-label">Invite code<input class="wtt-input" name="invite_code" autocomplete="off" autocapitalize="characters" minlength="8" maxlength="32" required></label><button class="wtt-btn" type="submit">Join team</button></form><button class="wtt-link" data-action="admin-setup">I am creating a team</button>';
  }

  function renderDashboard() {
    const profile = state.profile;
    const roleLabel = profile.account_role === "master_admin" ? "Master admin" : profile.account_role === "admin" ? "Admin" : "Member";
    let html = '<div class="wtt-inline"><div><h2 class="wtt-h">Welcome, ' + HELPERS.escapeHTML(profile.display_name) + '</h2><div class="wtt-muted">' + roleLabel + (state.team ? ' · ' + HELPERS.escapeHTML(state.team.name) : "") + '</div></div><span class="wtt-chip ' + (profile.sharing_enabled ? "ok" : "warn") + '">' + (profile.sharing_enabled ? "Sharing on" : "Sharing off") + '</span></div>';
    if (profile.account_role === "admin" && state.team) {
      html += '<div class="wtt-card"><div class="wtt-inline"><div><h3>Team invite</h3><div class="wtt-note">Rotate this code to invalidate the previous one.</div></div></div>';
      html += state.inviteCode ? '<p class="wtt-code">' + HELPERS.escapeHTML(state.inviteCode) + '</p><button class="wtt-btn secondary" data-action="copy-code">Copy code</button>' : '<button class="wtt-btn secondary" data-action="new-code">Generate invite code</button>';
      html += '</div>';
      html += '<div class="wtt-card"><div class="wtt-inline"><div><h3>Team settings</h3><div class="wtt-note">' + HELPERS.escapeHTML(state.team.name) + '</div></div><button class="wtt-btn secondary" data-action="rename-team">Rename</button></div></div>';
    }
    html += '<div class="wtt-card"><label class="wtt-switch"><input type="checkbox" data-action="sharing" ' + (profile.sharing_enabled ? "checked" : "") + '><span><strong>Share my location</strong><br><span class="wtt-note">Only while this app is open. Stop sharing at any time.</span></span></label>';
    const audience = profile.account_role === "admin"
      ? "The master admin can see your location. Members of your team cannot see an admin’s location."
      : profile.account_role === "master_admin"
        ? "Admins and members in your teams can see your location while sharing is on."
        : "Your team members and the master admin can see your location while sharing is on.";
    html += '<div class="wtt-note" style="margin:9px 0 0 28px">' + audience + '</div>';
    if (profile.sharing_enabled) html += '<div class="wtt-note" style="margin:9px 0 0 28px">Browser location permission is required. Your latest position is removed when you stop sharing.</div>';
    html += '</div>';
    if (profile.account_role === "master_admin") html += renderMasterPanel();
    else html += renderTeamPeople();
    if (state.source && state.source.getFeatures().length) html += '<button class="wtt-btn secondary" data-action="fit">Fit visible locations on map</button>';
    html += '<div class="wtt-row"><button class="wtt-btn secondary" data-action="refresh">Refresh map</button><button class="wtt-btn secondary" data-action="profile">My details</button></div><button class="wtt-link" data-action="signout">Sign out</button>';
    return html;
  }

  function renderTeamPeople() {
    const roster = state.people.filter(person => person.team_id === state.profile.team_id || person.account_role === "master_admin");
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
    let html = '<hr class="wtt-divider"><h3>Master admin · all accounts</h3><p class="wtt-note">Suspend or restore accounts. Suspension immediately stops location sharing.</p>';
    html += '<div class="wtt-card"><h3>Teams</h3>';
    if (!state.teams.length) html += '<p class="wtt-muted">No teams have been created yet.</p>';
    state.teams.forEach(team => {
      const admin = state.people.find(person => person.user_id === team.admin_id);
      const memberCount = state.people.filter(person => person.team_id === team.id).length;
      html += '<div class="wtt-person"><div class="wtt-person-main"><div class="wtt-person-name">' + HELPERS.escapeHTML(team.name) + '</div><div class="wtt-person-meta">' + HELPERS.escapeHTML(admin ? admin.display_name : "Admin unavailable") + ' · ' + memberCount + ' account(s)</div></div><button class="wtt-person-action" style="background:#edf2f7;color:#253248" data-action="rename-team" data-team="' + HELPERS.escapeHTML(team.id) + '">Rename</button></div>';
    });
    html += '</div>';
    const others = state.people.filter(person => person.user_id !== state.profile.user_id);
    if (!others.length) html += '<p class="wtt-muted">No other registered accounts yet.</p>';
    others.forEach(person => {
      const loc = state.locations.find(item => item.user_id === person.user_id && HELPERS.isFreshLocation(item.recorded_at));
      const teamName = state.people.find(p => p.team_id === person.team_id && p.account_role === "admin");
      const contact = state.privatePeople.find(item => item.user_id === person.user_id);
      const details = (person.account_role === "admin" ? "Admin" : "Member") + (teamName ? " · " + HELPERS.escapeHTML(teamName.display_name) + "’s team" : "") + (loc ? " · " + HELPERS.formatAge(loc.recorded_at) : " · No active location") + (contact && contact.email ? " · " + HELPERS.escapeHTML(contact.email) : "");
      html += '<div class="wtt-person"><div class="wtt-avatar">' + HELPERS.escapeHTML(String(person.display_name || "?").trim().slice(0, 1).toUpperCase()) + '</div><div class="wtt-person-main"><div class="wtt-person-name">' + HELPERS.escapeHTML(person.display_name) + '</div><div class="wtt-person-meta">' + details + '</div></div>';
      if (person.account_role !== "master_admin") html += '<button class="wtt-person-action" style="background:' + (person.suspended_at ? "#ecfdf3;color:#067647" : "#fff0ef;color:#b42318") + '" data-action="suspend-user" data-user="' + HELPERS.escapeHTML(person.user_id) + '" data-suspend="' + (!person.suspended_at) + '">' + (person.suspended_at ? "Restore" : "Suspend") + '</button>';
      if (person.account_role !== "master_admin") html += '<button class="wtt-person-action" style="background:#edf2f7;color:#253248;margin-left:4px" data-action="edit-user" data-user="' + HELPERS.escapeHTML(person.user_id) + '">Edit</button>';
      if (person.account_role !== "master_admin") html += '<button class="wtt-person-action" style="margin-left:4px" data-action="remove-user" data-user="' + HELPERS.escapeHTML(person.user_id) + '">Remove</button>';
      html += '</div>';
    });
    return html;
  }

  async function onPanelClick(event) {
    const control = event.target.closest("[data-action]");
    if (!control) return;
    const action = control.dataset.action;
    try {
      if (action === "close") closePanel();
      else if (action === "start") { state.screen = "welcome"; await initializeAuth(); }
      else if (action === "register") { state.screen = "role-choice"; state.selectedRole = "member"; render(); }
      else if (action === "login") { state.screen = "login"; render(); }
      else if (action === "role") { state.selectedRole = control.dataset.role === "admin" ? "admin" : "member"; state.screen = "register-form"; render(); }
      else if (action === "role-choice") { state.screen = "role-choice"; render(); }
      else if (action === "forgot") { await requestPasswordReset(); }
      else if (action === "admin-setup") { state.screen = "adminSetup"; render(); }
      else if (action === "member-setup") { state.screen = "memberSetup"; render(); }
      else if (action === "new-code") await rotateInvite();
      else if (action === "copy-code") await copyInvite();
      else if (action === "refresh") await refreshData();
      else if (action === "fit") fitLocations();
      else if (action === "signout") await state.supabase.auth.signOut();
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
    if (event.target.dataset.action === "sharing") {
      if (event.target.checked) await enableSharing();
      else await disableSharing();
    }
  }

  async function register(values) {
    const name = String(values.display_name || "").trim();
    const email = String(values.email || "").trim().toLowerCase();
    const phone = String(values.phone || "").trim();
    const password = String(values.password || "");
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
    const { data, error } = await state.supabase.auth.signInWithPassword({ email: String(values.email || "").trim().toLowerCase(), password: String(values.password || "") });
    if (error) throw error;
    state.session = data.session;
    await connectUser();
    setStatus("Signed in.", "success");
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
    try {
      await getCurrentPosition();
      const { error } = await state.supabase.rpc("team_tracker_set_sharing", { should_share: true });
      if (error) throw error;
      state.profile.sharing_enabled = true;
      startLocationWatch(true);
      setStatus("Location sharing is on. Your team can see your latest location.", "success");
      await refreshData();
    } catch (error) {
      const checkbox = panel.querySelector('[data-action="sharing"]');
      if (checkbox) checkbox.checked = false;
      showError(error);
    }
  }

  async function disableSharing() {
    stopWatcher();
    try {
      const { error } = await state.supabase.rpc("team_tracker_set_sharing", { should_share: false });
      if (error) throw error;
      state.profile.sharing_enabled = false;
      await refreshData();
      setStatus("Sharing stopped and your saved location was deleted.", "success");
    } catch (error) { showError(error); }
  }

  function getCurrentPosition() {
    return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 }));
  }

  function startLocationWatch(sendImmediately) {
    if (!navigator.geolocation || state.watchId !== null) return;
    state.watchId = navigator.geolocation.watchPosition(position => {
      const now = Date.now();
      if (!sendImmediately && now - state.lastSentAt < SEND_INTERVAL_MS) return;
      sendImmediately = false;
      state.lastSentAt = now;
      sendLocation(position).catch(showError);
    }, error => {
      const messages = { 1: "Location permission was denied. Allow it in browser settings to share.", 2: "Your device could not determine a location.", 3: "Location request timed out. The app will keep trying." };
      setStatus(messages[error.code] || "Location is temporarily unavailable.", "error");
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
  }

  function stopWatcher() {
    if (state.watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(state.watchId);
    state.watchId = null;
  }

  async function sendLocation(position) {
    if (!state.profile || !state.profile.sharing_enabled || !state.session) return;
    const coords = position.coords;
    if (!Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) return;
    const row = {
      user_id: state.session.user.id,
      team_id: state.profile.team_id,
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracy_m: Number.isFinite(coords.accuracy) ? Math.min(100000, Math.max(0, coords.accuracy)) : null,
      recorded_at: new Date().toISOString()
    };
    const { error } = await state.supabase.from("team_tracker_locations").upsert(row, { onConflict: "user_id" });
    if (error) throw error;
  }

  function setBusy(value) {
    state.busy = value;
    if (value) state.status = "Working…";
    render();
  }

  function onVisibilityChange() {
    if (document.visibilityState === "visible" && state.profile && state.profile.sharing_enabled && state.watchId === null) startLocationWatch(true);
  }
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("online", () => { if (state.session) refreshData().catch(showError); });
})();
