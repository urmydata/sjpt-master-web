/**
 * Screens. Agent C owns this file: home, part/level select, question view,
 * practice chrome, result, weak-review, settings, backup.
 * Speech, timers, grading, and AI stay in their own modules.
 * See docs/CONTRACTS.md.
 */

import { LEVELS, PART_META, loadQuestions, questionsByPart } from "./content.js?v=__BUILD_SHA__";
import { createPracticeSession } from "./practice.js?v=__BUILD_SHA__";
import { parseRoute } from "./route.js?v=__BUILD_SHA__";
import { speakJapanese } from "./speech.js?v=__BUILD_SHA__";
import { exportBackup, importBackup, loadState, saveState, weakItems } from "./store.js?v=__BUILD_SHA__";

const LEVEL_ORDER = LEVELS;

let questionsPromise = null;
let practiceSession = null;
let detachMic = null;

export function boot(doc = document) {
  const root = doc.getElementById("app");
  const render = () => paint(root);
  window.addEventListener("hashchange", () => {
    if (!location.hash.startsWith("#/practice/")) releasePractice();
    render();
  });
  render();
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
}

async function paint(root) {
  detachMic?.();
  detachMic = null;
  const route = parseHash(location.hash);
  root.replaceChildren(shell(route));
  const main = root.querySelector("main");
  try {
    const bank = await questions();
    if (root.querySelector("main") !== main) return;
    main.replaceChildren(await screen(route, bank));
  } catch (error) {
    main.replaceChildren(h("p", { class: "alert", role: "alert" }, [error.message || "문제를 불러오지 못했습니다."]));
  }
}

function parseHash(hash) {
  return parseRoute(hash);
}

function shell(route) {
  return h("div", { class: "frame" }, [
    h("header", { class: "site-header" }, [
      h("p", { class: "eyebrow" }, ["SJPT Master Web"]),
      h("h1", {}, ["일본어 말하기 연습"]),
      h("nav", { class: "nav", "aria-label": "화면" }, [
        navLink("#/", "홈", route.parts.length === 0),
        navLink("#/select", "파트 선택", route.parts[0] === "select" || route.parts[0] === "browse"),
        navLink("#/result", "결과", route.parts[0] === "result"),
        navLink("#/review", "약점 복습함", route.parts[0] === "review"),
        navLink("#/settings", "설정", route.parts[0] === "settings"),
      ]),
    ]),
    h("main", {}, [h("p", { class: "muted" }, ["문제를 불러오는 중…"])]),
  ]);
}

function navLink(href, label, current) {
  return h("a", { href, "aria-current": current ? "page" : null }, [label]);
}

async function screen(route, bank) {
  const [head, arg, extra] = route.parts;
  if (!head) return renderHome(bank, null, null);
  if (head === "browse") return renderHome(bank, arg ?? "all", extra ?? "all");
  if (head === "select") return renderSelect();
  if (head === "q" && arg) return renderQuestion(findQuestion(bank, arg), false);
  if (head === "practice" && arg) return renderPractice(findQuestion(bank, arg));
  if (head === "result") return renderResult();
  if (head === "review") return renderReview();
  if (head === "settings") return renderSettings();
  return h("p", {}, ["없는 화면입니다. ", h("a", { href: "#/" }, ["홈으로"])]);
}

function findQuestion(bank, id) {
  return bank.find((question) => question.id === id) ?? null;
}

function renderHome(bank, partFilter, levelFilter) {
  const part = partFilter && partFilter !== "all" ? Number(partFilter) : null;
  const level = levelFilter && levelFilter !== "all" ? levelFilter : null;
  const filtered = bank.filter((question) => {
    if (part && question.part !== part) return false;
    if (level && question.level !== level) return false;
    return true;
  });
  const heading = filterHeading(part, level, filtered.length);
  const groups = questionsByPart(filtered).filter((group) => group.questions.length);
  return h("section", {}, [
    h("div", { class: "section-head" }, [
      h("h2", {}, [heading]),
      h("p", { class: "muted" }, [
        `전체 ${bank.length}문항 중 ${filtered.length}문항. 문항을 누르면 일본어, 후리가나, 그림을 볼 수 있습니다.`,
      ]),
    ]),
    ...groups.map(renderPart),
  ]);
}

function filterHeading(part, level, count) {
  if (!part && !level) return `문제 은행 ${count}문항`;
  const partName = part ? `Part ${part} ${PART_META[part]?.name ?? ""}` : "모든 파트";
  const levelName = level ?? "모든 난이도";
  return `${partName} · ${levelName}`;
}

