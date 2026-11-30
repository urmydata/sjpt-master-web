/**
 * Rules-only score. Agent B owns this file.
 * Qwen3.5-2B commentary must not change total, breakdown, validity, skills,
 * or expected_level. See docs/CONTRACTS.md and docs/SEVEN_PART_PLAN.md.
 */
import { analyzeJapanese } from "../lab/analyze.js";
import { peekTokenizer, setTokenizer as setGlobalTokenizer } from "./grader-tokenize.js?v=__BUILD_SHA__";
export { setGlobalTokenizer as setTokenizer };
import { scoreAttemptV2 } from "./grader-match.js?v=__BUILD_SHA__";
import { scoreAttemptV2 as scoreAttemptMain } from "./grader-match-main.js?v=__BUILD_SHA__";
import { isKatakanaDominant } from "./grader-signals.js?v=__BUILD_SHA__";

export const SCORE_WEIGHTS = {
  task: 35,
  grammar: 20,
  vocab: 15,
  fluency: 30,
};

export const SCORE_WEIGHTS_V1 = {
  keywords: 40,
  amount: 30,
  fluency: 15,
  completion: 15,
};

export const GRADE_VERSION = 2;
export const EXPECTED_LEVEL_LABEL = "예상 등급 (참고용)";
export const LEVEL_LABEL = "예상 레벨";
export const PRACTICE_SCORE_LABEL = "앱 연습 배점";

export const DISCLAIMER_KO =
  "이 결과는 공식 SJPT 성적이 아닙니다. 공식 시험은 문항 배점 없이 1–10레벨로 평가하고, 문법·어휘·발음·유창성을 그 레벨 안의 상·중·하로 보여 줍니다. 여기의 레벨과 상·중·하는 규칙으로 추정한 값입니다. 발음은 측정하지 않아 「측정 불가」로 표시합니다.";

export const UNCERTAIN_VALIDITY_LABEL =
  "질문 주제와 연결되는 내용이 보이지 않아요. 질문에 직접 답했는지 확인해 보세요.";

const QUESTION_LEVEL_CAP = { 초급: 4, 중급: 8, 상급: 10 };
const PART_LEVEL_CAP = { 1: 4, 2: 3, 3: 6, 4: 7, 5: 10, 6: 8, 7: 9 };

/**
 * @param {number} total
 * @returns {{ label: string, band: string, min: number, max: number }}
 */
export function expectedLevel(total) {
  const score = Number(total);
  let band = "Lv1–2";
  let min = 1;
  let max = 2;
  if (score >= 92) {
    band = "Lv9–10";
    min = 9;
    max = 10;
  } else if (score >= 80) {
    band = "Lv7–8";
    min = 7;
    max = 8;
  } else if (score >= 65) {
    band = "Lv5–6";
    min = 5;
    max = 6;
  } else if (score >= 50) {
    band = "Lv3–4";
    min = 3;
    max = 4;
  }
  return { label: EXPECTED_LEVEL_LABEL, band, min, max };
}

export function levelFromPracticeScore(total) {
  const score = Number(total);
  if (!Number.isFinite(score) || score < 0) return 1;
  if (score >= 95) return 10;
  if (score >= 88) return 9;
  if (score >= 80) return 8;
  if (score >= 70) return 7;
  if (score >= 60) return 6;
  if (score >= 50) return 5;
  if (score >= 40) return 4;
  if (score >= 25) return 3;
  if (score >= 10) return 2;
  return 1;
}

export function skillMark(points, max) {
  const ratio = max > 0 ? Number(points) / max : 0;
  if (ratio >= 0.8) return "상";
  if (ratio >= 0.5) return "중";
  return "하";
}

/**
 * @param {number} rawLevel
 * @param {object} question
 * @param {"missing"|"invalid"|"ok"|"uncertain"} validity
 */
export function applyLevelCaps(rawLevel, question, validity) {
  const caps = [];
  const qCap = QUESTION_LEVEL_CAP[question?.level];
  if (qCap) caps.push({ level: qCap, reason: "question_level" });
  const partCap = PART_LEVEL_CAP[Number(question?.part)];
  if (partCap) caps.push({ level: partCap, reason: "part" });
  if (validity === "missing" || validity === "invalid") caps.push({ level: 2, reason: "validity" });
  if (validity === "uncertain" && qCap && qCap > 1) {
    caps.push({ level: qCap - 1, reason: "validity_uncertain" });
  }

  let level = rawLevel;
  let capReason = null;
  let cappedFrom = rawLevel;
  for (const cap of caps) {
    if (level > cap.level) {
      level = cap.level;
      capReason = cap.reason;
      cappedFrom = rawLevel;
    }
  }
  if (validity === "missing") {
    level = 1;
    capReason = "validity";
    cappedFrom = rawLevel;
  }
  return { level, capped_from: cappedFrom, cap_reason: capReason };
}

