/**
 * Pure helpers for practice / exam session chrome (transcript + alerts).
 */

const PLACEHOLDER = "아직 받아쓴 문장이 없습니다.";

/**
 * @param {object} state
 * @returns {{ committed: string, interim: string, placeholder: string, showInterim: boolean }}
 */
export function sessionTranscriptView(state) {
  const committed = String(state?.transcript || "").trim();
  const interimRaw = String(state?.interim || "");
  const recording = state?.phase === "recording";
  const showInterim = recording && Boolean(interimRaw);
  if (!committed && !showInterim) {
    return { committed: PLACEHOLDER, interim: "", showInterim: false, placeholder: PLACEHOLDER };
  }
  return {
    committed,
    interim: showInterim ? interimRaw : "",
    showInterim,
    placeholder: "",
  };
}

/**
 * @param {object} state
 * @returns {{ message: string, code: string } | null}
 */
export function sessionRecognitionAlert(state) {
  const message = String(state?.recognitionError || "").trim();
  const clip = clipSuspicionHint(state);
  if (!message && !clip) return null;
  return {
    message: clip ? `${clip} ${message}`.trim() : message,
    code: String(state?.recognitionErrorCode || "").trim(),
  };
}

/**
 * @param {object} state
 * @returns {string}
 */
export function clipSuspicionHint(state) {
  const diag = state?.recognitionDiagnostics;
  const text = String(state?.transcript || "").trim();
  if (!diag || !text || state?.phase !== "recording") return "";
  const latency = diag.audioStartLatencyMs ?? diag.timings?.startToAudioStartMs;
  if (Number.isFinite(latency) && latency < 200 && text.length < 8) {
    return "마이크가 늦게 켜져 앞부분이 잘렸을 수 있어요. 설정에서 블루투스 이어폰 옵션을 켜 보세요.";
  }
  return "";
}

/**
 * @param {object} [diag]
 * @returns {string}
 */
export function formatRecognitionErrorSummary(diag) {
  const rows = Array.isArray(diag?.errors) ? diag.errors : [];
  const fromLog = rows.map((row) => String(row?.code || "").trim()).filter(Boolean);
  if (fromLog.length) return fromLog.join(", ");
  return String(diag?.lastErrorCode || "").trim();
}

/**
 * @param {string} transcript
 * @param {{ audioId?: string | null, errorCode?: string, diagnostics?: object, speechAttempt?: boolean, textInputEnabled?: boolean, practiceHref?: string, settingsHref?: string }} [opts]
 * @returns {{ kind: "empty" } | { kind: "audio-only", errorSummary: string, textInputEnabled: boolean, practiceHref: string, settingsHref: string } | { kind: "no-transcript", errorSummary: string, textInputEnabled: boolean, practiceHref: string, settingsHref: string } | { kind: "text", text: string }}
 */
export function resultTranscriptMode(transcript, opts = {}) {
  const text = String(transcript || "").trim();
  if (text) return { kind: "text", text };
  const errorSummary = formatRecognitionErrorSummary(opts.diagnostics)
    || String(opts.errorCode || "").trim();
  const links = {
    textInputEnabled: Boolean(opts.textInputEnabled),
    practiceHref: opts.practiceHref || "#/settings",
    settingsHref: opts.settingsHref || "#/settings",
  };
  if (opts.audioId) {
    return { kind: "audio-only", errorSummary, ...links };
  }
  if (errorSummary || opts.speechAttempt) {
    return { kind: "no-transcript", errorSummary, ...links };
  }
  return { kind: "empty" };
}