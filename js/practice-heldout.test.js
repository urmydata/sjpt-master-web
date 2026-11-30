import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { mergeRecognitionDiagnostics } from "./recognition-diagnostics.js";
import { sessionRecognitionAlert } from "./views/session-chrome.js";

registerHooks({
  resolve(specifier, context, nextResolve) {
    const query = specifier.indexOf("?");
    if (query === -1) return nextResolve(specifier, context);
    return nextResolve(specifier.slice(0, query), context);
  },
});

const { createPracticeSession } = await import("./practice.js");
const { startCapture } = await import("./speech.js");

const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

function manualClock() {
  let time = 0;
  const queue = [];
  const timeouts = [];
  const cancelled = new Set();
  let seq = 1;
  return {
    now: () => time,
    schedule(fn) {
      const id = seq++;
      queue.push({ id, fn });
      return id;
    },
    cancel(id) {
      cancelled.add(id);
    },
    setTimeout(fn, ms) {
      const id = seq++;
      timeouts.push({ id, at: time + ms, fn });
      return id;
    },
    clearTimeout(id) {
      cancelled.add(id);
    },
    advance(ms) {
      time += ms;
      const batch = queue.splice(0, queue.length);
      for (const item of batch) {
        if (!cancelled.has(item.id)) item.fn(time);
      }
      for (;;) {
        const pending = timeouts.filter((row) => row.at <= time && !cancelled.has(row.id));
        if (!pending.length) break;
        for (const row of pending) {
          timeouts.splice(timeouts.indexOf(row), 1);
          row.fn();
        }
      }
    },
  };
}

