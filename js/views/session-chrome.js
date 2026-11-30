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
 * @param {string} transcript
 * @param {{ audioId?: string | null, errorCode?: string, textInputEnabled?: boolean, practiceHref?: string, settingsHref?: string }} [opts]
 * @returns {{ kind: "empty" } | { kind: "audio-only", errorCode: string, textInputEnabled: boolean, practiceHref: string, settingsHref: string } | { kind: "text", text: string }}
 */
export function resultTranscriptMode(transcript, opts = {}) {
  const text = String(transcript || "").trim();
  if (text) return { kind: "text", text };
  if (opts.audioId) {
    return {
      kind: "audio-only",
      errorCode: String(opts.errorCode || ""),
      textInputEnabled: Boolean(opts.textInputEnabled),
      practiceHref: opts.practiceHref || "#/settings",
      settingsHref: opts.settingsHref || "#/settings",
    };
  }
  return { kind: "empty" };
}