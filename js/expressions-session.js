/**
 * Expression drill runtime. Uses injected clock; does not load AI or gradeAnswer.
 */

import { gradeDrillItem, phaseClocks, pickDrill } from "./expressions-drill.js";
import { gradeExpressionCard } from "./expressions-review.js";
import { functionLabel } from "./expressions.js";
import {
  micDeniedHelp,
  openMicrophone,
  queryMicPermission,
  speakJapanese,
  applyCaptureTranscript,
  startCapture,
  stopSpeaking,
} from "./speech.js";
import { loadState, saveState } from "./store.js";
import { h } from "./views/dom.js";
import { renderClozePrompt, renderJaParagraph } from "./views/japanese.js";

const FATAL_RECOGNITION = new Set([
  "network",
  "not-allowed",
  "audio-capture",
  "language-not-supported",
  "service-not-allowed",
]);

/** @type {Record<string, string>} */
export const DRILL_REASON_KO = {
  empty: "들리지 않았습니다",
  miss: "표현이 받아쓰기에 없습니다",
  short: "문장이 짧습니다",
};

function defaultClock() {
  return {
    now: () => performance.now(),
    schedule: (fn, ms) => setTimeout(() => fn(performance.now()), ms),
    cancel: (id) => clearTimeout(id),
  };
}

function speechMissingHelp() {
  return "이 브라우저는 일본어 음성 인식을 제공하지 않습니다. 키보드로 입력하면 같은 기준으로 채점합니다.";
}

/**
 * @param {string} text
 * @param {string} blank
 */
export function clozeExample(text, blank) {
  if (!text || !blank) return text;
  const index = text.indexOf(blank);
  if (index < 0) return text;
  return `${text.slice(0, index)}＿＿＿${text.slice(index + blank.length)}`;
}

/**
 * @param {object} options
 * @param {HTMLElement} options.root
 * @param {object[]} options.expressions
 * @param {object} options.query
 * @param {object} [options.deps]
 */
