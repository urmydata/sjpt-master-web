import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildExpressions, parseExpressions, repoRoot } from "./build-expressions.mjs";
import { loadQuestions } from "./link-expressions.mjs";
import { validateExpressions } from "./validate-expressions.mjs";

test("parseExpressions yields 98 items", () => {
  const source = readFileSync(join(repoRoot(), "content/source/expressions.md"), "utf8");
  const list = parseExpressions(source);
  assert.equal(list.length, 98);
});

test("build and validate pass", () => {
  const { doc } = buildExpressions({ link: true });
  assert.equal(doc.expressions.length, 98);
  const questions = loadQuestions(repoRoot());
  const result = validateExpressions(doc.expressions, questions);
  assert.equal(result.ok, true, result.errors?.map((e) => e.message).join("; "));
});