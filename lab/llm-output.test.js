import assert from "node:assert/strict";
import test from "node:test";
import {
  FEEDBACK_SCHEMA,
  SYSTEM_PROMPT,
  isFatalGenerationError,
  jsonObjectFormat,
  qualityWarnings,
  runJsonThenPlain,
  userPrompt,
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
  assert.deepEqual(parsed.required, ["errors", "rewrite", "score"]);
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

test("the prompt has no copyable placeholder values", () => {
  const schema = JSON.parse(FEEDBACK_SCHEMA);
  assert.equal(JSON.stringify(schema).includes("description"), false);
  const prompt = `${SYSTEM_PROMPT}\n${userPrompt("すみません、週末は予定います。")}`;
  assert.doesNotMatch(prompt, /자 이내|틀린 부분|정중체 한 문장|学校行/);
  assert.match(prompt, /私は水飲む/);
  assert.doesNotMatch(userPrompt("予定います"), /パーティーに行けません/);
});

test("copied placeholder feedback is flagged", () => {
  const input = "すみません、週末は予定いますので、パーティーに行けません。";
  const warnings = qualityWarnings(
    {
      ok: true,
      errors: [
        { span: "予定います", issue: "30자 이내 이유", fix: "초대에 拒否" },
        { span: "週末", issue: "30자 이내 이유", fix: "초대에 拒否" },
      ],
      rewrite: input,
      score: 1,
    },
    input,
  );
  assert.ok(warnings.some((item) => item.includes("이유가 모두")));
  assert.ok(warnings.some((item) => item.includes("수정안이 모두")));
  assert.ok(warnings.some((item) => item.includes("입력과 같습니다")));
});

test("a few-shot phrase copied onto another answer is flagged", () => {
  const warnings = qualityWarnings(
    {
      ok: true,
      errors: [{ span: "予定います", issue: "을 빠뜨림", fix: "水を飲む" }],
      rewrite: "すみません、予定があります。",
      score: 2,
    },
    "すみません、予定います。",
  );
  assert.ok(warnings.some((item) => item.includes("예시")));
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
