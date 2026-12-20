# M1 contracts

M0 built the question bank, the validator, and a static shell. Three agents implement M1 in parallel against this file. If a JSDoc comment and this file disagree, this file wins.

M1 is not the whole product. Mock exam mode is specified in `docs/MOCK_EXAM_PLAN.md` (M2 section below). There is no service worker and no mobile layout pass. Real images are the WebP files in `assets/img/`. Question ids look like `Q3-01`.

The score is rules-only. `js/ai.js` may comment on an answer. It must not change `total`, `breakdown`, `keywords`, `elements`, or `expected_level`.

## File ownership

Edit only the files in your row. Read the others. Do not reformat a file you do not own.

| Agent | Owns | Job |
| --- | --- | --- |
| A. Practice, timer, speech | `js/speech.js`, `js/timer.js`, `js/practice.js`, `js/speech.test.js`, `js/timer.test.js`, `js/practice.test.js` | Prompt playback, prep/answer timers, Part 4 marks, STT, recording, the `Attempt` object |
| B. Grader and AI | `js/grader.js`, `js/ai.js`, `js/grader.test.js`, `js/ai.test.js` | `gradeAnswer` and a lab-backed comment that does not affect the score |
| C. Screens | `index.html`, `css/style.css`, `js/app.js`, `js/ui.js`, `js/route.js`, `js/store.js`, `js/ui.test.js`, `js/route.test.js`, `js/store.test.js` | Home, select, practice chrome, result, weak-review, radar, backup |

Frozen for all three:

- `content/source/**`, `assets/img/**`, `data/questions.json`
- `tools/**` (generator and validator)
- `lab/**` (the on-device prototype must keep passing `node --test lab/*.test.js`)
- `js/build.js`, `js/content.js`
- `docs/CONTRACTS.md`
- `.github/workflows/**`

`js/timer.test.js` already covers the countdown reducer. `js/grader.test.js` already covers the level bands and the weight totals. `js/store.test.js` already covers backup and the weak-review rule. Extend those tests. Do not delete the cases that are there.

New local imports in a page or module use a cache-busting query, the same way the lab does:

```js
import { loadQuestions } from "./content.js?v=__BUILD_SHA__";
```

The Pages workflow stamps every non-test `.html`, `.js`, and `.css` file under `index.html`, `css/`, `js/`, and `lab/` that contains the placeholder. You do not edit the workflow to register a new module, as long as the import lives in one of those trees.

## Routes

The shell is a hash router in `js/ui.js`.

| Hash | Screen |
| --- | --- |
| `#/` | Home. All 96 questions, grouped by part and then by level |
| `#/browse/:part/:level` | Same list filtered. `all` is allowed for either piece |
| `#/select` | Part and level choices. Choosing a level stores `profile.selected_level` |
| `#/q/:id` | Question view: Japanese, furigana, Korean, image |
| `#/practice/:id` | Practice. Renders the question and the session state |
| `#/result` | Last result, or the empty state |
| `#/review` | Weak-review box |
| `#/settings` | Furigana, TTS rate, target level, JSON backup |
| `#/expr` | Expression list |
| `#/expr/:id` | Expression detail |
| `#/expr/drill` | Expression drill session |
| `#/expr/result` | Last drill summary |
| `#/expr/review` | Expression Leitner review box |

Keep the footer link to `lab/` and the build line (`빌드` plus `buildLabel()`). User-visible copy stays Korean. Paths stay relative so the site works at `/` and under `/sjpt-master-web/`.

### Expressions

- Drill scoring uses `matchExpression` in `js/expressions-match.js`. `gradeAnswer` is unchanged and the drill never calls it.
- The drill does not call `commentOnAnswer`, `prepareModel`, or `warmUp`, and does not load the on-device model.
- Leitner cards live in `expressions` on `sjpt_user_data_v1`, beside `history`, and are included in JSON backup. Drill audio is not stored.
- `#/q/:id` shows linked expressions only after that question id appears in `history`.
- `#/result` shows `이 표현 연습` buttons from missed elements when `expressionLinks` returns practice hits.

