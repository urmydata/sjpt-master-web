/**
 * Prep/answer countdown. Agent A owns this file.
 * Beep is 880Hz at answer start and end only.
 * The reducer is pure so tests can advance time without a browser.
 * See docs/CONTRACTS.md.
 */

export const BEEP_HZ = 880;

/**
 * @param {{ prep_sec: number, answer_sec: number }} timing
 * @param {{ waitForAudio?: boolean }} [opts]
 */
export function initialTimer(timing, opts = {}) {
  if (timing.prep_sec > 0) {
    return { phase: "preparing", remainingMs: timing.prep_sec * 1000, elapsedMs: 0 };
  }
  if (opts.waitForAudio) {
    return { phase: "warming", remainingMs: timing.answer_sec * 1000, elapsedMs: 0 };
  }
  return { phase: "recording", remainingMs: timing.answer_sec * 1000, elapsedMs: 0 };
}

/**
 * @param {ReturnType<typeof initialTimer>} state
 * @param {number} deltaMs
 * @param {{ prep_sec: number, answer_sec: number }} timing
 * @returns {{ state: ReturnType<typeof initialTimer>, events: { type: "beep" }[] }}
 */
export function advanceTimer(state, deltaMs, timing, opts = {}) {
  if (state.phase === "warming") {
    return { state, events: [] };
  }
  let phase = state.phase;
  let remainingMs = state.remainingMs;
  let elapsedMs = state.elapsedMs;
  const events = [];
  let left = Math.max(0, deltaMs);

  while (left > 0 && phase !== "done") {
    const step = Math.min(left, remainingMs);
    remainingMs -= step;
    elapsedMs += step;
    left -= step;
    if (remainingMs <= 0) {
      if (phase === "preparing") {
        if (opts.waitForAudio) {
          phase = "warming";
          remainingMs = timing.answer_sec * 1000;
          elapsedMs = 0;
        } else {
          events.push({ type: "beep" });
          phase = "recording";
          remainingMs = timing.answer_sec * 1000;
          elapsedMs = 0;
        }
      } else {
        events.push({ type: "beep" });
        phase = "done";
        remainingMs = 0;
      }
    }
  }

  return {
    state: { phase, remainingMs, elapsedMs },
    events,
  };
}

/**
 * @param {number} [freq]
 * @param {number} [durationMs]
 */
export function playBeep(freq = BEEP_HZ, durationMs = 180) {
  const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AudioCtx) return;
  const ctx = new AudioCtx();
  const startTone = () => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    osc.type = "sine";
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    const seconds = Math.max(0.05, durationMs / 1000);
    osc.stop(ctx.currentTime + seconds);
    osc.onended = () => {
      ctx.close?.();
    };
  };
  // The answer beep often runs after TTS, outside the click gesture.
  if (ctx.state === "suspended" && typeof ctx.resume === "function") {
    ctx.resume().then(startTone).catch(() => {});
    return;
  }
  startTone();
}

/**
 * Browser countdown. Calls onChange with the snapshot and the events from that tick.
 * Beeps when an answer phase starts (including a part with no prep) and when it ends.
 * @param {object} opts
 * @param {{ prep_sec: number, answer_sec: number }} opts.timing
 * @param {(state: ReturnType<typeof initialTimer>, events: object[]) => void} opts.onChange
 */
export function createCountdown(opts) {
  const timing = opts.timing;
  const waitForAudio = opts.waitForAudio === true;
  const timerOpts = { waitForAudio };
  let snapshot = initialTimer(timing, timerOpts);
  let handle = 0;
  let last = 0;
  let running = false;
  const beep = opts.beep ?? playBeep;
  const now = opts.now ?? (() => performance.now());
  const schedule = opts.schedule ?? ((fn) => requestAnimationFrame(fn));
  const cancel = opts.cancel ?? ((id) => cancelAnimationFrame(id));

  function frame(time) {
    if (!running) return;
    const delta = Math.max(0, time - last);
    last = time;
    const next = advanceTimer(snapshot, delta, timing, timerOpts);
    snapshot = next.state;
    for (const event of next.events) {
      if (event.type === "beep") beep();
    }
    opts.onChange(snapshot, next.events);
    if (snapshot.phase !== "done") handle = schedule(frame);
    else running = false;
  }

  function skipPrep() {
    if (!running || snapshot.phase !== "preparing") return false;
    if (waitForAudio) {
      snapshot = { phase: "warming", remainingMs: timing.answer_sec * 1000, elapsedMs: 0 };
      last = now();
      opts.onChange(snapshot, []);
      handle = schedule(frame);
      return true;
    }
    beep();
    snapshot = { phase: "recording", remainingMs: timing.answer_sec * 1000, elapsedMs: 0 };
    last = now();
    opts.onChange(snapshot, [{ type: "beep" }]);
    handle = schedule(frame);
    return true;
  }

  function resumeRecording() {
    if (!running || snapshot.phase !== "warming") return false;
    beep();
    snapshot = { phase: "recording", remainingMs: timing.answer_sec * 1000, elapsedMs: 0 };
    last = now();
    opts.onChange(snapshot, [{ type: "beep" }]);
    handle = schedule(frame);
    return true;
  }

  return {
    getState: () => snapshot,
    start() {
      if (running || snapshot.phase === "done") return;
      running = true;
      last = now();
      if (snapshot.phase === "recording" && !waitForAudio) beep();
      opts.onChange(snapshot, []);
      handle = schedule(frame);
    },
    stop() {
      running = false;
      cancel(handle);
    },
    skipPrep,
    resumeRecording,
  };
}