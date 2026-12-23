/**
 * Leitner box and persisted vocabulary study state.
 */

const BOX_DAYS = { 2: 1, 3: 3, 4: 7, 5: 21 };
const DAY_MS = 86400000;
const DAILY_NEW = new Set([5, 10, 20]);

export function defaultVocabularyState() {
  return {
    settings: { daily_new: 10, answer_sec: 5, last_segment: "expr" },
    cards: {},
    starred: [],
    sessions: [],
  };
}

/**
 * @param {object} [state]
 * @param {Set<string> | string[]} [knownIds]
 */
export function normalizeVocabulary(state, knownIds) {
  const base = defaultVocabularyState();
  const raw = state?.vocabulary;
  if (!raw || typeof raw !== "object") return base;

  const daily = DAILY_NEW.has(Number(raw.settings?.daily_new)) ? Number(raw.settings.daily_new) : 10;
  const answer = Number(raw.settings?.answer_sec) === 5 ? 5 : 5;
  const last = raw.settings?.last_segment === "vocab" ? "vocab" : "expr";

  const allow = knownIds
    ? new Set(knownIds instanceof Set ? [...knownIds] : knownIds)
    : null;

  const cards = {};
  if (raw.cards && typeof raw.cards === "object") {
    for (const [id, card] of Object.entries(raw.cards)) {
      if (!card || typeof card !== "object") continue;
      if (allow && !allow.has(id)) continue;
      cards[id] = {
        box: clampBox(card.box),
        due_at: Number.isFinite(card.due_at) ? card.due_at : 0,
        seen: Number(card.seen) || 0,
        pass: Number(card.pass) || 0,
        fail: Number(card.fail) || 0,
        last: card.last === "pass" || card.last === "fail" || card.last === "unsure" ? card.last : null,
        last_at: Number.isFinite(card.last_at) ? card.last_at : null,
      };
    }
  }

  const starred = Array.isArray(raw.starred)
    ? [...new Set(raw.starred.filter((id) => typeof id === "string" && (!allow || allow.has(id))))]
    : [];
  const sessions = Array.isArray(raw.sessions) ? raw.sessions.filter(Boolean).slice(-20) : [];

  return {
    settings: { daily_new: daily, answer_sec: answer, last_segment: last },
    cards,
    starred,
    sessions,
  };
}

function clampBox(box) {
  const n = Number(box);
  if (!Number.isFinite(n)) return 1;
  return Math.min(5, Math.max(1, Math.round(n)));
}

function startOfTomorrow(now) {
  const date = new Date(now);
  date.setHours(24, 0, 0, 0);
  return date.getTime();
}

/**
 * @param {object} card
 * @param {"pass" | "unsure" | "fail"} grade
 * @param {number} [now]
 */
export function gradeVocabularyCard(card, grade, now = Date.now()) {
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
  if (grade === "pass") {
    const box = Math.min(5, clampBox(base.box) + 1);
    const days = BOX_DAYS[box] ?? 0;
    next.box = box;
    next.due_at = days ? now + days * DAY_MS : 0;
    next.pass = base.pass + 1;
    next.last = "pass";
  } else if (grade === "unsure") {
    next.box = clampBox(base.box);
    next.due_at = startOfTomorrow(now);
    next.last = "unsure";
  } else {
    next.box = 1;
    next.due_at = now;
    next.fail = base.fail + 1;
    next.last = "fail";
  }
  return next;
}

/**
 * @param {object} vocabularyState
 * @param {object[]} words
 * @param {number} [now]
 */
export function dueVocabulary(vocabularyState, words, now = Date.now()) {
  const cards = vocabularyState?.cards ?? {};
  return (words ?? []).filter((word) => {
    const card = cards[word.id];
    if (!card) return false;
    return Boolean(card.due_at) && card.due_at <= now;
  });
}

/**
 * @param {object} vocabularyState
 * @param {object[]} words
 */
export function newVocabulary(vocabularyState, words) {
  const cards = vocabularyState?.cards ?? {};
  return (words ?? []).filter((word) => !cards[word.id]);
}

/**
 * Today's mix: due reviews first, then new cards up to daily_new.
 * @param {object} vocabularyState
 * @param {object[]} words
 * @param {number} [now]
 */
export function todayVocabulary(vocabularyState, words, now = Date.now()) {
  const daily = vocabularyState?.settings?.daily_new ?? 10;
  const due = dueVocabulary(vocabularyState, words, now);
  const fresh = newVocabulary(vocabularyState, words).slice(0, daily);
  return [...due, ...fresh];
}

/**
 * @param {object} vocabularyState
 * @param {object[]} words
 */
export function weakVocabulary(vocabularyState, words) {
  const cards = vocabularyState?.cards ?? {};
  return (words ?? [])
    .filter((word) => {
      const card = cards[word.id];
      return card && (card.fail > 0 || card.last === "fail" || card.last === "unsure");
    })
    .sort((a, b) => (cards[b.id]?.fail || 0) - (cards[a.id]?.fail || 0));
}

/**
 * @param {object} state
 * @param {object[]} [bank]
 */
export function vocabRecommendations(state, bank = []) {
  const recs = [];
  const history = state?.history ?? [];
  const byPart = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
  for (const item of history) {
    const part = Number(item?.part);
    if (!byPart[part] || typeof item.score !== "number") continue;
    byPart[part].push(item.score);
  }
  const avg = (part) => {
    const scores = byPart[part];
    if (!scores.length) return null;
    return scores.reduce((sum, score) => sum + score, 0) / scores.length;
  };
  if (avg(2) != null && avg(2) < 70) {
    recs.push({ deck: "A", reason: "2부 점수가 낮아 숫자·가격 단어를 권합니다." });
  }
  const part6 = history.filter((item) => Number(item?.part) === 6);
  const registerMiss = part6.some((item) => {
    const missed = item?.elements?.missed || item?.keywords?.missed || [];
    return (item.score < 70) || missed.some((row) => /말투|경어|반말|です/.test(String(row?.label || row || "")));
  });
  if (registerMiss) {
    recs.push({ deck: "H", reason: "6부 말투 감점이 있어 말투 짝 표현을 권합니다." });
  }
  const partDeck = { 1: "D", 2: "A", 3: "I", 4: "D", 5: "E", 6: "G", 7: "F" };
  for (const part of [1, 2, 3, 4, 5, 6, 7]) {
    const value = avg(part);
    if (value != null && value < 70) {
      recs.push({ deck: partDeck[part], reason: `${part}부 점수가 낮아 관련 단어 묶음을 권합니다.` });
    }
  }
  const seen = new Set();
  return recs.filter((row) => {
    if (seen.has(row.deck)) return false;
    seen.add(row.deck);
    return true;
  });
}
