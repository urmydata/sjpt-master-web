/**
 * Vocabulary screens: list, detail, and study modes.
 */

import { loadQuestions } from "../content.js";
import { speakJapanese } from "../speech.js";
import { loadState, saveState } from "../store.js";
import {
  VOCAB_DECKS,
  deckLabel,
  filterVocabulary,
  loadVocabulary,
} from "../vocabulary.js";
import { matchVocabulary } from "../vocabulary-match.js";
import {
  gradeVocabularyCard,
  todayVocabulary,
  weakVocabulary,
} from "../vocabulary-review.js";
import { h } from "./dom.js";

let vocabularyPromise = null;
let liveSession = null;

export function vocabularyCatalog() {
  if (!vocabularyPromise) vocabularyPromise = loadVocabulary();
  return vocabularyPromise;
}

export function disposeVocabSession() {
  liveSession?.dispose?.();
  liveSession = null;
}

function vocabQuery(hash) {
  const q = String(hash || "").split("?")[1] || "";
  return Object.fromEntries(new URLSearchParams(q));
}

function persist(mutator) {
  const state = loadState();
  mutator(state);
  return saveState(state);
}

function rememberSegment(segment) {
  persist((state) => {
    state.vocabulary.settings.last_segment = segment;
  });
}

export function studySegmentBar(active) {
  return h("div", { class: "segment", role: "tablist", "aria-label": "표현과 단어" }, [
    h("a", {
      href: "#/expr",
      role: "tab",
      "aria-selected": active === "expr" ? "true" : "false",
      class: active === "expr" ? "segment-btn is-active" : "segment-btn",
      onclick: () => rememberSegment("expr"),
    }, ["표현"]),
    h("a", {
      href: "#/vocab",
      role: "tab",
      "aria-selected": active === "vocab" ? "true" : "false",
      class: active === "vocab" ? "segment-btn is-active" : "segment-btn",
      onclick: () => rememberSegment("vocab"),
    }, ["단어"]),
  ]);
}

/**
 * @param {{ name: string, id?: string }} route
 */
export async function renderVocabularyScreen(route) {
  rememberSegment("vocab");
  if (route.name === "vocab-detail") return renderVocabDetail(route.id);
  if (route.name === "vocab-drill") return renderVocabDrill(route);
  if (route.name === "vocab-today") return renderVocabToday();
  return renderVocabList();
}

async function renderVocabList() {
  const screen = h("section", { "data-screen": "vocab-list" }, [
    studySegmentBar("vocab"),
    h("h2", {}, ["단어"]),
    h("p", { class: "muted" }, ["단어 목록을 불러오는 중…"]),
  ]);
  try {
    const [words, state] = await Promise.all([vocabularyCatalog(), Promise.resolve(loadState())]);
    const q = vocabQuery(location.hash);
    const filter = {
      deck: q.deck ?? "all",
      part: q.part ?? "all",
      register: q.register ?? "all",
      level: q.level ?? "all",
      status: q.status ?? "all",
    };
    const list = filterVocabulary(words, filter, state.vocabulary.cards);
    const today = todayVocabulary(state.vocabulary, words);
    const deckGroups = VOCAB_DECKS.map(([deckId, deckName]) => {
      const deckWords = list.filter((word) => word.deck === deckId);
      if (!deckWords.length) return null;
      return h("details", { class: "vocab-deck-fold" }, [
        h("summary", { class: "vocab-deck-fold__summary" }, [
          h("span", {}, [`${deckId} ${deckName}`]),
          h("span", { class: "muted" }, [`${deckWords.length}개`]),
        ]),
        h("ul", { class: "q-list" }, deckWords.map((word) => vocabRow(word, state))),
      ]);
    }).filter(Boolean);
    screen.replaceChildren(
      studySegmentBar("vocab"),
      h("h2", {}, ["단어"]),
      h("p", { class: "muted" }, ["한국어 뜻을 보고 일본어로 말하는 연습입니다. 하루 새 단어는 기본 10개입니다."]),
      h("section", { class: "card" }, [
        h("h3", {}, ["오늘의 단어"]),
        h("p", {}, [`복습과 새 단어 ${today.length}장`]),
        h("a", { class: "button vocab-primary-cta", href: "#/vocab/today" }, ["오늘 학습 시작"]),
        h("div", { class: "vocab-mode-grid" }, [
          h("a", { class: "button secondary", href: "#/vocab/drill?mode=flash" }, ["플래시카드"]),
          h("a", { class: "button secondary", href: "#/vocab/drill?mode=listen" }, ["듣고 고르기"]),
          h("a", { class: "button secondary", href: "#/vocab/drill?mode=register" }, ["말투 짝"]),
          h("a", { class: "button secondary", href: "#/vocab/drill?mode=number" }, ["숫자·가격 읽기"]),
          h("a", { class: "button secondary", href: "#/vocab?status=weak" }, ["자주 틀리는 단어"]),
        ]),
        dailyNewPicker(state),
      ]),
      h("section", { class: "card" }, [
        h("h3", {}, ["필터"]),
        h("div", { class: "choices choices-wrap" }, [
          choice("#/vocab", "전체", filter.deck === "all"),
          ...VOCAB_DECKS.map(([id, label]) => choice(`#/vocab?deck=${id}`, `${id} ${label}`, filter.deck === id)),
        ]),
        h("p", { class: "muted" }, [`${words.length}개 중 ${list.length}개`]),
      ]),
      list.length
        ? (filter.deck !== "all"
          ? h("ul", { class: "q-list" }, list.map((word) => vocabRow(word, state)))
          : h("div", { class: "vocab-deck-list" }, deckGroups))
        : h("p", { class: "muted" }, ["조건에 맞는 단어가 없습니다."]),
    );
  } catch (error) {
    screen.replaceChildren(
      studySegmentBar("vocab"),
      h("h2", {}, ["단어"]),
      h("p", { class: "alert" }, [error.message || "단어 목록을 읽지 못했습니다."]),
    );
  }
  return screen;
}

