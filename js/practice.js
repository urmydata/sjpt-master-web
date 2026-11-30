/**
 * Practice session. Agent A owns this file.
 * The screen reads `getState()` and calls start, stop, and finish.
 * `finish()` returns an Attempt for `gradeAnswer`. This module does not grade
 * and does not write localStorage.
 *
 * The practice screen renders its own clock, start button, and transcript
 * and passes `{ mount: false }`. A card that already has that chrome does
 * not get a second panel. See docs/CONTRACTS.md.
 */

import {
  MicDeniedError,
  ambientRecordingHint,
  createFillerTally,
  detectSilence,
  micDeniedHelp,
  micUnavailableHelp,
  openMicrophone,
  speechRecognitionUnsupportedHelp,
  playBlob,
  queryMicPermission,
  speakJapanese,
  startCapture,
  stopSpeaking,
  BT_EARBUD_EXTRA_MS,
  SR_PREWARM_LEAD_MS,
} from "./speech.js?v=__BUILD_SHA__";
import { BUILD_SHA } from "./build.js?v=__BUILD_SHA__";
import {
  createRecognitionDiagnostics,
  isAndroidClient,
  recordRecognitionEvent,
  snapshotRecognitionDiagnostics,
} from "./recognition-diagnostics.js?v=__BUILD_SHA__";
import { defaultState, loadState } from "./store.js?v=__BUILD_SHA__";
import { createCountdown, playBeep } from "./timer.js?v=__BUILD_SHA__";

const liveSessions = new Set();
const sessionQuestions = new WeakMap();
let observer = null;
let mounting = false;

/**
 * @param {object} question
 * @param {object} [options]
 * @param {(ctx: { question: object }) => (void | Promise<void>)} [options.warmup]
 *   Fire-and-forget preload for Agent B. Also used when `js/ai.js` exports
 *   `warmUp`, `warmupModel`, or `warmup`. Never awaited. Called only when
 *   the screen passes it, or when AI is enabled and this fallback runs.
 * @param {number} [options.ttsRate] Profile rate override: 0.75, 1, or 1.2.
 * @param {boolean} [options.mount] Set false to skip the practice-card panel.
 */
