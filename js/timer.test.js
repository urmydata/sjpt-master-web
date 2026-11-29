import assert from "node:assert/strict";
import test from "node:test";
import { advanceTimer, initialTimer, PART4_MARKS_SEC } from "./timer.js";

test("a part with no prep counts down the answer and beeps at the end", () => {
  const timing = { prep_sec: 0, answer_sec: 10 };
  const started = initialTimer(timing);
  assert.equal(started.phase, "recording");
  const almost = advanceTimer(started, 9999, timing);
  assert.equal(almost.state.phase, "recording");
  assert.equal(almost.events.length, 0);
  const done = advanceTimer(almost.state, 1, timing);
  assert.equal(done.state.phase, "done");
  assert.deepEqual(done.events, [{ type: "beep" }]);
});

test("prep time beeps into the answer, then the answer beeps at the end", () => {
  const timing = { prep_sec: 20, answer_sec: 40 };
  const started = initialTimer(timing);
  assert.equal(started.phase, "preparing");
  const answering = advanceTimer(started, 20000, timing);
  assert.equal(answering.state.phase, "recording");
  assert.equal(answering.state.remainingMs, 40000);
  assert.deepEqual(answering.events, [{ type: "beep" }]);
  const done = advanceTimer(answering.state, 40000, timing);
  assert.equal(done.state.phase, "done");
  assert.deepEqual(done.events, [{ type: "beep" }]);
});

test("part 4 marks fire when answer time crosses 6s and 13s", () => {
  const timing = { prep_sec: 0, answer_sec: 20 };
  const started = initialTimer(timing, { part4: true });
  assert.deepEqual(PART4_MARKS_SEC, [6, 13]);
  const jumped = advanceTimer(started, 20000, timing);
  assert.equal(jumped.state.phase, "done");
  assert.deepEqual(
    jumped.events.filter((event) => event.type === "part4").map((event) => event.sec),
    [6, 13],
  );
  assert.equal(jumped.events.filter((event) => event.type === "beep").length, 1);

  const atSix = advanceTimer(started, 6000, timing);
  assert.deepEqual(atSix.state.part4MarksSec, [6]);
  const atThirteen = advanceTimer(atSix.state, 7000, timing);
  assert.deepEqual(atThirteen.state.part4MarksSec, [6, 13]);
  assert.equal(atThirteen.state.phase, "recording");
});
