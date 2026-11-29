/**
 * Practice session. Agent A owns this file.
 * M0 probes the microphone and publishes state. It does not record or grade.
 * Agent C renders `getState()` and does not reach into the microphone itself.
 * See docs/CONTRACTS.md for the Attempt this session will eventually return.
 */

import {
  MicDeniedError,
  micDeniedHelp,
  micUnavailableHelp,
  openMicrophone,
  queryMicPermission,
} from "./speech.js?v=__BUILD_SHA__";

/**
 * @param {object} question
 */
export function createPracticeSession(question) {
  let state = {
    questionId: question.id,
    phase: "idle",
    mic: "unknown",
    micHelp: "",
    timing: question.timing,
    transcript: "",
    recording: null,
  };
  const listeners = new Set();

  function emit() {
    for (const listener of listeners) listener(state);
  }

  function setMic(mic, micHelp = "") {
    state = { ...state, mic, micHelp };
    emit();
  }

  async function refreshMic() {
    const perm = await queryMicPermission();
    if (perm === "denied") setMic("denied", micDeniedHelp());
    else if (perm === "granted") setMic("granted", "");
    else setMic(perm, "");
  }

  void refreshMic();

  return {
    getState: () => state,
    /**
     * @param {(state: object) => void} listener
     * @returns {() => void}
     */
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => listeners.delete(listener);
    },
    /** Ask for the mic if the browser still needs a gesture. */
    async checkMic() {
      const perm = await queryMicPermission();
      if (perm === "denied") {
        setMic("denied", micDeniedHelp());
        return;
      }
      if (perm === "granted") {
        setMic("granted", "");
        return;
      }
      try {
        const stream = await openMicrophone();
        for (const track of stream.getTracks()) track.stop();
        setMic("granted", "");
      } catch (error) {
        if (error instanceof MicDeniedError || error?.name === "NotAllowedError") {
          setMic("denied", error instanceof MicDeniedError ? error.message : micDeniedHelp());
          return;
        }
        setMic("unsupported", micUnavailableHelp());
      }
    },
    /**
     * Agent A starts prep/answer timers and capture here.
     * M0 only records that the control exists.
     */
    start() {
      state = { ...state, phase: "idle" };
      emit();
    },
    stop() {
      state = { ...state, phase: "idle" };
      emit();
    },
    /**
     * Agent A returns an Attempt. M0 has nothing to grade yet.
     * @returns {null}
     */
    finish() {
      return null;
    },
    dispose() {
      listeners.clear();
    },
  };
}
