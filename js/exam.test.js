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
  examTimerSec,
  excludeFromState,
  formatExamDuration,
  mulberry32,
  orderManual,
  resolveBlueprint,
  sumQuestionTiming,
} from "./exam-blueprint.js";
import { createExamRun, createExamRecord, emptyExamItem } from "./exam.js";
import { examRunVisibility } from "./views/exam.js";
import { examLevel, examSummary } from "./exam-score.js";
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

test("drawExam standard seed 1 returns the official 26-item paper", () => {
  const drawn = drawExam(bank, { blueprint: EXAM_BLUEPRINTS.standard, seed: 1, level: null, exclude: [] });
  const again = drawExam(bank, { blueprint: EXAM_BLUEPRINTS.standard, seed: 1, level: null, exclude: [] });
  assert.deepEqual(drawn.items.map((entry) => entry.question.id), again.items.map((entry) => entry.question.id));
  const expected = [4, 4, 5, 5, 4, 3, 1];
  assert.equal(drawn.items.length, expected.reduce((sum, count) => sum + count, 0));
  for (let part = 1; part <= 7; part += 1) {
    assert.equal(drawn.items.filter((entry) => entry.part === part).length, expected[part - 1]);
  }
  let prevPart = 0;
  for (const entry of drawn.items) {
    assert.ok(entry.part >= prevPart);
    prevPart = entry.part;
  }
  const ids = drawn.items.map((entry) => entry.question.id);
  assert.equal(new Set(ids).size, ids.length);
  const part6 = drawn.items.filter((entry) => entry.part === 6);
  assert.equal(part6.filter((entry) => entry.question.subtype === "speech-act").length, 3);
  assert.equal(part6.filter((entry) => entry.question.subtype === "three-questions").length, 0);
  assert.equal(part6.some((entry) => entry.question.practice_only), false);
  const part7 = drawn.items.filter((entry) => entry.part === 7);
  assert.equal(part7.length, 1);
  assert.equal(part7[0].question.task, "story");
  const other = drawExam(bank, { blueprint: EXAM_BLUEPRINTS.standard, seed: 2, exclude: [] });
  assert.notDeepEqual(other.items.map((entry) => entry.question.id), ids);
});

test("standard timers are the sum of each drawn question's timing", () => {
  const drawn = drawExam(bank, { blueprint: EXAM_BLUEPRINTS.standard, seed: 1, exclude: [] });
  const fromItems = sumQuestionTiming(drawn.items.map((entry) => entry.question));
  assert.equal(fromItems, 1011);
  assert.equal(examTimerSec(bank, EXAM_BLUEPRINTS.standard), fromItems);
  assert.equal(formatExamDuration(fromItems), "16분 51초");
  const part1 = drawn.items.find((entry) => entry.part === 1).question.timing;
  const part2 = drawn.items.find((entry) => entry.part === 2).question.timing;
  const part7 = drawn.items.find((entry) => entry.part === 7).question.timing;
  assert.deepEqual(part1, { prep_sec: 0, answer_sec: 10 });
  assert.deepEqual(part2, { prep_sec: 3, answer_sec: 6 });
  assert.deepEqual(part7, { prep_sec: 30, answer_sec: 90 });
  const custom = [{ id: "A", part: 1, level: "초급", task: "intro", timing: { prep_sec: 1, answer_sec: 2 } }];
  const one = drawExam(custom, { blueprint: { 1: 1 }, seed: 1, exclude: [] });
  assert.equal(sumQuestionTiming(one.items.map((entry) => entry.question)), 3);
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
  const part1Overlap = overlap.filter((entry) => entry.part === 1);
  const otherOverlap = overlap.filter((entry) => entry.part !== 1);
  assert.deepEqual(part1Overlap.map((entry) => entry.question.id), ["Q1-01", "Q1-02", "Q1-21", "Q1-03"]);
  assert.equal(otherOverlap.length, 0);
  const part7First = new Set(first.items.filter((entry) => entry.part === 7).map((entry) => entry.question.id));
  const part7Second = second.items.filter((entry) => entry.part === 7);
  assert.equal(part7Second.length, 1);
  assert.ok(part7Second.every((entry) => !part7First.has(entry.question.id)));

  const allPart7 = bank.filter((question) => question.part === 7).map((question) => question.id);
  const staleOnly = drawExam(bank, {
    blueprint: EXAM_BLUEPRINTS.standard,
    seed: 1,
    exclude: allPart7,
  });
  const repeated = staleOnly.items.filter((entry) => entry.part === 7);
  assert.equal(repeated.length, 1);
  assert.ok(allPart7.includes(repeated[0].question.id));
  assert.equal(new Set(staleOnly.items.map((entry) => entry.question.id)).size, staleOnly.items.length);
});

