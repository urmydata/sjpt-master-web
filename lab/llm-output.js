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

/** Short on purpose: prefill time dominates on phones. No dummy JSON values. */
export const TASK = "친구의 주말 파티 초대를 정중하게 거절하기";

export const SYSTEM_PROMPT = `채점. JSON만.
errors 최대 3개, 없으면 [].
issue는 한국어. span, fix, rewrite는 일본어.
score는 1에서 5.`;

const FEW_SHOT_SENTENCE = "私は水飲む。";

export const PROMPT_ECHOES = ["水飲む", "水を飲む", "을 빠뜨림", "私は水を飲みます。"];

export function userPrompt(answer) {
  return `예: ${FEW_SHOT_SENTENCE}
{"errors":[{"span":"水飲む","issue":"을 빠뜨림","fix":"水を飲む"}],"rewrite":"私は水を飲みます。","score":2}
과제: ${TASK}
답: ${answer}`;
}

function compact(text) {
  return String(text || "").replace(/\s+/g, "").trim();
}

/**
 * Flags 0.5B output that copied the prompt or repeated one filler correction.
 * @param {{ ok?: boolean, errors?: {span?: string, issue?: string, fix?: string}[], rewrite?: string }} parsed
 * @param {string} input learner answer
 */
export function qualityWarnings(parsed, input, echoes = PROMPT_ECHOES) {
  if (!parsed?.ok) return [];
  const warnings = [];
  const errors = Array.isArray(parsed.errors) ? parsed.errors : [];
  const issues = errors.map((error) => error.issue).filter(Boolean);
  const fixes = errors.map((error) => error.fix).filter(Boolean);
  if (issues.length >= 2 && new Set(issues).size === 1) {
    warnings.push("오류 이유가 모두 같습니다.");
  }
  if (fixes.length >= 2 && new Set(fixes).size === 1) {
    warnings.push("수정안이 모두 같습니다.");
  }
  if (errors.length > 0 && compact(parsed.rewrite) && compact(parsed.rewrite) === compact(input)) {
    warnings.push("고친 문장이 입력과 같습니다.");
  }
  const blobs = [...errors.flatMap((error) => [error.issue, error.fix, error.span]), parsed.rewrite].filter(Boolean);
  if (echoes.some((phrase) => phrase && blobs.some((blob) => blob.includes(phrase)))) {
    warnings.push("프롬프트 예시를 그대로 옮겼습니다.");
  }
  return warnings;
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
