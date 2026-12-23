/**
 * Mock exam screens: setup, runner, and report.
 * Rendering only. The shell in js/ui.js owns the run and the store.
 */

import { PART_META, questionsByPart } from "../content.js?v=__BUILD_SHA__";
import {
  EXAM_BLUEPRINTS,
  MANUAL_CAP,
  borrowNotices,
  drawExam,
  examTimerSec,
  excludeFromState,
  formatExamDuration,
  orderManual,
  resolveBlueprint,
  singleLevelNotes,
  sumQuestionTiming,
} from "../exam-blueprint.js?v=__BUILD_SHA__";
import { DISCLAIMER_KO } from "../grader.js?v=__BUILD_SHA__";
import { ambientRecordingHint } from "../speech.js?v=__BUILD_SHA__";
import { h, svg } from "./dom.js?v=__BUILD_SHA__";
import { pointsAttr, radarLayout, radarLegend } from "./radar.js?v=__BUILD_SHA__";
import {
  aiPresentation,
  breakdownRows,
  formatScore,
  skillRows,
  timerModel,
  transcriptPieces,
} from "./report.js?v=__BUILD_SHA__";

export const EXAM_MODE_LABEL = {
  standard: "실전 구성",
  full: "전 문항",
  manual: "직접 고르기",
  smoke: "점검",
};

export const EXAM_STATUS_LABEL = {
  running: "진행 중",
  completed: "완료",
  abandoned: "포기",
};

export const AI_CREDIT = "AI 코멘트는 Qwen3.5-2B(WebLLM, Apache 2.0)로 생성합니다. 점수와 레벨은 바꾸지 않습니다.";

const RECOGNITION_MISSING = "이 브라우저는 일본어 음성 인식을 제공하지 않습니다. 데스크톱 Chrome에서 열어 주세요.";
const RESUME_GATE = "새로고침으로 끊긴 문항은 무응답으로 채점되고, 다음 문항부터 이어집니다.";
const NO_PAUSE = "중간에 멈추거나 이전 문항으로 돌아갈 수 없습니다.";

/**
 * What the runner may show. Titles, glosses, hints, and answer keys stay off.
 * @param {object} question
 */
export function examRunVisibility(question) {
  const task = question?.task;
  const three = task === "situation" && question?.subtype === "three-questions";
  const roleplay = task === "situation" && question?.subtype === "speech-act";
  const heardOnly = task === "dialogue" || task === "picture-fact";
  return {
    ja: !heardOnly,
    ko: false,
    furigana: false,
    pron: false,
    hints: false,
    title: false,
    answers: false,
    panels: false,
    connectors: false,
    visual: false,
    situation: Boolean(three || roleplay),
    prompts: Boolean(three),
    interlocutor: false,
    image: Boolean(question?.image),
  };
}

/**
 * @param {object} input
 */
