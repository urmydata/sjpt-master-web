import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { gradeAnswer, setTokenizer } from "./grader.js";
import { estimateMora } from "./grader-match.js?v=__BUILD_SHA__";
import { warmNodeTokenizer } from "./kuromoji-node.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const questions = JSON.parse(readFileSync(join(root, "../data/questions.json"), "utf8")).questions;
const cases = JSON.parse(
  readFileSync(join(root, "../test/probes/bob-2026-11-30/cases.json"), "utf8"),
);

function gradeCase(item) {
  const question = questions.find((entry) => entry.id === item.id);
  assert.ok(question, item.id);
  const mora = estimateMora(item.t);
  const elapsedMs = item.ms ?? Math.min(
    question.timing.answer_sec * 1000,
    Math.max(1500, (mora / 4.5) * 1000),
  );
  const grade = gradeAnswer({
    question,
    transcript: item.t,
    elapsedMs,
    answerLimitSec: question.timing.answer_sec,
    silence: { longPauses: 0, pauseMs: item.pauses || [] },
    fillers: item.fillers || [],
  });
  return grade;
}

function goodCase(id) {
  return cases.find((item) => item.id === id && item.label.startsWith("good fresh"));
}

test("bob-2026-11-30 probe answers stay inside their level bands", async () => {
  const tokenizer = await warmNodeTokenizer();
  assert.ok(tokenizer, "kuromoji tokenizer must load");
  setTokenizer(tokenizer);
  try {
    const graded = cases.map((item) => ({ item, grade: gradeCase(item) }));
    const byLabel = (id, label) => graded.find((row) => row.item.id === id && row.item.label === label);

    for (const row of graded) {
      const { item, grade } = row;
      const level = grade.expected_level.level;
      const exp = item.exp;
      const where = `${item.id} ${item.label} (${exp}) got Lv${level} ${grade.validity} total ${Math.round(grade.total)}`;
      const range = exp.match(/^Lv(\d+)-(\d+)/);
      if (range) {
        assert.ok(level >= Number(range[1]) && level <= Number(range[2]), where);
      } else if (/^Lv(\d+), 0$/.test(exp)) {
        assert.equal(level, Number(exp.match(/\d+/)[0]), where);
        assert.equal(grade.total, 0, where);
      } else if (/^Lv\d+ (ok|uncertain|invalid|missing)$/.test(exp)) {
        const parsed = exp.match(/^Lv(\d+) (\w+)$/);
        assert.equal(level, Number(parsed[1]), where);
        assert.equal(grade.validity, parsed[2], where);
      } else if (/^Lv\d+$/.test(exp)) {
        assert.equal(level, Number(exp.slice(2)), where);
      } else if (exp === "same as good") {
        const good = graded.find((other) => other.item.id === item.id && other.item.label.startsWith("good fresh"));
        assert.equal(level, good.grade.expected_level.level, where);
      } else if (exp === "ok") {
        assert.equal(grade.validity, "ok", where);
        assert.ok(level >= 2, where);
      } else if (exp === "low (task fail)") {
        const refusal = byLabel(item.id, "good, different words");
        assert.ok(grade.breakdown.task < refusal.grade.breakdown.task, where);
        assert.ok(grade.total < refusal.grade.total, where);
      } else if (exp === "slightly lower") {
        const good = graded.find((other) => other.item.id === item.id && other.item.label.startsWith("good fresh"));
        assert.ok(grade.total < good.grade.total, where);
        assert.ok(Math.abs(level - good.grade.expected_level.level) <= 1, where);
      } else if (exp === "<= good") {
        const good = graded.find((other) => other.item.id === item.id && other.item.label.startsWith("good fresh"));
        assert.ok(grade.total <= good.grade.total, where);
        assert.ok(level <= good.grade.expected_level.level, where);
      } else if (exp === "≈ good") {
        const good = graded.find((other) => other.item.id === item.id && other.item.label.startsWith("good fresh"));
        assert.ok(Math.abs(level - good.grade.expected_level.level) <= 1, where);
      } else {
        assert.fail(`unparsed expectation ${exp}`);
      }

      if (exp.includes("invalid/uncertain")) {
        assert.ok(grade.validity === "invalid" || grade.validity === "uncertain", where);
      } else if (exp.includes("invalid")) {
        assert.equal(grade.validity, "invalid", where);
      }
    }

    const refusal = byLabel("Q3-01", "good, different words");
    const accept = byLabel("Q3-01", "ACCEPT instead of refuse");
    assert.ok(refusal.grade.total > accept.grade.total, "a valid refusal scores above an acceptance");
    const oppose = graded.find((row) => row.item.id === "Q6-01" && row.item.label.startsWith("good fresh"));
    const repeat = byLabel("Q6-01", "long rambling repeat x4");
    assert.ok(oppose.grade.total > repeat.grade.total, "a genuine opinion scores above a repeated one");
    const story = graded.find((row) => row.item.id === "Q5-01" && row.item.label.startsWith("good fresh"));
    const shortStory = byLabel("Q5-01", "short story");
    assert.ok(shortStory.grade.expected_level.level < story.grade.expected_level.level);
    const rice = byLabel("Q4N-01", "good fresh (rice)");
    const skipped = byLabel("Q4N-01", "good, no breakfast");
    assert.ok(skipped.grade.expected_level.level <= rice.grade.expected_level.level);
    assert.ok(goodCase("Q1-01"));
  } finally {
    setTokenizer(null);
  }
});
