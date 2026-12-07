const ASSET_URL =
  "https://github.com/gsaikiran11/GIS/releases/download/Cadastral_AP/APSAC_AP_Cadastrals.pmtiles";
const APP_ORIGIN = "https://gsaikiran11.github.io";

const ALLOWED_METHODS = "GET, HEAD, OPTIONS";
const ALLOWED_HEADERS =
  "Range, If-Range, If-None-Match, If-Modified-Since";
const EXPOSED_HEADERS =
  "Accept-Ranges, Content-Range, Content-Length, ETag, Last-Modified";

export default {
  async fetch(request) {
    const origin = request.headers.get("Origin");

    if (origin !== APP_ORIGIN) {
      return new Response("Origin not allowed", { status: 403 });
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": APP_ORIGIN,
          "Access-Control-Allow-Methods": ALLOWED_METHODS,
          "Access-Control-Allow-Headers": ALLOWED_HEADERS,
          "Access-Control-Max-Age": "86400",
          Vary: "Origin",
        },
      });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { Allow: "GET, HEAD, OPTIONS" },
      });
    }

    const headers = new Headers();
    for (const name of [
      "Range",
      "If-Range",
      "If-None-Match",
      "If-Modified-Since",
    ]) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }

    let upstream;
    try {
      upstream = await fetch(ASSET_URL, {
        method: request.method,
        headers,
        redirect: "follow",
      });
    } catch {
      return new Response("Could not fetch the PMTiles asset", {
        status: 502,
        headers: {
          "Access-Control-Allow-Origin": APP_ORIGIN,
          Vary: "Origin",
        },
      });
    }

    const responseHeaders = new Headers(upstream.headers);
    responseHeaders.set("Access-Control-Allow-Origin", APP_ORIGIN);
    responseHeaders.set("Access-Control-Expose-Headers", EXPOSED_HEADERS);
    responseHeaders.append("Vary", "Origin");

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  },
};