export function renderExamSetup(input) {
  const { questions, state, draft, actions } = input;
  const mode = draft.mode || "standard";
  const preview = previewPaper(questions, state, draft);
  const picked = preview.items || [];
  const seconds = picked.length
    ? sumQuestionTiming(picked.map((entry) => entry.question))
    : (mode === "manual" ? null : examTimerSec(questions, resolveBlueprint(questions, mode)));
  const count = picked.length;
  const borrows = mode === "manual" || mode === "full" ? [] : borrowNotices(preview);
  const shortfalls = (preview.byPart || []).filter((row) => row.shortfall);
  const notes = singleLevelNotes(questions, shortfalls.length ? null : partList(preview));
  const running = (state?.exams ?? []).find((exam) => exam?.status === "running") ?? null;
  const past = [...(state?.exams ?? [])].reverse().filter((exam) => exam && exam.status !== "running");
  const manualCount = draft.selected?.size || 0;
  const canStart = draft.mic === "granted"
    && draft.recognitionOk
    && !draft.starting
    && (mode !== "manual" || (manualCount >= 1 && manualCount <= 40));

  return h("section", { "data-screen": "exam-setup", class: "exam-setup" }, [
    h("h2", {}, ["모의고사"]),
    h("p", {}, [NO_PAUSE, " 헤드셋을 쓰고, 준비 시간이 끝나면 바로 답합니다."]),
    h("p", { class: "muted" }, [
      seconds == null
        ? "고른 문항의 타이머를 합칩니다. 질문 읽기 별도. 오리엔테이션은 포함하지 않습니다."
        : `타이머 ${formatExamDuration(seconds)}, 질문 읽기 별도. 오리엔테이션은 포함하지 않습니다.`,
    ]),
    h("p", { class: "muted" }, ["점수는 규칙으로만 계산합니다. AI는 점수와 레벨을 바꾸지 않습니다."]),
    running ? h("section", { class: "card", "data-exam-resume": running.id }, [
      h("h3", {}, ["이어할 시험"]),
      h("p", {}, [`${EXAM_MODE_LABEL[running.mode] || running.mode} · ${EXAM_STATUS_LABEL.running}`]),
      h("p", {}, [RESUME_GATE]),
      h("div", { class: "exam-actions" }, [
        h("button", { type: "button", onclick: () => actions.onResume(running.id) }, ["이어하기"]),
        h("button", { type: "button", class: "secondary", onclick: () => actions.onDiscard(running.id) }, ["포기하기"]),
      ]),
    ]) : null,
    h("fieldset", { class: "card" }, [
      h("legend", {}, ["구성"]),
      modeChoice("standard", mode, questions, actions),
      modeChoice("full", mode, questions, actions),
      modeChoice("manual", mode, questions, actions),
      mode === "manual" ? manualPicker(questions, draft, actions) : null,
      mode === "manual" ? null : h("label", { class: "field" }, [
        "난이도",
        h("select", {
          "data-exam-level": "",
          onchange: (event) => actions.onLevel(event.target.value),
        }, [
          h("option", { value: "", selected: !draft.level }, ["전체"]),
          h("option", { value: "초급", selected: draft.level === "초급" }, ["초급"]),
          h("option", { value: "중급", selected: draft.level === "중급" }, ["중급"]),
          h("option", { value: "상급", selected: draft.level === "상급" }, ["상급"]),
        ]),
      ]),
    ]),
    borrows.length ? h("ul", { class: "exam-notes" }, borrows.map((row) => h("li", {}, [row.text]))) : null,
    shortfalls.length
      ? h("ul", { class: "exam-notes" }, shortfalls.map((row) => h("li", {}, [`파트 ${row.part}: ${row.label}`])))
      : null,
    notes.length ? h("ul", { class: "exam-notes" }, notes.map((text) => h("li", {}, [text]))) : null,
    repeatWarning(state, mode),
    h("section", { class: "card" }, [
      h("h3", {}, ["시작 전 확인"]),
      h("p", { "data-exam-mic": draft.mic || "unknown" }, [micLine(draft)]),
      h("p", { class: "muted" }, [ambientRecordingHint()]),
      draft.micHelp ? h("p", { class: "alert", role: "alert" }, [draft.micHelp]) : null,
      h("p", { "data-exam-recognition": draft.recognitionOk ? "yes" : "no" }, [
        draft.recognitionOk ? "일본어 음성 인식을 사용할 수 있습니다." : RECOGNITION_MISSING,
      ]),
      draft.voiceWarning ? h("p", { class: "muted" }, [draft.voiceWarning]) : null,
      h("div", { class: "exam-actions" }, [
        h("button", {
          type: "button",
          "data-exam-start": "",
          disabled: !canStart,
          onclick: () => actions.onStart(),
        }, [`시작 · ${count || "—"}문항`]),
        h("button", { type: "button", class: "secondary", onclick: () => actions.onRecheck() }, ["마이크 다시 확인"]),
      ]),
      draft.manualError ? h("p", { class: "alert", role: "alert" }, [draft.manualError]) : null,
    ]),
    h("section", { class: "card" }, [
      h("h3", {}, ["지난 시험"]),
      past.length
        ? h("ul", { class: "q-list" }, past.map((exam) => h("li", {}, [
          h("a", { href: `#/exam/report/${exam.id}` }, [
            formatExamWhen(exam.started_at || exam.finished_at),
            " · ",
            EXAM_MODE_LABEL[exam.mode] || exam.mode,
            " · ",
            EXAM_STATUS_LABEL[exam.status] || exam.status,
            exam.summary ? ` · ${exam.summary.expected_level?.band || ""} ${formatScore(exam.summary.overall)}점` : "",
          ]),
        ])))
        : h("p", { class: "muted" }, ["아직 저장된 모의고사가 없습니다."]),
    ]),
  ]);
}

