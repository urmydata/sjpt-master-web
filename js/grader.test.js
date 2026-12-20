import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  GRADE_VERSION,
  SCORE_WEIGHTS,
  UNCERTAIN_VALIDITY_LABEL,
  applyLevelCaps,
  emptyGrade,
  expectedLevel,
  gradeAnswer,
  levelFromPracticeScore,
  skillMark,
} from "./grader.js";
import {
  estimateMora,
  gradeParts,
  grammarCompletionPoints,
  grammarFindingPoints,
  scoreAmount,
  scoreFluencyV2,
  textHits,
} from "./grader-match.js?v=__BUILD_SHA__";
import { setTokenizer } from "./grader.js";
import { scoreAttemptV2 as scoreAttemptMain } from "./grader-match-main.js";
import { isKatakanaDominant } from "./grader-signals.js";
import { peekTokenizer } from "./grader-tokenize.js";
import { analyzeJapanese } from "../lab/analyze.js";
import { warmNodeTokenizer } from "./kuromoji-node.mjs";

const questions = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../data/questions.json"), "utf8"),
).questions;

const onTopicValidityProbes = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../data/on-topic-validity-probes.json"), "utf8"),
);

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

test("score weights add to 100 with version-2 slices", () => {
  const sum = Object.values(SCORE_WEIGHTS).reduce((total, value) => total + value, 0);
  assert.equal(sum, 100);
  assert.deepEqual(SCORE_WEIGHTS, { task: 35, grammar: 20, vocab: 15, fluency: 30 });
});

test("levelFromPracticeScore and caps follow the published table", () => {
  assert.equal(levelFromPracticeScore(100), 10);
  assert.equal(levelFromPracticeScore(95), 10);
  assert.equal(levelFromPracticeScore(94), 9);
  assert.equal(levelFromPracticeScore(50), 5);
  assert.equal(levelFromPracticeScore(9), 1);
  const capped = applyLevelCaps(10, { level: "초급", part: 1 }, "ok");
  assert.equal(capped.level, 4);
  assert.equal(capped.cap_reason, "question_level");
  const invalid = applyLevelCaps(8, { level: "상급", part: 5 }, "invalid");
  assert.equal(invalid.level, 2);
  assert.equal(invalid.cap_reason, "validity");
});

test("expectedLevel v1 bands stay for migration", () => {
  assert.equal(expectedLevel(92).band, "Lv9–10");
  assert.equal(expectedLevel(80).band, "Lv7–8");
});

test("empty grade is version 2 with missing validity", () => {
  const grade = emptyGrade(0);
  assert.equal(grade.source, "rules");
  assert.equal(grade.grade_version, GRADE_VERSION);
  assert.equal(grade.validity, "missing");
  assert.equal(grade.expected_level.level, 1);
  assert.equal(grade.skills.pronunciation.label, "측정 불가");
});

test("mora count ignores small kana, digits, and punctuation", () => {
  assert.equal(estimateMora("キャット"), 3);
  assert.equal(estimateMora("あー"), 2);
  assert.equal(estimateMora("本"), 1.8);
  assert.equal(estimateMora("2時間"), estimateMora("時間"));
});

test("amount curve still uses syllable bands", () => {
  assert.equal(scoreAmount(8, { min: 4, max: 8 }, 10), 30);
  assert.ok(scoreAmount(2, { min: 4, max: 8 }, 10) < 30);
});

test("uncertain validity shows the guidance note with a soft level cap", async () => {
  const tokenizer = await warmNodeTokenizer();
  if (tokenizer) setTokenizer(tokenizer);
  try {
    const question = questions.find((item) => item.id === "Q1-03");
    const grade = gradeAnswer(attempt(question, "そうですね。", { elapsedMs: 4000 }));
    assert.equal(grade.validity, "uncertain");
    assert.equal(grade.validity_label, UNCERTAIN_VALIDITY_LABEL);
    assert.ok(grade.breakdown.task >= 0);
    assert.ok(grade.breakdown.grammar > 0);
    assert.ok(grade.breakdown.fluency > 0);
    assert.ok(grade.expected_level.level <= 3);
    const capped = applyLevelCaps(5, question, "uncertain");
    assert.equal(capped.level, 3);
    assert.equal(capped.cap_reason, "validity_uncertain");
  } finally {
    if (tokenizer) setTokenizer(null);
  }
});

test("empty transcript scores zero on every slice", () => {
  const question = questions.find((item) => item.id === "Q6-01");
  const grade = gradeAnswer(attempt(question, ""));
  assert.equal(grade.total, 0);
  assert.equal(grade.validity, "missing");
  assert.equal(grade.breakdown.fluency, 0);
  assert.equal(grade.expected_level.level, 1);
});