function dailyNewPicker(state) {
  return h("label", { class: "field" }, [
    "하루 새 단어",
    h("select", {
      "data-vocab-daily": "1",
      onchange: (event) => {
        persist((next) => {
          next.vocabulary.settings.daily_new = Number(event.target.value) || 10;
        });
      },
    }, [5, 10, 20].map((n) => h("option", {
      value: String(n),
      selected: state.vocabulary.settings.daily_new === n ? true : null,
    }, [String(n)]))),
  ]);
}

function choice(href, label, pressed) {
  return h("a", { class: "choice", href, "aria-pressed": pressed ? "true" : null }, [label]);
}

function vocabRow(word, state) {
  const card = state.vocabulary.cards[word.id];
  const starred = state.vocabulary.starred.includes(word.id);
  return h("li", {}, [
    h("a", { href: `#/vocab/${word.id}` }, [
      h("span", { class: "q-title" }, [
        h("span", { class: "ja", lang: "ja" }, [word.ja]),
        h("span", { class: "muted vocab-row-meta" }, [word.ko, " · ", deckLabel(word.deck)]),
      ]),
      h("span", { class: card?.last === "fail" ? "badge weak" : "badge" }, [
        starred ? "저장" : card ? `${card.box}상자` : "새 단어",
      ]),
    ]),
  ]);
}