test("level 초급 borrows for parts 5–7 and keeps the part", () => {
  const drawn = drawExam(bank, { blueprint: EXAM_BLUEPRINTS.standard, seed: 2, level: "초급", exclude: [] });
  for (const part of [5, 6, 7]) {
    assert.ok(drawn.items.some((entry) => entry.part === part && entry.borrowed), `part ${part} borrowed`);
    const row = drawn.byPart.find((entry) => entry.part === part);
    assert.equal(row.shortfall, false);
    assert.equal(row.picked, EXAM_BLUEPRINTS.standard[part]);
  }
  assert.ok(drawn.items.some((entry) => entry.part === 4 && !entry.borrowed));
  assert.equal(drawn.items.length, 26);
});

test("shortfall keeps unique ids and reports the gap", () => {
  const tiny = bank.filter((question) => question.part === 7).slice(0, 1);
  const other = bank.filter((question) => question.part !== 7);
  const mixed = [...other, ...tiny];
  const drawn = drawExam(mixed, { blueprint: { ...EXAM_BLUEPRINTS.standard, 7: 3 }, seed: 3, exclude: [] });
  const part7 = drawn.items.filter((entry) => entry.part === 7);
  assert.equal(part7.length, 1);
  const row = drawn.byPart.find((entry) => entry.part === 7);
  assert.equal(row.shortfall, true);
  assert.equal(row.label, "1/3 출제 (은행 부족)");
  assert.equal(new Set(part7.map((entry) => entry.question.id)).size, part7.length);
});

test("part 6 subtype quota does not fill a missing subtype from the other", () => {
  const speech = bank.filter((question) => question.part === 6 && question.subtype === "speech-act").slice(0, 1);
  const drawn = drawExam(speech, {
    blueprint: { 6: 3 },
    subtypeQuotas: { 6: { "speech-act": 2, "three-questions": 1 } },
    seed: 1,
    exclude: [],
  });
  assert.equal(drawn.items.length, 1);
  assert.equal(drawn.items[0].question.subtype, "speech-act");
  assert.equal(drawn.byPart[0].shortfall, true);
  assert.equal(new Set(drawn.items.map((entry) => entry.question.id)).size, 1);
});

function graded(part, total, validity, level) {
  return {
    part,
    grade: {
      grade_version: 2,
      total,
      validity,
      breakdown: { task: total, grammar: 0, vocab: 0, fluency: 0 },
      expected_level: { label: "예상 레벨", level, band: `Lv${level}` },
      skills: {
        grammar: { points: 16, max: 20, mark: "상" },
        vocab: { points: 8, max: 15, mark: "중" },
        pronunciation: { points: null, max: null, mark: null, label: "측정 불가" },
        fluency: { points: 24, max: 30, mark: "상" },
      },
    },
  };
}

