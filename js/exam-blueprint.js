/**
 * Exam paper drawing. Pure — no DOM or storage.
 * Draw counts live in EXAM_BLUEPRINTS; bank size is read from questions at draw time.
 * See docs/MOCK_EXAM_PLAN.md and docs/CONTRACTS.md.
 */

export const EXAM_BLUEPRINTS = {
  standard: { 1: 4, 2: 4, 3: 5, 4: 3, 5: 1, 6: 4 },
  smoke: { 1: 1, 2: 0, 3: 0, 4: 1, 5: 1, 6: 0 },
};

const PARTS = [1, 2, 3, 4, 5, 6];
const LEVELS = ["초급", "중급", "상급"];

const BORROW_ORDER = {
  초급: ["중급", "상급"],
  중급: ["상급", "초급"],
  상급: ["중급", "초급"],
};

/**
 * @param {number} seed
 */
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

/**
 * Draw count map for a mode. `full` uses each part's bank size; unknown modes fall back to standard.
 * @param {object[]} questions
 * @param {string} mode
 */
export function resolveBlueprint(questions, mode) {
  if (mode === "full") {
    const counts = Object.fromEntries(PARTS.map((part) => [part, 0]));
    for (const question of questions || []) {
      const part = Number(question?.part);
      if (counts[part] !== undefined) counts[part] += 1;
    }
    return counts;
  }
  if (mode === "manual" || mode === "smoke") {
    return { ...(EXAM_BLUEPRINTS[mode] ?? EXAM_BLUEPRINTS.standard) };
  }
  return { ...EXAM_BLUEPRINTS.standard, ...(EXAM_BLUEPRINTS[mode] ?? {}) };
}

/**
 * @param {object[]} questions
 * @param {object} options
 * @param {Record<number, number>} options.blueprint part → draw count
 * @param {string | null} [options.level]
 * @param {Set<string> | string[]} [options.exclude]
 * @param {number} [options.seed]
 */
export function drawExam(questions, options) {
  const blueprint = options?.blueprint ?? EXAM_BLUEPRINTS.standard;
  const level = options?.level ?? null;
  const exclude = new Set(options?.exclude ?? []);
  const seed = Number(options?.seed) || 0;
  const rng = mulberry32(seed);

  const byPart = [];
  const items = [];

  for (const part of PARTS) {
    const draw = Number(blueprint[part]) || 0;
    if (draw <= 0) continue;

    const pool = (questions || []).filter((q) => Number(q.part) === part);
    if (!pool.length) {
      byPart.push({ part, draw, picked: 0, shortfall: draw > 0 });
      continue;
    }

    const ranked = buildPartPool(pool, level);
    const fresh = ranked.filter((entry) => !exclude.has(entry.question.id));
    const stale = ranked.filter((entry) => exclude.has(entry.question.id));

    const shuffledFresh = shuffle(fresh, mulberry32((seed + part * 997) >>> 0));
    const shuffledStale = shuffle(stale, mulberry32((seed + part * 1999) >>> 0));
    const ordered = [...shuffledFresh, ...shuffledStale];

    const picked = [];
    const seen = new Set();
    for (const entry of ordered) {
      if (picked.length >= draw) break;
      if (seen.has(entry.question.id)) continue;
      seen.add(entry.question.id);
      picked.push(entry);
    }

    const shortfall = picked.length < draw;
    byPart.push({ part, draw, picked: picked.length, shortfall });

    for (const entry of picked) {
      items.push({ question: entry.question, borrowed: entry.borrowed, part });
    }
  }

  return { items, byPart, seed };
}

/**
 * @param {object} state
 * @returns {Set<string>}
 */
export function excludeFromState(state) {
  const exams = Array.isArray(state?.exams) ? state.exams : [];
  for (let i = exams.length - 1; i >= 0; i -= 1) {
    const exam = exams[i];
    if (!exam || (exam.status !== "completed" && exam.status !== "abandoned")) continue;
    const ids = exam.question_ids;
    if (!Array.isArray(ids) || !ids.length) continue;
    return new Set(ids);
  }
  return new Set();
}

/**
 * @param {object[]} pool all questions in one part
 * @param {string | null} level
 */
function buildPartPool(pool, level) {
  if (!level) {
    return pool.map((question) => ({ question, borrowed: false }));
  }
  const primary = pool.filter((q) => q.level === level);
  const primaryIds = new Set(primary.map((q) => q.id));
  const borrowedLevels = BORROW_ORDER[level] ?? [];
  const borrowed = [];
  for (const borrowLevel of borrowedLevels) {
    for (const question of pool) {
      if (question.level === borrowLevel && !primaryIds.has(question.id)) {
        borrowed.push({ question, borrowed: true });
        primaryIds.add(question.id);
      }
    }
  }
  return [...primary.map((question) => ({ question, borrowed: false })), ...borrowed];
}

/**
 * @param {object[]} list
 * @param {() => number} rng
 */
function shuffle(list, rng) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Borrow warnings for the setup screen.
 * @param {{ items: { question: object, borrowed: boolean }[] }} drawn
 */
export function borrowNotices(drawn) {
  const byPart = new Map();
  for (const entry of drawn.items || []) {
    if (!entry.borrowed) continue;
    const part = entry.question.part;
    if (!byPart.has(part)) byPart.set(part, entry.question.level);
  }
  return [...byPart.entries()].map(([part, level]) => ({ part, level }));
}

/**
 * Timer total in seconds for a blueprint and question list (prep + answer only).
 * @param {object[]} questions full bank
 * @param {Record<number, number>} blueprint
 * @param {string[]} [questionIds] manual mode ids in order
 */
export function examTimerSec(questions, blueprint, questionIds) {
  if (questionIds?.length) {
    const map = new Map((questions || []).map((q) => [q.id, q]));
    let total = 0;
    for (const id of questionIds) {
      const q = map.get(id);
      if (!q?.timing) continue;
      total += (Number(q.timing.prep_sec) || 0) + (Number(q.timing.answer_sec) || 0);
    }
    return total;
  }
  let total = 0;
  for (const part of PARTS) {
    const count = Number(blueprint[part]) || 0;
    if (count <= 0) continue;
    const sample = (questions || []).find((q) => Number(q.part) === part);
    if (!sample?.timing) continue;
    const per =
      (Number(sample.timing.prep_sec) || 0) + (Number(sample.timing.answer_sec) || 0);
    total += count * per;
  }
  return total;
}