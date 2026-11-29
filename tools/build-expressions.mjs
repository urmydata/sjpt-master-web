/**
 * Parse content/source/expressions.md into data/expressions.json.
 * Run: node tools/build-expressions.mjs
 * Check: node tools/build-expressions.mjs --check
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { warmNodeTokenizer } from "../js/kuromoji-node.mjs";
import { buildJaFurigana } from "./expression-furigana.mjs";
import { linkExpressions, loadQuestions } from "./link-expressions.mjs";

const VALID_FUNCTIONS = new Set([
  "self-intro",
  "picture",
  "quick-agree",
  "quick-decline",
  "quick-apologize",
  "quick-request",
  "habit",
  "experience",
  "claim",
  "reason",
  "example",
  "counter",
  "conclusion",
  "comparison",
  "role-request",
  "complaint",
  "inquiry",
  "refusal",
  "honorific",
  "connector",
  "filler",
]);

const VALID_LEVELS = new Set(["초급", "중급", "상급"]);

export function repoRoot() {
  return dirname(dirname(fileURLToPath(import.meta.url)));
}

/**
 * @param {string} source
 */
export function parseExpressions(source) {
  const blocks = source.split(/^#### /m).filter((chunk) => chunk.startsWith("EXP-"));
  /** @type {object[]} */
  const expressions = [];

  for (const block of blocks) {
    const lines = block.trim().split("\n");
    const id = lines[0].trim();
    const partMatch = id.match(/^EXP-P(\d+)-/);
    if (!partMatch) throw new Error(`Bad id ${id}`);
    const partFromId = Number(partMatch[1]);

    /** @type {Record<string, unknown>} */
    const entry = {
      id,
      part: null,
      function: null,
      level: null,
      ja: null,
      reading: null,
      reading_match: false,
      ko: null,
      blank: null,
      fluency_penalty: false,
      triggers: [],
      examples: [],
      matchers: [],
      questions: [],
    };

    let inExamples = false;
    let inMatchers = false;
    /** @type {{ ja?: string, ko?: string, blank?: string }} */
    let currentExample = null;

    for (const raw of lines.slice(1)) {
      const line = raw.trimEnd();
      if (line.startsWith("- examples:")) {
        inExamples = true;
        inMatchers = false;
        continue;
      }
      if (line.startsWith("- matchers:")) {
        inMatchers = true;
        inExamples = false;
        continue;
      }
      if (inMatchers) {
        const jsonLine = line.match(/^\s*-\s*(\{.*\})\s*$/);
        if (jsonLine) {
          try {
            entry.matchers.push(JSON.parse(jsonLine[1]));
          } catch {
            throw new Error(`${id}: bad matcher JSON: ${jsonLine[1]}`);
          }
          continue;
        }
        if (line.startsWith("- ") && !line.startsWith("  ")) {
          inMatchers = false;
        } else {
          continue;
        }
      }
      if (inExamples) {
        const exJa = line.match(/^\s*-\s*ja:\s*(.+)$/);
        if (exJa) {
          if (currentExample?.ja) entry.examples.push(finishExample(entry, currentExample));
          currentExample = { ja: exJa[1].trim() };
          continue;
        }
        const exKo = line.match(/^\s*ko:\s*(.+)$/);
        if (exKo && currentExample) {
          currentExample.ko = exKo[1].trim();
          continue;
        }
        const exBlank = line.match(/^\s*blank:\s*(.+)$/);
        if (exBlank && currentExample) {
          currentExample.blank = exBlank[1].trim();
          continue;
        }
        if (line.startsWith("- ") && !line.startsWith("  ")) {
          if (currentExample?.ja) entry.examples.push(finishExample(entry, currentExample));
          currentExample = null;
          inExamples = false;
        } else if (!line.startsWith("  ") && line.length > 0) {
          if (currentExample?.ja) entry.examples.push(finishExample(entry, currentExample));
          currentExample = null;
          inExamples = false;
        } else {
          continue;
        }
      }

      const kv = line.match(/^- ([^:]+):\s*(.*)$/);
      if (!kv) continue;
      const key = kv[1].trim();
      const value = kv[2].trim();

      if (key === "part") entry.part = Number(value);
      else if (key === "function") entry.function = value;
      else if (key === "level") entry.level = value;
      else if (key === "ja") entry.ja = value;
      else if (key === "reading") entry.reading = value;
      else if (key === "reading_match") entry.reading_match = value === "true";
      else if (key === "ko") entry.ko = value;
      else if (key === "blank") entry.blank = value;
      else if (key === "fluency_penalty") entry.fluency_penalty = value === "true";
      else if (key === "triggers") entry.triggers = value ? value.split(",").map((s) => s.trim()) : [];
      else if (key === "matchers") {
        /* list handled above */
      } else if (key === "questions") {
        if (value === "none" || !value) entry.questions = [];
        else entry.questions = value.split(",").map((s) => s.trim()).filter(Boolean);
      } else if (key === "conjugation") {
        /* doc only */
      }
    }
    if (currentExample?.ja) entry.examples.push(finishExample(entry, currentExample));

    if (entry.part !== partFromId) throw new Error(`${id}: part ${entry.part} !== id part ${partFromId}`);
    if (!VALID_FUNCTIONS.has(entry.function)) throw new Error(`${id}: bad function ${entry.function}`);
    if (!VALID_LEVELS.has(entry.level)) throw new Error(`${id}: bad level ${entry.level}`);
    if (entry.examples.length !== 2) throw new Error(`${id}: expected 2 examples, got ${entry.examples.length}`);
    if (!entry.matchers.length) throw new Error(`${id}: no matchers`);

    expressions.push(entry);
  }

  return expressions;
}

/**
 * @param {object} entry
 * @param {{ ja?: string, ko?: string, blank?: string }} ex
 */
function finishExample(entry, ex) {
  return {
    ja: ex.ja,
    ko: ex.ko,
    blank: ex.blank ?? null,
  };
}

/**
 * @param {{ link?: boolean, root?: string }} [options]
 */
/**
 * @param {object[]} expressions
 * @param {import("@patdx/kuromoji").Tokenizer | null} tokenizer
 */
export function attachFurigana(expressions, tokenizer) {
  if (!tokenizer) return;
  for (const expr of expressions) {
    expr.ja_furigana = buildJaFurigana(String(expr.ja ?? ""), tokenizer);
    for (const example of expr.examples ?? []) {
      example.ja_furigana = buildJaFurigana(String(example.ja ?? ""), tokenizer);
    }
  }
}

export async function buildExpressions(options = {}) {
  const root = options.root ?? repoRoot();
  const sourcePath = join(root, "content/source/expressions.md");
  const outputPath = join(root, "data/expressions.json");
  const source = readFileSync(sourcePath, "utf8");
  const expressions = parseExpressions(source);

  if (options.link !== false) {
    const questions = loadQuestions(root);
    const linked = linkExpressions(expressions, questions);
    for (const expr of expressions) {
      const fromMd = [...expr.questions];
      const fromLinker = linked.get(expr.id) ?? [];
      expr.questions = fromLinker.length ? fromLinker : fromMd;
    }
  }

  const tokenizer = options.furigana === false ? null : await warmNodeTokenizer();
  attachFurigana(expressions, tokenizer);

  const doc = { version: 1, expressions };
  const json = `${JSON.stringify(doc, null, 2)}\n`;
  return { doc, json, outputPath };
}

async function main() {
  const check = process.argv.includes("--check");
  const noLink = process.argv.includes("--no-link");
  const { json, outputPath } = await buildExpressions({ link: !noLink });
  if (check) {
    if (!existsSync(outputPath)) {
      console.error("data/expressions.json missing");
      process.exit(1);
    }
    const committed = readFileSync(outputPath, "utf8");
    if (committed !== json) {
      console.error("data/expressions.json is out of date. Run: node tools/build-expressions.mjs");
      process.exit(1);
    }
    console.log("expressions.json OK");
    return;
  }
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, json);
  console.log(`Wrote ${outputPath} (${JSON.parse(json).expressions.length} expressions)`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();