test("fluent off-topic opinion is invalid with task zero and capped fluency mark", () => {
  const question = questions.find((item) => item.id === "Q6-01");
  const grade = gradeAnswer(attempt(question, "まず天気は晴れです。次に気温が高いです。したがって夏です。", {
    elapsedMs: question.timing.answer_sec * 1000,
    fillers: ["えーと"],
  }));
  assert.equal(grade.validity, "invalid");
  assert.equal(grade.breakdown.task, 0);
  assert.equal(grade.validity_label, "과제 불성립");
  assert.ok(grade.breakdown.fluency > 0);
  assert.ok(grade.expected_level.level <= 2);
  assert.notEqual(grade.skills.fluency.mark, "상");
});

function firstSentence(ja) {
  const parts = String(ja || "").split(/(?<=[。！？!?])/u).map((part) => part.trim()).filter(Boolean);
  return parts[0] || String(ja || "").trim();
}

test("validity regression fixtures stay on- or off-topic", async () => {
  const tokenizer = await warmNodeTokenizer();
  assert.ok(tokenizer);
  setTokenizer(tokenizer);
  try {
    const onTopic = [
      ["Q1-03", "料理をするのが好きです。"],
      ["Q1-03", "休みの日はギターを弾いています。"],
      ["Q1-03", "映画を見ることです。"],
      ["Q1-03", "山に登ることです。"],
      ["Q1-03", "週末はよく本を読んでいます。"],
      ["Q1-09", "近所のスーパーです。"],
      ["Q1-09", "駅前のカフェによく行きます。"],
      ["Q1-12", "いいえ、まだありません。"],
      ["Q1-14", "日本で働きたいです。"],
      ["Q1-14", "来年、日本に留学するつもりです。"],
      ["Q1-14", "SJPTで7級を取りたいです。"],
      ["Q1-07", "春です。"],
    ];
    for (const [id, ja] of onTopic) {
      const question = questions.find((item) => item.id === id);
      const grade = gradeAnswer(attempt(question, ja, { elapsedMs: 5000 }));
      assert.notEqual(grade.validity, "invalid", `${id} on-topic: ${ja}`);
      assert.ok(grade.validity === "ok" || grade.validity === "uncertain", `${id}: ${grade.validity}`);
    }
    const offTopic = [
      ["Q1-03", "春が一番好きです。"],
      ["Q1-03", "ソウルに住んでいます。"],
      ["Q1-07", "会社は駅の近くにあります。"],
      ["Q1-09", "趣味は料理です。"],
    ];
    for (const [id, ja] of offTopic) {
      const question = questions.find((item) => item.id === id);
      const grade = gradeAnswer(attempt(question, ja, { elapsedMs: 5000 }));
      assert.equal(grade.validity, "invalid", `${id} off-topic: ${ja}`);
    }
    const q303 = questions.find((item) => item.id === "Q1-03");
    const q307 = questions.find((item) => item.id === "Q1-07");
    const good303 = gradeAnswer(attempt(q303, "趣味はサッカーです。", { elapsedMs: 4000 }));
    const bad303 = gradeAnswer(attempt(q303, "春が一番好きです。", { elapsedMs: 4000 }));
    assert.ok(good303.total > bad303.total, "Q1-03 on-topic should outscore season probe");
    const good307 = gradeAnswer(attempt(q307, "春です。", { elapsedMs: 4000 }));
    const bad307 = gradeAnswer(attempt(q307, "会社は駅の近くにあります。", { elapsedMs: 4000 }));
    assert.ok(good307.total > bad307.total, "Q1-07 on-topic should outscore workplace probe");
  } finally {
    setTokenizer(null);
  }
});

test("hand-written on-topic probes pass validity", async () => {
  const tokenizer = await warmNodeTokenizer();
  assert.ok(tokenizer);
  setTokenizer(tokenizer);
  try {
    const falseNegatives = [];
    let probed = 0;
    for (const { id, ja } of onTopicValidityProbes) {
      const question = questions.find((item) => item.id === id);
      assert.ok(question, `missing question ${id}`);
      const grade = gradeAnswer(attempt(question, ja, { elapsedMs: question.timing.answer_sec * 1000 }));
      probed += 1;
      if (grade.validity === "invalid") {
        falseNegatives.push({ id, ja, validity: grade.validity });
      }
    }
    const rate = probed ? falseNegatives.length / probed : 0;
    console.log(
      `on-topic probes marked invalid (${falseNegatives.length}/${probed}, ${(rate * 100).toFixed(2)}%):`,
      JSON.stringify(falseNegatives.slice(0, 40)),
    );
    assert.ok(
      rate === 0,
      `on-topic probes must never be invalid (${(rate * 100).toFixed(2)}%): ${falseNegatives.map((item) => item.id).join(", ")}`,
    );
  } finally {
    setTokenizer(null);
  }
});

