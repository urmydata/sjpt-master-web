import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  PART_TIMING,
  buildDocument,
  parseFurigana,
  patternToRegex,
  toJson,
} from "./build-content.mjs";
import { KEYWORD_ERROR_MAX, groupCovered, textHits, validateDocument } from "./validate-content.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const markdown = readFileSync(join(root, "content/source/question-bank.md"), "utf8");
const doc = buildDocument(markdown);
const byId = new Map(doc.questions.map((question) => [question.id, question]));

test("the bank parses to 60 questions with the part counts", () => {
  assert.equal(doc.version, 1);
  assert.equal(doc.questions.length, 60);
  const counts = {};
  for (const question of doc.questions) counts[question.part] = (counts[question.part] ?? 0) + 1;
  assert.deepEqual(counts, { 1: 14, 2: 10, 3: 14, 4: 8, 5: 6, 6: 8 });
});

test("committed questions.json matches the generator", () => {
  const committed = readFileSync(join(root, "data/questions.json"), "utf8");
  assert.equal(committed, toJson(doc));
});

test("level, timing, and images follow the part rules", () => {
  const levels = new Set(["초급", "중급", "상급"]);
  for (const question of doc.questions) {
    assert.equal(question.id, `Q${question.part}-${question.id.slice(3)}`);
    assert.match(question.id, /^Q\d-\d\d$/);
    assert.ok(levels.has(question.level), question.id);
    assert.deepEqual(question.timing, PART_TIMING[question.part]);
    assert.equal(question.hints.length, 3);
    assert.ok(question.grading.keyword_groups.length > 0);
    assert.ok(question.grading.syllables.max > question.grading.syllables.min);
    assert.equal(question.question.ja.includes("("), false, question.id);
    assert.equal(question.question.ja_tts, question.question.ja.replace(/\s+/g, ""));
    assert.equal(
      question.question.ja_furigana.map((segment) => segment.text).join(""),
      question.question.ja,
    );
  }
  assert.equal(doc.questions.filter((question) => question.part === 5).every((question) => question.level === "중급"), true);
  const images = doc.questions.filter((question) => question.part === 2 || question.part === 5);
  assert.equal(images.length, 16);
  for (const question of images) {
    assert.equal(question.image, `assets/img/${question.id}.webp`);
  }
  for (const question of doc.questions.filter((item) => item.part === 4)) {
    assert.deepEqual(
      question.segments.map((segment) => [segment.start_sec, segment.end_sec]),
      [[0, 6], [6, 13], [13, 20]],
    );
    assert.ok(question.situation);
  }
  for (const question of doc.questions.filter((item) => item.part === 5)) {
    assert.equal(question.panels.length, 4);
    assert.deepEqual(question.panels.map((panel) => panel.index), [1, 2, 3, 4]);
    assert.ok(question.connectors.steps.length >= 2);
  }
  assert.equal(byId.get("Q1-01").level, "초급");
  assert.equal(byId.get("Q1-01").category, "자기소개");
  assert.equal(byId.get("Q4-01").level, "중급");
  assert.equal(byId.get("Q4-01").title, "여행사 상품 문의");
  assert.equal(byId.get("Q4-01").category, null);
});

test("furigana keeps okurigana, digits inside a word, and fullwidth glosses", () => {
  assert.deepEqual(parseFurigana("お名前(なまえ)は 何(なん)ですか。"), [
    { text: "お" },
    { text: "名前", reading: "なまえ" },
    { text: "は " },
    { text: "何", reading: "なん" },
    { text: "ですか。" },
  ]);
  assert.deepEqual(parseFurigana("感じる(かんじる)"), [{ text: "感じる", reading: "かんじる" }]);
  assert.deepEqual(parseFurigana("30分(さんじゅっぷん)"), [
    { text: "30分", reading: "さんじゅっぷん" },
  ]);
  const week = parseFurigana("週休3日制(しゅうきゅうみっかせい)（週4日勤務）");
  assert.deepEqual(week[0], { text: "週休3日制", reading: "しゅうきゅうみっかせい" });
  assert.equal(week[1].text, "（週4日勤務）");
  assert.equal(byId.get("Q6-08").question.ja.includes("（週4日勤務）"), true);
  const feel = byId.get("Q1-13").question.ja_furigana.find((segment) => segment.text === "感じる");
  assert.equal(feel.reading, "かんじる");
});