async function renderVocabDetail(id) {
  const screen = h("section", { "data-screen": "vocab-detail" }, [h("p", { class: "muted" }, ["불러오는 중…"])]);
  const [words, bank, state] = await Promise.all([
    vocabularyCatalog(),
    loadQuestions().catch(() => []),
    Promise.resolve(loadState()),
  ]);
  const word = words.find((item) => item.id === id);
  if (!word) {
    screen.replaceChildren(h("p", { class: "alert" }, ["없는 단어입니다."]), h("a", { href: "#/vocab" }, ["목록"]));
    return screen;
  }
  const starred = state.vocabulary.starred.includes(word.id);
  const questions = (word.questions || [])
    .map((qid) => bank.find((item) => item.id === qid))
    .filter(Boolean);
  screen.replaceChildren(
    studySegmentBar("vocab"),
    h("p", { class: "back" }, [h("a", { href: "#/vocab" }, ["단어 목록"])]),
    h("h2", { class: "ja", lang: "ja" }, [word.ja]),
    h("p", { class: "muted" }, [word.reading]),
    h("p", {}, [word.ko]),
    h("p", { class: "meta" }, [`${deckLabel(word.deck)} · ${word.level} · ${word.pos}`]),
    word.note ? h("p", { class: "muted" }, [word.note]) : null,
    h("p", { class: "ja", lang: "ja" }, [word.example?.ja || ""]),
    h("p", { class: "ko" }, [word.example?.ko || ""]),
    h("div", { class: "exam-actions" }, [
      h("button", {
        type: "button",
        onclick: () => speakJapanese(String(word.reading || word.ja).replace(/\s+/g, ""), loadState().profile.tts_rate),
      }, ["듣기"]),
      h("button", {
        type: "button",
        class: "secondary",
        onclick: () => {
          persist((next) => {
            const set = new Set(next.vocabulary.starred);
            if (set.has(word.id)) set.delete(word.id);
            else set.add(word.id);
            next.vocabulary.starred = [...set];
          });
          location.reload();
        },
      }, [starred ? "단어장에서 빼기" : "단어장에 추가"]),
      h("a", { class: "button secondary", href: `#/vocab/drill?mode=recall&focus=${word.id}` }, ["이 단어 말하기"]),
    ]),
    questions.length
      ? h("section", { class: "card" }, [
        h("h3", {}, ["이 단어가 나오는 문항"]),
        h("ul", {}, questions.map((question) => h("li", {}, [
          h("a", { href: `#/practice/${question.id}` }, [`${question.id} ${question.title}`]),
        ]))),
      ])
      : null,
    (word.related_expressions || []).length
      ? h("section", { class: "card" }, [
        h("h3", {}, ["관련 표현"]),
        h("ul", {}, word.related_expressions.map((eid) => h("li", {}, [
          h("a", { href: `#/expr/${eid}` }, [eid]),
        ]))),
      ])
      : null,
  );
  return screen;
}

async function renderVocabToday() {
  const words = await vocabularyCatalog();
  const state = loadState();
  const today = todayVocabulary(state.vocabulary, words);
  if (!today.length) {
    return h("section", { "data-screen": "vocab-today" }, [
      studySegmentBar("vocab"),
      h("h2", {}, ["오늘의 단어"]),
      h("p", {}, ["오늘 할 단어가 없습니다."]),
      h("a", { class: "button", href: "#/vocab" }, ["단어 목록"]),
    ]);
  }
  return mountStudy(today, { mode: "recall", title: "오늘의 단어", wrapUp: true });
}

async function renderVocabDrill(route) {
  const words = await vocabularyCatalog();
  const state = loadState();
  const q = vocabQuery(location.hash);
  const mode = q.mode || "recall";
  let pool = words;
  if (q.focus) pool = words.filter((word) => word.id === q.focus);
  else if (mode === "register") pool = words.filter((word) => word.deck === "H");
  else if (mode === "number") pool = words.filter((word) => word.deck === "A");
  else if (q.status === "weak" || mode === "weak") pool = weakVocabulary(state.vocabulary, words);
  else pool = todayVocabulary(state.vocabulary, words);
  if (!pool.length) pool = words.slice(0, 10);
  const titles = {
    recall: "한→일 발화 회상",
    flash: "플래시카드",
    listen: "듣고 고르기",
    register: "말투 짝 말하기",
    number: "숫자·가격 읽기",
    weak: "자주 틀리는 단어",
  };
  return mountStudy(pool.slice(0, 20), { mode, title: titles[mode] || "단어 연습", wrapUp: mode === "recall" });
}