function buildSkills(breakdown, validity) {
  const grammarMark = skillMark(breakdown.grammar, SCORE_WEIGHTS.grammar);
  const vocabMark = skillMark(breakdown.vocab, SCORE_WEIGHTS.vocab);
  let fluencyMark = skillMark(breakdown.fluency, SCORE_WEIGHTS.fluency);
  if (validity === "invalid" && fluencyMark === "상") fluencyMark = "중";
  return {
    grammar: { points: breakdown.grammar, max: SCORE_WEIGHTS.grammar, mark: grammarMark },
    vocab: { points: breakdown.vocab, max: SCORE_WEIGHTS.vocab, mark: vocabMark },
    pronunciation: { points: null, max: null, mark: null, label: "측정 불가" },
    fluency: { points: breakdown.fluency, max: SCORE_WEIGHTS.fluency, mark: fluencyMark },
  };
}

/**
 * @param {Attempt} attempt
 */
export function gradeAnswer(attempt) {
  const tokenizer = peekTokenizer();
  const tokenize = tokenizer ? (text) => tokenizer.tokenize(text) : null;
  // Katakana-dominant answers take main's scorer, including its level.
  // Loanword mixes and kanji or hiragana answers stay on this branch.
  const useMain = isKatakanaDominant(attempt?.transcript);
  const scored = useMain
    ? scoreAttemptMain(attempt, tokenize, analyzeJapanese)
    : scoreAttemptV2(attempt, tokenize, analyzeJapanese);
  const taskCounted = scored.validity === "ok" || scored.validity === "uncertain";
  const breakdown = {
    task: taskCounted ? scored.task : 0,
    grammar: scored.validity === "missing" ? 0 : scored.grammar.points,
    vocab: scored.validity === "missing" ? 0 : scored.vocab.points,
    fluency: scored.fluency,
  };
  const total = breakdown.task + breakdown.grammar + breakdown.vocab + breakdown.fluency;
  const rawLevel = levelFromPracticeScore(total);
  const capped = applyLevelCaps(rawLevel, attempt?.question, scored.validity);
  let level = capped.level;
  let capReason = capped.cap_reason;
  let cappedFrom = capped.capped_from;
  if (!useMain && Number.isFinite(scored.level_cap) && level > scored.level_cap) {
    level = scored.level_cap;
    capReason = scored.level_cap_reason || "development";
    cappedFrom = rawLevel;
  }
  const expected_level = {
    label: LEVEL_LABEL,
    level,
    band: `Lv${level}`,
    capped_from: cappedFrom,
    cap_reason: capReason,
  };
  return {
    grade_version: GRADE_VERSION,
    total,
    breakdown,
    keywords: { matched: scored.keywords.matched, missed: scored.keywords.missed },
    elements: scored.elements,
    validity: scored.validity,
    validity_label: scored.validity === "invalid"
      ? "과제 불성립"
      : scored.validity === "uncertain"
        ? UNCERTAIN_VALIDITY_LABEL
        : null,
    expected_level,
    expected_level_v1: expectedLevel(total),
    skills: buildSkills(breakdown, scored.validity),
    grammar_source: scored.grammar.grammar_source,
    vocab_source: scored.vocab.vocab_source,
    grammar_warning: scored.grammar.warning,
    source: "rules",
    pace: {
      mora: scored.mora,
      moraPerSec: scored.pace ? scored.pace.moraPerSec : null,
      inBand: scored.pace ? scored.pace.inBand : null,
    },
  };
}

export function emptyGrade(total = 0) {
  const breakdown = { task: 0, grammar: 0, vocab: 0, fluency: 0 };
  return {
    grade_version: GRADE_VERSION,
    total,
    breakdown,
    keywords: { matched: [], missed: [] },
    elements: { covered: [], missed: [] },
    validity: "missing",
    validity_label: null,
    expected_level: {
      label: LEVEL_LABEL,
      level: levelFromPracticeScore(total),
      band: `Lv${levelFromPracticeScore(total)}`,
      capped_from: levelFromPracticeScore(total),
      cap_reason: total ? null : "validity",
    },
    skills: buildSkills(breakdown, "missing"),
    grammar_source: "endings",
    vocab_source: "surface",
    grammar_warning: null,
    source: "rules",
  };
}

export class GraderNotImplementedError extends Error {
  constructor() {
    super("gradeAnswer는 아직 없습니다. js/grader.js의 Agent B가 규칙 채점을 구현합니다. AI는 점수를 바꾸지 않습니다.");
    this.name = "GraderNotImplementedError";
  }
}