/**
 * @param {object} input
 */
export function renderExamRun(input) {
  const { exam, question, index, phase, sessionState, onQuit } = input;
  const total = exam?.question_ids?.length || 0;
  const safeIndex = Number.isFinite(index) ? index : exam?.cursor || 0;
  const show = examRunVisibility(question);
  const part = question?.part;
  const partName = PART_META[part]?.name || "";
  const partIds = (exam?.question_ids || []).filter((id, itemIndex) => {
    const row = exam.items?.[itemIndex];
    return row ? Number(row.part) === Number(part) : false;
  });
  const partPos = Math.max(1, (exam?.items || []).filter((row, itemIndex) => (
    Number(row?.part) === Number(part) && itemIndex <= safeIndex
  )).length);
  const partTotal = Math.max(partIds.length, partPos);
  const clock = timerModel(sessionState || { phase: phase === "part-intro" ? "idle" : phase }, question || { timing: {} });
  const progress = `${Math.min(total, safeIndex + 1)}/${total}`;

  return h("section", {
    "data-screen": "exam-run",
    class: "exam-run",
    "data-phase": phase || "idle",
    "data-progress": progress,
    "data-part": part ? String(part) : "",
  }, [
    h("p", { class: "exam-progress" }, [
      part ? `Part ${part} ${partName} · ${partPos}/${partTotal}` : "모의고사",
    ]),
    h("p", { class: "exam-progress" }, [`전체 ${progress}`]),
    h("ol", { class: "exam-ticks" }, (exam?.question_ids || []).map((id, itemIndex) => {
      const done = Boolean(exam.items?.[itemIndex]?.grade) || itemIndex < (exam.cursor || 0);
      const current = itemIndex === safeIndex;
      return h("li", { class: current ? "current" : done ? "done" : "" });
    })),
    phase === "part-intro"
      ? h("section", { class: "card" }, [
        h("h2", {}, [`제${part}부 ${partName}`]),
        h("p", {}, ["이 파트가 시작됩니다."]),
      ])
      : null,
    question && phase !== "part-intro" ? h("article", { class: "card" }, [
      show.image ? examFigure(question) : null,
      show.interlocutor ? h("p", { class: "meta" }, [`상대: ${question.interlocutor}`]) : null,
      show.situation ? h("p", {}, [question.situation]) : null,
      show.prompts ? h("ol", {}, (question.prompts || []).map((guide) => h("li", {}, [guide]))) : null,
      show.ja ? h("p", { class: "ja", lang: "ja" }, [question.question?.ja || ""]) : null,
      h("p", { class: "muted", "data-exam-caption": "" }, [clockCaption(phase, clock)]),
      h("p", { class: "exam-clock", "data-exam-clock": "" }, [phase === "listening" ? "–" : clock.clock]),
      h("p", { class: "alert recognition-alert", role: "alert", hidden: true, "data-exam-recognition-alert": "" }, [""]),
      h("p", { class: "transcript", lang: "ja", "data-exam-transcript": "" }, [
        h("span", { class: "transcript-committed", "data-exam-transcript-committed": "" }, ["받아쓰는 중…"]),
        h("span", { class: "interim", hidden: true, "data-exam-transcript-interim": "" }, [""]),
      ]),
    ]) : null,
    h("div", { class: "exam-actions" }, [
      h("button", { type: "button", class: "danger", "data-exam-quit": "", onclick: () => onQuit() }, ["시험 포기"]),
    ]),
  ]);
}

