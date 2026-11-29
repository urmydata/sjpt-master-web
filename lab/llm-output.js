/**
 * WebLLM 0.2.89 compiles `response_format: { type: "json_object" }` with
 * `compileJSONSchema(schema)`. Omitting `schema` passes `undefined` into a
 * C++ string and throws:
 * GrammarMatcherInitError: ... Cannot pass non-string to std::string
 * The schema must be a JSON string, not an object. Grammar init still fails
 * on some devices, so callers retry the same request with no response_format.
 */

const GRAMMAR_KINDS = new Set(["particle", "iru", "conjugation", "politeness"]);
const EXAMPLE_REWRITE = "水を飲みます。";

/** Schema for one request. `id` is an enum of the rule ids, and the array length is fixed. */
export function feedbackSchema(findings = []) {
  const ids = findings.map((item) => item?.id).filter(Boolean);
  const idSchema = ids.length ? { type: "string", enum: ids } : { type: "string" };
  return {
    type: "object",
    properties: {
      explanations: {
        type: "array",
        minItems: ids.length,
        maxItems: ids.length,
        items: {
          type: "object",
          properties: {
            id: idSchema,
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
  };
}

export const FEEDBACK_SCHEMA = JSON.stringify(feedbackSchema([]));

export function jsonObjectFormat(findings) {
  const schema = findings ? JSON.stringify(feedbackSchema(findings)) : FEEDBACK_SCHEMA;
  return { type: "json_object", schema };
}

/** Rules own the spans. The model only explains them in Korean and rewrites once. */
export const TASK = "친구의 주말 파티 초대를 정중하게 거절하기";

export const SYSTEM_PROMPT = `JSONのみ。idは規則のidをそのまま書け。説明は韓国語で1文。rewriteは日本語の丁寧体で1文。notesは答えの中の語だけ、韓国語。scoreは1から5。
例:{"explanations":[{"id":"f1","ko":"조사가 빠졌습니다."}],"rewrite":"${EXAMPLE_REWRITE}","notes":[],"score":2}`;

export function userPrompt(answer, findings = []) {
  const rules = findings.length
    ? findings.map((item) => `${item.id} ${item.span || ""}→${item.fix || (item.span ? "削除" : "")}`).join("\n")
    : "なし";
  return `課題:${TASK}\n答え:${answer}\n規則:\n${rules}`;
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

export function scriptCounts(text) {
  let jp = 0;
  let hangul = 0;
  let latin = 0;
  for (const char of String(text || "")) {
    if (/\s/u.test(char)) continue;
    if (/[\u3040-\u309f\u30a0-\u30ff\u4e00-\u9fff]/u.test(char)) jp += 1;
    else if (/[\uac00-\ud7a3]/u.test(char)) hangul += 1;
    else if (/[A-Za-z]/u.test(char)) latin += 1;
  }
  return { jp, hangul, latin, letters: jp + hangul + latin };
}

/** A rewrite must be mostly kana/kanji, with no Hangul and little Latin. */
export function japaneseEnough(text) {
  const { jp, hangul, latin, letters } = scriptCounts(text);
  if (letters < 4 || hangul > 0) return false;
  if (latin / letters > 0.2) return false;
  return jp / letters >= 0.7;
}

export function overlapRatio(left, right) {
  const a = compact(left);
  const b = compact(right);
  if (!a || !b) return 0;
  const bag = new Map();
  for (const char of a) bag.set(char, (bag.get(char) || 0) + 1);
  let shared = 0;
  for (const char of b) {
    const count = bag.get(char) || 0;
    if (count > 0) {
      bag.set(char, count - 1);
      shared += 1;
    }
  }
  return shared / Math.max(a.length, b.length);
}

export function divergesWildly(answer, rewrite) {
  const left = compact(answer);
  const right = compact(rewrite);
  if (!left || !right) return true;
  const ratio = right.length / left.length;
  if (ratio < 0.45 || ratio > 2.2) return true;
  return overlapRatio(left, right) < 0.4;
}

function echoesExample(rewrite, answer) {
  return rewrite.includes(EXAMPLE_REWRITE) && !String(answer || "").includes(EXAMPLE_REWRITE);
}

function echoesTask(text) {
  const note = compact(text);
  const task = compact(TASK);
  if (!note || !task) return false;
  if (note.includes(task) || (task.includes(note) && note.length >= 8)) return true;
  return overlapRatio(note, task) >= 0.6;
}

function idCompatible(expected, got) {
  const want = String(expected || "").trim();
  const have = String(got || "").trim();
  if (!want || !have || want === have) return false;
  if (have.startsWith(`${want} `) || have.startsWith(`${want}:`)) return true;
  const num = /^f(\d+)$/.exec(want);
  if (!num) return false;
  return have === num[1] || have.startsWith(`${num[1]} `) || have.startsWith(`${num[1]}:`);
}

function assignExplanations(findings, raw) {
  const pool = (raw || []).map((item, index) => ({ ...item, index, used: false }));
  const take = (pred) => {
    const found = pool.find((item) => !item.used && pred(item));
    if (found) found.used = true;
    return found || null;
  };
  return findings.map((finding, index) => {
    return (
      take((item) => item.id === finding.id) ||
      take((item) => idCompatible(finding.id, item.id)) ||
      take((item) => item.index === index)
    );
  });
}

function settleScore(modelScore, findings) {
  const grammar = findings.some((item) => GRAMMAR_KINDS.has(item.kind));
  const any = findings.length > 0;
  let score = modelScore;
  let scoreCapped = false;
  if (score == null) score = grammar ? 3 : any ? 4 : 5;
  if (grammar && score > 3) {
    score = 3;
    scoreCapped = true;
  } else if (!grammar && any && score > 4) {
    score = 4;
    scoreCapped = true;
  }
  if (score < 1) score = 1;
  if (score > 5) score = 5;
  return { score, scoreCapped };
}

/**
 * Keep rule spans as truth. Match explanation ids loosely, drop non-Korean text,
 * and replace a rewrite that is not polite Japanese.
 */
export function validateHybrid(answer, findings, parsed, applyFixes) {
  const warnings = [];
  const list = Array.isArray(findings) ? findings : [];
  const source = parsed?.ok ? parsed : null;
  const haystack = String(answer || "");
  if (!source) warnings.push("LLM JSON을 읽지 못했습니다.");
  if (source?.repairedJson) warnings.push("잘린 JSON을 이어서 읽었습니다.");
  for (const error of source?.errors || []) {
    if (error?.span && !haystack.includes(error.span)) {
      warnings.push(`답에 없는 범위를 지적했습니다: ${error.span}`);
    }
  }
  const matched = assignExplanations(list, source?.explanations || []);
  const explanations = list.map((finding, index) => {
    const ko = matched[index]?.ko || "";
    if (!ko) {
      warnings.push(`한국어 설명이 없습니다: ${finding.id}`);
      return { ...finding, ko: finding.message || "", koSource: "rule" };
    }
    if (!koreanEnough(ko)) {
      warnings.push(`설명이 한국어가 아닙니다: ${finding.id}`);
      return { ...finding, ko: finding.message || "", koSource: "rule" };
    }
    return { ...finding, ko, koSource: "ai" };
  });
  const notes = [];
  for (const note of source?.notes || []) {
    if (note.span && !haystack.includes(note.span)) {
      warnings.push(`답에 없는 범위를 지적했습니다: ${note.span}`);
      continue;
    }
    if (note.ko && echoesTask(note.ko)) {
      warnings.push("추가 설명이 과제 문장을 반복합니다.");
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
  let rewriteSource = "llm";
  const same = compact(rewrite) === compact(answer);
  const japanese = japaneseEnough(rewrite);
  const echoed = echoesExample(rewrite, answer);
  const apply = typeof applyFixes === "function" ? applyFixes : (text) => text;
  if (list.length) {
    if (!rewrite || !japanese || same || echoed) {
      warnings.push(
        !rewrite ? "고친 문장이 없습니다." : !japanese || echoed ? "고친 문장이 일본어가 아닙니다." : "고친 문장이 입력과 같습니다.",
      );
      const repaired = apply(answer, list);
      rewrite = compact(repaired) === compact(answer) ? answer : repaired;
      repairedRewrite = true;
      rewriteSource = compact(rewrite) === compact(answer) ? "original" : "rules";
    }
  } else if (!rewrite || !japanese || divergesWildly(answer, rewrite) || echoed) {
    warnings.push(rewrite ? "고친 문장을 쓰지 않고 원문을 유지했습니다." : "고친 문장이 없습니다.");
    rewrite = answer;
    repairedRewrite = true;
    rewriteSource = "original";
  }
  const settled = settleScore(source?.score ?? null, list);
  if (settled.scoreCapped) warnings.push("문법 오류가 있어 자연스러움 점수를 낮췄습니다.");
  return {
    explanations,
    notes,
    rewrite,
    score: settled.score,
    scoreCapped: settled.scoreCapped,
    warnings,
    repairedRewrite,
    rewriteSource,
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
export async function runJsonThenPlain(run, request, format) {
  const { response_format: ignored, ...plain } = request || {};
  void ignored;
  const responseFormat = format || jsonObjectFormat();
  try {
    const result = await run({ ...plain, response_format: responseFormat });
    return { result, outputPath: "json_object", jsonModeError: "" };
  } catch (error) {
    if (isFatalGenerationError(error)) throw error;
    const result = await run(plain);
    return { result, outputPath: "plain", jsonModeError: errorText(error) };
  }
}