## Question object

`data/questions.json` is `{ "version": 2, "questions": [ ... ] }`. Load it with `loadQuestions()` from `js/content.js`. Do not fetch a second copy by hand. Legacy ids stay (`Q6-01` is opinion in official part 5). New ids are `Q3N-01` … `Q4N-15`.

```js
{
  id: "Q3-01",          // legacy string; digit is legacy_part, not official part
  part: 6,              // official SJPT part 1–7
  legacy_part: 3,       // 1–6 for Q1–Q6 items; null for Q3N/Q4N
  task: "situation",    // intro | picture-fact | dialogue | explain | opinion | situation | story
  subtype: "speech-act", // situation only: speech-act | three-questions
  register: "polite",   // polite | casual | honorific (dialogue sets this)
  level: "초급",
  category: "거절",
  title: "친구의 약속 제안 거절",
  timing: { prep_sec: 30, answer_sec: 40 },
  image: null,          // part 2, part 3 (Q3N), and part 7 story: assets/img/{id}.webp; other dialogue: null
  interlocutor: null,   // dialogue: Korean label of the speaker
  expected_act: null,   // dialogue: 수락 | 거절 | …
  question: {
    ja: "お名前は 何ですか。",             // readings removed, learner spaces kept
    ja_furigana: [                         // rebuilds `ja` when texts are joined
      { text: "お" },
      { text: "名前", reading: "なまえ" },
      { text: "は " },
      { text: "何", reading: "なん" },
      { text: "ですか。" }
    ],
    ja_tts: "お名前は何ですか。",          // `ja` with whitespace removed. Feed this to TTS.
    ko_pron: "오나마에와 난데스까?",
    ko: "이름은 무엇입니까?"
  },
  hints: [
    { step: 1, kind: "키워드", text: "이름, 입니다" },
    { step: 2, kind: "핵심 구문", text: "~と申します (~토 모우시마스)" },
    { step: 3, kind: "첫 문장", text: "私は… [저는…]" }
  ],
  grading: {
    keyword_groups: [
      { source: "名前", matchers: [{ kind: "text", value: "名前" }] },
      {
        source: "と申します / です",
        matchers: [
          { kind: "text", value: "と申します" },
          { kind: "text", value: "です" }
        ]
      },
      { source: "場所名", matchers: [{ kind: "@place" }] },
      { source: "作品名/ジャンル", matchers: [{ kind: "@work" }, { kind: "text", value: "ジャンル" }] },
      { source: "季節名(春/秋など)", matchers: [{ kind: "@season", examples: ["春", "秋"] }] },
      { source: "[기간]", matchers: [{ kind: "@time", label: "기간" }] },
      { source: "理由(~から)", matchers: [{ kind: "pattern", value: "~から", regex: "[\\s\\S]{0,80}から", label: "理由" }] }
    ],
    patterns: {
      text: "~と申します / ~といいます",
      alternatives: [
        { text: "~と申します", regex: "[\\s\\S]{0,80}と申します" },
        { text: "~といいます", regex: "[\\s\\S]{0,80}といいます" }
      ]
    },
    syllables: { min: 10, max: 20 }
  },
  answers: {
    standard: { ja: "...", ko: "..." },
    advanced: { ja: "...", ko: "..." }
  },
  visual: null,         // picture-fact: { elements: [{ label, text }] } author notes
  situation: null,      // three-questions: Korean situation
  prompts: null,        // three-questions: [guide, guide, guide]
  panels: null,         // story: [{ index: 1–4, label, text }]
  connectors: null      // story: { text, steps: [{ options: [{ ja, ko }] }] }
}
```

Official timings are in `PART_META` / `PART_TIMING` (7 parts). `js/bank-map.js` maps legacy ids to stored `part` when normalizing backups (`schema: 2` on `sjpt_user_data_v1`).