function mountStudy(items, options) {
  const screen = h("section", {
    "data-screen": options.title === "오늘의 단어" ? "vocab-today" : "vocab-drill",
    class: "vocab-drill",
  });
  const state0 = loadState();
  let index = 0;
  let phase = "idle";
  let heard = "";
  let revealed = false;
  let prepLeft = 2;
  let answerLeft = 5;
  let timer = null;
  let recognition = null;
  let answerStarted = false;
  const learned = [];

  function current() {
    return items[index];
  }

  function stopTimer() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  function dispose() {
    stopTimer();
    try { recognition?.abort?.(); } catch { /* ignore */ }
    recognition = null;
  }
  liveSession = { dispose };

  function grade(kind) {
    const word = current();
    persist((state) => {
      state.vocabulary.cards[word.id] = gradeVocabularyCard(state.vocabulary.cards[word.id], kind);
    });
    if (kind === "pass") learned.push(word);
    revealed = true;
    phase = "feedback";
    paintCard();
  }

  function next() {
    stopTimer();
    index += 1;
    heard = "";
    revealed = false;
    answerStarted = false;
    if (index >= items.length) {
      phase = options.wrapUp && learned.length ? "wrap" : "done";
    } else {
      phase = "idle";
    }
    paintCard();
  }

  function startRecall() {
    phase = "prep";
    prepLeft = 2;
    paintCard();
    stopTimer();
    timer = setInterval(() => {
      prepLeft -= 1;
      if (prepLeft <= 0) {
        stopTimer();
        beginAnswer();
      } else paintCard();
    }, 1000);
  }

  function beginAnswer() {
    phase = "answer";
    answerLeft = 5;
    answerStarted = false;
    paintCard();
    const profile = loadState().profile;
    if (profile.text_input_mode) {
      startAnswerClock();
      return;
    }
    const Rec = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
    if (!Rec) {
      startAnswerClock();
      return;
    }
    recognition = new Rec();
    recognition.lang = "ja-JP";
    recognition.interimResults = true;
    recognition.onstart = () => {
      if (!answerStarted) startAnswerClock();
    };
    recognition.onresult = (event) => {
      const last = event.results[event.results.length - 1];
      heard = last?.[0]?.transcript || heard;
      paintCard();
    };
    recognition.onerror = () => {
      if (!answerStarted) startAnswerClock();
    };
    try {
      recognition.start();
    } catch {
      startAnswerClock();
    }
    setTimeout(() => {
      if (!answerStarted && phase === "answer") startAnswerClock();
    }, 2500);
  }

  function startAnswerClock() {
    if (answerStarted) return;
    answerStarted = true;
    stopTimer();
    timer = setInterval(() => {
      answerLeft -= 1;
      if (answerLeft <= 0) {
        stopTimer();
        try { recognition?.stop?.(); } catch { /* ignore */ }
        finishAnswer();
      } else paintCard();
    }, 1000);
  }

  function finishAnswer() {
    const word = current();
    const result = matchVocabulary(heard, word);
    revealed = true;
    phase = "feedback";
    screen.dataset.auto = result.pass ? "pass" : "fail";
    paintCard();
  }

  function paintCard() {
    const word = current();
    const profile = loadState().profile;
    if (phase === "done") {
      screen.replaceChildren(
        studySegmentBar("vocab"),
        h("h2", {}, [options.title]),
        h("p", {}, ["이번 단어 학습을 마쳤습니다."]),
        h("a", { class: "button", href: "#/vocab" }, ["단어 목록"]),
      );
      return;
    }
    if (phase === "wrap") {
      const prompts = learned.slice(0, 5);
      screen.replaceChildren(
        studySegmentBar("vocab"),
        h("h2", {}, ["한 문장으로 말하기"]),
        h("p", { class: "muted" }, ["방금 익힌 단어로 짧은 문장을 말해 보세요."]),
        h("ol", {}, prompts.map((item) => h("li", {}, [`${item.ko} → ${item.ja}`]))),
        h("a", { class: "button", href: "#/vocab" }, ["마치기"]),
      );
      return;
    }
    if (!word) return;

    const prompt = promptFor(word, options.mode, revealed);
    const gradeRow = revealed
      ? h("div", { class: "vocab-grade", "data-vocab-grade": "1" }, [
        h("button", { type: "button", onclick: () => grade("pass") }, ["맞음"]),
        h("button", { type: "button", class: "secondary", onclick: () => grade("unsure") }, ["아리송"]),
        h("button", { type: "button", class: "secondary", onclick: () => grade("fail") }, ["틀림"]),
      ])
      : null;

    const body = [
      studySegmentBar("vocab"),
      h("h2", {}, [options.title]),
      h("p", { class: "muted" }, [`${index + 1}/${items.length}`]),
      h("section", { class: "card vocab-card" }, [
        prompt,
        phase === "prep" ? h("p", { class: "exam-clock" }, [`준비 ${prepLeft}`]) : null,
        phase === "answer" ? h("p", { class: "exam-clock" }, [answerStarted ? `말하기 ${answerLeft}` : "마이크 준비 중"]) : null,
        heard ? h("p", { class: "transcript", lang: "ja" }, [heard]) : null,
        revealed ? backSide(word, profile) : null,
        options.mode === "listen" && !revealed ? listenChoices(word, items) : null,
        options.mode === "flash" && !revealed
          ? h("button", { type: "button", onclick: () => { revealed = true; phase = "feedback"; paintCard(); } }, ["뒤집기"])
          : null,
        phase === "idle" && options.mode !== "flash" && options.mode !== "listen"
          ? h("div", { class: "vocab-start-row" }, [
            h("button", { type: "button", "data-vocab-start": "1", onclick: () => startRecall() }, ["시작"]),
            h("button", {
              type: "button",
              class: "secondary",
              "data-vocab-reveal": "1",
              onclick: () => {
                revealed = true;
                phase = "feedback";
                paintCard();
              },
            }, ["정답 보기"]),
          ])
          : null,
        phase === "idle" && options.mode === "listen"
          ? h("button", {
            type: "button",
            onclick: () => speakJapanese(String(word.reading || word.ja).replace(/\s+/g, ""), profile.tts_rate),
          }, ["듣기"])
          : null,
        profile.text_input_mode && phase === "answer"
          ? textAnswer()
          : null,
      ]),
      gradeRow,
      revealed
        ? h("button", { type: "button", class: "button vocab-next-cta", onclick: () => next() }, ["다음"])
        : null,
    ];
    screen.replaceChildren(...body.filter(Boolean));
  }

  function textAnswer() {
    const input = h("input", { type: "text", "data-vocab-text": "1", lang: "ja" });
    return h("div", { class: "row" }, [
      input,
      h("button", {
        type: "button",
        onclick: () => {
          heard = input.value;
          finishAnswer();
        },
      }, ["확인"]),
    ]);
  }

  function listenChoices(word, pool) {
    const others = pool.filter((item) => item.id !== word.id).slice(0, 3);
    const choices = [word, ...others].sort((a, b) => a.id.localeCompare(b.id));
    return h("div", { class: "choices" }, choices.map((item) => h("button", {
      type: "button",
      class: "choice",
      onclick: () => {
        heard = item.ko;
        revealed = true;
        phase = "feedback";
        paintCard();
      },
    }, [item.ko])));
  }

  paintCard();
  return screen;
}