test("cross-question polite probes stay invalid or uncertain", async () => {
  const tokenizer = await warmNodeTokenizer();
  assert.ok(tokenizer);
  setTokenizer(tokenizer);
  try {
    const part1 = questions.filter((item) => item.part === 1);
    const falsePositives = [];
    let invalidCount = 0;
    let uncertainCount = 0;
    let probed = 0;
    for (const target of questions) {
      for (const donor of part1) {
        if (donor.id === target.id) continue;
        const probe = firstSentence(donor.answers.standard.ja);
        if (!probe) continue;
        const grade = gradeAnswer(attempt(target, probe, { elapsedMs: 8000 }));
        probed += 1;
        if (grade.validity === "ok") {
          falsePositives.push({ id: target.id, donor: donor.id, probe });
        } else if (grade.validity === "invalid") {
          invalidCount += 1;
        } else if (grade.validity === "uncertain") {
          uncertainCount += 1;
        }
      }
    }
    const rate = probed ? falsePositives.length / probed : 0;
    console.log(
      `cross-P1 ok rate (${falsePositives.length}/${probed}, ${(rate * 100).toFixed(2)}%); negatives invalid=${invalidCount} uncertain=${uncertainCount}`,
    );
    console.log(
      `validity false positives:`,
      JSON.stringify(falsePositives.slice(0, 40)),
    );
    assert.ok(
      rate <= 0.03,
      `off-topic P1 probes must be ok on at most 3% (${(rate * 100).toFixed(2)}%): ${falsePositives.map((item) => item.id).join(", ")}`,
    );
  } finally {
    setTokenizer(null);
  }
});

test("broad matchers still fail minimal and off-topic answers", async () => {
  const tokenizer = await warmNodeTokenizer();
  assert.ok(tokenizer);
  setTokenizer(tokenizer);
  try {
    const part1 = questions.find((item) => item.id === "Q1-01");
    const minimal = gradeAnswer(attempt(part1, "はい。", { elapsedMs: 2000 }));
    assert.equal(minimal.validity, "invalid");
    assert.ok(minimal.total < 35, `minimal intro should stay low (${minimal.total})`);

    const part3 = questions.find((item) => item.id === "Q3-01");
    const gibberish = gradeAnswer(attempt(part3, "昨日映画を見ました。おいしかったです。", {
      elapsedMs: part3.timing.answer_sec * 1000,
    }));
    assert.notEqual(gibberish.validity, "ok");
    assert.ok(
      gibberish.validity === "invalid" || gibberish.validity === "uncertain",
      gibberish.validity,
    );
    assert.ok(gibberish.total < 45, `off-topic dialogue should stay low (${gibberish.total})`);
    assert.ok(gibberish.expected_level.level <= 3);
  } finally {
    setTokenizer(null);
  }
});

test("perfect 초급 part 1 cannot exceed level 4", () => {
  const question = questions.find((item) => item.id === "Q1-01");
  const grade = gradeAnswer(attempt(question, question.answers.advanced.ja, {
    elapsedMs: question.timing.answer_sec * 1000,
  }));
  assert.equal(grade.validity, "ok");
  assert.ok(grade.total >= 75);
  assert.ok(grade.expected_level.level <= 4);
});

test("상급 opinion is not capped below level 10 when the practice score is high enough", () => {
  const question = questions.find((item) => item.level === "상급" && item.task === "opinion");
  const capped = applyLevelCaps(10, question, "ok");
  assert.equal(capped.level, 10);
  assert.equal(capped.cap_reason, null);
});

test("a strong 상급 opinion model answer reaches the high band", async () => {
  const tokenizer = await warmNodeTokenizer();
  if (tokenizer) setTokenizer(tokenizer);
  try {
    const question = questions.find((item) => item.id === "Q6-16");
    const grade = gradeAnswer(attempt(question, question.answers.advanced.ja, {
      elapsedMs: question.timing.answer_sec * 1000,
    }));
    assert.equal(grade.validity, "ok");
    assert.ok(grade.expected_level.level >= 7);
    assert.ok(grade.total >= 75);
  } finally {
    if (tokenizer) setTokenizer(null);
  }
});

