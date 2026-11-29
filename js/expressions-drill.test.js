import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gradeDrillItem, phaseClocks, pickDrill } from "./expressions-drill.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const expressions = JSON.parse(readFileSync(join(root, "data/expressions.json"), "utf8")).expressions;
const byId = Object.fromEntries(expressions.map((e) => [e.id, e]));

test("pickDrill returns 8 with filter of 8", () => {
  const eight = expressions.slice(0, 8);
  const items = pickDrill(eight, {}, { seed: 42, limit: 10 });
  assert.equal(items.length, 8);
});

test("pickDrill focus puts focus first and same function", () => {
  const items = pickDrill(expressions, {}, { seed: 99, limit: 10, focusId: "EXP-P5-01" });
  assert.equal(items[0].expr_id, "EXP-P5-01");
  assert.ok(items.length <= 10);
});

test("shadow grading length floor", () => {
  const expr = byId["EXP-P5-01"];
  const ex = expr.examples[0];
  const pass = gradeDrillItem(ex.ja, expr, ex, "shadow");
  const fail = gradeDrillItem("と思います", expr, ex, "shadow");
  assert.equal(pass.result, "pass");
  assert.equal(fail.reason, "short");
});

test("koja passes on matcher alone", () => {
  const expr = byId["EXP-P5-01"];
  const r = gradeDrillItem("と思います", expr, expr.examples[0], "koja");
  assert.equal(r.result, "pass");
  const bad = gradeDrillItem("てください", byId["EXP-P3-09"], byId["EXP-P3-09"].examples[0], "koja");
  assert.equal(bad.result, "fail");
});

test("phaseClocks koja respects settings", () => {
  const clocks = phaseClocks("koja", { koja_prep_sec: 10, koja_answer_sec: 15 });
  assert.equal(clocks.prep, 10000);
  assert.equal(clocks.answer, 15000);
});