import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const baseURL = process.env.BASE_URL;
if (!baseURL) throw new Error("BASE_URL is required for the isolated PR browser audit.");

test("PR source build renders and remains usable at mobile, tablet, and desktop widths", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    if (!window.supabase) {
      window.supabase = { createClient: () => ({ auth: {} }) };
    }
  });

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(baseURL, { waitUntil: "domcontentloaded" });
  await expect(page).toHaveTitle(/Sentinel AI/);
  await expect(page.locator(".site-header .logo-mark img")).toHaveAttribute("src", "/public/favicon.svg");
  await expect(page.locator("main")).toBeVisible();
  await expect(page.locator("#scanner")).toBeAttached();
  await expect(page.locator("#monitoring")).toBeAttached();
  await expect(page.locator('link[href*="sentinel-dashboard.css"]')).toHaveAttribute("href", /sentinel-dashboard\.css\?v=\d{8}-[a-z0-9-]+-\d+$/);
  await expect(page.locator("#command-center")).toBeVisible();
  await expect(page.locator("#commandCenterTitle")).toContainText("Cyber Defense Command Center");
  await expect(page.locator(".command-globe-wrap")).toHaveAttribute("aria-label", /not a live attack map/i);
  await expect(page.locator("#zeroMultiplierTitle")).toHaveCount(0);
  await expect(page.locator(".zero-multiplier-preview")).toHaveCount(0);
  await expect(page.locator("#commandCenterStatus")).toContainText("Preview Safe Mode");
  await expect(page.locator("#commandKevFeed")).toContainText("Protected Preview uses safe mode");
  await expect(page.locator("#commandHistorySummary")).toContainText("Scan history is unavailable in protected Preview");

  // Exercise the real mobile hamburger, keyboard dismissal, and Appearance control.
  await page.setViewportSize({ width: 390, height: 844 });
  const menuButton = page.locator(".menu-toggle");
  const navigation = page.locator("#main-navigation");
  await expect(menuButton).toBeVisible();
  const hamburgerStrokes = await menuButton.locator("> span").evaluateAll((nodes) =>
    nodes.map((node) => {
      const style = getComputedStyle(node);
      return { display: style.display, visibility: style.visibility, opacity: Number(style.opacity), height: parseFloat(style.height), width: parseFloat(style.width), background: style.backgroundColor };
    })
  );
  expect(hamburgerStrokes, "Mobile menu must render three visible hamburger strokes").toHaveLength(3);
  for (const stroke of hamburgerStrokes) {
    expect(stroke.display).not.toBe("none");
    expect(stroke.visibility).toBe("visible");
    expect(stroke.opacity).toBeGreaterThan(0);
    expect(stroke.height).toBeGreaterThanOrEqual(2);
    expect(stroke.width).toBeGreaterThanOrEqual(18);
    expect(stroke.background).not.toBe("rgba(0, 0, 0, 0)");
  }
  await expect(menuButton).toHaveAttribute("aria-expanded", "false");
  await menuButton.click();
  await expect(menuButton).toHaveAttribute("aria-expanded", "true");
  await expect(navigation).toBeVisible();
  const menuBounds = await navigation.boundingBox();
  expect(menuBounds, "Mobile navigation must occupy the full viewport").not.toBeNull();
  expect(menuBounds.x).toBe(0);
  expect(menuBounds.y).toBe(0);
  expect(Math.abs(menuBounds.width - 390)).toBeLessThanOrEqual(1);
  expect(Math.abs(menuBounds.height - 844)).toBeLessThanOrEqual(1);

  // Also verify a short landscape mobile viewport; the menu must not collapse
  // into the legacy header dropdown at narrow heights.
  await page.setViewportSize({ width: 800, height: 360 });
  const landscapeBounds = await navigation.boundingBox();
  expect(landscapeBounds, "Mobile navigation must fill a short landscape viewport").not.toBeNull();
  expect(landscapeBounds.x).toBe(0);
  expect(landscapeBounds.y).toBe(0);
  expect(Math.abs(landscapeBounds.width - 800)).toBeLessThanOrEqual(1);
  expect(Math.abs(landscapeBounds.height - 360)).toBeLessThanOrEqual(1);
  // Tablet widths used to fall back to an intrinsic-height dropdown below the header.
  // The open navigation must remain a full-screen overlay and scroll internally there too.
  await page.setViewportSize({ width: 900, height: 600 });
  // Crossing the tablet breakpoint may intentionally close the mobile drawer;
  // reopen it at the new width before measuring the tablet overlay.
  if ((await menuButton.getAttribute("aria-expanded")) !== "true") {
    await menuButton.click();
  }
  await expect(menuButton).toHaveAttribute("aria-expanded", "true");
  await expect(navigation).toBeVisible();
  const tabletBounds = await navigation.boundingBox();
  expect(tabletBounds, "Touch navigation must fill the tablet viewport").not.toBeNull();
  expect(tabletBounds.x).toBe(0);
  expect(tabletBounds.y).toBe(0);
  expect(Math.abs(tabletBounds.width - 900)).toBeLessThanOrEqual(1);
  expect(Math.abs(tabletBounds.height - 600)).toBeLessThanOrEqual(1);
  const tabletNavMetrics = await navigation.evaluate((element) => ({
    overflowY: getComputedStyle(element).overflowY,
    height: getComputedStyle(element).height,
    headerBackdrop: getComputedStyle(element.parentElement).backdropFilter,
  }));
  expect(tabletNavMetrics.overflowY).toBe("auto");
  expect(tabletNavMetrics.height).toBe("600px");
  expect(tabletNavMetrics.headerBackdrop).toBe("none");

  await page.setViewportSize({ width: 390, height: 844 });
  const navStyles = await navigation.evaluate((element) => ({
    fontSize: getComputedStyle(element.querySelector(":scope > a")).fontSize,
    fontWeight: getComputedStyle(element.querySelector(":scope > a")).fontWeight,
    headerBackdrop: getComputedStyle(element.parentElement).backdropFilter,
  }));
  expect(navStyles.fontSize).toBe("16px");
  expect(Number(navStyles.fontWeight)).toBeGreaterThanOrEqual(700);
  expect(navStyles.headerBackdrop).toBe("none");
  await page.keyboard.press("Escape");
  await expect(menuButton).toHaveAttribute("aria-expanded", "false");
  await expect(menuButton).toBeFocused();
  await menuButton.click();
  await expect(navigation).toBeVisible();
  await expect(navigation.locator(".nav-account-panel")).toBeVisible();
  await expect(navigation.locator("#themeToggle")).toBeVisible();
  await navigation.locator("#themeToggle").click();
  await expect(page.locator("body")).toHaveAttribute("data-theme", "light");
  await menuButton.click();
  await expect(menuButton).toHaveAttribute("aria-expanded", "false");
  await expect(navigation).toBeHidden();
  await expect(page.locator("#research")).toBeAttached();
  await expect(page.locator("#authStatus")).toContainText("Preview Safe Mode");
  await expect(page.locator(".preview-safe-mode-banner")).toBeVisible();
  await expect(page.locator("#authForm")).toBeHidden();
  await expect(page.locator("#monitoring")).toBeAttached();

  // Cover both sides of the 1100px touch-first breakpoint, including awkward tablet/WebView widths.
  for (const width of [360, 390, 520, 760, 761, 768, 820, 821, 980, 1024, 1100, 1101, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      bodyPaddingLeft: getComputedStyle(document.body).paddingLeft,
      menuDisplay: getComputedStyle(document.querySelector(".menu-toggle")).display,
      navigationDisplay: getComputedStyle(document.querySelector("#main-navigation")).display,
      centerColumns: getComputedStyle(document.querySelector(".dashboard-panels")).gridTemplateColumns
    }));
    expect(layout.document, "Unexpected horizontal overflow at viewport width " + width)
      .toBeLessThanOrEqual(layout.viewport + 1);
    if (width <= 760) {
      expect(layout.bodyPaddingLeft, "Mobile layout must not reserve desktop sidebar space at " + width).toBe("0px");
      expect(layout.menuDisplay, "Mobile navigation button must be available at " + width).not.toBe("none");
      expect(layout.navigationDisplay, "Navigation must stay collapsed until opened at " + width).toBe("none");
      expect(layout.centerColumns.trim().split(/\s+/), "Mobile dashboard panels must stack at " + width).toHaveLength(1);
    } else if (width <= 1100) {
      expect(layout.bodyPaddingLeft, "Tablet layout must not reserve desktop sidebar space at " + width).toBe("0px");
      expect(layout.menuDisplay, "Tablet touch navigation button must be available at " + width).not.toBe("none");
      expect(layout.navigationDisplay, "Tablet navigation must stay collapsed until opened at " + width).toBe("none");
      expect(layout.centerColumns.trim().split(/\s+/), "Tablet dashboard must use two balanced columns at " + width).toHaveLength(2);
    } else {
      expect(layout.bodyPaddingLeft, "Desktop layout must reserve the sidebar at " + width).toBe("246px");
      expect(layout.menuDisplay, "Desktop must use the persistent navigation rail at " + width).toBe("none");
      expect(layout.navigationDisplay, "Desktop navigation rail must be visible at " + width).not.toBe("none");
      expect(layout.centerColumns.trim().split(/\s+/), "Desktop dashboard must use its three-column workspace at " + width).toHaveLength(3);
    }
  }

  const scannerLink = page.locator('#home a.btn.primary[href="#scanner"]');
  await expect(scannerLink).toBeVisible();
  await scannerLink.focus();
  await expect(scannerLink).toBeFocused();
  await scannerLink.press("Enter");
  await expect(page).toHaveURL(/#scanner$/);

  expect(pageErrors).toEqual([]);
});

