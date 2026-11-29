/**
 * Learning history. Agent C owns this file.
 * Profile and history live in localStorage. Audio blobs later use IndexedDB
 * `sjpt-audio` (not implemented in M0). Backup is the JSON of this state.
 * See docs/CONTRACTS.md.
 */

export const STORAGE_KEY = "sjpt_user_data_v1";
export const AUDIO_DB_NAME = "sjpt-audio";
export const WEAK_SCORE_BELOW = 70;

export function defaultState() {
  return {
    profile: {
      selected_level: "중급",
      target_sjpt_level: 6,
      furigana_enabled: true,
      tts_rate: 1,
      streak_days: 0,
      last_study_date: null,
    },
    history: [],
  };
}

/**
 * @param {Storage} [storage]
 */
export function loadState(storage = defaultStorage()) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    return normalizeState(JSON.parse(raw));
  } catch {
    return defaultState();
  }
}

/**
 * @param {object} state
 * @param {Storage} [storage]
 */
export function saveState(state, storage = defaultStorage()) {
  const next = normalizeState(state);
  storage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

/**
 * @param {object} [state]
 * @returns {string}
 */
export function exportBackup(state = loadState()) {
  return JSON.stringify({ exported_at: new Date().toISOString(), ...normalizeState(state) }, null, 2);
}

/**
 * @param {string | object} json
 * @param {Storage} [storage]
 */
export function importBackup(json, storage = defaultStorage()) {
  const parsed = typeof json === "string" ? JSON.parse(json) : json;
  return saveState(parsed, storage);
}

/**
 * @param {object} item
 */
export function isWeakAttempt(item) {
  if (!item || typeof item !== "object") return false;
  if (item.is_weak) return true;
  return typeof item.score === "number" && item.score < WEAK_SCORE_BELOW;
}

/**
 * @param {object} state
 */
export function weakItems(state) {
  return (state?.history ?? []).filter((item) => isWeakAttempt(item));
}

/**
 * @param {object} state
 * @param {object} item
 * @param {Storage} [storage]
 */
export function appendHistory(state, item, storage = defaultStorage()) {
  const next = normalizeState(state);
  next.history = [...next.history, item];
  return saveState(next, storage);
}

function normalizeState(input) {
  const base = defaultState();
  const profile = input?.profile && typeof input.profile === "object" ? input.profile : {};
  const history = Array.isArray(input?.history) ? input.history.filter((item) => item && typeof item === "object") : [];
  return {
    profile: {
      selected_level: profile.selected_level || base.profile.selected_level,
      target_sjpt_level: clampLevel(profile.target_sjpt_level),
      furigana_enabled: profile.furigana_enabled !== false,
      tts_rate: clampRate(profile.tts_rate),
      streak_days: Number.isFinite(profile.streak_days) ? profile.streak_days : 0,
      last_study_date: profile.last_study_date ?? null,
    },
    history,
  };
}

function clampLevel(value) {
  const level = Number(value);
  if (!Number.isFinite(level)) return 6;
  return Math.min(10, Math.max(1, Math.round(level)));
}

function clampRate(value) {
  const rate = Number(value);
  if (rate === 0.75 || rate === 1.2) return rate;
  return 1;
}

function defaultStorage() {
  if (globalThis.localStorage) return localStorage;
  throw new Error("localStorage를 사용할 수 없습니다.");
}
