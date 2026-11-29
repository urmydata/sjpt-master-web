import assert from "node:assert/strict";
import test from "node:test";
import {
  LONG_PAUSE_MS,
  createFillerTally,
  detectSilence,
  findFillers,
  micDeniedHelp,
  micUnavailableHelp,
  pickJapaneseVoice,
  recognitionErrorHelp,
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
  assert.deepEqual(fromMarks.pauseMs, [4000, 3000]);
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
  assert.equal(instances[0].aborted, true);
  assert.equal(stopped.blob.size > 0, true);
  assert.ok(stopped.elapsedMs >= 0);
  assert.equal(stopped.levels.length, 1);
  assert.equal(instances.length, 1);
});

test("recognition restarts after an early end, and a network error does not", async () => {
  const timers = [];
  function install(onError) {
    const instances = [];
    class FakeRecognition {
      start() {
        instances.push(this);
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