/**
 * @param {object} input
 */
export function renderExamReport(input) {
  const { exam, questions, actions } = input;
  if (!exam) {
    return h("section", { "data-screen": "exam-report", class: "exam-report card" }, [
      h("h2", {}, ["모의고사 결과"]),
      h("p", {}, ["이 시험을 찾지 못했습니다."]),
      h("p", {}, [h("a", { href: "#/exam" }, ["모의고사로"])]),
    ]);
  }
  const summary = exam.summary;
  const byId = new Map((questions || []).map((question) => [question.id, question]));
  const skills = skillRows(summary?.skills);
  const parts = summary?.parts || [];
  return h("section", {
    "data-screen": "exam-report",
    class: "exam-report",
    "data-exam-id": exam.id,
  }, [
    h("p", { class: "back" }, [h("a", { href: "#/exam" }, ["모의고사로"])]),
    h("h2", {}, ["모의고사 결과"]),
    h("p", { class: "meta" }, [
      formatExamWhen(exam.finished_at || exam.started_at),
      " · ",
      EXAM_MODE_LABEL[exam.mode] || exam.mode,
      " · ",
      EXAM_STATUS_LABEL[exam.status] || exam.status,
    ]),
    exam.bank_version !== 2 ? h("p", { class: "alert" }, ["6부 구성으로 본 시험입니다."]) : null,
    h("p", { class: "disclaimer" }, [summary?.disclaimer || DISCLAIMER_KO]),
    h("div", { class: "result-top" }, [
      h("div", { class: "card score-card" }, [
        h("p", { class: "eyebrow" }, [summary?.expected_level?.label || "예상 레벨"]),
        h("p", { class: "level-main" }, [h("strong", {}, [summary?.expected_level?.band || "–"])]),
        h("p", { class: "score" }, [
          h("span", { class: "score-label" }, [`${summary?.practice_label || "앱 연습 배점"} `]),
          h("span", { class: "score-num" }, [formatScore(summary?.overall ?? 0)]),
          h("span", { class: "score-den" }, [" / 100"]),
        ]),
      ]),
      h("div", { class: "card" }, [
        h("h3", {}, ["이번 시험 기준"]),
        skills.length
          ? h("ul", { class: "skill-list" }, skills.map((row) => h("li", {}, [
            h("span", {}, [row.label]),
            " ",
            h("strong", {}, [row.detail === "측정 불가" ? row.detail : row.mark || row.detail]),
          ])))
          : h("p", { class: "muted" }, ["채점된 문항이 없습니다."]),
        h("p", { class: "muted" }, ["발음은 측정하지 않습니다."]),
      ]),
    ]),
    h("p", { class: "source-note" }, ["점수는 규칙으로 계산했습니다. AI 코멘트는 점수와 레벨을 바꾸지 않습니다."]),
    (exam.draw_report || []).some((row) => row.shortfall)
      ? h("ul", { class: "exam-notes" }, exam.draw_report.filter((row) => row.shortfall).map((row) =>
        h("li", {}, [`파트 ${row.part}: ${row.label}`]),
      ))
      : null,
    singleLevelNotes(questions, (exam.items || []).map((item) => item.part)).length
      ? h("ul", { class: "exam-notes" }, singleLevelNotes(questions, (exam.items || []).map((item) => item.part)).map((text) =>
        h("li", {}, [text]),
      ))
      : null,
    (exam.items || []).some((item) => item?.backgrounded)
      ? h("p", { class: "muted" }, ["탭을 벗어난 구간은 녹음이나 받아쓰기가 비어 있을 수 있습니다."])
      : null,
    renderExamRadar(parts),
    h("section", { class: "card" }, [
      h("h3", {}, ["파트 요약"]),
      h("ul", { class: "radar-legend" }, parts.map((row) => h("li", {}, [
        h("span", {}, [`Part ${row.part} ${PART_META[row.part]?.name || ""}`]),
        h("strong", {}, [row.empty ? (row.emptyLabel || "출제 없음") : `${formatScore(row.average)}점 · ${row.attempts}문항`]),
      ]))),
    ]),
    ...(exam.items || []).map((item, index) => renderExamItem({
      exam,
      item,
      index,
      question: byId.get(item?.question_id) || null,
      actions,
    })),
  ]);
}