test("PR source build serves canonical metadata from the configured Production origin", async ({ request }) => {
  const expectedOrigin = "https://project-3jyda.vercel.app";
  const robots = await request.get(baseURL + "/robots.txt");
  const sitemap = await request.get(baseURL + "/sitemap.xml");
  const security = await request.get(baseURL + "/.well-known/security.txt");

  expect(robots.status()).toBe(200);
  expect(sitemap.status()).toBe(200);
  expect(security.status()).toBe(200);
  expect(await robots.text()).toContain("Sitemap: " + expectedOrigin + "/sitemap.xml");
  expect(await sitemap.text()).toContain("<loc>" + expectedOrigin + "/</loc>");
  expect(await security.text()).toContain("Canonical: " + expectedOrigin + "/.well-known/security.txt");
  expect(security.headers()["x-robots-tag"]).toContain("noindex");
});

test("PR source build meets the critical WCAG accessibility checks", async ({ page }) => {
  await page.addInitScript(() => {
    if (!window.supabase) {
      window.supabase = { createClient: () => ({ auth: {} }) };
    }
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(baseURL, { waitUntil: "domcontentloaded" });

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  const critical = results.violations.filter((violation) => violation.impact === "critical");
  console.log("Axe accessibility findings:", JSON.stringify(
    results.violations.map(({ id, impact, nodes }) => ({
      id,
      impact,
      affectedElements: nodes.length
    }))
  ));
  expect(critical).toEqual([]);
});


test("electric S monograms render with motion and workspace search routes sections", async ({ page }) => {
  await page.addInitScript(() => {
    if (!window.supabase) window.supabase = { createClient: () => ({ auth: {} }) };
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(baseURL, { waitUntil: "domcontentloaded" });

  for (const selector of [".tool-icon", ".dashboard-panel-icon", ".quick-tool-icon"]) {
    const icon = page.locator(selector).first();
    await expect(icon).toBeVisible();
    const style = await icon.evaluate((element) => {
      const pseudo = getComputedStyle(element, "::before");
      return { content: pseudo.content, fontSize: parseFloat(pseudo.fontSize), animation: pseudo.animationName };
    });
    expect(style.content).toBe('"S"');
    expect(style.fontSize).toBeLessThanOrEqual(20);
    expect(style.animation).toBe("sentinelSOrbit");
  }

  const search = page.locator("#workspaceSearch");
  await search.fill("monitor");
  await search.press("Enter");
  await expect(page).toHaveURL(/#monitoring$/);
});

test("main navigation marks the selected section after a menu link is followed", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(baseURL, { waitUntil: "domcontentloaded" });

  const navigation = page.locator("#main-navigation");
  const menuButton = page.locator(".menu-toggle");
  await expect(navigation.locator('a[href="#home"]')).toHaveAttribute("aria-current", "page");

  await menuButton.click();
  await expect(navigation).toBeVisible();
  await navigation.locator('a[href="#analytics"]').click();

  await expect(page).toHaveURL(/#analytics$/);
  await expect(navigation.locator('a[href="#analytics"]')).toHaveAttribute("aria-current", "page");
  await expect(navigation.locator('a[href="#home"]')).not.toHaveAttribute("aria-current");
});
