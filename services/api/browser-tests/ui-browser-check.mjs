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
    const mobileButtonHeight = await page.getByRole("button", { name: "Sign in" }).evaluate(el => el.getBoundingClientRect().height);
    assert.ok(mobileButtonHeight >= 40, `Mobile sign-in button is too small: ${mobileButtonHeight}px`);
    assert.equal(await page.locator("#workspace").isVisible(), false);

    // Exercise the signed-in project creation flow against deterministic API fixtures.
    let projects = [];
    await page.route("**/api/**", async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.pathname === "/api/auth/login" && request.method() === "POST") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
          accessToken: "browser-test-token",
          user: { id: "test-user", email: "tester@example.com" }
        }) });
      }
      if (url.pathname === "/api/projects" && request.method() === "GET") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ projects }) });
      }
      if (url.pathname === "/api/projects" && request.method() === "POST") {
        const body = request.postDataJSON();
        const project = {
          id: "browser-test-project",
          title: body.title,
          status: "draft",
          durationSeconds: body.durationSeconds,
          createdAt: "2026-12-27T00:00:00.000Z"
        };
        projects = [project];
        return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ project }) });
      }
      if (url.pathname === "/api/projects/browser-test-project/production-jobs") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ jobs: [] }) });
      }
      if (url.pathname === "/api/projects/browser-test-project/source-videos") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ sourceVideos: [] }) });
      }
      return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ message: "Unexpected browser-test API request" }) });
    });

    await page.getByLabel("Email address").fill("tester@example.com");
    await page.getByLabel("Password").fill("test-password-123");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: "My projects" }).waitFor();
    await page.getByLabel("Project name").fill("Browser smoke test project");
    await page.getByRole("button", { name: /create a project/i }).click();
    await page.getByRole("heading", { name: "Browser smoke test project" }).waitFor();
    const sourceFileInput = page.getByLabel("Choose source video for Browser smoke test project");
    const acceptedVideoTypes = await sourceFileInput.getAttribute("accept");
    assert.match(acceptedVideoTypes, /video\/mp4/);
    assert.match(acceptedVideoTypes, /video\/webm/);
    assert.match(acceptedVideoTypes, /video\/quicktime/);
    assert.match(acceptedVideoTypes, /video\/3gpp/);
    assert.doesNotMatch(acceptedVideoTypes, /\*\/\*/);

    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 800 });
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth
      }));
      assert.ok(dimensions.content <= dimensions.viewport,
        `Horizontal overflow at ${width}px: ${JSON.stringify(dimensions)}`);
    }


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
