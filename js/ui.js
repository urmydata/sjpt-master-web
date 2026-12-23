/**
 * Screens. Agent C owns this file: home, part/level select, question view,
 * practice chrome, result, weak-review, settings, backup.
 * Speech, timers, grading, and AI stay in their own modules.
 * View helpers live in js/views/ (diff, radar, report, device, dom).
 * See docs/CONTRACTS.md.
 *
 * Optional fields read when Agent A or B add them, ignored when absent:
 * - session.remainingMs
 * - comment findings[].message / repair / label, and ai.prepareModel / ai.deleteModel
 */

import * as aiApi from "./ai.js?v=__BUILD_SHA__";
import { BUILD_SHA } from "./build.js?v=__BUILD_SHA__";
import {
  chromeNoticeModel,
  readChromeNoticeDismissed,
  writeChromeNoticeDismissed,
} from "./chrome-notice.js?v=__BUILD_SHA__";
import { formatRecognitionDiagnostics } from "./recognition-diagnostics.js?v=__BUILD_SHA__";
import { createVersionChecker } from "./version-check.js?v=__BUILD_SHA__";
import { LEVELS, PART_META, loadQuestions, questionsByPart } from "./content.js?v=__BUILD_SHA__";
import { createExamRecord, createExamRun, emptyExamItem } from "./exam.js?v=__BUILD_SHA__";
import {
  drawExam,
  excludeFromState,
  orderManual,
  resolveBlueprint,
} from "./exam-blueprint.js?v=__BUILD_SHA__";
import { DISCLAIMER_KO, gradeAnswer } from "./grader.js?v=__BUILD_SHA__";
import { createPracticeSession } from "./practice.js?v=__BUILD_SHA__";
import { matchRoute } from "./route.js?v=__BUILD_SHA__";
import {
  MicDeniedError,
  ambientRecordingHint,
  micDeniedHelp,
  micUnavailableHelp,
  openMicrophone,
  pickJapaneseVoice,
  playBlob,
  queryMicPermission,
  speakJapanese,
  stopSpeaking,
} from "./speech.js?v=__BUILD_SHA__";
import {
  appendExam,
  appendHistory,
  audioKey,
  continuePractice,
  deleteAllRecordings,
  exportBackup,
  historyRecord,
  importBackup,
  latestByQuestion,
  latestResult,
  latestRunningExam,
  loadRecording,
  loadState,
  noteStudyDay,
  partAverages,
  patchExam,
  patchHistory,
  progressSummary,
  resetState,
  saveRecording,
  saveState,
  weakItems,
} from "./store.js?v=__BUILD_SHA__";
import { checkDevice, deleteModelCaches, modelCacheState, progressStatus } from "./views/device.js?v=__BUILD_SHA__";
import { diffChars, diffHasChange } from "./views/diff.js?v=__BUILD_SHA__";
import { h, svg } from "./views/dom.js?v=__BUILD_SHA__";
import { pointsAttr, radarLayout, radarLegend } from "./views/radar.js?v=__BUILD_SHA__";
import {
  aiPresentation,
  attemptFromText,
  breakdownRows,
  filterQuestions,
  formatScore,
  resultHeadline,
  scoreBadge,
  skillRows,
  timerModel,
  transcriptPieces,
} from "./views/report.js?v=__BUILD_SHA__";
import { renderExamReport, renderExamRun, renderExamSetup } from "./views/exam.js?v=__BUILD_SHA__";
import {
  resultClipHint,
  resultTranscriptMode,
  sessionRecognitionAlert,
  sessionTranscriptView,
} from "./views/session-chrome.js?v=__BUILD_SHA__";
import { disposeExprDrill, renderExpressionsScreen } from "./views/expressions.js?v=__BUILD_SHA__";
import { disposeVocabSession, renderVocabularyScreen, vocabularyCatalog } from "./views/vocabulary.js?v=__BUILD_SHA__";
import { wordsInText } from "./vocabulary.js?v=__BUILD_SHA__";
import { vocabRecommendations } from "./vocabulary-review.js?v=__BUILD_SHA__";
import { expressionLinks } from "./expressions-link.js?v=__BUILD_SHA__";
import { loadExpressions } from "./expressions.js?v=__BUILD_SHA__";

const TITLES = {
  home: "홈",
  browse: "문제",
  select: "파트 선택",
  question: "문항",
  practice: "연습",
  result: "결과",
  review: "약점 복습함",
  settings: "설정",
  exam: "모의고사",
  "exam-run": "모의고사",
  "exam-report": "모의고사 결과",
  "expr-list": "표현",
  "expr-detail": "표현",
  "expr-drill": "표현 드릴",
  "expr-result": "표현 결과",
  "expr-review": "표현 복습함",
  "vocab-list": "단어",
  "vocab-detail": "단어",
  "vocab-drill": "단어 연습",
  "vocab-today": "오늘의 단어",
  missing: "없는 화면",
};

const MODEL_IDLE = {
  running: false,
  ratio: 0,
  text: "대기 중",
  speedLabel: "—",
  etaLabel: "—",
  message: "",
};

let questionsPromise = null;
let practiceSession = null;
let practiceSessionId = "";
let detachMic = null;
let lastSession = null;
let focusAfter = null;
let settingsNote = "";
let grading = false;
let paintToken = 0;
let deviceInfo = null;
let cacheInfo = null;
let modelJob = { ...MODEL_IDLE };
let practiceChrome = { id: "", hintStep: 0, showKo: true, showHeard: true, showPron: false, draft: "" };
const recordings = new Map();
let examStop = null;
let examStarting = false;
let examLive = null;
let examPaintedKey = "";
let examRulesFor = "";
let examAiBusy = false;
const examDraft = {
  mode: "standard",
  level: "",
  selected: new Set(),
  mic: "unknown",
  micHelp: "",
  recognitionOk: false,
  voiceWarning: "",
  manualError: "",
  starting: false,
  probed: false,
};

