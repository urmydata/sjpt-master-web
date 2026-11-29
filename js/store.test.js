import assert from "node:assert/strict";
import test from "node:test";
import {
  STATE_SCHEMA,
  appendExam,
  appendHistory,
  audioKey,
  continuePractice,
  examAudioKey,
  exportBackup,
  historyRecord,
  importBackup,
  isWeakAttempt,
  latestResult,
  latestRunningExam,
  loadState,
  noteStudyDay,
  partAverages,
  patchExam,
  patchHistory,
  progressSummary,
  resetState,
  saveRecording,
  saveState,
  weakItems,
} from "./store.js";

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

test("backup round-trips profile and history", () => {
  const storage = memory();
  const state = saveState({
    profile: { selected_level: "상급", target_sjpt_level: 9, furigana_enabled: false, tts_rate: 0.75 },
    history: [{ question_id: "Q1-01", score: 40, is_weak: true }],
  }, storage);
  const copy = memory();
  importBackup(exportBackup(state), copy);
  const loaded = loadState(copy);
  assert.equal(loaded.profile.selected_level, "상급");
  assert.equal(loaded.profile.target_sjpt_level, 9);
  assert.equal(loaded.profile.furigana_enabled, false);
  assert.equal(loaded.profile.tts_rate, 0.75);
  assert.equal(loaded.history[0].question_id, "Q1-01");
});

test("weak review keeps scores under 70 and flagged attempts", () => {
  assert.equal(isWeakAttempt({ score: 69 }), true);
  assert.equal(isWeakAttempt({ score: 70 }), false);
  assert.equal(isWeakAttempt({ score: 90, is_weak: true }), true);
  const state = {
    history: [
      { question_id: "Q1-01", score: 69 },
      { question_id: "Q1-02", score: 70 },
      { question_id: "Q2-01", score: 95, is_weak: true },
    ],
  };
  assert.deepEqual(weakItems(state).map((item) => item.question_id), ["Q1-01", "Q2-01"]);
});

test("appendHistory stores another attempt", () => {
  const storage = memory();
  const state = saveState({ history: [] }, storage);
  const next = appendHistory(state, { question_id: "Q3-01", score: 80 }, storage);
  assert.equal(loadState(storage).history.length, 1);
  assert.equal(next.history[0].question_id, "Q3-01");
});

test("profile flags and score details round-trip without audio bytes", () => {
  const storage = memory();
  const record = historyRecord({
    question: { id: "Q2-01", part: 2, level: "초급" },
    grade: {
      total: 64,
      breakdown: { keywords: 20, amount: 18, fluency: 12, completion: 14 },
      keywords: { matched: ["図書館"], missed: ["本"] },
      elements: { covered: [], missed: [] },
      expected_level: { label: "예상 등급 (참고용)", band: "Lv3–4", min: 3, max: 4 },
      source: "rules",
    },
    transcript: "",
    timestamp: 10,
    ai: { accepted: false, rewrite: null, label: "규칙 수정" },
    audioId: audioKey({ timestamp: 10, question_id: "Q2-01" }),
  });
  assert.equal(record.is_weak, true);
  assert.equal(record.audio_id, "10-Q2-01");
  assert.equal("recording" in record, false);
  const state = saveState({
    profile: { text_input_mode: true, ai_enabled: true, furigana_enabled: true, tts_rate: 1 },
    history: [record],
  }, storage);
  const loaded = loadState(memoryFrom(exportBackup(state)));
  assert.equal(loaded.profile.text_input_mode, true);
  assert.equal(loaded.profile.ai_enabled, true);
  assert.equal(loaded.history[0].keywords.matched[0], "図書館");
  assert.equal(JSON.stringify(loaded).includes("Blob"), false);
});

test("a blank transcript is weak even when the score is high", () => {
  const weak = historyRecord({
    question: { id: "Q1-01", part: 1, level: "초급" },
    grade: { total: 90 },
    transcript: "   ",
    timestamp: 1,
  });
  const kept = historyRecord({
    question: { id: "Q1-02", part: 1, level: "초급" },
    grade: { total: 70 },
    transcript: "私はキムです。",
    timestamp: 2,
  });
  assert.equal(weak.is_weak, true);
  assert.equal(kept.is_weak, false);
  assert.equal(isWeakAttempt(kept), false);
});

test("part averages use 0 when a part has no attempts", () => {
  const averages = partAverages({
    history: [
      { part: 2, score: 80 },
      { part: 2, score: 60 },
      { part: 6, score: 90 },
    ],
  });
  assert.equal(averages[0].empty, true);
  assert.equal(averages[0].average, 0);
  assert.equal(averages[1].empty, false);
  assert.equal(averages[1].average, 70);
  assert.equal(averages[1].attempts, 2);
  assert.equal(averages[5].average, 90);
});

test("continue practice prefers the selected level, then retries the latest", () => {
  const questions = [
    { id: "Q1-01", level: "초급" },
    { id: "Q1-02", level: "상급" },
    { id: "Q2-01", level: "중급" },
  ];
  const fresh = continuePractice({ profile: { selected_level: "상급" }, history: [] }, questions);
  assert.deepEqual(fresh, { id: "Q1-02", reason: "next" });
  const done = continuePractice({
    profile: { selected_level: "상급" },
    history: questions.map((question) => ({ question_id: question.id, score: 80 })),
  }, questions);
  assert.deepEqual(done, { id: "Q2-01", reason: "retry" });
});

