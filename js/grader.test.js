import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  SCORE_WEIGHTS,
  emptyGrade,
  expectedLevel,
  gradeAnswer,
} from "./grader.js";
import { estimateMora, textHits } from "./grader-match.js?v=__BUILD_SHA__";
import { setTokenizer } from "./grader-tokenize.js?v=__BUILD_SHA__";

const questions = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../data/questions.json"), "utf8"),
).questions;

function attempt(question, transcript, extra = {}) {
  return {
    question,
    transcript,
    elapsedMs: extra.elapsedMs ?? 0,
    answerLimitSec: question?.timing?.answer_sec ?? 0,
    silence: extra.silence ?? { longPauses: 0, pauseMs: [] },
    fillers: extra.fillers ?? [],
    audio: null,
    part4Marks: null,
    tokens: extra.tokens,
  };
}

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

test("mora count ignores small kana, digits, and punctuation", () => {
  assert.equal(estimateMora("キャット"), 3);
  assert.equal(estimateMora("あー"), 2);
  assert.equal(estimateMora("本"), 1.8);
  assert.equal(estimateMora("7 時、A"), 1.8);
});

test("amount stays full through a generous ceiling and eases off after it", () => {
  const question = {
    part: 1,
    timing: { answer_sec: 10 },
    grading: { keyword_groups: [], patterns: { alternatives: [] }, syllables: { min: 4, max: 8 } },
  };
  const inside = gradeAnswer(attempt(question, "ああああ"));
  assert.equal(inside.breakdown.amount, 30);
  const below = gradeAnswer(attempt(question, "ああ"));
  assert.equal(below.breakdown.amount, 15);
  // 12 mora is past max (8) but inside 1.6×max (12.8) and inside 10s × 5.5.
  const overshoot = gradeAnswer(attempt(question, "ああああああああああああ"));
  assert.equal(overshoot.breakdown.amount, 30);
  const longQuestion = {
    ...question,
    timing: { answer_sec: 1 },
  };
  const pastCeiling = gradeAnswer({ ...attempt(longQuestion, "あ".repeat(20)), answerLimitSec: 1 });
  assert.ok(pastCeiling.breakdown.amount < 30);
  assert.ok(pastCeiling.breakdown.amount >= 15);
  const timed = gradeAnswer(attempt(question, "ああああああああああああ", { elapsedMs: 10000 }));
  assert.equal(timed.breakdown.amount, overshoot.breakdown.amount);
  assert.equal(timed.total, overshoot.total);
  assert.equal(timed.pace.inBand, false);
  assert.ok(timed.pace.moraPerSec > 0);
});

test("keywords use stems, conjugations, paraphrases, and empty slots stay empty", () => {
  const question = {
    part: 1,
    grading: {
      keyword_groups: [
        { source: "曲がる", matchers: [{ kind: "text", value: "曲がる" }] },
        { source: "住んでいます", matchers: [{ kind: "text", value: "住んでいます" }] },
        { source: "場所名", matchers: [{ kind: "@place" }] },
      ],
      patterns: { alternatives: [{ text: "です", regex: "です" }] },
      syllables: { min: 1, max: 40 },
    },
  };
  const grade = gradeAnswer(attempt(question, "角を右折して、ソウルに住んでおります。"));
  assert.deepEqual(grade.keywords.missed, []);
  assert.equal(textHits("角を曲がってください。", "曲がる"), true);
  assert.equal(textHits("喫茶店です。", "カフェ"), true);
  const empty = gradeAnswer(attempt(question, ""));
  assert.deepEqual(empty.keywords.matched, []);
  assert.equal(empty.keywords.missed.length, 3);
});

test("kuromoji lemmas match a conjugation the stem rule does not spell", () => {
  setTokenizer({
    tokenize(text) {
      if (text.includes("拝読")) return [{ surface_form: "拝読", pos: "名詞", basic_form: "拝読" }];
      if (text === "読む") return [{ surface_form: "読む", pos: "動詞", basic_form: "読む" }];
      return [{ surface_form: "拝読し", pos: "動詞", basic_form: "読む" }];
    },
  });
  try {
    const question = {
      part: 1,
      grading: {
        keyword_groups: [{ source: "読む", matchers: [{ kind: "text", value: "読む" }] }],
        patterns: { alternatives: [] },
        syllables: { min: 1, max: 20 },
      },
    };
    const grade = gradeAnswer(attempt(question, "昨日それを拝読しました。", {
      tokens: [{ surface_form: "拝読し", pos: "動詞", basic_form: "読む" }],
    }));
    assert.deepEqual(grade.keywords.matched, ["読む"]);
  } finally {
    setTokenizer(null);
  }
});

test("fluency penalizes long pauses and fillers after the second", () => {
  const question = { part: 1, grading: { keyword_groups: [], patterns: { alternatives: [] }, syllables: { min: 1, max: 10 } } };
  const grade = gradeAnswer(attempt(question, "はいです。", {
    silence: { longPauses: 2, pauseMs: [2500, 3000] },
    fillers: ["えーと", "あのー", "まあ", "そのー"],
  }));
  assert.equal(grade.breakdown.fluency, 5);
  const clean = gradeAnswer(attempt(question, "はいです。", { fillers: ["えーと", "あの"] }));
  assert.equal(clean.breakdown.fluency, 15);
});

