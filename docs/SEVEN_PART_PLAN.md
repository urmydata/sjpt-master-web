# Seven-part plan

Planning only. This file is the spec for a later implementation. It does not change the app.

Written against `main` at `17d19f2` (116 questions, after #22 and #23). `docs/MOCK_EXAM_PLAN.md` was written against `b5cb511`, when the bank still had 60 questions and the mock was specified as six parts. That file stays the ceremony spec (one sitting, no pause, resume, rules score, model off until the learner asks). This file replaces its part list, its clocks, its draw counts, and its score math. The mock engine in PR #21 (`cursor/mock-exam-engine-41de`, read at `1dc59a2`) implements the old six-part blueprint. Section 4 says what that PR has to become. Section 5 is the merge order.

Scoring stays rules-only. Qwen3.5-2B (WebLLM) writes a comment when the learner asks. It does not read or write `total`, `breakdown`, `keywords`, `elements`, `expected_level`, `skills`, `validity`, or the exam level.

## Sources

Checked on 2026-11-29.

- [YBM, 샘플문제 / 시험 진행 안내](https://www.ybmsjpt.co.kr/content/SJP/sample/testSpeDirection.php). The brief's table matches this page cell for cell: parts, prep seconds, answer seconds, and item counts. No numeric cell needed a correction.
- [YBM, 시험구성, contentsCode=64](https://www.ybmsjpt.co.kr/common/template/viewContents.php?contentsCode=64). Same grid. Also: the result is Level 1–10; the four skills are 文法, 語彙, 発音, 流暢さ; scoring is multiple rating by trained native raters who hold an OPI credential; the first half of the test is easier.
- [YBM, Proficiency Guidelines, contentsCode=65](https://www.ybmsjpt.co.kr/common/template/viewContents.php?contentsCode=65). Can-do text for Level 1 through Level 10. There is no point table and no weight.
- [YBM mobile FAQ](https://m.ybmsjpt.co.kr/customer/csFaq.php). The result is a level. The four skills are 상/중/하 inside that level (the graph is not comparable across levels). There is no per-item point value; two or three raters score the whole audio holistically. An off-topic answer is not valid even when it is fluent. A longer answer helps only when it is on topic. The FAQ's "about 4 or 5 items per part" is looser than the table: parts 6 and 7 are 3 and 1. The table wins.

Two phrases in the brief are not cells in that table.

- "About 20 minutes of answer time plus prep" is the sitting once prompt audio is included. The countdown itself is **1011 seconds (16분 51초)**: 4×10 + 4×(3+6) + 5×(2+15) + 5×(15+25) + 4×(30+50) + 3×(30+40) + 1×(30+90). Answer time alone is 674 seconds (11분 14초). YBM's "시험 약 30분" includes the recorded questions. Orientation is a separate ~20 minutes, with no break after it. The setup screen states the 16분 51초 timer and says prompt audio is extra. It does not stretch any part's clock to force a round number of minutes.
- Part 2's prep is 3 seconds on both YBM pages. A secondary write-up has said 2 seconds. This plan uses 3, the same call `docs/MOCK_EXAM_PLAN.md` already made.

Official names, which `PART_META` will use. The Japanese name is the part's task name on the YBM table. The Korean name is the table's Korean label, stored in full.

| 부 | `PART_META.name` | 일본어 | 문항 | 준비 | 답변 |
| --- | --- | --- | --- | --- | --- |
| 1 | 자기소개 | 自己紹介 | 4 | 0 | 10 |
| 2 | 그림 보고 답하기 | 簡単な応答 | 4 | 3 | 6 |
| 3 | 대화 완성 | 敏速な応答 | 5 | 2 | 15 |
| 4 | 일상 화제에 대해 설명하기 | 短い応答 | 5 | 15 | 25 |
| 5 | 의견 제시 | 長い応答 | 4 | 30 | 50 |
| 6 | 상황 대응 | 場面設定 | 3 | 30 | 40 |
| 7 | 스토리 구성 | 連続した絵 | 1 | 30 | 90 |

시사일본어학원 reprints the same seconds and glosses part 2 as "그림을 보고 간단한 질문에 답하기" and part 7 as four continuous pictures told as one story. A candidate note (the fishbowl example: one picture, one short question, one short sentence) is a description of that task shape. It is not an item this bank copies.

## This bank today

`data/questions.json` at `17d19f2` is `version: 1`, 116 questions. Timings are uniform per part. Counts below are the legacy parts.

| 레거시 | 이름 | 문항 | 준비/답변 | 수준 (초/중/상) | 화면 | 음절 min–max |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 기초 질문 | 20 | 0/10 | 9 / 9 / 2 | 일본어 질문 | 10–20 한 문항부터 30–70 여섯 문항 |
| 2 | 그림 묘사 | 16 | 0/20 | 2 / 11 / 3 | `assets/img/Q2-nn.webp`, `visual.elements` | 30–65. 모범 답 약 48–88모라 |
| 3 | 일상 대화 완성 | 20 | 0/20 | 5 / 11 / 4 | 사과·부탁·거절 등 화행. 그림 없음 | 30–55 |
| 4 | 질문하기 | 18 | 0/20 | 0 / 9 / 9 | 한국어 `situation`, 질문 3개, `segments` 0–6 / 6–13 / 13–20 | 45–75 |
| 5 | 4컷 만화 | 12 | 20/40 | 0 / 12 / 0 | `assets/img/Q5-nn.webp`, `panels`, `connectors` | 100–140 |
| 6 | 의견 제시 | 30 | 20/40 | 0 / 13 / 17 | 일본어 의견 질문 | 110–160 |

`js/content.js` `PART_META` and `tools/build-content.mjs` `PART_TIMING` store the legacy seconds. `js/timer.js` `PART4_MARKS_SEC` is `[6, 13]`. `js/practice.js` fires those marks, at 1320Hz, only when `question.part === 4`, and `taskBrief` prints each segment as `0–6초 · 가이드`. The same brief prints connector options (`そこで` and the rest) during the answer. Those options are the story's answer key.

The validator requires `id` to look like `Q3-01` and to match `question.part`. Images are required on parts 2 and 5 only. `situation` and `segments` are required on part 4 and forbidden elsewhere. `panels` and `connectors` are required on part 5 and forbidden elsewhere.

## 1. Bank remap

`data/questions.json` becomes `version: 2`. Every legacy id string stays. The digit in `Q6-01` remains the legacy part. `question.part` becomes the official part. `question.legacy_part` stores the old part (null on new items). `question.task` is one of `intro`, `picture-fact`, `dialogue`, `explain`, `opinion`, `situation`, `story`.

| 레거시 id | 문항 | 새 파트 | `task` | 처리 |
| --- | --- | --- | --- | --- |
| `Q1-01`–`Q1-20` | 20 | 1 | `intro` | 질문 유지. 음절만 시계에 맞춤. `Q1-15`–`Q1-20`은 아래 예외 |
| `Q2-01`–`Q2-16` | 16 | 2 | `picture-fact` | 그림과 id는 유지. 과제를 6초 사실 질문으로 바꿈. 수준은 전부 `초급` |
| `Q3-01`–`Q3-20` | 20 | 6 | `situation` | `subtype: "speech-act"`. 그림은 만들지 않음 |
| `Q4-01`–`Q4-18` | 18 | 6 | `situation` | `subtype: "three-questions"`. 상황 글과 질문 3개는 유지. 초 구간은 삭제 |
| `Q5-01`–`Q5-12` | 12 | 7 | `story` | 그림 파일명 유지. 모범 답을 90초에 맞게 늘림 |
| `Q6-01`–`Q6-30` | 30 | 5 | `opinion` | 주장 문항 그대로. 모범 답을 50초에 맞게 조정 |
| `Q3N-01`–`Q3N-15` | 15 | 3 | `dialogue` | 신규 |
| `Q4N-01`–`Q4N-15` | 15 | 4 | `explain` | 신규 |

116 + 30 = **146**. Against the official paper (4 / 4 / 5 / 5 / 4 / 3 / 1) the bank is 5.0×, 4.0×, 3.0×, 3.0×, 7.5×, 12.7×, 12×. The new parts are the 3× floor. No further items in this plan.

`register` is `polite`, `casual`, or `honorific`. Default `polite`. New part 3 items set it per row below. Legacy items stay `polite`.

### New part 3 — 대화 완성

Official part 3 is a fast reply, 2 seconds to think and 15 seconds to answer, in a complete sentence. Sitting notes put a picture next to the heard line and care about register (a friend versus a superior). Each new item has a picture. The official table does not print the word "picture" on this row; the picture is this app's reading of the task, and the content PR includes the file.

Fifteen original items. Do not transcribe a published YBM item.

| id | 수준 | register | 상대 | 화행 | 장면 |
| --- | --- | --- | --- | --- | --- |
| Q3N-01 | 초급 | casual | 친구 | 수락 | 점심 제안 |
| Q3N-02 | 초급 | casual | 친구 | 거절 | 영화 제안, 이유가 한 가지 |
| Q3N-03 | 초급 | polite | 점원 | 정보 | 매장에서 드시고 가시는지 |
| Q3N-04 | 초급 | polite | 역무원 | 정보 | 가는 역 |
| Q3N-05 | 초급 | casual | 같은 반 | 정보 | 숙제를 끝냈는지 |
| Q3N-06 | 중급 | polite | 선배 | 거절 | 회식 제안 |
| Q3N-07 | 중급 | polite | 이웃 | 사과 | 소리가 크다는 말 |
| Q3N-08 | 중급 | polite | 점원 | 요청 | 품절, 다른 상품을 물어봄 |
| Q3N-09 | 중급 | polite | 호텔 | 정보 | 금연실을 고르고 세부 한 가지 |
| Q3N-10 | 중급 | polite | 동료 | 수락 | 대신 근무, 조건을 하나 |
| Q3N-11 | 중급 | polite | 선생님 | 사과 | 지각 이유 |
| Q3N-12 | 상급 | honorific | 거래처 | 제안 | 회의 시간을 바꿈 |
| Q3N-13 | 상급 | honorific | 상사 | 감사 | 발표 칭찬에 겸손하게 |
| Q3N-14 | 상급 | polite | 의사 | 정보 | 증상을 짧게 |
| Q3N-15 | 상급 | honorific | 면접관 | 이유 | 그 회사인 이유 하나 |

Fields the generator must emit: `cue` (the line just heard; this is also `question.ja` and `ja_tts`), `interlocutor` (the Korean label, shown because it is the task), `expected_act` (수락, 거절, 사과, 감사, 정보, 요청, 제안, 이유), `image: "assets/img/Q3N-nn.webp"`. Syllables: 초급 12–32, 중급 18–45, 상급 24–51. The 15-second tight cap below is 51, so 상급 max stays on that cap.

Pictures: one flat scene, no readable letters, long side at most 1600 px, WebP quality 80, same as `content/source/README.md`. Fifteen files, one per id.

### New part 4 — 일상 화제에 대해 설명하기

A short explanation of an everyday topic, with a reason. 15 seconds to think, 25 seconds to answer. Text and audio, no picture. This is not a for/against essay; that task is part 5.

| id | 수준 | 주제 |
| --- | --- | --- |
| Q4N-01 | 초급 | 평소 아침 식사 |
| Q4N-02 | 초급 | 학교나 회사까지 가는 방법 |
| Q4N-03 | 초급 | 일요일에 하는 일 |
| Q4N-04 | 초급 | 자주 가는 가게 |
| Q4N-05 | 초급 | 오늘 날씨와 옷차림 |
| Q4N-06 | 중급 | 일본어를 공부하는 방법 |
| Q4N-07 | 중급 | 취미를 시작한 이유 |
| Q4N-08 | 중급 | 스트레스를 푸는 방법 |
| Q4N-09 | 중급 | 좋아하는 계절과 이유 |
| Q4N-10 | 중급 | 하루 중 전화기를 쓰는 방식 |
| Q4N-11 | 중급 | 마음에 드는 동네 |
| Q4N-12 | 상급 | 여행을 준비하는 순서 |
| Q4N-13 | 상급 | 일과 쉬기를 나누는 방법 |
| Q4N-14 | 상급 | 친구 선물을 고르는 기준 |
| Q4N-15 | 상급 | 바쁜 한 주를 정리하는 방법 |

These topics sit near some part 1 questions. Part 1 stays a 10-second direct question ("취미는 무엇입니까"). Part 4 asks for a short explanation plus a reason, in new sentences. Do not copy a part 1 prompt into `Q4N-*`. Syllables: 초급 24–55, 중급 32–70, 상급 40–86.

### Ids

Keep the 116 strings. Do not renumber.

A rename to `Q{newPart}-nn` would break `#/q/Q6-01`, `history[].question_id`, IndexedDB keys `{timestamp}-{questionId}`, and the image paths `assets/img/Q2-01.webp` and `assets/img/Q5-01.webp`. An alias map can paper over a rename, and then every backup and every link depends on that map forever. The stable string is the map.

New ids are `Q3N-01`–`Q3N-15` and `Q4N-01`–`Q4N-15`. The `N` keeps them off `Q3-01` and `Q4-01`, which now live in part 6.

Validator:

- Legacy: `/^Q([1-6])-(\d{2})$/`. The captured digit equals `legacy_part`. `part` equals the table above.
- `Q3N-nn` has `part === 3` and `legacy_part === null`. `Q4N-nn` has `part === 4` and `legacy_part === null`.
- `task` is required and matches the table.

`js/bank-map.js` exports the pure table `partForLegacyId(id) → 1|2|5|6|7` and `migrateStoredPart(questionId, storedPart)`. Screens and `normalizeState` both use it. No second copy of the table in the grader.

### History in `localStorage`

Key stays `sjpt_user_data_v1`. `normalizeState` gains `schema`. Missing or `schema < 2` is a legacy blob.

On that blob, once:

- For each `history[]` row, set `legacy_part` to the stored `part` (or the digit in the id when `part` is absent). Set `part` from `partForLegacyId(question_id)`. Leave `score`, `breakdown`, `transcript`, `expected_level`, and `is_weak` alone. Do not call `gradeAnswer`.
- An id the table does not know keeps its stored `part`. The radar ignores a part outside 1–7. The row stays in the list.
- If `exams[]` is already present (PR #21 may have merged, or a backup may contain it), rewrite each item's `part` the same way and set `bank_version: 1` when that field is missing. Leave `blueprint` as the paper that was sat. A report whose `bank_version` is not `2` shows `6부 구성으로 본 시험입니다.`
- Set `schema: 2`.

Rows written after the migration store `question.part` as the new part and `grade_version: 2` once the new grader is in. Until that grader ships, new rows have no `grade_version`; the result screen treats a missing `grade_version` with the old breakdown keys (`keywords`, `amount`, `fluency`, `completion`) as version 1.

`partAverages` buckets are 1 through 7. After migration, old part 3 and part 4 attempts sit in part 6, old part 6 attempts sit in part 5, and old part 5 attempts sit in part 7. Parts 3 and 4 read `기록 없음` until someone answers a new item. That is the remap, not a dropped history.

Audio keys do not contain the part number. They keep working.

### Syllable ranges

`grading.syllables` is a mora band. `estimateMora` and `amountCeiling` stay: the ceiling is the greater of `1.6 × max` and `answer_sec × 5.5`. A max above `floor(round(answer_sec × 5.5) / 1.6)` makes the 1.6× term louder than the clock, so a long answer still gets full amount on a short timer. The rescale puts max on that tight cap.

```js
function syllableCap(answerSec) {
  const cap = Math.round(answerSec * 5.5);
  return { cap, tight: Math.floor(cap / 1.6) };
}

function rescaleSyllables(min, max, oldSec, newSec) {
  const scale = newSec / oldSec;
  let nextMin = Math.max(4, Math.round(min * scale));
  let nextMax = Math.round(max * scale);
  const { tight } = syllableCap(newSec);
  nextMax = Math.min(tight, Math.max(nextMin + 4, nextMax));
  if (nextMin > nextMax - 4) nextMin = nextMax - 4;
  return { min: nextMin, max: nextMax };
}
```

Tight caps: 6초 → 20, 10초 → 34, 15초 → 51, 25초 → 86, 40초 → 137, 50초 → 171, 90초 → 309.

Apply `rescaleSyllables` to every legacy item except part 2 and except `Q1-15`–`Q1-20`.

| 구간 | 예전 시계 | 척도 | 결과 |
| --- | --- | --- | --- |
| 파트 1, 10–20 / 12–25 / 15–30 | 10초→10초 | 1 | 그대로. max가 34 이하 |
| 파트 1, 20–35 | 10초→10초 | 1 | 20–34 |
| 파트 1, 25–40 | 10초→10초 | 1 | 25–34. `Q1-13`, `Q1-14` |
| 파트 1, 30–70 | 10초→10초 | 1 | 공식이 30–34를 내므로 쓰지 않음. 아래 예외 |
| 옛 파트 3 → 파트 6 | 20초→40초 | 2 | 30–50은 60–100, 35–55는 70–110 |
| 옛 파트 4 → 파트 6 | 20초→40초 | 2 | 45–70은 90–137, 50–75는 100–137 |
| 옛 파트 6 → 파트 5 | 40초→50초 | 1.25 | 110–150은 138–171, 120–160은 150–171 |
| 옛 파트 5 → 파트 7 | 40초→90초 | 2.25 | 100–140은 225–309 |

`Q1-15`–`Q1-20` are the collapse. Their model answers are about 70–84 mora on a 10-second clock, and the formula yields 30–34. They stay in part 1. Rewrite the question so one or two sentences answer it, and set syllables to 12–28 for the 초급 pair (`Q1-15`, `Q1-17`) and 16–34 for the 중급 four (`Q1-16`, `Q1-18`, `Q1-19`, `Q1-20`).

Acceptance for every item, including the new ones: `estimateMora(answers.standard.ja)` and the advanced answer both fall inside `[min, max]`. Short opinions and short stories gain a sentence of the same claim or the same four panels. Long part 1 answers lose a sentence. Part 2 is not trimmed; it is rewritten, next section. The validator fails the build when a model answer sits outside the band or when `max` exceeds that part's tight cap.

### Picture items at 6 seconds

The sixteen part 2 items are scene descriptions ("写真の状況を説明してください") written for 20 seconds. A 6-second window holds about 33 mora at the fast end of the amount curve, and the model answers are 48–88 mora. Leaving the prompt in place and only shrinking the band would score the published model answer as too long and would still be the wrong task. Official part 2 is one short fact from the picture.

For each `Q2-*`:

- Keep the WebP and the id.
- Replace `question.ja` with one factual question the picture can answer: a count, a place, an action, or a single direction step. The writer looks at the file and picks one visible fact. `Q2-03` may stay a one-sentence direction; it does not become a paragraph.
- Set `level` to `초급` on all 16. A 6-second fact does not carry a 상급 label. The part cap in section 3 is Level 3 anyway.
- Set syllables to `{ min: 8, max: 18 }` on all 16. Do not run `rescaleSyllables` on these.
- Rewrite `answers.standard` and `answers.advanced` to one or two short sentences inside that band. The advanced line adds one detail, still at or under 18 mora.
- Keep `visual.elements` as author notes. The report may show them under `그림 메모 (채점 안 함)`. They are not required elements. The scored element is the one fact group.
- One keyword group, OR of the fact's synonyms (`@` slots still work for a place or a time). A second group is allowed only as an alternate wording of the same fact.

On screen the picture is visible from the start of the prompt, through the 3-second prep, and through the 6-second answer. The Japanese question stays on screen. `speakJapanese` resolves immediately when the machine has no Japanese voice, and a hidden question would then be unanswerable. The same choice is already in the mock plan. There is no beep inside the 6 seconds.

A description that never states the fact is off-topic. The validity gate in section 3 caps it. A description that states the fact and then keeps going is on topic and loses amount once it passes the ceiling.

## 2. Timings, beeps, and part UI

`PART_TIMING` and `PART_META` become the official table in Sources. Every question's `timing` is copied from its new part, so the validator's existing "timing matches the part" check still holds.

| 파트 | 준비 | 답변 | 연습 화면 | 소리 |
| --- | --- | --- | --- | --- |
| 1 자기소개 | 0 | 10 | 일본어 질문 | 답변 시작·끝 880Hz |
| 2 그림 보고 답하기 | 3 | 6 | 그림은 읽기 시작부터. 사실 질문. `visual` 목록은 숨김 | 같은 880Hz. 중간 비프 없음 |
| 3 대화 완성 | 2 | 15 | 그림, `interlocutor`, 들은 문장 | 같은 880Hz |
| 4 일상 화제 설명 | 15 | 25 | 일본어 질문. 그림 없음 | 같은 880Hz. 6초·13초 비프 없음 |
| 5 의견 제시 | 30 | 50 | 일본어 질문 | 읽기 후 준비, 답변 시작·끝 880Hz |
| 6 상황 대응 | 30 | 40 | 화행 문항은 일본어 질문. 질문 3개 문항은 한국어 `situation`과 가이드 세 줄 | 같은 880Hz. 구간 비프 없음 |
| 7 스토리 구성 | 30 | 90 | 그림만. 컷 설명과 접속사 보기는 답변 중에 숨김 | 읽기 후 준비, 답변 시작·끝 880Hz |

The 6-second and 13-second marks belong to "ask 3 questions", which leaves part number 4. They were cut for a 20-second window (0–6, 6–13, 13–20). On a 40-second situation they are the wrong scaffold, and on the new part 4 they would fire during an explanation that never had them. Remove `PART4_MARKS_SEC`, the 1320Hz mark beep, `part4Marks`, `part4Notice`, and the `6초` / `13초` list in `js/ui.js`. The three guides remain as an ordered list with no clock prefix and no current-row highlight. `Attempt.part4Marks` becomes always `null`. Tests that assert `{ at6: true, at13: true }` are deleted with the feature.

`taskBrief` stops rendering `connectors.steps`. Those strings are the scoring key. Panel captions stay off the recording screen; the question body already shows the image and not the captions. The result screen shows captions, connector steps, and the three guides after the grade.

Part 6 `segments` lose `start_sec` and `end_sec`. The generator stores `prompts: [guide, guide, guide]` (three Korean guide strings). The element rubric counts sentences that end in `か` or `？`, in order, the way `part4Elements` does today.

`questionsByPart`, the home list, the select screen, the browse route, and the radar all walk parts 1–7. A part with no attempts is 0 and `기록 없음`. User-visible part names come from `PART_META.name`.

Practice is still one question. Part-intro cards are a mock-exam concern and stay in section 4.

Until the beep removal ships, `question.part === 4` would attach the old marks to the new explanation items. The content PR therefore gates the existing beep on `subtype === "three-questions"` so a merged bank does not beep during part 4. The timing PR deletes the beep entirely, including that gate.

## 3. Grader

`gradeAnswer` stays synchronous and pure given the transcript, the attempt's silence and fillers, and the token list. It does not call WebLLM. It does not import `js/ai.js`.

The tokenizer is kuromoji, already behind `lab/analyze.js` `analyzeJapanese(text, tokens)` and `js/grader-tokenize.js`. The lab's finding rules stay as they are. The grader calls `analyzeJapanese`; it does not edit `lab/`. Boot warms the tokenizer before the first grade of a session, once, not between mock-exam items. A cold call still returns a score and sets `grammar_source: "endings"` and `vocab_source: "surface"`. A warm call sets both sources to `"kuromoji"`. The UI does not regrade when the dictionary finishes later. Tests that want findings pass tokens in. Two calls with the same tokens return the same `total`.

### Practice score, 0–100

Label on screen: `앱 연습 배점`. The number is the sum of the four slices. Pronunciation is not a slice.

| 조각 | 최대 | 내용 |
| --- | --- | --- |
| 과제 수행 `task` | 35 | 키워드 20, 문형 5, 필수 요소 10 |
| 문법 `grammar` | 20 | 조사·활용 지적 12, 문장 완결과 경어 8 |
| 어휘 `vocab` | 15 | 모범 답 내용어 포함 9, 서로 다른 내용어 6 |
| 유창성 `fluency` | 30 | 발화량 14, 속도 8, 쉼 5, 필러 3 |

`SCORE_WEIGHTS` becomes `{ task: 35, grammar: 20, vocab: 15, fluency: 30 }`. The old keys `keywords`, `amount`, `fluency`, `completion` leave the new result. Version-1 history rows still have them and the result screen renders whichever keys are stored.

Keywords keep today's matchers: whitespace-insensitive text, the stem hint, `pattern` regexes, and `@` slots. Groups split 20 evenly. An empty `patterns.alternatives` folds the 5 into the keyword pool. Required elements split 10 by `covered / required`. The topic element and the keyword group often look at the same words. That overlap is the contract: the keyword slice pays for coverage, the element slice pays for the moves the part lists below.

Grammar, warm tokenizer:

- Findings slice starts at 12. Each `analyzeJapanese` finding deducts 3, except `kind: "filler"` (fluency owns fillers). Floor 0, so four counted findings empty the slice.
- A `kind: "politeness"` finding is skipped when `register === "casual"` and the message does not contain `섞여`. A mix of です/ます and plain style still deducts. Casual items are allowed to be plain; a polite item is not.
- Completion slice, 8 points. Empty text is 0. No sentence ending is 2. A plain ending is 4. A です/ます ending is 6. `register === "casual"` with a plain ending is 6. An honorific (`ございます`, `いただけ`, `申し上げ`, `おります`) adds 2 when register is not `casual`, capped at 8. A final particle in `をにでへとがは` subtracts 3.
- Cold tokenizer: findings slice is not a free 12 and not a zero. Completion is scaled by 20/8 onto the whole grammar score (a polite ending scores 15). The warning string is `문법 사전을 아직 읽지 못했습니다. 문법 점수는 문장 완결과 경어만 반영했습니다.`

The old "part 6 honorific forces completion to 15" rule is removed. Honorific speech on a situation item is the element and the +2, not an automatic full skill.

Vocabulary, warm tokenizer. Content lemmas are nouns, verbs, and adjectives from the standard answer, dropping する, いる, ある, です, and ます. Coverage is `9 × hit / lemmas` when the answer has any, else 9. Variety is unique content lemmas in the transcript, full at the target below, linear underneath, and no extra past the target. Cold path: coverage is the keyword-group hit ratio times 9; variety counts kanji or katakana runs of at least two characters against the same target.

| task | 다양성 만점 |
| --- | --- |
| intro | 4 |
| picture-fact | 3 |
| dialogue | 6 |
| explain | 8 |
| situation | 10 |
| opinion | 12 |
| story | 16 |

Fluency:

- Amount is today's `scoreAmount` times 14/30, then 0 when validity is not `ok`. `elapsedMs` still does not change amount. Silence stays in the pause term.
- Rate is 8 inside 3.5–5.5 mora per second of `elapsedMs`. It falls linearly to 0 at 2.0 and at 7.0. Zero mora or zero elapsed is 0.
- Pauses start at 5 and lose 2 per pause of at least 2.5 seconds, floor 0.
- Fillers start at 3 and lose 1 per filler after the first, floor 0.

A silent attempt scores 0 on every slice, including fluency. Today's fluency starts at 15 before any pause; that goes away.

### Validity

`validity` is `missing`, `invalid`, or `ok`.

- `missing`: the transcript is empty or whitespace. Every slice is 0. Level is 1. `cap_reason` is `validity`.
- `invalid`: the topic element for that part is missed. `task` is 0. The amount term inside fluency is 0. Grammar, vocabulary, rate, pauses, and fillers still score, so a fluent wrong answer can show a practice score. The level is capped at 2 and the screen says `과제 불성립`. Fluency's 상/중/하 cannot be 상 (cap the mark at 중).
- `ok`: the topic element hit. Other missed elements only reduce the 10-point slice.

Topic element:

| task | 빠지면 invalid |
| --- | --- |
| intro | 키워드 그룹이 하나도 안 맞음 |
| picture-fact | 사실 그룹이 안 맞음 |
| dialogue | `expected_act` 패턴이 안 맞음 |
| explain | 주제 키워드가 안 맞음 |
| opinion | 키워드 그룹이 하나도 안 맞음 |
| situation / speech-act | 키워드 그룹이 하나도 안 맞음 |
| situation / three-questions | `か`로 끝나는 문장이 하나도 없음 |
| story | 네 컷 중 맞은 컷이 1개 이하 |

An opinion that hits the topic words and never says 思います is `ok` and misses the 주장 element. An opinion on the wrong topic is `invalid` even if it is long and fluent. A story that covers two panels is `ok` and loses the other panels' element points.

### Level

The headline is a single level, 1 through 10. Label: `예상 레벨`. The practice score stays on screen under that label, as `앱 연습 배점`.

`levelFromPracticeScore(total)`:

| 점수 | 레벨 |
| --- | --- |
| 95–100 | 10 |
| 88–94 | 9 |
| 80–87 | 8 |
| 70–79 | 7 |
| 60–69 | 6 |
| 50–59 | 5 |
| 40–49 | 4 |
| 25–39 | 3 |
| 10–24 | 2 |
| 0–9 | 1 |

Then the item level is the minimum of that raw level, the question-level cap, the part cap, and the validity cap.

| `question.level` | 상한 |
| --- | --- |
| 초급 | 4 |
| 중급 | 8 |
| 상급 | 10 |

| 파트 | 상한 |
| --- | --- |
| 1 | 4 |
| 2 | 3 |
| 3 | 6 |
| 4 | 7 |
| 5 | 10 |
| 6 | 8 |
| 7 | 9 |

A perfect 초급 part 1 answer has raw level 10, question cap 4, part cap 4, so the screen shows level 4. `capped_from` is 10 and `cap_reason` is `question_level` when that cap is the lowest, else `part` or `validity`. The guidelines in contentsCode=65 are why the caps exist: Level 9–10 is sustained opinion on unfamiliar and social topics, and a 10-second self-introduction cannot show it. The part 2 cap is 3 because the task is one fact. The 중급 cap is 8, so a strong story or a mid-level opinion can pass 7 and still cannot show 9–10 on that item alone. A 상급 opinion can show 10.

`expected_level` on a version-2 grade:

```js
{
  label: "예상 레벨",
  level: 4,
  band: "Lv4",
  capped_from: 10,
  cap_reason: "question_level" // or "part" | "validity" | null
}
```

`expectedLevel` (the five bands, label `예상 등급 (참고용)`) stays in the file for version-1 rows. New grades do not use it.

Skill marks use the slice ratio, not the capped level. 상 at 0.80 and above, 중 at 0.50 and above, otherwise 하. The row is the official four skills. Pronunciation is `{ points: null, label: "측정 불가" }` and has no mark. The item caption is `문항 기준`. These marks are this app's reading of the answer. They are not YBM's within-level graph. The disclaimer says so.

```js
skills: {
  grammar: { points, max: 20, mark },
  vocab: { points, max: 15, mark },
  pronunciation: { points: null, max: null, mark: null, label: "측정 불가" },
  fluency: { points, max: 30, mark }
}
```

과제 수행 is the 35-point slice in the practice breakdown. It is not a fifth 상/중/하. YBM's four skills do not include a separate task axis; the task is the validity gate and the practice score.

### Exam level

A mock exam does not average item levels and does not feed the mean practice score to `levelFromPracticeScore`. A capped part 1 would drag a strong paper down, and a high practice score on easy items would inflate it. Official scoring is holistic. The app's version, fixed:

1. A part is sustained when it has at least one graded item and the number of `ok` items is at least half the graded items, rounding up (`ok * 2 >= graded`). One story item sustains part 7. Two of three situation items sustain part 6. Two of five dialogue items do not.
2. A sustained part's evidence is the minimum of its part cap and the median of its `ok` item levels (for an even count, the lower of the two middle levels).
3. `supported` is the maximum evidence among sustained parts, or 1 when none are sustained.
4. No `ok` item in part 5: `supported = min(supported, 8)`. Level 9–10 needs an opinion the paper actually contained.
5. No `ok` item in part 4 and none in part 5: `supported = min(supported, 6)`.
6. No `ok` item in parts 4, 5, 6, or 7: `supported = min(supported, 4)`.
7. When more than half of all graded items are `missing` or `invalid`, the level is at most 3.
8. Clamp to 1–10.

The report's secondary number is the arithmetic mean of item practice scores, including invalid items, rounded half up to one decimal, labeled `앱 연습 배점`. The headline is `예상 레벨` plus the integer from the steps above.

Exam skill marks average each skill's ratio across `ok` items only. No `ok` item: every mark is 하. Pronunciation stays `측정 불가`. The caption is `이번 시험 기준`.

### Disclaimer

Shown on the practice result and on the exam report, in Korean:

`이 결과는 공식 SJPT 성적이 아닙니다. 공식 시험은 문항 배점 없이 1–10레벨로 평가하고, 문법·어휘·발음·유창성을 그 레벨 안의 상·중·하로 보여 줍니다. 여기의 레벨과 상·중·하는 규칙으로 추정한 값입니다. 발음은 측정하지 않아 「측정 불가」로 표시합니다.`

Next to the AI control, keep the existing meaning and add this sentence: `AI 코멘트는 점수와 레벨을 바꾸지 않습니다.`

### What the model may do

`commentOnAnswer` still returns findings, `repair`, and an optional rewrite. The rewrite is kept only when the lab's validation accepts it. `accepted: true` changes the comment, never the grade. The grade's grammar points come from the grader's own call to `analyzeJapanese`, stored on the grade, so a later comment cannot move `total`. Practice may still call the comment after the attempt. The exam still waits until the report, and the 2B model still waits for `이 답 AI 다듬기`. Those timing rules stay as `docs/MOCK_EXAM_PLAN.md` wrote them.

### Per-part rubrics

This is the CONTRACTS text for the seven tasks. Required elements are ordered. The first one listed is the topic element from the validity table.

**1. `intro`.** Elements: `답` (any keyword group), `문장` (a finished ending), `경어` (です/ます). Pattern: the item's existing alternatives, usually です or と申します. A name with no keyword is `invalid`.

**2. `picture-fact`.** Elements: `사실` (the single fact group). Pattern: a short です/ます sentence; fold the 5 into keywords when the item has no pattern block. `visual.elements` are not elements. Register `polite`. One missed fact is `invalid` even when the description is fluent.

**3. `dialogue`.** Elements: `화행` (a matcher list on `expected_act`: 수락 いいですね / 行きたい, 거절 ちょっと / できません / 難しい, 사과 すみません / ごめんなさい, 감사 ありがとう, 정보 a content keyword of the cue's answer, 요청 お願いします / ください, 제안 a time or いかが, 이유 から / ので), `대우` (casual: a plain ending is covered and a です/ます ending is missed; polite: `POLITE_STYLE`; honorific: polite style plus one of ございます / いただけ / 申し上げ / いらっしゃ / おります). Missing `화행` is `invalid`. Missing only `대우` is `ok` and loses that element's share of the 10.

**4. `explain`.** Elements: `설명` (any topic keyword group), `이유` (から, ので, ため, 理由, or a second sentence that itself hits a keyword). Missing `설명` is `invalid`. Missing only `이유` is `ok`.

**5. `opinion`.** Elements: `주장` (思います, 考えます, 賛成, or 反対, with today's stem rule), `이유` (one of まず, 第一, 次に, また, から, ので, 理由), `결론` (したがって, だから, or 結論). Missing every keyword group is `invalid`. Missing 주장 while the topic words hit is `ok`.

**6. `situation`, `speech-act`.** Elements: `화행` (any keyword group), `경어` (です/ます or an honorific), `문장` (a finished ending). Missing every keyword group is `invalid`. These items have no picture.

**6. `situation`, `three-questions`.** Elements: the three `prompts` strings, in order. A sentence ending in か or ？ covers the next uncovered guide, the way the current part 4 counter does. Zero such sentences is `invalid`. The Korean `situation` stays on screen during prep and answer. No timed segments.

**7. `story`.** Elements: one per panel, labeled with `panel.label`, covered when that panel's keyword group hits (today's `part5Elements` panel half), then one per connector step, covered when any `options[].ja` hits as text. The topic gate is the panel count: 0 or 1 covered panel is `invalid`; 2, 3, or 4 is `ok`. Connector misses only reduce the element slice. Captions and connector options stay off the recording screen.

## 4. Mock exam

PR #21 and `docs/MOCK_EXAM_PLAN.md` assume six bank parts. `EXAM_BLUEPRINTS.standard` is `{ 1: 4, 2: 4, 3: 5, 4: 3, 5: 1, 6: 4 }` (21 items, bank clocks, 9분 40초). `smoke` is `{ 1: 1, 2: 0, 3: 0, 4: 1, 5: 1, 6: 0 }`. `examSummary` averages `grade.total` and passes the mean through `expectedLevel`, so the band is still `Lv9–10` style. The report copy talks about six spokes and the old weights. None of that matches a 7-part paper.

After this plan, `standard` is the official paper:

| 파트 | 출제 | 은행 | 준비 | 답변 |
| --- | --- | --- | --- | --- |
| 1 | 4 | 20 | 0 | 10 |
| 2 | 4 | 16 | 3 | 6 |
| 3 | 5 | 15 | 2 | 15 |
| 4 | 5 | 15 | 15 | 25 |
| 5 | 4 | 30 | 30 | 50 |
| 6 | 3 | 38 | 30 | 40 |
| 7 | 1 | 12 | 30 | 90 |

**26 items. Timer 1011초 (16분 51초).** Part-intro cards stay 2 seconds each, first item of a part only: 14 seconds on top. Prompt audio is on top of that and is what moves the sitting toward about 20 minutes. The setup line is `타이머 16분 51초, 질문 읽기 별도. 오리엔테이션은 포함하지 않습니다.`

Part 6's three draws are stratified: 2 `speech-act` and 1 `three-questions`. A paper of three apologies would never practice the question task, and a paper of three question-sets would never practice a speech act. `drawExam` takes a part quota `{ speech-act: 2, "three-questions": 1 }` and otherwise keeps today's fresh-then-stale, level-borrow, and shortfall rules. Other parts have one task and stay a single count.

`full` draws the whole bank: 20 / 16 / 15 / 15 / 30 / 38 / 12 = 146 items, **7699초 (128분 19초)**. The button shows that duration. It is not the default. `manual` stays a learner-picked list, cap 40, order by part then by the order picked. `smoke` becomes one item from each part, `{ 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1 }`, still hidden behind `__SJPT_EXAM_SMOKE__`. The fast clock (`__SJPT_EXAM_FAST__`) still overwrites a cloned timing to prep 0 and answer 1 and still does not edit the bank. The part 6 smoke item is whichever subtype the seed draws; the node test fixes the seed.

Level filter behavior carries over. Part 7 is all 중급, part 2 is all 초급 after the relabel, and parts 5 and 6 have no 초급. Borrowing and the `난이도 대체` marker stay. The unfiltered paper is still one form that gets harder, not three level forms.

Scoring changes inside the same run shape. Each finished item is graded once, before the next prompt, with the section 3 grader. The summary stores `examLevel` from section 3, the mean practice score, and the four skill marks. It does not store a five-band `expectedLevel`. The radar has seven spokes. Empty spoke label stays `출제 없음`. There is still no pronunciation axis; the skill row carries `측정 불가`.

Ceremony that does not change: mic and recognition pre-check, `ttsRate: 1`, `warmup() {}` so the 2B model cannot load between items, no pause, no retry, no notes, Japanese prompt visible, Korean gloss and furigana hidden, part 7 captions hidden until the report, hash-change abandon, refresh grades the open item empty, `exams[]` separate from `history`, audio in `sjpt-audio`. The report still runs `{ llm: false }` for findings and waits for the button before the model. The grader's tokenizer warm happens once before item 1, which is a dictionary load, not the model. `commentOnAnswer` is still not called while `status` is `running`.

`docs/MOCK_EXAM_PLAN.md` is not edited in the doc-only PR that adds this file. The mock rebase PR updates that plan's blueprint, clock, and score sections so the two docs agree, and points the ceremony sections here for clocks and scores.

Do not merge PR #21 onto a `main` that already has the 7-part bank. Its tests assert the 21-item paper and the old bands. Rebase it as the last PR in section 5.

## 5. PR breakdown

Four PRs, in this order. Each is based on the previous. PR #21 stays open and is not patched by the first three. It is rebased in the fourth.

The bank's `part` field is what the current grader switches on (`part === 4` questions, `part === 5` panels, `part === 6` opinion and the honorific override). A content-only merge would score opinions with the story rubric and stories with no rubric. The first PR therefore moves that dispatch onto `task`. It does not introduce the new weights. That split is what keeps the grader PR reviewable on its own.

### PR A — content remap and new items

Files: `content/source/question-bank.md`, `content/source/README.md`, `data/questions.json`, `assets/img/Q3N-01.webp`–`Q3N-15.webp`, `tools/build-content.mjs`, `tools/validate-content.mjs`, `tools/content.test.js`, `js/content.js`, `js/bank-map.js`, `js/bank-map.test.js`, the `normalizeState` migration and the 1–7 radar buckets in `js/store.js`, a dispatch move in `js/grader-match.js` (`task` selects the old element function; the honorific override follows `task === "opinion"`; picture-fact scores the fact group only), the `subtype === "three-questions"` beep gate in `js/practice.js`, and the question-object section of `docs/CONTRACTS.md`.

`js/store.js` is also on PR #21's diff. The migration is a few lines and a `schema` field. Rebasing #21 later means keeping both `exams[]` and the migration. Do not implement `exams` in this PR.

The dispatch move is mechanical. Old weights, old `expectedLevel`, and old amount curve stay. New part 3 and part 4 items need a temporary element function: dialogue uses `화행` plus `대우`, explain uses `설명` plus `이유`, so those 30 items are not scored as empty elements for the weeks before PR C. The points are still the old 40/30/15/15.

Acceptance, `node --test` plus `node tools/build-content.mjs --check` and `node tools/validate-content.mjs`:

- The JSON is `version: 2` and holds 146 questions. Part counts are 20, 16, 15, 15, 30, 38, 12.
- Every legacy id is unchanged and `partForLegacyId` matches the table in section 1. `Q6-01` has `part: 5` and `legacy_part: 6`. `Q5-01` has `part: 7`. `Q3-01` and `Q4-01` have `part: 6` and the two subtypes. Image paths for `Q2-*` and `Q5-*` are unchanged and the files exist.
- Every part 2 item is `초급`, syllables 8–18, one fact group, and both model answers sit inside the band. `visual.elements` is still present.
- `Q3N-*` and `Q4N-*` match the id tables, including level counts 5/6/4 and 5/6/4. Each `Q3N` image exists. No Hangul or disallowed Latin in Japanese fields.
- `rescaleSyllables` matches the published bands for the legacy groups, `Q1-15`–`Q1-20` use the exception bands, and no `max` exceeds the part's tight cap. Every model answer's mora is inside `[min, max]`.
- A fixture state with `history: [{ question_id: "Q6-01", part: 6, score: 80 }]` normalizes to `part: 5`, `legacy_part: 6`, the same score, and `schema: 2`. A second normalize does not change it. `partAverages` returns seven entries.
- `gradeAnswer` on an opinion item (`task: "opinion"`) still fills 주장 / 이유 / 결론. A story item still fills panel labels. A picture-fact item with the fact and without the word 배경 covers `사실` only. The beep gate does not fire for `task: "explain"`.

### PR B — timing and UI

Files: `js/timer.js`, `js/timer.test.js`, `js/practice.js`, `js/practice.test.js`, `js/ui.js`, `js/ui.test.js`, `css/style.css` only if a part name or the seven-spoke chart needs a rule. Delete the beep gate from PR A along with the feature.

Acceptance:

- `PART_META` names and seconds are the official table. A part 2 session's timing is prep 3, answer 6. A part 7 session is prep 30, answer 90.
- Advancing a part 4 (explain) answer through 25 seconds emits two 880Hz boundary beeps and no 1320Hz event. A `three-questions` item does the same across 40 seconds. `PART4_MARKS_SEC` is gone. `Attempt.part4Marks` is null.
- The practice DOM for a story shows the image and does not show a connector `ja`. The practice DOM for `three-questions` shows the Korean situation and three guides, with no `0–6초` text.
- Home and select render seven part names, the official Korean strings. The radar component receives seven averages.

Manual check, desktop Chrome: open one retasked part 2 item, start, and confirm the picture is on screen during the 3-second prep and the answer ends at 6 seconds. Open one story and confirm the connector line is absent while the timer runs. This is not a CI gate.

### PR C — grader

Files: `js/grader.js`, `js/grader-match.js`, `js/grader.test.js`, `js/views/report.js`, the result copy in `js/ui.js`, `js/ai.test.js` only to assert the model still cannot write the new fields, and the score section of `docs/CONTRACTS.md` (paste section 3's weights, validity, caps, and per-part rubrics). Do not edit `lab/`.

Acceptance:

- Weights sum to 100 and equal 35 / 20 / 15 / 30. Pronunciation is `측정 불가` and is absent from `total`.
- An empty transcript scores 0, validity `missing`, level 1. Fluency is 0.
- A long fluent transcript that hits no keyword on an opinion item has `task: 0`, amount 0, validity `invalid`, level at most 2, and fluency mark at most 중.
- A perfect transcript on a 초급 part 1 item can score 100 and cannot report a level above 4. `cap_reason` is `question_level` or `part`.
- A 상급 opinion can report level 10. A 중급 story cannot report a level above 8.
- With a stub tokenizer, a missing particle deducts 3 from grammar and a filler finding deducts 0 from grammar. A casual dialogue in plain style does not take the politeness deduction; a mix of です and a plain ending does.
- Calling `commentOnAnswer` afterward, including a path that returns `accepted: true`, leaves `total`, `expected_level.level`, and `skills` unchanged.
- The result DOM contains `앱 연습 배점`, `예상 레벨`, and the disclaimer sentence. A version-1 history row still renders `예상 등급 (참고용)` and the old four keys.

### PR D — mock exam rebase

Base it on PR C, and rebase `cursor/mock-exam-engine-41de` onto that branch (or replace #21 with this PR if the rebase is cleaner). Files: `js/exam-blueprint.js`, `js/exam-score.js`, `js/exam.js`, `js/exam.test.js`, `js/exam.e2e.test.js`, the `exams` helpers in `js/store.js` if #21 has not merged, the M2 section of `docs/CONTRACTS.md`, and the blueprint, clock, and score sections of `docs/MOCK_EXAM_PLAN.md`. The screen PR described as PR 2 in the mock plan is not started; when it is written, it uses seven parts and does not revive the 6초/13초 marks.

Acceptance, replacing the six-part assertions in #21:

- `drawExam` with seed `1` and `standard` returns 4/4/5/5/4/3/1, 26 unique ids, parts in order 1–7. The three part 6 ids are two `speech-act` and one `three-questions`. The part 7 id has `task: "story"`.
- The timer sum of that paper is 1011 seconds, read from each question's `timing`, not from a hardcoded 20-second part.
- Level `초급` borrows on parts 5, 6, and 7, marks `borrowed`, and does not drop the part.
- `examLevel` of a paper whose only `ok` items are part 1 at level 4 is 4. A paper that also has an `ok` 상급 part 5 at level 9 is 9. A paper with more than half the items `invalid` is at most 3. The summary does not use the `Lv9–10` band.
- The run test's smoke paper grades seven items, does not import `commentOnAnswer`, and does not request a WebLLM asset. Stored grades are version 2.
- `normalizeState` keeps `exams` and still applies the section 1 migration to a schema-1 blob.

The Chrome exam script, when the screen PR adds it, asserts the disclaimer, seven spokes, `측정 불가`, and zero requests whose URL contains `webllm` or `huggingface`.

## 6. Open questions

None. The defaults in this file are the spec. If a default is rejected, change it in the same PR as the code that departs from it.
