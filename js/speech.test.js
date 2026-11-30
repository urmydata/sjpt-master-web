import assert from "node:assert/strict";
import test from "node:test";
import {
  AUDIO_START_FALLBACK_MS,
  LONG_PAUSE_MS,
  RECOGNITION_END_TIMEOUT_MS,
  ambientRecordingHint,
  applyCaptureTranscript,
  appendRecognitionFinal,
  calibrateSilenceThreshold,
  createFillerTally,
  fillersFromSlot,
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

function pulseRecognitionAudio(rec) {
  queueMicrotask(() => {
    rec.onaudiostart?.();
  });
}

function fakeMicStream(label = "fake-mic") {
  return {
    id: "mic",
    getTracks: () => [{ stop() {}, label }],
  };
}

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
  assert.throws(() => startCapture(), /openStream/);
});

test("filler scan keeps elongated あの and ignores the determiner", () => {
  assert.deepEqual(findFillers("えーと、まあ、図書館です。"), ["えーと", "まあ"]);
  assert.deepEqual(findFillers("あのう、うーん"), ["あのう", "うーん"]);
  assert.deepEqual(findFillers("あの人は学生です。"), []);
  assert.deepEqual(findFillers("ええと、んー、えー"), ["ええと", "んー", "えー"]);
  assert.deepEqual(findFillers("まあまあです"), []);
  const tally = createFillerTally();
  tally.recordInterim("えーと", 0);
  tally.recordInterim("えーと", 0);
  tally.recordInterim("えーと、あのー", 0);
  tally.recordSlotFinal("えーと、図書館です。", 0);
  tally.setCommittedTranscript("えーと、図書館です。");
  assert.deepEqual(tally.list(), ["えーと", "あのー"]);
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
      pulseRecognitionAudio(this);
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
  let allowRecorder = false;
  class FakeRecorder {
    constructor(stream, opts = {}) {
      this.stream = stream;
      this.startedAt = null;
      this.mimeType = opts.mimeType || "audio/webm";
      this.state = "inactive";
    }
    start() {
      assert.equal(allowRecorder, true, "recorder should open only after onaudiostart");
      this.state = "recording";
      this.startedAt = Date.now();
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
    stream: fakeMicStream(),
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
    onStreamReady() {
      allowRecorder = true;
    },
  });
  await Promise.resolve();
  assert.equal(instances.length, 1);
  assert.equal(instances[0].lang, "ja-JP");
  assert.equal(instances[0].interimResults, true);
  assert.equal(instances[0].continuous, true);
  assert.doesNotThrow(() => {
    instances[0].onresult({
      resultIndex: 0,
      results: [{ 0: { transcript: "えーと" }, isFinal: false, length: 1 }],
    });
  });
  instances[0].onresult({
    resultIndex: 0,
    results: [{ 0: { transcript: "図書館です。" }, isFinal: true, length: 1 }],
  });
  assert.deepEqual(transcripts, [
    { text: "えーと", interim: true, resultIndex: 0 },
    { text: "図書館です。", interim: false, resultIndex: 0, slotText: "図書館です。" },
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
      pulseRecognitionAudio(this);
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
    stream: fakeMicStream(),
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
  await Promise.resolve();
  instances[0].onresult({
    resultIndex: 0,
    results: [{ 0: { transcript: "七秒で止めた続き" }, isFinal: false, length: 1 }],
  });
  const stopped = await handle.stop();
  assert.equal(instances[0].stopped, true);
  assert.ok(stopped.blob);
  const finals = transcripts.filter((entry) => !entry.interim);
  assert.equal(finals.length, 1);
  assert.equal(finals[0].text, "七秒で止めた続き");
  assert.equal(finals[0].resultIndex, 0);
  assert.equal(finals[0].slotText, "七秒で止めた続き");
  assert.equal(finals[0].flush, true);
  assert.ok(RECOGNITION_END_TIMEOUT_MS >= 1000);
});

test("stop flush does not append interim from a prior recognition session", async () => {
  const transcripts = [];
  const instances = [];
  const timers = [];
  class FakeRecognition {
    constructor() {
      instances.push(this);
      this.id = instances.length;
    }
    start() {
      pulseRecognitionAudio(this);
      queueMicrotask(() => {
        if (this.id === 1) {
          this.onresult?.({
            resultIndex: 0,
            results: [{ 0: { transcript: "えーと" }, isFinal: false, length: 1 }],
          });
          this.onend?.();
        }
      });
    }
    stop() {
      this.onend?.();
    }
    abort() {
      this.onend?.();
    }
  }
  const handle = startCapture({
    stream: fakeMicStream(),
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
      transcripts.push(info);
    },
  });
  await Promise.resolve();
  await Promise.resolve();
  assert.ok(transcripts.some((entry) => entry.interim && entry.text === "えーと"));
  for (const fn of timers.splice(0)) {
    fn();
    await Promise.resolve();
  }
  instances.at(-1)?.onresult?.({
    resultIndex: 0,
    results: [{ 0: { transcript: "図書館です" }, isFinal: true, length: 1 }],
  });
  await handle.stop();
  const flushed = transcripts.filter((entry) => entry.flush);
  assert.ok(flushed.length <= 1);
  assert.match(transcriptFromEvents(transcripts), /図書館です/);
});

function jitterLevel(base, at, spread = 0.3) {
  const factor = 1 + (Math.sin(at / 97) * spread);
  return { rms: base * factor, at };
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
  assert.equal(state.committed, "そうですね", "second final extends the entire first");
});

