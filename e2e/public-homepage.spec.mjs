import { test, expect } from "@playwright/test";

const modes = [
  ["#gm-host", "HRA ONLINE"],
  ["#gm-solo", "PRO DVA HRÁČE"],
  ["#gm-join", "PŘIPOJIT SE"],
  ["#gm-map", "SLEPÁ MAPA"],
  ["#gm-draw", "KRESLENÍ"],
  ["#gm-anagram", "PŘESMYČKY"],
  ["#gm-bomb", "BOMBA"]
];

test("production game opens and exposes the expected game modes", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.stack || error.message));

  const response = await page.goto("/", { waitUntil: "domcontentloaded" });
  expect(response, "Netlify must return a document response").not.toBeNull();
  expect(response.status()).toBeLessThan(400);

  await expect(page).toHaveTitle(/UKAŽ, CO VÍŠ!/i);
  await expect(page.locator("#app")).toBeVisible();
  await expect(page.locator("#home-screen.active")).toBeVisible();

  // Navigation is local UI only: do not create rooms or write to production D1.
  await page.locator("#go-game-modes").click();
  await expect(page.locator("#game-modes-screen.active")).toBeVisible();

  for (const [selector, label] of modes) {
    const control = page.locator(selector);
    await expect(control, label).toBeVisible();
    await expect(control).toBeEnabled();
  }

  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport + 1);
  expect(pageErrors, "The page must not throw uncaught JavaScript errors").toEqual([]);
});

test("five independent mobile player views can open without creating game rooms", async ({ browser }) => {
  const contexts = [];
  const pageErrors = [];

  try {
    for (let player = 1; player <= 5; player += 1) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2
      });
      contexts.push(context);

      const page = await context.newPage();
      page.on("pageerror", error => pageErrors.push(`player-${player}: ${error.stack || error.message}`));

      const response = await page.goto("/", { waitUntil: "domcontentloaded" });
      expect(response, `Player ${player} should receive a document`).not.toBeNull();
      expect(response.status()).toBeLessThan(400);
      await expect(page.locator("#home-screen.active")).toBeVisible();
      await page.locator("#go-game-modes").click();
      await expect(page.locator("#game-modes-screen.active")).toBeVisible();
      await expect(page.locator("#gm-bomb")).toBeVisible();
    }
    expect(pageErrors).toEqual([]);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