function renderExamItem({ exam, item, index, question, actions }) {
  if (!item) return null;
  const grade = item.grade;
  const v2 = grade?.grade_version === 2 || Boolean(grade?.validity);
  const presentation = aiPresentation(item.ai);
  const findings = presentation.findings || [];
  const ungraded = !grade;
  return h("article", { class: "card exam-item", "data-exam-item": item.question_id || String(index) }, [
    h("h3", {}, [
      `Part ${item.part || "?"} ${PART_META[item.part]?.name || ""}`,
      item.question_id ? ` · ${item.question_id}` : "",
      item.borrowed ? " · 난이도 대체" : "",
      item.interrupted ? " · 무응답" : "",
      ungraded ? " · 미완" : "",
    ]),
    ungraded ? h("p", { class: "muted" }, ["이 문항은 채점 전에 시험이 끝났습니다."]) : null,
    grade ? h("p", { class: "score" }, [
      h("span", { class: "score-label" }, [v2 ? "앱 연습 배점 " : "점수 "]),
      h("strong", {}, [formatScore(grade.total)]),
      " / 100 · ",
      v2 ? `${grade.expected_level?.label || "예상 레벨"} ${grade.expected_level?.band || ""}` : (grade.expected_level?.label || "예상 등급 (참고용)"),
      v2 ? "" : ` ${grade.expected_level?.band || ""}`,
    ]) : null,
    grade?.validity_label ? h("p", { class: "alert", role: "status" }, [grade.validity_label]) : null,
    grade ? h("div", {}, [
      breakdownBlock(grade),
      v2 ? h("ul", { class: "skill-list" }, skillRows(grade.skills).map((row) => h("li", {}, [
        h("span", {}, [row.label]),
        " ",
        h("strong", {}, [row.detail === "측정 불가" ? "측정 불가" : row.mark || row.detail]),
      ]))) : null,
      h("p", { class: "muted" }, ["문항 기준"]),
    ]) : null,
    question?.question?.ja ? h("p", { class: "ja", lang: "ja" }, [question.question.ja]) : null,
    question?.interlocutor ? h("p", { class: "meta" }, [`상대: ${question.interlocutor}`]) : null,
    question?.part === 6 && question.register
      ? h("p", { class: "meta" }, [`권장 말투: ${question.register === "casual" ? "반말" : question.register === "honorific" ? "경어" : "です・ます"}`])
      : null,
    h("p", { class: "transcript", lang: "ja" }, transcriptNodes(item.transcript, findings)),
    keywordLine("맞춘 키워드", grade?.keywords?.matched),
    keywordLine("놓친 키워드", grade?.keywords?.missed),
    keywordLine("다룬 요소", grade?.elements?.covered),
    keywordLine("빠진 요소", grade?.elements?.missed),
    item.ai ? commentBlock(item) : null,
    question ? modelBlock(question) : null,
    question?.task === "story" ? storyKey(question) : null,
    question?.subtype === "three-questions" ? h("div", {}, [
      question.situation ? h("p", {}, [question.situation]) : null,
      h("ol", {}, (question.prompts || []).map((guide) => h("li", {}, [guide]))),
    ]) : null,
    h("div", { class: "exam-actions" }, [
      h("button", {
        type: "button",
        class: "secondary",
        disabled: !item.audio_id,
        onclick: () => actions.onPlay(item.audio_id),
      }, ["내 녹음 듣기"]),
      item.question_id ? h("a", { class: "button secondary", href: `#/q/${item.question_id}` }, ["문항 보기"]) : null,
      grade ? h("button", {
        type: "button",
        "data-exam-ai": item.question_id || String(index),
        disabled: actions.aiBusy,
        onclick: () => actions.onPolish(exam.id, index),
      }, ["이 답 AI 다듬기"]) : null,
    ]),
    grade ? h("p", { class: "muted" }, [AI_CREDIT]) : null,
    item.audio_id ? null : h("p", { class: "muted" }, ["녹음 없음"]),
  ]);
}

