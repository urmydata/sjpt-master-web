/**
 * WebLLM 0.2.89 compiles `response_format: { type: "json_object" }` with
 * `compileJSONSchema(schema)`. Omitting `schema` passes `undefined` into a
 * C++ string and throws:
 * GrammarMatcherInitError: ... Cannot pass non-string to std::string
 * The schema must be a JSON string, not an object. Grammar init still fails
 * on some devices, so callers retry the same request with no response_format.
 */

const GRAMMAR_KINDS = new Set(["particle", "iru", "conjugation", "politeness"]);

/** The model only rewrites. Rule text is the explanation. */
export function feedbackSchema() {
  return {
    type: "object",
    properties: {
      rewrite: { type: "string" },
      score: { type: "integer" },
    },
    required: ["rewrite", "score"],
  };
}

export const FEEDBACK_SCHEMA = JSON.stringify(feedbackSchema([]));

export function jsonObjectFormat() {
  return { type: "json_object", schema: FEEDBACK_SCHEMA };
}

/** Rules own the explanation. The model only polishes an already-repaired draft. */
export const TASK = "친구의 주말 파티 초대를 정중하게 거절하기";

export const SYSTEM_PROMPT = `あなたは日本語の文章を少し自然に整える助手です。入力の文法修正は済んでいます。意味と直した箇所は変えず、丁寧体のままつながりや言い回しだけ整えてください。
出力はJSONのみ。キーはrewriteとscore。rewriteは整えた全文だけ。scoreは1から5の整数。説明や前置きは書かない。

例1
入力:「すみません、週末は予定がありますので、パーティーに行けません。」
{"rewrite":"申し訳ございませんが、週末は予定がありますので、パーティーには行けません。","score":4}

例2
入力:「図書館に行きます。」
{"rewrite":"図書館へ行きます。","score":4}

例3
入力:「すみません、先約があります。」
{"rewrite":"すみません、先約がございます。","score":4}`;

/** Primary input is the rule-repaired sentence; the raw transcript stays out of the prompt. */
export function userPrompt(repaired, findings = []) {
  void findings;
  return `入力:「${String(repaired || "").trim()}」`;
}

const LEADING_LABEL = /^(?:書き換え|答弁|回答|修正文|修正|答え|答|直し)\s*[:：]\s*/u;

/** Drop an echoed prompt label such as 答え： or 答弁： from the start of a rewrite. */
export function stripRewriteLabel(text) {
  let value = String(text || "").trim();
  for (let i = 0; i < 3 && LEADING_LABEL.test(value); i += 1) {
    value = value.replace(LEADING_LABEL, "").trim();
  }
  return value;
}

function compact(text) {
  return String(text || "").replace(/\s+/g, "").trim();
}

const ALLOWED_LATIN = new Set(["ai", "ok", "ng"]);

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

function countedLatin(text) {
  const raw = String(text || "");
  let latin = 0;
  let allowed = 0;
  const tokens = raw.match(/[A-Za-z]+/g) || [];
  for (const token of tokens) {
    if (ALLOWED_LATIN.has(token.toLowerCase())) {
      allowed += token.length;
    } else {
      latin += token.length;
    }
  }
  return { latin, allowed };
}

