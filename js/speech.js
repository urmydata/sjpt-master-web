/**
 * Speech boundary for the practice flow.
 * Agent A owns this file. Agent C calls these functions and does not reimplement them.
 *
 * M0 implements permission checks, the denied-mic how-to, TTS, and playback.
 * `startCapture` stays a stub until Agent A wires ja-JP SpeechRecognition,
 * MediaRecorder, and RMS levels together. See docs/CONTRACTS.md.
 */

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
 * Speak Japanese with speechSynthesis. Resolves when playback ends or fails.
 * @param {string} text Use question.ja_tts, not the furigana markup.
 * @param {number} [rate] 0.75 slow, 1 exam, 1.2 fast
 * @returns {Promise<void>}
 */
export async function speakJapanese(text, rate = 1) {
  const synth = globalThis.speechSynthesis;
  if (!synth || !text) return;
  const voices = await japaneseVoices(synth);
  await new Promise((resolve) => {
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "ja-JP";
    utter.rate = rate;
    const voice = pickJapaneseVoice(voices);
    if (voice) utter.voice = voice;
    utter.onend = () => resolve();
    utter.onerror = () => resolve();
    synth.cancel();
    synth.speak(utter);
  });
}

export function stopSpeaking() {
  globalThis.speechSynthesis?.cancel();
}

/**
 * Agent A replaces this stub.
 * Start ja-JP recognition (interim results) and MediaRecorder on the same stream.
 * On Android Chrome, if recognition ends while the answer timer is still running,
 * start it again.
 *
 * @param {object} opts
 * @param {MediaStream} opts.stream
 * @param {(info: { text: string, interim: boolean }) => void} opts.onTranscript
 * @param {(sample: { rms: number, at: number }) => void} [opts.onLevel]
 * @returns {{ stop: () => Promise<{ blob: Blob, elapsedMs: number, levels: { rms: number, at: number }[] }> }}
 */
export function startCapture() {
  throw new Error("startCapture는 아직 연결되지 않았습니다. js/speech.js의 Agent A가 녹음과 받아쓰기를 구현합니다.");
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

function japaneseVoices(synth) {
  const current = synth.getVoices();
  if (current.length) return Promise.resolve(current);
  return new Promise((resolve) => {
    const finish = () => resolve(synth.getVoices());
    synth.addEventListener("voiceschanged", finish, { once: true });
    setTimeout(finish, 400);
  });
}
