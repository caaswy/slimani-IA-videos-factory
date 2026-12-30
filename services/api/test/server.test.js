import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// API smoke tests use a temporary working directory so no user project data is touched.
test("API exposes health and project creation/list endpoints", async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "slimani-api-"));
  const previousDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = temp;
  try {
    const { server } = await import(`../src/server.js?test=${Date.now()}`);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    const base = `http://127.0.0.1:${address.port}`;
    try {
      const page = await fetch(`${base}/`);
      assert.equal(page.status, 200);
      const pageHtml = await page.text();
      assert.match(pageHtml, /إنشاء مشروع فيديو/);
      assert.match(pageHtml, /translatedTxtInput/);
      assert.match(pageHtml, /translatedLanguage/);

      const script = await fetch(`${base}/app.js`);
      assert.equal(script.status, 200);
      assert.match(script.headers.get("content-type"), /javascript/);

      const styles = await fetch(`${base}/styles.css`);
      assert.equal(styles.status, 200);
      assert.match(styles.headers.get("content-type"), /css/);

      const health = await fetch(`${base}/api/health`);
      assert.equal(health.status, 200);
      assert.equal((await health.json()).status, "ok");

      const wrongType = await fetch(`${base}/api/projects`, {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: "title=wrong-type"
      });
      assert.equal(wrongType.status, 415);

      const malformed = await fetch(`${base}/api/projects`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not-json"
      });
      assert.equal(malformed.status, 400);

      const oversized = await fetch(`${base}/api/projects`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "x".repeat(513 * 1024) })
      });
      assert.equal(oversized.status, 413);

      const invalid = await fetch(`${base}/api/projects`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({})
      });
      assert.equal(invalid.status, 400);

      const created = await fetch(`${base}/api/projects`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Smoke test project", productionConfig: { topic: "TXT test", sourceText: "sample", translatedText: "translated sample", translatedLanguage: "en", txtDialect: "ar-MA", voiceLanguage: "en", subtitles: false, autoPublish: false } })
      });
      assert.equal(created.status, 201);
      const payload = await created.json();
      assert.equal(payload.project.status, "created");
      assert.equal(payload.project.productionConfig.topic, "TXT test");
      assert.equal(payload.project.productionConfig.txtDialect, "ar-MA");
      assert.equal(payload.project.productionConfig.translatedText, "translated sample");
      assert.equal(payload.project.productionConfig.translatedLanguage, "en");

      const listed = await fetch(`${base}/api/projects`);
      const listPayload = await listed.json();
      assert.equal(listPayload.projects.length, 1);
      assert.equal(listPayload.projects[0].id, payload.project.id);
    } finally {
      server.close();
      await once(server, "close");
    }
  } finally {
    if (previousDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDataDir;
    await rm(temp, { recursive: true, force: true });
  }
});