test("completion checks the ending, a final particle, and part 6 honorifics", () => {
  const base = { grading: { keyword_groups: [], patterns: { alternatives: [] }, syllables: { min: 1, max: 80 } } };
  assert.equal(gradeAnswer(attempt({ ...base, part: 3 }, "明日行きます。")).breakdown.completion, 6);
  assert.equal(gradeAnswer(attempt({ ...base, part: 3 }, "明日行く")).breakdown.completion, 0);
  assert.equal(gradeAnswer(attempt({ ...base, part: 3 }, "学校を")).breakdown.completion, 0);
  assert.equal(gradeAnswer(attempt({ ...base, part: 6 }, "申し上げます。")).breakdown.completion, 15);
  const developed = "まず図書館で本を読みます。それから勉強します。したがって毎日続けます。";
  const rich = gradeAnswer(attempt({ ...base, part: 3 }, developed));
  assert.ok(rich.breakdown.completion > 6);
  const sum = gradeAnswer(attempt({ ...base, part: 3 }, "明日行きます。"));
  const parts = Object.values(sum.breakdown).reduce((total, value) => total + value, 0);
  assert.equal(sum.total, parts);
  assert.equal(sum.source, "rules");
  assert.equal(sum.expected_level.label, "예상 등급 (참고용)");
});

test("part checks cover the picture, three questions, panels, and the opinion shape", () => {
  const part2 = gradeAnswer(attempt(questions.find((item) => item.id === "Q2-01"), questions.find((item) => item.id === "Q2-01").answers.standard.ja));
  assert.ok(part2.elements.covered.includes("배경"));
  assert.ok(part2.elements.covered.includes("인물"));

  const part4q = questions.find((item) => item.id === "Q4-01");
  const part4 = gradeAnswer(attempt(part4q, part4q.answers.standard.ja));
  assert.equal(part4.elements.missed.length, 0);
  assert.equal(part4.elements.covered.length, 3);
  const oneQuestion = gradeAnswer(attempt(part4q, "費用はいくらですか。"));
  assert.equal(oneQuestion.elements.covered.length, 1);
  assert.equal(oneQuestion.elements.missed.length, 2);

  const part5q = questions.find((item) => item.id === "Q5-01");
  const part5 = gradeAnswer(attempt(part5q, part5q.answers.standard.ja));
  assert.ok(part5.elements.covered.includes("1컷"));
  assert.ok(part5.elements.covered.includes("そこで"));

  const part6q = questions.find((item) => item.id === "Q6-01");
  const part6 = gradeAnswer(attempt(part6q, "私は賛成だと思いません。まず時間が惜しいです。次に効率が落ちます。したがって反対です。"));
  assert.deepEqual(part6.elements.covered, ["주장", "이유 1", "이유 2", "결론"]);

  const part1 = gradeAnswer(attempt(questions.find((item) => item.id === "Q1-01"), "私はキムです。"));
  assert.deepEqual(part1.elements, { covered: [], missed: [] });
});

test("model-answer calibration keeps advanced above standard", () => {
  const bands = ["Lv1–2", "Lv3–4", "Lv5–6", "Lv7–8", "Lv9–10"];
  const tally = { standard: Object.fromEntries(bands.map((band) => [band, 0])), advanced: Object.fromEntries(bands.map((band) => [band, 0])) };
  const totals = { standard: [], advanced: [] };
  for (const question of questions) {
    for (const kind of ["standard", "advanced"]) {
      const grade = gradeAnswer(attempt(question, question.answers[kind].ja, {
        elapsedMs: question.timing.answer_sec * 1000,
      }));
      assert.equal(grade.source, "rules");
      assert.equal(grade.expected_level.label, "예상 등급 (참고용)");
      assert.ok(Math.abs(grade.total - Object.values(grade.breakdown).reduce((sum, value) => sum + value, 0)) < 1e-6);
      const empty = gradeAnswer(attempt(question, ""));
      assert.ok(grade.total > empty.total);
      tally[kind][grade.expected_level.band] += 1;
      totals[kind].push(grade.total);
    }
  }
  const ranked = (values) => [...values].sort((a, b) => a - b);
  const median = (values) => {
    const sorted = ranked(values);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };
  const summary = {
    standard: { median: Number(median(totals.standard).toFixed(1)), bands: tally.standard },
    advanced: { median: Number(median(totals.advanced).toFixed(1)), bands: tally.advanced },
  };
  console.log(`CALIBRATION ${JSON.stringify(summary)}`);
  assert.equal(totals.standard.length, questions.length);
  assert.ok(tally.standard["Lv5–6"] + tally.standard["Lv7–8"] >= Math.ceil(questions.length * 0.8));
  assert.ok((tally.standard["Lv9–10"] || 0) <= Math.ceil(questions.length * 0.15));
  assert.ok(summary.standard.median >= 75 && summary.standard.median <= 88);
  assert.ok(tally.advanced["Lv7–8"] + tally.advanced["Lv9–10"] >= Math.ceil(questions.length * 0.7));
  assert.ok(summary.advanced.median >= 85);
  assert.ok(summary.advanced.median >= summary.standard.median + 2);

  const weakQuestion = questions.find((item) => item.id === "Q2-01");
  const weak = [
    gradeAnswer(attempt(weakQuestion, "")),
    gradeAnswer(attempt(weakQuestion, "えーと")),
    gradeAnswer(attempt(weakQuestion, "図書館です。本を読みます。勉強します。")),
    gradeAnswer(attempt(weakQuestion, "本です。", {
      silence: { longPauses: 4, pauseMs: [3000, 3000, 3000, 4000] },
      fillers: ["えーと", "あの", "まあ", "その"],
    })),
  ];
  for (const grade of weak) {
    assert.ok(grade.total < 65, `weak answer scored ${grade.total}`);
    assert.ok(grade.expected_level.min <= 4);
  }
  assert.ok(weak.some((grade) => grade.expected_level.band === "Lv1–2"));
  assert.ok(weak.some((grade) => grade.total >= 50 && grade.total < 65));
});
