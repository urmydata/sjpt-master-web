/**
 * Exam paper drawing. Pure — no DOM or storage.
 * Draw counts live in EXAM_BLUEPRINTS. Seconds are each question's `timing`.
 * Part order follows PART_META. See docs/SEVEN_PART_PLAN.md and docs/CONTRACTS.md.
 */

import { PART_META } from "./content.js";

/** Official SJPT paper. Part 6 draws situation roleplays only. */
export const EXAM_BLUEPRINTS = {
  standard: { 1: 4, 2: 4, 3: 5, 4: 5, 5: 4, 6: 3, 7: 1 },
  smoke: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1 },
};

/** Official Part 1 order: name, residence, birthdate, hobby. */
export const OFFICIAL_PART1_IDS = ["Q1-01", "Q1-02", "Q1-21", "Q1-03"];

/** Standard part 6: three situation roleplays. Three-question drills stay practice-only. */
export const STANDARD_SUBTYPE_QUOTAS = {
  6: { "speech-act": 3 },
};

/** Standard part 6 mixes friend, clerk, and superior registers. */
export const STANDARD_REGISTER_QUOTAS = {
  6: { casual: 1, polite: 1, honorific: 1 },
};

export const MANUAL_CAP = 40;

const LEVELS = ["초급", "중급", "상급"];

const BORROW_ORDER = {
  초급: ["중급", "상급"],
  중급: ["상급", "초급"],
  상급: ["중급", "초급"],
};

/** @returns {number[]} */
export function partNumbersFromMeta() {
  return Object.keys(PART_META)
    .map((key) => Number(key))
    .filter((part) => Number.isFinite(part))
    .sort((a, b) => a - b);
}

/**
 * @param {Record<number, number>} blueprint
 * @returns {number[]}
 */
function blueprintPartOrder(blueprint) {
  const inBlueprint = new Set(
    Object.keys(blueprint || {})
      .map((key) => Number(key))
      .filter((part) => Number.isFinite(part)),
  );
  const ordered = partNumbersFromMeta().filter((part) => inBlueprint.has(part));
  for (const part of inBlueprint) {
    if (!ordered.includes(part)) ordered.push(part);
  }
  return ordered;
}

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
 * @param {Record<string, number> | null | undefined} blueprint
 */
export function isStandardBlueprint(blueprint) {
  const standard = EXAM_BLUEPRINTS.standard;
  const left = Object.keys(blueprint || {});
  const right = Object.keys(standard);
  if (left.length !== right.length) return false;
  return right.every((key) => Number(blueprint[key]) === Number(standard[key]));
}

/**
 * @param {Record<string, number> | null | undefined} blueprint
 */
export function isSmokeBlueprint(blueprint) {
  const smoke = EXAM_BLUEPRINTS.smoke;
  const left = Object.keys(blueprint || {});
  const right = Object.keys(smoke);
  if (left.length !== right.length) return false;
  return right.every((key) => Number(blueprint[key]) === Number(smoke[key]));
}

/**
 * Draw count map for a mode. `full` uses each part's bank size.
 * @param {object[]} questions
 * @param {string} mode
 */
export function resolveBlueprint(questions, mode) {
  if (mode === "full") {
    const counts = {};
    for (const question of questions || []) {
      const part = Number(question?.part);
      if (!Number.isFinite(part)) continue;
      counts[part] = (counts[part] || 0) + 1;
    }
    return counts;
  }
  if (mode === "smoke") return { ...EXAM_BLUEPRINTS.smoke };
  if (EXAM_BLUEPRINTS[mode]) return { ...EXAM_BLUEPRINTS[mode] };
  return { ...EXAM_BLUEPRINTS.standard };
}

/**
 * @param {object[]} questions
 * @param {object} options
 * @param {Record<number, number>} options.blueprint
 * @param {string | null} [options.level]
 * @param {Set<string> | string[]} [options.exclude]
 * @param {number} [options.seed]
 * @param {Record<number, Record<string, number>> | null} [options.subtypeQuotas]
 */
