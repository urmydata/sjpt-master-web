/**
 * Pure view models for scores, transcripts, and the practice timer.
 * Agent C owns this file.
 */

import { LABEL_AI, LABEL_CLEAN, LABEL_RULES } from "../ai-comment.js?v=__BUILD_SHA__";
import { SCORE_WEIGHTS } from "../grader.js?v=__BUILD_SHA__";
import { isWeakAttempt } from "../store.js?v=__BUILD_SHA__";

export const BREAKDOWN_ROWS = [
  { key: "keywords", label: "키워드·문형" },
  { key: "amount", label: "발화량" },
  { key: "fluency", label: "유창성" },
  { key: "completion", label: "완성·경어" },
];

const PHASE_LABELS = {
  idle: "대기",
  listening: "질문 듣는 중",
  preparing: "준비",
  recording: "답변",
  done: "완료",
};

/**
 * @param {number} value
 */
export function formatScore(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "–";
  const rounded = Math.round(number * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/**
 * @param {number} ms
 */
export function formatClock(ms) {
  const safe = Math.max(0, Number(ms) || 0);
  const total = Math.ceil(safe / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * @param {string} phase
 */
export function phaseLabel(phase) {
  return PHASE_LABELS[phase] || PHASE_LABELS.idle;
}

/**
 * @param {object} state
 * @param {object} question
 */
export function timerModel(state, question) {
  const phase = state?.phase || "idle";
  const timing = question?.timing || { prep_sec: 0, answer_sec: 0 };
  const hasClock = typeof state?.remainingMs === "number" && Number.isFinite(state.remainingMs);
  let staticSec = timing.answer_sec || 0;
  if (phase === "preparing") staticSec = timing.prep_sec || 0;
  if (phase === "listening") staticSec = null;
  return {
    phase,
    caption: phaseLabel(phase),
    clock: hasClock ? formatClock(state.remainingMs) : staticSec == null ? "–" : formatClock(staticSec * 1000),
    counting: hasClock,
    budget: timing.prep_sec > 0 ? `준비 ${timing.prep_sec}초 · 답변 ${timing.answer_sec}초` : `답변 ${timing.answer_sec}초`,
  };
}

/**
 * @param {object[] | null | undefined} questions
 * @param {string | number | null} part
 * @param {string | null} level
 */
export function filterQuestions(questions, part, level) {
  const partNum = part && part !== "all" ? Number(part) : null;
  const levelName = level && level !== "all" ? level : null;
  return (questions ?? []).filter((question) => {
    if (partNum && question.part !== partNum) return false;
    if (levelName && question.level !== levelName) return false;
    return true;
  });
}

/**
 * @param {object | null | undefined} item
 */
export function scoreBadge(item) {
  if (!item || typeof item.score !== "number" || !Number.isFinite(item.score)) {
    return { label: "미응시", tone: "todo" };
  }
  if (isWeakAttempt(item)) return { label: `약점 ${formatScore(item.score)}점`, tone: "weak" };
  return { label: `완료 ${formatScore(item.score)}점`, tone: "done" };
}

/**
 * @param {object | null | undefined} breakdown
 */
export function breakdownRows(breakdown) {
  if (!breakdown || typeof breakdown !== "object") return [];
  return BREAKDOWN_ROWS.map((row) => ({
    ...row,
    value: Number(breakdown[row.key]) || 0,
    max: SCORE_WEIGHTS[row.key],
  }));
}

/**
 * Highlight ranges are indexes into the transcript, or a `span` / `text` to find.
 * @param {string} text
 * @param {object[]} [findings]
 */
export function transcriptPieces(text, findings = []) {
  const source = String(text ?? "");
  const marks = [];
  for (const finding of findings ?? []) {
    if (!finding || typeof finding !== "object") continue;
    let start = Number(finding.start);
    let end = Number(finding.end);
    if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start) {
      const span = finding.span || finding.text;
      if (!span) continue;
      start = source.indexOf(String(span));
      if (start < 0) continue;
      end = start + String(span).length;
    }
    marks.push({
      start,
      end,
      explanation: finding.message || finding.explanation || finding.issue || "",
    });
  }
  marks.sort((a, b) => a.start - b.start);
  const pieces = [];
  let cursor = 0;
  for (const mark of marks) {
    const start = Math.max(cursor, Math.min(source.length, mark.start));
    const end = Math.max(start, Math.min(source.length, mark.end));
    if (start > cursor) pieces.push({ text: source.slice(cursor, start), mark: false, explanation: "" });
    if (end > start) pieces.push({ text: source.slice(start, end), mark: true, explanation: mark.explanation });
    cursor = Math.max(cursor, end);
  }
  if (cursor < source.length) pieces.push({ text: source.slice(cursor), mark: false, explanation: "" });
  if (!pieces.length) pieces.push({ text: source, mark: false, explanation: "" });
  return pieces;
}

/**
 * @param {object | null | undefined} ai
 */
export function aiPresentation(ai) {
  if (!ai) return { kind: "empty" };
  if (ai.pending) return { kind: "pending" };
  const accepted = Boolean(ai.accepted);
  const findings = Array.isArray(ai.findings) ? ai.findings : [];
  const suggestion = accepted ? ai.rewrite || null : ai.repair || ai.rule_text || ai.rewrite || null;
  const label = ai.label || (accepted ? LABEL_AI : findings.length || suggestion ? LABEL_RULES : LABEL_CLEAN);
  return {
    kind: accepted ? "polished" : "rules",
    label,
    suggestion: suggestion || null,
    note: ai.note || "",
    findings,
  };
}

/**
 * Build an Attempt from typed text. When the session already returned one,
 * the typed sentence replaces its transcript and the rest is kept.
 * @param {object} question
 * @param {string} transcript
 * @param {object | null} [base]
 */
export function attemptFromText(question, transcript, base = null) {
  const attempt = base && typeof base === "object" ? { ...base } : {
    elapsedMs: 0,
    answerLimitSec: question?.timing?.answer_sec ?? 0,
    silence: { longPauses: 0, pauseMs: [] },
    fillers: [],
    audio: null,
    part4Marks: question?.part === 4 ? { at6: false, at13: false } : null,
  };
  attempt.question = question;
  attempt.transcript = transcript;
  if (!attempt.silence) attempt.silence = { longPauses: 0, pauseMs: [] };
  if (!Array.isArray(attempt.fillers)) attempt.fillers = [];
  if (attempt.answerLimitSec == null) attempt.answerLimitSec = question?.timing?.answer_sec ?? 0;
  return attempt;
}
