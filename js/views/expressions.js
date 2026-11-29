/**
 * Expression screens: list, detail, drill, result, review.
 */

import { loadExpressions, EXPRESSION_FUNCTIONS, EXPRESSION_LEVELS, EXPRESSION_PARTS, functionLabel, partLabel } from "../expressions.js";
import { filterExpressions, phaseClocks } from "../expressions-drill.js";
import { DRILL_REASON_KO, mountExprDrill } from "../expressions-session.js";
import { dueExpressions } from "../expressions-review.js";
import { speakJapanese } from "../speech.js";
import { loadState, saveState } from "../store.js";
import { h } from "./dom.js";
import { loadQuestions } from "../content.js";

let expressionsPromise = null;
/** @type {{ dispose?: () => void } | null} */
let liveDrill = null;

export function expressionsCatalog() {
  if (!expressionsPromise) expressionsPromise = loadExpressions();
  return expressionsPromise;
}

/**
 * @param {string} hash
 */
export function exprQuery(hash) {
  const q = hash.split("?")[1] || "";
  return Object.fromEntries(new URLSearchParams(q));
}

/**
 * @param {import('../route.js').matchRoute extends (...args: any) => infer R ? R : never} route
 */
export async function renderExpressionsScreen(route) {
  const name = route.name;
  if (name === "expr-list") return renderExprList();
  if (name === "expr-detail") return renderExprDetail(route.id);
  if (name === "expr-drill") return renderExprDrill(route);
  if (name === "expr-result") return renderExprResult();
  if (name === "expr-review") return renderExprReview();
  return h("p", {}, ["알 수 없는 표현 화면"]);
}

async function renderExprList() {
  const screen = h("section", { "data-screen": "expr-list", class: "expr-list" }, [
    h("h2", {}, ["표현"]),
    h("p", { class: "muted" }, ["표현 목록을 불러오는 중…"]),
  ]);
  try {
    const [expressions, state] = await Promise.all([expressionsCatalog(), Promise.resolve(loadState())]);
    const q = exprQuery(location.hash);
    const filter = {
      part: q.part ?? "all",
      function: q.fn ?? "all",
      level: q.level ?? "all",
      wrongOnly: q.wrong === "1",
      cards: state.expressions.cards,
    };
    const list = filterExpressions(expressions, filter);
    const chips = EXPRESSION_PARTS.map((part) =>
      h(
        "a",
        {
          class: `chip${String(filter.part) === String(part.key) ? " chip-on" : ""}`,
          href: exprHref({ part: part.key === "all" ? "" : part.key, fn: filter.function, level: filter.level, wrong: filter.wrongOnly }),
        },
        [part.label],
      ),
    );
    const rows = list.map((expr) => {
      const card = state.expressions.cards[expr.id];
      const chipsRow = [
        h("span", { class: "chip chip-muted" }, [partLabel(expr.part)]),
        h("span", { class: "chip chip-muted" }, [functionLabel(expr.function)]),
        h("span", { class: "chip chip-muted" }, [expr.level]),
      ];
      if (card?.last === "fail") chipsRow.push(h("span", { class: "chip chip-warn" }, ["다시"]));
      return h("a", { class: "expr-row", href: `#/expr/${expr.id}` }, [
        h("p", { class: "ja", lang: "ja" }, [expr.ja]),
        h("p", {}, [expr.ko]),
        h("div", { class: "chip-row" }, chipsRow),
      ]);
    });
    screen.replaceChildren(
      h("h2", {}, ["표현"]),
      h("div", { class: "expr-filters" }, [
        h("div", { class: "expr-part-chips" }, chips),
        h("label", {}, [
          "기능 ",
          h("select", { class: "expr-fn-select", "data-expr-fn": "1" }, [
            h("option", { value: "all", selected: filter.function === "all" }, ["전체"]),
            ...EXPRESSION_FUNCTIONS.map(([id, label]) =>
              h("option", { value: id, selected: filter.function === id }, [label]),
            ),
          ]),
        ]),
        ...EXPRESSION_LEVELS.map((lv) =>
          h(
            "a",
            { class: `chip${filter.level === lv ? " chip-on" : ""}`, href: exprHref({ part: filter.part, fn: filter.function, level: lv }) },
            [lv],
          ),
        ),
        h("label", { class: "expr-wrong" }, [
          h("input", { type: "checkbox", "data-expr-wrong": "1", checked: filter.wrongOnly ? true : null }),
          " 틀린 것만",
        ]),
      ]),
      h("p", { class: "muted" }, [`${expressions.length}개 중 ${list.length}개`]),
      list.length
        ? h("div", { class: "expr-rows" }, rows)
        : h("p", {}, ["조건에 맞는 표현이 없습니다."]),
      h("div", { class: "expr-actions" }, [
        h("a", { class: "button", href: drillHref({ mode: "shadow", ...filter }) }, ["섀도잉 시작"]),
        h("a", { class: "button secondary", href: drillHref({ mode: "cloze", ...filter }) }, ["빈칸"]),
        h("a", { class: "button secondary", href: drillHref({ mode: "koja", ...filter }) }, ["한→일"]),
        h("a", { class: "button secondary", href: "#/expr/review" }, ["복습함"]),
      ]),
    );
    wireExprListFilters(screen, filter);
  } catch {
    screen.replaceChildren(h("h2", {}, ["표현"]), h("p", { class: "alert" }, ["표현 목록을 읽지 못했습니다."]));
  }
  return screen;
}