export function drawExam(questions, options) {
  const blueprint = options?.blueprint ?? EXAM_BLUEPRINTS.standard;
  const level = options?.level ?? null;
  const exclude = new Set(options?.exclude ?? []);
  const seed = Number(options?.seed) || 0;
  const officialPaper = options?.officialPaper === undefined
    ? (isStandardBlueprint(blueprint) || isSmokeBlueprint(blueprint))
    : Boolean(options.officialPaper);
  const quotas = options?.subtypeQuotas === undefined
    ? (isStandardBlueprint(blueprint) ? STANDARD_SUBTYPE_QUOTAS : null)
    : options.subtypeQuotas;
  const registerQuotas = options?.registerQuotas === undefined
    ? (isStandardBlueprint(blueprint) ? STANDARD_REGISTER_QUOTAS : null)
    : options.registerQuotas;

  const items = [];
  const byPart = [];
  const seen = new Set();

  for (const part of blueprintPartOrder(blueprint)) {
    const draw = Number(blueprint[part]) || 0;
    if (draw <= 0) continue;
    const pool = (questions || []).filter((question) => {
      if (Number(question.part) !== part) return false;
      if (officialPaper && question.practice_only && part !== 1) return false;
      return true;
    });
    const ranked = buildPartPool(pool, level);
    const partQuotas = quotas?.[part] ?? null;
    const partRegisters = registerQuotas?.[part] ?? null;
    let taken;
    if (officialPaper && part === 1) {
      taken = {
        picked: drawOfficialPart1(ranked, draw, seed, exclude, seen),
        subtypes: null,
      };
    } else if (partQuotas && partRegisters) {
      taken = drawByRegister(ranked, partRegisters, seed, part, exclude, seen);
    } else if (partQuotas) {
      taken = drawBySubtype(ranked, partQuotas, seed, part, exclude, seen);
    } else if (officialPaper && part === 2) {
      taken = {
        picked: drawMixedByCategory(ranked, draw, seed, part, exclude, seen),
        subtypes: null,
      };
    } else {
      taken = {
        picked: takeEntries(ranked, draw, seed, part, 0, exclude, seen),
        subtypes: null,
      };
    }
    const picked = taken.picked;
    const wanted = partQuotas
      ? Object.values(partQuotas).reduce((sum, count) => sum + (Number(count) || 0), 0)
      : draw;
    const shortfall = picked.length < wanted;
    byPart.push({
      part,
      draw: wanted,
      picked: picked.length,
      shortfall,
      subtypes: taken.subtypes,
      label: shortfall ? `${picked.length}/${wanted} 출제 (은행 부족)` : null,
    });
    for (const entry of picked) {
      items.push({ question: entry.question, borrowed: entry.borrowed, part });
    }
  }

  return { items, byPart, seed };
}

/**
 * Learner-picked ids, part order, then the order they were picked. Cap 40.
 * @param {object[]} questions
 * @param {string[]} ids
 */
