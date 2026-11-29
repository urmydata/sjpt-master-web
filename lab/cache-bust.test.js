import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(dir, "app.js"), "utf8");
const html = readFileSync(join(dir, "index.html"), "utf8");

test("lab entrypoints carry a build query that deploy replaces", () => {
  assert.match(html, /style\.css\?v=__BUILD_SHA__/);
  assert.match(html, /app\.js\?v=__BUILD_SHA__/);
  assert.match(app, /analyze\.js\?v=__BUILD_SHA__/);
  assert.match(app, /llm-output\.js\?v=__BUILD_SHA__/);
  assert.match(app, /models\.js\?v=__BUILD_SHA__/);
  assert.match(app, /build\.js\?v=__BUILD_SHA__/);
  assert.match(app, /browser\.js\?v=__BUILD_SHA__/);
  assert.match(app, /report-store\.js\?v=__BUILD_SHA__/);
  assert.match(app, /engine-session\.js\?v=__BUILD_SHA__/);
  assert.match(app, /worker\.js\?v=/);
  const aiCheckHtml = readFileSync(join(dir, "..", "tools-ui", "ai-check.html"), "utf8");
  const aiCheckJs = readFileSync(join(dir, "..", "tools-ui", "ai-check.js"), "utf8");
  assert.match(aiCheckHtml, /ai-check\.js\?v=__BUILD_SHA__/);
  assert.match(aiCheckJs, /ai\.js\?v=__BUILD_SHA__/);
});
