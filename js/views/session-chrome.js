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
  if (!message) return null;
  return {
    message,
    code: String(state?.recognitionErrorCode || "").trim(),
  };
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