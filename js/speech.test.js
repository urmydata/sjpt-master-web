import assert from "node:assert/strict";
import test from "node:test";
import {
  CALIBRATION_SKIP_MS,
  LONG_PAUSE_MS,
  RECOGNITION_END_TIMEOUT_MS,
  SILENCE_THRESHOLD_CAP,
  ambientRecordingHint,
  appendRecognitionFinal,
  calibrateSilenceThreshold,
  createFillerTally,
  createRecognitionTranscriptState,
  detectSilence,
  findFillers,
  micDeniedHelp,
  micUnavailableHelp,
  pickJapaneseVoice,
  recognitionErrorHelp,
  recognitionFinalDelta,
  recognitionNetworkHelp,
  rmsFromTimeDomain,
  silenceFromLevels,
  speakJapanese,
  startCapture,
} from "./speech.js";

test("a denied microphone explains how to allow it in Chrome", () => {
  const help = micDeniedHelp();
  assert.match(help, /마이크/);
  assert.match(help, /Chrome/);
  assert.match(help, /허용/);
  assert.match(help, /새로고침/);
  assert.equal(micUnavailableHelp().includes("자물쇠"), false);
  assert.match(micUnavailableHelp(), /마이크가 연결/);
});

test("Japanese voice preference is Google 日本語, then Kyoko, then Ichiro", () => {
  const voices = [
    { name: "Ichiro", lang: "ja-JP" },
    { name: "Google US English", lang: "en-US" },
    { name: "Kyoko", lang: "ja-JP" },
    { name: "Google 日本語", lang: "ja-JP" },
  ];
  assert.equal(pickJapaneseVoice(voices).name, "Google 日本語");
  assert.equal(pickJapaneseVoice(voices.slice(0, 3)).name, "Kyoko");
  assert.equal(pickJapaneseVoice([voices[0], voices[1]]).name, "Ichiro");
  assert.equal(pickJapaneseVoice([voices[1]]), null);
});

test("startCapture without a stream throws", () => {
  assert.throws(() => startCapture(), /startCapture/);
});

test("filler scan keeps elongated あの and ignores the determiner", () => {
  assert.deepEqual(findFillers("えーと、まあ、図書館です。"), ["えーと", "まあ"]);
  assert.deepEqual(findFillers("あのう、うーん"), ["あのう", "うーん"]);
  assert.deepEqual(findFillers("あの人は学生です。"), []);
  assert.deepEqual(findFillers("ええと、んー、えー"), ["ええと", "んー", "えー"]);
  assert.deepEqual(findFillers("まあまあです"), []);
  const tally = createFillerTally();
  tally.pushInterim("えーと");
  tally.pushInterim("えーと");
  tally.pushInterim("えーと、あのー");
  tally.pushFinal("えーと、図書館です。");
  assert.deepEqual(tally.list(), ["あのー", "えーと"]);
});

test("silence of 2.5s or more is counted from levels, otherwise from recognition gaps", () => {
  assert.equal(LONG_PAUSE_MS, 2500);
  const spoken = silenceFromLevels([
    { rms: 0.2, at: 0 },
    { rms: 0.001, at: 200 },
    { rms: 0.001, at: 2900 },
    { rms: 0.2, at: 3000 },
  ]);
  assert.equal(spoken.longPauses, 1);
  assert.ok(spoken.pauseMs[0] >= 2500);
  const brief = silenceFromLevels([
    { rms: 0.2, at: 0 },
    { rms: 0, at: 100 },
    { rms: 0.2, at: 2000 },
  ]);
  assert.equal(brief.longPauses, 0);
  const fromMarks = detectSilence({ levels: [], speechMarks: [0, 1000, 5000], endAt: 8000 });
  assert.deepEqual(fromMarks.pauseMs, [4000]);
  const levelsWin = detectSilence({
    levels: [
      { rms: 0.4, at: 0 },
      { rms: 0.4, at: 5000 },
    ],
    speechMarks: [0, 5000],
    endAt: 5000,
  });
  assert.equal(levelsWin.longPauses, 0);
  assert.deepEqual(detectSilence({}), { longPauses: 0, pauseMs: [] });
});

