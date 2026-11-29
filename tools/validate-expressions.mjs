/**
 * Validate expressions source and built JSON.
 * Run: node tools/validate-expressions.mjs
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { buildExpressions, parseExpressions, repoRoot } from "./build-expressions.mjs";
import { linkExpressions, loadQuestions } from "./link-expressions.mjs";
import { matchExpression, compact, fold } from "../js/expressions-match.js";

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
const ALLOWED_LATIN = new Set(["IT", "SNS", "AI", "QR", "SJPT"]);
const HANGUL = /\p{Script=Hangul}/u;
const READING_OK = /^[\u3040-\u309fー]+$/;

/**
 * @param {string} text
 */
function hasUnexpectedLatin(text) {
  for (const ch of text) {
    if (/[A-Za-z]/.test(ch)) {
      const word = text.match(/[A-Za-z]+/g)?.find(Boolean);
      if (word && !ALLOWED_LATIN.has(word)) return true;
    }
  }
  return false;
}

/**
 * @param {object[]} expressions
 * @param {object[]} questions
 */
export function validateExpressions(expressions, questions) {
  const errors = [];
  const ids = new Set();
  const qIds = new Set(questions.map((q) => q.id));
  const modelAnswers = [];
  for (const q of questions) {
    for (const ja of [q.answers?.standard?.ja, q.answers?.advanced?.ja]) {
      if (ja) modelAnswers.push(compact(ja));
    }
  }

  if (expressions.length !== 98) {
    errors.push({ kind: "count", message: `expected 98 expressions, got ${expressions.length}` });
  }

  const partsSeen = new Set();
  for (const expr of expressions) {
    if (!/^EXP-P[0-7]-\d{2}$/.test(expr.id)) {
      errors.push({ id: expr.id, message: "bad id format" });
    }
    if (ids.has(expr.id)) errors.push({ id: expr.id, message: "duplicate id" });
    ids.add(expr.id);

    const partFromId = Number(expr.id.match(/^EXP-P(\d+)-/)?.[1]);
    if (expr.part !== partFromId) errors.push({ id: expr.id, message: "part mismatch" });
    if (expr.part >= 1 && expr.part <= 7) partsSeen.add(expr.part);

    if (!VALID_LEVELS.has(expr.level)) errors.push({ id: expr.id, message: `bad level ${expr.level}` });
    if (!VALID_FUNCTIONS.has(expr.function)) errors.push({ id: expr.id, message: `bad function` });
    if (!READING_OK.test(expr.reading ?? "")) errors.push({ id: expr.id, message: "reading must be hiragana" });
    if (!Array.isArray(expr.ja_furigana) || expr.ja_furigana.length === 0) {
      errors.push({ id: expr.id, message: "missing ja_furigana on pattern" });
    } else {
      const joined = expr.ja_furigana.map((segment) => segment.text ?? "").join("");
      if (joined !== expr.ja) {
        errors.push({ id: expr.id, message: "ja_furigana does not rebuild pattern ja" });
      }
    }

    for (const field of [expr.ja, expr.examples?.[0]?.ja, expr.examples?.[1]?.ja]) {
      if (HANGUL.test(field ?? "")) errors.push({ id: expr.id, message: "Hangul in Japanese field" });
      if (hasUnexpectedLatin(field ?? "")) errors.push({ id: expr.id, message: "unexpected Latin in ja" });
    }
    for (const ex of expr.examples ?? []) {
      if (!HANGUL.test(ex.ko ?? "")) errors.push({ id: expr.id, message: "example ko needs Hangul" });
      if (!Array.isArray(ex.ja_furigana) || ex.ja_furigana.length === 0) {
        errors.push({ id: expr.id, message: "example missing ja_furigana" });
      } else {
        const joined = ex.ja_furigana.map((segment) => segment.text ?? "").join("");
        if (joined !== ex.ja) {
          errors.push({ id: expr.id, message: "example ja_furigana does not rebuild ja" });
        }
      }
      for (const [index, segment] of (ex.ja_furigana ?? []).entries()) {
        if (segment.reading && !READING_OK.test(segment.reading)) {
          errors.push({ id: expr.id, message: `example furigana reading not kana at ${index}` });
        }
      }
      const blank = ex.blank ?? expr.blank;
      if (blank && !ex.ja.includes(blank)) errors.push({ id: expr.id, message: `example missing blank ${blank}` });
      const m = matchExpression(ex.ja, expr);
      if (!m.pass) errors.push({ id: expr.id, message: `example does not match: ${ex.ja}` });
      const c = compact(ex.ja);
      if ([...c].length >= 18) {
        for (const ans of modelAnswers) {
          if (ans.includes(c)) errors.push({ id: expr.id, message: "example copies model answer" });
        }
      }
    }

    for (const matcher of expr.matchers ?? []) {
      if (matcher.kind === "pattern") {
        try {
          void new RegExp(matcher.regex);
        } catch {
          errors.push({ id: expr.id, message: `bad regex ${matcher.regex}` });
        }
      }
    }

    for (const qid of expr.questions ?? []) {
      if (!qIds.has(qid)) errors.push({ id: expr.id, message: `unknown question ${qid}` });
    }
  }

  for (const part of [1, 2, 3, 4, 5, 6, 7]) {
    if (!partsSeen.has(part)) errors.push({ kind: "coverage", message: `no expression for part ${part}` });
  }

  const linked = linkExpressions(expressions, questions);
  for (const expr of expressions) {
    const expected = linked.get(expr.id) ?? [];
    const actual = expr.questions ?? [];
    if (expected.length) {
      const same =
        expected.length === actual.length && expected.every((id, i) => id === actual[i]);
      if (!same) {
        errors.push({
          id: expr.id,
          message: `linker mismatch: expected [${expected.join(", ")}], got [${actual.join(", ")}]`,
        });
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

function main() {
  const root = repoRoot();
  const source = readFileSync(join(root, "content/source/expressions.md"), "utf8");
  const fromSource = parseExpressions(source);
  const questions = loadQuestions(root);
  let expressions = fromSource;
  if (existsSync(join(root, "data/expressions.json"))) {
    expressions = JSON.parse(readFileSync(join(root, "data/expressions.json"), "utf8")).expressions;
  }
  const result = validateExpressions(expressions, questions);
  if (!result.ok) {
    for (const err of result.errors) console.error(err);
    process.exit(1);
  }
  console.log("validate-expressions OK");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();