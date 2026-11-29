import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tokensFromCase } from "../js/ai-comment.js";

const GOOD = "申し訳ございませんが、週末は予定がありますので、パーティーに行けません。";
const IRU = "すみません、週末は予定いますので、パーティーに行けません。";

const aiEngine = await import("../js/ai-engine.js?v=__BUILD_SHA__");
const { commentOnAnswer } = await import("../js/ai.js?v=__BUILD_SHA__");

const fixture = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "js", "ai-cases.json"), "utf8"),
);
const IRU_TOKENS = tokensFromCase(fixture.cases.find((item) => item.id === "p3-iru"));

const mockGpu = {
  requestAdapter: async () => ({ features: new Set(["shader-f16"]) }),
};

test("prepareModel and warmUp run with a mocked WebLLM engine", async () => {
  const prepared = await aiEngine.prepareModel({ gpu: mockGpu });
  assert.equal(prepared.ok, true);
  assert.equal(prepared.rulesOnly, false);
  assert.ok(aiEngine.modelIsReady());

  const warm = await aiEngine.warmUp({ gpu: mockGpu });
  assert.equal(warm.ok, true);
  assert.ok(warm.ms >= 0);
});

test("commentOnAnswer uses the loaded model after prepareModel", async () => {
  await aiEngine.prepareModel({ gpu: mockGpu });
  const result = await commentOnAnswer({
    transcript: IRU,
    tokens: IRU_TOKENS,
    question: { id: "Q3-01", part: 3 },
    grade: { total: 70 },
  });
  assert.equal(result.source, "llm");
  assert.equal(result.rewrite, GOOD);
  await aiEngine.deleteModel();
});