test("중급 story cannot exceed level 8", () => {
  const question = questions.find((item) => item.id === "Q5-07") || questions.find((item) => item.level === "중급" && item.task === "story");
  const grade = gradeAnswer(attempt(question, question.answers.advanced.ja, {
    elapsedMs: question.timing.answer_sec * 1000,
  }));
  assert.equal(grade.validity, "ok");
  assert.ok(grade.expected_level.level <= 8);
});

test("grammar finding and filler rules with a stub tokenizer", () => {
  setTokenizer({
    tokenize(text) {
      if (text.includes("学校")) {
        return [
          { surface_form: "学校", pos: "名詞", pos_detail_1: "一般", basic_form: "学校" },
          { surface_form: "行く", pos: "動詞", basic_form: "行く" },
        ];
      }
      return [{ surface_form: "えーと", pos: "感動詞", basic_form: "*" }];
    },
  });
  try {
    const findings = [{ kind: "particle", message: "조사 が 빠졌습니다." }];
    assert.equal(grammarFindingPoints(findings, "polite", true), 9);
    assert.equal(grammarFindingPoints([{ kind: "filler" }], "polite", true), 12);
    const casualFinding = [{ kind: "politeness", message: "경어체입니다." }];
    assert.equal(grammarFindingPoints(casualFinding, "casual", true), 12);
    const mixed = [{ kind: "politeness", message: "です/ます와 평어가 섞여 있습니다." }];
    assert.equal(grammarFindingPoints(mixed, "casual", true), 9);
    assert.equal(grammarCompletionPoints("行きます。", "casual"), 6);
    assert.equal(grammarCompletionPoints("行きます。", "polite"), 6);
  } finally {
    setTokenizer(null);
  }
});

test("per-task element checks still fill discourse slots", () => {
  const part2 = gradeAnswer(attempt(questions.find((item) => item.id === "Q2-01"), questions.find((item) => item.id === "Q2-01").answers.standard.ja));
  assert.ok(part2.elements.covered.includes("사실"));

  const part4 = gradeAnswer(attempt(questions.find((item) => item.id === "Q4-01"), questions.find((item) => item.id === "Q4-01").answers.standard.ja));
  assert.equal(part4.elements.missed.length, 0);

  const part5 = gradeAnswer(attempt(questions.find((item) => item.id === "Q5-01"), questions.find((item) => item.id === "Q5-01").answers.standard.ja));
  assert.ok(part5.elements.covered.length >= 2);

  const part6 = gradeAnswer(attempt(questions.find((item) => item.id === "Q6-01"), questions.find((item) => item.id === "Q6-01").answers.standard.ja));
  assert.ok(part6.elements.covered.includes("주장"));
});

test("every stored model answer passes the validity gate", () => {
  for (const question of questions) {
    for (const kind of ["standard", "advanced"]) {
      const ja = question.answers?.[kind]?.ja;
      if (!ja) continue;
      const grade = gradeAnswer(attempt(question, ja, { elapsedMs: question.timing.answer_sec * 1000 }));
      assert.equal(grade.validity, "ok", `${question.id} ${kind} should be on-topic`);
      assert.equal(grade.source, "rules");
      assert.equal(grade.grade_version, GRADE_VERSION);
    }
  }
});

test("model-answer calibration keeps advanced totals above standard", async () => {
  const tokenizer = await warmNodeTokenizer();
  assert.ok(tokenizer, "kuromoji tokenizer must load in CI (npm ci devDependencies)");
  setTokenizer(tokenizer);
  const PACE_MORA_PER_SEC = 4.5;
  function pairedModelAttempts(question) {
    const stdJa = question.answers.standard.ja;
    const advJa = question.answers.advanced.ja;
    const pacedMora = Math.max(estimateMora(stdJa), estimateMora(advJa));
    const elapsedMs = Math.max(1000, (pacedMora / PACE_MORA_PER_SEC) * 1000);
    return {
      standard: attempt(question, stdJa, { elapsedMs }),
      advanced: attempt(question, advJa, { elapsedMs }),
    };
  }
  try {
    const totals = { standard: [], advanced: [] };
    const outliers = [];
  for (const question of questions) {
      const model = pairedModelAttempts(question);
      const standard = gradeAnswer(model.standard);
      const advanced = gradeAnswer(model.advanced);
      assert.equal(advanced.validity, "ok", `${question.id} advanced should be on-topic`);
      totals.standard.push(standard.total);
      totals.advanced.push(advanced.total);
      const gap = standard.total - advanced.total;
      if (gap > 0) outliers.push({ id: question.id, gap, standard: standard.total, advanced: advanced.total });
    }
    const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
    const meanStd = mean(totals.standard);
    const meanAdv = mean(totals.advanced);
    const ahead = totals.advanced.filter((value, index) => value >= totals.standard[index]).length;
    outliers.sort((a, b) => b.gap - a.gap);
    console.log("calibration outliers (advanced below standard):", JSON.stringify(outliers));
    assert.ok(meanAdv > meanStd, `mean advanced ${meanAdv} should exceed mean standard ${meanStd}`);
    assert.ok(
      ahead / questions.length >= 0.85,
      `advanced should meet or beat standard on 85%+ of items (${ahead}/${questions.length})`,
    );
    const largeGaps = outliers.filter((item) => item.gap > 5);
    assert.equal(
      largeGaps.length,
      0,
      `no item may trail standard by >5 points: ${largeGaps.map((item) => item.id).join(", ")}`,
    );
  } finally {
    setTokenizer(null);
  }
});

