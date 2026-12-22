/* Kazi Safi API client. Uses same-origin /api by default; configure API_BASE_URL for Render. */
(function () {
  "use strict";
  const config = window.KS_CONFIG || {};
  const base = String(config.API_BASE_URL || "/api").replace(/\/$/, "");
  let csrfToken = null;

  async function request(path, options = {}) {
    const headers = new Headers(options.headers || {});
    const method = String(options.method || "GET").toUpperCase();
    if (options.body !== undefined && !(options.body instanceof FormData)) headers.set("Content-Type", "application/json");
    if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
      const match = document.cookie.match(/(?:^|; )kazi_csrf=([^;]+)/);
      const token = csrfToken || (match ? decodeURIComponent(match[1]) : "");
      if (token) headers.set("X-CSRF-Token", token);
    }
    const response = await fetch(base + path, {
      ...options, headers, credentials: "include",
      body: options.body !== undefined && !(options.body instanceof FormData) && typeof options.body !== "string"
        ? JSON.stringify(options.body) : options.body
    });
    const type = response.headers.get("content-type") || "";
    const payload = type.includes("application/json") ? await response.json() : await response.text();
    if (!response.ok) {
      const error = new Error(payload && payload.message ? payload.message : "Request failed (" + response.status + ").");
      error.status = response.status;
      error.payload = payload;
      throw error;
    }
    return payload;
  }

  window.KS_API = Object.freeze({
    base,
    request,
    get: (path) => request(path),
    post: (path, body) => request(path, { method: "POST", body }),
    put: (path, body) => request(path, { method: "PUT", body }),
    patch: (path, body) => request(path, { method: "PATCH", body }),
    delete: (path) => request(path, { method: "DELETE" }),
    setCsrfToken: (value) => { csrfToken = value || null; }
  });
})();
