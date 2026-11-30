/**
 * Speech boundary for the practice flow.
 * Agent A owns this file. Agent C calls these functions and does not reimplement them.
 *
 * Permission checks, TTS, ja-JP recognition, MediaRecorder, and RMS levels live here.
 * See docs/CONTRACTS.md.
 */

/** RMS below this, from an AnalyserNode time-domain frame, counts as silence. */
export const SILENCE_RMS = 0.02;

/** Milliseconds of ambient audio sampled to estimate the noise floor. */
export const NOISE_CALIBRATION_MS = 450;

/** Silence threshold is at least SILENCE_RMS and at least this multiple of the noise floor. */
export const NOISE_FLOOR_GAIN = 1.35;

/** Shown near mic / record controls: ambient speech may be picked up. */
export function ambientRecordingHint() {
  return "주변 대화 소리도 인식될 수 있어요. 조용한 곳에서 녹음하세요.";
}

/** How long stop() waits for recognition onend after calling stop. */
export const RECOGNITION_END_TIMEOUT_MS = 1500;

/** Pauses at least this long are reported to the grader. */
export const LONG_PAUSE_MS = 2500;

/**
 * Fillers the fluency score counts. Longer forms come first so あのー is not
 * also stored as あの. Bare あの is omitted: it is a normal determiner.
 */
/** あのう/そのう count only before punct, EOL, or う/ー elongation — not when a word continues (e.g. そのうち). */
const FILLER_UO_BOUNDED =
  /(?:^|[^\p{L}\p{N}])((?:あのう|そのう)(?:[うー]+|(?=$|[^\p{L}\p{N}])))/gu;
/** Fillers after punctuation/space or glued before the next word (e.g. えーと私は). */
const FILLER_GLUE_PATTERN =
  /(?:^|[\s、。，．！？!?…·]|(?<=[\p{L}\p{N}]))(えーっと|えーと|えっと|あのー+|そのー+|(?<![えへねよ])(えー+(?!と))|んー+|うーん+)(?=$|[^\p{L}\p{N}]|[\p{L}\p{N}])/gu;
/** Second+ filler in a glued run (えーとあのー…). */
const FILLER_CHAIN_PATTERN =
  /(?<=[\p{L}\p{N}])(えーっと|えーと|えっと|あのー+|(?<![えへねよ])(えー+(?!と))|んー+|うーん+)(?=[\p{L}\p{N}])/gu;
const BOUNDED_FILLER_PATTERN = /(?:^|[^\p{L}\p{N}])(ええと|ま[ぁあ](?!ま))(?=$|[^\p{L}\p{N}])/gu;

let activeUtterance = null;

export function micDeniedHelp() {
  return "마이크가 차단되어 있습니다. 데스크톱 Chrome에서는 주소창 왼쪽의 자물쇠를 누르고, 사이트 설정에서 마이크를 허용으로 바꾼 뒤 이 페이지를 새로고침하세요.";
}

/** Shown when the browser has no microphone device, not when permission was denied. */
export function micUnavailableHelp() {
  return "이 기기에서 마이크를 열지 못했습니다. 마이크가 연결되어 있는지 확인한 뒤, 데스크톱 Chrome에서 다시 시도해 주세요.";
}

export class MicDeniedError extends Error {
  /**
   * @param {string} [message]
   */
  constructor(message = micDeniedHelp()) {
    super(message);
    this.name = "MicDeniedError";
  }
}

/**
 * @returns {Promise<"granted" | "denied" | "prompt" | "unknown">}
 */
export async function queryMicPermission() {
  try {
    if (!globalThis.navigator?.permissions?.query) return "unknown";
    const status = await navigator.permissions.query({ name: "microphone" });
    if (status.state === "granted" || status.state === "denied" || status.state === "prompt") {
      return status.state;
    }
    return "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * Opens the microphone. Rejects with MicDeniedError when permission is denied
 * or the browser cannot prompt. Caller stops the tracks when done probing.
 * @returns {Promise<MediaStream>}
 */
export async function openMicrophone() {
  if (!globalThis.navigator?.mediaDevices?.getUserMedia) {
    throw new MicDeniedError("이 브라우저는 마이크를 열 수 없습니다. 데스크톱 Chrome에서 열어 주세요.");
  }
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    const name = error?.name;
    if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
      throw new MicDeniedError();
    }
    throw error;
  }
}