test("noise calibration lifts the silence threshold above a loud floor", () => {
  const levels = [
    { rms: 0.03, at: 0 },
    { rms: 0.031, at: 100 },
    { rms: 0.032, at: 200 },
    { rms: 0.25, at: 250 },
    { rms: 0.005, at: 500 },
    { rms: 0.005, at: 3500 },
    { rms: 0.25, at: 4000 },
  ];
  const threshold = calibrateSilenceThreshold(levels);
  assert.ok(threshold > 0.02);
  const pauses = detectSilence({ levels, speechMarks: [250, 4000], endAt: 6000 });
  assert.equal(pauses.longPauses, 1);
  assert.ok(pauses.pauseMs[0] >= LONG_PAUSE_MS - 600);
});

test("trailing silence at the end of an answer is not penalized", () => {
  const levels = [
    { rms: 0.2, at: 0 },
    { rms: 0.001, at: 1000 },
    { rms: 0.001, at: 5000 },
  ];
  const pauses = silenceFromLevels(levels);
  assert.equal(pauses.longPauses, 0);
});

test("cumulative Android finals append only the new suffix", () => {
  let state = recognitionFinalDelta("", "", "私は");
  assert.equal(state.delta, "私は");
  state = recognitionFinalDelta(state.committed, state.lastCumulative, "私は学生です");
  assert.equal(state.delta, "学生です");
  assert.equal(state.committed, "私は学生です");
  state = recognitionFinalDelta(state.committed, state.lastCumulative, "はい");
  assert.equal(state.delta, "はい");
  assert.equal(state.committed, "私は学生ですはい");
});

test("time-domain silence sits near the midpoint", () => {
  assert.equal(rmsFromTimeDomain(new Uint8Array(8).fill(128)), 0);
  assert.ok(rmsFromTimeDomain(new Uint8Array(8).fill(200)) > 0.02);
});

test("recognition network failures explain that Chrome needs a connection", () => {
  const help = recognitionNetworkHelp();
  assert.match(help, /인터넷/);
  assert.match(help, /Chrome/);
  assert.match(recognitionErrorHelp("network"), /인터넷/);
  assert.equal(recognitionErrorHelp("not-allowed"), micDeniedHelp());
  assert.match(recognitionErrorHelp("audio-capture"), /음성 인식/);
  assert.equal(recognitionErrorHelp("audio-capture").includes("자물쇠"), false);
  assert.notEqual(recognitionErrorHelp("audio-capture"), micUnavailableHelp());
});

test("speakJapanese uses the Japanese voice and still resolves if playback never ends", async () => {
  const previous = globalThis.speechSynthesis;
  const previousUtterance = globalThis.SpeechSynthesisUtterance;
  globalThis.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  const spoken = [];
  globalThis.speechSynthesis = {
    getVoices() {
      return [
        { name: "Kyoko", lang: "ja-JP" },
        { name: "Google 日本語", lang: "ja-JP" },
      ];
    },
    cancel() {},
    speak(utter) {
      spoken.push(utter);
      utter.onend();
    },
  };
  try {
    await speakJapanese("これはテストです。", 0.75);
    assert.equal(spoken[0].lang, "ja-JP");
    assert.equal(spoken[0].rate, 0.75);
    assert.equal(spoken[0].voice.name, "Google 日本語");

    globalThis.speechSynthesis.speak = (utter) => {
      spoken.push(utter);
    };
    const originalTimeout = globalThis.setTimeout;
    globalThis.setTimeout = (fn) => {
      fn();
      return 1;
    };
    try {
      await speakJapanese("あいう", 1);
    } finally {
      globalThis.setTimeout = originalTimeout;
    }
    assert.equal(spoken.at(-1).rate, 1);
  } finally {
    if (previous === undefined) delete globalThis.speechSynthesis;
    else globalThis.speechSynthesis = previous;
    if (previousUtterance === undefined) delete globalThis.SpeechSynthesisUtterance;
    else globalThis.SpeechSynthesisUtterance = previousUtterance;
  }
});

