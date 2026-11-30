import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import {
  MicDeniedError,
  recognitionNetworkHelp,
  speechRecognitionUnsupportedHelp,
  startCapture,
} from "./speech.js";

registerHooks({
  resolve(specifier, context, nextResolve) {
    const query = specifier.indexOf("?");
    if (query === -1) return nextResolve(specifier, context);
    return nextResolve(specifier.slice(0, query), context);
  },
});

const { buildTaskBrief, createPracticeSession } = await import("./practice.js");

const LIMITS = {
  1: { prep_sec: 0, answer_sec: 10 },
  2: { prep_sec: 3, answer_sec: 6 },
  3: { prep_sec: 2, answer_sec: 15 },
  4: { prep_sec: 15, answer_sec: 25 },
  5: { prep_sec: 30, answer_sec: 50 },
  6: { prep_sec: 30, answer_sec: 40 },
  7: { prep_sec: 30, answer_sec: 90 },
};

function makeQuestion(part, extra = {}) {
  const threeQuestions = extra.subtype === "three-questions" || extra.threeQuestions === true;
  return {
    id: extra.id ?? `Q${part}-01`,
    part,
    task: extra.task ?? (threeQuestions ? "situation" : part === 7 ? "story" : part === 4 ? "explain" : "intro"),
    subtype: threeQuestions ? "three-questions" : extra.subtype ?? null,
    timing: LIMITS[part],
    question: { ja_tts: extra.ja_tts ?? "これはテストです。" },
    situation: threeQuestions ? "여행사에 전화했습니다." : null,
    prompts: threeQuestions ? ["첫 질문", "둘째 질문", "셋째 질문"] : extra.prompts ?? null,
    connectors: extra.connectors ?? null,
  };
}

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

