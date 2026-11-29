import assert from "node:assert/strict";
import test from "node:test";
import { applyRuleFixes } from "./analyze.js";
import {
  FEEDBACK_SCHEMA,
  SYSTEM_PROMPT,
  TASK,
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

test("the schema pins explanation ids to the findings on that request", () => {
  const format = jsonObjectFormat([
    { id: "f1", span: "予定います", fix: "予定があります" },
    { id: "f2", span: "を", fix: "に" },
  ]);
  const schema = JSON.parse(format.schema);
  assert.equal(schema.properties.explanations.minItems, 2);
  assert.equal(schema.properties.explanations.maxItems, 2);
  assert.deepEqual(schema.properties.explanations.items.properties.id.enum, ["f1", "f2"]);
  assert.equal(JSON.stringify(schema).includes("description"), false);
});

test("the prompt is Japanese, shows one tiny example, and copies rule ids", () => {
  const prompt = `${SYSTEM_PROMPT}\n${userPrompt("すみません、週末は予定います。", [
    { id: "f1", kind: "iru", span: "予定います", fix: "予定があります" },
  ])}`;
  assert.match(prompt, /説明は韓国語で/);
  assert.match(prompt, /日本語の丁寧体/);
  assert.match(prompt, /"id":"f1"/);
  assert.match(prompt, /f1 予定います→予定があります/);
  assert.match(userPrompt("えーと", [{ id: "f2", span: "えーと", fix: "" }]), /f2 えーと→削除/);
  assert.doesNotMatch(prompt, /パーティーに行けません|学校行|자 이내/);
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
  assert.equal(result.explanations[0].ko, "ある");
  assert.equal(result.explanations[0].koSource, "rule");
  assert.equal(result.notes.length, 1);
  assert.equal(result.notes[0].span, "予定います");
  assert.equal(result.repairedRewrite, true);
  assert.match(result.rewrite, /予定があります/);
  assert.ok(result.warnings.some((item) => item.includes("없는 범위")));
  assert.ok(result.warnings.some((item) => item.includes("한국어가 아닙니다")));
});

test("explanation ids match a number, a prefixed id, or leftover order", () => {
  const findings = [
    { id: "f1", kind: "iru", span: "予定います", fix: "予定があります", message: "사물에는 ある을 씁니다." },
    { id: "f2", kind: "filler", span: "えーと", fix: "", message: "필러는 빼세요." },
  ];
  const loose = validateHybrid(
    "えーと、予定います。",
    findings,
    {
      ok: true,
      explanations: [
        { id: "1", ko: "사물에는 あります를 써야 합니다." },
        { id: "f2 iru", ko: "필러는 빼는 편이 좋습니다." },
      ],
      rewrite: "すみません、予定があります。",
      score: 4,
    },
    applyRuleFixes,
  );
  assert.equal(loose.explanations[0].koSource, "ai");
  assert.match(loose.explanations[0].ko, /사물/);
  assert.equal(loose.explanations[1].koSource, "ai");
  assert.match(loose.explanations[1].ko, /필러/);

  const ordered = validateHybrid(
    "えーと、予定います。",
    findings,
    {
      ok: true,
      explanations: [
        { id: "x", ko: "첫번째 설명은 사물에 대한 것입니다." },
        { id: "y", ko: "두번째 설명은 필러에 대한 것입니다." },
      ],
      rewrite: "すみません、予定があります。",
      score: 2,
    },
    applyRuleFixes,
  );
  assert.match(ordered.explanations[0].ko, /첫번째/);
  assert.match(ordered.explanations[1].ko, /두번째/);
  assert.equal(ordered.explanations[0].koSource, "ai");
});

test("an English or mixed rewrite is replaced by the rule fixes", () => {
  const answer = "すみません、週末は予定いますので、パーティーに行けません。";
  const findings = [{ id: "f1", kind: "iru", span: "予定います", fix: "予定があります", message: "사물에는 あります." }];
  const english = validateHybrid(
    answer,
    findings,
    {
      ok: true,
      explanations: [{ id: "f1", ko: "사물에는 あります를 씁니다." }],
      rewrite: "Sorry, I already have plans this weekend.",
      score: 5,
    },
    applyRuleFixes,
  );
  assert.equal(english.rewriteSource, "rules");
  assert.match(english.rewrite, /予定があります/);
  assert.equal(english.score, 3);
  assert.equal(english.scoreCapped, true);

  const mixed = validateHybrid(
    answer,
    findings,
    {
      ok: true,
      explanations: [{ id: "f1", ko: "사물에는 あります를 씁니다." }],
      rewrite: "すみません、갈 수 없습니다。",
      score: 2,
    },
    applyRuleFixes,
  );
  assert.equal(mixed.rewriteSource, "rules");
  assert.equal(mixed.score, 2);
  assert.equal(mixed.scoreCapped, false);
});

test("a clean answer keeps a close Japanese rewrite and drops a wild or English one", () => {
  const answer = "すみません、その日は先約がありますので、うかがえません。";
  const close = validateHybrid(
    answer,
    [],
    { ok: true, explanations: [], rewrite: "すみません、その日は先約がありますので、うかがえません。また今度お願いします。", score: 5 },
    applyRuleFixes,
  );
  assert.equal(close.rewriteSource, "llm");
  assert.match(close.rewrite, /また今度/);
  assert.equal(close.score, 5);

  const wild = validateHybrid(
    answer,
    [],
    { ok: true, explanations: [], rewrite: "今日は天気がいいですね。散歩しましょう。", score: 5 },
    applyRuleFixes,
  );
  assert.equal(wild.rewrite, answer);
  assert.equal(wild.rewriteSource, "original");

  const english = validateHybrid(
    answer,
    [],
    { ok: true, explanations: [], rewrite: "I can come to the party.", score: 4 },
    applyRuleFixes,
  );
  assert.equal(english.rewrite, answer);
});

test("notes that repeat the task are dropped", () => {
  const result = validateHybrid(
    "すみません、予定があります。",
    [],
    {
      ok: true,
      explanations: [],
      notes: [
        { ko: TASK },
        { span: "予定", ko: "선약이 있다는 말은 자연스럽습니다." },
      ],
      rewrite: "すみません、予定があります。",
      score: 5,
    },
    applyRuleFixes,
  );
  assert.equal(result.notes.length, 1);
  assert.match(result.notes[0].ko, /자연스럽/);
  assert.ok(result.warnings.some((item) => item.includes("과제")));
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
