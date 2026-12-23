import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { matchVocabulary, normalizeVocabText, prepareSpoken } from "./vocabulary-match.js";
import {
  defaultVocabularyState,
  gradeVocabularyCard,
  normalizeVocabulary,
  todayVocabulary,
} from "./vocabulary-review.js";
import { filterVocabulary, wordsInText } from "./vocabulary.js";
import { exportBackup, importBackup, loadState, saveState } from "./store.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const words = JSON.parse(readFileSync(join(root, "data/vocabulary.json"), "utf8")).words;

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

test("spoken matching normalizes width, spaces, and punctuation", () => {
  assert.equal(normalizeVocabText("３，８００円"), "3800円");
  const price = words.find((word) => word.ja === "三千八百円");
  assert.equal(matchVocabulary("さんぜんはっぴゃくえん", price).pass, true);
  assert.equal(matchVocabulary("3800円", price).pass, true);
});

test("non-H decks may drop trailing です, Deck H never does", () => {
  const noun = words.find((word) => word.ja === "図書館");
  assert.equal(prepareSpoken("としょかんです", noun), "としょかん");
  assert.equal(matchVocabulary("図書館です", noun).pass, true);
  const apology = words.find((word) => word.ja === "すみません");
  assert.equal(apology.deck, "H");
  assert.equal(prepareSpoken("すみませんです", apology), "すみませんです");
  assert.equal(matchVocabulary("すみませんです", apology).pass, false);
  assert.equal(matchVocabulary("すみません", apology).pass, true);
});

test("short readings do not match a longer target by reverse substring", () => {
  const price = words.find((word) => word.id === "VOC-A-027");
  const sheet = words.find((word) => word.ja === "一枚");
  assert.equal(price.ja, "千五百円");
  assert.equal(matchVocabulary("ごひゃくえん", price).pass, false);
  assert.equal(matchVocabulary("いち", sheet).pass, false);
  assert.equal(matchVocabulary("千五百円です", price).pass, true);
  assert.equal(matchVocabulary("いちまい", sheet).pass, true);
});

test("七人 accepts both readings and the Arabic form", () => {
  const seven = words.find((word) => word.ja === "七人");
  assert.equal(matchVocabulary("しちにん", seven).pass, true);
  assert.equal(matchVocabulary("ななにん", seven).pass, true);
  assert.equal(matchVocabulary("7人", seven).pass, true);
});

test("Leitner grades move boxes and unsure stays due tomorrow", () => {
  const now = Date.parse("2026-12-23T03:00:00Z");
  const passed = gradeVocabularyCard(null, "pass", now);
  assert.equal(passed.box, 2);
  const unsure = gradeVocabularyCard(passed, "unsure", now);
  assert.equal(unsure.box, 2);
  assert.ok(unsure.due_at > now);
  const failed = gradeVocabularyCard(unsure, "fail", now);
  assert.equal(failed.box, 1);
});

test("today mix prefers due cards then the daily new quota", () => {
  const state = defaultVocabularyState();
  state.settings.daily_new = 5;
  const today = todayVocabulary(state, words, Date.now());
  assert.equal(today.length, 5);
});

test("filters keep deck and weak status", () => {
  const deckA = filterVocabulary(words, { deck: "A" });
  assert.ok(deckA.every((word) => word.deck === "A"));
  const cards = { [words[0].id]: { fail: 2, last: "fail" } };
  const weak = filterVocabulary(words, { status: "weak" }, cards);
  assert.equal(weak.length, 1);
});

test("model answers can surface registered words", () => {
  const hits = wordsInText("傘をさしている人は七人います。", words);
  assert.ok(hits.some((word) => word.ja === "七人"));
});

test("old backups without vocabulary still load", () => {
  const storage = memory();
  saveState({
    schema: 2,
    profile: { selected_level: "중급" },
    history: [{ question_id: "Q1-01", score: 80 }],
    expressions: { settings: { koja_prep_sec: 5, koja_answer_sec: 8 }, cards: {}, session: null, sessions: [] },
  }, storage);
  const loaded = loadState(storage);
  assert.equal(loaded.history[0].question_id, "Q1-01");
  assert.equal(loaded.vocabulary.settings.daily_new, 10);
  assert.deepEqual(loaded.vocabulary.starred, []);
});

test("new vocabulary backups round-trip, and unknown ids drop only when knownIds are passed", () => {
  const storage = memory();
  const known = words[0].id;
  saveState({
    vocabulary: {
      settings: { daily_new: 20, answer_sec: 5, last_segment: "vocab" },
      cards: {
        [known]: { box: 3, due_at: 10, seen: 2, pass: 2, fail: 0, last: "pass", last_at: 9 },
        "VOC-Z-999": { box: 1, due_at: 0, seen: 1, pass: 0, fail: 1, last: "fail", last_at: 1 },
      },
      starred: [known, "VOC-Z-999"],
      sessions: [],
    },
  }, storage);
  const copy = memory();
  importBackup(exportBackup(loadState(storage)), copy);
  const loaded = loadState(copy);
  assert.equal(loaded.vocabulary.settings.daily_new, 20);
  assert.equal(loaded.vocabulary.settings.last_segment, "vocab");
  assert.equal(loaded.vocabulary.cards[known].box, 3);
  assert.equal(loaded.vocabulary.cards["VOC-Z-999"].box, 1);
  assert.equal(loaded.vocabulary.starred.includes("VOC-Z-999"), true);
  const cleaned = normalizeVocabulary(loaded, new Set(words.map((word) => word.id)));
  assert.equal(cleaned.cards["VOC-Z-999"], undefined);
  assert.equal(cleaned.starred.includes("VOC-Z-999"), false);
  assert.equal(cleaned.starred.includes(known), true);
});
