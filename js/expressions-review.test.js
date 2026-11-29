import assert from "node:assert/strict";
import test from "node:test";
import { defaultExpressionsState, dueExpressions, gradeExpressionCard, normalizeExpressions } from "./expressions-review.js";

const DAY = 86400000;

test("normalizeExpressions defaults", () => {
  const ex = normalizeExpressions({});
  assert.deepEqual(ex.settings, { koja_prep_sec: 5, koja_answer_sec: 8 });
  assert.equal(ex.session, null);
  assert.deepEqual(ex.sessions, []);
});

test("grade pass from box 1 moves to box 2 due in 1 day", () => {
  const now = 1_700_000_000_000;
  const next = gradeExpressionCard({ box: 1 }, true, now);
  assert.equal(next.box, 2);
  assert.equal(next.due_at, now + DAY);
  assert.equal(next.last, "pass");
});

test("grade pass on box 5 stays with 21 day schedule", () => {
  const now = 1_700_000_000_000;
  const next = gradeExpressionCard({ box: 5, pass: 2 }, true, now);
  assert.equal(next.box, 5);
  assert.equal(next.due_at, now + 21 * DAY);
});

test("fail resets to box 1", () => {
  const now = Date.now();
  const next = gradeExpressionCard({ box: 4, last: "pass" }, false, now);
  assert.equal(next.box, 1);
  assert.equal(next.due_at, now);
  assert.equal(next.last, "fail");
});

test("dueExpressions includes unseen and due cards", () => {
  const pool = [{ id: "EXP-P1-01" }, { id: "EXP-P1-02" }];
  const state = defaultExpressionsState();
  state.cards["EXP-P1-02"] = { box: 3, due_at: Date.now() + 999999 };
  const due = dueExpressions(state, pool, Date.now());
  assert.deepEqual(due.map((e) => e.id), ["EXP-P1-01"]);
});