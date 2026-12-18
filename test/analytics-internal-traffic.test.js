import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";

const source = fs.readFileSync("sentinel-analytics.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");

function loadAnalytics(search = "", initialStorage = null) {
  const values = new Map(initialStorage || []);
  const calls = [];
  const listeners = [];
  const location = {
    href: "https://project-3jyda.vercel.app/" + search + "#scanner",
    pathname: "/",
    search,
    hash: "#scanner"
  };
  const window = {
    location,
    SENTINEL_RUNTIME_CONFIG: { isProduction: true },
    localStorage: {
      getItem(key) { return values.has(key) ? values.get(key) : null; },
      setItem(key, value) { values.set(key, String(value)); },
      removeItem(key) { values.delete(key); }
    },
    sessionStorage: {
      getItem() { return null; },
      setItem() {}
    },
    history: {
      replaceState(_state, _title, next) {
        const url = new URL(next, location.href);
        location.href = url.href;
        location.pathname = url.pathname;
        location.search = url.search;
        location.hash = url.hash;
      }
    },
    addEventListener(name, callback) { listeners.push([name, callback]); }
  };
  const document = {
    addEventListener(name, callback) { listeners.push([name, callback]); },
    querySelectorAll() { return []; }
  };
  const context = {
    window,
    document,
    URL,
    Set,
    Map,
    Date,
    JSON,
    console,
    fetch(...args) {
      calls.push(args);
      return Promise.resolve({ ok: true });
    }
  };
  vm.runInNewContext(source, context);
  return { window, values, calls, listeners };
}

test("internal traffic opt-in persists and removes its one-time URL parameter", () => {
  const { window, values } = loadAnalytics("?sentinel_internal=1&utm_source=test");
  assert.equal(values.get("sentinel-analytics-internal"), "1");
  assert.equal(window.location.search, "?utm_source=test");
  assert.equal(window.vaq.length, 1);
});

test("Vercel and Sentinel analytics both suppress the marked browser", () => {
  const { window, calls } = loadAnalytics("?sentinel_internal=1");
  const beforeSend = window.vaq[0][1];
  assert.equal(beforeSend({ url: "https://project-3jyda.vercel.app/" }), null);
  window.trackSentinelEvent("page_view");
  assert.equal(calls.length, 0);
});

test("normal visitors remain measurable and the opt-out can be reversed", () => {
  const normal = loadAnalytics();
  assert.deepEqual(normal.window.vaq[0][1]({ url: "https://project-3jyda.vercel.app/" }), {
    url: "https://project-3jyda.vercel.app/"
  });
  normal.window.trackSentinelEvent("page_view");
  assert.equal(normal.calls.length, 1, "normal visitor events remain measurable");

  const internal = loadAnalytics("", [["sentinel-analytics-internal", "1"]]);
  assert.equal(internal.window.vaq[0][1]({ url: "https://project-3jyda.vercel.app/" }), null);
  internal.window.trackSentinelEvent("page_view");
  assert.equal(internal.calls.length, 0, "stored internal preference suppresses custom events");

  const reset = loadAnalytics("?sentinel_internal=0", [["sentinel-analytics-internal", "1"]]);
  assert.equal(reset.values.has("sentinel-analytics-internal"), false);
  assert.notEqual(reset.window.vaq[0][1]({ url: "https://project-3jyda.vercel.app/" }), null);
  reset.window.trackSentinelEvent("page_view");
  assert.equal(reset.calls.length, 1, "opt-out restores event collection");
});

test("main navigation clicks are attributed to their destination feature", () => {
  const { listeners, calls } = loadAnalytics();
  const click = listeners.find(([name]) => name === "click")[1];
  const control = {
    tagName: "A",
    getAttribute(name) { return name === "href" ? "#scanner" : null; },
    closest() { return null; }
  };
  click({ target: { closest() { return control; } } });
  assert.equal(calls.length, 1);
  const payload = JSON.parse(calls[0][1].body);
  assert.equal(payload.event_name, "feature_action");
  assert.equal(payload.feature, "scanner");
  assert.equal(payload.action, "navigation");
});

test("feature controls are attributed to their containing section", () => {
  const { listeners, calls } = loadAnalytics();
  const click = listeners.find(([name]) => name === "click")[1];
  const section = { id: "challenge-hub" };
  const control = {
    tagName: "BUTTON",
    getAttribute() { return null; },
    closest(selector) { return selector === "section[id]" ? section : null; }
  };
  click({ target: { closest() { return control; } } });
  assert.equal(calls.length, 1);
  const payload = JSON.parse(calls[0][1].body);
  assert.equal(payload.event_name, "feature_action");
  assert.equal(payload.feature, "challenge-hub");
  assert.equal(payload.action, "button");
});

test("internal preference registration precedes Vercel insights and scripts remain external", () => {
  assert.ok(html.indexOf('src="/sentinel-analytics.js"') < html.indexOf('src="/_vercel/insights/script.js"'));
  assert.equal([...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>/gi)].length, 0);
  assert.match(source, /window\.va\("beforeSend"/);
});