function wireExprListFilters(root, filter) {
  root.querySelector("[data-expr-fn]")?.addEventListener("change", (event) => {
    const fn = event.target.value;
    location.hash = exprHref({ part: filter.part, fn, level: filter.level, wrong: filter.wrongOnly });
  });
  root.querySelector("[data-expr-wrong]")?.addEventListener("change", (event) => {
    location.hash = exprHref({
      part: filter.part,
      fn: filter.function,
      level: filter.level,
      wrong: event.target.checked,
    });
  });
}

/**
 * @param {object} filter
 */
function exprHref(filter) {
  const q = new URLSearchParams();
  if (filter.part && filter.part !== "all") q.set("part", filter.part);
  if (filter.fn && filter.fn !== "all") q.set("fn", filter.fn);
  if (filter.level && filter.level !== "all") q.set("level", filter.level);
  if (filter.wrong) q.set("wrong", "1");
  const qs = q.toString();
  return `#/expr${qs ? `?${qs}` : ""}`;
}

function drillHref({ mode, part, function: fn, level, wrong, focus, due }) {
  const q = new URLSearchParams();
  q.set("mode", mode || "shadow");
  if (part && part !== "all") q.set("part", part);
  if (fn && fn !== "all") q.set("fn", fn);
  if (level && level !== "all") q.set("level", level);
  if (wrong) q.set("wrong", "1");
  if (focus) q.set("focus", focus);
  if (due) q.set("due", "1");
  return `#/expr/drill?${q}`;
}