test("capture runs ja-JP recognition with interim text and records the stream", async () => {
  const instances = [];
  class FakeRecognition {
    constructor() {
      this.lang = "";
      this.interimResults = false;
      this.continuous = false;
    }
    start() {
      instances.push(this);
    }
    stop() {
      this.stopped = true;
      this.onend?.();
    }
    abort() {
      this.aborted = true;
      this.onend?.();
    }
  }
  class FakeRecorder {
    constructor(stream, opts = {}) {
      this.stream = stream;
      this.mimeType = opts.mimeType || "audio/webm";
      this.state = "inactive";
    }
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["audio"], { type: this.mimeType }) });
      this.onstop?.();
    }
    static isTypeSupported(type) {
      return type === "audio/webm";
    }
  }
  const transcripts = [];
  const levels = [];
  const jobs = [];
  let sampleValue = 128;
  class FakeAudio {
    resume() {
      return Promise.resolve();
    }
    createMediaStreamSource() {
      return { connect() {} };
    }
    createAnalyser() {
      return {
        fftSize: 2048,
        getByteTimeDomainData(buffer) {
          buffer.fill(sampleValue);
        },
      };
    }
    close() {}
  }
  const handle = startCapture({
    stream: { id: "mic" },
    SpeechRecognition: FakeRecognition,
    MediaRecorder: FakeRecorder,
    AudioContext: FakeAudio,
    scheduleLevel(fn) {
      jobs.push(fn);
      return jobs.length;
    },
    cancelLevel() {},
    onTranscript(info) {
      transcripts.push(info);
    },
    onLevel(sample) {
      levels.push(sample);
    },
  });
  assert.equal(instances.length, 1);
  assert.equal(instances[0].lang, "ja-JP");
  assert.equal(instances[0].interimResults, true);
  assert.equal(instances[0].continuous, true);
  instances[0].onresult({
    resultIndex: 0,
    results: [{ 0: { transcript: "えーと" }, isFinal: false, length: 1 }],
  });
  instances[0].onresult({
    resultIndex: 0,
    results: [{ 0: { transcript: "図書館です。" }, isFinal: true, length: 1 }],
  });
  assert.deepEqual(transcripts, [
    { text: "えーと", interim: true },
    { text: "図書館です。", interim: false },
  ]);
  sampleValue = 200;
  jobs.shift()();
  assert.equal(levels.length, 1);
  assert.ok(levels[0].rms > 0.02);
  assert.equal(typeof levels[0].at, "number");
  const stopped = await handle.stop();
  assert.equal(instances[0].stopped, true);
  assert.equal(stopped.blob.size > 0, true);
  assert.ok(stopped.elapsedMs >= 0);
  assert.equal(stopped.levels.length, 1);
  assert.equal(instances.length, 1);
});