test("examSummary averages practice scores and uses examLevel", () => {
  const summary = examSummary({
    items: [
      graded(1, 100, "ok", 4),
      graded(2, 50, "ok", 3),
      graded(3, 0, "missing", 1),
    ],
  });
  assert.equal(summary.overall, 50);
  assert.equal(summary.expected_level.label, "예상 레벨");
  assert.equal(summary.practice_label, "앱 연습 배점");
  assert.doesNotMatch(summary.expected_level.band, /–/);
  assert.equal(summary.skills.pronunciation.label, "측정 불가");
  const empty = summary.parts.find((row) => row.part === 4);
  assert.equal(empty.empty, true);
  assert.equal(empty.average, 0);
  assert.equal(empty.emptyLabel, "출제 없음");
  assert.equal(summary.parts.length, 7);
});

test("examLevel follows sustained parts and the invalid majority cap", () => {
  const onlyPart1 = examSummary({ items: [graded(1, 90, "ok", 4)] });
  assert.equal(onlyPart1.expected_level.level, 4);
  assert.equal(examLevel(onlyPart1 && [{ part: 1, grade: graded(1, 90, "ok", 4).grade }]), 4);
  const withOpinion = [
    graded(1, 90, "ok", 4),
    graded(5, 96, "ok", 9),
  ];
  assert.equal(examLevel(withOpinion), 9);
  const mostlyInvalid = [
    graded(5, 96, "ok", 9),
    graded(5, 10, "invalid", 2),
    graded(4, 0, "invalid", 2),
  ];
  assert.ok(examLevel(mostlyInvalid) <= 3);
  const summary = examSummary({ items: withOpinion });
  assert.equal(summary.expected_level.band, "Lv9");
  assert.equal(summary.expected_level.label, "예상 레벨");
});