function commentBlock(item) {
  const view = aiPresentation(item.ai);
  if (view.kind === "empty") return null;
  const ai = view.kind === "ai" || item.ai?.source === "llm" || item.ai?.accepted;
  return h("div", { "data-ai": view.kind }, [
    h("h4", {}, [view.label || (ai ? "AI 다듬기" : "규칙 수정")]),
    view.note ? h("p", {}, [view.note]) : null,
    view.suggestion ? h("p", { class: "ja", lang: "ja" }, [view.suggestion]) : null,
    ai ? h("p", { class: "muted" }, [AI_CREDIT]) : null,
  ]);
}

function examFigure(question) {
  const img = h("img", {
    src: question.image,
    alt: `${question.id} 그림`,
    loading: "lazy",
    decoding: "async",
    width: "1600",
    height: "1200",
  });
  img.addEventListener("error", () => {
    img.closest("figure")?.remove();
  });
  return h("figure", { class: "exam-figure" }, [img]);
}

function modelBlock(question) {
  const blocks = ["standard", "advanced"].flatMap((key) => {
    const answer = question.answers?.[key];
    if (!answer) return [];
    const label = key === "standard" ? "모범 답" : "고급 답";
    return [
      h("h4", {}, [label]),
      h("p", { class: "ja", lang: "ja" }, [answer.ja || ""]),
      answer.ko ? h("p", {}, [answer.ko]) : null,
    ];
  });
  return h("div", {}, blocks);
}

function storyKey(question) {
  return h("div", {}, [
    ...(question.panels || []).map((panel) => h("p", {}, [`${panel.label || `${panel.index}컷`}: ${panel.text || ""}`])),
    ...(question.connectors?.steps || []).map((step, index) => h("p", {}, [
      `접속 ${index + 1}: ${(step.options || []).map((option) => option.ja).filter(Boolean).join(" / ")}`,
    ])),
  ]);
}

function breakdownBlock(grade) {
  const version = grade.grade_version === 2 || grade.validity ? 2 : 1;
  const rows = breakdownRows(grade.breakdown, version);
  if (!rows.length) return null;
  return h("ul", { class: "skill-list" }, rows.map((row) => h("li", {}, [
    `${row.label} ${formatScore(row.value)}/${row.max}`,
  ])));
}

function keywordLine(label, list) {
  const items = Array.isArray(list) ? list : [];
  if (!items.length) return null;
  return h("p", {}, [`${label}: ${items.join(", ")}`]);
}

function transcriptNodes(text, findings) {
  if (!String(text || "").trim()) return [h("span", { class: "muted" }, ["받아쓴 문장이 없습니다."])];
  return transcriptPieces(text, findings).map((piece) => (
    piece.mark ? h("mark", {}, [piece.text]) : piece.text
  ));
}

function renderExamRadar(parts) {
  if (!parts.length) return null;
  const layout = radarLayout(parts);
  const legend = radarLegend(parts, (part) => {
    const meta = PART_META[part];
    return meta ? `Part ${part} ${meta.name}` : `Part ${part}`;
  });
  return h("figure", { class: "radar-wrap" }, [
    svg("svg", {
      viewBox: `0 0 ${layout.size} ${layout.size}`,
      role: "img",
      "aria-label": "파트별 연습 배점",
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
    ]),
    h("figcaption", { class: "radar-copy" }, [
      h("h3", {}, ["파트별 평균"]),
      h("ul", { class: "radar-legend" }, legend.map((item) =>
        h("li", {}, [h("span", {}, [item.name]), h("strong", {}, [item.valueLabel])]),
      )),
    ]),
  ]);
}