export function createPracticeSession(question, options = {}) {
  const injectStartCapture = typeof options.startCapture === "function" ? options.startCapture : null;
  if (options.startCapture != null && injectStartCapture == null) {
    throw new TypeError(`options.startCapture must be a function, got ${typeof options.startCapture}`);
  }
  const startCaptureImpl = injectStartCapture ?? startCapture;
  const timing = {
    prep_sec: Number(question?.timing?.prep_sec) || 0,
    answer_sec: Number(question?.timing?.answer_sec) || 0,
  };
  const deps = {
    speakJapanese: options.speakJapanese ?? speakJapanese,
    stopSpeaking: options.stopSpeaking ?? stopSpeaking,
    openMicrophone: options.openMicrophone ?? openMicrophone,
    queryMicPermission: options.queryMicPermission ?? queryMicPermission,
    startCapture: startCaptureImpl,
    playBlob: options.playBlob ?? playBlob,
    createCountdown: options.createCountdown ?? createCountdown,
    beep: options.beep ?? playBeep,
    now: options.now ?? defaultNow,
    schedule: options.schedule ?? defaultSchedule,
    cancel: options.cancel ?? defaultCancel,
    readProfile: options.readProfile ?? (() => {
      try {
        return loadState().profile;
      } catch {
        return defaultState().profile;
      }
    }),
    warmup: options.warmup,
    later: options.setTimeout ?? ((fn, ms) => setTimeout(fn, ms)),
    cancelLater: options.clearTimeout ?? ((id) => clearTimeout(id)),
  };

  let state = {
    questionId: question.id,
    phase: "idle",
    mic: "unknown",
    micHelp: "",
    timing,
    transcript: "",
    interim: "",
    recording: null,
    inputMode: "speech",
    remainingMs: null,
    elapsedMs: 0,
    recognitionError: "",
    recognitionErrorCode: "",
    recognitionDiagnostics: null,
    attempt: null,
  };
  const listeners = new Set();
  let disposed = false;
  let generation = 0;
  let runToken = 0;
  let lastEmit = -Infinity;
  let countdown = null;
  let flowFinish = null;
  let flowPromise = null;
  let speechSkip = null;
  let capture = null;
  let capturePromise = null;
  let stoppingCapture = null;
  let endPromise = null;
  let stream = null;
  let tally = createFillerTally();
  let levelBackup = [];
  let speechMarks = [];
  let answerStartedAt = null;
  let transcriptLocked = false;
  let closed = false;
  let tickChain = Promise.resolve();
  let skipPrepBusy = false;
  let recognitionDiagnostics = null;
  let captureStartedAt = null;
  let audioReadyAt = null;
  let audioReadySeen = false;
  let answerGateOpened = false;
  let gateTimer = 0;

  function skipPrepPhaseEnabled() {
    if (options.allowSkipPrep === false) return false;
    if (options.skipPrepPhase === true) return true;
    if (options.skipPrepPhase === false) return false;
    try {
      return deps.readProfile()?.practice_skip_prep === true;
    } catch {
      return false;
    }
  }

  function countdownTiming() {
    if (skipPrepPhaseEnabled() && timing.prep_sec > 0) {
      return { prep_sec: 0, answer_sec: timing.answer_sec };
    }
    return timing;
  }
  function emit() {
    if (disposed) return;
    const snapshot = { ...state };
    state = snapshot;
    for (const listener of [...listeners]) listener(snapshot);
  }

  function publish(patch, opts = {}) {
    const previous = state.phase;
    state = { ...state, ...patch };
    const force =
      opts.force ||
      state.phase !== previous ||
      Object.prototype.hasOwnProperty.call(patch, "transcript") ||
      Object.prototype.hasOwnProperty.call(patch, "interim") ||
      Object.prototype.hasOwnProperty.call(patch, "recognitionError") ||
      Object.prototype.hasOwnProperty.call(patch, "recognitionErrorCode") ||
      Object.prototype.hasOwnProperty.call(patch, "recognitionDiagnostics") ||
      Object.prototype.hasOwnProperty.call(patch, "mic");
    const stamp = deps.now();
    if (!force && stamp - lastEmit < 200) return;
    lastEmit = stamp;
    emit();
  }

  function readRate() {
    if (typeof options.ttsRate === "number") return options.ttsRate;
    try {
      const rate = deps.readProfile()?.tts_rate;
      if (rate === 0.75 || rate === 1 || rate === 1.2) return rate;
    } catch {
      /* exam speed when the profile cannot be read */
    }
    return 1;
  }

  function resetRun() {
    tally = createFillerTally();
    levelBackup = [];
    speechMarks = [];
    answerStartedAt = null;
    transcriptLocked = false;
    closed = false;
    skipPrepBusy = false;
    capture = null;
    capturePromise = null;
    stoppingCapture = null;
    endPromise = null;
    stream = null;
    tickChain = Promise.resolve();
    recognitionDiagnostics = null;
    captureStartedAt = null;
    audioReadyAt = null;
    audioReadySeen = false;
    answerGateOpened = false;
    if (gateTimer) deps.cancelLater(gateTimer);
    gateTimer = 0;
  }

  function clientUserAgent() {
    if (typeof options.userAgent === "string") return options.userAgent;
    return typeof globalThis.navigator?.userAgent === "string" ? globalThis.navigator.userAgent : "";
  }

  function preWarmBudgetMs() {
    if (state.inputMode !== "speech") return 0;
    if (!isAndroidClient(clientUserAgent())) return 0;
    return SR_PREWARM_LEAD_MS;
  }

  function btEarbudDelayMs() {
    try {
      return deps.readProfile()?.practice_bt_earbuds === true ? BT_EARBUD_EXTRA_MS : 0;
    } catch {
      return 0;
    }
  }

  function openAnswerGate() {
    if (answerGateOpened || state.phase !== "warming" || !audioReadySeen) return;
    const warmBudget = preWarmBudgetMs();
    const btDelay = btEarbudDelayMs();
    const now = deps.now();
    if (captureStartedAt != null && now - captureStartedAt < warmBudget) return;
    if (audioReadyAt != null && now - audioReadyAt < btDelay) return;
    answerGateOpened = true;
    if (recognitionDiagnostics) {
      recognitionDiagnostics.preWarmMs =
        captureStartedAt == null ? null : Math.round(now - captureStartedAt);
      recognitionDiagnostics.btEarbuds = btDelay > 0;
      recognitionDiagnostics.audioStartLatencyMs =
        recognitionDiagnostics.timings?.startToAudioStartMs ?? null;
      publishDiag();
    }
    tally = createFillerTally();
    publish({ transcript: "", interim: "" }, { force: true });
    beginAnswerWindow();
  }

  function scheduleAnswerGate() {
    if (answerGateOpened || state.phase !== "warming" || !audioReadySeen) return;
    const warmBudget = preWarmBudgetMs();
    const btDelay = btEarbudDelayMs();
    const now = deps.now();
    const warmLeft =
      captureStartedAt == null ? warmBudget : Math.max(0, warmBudget - (now - captureStartedAt));
    const btLeft =
      audioReadyAt == null ? btDelay : Math.max(0, btDelay - (now - audioReadyAt));
    const waitMs = Math.max(warmLeft, btLeft);
    if (waitMs <= 0) {
      openAnswerGate();
      return;
    }
    if (gateTimer) deps.cancelLater(gateTimer);
    gateTimer = deps.later(() => {
      gateTimer = 0;
      scheduleAnswerGate();
    }, waitMs);
  }

  function startWarmup() {
    const invoke = (fn) => {
      try {
        const pending = fn({ question });
        if (pending && typeof pending.then === "function") pending.catch(() => {});
      } catch {
        /* preload must not break the answer */
      }
    };
    if (typeof deps.warmup === "function") {
      invoke(deps.warmup);
      return;
    }
    let enabled = false;
    try {
      enabled = deps.readProfile()?.ai_enabled === true;
    } catch {
      enabled = false;
    }
    if (!enabled) return;
    import("./ai.js?v=__BUILD_SHA__")
      .then((mod) => {
        const fn = mod.warmUp ?? mod.warmupModel ?? mod.warmup;
        if (typeof fn === "function") invoke(fn);
      })
      .catch(() => {});
  }

  async function refreshMic() {
    try {
      const perm = await deps.queryMicPermission();
      if (disposed) return;
      if (perm === "denied") publish({ mic: "denied", micHelp: micDeniedHelp() }, { force: true });
      else if (perm === "granted") publish({ mic: "granted", micHelp: "" }, { force: true });
      else publish({ mic: perm === "prompt" || perm === "unsupported" ? perm : "unknown", micHelp: "" }, { force: true });
    } catch {
      if (!disposed) publish({ mic: "unknown", micHelp: "" }, { force: true });
    }
  }

  function noteTranscript(info) {
    if (closed) return;
    if (
      state.phase === "preparing"
      || (state.phase === "warming" && !answerGateOpened)
    ) {
      if (recognitionDiagnostics) recordRecognitionEvent(recognitionDiagnostics, info);
      publishDiag();
      return;
    }
    if (state.phase !== "recording") return;
    const origin = answerStartedAt ?? deps.now();
    speechMarks.push(Math.max(0, deps.now() - origin));
    if (recognitionDiagnostics) recordRecognitionEvent(recognitionDiagnostics, info);
    if (info?.recognitionSession) {
      tally.beginSession();
      if (!transcriptLocked) publish({ interim: "" }, { force: true });
      publishDiag();
      return;
    }
    const resultIndex = info?.resultIndex;
    if (info?.interim) {
      if (!Number.isFinite(resultIndex)) return;
      tally.recordInterim(info.text, resultIndex);
      if (!transcriptLocked) publish({ interim: tally.joinedInterimText() }, { force: true });
      publishDiag();
      return;
    }
    if (!Number.isFinite(resultIndex)) return;
    const slotText = info.slotText ?? info.text;
    tally.recordSlotFinal(slotText, resultIndex);
    if (transcriptLocked) {
      publish({ interim: "" }, { force: true });
      return;
    }
    if (info?.full) {
      tally.setCommittedTranscript(info.text || "");
      publish({ transcript: info.text || "", interim: "" }, { force: true });
      return;
    }
    if (!info?.text) return;
    const next = `${state.transcript || ""}${info.text}`;
    tally.setCommittedTranscript(next);
    publish({ transcript: next, interim: "" }, { force: true });
    publishDiag();
  }

  function publishDiag() {
    if (!recognitionDiagnostics) return;
    publish({ recognitionDiagnostics: snapshotRecognitionDiagnostics(recognitionDiagnostics) });
  }

  function noteRecognitionError(error) {
    const type = error?.type || "";
    if (type === "analyser") return;
    if (type === "no-speech") {
      publishDiag();
      return;
    }
    if (type === "aborted") {
      if (recognitionDiagnostics && recognitionDiagnostics.abortedCount < 3) {
        publishDiag();
        return;
      }
    }
    const message = error?.message || "음성 인식을 계속하지 못했습니다. 텍스트로 답을 적을 수 있습니다.";
    const recognitionError = type ? `${message} (코드: ${type})` : message;
    publish({
      recognitionError,
      recognitionErrorCode: type,
      recognitionDiagnostics: recognitionDiagnostics
        ? snapshotRecognitionDiagnostics(recognitionDiagnostics)
        : state.recognitionDiagnostics,
    }, { force: true });
  }

  function fallBackToText(error) {
    const denied = error instanceof MicDeniedError || error?.name === "NotAllowedError" || error?.name === "SecurityError";
    if (denied) {
      publish({ mic: "denied", micHelp: micDeniedHelp(), inputMode: "text" }, { force: true });
    } else {
      publish({ mic: "unsupported", micHelp: micUnavailableHelp(), inputMode: "text" }, { force: true });
    }
    ensureAnswerWindowIfWarming();
  }

  function stopTracks(media) {
    try {
      for (const track of media?.getTracks?.() ?? []) track.stop();
    } catch {
      /* the mic may already be closed */
    }
  }

  function stopCapture() {
    if (stoppingCapture) return stoppingCapture;
    if (!capture) return Promise.resolve(null);
    const handle = capture;
    capture = null;
    stoppingCapture = Promise.resolve()
      .then(() => handle.stop())
      .catch(() => null);
    return stoppingCapture;
  }

  function beginAnswerWindow() {
    if (!countdown?.resumeRecording?.()) return;
    const snap = countdown.getState();
    if (answerStartedAt == null) answerStartedAt = deps.now();
    publish({
      phase: "recording",
      remainingMs: snap.remainingMs,
      elapsedMs: 0,
    }, { force: true });
  }

  function ensureAnswerWindowIfWarming() {
    if (state.phase !== "warming") return;
    audioReadySeen = true;
    if (audioReadyAt == null) audioReadyAt = deps.now();
    scheduleAnswerGate();
  }

  async function openAndCapture(token) {
    if (state.inputMode === "text") return;
    try {
      const ua = typeof globalThis.navigator?.userAgent === "string"
        ? globalThis.navigator.userAgent
        : "";
      const profile = deps.readProfile();
      const androidRecordWithSpeech = profile.android_record_with_speech === true;
      const androidSrOnly = isAndroidClient(ua) && !androidRecordWithSpeech;
      recognitionDiagnostics = createRecognitionDiagnostics({ userAgent: ua, buildSha: BUILD_SHA });
      publishDiag();
      const captureOpts = {
        androidRecordWithSpeech,
        buildSha: BUILD_SHA,
        userAgent: ua,
        onDiagnostics: (diag) => {
          if (token !== runToken || closed) return;
          recognitionDiagnostics = { ...diag };
          publishDiag();
        },
        onAudioReady: (info) => {
          if (token !== runToken || closed) return;
          audioReadyAt = deps.now();
          audioReadySeen = true;
          if (recognitionDiagnostics && Number.isFinite(info?.ms)) {
            recognitionDiagnostics.audioStartLatencyMs = Math.round(info.ms);
            publishDiag();
          }
          scheduleAnswerGate();
        },
        onStreamReady: (opened) => {
          if (token !== runToken || state.inputMode === "text") {
            stopTracks(opened);
            return;
          }
          stream = opened;
          publish({ mic: "granted", micHelp: "" }, { force: true });
        },
        onTranscript: (info) => {
          if (token === runToken) noteTranscript(info);
        },
        onLevel: (sample) => {
          if (token === runToken) levelBackup.push(sample);
        },
        onError: (error) => {
          if (token !== runToken) return;
          const type = error?.type || "";
          if (type === "not-allowed" || type === "service-not-allowed") {
            fallBackToText(Object.assign(new Error("mic"), { name: "NotAllowedError" }));
            return;
          }
          if (type === "unsupported" || type === "start" || type === "language-not-supported") {
            ensureAnswerWindowIfWarming();
            publish({
              mic: "unsupported",
              micHelp: speechRecognitionUnsupportedHelp(),
              inputMode: "text",
            }, { force: true });
            return;
          }
          if (type === "recorder" && state.phase === "warming" && !androidSrOnly) {
            fallBackToText(error);
            return;
          }
          if (type === "network" || type === "network-error") {
            ensureAnswerWindowIfWarming();
          }
          noteRecognitionError(error);
        },
        shouldRestart: () => token === runToken && !closed
          && (state.phase === "recording" || state.phase === "warming"),
      };
      if (!androidSrOnly) captureOpts.openStream = deps.openMicrophone;
      captureStartedAt = deps.now();
      if (recognitionDiagnostics) {
        recognitionDiagnostics.btEarbuds = btEarbudDelayMs() > 0;
        publishDiag();
      }
      capture = startCaptureImpl(captureOpts);
    } catch (error) {
      capturePromise = null;
      if (token !== runToken) return;
      fallBackToText(error);
    }
  }

  function ensureCapture(token) {
    if (state.inputMode === "text") return Promise.resolve();
    if (capture) return Promise.resolve();
    if (!capturePromise) capturePromise = openAndCapture(token);
    return capturePromise;
  }

  async function finalize(token, elapsedMs) {
    countdown?.stop();
    speechSkip?.();
    deps.stopSpeaking();
    if (state.inputMode !== "text") {
      try {
        await ensureCapture(token);
      } catch {
        /* fall back still produces an attempt */
      }
    }
    const result = await stopCapture();
    if (token !== runToken) {
      stopTracks(stream);
      stream = null;
      flowFinish?.(null);
      return null;
    }
    closed = true;
    stopTracks(stream);
    stream = null;
    const usedLevels = result?.levels?.length ? result.levels : levelBackup;
    const blob = state.inputMode !== "text" ? (result?.blob ?? null) : null;
    const heardAudio = state.inputMode !== "text" && (Boolean(blob) || usedLevels.length > 0);
    const silence = heardAudio
      ? detectSilence({ levels: usedLevels, speechMarks, endAt: elapsedMs })
      : { longPauses: 0, pauseMs: [] };
    if (result?.recognitionDiagnostics) {
      recognitionDiagnostics = { ...result.recognitionDiagnostics };
      publishDiag();
    }
    const attempt = {
      question,
      transcript: String(`${state.transcript || ""}${state.interim || ""}`).trim(),
      elapsedMs: Math.round(elapsedMs),
      answerLimitSec: timing.answer_sec,
      silence,
      fillers: tally.list(),
      audio: blob ? { durationMs: Math.round(result?.elapsedMs ?? elapsedMs) } : null,
      part4Marks: null,
      recognitionDiagnostics: recognitionDiagnostics
        ? snapshotRecognitionDiagnostics(recognitionDiagnostics)
        : null,
    };
    publish(
      {
        phase: "done",
        transcript: attempt.transcript,
        interim: "",
        recording: blob,
        attempt,
        remainingMs: 0,
        elapsedMs: attempt.elapsedMs,
      },
      { force: true },
    );
    flowFinish?.(attempt);
    return attempt;
  }

  function endAnswer(token, elapsedMs) {
    if (endPromise) return endPromise;
    endPromise = finalize(token, elapsedMs);
    return endPromise;
  }

  function handleTick(snapshot, events, token) {
    tickChain = tickChain
      .then(() => handleTickNow(snapshot, events, token))
      .catch(() => {});
    return tickChain;
  }

  async function handleTickNow(snapshot, events, token) {
    if (token !== runToken || endPromise) {
      return;
    }
    if (snapshot.phase === "preparing") {
      publish({ phase: "preparing", remainingMs: snapshot.remainingMs, elapsedMs: 0 });
      const ua = clientUserAgent();
      if (state.inputMode === "speech" && isAndroidClient(ua)) {
        const lead = Math.min(SR_PREWARM_LEAD_MS, timing.prep_sec * 1000);
        if (snapshot.remainingMs <= lead) {
          await ensureCapture(token);
        }
      }
      return;
    }
    if (snapshot.phase === "warming") {
      publish({
        phase: "warming",
        remainingMs: snapshot.remainingMs,
        elapsedMs: 0,
      }, { force: true });
      await ensureCapture(token);
      scheduleAnswerGate();
      return;
    }
    if (snapshot.phase === "recording") {
      publish({
        phase: "recording",
        remainingMs: snapshot.remainingMs,
        elapsedMs: snapshot.elapsedMs,
      });
      if (!capture) await ensureCapture(token);
      if (answerStartedAt == null) answerStartedAt = deps.now();
      return;
    }
    if (snapshot.phase === "done") {
      await endAnswer(token, snapshot.elapsedMs);
    }
  }

  function waitForSpeech(token) {
    const text = question.question?.ja_tts;
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      speechSkip = () => {
        deps.stopSpeaking();
        finish();
      };
      if (!text || token !== runToken) {
        finish();
        return;
      }
      Promise.resolve(deps.speakJapanese(text, readRate())).then(finish, finish);
    });
  }

  function runCountdown(token) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        resolve(value ?? null);
      };
      flowFinish = finish;
      countdown = deps.createCountdown({
        timing: countdownTiming(),
        waitForAudio: state.inputMode === "speech",
        beep: deps.beep,
        now: deps.now,
        schedule: deps.schedule,
        cancel: deps.cancel,
        onChange(snapshot, events) {
          if (token !== runToken) return;
          void handleTick(snapshot, events, token);
        },
      });
      countdown.start();
    });
  }

  function cancelFlow() {
    runToken = ++generation;
    if (gateTimer) deps.cancelLater(gateTimer);
    gateTimer = 0;
    countdown?.stop();
    countdown = null;
    speechSkip?.();
    deps.stopSpeaking();
    const pending = capture;
    capture = null;
    pending?.stop?.();
    stopTracks(stream);
    stream = null;
    publish({ phase: "idle", remainingMs: null, interim: "" }, { force: true });
    flowFinish?.(null);
  }

  async function runFlow() {
    const token = ++generation;
    runToken = token;
    resetRun();
    publish(
      {
        phase: "listening",
        transcript: "",
        interim: "",
        recording: null,
        attempt: null,
        recognitionError: "",
        recognitionErrorCode: "",
        recognitionDiagnostics: null,
        remainingMs: null,
        elapsedMs: 0,
      },
      { force: true },
    );
    startWarmup();
    await waitForSpeech(token);
    if (token !== runToken) return null;
    return runCountdown(token);
  }

  const api = {
    allowSkipPrep: options.allowSkipPrep !== false,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => listeners.delete(listener);
    },
    async checkMic() {
      const perm = await deps.queryMicPermission();
      if (disposed) return;
      if (perm === "denied") {
        publish({ mic: "denied", micHelp: micDeniedHelp() }, { force: true });
        return;
      }
      if (perm === "granted") {
        publish({ mic: "granted", micHelp: "" }, { force: true });
        return;
      }
      const profile = deps.readProfile();
      const ua = typeof globalThis.navigator?.userAgent === "string" ? globalThis.navigator.userAgent : "";
      if (isAndroidClient(ua) && profile.android_record_with_speech !== true) {
        if (!disposed) publish({ mic: "granted", micHelp: "" }, { force: true });
        return;
      }
      try {
        const opened = await deps.openMicrophone();
        stopTracks(opened);
        if (!disposed) publish({ mic: "granted", micHelp: "" }, { force: true });
      } catch (error) {
        if (disposed) return;
        if (error instanceof MicDeniedError || error?.name === "NotAllowedError") {
          publish(
            { mic: "denied", micHelp: error instanceof MicDeniedError ? error.message : micDeniedHelp() },
            { force: true },
          );
          return;
        }
        publish({ mic: "unsupported", micHelp: micUnavailableHelp() }, { force: true });
      }
    },
    start() {
      if (disposed) return Promise.resolve(null);
      if (state.phase !== "idle" && state.phase !== "done") return flowPromise;
      flowPromise = runFlow();
      return flowPromise;
    },
    stop() {
      if (disposed) return Promise.resolve(null);
      if (endPromise) return endPromise;
      if (state.phase === "done") return Promise.resolve(state.attempt ?? null);
      if (state.phase === "recording") {
        countdown?.stop();
        return endAnswer(runToken, state.elapsedMs || 0);
      }
      cancelFlow();
      return Promise.resolve(null);
    },
    finish() {
      return state.attempt ?? null;
    },
    setInputMode(mode) {
      if (disposed || (mode !== "text" && mode !== "speech")) return;
      if (state.phase === "done") return;
      publish({ inputMode: mode }, { force: true });
    },
    setTranscript(text) {
      if (disposed || state.phase === "done") return;
      transcriptLocked = true;
      publish({ transcript: String(text ?? ""), interim: "" }, { force: true });
    },
    skipPrompt() {
      speechSkip?.();
    },
    skipPrep() {
      if (disposed || options.allowSkipPrep === false) return;
      if (state.phase !== "preparing" || endPromise || skipPrepBusy) return;
      skipPrepBusy = true;
      const skipped = countdown?.skipPrep?.();
      if (!skipped) skipPrepBusy = false;
    },
    playRecording() {
      return Promise.resolve(deps.playBlob(state.recording)).catch(() => {});
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      liveSessions.delete(api);
      api._unsubPanel?.();
      api._unsubPanel = null;
      runToken = ++generation;
      countdown?.stop();
      speechSkip?.();
      deps.stopSpeaking();
      const pending = capture;
      capture = null;
      pending?.stop?.();
      stopTracks(stream);
      stream = null;
      listeners.clear();
      flowFinish?.(null);
    },
  };

  sessionQuestions.set(api, question);
  void refreshMic();
  if (options.mount !== false && typeof document !== "undefined" && typeof MutationObserver !== "undefined") {
    liveSessions.add(api);
    ensureObserver();
    queueMicrotask(() => mountAll());
  }
  return api;
}