export function boot(doc = document) {
  const root = doc.getElementById("app");
  if (!root) return;
  const render = () => paint(root);
  const versionChecker = createVersionChecker({
    onBanner: () => showVersionBanner(doc),
  });
  const scheduleVersionCheck = () => {
    void versionChecker.check();
  };
  window.addEventListener("visibilitychange", () => {
    if (!doc.hidden) scheduleVersionCheck();
  });
  window.addEventListener("hashchange", () => {
    focusAfter = null;
    settingsNote = "";
    stopSpeaking();
    closeZoom();
    const next = matchRoute(location.hash);
    if (examStop && examStop.exam.status === "running" && next.name !== "exam-run") {
      const run = examStop;
      examStop = null;
      examStarting = false;
      examLive = null;
      void run.abandon();
    }
    if (matchRoute(location.hash).name !== "exam-report") examRulesFor = "";
    if (!location.hash.startsWith("#/practice/")) releasePractice();
    scheduleVersionCheck();
    render();
  });
  window.addEventListener("beforeunload", (event) => {
    if (latestRunningExam(loadState())) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  render();
  scheduleVersionCheck();
  warmTokenizerInBackground();
}

function showVersionBanner(doc = document) {
  if (doc.getElementById("version-banner")) return;
  const node = h("div", {
    id: "version-banner",
    class: "version-banner",
    role: "status",
  }, [
    "새 버전이 있어요 · ",
    h("button", {
      type: "button",
      class: "linkish",
      onclick: () => {
        location.reload();
      },
    }, ["새로고침"]),
  ]);
  doc.body?.append(node);
}

function warmTokenizerInBackground() {
  const warm = aiApi.warmTokenizer;
  if (typeof warm !== "function") return;
  try {
    Promise.resolve(warm()).catch(() => {});
  } catch {
    /* the shell is already on screen */
  }
}

function questions() {
  if (!questionsPromise) questionsPromise = loadQuestions();
  return questionsPromise;
}

function releasePractice() {
  detachMic?.();
  detachMic = null;
  practiceSession?.dispose();
  practiceSession = null;
  practiceSessionId = "";
  lastSession = null;
}

function chromeFor(id) {
  if (practiceChrome.id !== id) {
    practiceChrome = { id, hintStep: 0, showKo: true, showHeard: true, showPron: false, draft: "" };
  }
  return practiceChrome;
}

function syncFrameChrome(route) {
  const doc = globalThis.document;
  if (!doc?.body) return;
  const name = route.name;
  const focus =
    name === "practice"
    || name === "vocab-drill"
    || name === "vocab-today"
    || name === "exam-run"
    || name === "expr-drill";
  doc.body.classList.toggle("chrome-focus", focus);
}

async function paint(root) {
  if (!root) return;
  const token = ++paintToken;
  const restore = focusAfter;
  focusAfter = null;
  closeZoom();
  detachMic?.();
  detachMic = null;
  disposeExprDrill();
  disposeVocabSession();
  const route = matchRoute(location.hash);
  if (globalThis.document) document.title = `${TITLES[route.name] || "SJPT"} · SJPT Master Web`;
  syncFrameChrome(route);
  root.replaceChildren(shell(route));
  const main = root.querySelector("main");
  try {
    const bank = await questions();
    if (token !== paintToken || root.querySelector("main") !== main) return;
    if (String(route.name).startsWith("expr")) {
      const state = loadState();
      if (state.vocabulary.settings.last_segment !== "expr") {
        state.vocabulary.settings.last_segment = "expr";
        saveState(state);
      }
    }
    const node = String(route.name).startsWith("expr")
      ? await renderExpressionsScreen(route)
      : String(route.name).startsWith("vocab")
        ? await renderVocabularyScreen(route)
        : screen(route, bank);
    if (token !== paintToken || root.querySelector("main") !== main) return;
    main.replaceChildren(node);
    hydrate(node, bank);
    if (restore) root.querySelector(focusSelector(restore))?.focus();
  } catch (error) {
    if (token !== paintToken || root.querySelector("main") !== main) return;
    main.replaceChildren(
      h("p", { class: "alert", role: "alert", "data-screen": "error" }, [error.message || "문제를 불러오지 못했습니다."]),
    );
  }
}

function focusSelector(key) {
  return `[data-focus="${String(key).replace(/"/g, "")}"]`;
}

function hydrate(node, bank) {
  if (node?.dataset?.screen === "settings") void fillSettings(node);
  if (node?.dataset?.screen === "exam-setup") void probeExamGate();
  if (node?.dataset?.screen === "exam-run") void beginExamRun(bank);
  if (node?.dataset?.screen === "exam-report") void fillExamRules(node.dataset.examId);
  if (node?.dataset?.screen === "result") {
    void fillResultExpressions(node, bank);
    void fillResultVocabulary(node, bank);
  }
  if (node?.dataset?.screen === "question") void fillQuestionExpressions(node, bank);
}

let expressionsCachePromise = null;
function expressionsCatalog() {
  if (!expressionsCachePromise) expressionsCachePromise = loadExpressions();
  return expressionsCachePromise;
}

async function fillResultExpressions(node, bank) {
  const slot = node.querySelector("[data-result-expr]");
  if (!slot) return;
  const item = latestResult(loadState());
  if (!item?.elements) return;
  const question = findQuestion(bank, item.question_id);
  if (!question) return;
  try {
    const expressions = await expressionsCatalog();
    const { practice } = expressionLinks(question, item, expressions);
    slot.replaceChildren();
    if (!practice.length) return;
    slot.append(
      h("section", { class: "card" }, [
        h("h3", {}, ["이 표현 연습"]),
        h(
          "div",
          { class: "row" },
          practice.map((expr) =>
            h("a", { class: "button secondary", href: `#/expr/drill?focus=${expr.id}&mode=koja` }, [expr.ko]),
          ),
        ),
      ]),
    );
  } catch {
    slot.replaceChildren();
  }
}

async function fillResultVocabulary(node, bank) {
  const slot = node.querySelector("[data-result-vocab]");
  if (!slot) return;
  const item = latestResult(loadState());
  const question = item ? findQuestion(bank, item.question_id) : null;
  if (!question) return;
  try {
    const words = await vocabularyCatalog();
    const hits = wordsInText(`${question.answers?.standard?.ja || ""}${question.answers?.advanced?.ja || ""}`, words).slice(0, 8);
    slot.replaceChildren();
    if (!hits.length) return;
    slot.append(
      h("section", { class: "card" }, [
        h("h3", {}, ["모범 답 속 단어"]),
        h("div", { class: "row" }, hits.map((word) =>
          h("a", { class: "button secondary", href: `#/vocab/${word.id}` }, [word.ja]),
        )),
      ]),
    );
  } catch {
    slot.replaceChildren();
  }
}

function renderVocabReviewHints(state) {
  const recs = vocabRecommendations(state);
  if (!recs.length) return null;
  return h("section", { class: "card" }, [
    h("h3", {}, ["단어 복습 추천"]),
    h("ul", {}, recs.map((row) => h("li", {}, [
      h("a", { href: `#/vocab?deck=${row.deck}` }, [row.reason]),
    ]))),
  ]);
}

async function fillQuestionExpressions(node, bank) {
  const slot = node.querySelector("[data-question-expr]");
  if (!slot) return;
  const route = matchRoute(location.hash);
  if (route.name !== "question" || !route.id) return;
  const state = loadState();
  const seen = state.history.some((row) => row.question_id === route.id);
  if (!seen) {
    slot.replaceChildren();
    return;
  }
  const question = findQuestion(bank, route.id);
  if (!question) return;
  try {
    const expressions = await expressionsCatalog();
    const { related } = expressionLinks(question, { elements: { missed: [] }, keywords: { missed: [] } }, expressions);
    if (!related.length) {
      slot.replaceChildren();
      return;
    }
    slot.replaceChildren(
      h("section", { class: "card" }, [
        h("h3", {}, ["관련 표현"]),
        h(
          "ul",
          {},
          related.map((expr) => h("li", {}, [h("a", { href: `#/expr/${expr.id}` }, [`${expr.ja} · ${expr.ko}`])])),
        ),
      ]),
    );
  } catch {
    slot.replaceChildren();
  }
}

function removeChromeNotice() {
  writeChromeNoticeDismissed(true);
  globalThis.document?.getElementById("chrome-notice")?.remove();
}

function renderChromeNotice() {
  const model = chromeNoticeModel({
    userAgent: globalThis.navigator?.userAgent ?? "",
    pageUrl: globalThis.location?.href ?? "",
    dismissed: readChromeNoticeDismissed(),
    SpeechRecognition: globalThis.SpeechRecognition,
    webkitSpeechRecognition: globalThis.webkitSpeechRecognition,
  });
  if (model.variant === "hidden") return null;
  const className = model.variant === "warn" ? "chrome-notice chrome-notice--warn" : "chrome-notice chrome-notice--subtle";
  const inner = [h("span", { class: "chrome-notice__text" }, [model.message])];
  if (model.showOpenChrome) {
    inner.push(
      h("button", {
        type: "button",
        class: "chrome-notice__open",
        onclick: () => {
          const url = model.intentUrl;
          if (url) globalThis.location.href = url;
          else void copyCurrentUrlQuiet();
        },
      }, ["Chrome으로 열기"]),
    );
  }
  if (model.showDismiss) {
    inner.push(
      h("button", {
        type: "button",
        class: "chrome-notice__close",
        "aria-label": "닫기",
        onclick: removeChromeNotice,
      }, ["✕"]),
    );
  }
  return h("div", { id: "chrome-notice", class: className, role: "status", "data-notice-variant": model.variant }, inner);
}

async function copyCurrentUrlQuiet() {
  const href = globalThis.location?.href ?? "";
  try {
    await globalThis.navigator?.clipboard?.writeText(href);
  } catch {
    /* clipboard may be blocked */
  }
}

function shell(route) {
  const name = route.name;
  return h("div", { class: "frame" }, [
    renderChromeNotice(),
    h("header", { class: "site-header" }, [
      h("div", { class: "site-brand" }, [
        h("p", { class: "eyebrow" }, ["SJPT Master Web"]),
        h("h1", {}, ["일본어 말하기 연습"]),
      ]),
      h("nav", { class: "nav", "aria-label": "화면" }, [
        navLink("#/", "홈", name === "home"),
        navLink("#/select", "파트 선택", name === "select" || name === "browse"),
        navLink(studyHref(), "표현·단어", String(name).startsWith("expr") || String(name).startsWith("vocab")),
        navLink("#/result", "결과", name === "result"),
        navLink("#/review", "약점 복습함", name === "review"),
        navLink("#/exam", "모의고사", name === "exam" || name === "exam-run" || name === "exam-report"),
        navLink("#/settings", "설정", name === "settings"),
      ]),
    ]),
    h("main", {}, [h("p", { class: "muted" }, ["문제를 불러오는 중…"])]),
  ]);
}

function navLink(href, label, current) {
  return h("a", { href, "aria-current": current ? "page" : null }, [label]);
}

function screen(route, bank) {
  if (route.name === "home") return renderHome(bank, null, null);
  if (route.name === "browse") return renderHome(bank, route.part, route.level);
  if (route.name === "select") return renderSelect(bank);
  if (route.name === "question") return renderQuestion(findQuestion(bank, route.id));
  if (route.name === "practice") return renderPractice(findQuestion(bank, route.id));
  if (route.name === "result") return renderResult(bank);
  if (route.name === "review") return renderReview(bank);
  if (route.name === "settings") return renderSettings();
  if (route.name === "exam") return renderExamSetup(examSetupInput(bank));
  if (route.name === "exam-run") return renderExamRun(examRunInput(bank));
  if (route.name === "exam-report") return renderExamReport(examReportInput(bank, route.id));
  return h("section", { "data-screen": "missing" }, [
    h("h2", {}, ["없는 화면"]),
    h("p", {}, ["없는 화면입니다. ", h("a", { href: "#/" }, ["홈으로"])]),
  ]);
}

function findQuestion(bank, id) {
  return bank.find((question) => question.id === id) ?? null;
}

function renderHome(bank, part, level) {
  const state = loadState();
  const filtered = filterQuestions(bank, part, level);
  const scores = latestByQuestion(state);
  const summary = progressSummary(state, bank.length);
  const groups = questionsByPart(filtered).filter((group) => group.questions.length);
  const browsing = Boolean(part || level);
  return h("section", { "data-screen": browsing ? "browse" : "home" }, [
    renderProgress(state, bank, summary),
    h("div", { class: "section-head" }, [
      h("h2", {}, [filterHeading(part, level, filtered.length)]),
      h("p", { class: "muted" }, [
        `전체 ${bank.length}문항 중 ${filtered.length}문항. 문항을 누르면 일본어, 후리가나, 그림을 볼 수 있습니다.`,
      ]),
    ]),
    browsing ? null : renderPartNav(bank, scores),
    groups.length
      ? groups.map((group) => renderPart(group, scores))
      : h("p", { class: "muted" }, ["이 조건에 해당하는 문항이 없습니다."]),
  ]);
}

function renderProgress(state, bank, summary) {
  const target = continuePractice(state, bank);
  const question = target ? bank.find((item) => item.id === target.id) : null;
  return h("section", { class: "card progress-card" }, [
    h("h2", {}, ["진행"]),
    h("div", { class: "stats" }, [
      stat(`${summary.attempted}/${summary.questions}`, "풀어 본 문항"),
      stat(summary.average == null ? "–" : formatScore(summary.average), "평균 점수"),
      stat(String(summary.weak), "약점"),
      stat(`${summary.streak}일`, "연속 학습"),
    ]),
    h("p", { class: "muted" }, [
      `고른 난이도는 ${state.profile.selected_level}입니다. 이어서 연습도 이 난이도를 먼저 엽니다.`,
    ]),
    question
      ? h("div", { class: "continue" }, [
          h("p", {}, [
            target.reason === "retry"
              ? "모든 문항을 한 번씩 연습했습니다. 최근 문항으로 돌아갑니다."
              : "아직 풀지 않은 문항입니다.",
          ]),
          h("p", { class: "continue-title" }, [`${question.id} ${question.title}`]),
          h("a", { class: "button", href: `#/practice/${question.id}` }, ["이어서 연습"]),
        ])
      : null,
    h("p", { class: "home-review-link" }, [h("a", { href: "#/review" }, ["파트별 점수 보기"])]),
    h("p", {}, [h("a", { class: "button secondary", href: "#/expr" }, ["핵심 표현"])]),
    h("section", { class: "card vocab-home-card" }, [
      h("h3", {}, ["오늘의 단어"]),
      h("p", { class: "muted" }, ["한국어 뜻을 보고 일본어로 말하는 짧은 복습입니다."]),
      h("a", { class: "button", href: "#/vocab/today" }, ["오늘의 단어"]),
    ]),
  ]);
}

function studyHref() {
  const last = loadState().vocabulary?.settings?.last_segment;
  return last === "vocab" ? "#/vocab" : "#/expr";
}

function stat(value, label) {
  return h("div", { class: "stat" }, [h("b", {}, [value]), h("span", {}, [label])]);
}

function renderPartNav(bank, scores) {
  return h("nav", { class: "part-nav", "aria-label": "파트" }, [
    [1, 2, 3, 4, 5, 6, 7].map((part) => {
      const items = bank.filter((question) => question.part === part);
      const done = items.filter((question) => scores.has(question.id)).length;
      return h("a", { href: `#/browse/${part}/all` }, [
        h("strong", {}, [`Part ${part}`]),
        h("span", {}, [PART_META[part].name]),
        h("span", { class: "muted" }, [`완료 ${done}/${items.length}`]),
      ]);
    }),
  ]);
}

function filterHeading(part, level, count) {
  const partNum = part && part !== "all" ? Number(part) : null;
  const levelName = level && level !== "all" ? level : null;
  if (!partNum && !levelName) return `문제 은행 ${count}문항`;
  const partLabel = partNum ? `Part ${partNum} ${PART_META[partNum]?.name ?? ""}` : "모든 파트";
  return `${partLabel} · ${levelName ?? "모든 난이도"}`;
}

function renderPart(group, scores) {
  const byLevel = LEVELS.map((level) => ({
    level,
    questions: group.questions.filter((question) => question.level === level),
  })).filter((bucket) => bucket.questions.length);
  const timing = group.prep_sec ? `준비 ${group.prep_sec}초 · 답변 ${group.answer_sec}초` : `답변 ${group.answer_sec}초`;
  const inner = [
    ...byLevel.map((bucket) =>
      h("div", { class: "level-block" }, [
        h("h4", {}, [bucket.level]),
        h("ul", { class: "q-list" }, bucket.questions.map((question) => renderQuestionLink(question, scores))),
      ]),
    ),
  ];
  return h("details", { class: "part-fold", id: `part-${group.part}` }, [
    h("summary", { class: "part-fold__summary" }, [
      h("span", { class: "part-fold__title" }, [`Part ${group.part} · ${group.name}`]),
      h("span", { class: "muted part-fold__meta" }, [`${group.questions.length}문항 · ${timing}`]),
    ]),
    h("div", { class: "part-fold__body" }, inner),
  ]);
}

function renderQuestionLink(question, scores) {
  const badge = scoreBadge(scores.get(question.id));
  const category = question.category ? ` · ${question.category}` : "";
  return h("li", {}, [
    h("a", { href: `#/q/${question.id}` }, [
      h("span", { class: "q-title" }, [`${question.id} ${question.title}${category}`]),
      h("span", { class: `badge ${badge.tone}` }, [badge.label]),
    ]),
  ]);
}

function renderSelect(bank) {
  const state = loadState();
  const scores = latestByQuestion(state);
  return h("section", { "data-screen": "select" }, [
    h("h2", {}, ["파트와 난이도"]),
    h("p", { class: "muted" }, [
      "난이도를 고르면 그 묶음만 홈에 보이고, 고른 난이도가 저장됩니다. 배지는 최근 점수입니다.",
    ]),
    ...[1, 2, 3, 4, 5, 6, 7].map((part) => {
      const items = bank.filter((question) => question.part === part);
      const done = items.filter((question) => scores.has(question.id)).length;
      return h("section", { class: "card" }, [
        h("h3", {}, [`Part ${part} · ${PART_META[part].name}`]),
        h("p", { class: "muted" }, [`${items.length}문항 · 완료 ${done}`]),
        h("div", { class: "choices" }, [
          choiceLink(part, "all", "전체"),
          ...LEVELS.map((level) => choiceLink(part, level, level, state.profile.selected_level === level)),
        ]),
        ...LEVELS.map((level) => {
          const bucket = items.filter((question) => question.level === level);
          if (!bucket.length) return null;
          return h("div", { class: "level-block" }, [
            h("h4", {}, [level]),
            h("ul", { class: "q-list" }, bucket.map((question) => renderQuestionLink(question, scores))),
          ]);
        }),
      ]);
    }),
  ]);
}

function choiceLink(part, level, label, pressed = false) {
  return h(
    "a",
    {
      class: "choice",
      href: `#/browse/${part}/${level}`,
      "aria-pressed": pressed ? "true" : null,
      onclick: () => {
        if (level === "all") return;
        const state = loadState();
        state.profile.selected_level = level;
        saveState(state);
      },
    },
    [label],
  );
}

function renderQuestion(question) {
  if (!question) return missingQuestion();
  const profile = loadState().profile;
  const chrome = chromeFor(question.id);
  return h("article", { class: "question", "data-screen": "question" }, [
    h("p", { class: "back" }, [h("a", { href: backHref(question) }, ["목록"])]),
    h("h2", {}, [`${question.id} ${question.title}`]),
    h("div", { class: "row" }, [
      furiganaButton(profile),
      meaningButton(),
      h("button", {
        type: "button",
        onclick: () => speakJapanese(question.question.ja_tts, profile.tts_rate),
      }, ["질문 듣기"]),
      h("a", { class: "button secondary", href: `#/practice/${question.id}` }, ["연습 화면"]),
    ]),
    ...questionBody(question, profile, chrome.showKo, true, { chrome }),
    h("div", { "data-question-expr": "1" }),
  ]);
}

function renderPractice(question) {
  if (!question) return missingQuestion();
  const chrome = chromeFor(question.id);
  const profile = loadState().profile;
  if (!practiceSession || practiceSessionId !== question.id) {
    practiceSession?.dispose();
    practiceSession = createPracticeSession(question, practiceSessionOptions(profile));
    practiceSessionId = question.id;
  }
  const sessionCard = mountSession(practiceSession, question, profile);
  detachMic = sessionCard.unsubscribe;
  const mobileBar = sessionCard.mobileBar;
  return h("section", { "data-screen": "practice", class: "practice-screen" }, [
    h("p", { class: "back" }, [h("a", { href: `#/q/${question.id}` }, ["문항으로"])]),
    h("div", { class: "practice-layout" }, [
      h("article", { class: "question" }, [
        h("h2", {}, [`${question.id} ${question.title}`]),
        h("div", { class: "row" }, [
          furiganaButton(profile),
          meaningButton(),
          heardTextButton(question),
          h("button", {
            type: "button",
            onclick: () => speakJapanese(question.question.ja_tts, profile.tts_rate),
          }, ["질문 듣기"]),
        ]),
        ...questionBody(question, profile, chrome.showKo, chrome.showHeard !== false, { hideRegister: true, chrome }),
        hintBlock(question),
      ]),
      sessionCard.node,
    ]),
    mobileBar,
  ]);
}

function practiceSessionOptions(profile) {
  const options = { mount: false, allowSkipPrep: true };
  if (profile?.ai_enabled === true || modelReady()) options.warmup = (ctx) => aiApi.warmUp(ctx);
  return options;
}

function modelReady() {
  try {
    return typeof aiApi.modelIsReady === "function" && aiApi.modelIsReady();
  } catch {
    return false;
  }
}

function questionBody(question, profile, showKo, showHeard = true, options = {}) {
  const nodes = [h("p", { class: "meta" }, [metaLine(question, options)])];
  const roleplay = question.part === 6 && question.subtype === "speech-act";
  const pictureFirst = question.task === "picture-fact";
  const sceneFigure = question.image && !roleplay ? zoomFigure(question.image, `${question.title} 그림`) : null;
  if (roleplay && question.image) nodes.push(zoomFigure(question.image, `${question.title} 그림`));
  if (pictureFirst && sceneFigure) nodes.push(sceneFigure);
  if (question.situation) {
    nodes.push(h("p", { class: "situation" }, [h("strong", {}, ["상황 "]), question.situation]));
  }
  const hideHeard = question.task === "dialogue" && showHeard === false;
  if (!hideHeard) {
    nodes.push(renderJapanese(question, profile.furigana_enabled));
    if (question.question.ko_pron) nodes.push(pronunciationLine(question, options));
    if (showKo) nodes.push(h("p", { class: "ko" }, [question.question.ko]));
  } else {
    nodes.push(h("p", { class: "muted" }, ["들은 문장은 숨겨져 있습니다. 필요하면 「들은 문장 보기」를 누르세요."]));
  }
  if (!pictureFirst && sceneFigure) nodes.push(sceneFigure);
  const guides = questionGuidesList(question);
  if (guides) nodes.push(guides);
  return nodes;
}

function pronunciationLine(question, options = {}) {
  const text = question.question.ko_pron;
  if (question.task === "picture-fact") {
    const chrome = options.chrome;
    const open = chrome?.showPron === true;
    return h("details", {
      class: "pron-fold",
      open: open ? true : null,
      ontoggle: (event) => {
        if (chrome) chrome.showPron = event.currentTarget.open;
      },
    }, [
      h("summary", {}, ["한국어 발음"]),
      h("p", { class: "pron", lang: "ko" }, [text]),
    ]);
  }
  return h("p", { class: "pron", lang: "ko" }, [text]);
}

const REGISTER_LABEL = {
  polite: "です・ます",
  casual: "반말",
  honorific: "경어",
};

const SUBTYPE_LABEL = {
  "speech-act": "상황 롤플레이",
  "three-questions": "질문 3개",
};

function questionGuidesList(question) {
  const guides = Array.isArray(question.prompts) ? question.prompts : null;
  if (!guides?.length) return null;
  return h("ol", { class: "question-guides" }, guides.map((text) => h("li", {}, [text])));
}

function renderAnswerReference(question) {
  const blocks = [];
  if (Array.isArray(question.panels) && question.panels.length) {
    blocks.push(
      h("section", { class: "card" }, [
        h("h3", {}, ["만화 컷"]),
        h("ul", { class: "panel-list" }, question.panels.map((panel) =>
          h("li", {}, [h("strong", {}, [panel.label || `${panel.index}컷`]), " ", panel.text || ""]),
        )),
      ]),
    );
  }
  const steps = question.connectors?.steps;
  if (Array.isArray(steps) && steps.length) {
    const line = steps
      .map((step) => (step.options ?? []).map((option) => `${option.ja} (${option.ko})`).join(" / "))
      .join(" → ");
    blocks.push(
      h("section", { class: "card" }, [
        h("h3", {}, ["이야기 접속 표현"]),
        h("p", { class: "ja", lang: "ja" }, [line]),
        question.connectors?.text ? h("p", { class: "muted" }, [question.connectors.text]) : null,
      ]),
    );
  }
  if (question.situation && Array.isArray(question.prompts) && question.prompts.length) {
    blocks.push(
      h("section", { class: "card" }, [
        h("h3", {}, ["질문 가이드"]),
        h("p", {}, [question.situation]),
        h("ol", { class: "question-guides" }, question.prompts.map((text) => h("li", {}, [text]))),
      ]),
    );
  }
  if (Array.isArray(question.visual?.elements) && question.visual.elements.length) {
    blocks.push(
      h("section", { class: "card" }, [
        h("h3", {}, ["그림 메모 (채점 안 함)"]),
        h("ul", {}, question.visual.elements.map((item) =>
          h("li", {}, [`${item.label}: ${item.text}`]),
        )),
      ]),
    );
  }
  return blocks.length ? blocks : null;
}

function zoomFigure(src, alt) {
  const img = h("img", {
    src,
    alt,
    loading: "lazy",
    decoding: "async",
    width: "1600",
    height: "1200",
  });
  img.addEventListener("error", () => {
    img.closest("figure")?.remove();
  });
  return h("figure", { class: "visual" }, [
    h("button", {
      type: "button",
      class: "zoom",
      "aria-label": `${alt} 크게 보기`,
      onclick: () => openZoom(src, alt),
    }, [img]),
  ]);
}

function hintBlock(question) {
  const chrome = chromeFor(question.id);
  const ordered = [...(question.hints ?? [])].sort((a, b) => a.step - b.step);
  const shown = ordered.slice(0, chrome.hintStep);
  const remain = chrome.hintStep < ordered.length;
  return h("div", { class: "hints" }, [
    h("h3", {}, ["힌트"]),
    shown.length
      ? shown.map((hint) =>
          h("div", { class: "hint" }, [
            h("p", { class: "kind" }, [`${hint.step}. ${hint.kind}`]),
            h("p", {}, [hint.text]),
          ]),
        )
      : h("p", { class: "muted" }, ["아직 힌트를 열지 않았습니다."]),
    ordered.length
      ? h("button", {
          type: "button",
          class: "secondary",
          "data-focus": "hint",
          disabled: !remain,
          onclick: () => {
            chrome.hintStep = Math.min(ordered.length, chrome.hintStep + 1);
            focusAfter = "hint";
            paint(document.getElementById("app"));
          },
        }, [chrome.hintStep === 0 ? "힌트 보기" : remain ? "다음 힌트" : "힌트를 모두 봤습니다"])
      : h("p", { class: "muted" }, ["이 문항에는 힌트가 없습니다."]),
  ]);
}

function mountSession(session, question, profile) {
  const caption = h("p", { class: "timer-caption" }, ["대기"]);
  caption.setAttribute("aria-live", "polite");
  const clock = h("strong", { class: "timer-clock" }, ["–"]);
  const budget = h("p", { class: "muted timer-budget" }, [""]);
  const transcriptBody = h("span", { class: "transcript-committed" }, [""]);
  const transcriptInterim = h("span", { class: "interim" }, [""]);
  const transcript = h("p", { class: "transcript", lang: "ja" }, [transcriptBody, transcriptInterim]);
  const recognitionAlert = h("p", {
    class: "alert recognition-alert",
    role: "alert",
    hidden: true,
  }, [""]);
  const diagnosticsSlot = h("div", { class: "recognition-diagnostics-slot" });
  const mic = h("div", { class: "mic-box" });
  const startBtn = h("button", { type: "button", "data-practice-start": "1", onclick: () => void session.start() }, ["시작"]);
  const stopBtn = h("button", { type: "button", class: "secondary", "data-practice-stop": "1", onclick: () => void session.stop() }, ["중지"]);
  const gradeBtn = h("button", { type: "button", onclick: () => void completePractice(question) }, ["결과 보기"]);
  const flowActions = h("div", { class: "row session-flow-actions" });
  const mobileStart = h("button", { type: "button", class: "practice-mobile-bar__start", onclick: () => void session.start() }, ["시작"]);
  const mobileStop = h("button", { type: "button", class: "secondary practice-mobile-bar__stop", onclick: () => void session.stop() }, ["중지"]);
  const mobileGrade = h("button", { type: "button", class: "secondary practice-mobile-bar__grade", onclick: () => void completePractice(question) }, ["결과 보기"]);
  const mobileBar = h("div", { class: "practice-mobile-bar", "data-practice-mobile-bar": "1" }, [
    mobileStart,
    mobileStop,
    mobileGrade,
  ]);
  let seenMic = null;
  const unsubscribe = session.subscribe((state) => {
    lastSession = state;
    const model = timerModel(state, question);
    if (caption.textContent !== model.caption) caption.textContent = model.caption;
    clock.textContent = model.clock;
    clock.classList.toggle("is-static", !model.counting);
    budget.textContent = model.budget;
    const transcriptView = sessionTranscriptView(state);
    transcriptBody.textContent = transcriptView.committed;
    if (transcriptView.showInterim) {
      transcriptInterim.hidden = false;
      transcriptInterim.textContent = transcriptView.interim;
    } else {
      transcriptInterim.hidden = true;
      transcriptInterim.textContent = "";
    }
    const alert = sessionRecognitionAlert(state);
    if (alert) {
      recognitionAlert.hidden = false;
      recognitionAlert.textContent = alert.message;
    } else {
      recognitionAlert.hidden = true;
      recognitionAlert.textContent = "";
    }
    const diagnosticsNode = renderRecognitionDiagnostics(state.recognitionDiagnostics, { open: state.phase === "recording" });
    if (diagnosticsNode) diagnosticsSlot.replaceChildren(diagnosticsNode);
    else diagnosticsSlot.replaceChildren();
    const micKey = `${state.mic}\n${state.micHelp}`;
    if (micKey !== seenMic) {
      seenMic = micKey;
      mic.replaceChildren(renderMic(state, session));
    }
    const active = ["listening", "preparing", "recording"].includes(state.phase);
    startBtn.disabled = active;
    stopBtn.disabled = !active;
    mobileStart.disabled = active;
    mobileStop.disabled = !active;
    const actionNodes = [];
    if (state.phase === "listening") {
      actionNodes.push(
        h("button", { type: "button", class: "secondary", onclick: () => session.skipPrompt() }, ["질문 건너뛰기"]),
      );
    }
    if (state.phase === "preparing") {
      actionNodes.push(
        h("button", { type: "button", onclick: () => session.skipPrep() }, ["바로 답변 시작"]),
      );
    }
    flowActions.replaceChildren(...actionNodes);
  });
  const node = h("div", { class: "card session-card" }, [
    h("h3", {}, ["연습"]),
    h("p", { class: "muted" }, ["시작을 누르면 질문 듣기, 준비, 답변이 이어집니다."]),
    h("div", { class: "timer" }, [caption, clock, budget]),
    h("h3", {}, ["받아쓰기"]),
    transcript,
    recognitionAlert,
    diagnosticsSlot,
    mic,
    h("div", { class: "row session-main-actions" }, [startBtn, stopBtn, gradeBtn]),
    flowActions,
    practiceTimingToggle(profile),
    textEntry(profile),
    h("div", { "data-practice-status": "" }),
  ]);
  return { node, unsubscribe, mobileBar };
}

function practiceTimingToggle(profile) {
  return h("label", { class: "field practice-skip-prep" }, [
    h("input", {
      type: "checkbox",
      "data-focus": "practice-skip-prep-inline",
      checked: profile.practice_skip_prep === true,
      onchange: (event) => {
        updateProfile({ practice_skip_prep: event.target.checked }, "practice-skip-prep-inline");
        paint(document.getElementById("app"));
      },
    }),
    " 준비 시간 없이 바로 녹음",
  ]);
}

function textEntry(profile) {
  if (!profile.text_input_mode) {
    return h("p", { class: "muted" }, [
      "텍스트로 답을 적으려면 ",
      h("a", { href: "#/settings" }, ["설정"]),
      "에서 텍스트 입력을 켜세요.",
    ]);
  }
  return h("label", { class: "field stack" }, [
    "답변 입력",
    h("textarea", {
      lang: "ja",
      rows: "5",
      spellcheck: "false",
      oninput: (event) => {
        practiceChrome.draft = event.target.value;
      },
    }, [practiceChrome.draft]),
    h("span", { class: "muted" }, ["결과를 볼 때 이 문장을 답으로 사용합니다."]),
  ]);
}

function renderMic(state, session) {
  if (state.mic === "denied" || state.mic === "unsupported") {
    return h("p", { class: "alert", role: "alert" }, [state.micHelp || "마이크를 사용할 수 없습니다."]);
  }
  if (state.mic === "granted") {
    return h("div", {}, [
      h("p", { class: "ok" }, ["마이크를 사용할 수 있습니다."]),
      h("p", { class: "muted" }, [ambientRecordingHint()]),
    ]);
  }
  return h("div", { class: "row" }, [
    h("button", { type: "button", class: "secondary", onclick: () => void session.checkMic() }, ["마이크 확인"]),
    h("p", { class: "muted" }, ["말하면 받아쓰기와 녹음이 함께 시작됩니다."]),
    h("p", { class: "muted" }, [ambientRecordingHint()]),
  ]);
}

async function completePractice(question) {
  if (grading) return;
  grading = true;
  setPracticeStatus("채점하는 중…", "status");
  try {
    const session = practiceSession;
    let produced = null;
    try {
      if (session) await session.stop();
    } catch {
      /* timer ownership stays with the session */
    }
    try {
      produced = session ? session.finish() : null;
    } catch {
      produced = null;
    }
    const profile = loadState().profile;
    const typed = practiceChrome.id === question.id ? practiceChrome.draft.trim() : "";
    let attempt = produced;
    if (profile.text_input_mode && typed) attempt = attemptFromText(question, typed, produced);
    if (!attempt) {
      setPracticeStatus("아직 채점할 답이 없습니다. 연습을 마치거나, 설정에서 텍스트 입력을 켜 주세요.", "alert");
      return;
    }
    let grade;
    try {
      grade = gradeAnswer(attempt);
    } catch (error) {
      setPracticeStatus(error?.message || "채점을 끝내지 못했습니다.", "alert");
      return;
    }
    const transcript = String(attempt.transcript ?? "");
    const timestamp = Date.now();
    const blob = lastSession?.recording ?? null;
    const audioId = blob ? audioKey({ timestamp, question_id: question.id }) : null;
    const item = historyRecord({
      question,
      grade,
      transcript,
      timestamp,
      ai: { pending: true, llm: profile.ai_enabled === true },
      audioId,
      recognitionDiagnostics: attempt?.recognitionDiagnostics
        ?? lastSession?.recognitionDiagnostics
        ?? null,
    });
    if (blob && audioId) {
      recordings.set(audioId, blob);
      void saveRecording(audioId, blob);
    }
    const state = loadState();
    appendHistory({ ...state, profile: noteStudyDay(state.profile) }, item);
    location.hash = "#/result";
    void attachAi(item, { transcript, question, grade }, { llm: profile.ai_enabled === true });
  } finally {
    grading = false;
  }
}

async function attachAi(item, input, options = {}) {
  let ai;
  try {
    const comment = await aiApi.commentOnAnswer(input, options);
    ai = comment && typeof comment === "object"
      ? comment
      : { accepted: false, rewrite: null, note: null, label: "규칙 수정" };
  } catch (error) {
    const missing = error?.name === "AiNotImplementedError";
    ai = {
      accepted: false,
      rewrite: null,
      note: missing
        ? "AI 첨삭은 아직 연결되지 않았습니다. 점수는 규칙 결과 그대로입니다."
        : "AI 첨삭을 불러오지 못했습니다. 점수는 규칙 결과 그대로입니다.",
      label: "규칙 수정",
    };
  }
  patchHistory(
    loadState(),
    (row) => row.timestamp === item.timestamp && row.question_id === item.question_id,
    { ai },
  );
  if (matchRoute(location.hash).name === "result") paint(document.getElementById("app"));
}

function setPracticeStatus(message, kind) {
  const slot = document.querySelector("[data-practice-status]");
  if (!slot) return;
  if (!message) {
    slot.replaceChildren();
    return;
  }
  const alert = kind === "alert";
  slot.replaceChildren(h("p", { class: alert ? "alert" : "muted", role: alert ? "alert" : "status" }, [message]));
}

function renderResult(bank) {
  const item = latestResult(loadState());
  if (!item) {
    return h("section", { class: "card", "data-screen": "result" }, [
      h("h2", {}, ["결과"]),
      h("p", {}, ["아직 이번 연습의 채점 결과가 없습니다."]),
      h("p", { class: "muted" }, [DISCLAIMER_KO]),
      h("p", {}, [h("a", { href: "#/" }, ["문제로 돌아가기"])]),
    ]);
  }
  const question = findQuestion(bank, item.question_id);
  const profile = loadState().profile;
  const presentation = aiPresentation(item.ai);
  const findings = presentation.findings || [];
  const reference = question ? renderAnswerReference(question) : null;
  const headline = resultHeadline(item);
  const skills = skillRows(item.skills);
  return h("section", { "data-screen": "result" }, [
    h("p", { class: "back" }, [h("a", { href: "#/" }, ["문제로 돌아가기"])]),
    h("h2", {}, ["결과"]),
    h("p", { class: "meta" }, [resultMeta(item, question)]),
    question?.part === 6 && question.register && REGISTER_LABEL[question.register]
      ? h("p", { class: "meta", "data-register-reveal": "" }, [`권장 말투: ${REGISTER_LABEL[question.register]}`])
      : null,
    item.validity_label ? h("p", { class: "alert", role: "status" }, [item.validity_label]) : null,
    h("p", { class: "disclaimer" }, [DISCLAIMER_KO]),
    h("div", { class: "result-top" }, [
      h("div", { class: "card score-card" }, [
        h("p", { class: "eyebrow" }, [headline.levelLabel]),
        h("p", { class: "level-main" }, [h("strong", {}, [headline.band])]),
        h("p", { class: "score" }, [
          h("span", { class: "score-label" }, [`${headline.practiceLabel} `]),
          h("span", { class: "score-num" }, [formatScore(item.score)]),
          h("span", { class: "score-den" }, [" / 100"]),
        ]),
      ]),
      h("div", { class: "card" }, [
        h("h3", {}, [headline.v1 ? "항목" : "앱 연습 배점"]),
        renderBreakdown(item.breakdown, item.grade_version),
        headline.v1 ? null : h("div", { class: "skill-marks" }, [
          h("h4", {}, ["문항 기준"]),
          h("ul", { class: "skill-list" }, skills.map((row) => h("li", {}, [
            h("span", {}, [row.label]),
            " ",
            h("strong", {}, [row.detail === "측정 불가" ? row.detail : row.mark ?? row.detail]),
          ]))),
        ]),
      ]),
    ]),
    item.grammar_warning ? h("p", { class: "muted" }, [item.grammar_warning]) : null,
    h("p", { class: "source-note" }, ["점수는 규칙으로 계산했습니다. AI 코멘트는 점수와 레벨을 바꾸지 않습니다."]),
    question?.question?.ja ? h("p", { class: "ja", lang: "ja" }, [question.question.ja]) : null,
    question?.image ? zoomFigure(question.image, `${question.title} 그림`) : null,
    ...(reference ?? []),
    h("div", { class: "pair" }, [
      renderKeywordCard(item.keywords),
      renderElementCard(item.elements),
    ]),
    h("div", { "data-result-expr": "1" }),
    h("div", { "data-result-vocab": "1" }),
    h("section", { class: "card" }, [
      h("h3", {}, ["받아쓰기"]),
      renderTranscript(item.transcript, findings, {
        audioId: item.audio_id,
        errorCode: item.recognition_diagnostics?.lastErrorCode || "",
        diagnostics: item.recognition_diagnostics,
        btEarbuds: item.recognition_diagnostics?.btEarbuds === true,
        speechAttempt: Boolean(item.recognition_diagnostics),
        textInputEnabled: profile.text_input_mode === true,
        practiceHref: `#/practice/${item.question_id}`,
        settingsHref: "#/settings",
      }),
      renderFindingList(item.transcript, findings),
      renderRecognitionDiagnostics(item.recognition_diagnostics, { open: false }),
    ]),
    renderAiCard(item.ai, item.transcript),
    question ? renderModelAnswers(question, profile.tts_rate) : null,
    h("div", { class: "row" }, [
      h("button", {
        type: "button",
        class: "secondary",
        disabled: !item.audio_id,
        onclick: () => void playSaved(item.audio_id),
      }, ["내 녹음 듣기"]),
      h("a", { class: "button", href: `#/practice/${item.question_id}` }, ["다시 연습"]),
      h("a", { class: "button secondary", href: `#/q/${item.question_id}` }, ["문항 보기"]),
    ]),
    item.audio_id ? null : h("p", { class: "muted" }, [
      item.recognition_diagnostics?.captureMode === "sr-only"
        ? "Android에서는 음성 인식을 위해 녹음 재생이 꺼져 있어요"
        : "저장된 녹음이 없습니다.",
    ]),
    h("div", { "data-result-status": "" }),
  ]);
}

function resultMeta(item, question) {
  const title = question ? `${question.id} ${question.title}` : item.question_id || "문항";
  const when = formatWhen(item.timestamp);
  return [title, item.level, when].filter(Boolean).join(" · ");
}

function renderBreakdown(breakdown, gradeVersion) {
  const rows = breakdownRows(breakdown, gradeVersion);
  if (!rows.length) return h("p", { class: "muted" }, ["이 기록에는 항목별 점수가 없습니다."]);
  return h("div", { class: "breakdown" }, rows.map((row) => {
    const width = row.max > 0 ? Math.max(0, Math.min(100, (row.value / row.max) * 100)) : 0;
    return h("div", { class: "breakdown-row" }, [
      h("div", { class: "line" }, [
        h("span", {}, [row.label]),
        h("b", {}, [`${formatScore(row.value)}/${row.max}`]),
      ]),
      h("div", {
        class: "meter",
        role: "meter",
        "aria-label": row.label,
        "aria-valuemin": "0",
        "aria-valuemax": String(row.max),
        "aria-valuenow": String(row.value),
      }, [h("span", { style: `width:${width}%` })]),
    ]);
  }));
}

function renderKeywordCard(keywords) {
  if (!keywords) {
    return h("section", { class: "card" }, [
      h("h3", {}, ["키워드"]),
      h("p", { class: "muted" }, ["키워드 내역이 없는 기록입니다."]),
    ]);
  }
  return h("section", { class: "card" }, [
    h("h3", {}, ["키워드"]),
    chipBlock("맞춘 키워드", keywords.matched, "hit"),
    chipBlock("놓친 키워드", keywords.missed, "miss"),
  ]);
}

function renderElementCard(elements) {
  if (!elements) {
    return h("section", { class: "card" }, [
      h("h3", {}, ["요소"]),
      h("p", { class: "muted" }, ["요소 내역이 없는 기록입니다."]),
    ]);
  }
  const covered = elements.covered ?? [];
  const missed = elements.missed ?? [];
  if (!covered.length && !missed.length) {
    return h("section", { class: "card" }, [
      h("h3", {}, ["요소"]),
      h("p", { class: "muted" }, ["이 파트는 요소 점수가 없습니다."]),
    ]);
  }
  return h("section", { class: "card" }, [
    h("h3", {}, ["요소"]),
    chipBlock("다룬 요소", covered, "hit"),
    chipBlock("빠진 요소", missed, "miss"),
  ]);
}

function chipBlock(title, items, tone) {
  const list = items ?? [];
  return h("div", { class: "chip-block" }, [
    h("h4", {}, [title]),
    list.length
      ? h("ul", { class: "chips" }, list.map((text) => h("li", { class: `chip ${tone}` }, [text])))
      : h("p", { class: "muted" }, ["없음"]),
  ]);
}

function renderTranscript(text, findings, options = {}) {
  const mode = resultTranscriptMode(text, options);
  if (mode.kind === "empty") return h("p", { class: "muted" }, ["받아쓴 문장이 없습니다."]);
  const codeBit = mode.errorSummary ? ` (오류: ${mode.errorSummary})` : "";
  const retryLink = mode.textInputEnabled
    ? h("a", { class: "button secondary", href: mode.practiceHref }, ["텍스트로 다시 연습"])
    : h("a", { href: mode.settingsHref }, ["설정에서 텍스트 입력 켜기"]);
  if (mode.kind === "audio-only") {
    return h("div", { class: "transcript-audio-only" }, [
      h("p", { class: "alert", role: "status" }, [`음성은 녹음됐지만 문자로 변환되지 않았어요${codeBit}`]),
      h("p", {}, [retryLink]),
    ]);
  }
  if (mode.kind === "no-transcript") {
    return h("div", { class: "transcript-audio-only" }, [
      h("p", { class: "alert", role: "status" }, [`음성이 문자로 변환되지 않았어요${codeBit}`]),
      h("p", {}, [retryLink]),
    ]);
  }
  const clip = resultClipHint({
    transcript: mode.text,
    diagnostics: options.diagnostics,
    btEarbuds: options.btEarbuds,
  });
  return h("div", {}, [
    clip ? h("p", { class: "muted", role: "status" }, [clip]) : null,
    h("p", { class: "transcript", lang: "ja" }, transcriptPieces(mode.text, findings).map((piece) => (
      piece.mark ? h("mark", {}, [piece.text]) : piece.text
    ))),
  ]);
}

function renderRecognitionDiagnostics(diagnostics, options = {}) {
  if (!diagnostics) return null;
  const summary = formatRecognitionDiagnostics(diagnostics);
  const details = h("details", { class: "recognition-diagnostics", open: options.open === true }, [
    h("summary", {}, ["음성 인식 진단"]),
    h("p", { class: "muted diagnostics-line" }, [summary]),
    h("button", {
      type: "button",
      class: "secondary",
      onclick: () => {
        void copyDiagnostics(summary);
      },
    }, ["복사"]),
  ]);
  return details;
}

async function copyDiagnostics(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    /* fall through */
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  } catch {
    /* copying is best-effort */
  }
}

function renderFindingList(text, findings) {
  const notes = transcriptPieces(text, findings).filter((piece) => piece.mark && piece.explanation);
  if (!notes.length) return null;
  return h("ul", { class: "findings" }, notes.map((piece) =>
    h("li", {}, [h("strong", { lang: "ja" }, [piece.text]), " ", piece.explanation]),
  ));
}

function renderAiCard(ai, transcript) {
  const view = aiPresentation(ai);
  if (view.kind === "empty") {
    return h("section", { class: "card" }, [
      h("h3", {}, ["문법·첨삭"]),
      h("p", { class: "muted" }, ["이 기록에는 첨삭 카드가 없습니다."]),
    ]);
  }
  if (view.kind === "pending") {
    const title = ai?.llm ? "문법·첨삭" : "규칙 검사";
    const body = ai?.llm
      ? "규칙 검사와 AI 다듬기를 준비하고 있습니다. 점수는 이미 확정되었습니다."
      : "kuromoji 규칙 검사를 진행 중입니다. 점수는 이미 확정되었습니다.";
    return h("section", { class: "card" }, [
      h("h3", {}, [title]),
      h("p", {}, [body]),
    ]);
  }
  return h("section", { class: "card", "data-ai": view.kind }, [
    h("h3", {}, [view.label]),
    view.note ? h("p", {}, [view.note]) : null,
    view.suggestion
      ? h("p", { class: "ja", lang: "ja" }, [view.suggestion])
      : h("p", { class: "muted" }, ["보일 문장이 없습니다."]),
    view.suggestion ? renderDiff(transcript || "", view.suggestion) : null,
    h("p", { class: "muted" }, [
      "이 카드는 점수와 레벨을 바꾸지 않습니다. AI 코멘트는 Qwen3.5-2B(WebLLM, Apache 2.0)로 생성합니다.",
    ]),
  ]);
}

function renderDiff(before, after) {
  const parts = diffChars(before, after);
  if (!diffHasChange(parts)) return h("p", { class: "muted" }, ["원문과 같습니다."]);
  return h("div", {}, [
    h("p", { class: "diff-legend" }, [
      h("span", { class: "swatch del" }, ["지운 말"]),
      " ",
      h("span", { class: "swatch ins" }, ["넣은 말"]),
    ]),
    h("p", { class: "diff", lang: "ja" }, parts.map((part) => {
      if (part.type === "del") return h("del", {}, [part.text]);
      if (part.type === "ins") return h("ins", {}, [part.text]);
      return part.text;
    })),
  ]);
}

function renderModelAnswers(question, rate) {
  const standard = question.answers?.standard;
  const advanced = question.answers?.advanced;
  if (!standard?.ja && !advanced?.ja) return null;
  return h("section", { class: "card" }, [
    h("h3", {}, ["모범 답"]),
    answerBlock("표준 모범 답", standard, rate),
    answerBlock("고급 모범 답", advanced, rate),
  ]);
}

function answerBlock(title, answer, rate) {
  if (!answer?.ja) return null;
  return h("div", { class: "model-answer" }, [
    h("h4", {}, [title]),
    h("p", { class: "ja", lang: "ja" }, [answer.ja]),
    answer.ko ? h("p", { class: "ko" }, [answer.ko]) : null,
    h("button", {
      type: "button",
      class: "secondary",
      onclick: () => speakJapanese(String(answer.ja).replace(/\s+/g, ""), rate),
    }, ["듣기"]),
  ]);
}

async function playSaved(id) {
  const blob = recordings.get(id) || await loadRecording(id);
  const slot = document.querySelector("[data-result-status]");
  if (!blob) {
    slot?.replaceChildren(h("p", { class: "alert", role: "alert" }, ["저장된 녹음을 찾지 못했습니다."]));
    return;
  }
  slot?.replaceChildren();
  await playBlob(blob);
}

function renderReview(bank) {
  const state = loadState();
  const items = weakItems(state).slice().reverse();
  const averages = partAverages(state);
  return h("section", { "data-screen": "review" }, [
    h("h2", {}, ["약점 복습함"]),
    renderRadar(averages),
    renderVocabReviewHints(state),
    h("h3", {}, ["70점 미만"]),
    items.length
      ? h("ul", { class: "q-list" }, items.map((item) => renderWeakItem(item, bank)))
      : h("p", { class: "muted" }, ["비어 있습니다. 70점 미만이거나 답을 끝내지 못한 문항이 여기에 쌓입니다."]),
  ]);
}

function renderWeakItem(item, bank) {
  const question = findQuestion(bank, item.question_id);
  const title = question?.title || "";
  const meta = [PART_META[item.part]?.name, item.level, `${formatScore(item.score)}점`, formatWhen(item.timestamp)]
    .filter(Boolean)
    .join(" · ");
  return h("li", {}, [
    h("a", { href: `#/q/${item.question_id}` }, [
      h("span", { class: "q-title" }, [
        `${item.question_id} ${title}`.trim(),
        meta ? h("span", { class: "muted" }, [` · ${meta}`]) : null,
      ]),
      h("span", { class: "badge weak" }, ["복습"]),
    ]),
  ]);
}

function renderRadar(averages) {
  const layout = radarLayout(averages);
  const legend = radarLegend(averages, (part) => {
    const meta = PART_META[part];
    return meta ? `Part ${part} ${meta.name}` : `Part ${part}`;
  });
  return h("figure", { class: "radar-wrap" }, [
    svg("svg", {
      viewBox: `0 0 ${layout.size} ${layout.size}`,
      role: "img",
      "aria-hidden": "true",
    }, [
      layout.rings.map((ring) => svg("polygon", { points: pointsAttr(ring), class: "radar-ring" })),
      layout.axes.map((axis) => svg("line", {
        x1: layout.cx,
        y1: layout.cy,
        x2: axis.axisX,
        y2: axis.axisY,
        class: "radar-spoke",
      })),
      svg("polygon", { points: pointsAttr(layout.axes), class: "radar-shape" }),
      layout.axes.filter((axis) => axis.value > 0).map((axis) => svg("circle", {
        cx: axis.x.toFixed(1),
        cy: axis.y.toFixed(1),
        r: "3.5",
        class: "radar-dot",
      })),
      layout.axes.map((axis) => svg("text", {
        x: axis.labelX.toFixed(1),
        y: axis.labelY.toFixed(1),
        "text-anchor": "middle",
        "dominant-baseline": "middle",
      }, [String(axis.part)])),
    ]),
    h("figcaption", { class: "radar-copy" }, [
      h("h3", {}, ["파트별 평균"]),
      h("p", { class: "muted" }, ["기록이 없는 파트는 0이고, 기록 없음으로 표시합니다."]),
      h("ul", { class: "radar-legend" }, legend.map((item) =>
        h("li", {}, [h("span", {}, [item.name]), h("strong", {}, [item.valueLabel])]),
      )),
    ]),
  ]);
}

function renderSettings() {
  const profile = loadState().profile;
  return h("section", { "data-screen": "settings" }, [
    h("h2", {}, ["설정"]),
    settingsNote ? h("p", { class: "ok", role: "status" }, [settingsNote]) : null,
    h("section", { class: "card" }, [
      h("h3", {}, ["연습"]),
      h("label", { class: "field" }, [
        h("input", {
          type: "checkbox",
          "data-focus": "furigana-setting",
          checked: profile.furigana_enabled,
          onchange: (event) => updateProfile({ furigana_enabled: event.target.checked }, "furigana-setting"),
        }),
        " 후리가나 보기",
      ]),
      h("label", { class: "field" }, [
        h("input", {
          type: "checkbox",
          "data-focus": "text-mode",
          checked: profile.text_input_mode,
          onchange: (event) => updateProfile({ text_input_mode: event.target.checked }, "text-mode"),
        }),
        " 텍스트 입력",
      ]),
      h("p", { class: "muted" }, ["켜 두면 연습 화면에서 일본어 문장을 적어 결과로 넘길 수 있습니다."]),
      h("label", { class: "field" }, [
        h("input", {
          type: "checkbox",
          "data-focus": "android-record",
          checked: profile.android_record_with_speech === true,
          onchange: (event) =>
            updateProfile({ android_record_with_speech: event.target.checked }, "android-record"),
        }),
        " 녹음도 함께 저장 (일부 안드로이드에서 인식이 안 될 수 있음)",
      ]),
      h("p", { class: "muted" }, ["Android 기본값은 끔. 음성 인식만 쓰면 받아쓰기 안정성이 좋습니다."]),
      h("label", { class: "field" }, [
        h("input", {
          type: "checkbox",
          "data-focus": "practice-bt-earbuds",
          checked: profile.practice_bt_earbuds === true,
          onchange: (event) =>
            updateProfile({ practice_bt_earbuds: event.target.checked }, "practice-bt-earbuds"),
        }),
        " 블루투스 이어폰 사용 (마이크가 켜진 뒤 1초 더 기다림)",
      ]),
      h("p", { class: "muted" }, [
        "이어폰 연결 시 마이크가 늦게 켜져 앞말이 잘릴 수 있어요. 켜 두면 마이크가 켜진 뒤 1초 더 기다렸다가 삐 소리가 납니다.",
      ]),
      h("label", { class: "field" }, [
        h("input", {
          type: "checkbox",
          "data-focus": "practice-skip-prep",
          checked: profile.practice_skip_prep === true,
          onchange: (event) =>
            updateProfile({ practice_skip_prep: event.target.checked }, "practice-skip-prep"),
        }),
        " 준비 시간 없이 바로 녹음",
      ]),
      h("p", { class: "muted" }, ["켜 두면 질문 듣기 뒤 준비 시간 없이 바로 답변 녹음이 시작됩니다. 시험 모드는 바뀌지 않습니다."]),
      h("label", { class: "field" }, [
        "질문 듣기 속도",
        h("select", {
          "data-focus": "tts",
          onchange: (event) => updateProfile({ tts_rate: Number(event.target.value) }, "tts"),
        }, [
          rateOption(0.75, "0.75배 (천천히)", profile.tts_rate),
          rateOption(1, "1.0배 (실전)", profile.tts_rate),
          rateOption(1.2, "1.2배 (빠르게)", profile.tts_rate),
        ]),
      ]),
      h("label", { class: "field" }, [
        "목표 등급 (1–10)",
        h("input", {
          type: "number",
          min: "1",
          max: "10",
          "data-focus": "target",
          value: String(profile.target_sjpt_level),
          onchange: (event) => updateProfile({ target_sjpt_level: Number(event.target.value) }, "target"),
        }),
      ]),
      h("p", { class: "muted" }, [
        `고른 난이도는 ${profile.selected_level}입니다. `,
        h("a", { href: "#/select" }, ["파트 선택"]),
        "에서 바꿉니다.",
      ]),
    ]),
    h("section", { class: "card" }, [
      h("h3", {}, ["AI 첨삭"]),
      h("label", { class: "field" }, [
        h("input", {
          type: "checkbox",
          "data-focus": "ai-toggle",
          checked: profile.ai_enabled,
          "aria-describedby": "ai-help",
          onchange: (event) => updateProfile({ ai_enabled: event.target.checked }, "ai-toggle"),
        }),
        " AI 첨삭 켜기",
      ]),
      h("p", { id: "ai-help", class: "muted" }, [
        "약 1GB, 최초 1회. 받아 둔 모델이 문장을 다듬습니다. 점수는 바뀌지 않습니다.",
      ]),
      h("h4", {}, ["이 기기"]),
      h("div", { "data-device": "" }, [h("p", { class: "muted" }, ["확인하는 중…"])]),
      h("h4", {}, ["모델"]),
      h("p", { "data-cache": "" }, [cacheInfo?.label || "캐시를 확인하는 중…"]),
      h("div", { class: "progress-block" }, [
        h("progress", {
          max: "1",
          value: String(modelJob.ratio),
          "data-model-progress": "",
          "aria-label": "모델 받기",
          "aria-busy": modelJob.running ? "true" : "false",
        }),
        h("p", { "data-model-text": "" }, [modelJob.text]),
        h("p", { class: "muted", "data-model-rate": "" }, [`속도 ${modelJob.speedLabel} · 남은 시간 ${modelJob.etaLabel}`]),
      ]),
      modelJob.message ? h("p", { class: "muted" }, [modelJob.message]) : null,
      h("div", { class: "row" }, [
        h("button", {
          type: "button",
          "data-focus": "model-download",
          disabled: modelJob.running,
          onclick: () => void startModelDownload(),
        }, ["모델 받기"]),
        h("button", { type: "button", class: "danger", onclick: () => void onDeleteModel() }, ["받은 모델 삭제"]),
      ]),
    ]),
    h("section", { class: "card" }, [
      h("h3", {}, ["학습 기록"]),
      h("div", { class: "row" }, [
        h("button", { type: "button", onclick: downloadBackup }, ["학습 기록 내보내기"]),
        h("label", { class: "button file" }, [
          "학습 기록 불러오기",
          h("input", { type: "file", accept: "application/json,.json", onchange: onImport }),
        ]),
        h("button", { type: "button", class: "danger", onclick: () => void onReset() }, ["기록 지우기"]),
      ]),
      h("p", { class: "muted" }, [
        "점수, 받아쓰기, 모의고사는 이 브라우저의 sjpt_user_data_v1 JSON으로 저장됩니다. 녹음은 IndexedDB(sjpt-audio)에만 두고, 백업 파일에는 넣지 않습니다.",
      ]),
    ]),
  ]);
}

async function fillSettings(section) {
  const deviceSlot = section.querySelector("[data-device]");
  const cacheSlot = section.querySelector("[data-cache]");
  await Promise.all([
    deviceSlot ? fillDevice(deviceSlot) : null,
    cacheSlot ? fillCache(cacheSlot) : null,
  ]);
  if (section.isConnected) section.dataset.ready = "yes";
}

async function fillDevice(slot) {
  if (deviceInfo) paintDevice(slot, deviceInfo);
  try {
    deviceInfo = await checkDevice();
  } catch {
    deviceInfo = {
      browser: { label: "확인 실패" },
      webgpu: { ok: false, label: "WebGPU 확인 실패" },
      memory: null,
    };
  }
  if (slot.isConnected) paintDevice(slot, deviceInfo);
}

function paintDevice(slot, info) {
  const memory = info.memory == null ? "이 브라우저는 메모리 정보를 알려주지 않습니다." : `약 ${info.memory}GB`;
  slot.replaceChildren(h("dl", { class: "facts" }, [
    h("dt", {}, ["브라우저"]),
    h("dd", {}, [info.browser?.label || "알 수 없음"]),
    h("dt", {}, ["WebGPU"]),
    h("dd", {}, [info.webgpu?.label || "확인 전"]),
    h("dt", {}, ["메모리"]),
    h("dd", {}, [memory]),
  ]));
}

async function fillCache(slot) {
  cacheInfo = await modelCacheState();
  if (slot.isConnected) slot.textContent = cacheInfo.label;
}

async function startModelDownload() {
  if (modelJob.running) return;
  const prepare = typeof aiApi.prepareModel === "function" ? aiApi.prepareModel : null;
  if (!prepare) {
    modelJob = {
      ...MODEL_IDLE,
      message: "첨삭 모듈이 연결되면 이 버튼으로 모델을 받습니다. 용량은 약 1GB이고, 처음 한 번만 받습니다.",
    };
    focusAfter = "model-download";
    await paint(document.getElementById("app"));
    return;
  }
  const startedAt = Date.now();
  modelJob = { running: true, ratio: 0, text: "받는 중", speedLabel: "—", etaLabel: "—", message: "" };
  await paint(document.getElementById("app"));
  try {
    await prepare({
      onProgress(report = {}) {
        const status = progressStatus({ ...report, startedAt, now: Date.now() });
        modelJob = {
          running: true,
          ratio: status.ratio,
          text: report.text || "받는 중",
          speedLabel: status.speedLabel,
          etaLabel: status.etaLabel,
          message: "",
        };
        applyModelJob();
      },
    });
    modelJob = { ...MODEL_IDLE, ratio: 1, text: "받았습니다" };
  } catch (error) {
    modelJob = {
      ...MODEL_IDLE,
      text: "받지 못했습니다",
      message: error?.message || "모델을 받지 못했습니다.",
    };
  }
  cacheInfo = await modelCacheState();
  await paint(document.getElementById("app"));
}

function applyModelJob() {
  const bar = document.querySelector("[data-model-progress]");
  if (!bar) return;
  bar.value = modelJob.ratio;
  bar.setAttribute("aria-busy", modelJob.running ? "true" : "false");
  const text = document.querySelector("[data-model-text]");
  const rate = document.querySelector("[data-model-rate]");
  if (text) text.textContent = modelJob.text;
  if (rate) rate.textContent = `속도 ${modelJob.speedLabel} · 남은 시간 ${modelJob.etaLabel}`;
}

async function onDeleteModel() {
  if (!window.confirm("받은 모델을 삭제할까요? 다음에 첨삭을 쓰면 다시 받습니다.")) return;
  try {
    if (typeof aiApi.deleteModel === "function") await aiApi.deleteModel();
    const count = await deleteModelCaches();
    cacheInfo = await modelCacheState();
    modelJob = { ...MODEL_IDLE };
    settingsNote = count ? "받은 모델을 지웠습니다." : "지울 모델 캐시가 없습니다.";
  } catch (error) {
    settingsNote = error?.message || "모델을 지우지 못했습니다.";
  }
  paint(document.getElementById("app"));
}

function rateOption(value, label, current) {
  return h("option", { value: String(value), selected: current === value ? "" : null }, [label]);
}

function updateProfile(patch, focusKey) {
  focusAfter = focusKey || null;
  settingsNote = "";
  const state = loadState();
  state.profile = { ...state.profile, ...patch };
  saveState(state);
  return paint(document.getElementById("app"));
}

function furiganaButton(profile) {
  const on = profile.furigana_enabled !== false;
  return h("button", {
    type: "button",
    class: "secondary",
    "data-focus": "furigana",
    "aria-pressed": on ? "true" : "false",
    onclick: () => updateProfile({ furigana_enabled: !on }, "furigana"),
  }, ["후리가나"]);
}

function meaningButton() {
  const on = practiceChrome.showKo !== false;
  return h("button", {
    type: "button",
    class: "secondary",
    "data-focus": "meaning",
    "aria-pressed": on ? "true" : "false",
    onclick: () => {
      practiceChrome.showKo = !on;
      focusAfter = "meaning";
      paint(document.getElementById("app"));
    },
  }, ["한국어 뜻"]);
}

function heardTextButton(question) {
  if (question?.task !== "dialogue") return null;
  const on = practiceChrome.showHeard !== false;
  return h("button", {
    type: "button",
    class: "secondary",
    "data-focus": "heard",
    "aria-pressed": on ? "true" : "false",
    onclick: () => {
      practiceChrome.showHeard = !on;
      focusAfter = "heard";
      paint(document.getElementById("app"));
    },
  }, [on ? "들은 문장 숨기기" : "들은 문장 보기"]);
}

function downloadBackup() {
  const blob = new Blob([exportBackup()], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = h("a", { href: url, download: "sjpt-backup.json" });
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function onImport(event) {
  const input = event.target;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("format");
    importBackup(parsed);
    settingsNote = "학습 기록을 불러왔습니다.";
    paint(document.getElementById("app"));
  } catch {
    window.alert("백업 파일을 읽지 못했습니다. JSON인지 확인해 주세요.");
  }
}

async function onReset() {
  if (!window.confirm("학습 기록과 이 기기의 녹음을 모두 지울까요? 지운 뒤에는 되돌릴 수 없습니다.")) return;
  resetState();
  recordings.clear();
  await deleteAllRecordings();
  practiceChrome = { id: "", hintStep: 0, showKo: true, showHeard: true, showPron: false, draft: "" };
  settingsNote = "기록을 지웠습니다.";
  paint(document.getElementById("app"));
}

function renderJapanese(question, furiganaOn) {
  const paragraph = h("p", { class: "ja", lang: "ja" });
  if (!furiganaOn) {
    paragraph.textContent = question.question.ja;
    return paragraph;
  }
  for (const segment of question.question.ja_furigana ?? []) {
    if (!segment.reading) {
      paragraph.append(segment.text);
      continue;
    }
    paragraph.append(h("ruby", {}, [segment.text, h("rt", {}, [segment.reading])]));
  }
  return paragraph;
}

function metaLine(question, options = {}) {
  const category = question.category ? ` · ${question.category}` : "";
  const name = PART_META[question.part]?.name;
  const notes = [];
  if (question.part === 3) {
    if (question.interlocutor) notes.push(`상대 ${question.interlocutor}`);
    if (question.register && REGISTER_LABEL[question.register]) notes.push(REGISTER_LABEL[question.register]);
  }
  if (question.part === 6 && question.subtype && SUBTYPE_LABEL[question.subtype]) {
    notes.push(SUBTYPE_LABEL[question.subtype]);
  }
  if (
    question.part === 6
    && question.register
    && REGISTER_LABEL[question.register]
    && options.hideRegister !== true
  ) {
    notes.push(REGISTER_LABEL[question.register]);
  }
  if (question.practice_only) notes.push("연습 전용");
  const noteText = notes.length ? ` · ${notes.join(" · ")}` : "";
  return `Part ${question.part}${name ? ` ${name}` : ""} · ${question.level}${category}${noteText} · ${timingLine(question.timing)}`;
}

function timingLine(timing) {
  if (!timing) return "";
  if (timing.prep_sec > 0) return `준비 ${timing.prep_sec}초 · 답변 ${timing.answer_sec}초`;
  return `답변 ${timing.answer_sec}초`;
}

function backHref(question) {
  return `#/browse/${question.part}/${question.level}`;
}

function formatWhen(timestamp) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}.${month}.${day}`;
}

function missingQuestion() {
  return h("section", { "data-screen": "missing" }, [
    h("h2", {}, ["문항"]),
    h("p", {}, ["문항을 찾지 못했습니다. ", h("a", { href: "#/" }, ["전체 목록"])]),
  ]);
}

function openZoom(src, alt) {
  closeZoom();
  const dialog = h("dialog", { class: "zoom-dialog", "aria-label": "그림 크게 보기" }, [
    h("img", { src, alt, loading: "lazy", decoding: "async", width: "1600", height: "1200" }),
    h("form", { method: "dialog" }, [
      h("button", { type: "submit" }, ["닫기"]),
    ]),
  ]);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector("button")?.focus();
}

function closeZoom() {
  globalThis.document?.querySelectorAll("dialog.zoom-dialog").forEach((dialog) => dialog.close());
}

function examActions() {
  return {
    onMode(mode) {
      examDraft.mode = mode;
      examDraft.manualError = "";
      paint(document.getElementById("app"));
    },
    onLevel(level) {
      examDraft.level = level;
      paint(document.getElementById("app"));
    },
    onToggle(id, checked) {
      if (checked && examDraft.selected.size >= 40) {
        examDraft.manualError = "한 번에 40문항까지";
        paint(document.getElementById("app"));
        return;
      }
      if (checked) examDraft.selected.add(id);
      else examDraft.selected.delete(id);
      examDraft.manualError = "";
      paint(document.getElementById("app"));
    },
    onStart() {
      void startExam();
    },
    onResume() {
      location.hash = "#/exam/run";
    },
    onDiscard() {
      void discardRunningExam();
    },
    onRecheck() {
      examDraft.probed = false;
      examDraft.mic = "unknown";
      examDraft.micHelp = "";
      void probeExamGate();
    },
    onQuit() {
      void quitExam();
    },
    onPlay(audioId) {
      void playSaved(audioId);
    },
    onPolish(examId, index) {
      void polishExamItem(examId, index);
    },
    aiBusy: examAiBusy,
  };
}

function examSetupInput(bank) {
  return { questions: bank, state: loadState(), draft: examDraft, actions: examActions() };
}

function examRunInput(bank) {
  const exam = latestRunningExam(loadState());
  if (!exam) {
    return {
      exam: { question_ids: [], items: [], cursor: 0 },
      question: null,
      index: 0,
      phase: "idle",
      sessionState: null,
      onQuit: () => { location.hash = "#/exam"; },
    };
  }
  const index = examLive?.index ?? exam.cursor ?? 0;
  const id = exam.question_ids[index];
  const question = bank.find((row) => row.id === id) || null;
  return {
    exam,
    question,
    index,
    phase: examLive?.phase || "idle",
    sessionState: examLive?.sessionState || null,
    onQuit: () => { void quitExam(); },
  };
}

function examReportInput(bank, id) {
  const exam = (loadState().exams || []).find((row) => row.id === id) || null;
  return { exam, questions: bank, actions: examActions() };
}

async function probeExamGate() {
  if (examDraft.probed) return;
  examDraft.probed = true;
  const recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  examDraft.recognitionOk = typeof recognition === "function";
  try {
    const perm = await queryMicPermission();
    if (perm === "granted") {
      examDraft.mic = "granted";
      examDraft.micHelp = "";
    } else if (perm === "denied") {
      examDraft.mic = "denied";
      examDraft.micHelp = micDeniedHelp();
    } else {
      try {
        const stream = await openMicrophone();
        stream?.getTracks?.().forEach((track) => track.stop());
        examDraft.mic = "granted";
        examDraft.micHelp = "";
      } catch (error) {
        if (error instanceof MicDeniedError || error?.name === "NotAllowedError") {
          examDraft.mic = "denied";
          examDraft.micHelp = micDeniedHelp();
        } else {
          examDraft.mic = "unsupported";
          examDraft.micHelp = micUnavailableHelp();
        }
      }
    }
  } catch {
    examDraft.mic = "unsupported";
    examDraft.micHelp = micUnavailableHelp();
  }
  noteExamVoice();
  const synth = globalThis.speechSynthesis;
  if (synth && !examDraft.voiceWarning) {
    synth.addEventListener?.("voiceschanged", () => {
      noteExamVoice();
      if (matchRoute(location.hash).name === "exam") paint(document.getElementById("app"));
    }, { once: true });
  }
  if (matchRoute(location.hash).name === "exam") paint(document.getElementById("app"));
}

function noteExamVoice() {
  const voices = globalThis.speechSynthesis?.getVoices?.() ?? [];
  if (!voices.length) return;
  examDraft.voiceWarning = pickJapaneseVoice(voices)
    ? ""
    : "일본어 음성이 없습니다. 질문은 화면에 남습니다.";
}

async function startExam() {
  if (examDraft.starting || examDraft.mic !== "granted" || !examDraft.recognitionOk) return;
  examDraft.starting = true;
  paint(document.getElementById("app"));
  try {
    const bank = await questions();
    const running = latestRunningExam(loadState());
    if (running) await abandonStoredExam(running, bank);
    const smoke = globalThis.__SJPT_EXAM_SMOKE__ === true;
    const mode = smoke ? "smoke" : examDraft.mode;
    const level = mode === "manual" || mode === "full" || mode === "smoke" ? null : (examDraft.level || null);
    let paper;
    let blueprint;
    if (mode === "manual") {
      paper = orderManual(bank, [...examDraft.selected]);
      if (!paper.ok) {
        examDraft.manualError = paper.reason;
        return;
      }
      blueprint = {};
      for (const entry of paper.items) blueprint[entry.part] = (blueprint[entry.part] || 0) + 1;
    } else {
      blueprint = resolveBlueprint(bank, mode);
      const exclude = mode === "full" ? [] : [...excludeFromState(loadState())];
      paper = drawExam(bank, { blueprint, level, exclude, seed: Date.now() });
      if (!paper.items.length) {
        examDraft.manualError = "출제할 문항이 없습니다.";
        return;
      }
    }
    await predecodeExamImages(paper.items);
    const now = Date.now();
    const exam = createExamRecord({
      id: `exam-${now}`,
      mode,
      started_at: now,
      seed: now,
      level_filter: level,
      blueprint,
      question_ids: paper.items.map((entry) => entry.question.id),
      items: paper.items.map((entry) => emptyExamItem(entry.question, { borrowed: entry.borrowed })),
      draw_report: paper.byPart,
      bank_version: 2,
    });
    appendExam(loadState(), exam);
    examLive = null;
    examPaintedKey = "";
    location.hash = "#/exam/run";
  } finally {
    examDraft.starting = false;
    if (matchRoute(location.hash).name === "exam") paint(document.getElementById("app"));
  }
}

async function abandonStoredExam(exam, bank) {
  const map = new Map(bank.map((question) => [question.id, question]));
  const run = createExamRun(exam, map, { loadState, saveState, patchExam });
  await run.abandon();
  run.dispose();
}

async function discardRunningExam() {
  const exam = latestRunningExam(loadState());
  if (!exam) return;
  const bank = await questions();
  await abandonStoredExam(exam, bank);
  if (matchRoute(location.hash).name === "exam") paint(document.getElementById("app"));
}

async function quitExam() {
  const run = examStop;
  examStop = null;
  examStarting = false;
  examLive = null;
  if (!run) {
    location.hash = "#/exam";
    return;
  }
  await run.abandon();
  location.hash = `#/exam/report/${run.exam.id}`;
}