export function orderManual(questions, ids) {
  const map = new Map((questions || []).map((question) => [question.id, question]));
  const unique = [];
  const seen = new Set();
  for (const id of ids || []) {
    if (seen.has(id)) continue;
    const question = map.get(id);
    if (!question) continue;
    seen.add(id);
    unique.push(question);
  }
  if (unique.length > MANUAL_CAP) {
    return { ok: false, reason: "한 번에 40문항까지", items: [], byPart: [] };
  }
  if (!unique.length) {
    return { ok: false, reason: "문항을 한 개 이상 고르세요.", items: [], byPart: [] };
  }
  const indexed = unique.map((question, index) => ({ question, index }));
  indexed.sort((a, b) => Number(a.question.part) - Number(b.question.part) || a.index - b.index);
  const items = indexed.map(({ question }) => ({
    question,
    borrowed: false,
    part: question.part,
  }));
  const byPart = [];
  for (const part of partNumbersFromMeta()) {
    const picked = items.filter((entry) => Number(entry.part) === part).length;
    if (!picked) continue;
    byPart.push({ part, draw: picked, picked, shortfall: false, subtypes: null, label: null });
  }
  return { ok: true, reason: "", items, byPart };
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
 * @param {object[]} pool
 * @param {string | null} level
 */
function buildPartPool(pool, level) {
  if (!level || !LEVELS.includes(level)) {
    return pool.map((question) => ({ question, borrowed: false, rank: 0 }));
  }
  const primary = pool.filter((question) => question.level === level);
  const used = new Set(primary.map((question) => question.id));
  const ranked = primary.map((question) => ({ question, borrowed: false, rank: 0 }));
  const borrowLevels = BORROW_ORDER[level] ?? [];
  borrowLevels.forEach((borrowLevel, index) => {
    for (const question of pool) {
      if (question.level !== borrowLevel || used.has(question.id)) continue;
      used.add(question.id);
      ranked.push({ question, borrowed: true, rank: index + 1 });
    }
  });
  return ranked;
}

function drawOfficialPart1(ranked, draw, seed, exclude, seen) {
  const byId = new Map(ranked.map((entry) => [entry.question.id, entry]));
  const ordered = OFFICIAL_PART1_IDS.map((id) => byId.get(id)).filter(Boolean);
  const blocked = exclude instanceof Set ? exclude : new Set(exclude || []);
  const freshOfficial = ordered.filter((entry) => !blocked.has(entry.question.id) && !seen.has(entry.question.id));
  if (draw >= ordered.length && freshOfficial.length >= ordered.length) {
    const picked = [];
    for (const entry of ordered) {
      if (picked.length >= draw) break;
      seen.add(entry.question.id);
      picked.push(entry);
    }
    return picked;
  }
  if (draw < ordered.length) {
    return takeEntries(ordered, draw, seed, 1, 0, exclude, seen);
  }
  // A repeat sitting may exclude the official four. Fill from the rest of Part 1
  // so the paper still has four fresh items when the bank allows it.
  const picked = takeEntries(freshOfficial, Math.min(draw, freshOfficial.length), seed, 1, 0, exclude, seen);
  if (picked.length < draw) {
    picked.push(...takeEntries(ranked, draw - picked.length, seed, 1, 1, exclude, seen));
  }
  return picked;
}

function drawMixedByCategory(ranked, draw, seed, part, exclude, seen) {
  const groups = new Map();
  for (const entry of ranked) {
    const key = String(entry.question.category || "기타");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  const keys = [...groups.keys()];
  const rng = mulberry32((seed + part * 997 + 41) >>> 0);
  const order = shuffle(keys, rng);
  const picked = [];
  let salt = 1;
  let guard = 0;
  while (picked.length < draw && guard < draw * Math.max(1, order.length) + 8) {
    guard += 1;
    let progressed = false;
    for (const key of order) {
      if (picked.length >= draw) break;
      const taken = takeEntries(groups.get(key) || [], 1, seed, part, salt, exclude, seen);
      salt += 1;
      if (taken.length) {
        picked.push(...taken);
        progressed = true;
      }
    }
    if (!progressed) break;
  }
  if (picked.length < draw) {
    picked.push(...takeEntries(ranked, draw - picked.length, seed, part, salt, exclude, seen));
  }
  const blocked = exclude instanceof Set ? exclude : new Set(exclude || []);
  const fresh = ranked.filter((entry) => !blocked.has(entry.question.id) && !picked.some((item) => item.question.id === entry.question.id));
  return picked.map((entry) => {
    if (!blocked.has(entry.question.id) || !fresh.length) return entry;
    const next = fresh.shift();
    seen.delete(entry.question.id);
    seen.add(next.question.id);
    return next;
  });
}

function drawByRegister(ranked, quotas, seed, part, exclude, seen) {
  const picked = [];
  const subtypes = [];
  let salt = 1;
  for (const register of Object.keys(quotas)) {
    const draw = Number(quotas[register]) || 0;
    const sub = ranked.filter((entry) => (entry.question.register || "polite") === register);
    const taken = takeEntries(sub, draw, seed, part, salt, exclude, seen);
    salt += 1;
    subtypes.push({
      subtype: register,
      draw,
      picked: taken.length,
      shortfall: taken.length < draw,
    });
    picked.push(...taken);
  }
  return { picked, subtypes };
}

function drawBySubtype(ranked, quotas, seed, part, exclude, seen) {
  const picked = [];
  const subtypes = [];
  let salt = 1;
  for (const subtype of Object.keys(quotas)) {
    const draw = Number(quotas[subtype]) || 0;
    const sub = ranked.filter((entry) => (entry.question.subtype || "") === subtype);
    const taken = takeEntries(sub, draw, seed, part, salt, exclude, seen);
    salt += 1;
    subtypes.push({
      subtype,
      draw,
      picked: taken.length,
      shortfall: taken.length < draw,
    });
    picked.push(...taken);
  }
  return { picked, subtypes };
}

function takeEntries(ranked, draw, seed, part, salt, exclude, seen) {
  const buckets = new Map();
  for (const entry of ranked) {
    if (seen.has(entry.question.id)) continue;
    const stale = exclude.has(entry.question.id) ? 1 : 0;
    const key = `${stale}:${entry.rank}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(entry);
  }
  const keys = [...buckets.keys()].sort((a, b) => {
    const [aStale, aRank] = a.split(":").map(Number);
    const [bStale, bRank] = b.split(":").map(Number);
    return aStale - bStale || aRank - bRank;
  });
  const ordered = [];
  keys.forEach((key, index) => {
    const rng = mulberry32((seed + part * 997 + salt * 131 + index * 17) >>> 0);
    ordered.push(...shuffle(buckets.get(key), rng));
  });
  const picked = [];
  for (const entry of ordered) {
    if (picked.length >= draw) break;
    if (seen.has(entry.question.id)) continue;
    seen.add(entry.question.id);
    picked.push(entry);
  }
  return picked;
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
 * @param {{ items: { question: object, borrowed: boolean }[] }} drawn
 */
export function borrowNotices(drawn) {
  const byPart = new Map();
  for (const entry of drawn?.items || []) {
    if (!entry.borrowed) continue;
    const part = entry.question.part;
    if (!byPart.has(part)) byPart.set(part, entry.question.level);
  }
  return [...byPart.entries()].map(([part, level]) => ({
    part,
    level,
    text: `파트 ${part}: ${level}으로 대체`,
  }));
}

/**
 * Prep + answer seconds, read from each question's timing.
 * @param {object[]} questions
 */
export function sumQuestionTiming(questions) {
  let total = 0;
  for (const question of questions || []) {
    const timing = question?.timing;
    if (!timing) continue;
    total += (Number(timing.prep_sec) || 0) + (Number(timing.answer_sec) || 0);
  }
  return total;
}

/**
 * @param {object[]} questions
 * @param {Record<number, number>} blueprint
 * @param {string[]} [questionIds]
 */
export function examTimerSec(questions, blueprint, questionIds) {
  if (questionIds?.length) {
    const map = new Map((questions || []).map((question) => [question.id, question]));
    return sumQuestionTiming(questionIds.map((id) => map.get(id)).filter(Boolean));
  }
  let total = 0;
  for (const part of blueprintPartOrder(blueprint || {})) {
    const count = Number(blueprint[part]) || 0;
    if (count <= 0) continue;
    const pool = (questions || []).filter((question) => Number(question.part) === part && question.timing);
    if (!pool.length) continue;
    const per = pool.map((question) => (
      (Number(question.timing.prep_sec) || 0) + (Number(question.timing.answer_sec) || 0)
    ));
    const uniform = per.every((value) => value === per[0]);
    if (uniform) {
      total += count * per[0];
    } else {
      const sorted = [...pool].sort((a, b) => String(a.id).localeCompare(String(b.id)));
      total += sumQuestionTiming(sorted.slice(0, count));
    }
  }
  return total;
}

/**
 * @param {number} seconds
 */
export function formatExamDuration(seconds) {
  const sec = Math.max(0, Math.round(Number(seconds) || 0));
  const minutes = Math.floor(sec / 60);
  const rest = sec % 60;
  return `${minutes}분 ${rest}초`;
}

/**
 * Parts whose bank items share one level.
 * @param {object[]} questions
 * @param {number[]} [parts]
 */
export function singleLevelNotes(questions, parts) {
  const wanted = parts?.length ? parts : partNumbersFromMeta();
  const notes = [];
  for (const part of wanted) {
    const rows = (questions || []).filter((question) => Number(question.part) === Number(part));
    const levels = [...new Set(rows.map((question) => question.level).filter(Boolean))];
    if (!rows.length || levels.length !== 1) continue;
    const particle = [2, 4, 5].includes(Number(part)) ? "는" : "은";
    notes.push(`파트 ${part}${particle} 현재 ${levels[0]} 문항만 있습니다.`);
  }
  return notes;
}
