/**
 * Parse content/source/vocabulary.md into data/vocabulary.json.
 * Run: node tools/build-vocabulary.mjs
 * Check: node tools/build-vocabulary.mjs --check
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const VOCAB_DECKS = ["A", "B", "C", "D", "E", "F", "G", "H", "I"];
export const VOCAB_POS = [
  "명사",
  "동사",
  "형용사",
  "부사",
  "숫자",
  "조사",
  "접속",
  "정형구",
  "표현",
];
export const VOCAB_LEVELS = ["초급", "중급", "상급"];
export const VOCAB_REGISTERS = ["casual", "polite", "honorific"];

export function repoRoot() {
  return dirname(dirname(fileURLToPath(import.meta.url)));
}

/**
 * @param {string} source
 */
export function parseVocabulary(source) {
  const blocks = source.split(/^#### /m).filter((chunk) => chunk.startsWith("VOC-"));
  /** @type {object[]} */
  const words = [];
  for (const block of blocks) {
    const lines = block.trim().split("\n");
    const id = lines[0].trim();
    /** @type {Record<string, unknown>} */
    const entry = {
      id,
      deck: null,
      topic: null,
      parts: [],
      level: null,
      ja: null,
      reading: null,
      ko: null,
      pos: null,
      register: null,
      pair_id: null,
      accept: [],
      example: { ja: "", ko: "" },
      questions: [],
      related_expressions: [],
      note: null,
    };
    for (const raw of lines.slice(1)) {
      const line = raw.trim();
      if (!line.startsWith("- ")) continue;
      const body = line.slice(2);
      const split = body.indexOf(":");
      if (split < 0) continue;
      const key = body.slice(0, split).trim();
      const value = body.slice(split + 1).trim();
      if (key === "deck") entry.deck = value;
      else if (key === "topic") entry.topic = value;
      else if (key === "parts") entry.parts = splitList(value).map(Number).filter((n) => Number.isFinite(n));
      else if (key === "level") entry.level = value;
      else if (key === "ja") entry.ja = value;
      else if (key === "reading") entry.reading = value;
      else if (key === "ko") entry.ko = value;
      else if (key === "pos") entry.pos = value;
      else if (key === "register") entry.register = value || null;
      else if (key === "pair_id") entry.pair_id = value || null;
      else if (key === "accept") entry.accept = splitList(value);
      else if (key === "example_ja") entry.example.ja = value;
      else if (key === "example_ko") entry.example.ko = value;
      else if (key === "questions") entry.questions = splitList(value);
      else if (key === "related_expressions") entry.related_expressions = splitList(value);
      else if (key === "note") entry.note = value || null;
    }
    if (!entry.accept.length && entry.ja) {
      entry.accept = [entry.ja, entry.reading].filter(Boolean);
    }
    words.push(entry);
  }
  return words;
}

function splitList(value) {
  if (!value) return [];
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

export function toVocabularyJson(words) {
  return `${JSON.stringify({ version: 1, words }, null, 2)}\n`;
}

export function buildVocabulary(options = {}) {
  const root = options.root ?? repoRoot();
  const sourcePath = join(root, "content/source/vocabulary.md");
  const outputPath = join(root, "data/vocabulary.json");
  const source = readFileSync(sourcePath, "utf8");
  const words = parseVocabulary(source);
  return { doc: { version: 1, words }, json: toVocabularyJson(words), outputPath };
}

function main() {
  const check = process.argv.includes("--check");
  const { json, outputPath } = buildVocabulary();
  if (check) {
    if (!existsSync(outputPath)) {
      console.error("data/vocabulary.json missing");
      process.exit(1);
    }
    const committed = readFileSync(outputPath, "utf8");
    if (committed !== json) {
      console.error("data/vocabulary.json is out of date. Run: node tools/build-vocabulary.mjs");
      process.exit(1);
    }
    console.log("vocabulary.json OK");
    return;
  }
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, json);
  console.log(`Wrote ${outputPath} (${JSON.parse(json).words.length} words)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