/** A rewrite must be mostly kana/kanji, with no Hangul and little Latin. */
export function japaneseEnough(text) {
  const { jp, hangul, letters } = scriptCounts(text);
  const { latin } = countedLatin(text);
  if (letters < 4 || hangul > 0) return false;
  const lettersNoLatinAllow = letters - countedLatin(text).allowed;
  const latinDenom = Math.max(lettersNoLatinAllow, 1);
  if (latin / latinDenom > 0.2) return false;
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

/** A rewrite that is much shorter than the baseline, or shares little of it, is a fragment. */
export function isFragmentRewrite(baseline, rewrite) {
  const left = compact(baseline);
  const right = compact(rewrite);
  if (!left || !right) return true;
  if (right.length < left.length * 0.6) return true;
  return overlapRatio(left, right) < 0.4;
}

/** A span counts only when the repair removed it and the polish brought it back. */
export function leftoverSpan(rewrite, findings, answer, repaired) {
  const text = String(rewrite || "");
  const source = String(answer || "");
  const base = String(repaired ?? answer ?? "");
  for (const finding of findings || []) {
    for (const part of String(finding.span || "").split("·")) {
      const piece = part.trim();
      if (!piece || !text.includes(piece)) continue;
      if (!source.includes(piece)) continue;
      if (!base.includes(piece)) return piece;
    }
  }
  return "";
}

function awkwardPolite(rewrite) {
  return /すみません[ねな]/.test(String(rewrite || ""));
}

const NEGATION = /ません|ない|ぬ|できない|できません|なかった/;

function fixPieces(finding) {
  const fix = typeof finding?.fix === "string" ? finding.fix.trim() : "";
  if (!fix) return [];
  if (fix.includes("·")) return fix.split("·").map((part) => part.trim()).filter(Boolean);
  return [fix];
}

function acceptedFixes(piece) {
  const options = [piece];
  if (piece.includes("に")) options.push(piece.replace("に", "には"));
  if (piece.includes("あります")) options.push(piece.replaceAll("あります", "ございます"));
  if (piece.includes("ありません")) options.push(piece.replaceAll("ありません", "ございません"));
  if (piece === "すみません") {
    options.push("申し訳ありません", "申し訳ございません", "申し訳ございませんが");
  }
  return options;
}

/**
 * Corrections already present in the repaired baseline must not disappear in the polish.
 * A close rephrase of the baseline still passes.
 */
export function missingRequiredFix(rewrite, findings, repaired) {
  const text = compact(rewrite);
  const base = compact(repaired);
  for (const finding of findings || []) {
    for (const piece of fixPieces(finding)) {
      if (!piece || !base.includes(compact(piece))) continue;
      if (acceptedFixes(piece).some((option) => option && text.includes(compact(option)))) continue;
      if (overlapRatio(text, base) >= 0.72) continue;
      return piece;
    }
    const span = String(finding.span || "").split("·")[0]?.trim();
    if (!span) continue;
    if (base.includes(span)) continue;
    if (text.includes(span)) return span;
  }
  return "";
}

/** A refusal that was negative must stay negative. */
export function negationDropped(baseline, rewrite) {
  const source = String(baseline || "");
  if (!NEGATION.test(source)) return false;
  return !NEGATION.test(String(rewrite || ""));
}

function ruleBase(findings) {
  if (!findings.length) return 5;
  const grammar = findings.filter((item) => GRAMMAR_KINDS.has(item.kind)).length;
  const other = findings.length - grammar;
  let score = grammar ? 3 : 4;
  score -= Math.min(2, Math.max(0, grammar - 1) + other);
  return Math.max(1, score);
}

/** Rule count sets the score. The model can nudge it by one, inside the floor and cap. */
export function settleScore(modelScore, findings) {
  const has = findings.length > 0;
  let base = ruleBase(findings);
  if (has) base = Math.min(base, 3);
  let score = base;
  if (modelScore != null) {
    const delta = Math.max(-1, Math.min(1, modelScore - base));
    score = base + delta;
  }
  score = has ? Math.min(3, Math.max(1, score)) : Math.min(5, Math.max(4, score));
  return { score, scoreCapped: modelScore != null && score !== modelScore };
}

function judgeRewrite(rewrite, answer, baseline, findings) {
  return {
    japanese: japaneseEnough(rewrite),
    stuck: leftoverSpan(rewrite, findings, answer, baseline),
    fragment: isFragmentRewrite(baseline || answer, rewrite),
    polite: awkwardPolite(rewrite),
    missing: findings.length ? missingRequiredFix(rewrite, findings, baseline) : "",
    dropped: negationDropped(baseline || answer, rewrite),
    sameBaseline: compact(rewrite) === compact(baseline),
    echoedAnswer: compact(rewrite) === compact(answer) && compact(baseline) !== compact(answer),
  };
}

/**
 * Accept a Japanese polish only when it keeps the rule repair and does not
 * reintroduce a finding span. Otherwise use the rule fixes.
 */
export function validateHybrid(answer, findings, parsed, applyFixes) {
  const warnings = [];
  const list = Array.isArray(findings) ? findings : [];
  const source = parsed?.ok ? parsed : null;
  if (!source) warnings.push("LLM JSON을 읽지 못했습니다.");
  if (source?.repairedJson) warnings.push("잘린 JSON을 이어서 읽었습니다.");
  const apply = typeof applyFixes === "function" ? applyFixes : (text) => text;
  const baseline = list.length ? apply(answer, list) : answer;
  let rewrite = stripRewriteLabel(source?.rewrite || "");
  let repairedRewrite = false;
  let rewriteSource = "llm";

  const fail = (reason, checks) => {
    if (!rewrite) warnings.push("고친 문장이 없습니다.");
    else if (!checks.japanese || checks.polite) warnings.push("고친 문장이 일본어가 아닙니다.");
    else if (checks.stuck) warnings.push(`고친 문장에 틀린 부분이 남아 있습니다: ${checks.stuck}`);
    else if (checks.missing) warnings.push(`규칙 수정이 문장에 없습니다: ${checks.missing}`);
    else if (checks.dropped) warnings.push("거절의 부정 표현이 빠졌습니다.");
    else if (checks.fragment) warnings.push("고친 문장이 너무 짧거나 원문과 다릅니다.");
    else if (checks.echoedAnswer) warnings.push("고친 문장에 오류가 그대로 남았습니다.");
  };

  let checks = judgeRewrite(rewrite, answer, baseline, list);
  let bad =
    !rewrite ||
    !checks.japanese ||
    checks.stuck ||
    checks.fragment ||
    checks.polite ||
    Boolean(checks.missing) ||
    checks.dropped ||
    checks.echoedAnswer;

  if (!bad && checks.sameBaseline) {
    rewriteSource = "llm-unchanged";
  }

  if (bad && rewrite && (checks.stuck || checks.missing) && list.length) {
    const refixed = apply(rewrite, list);
    const retry = judgeRewrite(refixed, answer, baseline, list);
    const retryBad =
      !refixed ||
      !retry.japanese ||
      retry.stuck ||
      retry.fragment ||
      retry.polite ||
      Boolean(retry.missing) ||
      retry.dropped ||
      retry.echoedAnswer;
    if (!retryBad) {
      rewrite = refixed;
      checks = retry;
      bad = false;
      repairedRewrite = true;
      rewriteSource = retry.sameBaseline ? "llm-unchanged" : "llm";
    }
  }

  if (bad) {
    fail("", checks);
    if (list.length) {
      rewrite = compact(baseline) === compact(answer) ? answer : baseline;
      rewriteSource = compact(baseline) === compact(answer) ? "original" : "rules";
    } else {
      rewrite = answer;
      rewriteSource = "original";
    }
    repairedRewrite = true;
  }

  const settled = settleScore(source?.score ?? null, list);
  if (settled.scoreCapped) warnings.push(list.length ? "오류가 있어 점수를 3 이하로 맞췄습니다." : "맞는 문장이라 점수를 4 이상으로 맞췄습니다.");
  return {
    findings: list,
    rewrite,
    score: settled.score,
    scoreCapped: settled.scoreCapped,
    warnings,
    repairedRewrite,
    rewriteSource,
    baseline,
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

/** Rough token budget for polish: short outputs relative to the repaired draft. */
export function polishMaxTokens(repaired) {
  const len = String(repaired || "").length;
  return Math.min(220, Math.max(48, Math.ceil(len * 1.35)));
}