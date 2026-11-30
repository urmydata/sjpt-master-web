import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { registerHooks } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { EXAM_BLUEPRINTS, drawExam } from "./exam-blueprint.js";
import { createExamRun, createExamRecord, emptyExamItem } from "./exam.js";
import { createPracticeSession } from "./practice.js";
import { appendExam, loadState, patchExam, saveState } from "./store.js";

registerHooks({
  resolve(specifier, context, nextResolve) {
    const query = specifier.indexOf("?");
    if (query === -1) return nextResolve(specifier, context);
    return nextResolve(specifier.slice(0, query), context);
  },
});

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const bank = JSON.parse(readFileSync(join(root, "data/questions.json"), "utf8")).questions;

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

function manualClock() {
  let time = 0;
  const queue = [];
  const cancelled = new Set();
  let seq = 1;
  return {
    now: () => time,
    schedule(fn, delay = 0) {
      const id = seq++;
      queue.push({ id, fn, runAt: time + delay });
      queue.sort((a, b) => a.runAt - b.runAt);
      return id;
    },
    cancel(id) {
      cancelled.add(id);
    },
    advance(ms) {
      time += ms;
      const due = [];
      while (queue.length && queue[0].runAt <= time) due.push(queue.shift());
      for (const item of due) {
        if (!cancelled.has(item.id)) item.fn(time);
      }
    },
  };
}

async function settle() {
  for (let i = 0; i < 8; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

test("smoke blueprint end-to-end through store", async () => {
  const drawn = drawExam(bank, { blueprint: EXAM_BLUEPRINTS.smoke, seed: 9, exclude: [] });
  const storage = memory();
  const exam = createExamRecord({
    id: "exam-e2e-node",
    mode: "smoke",
    blueprint: EXAM_BLUEPRINTS.smoke,
    question_ids: drawn.items.map((entry) => entry.question.id),
    items: drawn.items.map((entry) => emptyExamItem(entry.question, { borrowed: entry.borrowed })),
  });
  let state = appendExam({ history: [], exams: [] }, exam, storage);
  const byId = new Map(bank.map((question) => [question.id, question]));
  const clock = manualClock();

  const run = createExamRun(exam, byId, {
    loadState: () => loadState(storage),
    saveState: (next) => {
      state = saveState(next, storage);
      return state;
    },
    patchExam: (s, id, patch) => patchExam(s, id, patch, storage),
    storage,
    clockNow: clock.now,
    clockSchedule: clock.schedule,
    clockCancel: clock.cancel,
    schedule: clock.schedule,
    createSession: (question, options) =>
      createPracticeSession(question, {
        ...options,
        mount: false,
        warmup() {},
        speakJapanese: () => Promise.resolve(),
        queryMicPermission: async () => "granted",
        openMicrophone: async () => ({ getTracks: () => [{ stop() {} }] }),
        startCapture: (opts) => {
          queueMicrotask(() => {
            opts?.onStreamReady?.({ getTracks: () => [{ stop() {} }] });
            opts?.onAudioReady?.({ source: "test", ms: 0 });
          });
          return {
            stop: async () => ({
              blob: new Blob(["clip"], { type: "audio/webm" }),
              elapsedMs: 800,
              levels: [],
            }),
          };
        },
      }),
    saveRecording: async () => true,
  });

  const promise = run.runFromCursor();
  for (let n = 0; n < 120; n += 1) {
    clock.advance(5000);
    await settle();
    if (run.exam.status === "completed") break;
  }
  await promise;

  const saved = loadState(storage).exams[0];
  assert.equal(saved.status, "completed");
  assert.equal(saved.items.length, 7);
  assert.equal(saved.items.filter((row) => row.grade).length, 7);
  assert.equal(saved.items.filter((row) => row.audio_id).length, 7);
  assert.ok(saved.items.every((row) => row.grade?.grade_version === 2));
  assert.equal(saved.summary?.expected_level?.label, "예상 레벨");
  assert.ok(saved.summary?.overall >= 0);
});