test("stop() awaits onend and keeps interim text when Chrome has not finalized", async () => {
  const instances = [];
  class FakeRecognition {
    constructor() {
      this.listeners = {};
    }
    start() {
      instances.push(this);
    }
    stop() {
      this.stopped = true;
      queueMicrotask(() => this.onend?.());
    }
  }
  class FakeRecorder {
    constructor() {
      this.state = "recording";
      this.mimeType = "audio/webm";
    }
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["x"], { type: this.mimeType }) });
      this.onstop?.();
    }
    static isTypeSupported(type) {
      return type === "audio/webm";
    }
  }
  const transcripts = [];
  const handle = startCapture({
    stream: { id: "mic" },
    SpeechRecognition: FakeRecognition,
    MediaRecorder: FakeRecorder,
    AudioContext: class {
      resume() {
        return Promise.resolve();
      }
      createMediaStreamSource() {
        return { connect() {} };
      }
      createAnalyser() {
        return { fftSize: 2048, getByteTimeDomainData() {} };
      }
      close() {}
    },
    scheduleLevel() {
      return 0;
    },
    cancelLevel() {},
    onTranscript(info) {
      transcripts.push(info);
    },
  });
  instances[0].onresult({
    resultIndex: 0,
    results: [{ 0: { transcript: "七秒で止めた続き" }, isFinal: false, length: 1 }],
  });
  const stopped = await handle.stop();
  assert.equal(instances[0].stopped, true);
  assert.ok(stopped.blob);
  assert.deepEqual(
    transcripts.filter((entry) => !entry.interim).map((entry) => entry.text),
    ["七秒で止めた続き"],
  );
  assert.ok(RECOGNITION_END_TIMEOUT_MS >= 1000);
});

