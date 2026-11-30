import assert from "node:assert/strict";
import test from "node:test";
import { formatRecognitionErrorSummary, resultTranscriptMode } from "./views/session-chrome.js";
import { versionMismatch } from "./version-check.js";
import {
  adjustPieceForSessionOverlap,
  appendRecognitionFinal,
  createRecognitionTranscriptState,
  startCapture,
} from "./speech.js";

const ANDROID_UA = "Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36";

function fakeRecognizerHarness(extra = {}) {
  const instances = [];
  const opens = { mic: 0, recorder: 0, audioCtx: 0 };
  const timers = [];
  const diagnostics = [];
  class FakeRecognition {
    constructor() {
      instances.push(this);
      this.id = instances.length;
    }
    start() {
      extra.onStart?.(this);
      if (!extra.suppressAudioStart) queueMicrotask(() => this.onaudiostart?.());
    }
    stop() {
      queueMicrotask(() => this.onend?.());
    }
    abort() {
      this.onend?.();
    }
  }
  const openStream = extra.openStream ?? (async () => {
    opens.mic += 1;
    return { getTracks: () => [{ stop() {}, label: "mic" }] };
  });
  const handle = startCapture({
    userAgent: extra.userAgent ?? ANDROID_UA,
    androidRecordWithSpeech: extra.androidRecordWithSpeech === true,
    stream: extra.stream ?? null,
    openStream: extra.noOpenStream ? null : openStream,
    now: extra.now ?? (() => 0),
    setTimeout(fn) {
      timers.push(fn);
      return timers.length;
    },
    clearTimeout() {},
    SpeechRecognition: FakeRecognition,
    MediaRecorder: extra.MediaRecorder ?? class {
      constructor() {
        opens.recorder += 1;
        this.state = "recording";
        this.mimeType = "audio/webm";
      }
      start() {}
      stop() {
        this.onstop?.();
      }
      static isTypeSupported() {
        return true;
      }
    },
    AudioContext: extra.AudioContext ?? class {
      constructor() {
        opens.audioCtx += 1;
      }
      resume() {}
      createMediaStreamSource() {
        return { connect() {} };
      }
      createAnalyser() {
        return { fftSize: 2048, getByteTimeDomainData() {} };
      }
      close() {}
    },
    onDiagnostics: (d) => diagnostics.push(d),
    onAudioReady: extra.onAudioReady,
    ...extra.capture,
  });
  return { instances, opens, timers, diagnostics, handle };
}

test("android default sr-only never opens getUserMedia or recorder", async () => {
  const { opens, handle } = fakeRecognizerHarness({ noOpenStream: true });
  await Promise.resolve();
  await Promise.resolve();
  const stopped = await handle.stop();
  assert.equal(opens.mic, 0);
  assert.equal(opens.recorder, 0);
  assert.equal(opens.audioCtx, 0);
  assert.equal(stopped.recognitionDiagnostics?.captureMode, "sr-only");
  assert.equal(stopped.recognitionDiagnostics?.continuous, false);
});

test("android opt-in restores recorder after onaudiostart", async () => {
  const { opens, handle } = fakeRecognizerHarness({
    androidRecordWithSpeech: true,
    stream: { getTracks: () => [{ stop() {}, label: "Speakerphone" }] },
  });
  await Promise.resolve();
  await Promise.resolve();
  const stopped = await handle.stop();
  assert.equal(stopped.recognitionDiagnostics?.captureMode, "sr+recorder");
  assert.equal(opens.recorder, 1);
  assert.equal(opens.mic, 0);
});

test("unsupported recognition still opens the answer gate", async () => {
  let audioReady = 0;
  const handle = startCapture({
    userAgent: ANDROID_UA,
    onAudioReady: () => {
      audioReady += 1;
    },
    onDiagnostics() {},
    SpeechRecognition: undefined,
    webkitSpeechRecognition: undefined,
  });
  await Promise.resolve();
  assert.equal(audioReady, 1);
  await handle.stop();
});