async function renderExprDetail(id) {
  const screen = h("section", { "data-screen": "expr-detail", class: "expr-detail" }, [h("p", { class: "muted" }, ["불러오는 중…"])]);
  const [expressions, bank, state] = await Promise.all([
    expressionsCatalog(),
    loadQuestions().catch(() => []),
    Promise.resolve(loadState()),
  ]);
  const expr = expressions.find((e) => e.id === id);
  if (!expr) {
    screen.replaceChildren(
      h("p", {}, ["없는 표현입니다."]),
      h("a", { href: "#/expr" }, ["목록"]),
    );
    return screen;
  }
  const furigana = state.profile.furigana_enabled;
  const examples = expr.examples.map((ex, index) =>
    h("article", { class: "expr-example" }, [
      h("p", { class: "ja", lang: "ja" }, [ex.ja]),
      h("button", { type: "button", class: "button secondary", "data-speak": String(index) }, ["듣기"]),
      h("p", {}, [ex.ko]),
    ]),
  );
  const questions =
    expr.questions?.length > 0
      ? expr.questions.map((qid) => {
          const q = bank.find((item) => item.id === qid);
          const label = q ? `${qid} · ${q.title ?? ""}` : qid;
          return h("a", { href: `#/q/${qid}` }, [label]);
        })
      : [h("p", { class: "muted" }, ["연결된 문항이 없습니다."])];

  const fluency =
    expr.fluency_penalty === true
      ? h("p", { class: "muted" }, ["본시험 답에서는 한 번이면 충분합니다. 유창성 점수는 두 번째부터 깎습니다."])
      : null;

  screen.replaceChildren(
    h("p", {}, [h("a", { href: "#/expr" }, ["목록"])]),
    h("p", { class: "ja expr-pattern", lang: "ja" }, [expr.ja]),
    furigana ? h("p", { class: "muted", lang: "ja" }, [expr.reading]) : null,
    h("p", {}, [expr.ko]),
    h("p", { class: "muted" }, [`${expr.level} · ${partLabel(expr.part)} · ${functionLabel(expr.function)}`]),
    h("span", { class: "chip chip-muted" }, [partLabel(expr.part)]),
    h("div", { class: "expr-examples" }, examples),
    fluency,
    h("section", {}, [h("h3", {}, ["관련 문항"]), ...questions]),
    h("a", { class: "button", href: drillHref({ focus: expr.id, mode: "koja" }) }, ["이 표현 연습"]),
  );

  screen.querySelectorAll("[data-speak]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const index = Number(btn.getAttribute("data-speak"));
      const ja = expr.examples[index]?.ja;
      if (!ja) return;
      speakJapanese(ja, state.profile.tts_rate).catch(() => {
        btn.insertAdjacentText("afterend", " 일본어 음성을 재생하지 못했습니다.");
      });
    });
  });
  return screen;
}