function jitterLevel(base, at, spread = 0.3) {
  const factor = 1 + (Math.sin(at / 97) * spread);
  return { rms: base * factor, at };
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gaussian via Box–Muller (mulberry32-driven, not the reviewer's LCG model). */
function gaussianFrom(rand) {
  const u1 = Math.max(rand(), 1e-9);
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Syllable on/off envelope with lead-in, optional scripted pauses, and frame jitter.
 * @param {{ seed: number, fps: number, noise: number, amp: number, pauseWindows: number[][], durationMs?: number }} spec
 */
function syllableEnvelopeLevels(spec) {
  const rand = mulberry32(spec.seed);
  const durationMs = spec.durationMs ?? 22000;
  const pauseWindows = [...spec.pauseWindows].sort((a, b) => a[0] - b[0]);
  const leadInEnd = 400 + rand() * 300;
  let at = 0;
  let onPhase = false;
  let phaseUntil = 0;
  let pauseIdx = 0;
  const levels = [];
  while (at < durationMs) {
    const dt = (1000 / spec.fps) * (0.8 + rand() * 0.4);
    at += dt;
    while (pauseIdx < pauseWindows.length && at > pauseWindows[pauseIdx][1]) pauseIdx += 1;
    const pw = pauseWindows[pauseIdx];
    const inPause = pw && at >= pw[0] && at <= pw[1];
    let base;
    if (inPause) {
      levels.push({
        rms: Math.max(0.0005, spec.noise * (0.94 + rand() * 0.08)),
        at: Math.round(at),
      });
      continue;
    }
    if (at <= leadInEnd) {
      base = spec.noise * (0.9 + rand() * 0.35);
    } else {
      if (phaseUntil === 0) {
        onPhase = true;
        phaseUntil = at + 80 + rand() * 250;
      } else if (at >= phaseUntil) {
        onPhase = !onPhase;
        phaseUntil = at + (onPhase ? 80 + rand() * 250 : 40 + rand() * 220);
      }
      if (onPhase) {
        const wordGain = 0.5 + rand() * 0.8;
        base = spec.amp * wordGain;
      } else {
        base = spec.noise * (1 + rand()) + 0.05 * spec.amp * rand();
      }
    }
    const rms = Math.max(0.0005, base * (1 + gaussianFrom(rand) * 0.25));
    levels.push({ rms, at: Math.round(at) });
  }
  return levels;
}

/** @param {{ seed: number, fps: number, noise: number, amp: number, pauses: number[][], durationMs?: number }} spec */
function speechDynamicsFixture(spec) {
  return syllableEnvelopeLevels({
    seed: spec.seed ^ 0x9e3779b9,
    fps: spec.fps,
    noise: spec.noise,
    amp: spec.amp,
    pauseWindows: spec.pauses,
    durationMs: spec.durationMs,
  });
}

function bobPauseFixture(seed = 42) {
  const rand = mulberry32(seed);
  const levels = [];
  const step = 1000 / 60;
  for (let at = 0; at <= 15000; at += step) {
    let base = at <= 600 || (at >= 6000 && at <= 9500) ? 0.03 : 0.15;
    levels.push({ rms: base * (0.7 + rand() * 0.6), at });
  }
  return levels;
}

function seededPauseFixture(seed, noise, speech, pauseMs = 3500, endMs = 15000) {
  const rand = mulberry32(seed);
  const step = 1000 / 60;
  const pauseStart = 6000;
  const pauseEnd = pauseStart + pauseMs;
  const levels = [];
  for (let at = 0; at <= endMs; at += step) {
    const inPause = at >= pauseStart && at <= pauseEnd;
    const inCal = at <= 600;
    const base = inPause || inCal ? noise : speech;
    const spread = inPause || inCal ? [0.5, 1] : [0.8, 1.05];
    levels.push({ rms: base * (spread[0] + rand() * (spread[1] - spread[0])), at });
  }
  return levels;
}

function continuousSpeechDynamics(seed, durationMs = 20000) {
  const rand = mulberry32(seed);
  const step = 1000 / 60;
  const noise = 0.028;
  const speech = 0.17;
  const levels = [];
  let nextDip = 900;
  let dipUntil = 0;
  for (let at = 0; at <= durationMs; at += step) {
    let base = speech;
    if (at <= 600) base = noise;
    else if (at >= nextDip) {
      if (!dipUntil) dipUntil = at + 150 + rand() * 150;
      if (at <= dipUntil) base = noise * (1 + rand() * 0.35);
      else {
        nextDip = at + 280 + rand() * 420;
        dipUntil = 0;
      }
    }
    levels.push({ rms: base * (0.3 + rand() * 1.2), at });
  }
  return levels;
}

test("desktop finals at new indices keep repeated short phrases", () => {
  let state = createRecognitionTranscriptState();
  const desktop = { userAgent: "Mozilla/5.0 (Macintosh)" };
  for (const [index, piece] of ["はい。", "はい。", "そうです。"].entries()) {
    const step = appendRecognitionFinal(state, piece, index, desktop);
    state = step.state;
  }
  assert.equal(state.committed, "はい。はい。そうです。");
  state = createRecognitionTranscriptState();
  for (const [index, piece] of ["そうです", "そうですね"].entries()) {
    state = appendRecognitionFinal(state, piece, index, desktop).state;
  }
  assert.equal(state.committed, "そうですそうですね");
});

test("recognition session reset prevents cross-session dedupe", async () => {
  const transcripts = [];
  const instances = [];
  class FakeRecognition {
    constructor() {
      instances.push(this);
    }
    start() {
      queueMicrotask(() => {
        this.onresult?.({
          resultIndex: 0,
          results: [{ 0: { transcript: "はい" }, isFinal: true, length: 1 }],
        });
        if (instances.length === 1) this.onend?.();
      });
    }
    stop() {
      this.onend?.();
    }
    abort() {
      this.onend?.();
    }
  }
  class FakeRecorder {
    constructor() {
      this.state = "recording";
      this.mimeType = "audio/webm";
    }
    start() {}
    stop() {
      this.state = "inactive";
      this.onstop?.();
    }
  }
  const timers = [];
  const handle = startCapture({
    stream: { id: "mic" },
    SpeechRecognition: FakeRecognition,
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
    scheduleLevel() {
      return 0;
    },
    cancelLevel() {},
    setTimeout(fn) {
      timers.push(fn);
      return timers.length;
    },
    clearTimeout() {},
    onTranscript(info) {
      if (!info.interim) transcripts.push(info.text);
    },
  });
  await Promise.resolve();
  assert.deepEqual(transcripts, ["はい"]);
  instances[0].onend();
  timers.shift()();
  instances[1].start();
  await Promise.resolve();
  assert.deepEqual(transcripts, ["はい", "はい"]);
  await handle.stop();
});

test("android keeps genuine phrase repeats while merging short boundary overlap", () => {
  const android = { userAgent: "Mozilla/5.0 (Linux; Android 13)" };
  let state = createRecognitionTranscriptState();
  state = appendRecognitionFinal(state, "食べます", 0, android).state;
  state = appendRecognitionFinal(state, "べます趣味", 1, android).state;
  assert.equal(state.committed, "食べます趣味");

  state = createRecognitionTranscriptState();
  state = appendRecognitionFinal(state, "はい", 0, android).state;
  state = appendRecognitionFinal(state, "はい", 1, android).state;
  assert.equal(state.committed, "はいはい");
});

test("android cumulative finals merge revisions, overlaps, and NFKC width", () => {
  const android = { userAgent: "Mozilla/5.0 (Linux; Android 13)" };
  let state = createRecognitionTranscriptState();
  for (const piece of ["今日は天気が", "今日の天気がいいです"]) {
    const index = state.seenIndices.size;
    state = appendRecognitionFinal(state, piece, index, android).state;
  }
  assert.equal(state.committed, "今日の天気がいいです");

  state = createRecognitionTranscriptState();
  for (const piece of ["私は学生です", "学生です趣味は旅行です"]) {
    const index = state.seenIndices.size;
    state = appendRecognitionFinal(state, piece, index, android).state;
  }
  assert.equal(state.committed, "私は学生です趣味は旅行です");

  state = createRecognitionTranscriptState();
  for (const piece of ["ＳＮＳを", "SNSを使います"]) {
    const index = state.seenIndices.size;
    state = appendRecognitionFinal(state, piece, index, android).state;
  }
  assert.equal(state.committed, "SNSを使います");
});

test("jittery calibration still detects a mid-answer pause", () => {
  const levels = [];
  for (let at = 0; at <= 600; at += 1000 / 60) levels.push(jitterLevel(0.03, at));
  for (let at = 1000; at <= 9000; at += 1000 / 60) levels.push(jitterLevel(0.18, at));
  for (let at = 12000; at <= 16000; at += 1000 / 60) levels.push({ rms: 0.004, at });
  for (let at = 16100; at <= 20000; at += 1000 / 60) levels.push(jitterLevel(0.18, at));
  const threshold = calibrateSilenceThreshold(levels);
  assert.ok(threshold > 0.0324);
  const pauses = detectSilence({ levels, endAt: 20000 });
  assert.equal(pauses.longPauses, 1);
  assert.ok(pauses.pauseMs[0] >= LONG_PAUSE_MS - 500);
});

const PAUSE_TOLERANCE_MS = 450;

function scriptedPausesForSeed(seed, rand) {
  const count = seed % 3;
  const pauses = [];
  let cursor = 2800 + rand() * 1200;
  for (let i = 0; i < count; i += 1) {
    const gap = 2200 + rand() * 3500;
    const duration = 2700 + rand() * 2500;
    cursor += gap;
    pauses.push([Math.round(cursor), Math.round(cursor + duration)]);
    cursor += duration;
  }
  return pauses;
}

function scorePauseEnvelopeGrid(spec) {
  let hits = 0;
  const misses = [];
  for (let seed = 0; seed < 250; seed += 1) {
    const rand = mulberry32(seed + spec.randSalt);
    const noise = spec.noise(rand);
    const amp = spec.amp(rand, noise);
    const fps = spec.fpss[seed % spec.fpss.length];
    const pauseWindows = scriptedPausesForSeed(seed, rand);
    const levels = syllableEnvelopeLevels({
      seed: seed + spec.levelSalt,
      fps,
      noise,
      amp,
      pauseWindows,
    });
    const expected = pauseWindows.map(([start, end]) => end - start).filter((ms) => ms >= LONG_PAUSE_MS);
    const got = detectSilence({ levels, endAt: 22000 });
    const countOk = got.longPauses === expected.length;
    if (countOk) {
      hits += 1;
      continue;
    }
    misses.push({ seed, expected: expected.length, got: got.longPauses, pauseMs: got.pauseMs });
  }
  return { hits, misses };
}

test("independent envelope: wide noise and fps grid", { timeout: 180_000 }, () => {
  const { hits, misses } = scorePauseEnvelopeGrid({
    randSalt: 71_001,
    levelSalt: 9001,
    fpss: [24, 30, 45, 60],
    noise: (rand) => 0.002 + rand() * 0.06,
    amp: (rand, noise) => Math.max(4 * noise, 0.06 + rand() * 0.3),
  });
  assert.ok(
    hits >= 200,
    `wide pause count ${hits}/250; sample misses: ${JSON.stringify(misses.slice(0, 3))}`,
  );
});

test("independent envelope: quiet rooms match main-line recall", { timeout: 180_000 }, () => {
  const { hits, misses } = scorePauseEnvelopeGrid({
    randSalt: 331_009,
    levelSalt: 42_042,
    fpss: [30, 60],
    noise: (rand) => 0.005 + rand() * 0.001,
    amp: (rand) => 0.06 + rand() * 0.27,
  });
  assert.ok(
    hits >= 245,
    `quiet pause count ${hits}/250; sample misses: ${JSON.stringify(misses.slice(0, 3))}`,
  );
});

test("independent envelope: speech-only clips report zero long pauses", { timeout: 60_000 }, () => {
  const fpss = [24, 30, 45, 60];
  for (let seed = 0; seed < 250; seed += 1) {
    const rand = mulberry32(seed + 55_555);
    const noise = 0.002 + rand() * 0.06;
    const amp = Math.max(4 * noise, 0.06 + rand() * 0.3);
    const fps = fpss[seed % fpss.length];
    const levels = syllableEnvelopeLevels({ seed: seed + 17, fps, noise, amp, pauseWindows: [] });
    const got = detectSilence({ levels, endAt: 22000 });
    assert.equal(got.longPauses, 0, `seed=${seed} noise=${noise} reported ${got.pauseMs}`);
  }
});

test("Bob pause fixture stays near true duration", () => {
  const levels = bobPauseFixture(42);
  const pauses = detectSilence({ levels, endAt: 15000 });
  assert.equal(pauses.longPauses, 1);
  assert.ok(Math.abs(pauses.pauseMs[0] - 3500) <= 300);
});

test("seeded random pauses stay within 300ms across noise and speech mixes", () => {
  const noises = [0.005, 0.03, 0.05, 0.08];
  const speeches = [0.08, 0.12, 0.15, 0.2, 0.25];
  let seed = 9107;
  for (const noise of noises) {
    for (const speech of speeches) {
      if (speech < noise * 2) continue;
      const levels = seededPauseFixture(seed, noise, speech);
      seed += 17;
      const pauses = detectSilence({ levels, endAt: 15000 });
      assert.equal(pauses.longPauses, 1, `noise=${noise} speech=${speech}`);
      assert.ok(
        Math.abs(pauses.pauseMs[0] - 3500) <= 300,
        `noise=${noise} speech=${speech} got ${pauses.pauseMs[0]}`,
      );
    }
  }
});

test("continuous speech dynamics do not invent long pauses", () => {
  for (let seed = 4400; seed < 4420; seed += 1) {
    const levels = continuousSpeechDynamics(seed);
    const pauses = detectSilence({ levels, endAt: 20000 });
    assert.equal(pauses.longPauses, 0, `seed ${seed} reported ${pauses.pauseMs}`);
  }
});

test("background chatter lets a sustained level drop count as a pause", () => {
  const levels = [];
  for (let t = 0; t < 8000; t += 120) levels.push({ rms: 0.08 + Math.sin(t / 400) * 0.01, at: t });
  for (let t = 8000; t < 12500; t += 120) levels.push({ rms: 0.028 + Math.sin(t / 200) * 0.004, at: t });
  for (let t = 12500; t < 15000; t += 120) levels.push({ rms: 0.09, at: t });
  const pauses = detectSilence({ levels, endAt: 15000 });
  assert.equal(pauses.longPauses, 1);
  assert.ok(pauses.pauseMs[0] >= LONG_PAUSE_MS - 700);
});

test("start beep echo cannot push the calibrated threshold too high", () => {
  const levels = [{ rms: 0.42, at: 50 }, { rms: 0.38, at: 120 }, { rms: 0.03, at: 250 }];
  for (let at = 300; at <= 700; at += 40) levels.push(jitterLevel(0.03, at));
  const threshold = calibrateSilenceThreshold(levels);
  assert.ok(threshold <= SILENCE_THRESHOLD_CAP + 1e-9);
  assert.ok(threshold < 0.4);
  assert.ok(CALIBRATION_SKIP_MS >= 150);
});

test("glued distinctive fillers are counted without false positives", () => {
  assert.deepEqual(findFillers("えーと私は"), ["えーと"]);
  assert.deepEqual(findFillers("私はえーと"), ["えーと"]);
  assert.deepEqual(findFillers("えーとあのーすみません"), ["えーと", "あのー"]);
  assert.deepEqual(findFillers("あのーすみません"), ["あのー"]);
  assert.deepEqual(findFillers("えー本当ですか"), ["えー"]);
  assert.deepEqual(findFillers("まあまあです"), []);
  assert.deepEqual(findFillers("あの人は"), []);
  assert.deepEqual(findFillers("その本"), []);
  assert.deepEqual(findFillers("そのうち"), []);
  assert.deepEqual(findFillers("そのうえ"), []);
  assert.deepEqual(findFillers("あのうち"), []);
  assert.deepEqual(findFillers("ケーキ"), []);
  assert.deepEqual(findFillers("えいが"), []);
  assert.deepEqual(findFillers("えき"), []);
});

test("ambient recording hint is Korean and concise for narrow viewports", () => {
  const hint = ambientRecordingHint();
  assert.match(hint, /주변 대화/);
  assert.match(hint, /조용한/);
  assert.ok(hint.length < 80);
});

test("recognition restarts after an early end, and a network error does not", async () => {
  const timers = [];
  function install(onError) {
    const instances = [];
    class FakeRecognition {
      start() {
        instances.push(this);
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    class FakeRecorder {
      constructor() {
        this.state = "inactive";
        this.mimeType = "audio/webm";
      }
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        this.onstop?.();
      }
    }
    const handle = startCapture({
      stream: { id: "mic" },
      SpeechRecognition: FakeRecognition,
      MediaRecorder: FakeRecorder,
      AudioContext: class {
        resume() {
          return Promise.resolve();
        }
        createMediaStreamSource() {
          return { connect() {} };
        }
        createAnalyser() {
          return { fftSize: 2048, getByteTimeDomainData() {} };
        }
        close() {}
      },
      scheduleLevel() {
        return 0;
      },
      cancelLevel() {},
      setTimeout(fn) {
        timers.push(fn);
        return timers.length;
      },
      clearTimeout() {},
      onError,
    });
    return { instances, handle };
  }

  const restarted = install();
  assert.equal(restarted.instances.length, 1);
  restarted.instances[0].onend();
  assert.equal(timers.length, 1);
  timers.shift()();
  assert.equal(restarted.instances.length, 2);

  const errors = [];
  const timersBefore = timers.length;
  const networked = install((error) => errors.push(error));
  networked.instances[0].onerror({ error: "network" });
  networked.instances[0].onend();
  assert.equal(timers.length, timersBefore);
  assert.equal(errors[0].type, "network");
  assert.match(errors[0].message, /인터넷/);
  await networked.handle.stop();
});
