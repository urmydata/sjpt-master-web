import assert from "node:assert/strict";
import test from "node:test";
import {
  appendHistory,
  exportBackup,
  importBackup,
  isWeakAttempt,
  loadState,
  saveState,
  weakItems,
} from "./store.js";

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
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
