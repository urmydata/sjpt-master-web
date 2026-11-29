/**
 * Exam aggregates. Rules only. The headline is examLevel (1–10), not the
 * version-1 five-band expectedLevel. See docs/SEVEN_PART_PLAN.md section 3.
 */

import {
  DISCLAIMER_KO,
  LEVEL_LABEL,
  PRACTICE_SCORE_LABEL,
  SCORE_WEIGHTS,
  skillMark,
} from "./grader.js";
import { partNumbersFromMeta } from "./exam-blueprint.js";

const PART_LEVEL_CAP = { 1: 4, 2: 3, 3: 6, 4: 7, 5: 10, 6: 8, 7: 9 };
const SKILL_KEYS = ["grammar", "vocab", "fluency"];

/**
 * @param {object[] | { items?: object[] }} itemsOrExam
 */
export function examLevel(itemsOrExam) {
  const items = Array.isArray(itemsOrExam) ? itemsOrExam : (itemsOrExam?.items ?? []);
  const graded = items.filter(isGraded);
  if (!graded.length) return 1;

  const byPart = new Map();
  for (const item of graded) {
    const part = Number(item.part);
    if (!Number.isFinite(part)) continue;
    if (!byPart.has(part)) byPart.set(part, []);
    byPart.get(part).push(item);
  }

  let supported = 1;
  let sustained = false;
  for (const [part, rows] of byPart) {
    const ok = rows.filter((item) => item.grade.validity === "ok");
    if (!rows.length || ok.length * 2 < rows.length) continue;
    const levels = ok
      .map((item) => Number(item.grade.expected_level?.level))
      .filter((level) => Number.isFinite(level))
      .sort((a, b) => a - b);
    if (!levels.length) continue;
    sustained = true;
    const evidence = Math.min(PART_LEVEL_CAP[part] ?? 10, lowerMedian(levels));
    if (evidence > supported) supported = evidence;
  }
  if (!sustained) supported = 1;

  const okParts = new Set(
    graded.filter((item) => item.grade.validity === "ok").map((item) => Number(item.part)),
  );
  if (!okParts.has(5)) supported = Math.min(supported, 8);
  if (!okParts.has(4) && !okParts.has(5)) supported = Math.min(supported, 6);
  if (![4, 5, 6, 7].some((part) => okParts.has(part))) supported = Math.min(supported, 4);

  const bad = graded.filter((item) => item.grade.validity === "missing" || item.grade.validity === "invalid").length;
  if (bad * 2 > graded.length) supported = Math.min(supported, 3);

  return Math.min(10, Math.max(1, Math.round(supported)));
}

/**
 * @param {object} exam
 * @param {{ emptyLabel?: string }} [opts]
 */
export function examSummary(exam, opts = {}) {
  const emptyLabel = opts.emptyLabel ?? "출제 없음";
  const graded = (exam?.items ?? []).filter(isGraded);
  const partOrder = partNumbersFromMeta();
  const buckets = new Map(partOrder.map((part) => [part, []]));
  for (const item of graded) {
    const part = Number(item.part);
    if (!Number.isFinite(part)) continue;
    if (!buckets.has(part)) buckets.set(part, []);
    buckets.get(part).push(item.grade.total);
  }
  const orderedParts = [...buckets.keys()].sort((a, b) => a - b);
  const parts = orderedParts.map((part) => {
    const scores = buckets.get(part) ?? [];
    if (!scores.length) {
      return { part, average: 0, attempts: 0, empty: true, emptyLabel };
    }
    const average = scores.reduce((sum, score) => sum + score, 0) / scores.length;
    return { part, average, attempts: scores.length, empty: false, emptyLabel: null };
  });

  const overall = graded.length
    ? roundHalfUp(graded.reduce((sum, item) => sum + item.grade.total, 0) / graded.length, 1)
    : 0;

  const breakdown = {};
  for (const key of Object.keys(SCORE_WEIGHTS)) {
    const values = graded
      .map((item) => item.grade?.breakdown?.[key])
      .filter((value) => typeof value === "number" && Number.isFinite(value));
    breakdown[key] = values.length
      ? roundHalfUp(values.reduce((sum, value) => sum + value, 0) / values.length, 1)
      : 0;
  }

  const level = examLevel(graded);
  const okItems = graded.filter((item) => item.grade.validity === "ok");

  return {
    overall,
    practice_label: PRACTICE_SCORE_LABEL,
    expected_level: {
      label: LEVEL_LABEL,
      level,
      band: `Lv${level}`,
    },
    parts,
    breakdown,
    skills: examSkills(okItems),
    graded_count: graded.length,
    disclaimer: DISCLAIMER_KO,
  };
}

/**
 * @param {object[]} okItems
 */
export function examSkills(okItems) {
  const skills = {};
  if (!okItems?.length) {
    for (const key of SKILL_KEYS) {
      skills[key] = { points: 0, max: SCORE_WEIGHTS[key], mark: "하" };
    }
  } else {
    for (const key of SKILL_KEYS) {
      const ratios = okItems.map((item) => {
        const slot = item.grade?.skills?.[key];
        const points = typeof slot?.points === "number" ? slot.points : Number(item.grade?.breakdown?.[key]) || 0;
        const max = typeof slot?.max === "number" && slot.max > 0 ? slot.max : SCORE_WEIGHTS[key];
        return max > 0 ? points / max : 0;
      });
      const ratio = ratios.reduce((sum, value) => sum + value, 0) / ratios.length;
      skills[key] = {
        points: roundHalfUp(ratio * SCORE_WEIGHTS[key], 1),
        max: SCORE_WEIGHTS[key],
        mark: skillMark(ratio, 1),
      };
    }
  }
  skills.pronunciation = { points: null, max: null, mark: null, label: "측정 불가" };
  return skills;
}

function isGraded(item) {
  return Boolean(item?.grade) && typeof item.grade.total === "number" && Number.isFinite(item.grade.total);
}

function lowerMedian(sorted) {
  if (!sorted.length) return 1;
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

function roundHalfUp(value, digits) {
  const scale = 10 ** digits;
  return Math.round((Number(value) + Number.EPSILON) * scale) / scale;
}
