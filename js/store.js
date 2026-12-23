/**
 * Learning history. Agent C owns this file.
 * Profile and history live in localStorage. Audio blobs live in IndexedDB
 * `sjpt-audio` and stay out of the JSON backup. See docs/CONTRACTS.md.
 */

import { legacyPartFromId, migrateStoredPart, partForLegacyId } from "./bank-map.js";
import { defaultExpressionsState, normalizeExpressions } from "./expressions-review.js";
import { defaultVocabularyState, normalizeVocabulary } from "./vocabulary-review.js";

export const STORAGE_KEY = "sjpt_user_data_v1";
export const STATE_SCHEMA = 2;
export const AUDIO_DB_NAME = "sjpt-audio";
export const AUDIO_STORE = "recordings";
export const WEAK_SCORE_BELOW = 70;
export const EXAM_CAP = 20;

export function defaultState() {
  return {
    schema: STATE_SCHEMA,
    profile: {
      selected_level: "중급",
      target_sjpt_level: 6,
      furigana_enabled: true,
      tts_rate: 1,
      text_input_mode: false,
      practice_skip_prep: false,
      android_record_with_speech: false,
      practice_bt_earbuds: false,
      ai_enabled: false,
      streak_days: 0,
      last_study_date: null,
    },
    history: [],
    exams: [],
    expressions: defaultExpressionsState(),
    vocabulary: defaultVocabularyState(),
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
 * Clears the JSON state. Recordings stay in IndexedDB until deleteAllRecordings.
 * @param {Storage} [storage]
 */
export function resetState(storage = defaultStorage()) {
  storage.removeItem(STORAGE_KEY);
  return defaultState();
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

/**
 * @param {object} state
 * @param {(item: object) => boolean} predicate
 * @param {object} patch
 * @param {Storage} [storage]
 */
export function patchHistory(state, predicate, patch, storage = defaultStorage()) {
  const next = normalizeState(state);
  next.history = next.history.map((item) => (predicate(item) ? { ...item, ...patch } : item));
  return saveState(next, storage);
}

/**
 * History row for one graded attempt. Extra fields (keywords, elements, ai,
 * audio_id) are JSON-safe. The blob itself is not stored here.
 * @param {object} input
 */
export function historyRecord({
  question,
  grade,
  transcript,
  timestamp = Date.now(),
  ai = null,
  audioId = null,
  recognitionDiagnostics = null,
}) {
  const text = String(transcript ?? "");
  const score = Number(grade?.total);
  const record = {
    question_id: question.id,
    part: question.part,
    level: question.level,
    timestamp,
    score,
    expected_level: grade?.expected_level ?? null,
    breakdown: grade?.breakdown ?? null,
    transcript: text,
    is_weak: score < WEAK_SCORE_BELOW || !text.trim(),
    keywords: grade?.keywords ?? { matched: [], missed: [] },
    elements: grade?.elements ?? { covered: [], missed: [] },
    source: grade?.source ?? "rules",
    audio_id: audioId,
  };
  if (grade?.grade_version === 2) {
    record.grade_version = 2;
    record.validity = grade.validity ?? null;
    record.validity_label = grade.validity_label ?? null;
    record.skills = grade.skills ?? null;
    record.grammar_source = grade.grammar_source ?? null;
    record.vocab_source = grade.vocab_source ?? null;
    record.grammar_warning = grade.grammar_warning ?? null;
  }
  if (ai) record.ai = ai;
  if (recognitionDiagnostics) record.recognition_diagnostics = recognitionDiagnostics;
  return record;
}

/**
 * @param {object} item
 */
export function audioKey(item) {
  return `${item.timestamp}-${item.question_id}`;
}

/**
 * @param {object} state
 */
export function latestResult(state) {
  const history = state?.history ?? [];
  return history.length ? history[history.length - 1] : null;
}

/**
 * Latest attempt for each question id, in history order.
 * @param {object} state
 */
export function latestByQuestion(state) {
  const map = new Map();
  for (const item of state?.history ?? []) {
    if (item?.question_id) map.set(item.question_id, item);
  }
  return map;
}

/**
 * Part averages for the radar. A part with no numeric scores is 0 and empty.
 * @param {object} state
 */
export function partAverages(state) {
  const buckets = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
  for (const item of state?.history ?? []) {
    const part = Number(item?.part);
    if (!buckets[part]) continue;
    if (typeof item.score !== "number" || !Number.isFinite(item.score)) continue;
    buckets[part].push(item.score);
  }
  return [1, 2, 3, 4, 5, 6, 7].map((part) => {
    const scores = buckets[part];
    if (!scores.length) return { part, average: 0, attempts: 0, empty: true };
    const average = scores.reduce((sum, score) => sum + score, 0) / scores.length;
    return { part, average, attempts: scores.length, empty: false };
  });
}

/**
 * @param {object} state
 * @param {number} [questionCount]
 */
export function progressSummary(state, questionCount = 0) {
  const history = state?.history ?? [];
  const ids = new Set(history.map((item) => item?.question_id).filter(Boolean));
  const scores = history
    .map((item) => item?.score)
    .filter((score) => typeof score === "number" && Number.isFinite(score));
  const average = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;
  return {
    attempted: ids.size,
    questions: questionCount,
    attempts: history.length,
    average,
    weak: weakItems(state).length,
    streak: state?.profile?.streak_days || 0,
    latest: history.length ? history[history.length - 1] : null,
  };
}

/**
 * Next unanswered question, preferring the selected level. When every question
 * has an attempt, returns the latest one so the learner can retry.
 * @param {object} state
 * @param {object[]} questions
 */
export function continuePractice(state, questions) {
  const list = Array.isArray(questions) ? questions : [];
  const done = new Set((state?.history ?? []).map((item) => item?.question_id).filter(Boolean));
  const level = state?.profile?.selected_level;
  const open = list.filter((question) => question?.id && !done.has(question.id));
  const preferred = open.find((question) => question.level === level) ?? open[0];
  if (preferred) return { id: preferred.id, reason: "next" };
  const last = latestResult(state);
  if (last?.question_id) return { id: last.question_id, reason: "retry" };
  if (list[0]?.id) return { id: list[0].id, reason: "next" };
  return null;
}

/**
 * Bump the study streak when a result is saved. Same local day is a no-op.
 * @param {object} profile
 * @param {Date} [now]
 */
export function noteStudyDay(profile, now = new Date()) {
  const today = localDate(now);
  if (profile?.last_study_date === today) return { ...profile };
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const streak = profile?.last_study_date === localDate(yesterday) ? (profile.streak_days || 0) + 1 : 1;
  return { ...profile, last_study_date: today, streak_days: streak };
}

/**
 * @param {string} id
 * @param {Blob} blob
 * @returns {Promise<boolean>}
 */
export async function saveRecording(id, blob) {
  if (!id || !blob || !hasDb()) return false;
  try {
    const db = await openAudioDb();
    await runAudio(db, "readwrite", (store) => store.put(blob, id));
    db.close();
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {string} id
 * @returns {Promise<Blob | null>}
 */
export async function loadRecording(id) {
  if (!id || !hasDb()) return null;
  try {
    const db = await openAudioDb();
    const value = await new Promise((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE, "readonly");
      const request = tx.objectStore(AUDIO_STORE).get(id);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return value ?? null;
  } catch {
    return null;
  }
}

/**
 * @param {string} id
 * @returns {Promise<boolean>}
 */
export async function deleteRecording(id) {
  if (!id || !hasDb()) return false;
  try {
    const db = await openAudioDb();
    await runAudio(db, "readwrite", (store) => store.delete(id));
    db.close();
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {string} examId
 * @param {string} questionId
 */
export function examAudioKey(examId, questionId) {
  return `exam:${examId}:${questionId}`;
}

/**
 * @param {object} state
 */
export function latestRunningExam(state) {
  const exams = state?.exams ?? [];
  for (let i = exams.length - 1; i >= 0; i -= 1) {
    if (exams[i]?.status === "running") return exams[i];
  }
  return null;
}

/**
 * @param {object} state
 * @param {object} exam
 * @param {Storage} [storage]
 */
export function appendExam(state, exam, storage = defaultStorage()) {
  const next = normalizeState(state);
  let exams = [...(next.exams ?? []), exam];
  const dropped = [];
  while (exams.length > EXAM_CAP) {
    dropped.push(exams.shift());
  }
  for (const old of dropped) {
    void dropExamAudio(old);
  }
  next.exams = exams;
  return saveState(next, storage);
}

/**
 * @param {object} state
 * @param {string} id
 * @param {object} patch
 * @param {Storage} [storage]
 */
export function patchExam(state, id, patch, storage = defaultStorage()) {
  const next = normalizeState(state);
  next.exams = (next.exams ?? []).map((exam) => {
    if (exam?.id !== id) return exam;
    const merged = { ...exam, ...patch };
    if (!("items" in patch)) merged.items = exam.items;
    return merged;
  });
  return saveState(next, storage);
}

export async function deleteAllRecordings() {
  if (!hasDb()) return false;
  try {
    const db = await openAudioDb();
    await runAudio(db, "readwrite", (store) => store.clear());
    db.close();
    return true;
  } catch {
    return false;
  }
}

function localDate(now) {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function normalizeState(input) {
  const base = defaultState();
  const profile = input?.profile && typeof input.profile === "object" ? input.profile : {};
  let history = Array.isArray(input?.history) ? input.history.filter((item) => item && typeof item === "object") : [];
  let schema = Number(input?.schema);
  const needsMigrate = !Number.isFinite(schema) || schema < STATE_SCHEMA;
  if (needsMigrate) {
    history = history.map((item) => {
      const questionId = item?.question_id;
      if (!questionId) return item;
      const mapped = partForLegacyId(questionId);
      const legacy =
        item.legacy_part != null
          ? item.legacy_part
          : legacyPartFromId(questionId) ?? Number(item.part) ?? null;
      const part = mapped ?? migrateStoredPart(questionId, item.part);
      if (mapped == null && part === Number(item.part)) return { ...item, legacy_part: legacy ?? item.legacy_part };
      return { ...item, part, legacy_part: legacy };
    });
    schema = STATE_SCHEMA;
  }
  const exams = normalizeExams(input?.exams, needsMigrate);
  const expressions = normalizeExpressions(input);
  const vocabulary = normalizeVocabulary(input);
  return {
    schema,
    profile: {
      selected_level: profile.selected_level || base.profile.selected_level,
      target_sjpt_level: clampLevel(profile.target_sjpt_level),
      furigana_enabled: profile.furigana_enabled !== false,
      tts_rate: clampRate(profile.tts_rate),
      text_input_mode: profile.text_input_mode === true,
      practice_skip_prep: profile.practice_skip_prep === true,
      android_record_with_speech: profile.android_record_with_speech === true,
      practice_bt_earbuds: profile.practice_bt_earbuds === true,
      ai_enabled: profile.ai_enabled === true,
      streak_days: Number.isFinite(profile.streak_days) ? profile.streak_days : 0,
      last_study_date: profile.last_study_date ?? null,
    },
    history,
    exams,
    expressions,
    vocabulary,
  };
}

function normalizeExams(exams, needsMigrate) {
  if (!Array.isArray(exams)) return [];
  return exams.filter((exam) => exam && typeof exam === "object").map((exam) => {
    if (!needsMigrate) return exam;
    const next = { ...exam, bank_version: exam.bank_version ?? 1 };
    if (Array.isArray(exam.items)) next.items = exam.items.map(migrateExamItem);
    return next;
  });
}

function migrateExamItem(row) {
  if (!row || typeof row !== "object") return row;
  const id = row.question_id;
  if (!id) return row;
  const part = partForLegacyId(id) ?? migrateStoredPart(id, row.part);
  const legacy = row.legacy_part ?? legacyPartFromId(id) ?? row.part;
  return { ...row, part, legacy_part: legacy };
}

async function dropExamAudio(exam) {
  if (!exam?.id || !Array.isArray(exam.items)) return;
  for (const item of exam.items) {
    if (item?.audio_id) await deleteRecording(item.audio_id);
    else if (item?.question_id) await deleteRecording(examAudioKey(exam.id, item.question_id));
  }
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

function hasDb() {
  return typeof indexedDB !== "undefined";
}

function openAudioDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(AUDIO_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(AUDIO_STORE)) db.createObjectStore(AUDIO_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function runAudio(db, mode, write) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, mode);
    write(tx.objectStore(AUDIO_STORE));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
