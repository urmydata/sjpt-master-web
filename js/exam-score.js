/**
 * Exam aggregates. Pure — rules-only means from graded items.
 * See docs/MOCK_EXAM_PLAN.md.
 */

import { EXPECTED_LEVEL_LABEL, SCORE_WEIGHTS, expectedLevel } from "./grader.js";
import { partNumbersFromMeta } from "./exam-blueprint.js";

/**
 * @param {object} exam
 * @param {{ emptyLabel?: string }} [opts]
 */
export function examSummary(exam, opts = {}) {
  const defaultEmpty = opts.emptyLabel ?? "기록 없음";
  const graded = (exam?.items ?? []).filter((item) => item?.grade && typeof item.grade.total === "number");
  const partOrder = partNumbersFromMeta();
  const buckets = Object.fromEntries(partOrder.map((part) => [part, []]));
  for (const item of graded) {
    const part = Number(item.part);
    if (!Number.isFinite(part)) continue;
    if (!buckets[part]) buckets[part] = [];
    buckets[part].push(item.grade.total);
  }

  const seenParts = new Set([...partOrder, ...Object.keys(buckets).map(Number)]);
  const orderedParts = [...seenParts].sort((a, b) => a - b);

  const parts = orderedParts.map((part) => {
    const scores = buckets[part];
    if (!scores.length) {
      return {
        part,
        average: 0,
        attempts: 0,
        empty: true,
        emptyLabel: defaultEmpty,
      };
    }
    const average = scores.reduce((sum, score) => sum + score, 0) / scores.length;
    return { part, average, attempts: scores.length, empty: false, emptyLabel: null };
  });

  let overall = 0;
  if (graded.length) {
    const sum = graded.reduce((acc, item) => acc + item.grade.total, 0);
    overall = roundHalfUp(sum / graded.length, 1);
  }

  const breakdownKeys = Object.keys(SCORE_WEIGHTS);
  const breakdown = {};
  for (const key of breakdownKeys) {
    const values = graded
      .map((item) => item.grade?.breakdown?.[key])
      .filter((value) => typeof value === "number" && Number.isFinite(value));
    breakdown[key] = values.length
      ? roundHalfUp(values.reduce((a, b) => a + b, 0) / values.length, 1)
      : 0;
  }

  const band = expectedLevel(Math.round(overall));

  return {
    overall,
    expected_level: { ...band, label: EXPECTED_LEVEL_LABEL },
    parts,
    breakdown,
    graded_count: graded.length,
  };
}

/**
 * @param {number} value
 * @param {number} digits
 */
function roundHalfUp(value, digits) {
  const scale = 10 ** digits;
  return Math.round((Number(value) + Number.EPSILON) * scale) / scale;
}