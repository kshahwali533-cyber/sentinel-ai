import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const baseURL = process.env.BASE_URL;
if (!baseURL) throw new Error("BASE_URL is required for the Preview browser audit.");

test("Preview renders and remains usable at mobile, tablet, and desktop widths", async ({ page }) => {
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
  await expect(page.locator("main")).toBeVisible();
  await expect(page.locator("#scanner")).toBeAttached();
  await expect(page.locator("#monitoring")).toBeAttached();

  // Exercise the real mobile hamburger and the visible Appearance control.
  await page.setViewportSize({ width: 390, height: 844 });
  const menuButton = page.locator(".menu-toggle");
  const navigation = page.locator("#main-navigation");
  await expect(menuButton).toBeVisible();
  await expect(menuButton).toHaveAttribute("aria-expanded", "false");
  await menuButton.click();
  await expect(menuButton).toHaveAttribute("aria-expanded", "true");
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

  for (const width of [360, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(100);
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth
    }));
    expect(
      dimensions.document,
      "Unexpected horizontal overflow at viewport width " + width
    ).toBeLessThanOrEqual(dimensions.viewport + 1);
  }

  const scannerLink = page.locator('a[href="#scanner"]').first();
  await scannerLink.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#scanner$/);

  expect(pageErrors).toEqual([]);
});

test("Preview serves canonical metadata from the configured Production origin", async ({ request }) => {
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

test("Preview meets the critical WCAG accessibility checks", async ({ page }) => {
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
