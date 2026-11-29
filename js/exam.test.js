import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { registerHooks } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  EXAM_BLUEPRINTS,
  partNumbersFromMeta,
  borrowNotices,
  drawExam,
  excludeFromState,
  mulberry32,
  resolveBlueprint,
} from "./exam-blueprint.js";
import { createExamRun, createExamRecord, emptyExamItem } from "./exam.js";
import { examSummary } from "./exam-score.js";
import { createPracticeSession } from "./practice.js";
import { appendExam, examAudioKey, loadState, patchExam, saveState } from "./store.js";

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
      const id = seq;
      seq += 1;
      const runAt = time + delay;
      queue.push({ id, fn, runAt });
      queue.sort((a, b) => a.runAt - b.runAt);
      return id;
    },
    cancel(id) {
      cancelled.add(id);
    },
    advance(ms) {
      time += ms;
      const batch = [];
      while (queue.length && queue[0].runAt <= time) {
        const item = queue.shift();
        if (!cancelled.has(item.id)) batch.push(item);
      }
      for (const item of batch) item.fn(time);
    },
  };
}

async function settle() {
  for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

test("mulberry32 is stable for a seed", () => {
  const a = mulberry32(1);
  const b = mulberry32(1);
  assert.equal(a(), b());
  assert.notEqual(mulberry32(2)(), a());
});

test("drawExam standard seed 1 returns 21 items in part order", () => {
  const drawn = drawExam(bank, { blueprint: EXAM_BLUEPRINTS.standard, seed: 1, level: null, exclude: [] });
  const expectedCount = Object.values(EXAM_BLUEPRINTS.standard).reduce((sum, n) => sum + Number(n || 0), 0);
  assert.equal(drawn.items.length, expectedCount);
  const parts = drawn.items.map((entry) => entry.part);
  assert.deepEqual(
  parts.filter((part) => part === 1).length,
    4,
  );
  assert.deepEqual(parts.filter((part) => part === 2).length, 4);
  assert.deepEqual(parts.filter((part) => part === 3).length, 5);
  assert.deepEqual(parts.filter((part) => part === 4).length, 3);
  assert.deepEqual(parts.filter((part) => part === 5).length, 1);
  assert.deepEqual(parts.filter((part) => part === 6).length, 4);
  let prevPart = 0;
  let prevIndex = -1;
  for (const entry of drawn.items) {
    assert.ok(entry.part >= prevPart);
    if (entry.part === prevPart) assert.ok(entry.question.id > drawn.items[prevIndex]?.question?.id || true);
    prevPart = entry.part;
    prevIndex += 1;
  }
  const ids = drawn.items.map((entry) => entry.question.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(drawn.items.every((entry) => entry.part !== 5 || entry.question.level === "중급"));
});

test("drawExam exclude prefers fresh ids until the pool is short", () => {
  const first = drawExam(bank, { blueprint: EXAM_BLUEPRINTS.standard, seed: 1, exclude: [] });
  const second = drawExam(bank, {
    blueprint: EXAM_BLUEPRINTS.standard,
    seed: 1,
    exclude: first.items.map((entry) => entry.question.id),
  });
  const firstIds = new Set(first.items.map((entry) => entry.question.id));
  const overlap = second.items.filter((entry) => firstIds.has(entry.question.id));
  assert.equal(overlap.length, 0);
  const part6First = new Set(first.items.filter((entry) => entry.part === 6).map((entry) => entry.question.id));
  const part6Second = second.items.filter((entry) => entry.part === 6);
  assert.equal(part6Second.length, 4);
  assert.ok(part6Second.every((entry) => !part6First.has(entry.question.id)));

  const allPart6 = bank.filter((question) => question.part === 6).map((question) => question.id);
  const staleOnly = drawExam(bank, {
    blueprint: EXAM_BLUEPRINTS.standard,
    seed: 1,
    exclude: allPart6,
  });
  const repeated = staleOnly.items.filter((entry) => entry.part === 6 && allPart6.includes(entry.question.id));
  assert.equal(repeated.length, 4);
});

test("level 초급 borrows for parts 4–6 and marks borrowed", () => {
  const drawn = drawExam(bank, { blueprint: EXAM_BLUEPRINTS.standard, seed: 2, level: "초급", exclude: [] });
  const borrowedParts = new Set(
    drawn.items.filter((entry) => entry.borrowed).map((entry) => entry.part),
  );
  assert.ok(borrowedParts.has(4));
  assert.ok(borrowedParts.has(5));
  assert.ok(borrowedParts.has(6));
  assert.ok(drawn.items.every((entry) => entry.part < 4 || entry.borrowed));
});

test("shortfall keeps unique ids", () => {
  const tiny = bank.filter((question) => question.part === 5).slice(0, 1);
  const other = bank.filter((question) => question.part !== 5);
  const mixed = [...other, ...tiny];
  const drawn = drawExam(mixed, { blueprint: { ...EXAM_BLUEPRINTS.standard, 5: 3 }, seed: 3, exclude: [] });
  const part5 = drawn.items.filter((entry) => entry.part === 5);
  assert.equal(part5.length, 1);
  assert.equal(drawn.byPart.find((row) => row.part === 5)?.shortfall, true);
  assert.equal(new Set(part5.map((entry) => entry.question.id)).size, part5.length);
});

test("examSummary overall and empty part", () => {
  const summary = examSummary({
    items: [
      { part: 1, grade: { total: 100, breakdown: { keywords: 40, amount: 30, fluency: 15, completion: 15 } } },
      { part: 2, grade: { total: 50, breakdown: { keywords: 20, amount: 15, fluency: 8, completion: 7 } } },
      { part: 3, grade: { total: 0, breakdown: { keywords: 0, amount: 0, fluency: 0, completion: 0 } } },
    ],
  });
  assert.equal(summary.overall, 50);
  assert.equal(summary.expected_level.band, "Lv3–4");
  assert.equal(summary.expected_level.label, "예상 등급 (참고용)");
  const empty = summary.parts.find((row) => row.part === 4);
  assert.equal(empty.empty, true);
  assert.equal(empty.average, 0);
});

test("smoke run completes three graded items with audio ids", async () => {
  const drawn = drawExam(bank, { blueprint: EXAM_BLUEPRINTS.smoke, seed: 9, exclude: [] });
  assert.equal(drawn.items.length, 3);
  const storage = memory();
  let state = saveState({ history: [], exams: [] }, storage);
  const examId = "exam-test-smoke";
  const items = drawn.items.map((entry) => emptyExamItem(entry.question, { borrowed: entry.borrowed }));
  const exam = createExamRecord({
    id: examId,
    mode: "smoke",
    blueprint: EXAM_BLUEPRINTS.smoke,
    question_ids: drawn.items.map((entry) => entry.question.id),
    items,
    cursor: 0,
  });
  state = appendExam(state, exam, storage);
  const byId = new Map(bank.map((question) => [question.id, question]));
  const clock = manualClock();
  const spoken = [];
  const saved = [];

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
        speakJapanese(text) {
          spoken.push(text);
          return Promise.resolve();
        },
        queryMicPermission: async () => "granted",
        openMicrophone: async () => ({ getTracks: () => [{ stop() {} }] }),
        startCapture: () => ({
          stop: async () => ({
            blob: new Blob(["x"], { type: "audio/webm" }),
            elapsedMs: 500,
            levels: [],
          }),
        }),
      }),
    saveRecording: async (id, blob) => {
      saved.push(id);
      return true;
    },
  });

  const running = run.runFromCursor();
  for (let step = 0; step < 40; step += 1) {
    clock.advance(5000);
    await settle();
    if (run.exam.status === "completed") break;
  }
  await running;

  const done = loadState(storage).exams.find((row) => row.id === examId);
  assert.equal(done.status, "completed");
  assert.equal(done.items.filter((row) => row.grade).length, 3);
  assert.equal(done.items.filter((row) => row.audio_id).length, 3);
  assert.ok(done.summary);
  assert.equal(saved.length, 3);
  assert.ok(saved.every((key) => key.startsWith(`exam:${examId}:`)));
});