test("skill marks follow ratio bands", () => {
  assert.equal(skillMark(16, 20), "상");
  assert.equal(skillMark(10, 20), "중");
  assert.equal(skillMark(4, 20), "하");
});

test("keywords still use stems and paraphrases", () => {
  assert.equal(textHits("角を曲がってください。", "曲がる"), true);
  assert.equal(textHits("喫茶店です。", "カフェ"), true);
});

test("clause shape, topic, and speech act block gaming patterns", async () => {
  const tokenizer = await warmNodeTokenizer();
  setTokenizer(tokenizer);
  const byId = (id) => questions.find((item) => item.id === id);
  const grade = (id, transcript) => gradeAnswer(attempt(byId(id), transcript, { elapsedMs: 8000 }));
  try {
    const listed = grade("Q1-01", "名前です。名前です。と申します。");
    assert.equal(listed.validity, "invalid");
    assert.equal(listed.breakdown.task, 0);

    const dumped = grade("Q4N-01", "今日は天気がいいです。パンです。コーヒーです。味噌汁です。");
    assert.equal(dumped.validity, "invalid");
    assert.equal(dumped.breakdown.task, 0);

    const casual = grade("Q4-01", "料金っていくら？食事は入ってるの？予約っていつまで？");
    assert.equal(casual.validity, "ok");
    assert.ok(casual.breakdown.task > 0, `casual questions should count (${casual.breakdown.task})`);

    const wrongService = grade("Q4-01", "教室はどこにありますか。先生の名前は何ですか。授業は何時からですか。");
    assert.equal(wrongService.validity, "invalid");
    const genericQuestion = grade("Q4-01", "今日はいい天気ですか。");
    assert.equal(genericQuestion.validity, "invalid");
    const unpunctuated = grade("Q4-01", "料金はいくら 食事は入ってる 予約はいつまで");
    assert.equal(unpunctuated.validity, "ok");

    const spacedKata = grade("Q2-01", "ココ ハ トショカン デス。ガクセイ ガ ベンキョウ シテ イマス。");
    const tightKata = grade("Q2-01", "ココハトショカンデス。ガクセイタチガベンキョウシテイマス。");
    const gluedKata = grade("Q2-01", "ココ ハ トショカン デス。ガクセイガ ベンキョウシテ イマス。");
    const spacedMark = grade("Q2-01", "ココ ハ トショカン デス 。 ガクセイ ガ ベンキョウ シテ イマス 。");
    assert.equal(spacedKata.validity, "invalid");
    assert.equal(gluedKata.validity, "invalid");
    assert.equal(spacedMark.validity, "invalid");
    assert.equal(tightKata.validity, "invalid");
    assert.ok(Math.abs(spacedKata.expected_level.level - tightKata.expected_level.level) <= 1);
    assert.ok(Math.abs(gluedKata.expected_level.level - tightKata.expected_level.level) <= 1);

    const particleTail = grade("Q2-01", "トショカン カフェ レストラン ガ");
    assert.equal(particleTail.validity, "invalid");
    assert.equal(particleTail.breakdown.task, 0);
    const particleWo = grade("Q2-01", "ライブラリ カフェ レストラン を");
    assert.equal(particleWo.validity, "ok");
    assert.equal(particleWo.breakdown.task, 35);
    const perWordParticle = grade("Q2-01", "トショカンガ カフェヲ レストランニ ライブラリハ");
    assert.equal(perWordParticle.validity, "ok");
    assert.equal(perWordParticle.breakdown.task, 35);
    const longNouns = grade("Q2-01", "リンゴ バナナ ミカン ブドウ イチゴ メロン スイカ モモ");
    assert.equal(longNouns.validity, "invalid");
    assert.equal(longNouns.breakdown.task, 0);
    const mixedKana = grade("Q2-01", "ここは トショカン です。学生 が ベンキョウ して います。");
    const mixedKanji = grade("Q2-01", "ここは図書館です。学生が勉強しています。");
    assert.equal(mixedKana.validity, "ok");
    assert.equal(mixedKana.validity, mixedKanji.validity);
    const compound = grade("Q2-01", "ミンナ ニ カンシャサレテ イマス。ココ ハ トショカン デス。");
    assert.equal(compound.validity, "invalid");

    // Each chunk is katakana through the particle (ドヨウハ, バスデ). The
    // joined reading must not be treated as a keyword list.
    const particleInside = [
      ["Q1-06", "ドヨウハ ホンヲ ヨンダリ イモウトト ハナシタリ シマス。"],
      ["Q1-06", "ドヨウハ ホンヲ ヨンダリ イモウトト ハナシタリ シマス"],
      ["Q2-13", "オバサンハ パンヲ カツテ イマス。"],
      ["Q2-05", "コドモガ コウエンデ ピクニックヲ シテイマス。"],
      ["Q4N-02", "マイニチ バスデ ガッコウニ イキマス。エキマデ アルイテ ジュウゴフン カカリマス。"],
      ["Q1-13", "シゴトガ オワッタ トキデス。センパイニ タスケラレテ ヤリガイヲ カンジマス。"],
    ];
    for (const [id, transcript] of particleInside) {
      const graded = grade(id, transcript);
      assert.notEqual(graded.validity, "invalid", transcript);
      assert.ok(graded.expected_level.level >= 3, `${transcript} -> Lv${graded.expected_level.level}`);
    }
    // Picture and commute katakana still come out valid on main's scorer.
    for (const [id, transcript] of particleInside.slice(2, 5)) {
      assert.equal(grade(id, transcript).validity, "ok", transcript);
    }
    const worthKata = grade("Q1-13", particleInside[5][1]);
    assert.equal(worthKata.validity, "uncertain");
    assert.equal(worthKata.expected_level.level, 4);
    // Katakana-dominant dumps follow main: uncertain when unanchored, invalid when main says so.
    const kangoDump = "キョウイク フクシ ユウキュウ シャカイ ケンキュウ キカイ キホン セイセキ フケイ キョウシ キュウリョウ キンム ザンギョウ ギジュン カンキョウ ジョウホウ ギジュツ カイハツ キョウソウ ドウロ コウツウ シュウカン モンダイ リユウ エイキョウ カンケイ";
    const loanDump = "ホテル レストラン コスト リスク バランス システム ストレス スキル キャリア チケット サポート サービス メリット デメリット グローバル オンライン リモート デジタル";
    const tailedDump = "キョウイクハ フクシヲ シャカイニ ケンキュウガ キカイデ キホント セイセキカラ フケイマデ キョウシハ キュウリョウヲ キンムニ ザンギョウガ ギジュンデ カンキョウト ジョウホウハ ギジュツヲ";
    const kangoGrade = grade("Q6-03", kangoDump);
    assert.equal(kangoGrade.validity, "uncertain");
    assert.equal(kangoGrade.expected_level.level, 3);
    assert.equal(kangoGrade.breakdown.task, 0);
    const tailedGrade = grade("Q6-03", tailedDump);
    assert.equal(tailedGrade.validity, "uncertain");
    assert.equal(tailedGrade.expected_level.level, 3);
    assert.equal(tailedGrade.breakdown.task, 0);
    const loanGrade = grade("Q6-03", loanDump);
    assert.equal(loanGrade.validity, "invalid");
    assert.equal(loanGrade.breakdown.task, 0);
    const commaList = grade("Q6-10", "ジユウ、カジ、セツヤク、ジカン、ウワサ、シンパイ");
    assert.equal(commaList.validity, "uncertain");
    assert.equal(commaList.expected_level.level, 3);
    assert.equal(commaList.breakdown.task, 0);
    const desuEach = grade("Q2-01", "リンゴデス ミカンデス ブドウデス モモデス");
    assert.equal(desuEach.validity, "invalid");
    assert.equal(desuEach.breakdown.task, 0);

    const casualStt = grade("Q4-01", "この 旅行って いくら ご飯も ついてる 予約って いつまで できるの");
    assert.equal(casualStt.validity, "ok");
    assert.ok(casualStt.breakdown.task > 0);

    const shortStory = grade("Q5-01", "男の人がカフェでケーキを食べました。財布がないことに気づきました。スマホで決済して安心しました。");
    assert.equal(shortStory.validity, "ok");
    assert.equal(shortStory.expected_level.level, 4);
    assert.equal(shortStory.expected_level.cap_reason, "development");

    const helpRefusal = grade("Q3-02", "すみません、予定があって用事があるので手伝えないです。");
    assert.equal(helpRefusal.breakdown.task, 0);

    const apologyTemplate = grade("Q3-04", "すみません、予定があって用事があります。また今度お願いします。");
    assert.equal(apologyTemplate.breakdown.task, 0);

    const realApology = grade("Q3-08", "本がまだ読み終わっていなくて、すみません。来週には必ずお返しします。");
    assert.notEqual(realApology.validity, "invalid");

    const katakana = grade("Q2-01", "ココハトシヨカンデス");
    assert.equal(katakana.validity, "invalid");
    assert.equal(katakana.breakdown.task, 0);

    const mixed = grade("Q1-01", "私は学生です。제 이름은 김철수입니다。会社員です。");
    assert.equal(mixed.validity, "invalid");
    assert.equal(mixed.total, 0);

    const oneWord = grade("Q1-04", "会社員です。");
    assert.equal(oneWord.validity, "ok");
    assert.ok(oneWord.expected_level.level <= 4, `one-word intro reached Lv${oneWord.expected_level.level}`);

    const generic = grade("Q1-02", "今日は友達と映画を見ました。とても楽しかったです。");
    assert.notEqual(generic.validity, "ok");

    const dropped = grade("Q6-01", "私は週末に料理をします。野菜を切ってスープを作ります。在宅勤務には反対です。通勤時間も減ります。デザートも作ります。");
    assert.notEqual(dropped.validity, "missing");

    const varied = grade("Q1-02", "図書館があります。パンが好きです。映画を見ます。");
    assert.equal(varied.validity, "invalid");
    assert.equal(varied.breakdown.task, 0);

    const acceptHelp = grade("Q3-02", "すみません、今日中の資料の表が終わっていなくて、少し手伝っていただけませんか。");
    assert.notEqual(acceptHelp.validity, "invalid");
    assert.ok(acceptHelp.breakdown.task > 0);

    const free = grade("Q3-01", "予定がないので、ぜひ行きましょう。楽しみにしています。");
    assert.equal(free.breakdown.task, 0, "予定がない is free time, not a refusal");

    const reassure = grade("Q3-04", "ごめん、電車が止まって三十分くらい遅れそうなんだ。先に待っててくれる？");
    assert.notEqual(reassure.validity, "invalid");

    const apology = grade("Q3-08", "本当にごめんなさい。気づかなくて失礼しました。これから気をつけます。");
    assert.notEqual(apology.validity, "invalid");

    const sttOpinion = grade("Q6-01", "えーと 私は在宅勤務に反対です 理由は2つあります まず会議が減るからです 次に家だと集中できないんです");
    const punctOpinion = grade("Q6-01", "えーと、私は在宅勤務に反対です。理由は2つあります。まず会議が減るからです。次に家だと集中できないんです。");
    assert.notEqual(sttOpinion.validity, "invalid");
    assert.equal(sttOpinion.validity, punctOpinion.validity);
    assert.ok(Math.abs(sttOpinion.expected_level.level - punctOpinion.expected_level.level) <= 1);

    const polite = grade("Q1-05", "一年前から日本語を勉強しています。");
    const plain = grade("Q1-05", "一年前から日本語を勉強してる。");
    assert.ok(
      polite.breakdown.grammar - plain.breakdown.grammar >= 3,
      `plain grammar ${plain.breakdown.grammar} should trail polite ${polite.breakdown.grammar}`,
    );
  } finally {
    setTokenizer(null);
  }
});

