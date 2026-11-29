# M1 contracts

M0 built the question bank, the validator, and a static shell. Three agents implement M1 in parallel against this file. If a JSDoc comment and this file disagree, this file wins.

M1 is not the whole product. There is no mock exam, no service worker, and no mobile layout pass. Those wait for M2. Real images are the WebP files in `assets/img/`. Question ids look like `Q3-01`.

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

Keep the footer link to `lab/` and the build line (`빌드` plus `buildLabel()`). User-visible copy stays Korean. Paths stay relative so the site works at `/` and under `/sjpt-master-web/`.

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
  image: null,          // part 2 & 7 story: assets/img/{id}.webp; part 3 dialogue: null until art lands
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
4. `recording` — beep at 880Hz when the answer starts and when it ends. Part 4 (`question.part === 4`) also emits marks at 6 seconds and 13 seconds (`PART4_MARKS_SEC`).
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
  part4Marks: { at6: boolean, at13: boolean } | null
}
```

Agent A does not write `localStorage` and does not call `gradeAnswer`.

## Agent B — grader and AI

`gradeAnswer(attempt)` returns `GradeResult`. `expectedLevel(total)` is already final. Keep the bands: 92+ `Lv9–10`, 80–91 `Lv7–8`, 65–79 `Lv5–6`, 50–64 `Lv3–4`, under 50 `Lv1–2`. The label is `예상 등급 (참고용)`.

```js
{
  total,                    // 0–100, equal to the sum of the breakdown
  breakdown: {
    keywords,               // 0–40
    amount,                 // 0–30
    fluency,                // 0–15
    completion              // 0–15
  },
  keywords: { matched, missed },   // group `source` strings
  elements: { covered, missed },   // labels listed below
  expected_level: { label, band, min, max },
  source: "rules"
}
```

`SCORE_WEIGHTS` stays `{ keywords: 40, amount: 30, fluency: 15, completion: 15 }`.

### Keywords and patterns (40)

Give the keyword groups 32 points, split evenly. A group scores its full share when any matcher hits, otherwise 0.

- `text`: whitespace-insensitive substring. If the synonym is at least 3 characters and ends in `くぐすつぬぶむるう`, also accept the synonym without that last kana (`曲がる` hits `曲がって`). This is a stem hint, not a morphological analyzer.
- `pattern`: test `regex` against the whitespace-stripped transcript.
- `@place`, `@work`: hit when an `examples` entry hits as text, or the transcript has a katakana run of at least 2 characters.
- `@time`, `@date`: hit on an example, or on a digit next to `時`, `分`, `年`, `月`, or `日`.
- `@season`, `@transport`, `@action`, `@moment`, `@choice`, and any other `@` kind: hit on an example, or on a kanji/katakana run of at least 2 characters that is not required to be one of the literal synonyms in the same question. An empty or kana-only particle string does not hit.

The pattern block is the other 8 points: full when any `alternatives[].regex` hits, else 0. If `alternatives` is empty, add those 8 points to the keyword pool instead of leaving them stranded.

`keywords.matched` / `keywords.missed` list group `source` strings, not every synonym.

### Amount (30)

Mora estimate against `grading.syllables`:

- Each hiragana or katakana is 1 mora.
- Small yoon kana (`ゃゅょぁぃぅぇぉ` and the katakana forms) add 0.
- `っ`, `ッ`, and `ー` add 1.
- Each kanji adds 1.8. The bank has no per-keyword mora table; do not invent one.
- Ignore whitespace, punctuation, digits, and Latin.

Let `mora` be that total and `{ min, max }` the question range. Score `30` from `min` through a ceiling. The ceiling is the greater of `1.6 × max` and, when `answerLimitSec` is known, `answerLimitSec × 5.5` (the mora that fit in the allotted time at the fast end of a natural rate). Below `min`, score `30 * mora / min`. Above the ceiling, subtract 8 points for each extra multiple of the ceiling (`30 - 8 * (mora / ceiling - 1)`) and do not go below 15. Clamp every case to 0–30. Speaking past `max` but inside the ceiling does not cost amount points. `elapsedMs` does not change amount; silence stays in fluency.

### Fluency (15)

Start at 15. Subtract 3 for each entry in `silence.pauseMs` (pauses of at least 2.5 seconds). Subtract 2 for each filler after the second. Floor at 0.

### Completion and politeness (15)

Empty text scores 0. A finished plain ending scores 3. A finished です/ます-style ending (`です`, `ます`, `ました`, `でした`, `ません`, `ましょう`, `ください`, `ござ`) scores 6. A final particle (`をにでへとがは`) subtracts 5. Up to 9 further points reward a well-formed answer that runs past `max`: that slice is full at about `1.55 × max`, with a small bump for an honorific (`ございます`, `いただけ`, `申し上げ`, `おります`), a connector (`まず`, `そこで`, `したがって`, and the same family), or three or more sentences. Cap at 15. On part 6, a complete sentence that also contains `ございます`, `いただけ`, or `申し上げ` still scores the full 15.

### Elements

- Part 4: the three `segments[].guide` strings, in order. Count sentences that end in `か` or `？`. That many guides from the start are covered; the rest are missed.
- Part 5: one element per connector step, labeled with `options[0].ja`. A step is covered when any `options[].ja` hits as text.
- Part 6: `주장`, `이유 1`, `이유 2`, `결론`. `주장` is covered when the transcript contains `思います` or `考えます` (stem rule applies). A reason marker (`まず`, `第一`, `次に`, `また`, `理由`) covers one reason slot, in order. `したがって`, `だから`, or `結論` covers `결론`.
- Other parts: both arrays empty.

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

The question view keeps rendering `ja_furigana` as `<ruby>` when `profile.furigana_enabled` is true, and `question.ja` when it is false. Part 2 and part 5 show `question.image`. The home list is built from `loadQuestions()`, not from a hardcoded set of ids.

When the session reports `mic === "denied"` or `"unsupported"`, show `micHelp` in the alert. Do not hide that box behind the settings page.

## Checks

`node --test` from the repo root runs the lab, the content pipeline, the validator, and the module tests. CI runs that, then `node tools/build-content.mjs --check` and `node tools/validate-content.mjs`. A change to the generator without regenerating `data/questions.json` fails CI.
