/**
 * Speech-recognition session counters for practice troubleshooting.
 */

import { BUILD_SHA } from "./build.js";

/**
 * @param {string} [ua]
 * @returns {string}
 */
export function shortUserAgent(ua) {
  const raw = String(ua || "");
  if (!raw) return "unknown";
  const lower = raw.toLowerCase();
  if (lower.includes("android")) {
    if (lower.includes("chrome")) return "Android Chrome";
    if (lower.includes("samsung")) return "Android Samsung";
    return "Android";
  }
  if (lower.includes("iphone") || lower.includes("ipad")) {
    if (lower.includes("crios")) return "iOS Chrome";
    if (lower.includes("safari")) return "iOS Safari";
    return "iOS";
  }
  if (lower.includes("mac os")) {
    if (lower.includes("chrome")) return "macOS Chrome";
    if (lower.includes("safari")) return "macOS Safari";
    return "macOS";
  }
  if (lower.includes("windows")) {
    if (lower.includes("chrome")) return "Windows Chrome";
    if (lower.includes("edg")) return "Windows Edge";
    return "Windows";
  }
  if (lower.includes("linux") && lower.includes("chrome")) return "Linux Chrome";
  return raw.slice(0, 48);
}

/**
 * @param {{ userAgent?: string, buildSha?: string }} [seed]
 */
/**
 * @param {string} [ua]
 * @returns {boolean}
 */
export function isAndroidClient(ua) {
  return /android/i.test(String(ua || ""));
}

/**
 * @param {{ userAgent?: string, androidRecordWithSpeech?: boolean }} [opts]
 * @returns {{ android: boolean, recordAudio: boolean, captureMode: "sr-only" | "sr+recorder", continuous: boolean }}
 */
export function resolveCapturePlan(opts = {}) {
  const ua = String(opts.userAgent || "");
  const android = isAndroidClient(ua);
  const androidRecord = opts.androidRecordWithSpeech === true;
  const recordAudio = android ? androidRecord : true;
  return {
    android,
    recordAudio,
    captureMode: recordAudio ? "sr+recorder" : "sr-only",
    continuous: android ? false : true,
  };
}

export function createRecognitionDiagnostics(seed = {}) {
  return {
    captureMode: "",
    continuous: null,
    sessionCount: 0,
    restartCount: 0,
    resultEventCount: 0,
    finalCharCount: 0,
    interimCharCount: 0,
    abortedCount: 0,
    noSpeechCount: 0,
    lastErrorCode: "",
    lastEvent: null,
    errors: [],
    timings: {
      startToAudioStartMs: null,
      startToSoundStartMs: null,
      startToSpeechStartMs: null,
      startToFirstResultMs: null,
      recorderOpenedAtMs: null,
      audioReadyFallbackMs: null,
    },
    micTrackLabel: "",
    webAudioSkipped: false,
    srOnlyRetry: false,
    audioReadySource: "",
    preWarmMs: null,
    btEarbuds: false,
    audioStartLatencyMs: null,
    userAgentShort: shortUserAgent(seed.userAgent),
    buildSha: seed.buildSha ?? BUILD_SHA,
  };
}

/**
 * @param {ReturnType<typeof createRecognitionDiagnostics>} diag
 * @param {object} info
 */
export function recordRecognitionEvent(diag, info) {
  if (!diag || !info) return;
  diag.resultEventCount += 1;
  const text = String(info.text ?? "");
  if (info.interim) diag.interimCharCount += text.length;
  else diag.finalCharCount += text.length;
  const shape = {
    interim: Boolean(info.interim),
    full: Boolean(info.full),
    flush: Boolean(info.flush),
    recognitionSession: Boolean(info.recognitionSession),
    resultIndex: Number.isFinite(info.resultIndex) ? info.resultIndex : null,
    textLen: text.length,
  };
  diag.lastEvent = shape;
}

/**
 * @param {ReturnType<typeof createRecognitionDiagnostics>} diag
 * @param {string} code
 */