function modeLabel(mode, questions) {
  const blueprint = resolveBlueprint(questions, mode);
  const count = mode === "full"
    ? (questions || []).length
    : Object.values(blueprint).reduce((sum, value) => sum + (Number(value) || 0), 0);
  const seconds = examTimerSec(questions, blueprint);
  return `${EXAM_MODE_LABEL[mode]} · ${count}문항 · ${formatExamDuration(seconds)}`;
}

function modeChoice(mode, current, questions, actions) {
  const label = mode === "manual"
    ? `${EXAM_MODE_LABEL.manual} · 최대 ${MANUAL_CAP}문항`
    : modeLabel(mode, questions);
  return h("label", { class: "field" }, [
    h("input", {
      type: "radio",
      name: "exam-mode",
      value: mode,
      checked: current === mode,
      onchange: () => actions.onMode(mode),
    }),
    ` ${label}`,
  ]);
}

function manualPicker(questions, draft, actions) {
  const selected = draft.selected || new Set();
  const groups = questionsByPart(questions || []);
  return h("div", {}, [
    h("p", {}, [`고른 문항 ${selected.size}개. 한 번에 40문항까지.`]),
    draft.manualError ? h("p", { class: "alert", role: "alert" }, [draft.manualError]) : null,
    h("div", { class: "exam-pick" }, groups.map((group) => h("fieldset", {}, [
      h("legend", {}, [`Part ${group.part} ${group.name}`]),
      group.questions.map((question) => h("label", {}, [
        h("input", {
          type: "checkbox",
          checked: selected.has(question.id),
          onchange: (event) => actions.onToggle(question.id, event.target.checked),
        }),
        ` ${question.id}`,
      ])),
    ]))),
  ]);
}

function previewPaper(questions, state, draft) {
  const mode = draft.mode || "standard";
  if (mode === "manual") {
    const ordered = orderManual(questions, [...(draft.selected || [])]);
    return ordered.ok ? ordered : { items: [], byPart: [] };
  }
  const blueprint = resolveBlueprint(questions, mode);
  const level = draft.level || null;
  const exclude = mode === "full" ? [] : excludeFromState(state);
  return drawExam(questions, { blueprint, level, exclude, seed: 1 });
}

function partList(preview) {
  return [...new Set((preview.items || []).map((entry) => entry.part))];
}

function repeatWarning(state, mode) {
  if (mode !== "standard") return null;
  const exams = state?.exams ?? [];
  for (let i = exams.length - 1; i >= 0; i -= 1) {
    const exam = exams[i];
    if (!exam || (exam.status !== "completed" && exam.status !== "abandoned")) continue;
    if (exam.mode === "full") {
      return h("p", { class: "muted" }, ["지난 시험이 전 문항이라 같은 문항이 다시 나올 수 있습니다."]);
    }
    return null;
  }
  return null;
}

function micLine(draft) {
  if (draft.mic === "granted") return "마이크를 사용할 수 있습니다.";
  if (draft.mic === "denied") return "마이크가 차단되어 있습니다.";
  if (draft.mic === "unsupported") return "마이크를 열지 못했습니다.";
  return "마이크를 확인하고 있습니다.";
}

function clockCaption(phase, clock) {
  if (phase === "listening") return "질문을 읽는 중";
  if (phase === "preparing") return "준비";
  if (phase === "recording") return "답변";
  if (phase === "part-intro") return "파트 안내";
  return clock.caption || "";
}

export function formatExamWhen(ms) {
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return "";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${date.getFullYear()}.${month}.${day} ${hour}:${minute}`;
}