function renderPart(group) {
  const byLevel = LEVEL_ORDER.map((level) => ({
    level,
    questions: group.questions.filter((question) => question.level === level),
  })).filter((bucket) => bucket.questions.length);
  const timing = group.prep_sec
    ? `준비 ${group.prep_sec}초 · 답변 ${group.answer_sec}초`
    : `답변 ${group.answer_sec}초`;
  return h("section", { class: "part", id: `part-${group.part}` }, [
    h("h2", {}, [`Part ${group.part} · ${group.name}`]),
    h("p", { class: "muted" }, [`${group.questions.length}문항 · ${timing}`]),
    ...byLevel.map((bucket) =>
      h("div", { class: "level-block" }, [
        h("h3", {}, [bucket.level]),
        h("ul", { class: "q-list" }, bucket.questions.map(renderQuestionLink)),
      ]),
    ),
  ]);
}

function renderQuestionLink(question) {
  const category = question.category ? ` · ${question.category}` : "";
  return h("li", {}, [
    h("a", { href: `#/q/${question.id}` }, [`${question.id} ${question.title}${category}`]),
  ]);
}

function renderSelect() {
  const state = loadState();
  return h("section", {}, [
    h("h2", {}, ["파트와 난이도"]),
    h("p", { class: "muted" }, ["고르면 그 묶음의 문항만 홈에 보입니다. 난이도는 문항마다 따로 들어 있습니다."]),
    ...[1, 2, 3, 4, 5, 6].map((part) =>
      h("section", { class: "card" }, [
        h("h3", {}, [`Part ${part} · ${PART_META[part].name}`]),
        h("div", { class: "choices" }, [
          choiceLink(part, "all", "전체"),
          ...LEVEL_ORDER.map((level) => choiceLink(part, level, level, state.profile.selected_level === level)),
        ]),
      ]),
    ),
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
        if (level !== "all") {
          const state = loadState();
          state.profile.selected_level = level;
          saveState(state);
        }
      },
    },
    [label],
  );
}

function renderQuestion(question, embedded) {
  if (!question) return missingQuestion();
  const profile = loadState().profile;
  const body = [
    h("p", { class: "meta" }, [metaLine(question)]),
    renderJapanese(question, profile.furigana_enabled),
    h("p", { class: "pron", lang: "ko" }, [question.question.ko_pron]),
    h("p", { class: "ko" }, [question.question.ko]),
  ];
  if (question.image) {
    body.push(
      h("figure", { class: "visual" }, [
        h("img", { src: question.image, alt: `${question.title} 그림` }),
      ]),
    );
  }
  body.push(
    h("div", { class: "row" }, [
      h("button", { type: "button", onclick: () => speakJapanese(question.question.ja_tts, profile.tts_rate) }, ["질문 듣기"]),
      embedded ? null : h("a", { class: "button", href: `#/practice/${question.id}` }, ["연습 화면"]),
    ]),
  );
  return h("article", { class: "question" }, [
    embedded ? null : h("p", { class: "back" }, [h("a", { href: backHref(question) }, ["목록"])]),
    h("h2", {}, [`${question.id} ${question.title}`]),
    ...body,
  ]);
}

function renderPractice(question) {
  if (!question) return missingQuestion();
  if (!practiceSession || practiceSession.getState().questionId !== question.id) {
    practiceSession?.dispose();
    practiceSession = createPracticeSession(question);
  }
  const session = practiceSession;
  const mic = h("div", { class: "mic-box" });
  const fillMic = (state) => mic.replaceChildren(renderMic(state, session));
  detachMic = session.subscribe(fillMic);
  return h("section", {}, [
    h("p", { class: "back" }, [h("a", { href: `#/q/${question.id}` }, ["문항으로"])]),
    renderQuestion(question, true),
    h("section", { class: "card" }, [
      h("h3", {}, ["연습"]),
      h("p", { class: "muted" }, [
        "녹음과 타이머는 다음 단계에서 이 화면에 연결됩니다. 지금은 문항과 마이크 권한만 확인할 수 있습니다.",
      ]),
      h("p", {}, [timingLine(question.timing)]),
      mic,
    ]),
  ]);
}

function renderMic(state, session) {
  if (state.mic === "denied" || state.mic === "unsupported") {
    return h("p", { class: "alert", role: "alert" }, [state.micHelp]);
  }
  if (state.mic === "granted") {
    return h("p", { class: "ok" }, ["마이크를 사용할 수 있습니다. 녹음은 연습 흐름이 연결되면 시작됩니다."]);
  }
  return h("div", { class: "row" }, [
    h("button", { type: "button", onclick: () => session.checkMic() }, ["마이크 확인"]),
    h("p", { class: "muted" }, ["말하면 받아쓰기와 녹음이 함께 시작되도록 준비합니다."]),
  ]);
}

