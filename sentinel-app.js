"use strict";


/* =========================
   SUPABASE CONFIGURATION
========================= */

const IS_PREVIEW_SAFE_MODE =
  window.SENTINEL_RUNTIME_CONFIG?.isProduction !== true;

const SUPABASE_URL = IS_PREVIEW_SAFE_MODE
  ? "https://preview-disabled.invalid"
  : (window.SENTINEL_RUNTIME_CONFIG?.supabaseUrl || "https://vceqmqwszvisvxxbgbfs.supabase.co");

const SUPABASE_PUBLISHABLE_KEY =
  window.SENTINEL_RUNTIME_CONFIG?.supabasePublishableKey ||
  "sb_publishable_t4A5zMUDFmPY4Q7bJA0tBA_nrCfe2RC"
;

function createSameOriginSupabaseFetch() {
  const supabaseOrigin = new URL(SUPABASE_URL).origin;
  const proxyPrefix = `${window.location.origin}/__sentinel-supabase`;

  return (input, init) => {
    const inputUrl = input instanceof Request ? input.url : String(input);
    let requestUrl;

    try {
      requestUrl = new URL(inputUrl, window.location.origin);
    } catch {
      return window.fetch(input, init);
    }

    if (requestUrl.origin !== supabaseOrigin) {
      return window.fetch(input, init);
    }

    const proxiedUrl =
      `${proxyPrefix}${requestUrl.pathname}${requestUrl.search}`;

    if (input instanceof Request) {
      return window.fetch(new Request(proxiedUrl, input), init);
    }

    return window.fetch(proxiedUrl, init);
  };
}

const supabaseClient =
  window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
      global: {
        fetch: createSameOriginSupabaseFetch()
      }
    }
  );

if (IS_PREVIEW_SAFE_MODE) {
  const safetyNotice = document.createElement("div");
  safetyNotice.setAttribute("role", "status");
  safetyNotice.textContent =
    "Preview Safe Mode: live account data and database actions are disabled here. Production is unchanged.";
  safetyNotice.className = "preview-safe-mode-banner";
  document.addEventListener("DOMContentLoaded", () => {
    document.body.prepend(safetyNotice);
  }, { once: true });
}