test("casual register does not penalize plain endings, and honorific register reflects keigo", async () => {
  const tokenizer = await warmNodeTokenizer();
  assert.ok(tokenizer);
  setTokenizer(tokenizer);
  try {
    const plain = "ごめん、今週末は家族と出かける予定があるんだ。来週なら空いてるよ。";
    const casualScore = grammarCompletionPoints(plain, "casual");
    const politeScore = grammarCompletionPoints(plain, "polite");
    assert.equal(casualScore, 6);
    assert.ok(casualScore > politeScore, `casual ${casualScore} should not trail as a plain-form penalty`);

    const casualQuestion = questions.find((item) => item.id === "Q3-01");
    assert.equal(casualQuestion.register, "casual");
    const casualGrade = gradeAnswer(attempt(casualQuestion, casualQuestion.answers.standard.ja, {
      elapsedMs: casualQuestion.timing.answer_sec * 1000,
    }));
    assert.notEqual(casualGrade.validity, "invalid");
    assert.ok(casualGrade.breakdown.grammar >= 10, `casual model grammar ${casualGrade.breakdown.grammar}`);

    const honorificQuestion = questions.find((item) => item.id === "Q3-32");
    assert.equal(honorificQuestion.register, "honorific");
    const honorificText = honorificQuestion.answers.standard.ja;
    const plainText = "ありがとう。論文が出せたよ。";
    assert.ok(
      grammarCompletionPoints(honorificText, "honorific") > grammarCompletionPoints(plainText, "honorific"),
      "honorific completion should prefer keigo",
    );
    const honorificGrade = gradeAnswer(attempt(honorificQuestion, honorificText, {
      elapsedMs: honorificQuestion.timing.answer_sec * 1000,
    }));
    const plainGrade = gradeAnswer(attempt(honorificQuestion, plainText, {
      elapsedMs: honorificQuestion.timing.answer_sec * 1000,
    }));
    assert.ok(
      honorificGrade.breakdown.grammar > plainGrade.breakdown.grammar,
      `honorific grammar ${honorificGrade.breakdown.grammar} vs plain ${plainGrade.breakdown.grammar}`,
    );
  } finally {
    setTokenizer(null);
  }
});

