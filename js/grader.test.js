import assert from "node:assert/strict";
import test from "node:test";
import { commentOnAnswer } from "./ai.js";
import {
  SCORE_WEIGHTS,
  emptyGrade,
  expectedLevel,
  gradeAnswer,
} from "./grader.js";

test("score weights add to 100", () => {
  const sum = Object.values(SCORE_WEIGHTS).reduce((total, value) => total + value, 0);
  assert.equal(sum, 100);
  assert.equal(SCORE_WEIGHTS.keywords, 40);
  assert.equal(SCORE_WEIGHTS.amount, 30);
  assert.equal(SCORE_WEIGHTS.fluency, 15);
  assert.equal(SCORE_WEIGHTS.completion, 15);
});

test("expected level bands are inclusive at the lower edge", () => {
  assert.equal(expectedLevel(100).band, "Lv9–10");
  assert.equal(expectedLevel(92).band, "Lv9–10");
  assert.equal(expectedLevel(91).band, "Lv7–8");
  assert.equal(expectedLevel(80).band, "Lv7–8");
  assert.equal(expectedLevel(79).band, "Lv5–6");
  assert.equal(expectedLevel(65).band, "Lv5–6");
  assert.equal(expectedLevel(64).band, "Lv3–4");
  assert.equal(expectedLevel(50).band, "Lv3–4");
  assert.equal(expectedLevel(49).band, "Lv1–2");
  assert.equal(expectedLevel(0).band, "Lv1–2");
  assert.equal(expectedLevel(92).label, "예상 등급 (참고용)");
  assert.deepEqual([expectedLevel(80).min, expectedLevel(80).max], [7, 8]);
});

test("grade shape carries a rules source and the level", () => {
  const grade = emptyGrade(80);
  assert.equal(grade.source, "rules");
  assert.equal(grade.total, 80);
  assert.equal(grade.expected_level.band, "Lv7–8");
  assert.deepEqual(grade.keywords, { matched: [], missed: [] });
  assert.deepEqual(grade.elements, { covered: [], missed: [] });
});

test("scoring and commentary are not implemented yet", async () => {
  assert.throws(() => gradeAnswer({}), /gradeAnswer/);
  await assert.rejects(() => commentOnAnswer({}), /commentOnAnswer/);
});
