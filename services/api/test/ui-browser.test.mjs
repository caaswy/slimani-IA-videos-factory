import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

test("English interface renders cleanly on mobile and desktop", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));

    const response = await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
    assert.equal(response.status(), 200);
    assert.equal(await page.locator("html").getAttribute("lang"), "en");
    assert.equal(await page.locator("html").getAttribute("dir"), "ltr");
    await page.getByRole("heading", { name: /turn your ideas into new videos/i }).waitFor();
    await page.getByLabel("Email address").waitFor();
    await page.getByLabel("Password").waitFor();
    await page.getByRole("button", { name: "Sign in" }).waitFor();
    await page.getByRole("button", { name: "Create account" }).waitFor();
    assert.equal(await page.locator("#workspace").isVisible(), false);

    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 800 });
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth
      }));
      assert.ok(dimensions.content <= dimensions.viewport,
        `Horizontal overflow at ${width}px: ${JSON.stringify(dimensions)}`);
    }

    const mobileButtonHeight = await page.getByRole("button", { name: "Sign in" }).evaluate(el => el.getBoundingClientRect().height);
    assert.ok(mobileButtonHeight >= 40, `Mobile sign-in button is too small: ${mobileButtonHeight}px`);

    await page.setViewportSize({ width: 1280, height: 900 });
    const desktopDimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth
    }));
    assert.ok(desktopDimensions.content <= desktopDimensions.viewport,
      `Desktop horizontal overflow: ${JSON.stringify(desktopDimensions)}`);

    const health = await page.request.get("http://127.0.0.1:8080/api/health");
    assert.equal(health.status(), 200);
    assert.equal((await health.json()).status, "ok");
    assert.deepEqual(pageErrors, [], "The page should not throw JavaScript runtime errors");
  } finally {
    await browser.close();
  }
});