function promptFor(word, mode, revealed) {
  if (mode === "number") {
    const arabic = (word.accept || []).find((item) => /[0-9]/.test(item)) || word.ja;
    return h("p", { class: "vocab-prompt" }, [revealed ? word.ja : arabic]);
  }
  if (mode === "register") {
    const cue = word.register === "casual" ? "친구에게" : word.register === "honorific" ? "부장님께" : "점원에게";
    return h("div", {}, [
      h("p", { class: "muted" }, [cue]),
      h("p", { class: "vocab-prompt" }, [word.ko]),
    ]);
  }
  if (mode === "flash") {
    return h("p", { class: "vocab-prompt" }, [revealed ? word.ja : word.ko]);
  }
  if (mode === "listen") {
    return h("p", { class: "vocab-prompt" }, ["들은 말의 뜻을 고르세요."]);
  }
  return h("p", { class: "vocab-prompt" }, [word.ko]);
}

function backSide(word, profile) {
  const reading = String(word.reading || "").trim();
  const jaNorm = String(word.ja || "").replace(/\s+/g, "");
  const readingNorm = reading.replace(/\s+/g, "");
  const showReading = reading && profile.furigana_enabled !== false && readingNorm !== jaNorm;
  return h("div", { class: "vocab-back" }, [
    h("p", { class: "ja", lang: "ja" }, [word.ja]),
    showReading ? h("p", { class: "muted" }, [reading]) : null,
    word.example?.ja ? h("p", { class: "ja", lang: "ja" }, [word.example.ja]) : null,
    word.example?.ko ? h("p", { class: "ko" }, [word.example.ko]) : null,
    h("div", { class: "vocab-back-actions" }, [
      h("button", {
        type: "button",
        class: "secondary",
        onclick: () => speakJapanese(String(word.reading || word.ja).replace(/\s+/g, ""), profile.tts_rate),
      }, ["듣기"]),
      h("a", { href: `#/vocab/${word.id}` }, ["단어 상세"]),
    ]),
  ]);
}
