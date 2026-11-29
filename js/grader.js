/**
 * Rules-only score. Agent B owns this file.
 * gradeAnswer throws until that work lands. expectedLevel is final.
 * The AI module must not change total, breakdown, or expected_level.
 * See docs/CONTRACTS.md.
 */

export const SCORE_WEIGHTS = {
  keywords: 40,
  amount: 30,
  fluency: 15,
  completion: 15,
};

export const EXPECTED_LEVEL_LABEL = "예상 등급 (참고용)";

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

/**
 * What Agent A's practice session passes to gradeAnswer.
 * @typedef {Object} Attempt
 * @property {object} question Question object from questions.json
 * @property {string} transcript Final Japanese transcript. Empty if the learner typed nothing and STT heard nothing.
 * @property {number} elapsedMs Speaking time actually used, not the limit
 * @property {number} answerLimitSec question.timing.answer_sec
 * @property {{ longPauses: number, pauseMs: number[] }} silence Pauses of 2.5s or more
 * @property {string[]} fillers Filler tokens heard in interim STT, such as えーと
 * @property {{ durationMs: number } | null} audio
 * @property {{ at6: boolean, at13: boolean } | null} part4Marks
 */

/**
 * @typedef {Object} GradeResult
 * @property {number} total 0–100, sum of the breakdown
 * @property {{ keywords: number, amount: number, fluency: number, completion: number }} breakdown
 * keywords/patterns out of 40, amount out of 30, fluency out of 15, completion/politeness out of 15
 * @property {{ matched: string[], missed: string[] }} keywords Group `source` strings
 * @property {{ covered: string[], missed: string[] }} elements Discourse slots (panels, Part 4 segments, Part 6 steps)
 * @property {{ label: string, band: string, min: number, max: number }} expected_level
 * @property {"rules"} source Always "rules" in M1. AI commentary is not a score.
 */

export class GraderNotImplementedError extends Error {
  constructor() {
    super("gradeAnswer는 아직 없습니다. js/grader.js의 Agent B가 규칙 채점을 구현합니다. AI는 점수를 바꾸지 않습니다.");
    this.name = "GraderNotImplementedError";
  }
}

/**
 * @param {Attempt} _attempt
 * @returns {GradeResult}
 */
export function gradeAnswer(_attempt) {
  throw new GraderNotImplementedError();
}

/**
 * Shape helper for tests and for Agent B. Not a score.
 * @param {number} [total]
 * @returns {GradeResult}
 */
export function emptyGrade(total = 0) {
  return {
    total,
    breakdown: { keywords: 0, amount: 0, fluency: 0, completion: 0 },
    keywords: { matched: [], missed: [] },
    elements: { covered: [], missed: [] },
    expected_level: expectedLevel(total),
    source: "rules",
  };
}