function questionsForRun(bank, ids) {
  const fast = globalThis.__SJPT_EXAM_FAST__ === true;
  const wanted = new Set(ids || []);
  const map = new Map();
  for (const question of bank) {
    if (fast && wanted.has(question.id)) {
      map.set(question.id, { ...question, timing: { prep_sec: 0, answer_sec: 1 } });
    } else {
      map.set(question.id, question);
    }
  }
  return map;
}

async function beginExamRun(bank) {
  const exam = latestRunningExam(loadState());
  if (!exam) {
    if (matchRoute(location.hash).name === "exam-run") location.hash = "#/exam";
    return;
  }
  if (examStarting || (examStop && examStop.exam.id === exam.id)) return;
  examStarting = true;
  try {
    try {
      const tokenizer = await import("./grader-tokenize.js?v=__BUILD_SHA__");
      await Promise.race([
        Promise.resolve(tokenizer.warmTokenizer()).catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 8000)),
      ]);
    } catch {
      /* a missing dictionary still leaves a rules score */
    }
    if (matchRoute(location.hash).name !== "exam-run") return;
    const current = latestRunningExam(loadState());
    if (!current || current.id !== exam.id || examStop) return;
    const map = questionsForRun(bank, current.question_ids);
    examStop = createExamRun(current, map, {
      loadState,
      saveState,
      patchExam,
      isHidden: () => globalThis.document?.hidden === true,
      onPhase: onExamPhase,
    });
    const run = examStop;
    void run.runFromCursor().then((done) => {
      if (!done || examStop !== run) return;
      if (done.status === "completed" && matchRoute(location.hash).name === "exam-run") {
        location.hash = `#/exam/report/${done.id}`;
      }
    });
  } finally {
    examStarting = false;
  }
}