export function mountExprDrill({ root, expressions, query, deps = {} }) {
  const clock = { ...defaultClock(), ...deps.clock };
  const byId = Object.fromEntries(expressions.map((e) => [e.id, e]));
  const mode = ["shadow", "cloze", "koja"].includes(query.mode) ? query.mode : "shadow";
  const filter = {
    part: query.part ?? "all",
    function: query.fn ?? "all",
    level: query.level ?? "all",
    wrongOnly: query.wrong === "1",
    cards: loadState().expressions.cards,
  };
  const focusId = query.focus || null;
  const dueOnly = query.due === "1";

  let disposed = false;
  /** @type {"setup"|"run"|"feedback"|"paused"} */
  let uiPhase = "setup";
  /** @type {"listen"|"prep"|"answer"|"feedback"} */
  let runPhase = "prep";
  let capture = null;
  let stream = null;
  let phaseTimer = 0;
  let feedbackTimer = 0;
  let phaseEndsAt = 0;
  let remainingMs = 0;
  let transcript = "";
  let interim = "";
  let inputMode = "speech";
  let hiddenListener = null;

  const promptEl = root.querySelector("[data-expr-prompt]");
  const setupEl = root.querySelector("[data-expr-setup]");
  const runEl = root.querySelector("[data-expr-run]");
  const clockEl = root.querySelector("[data-expr-clock]");
  const feedbackEl = root.querySelector("[data-expr-feedback]");
  const transcriptEl = root.querySelector("[data-expr-transcript]");
  const textWrap = root.querySelector("[data-expr-text]");
  const textArea = root.querySelector("[data-expr-textarea]");
  const confirmBtn = root.querySelector("[data-expr-confirm]");
  const skipBtn = root.querySelector("[data-expr-skip]");
  const resumeBtn = root.querySelector("[data-expr-resume]");
  const startBtn = root.querySelector("[data-expr-start]");
  const countLine = root.querySelector("[data-expr-count]");
  const micLine = root.querySelector("[data-expr-mic]");
  const listenActions = root.querySelector("[data-expr-listen-actions]");

  function readSettings() {
    return loadState().expressions.settings ?? { koja_prep_sec: 5, koja_answer_sec: 8 };
  }

  function previewItems() {
    filter.cards = loadState().expressions.cards;
    if (query.retry) {
      const ids = String(query.retry).split(",").map((id) => id.trim()).filter(Boolean);
      return ids
        .filter((id) => byId[id])
        .map((id, index) => ({ expr_id: id, example_index: index % 2 }));
    }
    const seed = Date.now();
    return pickDrill(expressions, filter.cards, {
      seed,
      filter,
      focusId,
      dueOnly,
    });
  }

  function session() {
    return loadState().expressions.session;
  }

  function currentItem(s) {
    return s?.items?.[s.cursor] ?? null;
  }

  function expressionFor(item) {
    return item ? byId[item.expr_id] : null;
  }

  function exampleFor(item, expr) {
    if (!expr || !item) return null;
    return expr.examples?.[item.example_index] ?? expr.examples?.[0] ?? null;
  }

  function setPhaseAttr(phase) {
    root.dataset.phase = phase;
    uiPhase = phase;
  }

  function showSetup(show) {
    if (setupEl) setupEl.hidden = !show;
    if (runEl) runEl.hidden = show;
  }

  function persist(patch) {
    const state = loadState();
    state.expressions.session = patch;
    saveState(state);
  }

  function finish(status) {
    const active = session();
    if (!active) return;
    const finished = { ...active, status, finished_at: Date.now() };
    const state = loadState();
    state.expressions.sessions = [...(state.expressions.sessions ?? []), finished].slice(-20);
    state.expressions.session = null;
    saveState(state);
    location.hash = "#/expr/result";
  }

  function gradeOpen(s, text) {
    const item = currentItem(s);
    const expr = expressionFor(item);
    const ex = exampleFor(item, expr);
    if (!item || !expr || !ex) return s;
    const trimmed = String(text ?? transcript).trim();
    const grade = !trimmed
      ? { result: "fail", reason: "empty" }
      : gradeDrillItem(trimmed, expr, ex, s.mode);
    const items = s.items.map((row, index) =>
      index === s.cursor
        ? { ...row, transcript: String(text ?? transcript).trim(), result: grade.result, reason: grade.reason }
        : row,
    );
    const state = loadState();
    const card = gradeExpressionCard(state.expressions.cards[expr.id], grade.result === "pass");
    state.expressions.cards = { ...state.expressions.cards, [expr.id]: card };
    saveState(state);
    return { ...s, items };
  }

  function resumeOrFail(s) {
    const item = currentItem(s);
    if (!item || item.result != null) return s;
    const expr = expressionFor(item);
    const ex = exampleFor(item, expr);
    if (!expr || !ex) return s;
    const text = String(item.transcript || "").trim();
    const grade = text
      ? gradeDrillItem(text, expr, ex, s.mode)
      : { result: "fail", reason: "empty" };
    if (grade.result === "pass") return gradeOpen(s, text);
    return gradeOpen(s, text);
  }

  function furiganaEnabled() {
    return loadState().profile.furigana_enabled !== false;
  }

  function renderPrompt(s) {
    if (!promptEl) return;
    promptEl.replaceChildren();
    const item = currentItem(s);
    const expr = expressionFor(item);
    const ex = exampleFor(item, expr);
    if (!expr || !ex) {
      promptEl.append(el("p", null, "표현을 불러오지 못했습니다."));
      return;
    }
    const showFuri = furiganaEnabled();
    if (s.mode === "koja") {
      promptEl.append(h("p", { class: "ko" }, [expr.ko]));
      promptEl.append(h("span", { class: "chip" }, [functionLabel(expr.function)]));
    } else if (s.mode === "cloze") {
      promptEl.append(renderClozePrompt(ex.ja, ex.ja_furigana, ex.blank ?? expr.blank, showFuri));
      promptEl.append(h("p", { class: "ko" }, [ex.ko]));
    } else {
      promptEl.append(renderJaParagraph(ex.ja_furigana, ex.ja, showFuri));
      promptEl.append(h("p", { class: "ko" }, [ex.ko]));
    }
  }

  function el(tag, className, text, lang) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (lang) node.lang = lang;
    if (text != null) node.textContent = text;
    return node;
  }

  function updateClock() {
    if (!clockEl) return;
    const left = Math.max(0, Math.ceil((phaseEndsAt - clock.now()) / 1000));
    clockEl.textContent = String(left);
  }

  function clearTimers() {
    if (phaseTimer) clock.cancel(phaseTimer);
    if (feedbackTimer) clock.cancel(feedbackTimer);
    phaseTimer = 0;
    feedbackTimer = 0;
  }

  async function stopCapture() {
    const handle = capture;
    capture = null;
    if (handle) {
      try {
        await handle.stop();
      } catch {
        /* ignore */
      }
    }
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
    }
  }

  function fatalRecognition(error) {
    return FATAL_RECOGNITION.has(error?.type || "");
  }

  async function ensureCapture() {
    if (inputMode === "text" || disposed || capture) return;
    try {
      capture = startCapture({
        openStream: openMicrophone,
        onStreamReady: (opened) => {
          if (disposed) {
            for (const track of opened.getTracks()) track.stop();
            return;
          }
          stream = opened;
        },
        onTranscript: (info) => {
          if (disposed || uiPhase === "paused" || runPhase !== "answer") return;
          if (info?.recognitionSession) {
            interim = "";
            if (transcriptEl) transcriptEl.textContent = transcript;
            return;
          }
          if (info.interim) {
            interim = info.text || "";
            if (transcriptEl) transcriptEl.textContent = `${transcript}${interim}`;
            return;
          }
          transcript = applyCaptureTranscript(transcript, info);
          interim = "";
          if (transcriptEl) transcriptEl.textContent = transcript;
          const s = session();
          if (s?.status === "running") {
            persist({
              ...s,
              items: s.items.map((row, index) =>
                index === s.cursor ? { ...row, transcript } : row,
              ),
            });
          }
        },
        onError: (error) => {
          if (disposed) return;
          if (fatalRecognition(error)) {
            inputMode = "text";
            showText(true);
            if (textWrap) {
              const note = document.createElement("p");
              note.className = "alert";
              note.textContent = "음성 인식에 연결하지 못했습니다. 키보드로 입력해 주세요.";
              textWrap.prepend(note);
            }
          }
        },
        shouldRestart: () => !disposed && uiPhase === "run" && runPhase === "answer",
      });
    } catch {
      inputMode = "text";
      showText(true);
    }
  }

  function showText(on) {
    if (!textWrap) return;
    textWrap.hidden = !on;
    if (on) textArea?.focus();
  }

  function schedulePhase(ms, fn) {
    clearTimers();
    remainingMs = ms;
    phaseEndsAt = clock.now() + ms;
    updateClock();
    phaseTimer = clock.schedule(() => {
      if (!disposed && uiPhase !== "paused") fn();
    }, ms);
  }

  async function runListen(s) {
    runPhase = "listen";
    if (listenActions) listenActions.hidden = true;
    const ex = exampleFor(currentItem(s), expressionFor(currentItem(s)));
    const listenMs = phaseClocks(s.mode, readSettings()).listen || 15000;
    const profile = loadState().profile;
    const endListen = () => {
      if (disposed || runPhase !== "listen") return;
      runPhase = "answer";
      beginAnswer(s);
    };
    schedulePhase(listenMs, endListen);
    if (ex?.ja) {
      try {
        await speakJapanese(ex.ja, profile.tts_rate);
      } catch {
        const note = el("p", "alert", "일본어 음성을 재생하지 못했습니다. 문장은 화면에 있습니다.");
        promptEl?.append(note);
        if (listenActions) {
          listenActions.hidden = false;
          listenActions.querySelector("[data-expr-relisten]")?.addEventListener("click", () => {
            void speakJapanese(ex.ja, profile.tts_rate);
          }, { once: true });
          listenActions.querySelector("[data-expr-speak]")?.addEventListener("click", () => {
            clearTimers();
            endListen();
          }, { once: true });
        }
      }
      if (!disposed && runPhase === "listen") {
        clearTimers();
        endListen();
      }
    }
  }

  function beginPrep(s) {
    runPhase = "prep";
    const ms = phaseClocks(s.mode, readSettings()).prep;
    schedulePhase(ms, () => beginAnswer(s));
  }

  function beginAnswer(s) {
    runPhase = "answer";
    const ms = phaseClocks(s.mode, readSettings()).answer;
    showText(inputMode === "text");
    if (inputMode !== "text") void ensureCapture();
    schedulePhase(ms, () => void gradeCurrent(s));
  }

  async function gradeCurrent(s, overrideText) {
    clearTimers();
    await stopCapture();
    const merged = overrideText ?? `${transcript}${interim}`.trim();
    interim = "";
    const graded = gradeOpen(s, merged);
    persist(graded);
    const item = currentItem(graded);
    const expr = expressionFor(item);
    setPhaseAttr("feedback");
    runPhase = "feedback";
    const pass = item?.result === "pass";
    if (feedbackEl) {
      feedbackEl.replaceChildren(
        el("p", pass ? "ok" : "miss", pass ? "통과" : DRILL_REASON_KO[item?.reason ?? "miss"] ?? "실패"),
      );
      if (expr?.ja) {
        feedbackEl.append(renderJaParagraph(expr.ja_furigana, expr.ja, furiganaEnabled()));
      }
    }
    feedbackTimer = clock.schedule(() => nextItem(graded), 1000);
  }

  function nextItem(s) {
    if (disposed) return;
    const nextCursor = s.cursor + 1;
    if (nextCursor >= s.items.length) {
      finish("completed");
      return;
    }
    transcript = "";
    interim = "";
    const next = {
      ...s,
      cursor: nextCursor,
      items: s.items.map((row, index) =>
        index === nextCursor ? { ...row, transcript: "", result: null, reason: null } : row,
      ),
    };
    persist(next);
    renderPrompt(next);
    if (transcriptEl) transcriptEl.textContent = "";
    setPhaseAttr("run");
    startItemPhases(next);
  }

  function startItemPhases(s) {
    if (s.mode === "shadow") void runListen(s);
    else beginPrep(s);
  }

  function enterRun(s) {
    showSetup(false);
    setPhaseAttr("run");
    renderPrompt(s);
    if (transcriptEl) transcriptEl.textContent = transcript;
    const profile = loadState().profile;
    if (profile.text_input_mode) {
      inputMode = "text";
      showText(true);
    }
    startItemPhases(s);
  }

  function pauseForHidden() {
    if (uiPhase !== "run" || disposed) return;
    remainingMs = Math.max(0, phaseEndsAt - clock.now());
    clearTimers();
    stopSpeaking();
    void stopCapture();
    setPhaseAttr("paused");
  }

  function resumeFromPause() {
    if (disposed) return;
    const s = session();
    if (!s) return;
    setPhaseAttr("run");
    if (runPhase === "listen") void runListen(s);
    else if (runPhase === "prep") schedulePhase(remainingMs, () => beginAnswer(s));
    else if (runPhase === "answer") {
      schedulePhase(remainingMs, () => void gradeCurrent(s));
      if (inputMode !== "text") void ensureCapture();
    }
  }

  function alignResume(s) {
    let next = { ...s };
    while (next.cursor < next.items.length) {
      const item = next.items[next.cursor];
      if (item.result != null) {
        next = { ...next, cursor: next.cursor + 1 };
        continue;
      }
      next = resumeOrFail(next);
      persist(next);
      if (next.items[next.cursor]?.result != null) {
        next = { ...next, cursor: next.cursor + 1 };
        continue;
      }
      break;
    }
    return next;
  }

  async function start(resume) {
    let s = session();
    if (!resume || !s || s.status !== "running") {
      const items = previewItems();
      if (!items.length) return;
      const seed = Date.now();
      s = {
        id: `expr-${seed}`,
        mode,
        status: "running",
        started_at: seed,
        finished_at: null,
        seed,
        cursor: 0,
        items: items.map((row) => ({
          expr_id: row.expr_id,
          example_index: row.example_index,
          transcript: "",
          result: null,
          reason: null,
        })),
      };
      persist(s);
    } else {
      s = alignResume(s);
      if (s.cursor >= s.items.length) {
        finish("completed");
        return;
      }
      transcript = String(currentItem(s)?.transcript || "");
    }
    enterRun(s);
  }

  async function refreshMic() {
    if (!micLine) return;
    const perm = await queryMicPermission();
    if (disposed) return;
    if (perm === "denied") {
      micLine.textContent = `${micDeniedHelp()} 마이크 없이 키보드로 할 수 있습니다.`;
      return;
    }
    if (perm === "granted") {
      micLine.textContent = "마이크 사용 가능";
      return;
    }
    if (!globalThis.SpeechRecognition && !globalThis.webkitSpeechRecognition) {
      micLine.textContent = speechMissingHelp();
      inputMode = "text";
      return;
    }
    micLine.textContent = "마이크 없이 키보드로 할 수 있습니다.";
  }

  const items = previewItems();
  if (countLine) {
    const n = items.length;
    countLine.textContent =
      n < 10 ? `${n}문항 (조건에 맞는 표현이 ${n}개)` : `${n}문항`;
  }

  void refreshMic();

  startBtn?.addEventListener("click", () => {
    const resume = session()?.status === "running";
    void start(resume);
  });

  skipBtn?.addEventListener("click", () => {
    const s = session();
    if (!s || uiPhase !== "run") return;
    const text = String(transcript || textArea?.value || "").trim();
    void gradeCurrent(s, text);
  });

  confirmBtn?.addEventListener("click", () => {
    const s = session();
    if (!s || runPhase !== "answer") return;
    void gradeCurrent(s, String(textArea?.value || "").trim());
  });

  resumeBtn?.addEventListener("click", () => resumeFromPause());

  root.querySelector("[data-expr-abandon]")?.addEventListener("click", () => {
    const s = session();
    if (!s) return;
    finish("abandoned");
  });

  root.querySelector("[data-expr-prep-step]")?.addEventListener("change", (event) => {
    const state = loadState();
    state.expressions.settings.koja_prep_sec = Number(event.target.value);
    saveState(state);
  });

  root.querySelector("[data-expr-ans-step]")?.addEventListener("change", (event) => {
    const state = loadState();
    state.expressions.settings.koja_answer_sec = Number(event.target.value);
    saveState(state);
  });

  hiddenListener = () => {
    if (document.hidden) pauseForHidden();
  };
  document.addEventListener("visibilitychange", hiddenListener);

  return {
    dispose() {
      disposed = true;
      clearTimers();
      stopSpeaking();
      void stopCapture();
      document.removeEventListener("visibilitychange", hiddenListener);
    },
  };
}