test("progress summary counts distinct questions and weak rows", () => {
  const summary = progressSummary({
    profile: { streak_days: 3 },
    history: [
      { question_id: "Q1-01", score: 40 },
      { question_id: "Q1-01", score: 80 },
      { question_id: "Q2-01", score: 90, is_weak: true },
    ],
  }, 60);
  assert.equal(summary.attempted, 2);
  assert.equal(summary.questions, 60);
  assert.equal(summary.attempts, 3);
  assert.equal(summary.weak, 2);
  assert.equal(summary.streak, 3);
  assert.equal(summary.average, 70);
  assert.equal(latestResult({ history: summary.latest ? [summary.latest] : [] }).question_id, "Q2-01");
});

test("study streak moves on a new local day and resets after a gap", () => {
  const monday = new Date(2026, 10, 2);
  const tuesday = new Date(2026, 10, 3);
  const first = noteStudyDay({ streak_days: 0, last_study_date: null, selected_level: "중급" }, monday);
  assert.equal(first.last_study_date, "2026-11-02");
  assert.equal(first.streak_days, 1);
  assert.equal(first.selected_level, "중급");
  const next = noteStudyDay(first, tuesday);
  assert.equal(next.streak_days, 2);
  const same = noteStudyDay(next, tuesday);
  assert.equal(same.streak_days, 2);
  const gap = noteStudyDay({ streak_days: 5, last_study_date: "2026-11-01" }, tuesday);
  assert.equal(gap.streak_days, 1);
});

test("reset clears stored JSON and patchHistory updates one row", () => {
  const storage = memory();
  saveState({ history: [{ question_id: "Q1-01", timestamp: 1, score: 10 }] }, storage);
  const patched = patchHistory(loadState(storage), (item) => item.timestamp === 1, { ai: { pending: false } }, storage);
  assert.equal(patched.history[0].ai.pending, false);
  assert.deepEqual(resetState(storage), loadState(storage));
  assert.equal(loadState(storage).history.length, 0);
});

test("recording helpers no-op when IndexedDB is missing", async () => {
  assert.equal(await saveRecording("clip", { size: 4 }), false);
});

test("legacy history remaps parts once and part averages cover seven buckets", () => {
  const storage = memory();
  const migrated = importBackup({
    history: [{ question_id: "Q6-01", part: 6, score: 80, breakdown: { keywords: 40, amount: 30, fluency: 15, completion: 15 } }],
    exams: [{
      id: "old-exam",
      status: "completed",
      question_ids: ["Q6-01"],
      items: [{ question_id: "Q6-01", part: 6 }],
    }],
  }, storage);
  assert.equal(migrated.schema, STATE_SCHEMA);
  assert.equal(migrated.history[0].part, 5);
  assert.equal(migrated.history[0].legacy_part, 6);
  assert.equal(migrated.history[0].score, 80);
  assert.equal(migrated.history[0].breakdown.keywords, 40);
  assert.equal(migrated.exams[0].bank_version, 1);
  assert.equal(migrated.exams[0].items[0].part, 5);
  assert.equal(migrated.exams[0].items[0].legacy_part, 6);
  const again = loadState(storage);
  assert.equal(again.history[0].part, 5);
  assert.equal(again.exams[0].items[0].part, 5);
  const averages = partAverages(migrated);
  assert.equal(averages.length, 7);
});

test("normalizeState keeps exams and defaults missing array", () => {
  const storage = memory();
  saveState({ exams: [{ id: "exam-1", status: "completed", items: [] }] }, storage);
  assert.equal(loadState(storage).exams.length, 1);
  importBackup(exportBackup({ profile: {}, history: [] }), storage);
  assert.deepEqual(loadState(storage).exams, []);
});

test("appendExam caps at 20 and patchExam merges", () => {
  const storage = memory();
  let state = saveState({ exams: [], history: [] }, storage);
  for (let i = 0; i < 21; i += 1) {
    state = appendExam(state, { id: `exam-${i}`, status: "completed", items: [{ audio_id: `exam:exam-${i}:Q1-01` }] }, storage);
  }
  const loaded = loadState(storage);
  assert.equal(loaded.exams.length, 20);
  assert.equal(loaded.exams[0].id, "exam-1");
  const patched = patchExam(loaded, "exam-20", { status: "abandoned" }, storage);
  assert.equal(patched.exams.find((row) => row.id === "exam-20").status, "abandoned");
});

test("latestRunningExam returns the open sitting", () => {
  const state = {
    exams: [
      { id: "a", status: "completed" },
      { id: "b", status: "running" },
    ],
  };
  assert.equal(latestRunningExam(state).id, "b");
});

test("exam backup JSON keeps audio_id not blobs", () => {
  const json = exportBackup({
    exams: [
      {
        id: "exam-9",
        items: [{ question_id: "Q1-01", audio_id: examAudioKey("exam-9", "Q1-01"), grade: { total: 1 } }],
      },
    ],
  });
  assert.match(json, /audio_id/);
  assert.equal(json.includes("Blob"), false);
});

function memoryFrom(json) {
  const storage = memory();
  importBackup(json, storage);
  return storage;
}

test("expressions round-trip in backup", () => {
  const storage = memory();
  const state = saveState(
    {
      history: [],
      expressions: {
        settings: { koja_prep_sec: 10, koja_answer_sec: 15 },
        cards: {
          "EXP-P5-01": { box: 2, due_at: 123, seen: 1, pass: 1, fail: 0, last: "pass", last_at: 123 },
        },
        session: null,
        sessions: [],
      },
    },
    storage,
  );
  const copy = memory();
  importBackup(exportBackup(state), copy);
  const loaded = loadState(copy);
  assert.equal(loaded.expressions.settings.koja_prep_sec, 10);
  assert.equal(loaded.expressions.cards["EXP-P5-01"].box, 2);
  assert.equal(loaded.history.length, 0);
});
