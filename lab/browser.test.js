import assert from "node:assert/strict";
import test from "node:test";
import { describeBrowser, isModelWeightCache } from "./browser.js";
import { buildLabel } from "./build.js";
import { parseStoredReport, serializeReport } from "./report-store.js";

const S26_SAMSUNG =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/31.0 Chrome/148.0.0.0 Mobile Safari/537.36";

test("Samsung Internet is not labeled as Chrome", () => {
  const browser = describeBrowser(S26_SAMSUNG);
  assert.equal(browser.id, "samsung");
  assert.equal(browser.label, "삼성 인터넷 31.0");
  assert.equal(browser.chromium, "148.0.0.0");
});

test("desktop Chrome and iOS Safari stay distinct", () => {
  assert.equal(
    describeBrowser(
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36",
    ).id,
    "chrome",
  );
  assert.equal(
    describeBrowser(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    ).id,
    "safari",
  );
});

test("script reload keeps WebLLM weight caches", () => {
  assert.equal(isModelWeightCache("webllm/model"), true);
  assert.equal(isModelWeightCache("webllm/wasm"), true);
  assert.equal(isModelWeightCache("pages"), false);
});

test("build label hides unset placeholders", () => {
  assert.equal(buildLabel("__BUILD_SHA__", "__BUILD_TIME__"), "dev");
  assert.equal(buildLabel("abc1234", "2026-11-29T05:04:57Z"), "abc1234 · 2026-11-29T05:04:57Z");
});

test("a stored run is still available to copy after reload", () => {
  const raw = serializeReport({
    build: "abc1234",
    presetId: "particle",
    answer: "すみません",
    baseline: { loadMs: 319, analyzeMs: 2.9, findings: [], tokens: [] },
    llm: { failed: true, error: "GrammarMatcherInitError: boom", outputPath: "failed" },
  });
  const stored = parseStoredReport(raw);
  assert.ok(stored);
  assert.equal(stored.baseline.loadMs, 319);
  assert.equal(stored.llm.failed, true);
  assert.equal(stored.build, "abc1234");
  assert.equal(parseStoredReport("not json"), null);
});