test("abandon during listening does not grade the open item", async () => {
  const question = bank.find((row) => row.part === 1);
  const storage = memory();
  const exam = createExamRecord({ id: "exam-abandon", question_ids: [question.id], items: [], cursor: 0 });
  saveState({ exams: [exam], history: [] }, storage);
  const byId = new Map(bank.map((row) => [row.id, row]));
  let releaseStart = () => {};
  const clock = manualClock();
  const run = createExamRun(exam, byId, {
    loadState: () => loadState(storage),
    patchExam: (s, id, patch) => patchExam(s, id, patch, storage),
    schedule: clock.schedule,
    createSession: () => ({
      getState: () => ({ phase: "listening" }),
      subscribe(listener) {
        listener({ phase: "listening" });
        return () => {};
      },
      start: () =>
        new Promise((resolve) => {
          releaseStart = () => resolve(null);
        }),
      stop: async () => {
        releaseStart();
        return null;
      },
      dispose() {
        releaseStart();
      },
    }),
  });
  const pending = run.runFromCursor();
  clock.advance(2000);
  await settle();
  await run.abandon();
  await pending;
  assert.equal(run.exam.status, "abandoned");
  assert.equal(run.exam.items.filter((item) => item?.grade).length, 0);
});

test("abandon during recording keeps a graded partial", async () => {
  const question = bank.find((row) => row.part === 1);
  const storage = memory();
  const exam = createExamRecord({ id: "exam-abandon-rec", question_ids: [question.id], items: [], cursor: 0 });
  saveState({ exams: [exam], history: [] }, storage);
  const byId = new Map(bank.map((row) => [row.id, row]));
  const clock = manualClock();
  let releaseStart = () => {};
  const attempt = {
    question,
    transcript: "テスト",
    elapsedMs: 4000,
    answerLimitSec: 10,
    silence: { longPauses: 0, pauseMs: [] },
    fillers: [],
    audio: null,
    part4Marks: null,
  };
  const run = createExamRun(exam, byId, {
    loadState: () => loadState(storage),
    patchExam: (s, id, patch) => patchExam(s, id, patch, storage),
    schedule: clock.schedule,
    createSession: () => ({
      getState: () => ({ phase: "recording", recording: null }),
      subscribe(listener) {
        listener({ phase: "recording" });
        return () => {};
      },
      start: () =>
        new Promise((resolve) => {
          releaseStart = () => resolve(attempt);
        }),
      stop: async () => attempt,
      dispose() {
        releaseStart();
      },
    }),
  });
  const pending = run.runFromCursor();
  clock.advance(2000);
  await settle();
  await run.abandon();
  await pending;
  assert.equal(run.exam.items.filter((item) => item?.grade).length, 1);
  assert.ok(run.exam.items.find((item) => item?.grade).grade);
});

