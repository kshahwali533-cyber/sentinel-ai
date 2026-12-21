import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const html = read("../index.html");
const manifest = JSON.parse(read("../manifest.webmanifest"));
const worker = read("../sw.js");
const install = read("../pwa.js");
const css = read("../sentinel.css");

test("PWA manifest declares standalone app and root scope", () => {
  assert.equal(manifest.id, "/");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.display, "standalone");
  assert.ok(manifest.icons.some(icon => icon.src === "/public/favicon.svg"));
  assert.ok(manifest.icons.some(icon =>
    icon.purpose === "any" && icon.sizes.includes("192x192") && icon.sizes.includes("512x512")
  ), "the manifest must provide scalable 192px and 512px application icons");
  assert.ok(manifest.icons.some(icon =>
    icon.purpose === "maskable" && icon.sizes.includes("512x512") &&
    icon.src === "/public/pwa-icon-maskable.svg"
  ), "Android launchers need a dedicated mask-safe icon");
  assert.equal(manifest.background_color, "#07111f");
  assert.equal(manifest.theme_color, "#07111f");
  assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/);
});
test("install promotion appears automatically when the browser signals eligibility", () => {
  assert.doesNotMatch(html, /id="installAppButton"/);
  assert.match(html, /<script defer src="\/pwa\.js"><\/script>/);
  assert.match(install, /beforeinstallprompt/);
  assert.match(install, /event\.preventDefault\(\)/);
  assert.match(install, /showPromo\(\)/);
  assert.doesNotMatch(install, /createElement\(["']style["']\)/,
    "the install prompt must not inject an inline style element under the enforced CSP");
  assert.doesNotMatch(install, /style\.textContent/,
    "install prompt styles must live in the same-origin stylesheet");
  assert.match(css, /\.sentinel-install-promo/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(html, /sentinel\.css\?v=20261220-pwa-csp-1/);
  assert.match(worker, /sentinel\.css\?v=20261220-pwa-csp-1/);
  assert.match(worker, /sentinel-ai-shell-v7-electric-dashboard/);
  assert.match(worker, /\/public\/pwa-icon\.svg/);
  assert.match(worker, /\/public\/pwa-icon-maskable\.svg/);
  assert.match(install, /Install Sentinel AI/);
  assert.match(install, /Install Sentinel AI on your phone or computer/);
  assert.match(install, />Not now<\/button>/);
  assert.doesNotMatch(install, /[\u0600-\u06FF]/, "install prompt copy must remain English");
  assert.match(install, /promptEvent\.prompt\(\)/);
  assert.match(install, /appinstalled/);
  assert.match(install, /sentinel-install-dismissed-until/);
  assert.match(install, /navigator\.serviceWorker\.register/);
});
test("offline worker bypasses private APIs and supports offline app shell", () => {
  assert.match(worker, /request\.method !== "GET"/);
  assert.match(worker, /Only the explicitly listed static app-shell files may be cached/);
  assert.match(worker, /!APP_SHELL_PATHS\.has\(url\.pathname\)/);
  assert.match(worker, /url\.pathname === "\/"/);
  assert.match(worker, /request\.mode === "navigate"/);
  assert.match(worker, /caches\.match\("\/"\)/);
});