async function renderExprDrill(route) {
  liveDrill?.dispose?.();
  liveDrill = null;
  const q = exprQuery(location.hash);
  const mode = ["shadow", "cloze", "koja"].includes(q.mode) ? q.mode : "shadow";
  const state = loadState();
  const session = state.expressions.session;
  const clocks = phaseClocks(mode, state.expressions.settings);
  const screen = h("section", { "data-screen": "expr-drill", "data-phase": "setup", class: "expr-drill" }, [
    h("p", { class: "back" }, [h("a", { href: "#/expr" }, ["목록"])]),
    h("h2", {}, ["표현 드릴"]),
    h("div", { "data-expr-setup": "1", class: "expr-drill-setup" }, [
      h("fieldset", { class: "expr-modes" }, [
        h("legend", {}, ["모드"]),
        modeChoice("shadow", "섀도잉", mode),
        modeChoice("cloze", "빈칸 말하기", mode),
        modeChoice("koja", "한국어를 보고 말하기", mode),
      ]),
      h("p", { "data-expr-count": "1", class: "muted" }, ["문항 수를 계산하는 중…"]),
      h("p", { class: "muted" }, [
        mode === "koja"
          ? `준비 ${clocks.prep / 1000}초 · 답변 ${clocks.answer / 1000}초`
          : mode === "cloze"
            ? `준비 ${clocks.prep / 1000}초 · 답변 ${clocks.answer / 1000}초`
            : `듣기 ${clocks.listen / 1000}초 이하 · 답변 ${clocks.answer / 1000}초`,
      ]),
      mode === "koja"
        ? h("div", { class: "expr-koja-settings" }, [
            h("label", {}, [
              "준비 ",
              h(
                "select",
                { "data-expr-prep-step": "1" },
                [0, 3, 5, 10].map((sec) =>
                  h("option", { value: String(sec), selected: state.expressions.settings.koja_prep_sec === sec ? true : null }, [`${sec}초`]),
                ),
              ),
            ]),
            h("label", {}, [
              "답변 ",
              h(
                "select",
                { "data-expr-ans-step": "1" },
                [6, 8, 10, 15].map((sec) =>
                  h("option", { value: String(sec), selected: state.expressions.settings.koja_answer_sec === sec ? true : null }, [`${sec}초`]),
                ),
              ),
            ]),
          ])
        : null,
      h("p", { "data-expr-mic": "1", class: "muted" }, ["마이크 상태를 확인하는 중…"]),
      h("button", { type: "button", class: "button", "data-expr-start": "1" }, [
        session?.status === "running" ? "이어하기" : "시작",
      ]),
      session?.status === "running"
        ? h("button", { type: "button", class: "button secondary", "data-expr-abandon": "1" }, ["그만두기"])
        : null,
    ]),
    h("div", { "data-expr-run": "1", class: "expr-drill-run", hidden: true }, [
      h("div", { "data-expr-prompt": "1", class: "expr-drill-prompt" }),
      h("div", { "data-expr-listen-actions": "1", class: "row", hidden: true }, [
        h("button", { type: "button", class: "button secondary", "data-expr-relisten": "1" }, ["다시 듣기"]),
        h("button", { type: "button", class: "button", "data-expr-speak": "1" }, ["말하기"]),
      ]),
      h("p", { class: "muted", "data-expr-transcript": "1" }),
      h("div", { "data-expr-text": "1", hidden: true }, [
        h("textarea", { lang: "ja", "data-expr-textarea": "1", rows: "3" }),
        h("button", { type: "button", class: "button", "data-expr-confirm": "1" }, ["확인"]),
      ]),
      h("div", { "data-expr-feedback": "1", class: "expr-drill-feedback", hidden: true }),
      h("div", { class: "expr-paused", "data-phase-pause": "1", hidden: true }, [
        h("p", {}, ["일시정지"]),
        h("button", { type: "button", class: "button", "data-expr-resume": "1" }, ["계속"]),
      ]),
    ]),
    h("div", { class: "expr-drill-bar" }, [
      h("span", { "data-expr-clock": "1", class: "expr-clock" }, ["—"]),
      h("button", { type: "button", class: "button secondary", "data-expr-skip": "1" }, ["건너뛰기"]),
    ]),
  ]);

  const expressions = await expressionsCatalog();
  liveDrill = mountExprDrill({ root: screen, expressions, query: q });

  screen.querySelectorAll("[data-expr-mode]").forEach((input) => {
    input.addEventListener("change", () => {
      if (!input.checked) return;
      location.hash = drillHref({ mode: input.value, part: q.part, function: q.fn, level: q.level, wrong: q.wrong === "1", focus: q.focus, due: q.due === "1" });
    });
  });

  const runPanel = screen.querySelector("[data-expr-run]");
  const syncPhaseUi = () => {
    const phase = screen.dataset.phase;
    const feedback = screen.querySelector("[data-expr-feedback]");
    const pause = screen.querySelector("[data-phase-pause]");
    if (runPanel) runPanel.hidden = phase === "setup";
    if (feedback) feedback.hidden = phase !== "feedback";
    if (pause) pause.hidden = phase !== "paused";
  };
  const observer = new MutationObserver(syncPhaseUi);
  syncPhaseUi();
  observer.observe(screen, { attributes: true, attributeFilter: ["data-phase"] });

  return screen;
}

function modeChoice(value, label, current) {
  return h("label", { class: "chip" }, [
    h("input", { type: "radio", name: "expr-mode", value, checked: current === value ? true : null, "data-expr-mode": "1" }),
    label,
  ]);
}