test("source typos stay visible instead of being silently repaired", () => {
  const season = byId.get("Q1-07").question.ja;
  assert.equal(season.includes("幸き"), true);
  assert.equal(season.includes("好えて"), true);
  const book = byId.get("Q6-02").question.ja_furigana.find((segment) => segment.reading === "好");
  assert.equal(book.text, "好");
  assert.equal(byId.get("Q3-04").question.ko_pron.includes("쥿"), true);
});

test("keywords become synonym groups, slots, and best-effort regexes", () => {
  const name = byId.get("Q1-01").grading.keyword_groups;
  assert.deepEqual(name[1], {
    source: "と申します / です",
    matchers: [
      { kind: "text", value: "と申します" },
      { kind: "text", value: "です" },
    ],
  });
  assert.deepEqual(byId.get("Q1-02").grading.keyword_groups[0].matchers, [{ kind: "@place" }]);
  assert.equal(byId.get("Q1-05").grading.keyword_groups[0].matchers[0].kind, "@time");
  assert.deepEqual(byId.get("Q1-07").grading.keyword_groups[0].matchers[0], {
    kind: "@season",
    examples: ["春", "秋"],
  });
  const reason = byId.get("Q1-07").grading.keyword_groups[2].matchers[0];
  assert.equal(reason.kind, "pattern");
  assert.equal(reason.label, "理由");
  assert.equal(byId.get("Q1-10").grading.keyword_groups[0].matchers[0].kind, "@work");
  const patterns = byId.get("Q1-01").grading.patterns;
  assert.equal(patterns.alternatives.length, 2);
  assert.equal(new RegExp(patterns.alternatives[0].regex).test("私はキムと申します"), true);
  assert.equal(new RegExp(patternToRegex("[장소]に住んでいます")).test("ソウルに住んでいます"), true);
  assert.equal(textHits("最初の交差点を右に曲がってください", "曲がる"), true);
  assert.equal(textHits("私はキムと申します", "名前"), false);
});

test("the real bank validates, with noisy keyword misses as warnings", () => {
  const result = validateDocument(doc, { root });
  assert.equal(result.ok, true, result.errors.map((error) => error.message).join("\n"));
  assert.equal(result.errors.length, 0);
  const misses = result.warnings.filter((warning) => warning.code === "keyword-miss");
  assert.ok(misses.length > KEYWORD_ERROR_MAX);
  assert.ok(result.warnings.some((warning) => warning.code === "keyword-check-downgraded"));
  assert.ok(result.warnings.some((warning) => warning.id === "Q6-02" && warning.code === "reading-not-kana"));
  assert.ok(result.warnings.some((warning) => warning.id === "Q6-06" && warning.message.includes("大幅")));
  assert.ok(result.warnings.some((warning) => warning.id === "Q5-03" && warning.message.includes("Heavy")));
  assert.ok(result.warnings.some((warning) => warning.id === "Q5-06" && warning.message.includes("Can")));
  assert.ok(result.warnings.some((warning) => warning.id === "Q3-12" && warning.message.includes("TV")));
  assert.equal(groupCovered("ソウルに住んでいます", byId.get("Q1-02").grading.keyword_groups[0]), true);
});