A keyword group is an OR. `kind: "text"` is a literal synonym. `kind: "pattern"` is a regex from `~` / `[slot]` wildcards of at most 80 characters (`PATTERN_WILDCARD` in the generator). Kinds that start with `@` are open slots:

| Kind | Source tokens |
| --- | --- |
| `@place` | 場所名, 地名, 店名, 場所 |
| `@work` | 作品名 |
| `@time` | 時間, 何時, 期間, `[기간]` |
| `@season` | 季節名 |
| `@transport` | 交通手段 |
| `@action` | 行動 |
| `@moment` | 瞬間 |
| `@choice` | 選択 |
| `@date` | 候補日 |

`examples`, when present, are acceptable literals for that slot. The validator treats every `@` matcher as covered, because the printed model answers use words like `ソウル` instead of the label `場所名`. The grader must not do that. An empty transcript does not fill a slot.

## Agent A — practice, timer, speech

`createPracticeSession(question)` in `js/practice.js` is the only object the screen talks to.

State fields the screen already reads:

- `questionId`, `phase`, `mic` (`unknown` | `prompt` | `granted` | `denied` | `unsupported`)
- `micHelp` (empty, or the Korean how-to)
- `timing`, `transcript`, `recording` (a `Blob` or null)

Methods:

- `subscribe(listener)` returns an unsubscribe function. The listener is called immediately.
- `checkMic()` prompts when the permission is still `prompt`.
- `start()` runs the flow below.
- `stop()` ends capture and the timer.
- `finish()` returns an `Attempt`, or `null` if the learner has not answered.
- `dispose()` drops listeners.

Flow inside `start()`:

1. `idle`
2. `listening` — `speakJapanese(question.question.ja_tts, rate)` from the profile (`0.75`, `1`, or `1.2`). Voice order stays `Google 日本語`, then `Kyoko`, then `Ichiro`, then any `ja-JP`.
3. `preparing` — only when `prep_sec > 0`. Use `createCountdown` / `advanceTimer`.
4. `recording` — beep at 880Hz when the answer starts and when it ends. No mid-answer mark beeps.
5. `done` — `finish()` can return the attempt.

`js/speech.js` exports that must keep their names: `micDeniedHelp`, `MicDeniedError`, `queryMicPermission`, `openMicrophone`, `pickJapaneseVoice`, `speakJapanese`, `stopSpeaking`, `startCapture`, `playBlob`.

`startCapture({ stream, onTranscript, onLevel })` replaces the stub. Run `SpeechRecognition` (`ja-JP`, `interimResults: true`) and `MediaRecorder` on the same stream. `onTranscript({ text, interim })` fires for partial and final text. `onLevel({ rms, at })` fires from an `AnalyserNode` so the grader can count silences of 2.5 seconds or more. If recognition ends early on Android Chrome while the answer timer is still running, start it again. `stop()` resolves `{ blob, elapsedMs, levels }`.

When `mic` is `denied`, the screen shows `micHelp` from `micDeniedHelp()` (the Chrome lock-icon steps). When `mic` is `unsupported` because the machine has no microphone, `micHelp` comes from `micUnavailableHelp()` instead. Do not swap those two strings.

`Attempt` (the argument to `gradeAnswer`):

```js
{
  question,                 // the question object
  transcript,               // final Japanese text, "" if nothing was heard
  elapsedMs,                // time actually spent in the answer phase
  answerLimitSec,           // question.timing.answer_sec
  silence: { longPauses, pauseMs }, // pauses of at least 2500ms
  fillers,                  // interim tokens such as えーと, あのー, まあ
  audio: { durationMs } | null,
  part4Marks: null
}
```

Agent A does not write `localStorage` and does not call `gradeAnswer`.

## Agent B — grader and AI

