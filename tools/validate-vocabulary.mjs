/**
 * Validate vocabulary source and built JSON.
 * Run: node tools/validate-vocabulary.mjs
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  VOCAB_DECKS,
  VOCAB_LEVELS,
  VOCAB_POS,
  VOCAB_REGISTERS,
  parseVocabulary,
  repoRoot,
} from "./build-vocabulary.mjs";

const READING_OK = /^[\u3040-\u309fー]+$/;
const HANGUL = /\p{Script=Hangul}/u;
const JAPANESE = /[\u3040-\u30ff\u4e00-\u9fff]/u;
const ID_OK = /^VOC-[A-I]-\d{3}$/;

/**
 * @param {object[]} words
 * @param {object[]} questions
 * @param {object[]} expressions
 */
export function validateVocabulary(words, questions, expressions) {
  const errors = [];
  const warnings = [];
  const ids = new Set();
  const qIds = new Set((questions || []).map((q) => q.id));
  const eIds = new Set((expressions || []).map((e) => e.id));
  const exprJa = new Set((expressions || []).map((e) => e.ja));
  const byPair = new Map();
  const modelAnswers = [];
  for (const q of questions || []) {
    for (const ja of [q.answers?.standard?.ja, q.answers?.advanced?.ja]) {
      if (ja) modelAnswers.push(String(ja).replace(/\s+/g, ""));
    }
  }

  if (words.length < 380 || words.length > 420) {
    errors.push({ message: `expected 380–420 words, got ${words.length}` });
  }

  const decksSeen = new Set();
  for (const word of words) {
    const id = word?.id ?? "(no id)";
    if (!ID_OK.test(id)) errors.push({ id, message: "bad id format" });
    if (ids.has(id)) errors.push({ id, message: "duplicate id" });
    ids.add(id);
    if (!VOCAB_DECKS.includes(word.deck)) errors.push({ id, message: `bad deck ${word.deck}` });
    else decksSeen.add(word.deck);
    if (id[4] !== word.deck) errors.push({ id, message: "id deck letter mismatch" });
    if (!word.topic) errors.push({ id, message: "missing topic" });
    if (!Array.isArray(word.parts) || !word.parts.length) errors.push({ id, message: "missing parts" });
    for (const part of word.parts || []) {
      if (![1, 2, 3, 4, 5, 6, 7].includes(part)) errors.push({ id, message: `bad part ${part}` });
    }
    if (!VOCAB_LEVELS.includes(word.level)) errors.push({ id, message: `bad level ${word.level}` });
    if (!word.ja) errors.push({ id, message: "missing ja" });
    if (!READING_OK.test(word.reading ?? "")) errors.push({ id, message: "reading must be hiragana" });
    if (!word.ko) errors.push({ id, message: "missing ko" });
    if (JAPANESE.test(word.ko ?? "")) errors.push({ id, message: "Japanese mixed into ko" });
    if (!HANGUL.test(word.ko ?? "")) errors.push({ id, message: "ko needs Hangul" });
    if (!VOCAB_POS.includes(word.pos)) errors.push({ id, message: `bad pos ${word.pos}` });
    if (word.register && !VOCAB_REGISTERS.includes(word.register)) {
      errors.push({ id, message: `bad register ${word.register}` });
    }
    if (!Array.isArray(word.accept) || !word.accept.length) errors.push({ id, message: "missing accept" });
    if (!word.example?.ja || !word.example?.ko) errors.push({ id, message: "missing example" });
    if (word.example?.ko && JAPANESE.test(word.example.ko)) {
      errors.push({ id, message: "Japanese mixed into example ko" });
    }
    for (const qid of word.questions || []) {
      if (!qIds.has(qid)) errors.push({ id, message: `unknown question ${qid}` });
    }
    for (const eid of word.related_expressions || []) {
      if (!eIds.has(eid)) errors.push({ id, message: `unknown expression ${eid}` });
    }
    if (word.pair_id) {
      if (!byPair.has(word.pair_id)) byPair.set(word.pair_id, []);
      byPair.get(word.pair_id).push(word);
    }
    if (exprJa.has(word.ja)) {
      warnings.push({ id, message: `exact ja overlap with expressions: ${word.ja}` });
    }
    const compactExample = String(word.example?.ja ?? "").replace(/\s+/g, "");
    if ([...compactExample].length >= 18) {
      for (const ans of modelAnswers) {
        if (ans.includes(compactExample)) {
          errors.push({ id, message: "example copies a model answer" });
        }
      }
    }
  }

  for (const deck of VOCAB_DECKS) {
    if (!decksSeen.has(deck)) errors.push({ message: `no words for deck ${deck}` });
  }

  for (const [pairId, members] of byPair) {
    if (members.length < 2) errors.push({ message: `pair ${pairId} needs at least 2 members` });
    const registers = new Set(members.map((item) => item.register).filter(Boolean));
    if (members.every((item) => item.deck === "H") && registers.size < 2) {
      errors.push({ message: `pair ${pairId} needs distinct registers` });
    }
  }

  const seven = words.find((word) => word.ja === "七人" || word.reading === "しちにん" || word.reading === "ななにん");
  if (seven) {
    const accept = new Set(seven.accept);
    if (!accept.has("しちにん") || !accept.has("ななにん")) {
      errors.push({ id: seven.id, message: "七人 must accept しちにん and ななにん" });
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

function loadJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  return JSON.parse(readFileSync(path, "utf8"));
}

function main() {
  const root = repoRoot();
  const source = readFileSync(join(root, "content/source/vocabulary.md"), "utf8");
  const fromSource = parseVocabulary(source);
  const questions = loadJson(join(root, "data/questions.json"), { questions: [] }).questions;
  const expressions = loadJson(join(root, "data/expressions.json"), { expressions: [] }).expressions;
  let words = fromSource;
  if (existsSync(join(root, "data/vocabulary.json"))) {
    words = JSON.parse(readFileSync(join(root, "data/vocabulary.json"), "utf8")).words;
  }
  const result = validateVocabulary(words, questions, expressions);
  for (const warning of result.warnings) console.log(`warning ${warning.id || ""}: ${warning.message}`);
  if (!result.ok) {
    for (const error of result.errors) console.error(error);
    process.exit(1);
  }
  console.log(`validate-vocabulary OK (${words.length} words, ${result.warnings.length} warnings)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
