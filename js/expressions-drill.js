/**
 * Expression drill queue and grading.
 */

import { compact, matchExpression } from "./expressions-match.js";
import { dueExpressions } from "./expressions-review.js";

export function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DRILL_PHASES = {
  shadow: { listen: 15000, prep: 0, answer: 8000 },
  cloze: { listen: 0, prep: 5000, answer: 12000 },
  koja: { listen: 0, prep: 5000, answer: 8000 },
};

/**
 * @param {object[]} expressions
 * @param {object} filter
 */
export function filterExpressions(expressions, filter = {}) {
  let list = [...expressions];
  if (filter.part != null && filter.part !== "" && filter.part !== "all") {
    const part = Number(filter.part);
    if (part === 0) list = list.filter((e) => e.part === 0);
    else list = list.filter((e) => e.part === part);
  }
  if (filter.function && filter.function !== "all") {
    list = list.filter((e) => e.function === filter.function);
  }
  if (filter.level && filter.level !== "all") {
    list = list.filter((e) => e.level === filter.level);
  }
  if (filter.wrongOnly) {
    list = list.filter((e) => filter.cards?.[e.id]?.last === "fail");
  }
  return list;
}

/**
 * @param {object[]} list
 * @param {() => number} rng
 */
function shuffle(list, rng) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * @param {object[]} expressions
 * @param {object} cards
 * @param {object} options
 */
export function pickDrill(expressions, cards, options = {}) {
  const {
    now = Date.now(),
    seed = now,
    limit = 10,
    filter = {},
    focusId = null,
    dueOnly = false,
  } = options;
  const rng = mulberry32(Number(seed) >>> 0);
  const pool = filterExpressions(expressions, { ...filter, cards });

  /** @type {object[]} */
  let queue = [];

  if (focusId) {
    const focus = pool.find((e) => e.id === focusId);
    if (focus) queue.push(focus);
    const sameFn = pool.filter((e) => e.id !== focusId && focus && e.function === focus.function);
    queue = queue.concat(shuffle(sameFn, rng)).slice(0, limit);
    return queue.map((expr, index) => ({ expr_id: expr.id, example_index: index % 2 }));
  }

  const due = dueExpressions({ cards }, pool, now);
  const dueIds = new Set(due.map((e) => e.id));

  if (dueOnly) {
    const sorted = [...due].sort((a, b) => {
      const ca = cards[a.id] ?? { box: 1, due_at: 0 };
      const cb = cards[b.id] ?? { box: 1, due_at: 0 };
      if (ca.box !== cb.box) return ca.box - cb.box;
      return (ca.due_at || 0) - (cb.due_at || 0);
    });
    queue = shuffle(sorted, rng).slice(0, limit);
    return queue.map((expr, index) => ({ expr_id: expr.id, example_index: index % 2 }));
  }

  const dueSorted = [...due].sort((a, b) => {
    const ca = cards[a.id] ?? { box: 1, due_at: 0 };
    const cb = cards[b.id] ?? { box: 1, due_at: 0 };
    if (ca.box !== cb.box) return ca.box - cb.box;
    return (ca.due_at || 0) - (cb.due_at || 0);
  });
  const rest = pool.filter((e) => !dueIds.has(e.id));
  queue = [...dueSorted, ...shuffle(rest, rng)].slice(0, limit);
  return queue.map((expr, index) => ({ expr_id: expr.id, example_index: index % 2 }));
}

/**
 * @param {string} transcript
 * @param {object} expression
 * @param {object} example
 * @param {string} mode
 */
export function gradeDrillItem(transcript, expression, example, mode) {
  const hit = matchExpression(transcript, expression);
  if (!hit.pass) {
    return { result: "fail", reason: hit.reason ?? "miss" };
  }
  if (mode === "koja") {
    return { result: "pass", reason: null };
  }
  const exCompact = compact(example.ja);
  const trCompact = compact(transcript);
  const exLen = [...exCompact].length;
  const trLen = [...trCompact].length;
  const ratio = mode === "cloze" ? 0.6 : 0.5;
  const minLen = Math.ceil(ratio * exLen);
  if (trLen < minLen) {
    return { result: "fail", reason: "short" };
  }
  return { result: "pass", reason: null };
}

/**
 * @param {string} mode
 * @param {object} settings
 */
export function phaseClocks(mode, settings = {}) {
  const base = DRILL_PHASES[mode] ?? DRILL_PHASES.shadow;
  if (mode !== "koja") return { ...base };
  const prep = [0, 3, 5, 10].includes(settings.koja_prep_sec) ? settings.koja_prep_sec : 5;
  const answer = [6, 8, 10, 15].includes(settings.koja_answer_sec) ? settings.koja_answer_sec : 8;
  return { listen: 0, prep: prep * 1000, answer: answer * 1000 };
}