async function settle() {
  for (let i = 0; i < 6; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

test("mergeRecognitionDiagnostics keeps gate fields when capture snapshot overwrites", () => {
  const capture = {
    captureMode: "sr-only",
    sessionCount: 2,
    restartCount: 1,
    preWarmMs: null,
    btEarbuds: false,
    audioStartLatencyMs: null,
    timings: { startToAudioStartMs: 120 },
    lastEvent: null,
  };
  const gate = { preWarmMs: 1520, btEarbuds: true, audioStartLatencyMs: 95 };
  const merged = mergeRecognitionDiagnostics(capture, gate);
  assert.equal(merged.preWarmMs, 1520);
  assert.equal(merged.btEarbuds, true);
  assert.equal(merged.audioStartLatencyMs, 95);
  assert.equal(merged.sessionCount, 2);
});

test("pre-warm keeps shouldRestart true while prep is still running", async () => {
  const clock = manualClock();
  let shouldRestart = null;
  const question = {
    id: "Q2-01",
    part: 2,
    timing: { prep_sec: 3, answer_sec: 6 },
    question: { ja_tts: "" },
  };
  const session = createPracticeSession(question, {
    mount: false,
    userAgent: ANDROID_UA,
    now: clock.now,
    schedule: clock.schedule,
    cancel: clock.cancel,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    beep: () => {},
    speakJapanese: async () => {},
    stopSpeaking() {},
    queryMicPermission: async () => "granted",
    startCapture(opts) {
      shouldRestart = opts.shouldRestart;
      queueMicrotask(() => opts.onAudioReady?.({ source: "test", ms: 3 }));
      return { resetTranscript() {}, stop: async () => ({ blob: null, elapsedMs: 1, levels: [] }) };
    },
  });
  session.start();
  await settle();
  clock.advance(1600);
  await settle();
  assert.equal(session.getState().phase, "preparing");
  assert.equal(shouldRestart?.(), true);
  session.dispose();
});

test("pre-warm SR session can restart after an early end during prep", async () => {
  const clock = manualClock();
  let sessionStarts = 0;
  class FakeRecognition {
    constructor() {
      sessionStarts += 1;
    }
    start() {
      queueMicrotask(() => {
        this.onaudiostart?.();
        if (sessionStarts === 1) queueMicrotask(() => this.onend?.());
      });
    }
    stop() {
      queueMicrotask(() => this.onend?.());
    }
    abort() {
      this.onend?.();
    }
  }
  const question = {
    id: "Q2-01",
    part: 2,
    timing: { prep_sec: 3, answer_sec: 6 },
    question: { ja_tts: "" },
  };
  let sawCapture = false;
  const session = createPracticeSession(question, {
    mount: false,
    userAgent: ANDROID_UA,
    now: clock.now,
    schedule: clock.schedule,
    cancel: clock.cancel,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    beep: () => {},
    speakJapanese: async () => {},
    stopSpeaking() {},
    queryMicPermission: async () => "granted",
    startCapture(opts) {
      sawCapture = true;
      return startCapture({
        ...opts,
        SpeechRecognition: FakeRecognition,
        now: clock.now,
        setTimeout: clock.setTimeout,
        clearTimeout: clock.clearTimeout,
      });
    },
  });
  session.start();
  await settle();
  clock.advance(1600);
  await settle();
  assert.equal(sawCapture, true);
  clock.advance(500);
  await settle();
  assert.ok(sessionStarts >= 2, "SR should restart after an early end during pre-warm");
  session.dispose();
});

test("resetTranscript drops pre-beep committed text before a same-index revision", async () => {
  const transcripts = [];
  let afterReset = false;
  let recognition;
  class FakeRecognition {
    constructor() {
      recognition = this;
    }
    start() {
      queueMicrotask(() => this.onaudiostart?.());
    }
    stop() {
      queueMicrotask(() => this.onend?.());
    }
    abort() {}
  }
  const handle = startCapture({
    userAgent: ANDROID_UA,
    SpeechRecognition: FakeRecognition,
    onTranscript: (info) => {
      if (afterReset) transcripts.push(info);
    },
    now: () => 0,
    setTimeout: (fn) => {
      queueMicrotask(fn);
      return 1;
    },
    clearTimeout: () => {},
    scheduleLevel: () => 0,
    cancelLevel: () => {},
  });
  await settle();
  recognition.onresult({
    resultIndex: 0,
    results: Object.assign([{ 0: { transcript: "準備です" }, isFinal: true, length: 1 }], { length: 1 }),
  });
  await settle();
  handle.resetTranscript();
  afterReset = true;
  recognition.onresult({
    resultIndex: 0,
    results: Object.assign([{ 0: { transcript: "趣味は読書です" }, isFinal: true, length: 1 }], { length: 1 }),
  });
  await settle();
  const spoken = transcripts
    .filter((row) => !row.interim)
    .map((row) => (row.full ? row.text : row.text || ""))
    .join("");
  assert.match(spoken, /読書/);
  assert.equal(/準備/.test(spoken), false);
  await handle.stop();
});

test("gate diagnostics persist on the graded attempt", async () => {
  const clock = manualClock();
  const question = {
    id: "Q2-01",
    part: 2,
    timing: { prep_sec: 3, answer_sec: 6 },
    question: { ja_tts: "x" },
  };
  const session = createPracticeSession(question, {
    mount: false,
    userAgent: ANDROID_UA,
    now: clock.now,
    schedule: clock.schedule,
    cancel: clock.cancel,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    beep: () => {},
    speakJapanese: async () => {},
    stopSpeaking() {},
    queryMicPermission: async () => "granted",
    startCapture(opts) {
      queueMicrotask(() => opts.onAudioReady?.({ source: "test", ms: 88 }));
      return {
        resetTranscript() {},
        stop: async () => ({
          blob: null,
          elapsedMs: 100,
          levels: [],
          recognitionDiagnostics: {
            captureMode: "sr-only",
            sessionCount: 1,
            restartCount: 0,
            timings: { startToAudioStartMs: 88 },
            errors: [],
            lastEvent: null,
          },
        }),
      };
    },
  });
  session.start();
  await settle();
  clock.advance(1500);
  await settle();
  clock.advance(2000);
  await settle();
  clock.advance(1500);
  await settle();
  clock.advance(6000);
  await settle();
  const attempt = session.finish();
  assert.ok(attempt.recognitionDiagnostics?.preWarmMs > 0);
  assert.equal(attempt.recognitionDiagnostics?.audioStartLatencyMs, 88);
  session.dispose();
});

test("recording alert never shows the Bluetooth clip hint", () => {
  const alert = sessionRecognitionAlert({
    phase: "recording",
    transcript: "はい",
    recognitionDiagnostics: { audioStartLatencyMs: 50, timings: { startToAudioStartMs: 50 } },
  });
  assert.equal(alert, null);
});