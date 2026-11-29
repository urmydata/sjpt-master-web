/**
 * Rule findings plus the lab's rewrite check. Agent B owns this file.
 * The model may only supply a polite Japanese rewrite and a 1–5 score.
 * A rewrite that fails validation does not replace the rules repair, and
 * neither path writes the SJPT score.
 */
import { analyzeJapanese, applyRuleFixes, parseFeedback, stripEmptyThink } from "../lab/analyze.js?v=__BUILD_SHA__";
import {
  SYSTEM_PROMPT,
  japaneseEnough,
  polishMaxTokens,
  runJsonThenPlain,
  stripRewriteLabel,
  userPrompt,
  validateHybrid,
} from "../lab/llm-output.js?v=__BUILD_SHA__";

export const LABEL_AI = "AI 다듬기";
export const LABEL_RULES = "규칙 수정";
export const LABEL_CLEAN = "발견된 문법 오류 없음";

export function tokensFromCase(item) {
  return (item?.tokens || []).map((token) => ({
    surface_form: token.surface,
    pos: token.pos,
    pos_detail_1: token.detail || "*",
    conjugated_form: token.form || "*",
    basic_form: token.basic || token.surface,
  }));
}

export function ruleFindings(transcript, tokens) {
  return analyzeJapanese(String(transcript || ""), Array.isArray(tokens) ? tokens : []);
}

export function modelRequest(transcript, findings) {
  const repaired = applyRuleFixes(transcript, findings);
  return {
    repaired,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userPrompt(repaired, findings) },
    ],
    temperature: 0.2,
    top_p: 0.85,
    max_tokens: polishMaxTokens(repaired),
    stream: true,
    stream_options: { include_usage: true },
    extra_body: { enable_thinking: false },
  };
}

function compact(text) {
  return String(text || "").replace(/\s+/g, "");
}

function parsePolishRaw(raw) {
  const parsed = parseFeedback(raw);
  if (parsed.ok) return parsed;
  const plain = stripRewriteLabel(stripEmptyThink(raw)).trim();
  if (plain && !plain.includes("{") && japaneseEnough(plain)) {
    return { ok: true, rewrite: plain, score: null, raw: plain };
  }
  return parsed;
}

/**
 * @param {{ transcript: string, findings: object[], raw?: string, modelRan?: boolean }} input
 */
export function buildComment(input) {
  const transcript = String(input?.transcript || "");
  const findings = Array.isArray(input?.findings) ? input.findings : [];
  const messages = findings.map((finding) => finding.message).filter(Boolean);
  const modelRan = Boolean(input?.modelRan);
  const raw = stripEmptyThink(String(input?.raw || ""));
  const request = modelRequest(transcript, findings);
  const llmUserPrompt = request.messages[1]?.content || "";
  if (!modelRan) {
    const out = rulesOnly(transcript, findings, messages, "unavailable", []);
    return { ...out, llmUserPrompt: null, llmRaw: null };
  }
  const parsed = raw ? parsePolishRaw(raw) : { ok: false, raw };
  const hybrid = validateHybrid(transcript, findings, parsed.ok ? parsed : null, applyRuleFixes);
  const llmRaw = raw || null;
  if (hybrid.rewriteSource === "llm") {
    const note = [LABEL_AI, ...messages, `자연스러움 ${hybrid.score}/5`].filter(Boolean).join("\n");
    return {
      rewrite: hybrid.rewrite,
      note,
      accepted: true,
      label: LABEL_AI,
      findings,
      naturalness: hybrid.score,
      repair: null,
      source: "llm",
      warnings: hybrid.warnings,
      llmUserPrompt,
      llmRaw,
    };
  }
  if (hybrid.rewriteSource === "llm-unchanged") {
    const note = [...messages, `자연스러움 ${hybrid.score}/5`].filter(Boolean).join("\n") || null;
    return {
      rewrite: null,
      note,
      accepted: true,
      label: null,
      findings,
      naturalness: hybrid.score,
      repair: compact(hybrid.rewrite) !== compact(transcript) ? hybrid.rewrite : null,
      source: "llm-unchanged",
      warnings: hybrid.warnings,
      llmUserPrompt,
      llmRaw,
    };
  }
  const comment = rulesOnly(transcript, findings, messages, hybrid.rewriteSource || "rules", hybrid.warnings);
  comment.naturalness = hybrid.score;
  comment.llmUserPrompt = llmUserPrompt;
  comment.llmRaw = llmRaw;
  if (hybrid.rewrite && compact(hybrid.rewrite) !== compact(transcript)) comment.repair = hybrid.rewrite;
  return comment;
}

function rulesOnly(transcript, findings, messages, source, warnings) {
  const repair = applyRuleFixes(transcript, findings);
  const changed = compact(repair) !== compact(transcript);
  const hasFindings = findings.length > 0;
  return {
    rewrite: null,
    note: messages.length ? messages.join("\n") : null,
    accepted: false,
    label: hasFindings || changed ? LABEL_RULES : LABEL_CLEAN,
    findings,
    naturalness: null,
    repair: changed ? repair : null,
    source,
    warnings: warnings || [],
  };
}

export async function completeWithFormat(generate, transcript, findings) {
  const request = modelRequest(transcript, findings);
  const outcome = await runJsonThenPlain(generate, request);
  const raw = typeof outcome.result === "string" ? outcome.result : outcome.result?.raw || "";
  return { raw: stripEmptyThink(raw), outputPath: outcome.outputPath, jsonModeError: outcome.jsonModeError };
}

/**
 * Harness verdict. A planted error passes when the rules saw every expected
 * kind and, once a model ran, the lab validation kept the rewrite.
 * A clean answer passes when there is no finding and the model either kept
 * a rewrite or left the sentence alone.
 */
export function judgeAiCase(item, outcome) {
  const findings = outcome?.findings || [];
  const kinds = new Set(findings.map((finding) => finding.kind));
  const modelRan = Boolean(outcome?.modelRan);
  if (item?.clean) {
    const rulesOk = findings.length === 0;
    if (!modelRan) return { pass: rulesOk, rulesOk, rewriteOk: null };
    const rewriteOk = outcome.source === "llm" || outcome.source === "llm-unchanged" || outcome.source === "original";
    return { pass: rulesOk && rewriteOk, rulesOk, rewriteOk };
  }
  const rulesOk = (item?.expectKinds || []).every((kind) => kinds.has(kind));
  if (!modelRan) return { pass: rulesOk, rulesOk, rewriteOk: null };
  const rewriteOk = outcome?.accepted === true && (outcome?.source === "llm" || outcome?.source === "llm-unchanged");
  return { pass: rulesOk && rewriteOk, rulesOk, rewriteOk };
}

export function passRate(verdicts) {
  const list = verdicts || [];
  if (!list.length) return 0;
  return list.filter((item) => item.pass).length / list.length;
}