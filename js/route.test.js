import assert from "node:assert/strict";
import test from "node:test";
import { matchRoute, parseRoute } from "./route.js";

test("Korean level segments are decoded before they filter the list", () => {
  assert.deepEqual(parseRoute("#/browse/1/%EC%B4%88%EA%B8%89").parts, ["browse", "1", "초급"]);
  assert.deepEqual(parseRoute("#/browse/1/초급").parts, ["browse", "1", "초급"]);
  assert.deepEqual(parseRoute("#/q/Q2-01").parts, ["q", "Q2-01"]);
  assert.deepEqual(parseRoute("").parts, []);
});

test("screen names stay stable and queries are ignored", () => {
  assert.equal(matchRoute("#/").name, "home");
  assert.equal(matchRoute("").name, "home");
  const browse = matchRoute("#/browse/2/all?x=1");
  assert.equal(browse.name, "browse");
  assert.equal(browse.part, "2");
  assert.equal(browse.level, "all");
  assert.equal(matchRoute("#/select").name, "select");
  assert.equal(matchRoute("#/practice/Q6-01").id, "Q6-01");
  assert.equal(matchRoute("#/result").name, "result");
  assert.equal(matchRoute("#/review").name, "review");
  assert.equal(matchRoute("#/settings").name, "settings");
  assert.equal(matchRoute("#/expr").name, "expr-list");
  assert.equal(matchRoute("#/expr/review").name, "expr-review");
  assert.equal(matchRoute("#/expr/drill").name, "expr-drill");
  assert.equal(matchRoute("#/expr/result").name, "expr-result");
  assert.equal(matchRoute("#/expr/EXP-P5-01").name, "expr-detail");
  assert.equal(matchRoute("#/expr/EXP-P5-01").id, "EXP-P5-01");
  assert.equal(matchRoute("#/vocab").name, "vocab-list");
  assert.equal(matchRoute("#/vocab/today").name, "vocab-today");
  assert.equal(matchRoute("#/vocab/drill").name, "vocab-drill");
  assert.equal(matchRoute("#/vocab/VOC-A-001").name, "vocab-detail");
  assert.equal(matchRoute("#/vocab/VOC-A-001").id, "VOC-A-001");
  assert.equal(matchRoute("#/expr/drill").name, "expr-drill");
  assert.equal(matchRoute("#/exam").name, "exam");
  assert.equal(matchRoute("#/exam/run").name, "exam-run");
  const report = matchRoute("#/exam/report/exam-1");
  assert.equal(report.name, "exam-report");
  assert.equal(report.id, "exam-1");
  assert.equal(matchRoute("#/nope").name, "missing");
  assert.deepEqual(parseRoute("#/q/%").parts, ["q", "%"]);
});