`gradeAnswer(attempt)` is rules-only and synchronous. It never calls WebLLM. Version 2 is current; `grade_version: 2` is stored on new history rows. Rows with the legacy breakdown keys (`keywords`, `amount`, `fluency`, `completion`) and no `grade_version` render as version 1. `expectedLevel(total)` remains in the file for version 1 rows (`예상 등급 (참고용)`, five bands).

On screen the practice score is labelled `앱 연습 배점`. Pronunciation is not a slice; skill row shows `측정 불가`.

`SCORE_WEIGHTS` is `{ task: 35, grammar: 20, vocab: 15, fluency: 30 }`.

```js
{
  grade_version: 2,
  total,                         // 0–100
  breakdown: { task, grammar, vocab, fluency },
  validity: "missing" | "invalid" | "uncertain" | "ok",
  validity_label: "과제 불성립" | "질문 주제와 연결되는 내용이 보이지 않아요…" | null,
  keywords: { matched, missed },
  elements: { covered, missed },
  expected_level: {
    label: "예상 레벨",
    level: 4,                    // 1–10 after caps
    band: "Lv4",
    capped_from: 10,
    cap_reason: "question_level" | "part" | "validity" | "validity_uncertain" | null
  },
  skills: {
    grammar: { points, max: 20, mark: "상"|"중"|"하" },
    vocab: { points, max: 15, mark },
    pronunciation: { points: null, max: null, mark: null, label: "측정 불가" },
    fluency: { points, max: 30, mark }
  },
  grammar_source: "kuromoji" | "endings",
  vocab_source: "kuromoji" | "surface",
  grammar_warning: string | null,
  source: "rules"
}
```

### Validity (runs before totals)

- `missing`: empty transcript. All slices 0. Level 1. `cap_reason` `validity`.
- `invalid`: too short without a topic anchor, clearly off-topic (foreign-topic anchor), or required task element missed after an anchor. `task` is 0; fluency amount term is 0; other fluency terms still score. Level capped at 2. Screen shows `과제 불성립`. Fluency skill mark cannot be `상`.
- `uncertain`: no topic anchor and no strong foreign-topic signal (intro / opinion / speech-act soft gate). Grammar, vocab, and fluency score normally; `task` is partial (matched keywords/elements only). Soft level cap at question band − 1. Screen shows the uncertain note.
- `ok`: topic anchor hit and task validity passes.

Topic gates match `docs/SEVEN_PART_PLAN.md` section 3 (intro keywords, picture fact, dialogue `expected_act`, explain topic, opinion keywords, situation variants, story panel count).

### Practice slices

| Slice | Max | Notes |
| --- | --- | --- |
| task | 35 | Keywords 20, pattern 5 (fold 5 into keywords when no pattern), elements 10 |
| grammar | 20 | kuromoji findings 12 −3 each (skip `filler`; skip `politeness` on `casual` unless message contains `섞여`) + completion 8 |
| vocab | 15 | Warm: standard-answer lemma coverage 9 + variety 6. Cold: keyword ratio × 9 + kanji/katakana variety |
| fluency | 30 | Amount `scoreAmount × 14/30` (0 unless `ok` or `uncertain`), rate 8 (3.5–5.5 mora/s), pauses 5, fillers 3 |

Level: `levelFromPracticeScore(total)` then `min` with question cap (초급 4, 중급 8, 상급 10), part caps (1→4 … 7→9), validity cap.

Skill marks: slice ratio — `상` ≥ 0.80, `중` ≥ 0.50, else `하`. Caption on the result screen: `문항 기준`.

### Task dispatch (`question.task`)

Elements and validity dispatch on `intro`, `picture-fact`, `dialogue`, `explain`, `opinion`, `situation` (`speech-act` / `three-questions`), `story`. Rubrics match section 3 of `docs/SEVEN_PART_PLAN.md`.

### Keywords, mora, matchers

Same matcher rules as before (text stem hint, `pattern`, `@` slots, kuromoji lemma boost). Keyword groups share 20 points evenly; pattern alternatives add 5 or fold into keywords.

