/**
 * Mock exam runner. Sequences practice sessions, grades, and store writes.
 * Does not import js/ui.js. See docs/MOCK_EXAM_PLAN.md.
 */

import { createPracticeSession } from "./practice.js";
import { gradeAnswer } from "./grader.js";
import { examSummary } from "./exam-score.js";
import { examAudioKey, patchExam, saveRecording } from "./store.js";

const PART_INTRO_MS = 2000;

/**
 * @param {object} input
 */
export function createExamRecord(input) {
  const now = Number(input.started_at) || Date.now();
  const id = input.id ?? `exam-${now}`;
  const blueprint = input.blueprint ?? {};
  const questionIds = Array.isArray(input.question_ids) ? [...input.question_ids] : [];
  return {
    id,
    mode: input.mode ?? "standard",
    status: input.status ?? "running",
    started_at: now,
    finished_at: input.finished_at ?? null,
    level_filter: input.level_filter ?? null,
    seed: Number(input.seed) || now,
    blueprint: { ...blueprint },
    question_ids: questionIds,
    cursor: Number(input.cursor) || 0,
    items: Array.isArray(input.items) ? input.items.map(cloneExamItem) : [],
    summary: input.summary ?? null,
    bank_version: input.bank_version ?? 2,
    draw_report: input.draw_report ?? null,
  };
}

/**
 * @param {object} question
 * @param {object} [meta]
 */
export function emptyExamItem(question, meta = {}) {
  return {
    question_id: question.id,
    part: question.part,
    level: question.level,
    borrowed: Boolean(meta.borrowed),
    started: false,
    interrupted: false,
    backgrounded: false,
    transcript: "",
    elapsed_ms: 0,
    grade: null,
    audio_id: null,
    part4_marks: null,
    ai: null,
  };
}

/**
 * @param {object} exam persisted exam
 * @param {Map<string, object>} questionsById
 * @param {object} deps
 */
