import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

test("Arabic RTL interface renders cleanly on mobile and desktop", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));

    const response = await page.goto("http://127.0.0.1:8080/", { waitUntil: "networkidle" });
    assert.equal(response.status(), 200);
    assert.equal(await page.locator("html").getAttribute("lang"), "ar");
    assert.equal(await page.locator("html").getAttribute("dir"), "rtl");
    await page.getByRole("heading", { name: /حوّل فكرتك إلى فيديو جديد/ }).waitFor();
    await page.getByLabel("البريد الإلكتروني").waitFor();
    await page.getByLabel("كلمة المرور").waitFor();
    await page.getByRole("button", { name: "تسجيل الدخول" }).waitFor();
    await page.getByRole("button", { name: "إنشاء حساب جديد" }).waitFor();
    const mobileButtonHeight = await page.getByRole("button", { name: "تسجيل الدخول" }).evaluate(el => el.getBoundingClientRect().height);
    assert.ok(mobileButtonHeight >= 40, `Mobile sign-in button is too small: ${mobileButtonHeight}px`);
    assert.equal(await page.locator("#workspace").isVisible(), false);

    mkdirSync("artifacts", { recursive: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: "artifacts/mobile-home.png", fullPage: true });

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

    await page.getByLabel("البريد الإلكتروني").fill("tester@example.com");
    await page.getByLabel("كلمة المرور").fill("test-password-123");
    await page.getByRole("button", { name: "تسجيل الدخول" }).click();
    await page.getByRole("heading", { name: "مشاريعي" }).waitFor();
    await page.getByLabel("اسم المشروع").fill("Browser smoke test project");
    await page.getByLabel("موضوع الفيديو بالتفصيل").fill("A short educational video about ocean life.");
    await page.getByRole("button", { name: /إنشاء المشروع/i }).click();
    await page.getByRole("heading", { name: "Browser smoke test project" }).waitFor();
    await page.screenshot({ path: "artifacts/mobile-workspace.png", fullPage: true });
    const sourceFileInput = page.getByLabel("اختر الفيديو المرجعي للمشروع Browser smoke test project");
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
