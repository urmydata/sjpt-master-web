/**
 * WebLLM 0.2.89 compiles `response_format: { type: "json_object" }` with
 * `compileJSONSchema(schema)`. Omitting `schema` passes `undefined` into a
 * C++ string and throws:
 * GrammarMatcherInitError: ... Cannot pass non-string to std::string
 * The schema must be a JSON string, not an object. Grammar init still fails
 * on some devices, so callers retry the same request with no response_format.
 */

export const FEEDBACK_SCHEMA = JSON.stringify({
  type: "object",
  properties: {
    errors: {
      type: "array",
      items: {
        type: "object",
        properties: {
          span: { type: "string" },
          issue: { type: "string" },
          fix: { type: "string" },
        },
        required: ["span", "issue", "fix"],
      },
    },
    rewrite: { type: "string" },
    score: { type: "integer" },
  },
  required: ["errors", "rewrite", "score"],
});

export function jsonObjectFormat() {
  return { type: "json_object", schema: FEEDBACK_SCHEMA };
}

export function errorText(error) {
  if (!error) return "알 수 없는 오류";
  if (typeof error === "string") return error;
  return error.message || String(error);
}

/** Memory and shader failures will not be fixed by dropping JSON mode. */
export function isFatalGenerationError(error) {
  const text = errorText(error);
  return /out of memory|device.?lost|DeviceLost|OOM|ShaderModule|GPUPipelineError/i.test(text);
}

/**
 * Run a completion that prefers JSON-schema constrained output, then plain text.
 * `run` receives the request and must throw if that attempt fails.
 * @param {(request: object) => Promise<unknown>} run
 * @param {object} request
 */
export async function runJsonThenPlain(run, request) {
  try {
    const result = await run({ ...request, response_format: jsonObjectFormat() });
    return { result, outputPath: "json_object", jsonModeError: "" };
  } catch (error) {
    if (isFatalGenerationError(error)) throw error;
    const result = await run(request);
    return { result, outputPath: "plain", jsonModeError: errorText(error) };
  }
}