Mora and `scoreAmount` use `grading.syllables` and the ceiling `max(1.6 × max, answer_sec × 5.5)`. The amount term inside fluency uses that curve at weight 14/30.

### Disclaimer

Result and exam report show the Korean disclaimer from `DISCLAIMER_KO` in `js/grader.js`. AI control copy adds: `AI 코멘트는 점수와 레벨을 바꾸지 않습니다.`

### AI comment

`commentOnAnswer({ transcript, question, grade }, options?)` returns:

```js
{
  rewrite: string | null,       // kept only when accepted (LLM path)
  repair: string | null,        // rule-based fixed sentence; null when unchanged
  note: string | null,          // Korean messages joined, or polish note
  accepted: boolean,              // true only for a kept LLM rewrite
  label: string | null,         // `AI 다듬기`, `규칙 수정`, or `발견된 문법 오류 없음`
  findings: { id, kind, span, fix, message }[],
  naturalness: number | null,   // 1–5 from the model when it ran
  source: string,               // `llm`, `rules`, `unavailable`, …
  warnings: string[]
}
```

`findings[].message` is the Korean explanation. The result screen highlights `span` and shows `repair` for the rule path.

- Read `lab/` (kuromoji findings in `lab/analyze.js`, rewrite checks in `lab/llm-output.js`, the worker in `lab/worker.js`). Do not change lab behavior. The lab tests must stay green.
- Call `commentOnAnswer` after every attempt. Kuromoji findings, Korean `message` strings, and `repair` are rules-only and must render even when `profile.ai_enabled` is false.
- Pass `options.llm: false` to skip the on-device model while still returning findings and `repair`. Only the `rewrite` (`AI 다듬기`) path is opt-in.
- `warmTokenizer()` may run inside `commentOnAnswer` when the tokenizer is cold. The shell may also warm it in the background at boot.
- Rules still own the finding. The model only rewrites, and a rewrite is kept only when the lab's validation accepts it.
- Default model remains Qwen3.5-2B (`Qwen3.5-2B-q4f16_1-MLC`, f32 fallback), thinking off.
- Return `accepted: false` and `rewrite: null` when the model is unavailable or the rewrite fails validation. The score on screen is still `grade`.

`createPracticeSession(question, { mount: false })` when the screen renders its own practice chrome. Pass `options.warmup` from `js/ai.js` `warmUp` when `profile.ai_enabled` or the model is already loaded.

## Agent C — screens, results, review, backup

Render `GradeResult` on `#/result` after practice. Show the total, the four breakdown numbers with their maxima, matched and missed keywords, covered and missed elements, and `예상 등급 (참고용)` plus the band. Say that the score came from rules. A failed or pending comment never changes those numbers. Always show rule findings and `repair` when present. When `commentOnAnswer` resolves with `accepted`, show `rewrite` and `note` as `AI 다듬기`.

The practice screen calls `session.start()`, `session.stop()`, and `session.finish()`, then `gradeAnswer`. Store the result with `appendHistory`. Navigate to `#/result`.

A history item:

```js
{
  question_id, part, level, timestamp,   // timestamp: Date.now()
  score,                                  // grade.total
  expected_level,                         // the object from the grade
  breakdown, transcript,
  is_weak                                 // true when score < 70, or the transcript is empty
}
```

`#/review` lists `weakItems(state)` and links each item to `#/q/{id}`. The empty copy can stay. `WEAK_SCORE_BELOW` is 70.

The radar chart is part averages of `history[].score` for parts 1–6. A part with no attempts is 0 and labeled `기록 없음`. Put the chart on the review screen or the home screen. Keep it in `js/ui.js` (or a new file under `js/` that only C imports, and add that file to the ownership row in your PR description).

Backup already round-trips through `exportBackup` / `importBackup` under `sjpt_user_data_v1`. Keep those buttons. Audio blobs, when you store them, go in IndexedDB `sjpt-audio` and stay out of the JSON file.