function onExamPhase(info) {
  if (!info || info.phase === "idle") return;
  const key = `${info.phase}:${info.index}`;
  examLive = info;
  if (info.live && examPaintedKey === key) {
    const clock = document.querySelector("[data-exam-clock]");
    const caption = document.querySelector("[data-exam-caption]");
    const model = timerModel(info.sessionState || {}, info.question || { timing: {} });
    if (clock) clock.textContent = info.phase === "listening" ? "–" : model.clock;
    if (caption) {
      caption.textContent = info.phase === "preparing" ? "준비" : info.phase === "recording" ? "답변" : "질문을 읽는 중";
    }
    const committed = document.querySelector("[data-exam-transcript-committed]");
    const interim = document.querySelector("[data-exam-transcript-interim]");
    const recognitionAlert = document.querySelector("[data-exam-recognition-alert]");
  const view = sessionTranscriptView(info.sessionState || {});
    const waiting = info.phase === "recording" && view.placeholder;
    if (committed) {
      committed.textContent = waiting ? "받아쓰는 중…" : (view.committed || "받아쓰는 중…");
    }
    if (interim) {
      if (view.showInterim) {
        interim.hidden = false;
        interim.textContent = view.interim;
      } else {
        interim.hidden = true;
        interim.textContent = "";
      }
    }
    const alert = sessionRecognitionAlert(info.sessionState || {});
    if (recognitionAlert) {
      if (alert) {
        recognitionAlert.hidden = false;
        recognitionAlert.textContent = alert.message;
      } else {
        recognitionAlert.hidden = true;
        recognitionAlert.textContent = "";
      }
    }
    return;
  }
  examPaintedKey = key;
  if (matchRoute(location.hash).name === "exam-run") paint(document.getElementById("app"));
}

