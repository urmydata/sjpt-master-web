import assert from "node:assert/strict";
import test from "node:test";
import { applyRuleFixes } from "./analyze.js";
import {
  FEEDBACK_SCHEMA,
  SYSTEM_PROMPT,
  isFatalGenerationError,
  jsonObjectFormat,
  runJsonThenPlain,
  userPrompt,
  validateHybrid,
} from "./llm-output.js";

const OWNER_ERROR =
  "GrammarMatcherInitError: Failed to initialize the grammar matcher for response format `json_object`: Cannot pass non-string to std::string";

test("json_object schema is a JSON string, not an object", () => {
  const format = jsonObjectFormat();
  assert.equal(format.type, "json_object");
  assert.equal(typeof format.schema, "string");
  assert.equal(format.schema, FEEDBACK_SCHEMA);
  const parsed = JSON.parse(format.schema);
  assert.equal(parsed.type, "object");
  assert.deepEqual(parsed.required, ["explanations", "rewrite", "score"]);
});

test("grammar matcher failure retries without response_format", async () => {
  const calls = [];
  const outcome = await runJsonThenPlain(async (request) => {
    calls.push(request);
    if (request.response_format) throw new Error(OWNER_ERROR);
    return { raw: '{"errors":[],"rewrite":"大丈夫です。","score":4}' };
  }, { messages: [{ role: "user", content: "hi" }], stream: true });

  assert.equal(calls.length, 2);
  assert.equal(typeof calls[0].response_format.schema, "string");
  assert.equal(calls[1].response_format, undefined);
  assert.equal(calls[1].messages[0].content, "hi");
  assert.equal(outcome.outputPath, "plain");
  assert.match(outcome.jsonModeError, /std::string/);
  assert.equal(outcome.result.raw.includes("大丈夫"), true);
});

test("a successful json_object attempt is not retried", async () => {
  let calls = 0;
  const outcome = await runJsonThenPlain(async (request) => {
    calls += 1;
    assert.equal(typeof request.response_format.schema, "string");
    return { raw: "{}" };
  }, { stream: true });
  assert.equal(calls, 1);
  assert.equal(outcome.outputPath, "json_object");
  assert.equal(outcome.jsonModeError, "");
});

test("a worker string rejection is retried as plain text", async () => {
  const calls = [];
  const outcome = await runJsonThenPlain(async (request) => {
    calls.push(request);
    if (request.response_format) {
      throw "GrammarMatcherInitError: Failed to initialize the grammar matcher for response format `json_object`: Cannot pass non-string to std::string";
    }
    return { raw: '{"errors":[],"rewrite":"大丈夫です。","score":3}' };
  }, { stream: true });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].response_format, undefined);
  assert.equal(outcome.outputPath, "plain");
  assert.match(outcome.jsonModeError, /GrammarMatcherInitError/);
});

test("the prompt lists rule findings and has no dummy skeleton", () => {
  const schema = JSON.parse(FEEDBACK_SCHEMA);
  assert.equal(JSON.stringify(schema).includes("description"), false);
  const prompt = `${SYSTEM_PROMPT}\n${userPrompt("すみません、週末は予定います。", [
    { id: "f1", kind: "iru", span: "予定います", fix: "予定があります" },
  ])}`;
  assert.doesNotMatch(prompt, /자 이내|틀린 부분|정중체 한 문장|学校行|水飲む/);
  assert.match(prompt, /f1 iru 予定います → 予定があります/);
});

test("hybrid validation drops invented spans and non-Korean explanations, and repairs a copied rewrite", () => {
  const answer = "すみません、週末は予定いますので、パーティーに行けません。";
  const findings = [{ id: "f1", kind: "iru", span: "予定います", fix: "予定があります", message: "ある" }];
  const result = validateHybrid(
    answer,
    findings,
    {
      ok: true,
      errors: [{ span: "週末は予定しています", issue: "発明", fix: "予定があります" }],
      explanations: [
        { id: "f1", ko: "「予定います」は不自然です。" },
        { id: "f9", ko: "이 설명은 규칙에 없습니다." },
      ],
      notes: [
        { span: "週末は予定しています", ko: "답에 없는 말입니다." },
        { span: "予定います", ko: "사물에는 あります를 씁니다." },
      ],
      rewrite: answer,
      score: 2,
    },
    applyRuleFixes,
  );
  assert.equal(result.explanations[0].ko, "");
  assert.equal(result.notes.length, 1);
  assert.equal(result.notes[0].span, "予定います");
  assert.equal(result.repairedRewrite, true);
  assert.match(result.rewrite, /予定があります/);
  assert.ok(result.warnings.some((item) => item.includes("없는 범위")));
  assert.ok(result.warnings.some((item) => item.includes("한국어가 아닙니다")));
});

test("out of memory is not retried as plain text", async () => {
  let calls = 0;
  await assert.rejects(
    () =>
      runJsonThenPlain(async () => {
        calls += 1;
        throw new Error("DeviceLostError: out of memory");
      }, {}),
    /out of memory/,
  );
  assert.equal(calls, 1);
  assert.equal(isFatalGenerationError(new Error("GPUPipelineError: ShaderModule")), true);
  assert.equal(isFatalGenerationError(new Error(OWNER_ERROR)), false);
});