test("the validator fails closed on script, image, id, and field errors", () => {
  const base = structuredClone(byId.get("Q1-01"));
  const hangul = withJapanese(structuredClone(base), "안녕は何ですか。");
  const hangulResult = validateDocument({ version: 1, questions: [hangul] }, { imageExists: () => true });
  assert.equal(hangulResult.ok, false);
  assert.ok(hangulResult.errors.some((error) => error.code === "hangul"));

  const latin = withJapanese(structuredClone(base), "Helloは何ですか。");
  const latinResult = validateDocument({ version: 1, questions: [latin] }, { imageExists: () => true });
  assert.ok(latinResult.errors.some((error) => error.code === "latin"));

  const allowed = withJapanese(structuredClone(base), "私は IT 企業で働いています。");
  const allowedResult = validateDocument({ version: 1, questions: [allowed] }, { imageExists: () => true });
  assert.equal(allowedResult.errors.some((error) => error.code === "latin" || error.code === "hangul"), false);

  const missing = structuredClone(base);
  delete missing.question.ko;
  const missingResult = validateDocument({ version: 1, questions: [missing] }, { imageExists: () => true });
  assert.ok(missingResult.errors.some((error) => error.code === "missing-field" && error.message.includes("question.ko")));

  const dup = structuredClone(base);
  const dupResult = validateDocument({ version: 1, questions: [base, dup] }, { imageExists: () => true });
  assert.ok(dupResult.errors.some((error) => error.code === "duplicate-id"));

  const picture = structuredClone(byId.get("Q2-01"));
  picture.image = "assets/img/missing.webp";
  const pictureResult = validateDocument(
    { version: 1, questions: [picture] },
    { imageExists: (path) => path.endsWith("Q2-01.webp") === false && path.includes("missing") === false },
  );
  assert.ok(pictureResult.errors.some((error) => error.code === "missing-image"));
});

test("a few keyword misses are errors, and a noisy batch is only a warning", () => {
  const one = impossible(structuredClone(byId.get("Q1-01")), "Q1-01");
  const few = validateDocument({ version: 1, questions: [one] }, { imageExists: () => true });
  assert.equal(few.ok, false);
  assert.ok(few.errors.some((error) => error.code === "keyword-miss"));

  const many = ["Q1-91", "Q1-92", "Q1-93", "Q1-94"].map((id) => impossible(structuredClone(byId.get("Q1-01")), id));
  const noisy = validateDocument({ version: 1, questions: many }, { imageExists: () => true });
  assert.equal(noisy.ok, true);
  assert.ok(noisy.warnings.some((warning) => warning.code === "keyword-check-downgraded"));
  assert.equal(noisy.errors.some((error) => error.code === "keyword-miss"), false);
});

test("deploy stamps every runtime file that carries the build placeholder", () => {
  const workflow = readFileSync(join(root, ".github/workflows/pages.yml"), "utf8");
  assert.match(workflow, /index\.html css js lab/);
  assert.match(workflow, /test\\.js/);
  const runtime = ["index.html", "js/app.js", "js/ui.js", "js/practice.js", "js/build.js", "lab/index.html", "lab/app.js", "lab/build.js"];
  for (const relative of runtime) {
    const text = readFileSync(join(root, relative), "utf8");
    assert.match(text, /__BUILD_SHA__/);
  }
  const page = readFileSync(join(root, "index.html"), "utf8");
  assert.match(page, /lang="ko"/);
  assert.match(page, /href="lab\/"/);
  assert.match(page, /css\/style\.css\?v=__BUILD_SHA__/);
  const contracts = readFileSync(join(root, "docs/CONTRACTS.md"), "utf8");
  for (const path of ["js/speech.js", "js/timer.js", "js/practice.js", "js/grader.js", "js/ai.js", "js/ui.js", "js/store.js", "js/app.js"]) {
    assert.ok(contracts.includes(path), path);
  }
});

function withJapanese(question, ja) {
  question.question.ja = ja;
  question.question.ja_tts = ja.replace(/\s+/g, "");
  question.question.ja_furigana = [{ text: ja }];
  question.answers.standard.ja = ja;
  question.answers.advanced.ja = ja;
  question.grading.keyword_groups = [{ source: "です", matchers: [{ kind: "text", value: "です" }] }];
  return question;
}

function impossible(question, id) {
  question.id = id;
  question.grading.keyword_groups = [
    { source: "絶対にない語", matchers: [{ kind: "text", value: "絶対にない語" }] },
  ];
  return question;
}