async function renderExprResult() {
  const state = loadState();
  const last = [...(state.expressions.sessions ?? [])].at(-1);
  const screen = h("section", { "data-screen": "expr-result", class: "expr-result" }, []);
  if (!last) {
    screen.append(h("p", {}, ["끝난 드릴이 없습니다."]), h("a", { href: "#/expr" }, ["목록"]));
    return screen;
  }
  const expressions = await expressionsCatalog();
  const byId = Object.fromEntries(expressions.map((e) => [e.id, e]));
  const pass = last.items?.filter((i) => i.result === "pass").length ?? 0;
  const total = last.items?.length ?? 0;
  const failed = (last.items ?? []).filter((i) => i.result === "fail");
  const rows = (last.items ?? []).map((item) => {
    const expr = byId[item.expr_id];
    const pattern = expr?.ja ?? item.expr_id;
    const ok = item.result === "pass";
    return h("article", { class: "expr-result-row" }, [
      h("p", { class: "ja", lang: "ja" }, [pattern]),
      h("p", {}, [ok ? "통과" : "실패"]),
      ok ? null : h("p", { class: "muted" }, [DRILL_REASON_KO[item.reason ?? "miss"] ?? item.reason]),
      h("p", { class: "muted" }, [item.transcript || "—"]),
      expr ? h("a", { href: `#/expr/${expr.id}` }, ["자세히"]) : null,
    ]);
  });
  screen.append(
    h("h2", {}, ["드릴 결과"]),
    h("p", {}, [`${pass}/${total} 통과`]),
    h("p", { class: "muted" }, ["표현 드릴은 시험 점수가 아닙니다."]),
    h("div", { class: "expr-result-rows" }, rows),
    failed.length
      ? h("a", {
          class: "button secondary",
          href: drillRetryHref(last, failed),
        }, ["틀린 것만 다시"])
      : null,
    h("a", { href: "#/expr" }, ["목록으로"]),
  );
  return screen;
}

function drillRetryHref(session, failed) {
  const ids = failed.map((item) => item.expr_id).join(",");
  const q = new URLSearchParams();
  q.set("mode", session.mode || "shadow");
  q.set("retry", ids);
  return `#/expr/drill?${q}`;
}

async function renderExprReview() {
  const [expressions, state] = await Promise.all([expressionsCatalog(), Promise.resolve(loadState())]);
  const now = Date.now();
  const cards = state.expressions.cards;
  const labels = ["지금", "1일 뒤", "3일 뒤", "7일 뒤", "21일 뒤"];
  const boxes = [1, 2, 3, 4, 5].map((box) => {
    const count = expressions.filter((expr) => {
      const card = cards[expr.id] ?? { box: 1, due_at: 0 };
      const effective = card.box ?? 1;
      const due = !card.due_at || card.due_at <= now;
      return effective === box && due;
    }).length;
    return h("p", {}, [`${box}상자 · ${labels[box - 1]}`, h("span", { class: "muted" }, [` · ${count}`])]);
  });
  const dueSorted = dueExpressions(state.expressions, expressions, now).sort((a, b) => {
    const ca = cards[a.id] ?? { box: 1, due_at: 0 };
    const cb = cards[b.id] ?? { box: 1, due_at: 0 };
    if (ca.box !== cb.box) return ca.box - cb.box;
    return (ca.due_at || 0) - (cb.due_at || 0);
  });
  const dueRows = dueSorted.map((expr) => {
    const card = cards[expr.id] ?? { box: 1 };
    return h("article", { class: "expr-review-due" }, [
      h("p", { class: "ja", lang: "ja" }, [expr.ja]),
      h("p", {}, [expr.ko]),
      h("span", { class: "chip chip-muted" }, [`${card.box ?? 1}상자`]),
    ]);
  });
  const emptyDue = dueSorted.length === 0;
  return h("section", { "data-screen": "expr-review", class: "expr-review" }, [
    h("p", { class: "back" }, [h("a", { href: "#/expr" }, ["목록"])]),
    h("h2", {}, ["표현 복습함"]),
    ...boxes,
    h("h3", {}, ["오늘 복습"]),
    emptyDue ? h("p", { class: "muted" }, ["오늘 복습할 표현이 없습니다."]) : h("div", { class: "expr-review-list" }, dueRows),
    emptyDue
      ? h("button", { type: "button", class: "button", disabled: true }, ["오늘 복습"])
      : h("a", { class: "button", href: drillHref({ mode: "koja", due: true }) }, ["오늘 복습"]),
  ]);
}

export function disposeExprDrill() {
  liveDrill?.dispose?.();
  liveDrill = null;
}