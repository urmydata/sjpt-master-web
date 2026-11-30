import assert from "node:assert/strict";
import test from "node:test";
import { formatRecognitionDiagnostics } from "./recognition-diagnostics.js";
import {
  AUDIO_START_FALLBACK_MS,
  ERROR_RESTART_STREAK_CAP,
  recognitionErrorHelp,
  startCapture,
} from "./speech.js";
import { advanceTimer, createCountdown, initialTimer } from "./timer.js";
import { createVersionChecker, versionMismatch } from "./version-check.js";
import { sessionRecognitionAlert, sessionTranscriptView } from "./views/session-chrome.js";

function fakeSpeechHarness(extra = {}) {
  const instances = [];
  const errors = [];
  const timers = [];
  let clock = 0;
  const now = extra.now ?? (() => clock);
  class FakeRecognition {
    constructor() {
      instances.push(this);
      this.id = instances.length;
    }
    start() {
      extra.onStart?.(this);
      if (!extra.suppressAudioStart) {
        queueMicrotask(() => this.onaudiostart?.());
      }
    }
    stop() {
      this.onend?.();
    }
    abort() {
      this.onend?.();
    }
  }
  const handle = startCapture({
    stream: { id: "mic" },
    now,
    SpeechRecognition: FakeRecognition,
    MediaRecorder: class {
      constructor() {
        this.state = "recording";
        this.mimeType = "audio/webm";
      }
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
    onError: (error) => errors.push(error),
    ...extra.capture,
  });
  return { instances, errors, timers, handle };
}

test("audio-capture error surfaces an alert message after SR-only retry", async () => {
  const errors = [];
  const { instances, timers } = fakeSpeechHarness({
    capture: {
      stream: null,
      openStream: async () => ({ getTracks: () => [{ stop() {}, label: "mic" }] }),
      onError: (error) => errors.push(error),
    },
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
  instances.at(-1)?.onerror?.({ error: "audio-capture" });
  await Promise.resolve();
  const merged = errors.filter((row) => row.type === "audio-capture");
  assert.equal(merged.length, 1);
  assert.equal(merged[0].type, "audio-capture");
  assert.match(merged[0].message, /음성 인식/);
  assert.equal(recognitionErrorHelp("audio-capture"), merged[0].message);
});

test("aborted three times surfaces an alert", async () => {
  const { errors } = fakeSpeechHarness({
    onStart(rec) {
      queueMicrotask(() => {
        for (let i = 0; i < 3; i += 1) rec.onerror?.({ error: "aborted" });
      });
    },
  });
  await Promise.resolve();
  assert.equal(errors.length, 1);
  assert.equal(errors[0].type, "aborted");
  assert.match(errors[0].message, /3회/);
});

test("desktop error-driven restart streak surfaces restart alert", async () => {
  let clock = 0;
  const { errors, timers, handle } = fakeSpeechHarness({
    now: () => clock,
    capture: {
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
      shouldRestart: () => true,
    },
    onStart(rec) {
      queueMicrotask(() => {
        rec.onaudiostart?.();
        rec.onerror?.({ error: "no-match" });
        rec.onend?.();
      });
    },
  });
  await Promise.resolve();
  for (let n = 0; n < ERROR_RESTART_STREAK_CAP + 6; n += 1) {
    while (timers.length) {
      const fn = timers.shift();
      fn?.();
    }
    await Promise.resolve();
    clock += 800;
  }
  await handle.stop();
  assert.ok(errors.some((row) => row.type === "restart"));
});

test("rapid empty ends restart freely without restart fatal alert", async () => {
  let clock = 0;
  const { errors, timers, handle } = fakeSpeechHarness({
    now: () => clock,
    onStart(rec) {
      queueMicrotask(() => {
        clock += 10;
        rec.onaudiostart?.();
        rec.onend?.();
      });
    },
  });
  await Promise.resolve();
  for (let n = 0; n < 12; n += 1) {
    const fn = timers.shift();
    if (!fn) break;
    fn();
    await Promise.resolve();
    clock += 400;
  }
  const stopped = await handle.stop();
  assert.equal(errors.some((entry) => entry.type === "restart"), false);
  assert.ok(stopped.recognitionDiagnostics.restartCount >= 5);
});

test("interim-only text is visible while speaking", () => {
  const view = sessionTranscriptView({
    phase: "recording",
    transcript: "",
    interim: "えーと図書館",
  });
  assert.equal(view.showInterim, true);
  assert.equal(view.interim, "えーと図書館");
});

test("interim then onend-without-final then restart keeps flushed text", async () => {
  const transcripts = [];
  const { instances, timers, handle } = fakeSpeechHarness({
    capture: {
      onTranscript(info) {
        transcripts.push(info);
      },
    },
    onStart(rec) {
      queueMicrotask(() => {
        if (rec.id === 1) {
          rec.onresult?.({
            resultIndex: 0,
            results: [{ 0: { transcript: "週末は" }, isFinal: false, length: 1 }],
          });
          rec.onend?.();
        }
      });
    },
  });
  await Promise.resolve();
  timers.shift()?.();
  await Promise.resolve();
  await handle.stop();
  const stored = transcripts.filter((entry) => !entry.interim).map((entry) => entry.text).join("");
  assert.match(stored, /週末は/);
});

test("version mismatch shows banner callback, match does not", async () => {
  let banner = 0;
  const checker = createVersionChecker({
    buildSha: "abc1234",
    throttleMs: 0,
    fetch: async () => ({
      ok: true,
      json: async () => ({ sha: "def5678" }),
    }),
    onBanner: () => { banner += 1; },
  });
  const miss = await checker.check();
  assert.equal(miss.mismatch, true);
  assert.equal(banner, 1);
  const checker2 = createVersionChecker({
    buildSha: "abc1234",
    throttleMs: 0,
    fetch: async () => ({
      ok: true,
      json: async () => ({ sha: "abc1234" }),
    }),
    onBanner: () => { banner += 1; },
  });
  const hit = await checker2.check();
  assert.equal(hit.mismatch, false);
  assert.equal(banner, 1);
  assert.equal(versionMismatch("x", "y"), true);
  assert.equal(versionMismatch("same", "same"), false);
});

test("session recognition alert keeps message and code", () => {
  const alert = sessionRecognitionAlert({
    recognitionError: "음성 인식이 반복해서 끊겼습니다. (코드: restart)",
    recognitionErrorCode: "restart",
  });
  assert.ok(alert);
  assert.match(alert.message, /restart/);
  assert.equal(alert.code, "restart");
  assert.ok(formatRecognitionDiagnostics({
    sessionCount: 2,
    restartCount: 1,
    resultEventCount: 4,
    finalCharCount: 3,
    interimCharCount: 5,
    abortedCount: 0,
    noSpeechCount: 0,
    lastErrorCode: "aborted",
    lastEvent: { interim: true, full: false, flush: false, recognitionSession: false, resultIndex: 0, textLen: 2 },
    userAgentShort: "Android Chrome",
    buildSha: "abc1234",
  }).includes("ua=Android Chrome"));
});

test("openStream runs only after onaudiostart", async () => {
  let opened = false;
  let allowRecorder = false;
  class FakeRecorder {
    constructor() {
      this.state = "inactive";
    }
    start() {
      assert.equal(allowRecorder, true);
      this.state = "recording";
    }
    stop() {
      this.onstop?.();
    }
    static isTypeSupported() {
      return true;
    }
  }
  const { instances, handle } = fakeSpeechHarness({
    capture: {
      openStream: async () => {
        opened = true;
        return { getTracks: () => [{ stop() {}, label: "BT Headset" }] };
      },
      stream: null,
      MediaRecorder: FakeRecorder,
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
      onAudioReady: () => {
        allowRecorder = true;
      },
    },
    onStart(rec) {
      queueMicrotask(() => rec.onaudiostart?.());
    },
  });
  assert.equal(opened, false);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(opened, true);
  await handle.stop();
  assert.equal(instances.length, 1);
});

test("audio-capture triggers SR-only retry", async () => {
  const errors = [];
  let opens = 0;
  const { instances, timers, handle } = fakeSpeechHarness({
    capture: {
      openStream: async () => {
        opens += 1;
        return { getTracks: () => [{ stop() {}, label: "mic" }] };
      },
      onError: (error) => errors.push(error),
    },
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
  assert.ok(instances.length >= 1);
  const stopped = await handle.stop();
  assert.equal(stopped.recognitionDiagnostics?.srOnlyRetry, true);
  assert.ok(opens <= 1);
});

test("android capture skips WebAudio level metering", async () => {
  let levelFn = null;
  const { handle } = fakeSpeechHarness({
    capture: {
      userAgent: "Mozilla/5.0 (Linux; Android 13; SM-S928B) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36",
      stream: { getTracks: () => [{ stop() {}, label: "Speakerphone" }] },
      onLevel: (sample) => levelFn?.(sample),
    },
    onStart(rec) {
      queueMicrotask(() => rec.onaudiostart?.());
    },
  });
  await Promise.resolve();
  assert.equal(levelFn, null);
  const stopped = await handle.stop();
  assert.equal(stopped.recognitionDiagnostics?.webAudioSkipped, true);
  assert.equal(stopped.levels.length, 0);
});

test("fallback timeout opens consumers when onaudiostart never fires", async () => {
  let opened = false;
  let clock = 0;
  const { timers, handle } = fakeSpeechHarness({
    suppressAudioStart: true,
    now: () => clock,
    capture: {
      stream: null,
      openStream: async () => {
        opened = true;
        return { getTracks: () => [{ stop() {}, label: "mic" }] };
      },
    },
    onStart() {},
  });
  await Promise.resolve();
  assert.equal(opened, false);
  assert.ok(timers.length > 0);
  clock = AUDIO_START_FALLBACK_MS + 10;
  const fallbackTimers = timers.filter(Boolean);
  for (const fn of fallbackTimers) fn();
  await Promise.resolve();
  await Promise.resolve();
  if (!opened) {
    clock = AUDIO_START_FALLBACK_MS + 100;
    for (const fn of timers) fn();
    await Promise.resolve();
  }
  assert.equal(opened, true);
  const stopped = await handle.stop();
  assert.equal(stopped.recognitionDiagnostics?.audioReadySource, "fallback");
});

test("countdown waits for resumeRecording before the answer beep", () => {
  const timing = { prep_sec: 2, answer_sec: 10 };
  const prepDone = advanceTimer(initialTimer(timing, { waitForAudio: true }), 2000, timing, {
    waitForAudio: true,
  });
  assert.equal(prepDone.state.phase, "warming");
  assert.deepEqual(prepDone.events, []);
  const tones = [];
  const timer = createCountdown({
    timing: { prep_sec: 0, answer_sec: 10 },
    waitForAudio: true,
    beep: () => tones.push("beep"),
    now: () => 0,
    schedule: () => 1,
    cancel: () => {},
    onChange() {},
  });
  timer.start();
  assert.equal(timer.getState().phase, "warming");
  assert.deepEqual(tones, []);
  assert.equal(timer.resumeRecording(), true);
  assert.equal(timer.getState().phase, "recording");
  assert.deepEqual(tones, ["beep"]);
});