/**
 * @param {SpeechSynthesisVoice[]} voices
 * @returns {SpeechSynthesisVoice | null}
 */
export function pickJapaneseVoice(voices) {
  const ja = voices.filter((voice) => (voice.lang || "").toLowerCase().startsWith("ja"));
  for (const name of ["Google 日本語", "Kyoko", "Ichiro"]) {
    const hit = ja.find((voice) => voice.name.includes(name));
    if (hit) return hit;
  }
  return ja[0] ?? null;
}

/**
 * Speak Japanese with speechSynthesis. Resolves when playback ends, fails,
 * or a watchdog expires. Headless Chrome sometimes never fires onend.
 * @param {string} text Use question.ja_tts, not the furigana markup.
 * @param {number} [rate] 0.75 slow, 1 exam, 1.2 fast
 * @returns {Promise<void>}
 */
export async function speakJapanese(text, rate = 1) {
  const synth = globalThis.speechSynthesis;
  const Utterance = globalThis.SpeechSynthesisUtterance;
  if (!synth || !text || typeof Utterance !== "function") return;
  const voices = await japaneseVoices(synth);
  await new Promise((resolve) => {
    let settled = false;
    let timer = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    const utter = new Utterance(text);
    activeUtterance = utter;
    utter.lang = "ja-JP";
    utter.rate = typeof rate === "number" && rate > 0 ? rate : 1;
    const voice = pickJapaneseVoice(voices);
    if (voice) utter.voice = voice;
    utter.onend = finish;
    utter.onerror = finish;
    const budget = Math.min(15000, Math.max(2500, String(text).length * 280));
    timer = setTimeout(finish, budget);
    try {
      synth.cancel();
      synth.resume?.();
      synth.speak(utter);
    } catch {
      finish();
    }
    if (settled) clearTimeout(timer);
  });
}

export function stopSpeaking() {
  activeUtterance = null;
  globalThis.speechSynthesis?.cancel();
}

/**
 * Chrome's ja-JP recognizer sends audio to a server. Offline, it errors with `network`.
 * @returns {string}
 */
export function recognitionNetworkHelp() {
  return "음성 인식에 인터넷 연결이 필요합니다. 데스크톱 Chrome은 음성을 서버로 보내 일본어로 받아씁니다. 연결을 확인하거나, 답을 텍스트로 입력하세요.";
}

/**
 * @param {string} code SpeechRecognition error code
 * @returns {string}
 */
export function recognitionErrorHelp(code) {
  if (code === "network" || code === "network-error") return recognitionNetworkHelp();
  if (code === "not-allowed" || code === "service-not-allowed") return micDeniedHelp();
  if (code === "audio-capture") {
    return "음성 인식을 시작하지 못했습니다. 녹음은 계속되며, 텍스트로 답을 적을 수 있습니다.";
  }
  if (code === "unsupported" || code === "language-not-supported" || code === "start") {
    return "이 브라우저는 일본어 음성 인식을 제공하지 않습니다. 녹음은 계속되며, 텍스트로 답을 적을 수 있습니다.";
  }
  return "음성 인식을 계속하지 못했습니다. 녹음은 유지되며, 아래 칸에 답을 적을 수 있습니다.";
}

/**
 * @param {string} text
 * @returns {string[]}
 */