function defaultNow() {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function defaultSchedule(fn) {
  if (typeof requestAnimationFrame === "function") return requestAnimationFrame(fn);
  return setTimeout(() => fn(defaultNow()), 50);
}

function defaultCancel(id) {
  if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(id);
  clearTimeout(id);
}

function ensureObserver() {
  if (observer || typeof MutationObserver === "undefined") return;
  ensureStyle();
  observer = new MutationObserver(() => mountAll());
  observer.observe(document.documentElement, { childList: true, subtree: true });
}

function mountAll() {
  if (mounting || typeof location === "undefined" || !location.hash.startsWith("#/practice/")) return;
  mounting = true;
  try {
    for (const session of liveSessions) attachSession(session);
  } finally {
    mounting = false;
  }
}

/** True when `js/ui.js` already rendered clock, mic, and transcript controls. */
export function hostOwnsChrome(card) {
  if (!card) return false;
  if (card.classList?.contains("session-card")) return true;
  if (card.querySelector?.(".timer-clock")) return true;
  if (card.querySelector?.(".session-card")) return true;
  return false;
}

function attachSession(session) {
  const box = document.querySelector(".mic-box");
  const card = box?.closest(".card") || box?.parentElement;
  if (!card || hostOwnsChrome(card)) return;
  hideStubCopy(card);
  const current = card.querySelector("[data-practice-flow]");
  if (current?.__session === session && current.isConnected) return;
  session._unsubPanel?.();
  current?.remove();
  const panel = document.createElement("div");
  panel.setAttribute("data-practice-flow", "true");
  panel.__session = session;
  card.append(panel);
  session._unsubPanel = session.subscribe(() => {
    if (!panel.isConnected) return;
    renderPanel(panel, session);
  });
}

function renderPanel(panel, session) {
  const state = session.getState();
  const typing = captureTyping(panel);
  panel.dataset.phase = state.phase;
  panel.dataset.remaining = state.remainingMs == null ? "" : String(state.remainingMs);
  panel.dataset.mode = state.inputMode;
  const root = document.createElement("div");
  const brief = taskBrief(sessionQuestions.get(session), state);
  if (brief.childNodes.length) root.append(brief);
  root.append(para("muted", phaseLabel(state)));
  root.append(clockNode(state));
  if (state.recognitionError) {
    const alert = para("alert", state.recognitionError);
    alert.setAttribute("role", "alert");
    alert.dataset.role = "recognition-error";
    root.append(alert);
  }
  if (state.inputMode === "text" && (state.mic === "denied" || state.mic === "unsupported")) {
    root.append(para("muted", "마이크 없이 텍스트로 답합니다."));
  }
  if (state.inputMode === "speech" && state.phase === "recording") {
    const hint = para("muted", ambientRecordingHint());
    hint.dataset.role = "ambient-hint";
    root.append(hint);
  }
  root.append(transcriptBlock(state, session));
  root.append(controls(state, session));
  const summary = summaryBlock(state.attempt);
  if (summary) root.append(summary);
  panel.replaceChildren(root);
  restoreTyping(panel, typing);
  hideStubCopy(panel.closest(".card") || panel.parentElement);
}

function hideStubCopy(card) {
  if (!card) return;
  for (const note of card.querySelectorAll("p")) {
    const text = note.textContent || "";
    if (text.includes("다음 단계") || text.includes("연습 흐름이 연결되면")) note.hidden = true;
  }
}

function phaseLabel(state) {
  if (state.phase === "listening") return "질문을 읽는 중";
  if (state.phase === "preparing") return "준비";
  if (state.phase === "warming") return "마이크 준비 중…";
  if (state.phase === "recording") return state.inputMode === "text" ? "답변 · 텍스트" : "답변";
  if (state.phase === "done") return "완료";
  return "시작을 누르면 질문을 읽고 답변 시간이 흐릅니다.";
}

function clockNode(state) {
  const node = document.createElement("p");
  node.className = "clock";
  node.dataset.role = "clock";
  if (state.phase === "done") {
    node.textContent = `말한 ${(state.elapsedMs / 1000).toFixed(1)}초`;
    return node;
  }
  if (state.remainingMs == null) {
    const prep = state.timing.prep_sec > 0 ? `준비 ${state.timing.prep_sec}초 · ` : "";
    node.textContent = `${prep}답변 ${state.timing.answer_sec}초`;
    return node;
  }
  const label = state.phase === "preparing" ? "준비 " : "답변 ";
  node.textContent = `${label}${Math.max(0, Math.ceil(state.remainingMs / 1000))}초`;
  return node;
}

function transcriptBlock(state, session) {
  const wrap = document.createElement("div");
  const editor = state.inputMode === "text" || Boolean(state.recognitionError);
  if (editor && state.phase === "recording") {
    const area = document.createElement("textarea");
    area.dataset.role = "answer";
    area.lang = "ja";
    area.placeholder = "여기에 일본어 답을 입력하세요.";
    area.value = state.transcript;
    area.addEventListener("input", () => session.setTranscript(area.value));
    wrap.append(area);
  }
  const line = document.createElement("p");
  line.className = "ja";
  line.lang = "ja";
  line.dataset.role = "transcript";
  if (!(editor && state.phase === "recording")) {
    line.textContent = state.transcript;
  }
  if (state.interim && state.phase === "recording") {
    const tail = document.createElement("span");
    tail.className = "interim";
    tail.dataset.role = "interim";
    tail.textContent = state.interim;
    line.append(tail);
  }
  if (line.textContent || line.childNodes.length) wrap.append(line);
  return wrap;
}

function controls(state, session) {
  const row = document.createElement("div");
  row.className = "row";
  const running = state.phase === "listening" || state.phase === "preparing" || state.phase === "recording";
  if (!running) {
    row.append(button(state.phase === "done" ? "다시 연습" : "연습 시작", () => settle(session.start())));
  }
  if (state.phase === "listening") {
    row.append(button("질문 건너뛰기", () => session.skipPrompt(), { secondary: true }));
  }
  if (state.phase === "preparing" && session.allowSkipPrep !== false) {
    row.append(button("바로 답변 시작", () => session.skipPrep()));
  }
  if (state.phase === "listening" || state.phase === "preparing") {
    row.append(button("그만두기", () => settle(session.stop()), { secondary: true }));
  }
  if (state.phase === "recording") {
    row.append(button("답변 마치기", () => settle(session.stop())));
  }
  if (state.phase !== "done") {
    const textMode = state.inputMode === "text";
    row.append(
      button(textMode ? "마이크로 답하기" : "텍스트로 답하기", () => {
        session.setInputMode(textMode ? "speech" : "text");
      }, { secondary: true }),
    );
  }
  if (state.phase === "done") {
    const play = button("녹음 듣기", () => settle(session.playRecording()), { secondary: true });
    play.disabled = !state.recording;
    row.append(play);
  }
  return row;
}

function summaryBlock(attempt) {
  if (!attempt) return null;
  const box = document.createElement("div");
  box.dataset.role = "attempt";
  box.append(para("muted", "채점용 기록"));
  box.append(para("", `말한 시간 ${(attempt.elapsedMs / 1000).toFixed(1)}초 / 제한 ${attempt.answerLimitSec}초`));
  box.append(
    para(
      "",
      attempt.audio ? `녹음 길이 ${(attempt.audio.durationMs / 1000).toFixed(1)}초` : "녹음 없음",
    ),
  );
  const pauses = attempt.silence?.pauseMs ?? [];
  const pauseText = pauses.length ? pauses.map((ms) => `${(ms / 1000).toFixed(1)}초`).join(", ") : "없음";
  box.append(para("", `긴 침묵(2.5초 이상) ${attempt.silence?.longPauses ?? 0}회 · ${pauseText}`));
  const fillers = attempt.fillers ?? [];
  box.append(para("", fillers.length ? `필러 ${fillers.length}개 · ${fillers.join(", ")}` : "필러 없음"));
  return box;
}

function settle(result) {
  Promise.resolve(result).catch(() => {});
}

function button(label, onclick, opts = {}) {
  const node = document.createElement("button");
  node.type = "button";
  node.textContent = label;
  if (opts.secondary) node.className = "secondary";
  node.addEventListener("click", (event) => {
    event.preventDefault();
    onclick();
  });
  return node;
}

function para(className, text) {
  const node = document.createElement("p");
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

function captureTyping(panel) {
  const area = panel.querySelector("[data-role=answer]");
  if (!area || document.activeElement !== area) return null;
  return { value: area.value, start: area.selectionStart, end: area.selectionEnd };
}

function restoreTyping(panel, typing) {
  if (!typing) return;
  const area = panel.querySelector("[data-role=answer]");
  if (!area) return;
  area.value = typing.value;
  area.focus();
  try {
    area.setSelectionRange(typing.start, typing.end);
  } catch {
    /* some input types cannot restore a caret */
  }
}

function ensureStyle() {
  if (document.getElementById("practice-flow-style")) return;
  const style = document.createElement("style");
  style.id = "practice-flow-style";
  style.textContent = [
    "[data-practice-flow]{margin-top:.9rem;display:grid;gap:.35rem}",
    "[data-practice-flow] .clock{font-variant-numeric:tabular-nums;font-size:2.5rem;font-weight:700;line-height:1.1;margin:.2rem 0}",
    "[data-practice-flow] textarea{width:100%;min-height:6.5rem;font:inherit;font-family:var(--ja,sans-serif);font-size:1.2rem;padding:.65rem .75rem;border-radius:12px;border:1px solid var(--line,#e3dacb);background:#fff}",
    "[data-practice-flow] .interim{color:var(--muted,#5e574e)}",
    "[data-practice-flow] .row button{min-height:2.75rem;min-width:2.75rem}",
    "[data-practice-flow] ol{margin:.2rem 0 .4rem;padding-left:1.2rem}",
    "[data-practice-flow] li[data-current=true]{font-weight:700}",
  ].join("");
  document.head.append(style);
}

/** @param {object} question @param {{ phase?: string }} [state] */
export function buildTaskBrief(question, state = {}) {
  const wrap = document.createElement("div");
  if (question?.situation) wrap.append(para("", question.situation));
  const prompts = Array.isArray(question?.prompts) ? question.prompts : null;
  if (prompts?.length) {
    const list = document.createElement("ol");
    list.className = "question-guides";
    for (const guide of prompts) {
      const item = document.createElement("li");
      item.textContent = guide;
      list.append(item);
    }
    wrap.append(list);
  } else if (Array.isArray(question?.segments) && question.segments.length) {
    const list = document.createElement("ol");
    list.className = "question-guides";
    for (const segment of question.segments) {
      const item = document.createElement("li");
      const guide = segment.guide || segment.prompt || "";
      item.textContent = guide;
      list.append(item);
    }
    wrap.append(list);
  }
  void state;
  return wrap;
}

function taskBrief(question, state) {
  return buildTaskBrief(question, state);
}