The question view keeps rendering `ja_furigana` as `<ruby>` when `profile.furigana_enabled` is true, and `question.ja` when it is false. Part 2, part 3 (Q3N), and part 7 show `question.image` when the path is set. The home list is built from `loadQuestions()`, not from a hardcoded set of ids.

When the session reports `mic === "denied"` or `"unsupported"`, show `micHelp` in the alert. Do not hide that box behind the settings page.

## Checks

`node --test` from the repo root runs the lab, the content pipeline, the validator, and the module tests. CI runs that, then `node tools/build-content.mjs --check` and `node tools/validate-content.mjs`. A change to the generator without regenerating `data/questions.json` fails CI.

## M2 — mock exam

Screens and the engine follow `docs/SEVEN_PART_PLAN.md` for the paper, the clocks, and the level. Ceremony (one sitting, no pause, resume, rules score, model off until the learner asks) stays as `docs/MOCK_EXAM_PLAN.md` describes it. Files: `js/exam-blueprint.js`, `js/exam-score.js`, `js/exam.js`, `js/views/exam.js`, plus `exams` helpers in `js/store.js` and the exam routes in `js/ui.js`.

- `standard` draws 4/4/5/5/4/3/1. Part 1 is the official order: name, residence, birthdate, hobby. Part 6 is three situation roleplays (`speech-act`) and mixes casual, polite, and honorific. Legacy `three-questions` items stay practice-only and are not drawn on the official paper. `full` draws every question currently in the bank. `manual` is 1–40 ids, ordered by part. `smoke` is one item from each part and is not a button.
- Timers are each question's `timing`. They are not hard-coded in the runner. A short part sets `shortfall` and does not repeat an id.
- `createExamRun` drives `createPracticeSession` with `mount: false`, `ttsRate: 1`, and `warmup() {}`. It does not skip, retry, or switch to text.
- `gradeAnswer` is unchanged and is the only score. Call it once per finished item. Stored grades are `grade_version: 2`. Do not call `commentOnAnswer` while `status` is `running`.
- The report headline is `examLevel` (`예상 레벨`, 1–10), not the version-1 five-band `expectedLevel`. The mean practice score is `앱 연습 배점`. Skill marks are 상/중/하. Pronunciation is `측정 불가`. The disclaimer is `DISCLAIMER_KO`.
- The report may call `commentOnAnswer` with `{ llm: false }` after the sitting ends. `이 답 AI 다듬기` is the only model opt-in. Any AI comment shows Qwen3.5-2B, WebLLM, Apache 2.0, and does not change `total`, `expected_level`, or `skills`.
- `exams[]` is separate from `history` on `sjpt_user_data_v1`. Version-1 history rows still render. Audio keys are `exam:${examId}:${questionId}` in IndexedDB `sjpt-audio`.
- Cap `exams` at 20 (oldest dropped, audio keys deleted). `normalizeState` preserves `exams` (default `[]`) and still migrates a schema-1 blob.
- Routes: `#/exam`, `#/exam/run`, `#/exam/report/:id`. An interrupted sitting can be resumed or discarded. Leaving the runner abandons it.

### Exam record

```js
{
  id: "exam-1732860000000",
  mode: "standard",          // standard | full | manual | smoke
  status: "running",         // running | completed | abandoned
  bank_version: 2,
  started_at, finished_at,
  level_filter: null,        // null | "초급" | "중급" | "상급"
  seed,
  blueprint: { 1: 4, 2: 4, 3: 5, 4: 5, 5: 4, 6: 3, 7: 1 },
  question_ids: [],
  cursor: 0,
  items: [{
    question_id, part, level, borrowed,
    started, interrupted, backgrounded,
    transcript, elapsed_ms,
    grade: null,             // GradeResult once graded
    audio_id: null,
    part4_marks: null,
    ai: null
  }],
  summary: null              // examSummary when graded items exist
}
```

Store helpers: `appendExam`, `patchExam`, `latestRunningExam`, `examAudioKey`.
