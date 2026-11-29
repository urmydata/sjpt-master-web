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
    explanations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          ko: { type: "string" },
        },
        required: ["id", "ko"],
      },
    },
    rewrite: { type: "string" },
    notes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          span: { type: "string" },
          ko: { type: "string" },
        },
        required: ["ko"],
      },
    },
    score: { type: "integer" },
  },
  required: ["explanations", "rewrite", "score"],
});

export function jsonObjectFormat() {
  return { type: "json_object", schema: FEEDBACK_SCHEMA };
}

/** Rules own the spans. The model only explains them in Korean and rewrites once. */
export const TASK = "친구의 주말 파티 초대를 정중하게 거절하기";

export const SYSTEM_PROMPT = `JSON만.
규칙 id마다 한국어 한 문장. 새 위치를 만들지 마라.
rewrite는 정중체 일본어 한 문장.
notes는 답에 있는 말만, 한국어.
score는 1에서 5.`;

export function userPrompt(answer, findings = []) {
  const rules = findings.length
    ? findings.map((item) => `${item.id} ${item.kind} ${item.span} → ${item.fix}`).join("\n")
    : "없음";
  return `과제: ${TASK}\n답: ${answer}\n규칙:\n${rules}`;
}

function compact(text) {
  return String(text || "").replace(/\s+/g, "").trim();
}

export function hangulRatio(text) {
  const chars = [...String(text || "")].filter((char) => /\S/u.test(char));
  if (!chars.length) return 0;
  const hangul = chars.filter((char) => /[\uac00-\ud7a3]/u.test(char)).length;
  return hangul / chars.length;
}

const HANGUL_MIN = 0.3;

function koreanEnough(text) {
  return hangulRatio(text) >= HANGUL_MIN;
}

/**
 * Keep rule spans as truth. Drop invented note spans and non-Korean explanations.
 * If the rewrite copies the input while rules found errors, splice in the rule fixes.
 */
export function validateHybrid(answer, findings, parsed, applyFixes) {
  const warnings = [];
  const list = Array.isArray(findings) ? findings : [];
  const explanations = [];
  const source = parsed?.ok ? parsed : null;
  const haystack = String(answer || "");
  if (!source) warnings.push("LLM JSON을 읽지 못했습니다.");
  for (const error of source?.errors || []) {
    if (error?.span && !haystack.includes(error.span)) {
      warnings.push(`답에 없는 범위를 지적했습니다: ${error.span}`);
    }
  }
  for (const finding of list) {
    const match = (source?.explanations || []).find((item) => item.id === finding.id);
    let ko = match?.ko || "";
    if (!ko) {
      warnings.push(`한국어 설명이 없습니다: ${finding.id}`);
    } else if (!koreanEnough(ko)) {
      warnings.push(`설명이 한국어가 아닙니다: ${finding.id}`);
      ko = "";
    }
    explanations.push({ ...finding, ko });
  }
  const notes = [];
  for (const note of source?.notes || []) {
    if (note.span && !haystack.includes(note.span)) {
      warnings.push(`답에 없는 범위를 지적했습니다: ${note.span}`);
      continue;
    }
    if (note.ko && !koreanEnough(note.ko)) {
      warnings.push("추가 설명이 한국어가 아닙니다.");
      continue;
    }
    if (note.ko) notes.push(note);
  }
  let rewrite = source?.rewrite || "";
  let repairedRewrite = false;
  if (list.length && (!rewrite || compact(rewrite) === compact(answer))) {
    warnings.push(rewrite ? "고친 문장이 입력과 같습니다." : "고친 문장이 없습니다.");
    const repaired = typeof applyFixes === "function" ? applyFixes(answer, list) : answer;
    if (compact(repaired) !== compact(answer)) {
      rewrite = repaired;
      repairedRewrite = true;
    }
  }
  return {
    explanations,
    notes,
    rewrite,
    score: source?.score ?? null,
    warnings,
    repairedRewrite,
  };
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
