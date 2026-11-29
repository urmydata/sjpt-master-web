import assert from "node:assert/strict";
import test from "node:test";
import { applyRuleFixes } from "./analyze.js";
import {
  FEEDBACK_SCHEMA,
  SYSTEM_PROMPT,
  isFatalGenerationError,
  jsonObjectFormat,
  runJsonThenPlain,
  stripRewriteLabel,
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
  assert.deepEqual(parsed.required, ["rewrite", "score"]);
  assert.equal(parsed.properties.explanations, undefined);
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

test("the prompt polishes the repaired draft only, with Japanese few-shots", () => {
  const repaired = applyRuleFixes("すみません、週末は予定います。", [
    { id: "f1", span: "予定います", fix: "予定があります" },
  ]);
  const prompt = `${SYSTEM_PROMPT}\n${userPrompt(repaired)}`;
  assert.match(prompt, /rewrite/);
  assert.match(prompt, /score/);
  assert.match(prompt, /予定があります/);
  assert.doesNotMatch(prompt, /予定います→|조사가 빠졌습니다|水を飲みます|説明は韓国語|explanations|答え[:：]/);
  assert.equal(stripRewriteLabel("答え：すみません。"), "すみません。");
  assert.equal(stripRewriteLabel("答：すみません。"), "すみません。");
  assert.equal(stripRewriteLabel("答弁：すみません。"), "すみません。");
  assert.equal(stripRewriteLabel("修正文：大丈夫です。"), "大丈夫です。");
});

test("a rewrite that reintroduces a fixed span is post-repaired or falls back to rules", () => {
  const answer = "すみません、週末のパーティーを行けません。先約があります。";
  const findings = [{ id: "f1", kind: "particle", span: "パーティーを行けません", fix: "パーティーに行けません", message: "조사" }];
  const kept = validateHybrid(
    answer,
    findings,
    { ok: true, rewrite: "すみません、週末のパーティーを行けません。先約がありますので。", score: 5 },
    applyRuleFixes,
  );
  assert.equal(kept.rewriteSource, "llm");
  assert.match(kept.rewrite, /パーティーに行けません/);
  assert.doesNotMatch(kept.rewrite, /パーティーを行けません/);
  assert.equal(kept.score, 3);

  const stillWrong = validateHybrid(
    "すみません、週末は予定いますので、パーティーに行けません。",
    [{ id: "f1", kind: "iru", span: "予定います", fix: "予定があります", message: "ある" }],
    { ok: true, rewrite: "予定はありません、週末は予定いますので、パーティーに行けません。", score: 4 },
    applyRuleFixes,
  );
  assert.equal(stillWrong.rewriteSource, "llm");
  assert.match(stillWrong.rewrite, /予定があります/);
  assert.doesNotMatch(stillWrong.rewrite, /予定います/);
});

test("a meaning change is replaced even when the sentence is still Japanese", () => {
  const moved = validateHybrid(
    "すみません、週末のパーティーを行けません。先約があります。",
    [{ kind: "particle", span: "パーティーを行けません", fix: "パーティーに行けません", message: "に가 맞습니다." }],
    { ok: true, rewrite: "すみません、週末のパーティーは行えませんが、先約があります。", score: 4 },
    applyRuleFixes,
  );
  assert.equal(moved.rewriteSource, "llm");
  assert.equal(moved.rewrite.includes("パーティーは行えませんが"), true);

  const answer = "すみません、その日は行きますないので、パーティーに参加しますた。";
  const findings = [
    { kind: "conjugation", span: "行きますない", fix: "行きません", message: "ません으로 바꿉니다." },
    { kind: "conjugation", span: "しますた", fix: "しました", message: "ました로 바꿉니다." },
  ];
  const flipped = validateHybrid(
    answer,
    findings,
    { ok: true, rewrite: "その日は行かないので、パーティーに参加します。", score: 4 },
    applyRuleFixes,
  );
  assert.equal(flipped.rewriteSource, "rules");
  assert.equal(flipped.rewrite, applyRuleFixes(answer, findings));
  assert.match(flipped.rewrite, /行きません/);
  assert.match(flipped.rewrite, /参加しました/);
});

test("a leading 答え： is removed before the rewrite is judged", () => {
  const answer = "すみません、週末は予定いますので、パーティーに行けません。";
  const result = validateHybrid(
    answer,
    [{ kind: "iru", span: "予定います", fix: "予定があります", message: "ある를 씁니다." }],
    { ok: true, rewrite: "答え：すみません、週末は予定がありますので、パーティーに行けません。", score: 3 },
    applyRuleFixes,
  );
  assert.equal(result.rewriteSource, "llm-unchanged");
  assert.equal(result.rewrite.startsWith("答え"), false);
  assert.match(result.rewrite, /^すみません、週末は予定があります/);
});

test("a fragment rewrite is replaced by the rule fix", () => {
  const answer = "すみません、週末は予定いますので、パーティーに行けません。";
  const findings = [{ id: "f1", kind: "iru", span: "予定います", fix: "予定があります", message: "ある" }];
  const fragment = validateHybrid(answer, findings, { ok: true, rewrite: "予定があります。", score: 5 }, applyRuleFixes);
  assert.equal(fragment.rewriteSource, "rules");
  assert.equal(fragment.rewrite, "すみません、週末は予定がありますので、パーティーに行けません。");

  const full = validateHybrid(
    answer,
    findings,
    { ok: true, rewrite: "すみません、週末は予定がありますので、パーティーに行けません。", score: 2 },
    applyRuleFixes,
  );
  assert.equal(full.rewriteSource, "llm-unchanged");
  assert.match(full.rewrite, /予定があります/);
  assert.equal(full.score, 2);

  const polished = validateHybrid(
    answer,
    findings,
    { ok: true, rewrite: "申し訳ございませんが、週末は予定がありますので、パーティーに行けません。", score: 2 },
    applyRuleFixes,
  );
  assert.equal(polished.rewriteSource, "llm");
  assert.match(polished.rewrite, /申し訳/);
});

test("a clean answer floors the score at 4, and findings cap it at 3", () => {
  const clean = validateHybrid(
    "すみません、先約があります。",
    [],
    { ok: true, rewrite: "すみません、先約があります。", score: 1 },
    applyRuleFixes,
  );
  assert.equal(clean.score, 4);
  assert.equal(clean.scoreCapped, true);

  const capped = validateHybrid(
    "すみません、週末は予定いますので、パーティーに行けません。",
    [{ kind: "iru", span: "予定います", fix: "予定があります" }],
    { ok: true, rewrite: "すみません、週末は予定がありますので、パーティーに行けません。", score: 5 },
    applyRuleFixes,
  );
  assert.equal(capped.rewriteSource, "llm-unchanged");
  assert.equal(capped.score, 3);
});

test("すみませんね is rejected and the rule fix does not leave ね", () => {
  const answer = "ごめんね、その日は無理だ。";
  const result = validateHybrid(
    answer,
    [{ kind: "politeness", span: "ごめんね·だ", fix: "すみません·です" }],
    { ok: true, rewrite: "すみませんね、その日は無理です。", score: 4 },
    applyRuleFixes,
  );
  assert.equal(result.rewriteSource, "rules");
  assert.equal(result.rewrite.includes("すみませんね"), false);
  assert.match(result.rewrite, /すみません、/);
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