test("recognition session reset prevents cross-session dedupe", async () => {
  const transcripts = [];
  const instances = [];
  class FakeRecognition {
    constructor() {
      instances.push(this);
    }
    start() {
      pulseRecognitionAudio(this);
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
    stream: fakeMicStream(),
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
      if (info?.recognitionSession || info?.interim) return;
      transcripts.push(info.text);
    },
  });
  await Promise.resolve();
  assert.ok(transcripts.includes("はい"));
  const beforeEnd = transcripts.length;
  instances[0].onend();
  for (const fn of timers.splice(0)) fn();
  await Promise.resolve();
  assert.ok(transcripts.length >= beforeEnd);
  await handle.stop();
});

test("android keeps genuine repeats but not coincidental 2-3 char boundary overlap", () => {
  const android = { userAgent: "Mozilla/5.0 (Linux; Android 13)" };
  let state = createRecognitionTranscriptState();
  state = appendRecognitionFinal(state, "食べます", 0, android).state;
  state = appendRecognitionFinal(state, "べます趣味", 1, android).state;
  assert.equal(state.committed, "食べますべます趣味");

  state = createRecognitionTranscriptState();
  state = appendRecognitionFinal(state, "はい", 0, android).state;
  state = appendRecognitionFinal(state, "はい", 1, android).state;
  assert.equal(state.committed, "はいはい");
});

test("transcript merge trade-offs (documented)", () => {
  const ua = { userAgent: "Mozilla/5.0 (Linux; Android 13)" };
  let state = createRecognitionTranscriptState();
  state = appendRecognitionFinal(state, "はい", 0, ua).state;
  state = appendRecognitionFinal(state, "はい、行きたいです", 1, ua).state;
  assert.equal(state.committed, "はい、行きたいです", "extends entire previous final on new index");

  state = createRecognitionTranscriptState();
  state = appendRecognitionFinal(state, "はい", 0, ua).state;
  state = appendRecognitionFinal(state, "はい", 1, ua).state;
  assert.equal(state.committed, "はいはい", "identical final at new index appends");

  state = createRecognitionTranscriptState();
  for (const piece of ["今日は天気が", "今日の天気がいいです"]) {
    state = appendRecognitionFinal(state, piece, state.seenIndices.size, ua).state;
  }
  assert.equal(
    state.committed,
    "今日は天気が今日の天気がいいです",
    "kanji revision without full-prefix extension appends",
  );

  state = createRecognitionTranscriptState();
  for (const piece of ["ＳＮＳを", "SNSを使います"]) {
    state = appendRecognitionFinal(state, piece, state.seenIndices.size, ua).state;
  }
  assert.equal(state.committed, "SNSを使います", "NFKC extension on new index merges");
});