export function createExamRun(exam, questionsById, deps = {}) {
  const createSession = deps.createSession ?? createPracticeSession;
  const grade = deps.grade ?? gradeAnswer;
  const patch = deps.patchExam ?? defaultPatch;
  const saveAudio = deps.saveRecording ?? saveRecording;
  const loadState = deps.loadState;
  const saveState = deps.saveState;
  const now = deps.now ?? (() => Date.now());
  const schedule = deps.schedule ?? ((fn, ms = 0) => setTimeout(fn, ms));
  const cancel = deps.cancel ?? clearTimeout;
  const onExamChange = deps.onExamChange ?? (() => {});
  const onPhase = deps.onPhase ?? (() => {});
  const isHidden = deps.isHidden ?? (() => false);

  let current = createExamRecord(exam);
  let session = null;
  let disposed = false;
  let introTimer = null;
  let abandonRequested = false;
  let running = false;

  const examClock = {
    now: deps.clockNow ?? (() => performance.now()),
    schedule: deps.clockSchedule ?? deps.schedule ?? defaultExamSchedule,
    cancel: deps.clockCancel ?? deps.cancel ?? clearTimeout,
  };

  function persist(patchBody) {
    if (loadState && saveState) {
      const state = loadState();
      const nextState = patch(state, current.id, patchBody, deps.storage);
      current =
        nextState.exams?.find((row) => row.id === current.id) ?? { ...current, ...patchBody };
    } else {
      current = { ...current, ...patchBody };
    }
    onExamChange(current);
    return current;
  }

  function questionAt(index) {
    const id = current.question_ids[index];
    return id ? questionsById.get(id) ?? null : null;
  }

  function recomputeSummary(items) {
    return examSummary({ ...current, items });
  }

  function gradeAttempt(attempt, itemIndex) {
    const gradeResult = grade(attempt);
    const items = current.items.map((row, i) => {
      if (i !== itemIndex) return row;
      return {
        ...row,
        transcript: attempt.transcript ?? "",
        elapsed_ms: attempt.elapsedMs ?? 0,
        grade: gradeResult,
        part4_marks: attempt.part4Marks ?? null,
        interrupted: row.interrupted || false,
        backgrounded: row.backgrounded || isHidden(),
      };
    });
    const summary = recomputeSummary(items);
    return { items, summary, gradeResult };
  }

  async function saveItemAudio(questionId, blob) {
    if (!blob) return null;
    const key = examAudioKey(current.id, questionId);
    await saveAudio(key, blob);
    return key;
  }

  async function finishItem(itemIndex, attempt) {
    const { items, summary } = gradeAttempt(attempt, itemIndex);
    let audioId = items[itemIndex].audio_id;
    if (session?.getState?.().recording instanceof Blob) {
      audioId =
        (await saveItemAudio(items[itemIndex].question_id, session.getState().recording)) ?? audioId;
      items[itemIndex] = { ...items[itemIndex], audio_id: audioId };
    }
    persist({
      items,
      summary,
      cursor: itemIndex + 1,
    });
    disposeSession();
    return items[itemIndex];
  }

  function disposeSession() {
    session?.dispose?.();
    session = null;
    if (introTimer != null) {
      cancel(introTimer);
      introTimer = null;
    }
  }

  function publishPhase(phase, extra = {}) {
    try {
      onPhase({ phase, exam: current, ...extra });
    } catch {
      /* a view error must not stop the sitting */
    }
  }

  function waitPartIntro(index) {
    const question = questionAt(index);
    publishPhase("part-intro", { index, question, part: question?.part ?? null });
    return new Promise((resolve) => {
      introTimer = schedule(() => {
        introTimer = null;
        resolve();
      }, PART_INTRO_MS);
    });
  }

  function isFirstInPart(index) {
    if (index <= 0) return true;
    const cur = questionAt(index);
    const prev = questionAt(index - 1);
    return cur && prev && cur.part !== prev.part;
  }

  async function gradeInterruptedPlaceholder(index) {
    const row = current.items[index];
    const question = questionsById.get(row.question_id);
    if (!question || row.grade) return;
    const attempt = {
      question,
      transcript: "",
      elapsedMs: question.timing?.answer_sec ? question.timing.answer_sec * 1000 : 0,
      answerLimitSec: question.timing?.answer_sec ?? 0,
      silence: { longPauses: 0, pauseMs: [] },
      fillers: [],
      audio: null,
      part4Marks: null,
    };
    const items = [...current.items];
    items[index] = {
      ...row,
      interrupted: true,
      transcript: "",
      grade: grade(attempt),
    };
    const summary = recomputeSummary(items);
    const nextCursor = Math.max(current.cursor, index + 1);
    persist({ items, summary, cursor: nextCursor });
    current = { ...current, items, cursor: nextCursor };
  }

  async function runFromCursor() {
    if (disposed || running) return current;
    running = true;
    abandonRequested = false;

    try {
      for (let index = current.cursor; index < current.question_ids.length; index += 1) {
        if (abandonRequested) break;

        let row = current.items[index];
        if (!row) {
          const question = questionAt(index);
          if (!question) continue;
          row = emptyExamItem(question, { borrowed: false });
          const items = [...current.items];
          items[index] = row;
          persist({ items });
        }

        if (row.started && !row.grade) {
          await gradeInterruptedPlaceholder(index);
          row = current.items[index];
        }

        if (row.grade) continue;

        const question = questionAt(index);
        if (!question) continue;

        if (isFirstInPart(index)) {
          await waitPartIntro(index);
          if (abandonRequested) break;
        }

        const placeholder = { ...emptyExamItem(question, { borrowed: row.borrowed }), ...row, started: true };
        const items = [...current.items];
        while (items.length <= index) items.push(null);
        items[index] = placeholder;
        persist({ items, cursor: index });

        session = createSession(question, {
          mount: false,
          allowSkipPrep: false,
          skipPrepPhase: false,
          ttsRate: 1,
          warmup: () => {},
          now: examClock.now,
          schedule: examClock.schedule,
          cancel: examClock.cancel,
          ...deps.sessionOptions,
        });

        let sawHidden = isHidden();
        const unsub = session.subscribe((sessionState) => {
          if (isHidden()) sawHidden = true;
          const phase = sessionState?.phase || "listening";
          publishPhase(phase, {
            index,
            question,
            sessionState,
            live: phase === "preparing" || phase === "recording" || phase === "listening",
          });
        });

        const attempt = await session.start();
        unsub();

        if (abandonRequested) {
          const active = session;
          if (active?.getState?.().phase === "recording" && attempt) {
            await finishItem(index, attempt);
          } else {
            disposeSession();
          }
          break;
        }

        if (!attempt) continue;

        const patchRow = { backgrounded: row.backgrounded || sawHidden };
        const patchedItems = current.items.map((item, i) =>
          i === index ? { ...item, ...patchRow } : item,
        );
        persist({ items: patchedItems });

        await finishItem(index, attempt);
      }

      if (!abandonRequested && current.cursor >= current.question_ids.length) {
        persist({
          status: "completed",
          finished_at: now(),
          summary: recomputeSummary(current.items),
        });
      }
    } finally {
      running = false;
      disposeSession();
    }

    return current;
  }

  async function abandon() {
    abandonRequested = true;
    const active = session;
    if (active) {
      const phase = active.getState().phase;
      const index = current.cursor;
      const attempt = await active.stop();
      disposeSession();
      if (phase === "recording" && attempt) {
        await finishItem(index, attempt);
      }
    }
    persist({
      status: "abandoned",
      finished_at: now(),
      summary: recomputeSummary(current.items),
    });
    return current;
  }

  return {
    get exam() {
      return current;
    },
    getSession() {
      return session;
    },
    runFromCursor,
    abandon,
    dispose() {
      disposed = true;
      abandonRequested = true;
      disposeSession();
    },
  };
}

function defaultPatch(state, id, patch, storage) {
  return patchExam(state, id, patch, storage);
}

function defaultExamSchedule(fn) {
  return setTimeout(() => fn(performance.now()), 100);
}

function cloneExamItem(item) {
  return item && typeof item === "object" ? { ...item } : item;
}