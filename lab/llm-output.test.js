import assert from "node:assert/strict";
import test from "node:test";
import {
  FEEDBACK_SCHEMA,
  isFatalGenerationError,
  jsonObjectFormat,
  runJsonThenPlain,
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