async function predecodeExamImages(items) {
  if (typeof Image === "undefined") return;
  await Promise.all((items || []).map(async (entry) => {
    const src = entry.question?.image;
    if (!src) return;
    try {
      const image = new Image();
      image.src = src;
      if (typeof image.decode === "function") await image.decode();
    } catch {
      /* the runner still shows the question id if the picture fails */
    }
  }));
}

async function fillExamRules(examId) {
  if (!examId || examRulesFor) return;
  const exam = (loadState().exams || []).find((row) => row.id === examId);
  if (!exam || exam.status === "running") return;
  examRulesFor = examId;
  for (let index = 0; index < (exam.items || []).length; index += 1) {
    if (examRulesFor !== examId) return;
    if (matchRoute(location.hash).name !== "exam-report") return;
    const fresh = (loadState().exams || []).find((row) => row.id === examId);
    const item = fresh?.items?.[index];
    if (!item?.grade || item.ai) continue;
    await writeExamComment(examId, index, false);
    if (examRulesFor === examId && matchRoute(location.hash).name === "exam-report") {
      paint(document.getElementById("app"));
    }
  }
}

async function polishExamItem(examId, index) {
  if (examAiBusy) return;
  examAiBusy = true;
  paint(document.getElementById("app"));
  try {
    await writeExamComment(examId, index, true);
  } finally {
    examAiBusy = false;
    if (matchRoute(location.hash).name === "exam-report") paint(document.getElementById("app"));
  }
}

async function writeExamComment(examId, index, llm) {
  const state = loadState();
  const exam = (state.exams || []).find((row) => row.id === examId);
  const item = exam?.items?.[index];
  if (!item?.grade || exam.status === "running") return;
  const bank = await questions();
  const question = bank.find((row) => row.id === item.question_id);
  if (!question) return;
  const before = JSON.stringify(item.grade);
  let comment = null;
  try {
    comment = await aiApi.commentOnAnswer(
      { transcript: item.transcript || "", question, grade: item.grade },
      llm ? {} : { llm: false },
    );
  } catch {
    return;
  }
  const fresh = loadState();
  const current = (fresh.exams || []).find((row) => row.id === examId);
  if (!current?.items?.[index]) return;
  const items = current.items.map((row, itemIndex) => {
    if (itemIndex !== index) return row;
    const grade = JSON.stringify(row.grade) === before ? row.grade : JSON.parse(before);
    return { ...row, grade, ai: comment };
  });
  patchExam(fresh, examId, { items });
}