test("audio-capture retry keeps one concurrent session", async () => {
  const { instances, timers, handle } = fakeRecognizerHarness({
    androidRecordWithSpeech: true,
    onStart(rec) {
      queueMicrotask(() => {
        if (rec.id === 1) rec.onerror?.({ error: "audio-capture" });
        else rec.onaudiostart?.();
      });
    },
  });
  await Promise.resolve();
  for (const fn of timers.splice(0)) fn();
  await Promise.resolve();
  assert.equal(instances.length, 2);
  instances.at(-1)?.onend?.();
  await Promise.resolve();
  assert.equal(instances.length, 2);
  await handle.stop();
});

test("continuous=false restart sequence keeps both phrases without duplicate", async () => {
  const transcripts = [];
  let clock = 0;
  const { instances, timers, handle } = fakeRecognizerHarness({
    noOpenStream: true,
    now: () => clock,
    capture: {
      onTranscript: (info) => {
        if (!info.interim) transcripts.push(info.text || info.delta || "");
      },
    },
    onStart(rec) {
      queueMicrotask(() => {
        rec.onaudiostart?.();
        if (rec.id === 1) {
          rec.onresult?.({
            resultIndex: 0,
            results: Object.assign([{ 0: { transcript: "週末は" }, isFinal: false, length: 1 }], { length: 1 }),
          });
          rec.onend?.();
        } else {
          rec.onresult?.({
            resultIndex: 0,
            results: Object.assign([{ 0: { transcript: "週末は公園" }, isFinal: true, length: 1 }], { length: 1 }),
          });
        }
      });
    },
  });
  await Promise.resolve();
  timers.shift()?.();
  await Promise.resolve();
  const stopped = await handle.stop();
  const merged = transcripts.filter(Boolean).join("");
  assert.match(merged, /週末は/);
  assert.equal((merged.match(/週末は/g) || []).length, 1);
  assert.ok(stopped.recognitionDiagnostics.restartCount >= 1);
});

test("many empty restarts during a long answer do not hit a fatal cap", async () => {
  let clock = 0;
  const { timers, handle } = fakeRecognizerHarness({
    noOpenStream: true,
    now: () => clock,
    onStart(rec) {
      queueMicrotask(() => {
        rec.onaudiostart?.();
        clock += 400;
        rec.onend?.();
      });
    },
  });
  await Promise.resolve();
  for (let n = 0; n < 40; n += 1) {
    const fn = timers.shift();
    if (!fn) break;
    fn();
    await Promise.resolve();
    clock += 1500;
  }
  const stopped = await handle.stop();
  assert.ok(stopped.recognitionDiagnostics.sessionCount >= 5);
  assert.equal(stopped.recognitionDiagnostics.lastErrorCode, "");
});

test("adjustPieceForSessionOverlap dedupes repeated finals", () => {
  assert.equal(adjustPieceForSessionOverlap("私は学生です", "私は学生です", "私は学生です"), "");
  assert.equal(adjustPieceForSessionOverlap("駅", "駅", "駅の近くです"), "の近くです");
});

test("resultTranscriptMode surfaces error codes without audio", () => {
  const mode = resultTranscriptMode("", {
    speechAttempt: true,
    diagnostics: { errors: [{ code: "network", atMs: 10 }], lastErrorCode: "network" },
    textInputEnabled: true,
    practiceHref: "#/practice/Q1",
  });
  assert.equal(mode.kind, "no-transcript");
  assert.match(mode.errorSummary, /network/);
});

test("formatRecognitionErrorSummary lists all recorded codes", () => {
  const summary = formatRecognitionErrorSummary({
    errors: [{ code: "aborted", atMs: 1 }, { code: "no-speech", atMs: 2 }],
    lastErrorCode: "no-speech",
  });
  assert.match(summary, /aborted/);
  assert.match(summary, /no-speech/);
});

test("versionMismatch ignores placeholder remote sha", () => {
  assert.equal(versionMismatch("__BUILD_SHA__", "abc1234"), false);
});

test("append path uses overlap helper on flushed interim", () => {
  let state = createRecognitionTranscriptState();
  const flushed = appendRecognitionFinal(state, "週末は", 0, { userAgent: ANDROID_UA });
  state = flushed.state;
  const piece = adjustPieceForSessionOverlap(state.committed, "週末は", "週末は公園");
  const next = appendRecognitionFinal(state, piece, 1, { userAgent: ANDROID_UA });
  assert.equal(next.state.committed, "週末は公園");
});