async function settle() {
  for (let i = 0; i < 4; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function harness(part, overrides = {}) {
  const clock = manualClock();
  const tones = [];
  const spoken = [];
  const mics = [];
  const held = { release: null };
  let captures = 0;
  const question = makeQuestion(part, overrides);
  const options = {
    mount: false,
    now: clock.now,
    schedule: clock.schedule,
    cancel: clock.cancel,
    beep: (freq = 880, duration = 180) => tones.push({ freq, duration }),
    queryMicPermission: async () => overrides.permission ?? "granted",
    speakJapanese(text, rate) {
      spoken.push({ text, rate });
      if (overrides.holdSpeech) {
        return new Promise((resolve) => {
          held.release = resolve;
        });
      }
      return Promise.resolve();
    },
    stopSpeaking() {},
    async openMicrophone() {
      mics.push("open");
      if (overrides.micError) throw overrides.micError;
      return { getTracks: () => [{ stop() {} }] };
    },
    startCapture(captureOptions) {
      captures += 1;
      queueMicrotask(async () => {
        try {
          if (!captureOptions.openStream) {
            captureOptions.onAudioReady?.({ source: "test", ms: 0 });
            overrides.onCapture?.(captureOptions);
            return;
          }
          const stream = await captureOptions.openStream();
          captureOptions.onStreamReady?.(stream);
          captureOptions.onAudioReady?.({ source: "test", ms: 0 });
          overrides.onCapture?.(captureOptions);
        } catch (error) {
          const type = error instanceof MicDeniedError || error?.name === "NotAllowedError"
            ? "not-allowed"
            : "recorder";
          captureOptions.onError?.({
            type,
            message: type === "not-allowed" ? recognitionNetworkHelp() : String(error?.message || error),
          });
        }
      });
      const result = overrides.captureResult ?? {
        blob: new Blob(["audio"], { type: "audio/webm" }),
        elapsedMs: 1000,
        levels: [],
      };
      return { stop: async () => result };
    },
    async playBlob() {
      options.played = true;
    },
  };
  if ("ttsRate" in overrides) options.ttsRate = overrides.ttsRate;
  if ("readProfile" in overrides) options.readProfile = overrides.readProfile;
  if ("warmup" in overrides) options.warmup = overrides.warmup;
  if ("allowSkipPrep" in overrides) options.allowSkipPrep = overrides.allowSkipPrep;
  if ("skipPrepPhase" in overrides) options.skipPrepPhase = overrides.skipPrepPhase;
  if (typeof overrides.startCapture === "function") options.startCapture = overrides.startCapture;
  const session = createPracticeSession(question, options);
  return {
    session,
    clock,
    tones,
    spoken,
    mics,
    question,
    held,
    captures: () => captures,
    played: () => options.played === true,
  };
}

test("buildTaskBrief lists guides without clock prefixes and skips connector keys", () => {
  class FakeElement {
    constructor() {
      this.childNodes = [];
      this.className = "";
      this.textContent = "";
    }
    append(node) {
      this.childNodes.push(node);
      if (node?.textContent) this.textContent += node.textContent;
    }
    querySelectorAll(selector) {
      const items = [];
      const walk = (node) => {
        for (const child of node.childNodes ?? []) {
          if (child.className === "question-guides") {
            for (const li of child.childNodes ?? []) {
              if (selector === ".question-guides li") items.push(li);
            }
          }
          walk(child);
        }
      };
      walk(this);
      return items;
    }
  }
  const previous = globalThis.document;
  globalThis.document = { createElement: () => new FakeElement() };
  try {
    const brief = buildTaskBrief({
      situation: "여행 상담",
      prompts: ["첫 질문", "둘째 질문", "셋째 질문"],
      connectors: {
        steps: [{ options: [{ ja: "そこで", ko: "그래서" }] }],
      },
    });
    const text = brief.textContent || "";
    assert.match(text, /여행 상담/);
    assert.match(text, /첫 질문/);
    assert.equal(text.includes("そこで"), false);
    assert.equal(text.includes("6초"), false);
    assert.equal(text.includes("0–"), false);
    assert.equal(brief.querySelectorAll(".question-guides li").length, 3);
  } finally {
    globalThis.document = previous;
  }
});

test("subscribe reports the idle session immediately and unsubscribe stops updates", async () => {
  const { session } = harness(1);
  const seen = [];
  const unsubscribe = session.subscribe((state) => seen.push(state.phase));
  assert.deepEqual(seen, ["idle"]);
  assert.equal(session.getState().questionId, "Q1-01");
  assert.equal(session.finish(), null);
  unsubscribe();
  session.setInputMode("text");
  assert.deepEqual(seen, ["idle"]);
  session.dispose();
});

test("every part reaches an attempt with that part's answer limit", async () => {
  for (const part of [1, 2, 3, 4, 5, 6, 7]) {
    const { session, clock, question } = harness(part, { warmup() {} });
    session.start();
    await settle();
    const timing = LIMITS[part];
    clock.advance((timing.prep_sec + timing.answer_sec) * 1000);
    await settle();
    const attempt = session.finish();
    assert.equal(session.getState().phase, "done");
    assert.equal(attempt.question, question);
    assert.equal(attempt.answerLimitSec, timing.answer_sec);
    assert.equal(attempt.elapsedMs, timing.answer_sec * 1000);
    assert.equal(attempt.transcript, "");
    assert.equal(attempt.audio.durationMs, 1000);
    assert.equal(attempt.part4Marks, null);
    session.dispose();
  }
});

test("part 4 explain and part 6 three-questions emit only 880Hz boundary beeps", async () => {
  for (const part of [4, 6]) {
    const extra = part === 6 ? { threeQuestions: true } : {};
    const { session, clock, tones } = harness(part, { warmup() {}, ...extra });
    session.start();
    await settle();
    clock.advance(LIMITS[part].prep_sec * 1000);
    await settle();
    assert.equal(session.getState().phase, "recording");
    const startBeeps = tones.filter((tone) => tone.freq === 880).length;
    assert.ok(startBeeps >= 1, `part ${part} should beep into recording`);
    clock.advance(LIMITS[part].answer_sec * 1000);
    await settle();
    assert.equal(session.getState().phase, "done");
    assert.equal(tones.some((tone) => tone.freq === 1320), false, `part ${part} must not use mark beeps`);
    assert.equal(tones.every((tone) => tone.freq === 880), true);
    assert.equal(session.finish().part4Marks, null);
    session.dispose();
  }
});

test("early finish on three-questions leaves part4Marks null", async () => {
  const { session, clock } = harness(6, { threeQuestions: true, warmup() {} });
  session.start();
  await settle();
  clock.advance(LIMITS[6].prep_sec * 1000);
  await settle();
  clock.advance(4000);
  await settle();
  const attempt = await session.stop();
  assert.equal(attempt.elapsedMs, 4000);
  assert.equal(attempt.answerLimitSec, 40);
  assert.equal(attempt.part4Marks, null);
  assert.equal(session.finish(), attempt);
  assert.equal(session.getState().phase, "done");
  session.dispose();
});

test("stopping during prep or the prompt does not hand an attempt to the grader", async () => {
  const prep = harness(5, { warmup() {} });
  prep.session.start();
  await settle();
  assert.equal(prep.session.getState().phase, "preparing");
  assert.equal(prep.mics.length, 0);
  assert.equal(await prep.session.stop(), null);
  assert.equal(prep.session.getState().phase, "idle");
  assert.equal(prep.session.finish(), null);
  prep.session.dispose();

  const listening = harness(2, { warmup() {}, holdSpeech: true });
  listening.session.start();
  await settle();
  assert.equal(listening.session.getState().phase, "listening");
  assert.equal(await listening.session.stop(), null);
  assert.equal(listening.session.finish(), null);
  listening.held.release?.();
  await settle();
  assert.equal(listening.session.getState().phase, "idle");
  listening.session.dispose();
});

test("parts 5 and 6 beep once into the answer and once at the end", async () => {
  const { session, clock, tones } = harness(5, { warmup() {} });
  session.start();
  await settle();
  assert.equal(session.getState().phase, "preparing");
  assert.deepEqual(tones, []);
  clock.advance(LIMITS[5].prep_sec * 1000);
  await settle();
  assert.equal(session.getState().phase, "recording");
  assert.equal(session.getState().remainingMs, LIMITS[5].answer_sec * 1000);
  assert.deepEqual(tones.map((tone) => tone.freq), [880]);
  clock.advance(LIMITS[5].answer_sec * 1000);
  await settle();
  assert.equal(session.finish().elapsedMs, LIMITS[5].answer_sec * 1000);
  assert.deepEqual(tones.map((tone) => tone.freq), [880, 880]);
  session.dispose();
});

test("skipping the prompt starts the answer without waiting for speech", async () => {
  const { session, spoken, mics, held, clock } = harness(2, { warmup() {}, holdSpeech: true, ttsRate: 0.75 });
  session.start();
  await settle();
  assert.equal(session.getState().phase, "listening");
  assert.equal(spoken[0].text, "これはテストです。");
  assert.equal(spoken[0].rate, 0.75);
  session.skipPrompt();
  await settle();
  clock.advance(LIMITS[2].prep_sec * 1000);
  await settle();
  await settle();
  assert.equal(["warming", "recording"].includes(session.getState().phase), true);
  assert.equal(mics.length, 1);
  held.release?.();
  session.dispose();
});

test("profile rate is read when the caller does not pass one", async () => {
  const { session, spoken } = harness(1, {
    warmup() {},
    readProfile: () => ({ tts_rate: 1.2 }),
  });
  session.start();
  await settle();
  assert.equal(spoken[0].rate, 1.2);
  session.dispose();
});

test("text mode records a typed answer without opening the microphone", async () => {
  const { session, clock, mics } = harness(2, { warmup() {} });
  session.setInputMode("text");
  session.start();
  await settle();
  clock.advance(LIMITS[2].prep_sec * 1000);
  await settle();
  assert.equal(session.getState().phase, "recording");
  assert.equal(session.getState().inputMode, "text");
  await settle();
  session.setTranscript("  図書館で本を読んでいます。  ");
  clock.advance(LIMITS[2].answer_sec * 1000);
  await settle();
  const attempt = session.finish();
  assert.equal(attempt.transcript, "図書館で本を読んでいます。");
  assert.equal(attempt.audio, null);
  assert.equal(session.getState().recording, null);
  assert.deepEqual(attempt.silence, { longPauses: 0, pauseMs: [] });
  assert.deepEqual(attempt.fillers, []);
  assert.equal(attempt.elapsedMs, LIMITS[2].answer_sec * 1000);
  assert.equal(mics.length, 0);
  session.dispose();
});

test("a denied microphone explains the Chrome lock and falls back to text", async () => {
  const { session, clock } = harness(1, {
    warmup() {},
    permission: "prompt",
    micError: new MicDeniedError(),
  });
  session.start();
  await settle();
  await settle();
  assert.equal(session.getState().mic, "denied");
  assert.match(session.getState().micHelp, /자물쇠/);
  assert.match(session.getState().micHelp, /새로고침/);
  assert.equal(session.getState().inputMode, "text");
  session.setTranscript("私は学生です。");
  clock.advance(10000);
  await settle();
  const attempt = session.finish();
  assert.equal(attempt.transcript, "私は学生です。");
  assert.equal(attempt.audio, null);
  session.dispose();
});

test("a missing microphone uses the unavailable help, not the lock-icon steps", async () => {
  const { session } = harness(1, {
    warmup() {},
    micError: Object.assign(new Error("none"), { name: "NotFoundError" }),
  });
  session.start();
  await settle();
  await settle();
  assert.equal(session.getState().mic, "unsupported");
  assert.match(session.getState().micHelp, /마이크가 연결/);
  assert.equal(session.getState().micHelp.includes("자물쇠"), false);
  assert.equal(session.getState().inputMode, "text");
  session.dispose();
});

test("stopping mid-utterance keeps interim text in the graded attempt", async () => {
  let onTranscript = null;
  const { session, clock } = harness(3, {
    warmup() {},
    startCapture(captureOptions) {
      onTranscript = captureOptions.onTranscript;
      queueMicrotask(() => {
        captureOptions.onStreamReady?.({ getTracks: () => [{ stop() {} }] });
        captureOptions.onAudioReady?.({ source: "test", ms: 0 });
      });
      return {
        async stop() {
          await new Promise((resolve) => setImmediate(resolve));
          return {
            blob: new Blob(["audio"], { type: "audio/webm" }),
            elapsedMs: 7000,
            levels: [{ rms: 0.2, at: 0 }],
          };
        },
      };
    },
  });
  session.start();
  await settle();
  clock.advance(LIMITS[3].prep_sec * 1000);
  await settle();
  onTranscript?.({ text: "七秒で止めたフレーズ", interim: true, resultIndex: 0 });
  assert.equal(session.getState().interim, "七秒で止めたフレーズ");
  const attempt = await session.stop();
  assert.equal(attempt.transcript, "七秒で止めたフレーズ");
  session.dispose();
});

test("a recognition network error keeps the recording and reports fillers and a long pause", async () => {
  const levels = [
    { rms: 0.2, at: 0 },
    { rms: 0, at: 100 },
    { rms: 0, at: 2800 },
    { rms: 0.3, at: 3000 },
  ];
  const { session, clock } = harness(2, {
    warmup() {},
    onCapture({ onError, onTranscript }) {
      onError({ type: "network", message: recognitionNetworkHelp() });
      onTranscript({ text: "えーと、あのー", interim: true, resultIndex: 0 });
      onTranscript({
        text: "えーと、図書館です。",
        interim: false,
        resultIndex: 0,
        slotText: "えーと、図書館です。",
      });
    },
    captureResult: {
      blob: new Blob(["audio"], { type: "audio/webm" }),
      elapsedMs: 4200,
      levels,
    },
  });
  session.start();
  await settle();
  clock.advance(LIMITS[2].prep_sec * 1000);
  await settle();
  assert.match(session.getState().recognitionError, /인터넷/);
  assert.match(session.getState().transcript, /図書館/);
  clock.advance(LIMITS[2].answer_sec * 1000);
  await settle();
  const attempt = session.finish();
  assert.equal(attempt.transcript, "えーと、図書館です。");
  assert.deepEqual(attempt.fillers, ["えーと", "あのー"]);
  assert.equal(attempt.silence.longPauses, 1);
  assert.ok(attempt.silence.pauseMs[0] >= 2500);
  assert.equal(attempt.audio.durationMs, 4200);
  assert.equal(attempt.part4Marks, null);
  assert.equal(session.getState().recording instanceof Blob, true);
  await session.playRecording();
  session.dispose();
});

test("desktop path keeps one filler when an earlier index finalizes first", async () => {
  const { session, clock } = harness(2, {
    warmup() {},
    onCapture({ onTranscript }) {
      onTranscript({ text: "私は", interim: true, resultIndex: 0 });
      onTranscript({ text: "えーと", interim: true, resultIndex: 1 });
      onTranscript({
        text: "私は学生です",
        interim: false,
        resultIndex: 0,
        slotText: "私は学生です",
      });
      onTranscript({
        text: "えーと、図書館です",
        interim: false,
        resultIndex: 1,
        slotText: "えーと、図書館です",
      });
    },
    captureResult: {
      blob: new Blob(["audio"], { type: "audio/webm" }),
      elapsedMs: 3500,
      levels: [],
    },
  });
  session.start();
  await settle();
  clock.advance(LIMITS[2].prep_sec * 1000);
  await settle();
  clock.advance(LIMITS[2].answer_sec * 1000);
  await settle();
  const attempt = session.finish();
  assert.equal(attempt.transcript, "私は学生ですえーと、図書館です");
  assert.deepEqual(attempt.fillers, ["えーと"]);
  session.dispose();
});

test("android path keeps one filler when a revision final arrives mid utterance", async () => {
  const { session, clock } = harness(2, {
    warmup() {},
    onCapture({ onTranscript }) {
      onTranscript({ text: "きょうは", interim: true, resultIndex: 0 });
      onTranscript({ text: "えーと", interim: true, resultIndex: 1 });
      onTranscript({
        text: "今日はあとえーと、図書館です",
        interim: false,
        full: true,
        resultIndex: 0,
        slotText: "今日はあとえーと、図書館です",
      });
      onTranscript({
        text: "",
        interim: false,
        resultIndex: 1,
        slotText: "えーと、図書館です",
      });
    },
    captureResult: {
      blob: new Blob(["audio"], { type: "audio/webm" }),
      elapsedMs: 3500,
      levels: [],
    },
  });
  session.start();
  await settle();
  clock.advance(LIMITS[2].prep_sec * 1000);
  await settle();
  clock.advance(LIMITS[2].answer_sec * 1000);
  await settle();
  const attempt = session.finish();
  assert.match(attempt.transcript, /図書館/);
  assert.deepEqual(attempt.fillers, ["えーと"]);
  session.dispose();
});

test("joined interim display lists every in-flight recognition slot", async () => {
  const { session, clock } = harness(2, {
    warmup() {},
    onCapture({ onTranscript }) {
      onTranscript({ text: "私は", interim: true, resultIndex: 0 });
      onTranscript({ text: "えーと", interim: true, resultIndex: 1 });
    },
    captureResult: {
      blob: new Blob(["audio"], { type: "audio/webm" }),
      elapsedMs: 2000,
      levels: [],
    },
  });
  session.start();
  await settle();
  clock.advance(LIMITS[2].prep_sec * 1000);
  await settle();
  clock.advance(500);
  await settle();
  assert.equal(session.getState().interim, "私はえーと");
  session.dispose();
});

test("stopping mid-interim counts an interim-only filler once", async () => {
  let onTranscript = null;
  const { session, clock } = harness(2, {
    warmup() {},
    onCapture(captureOptions) {
      onTranscript = captureOptions.onTranscript;
    },
    captureResult: {
      blob: new Blob(["audio"], { type: "audio/webm" }),
      elapsedMs: 2000,
      levels: [],
    },
  });
  session.start();
  await settle();
  clock.advance(LIMITS[2].prep_sec * 1000);
  await settle();
  onTranscript?.({ text: "えーと", interim: true, resultIndex: 0 });
  onTranscript?.({
    text: "えーと",
    interim: false,
    resultIndex: 0,
    slotText: "えーと",
    flush: true,
  });
  clock.advance(LIMITS[2].answer_sec * 1000);
  await settle();
  const attempt = session.finish();
  assert.deepEqual(attempt.fillers, ["えーと"]);
  session.dispose();
});

test("stale interim at recognition restart counts once and is not appended at stop", async () => {
  const timers = [];
  let onTranscript = null;
  const { session, clock } = harness(2, {
    warmup() {},
    startCapture(captureOptions) {
      onTranscript = captureOptions.onTranscript;
      class FakeRecognition {
        constructor() {
          this.n = FakeRecognition.instances.length;
          FakeRecognition.instances.push(this);
        }
        start() {
          queueMicrotask(() => {
            captureOptions.onAudioReady?.({ source: "test", ms: 0 });
            if (this.n === 0) {
              captureOptions.onTranscript?.({ text: "えーと", interim: true, resultIndex: 0 });
              this.onend?.();
            } else {
              this.onaudiostart?.();
            }
          });
        }
        stop() {
          this.onend?.();
        }
        abort() {
          this.onend?.();
        }
        static instances = [];
      }
      FakeRecognition.instances = [];
      return startCapture({
        ...captureOptions,
        stream: { getTracks: () => [{ stop() {}, label: "mock" }] },
        SpeechRecognition: FakeRecognition,
        MediaRecorder: class {
          start() {}
          stop() {
            this.onstop?.();
          }
        },
        AudioContext: class {
          resume() {}
          createMediaStreamSource() {
            return { connect() {} };
          }
          createAnalyser() {
            return { fftSize: 2048, getByteTimeDomainData() {} };
          }
          close() {}
        },
        scheduleLevel: () => 0,
        cancelLevel: () => {},
        setTimeout(fn) {
          timers.push(fn);
          return timers.length;
        },
        clearTimeout() {},
      });
    },
    captureResult: {
      blob: new Blob(["audio"], { type: "audio/webm" }),
      elapsedMs: 3000,
      levels: [],
    },
  });
  session.start();
  await settle();
  clock.advance(LIMITS[2].prep_sec * 1000);
  await settle();
  await settle();
  for (const fn of timers.splice(0)) {
    fn();
    await settle();
  }
  onTranscript?.({
    text: "図書館です",
    interim: false,
    resultIndex: 0,
    slotText: "図書館です",
  });
  clock.advance(LIMITS[2].answer_sec * 1000);
  await settle();
  const attempt = session.finish();
  assert.deepEqual(attempt.fillers, ["えーと"]);
  assert.equal(attempt.transcript, "図書館です");
  session.dispose();
});

test("desktop path counts repeated fillers in separate finals", async () => {
  const { session, clock } = harness(2, {
    warmup() {},
    onCapture({ onTranscript }) {
      onTranscript({
        text: "えーと、図書館です。",
        interim: false,
        resultIndex: 0,
        slotText: "えーと、図書館です。",
      });
      onTranscript({
        text: "えーと、駅です。",
        interim: false,
        resultIndex: 1,
        slotText: "えーと、駅です。",
      });
    },
    captureResult: {
      blob: new Blob(["audio"], { type: "audio/webm" }),
      elapsedMs: 3500,
      levels: [],
    },
  });
  session.start();
  await settle();
  clock.advance(LIMITS[2].prep_sec * 1000);
  await settle();
  clock.advance(LIMITS[2].answer_sec * 1000);
  await settle();
  const attempt = session.finish();
  assert.deepEqual(attempt.fillers, ["えーと", "えーと"]);
  session.dispose();
});

test("interim-only fillers survive a full transcript revision during capture", async () => {
  const { session, clock } = harness(2, {
    warmup() {},
    startCapture(captureOptions) {
      class FakeRecognition {
        start() {
          queueMicrotask(() => {
            this.onaudiostart?.();
            captureOptions.onTranscript?.({ text: "えーと", interim: true, resultIndex: 0 });
            captureOptions.onTranscript?.({
              text: "図書館です。",
              interim: false,
              resultIndex: 0,
              slotText: "図書館です。",
            });
            captureOptions.onTranscript?.({
              text: "私は図書館に行きました。",
              interim: false,
              full: true,
              resultIndex: 0,
              slotText: "私は図書館に行きました。",
            });
          });
        }
        stop() {
          this.onend?.();
        }
        abort() {
          this.onend?.();
        }
      }
      return startCapture({
        ...captureOptions,
        SpeechRecognition: FakeRecognition,
        MediaRecorder: class {
          start() {}
          stop() {
            this.onstop?.();
          }
        },
        AudioContext: class {
          resume() {}
          createMediaStreamSource() {
            return { connect() {} };
          }
          createAnalyser() {
            return { fftSize: 2048, getByteTimeDomainData() {} };
          }
          close() {}
        },
        scheduleLevel: () => 0,
        cancelLevel: () => {},
      });
    },
    captureResult: {
      blob: new Blob(["audio"], { type: "audio/webm" }),
      elapsedMs: 3500,
      levels: [],
    },
  });
  session.start();
  await settle();
  clock.advance(LIMITS[2].prep_sec * 1000);
  await settle();
  clock.advance(LIMITS[2].answer_sec * 1000);
  await settle();
  const attempt = session.finish();
  assert.equal(attempt.transcript, "私は図書館に行きました。");
  assert.deepEqual(attempt.fillers, ["えーと"]);
  session.dispose();
});

test("warmup runs during prep and a failure never blocks the timer", async () => {
  let seen = null;
  const hanging = harness(5, {
    warmup(ctx) {
      seen = ctx.question;
      return new Promise(() => {});
    },
  });
  hanging.session.start();
  await settle();
  assert.equal(seen.id, "Q5-01");
  assert.equal(hanging.session.getState().phase, "preparing");
  hanging.session.dispose();

  const failing = harness(5, {
    warmup() {
      return Promise.reject(new Error("model missing"));
    },
  });
  failing.session.start();
  await settle();
  assert.equal(failing.session.getState().phase, "preparing");
  failing.session.dispose();

  const throwing = harness(1, {
    warmup() {
      throw new Error("boom");
    },
  });
  throwing.session.start();
  await settle();
  assert.equal(throwing.session.getState().phase, "recording");
  throwing.session.dispose();
});

test("skipPrep moves to recording with the full answer window and starts capture once", async () => {
  const { session, clock, tones, captures } = harness(5, { warmup() {} });
  session.start();
  await settle();
  assert.equal(session.getState().phase, "preparing");
  assert.equal(captures(), 0);
  session.skipPrep();
  await settle();
  assert.equal(session.getState().phase, "recording");
  assert.equal(session.getState().remainingMs, LIMITS[5].answer_sec * 1000);
  assert.deepEqual(tones.map((tone) => tone.freq), [880]);
  await settle();
  assert.equal(captures(), 1);
  clock.advance(LIMITS[5].answer_sec * 1000);
  await settle();
  assert.equal(session.finish().elapsedMs, LIMITS[5].answer_sec * 1000);
  session.dispose();
});

test("skipPrep ignores a second tap and is a no-op after prep ends naturally", async () => {
  const { session, clock, tones } = harness(5, { warmup() {} });
  session.start();
  await settle();
  session.skipPrep();
  session.skipPrep();
  await settle();
  assert.equal(session.getState().phase, "recording");
  assert.deepEqual(tones.map((tone) => tone.freq), [880]);
  session.dispose();

  const natural = harness(5, { warmup() {} });
  natural.session.start();
  await settle();
  natural.clock.advance(LIMITS[5].prep_sec * 1000);
  await settle();
  assert.equal(natural.session.getState().phase, "recording");
  natural.session.skipPrep();
  await settle();
  assert.equal(natural.session.getState().phase, "recording");
  assert.deepEqual(natural.tones.map((tone) => tone.freq), [880]);
  natural.session.dispose();
});

test("practice_skip_prep setting skips the prep phase entirely", async () => {
  const { session, clock, captures } = harness(5, {
    warmup() {},
    readProfile: () => ({ practice_skip_prep: true }),
  });
  session.start();
  await settle();
  assert.equal(session.getState().phase, "recording");
  assert.equal(session.getState().remainingMs, LIMITS[5].answer_sec * 1000);
  await settle();
  assert.equal(captures(), 1);
  clock.advance(LIMITS[5].answer_sec * 1000);
  await settle();
  assert.equal(session.finish().answerLimitSec, LIMITS[5].answer_sec);
  session.dispose();
});

test("exam sessions ignore practice_skip_prep and keep prep timing", async () => {
  const { session, clock } = harness(5, {
    warmup() {},
    allowSkipPrep: false,
    skipPrepPhase: false,
    readProfile: () => ({ practice_skip_prep: true }),
  });
  session.start();
  await settle();
  assert.equal(session.getState().phase, "preparing");
  assert.equal(session.getState().remainingMs, LIMITS[5].prep_sec * 1000);
  session.skipPrep();
  await settle();
  assert.equal(session.getState().phase, "preparing");
  clock.advance(LIMITS[5].prep_sec * 1000);
  await settle();
  assert.equal(session.getState().phase, "recording");
  assert.equal(session.getState().remainingMs, LIMITS[5].answer_sec * 1000);
  session.dispose();
});

test("missing SpeechRecognition uses Chrome/text help instead of mic-blocked copy", async () => {
  const { session, clock } = harness(1, {
    warmup() {},
    startCapture(captureOptions) {
      queueMicrotask(() => {
        captureOptions.onError?.({ type: "unsupported", message: "n/a" });
        captureOptions.onAudioReady?.({ source: "no-sr", ms: 0 });
      });
      return { stop: async () => ({ blob: null, elapsedMs: 0, levels: [] }) };
    },
  });
  session.start();
  await settle();
  assert.equal(session.getState().inputMode, "text");
  assert.equal(session.getState().micHelp, speechRecognitionUnsupportedHelp());
  assert.equal(session.getState().micHelp.includes("자물쇠"), false);
  session.dispose();
});

test("sr-only diagnostics still return partial recording for playback", async () => {
  const blob = new Blob(["partial-audio"], { type: "audio/webm" });
  const { session, clock } = harness(2, {
    warmup() {},
    captureResult: {
      blob,
      elapsedMs: 1800,
      levels: [{ rms: 0.05, at: 100 }],
      recognitionDiagnostics: { captureMode: "sr-only", srOnlyRetry: true },
    },
  });
  session.start();
  await settle();
  clock.advance(LIMITS[2].prep_sec * 1000 + LIMITS[2].answer_sec * 1000);
  await settle();
  const attempt = session.finish();
  assert.ok(attempt.audio);
  assert.equal(attempt.audio.durationMs, 1800);
  assert.equal(session.getState().recording instanceof Blob, true);
  session.dispose();
});

test("dispose drops listeners and ignores later controls", async () => {
  const { session } = harness(1, { warmup() {} });
  let calls = 0;
  session.subscribe(() => {
    calls += 1;
  });
  const baseline = calls;
  session.dispose();
  session.setInputMode("text");
  session.skipPrompt();
  assert.equal(await session.stop(), null);
  assert.equal(session.finish(), null);
  assert.equal(calls, baseline);
});