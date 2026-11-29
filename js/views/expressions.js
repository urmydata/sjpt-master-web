/**
 * Expression screens: list, detail, drill, result, review.
 */

import { loadExpressions, EXPRESSION_FUNCTIONS, EXPRESSION_LEVELS, EXPRESSION_PARTS, functionLabel, partLabel } from "../expressions.js";
import { filterExpressions } from "../expressions-drill.js";
import { speakJapanese } from "../speech.js";
import { loadState, saveState } from "../store.js";
import { h } from "./dom.js";
import { loadQuestions } from "../content.js";

let expressionsPromise = null;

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
  const q = exprQuery(location.hash);
  const mode = q.mode || "shadow";
  const state = loadState();
  const session = state.expressions.session;
  const phase = session?.status === "running" ? "run" : "setup";
  const screen = h("section", { "data-screen": "expr-drill", "data-phase": phase, class: "expr-drill" }, [
    h("h2", {}, ["표현 드릴"]),
    h("p", { class: "muted" }, [`모드: ${mode}`]),
    h("div", { class: "expr-drill-setup" }, [
      h("p", {}, ["준비 후 시작 버튼을 누르세요."]),
      h("a", { class: "button", href: "#/expr", "data-expr-start": "1" }, [session?.status === "running" ? "이어하기" : "시작"]),
      session?.status === "running"
        ? h("button", { type: "button", class: "button secondary", "data-expr-abandon": "1" }, ["그만두기"])
        : null,
      h("p", { class: "muted" }, ["마이크 없이 키보드로 할 수 있습니다."]),
    ]),
    h("div", { class: "expr-drill-bar" }, [h("span", { "data-expr-clock": "1" }, ["—"]), h("button", { type: "button", class: "button secondary" }, ["건너뛰기"])]),
  ]);
  screen.querySelector("[data-expr-abandon]")?.addEventListener("click", () => {
    const next = loadState();
    if (next.expressions.session) {
      next.expressions.session.status = "abandoned";
      next.expressions.sessions = [...(next.expressions.sessions ?? []), next.expressions.session].slice(-20);
      next.expressions.session = null;
      saveState(next);
    }
    location.hash = "#/expr/result";
  });
  return screen;
}

async function renderExprResult() {
  const state = loadState();
  const last = [...(state.expressions.sessions ?? [])].at(-1);
  const screen = h("section", { "data-screen": "expr-result", class: "expr-result" }, []);
  if (!last) {
    screen.append(h("p", {}, ["끝난 드릴이 없습니다."]), h("a", { href: "#/expr" }, ["목록"]));
    return screen;
  }
  const pass = last.items?.filter((i) => i.result === "pass").length ?? 0;
  const total = last.items?.length ?? 0;
  screen.append(
    h("h2", {}, ["드릴 결과"]),
    h("p", {}, [`${pass}/${total} 통과`]),
    h("p", { class: "muted" }, ["표현 드릴은 시험 점수가 아닙니다."]),
    h("a", { href: "#/expr" }, ["목록으로"]),
  );
  return screen;
}

async function renderExprReview() {
  const [expressions, state] = await Promise.all([expressionsCatalog(), Promise.resolve(loadState())]);
  const now = Date.now();
  const boxes = [1, 2, 3, 4, 5].map((box) => {
    const count = expressions.filter((expr) => {
      const card = state.expressions.cards[expr.id] ?? { box: 1, due_at: 0 };
      return (card.box ?? 1) === box && (!card.due_at || card.due_at <= now);
    }).length;
    const labels = ["지금", "1일 뒤", "3일 뒤", "7일 뒤", "21일 뒤"];
    return h("p", {}, [`${box}상자 · ${labels[box - 1]}`, h("span", { class: "muted" }, [` · ${count}`])]);
  });
  return h("section", { "data-screen": "expr-review", class: "expr-review" }, [
    h("h2", {}, ["표현 복습함"]),
    ...boxes,
    h("a", { class: "button", href: drillHref({ mode: "koja", due: true }) }, ["오늘 복습"]),
    h("a", { href: "#/expr" }, ["목록"]),
  ]);
}