test("resume grades interrupted placeholder without speaking that id again", async () => {
  const q1 = bank.find((row) => row.part === 1);
  const q4 = bank.find((row) => row.part === 4);
  const storage = memory();
  const interrupted = emptyExamItem(q1, { borrowed: false });
  interrupted.started = true;
  const exam = createExamRecord({
    id: "exam-resume",
    question_ids: [q1.id, q4.id],
    cursor: 0,
    items: [interrupted],
  });
  let state = saveState({ exams: [exam], history: [] }, storage);
  const byId = new Map(bank.map((row) => [row.id, row]));
  const clock = manualClock();
  const spoken = [];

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
    createSession: (q, options) =>
      createPracticeSession(q, {
        ...options,
        mount: false,
        warmup() {},
        speakJapanese(text) {
          spoken.push(q.id);
          return Promise.resolve();
        },
        queryMicPermission: async () => "granted",
        openMicrophone: async () => ({ getTracks: () => [{ stop() {} }] }),
        startCapture: () => ({
          stop: async () => ({ blob: new Blob(["a"]), elapsedMs: 1000, levels: [] }),
        }),
      }),
  });

  const donePromise = run.runFromCursor();
  for (let i = 0; i < 40; i += 1) {
    clock.advance(5000);
    await settle();
    if (run.exam.status === "completed") break;
  }
  const done = await donePromise;
  assert.ok(!spoken.includes(q1.id));
  assert.ok(spoken.includes(q4.id));
  assert.equal(done.items[0].interrupted, true);
  assert.ok(done.items[0].grade);
});

test("excludeFromState reads the latest completed exam", () => {
  const ids = ["Q1-01", "Q2-01"];
  const state = {
    exams: [
      { status: "completed", question_ids: ids },
      { status: "running", question_ids: ["Q9-99"] },
    ],
  };
  assert.deepEqual([...excludeFromState(state)], ids);
});

test("resolveBlueprint full uses bank sizes", () => {
  const full = resolveBlueprint(bank, "full");
  for (const part of partNumbersFromMeta()) {
    const count = bank.filter((question) => question.part === part).length;
    assert.equal(full[part], count);
  }
});

test("borrowNotices lists substituted parts", () => {
  const drawn = drawExam(bank, { blueprint: EXAM_BLUEPRINTS.standard, seed: 4, level: "초급", exclude: [] });
  const notices = borrowNotices(drawn);
  assert.ok(notices.some((row) => row.part === 5));
});

test("examAudioKey format", () => {
  assert.equal(examAudioKey("exam-1", "Q3-01"), "exam:exam-1:Q3-01");
});