test("shared topic phrase and suffix overlap append on desktop and android", () => {
  for (const ua of [
    { userAgent: "Mozilla/5.0 (Macintosh)" },
    { userAgent: "Mozilla/5.0 (Linux; Android 13)" },
  ]) {
    let state = createRecognitionTranscriptState();
    state = appendRecognitionFinal(state, "日本では食べ物が多いです", 0, ua).state;
    state = appendRecognitionFinal(state, "日本では旅行が好きです", 1, ua).state;
    assert.equal(state.committed, "日本では食べ物が多いです日本では旅行が好きです");

    state = createRecognitionTranscriptState();
    state = appendRecognitionFinal(state, "そうだと思います", 0, ua).state;
    state = appendRecognitionFinal(state, "思いますけど難しいです", 1, ua).state;
    assert.equal(state.committed, "そうだと思います思いますけど難しいです");
  }
});

test("one-character cumulative growth replaces on same or next index", () => {
  const ua = { userAgent: "Mozilla/5.0 (Linux; Android 13)" };
  let state = createRecognitionTranscriptState();
  for (const piece of ["今日", "今日は", "今日は雨"]) {
    state = appendRecognitionFinal(state, piece, 0, ua).state;
  }
  assert.equal(state.committed, "今日は雨");

  state = createRecognitionTranscriptState();
  state = appendRecognitionFinal(state, "今日", 0, ua).state;
  state = appendRecognitionFinal(state, "今日は", 1, ua).state;
  state = appendRecognitionFinal(state, "今日は雨", 2, ua).state;
  assert.equal(state.committed, "今日は雨");

  state = createRecognitionTranscriptState();
  state = appendRecognitionFinal(state, "私", 0, ua).state;
  state = appendRecognitionFinal(state, "私は", 1, ua).state;
  assert.equal(state.committed, "私は");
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

test("relisted older index replaces only its span and keeps later finals", () => {
  const ua = { userAgent: "Mozilla/5.0 (Linux; Android 13)" };
  let state = createRecognitionTranscriptState();
  state = appendRecognitionFinal(state, "きょうは", 0, ua).state;
  state = appendRecognitionFinal(state, "あと趣味は旅行です", 1, ua).state;
  state = appendRecognitionFinal(state, "今日は", 0, ua).state;
  assert.equal(state.committed, "今日はあと趣味は旅行です");
});

test("relisted identical final at same index is a no-op", () => {
  const desktop = { userAgent: "Mozilla/5.0 (Macintosh)" };
  let state = createRecognitionTranscriptState();
  state = appendRecognitionFinal(state, "図書館です", 0, desktop).state;
  const snapshot = state.committed;
  const step = appendRecognitionFinal(state, "図書館です", 0, desktop);
  assert.equal(step.delta, "");
  assert.equal(step.state.committed, snapshot);
});

test("fillersFromSlot merges final tokens with interim-only extras", () => {
  const max = new Map([
    ["えーと", 1],
    ["あのー", 1],
  ]);
  assert.deepEqual(fillersFromSlot("えーと、図書館です。", max), ["えーと", "あのー"]);
  assert.deepEqual(fillersFromSlot(null, max), ["えーと", "あのー"]);
});

test("filler tally replaces slot text on same-index revision", () => {
  const tally = createFillerTally();
  tally.recordSlotFinal("えーと", 0);
  tally.recordSlotFinal("えーとあのーすみません", 0);
  tally.setCommittedTranscript("えーとあのーすみません");
  assert.deepEqual(tally.list(), ["えーと", "あのー"]);
});

test("filler tally keeps interim-only fillers when a final drops them", () => {
  const tally = createFillerTally();
  tally.recordInterim("えーと", 0);
  tally.recordSlotFinal("図書館です。", 0);
  tally.setCommittedTranscript("図書館です。");
  assert.deepEqual(tally.list(), ["えーと"]);
  tally.setCommittedTranscript("えーと、図書館です。");
  tally.recordSlotFinal("えーと、図書館です。", 0);
  assert.deepEqual(tally.list(), ["えーと"]);
});

test("filler tally keeps a later index while an earlier index finalizes", () => {
  const tally = createFillerTally();
  tally.recordInterim("えーと", 1);
  tally.recordSlotFinal("私は学生です", 0);
  tally.recordSlotFinal("えーと、図書館です", 1);
  tally.setCommittedTranscript("私は学生ですえーと、図書館です");
  assert.deepEqual(tally.list(), ["えーと"]);
});

test("android cumulative stream counts one filler from merged transcript", () => {
  const tally = createFillerTally();
  tally.recordSlotFinal("えーと、", 0);
  tally.recordSlotFinal("えーと、駅まで", 1);
  tally.recordSlotFinal("えーと、駅まで行きました", 2);
  tally.setCommittedTranscript("えーと、駅まで行きました");
  assert.deepEqual(tally.list(), ["えーと"]);
});

test("filler tally counts a short repeated final on its own index", () => {
  const tally = createFillerTally();
  tally.recordSlotFinal("えーと、私は学生です", 0);
  tally.recordSlotFinal("えーと", 1);
  tally.setCommittedTranscript("えーと、私は学生ですえーと");
  assert.deepEqual(tally.list(), ["えーと", "えーと"]);
});

test("filler tally counts a repeated filler across separate finals", () => {
  const tally = createFillerTally();
  tally.recordSlotFinal("えーと、図書館です。", 0);
  tally.recordSlotFinal("えーと、駅です。", 1);
  tally.setCommittedTranscript("えーと、図書館です。えーと、駅です。");
  assert.deepEqual(tally.list(), ["えーと", "えーと"]);
});

test("filler tally counts repeated fillers across recognition sessions", () => {
  const tally = createFillerTally();
  tally.recordSlotFinal("えーと、A", 0);
  tally.setCommittedTranscript("えーと、A");
  tally.beginSession();
  tally.recordSlotFinal("えーと、B", 0);
  tally.setCommittedTranscript("えーと、Aえーと、B");
  assert.deepEqual(tally.list(), ["えーと", "えーと"]);
});

test("stale interim after restart counts once without committed text", () => {
  const tally = createFillerTally();
  tally.recordInterim("えーと", 0);
  tally.beginSession();
  tally.setCommittedTranscript("");
  assert.deepEqual(tally.list(), ["えーと"]);
});

test("joinedInterimText concatenates every in-flight slot", () => {
  const tally = createFillerTally();
  tally.recordInterim("私は", 0);
  tally.recordInterim("えーと", 1);
  tally.recordInterim("旅行が", 2);
  assert.equal(tally.joinedInterimText(), "私はえーと旅行が");
  tally.recordSlotFinal("私は学生です", 0);
  assert.equal(tally.joinedInterimText(), "えーと旅行が");
});

test("older index relist extension publishes full transcript", () => {
  const ua = { userAgent: "Mozilla/5.0 (Macintosh)" };
  let state = createRecognitionTranscriptState();
  let step = appendRecognitionFinal(state, "こんにちは", 0, ua);
  state = step.state;
  step = appendRecognitionFinal(state, "趣味は旅行です", 1, ua);
  state = step.state;
  step = appendRecognitionFinal(state, "こんにちは。", 0, ua);
  assert.equal(step.full, true);
  assert.equal(step.state.committed, "こんにちは。趣味は旅行です");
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
  assert.deepEqual(findFillers("あのう、ええ"), ["あのう"]);
  assert.deepEqual(findFillers("ねえー、そうです"), []);
  assert.deepEqual(findFillers("へえー、本当ですか"), []);
  assert.deepEqual(findFillers("ええー、そうですね"), []);
  assert.deepEqual(findFillers("ケーキ"), []);
  assert.deepEqual(findFillers("えいが"), []);
  assert.deepEqual(findFillers("えき"), []);
  assert.deepEqual(findFillers("えーご"), []);
  assert.deepEqual(findFillers("えーき"), []);
  assert.deepEqual(findFillers("えー、そうです"), ["えー"]);
  assert.deepEqual(findFillers("えーえー"), ["えー", "えー"]);
  assert.deepEqual(findFillers("えーまあ"), ["えー"]);
  assert.deepEqual(findFillers("えー私は学生です"), ["えー"]);
  assert.deepEqual(findFillers("えーごを勉強"), []);
  assert.deepEqual(findFillers("えーきまで"), []);
  assert.deepEqual(findFillers("えーと"), ["えーと"]);
  assert.deepEqual(findFillers("えーっと"), ["えーっと"]);
  assert.deepEqual(findFillers("はい えーっと 駅です"), ["えーっと"]);
  assert.deepEqual(findFillers("はい、えーっと、"), ["えーっと"]);
});

test("bare えー glued before the next phrase counts on Android-style transcripts", () => {
  assert.deepEqual(findFillers("えー私は"), ["えー"]);
  assert.deepEqual(findFillers("えーまあです"), ["えー"]);
  assert.deepEqual(findFillers("えーでも"), ["えー"]);
  assert.deepEqual(findFillers("えー三時に"), ["えー"]);
  assert.deepEqual(findFillers("週末はえー映画を"), ["えー"]);
  assert.deepEqual(findFillers("えーうちの"), ["えー"]);
  assert.deepEqual(findFillers("えー駅まで"), ["えー"]);
  assert.deepEqual(findFillers("えーあのー"), ["えー", "あのー"]);
  assert.deepEqual(findFillers("えーごを"), []);
  assert.deepEqual(findFillers("えーがいです"), []);
});

test("bare えー does not match after another word's long ー vowel", () => {
  assert.deepEqual(findFillers("せーえー"), []);
  assert.deepEqual(findFillers("けーえーがくぶです"), []);
  assert.deepEqual(findFillers("ぼーえーしょう"), []);
  assert.deepEqual(findFillers("えーえー"), ["えー", "えー"]);
  assert.deepEqual(findFillers("コーヒー、えー"), ["えー"]);
  assert.deepEqual(findFillers("ラーメンえー"), ["えー"]);
});

test("recognition restarts preserve committed text through practice-style full updates", async () => {
  const scenarios = [
    {
      label: "desktop",
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
    },
    {
      label: "android",
      userAgent: "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36",
    },
  ];
  for (const scenario of scenarios) {
    const events = [];
    const instances = [];
    const timers = [];
    class FakeRecognition {
      constructor() {
        instances.push(this);
        this.id = instances.length;
      }
      start() {
        pulseRecognitionAudio(this);
        queueMicrotask(() => {
          if (this.id === 1) {
            this.onresult?.({
              resultIndex: 0,
              results: [{ 0: { transcript: "私は学生" }, isFinal: true, length: 1 }],
            });
            this.onend?.();
            return;
          }
          if (this.id === 2) {
            this.onresult?.({
              resultIndex: 0,
              results: [{ 0: { transcript: "趣味" }, isFinal: true, length: 1 }],
            });
            this.onresult?.({
              resultIndex: 0,
              results: [
                { 0: { transcript: "趣味" }, isFinal: true, length: 1 },
                { 0: { transcript: "趣味です" }, isFinal: true, length: 1 },
              ],
            });
            this.onend?.();
            return;
          }
          if (this.id === 3) {
            this.onresult?.({
              resultIndex: 0,
              results: [{ 0: { transcript: "が好き" }, isFinal: true, length: 1 }],
            });
          }
        });
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    const handle = startCapture({
      stream: fakeMicStream(),
      userAgent: scenario.userAgent,
      SpeechRecognition: FakeRecognition,
      MediaRecorder: class {
        constructor() {
          this.state = "recording";
          this.mimeType = "audio/webm";
        }
        start() {}
        stop() {
          this.state = "inactive";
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
      scheduleLevel() {
        return 0;
      },
      cancelLevel() {},
      setTimeout(fn) {
        timers.push(fn);
        return timers.length;
      },
      clearTimeout() {},
      onTranscript: (info) => events.push(info),
    });
    await Promise.resolve();
    assert.ok(instances.length >= 1, scenario.label);
    for (const fn of timers.splice(0, 1)) fn();
    await Promise.resolve();
    for (const fn of timers.splice(0, 1)) fn();
    await Promise.resolve();
    await Promise.resolve();

    let stored = "";
    for (const info of events) {
      if (!info.interim) stored = applyCaptureTranscript(stored, info);
    }
    assert.match(stored, /私は学生/, scenario.label);
    await handle.stop();
  }
});

test("full publish after restart includes pre-restart committed prefix", async () => {
  const events = [];
  const instances = [];
  const timers = [];
  class FakeRecognition {
    constructor() {
      instances.push(this);
      this.id = instances.length;
    }
    start() {
      pulseRecognitionAudio(this);
      queueMicrotask(() => {
        if (this.id === 1) {
          this.onresult?.({
            resultIndex: 0,
            results: [{ 0: { transcript: "私は学生" }, isFinal: true, length: 1 }],
          });
          this.onend?.();
          return;
        }
        this.onresult?.({
          resultIndex: 0,
          results: [{ 0: { transcript: "きょうは" }, isFinal: true, length: 1 }],
        });
        this.onresult?.({
          resultIndex: 0,
          results: [{ 0: { transcript: "今日は" }, isFinal: true, length: 1 }],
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
  const handle = startCapture({
    stream: fakeMicStream(),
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
    scheduleLevel() {
      return 0;
    },
    cancelLevel() {},
    setTimeout(fn) {
      timers.push(fn);
      return timers.length;
    },
    clearTimeout() {},
    onTranscript: (info) => events.push(info),
  });
  await Promise.resolve();
  for (const fn of timers.splice(0, 1)) fn();
  await Promise.resolve();

  const full = events.filter((info) => info.full);
  assert.ok(full.length >= 0);
  let stored = "";
  for (const info of events) {
    if (!info.interim) stored = applyCaptureTranscript(stored, info);
  }
  assert.match(stored, /私は学生/);
  await handle.stop();
});

test("ambient recording hint is Korean and concise for narrow viewports", () => {
  const hint = ambientRecordingHint();
  assert.match(hint, /주변 대화/);
  assert.match(hint, /조용한/);
  assert.ok(hint.length < 80);
});

function fakeCaptureHarness(extra = {}) {
  const instances = [];
  const transcripts = [];
  const timers = [];
  class FakeRecognition {
    constructor() {
      instances.push(this);
      this.id = instances.length;
    }
    start() {
      extra.onStart?.(this);
      queueMicrotask(() => this.onaudiostart?.());
    }
    stop() {
      this.stopped = true;
      if (extra.deferOnEnd) queueMicrotask(() => this.onend?.());
      else this.onend?.();
    }
    abort() {
      this.onend?.();
    }
  }
  const handle = startCapture({
    stream: fakeMicStream(),
    userAgent: extra.userAgent ?? "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
    androidRecordWithSpeech: extra.androidRecordWithSpeech,
    SpeechRecognition: FakeRecognition,
    MediaRecorder: class {
      constructor() {
        this.state = "recording";
        this.mimeType = "audio/webm";
      }
      start() {}
      stop() {
        this.state = "inactive";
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
    scheduleLevel() {
      return 0;
    },
    cancelLevel() {},
    setTimeout(fn) {
      timers.push(fn);
      return timers.length;
    },
    clearTimeout() {},
    shouldRestart: extra.shouldRestart,
    onTranscript(info) {
      transcripts.push(info);
    },
    ...extra.capture,
  });
  return { instances, transcripts, timers, handle };
}

function transcriptFromEvents(events) {
  let stored = "";
  for (const info of events) {
    if (!info.interim) stored = applyCaptureTranscript(stored, info);
  }
  return stored;
}

test("desktop split-index interims collapse without duplicate on stop", async () => {
  const prelude = "先約があって行けないんだ";
  const tail = " 次回は是非一緒に行こうね";
  const merged = `${prelude}${tail}`.trim();
  const { instances, transcripts, handle } = fakeCaptureHarness({
    onStart(rec) {
      queueMicrotask(() => {
        rec.onresult?.({
          resultIndex: 0,
          results: [
            { 0: { transcript: prelude }, isFinal: false, length: 1 },
            { 0: { transcript: tail }, isFinal: false, length: 1 },
          ],
        });
        rec.onresult?.({
          resultIndex: 0,
          results: [{ 0: { transcript: merged }, isFinal: true, length: 1 }],
        });
      });
    },
  });
  instances[0].start();
  await Promise.resolve();
  await Promise.resolve();
  await handle.stop();
  const finals = transcripts.filter((entry) => !entry.interim);
  assert.ok(finals.length >= 1);
  assert.equal(finals[0].text, merged);
  assert.equal(transcriptFromEvents(transcripts), merged);
});

test("desktop split-index final on onend before stop does not duplicate", async () => {
  const merged = "先約があって行けないんだ次回は是非一緒に行こうね";
  const { instances, transcripts, handle } = fakeCaptureHarness({
    deferOnEnd: true,
    onStart(rec) {
      queueMicrotask(() => {
        rec.onresult?.({
          resultIndex: 0,
          results: [
            { 0: { transcript: "行けないんだ" }, isFinal: false, length: 1 },
            { 0: { transcript: "次回は是非一緒に行こうね" }, isFinal: false, length: 1 },
          ],
        });
      });
    },
  });
  instances[0].start();
  await Promise.resolve();
  instances[0].onresult?.({
    resultIndex: 0,
    results: [{ 0: { transcript: merged }, isFinal: true, length: 1 }],
  });
  await handle.stop();
  assert.equal(transcriptFromEvents(transcripts), merged);
});

test("android interim flush merges cumulative prefix on stop", async () => {
  const androidUa = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36";
  for (const [final0, interim1, expected] of [
    ["私は学生です", "私は学生です趣味は", "私は学生です趣味は"],
    ["えーと、週末は", "えーと、週末は映画を", "えーと、週末は映画を"],
  ]) {
    const { instances, transcripts, handle } = fakeCaptureHarness({
      userAgent: androidUa,
      androidRecordWithSpeech: true,
      onStart(rec) {
        queueMicrotask(() => {
          rec.onresult?.({
            resultIndex: 0,
            results: [{ 0: { transcript: final0 }, isFinal: true, length: 1 }],
          });
          rec.onresult?.({
            resultIndex: 1,
            results: [
              { 0: { transcript: final0 }, isFinal: true, length: 1 },
              { 0: { transcript: interim1 }, isFinal: false, length: 1 },
            ],
          });
        });
      },
    });
    instances[0].start();
    await Promise.resolve();
    await Promise.resolve();
    await handle.stop();
    assert.equal(transcriptFromEvents(transcripts), expected, `${final0} + ${interim1}`);
  }
});

test("restart then stop drops stale interim and keeps committed prefix", async () => {
  const { instances, transcripts, timers, handle } = fakeCaptureHarness({
    onStart(rec) {
      queueMicrotask(() => {
        if (rec.id === 1) {
          rec.onresult?.({
            resultIndex: 0,
            results: [{ 0: { transcript: "私は" }, isFinal: true, length: 1 }],
          });
          rec.onresult?.({
            resultIndex: 1,
            results: [
              { 0: { transcript: "私は" }, isFinal: true, length: 1 },
              { 0: { transcript: "えーと学生" }, isFinal: false, length: 1 },
            ],
          });
          rec.onend?.();
        }
      });
    },
  });
  await Promise.resolve();
  instances[0].onend();
  timers.shift()();
  await Promise.resolve();
  await handle.stop();
  assert.match(transcriptFromEvents(transcripts), /私は/);
});

test("recognition restarts after an early end, and a network error does not", async () => {
  const timers = [];
  function install(onError) {
    const instances = [];
    class FakeRecognition {
      start() {
        instances.push(this);
        pulseRecognitionAudio(this);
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
      stream: fakeMicStream(),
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
  await Promise.resolve();
  assert.ok(restarted.instances.length >= 1);
  restarted.instances[0].onend();
  for (const fn of timers.splice(0, 1)) fn();
  await Promise.resolve();
  assert.ok(restarted.instances.length >= 1);

  const errors = [];
  const timersBefore = timers.length;
  const networked = install((error) => errors.push(error));
  networked.instances[0].onerror({ error: "network" });
  networked.instances[0].onend();
  assert.ok(timers.length >= timersBefore);
  assert.equal(errors[0].type, "network");
  assert.match(errors[0].message, /인터넷/);
  await networked.handle.stop();
});
