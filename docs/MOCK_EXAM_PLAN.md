# Mock exam plan

Planning only. This file is the spec for a later implementation. It does not change the app.

Written against `main` at `b5cb511`. The sitting ceremony in this file still holds. The part list, clocks, draw counts, and score math are the official 7-part paper in `docs/SEVEN_PART_PLAN.md` (updated in the mock exam PR on top of `14c361c`).

`standard` is 4/4/5/5/4/3/1 (26 items). Part 6 draws 2 `speech-act` and 1 `three-questions`. Each item uses its own `timing`: part 1 is 0/10, part 2 is 3/6, part 3 is 2/15, part 4 is 15/25, part 5 is 30/50, part 6 is 30/40, part 7 is 30/90. The countdown sum is 1011 seconds (16분 51초). Prompt audio is extra. `full` draws the whole bank and shows that duration. `manual` stays at most 40. `smoke` is one item from each part. The headline is `예상 레벨` from `examLevel` in `js/exam-score.js` (1–10), with `앱 연습 배점` as the mean. It does not use the version-1 `Lv9–10` bands. Pronunciation on the report is `측정 불가`.

The learner sits a continuous test: mic check, then prompts, prep, and answers that advance on the timer. Scoring stays `gradeAnswer`. The on-device model stays off until the report, and only if the learner asks.

## Sources

Two structures exist. They are not the same test. The mock follows the bank, because that is the content, the timings, and the grader this repo already has. The official outline is recorded so the sitting can borrow the right length and the right ceremony (headset, beep, no pause, no notes) without pretending a bank item is an official item.

### Official YBM SJPT

Public copy as of 2026-11-29:

