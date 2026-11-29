import assert from "node:assert/strict";
import test from "node:test";
import { advanceTimer, createCountdown, initialTimer, PART4_MARKS_SEC, playBeep } from "./timer.js";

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

function manualClock() {
  let time = 0;
  const queue = [];
  const cancelled = new Set();
  let seq = 1;
  return {
    now: () => time,
    schedule(fn) {
      const id = seq;
      seq += 1;
      queue.push({ id, fn });
      return id;
    },
    cancel(id) {
      cancelled.add(id);
    },
    advance(ms) {
      time += ms;
      const batch = queue.splice(0, queue.length);
      for (const item of batch) {
        if (!cancelled.has(item.id)) item.fn(time);
      }
    },
  };
}

test("the countdown beeps when the answer starts and when it ends", () => {
  const clock = manualClock();
  const tones = [];
  const timer = createCountdown({
    timing: { prep_sec: 0, answer_sec: 10 },
    beep: (freq = 880) => tones.push(freq),
    now: clock.now,
    schedule: clock.schedule,
    cancel: clock.cancel,
    onChange() {},
  });
  timer.start();
  assert.deepEqual(tones, [880]);
  assert.equal(timer.getState().phase, "recording");
  clock.advance(9999);
  assert.equal(timer.getState().phase, "recording");
  clock.advance(1);
  assert.equal(timer.getState().phase, "done");
  assert.deepEqual(tones, [880, 880]);
  clock.advance(5000);
  assert.deepEqual(tones, [880, 880]);
});

test("prep beeps into the answer, and stopping cancels the rest", () => {
  const clock = manualClock();
  const tones = [];
  const phases = [];
  const timer = createCountdown({
    timing: { prep_sec: 20, answer_sec: 40 },
    beep: () => tones.push("beep"),
    now: clock.now,
    schedule: clock.schedule,
    cancel: clock.cancel,
    onChange(state) {
      phases.push(state.phase);
    },
  });
  timer.start();
  assert.deepEqual(tones, []);
  assert.equal(phases[0], "preparing");
  clock.advance(20000);
  assert.deepEqual(tones, ["beep"]);
  assert.equal(timer.getState().phase, "recording");
  assert.equal(timer.getState().remainingMs, 40000);
  timer.stop();
  clock.advance(40000);
  assert.equal(timer.getState().phase, "recording");
  assert.deepEqual(tones, ["beep"]);
});

test("part 4 countdown reports the 6s and 13s marks to the listener", () => {
  const clock = manualClock();
  const marks = [];
  const timer = createCountdown({
    timing: { prep_sec: 0, answer_sec: 20 },
    part4: true,
    beep: () => {},
    now: clock.now,
    schedule: clock.schedule,
    cancel: clock.cancel,
    onChange(_state, events) {
      for (const event of events) {
        if (event.type === "part4") marks.push(event.sec);
      }
    },
  });
  timer.start();
  clock.advance(6000);
  assert.deepEqual(marks, [6]);
  clock.advance(7000);
  assert.deepEqual(marks, [6, 13]);
  assert.equal(timer.getState().phase, "recording");
});

test("playBeep resumes a suspended context before the tone", async () => {
  let started = false;
  let resumed = false;
  class FakeContext {
    constructor() {
      this.state = "suspended";
      this.currentTime = 0;
      this.destination = {};
    }
    resume() {
      resumed = true;
      this.state = "running";
      return Promise.resolve();
    }
    createOscillator() {
      return {
        frequency: { value: 0 },
        connect() {},
        start() {
          started = true;
        },
        stop() {},
      };
    }
    createGain() {
      return { gain: { value: 0 }, connect() {} };
    }
    close() {}
  }
  const previous = globalThis.AudioContext;
  globalThis.AudioContext = FakeContext;
  try {
    playBeep(880, 120);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(resumed, true);
    assert.equal(started, true);
  } finally {
    if (previous === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = previous;
  }
});