test("smoke run completes seven graded items with audio ids", async () => {
  const drawn = drawExam(bank, { blueprint: EXAM_BLUEPRINTS.smoke, seed: 9, exclude: [] });
  assert.equal(drawn.items.length, 7);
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
        startCapture: (opts) => {
          queueMicrotask(() => {
            opts?.onStreamReady?.({ getTracks: () => [{ stop() {} }] });
            opts?.onAudioReady?.({ source: "test", ms: 0 });
          });
          return {
            stop: async () => ({
              blob: new Blob(["x"], { type: "audio/webm" }),
              elapsedMs: 500,
              levels: [],
            }),
          };
        },
      }),
    saveRecording: async (id, blob) => {
      saved.push(id);
      return true;
    },
  });

  const running = run.runFromCursor();
  for (let step = 0; step < 120; step += 1) {
    clock.advance(5000);
    await settle();
    if (run.exam.status === "completed") break;
  }
  await running;

  const done = loadState(storage).exams.find((row) => row.id === examId);
  assert.equal(done.status, "completed");
  assert.equal(done.items.filter((row) => row.grade).length, 7);
  assert.equal(done.items.filter((row) => row.audio_id).length, 7);
  assert.ok(done.items.every((row) => row.grade.grade_version === 2));
  assert.equal(done.summary.expected_level.label, "예상 레벨");
  assert.equal(done.summary.skills.pronunciation.label, "측정 불가");
  assert.equal(done.bank_version, 2);
  assert.ok(done.summary);
  assert.equal(saved.length, 7);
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
        startCapture: (opts) => {
          queueMicrotask(() => {
            opts?.onStreamReady?.({ getTracks: () => [{ stop() {} }] });
            opts?.onAudioReady?.({ source: "test", ms: 0 });
          });
          return {
            stop: async () => ({ blob: new Blob(["a"]), elapsedMs: 1000, levels: [] }),
          };
        },
      }),
  });

  const donePromise = run.runFromCursor();
  for (let i = 0; i < 80; i += 1) {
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

test("orderManual keeps part order and refuses more than 40", () => {
  const ids = bank.slice(0, 3).map((question) => question.id).reverse();
  const ordered = orderManual(bank, ids);
  assert.equal(ordered.ok, true);
  let prev = 0;
  for (const entry of ordered.items) {
    assert.ok(entry.part >= prev);
    prev = entry.part;
  }
  const tooMany = orderManual(bank, bank.slice(0, 41).map((question) => question.id));
  assert.equal(tooMany.ok, false);
  assert.equal(tooMany.reason, "한 번에 40문항까지");
  assert.equal(tooMany.items.length, 0);
});

test("the runner hides answer keys and keeps the task text", () => {
  const intro = bank.find((question) => question.task === "intro");
  const story = bank.find((question) => question.task === "story");
  const questions3 = bank.find((question) => question.subtype === "three-questions");
  const dialogue = bank.find((question) => question.task === "dialogue");
  const introShow = examRunVisibility(intro);
  assert.equal(introShow.ja, true);
  assert.equal(introShow.ko, false);
  assert.equal(introShow.furigana, false);
  assert.equal(introShow.hints, false);
  assert.equal(introShow.title, false);
  assert.equal(introShow.answers, false);
  const storyShow = examRunVisibility(story);
  assert.equal(storyShow.image, true);
  assert.equal(storyShow.panels, false);
  assert.equal(storyShow.connectors, false);
  const askShow = examRunVisibility(questions3);
  assert.equal(askShow.situation, true);
  assert.equal(askShow.prompts, true);
  assert.equal(askShow.answers, false);
  assert.equal(examRunVisibility(dialogue).interlocutor, false);
  assert.equal(examRunVisibility(dialogue).ja, false);
  const picture = bank.find((question) => question.task === "picture-fact");
  const pictureShow = examRunVisibility(picture);
  assert.equal(pictureShow.ja, false);
  assert.equal(pictureShow.image, true);
  const roleplay = bank.find((question) => question.part === 6 && question.subtype === "speech-act");
  const roleShow = examRunVisibility(roleplay);
  assert.equal(roleShow.situation, true);
  assert.equal(roleShow.ja, true);
  assert.equal(roleShow.image, true);
});

test("official mock Part 1 draws name, residence, birthdate, and hobby", () => {
  for (const seed of [1, 2, 7, 11]) {
    const drawn = drawExam(bank, { blueprint: EXAM_BLUEPRINTS.standard, seed, exclude: [] });
    const part1 = drawn.items.filter((entry) => entry.part === 1).map((entry) => entry.question.id);
    assert.deepEqual(part1, ["Q1-01", "Q1-02", "Q1-21", "Q1-03"]);
  }
});

test("six consecutive mock exams keep the official Part 1 four in order", () => {
  let exclude = [];
  for (let sitting = 1; sitting <= 6; sitting += 1) {
    const drawn = drawExam(bank, {
      blueprint: EXAM_BLUEPRINTS.standard,
      seed: sitting,
      exclude,
    });
    const part1 = drawn.items.filter((entry) => entry.part === 1).map((entry) => entry.question.id);
    assert.deepEqual(part1, ["Q1-01", "Q1-02", "Q1-21", "Q1-03"], `sitting ${sitting}`);
    exclude = drawn.items.map((entry) => entry.question.id);
  }
});

test("official mock Part 6 never draws three-questions items", () => {
  for (const seed of [1, 2, 3, 8, 15]) {
    const drawn = drawExam(bank, { blueprint: EXAM_BLUEPRINTS.standard, seed, exclude: [] });
    const part6 = drawn.items.filter((entry) => entry.part === 6);
    assert.equal(part6.length, 3);
    assert.equal(part6.every((entry) => entry.question.subtype === "speech-act"), true);
    assert.equal(part6.some((entry) => entry.question.practice_only), false);
    const registers = new Set(part6.map((entry) => entry.question.register));
    assert.equal(registers.has("casual"), true);
    assert.equal(registers.has("polite"), true);
    assert.equal(registers.has("honorific"), true);
  }
});

test("exam runner does not import the comment model", () => {
  const source = readFileSync(new URL("./exam.js", import.meta.url), "utf8");
  assert.equal(source.includes("commentOnAnswer"), false);
  assert.equal(source.includes("ai.js"), false);
});

test("examAudioKey format", () => {
  assert.equal(examAudioKey("exam-1", "Q3-01"), "exam:exam-1:Q3-01");
});