export function recordRecognitionError(diag, code, atMs = null) {
  if (!diag) return;
  const type = String(code || "unknown");
  diag.lastErrorCode = type;
  if (type === "aborted") diag.abortedCount += 1;
  if (type === "no-speech") diag.noSpeechCount += 1;
  if (!Array.isArray(diag.errors)) diag.errors = [];
  diag.errors.push({
    code: type,
    atMs: Number.isFinite(atMs) ? Math.round(atMs) : null,
  });
}

/**
 * @param {ReturnType<typeof createRecognitionDiagnostics>} diag
 * @param {string} key
 * @param {number} ms
 */
export function recordRecognitionTiming(diag, key, ms) {
  if (!diag?.timings || !Number.isFinite(ms)) return;
  if (diag.timings[key] == null) diag.timings[key] = Math.round(ms);
}

/**
 * @param {ReturnType<typeof createRecognitionDiagnostics>} diag
 * @returns {object}
 */
export function snapshotRecognitionDiagnostics(diag) {
  if (!diag) return null;
  return { ...diag, lastEvent: diag.lastEvent ? { ...diag.lastEvent } : null };
}

/**
 * Merge speech capture counters with practice-owned gate timing fields.
 * @param {ReturnType<typeof createRecognitionDiagnostics> | null} capture
 * @param {{ preWarmMs?: number | null, btEarbuds?: boolean, audioStartLatencyMs?: number | null } | null} gate
 */
export function mergeRecognitionDiagnostics(capture, gate) {
  if (!capture && !gate) return null;
  const base = capture ? { ...capture } : createRecognitionDiagnostics();
  if (!gate) return snapshotRecognitionDiagnostics(base);
  return snapshotRecognitionDiagnostics({
    ...base,
    preWarmMs: gate.preWarmMs ?? base.preWarmMs,
    btEarbuds: gate.btEarbuds === true,
    audioStartLatencyMs: gate.audioStartLatencyMs ?? base.audioStartLatencyMs,
  });
}

/**
 * @param {object} diag
 * @returns {string}
 */
export function formatRecognitionDiagnostics(diag) {
  if (!diag) return "";
  const last = diag.lastEvent
    ? `interim=${diag.lastEvent.interim} full=${diag.lastEvent.full} flush=${diag.lastEvent.flush} session=${diag.lastEvent.recognitionSession} idx=${diag.lastEvent.resultIndex} len=${diag.lastEvent.textLen}`
    : "none";
  const timings = diag.timings || {};
  const errLog = (diag.errors || []).map((row) => `${row.code}@${row.atMs ?? "?"}ms`).join(",");
  return [
    `mode=${diag.captureMode || "–"}`,
    `continuous=${diag.continuous === true ? "yes" : diag.continuous === false ? "no" : "–"}`,
    `sessions=${diag.sessionCount}`,
    `restarts=${diag.restartCount}`,
    `lastError=${diag.lastErrorCode || "none"}`,
    `errors=${errLog || "none"}`,
    `audioStart=${timings.startToAudioStartMs ?? "–"}ms`,
    `soundStart=${timings.startToSoundStartMs ?? "–"}ms`,
    `speechStart=${timings.startToSpeechStartMs ?? "–"}ms`,
    `firstResult=${timings.startToFirstResultMs ?? "–"}ms`,
    `recorderAt=${timings.recorderOpenedAtMs ?? "–"}ms`,
    `audioReady=${diag.audioReadySource || "–"}`,
    `fallback=${timings.audioReadyFallbackMs ?? "–"}ms`,
    `mic=${diag.micTrackLabel || "–"}`,
    `webAudioSkip=${diag.webAudioSkipped ? "yes" : "no"}`,
    `srRetry=${diag.srOnlyRetry ? "yes" : "no"}`,
    `preWarm=${diag.preWarmMs ?? "–"}ms`,
    `bt=${diag.btEarbuds ? "yes" : "no"}`,
    `audioLatency=${diag.audioStartLatencyMs ?? "–"}ms`,
    `events=${diag.resultEventCount}`,
    `finalChars=${diag.finalCharCount}`,
    `interimChars=${diag.interimCharCount}`,
    `aborted=${diag.abortedCount}`,
    `noSpeech=${diag.noSpeechCount}`,
    `lastEvent=${last}`,
    `ua=${diag.userAgentShort}`,
    `build=${diag.buildSha}`,
  ].join(" · ");
}