import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { emptyGrade } from "./grader.js";
import {
  LABEL_AI,
  LABEL_RULES,
  MANAGED_MODEL_IDS,
  checkCapability,
  commentOnAnswer,
  judgeAiCase,
  passRate,
  tokensFromCase,
} from "./ai.js";
import { describeProgress } from "./ai-progress.js?v=__BUILD_SHA__";
import { ruleFindings } from "./ai-comment.js?v=__BUILD_SHA__";

const fixture = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "ai-cases.json"), "utf8"),
);

const IRU = "すみません、週末は予定いますので、パーティーに行けません。";
const IRU_TOKENS = tokensFromCase(fixture.cases.find((item) => item.id === "p3-iru"));
const GOOD = "申し訳ございませんが、週末は予定がありますので、パーティーに行けません。";

test("a rules-only comment leaves the grade untouched", async () => {
  const grade = emptyGrade(70);
  grade.breakdown = { task: 20, grammar: 15, vocab: 12, fluency: 23 };
  grade.total = 70;
  const before = structuredClone(grade);
  const result = await commentOnAnswer({
    transcript: IRU,
    tokens: IRU_TOKENS,
    question: { id: "Q3-01", part: 3 },
    grade,
  });
  assert.deepEqual(grade, before);
  assert.equal(result.accepted, false);
  assert.equal(result.rewrite, null);
  assert.equal(result.label, LABEL_RULES);
  assert.match(result.repair, /予定があります/);
  assert.match(result.note, /ある/);
  assert.ok(result.findings.some((finding) => finding.kind === "iru"));
});

test("an accepted rewrite is labelled AI 다듬기 and does not change the score", async () => {
  const grade = emptyGrade(64);
  const before = structuredClone(grade);
  let sawThinkingOff = false;
  const result = await commentOnAnswer(
    { transcript: IRU, tokens: IRU_TOKENS, question: { id: "Q3-01" }, grade },
    {
      generate: async (request) => {
        sawThinkingOff = request.extra_body?.enable_thinking === false;
        return { raw: `<think>draft</think>{"rewrite":${JSON.stringify(GOOD)},"score":5}` };
      },
    },
  );
  assert.equal(sawThinkingOff, true);
  assert.deepEqual(grade, before);
  assert.equal(result.accepted, true);
  assert.equal(result.label, LABEL_AI);
  assert.equal(result.rewrite, GOOD);
  assert.match(result.note, /AI 다듬기/);
  assert.equal(result.naturalness, 3);
  assert.equal(result.source, "llm");
});

test("English, a leftover span, and a dropped refusal fall back to the rule repair", async () => {
  const english = await commentOnAnswer(
    { transcript: IRU, tokens: IRU_TOKENS, question: { id: "Q3-01" } },
    { generate: async () => ({ raw: '{"rewrite":"Sorry, I have plans.","score":4}' }) },
  );
  assert.equal(english.accepted, false);
  assert.equal(english.rewrite, null);
  assert.equal(english.label, LABEL_RULES);
  assert.match(english.repair, /予定があります/);

  const echoed = await commentOnAnswer(
    { transcript: IRU, tokens: IRU_TOKENS, question: { id: "Q3-01" } },
    { generate: async () => ({ raw: `{"rewrite":"答え：${GOOD}","score":3}` }) },
  );
  assert.equal(echoed.accepted, true);
  assert.equal(echoed.rewrite.startsWith("答え"), false);
  assert.match(echoed.rewrite, /予定があります/);
});

test("without WebGPU the capability check stays on the rules", async () => {
  const missing = await checkCapability(null);
  assert.equal(missing.rulesOnly, true);
  assert.equal(missing.webgpu, false);
  const adapter = await checkCapability({
    requestAdapter: async () => ({ features: new Set(["shader-f16"]) }),
  });
  assert.equal(adapter.rulesOnly, false);
  assert.equal(adapter.shaderF16, true);
  assert.equal(adapter.modelId, "Qwen3.5-2B-q4f16_1-MLC");
  const f32 = await checkCapability({
    requestAdapter: async () => ({ features: new Set() }),
  });
  assert.equal(f32.modelId, "Qwen3.5-2B-q4f32_1-MLC");
  assert.deepEqual(MANAGED_MODEL_IDS, ["Qwen3.5-2B-q4f16_1-MLC", "Qwen3.5-2B-q4f32_1-MLC"]);
});

test("progress reports bytes, speed, and ETA", () => {
  const first = describeProgress({ progress: 0.25, text: "120MB loaded", now: 1000 }, null, 1000e6);
  assert.equal(first.loaded, 120e6);
  assert.equal(first.total, 1000e6);
  const second = describeProgress({ progress: 0.5, text: "240MB loaded", now: 5000 }, { at: 1000, loaded: 120e6 }, 1000e6);
  assert.equal(second.bytesPerSecond, 30e6);
  assert.equal(second.etaSec, (1000e6 - 240e6) / 30e6);
});

test("the fixed set plants errors in every part and the rules catch them", () => {
  assert.ok(fixture.cases.length >= 20);
  const parts = new Set(fixture.cases.map((item) => item.part));
  for (const part of [1, 2, 3, 4, 5, 6]) assert.ok(parts.has(part), `part ${part}`);
  for (const item of fixture.cases) {
    const findings = ruleFindings(item.transcript, tokensFromCase(item));
    const verdict = judgeAiCase(item, { findings, modelRan: false });
    assert.equal(verdict.rulesOk, true, item.id);
    assert.equal(verdict.pass, true, item.id);
  }
});

test("validation pass rate counts accepted rewrites", () => {
  const outcomes = fixture.cases.map((item, index) => judgeAiCase(item, {
    findings: item.expectKinds.map((kind) => ({ kind })),
    modelRan: true,
    accepted: index < 16,
    source: index < 16 ? "llm" : index < 18 ? "llm-unchanged" : "rules",
  }));
  assert.ok(passRate(outcomes) >= 0.8);
  assert.equal(passRate(outcomes), 16 / fixture.cases.length);
});

test("echoing the repaired draft validates as llm-unchanged without AI label", async () => {
  const repaired = "すみません、週末は予定がありますので、パーティーに行けません。";
  const result = await commentOnAnswer(
    { transcript: IRU, tokens: IRU_TOKENS, question: { id: "Q3-01" } },
    { generate: async () => ({ raw: JSON.stringify({ rewrite: repaired, score: 3 }) }) },
  );
  assert.equal(result.accepted, true);
  assert.equal(result.source, "llm-unchanged");
  assert.equal(result.label, null);
  assert.equal(result.rewrite, null);
  assert.match(result.repair, /予定があります/);
});
