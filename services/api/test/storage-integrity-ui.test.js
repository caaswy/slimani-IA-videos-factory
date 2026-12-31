import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../../../", import.meta.url);

test("owner workspace exposes a read-only Storage Integrity panel", async () => {
  const [html, script, styles, docs] = await Promise.all([
    readFile(new URL("public/index.html", root), "utf8"),
    readFile(new URL("public/app.js", root), "utf8"),
    readFile(new URL("public/styles.css", root), "utf8"),
    readFile(new URL("docs/STORAGE_RECONCILIATION.md", root), "utf8")
  ]);
  assert.match(html, /id="storageIntegrityPanel"|class="panel storage-integrity-panel"/);
  assert.match(html, /id="runStorageIntegrityScan"/);
  assert.match(script, /\/api\/admin\/storage-integrity/);
  assert.match(script, /renderStorageIntegrityReport/);
  assert.match(script, /report\.complete/);
  assert.match(styles, /\.integrity-summary/);
  assert.match(styles, /max-width: 680px/);
  assert.match(docs, /Owner-facing report UI/);
  assert.doesNotMatch(html + script, /(?:Repair|Cleanup) Storage Integrity/i);
});