function renderResult() {
  return h("section", { class: "card" }, [
    h("h2", {}, ["결과"]),
    h("p", {}, ["아직 이번 연습의 채점 결과가 없습니다."]),
    h("p", { class: "muted" }, [
      "점수는 규칙만으로 계산됩니다. 키워드·문형 40, 발화량 30, 유창성 15, 완성·경어 15. AI 코멘트는 점수를 바꾸지 않습니다. 예상 등급은 참고용입니다.",
    ]),
    h("p", {}, [h("a", { href: "#/" }, ["문제로 돌아가기"])]),
  ]);
}

function renderReview() {
  const items = weakItems(loadState());
  return h("section", {}, [
    h("h2", {}, ["약점 복습함"]),
    items.length
      ? h(
          "ul",
          { class: "q-list" },
          items.map((item) =>
            h("li", {}, [
              h("a", { href: `#/q/${item.question_id}` }, [
                `${item.question_id} · ${item.score}점`,
              ]),
            ]),
          ),
        )
      : h("p", { class: "muted" }, ["비어 있습니다. 70점 미만이거나 답을 끝내지 못한 문항이 여기에 쌓입니다."]),
  ]);
}

function renderSettings() {
  const state = loadState();
  const profile = state.profile;
  return h("section", { class: "card" }, [
    h("h2", {}, ["설정"]),
    h("label", { class: "field" }, [
      h("input", {
        type: "checkbox",
        checked: profile.furigana_enabled ? "" : null,
        onchange: (event) => updateProfile({ furigana_enabled: event.target.checked }),
      }),
      " 후리가나 보기",
    ]),
    h("label", { class: "field" }, [
      "질문 듣기 속도",
      h(
        "select",
        {
          onchange: (event) => updateProfile({ tts_rate: Number(event.target.value) }),
        },
        [
          rateOption(0.75, "0.75배 (천천히)", profile.tts_rate),
          rateOption(1, "1.0배 (실전)", profile.tts_rate),
          rateOption(1.2, "1.2배 (빠르게)", profile.tts_rate),
        ],
      ),
    ]),
    h("label", { class: "field" }, [
      "목표 등급 (1–10)",
      h("input", {
        type: "number",
        min: "1",
        max: "10",
        value: String(profile.target_sjpt_level),
        onchange: (event) => updateProfile({ target_sjpt_level: Number(event.target.value) }),
      }),
    ]),
    h("div", { class: "row" }, [
      h("button", { type: "button", onclick: downloadBackup }, ["학습 기록 내보내기"]),
      h("label", { class: "button file" }, [
        "학습 기록 불러오기",
        h("input", { type: "file", accept: "application/json,.json", onchange: onImport }),
      ]),
    ]),
    h("p", { class: "muted" }, [
      "기록은 이 브라우저에만 저장됩니다. 음성 파일은 나중에 이 기기의 IndexedDB에 두고, 백업 파일에는 점수와 받아쓰기만 넣습니다.",
    ]),
  ]);
}

function rateOption(value, label, current) {
  return h("option", { value: String(value), selected: current === value ? "" : null }, [label]);
}

function updateProfile(patch) {
  const state = loadState();
  state.profile = { ...state.profile, ...patch };
  saveState(state);
  paint(document.getElementById("app"));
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
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    importBackup(await file.text());
    paint(document.getElementById("app"));
  } catch {
    window.alert("백업 파일을 읽지 못했습니다. JSON인지 확인해 주세요.");
  }
}

function renderJapanese(question, furiganaOn) {
  const paragraph = h("p", { class: "ja", lang: "ja" });
  if (!furiganaOn) {
    paragraph.textContent = question.question.ja;
    return paragraph;
  }
  for (const segment of question.question.ja_furigana) {
    if (!segment.reading) {
      paragraph.append(segment.text);
      continue;
    }
    paragraph.append(h("ruby", {}, [segment.text, h("rt", {}, [segment.reading])]));
  }
  return paragraph;
}

function metaLine(question) {
  const timing = timingLine(question.timing);
  const category = question.category ? ` · ${question.category}` : "";
  return `Part ${question.part} · ${question.level}${category} · ${timing}`;
}

function timingLine(timing) {
  if (timing.prep_sec > 0) return `준비 ${timing.prep_sec}초 · 답변 ${timing.answer_sec}초`;
  return `답변 ${timing.answer_sec}초`;
}

function backHref(question) {
  return `#/browse/${question.part}/${question.level}`;
}

function missingQuestion() {
  return h("p", {}, ["문항을 찾지 못했습니다. ", h("a", { href: "#/" }, ["전체 목록"])]);
}

function h(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "onclick" || key === "onchange") node.addEventListener(key.slice(2), value);
    else if (key === "checked" || key === "selected") {
      if (value !== null) node[key] = true;
    } else node.setAttribute(key, value);
  }
  for (const child of children) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}
