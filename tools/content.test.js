import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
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

test("the bank parses to 207 questions with the part counts", () => {
  assert.equal(doc.version, 2);
  assert.equal(doc.questions.length, 207);
  const counts = {};
  for (const question of doc.questions) counts[question.part] = (counts[question.part] ?? 0) + 1;
  assert.deepEqual(counts, { 1: 21, 2: 22, 3: 15, 4: 33, 5: 48, 6: 56, 7: 12 });
});

test("committed questions.json matches the generator", () => {
  const committed = readFileSync(join(root, "data/questions.json"), "utf8");
  assert.equal(committed, toJson(doc));
});

test("level, timing, and images follow the part rules", () => {
  const levels = new Set(["초급", "중급", "상급"]);
  for (const question of doc.questions) {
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
    assert.ok(question.task);
  }
  assert.equal(doc.questions.filter((question) => question.part === 2).every((q) => q.level === "초급"), true);
  for (const question of doc.questions.filter((q) => q.part === 2 || q.part === 3 || q.part === 7)) {
    assert.equal(question.image, `assets/img/${question.id}.webp`);
  }
  for (const question of doc.questions.filter((item) => item.task === "dialogue")) {
    if (question.part === 3) {
      assert.equal(question.image, `assets/img/${question.id}.webp`);
    } else {
      assert.equal(question.image, null);
    }
    assert.ok(question.interlocutor);
  }
  for (const question of doc.questions.filter((item) => item.subtype === "three-questions")) {
    assert.equal(question.prompts.length, 3);
    assert.ok(question.situation);
    assert.equal(question.image, null);
  }
  for (const question of doc.questions.filter((item) => item.part === 6 && item.subtype === "speech-act")) {
    assert.equal(question.image, `assets/img/${question.id}.webp`);
  }
  for (const question of doc.questions.filter((item) => item.task === "story")) {
    assert.equal(question.panels.length, 4);
    assert.ok(question.connectors.steps.length >= 2);
  }
  assert.equal(byId.get("Q6-01").part, 5);
  assert.equal(byId.get("Q6-01").legacy_part, 6);
  assert.equal(byId.get("Q5-01").part, 7);
  assert.equal(byId.get("Q3-01").part, 6);
  assert.equal(byId.get("Q3N-01").part, 3);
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

test("the corrected question text is what the bank says", () => {
  const season = byId.get("Q1-07").question.ja;
  assert.equal(season.includes("好き"), true);
  assert.equal(season.includes("教えて"), true);
  const book = byId.get("Q6-02").question.ja_furigana.find((segment) => segment.text === "好");
  assert.equal(book.reading, "この");
  assert.equal(byId.get("Q3-04").question.ja.includes("謝って"), true);
  assert.equal(byId.get("Q3-04").situation.includes("30분"), true);
  assert.equal(byId.get("Q3-03").question.ja.includes("教えて"), true);
  assert.equal(markdown.includes("教授えて"), false);
  assert.equal(byId.get("Q2-02").answers.advanced.ko.includes("여덟 명"), false);
  assert.equal(byId.get("Q2-03").title.includes("길 안내"), false);
  assert.equal(byId.get("Q2-04").title.includes("주문"), false);
  assert.equal(byId.get("Q3-01").situation.includes("편한 반말"), true);
  assert.equal(byId.get("Q2-17").category, "비교");
  assert.equal(byId.get("Q2-21").category, "순서");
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

test("every referenced image exists and Part 7 answers drop the repeated filler", () => {
  const boilerplate = [
    "その日の天気も良く、気分もとても快適でした。",
    "そのとき、周りの人の目も気になり、さらに焦りました。",
  ];
  for (const question of doc.questions) {
    if (!question.image) continue;
    assert.equal(existsSync(join(root, question.image)), true, `${question.id} ${question.image}`);
  }
  for (const question of doc.questions.filter((item) => item.part === 7)) {
    for (const tier of ["standard", "advanced"]) {
      const ja = question.answers[tier].ja;
      for (const sentence of boilerplate) {
        assert.equal(ja.includes(sentence), false, `${question.id} ${tier}`);
      }
    }
  }
  const stories = doc.questions.filter((item) => item.part === 7);
  const endings = stories.map((question) => question.answers.standard.ja.slice(-24));
  assert.equal(new Set(endings).size, endings.length);
});

test("legacy three-question drills stay practice-only and speech-acts carry a situation", () => {
  const drills = doc.questions.filter((question) => question.subtype === "three-questions");
  assert.equal(drills.length, 18);
  assert.equal(drills.every((question) => question.practice_only === true), true);
  const roleplays = doc.questions.filter((question) => question.part === 6 && question.subtype === "speech-act");
  assert.equal(roleplays.length, 38);
  assert.equal(roleplays.every((question) => question.situation && question.practice_only !== true), true);
  assert.equal(
    roleplays.every((question) => question.image === `assets/img/${question.id}.webp`),
    true,
  );
  const cues = ["친구", "동료", "사람", "점원", "직원", "부장", "이웃", "프런트", "담당", "고객센터", "약사", "관리인", "교수", "과장", "점장", "접수"];
  for (const question of roleplays) {
    assert.equal(
      cues.some((cue) => question.situation.includes(cue)),
      true,
      `${question.id} situation should name the interlocutor`,
    );
  }
  assert.equal(roleplays.some((question) => question.register === "casual"), true);
  assert.equal(roleplays.some((question) => question.register === "honorific"), true);
  assert.equal(byId.get("Q1-21").official_intro, true);
  assert.equal(byId.get("Q1-04").practice_only, true);
});

test("the real bank validates, with noisy keyword misses as warnings", () => {
  const result = validateDocument(doc, { root });
  assert.equal(result.ok, true, result.errors.map((error) => error.message).join("\n"));
  assert.equal(result.errors.length, 0);
  const misses = result.warnings.filter((warning) => warning.code === "keyword-miss");
  assert.ok(misses.length > KEYWORD_ERROR_MAX);
  assert.ok(result.warnings.some((warning) => warning.code === "keyword-check-downgraded"));
  assert.equal(result.warnings.some((warning) => warning.code === "reading-not-kana"), false);
  assert.equal(result.warnings.some((warning) => warning.code === "han-in-korean"), false);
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

  const speech = structuredClone(byId.get("Q3-01"));
  speech.image = null;
  const speechMissing = validateDocument({ version: 1, questions: [speech] }, { imageExists: () => true });
  assert.ok(speechMissing.errors.some((error) => error.code === "missing-image"));

  const speechGone = structuredClone(byId.get("Q3-01"));
  const speechGoneResult = validateDocument(
    { version: 1, questions: [speechGone] },
    { imageExists: (path) => path.endsWith("Q3-01.webp") === false },
  );
  assert.ok(speechGoneResult.errors.some((error) => error.code === "missing-image"));

  const drill = structuredClone(byId.get("Q4-01"));
  drill.image = "assets/img/Q4-01.webp";
  const drillResult = validateDocument({ version: 1, questions: [drill] }, { imageExists: () => true });
  assert.ok(drillResult.errors.some((error) => error.code === "missing-image" && error.message.includes("three-questions")));

  const left = structuredClone(byId.get("Q2-01"));
  const right = structuredClone(byId.get("Q2-02"));
  const duplicateImages = validateDocument(
    { version: 1, questions: [left, right] },
    {
      imageExists: () => true,
      imageHash: () => "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    },
  );
  assert.ok(duplicateImages.errors.some((error) => error.code === "duplicate-image"));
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
  assert.match(workflow, /index\.html css js lab tools-ui/);
  assert.match(workflow, /test\\.js/);
  const runtime = [
    "index.html",
    "js/app.js",
    "js/ui.js",
    "js/practice.js",
    "js/build.js",
    "lab/index.html",
    "lab/app.js",
    "lab/build.js",
    "tools-ui/ai-check.html",
    "tools-ui/ai-check.js",
  ];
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