export function findFillers(text) {
  if (!text) return [];
  const hits = [];
  const source = String(text);
  for (const pattern of [FILLER_GLUE_PATTERN, FILLER_CHAIN_PATTERN, FILLER_UO_BOUNDED, BOUNDED_FILLER_PATTERN]) {
    for (const match of source.matchAll(pattern)) {
      if (match[1]) hits.push({ token: match[1], at: match.index ?? 0 });
    }
  }
  hits.sort((a, b) => a.at - b.at);
  const seen = new Set();
  return hits
    .filter((hit) => {
      const key = `${hit.at}:${hit.token}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((hit) => hit.token);
}

/**
 * Counts fillers seen in interim hypotheses without counting the same token
 * once per partial result. Tokens that fall out of the hypothesis are kept.
 * @returns {{
 *   pushInterim: (text: string, resultIndex?: number) => void,
 *   pushFinal: (text: string, resultIndex?: number, delta?: string) => void,
 *   syncFinal: (transcript: string) => void,
 *   flushPending: () => void,
 *   list: () => string[],
 * }}
 */
export function createFillerTally() {
  const interimOnly = [];
  const finalFillers = [];
  /** @type {Map<number, string[]>} */
  const pendingByIndex = new Map();

  function pendingList() {
    return [...pendingByIndex.keys()]
      .sort((a, b) => a - b)
      .flatMap((index) => pendingByIndex.get(index) ?? []);
  }

  function consumeInterimCoveredByFinals(finals) {
    const left = [...finals];
    for (let i = 0; i < interimOnly.length; i += 1) {
      const token = interimOnly[i];
      const at = left.indexOf(token);
      if (at === -1) continue;
      interimOnly.splice(i, 1);
      left.splice(at, 1);
      i -= 1;
    }
  }

  function finalsNotYetCounted(tokens) {
    const left = [...finalFillers];
    const out = [];
    for (const token of tokens) {
      const at = left.indexOf(token);
      if (at !== -1) {
        left.splice(at, 1);
        continue;
      }
      out.push(token);
    }
    return out;
  }

  return {
    pushInterim(text, resultIndex = 0) {
      const index = Number(resultIndex);
      const next = findFillers(text);
      const prev = pendingByIndex.get(index) ?? [];
      interimOnly.push(...droppedFillers(prev, next));
      pendingByIndex.set(index, next);
    },
    pushFinal(text, resultIndex = 0, delta) {
      const index = Number(resultIndex);
      if (delta !== undefined) {
        if (delta === "") return;
        const finals = findFillers(String(delta));
        const prev = pendingByIndex.get(index) ?? [];
        interimOnly.push(...droppedFillers(prev, finals));
        finalFillers.push(...finalsNotYetCounted(finals));
        pendingByIndex.delete(index);
        return;
      }
      const finals = findFillers(String(text ?? ""));
      const prev = pendingByIndex.get(index) ?? [];
      interimOnly.push(...droppedFillers(prev, finals));
      finalFillers.push(...finalsNotYetCounted(finals));
      pendingByIndex.delete(index);
    },
    /** Rescan finals in the transcript; keep fillers seen only in interim hypotheses. */
    syncFinal(transcript) {
      const finals = findFillers(String(transcript ?? ""));
      for (const index of [...pendingByIndex.keys()].sort((a, b) => a - b)) {
        const prev = pendingByIndex.get(index) ?? [];
        interimOnly.push(...droppedFillers(prev, finals));
      }
      pendingByIndex.clear();
      finalFillers.length = 0;
      finalFillers.push(...finals);
      consumeInterimCoveredByFinals(finals);
    },
    flushPending() {
      for (const index of [...pendingByIndex.keys()].sort((a, b) => a - b)) {
        interimOnly.push(...(pendingByIndex.get(index) ?? []));
      }
      pendingByIndex.clear();
    },
    list() {
      return interimOnly.concat(finalFillers, pendingList());
    },
  };
}

/**
 * @param {Uint8Array | number[]} bytes AnalyserNode time-domain bytes, 0–255
 * @returns {number}
 */
export function rmsFromTimeDomain(bytes) {
  if (!bytes?.length) return 0;
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    const centered = (bytes[i] - 128) / 128;
    sum += centered * centered;
  }
  return Math.sqrt(sum / bytes.length);
}

/**
 * @param {{ rms: number, at: number }[]} levels
 * @param {{ threshold?: number, minMs?: number }} [opts]
 * @returns {{ longPauses: number, pauseMs: number[] }}
 */
export function silenceFromLevels(levels, opts = {}) {
  const threshold = opts.threshold ?? SILENCE_RMS;
  const minMs = opts.minMs ?? LONG_PAUSE_MS;
  const ignoreTrailing = opts.ignoreTrailing !== false;
  const pauseMs = [];
  let runStart = null;
  for (const sample of levels ?? []) {
    if (sample.rms < threshold) {
      if (runStart == null) runStart = sample.at;
      continue;
    }
    if (runStart != null) {
      const duration = sample.at - runStart;
      if (duration >= minMs) pauseMs.push(duration);
      runStart = null;
    }
  }
  if (!ignoreTrailing && runStart != null && levels?.length) {
    const duration = levels[levels.length - 1].at - runStart;
    if (duration >= minMs) pauseMs.push(duration);
  }
  return { longPauses: pauseMs.length, pauseMs };
}

/**
 * Estimate a silence threshold from early samples and a rolling low percentile.
 * @param {{ rms: number, at: number }[]} levels
 * @param {{ floorMs?: number, gain?: number, min?: number }} [opts]
 * @returns {number}
 */
export function calibrateSilenceThreshold(levels, opts = {}) {
  const floorMs = opts.floorMs ?? NOISE_CALIBRATION_MS;
  const gain = opts.gain ?? NOISE_FLOOR_GAIN;
  const min = opts.min ?? SILENCE_RMS;
  const samples = (levels ?? []).filter((sample) => sample.at <= floorMs).map((sample) => sample.rms);
  const pool = samples.length ? samples : (levels ?? []).map((sample) => sample.rms);
  if (!pool.length) return min;
  const sorted = [...pool].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * 0.2)));
  const floor = sorted[index];
  return Math.max(min, floor * gain);
}

function nfkc(text) {
  return String(text ?? "").normalize("NFKC");
}

function rawSliceByPrefix(previous, next, prefixLen) {
  if (next.startsWith(previous) && nfkc(next).startsWith(nfkc(previous))) {
    return next.slice(previous.length);
  }
  let rawPrefix = 0;
  const normalizedPrefix = nfkc(next).slice(0, prefixLen);
  let built = "";
  for (const char of next) {
    built = nfkc(built + char);
    rawPrefix += 1;
    if (built.length >= normalizedPrefix.length && built.startsWith(normalizedPrefix)) break;
  }
  return next.slice(rawPrefix);
}

/** New text extends the entire previous piece (NFKC) and adds at least one character. */
function extendsEntirePrevious(previous, next) {
  const nPrev = nfkc(previous);
  const nNext = nfkc(next);
  return nPrev.length > 0 && nNext.startsWith(nPrev) && nNext.length > nPrev.length;
}

function extensionSuffix(previous, next) {
  const prev = String(previous ?? "");
  const piece = String(next ?? "");
  if (!extendsEntirePrevious(prev, piece)) return null;
  if (piece.startsWith(prev)) return piece.slice(prev.length);
  return rawSliceByPrefix(prev, piece, nfkc(prev).length);
}

function sortedIndices(seenIndices) {
  return [...seenIndices].sort((a, b) => a - b);
}

function latestResultIndex(seenIndices) {
  const order = sortedIndices(seenIndices);
  return order.length ? order[order.length - 1] : -1;
}

function syncTailFromSpans(state) {
  const latest = latestResultIndex(state.seenIndices);
  if (latest < 0) {
    state.lastPiece = "";
    state.tailStart = 0;
    return;
  }
  state.lastPiece = state.indexText.get(latest) ?? "";
  const span = state.indexSpans.get(latest);
  state.tailStart = span?.start ?? 0;
}

function shiftSpansAfter(state, afterIndex, deltaLen) {
  if (deltaLen === 0) return;
  for (const i of sortedIndices(state.seenIndices)) {
    if (i <= afterIndex) continue;
    const span = state.indexSpans.get(i);
    if (!span) continue;
    state.indexSpans.set(i, { start: span.start + deltaLen, end: span.end + deltaLen });
  }
}

/**
 * @returns {{
 *   committed: string,
 *   lastPiece: string,
 *   seenIndices: Set<number>,
 *   indexText: Map<number, string>,
 *   indexSpans: Map<number, { start: number, end: number }>,
 *   tailStart: number,
 * }}
 */
export function createRecognitionTranscriptState() {
  return {
    committed: "",
    lastPiece: "",
    seenIndices: new Set(),
    indexText: new Map(),
    indexSpans: new Map(),
    tailStart: 0,
  };
}

/**
 * Append one recognition final. Same index: replace that slot (identical relist = no-op).
 * New index: replace the previous final only when the new text extends the entire last
 * final (NFKC); otherwise append.
 * @param {ReturnType<typeof createRecognitionTranscriptState>} state
 * @param {string} piece
 * @param {number} resultIndex
 * @param {{ userAgent?: string, eventResultIndex?: number }} [opts]
 */
export function appendRecognitionFinal(state, piece, resultIndex, opts = {}) {
  const text = String(piece ?? "");
  const index = Number(resultIndex);
  const base = { ...state, seenIndices: new Set(state.seenIndices), indexText: new Map(state.indexText) };
  if (!text) return { delta: "", state: base };

  const relisted = base.seenIndices.has(index);

  if (relisted) {
    const prior = base.indexText.get(index) ?? "";
    if (nfkc(prior) === nfkc(text)) {
      return { delta: "", state: base };
    }
    const span = base.indexSpans.get(index) ?? { start: 0, end: 0 };
    const suffix = extensionSuffix(prior, text);
    const revision = suffix == null;
    const oldLen = span.end - span.start;
    base.committed = base.committed.slice(0, span.start) + text + base.committed.slice(span.end);
    base.indexSpans.set(index, { start: span.start, end: span.start + text.length });
    shiftSpansAfter(base, index, text.length - oldLen);
    base.indexText.set(index, text);
    syncTailFromSpans(base);
    const latest = latestResultIndex(base.seenIndices);
    const nonLatest = index !== latest;
    return {
      delta: revision ? "" : suffix,
      full: revision || nonLatest,
      state: base,
    };
  }

  const prevLast = latestResultIndex(base.seenIndices);
  base.seenIndices.add(index);

  if (extendsEntirePrevious(base.lastPiece, text)) {
    const head = base.committed.slice(0, base.tailStart);
    const delta = extensionSuffix(base.lastPiece, text) ?? "";
    const prevSpan = prevLast >= 0 ? base.indexSpans.get(prevLast) : null;
    if (prevSpan) base.indexSpans.set(prevLast, { start: prevSpan.start, end: base.tailStart });
    base.committed = head + text;
    base.indexSpans.set(index, { start: base.tailStart, end: base.tailStart + text.length });
    base.indexText.set(index, text);
    syncTailFromSpans(base);
    return { delta, state: base };
  }

  const start = base.committed.length;
  base.committed += text;
  base.indexSpans.set(index, { start, end: base.committed.length });
  base.lastPiece = text;
  base.tailStart = start;
  base.indexText.set(index, text);
  return { delta: text, state: base };
}

/**
 * Legacy helper kept for incremental tests; delegates to {@link appendRecognitionFinal}.
 * @deprecated Prefer appendRecognitionFinal with explicit indices.
 */
export function recognitionFinalDelta(committed, lastCumulative, piece, opts = {}) {
  const state = createRecognitionTranscriptState();
  state.committed = String(committed ?? "");
  state.lastPiece = String(lastCumulative ?? "");
  if (state.lastPiece) {
    state.seenIndices.add(0);
    state.indexText.set(0, state.lastPiece);
    state.tailStart = Math.max(0, state.committed.length - state.lastPiece.length);
    state.indexSpans.set(0, { start: state.tailStart, end: state.committed.length });
  }
  const index = state.seenIndices.size;
  const userAgent =
    opts.userAgent ?? (opts.cumulative !== false ? "Mozilla/5.0 (Linux; Android)" : "");
  const { delta, state: next } = appendRecognitionFinal(state, piece, index, {
    userAgent,
    eventResultIndex: opts.eventResultIndex,
  });
  return { delta, committed: next.committed, lastCumulative: next.lastPiece };
}

/**
 * Gaps between recognition events. `marks` are milliseconds when speech was heard.
 * @param {number[]} marks
 * @param {{ minMs?: number, endAt?: number }} [opts]
 * @returns {{ longPauses: number, pauseMs: number[] }}
 */
export function silenceFromMarks(marks, opts = {}) {
  const minMs = opts.minMs ?? LONG_PAUSE_MS;
  const times = [...(marks ?? [])].filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  const endAt = Number.isFinite(opts.endAt) ? opts.endAt : times.length ? times[times.length - 1] : 0;
  const pauseMs = [];
  let cursor = 0;
  for (const time of times) {
    const gap = time - cursor;
    if (gap >= minMs) pauseMs.push(gap);
    cursor = time;
  }
  return { longPauses: pauseMs.length, pauseMs };
}

/**
 * Prefer audio levels when they show any speech. Otherwise use recognition
 * timestamps. With neither, report no pauses: silence has to be detectable.
 * @param {{ levels?: { rms: number, at: number }[], speechMarks?: number[], endAt?: number, threshold?: number, minMs?: number }} [input]
 * @returns {{ longPauses: number, pauseMs: number[] }}
 */
export function detectSilence(input = {}) {
  const levels = input.levels ?? [];
  const marks = input.speechMarks ?? [];
  const threshold = input.threshold ?? (levels.length ? calibrateSilenceThreshold(levels, input) : SILENCE_RMS);
  const levelOpts = { ...input, threshold, ignoreTrailing: input.ignoreTrailing !== false };
  const heard = levels.some((sample) => sample.rms >= SILENCE_RMS);
  if (levels.length && heard) return silenceFromLevels(levels, levelOpts);
  if (marks.length) return silenceFromMarks(marks, input);
  if (levels.length) return silenceFromLevels(levels, levelOpts);
  return { longPauses: 0, pauseMs: [] };
}

/**
 * Apply one capture transcript event the way practice / expressions screens store text.
 * @param {string} stored
 * @param {{ text?: string, interim?: boolean, full?: boolean }} info
 * @returns {string}
 */
export function applyCaptureTranscript(stored, info) {
  if (info?.interim) return String(stored ?? "");
  if (info?.full) return String(info.text ?? "");
  return `${String(stored ?? "")}${info?.text ?? ""}`;
}

/**
 * Start ja-JP recognition (interim results) and MediaRecorder on the same stream.
 * If recognition ends while the caller still wants audio, start it again.
 * `stop()` resolves `{ blob, elapsedMs, levels }`. `blob` is null when recording
 * could not start. Level `at` is milliseconds since capture started.
 *
 * @param {object} [opts]
 * @param {MediaStream} opts.stream
 * @param {(info: { text: string, interim: boolean }) => void} [opts.onTranscript]
 * @param {(sample: { rms: number, at: number }) => void} [opts.onLevel]
 * @param {(error: { type: string, message: string }) => void} [opts.onError]
 * @param {() => boolean} [opts.shouldRestart]
 * @returns {{ stop: () => Promise<{ blob: Blob | null, elapsedMs: number, levels: { rms: number, at: number }[] }> }}
 */
export function startCapture(opts = {}) {
  if (!opts.stream) {
    throw new TypeError("startCapture에는 마이크 스트림이 필요합니다.");
  }
  const stream = opts.stream;
  const onTranscript = opts.onTranscript ?? (() => {});
  const onLevel = opts.onLevel ?? (() => {});
  const onError = opts.onError ?? (() => {});
  const shouldRestart = opts.shouldRestart ?? (() => true);
  const clock = opts.now ?? defaultNow;
  const schedule = opts.scheduleLevel ?? defaultScheduleLevel;
  const cancelSchedule = opts.cancelLevel ?? defaultCancelLevel;
  const later = opts.setTimeout ?? setTimeout;
  const cancelLater = opts.clearTimeout ?? clearTimeout;
  const Recorder = opts.MediaRecorder ?? globalThis.MediaRecorder;
  const Rec = opts.SpeechRecognition ?? globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
  const AudioCtx = opts.AudioContext ?? globalThis.AudioContext ?? globalThis.webkitAudioContext;

  const levels = [];
  const startedAt = clock();
  let stopped = false;
  let fatal = false;
  let levelHandle = 0;
  let restartTimer = 0;
  let audioCtx = null;
  let recognition = null;
  let rapid = 0;
  let lastStart = 0;
  let lastInterim = "";
  let sessionCommitted = "";
  let transcriptState = createRecognitionTranscriptState();
  const userAgent = opts.userAgent ?? globalThis.navigator?.userAgent ?? "";

  function publishedTranscript() {
    return sessionCommitted + transcriptState.committed;
  }

  function rotateRecognitionTranscript() {
    const tail = transcriptState.committed;
    if (tail) sessionCommitted += tail;
    transcriptState = createRecognitionTranscriptState();
  }

  if (AudioCtx) {
    try {
      audioCtx = new AudioCtx();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const sample = () => {
        if (stopped) return;
        analyser.getByteTimeDomainData(data);
        const point = { rms: rmsFromTimeDomain(data), at: Math.max(0, clock() - startedAt) };
        levels.push(point);
        try {
          onLevel(point);
        } catch {
          /* a listener must not stop the meter */
        }
        levelHandle = schedule(sample);
      };
      audioCtx.resume?.();
      levelHandle = schedule(sample);
    } catch {
      onError({ type: "analyser", message: "소리 크기를 재지 못했습니다. 받아쓰기와 녹음은 계속합니다." });
    }
  }

  let recorder = null;
  const chunks = [];
  if (Recorder) {
    try {
      recorder = createMediaRecorder(Recorder, stream);
      recorder.ondataavailable = (event) => {
        if (event?.data?.size) chunks.push(event.data);
      };
      recorder.start();
    } catch {
      recorder = null;
      onError({ type: "recorder", message: "녹음을 시작하지 못했습니다. 받아쓰기는 계속합니다." });
    }
  } else {
    onError({ type: "recorder", message: "이 브라우저는 녹음(MediaRecorder)을 지원하지 않습니다." });
  }

  function deliverTranscript(info) {
    try {
      onTranscript(info);
    } catch {
      /* a listener must not stop recognition */
    }
  }

  function startRecognition() {
    if (stopped || fatal || !Rec) return;
    let session;
    try {
      session = new Rec();
    } catch {
      fatal = true;
      onError({ type: "unsupported", message: recognitionErrorHelp("unsupported") });
      return;
    }
    recognition = session;
    rotateRecognitionTranscript();
    session.lang = "ja-JP";
    session.interimResults = true;
    session.continuous = true;
    session.onresult = (event) => {
      const results = event?.results;
      if (!results) return;
      const startIndex = event.resultIndex ?? 0;
      let interimPieces = "";
      for (let i = startIndex; i < results.length; i += 1) {
        const piece = results[i]?.[0]?.transcript ?? "";
        if (results[i]?.isFinal) {
          const { delta, state, full } = appendRecognitionFinal(transcriptState, piece, i, {
            userAgent,
            eventResultIndex: startIndex,
          });
          transcriptState = state;
          if (full) {
            deliverTranscript({
              text: publishedTranscript(),
              interim: false,
              full: true,
              delta,
              resultIndex: i,
            });
          } else if (delta) {
            deliverTranscript({ text: delta, interim: false, resultIndex: i });
          }
          lastInterim = "";
        } else {
          interimPieces += piece;
          deliverTranscript({ text: piece, interim: true, resultIndex: i });
        }
      }
      if (interimPieces) lastInterim = interimPieces;
    };
    session.onerror = (event) => {
      const code = event?.error || "unknown";
      if (
        code === "network" ||
        code === "network-error" ||
        code === "not-allowed" ||
        code === "service-not-allowed" ||
        code === "audio-capture" ||
        code === "language-not-supported"
      ) {
        fatal = true;
      }
      if (code === "no-speech" || code === "aborted") return;
      onError({ type: code, message: recognitionErrorHelp(code) });
    };
    session.onend = () => {
      if (stopped || fatal || recognition !== session) return;
      let restart = true;
      try {
        restart = shouldRestart() !== false;
      } catch {
        restart = false;
      }
      if (!restart) return;
      const since = clock() - lastStart;
      if (since < 500) rapid += 1;
      else rapid = 0;
      if (rapid > 6) {
        fatal = true;
        onError({
          type: "restart",
          message: "음성 인식이 반복해서 끊겼습니다. 녹음은 유지되며, 텍스트로 답을 적을 수 있습니다.",
        });
        return;
      }
      restartTimer = later(() => startRecognition(), 200);
    };
    try {
      lastStart = clock();
      session.start();
    } catch {
      fatal = true;
      onError({ type: "start", message: recognitionErrorHelp("start") });
    }
  }

  if (!Rec) {
    onError({ type: "unsupported", message: recognitionErrorHelp("unsupported") });
  } else {
    startRecognition();
  }

  function flushPendingInterim() {
    const pending = String(lastInterim || "").trim();
    if (!pending) return;
    lastInterim = "";
    transcriptState.committed += pending;
    deliverTranscript({ text: pending, interim: false });
  }

  function waitForRecognitionEnd(active) {
    if (!active) return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        cancelLater(timer);
        resolve();
      };
      const timer = later(finish, RECOGNITION_END_TIMEOUT_MS);
      const prev = active.onend;
      active.onend = (...args) => {
        try {
          prev?.(...args);
        } catch {
          /* preserve session teardown */
        }
        finish();
      };
      try {
        if (typeof active.stop === "function") active.stop();
        else active.abort?.();
      } catch {
        finish();
      }
    });
  }

  let recognitionEndPromise = null;

  function endRecognitionNow() {
    if (recognitionEndPromise) return recognitionEndPromise;
    const active = recognition;
    recognition = null;
    recognitionEndPromise = waitForRecognitionEnd(active).then(() => {
      flushPendingInterim();
    });
    return recognitionEndPromise;
  }

  async function finishCapture() {
    const elapsedMs = Math.max(0, clock() - startedAt);
    await endRecognitionNow();
    const type = recorder?.mimeType || "audio/webm";
    const blob = recorder ? new Blob(chunks, { type }) : null;
    audioCtx?.close?.();
    return { blob, elapsedMs, levels: levels.slice() };
  }

  return {
    stop() {
      stopped = true;
      cancelSchedule(levelHandle);
      cancelLater(restartTimer);
      void endRecognitionNow();
      if (!recorder || recorder.state === "inactive") return finishCapture();
      return new Promise((resolve) => {
        recorder.onstop = () => {
          finishCapture().then(resolve, () => resolve(finishCapture()));
        };
        try {
          recorder.stop();
        } catch {
          finishCapture().then(resolve, () => resolve(finishCapture()));
        }
      });
    },
  };
}

/**
 * @param {Blob | null | undefined} blob
 * @returns {Promise<void>}
 */
export function playBlob(blob) {
  if (!blob || typeof Audio === "undefined") return Promise.resolve();
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  return new Promise((resolve) => {
    const done = () => {
      URL.revokeObjectURL(url);
      resolve();
    };
    audio.onended = done;
    audio.onerror = done;
    audio.play().catch(done);
  });
}

function droppedFillers(previous, next) {
  const left = [...next];
  const dropped = [];
  for (const token of previous) {
    const index = left.indexOf(token);
    if (index === -1) dropped.push(token);
    else left.splice(index, 1);
  }
  return dropped;
}

function createMediaRecorder(Recorder, stream) {
  const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  for (const type of types) {
    try {
      if (typeof Recorder.isTypeSupported === "function" && Recorder.isTypeSupported(type)) {
        return new Recorder(stream, { mimeType: type });
      }
    } catch {
      /* try the next mime */
    }
  }
  return new Recorder(stream);
}

function defaultNow() {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function defaultScheduleLevel(fn) {
  if (typeof requestAnimationFrame === "function") return requestAnimationFrame(fn);
  return setTimeout(() => fn(defaultNow()), 50);
}

function defaultCancelLevel(id) {
  if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(id);
  clearTimeout(id);
}

function japaneseVoices(synth) {
  const current = synth.getVoices();
  if (current.length) return Promise.resolve(current);
  return new Promise((resolve) => {
    const finish = () => resolve(synth.getVoices());
    synth.addEventListener("voiceschanged", finish, { once: true });
    setTimeout(finish, 400);
  });
}
