import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expressionLinks } from "./expressions-link.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const expressions = JSON.parse(readFileSync(join(root, "data/expressions.json"), "utf8")).expressions;

test("expressionLinks practice from missed elements", () => {
  const gradeClaim = { elements: { missed: ["주장"] }, keywords: { missed: [] } };
  const claim = expressionLinks({ id: "Q6-01" }, gradeClaim, expressions);
  assert.ok(claim.practice.some((e) => e.function === "claim"));
  const gradeEnd = { elements: { missed: ["결론"] }, keywords: { missed: [] } };
  const end = expressionLinks({ id: "Q6-01" }, gradeEnd, expressions);
  assert.ok(end.practice.some((e) => e.function === "conclusion"));
  assert.ok(!end.practice.some((e) => e.part === 0));
});

test("expressionLinks related from questions list", () => {
  const grade = { elements: { missed: [] }, keywords: { missed: [] } };
  const { related } = expressionLinks({ id: "Q1-01" }, grade, expressions);
  assert.ok(related.length > 0);
});