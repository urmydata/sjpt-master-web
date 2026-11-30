import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { BT_EARBUD_EXTRA_MS, SR_PREWARM_LEAD_MS } from "./speech.js";

registerHooks({
  resolve(specifier, context, nextResolve) {
    const query = specifier.indexOf("?");
    if (query === -1) return nextResolve(specifier, context);
    return nextResolve(specifier.slice(0, query), context);
  },
});

const { createPracticeSession } = await import("./practice.js");

const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function manualClock() {
  let time = 0;
  const queue = [];
  const timeouts = [];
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
    setTimeout(fn, ms) {
      const at = time + ms;
      const id = seq;
      seq += 1;
      timeouts.push({ id, at, fn });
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
          const idx = timeouts.indexOf(row);
          timeouts.splice(idx, 1);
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

function androidHarness(overrides = {}) {
  const clock = manualClock();
  const tones = [];
  const transcripts = [];
  const prefog = [];
  const audioStartAt = overrides.audioStartDelayMs ?? 0;
  let captureOpts = null;
  const question = {
    id: "Q2-01",
    part: 2,
    timing: { prep_sec: 3, answer_sec: 6 },
    question: { ja_tts: "これはテストです。" },
  };
  const session = createPracticeSession(question, {
    mount: false,
    userAgent: ANDROID_UA,
    now: clock.now,
    schedule: clock.schedule,
    cancel: clock.cancel,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    beep: () => tones.push("beep"),
    speakJapanese: async () => {},
    stopSpeaking() {},
    queryMicPermission: async () => "granted",
    readProfile: overrides.readProfile ?? (() => ({})),
    startCapture(opts) {
      captureOpts = opts;
      queueMicrotask(() => {
        const fire = () => {
          opts.onAudioReady?.({ source: "onaudiostart", ms: audioStartAt });
        };
        if (audioStartAt > 0) clock.setTimeout(fire, audioStartAt);
        else fire();
      });
      return {
        stop: async () => ({
          blob: null,
          elapsedMs: 100,
          levels: [],
          recognitionDiagnostics: opts.onDiagnostics ? null : null,
        }),
      };
    },
    ...overrides.options,
  });
  session.subscribe((state) => {
    if (state.transcript) transcripts.push(state.transcript);
  });
  return { session, clock, tones, transcripts, prefog, captureOpts: () => captureOpts };
}

test("android pre-warm starts capture 1.5s before prep ends", async () => {
  const { session, clock, captureOpts } = androidHarness();
  session.start();
  await settle();
  assert.equal(session.getState().phase, "preparing");
  assert.equal(captureOpts(), null);
  clock.advance(1600);
  await settle();
  assert.ok(captureOpts(), "capture should start during prep");
  clock.advance(1400);
  await settle();
  assert.ok(captureOpts(), "capture should start during prep");
  assert.equal(["warming", "recording"].includes(session.getState().phase), true);
});

test("pre-warm discards recognition before the answer beep", async () => {
  const { session, clock, tones, transcripts, captureOpts } = androidHarness({ audioStartDelayMs: 100 });
  session.start();
  await settle();
  clock.advance(1600);
  await settle();
  const deliver = captureOpts()?.onTranscript;
  deliver?.({ text: "えーと", interim: true, resultIndex: 0 });
  deliver?.({ text: "捨てる", interim: false, resultIndex: 0, slotText: "捨てる" });
  clock.advance(1600);
  await settle();
  assert.equal(session.getState().phase, "recording");
  assert.deepEqual(tones, ["beep"]);
  assert.equal(session.getState().transcript, "");
  assert.equal(transcripts.length, 0);
  deliver?.({ text: "本番", interim: false, resultIndex: 1, slotText: "本番" });
  assert.match(session.getState().transcript, /本番/);
  session.dispose();
});

test("BT setting delays beep after onaudiostart", async () => {
  const { session, clock, tones } = androidHarness({
    audioStartDelayMs: 50,
    readProfile: () => ({ practice_bt_earbuds: true }),
  });
  session.start();
  await settle();
  clock.advance(3000);
  await settle();
  assert.equal(session.getState().phase, "warming");
  assert.deepEqual(tones, []);
  clock.advance(SR_PREWARM_LEAD_MS);
  await settle();
  assert.deepEqual(tones, []);
  clock.advance(BT_EARBUD_EXTRA_MS);
  await settle();
  assert.equal(session.getState().phase, "recording");
  assert.deepEqual(tones, ["beep"]);
  const diag = session.getState().recognitionDiagnostics;
  assert.equal(diag?.btEarbuds, true);
  session.dispose();
});

test("skip-prep opens warming immediately", async () => {
  const { session, clock, captureOpts } = androidHarness({
    readProfile: () => ({ practice_skip_prep: true }),
  });
  session.start();
  await settle();
  assert.equal(session.getState().phase, "warming");
  assert.ok(captureOpts());
  session.dispose();
});

test("exam mode keeps prep and warms before the answer window", async () => {
  const { session, clock, tones } = androidHarness({
    options: { allowSkipPrep: false, skipPrepPhase: false },
    readProfile: () => ({ practice_skip_prep: true }),
  });
  session.start();
  await settle();
  assert.equal(session.getState().phase, "preparing");
  clock.advance(3000);
  await settle();
  assert.equal(session.getState().phase, "warming");
  clock.advance(SR_PREWARM_LEAD_MS);
  await settle();
  assert.equal(session.getState().phase, "recording");
  assert.deepEqual(tones, ["beep"]);
  assert.equal(session.getState().remainingMs, 6000);
  session.dispose();
});

test("desktop speech does not pre-warm during prep", async () => {
  const clock = manualClock();
  let started = false;
  const question = {
    id: "Q2-01",
    part: 2,
    timing: { prep_sec: 3, answer_sec: 6 },
    question: { ja_tts: "x" },
  };
  const session = createPracticeSession(question, {
    mount: false,
    userAgent: DESKTOP_UA,
    now: clock.now,
    schedule: clock.schedule,
    cancel: clock.cancel,
    speakJapanese: async () => {},
    stopSpeaking() {},
    queryMicPermission: async () => "granted",
    async openMicrophone() {
      return { getTracks: () => [{ stop() {} }] };
    },
    startCapture(opts) {
      started = true;
      queueMicrotask(() => opts.onAudioReady?.({ source: "test", ms: 5 }));
      return { stop: async () => ({ blob: null, elapsedMs: 1, levels: [] }) };
    },
  });
  session.start();
  await settle();
  clock.advance(1600);
  await settle();
  assert.equal(started, false);
  clock.advance(2000);
  await settle();
  assert.equal(started, true);
  session.dispose();
});