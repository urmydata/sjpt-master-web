/**
 * Leitner box for expressions.
 */

const BOX_DAYS = { 2: 1, 3: 3, 4: 7, 5: 21 };

const DAY_MS = 86400000;

/**
 * @param {object} state
 * @returns {object}
 */
export function normalizeExpressions(state) {
  const base = defaultExpressionsState();
  const raw = state?.expressions;
  if (!raw || typeof raw !== "object") return base;

  const prep = [0, 3, 5, 10].includes(Number(raw.settings?.koja_prep_sec))
    ? Number(raw.settings.koja_prep_sec)
    : 5;
  const ans = [6, 8, 10, 15].includes(Number(raw.settings?.koja_answer_sec))
    ? Number(raw.settings.koja_answer_sec)
    : 8;

  const cards = { ...base.cards };
  if (raw.cards && typeof raw.cards === "object") {
    for (const [id, card] of Object.entries(raw.cards)) {
      if (!card || typeof card !== "object") continue;
      cards[id] = {
        box: clampBox(card.box),
        due_at: Number.isFinite(card.due_at) ? card.due_at : 0,
        seen: Number(card.seen) || 0,
        pass: Number(card.pass) || 0,
        fail: Number(card.fail) || 0,
        last: card.last === "pass" || card.last === "fail" ? card.last : null,
        last_at: Number.isFinite(card.last_at) ? card.last_at : null,
      };
    }
  }

  let sessions = Array.isArray(raw.sessions) ? raw.sessions.filter(Boolean).slice(-20) : [];
  const session = raw.session && typeof raw.session === "object" ? raw.session : null;

  return {
    settings: { koja_prep_sec: prep, koja_answer_sec: ans },
    cards,
    session,
    sessions,
  };
}

export function defaultExpressionsState() {
  return {
    settings: { koja_prep_sec: 5, koja_answer_sec: 8 },
    cards: {},
    session: null,
    sessions: [],
  };
}

function clampBox(box) {
  const n = Number(box);
  if (!Number.isFinite(n)) return 1;
  return Math.min(5, Math.max(1, Math.round(n)));
}

/**
 * @param {object} card
 * @param {boolean} pass
 * @param {number} now
 */
export function gradeExpressionCard(card, pass, now = Date.now()) {
  const base = {
    box: 1,
    due_at: 0,
    seen: 0,
    pass: 0,
    fail: 0,
    last: null,
    last_at: null,
    ...(card ?? {}),
  };
  const next = { ...base, seen: base.seen + 1, last_at: now };
  if (pass) {
    const box = Math.min(5, clampBox(base.box) + 1);
    const days = BOX_DAYS[box] ?? 0;
    next.box = box;
    next.due_at = days ? now + days * DAY_MS : 0;
    next.pass = base.pass + 1;
    next.last = "pass";
  } else {
    next.box = 1;
    next.due_at = now;
    next.fail = base.fail + 1;
    next.last = "fail";
  }
  return next;
}

/**
 * @param {object} expressionsState
 * @param {object[]} expressions
 * @param {number} [now]
 */
export function dueExpressions(expressionsState, expressions, now = Date.now()) {
  const cards = expressionsState?.cards ?? {};
  return (expressions ?? []).filter((expr) => {
    const card = cards[expr.id];
    if (!card) return true;
    return !card.due_at || card.due_at <= now;
  });
}