test("katakana-dominant answers match main, and loanword mixes do not switch scorer", async () => {
  const tokenizer = await warmNodeTokenizer();
  setTokenizer(tokenizer);
  const byId = (id) => questions.find((item) => item.id === id);
  function mainView(question, transcript) {
    const tokenize = (text) => tokenizer.tokenize(text);
    const scored = scoreAttemptMain({ question, transcript, elapsedMs: 8000 }, tokenize, analyzeJapanese);
    const task = scored.validity === "ok" || scored.validity === "uncertain" ? scored.task : 0;
    const total = task
      + (scored.validity === "missing" ? 0 : scored.grammar.points)
      + (scored.validity === "missing" ? 0 : scored.vocab.points)
      + scored.fluency;
    const capped = applyLevelCaps(levelFromPracticeScore(total), question, scored.validity);
    return { validity: scored.validity, level: capped.level, task };
  }
  const samples = [
    ["Q2-05", "オトコガ ミズヲ ノンデ イマス。"],
    ["Q4N-02", "マイニチ ジテンシャデ ガッコウニ イキマス。"],
    ["Q6-08", "ワタシハ ハンタイデス。リユウハ キュウリョウガ ヘルカラデス。サキニ セイカツガ クルシクナリマス。"],
    ["Q6-03", "ケンコウ キョウイク シュウカン キンム キュウリョウ フクシ ザンギョウ ユウキュウ ケイザイ"],
    ["Q6-03", "ケンコウハ キョウイクヲ シュウカンニ キンムデ キュウリョウガ フクシト"],
    ["Q2-01", "モモデス スイカデス ブドウデス イチゴデス"],
    ["Q1-13", "シゴトヲ オエタ トキ ウレシイデス。"],
  ];
  try {
    assert.equal(isKatakanaDominant("私はホテルとカフェが好きです。"), false);
    assert.equal(isKatakanaDominant("ここは図書館です。学生が勉強しています。"), false);
    assert.equal(isKatakanaDominant("最近カフェでコーヒーを飲みます。"), false);
    assert.equal(isKatakanaDominant("ここはライブラリーです"), false);
    for (const [id, transcript] of samples) {
      assert.equal(isKatakanaDominant(transcript), true, transcript);
      const question = byId(id);
      const graded = gradeAnswer(attempt(question, transcript, { elapsedMs: 8000 }));
      const main = mainView(question, transcript);
      assert.equal(graded.validity, main.validity, transcript);
      assert.equal(graded.expected_level.level, main.level, transcript);
      assert.equal(graded.breakdown.task, main.task, transcript);
    }
  } finally {
    setTokenizer(null);
  }
});

test("gradeParts remains available for legacy amount tests", () => {
  const question = { part: 1, timing: { answer_sec: 10 }, grading: { keyword_groups: [], patterns: { alternatives: [] }, syllables: { min: 4, max: 8 } } };
  const parts = gradeParts(attempt(question, "ああああ"));
  assert.equal(parts.amount, 30);
});