- [YBM SJPT FAQ](https://m.ybmsjpt.co.kr/customer/csFaq.php) — "SJPT는 어떻게 구성되어 있나요?": 7 parts, 26 items. Orientation about 20 minutes plus a test of about 30 minutes, about 50 minutes in all. No break between them. The candidate wears a headset at a computer, hears a recorded native-speaker prompt, may use a think interval, then answers into the mic. Items are not individually weighted. The result is a level from 1 to 10. The score report also rates four skills: 문법, 어휘, 발음, 유창성. Several raters score each candidate. Writing tools are not allowed. The same page says each part has about 4 or 5 items; the table below is more precise (parts 6 and 7 are smaller).
- [시사일본어학원, 시험 구성](https://www.japansisa.com/exam/index?dp2=4) — the per-part seconds. The same grid is reprinted by [자격증넷](https://janet.co.kr/jnLics/licenseInfo?ld_id=1622600937). A [시사일본어 블로그](https://m.blog.naver.com/japansisa/223326224450) (2024-01-18) describes the tasks and, in one paragraph, gives part 2 a 2-second think time. The academy table says 3 seconds. This plan uses the table.
- A candidate write-up, [고바리안 고라니, 2023-09-17](https://gobarian-gorani.tistory.com/entry/SJPT-%EC%9D%BC%EB%B3%B8%EC%96%B4-%EB%A7%90%ED%95%98%EA%B8%B0-%EC%8B%9C%ED%97%98), is the public description of ceremony: a beep, then the answer; parts 2 and 3 show a picture and do not show the question text; parts 4 and 5 show text and play audio; part 7 is four pictures. Treat that as a sitting report, not as YBM's table.

| 부 | 과제 | 문항 | 준비(초) | 답변(초) | 화면 |
| --- | --- | --- | --- | --- | --- |
| 1 | 自己紹介 | 4 | 0 | 10 | 음성. 이름·사는 곳·생일·취미 계열의 짧은 질문 |
| 2 | 簡単な応答 | 4 | 3 | 6 | 그림. 시각·개수·위치처럼 그림에서 읽는 짧은 사실. 지문 없음(수기) |
| 3 | 敏速な応答 | 5 | 2 | 15 | 그림과 음성. 일상 상황에 바로 답함. 지문 없음(수기) |
| 4 | 短い応答 | 5 | 15 | 25 | 텍스트와 음성. 일상 화제를 설명하거나 이유를 말함 |
| 5 | 長い応答 | 4 | 30 | 50 | 텍스트와 음성. 의견과 이유 |
| 6 | 場面設定 | 3 | 30 | 40 | 그림, 텍스트, 음성. 그 장면의 당사자로 말함 |
| 7 | 連続した絵 | 1 | 30 | 90 | 연속된 그림 4장. 하나의 이야기 |

준비·답변 합계는 4×10 + 4×(3+6) + 5×(2+15) + 5×(15+25) + 4×(30+50) + 3×(30+40) + 1×(30+90) = **1011초(16분 51초)** 이다. 질문 음성과 오리엔테이션은 별도이고, FAQ의 "시험 약 30분"은 그 음성을 포함한 본시험 구간이다.

There is no public 6-part outline that matches this bank. The FAQ's current sentence is 7 parts and 26 items.

### This bank

`content/source/question-bank.md` and `data/questions.json` (`version: 1`). Counts checked on `b5cb511`: 60 questions, timings uniform per part, images on every part 2 and part 5 item.

| 파트 | `PART_META` 이름 | 은행 | 준비 | 답변 | 난이도 (초/중/상) | 화면 자료 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 기초 질문 | 14 | 0 | 10 | 7 / 5 / 2 | 일본어 질문. 그림 없음 |
| 2 | 그림 묘사 | 10 | 0 | 20 | 2 / 5 / 3 | `assets/img/Q2-nn.webp`. 장면 묘사 질문 |
| 3 | 일상 대화 완성 | 14 | 0 | 20 | 4 / 6 / 4 | 일본어 질문. 그림 없음 |
| 4 | 질문하기 | 8 | 0 | 20 | 0 / 4 / 4 | 한국어 `situation`. 일본어 지시(질문 3개). `segments` 0–6, 6–13, 13–20 |
| 5 | 4컷 만화 | 6 | 20 | 40 | 0 / 6 / 0 | `assets/img/Q5-nn.webp`. `panels` 4장 설명. `connectors` 4단계 |
| 6 | 의견 제시 | 8 | 20 | 40 | 0 / 3 / 5 | 일본어 의견 질문. 그림 없음 |

`js/content.js` `PART_META` already stores those seconds. Every question's `timing` matches its part. Part 4's grader counts sentences that end in `か` or `？` against the three segment guides. Part 5's grader scores connector options. Part 6's grader looks for 주장 / 이유 / 결론. Those rules assume the bank clocks (`answer_sec` 10, 20, or 40) and the syllable ranges written for them.

### What the mock copies, and what it leaves

Copy the ceremony: one sitting, recorded prompt, think time only where the item has it, a beep when the answer window opens and when it closes, pictures on screen for picture items, no pause, no retry, no notes, no model answer until the report.

Keep the bank's part list, item types, and seconds. Do not retimes a bank item to 6 seconds or 90 seconds. A 6-second cap would fight `grading.syllables` and the amount ceiling (`answerLimitSec × 5.5` mora). A 90-second story would score a 40-second model answer as if the learner had run long. Do not add a 7th part. Do not invent clock-reading items or a separate 場面設定 set.

The closest official analogue, used only to choose how many items to draw:

| 은행 파트 | 가까운 공식 부 | 이 모의고사가 하는 일 |
| --- | --- | --- |
| 1 기초 질문, 10초 | 제1부, 4문항, 10초 | 4문항을 뽑고 은행 시간 유지 |
| 2 그림 묘사, 20초 | 제2부, 4문항, 6초 | 4문항. 은행은 장면 묘사라 20초를 유지 |
| 3 일상 대화, 20초 | 제3부, 5문항, 15초 | 5문항. 20초 유지 |
| 4 질문하기, 20초 | 대응 부 없음 | 은행 고유 과제. 3문항 |
| 5 4컷, 20+40 | 제7부, 1문항, 30+90 | 1문항. 40초 답변 유지. 컷 설명과 접속사 보기는 시험 중 숨김 |
| 6 의견, 20+40 | 제5부, 4문항, 30+50 | 4문항. 40초 답변 유지 |

공식 제4부(짧은 설명)와 제6부(장면 대응)는 은행의 별도 파트가 아니다. 파트 1·3·6 문항으로 대신 채우지 않는다.

## 1. Exam blueprint

`EXAM_BLUEPRINTS` lives in `js/exam-blueprint.js`. Counts are how many items to draw. Seconds always come from the question's own `timing`, which is the part's `PART_META`.

The tables under this heading were the 6-part draft. The current paper is the official 7-part layout in the introduction and in `docs/SEVEN_PART_PLAN.md` section 4: `standard` is `{ 1: 4, 2: 4, 3: 5, 4: 5, 5: 4, 6: 3, 7: 1 }` with part 6 split `{ "speech-act": 2, "three-questions": 1 }`. `full` is the live bank size. `smoke` is one item from each of the seven parts.

### `standard` (the default sitting)

| 파트 | 출제 | 은행 | 준비 | 답변 | 시험 중 화면 | 소리 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 기초 질문 | 4 | 14 | 0 | 10 | 일본어 질문. 후리가나·한국어·발음·힌트·제목 숨김 | `ja_tts` 를 속도 1로 읽은 뒤, 답변 시작·끝에 880Hz |
| 2 그림 묘사 | 4 | 10 | 0 | 20 | 그림과 일본어 질문. `visual` 요소 목록 숨김 | 같은 읽기, 같은 비프 |
| 3 일상 대화 | 5 | 14 | 0 | 20 | 일본어 질문만 | 같은 읽기, 같은 비프 |
| 4 질문하기 | 3 | 8 | 0 | 20 | 한국어 `situation` 과 일본어 지시. 구간 가이드 문구는 숨김 | 읽기, 답변 시작·끝 880Hz, 6초·13초 1320Hz (`PART4_MARKS_SEC`) |
| 5 4컷 만화 | 1 | 6 | 20 | 40 | 준비 구간부터 그림. `panels` 설명과 `connectors` 보기는 숨김 | 읽기 후 준비, 답변 시작·끝 880Hz |
| 6 의견 제시 | 4 | 8 | 20 | 40 | 일본어 질문만 | 읽기 후 준비, 답변 시작·끝 880Hz |

합계 **21문항**. 준비·답변 시계는 4×10 + 4×20 + 5×20 + 3×20 + 1×(20+40) + 4×(20+40) = **580초(9분 40초)**. 파트 안내 카드 6×2초를 더하면 592초. 질문 음성은 그 위에 붙는다. 공식 본시험(약 30분, 시계만 16분 51초)보다 짧다. 은행 시계를 늘려 30분에 맞추지 않는다. 설정 화면에 "타이머 9분 40초, 질문 읽기 별도. 공식 시험 시간과 다릅니다."를 적는다.

파트 안내 카드는 버튼 없는 2초이다. 한국어 음성은 쓰지 않는다. 카드가 끝나면 그 파트의 첫 질문이 바로 읽힌다. 문항과 문항 사이에는 카드를 넣지 않는다. 앞 문항의 종료 비프 다음이 다음 문항의 읽기이다.

일본어 지문은 모든 파트에서 보여 준다. 공식 제2·3부는 지문을 가리기도 하지만, `speakJapanese` 는 음성 엔진이 없으면 바로 resolve 된다. 글이 없으면 그 문항은 풀 수 없다. 한국어 뜻, 발음, 후리가나, 힌트, 모범 답, 한국어 제목은 시험 중에 나오지 않는다. 제목은 "도서관에서 공부하는 사람들"처럼 답을 알려 준다. 진행 표시는 `Part 2 · 1/4` 와 전체 `7/21` 만 쓴다.

파트 4의 한국어 상황은 과제 자체이므로 읽기와 답변 동안 그대로 둔다. 6초·13초 비프는 `createPracticeSession` 이 이미 낸다. 가이드 문장("인사 및 첫 번째 질문")은 연습용 코치이므로 시험 화면은 `part4Notice` 를 그리지 않는다. 리포트에는 보여 준다.

파트 5의 `panels[].text` 와 `connectors.steps[].options` 는 채점 기준이자 줄거리이다. 시험 중에 그리지 않는다. 그림 파일만 보여 준다. 리포트에서 컷 설명, 접속사, 모범 답을 연다.

### `full`

파트별 출제 수가 은행 크기와 같다. 14 / 10 / 14 / 8 / 6 / 8. 시계 합계는 14×10 + 10×20 + 14×20 + 8×20 + 6×60 + 8×60 = **1620초(27분)**. 버튼 문구에 그 숫자를 적는다. 최근 출제 제외는 적용하지 않는다. 파트 안에서 순서는 시드로 섞되, 파트 순서는 1에서 6이다. 같은 유형을 여섯 번 듣는 파트 5는 공식 시험(이야기 1문항)과 다르다. 기본 버튼은 `standard` 이다.

### `manual`

학습자가 고른 id만, 1개 이상 40개 이하. 파트 번호 → 화면에서 고른 순서. 시계는 각 문항의 `timing`. 최근 출제 제외와 난이도 필터는 적용하지 않는다. 40개를 넘는 선택은 저장하지 않고 "한 번에 40문항까지"를 보여 준다. 그림이 있는 문항은 시작 전에 `img.decode()` 로 미리 받는다. 실패해도 시험은 진행하고, 그림 자리에 문항 id만 남긴다.

### `smoke` (tests only)

`{ 1: 1, 2: 0, 3: 0, 4: 1, 5: 1, 6: 0 }`. 설정 화면에 버튼으로 두지 않는다. `window.__SJPT_EXAM_SMOKE__` 가 페이지 로드 전에 있을 때만 이 구성으로 시작한다. 노드 테스트는 이 구성을 직접 넘긴다. 크롬 E2E는 같은 플래그와 함께 `__SJPT_EXAM_FAST__` 를 두고, 그 경우에만 복제한 문항의 `timing` 을 준비 0초·답변 1초로 덮어 쓴다. 은행 JSON은 수정하지 않는다. 빠른 시계는 흐름 검사용이다. 점수 단위 테스트는 은행 시계를 쓴다.

### Short pool, and part 5

Against `standard`, every part has more bank items than the draw (14≥4, 10≥4, 14≥5, 8≥3, 6≥1, 8≥4). The bank is smaller than the official exam only in task coverage (no 6-second picture facts, no 90-second story, no 場面設定 part), not in item count. The drawer still handles a short pool, because a level filter or a later count edit can ask for more than the part holds.

`drawExam(questions, { blueprint, level, exclude, seed })` is pure.

1. Build each part's pool. `level === null` uses every item in the part. A level filter takes that level first. If it is shorter than the draw, append the other levels in this order: 초급 borrows 중급 then 상급; 상급 borrows 중급 then 초급; 중급 borrows 상급 then 초급. Borrowed items are marked `borrowed: true`. Primary items are used before borrowed ones. One exam never repeats an id.
2. Split the pool into fresh (id not in `exclude`) and stale. Shuffle each group with the exam seed. Take fresh first, then stale.
3. If the part still has fewer than the draw, keep the short list and set `shortfall`. Do not clone an item. Do not pull an item from another part. The report line is `3/4 출제 (은행 부족)`.

`exclude` is the set of question ids on the single most recent exam whose status is `completed` or `abandoned` and whose `question_ids` is non-empty. One previous `standard` exam leaves a fresh pool in every part, including part 6 (8−4 = 4). A previous `full` exam excludes everything; the next `standard` exam then draws from the stale group and the setup screen says `지난 시험이 전 문항이라 같은 문항이 다시 나올 수 있습니다.` `full` and `manual` pass an empty exclude set.

Seed is `mulberry32` from the exam id, so a test can replay a paper. The run order is part 1 through part 6, and inside a part the order `drawExam` returned.

Part 5 is six 중급 items and nothing else (`content/source/README.md`). `standard` still draws one, and the report says `파트 5는 현재 중급 문항만 있습니다.` A level filter that is not 중급 borrows those items (`borrowed: true`) rather than dropping the part. The setup screen lists every borrow before the start button, for example `파트 5: 중급으로 대체`. Parts 4 and 6 have no 초급, so a 초급 filter borrows there too. The learner can go back and clear the filter. The default filter is none: the published exam is one form that gets harder, not three level forms.

Empty-part rule, if a future bank ever has a part with zero items: skip that part, leave its radar spoke at 0, legend `출제 없음`.

## 2. Exam flow on desktop Chrome

Target browser is desktop Chrome, the same one `micDeniedHelp()` already names. The run is one `createPracticeSession` per item, in order, with `{ mount: false }`.

### Pre-check (`#/exam`)

The start button stays disabled until both checks pass.

1. Mic. Call `queryMicPermission`. When the state is `prompt` or `unknown`, call `openMicrophone` and stop the tracks. `granted` enables the row. `denied` shows `micDeniedHelp()` in an alert on this screen. A thrown `MicDeniedError` is the same alert. Any other failure shows `micUnavailableHelp()`.
2. Recognition. `SpeechRecognition` or `webkitSpeechRecognition` is a function. Missing: `이 브라우저는 일본어 음성 인식을 제공하지 않습니다. 데스크톱 Chrome에서 열어 주세요.` Do not start a recognition session during the check. Chrome's recognizer sends audio to a server (`recognitionNetworkHelp`).
3. Voice, warning only. After `voiceschanged`, if `pickJapaneseVoice` returns null, show `일본어 음성이 없습니다. 질문은 화면에 남습니다.` The start button still enables.

The check does not call `prepareModel`, `warmUp`, or `commentOnAnswer`.

Also on this screen, before start: the blueprint choice (`실전 구성` / `전 문항` / `직접 고르기`), the optional level filter, the timer total, the no-pause sentence, and the resume card when an exam is already `running`.

### One item

```js
const session = createPracticeSession(question, {
  mount: false,
  ttsRate: 1,
  warmup() {},
  now, schedule, cancel,   // exam clock below
});
const attempt = await session.start();
```

`await session.start()` resolves to the `Attempt` when the countdown reaches `done` (`runFlow` → `runCountdown` → `flowFinish(attempt)`). `ttsRate: 1` is the exam rate. The profile rates 0.75 and 1.2 stay on the practice screen. `warmup() {}` is required. On current `main`, `createPracticeSession` loads `js/ai.js` `warmUp` whenever `profile.ai_enabled` is true and no warmup was passed. The exam must pass the no-op so a 2B model cannot start between items.

The exam view never calls `skipPrompt`, `setInputMode`, `setTranscript`, or the practice "다시 연습" path. The only `stop()` is abandon, below. There is no textarea. If the mic fails after the pre-check, the session falls back to text internally and the timer still ends the item. The transcript stays empty. Grade that attempt and continue.

Clock, so a background tab cannot freeze the sitting. `createCountdown` defaults to `requestAnimationFrame`, which Chrome throttles hard in a hidden tab. Pass this schedule instead:

```js
{
  now: () => performance.now(),
  schedule: (fn) => setTimeout(() => fn(performance.now()), 100),
  cancel: (id) => clearTimeout(id),
}
```

A hidden tab clamps timers to about 1 second. The next tick's delta is large, and `advanceTimer` spends it in one step, including the answer-end beep and `done`. The runner then starts the next item. That is the no-pause rule. Do not insert a delay to spread the beeps out. If the document was hidden at any time during an item, set `item.backgrounded = true`. The report line is `탭을 벗어난 구간은 녹음이나 받아쓰기가 비어 있을 수 있습니다.`

Phases the learner sees, in order, with no button that holds them:

1. `part-intro` — 2 seconds, first item of a part only.
2. `listening` — `speakJapanese(question.ja_tts, 1)`.
3. `preparing` — only when `prep_sec > 0` (parts 5 and 6).
4. `recording` — beeps as in the table. Part 4 marks still fire inside the session.
5. `done` — grade, store, dispose, next item or the report.

### Progress

A text line `Part 3 일상 대화 · 2/5` and a second line `전체 8/21`. A row of ticks, one per item, `done` or `current`. The clock is the practice clock (`준비 n초` / `답변 n초`) from `timerModel`. Do not show a score, a transcript editor, a hint, or a model answer. The live transcript may show, read-only, because the learner can see that recognition is working. It is not editable.

`data-screen="exam-run"`, `data-phase`, `data-progress="8/21"`, `data-part="3"`.

### Blur, refresh, quit

| 경우 | 동작 |
| --- | --- |
| 탭이 가려짐 | 시계는 계속 간다. 그 문항에 `backgrounded` |
| 시험 중 다른 해시로 이동 | 즉시 포기. 확인 창은 띄우지 않는다. 확인 창은 시계를 멈춘다 |
| `시험 포기` | 같은 포기 처리. 녹음 중이면 `stop()` 으로 그 답만 채점해 남긴다. 읽기·준비 중이면 그 문항은 저장하지 않는다. `status: "abandoned"` |
| `beforeunload` | 브라우저 기본 확인만. 사용자가 머물면 시계는 이미 흐르고 있다 |
| 새로고침·탭 종료 | 진행 중 녹음은 사라진다. 재개 규칙으로 처리 |

Resume rule. When an item's TTS is about to start, append a placeholder `{ question_id, part, level, borrowed, started: true }` and advance `cursor` in `localStorage` before `session.start()`. A refresh cannot replay that prompt. On the next visit, `#/exam` shows `이어하기` and `포기하기`.

- 이어하기: grade the placeholder with an empty transcript (`gradeAnswer` on that empty attempt), store it, set `interrupted: true`, and start at `cursor`. The gate text is `새로고침으로 끊긴 문항은 무응답으로 채점되고, 다음 문항부터 이어집니다.`
- 포기하기: leave the placeholder ungraded, `status: "abandoned"`. The report lists it as `미완`.

There is at most one `running` exam. Starting another abandons it first, with the same gate.

Completed items, including their blobs, are already in IndexedDB before the next item starts. Resume never re-records a finished item.

### Recording

`createPracticeSession` already records. `startCapture` runs `MediaRecorder` and `SpeechRecognition` on one stream. `finish` / the `done` state expose `recording` as a `Blob` or null, and `attempt.audio` as `{ durationMs }` or null. The exam stores that blob with the existing `saveRecording(id, blob)` in IndexedDB `sjpt-audio` / `recordings`. The JSON state stores `audio_id` only. Backup stays free of bytes, as `exportBackup` already requires.

Key: `exam:${examId}:${questionId}`. Playback on the report uses `loadRecording` and `playBlob`. No blob: the button is disabled and the line is `녹음 없음`. A backgrounded item uses the same control plus the warning above.

Do not hold one mic stream across items. The session stops its tracks in `finalize`. The next item calls `openMicrophone` again. Desktop Chrome does not re-prompt after `granted`.

## 3. Scoring and report

### When numbers are computed

Grade each attempt with `gradeAnswer` once, in the `done` handler, before the next item. `gradeAnswer` is synchronous and does not call the model. Store the returned object on the item. Do not grade again on the report. A later tokenizer warm must not change `total`.

Do not call `commentOnAnswer` during the run, even with `{ llm: false }`. On current `main` that flag still awaits `warmTokenizer()` before it returns. A dictionary load between items would stall the next prompt.

Empty speech is a normal attempt. The existing fluency rule starts at 15 and only subtracts pauses, so a silent item can show fluency points. Leave that rule alone. The report can show the four breakdown numbers; it does not special-case silence.

### Aggregates

`js/exam-score.js`, pure:

- Item score: `grade.total`.
- Part average: arithmetic mean of that part's graded totals. A part with no graded item is `{ average: 0, attempts: 0, empty: true }`.
- Overall: arithmetic mean of every graded item's practice score, including interrupted empties and abandoned partials that were graded. Round half up to one decimal. Label `앱 연습 배점`.
- Level: `examLevel` in `js/exam-score.js`, the steps in `docs/SEVEN_PART_PLAN.md` section 3. Label `예상 레벨`, band `Lv` plus the integer 1–10. Do not pass the mean through version-1 `expectedLevel`. Version-1 history rows on the practice result screen still use `예상 등급 (참고용)`.

Copy next to the band:

`공식 SJPT 성적이 아닙니다. 공식 시험은 문항 배점 없이 1–10레벨로 평가하고, 문법·어휘·발음·유창성을 따로 보여 줍니다. 이 점수는 규칙 채점의 평균입니다.`

발음 is not scored. Do not draw a four-skill radar. The chart is the six bank parts, reusing `radarLayout` / `radarLegend` / `pointsAttr`. Today `emptyLabel` is fixed as `기록 없음`. Add an optional `emptyLabel` on the average object, defaulting to that string, so practice is unchanged. The exam passes `출제 없음`.

Weights stay `SCORE_WEIGHTS`: 키워드·문형 40, 발화량 30, 유창성 15, 완성·경어 15. Show the mean of each breakdown key under the total, with those maxima.

### Per question, on `#/exam/report/:id`

For each item, in sitting order:

- Part, id, borrowed marker `난이도 대체` when `borrowed`.
- `grade.total` and the four breakdown numbers.
- Transcript.
- `keywords.matched` / `keywords.missed`, and `elements.covered` / `elements.missed`. These are on the grade and do not wait for the tokenizer.
- Rule corrections. After the report paints, call `commentOnAnswer({ transcript, question, grade }, { llm: false })` one item at a time. Render `findings` (span highlight via `transcriptPieces`) and `repair` with the label `규칙 수정`. `accepted` stays false. This does not write `grade`.
- Model answers: `answers.standard` and `answers.advanced`, Japanese and Korean, same blocks as `#/result`.
- Recording control.
- Part 4: the three segment guides and `part4Marks`. Part 5: panel captions and connector steps.

### AI polish

A button on each item, `이 답 AI 다듬기`. It calls `commentOnAnswer` without `llm: false` for that item only. One job at a time. Store the comment on `item.ai`. A kept rewrite is labeled `AI 다듬기` and does not change `total`, `breakdown`, `keywords`, `elements`, or `expected_level`.

`profile.ai_enabled` does not auto-start this. Practice does; the exam must not. The button is the only opt-in. No `warmUp` on the report until the first click. The rules pass above may warm the tokenizer; that is the dictionary, not the 2B model.

### History

`exams` is a new array on the same `sjpt_user_data_v1` object. Practice `history` is unchanged. Exam items are not appended to `history`, so the weak-review box and the home radar stay practice-only. Each report row links to `#/q/:id` for later practice.

```js
{
  id: "exam-1732860000000",
  mode: "standard",          // standard | full | manual | smoke
  status: "running",         // running | completed | abandoned
  started_at: 1732860000000,
  finished_at: null,
  level_filter: null,        // null | "초급" | "중급" | "상급"
  seed: 1732860000000,
  blueprint: { 1: 4, 2: 4, 3: 5, 4: 3, 5: 1, 6: 4 },
  question_ids: ["Q1-03"],
  cursor: 1,                 // next index to start
  items: [{
    question_id: "Q1-03",
    part: 1,
    level: "초급",
    borrowed: false,
    started: true,
    interrupted: false,
    backgrounded: false,
    transcript: "",
    elapsed_ms: 10000,
    grade: null,             // GradeResult once graded
    audio_id: null,
    part4_marks: null,
    ai: null
  }],
  summary: null              // { overall, expected_level, parts, breakdown } when graded items exist
}
```

`normalizeState` must copy `exams` through, defaulting to `[]`. Current `normalizeState` returns only `profile` and `history`, so a naive save would delete exams. Every `saveState` caller in `js/ui.js` passes the object from `loadState()`, so preserving the field is enough. `importBackup` of an older file with no `exams` loads an empty list. Cap the array at 20, oldest first dropped. When an exam is dropped, `delete` its audio keys from `sjpt-audio`. Do not clear the whole store.

`summary` is recomputed from graded items whenever an item is graded, including an abandoned partial, so the history list can show a band for an unfinished sitting. `finished_at` is set only for `completed` and `abandoned`.

`#/exam` lists past exams: date, mode name, status, overall, band. `running` offers 이어하기 / 포기하기.

## 4. Architecture

### Reuse

| Already there | Exam use |
| --- | --- |
| `createPracticeSession` | One item. `mount: false`, `ttsRate: 1`, `warmup() {}`, injected clock. `start()` is the attempt |
| `createCountdown` / `advanceTimer` / `playBeep` | Inside the session. 880Hz and part 4 1320Hz stay |
| `speakJapanese`, `stopSpeaking`, `pickJapaneseVoice` | Prompt at rate 1. Pre-check warning |
| `queryMicPermission`, `openMicrophone`, `micDeniedHelp`, `micUnavailableHelp` | Pre-check |
| `startCapture` | Recording and `ja-JP` recognition. Already returns `{ blob, elapsedMs, levels }` |
| `playBlob`, `saveRecording`, `loadRecording` | Report playback. Same database |
| `gradeAnswer`, `expectedLevel`, `EXPECTED_LEVEL_LABEL`, `SCORE_WEIGHTS` | Unchanged |
| `commentOnAnswer(..., { llm: false })` | Report only |
| `radarLayout`, `radarLegend`, `pointsAttr`, `transcriptPieces`, `timerModel`, `breakdownRows` | Report |
| `PART_META`, `loadQuestions` | Names, clocks, the bank. No second fetch |

Do not edit `js/grader.js`, `data/questions.json`, `content/source/**`, or `lab/**`.

### New and touched files

| File | Role |
| --- | --- |
| `js/exam-blueprint.js` | `EXAM_BLUEPRINTS`, `drawExam`, `mulberry32`, pool, borrow, exclude, shortfall. Pure |
| `js/exam-score.js` | Part means, overall, `expectedLevel`, breakdown means. Pure |
| `js/exam.js` | `createExamRun`. Sequences sessions, grades, writes the store, resume and abandon |
| `js/views/exam.js` | View models and `h()` renders for setup, run, report, history |
| `js/exam.test.js` | Blueprint, score, run with the practice clock harness |
| `js/exam.e2e.test.js` | Short config through grade and store. No Chrome |
| `tools/e2e-exam.mjs` | Headless Chrome, same shape as `tools/e2e-result.mjs` |
| `js/store.js` | `exams`, `appendExam`, `patchExam`, `latestRunningExam`, cap 20 |
| `js/store.test.js` | Round-trip, cap, backup without blobs |
| `js/route.js` | Routes below |
| `js/route.test.js` | Those routes |
| `js/ui.js` | Nav link `모의고사`, screen switch, `beforeunload`, runner ownership |
| `js/views/radar.js` | Optional `emptyLabel` |
| `css/style.css` | Run clock, tick row, report. Follow the existing custom properties |
| `docs/CONTRACTS.md` | The edits in the next section |

Imports from `js/` and `index.html` use `?v=__BUILD_SHA__`. The Pages workflow already stamps any non-test file under `js/` that contains the placeholder. New modules do not need a workflow edit. Tests strip the query with the same `registerHooks` block as `js/practice.test.js`.

`createExamRun` owns the current session and disposes it before creating the next. `ui.js` releases it on a hash change the same way it releases `practiceSession`. The run module does not import `js/ui.js`.

### Routes

| Hash | Screen |
| --- | --- |
| `#/exam` | Setup, pre-check, history, resume gate |
| `#/exam/run` | The one `running` exam. Missing: redirect to `#/exam` |
| `#/exam/report/:id` | Report. Unknown id: empty state and a link back to `#/exam` |

`matchRoute` decodes the id the same way it decodes other segments. Nav: `모의고사` → `#/exam`, current on `exam`, `exam-run`, and `exam-report`. Footer `lab/` link and the build line stay.

User-visible strings stay Korean. Paths stay relative.

### Run state machine

```mermaid
stateDiagram-v2
  [*] --> Setup
  Setup --> Run: mic and recognition ok
  Setup --> Report: resume grades the open item, then no items left
  Run --> PartIntro: first item of a part
  Run --> Listening: later items
  PartIntro --> Listening: 2s
  Listening --> Preparing: prep_sec > 0
  Listening --> Recording: prep_sec == 0
  Preparing --> Recording: timer
  Recording --> Grade: timer or abandon during recording
  Grade --> PartIntro: next part
  Grade --> Listening: next item, same part
  Grade --> Report: cursor past the end
  Listening --> Abandoned: abandon during listen or prep
  Preparing --> Abandoned: abandon
  Grade --> Abandoned: abandon after a graded partial
  Abandoned --> Report
  Report --> [*]: rules comments, then optional AI
```

### Store helpers

- `appendExam(state, exam, storage)`
- `patchExam(state, id, patch, storage)` — shallow merge on the exam; `items` replaced by the caller
- `latestRunningExam(state)`
- `examAudioKey(examId, questionId)` → `exam:${examId}:${questionId}`

`resetState` already drops the JSON key. Leave recordings until `deleteAllRecordings`, matching practice. The settings copy can say exams are in the same backup file.

## 5. Implementation split

Two PRs, in order. Each stays inside one agent's review. PR 2 is based on PR 1.

### PR 1 — engine, store, unit tests, node E2E

Files: `js/exam-blueprint.js`, `js/exam-score.js`, `js/exam.js`, `js/exam.test.js`, `js/exam.e2e.test.js`, `js/store.js`, `js/store.test.js`, and the CONTRACTS engine section.

No routes and no CSS. `createExamRun` is callable with injected `createSession`, `grade`, `loadState`, `saveState`, and the clock.

Acceptance, all under `node --test`:

- `drawExam` on `data/questions.json` with seed `1` and blueprint `standard` returns 4/4/5/3/1/4, unique ids, parts in order, and every part-5 id has level `중급`.
- The same seed is stable. A second seed can differ. With `exclude` equal to a previous standard paper, no id repeats until a part's fresh pool is shorter than the draw (part 6: exclude 4, draw 4, the 4 are the other ids).
- Level `초급` borrows for parts 4, 5, and 6, marks `borrowed`, and never drops the part. Level `null` sets no `borrowed`.
- A pool shorter than the draw sets `shortfall` and does not duplicate ids.
- `examSummary` of totals 100, 50, 0 is overall 50 and band `Lv3–4`, label `예상 등급 (참고용)`. An empty part is `empty: true`, average 0.
- The run test uses the manual clock from `js/practice.test.js` and the real `createPracticeSession` (`mount: false`, stubbed `speakJapanese`, `openMicrophone`, `startCapture` returning a `Blob`). Smoke blueprint, real bank timings. Advancing the clock through each item yields three graded items, three `audio_id`s, `status: "completed"`, and a summary. `commentOnAnswer` is not imported and not called. A passed `warmup` spy is not required to load `js/ai.js`; the run passes `warmup() {}`.
- Abandon during `recording` keeps that graded item and stops the queue. Abandon during `listening` does not grade it.
- Persisting a placeholder before `start`, then constructing a new run from that state, grades the placeholder empty (`interrupted: true`) and continues at `cursor`. It does not call `speakJapanese` for the interrupted id.
- `normalizeState` keeps `exams` and still defaults a missing array to `[]`. Backup JSON has `audio_id` and no blob. The 21st exam drops the oldest.

### PR 2 — screens and Chrome E2E

Files: `js/views/exam.js`, `js/views/radar.js` (optional label only), `js/route.js`, `js/route.test.js`, `js/ui.js`, `css/style.css`, `tools/e2e-exam.mjs`, `.github/workflows/ci.yml`, and the CONTRACTS route section.

Acceptance:

- `matchRoute` names `#/exam`, `#/exam/run`, `#/exam/report/exam-1`.
- `#/exam` renders `data-screen="exam-setup"`. Start is disabled until the mic probe resolves `granted` and the recognition constructor exists. Denied mic shows `micDeniedHelp()` on this screen.
- A smoke run in the node harness, rendered through the view model, exposes `data-progress` and does not render `hints`, `answers.standard`, furigana, or Korean gloss while `phase` is `listening` or `recording`. Part 4 renders `situation`. Part 5 renders the image and does not render `panels` text.
- The report view shows the band label, the disclaimer, six radar spokes, per-item transcript, missed keywords, and both model answers. `commentOnAnswer` is invoked with `{ llm: false }` only after `status` is `completed` or `abandoned`. The AI button is present and does not fire by itself. After a click, a second call omits `llm: false` and the stored `grade.total` is unchanged.
- `tools/e2e-exam.mjs` follows `tools/e2e-result.mjs`: `python3 -m http.server`, `puppeteer-core`, `CHROME_PATH` or `/usr/bin/google-chrome`, `--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`. `evaluateOnNewDocument` installs a `SpeechRecognition` that emits one final result `私はテストです。` and a `getUserMedia` stub. It sets `__SJPT_EXAM_SMOKE__` and `__SJPT_EXAM_FAST__`. The script opens `#/exam`, clicks the start control, and waits for `data-screen="exam-report"`. It asserts three items, the text `예상 등급 (참고용)`, a numeric overall, and zero requests whose URL contains `webllm` or `huggingface`. Console errors fail the script.
- CI installs Chrome (`browser-actions/setup-chrome@v1` or the current major) and runs `node tools/e2e-exam.mjs` after `node --test`. `npm ci` already runs for kuromoji. Install `puppeteer-core` with `npm install --no-save puppeteer-core@23` inside the script, as `e2e-result.mjs` does, so `package.json` gains no browser dependency.

Manual check, desktop Chrome, not a CI gate: one `standard` item of each part (or a full `standard` if time allows) with a real mic. Confirm the beep, the part 4 marks, the part 5 picture with no panel text, refresh-resume grading the open item empty, and the report playback. The node and Chrome tests do not cover a real recognizer.

## 6. CONTRACTS edits

Add an M2 section. Replace the opening claim that there is no mock exam with a pointer to that section. Keep the M1 ownership table. Add a row, or a following paragraph, that names the exam files above and says the implementer may edit `docs/CONTRACTS.md` only to match this section.

State these rules in the new section:

- The screen drives `createPracticeSession` with `mount: false`, `ttsRate: 1`, and `warmup() {}`. It does not skip, retry, or switch to text.
- `gradeAnswer` is unchanged and is the only score. Call it once per finished item.
- Do not call `commentOnAnswer` while `status` is `running`. The "after every attempt" rule in the AI section applies to practice. The exam report calls it with `{ llm: false }` for findings and `repair`, then with the model only after `이 답 AI 다듬기`.
- `exams` is separate from `history`. Audio stays in `sjpt-audio`.
- Routes: `#/exam`, `#/exam/run`, `#/exam/report/:id`.
- The band label on an exam summary is `예상 등급 (참고용)`.

Also note, next to the practice AI bullet, that exam is the exception to calling `commentOnAnswer` immediately.

## 7. Open questions

Each default is already the spec above. Implement the default. Change the plan in the same PR as the code if a default is rejected.

1. **Follow the bank's 6 parts, or remap onto the official 7?** Default: bank parts and bank seconds. Official counts are used only as the draw size where the task is similar. Remapping would fight the grader.
2. **How long is the default sitting?** Default: `standard`, 21 items, 9 minutes 40 seconds of timers. `full` is the 27-minute, 60-item option.
3. **Part 5 is all 중급.** Default: still draw one on every unfiltered paper, and borrow 중급 when a level filter would otherwise leave the part empty. Say so on the report.
4. **Show the Japanese prompt?** Default: show `question.ja` on every part, hide Korean, furigana, hints, titles, part 5 panel text, and connector options. Part 4 `situation` stays.
5. **TTS rate.** Default: 1 during the exam. Profile 0.75 / 1.2 stays on the practice screen.
6. **Recent-question exclusion.** Default: the previous completed or abandoned exam only. `full` and `manual` ignore it.
7. **Level filter.** Default: off. The control exists and shows borrows before start.
8. **Tab hidden.** Default: the clock keeps running on a `setTimeout` schedule. The item is marked `backgrounded`.
9. **Refresh mid-item.** Default: that item was locked when TTS started. Resume grades it empty and continues. Abandon leaves it `미완`. No replay.
10. **Quit control.** Default: `시험 포기` and any hash change abandon immediately. `beforeunload` is the browser's own confirm.
11. **Where do exam scores live?** Default: `exams[]` only. They do not enter `history`, the weak box, or the practice radar.
12. **Overall score.** Default: unweighted mean of item totals, then `expectedLevel`. Official scoring is holistic; the disclaimer says so.
13. **Radar axes.** Default: six bank parts. Empty spoke label `출제 없음`. No 발음 axis.
14. **AI.** Default: no model and no `commentOnAnswer` during the run. Rules comment on the report via `{ llm: false }`. Polish is one button per item.
15. **Chrome in CI.** Default: add `tools/e2e-exam.mjs` to the test workflow, using the same puppeteer-core and fake-device setup as `tools/e2e-result.mjs`. The node E2E in `js/exam.e2e.test.js` is the logic gate and does not need Chrome.
16. **Manual cap.** Default: 40 items.
17. **Placeholder grading.** Default: empty transcript through `gradeAnswer`, not a hard-coded 0. Fluency can be non-zero. Do not change the grader to "fix" that in these PRs.
