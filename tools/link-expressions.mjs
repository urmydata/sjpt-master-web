/**
 * Link expression question ids from model answers via matchers.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { matchExpression } from "../js/expressions-match.js";

/**
 * @param {object[]} expressions
 * @param {object[]} questions
 * @returns {Map<string, string[]>}
 */
export function linkExpressions(expressions, questions) {
  const byId = new Map();
  for (const expr of expressions) {
    const hits = [];
    for (const question of questions) {
      const answers = [question.answers?.standard?.ja, question.answers?.advanced?.ja].filter(Boolean);
      for (const answer of answers) {
        const result = matchExpression(answer, expr);
        if (result.pass) {
          hits.push(question.id);
          break;
        }
      }
    }
    byId.set(expr.id, hits);
  }
  return byId;
}

/**
 * @param {string} root
 */
export function loadQuestions(root) {
  const raw = readFileSync(join(root, "data/questions.json"), "utf8");
  const doc = JSON.parse(raw);
  return doc.questions ?? [];
}