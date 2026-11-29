# Expressions plan

Planning only. This file is the spec for a later implementation. It does not change the app.

Written against `main` at `17d19f2` (116 questions, `data/questions.json` `version: 1`). The bank on that commit is still the six-part bank. Expression ids use the official seven parts. `docs/SEVEN_PART_PLAN.md` owns the remap of questions, clocks, and element labels. This plan does not edit that file, `content/source/question-bank.md`, or `data/questions.json`.

The feature is a 표현 section: browse the list below, open one expression, and drill it. Scoring of a question stays `gradeAnswer`. A drill is pass or fail on a matcher. It does not write `history`, and it does not change `total`.

## Sources

Public shape of the test, same pages the mock-exam plan uses, checked 2026-11-29:

- [YBM SJPT FAQ](https://m.ybmsjpt.co.kr/customer/csFaq.php) — 7 parts, 26 items.
- [시사일본어학원, 시험 구성](https://www.japansisa.com/exam/index?dp2=4) — the per-part tasks.

| 부 | 과제 | What the expressions in that part train |
| --- | --- | --- |
| 1 | 自己紹介 | Name, origin, residence, work, hobby, a short preference |
| 2 | 簡単な応答 | Where something is and what people are doing in a picture |
| 3 | 敏速な応答 | Agree, decline, apologize, ask, in one or two sentences |
| 4 | 短い応答 | Habits, experience, and a short reason |
| 5 | 長い応答 | Claim, reasons, example, counterargument, conclusion, comparison |
| 6 | 場面設定 | Request, complaint, inquiry, polite refusal, honorifics |
| 7 | 連続した絵 | Story openers and connectors |

Part 0 is not a test part. It holds fillers and hedges, id `EXP-P0-nn`, and the list filter calls it `공통`.

The bank on `17d19f2` still numbers parts the old way. Expression `part` is the official part. `questions` stores bank ids. The linker does not compare those two numbers.

| Official part | Expression ids | Where a hit usually sits on `17d19f2` |
| --- | --- | --- |
| 1 自己紹介 | `EXP-P1` | Bank part 1 |
| 2 簡単な応答 | `EXP-P2` | Bank part 2, sometimes part 3 or 5 when the sentence describes a scene |
| 3 敏速な応答 | `EXP-P3` | Bank part 3 |
| 4 短い応答 | `EXP-P4` | Bank part 1, longer answers |
| 5 長い応答 | `EXP-P5` | Bank part 6, and `まず` / `次に` also in bank part 4 |
| 6 場面設定 | `EXP-P6` | Bank parts 3 and 4 |
| 7 連続した絵 | `EXP-P7` | Bank part 5 |
| 공통 | `EXP-P0` | Rarely. Polished model answers leave fillers out |

After the remap, question ids may stay or move. `tools/link-expressions.mjs` rewrites `questions` from the matchers. The ids printed in section 2 are the grep of `answers.standard.ja` and `answers.advanced.ja` on `17d19f2`. Prompts, Korean glosses, and `connectors` options are not in that grep. A connector links only when the prose answer contains it.

## 1. What is fixed

98 expressions. Levels are only `중급` and `상급`. Each item has a Japanese pattern, a hiragana reading, a Korean gloss, two original example sentences, a cloze blank, and one or more matchers. The examples are written for this list. A validator rejects an example of 18 characters or more that is a substring of a model answer, so the list does not paste the bank.

The drill never calls `gradeAnswer`, `commentOnAnswer`, `prepareModel`, or `warmUp`. The default model stays Qwen3.5-2B for the lab and for practice comments. This feature does not load it. Section 6 says why an example-sentence button is out.

Target browsers are desktop Chrome and mobile Chrome. iOS Safari often has no `SpeechRecognition`. The drill still runs there by typing. TTS uses `speakJapanese` and the profile rate (`0.75`, `1`, or `1.2`).

## 2. The expression list

An entry is one block from `#### EXP-` to the next heading. The implementation copies these blocks into `content/source/expressions.md` and parses only the `#### EXP-` blocks. Part headings are for people.

Fields:

| Field | Meaning |
| --- | --- |
| `part` | `0`–`7`, official part. `0` is `공통` |
| `function` | Stable id. Korean chip labels are in the table under the schema |
| `level` | `중급` or `상급` |
| `ja` | Pattern shown in the list. `〜` is a slot, not spoken and not matched |
| `reading` | Hiragana of the fixed part, slots left out. Shown when furigana is on |
| `reading_match` | When true, a kana transcript that contains the reading passes |
| `ko` | Korean gloss. This is the prompt for Korean-to-Japanese |
| `blank` | Substring the cloze hides. An example may set its own `blank` |
| `fluency_penalty` | Present and `true` only for fillers the score already penalizes |
| `triggers` | Missed element labels that offer `이 표현 연습` |
| `conjugation` | Note for the implementer. The matchers are the rule |
| `examples` | Two pairs, `ja` and `ko`. Optional per-example `blank` |
| `matchers` | JSON objects, OR. `kind` is `text` or `pattern` |
| `questions` | Comma-separated bank ids, or `none` |

`conjugate: true` on a text matcher is allowed. Three entries document how variants are covered. `EXP-P7-09` is the one that sets the flag. The other two use a prefix that already contains the conjugated forms, and they say so.

Counts: part 1 ×10, part 2 ×12, part 3 ×12, part 4 ×10, part 5 ×20, part 6 ×16, part 7 ×10, part 0 ×8.

On `17d19f2`, 34 entries grep to `none`. They stay in the drill. The question screen has nothing to jump to until an answer contains the matcher. Fillers are most of that set. So are frames the model answers never happen to use (`わかりました`, `結論として`, `いらっしゃいます`).

Functions, in filter order:

| `function` | Chip |
| --- | --- |
| `self-intro` | 자기소개 |
| `picture` | 그림 위치·동작 |
| `quick-agree` | 즉답·수긍 |
| `quick-decline` | 즉답·거절 |
| `quick-apologize` | 즉답·사과 |
| `quick-request` | 즉답·요청 |
| `habit` | 습관 |
| `experience` | 경험 |
| `claim` | 주장 |
| `reason` | 이유 |
| `example` | 예시 |
| `counter` | 반론 |
| `conclusion` | 결론 |
| `comparison` | 비교 |
| `role-request` | 역할·부탁 |
| `complaint` | 역할·불만 |
| `inquiry` | 역할·문의 |
| `refusal` | 역할·정중 거절 |
| `honorific` | 경어 |
| `connector` | 이야기 연결 |
| `filler` | 필러·완곡 |

Part chips: `전체`, `1 자기소개`, `2 그림`, `3 즉답`, `4 짧은 응답`, `5 의견`, `6 역할극`, `7 이야기`, `공통`.

### Part 1 — 自己紹介, self-intro

#### EXP-P1-01
- part: 1
- function: self-intro
- level: 중급
- ja: 〜と申します
- reading: ともうします
- reading_match: true
- ko: (자신의 이름)이라고 합니다
- blank: と申します
- examples:
  - ja: 私はキム・ミンジと申します。
    ko: 저는 김민지라고 합니다.
  - ja: 田中と申します。どうぞよろしくお願いします。
    ko: 다나카라고 합니다. 잘 부탁드립니다.
- matchers:
  - {"kind":"pattern","regex":"と申します|といいます(?!が)|と言います(?!が)"}
- questions: Q1-01, Q3-07

#### EXP-P1-02
- part: 1
- function: self-intro
- level: 상급
- ja: 〜から参りました
- reading: からまいりました
- reading_match: true
- ko: ~에서 왔습니다
- blank: から参りました
- examples:
  - ja: 韓国のソウルから参りました。
    ko: 한국 서울에서 왔습니다.
  - ja: 大阪から参りました。本日はよろしくお願いします。
    ko: 오사카에서 왔습니다. 오늘은 잘 부탁드립니다.
- matchers:
  - {"kind":"text","value":"から参りました"}
  - {"kind":"text","value":"から来ました"}
  - {"kind":"text","value":"からきました"}
- questions: Q1-01

#### EXP-P1-03
- part: 1
- function: self-intro
- level: 중급
- ja: 〜に住んでいます
- reading: にすんでいます
- reading_match: true
- ko: ~에 살고 있습니다
- blank: に住んでいます
- examples:
  - ja: 今はソウルに住んでいます。
    ko: 지금은 서울에 살고 있습니다.
  - ja: 駅の近くに住んでいます。
    ko: 역 근처에 살고 있습니다.
- matchers:
  - {"kind":"pattern","regex":"に住んでいます|に住んでおります|に住んでいる"}
- questions: Q1-02

#### EXP-P1-04
- part: 1
- function: self-intro
- level: 중급
- ja: 趣味は〜ことです
- reading: しゅみはことです
- reading_match: false
- ko: 취미는 ~하는 것입니다
- blank: 趣味は
- examples:
  - ja: 私の趣味は映画を見ることです。
    ko: 제 취미는 영화를 보는 것입니다.
  - ja: 趣味は写真を撮ることです。
    ko: 취미는 사진을 찍는 것입니다.
- matchers:
  - {"kind":"pattern","regex":"趣味は[\\s\\S]{0,30}ことです"}
- questions: Q1-03

#### EXP-P1-05
- part: 1
- function: self-intro
- level: 중급
- ja: 〜の仕事をしています
- reading: のしごとをしています
- reading_match: true
- ko: ~ 일을 하고 있습니다
- blank: 仕事をしています
- examples:
  - ja: 貿易会社で営業の仕事をしています。
    ko: 무역 회사에서 영업 일을 하고 있습니다.
  - ja: 大学で研究の仕事をしています。
    ko: 대학에서 연구 일을 하고 있습니다.
- matchers:
  - {"kind":"text","value":"仕事をしています"}
  - {"kind":"text","value":"仕事をしております"}
  - {"kind":"text","value":"仕事をしている"}
- questions: Q1-04

#### EXP-P1-06
- part: 1
- function: self-intro
- level: 중급
- ja: 〜を担当しています
- reading: をたんとうしています
- reading_match: true
- ko: ~를 담당하고 있습니다
- blank: を担当しています
- examples:
  - ja: 海外営業を担当しています。
    ko: 해외 영업을 담당하고 있습니다.
  - ja: 新人研修を担当しています。
    ko: 신입 연수를 담당하고 있습니다.
- matchers:
  - {"kind":"text","value":"を担当しています"}
  - {"kind":"text","value":"を担当しております"}
  - {"kind":"text","value":"を担当している"}
- questions: Q1-04

#### EXP-P1-07
- part: 1
- function: self-intro
- level: 중급
- ja: よろしくお願いします
- reading: よろしくおねがいします
- reading_match: true
- ko: 잘 부탁드립니다
- blank: よろしくお願いします
- examples:
  - ja: キムと申します。よろしくお願いします。
    ko: 김이라고 합니다. 잘 부탁드립니다.
  - ja: 今日はよろしくお願いします。
    ko: 오늘은 잘 부탁드립니다.
- matchers:
  - {"kind":"text","value":"よろしくお願いします"}
  - {"kind":"text","value":"よろしくお願いいたします"}
- questions: Q1-01, Q3-12

#### EXP-P1-08
- part: 1
- function: self-intro
- level: 중급
- ja: 〜年目になります
- reading: ねんめになります
- reading_match: true
- ko: ~년째가 됩니다
- blank: 年目になります
- examples:
  - ja: 今年で入社三年目になります。
    ko: 올해로 입사 3년째입니다.
  - ja: 日本語を始めて二年目になります。
    ko: 일본어를 시작한 지 2년째입니다.
- matchers:
  - {"kind":"pattern","regex":"[0-9０-９一二三四五六七八九十]+年目に(?:なります|なりました)|[0-9０-９一二三四五六七八九十]+年目です"}
- questions: Q1-04

#### EXP-P1-09
- part: 1
- function: self-intro
- level: 중급
- ja: 〜が一番好きです
- reading: がいちばんすきです
- reading_match: true
- ko: ~을 가장 좋아합니다
- blank: が一番好きです
- examples:
  - ja: 季節の中では春が一番好きです。
    ko: 계절 중에는 봄을 가장 좋아합니다.
  - ja: 果物の中ではみかんが一番好きです。
    ko: 과일 중에는 귤을 가장 좋아합니다.
- matchers:
  - {"kind":"pattern","regex":"が一番好きです|が一番好きだ|が一番すきです"}
- questions: Q1-07

#### EXP-P1-10
- part: 1
- function: self-intro
- level: 중급
- ja: 〜に興味があります
- reading: にきょうみがあります
- reading_match: true
- ko: ~에 관심이 있습니다
- blank: に興味があります
- examples:
  - ja: 日本の歴史に興味があります。
    ko: 일본 역사에 관심이 있습니다.
  - ja: 環境問題に興味があります。
    ko: 환경 문제에 관심이 있습니다.
- matchers:
  - {"kind":"text","value":"に興味があります"}
  - {"kind":"text","value":"に興味がある"}
- questions: Q4-07, Q4-10, Q4-15


### Part 2 — 簡単な応答, picture location and action

#### EXP-P2-01
- part: 2
- function: picture
- level: 중급
- ja: ここは〜です
- reading: ここはです
- reading_match: false
- ko: 여기는 ~입니다
- blank: ここは
- examples:
  - ja: ここは図書館です。
    ko: 여기는 도서관입니다.
  - ja: ここは駅の改札前です。
    ko: 여기는 역 개찰구 앞입니다.
- matchers:
  - {"kind":"pattern","regex":"ここは[\\s\\S]{1,24}です"}
- questions: Q2-01, Q2-11, Q2-12, Q2-13, Q2-14, Q2-16

#### EXP-P2-02
- part: 2
- function: picture
- level: 중급
- ja: 〜を読んでいます
- reading: をよんでいます
- reading_match: true
- ko: ~을 읽고 있습니다
- blank: を読んでいます
- conjugation: The progressive prefix covers を読んでいます, を読んでおります, and を読んでいる. 読みました does not pass.
- examples:
  - ja: 男性が本を読んでいます。
    ko: 남성이 책을 읽고 있습니다.
  - ja: 女性が雑誌を読んでいます。
    ko: 여성이 잡지를 읽고 있습니다.
- matchers:
  - {"kind":"pattern","regex":"を読んでい|を読んでおり"}
- questions: Q2-01, Q2-16, Q5-09

#### EXP-P2-03
- part: 2
- function: picture
- level: 중급
- ja: 〜の前に〜がいます
- reading: のまえにがいます
- reading_match: false
- ko: ~ 앞에 ~이 있습니다
- blank: の前に
- examples:
  - ja: レジの前に客がいます。
    ko: 계산대 앞에 손님이 있습니다.
  - ja: 改札の前に観光客がいます。
    ko: 개찰구 앞에 관광객이 있습니다.
- matchers:
  - {"kind":"pattern","regex":"の前に[\\s\\S]{0,20}(?:います|おります)"}
- questions: none

#### EXP-P2-04
- part: 2
- function: picture
- level: 중급
- ja: 〜で並んでいます
- reading: でならんでいます
- reading_match: true
- ko: ~에서 줄을 서 있습니다
- blank: 並んでいます
- examples:
  - ja: バス停で客が並んでいます。
    ko: 버스 정류장에서 손님이 줄을 서 있습니다.
  - ja: レジの前で一列に並んでいます。
    ko: 계산대 앞에서 한 줄로 서 있습니다.
- matchers:
  - {"kind":"pattern","regex":"並んで(?:います|おります|いる)"}
- questions: Q2-02

#### EXP-P2-05
- part: 2
- function: picture
- level: 중급
- ja: まっすぐ行って
- reading: まっすぐいって
- reading_match: true
- ko: 곧장 가서
- blank: まっすぐ行って
- examples:
  - ja: この道をまっすぐ行ってください。
    ko: 이 길을 곧장 가십시오.
  - ja: 突き当たりまでまっすぐ行きます。
    ko: 막다른 곳까지 곧장 갑니다.
    blank: まっすぐ行きます
- matchers:
  - {"kind":"pattern","regex":"まっすぐ(?:行って|行きます|行き)"}
  - {"kind":"text","value":"直進"}
- questions: Q2-03, Q3-03

#### EXP-P2-06
- part: 2
- function: picture
- level: 중급
- ja: 〜を右に曲がる
- reading: をみぎにまがる
- reading_match: false
- ko: ~에서 오른쪽으로 돕니다
- blank: 右に曲が
- conjugation: The prefix 右に曲が covers 曲がって, 曲がります, and 曲がった. 左折 does not pass. 右折 is a separate literal.
- examples:
  - ja: 次の角を右に曲がってください。
    ko: 다음 모퉁이에서 오른쪽으로 도십시오.
  - ja: その角を右に曲がると駅です。
    ko: 그 모퉁이에서 오른쪽으로 돌면 역입니다.
- matchers:
  - {"kind":"pattern","regex":"右に曲が"}
  - {"kind":"text","value":"右折"}
- questions: Q2-03

#### EXP-P2-07
- part: 2
- function: picture
- level: 중급
- ja: 〜が見えます
- reading: がみえます
- reading_match: true
- ko: ~이 보입니다
- blank: が見えます
- examples:
  - ja: 右手にコンビニが見えます。
    ko: 오른쪽에 편의점이 보입니다.
  - ja: 奥に山が見えます。
    ko: 안쪽에 산이 보입니다.
- matchers:
  - {"kind":"pattern","regex":"が見えます|が見える|が見えて"}
- questions: Q2-03, Q2-15, Q3-03

#### EXP-P2-08
- part: 2
- function: picture
- level: 중급
- ja: 手前に〜
- reading: てまえに
- reading_match: true
- ko: 앞쪽에 ~
- blank: 手前
- examples:
  - ja: 手前に男性が座っています。
    ko: 앞쪽에 남성이 앉아 있습니다.
  - ja: 手前の人は荷物を持っています。
    ko: 앞쪽 사람은 짐을 들고 있습니다.
- matchers:
  - {"kind":"pattern","regex":"手前(?:に|の)"}
- questions: Q2-01, Q2-13, Q2-14

#### EXP-P2-09
- part: 2
- function: picture
- level: 상급
- ja: 〜の向かい側に
- reading: のむかいがわに
- reading_match: true
- ko: ~ 맞은편에
- blank: 向かい側
- examples:
  - ja: コンビニの向かい側に郵便局があります。
    ko: 편의점 맞은편에 우체국이 있습니다.
  - ja: 駅の向かいに銀行があります。
    ko: 역 맞은편에 은행이 있습니다.
    blank: 向かいに
- matchers:
  - {"kind":"text","value":"向かい側"}
  - {"kind":"text","value":"向かいに"}
- questions: Q2-03

#### EXP-P2-10
- part: 2
- function: picture
- level: 중급
- ja: 傘をさしています
- reading: かさをさしています
- reading_match: true
- ko: 우산을 쓰고 있습니다
- blank: 傘をさして
- examples:
  - ja: 歩行者が傘をさして歩いています。
    ko: 보행자가 우산을 쓰고 걷고 있습니다.
  - ja: 女性が赤い傘をさしています。
    ko: 여성이 빨간 우산을 쓰고 있습니다.
- matchers:
  - {"kind":"pattern","regex":"傘をさして|傘を差して"}
- questions: Q2-02, Q2-10, Q2-15, Q5-07

#### EXP-P2-11
- part: 2
- function: picture
- level: 중급
- ja: 〜そうに〜しています
- reading: いそがしそうに
- reading_match: false
- ko: ~하는 듯이 ~하고 있습니다
- blank: そうに
- examples:
  - ja: 店員は忙しそうに働いています。
    ko: 점원은 바빠 보이게 일하고 있습니다.
  - ja: 子供たちは楽しそうに遊んでいます。
    ko: 아이들은 즐거워 보이게 놀고 있습니다.
- matchers:
  - {"kind":"pattern","regex":"(?:忙し|楽し|困り|焦り)そうに"}
- questions: Q2-08, Q2-13

#### EXP-P2-12
- part: 2
- function: picture
- level: 중급
- ja: 〜を渡っています
- reading: をわたっています
- reading_match: true
- ko: ~을 건너고 있습니다
- blank: を渡っています
- examples:
  - ja: 人々が横断歩道を渡っています。
    ko: 사람들이 횡단보도를 건너고 있습니다.
  - ja: 子供が橋を渡っています。
    ko: 아이가 다리를 건너고 있습니다.
- matchers:
  - {"kind":"pattern","regex":"を渡って(?:います|おります|いる)"}
- questions: Q2-10


### Part 3 — 敏速な応答, quick responses

#### EXP-P3-01
- part: 3
- function: quick-agree
- level: 중급
- ja: わかりました
- reading: わかりました
- reading_match: true
- ko: 알겠습니다
- blank: わかりました
- examples:
  - ja: はい、わかりました。その通りにします。
    ko: 네, 알겠습니다. 그대로 하겠습니다.
  - ja: 条件はわかりました。問題ありません。
    ko: 조건은 알겠습니다. 문제없습니다.
- matchers:
  - {"kind":"text","value":"わかりました"}
  - {"kind":"text","value":"分かりました"}
  - {"kind":"text","value":"了解しました"}
- questions: none

#### EXP-P3-02
- part: 3
- function: quick-agree
- level: 중급
- ja: いいですね
- reading: いいですね
- reading_match: true
- ko: 좋네요
- blank: いいですね
- examples:
  - ja: その案はいいですね。私も同じ意見です。
    ko: 그 안은 좋네요. 저도 같은 의견입니다.
  - ja: この店は静かでいいですね。
    ko: 이 가게는 조용해서 좋네요.
- matchers:
  - {"kind":"text","value":"いいですね"}
  - {"kind":"text","value":"良いですね"}
- questions: none

#### EXP-P3-03
- part: 3
- function: quick-decline
- level: 중급
- ja: 残念ですが
- reading: ざんねんですが
- reading_match: true
- ko: 아쉽지만
- blank: 残念ですが
- examples:
  - ja: 残念ですが、その日は参加できません。
    ko: 아쉽지만 그날은 참가할 수 없습니다.
  - ja: 残念ながら、今日はお受けできません。
    ko: 아쉽게도 오늘은 받을 수 없습니다.
    blank: 残念ながら
- matchers:
  - {"kind":"text","value":"残念ですが"}
  - {"kind":"text","value":"残念ながら"}
- questions: none

#### EXP-P3-04
- part: 3
- function: quick-decline
- level: 중급
- ja: ちょっと難しいです
- reading: ちょっとむずかしいです
- reading_match: true
- ko: 조금 어렵습니다
- blank: 難しいです
- examples:
  - ja: 今週末はちょっと難しいです。
    ko: 이번 주말은 좀 어렵습니다.
  - ja: その時間は少し難しいです。
    ko: 그 시간은 조금 어렵습니다.
- matchers:
  - {"kind":"text","value":"ちょっと難しい"}
  - {"kind":"text","value":"少し難しい"}
- questions: none

#### EXP-P3-05
- part: 3
- function: quick-decline
- level: 중급
- ja: また今度
- reading: またこんど
- reading_match: true
- ko: 다음에
- blank: また今度
- examples:
  - ja: また今度にしましょう。
    ko: 다음에 합시다.
  - ja: またの機会にお願いします。
    ko: 다음 기회에 부탁드립니다.
    blank: またの機会
- matchers:
  - {"kind":"text","value":"また今度"}
  - {"kind":"text","value":"またの機会"}
- questions: Q3-01, Q3-11

#### EXP-P3-06
- part: 3
- function: quick-apologize
- level: 중급
- ja: すみません、遅れて
- reading: すみませんおくれて
- reading_match: false
- ko: 늦어서 죄송합니다
- blank: 遅れて
- examples:
  - ja: すみません、遅れてしまいました。
    ko: 죄송합니다, 늦어 버렸습니다.
  - ja: すみません、電車が遅れて今向かっています。
    ko: 죄송합니다, 전철이 늦어서 지금 가는 중입니다.
- matchers:
  - {"kind":"pattern","regex":"(?:すみません|すいません)[\\s\\S]{0,16}遅れ"}
- questions: none

#### EXP-P3-07
- part: 3
- function: quick-apologize
- level: 상급
- ja: 申し訳ありません
- reading: もうしわけありません
- reading_match: true
- ko: 죄송합니다
- blank: 申し訳ありません
- examples:
  - ja: ご連絡が遅くなり、申し訳ありません。
    ko: 연락이 늦어져 죄송합니다.
  - ja: 待たせてしまい、申し訳ありません。
    ko: 기다리게 해서 죄송합니다.
- matchers:
  - {"kind":"text","value":"申し訳ありません"}
  - {"kind":"text","value":"申し訳ございません"}
- questions: Q3-07, Q3-08, Q3-11, Q3-12, Q3-14, Q3-17

#### EXP-P3-08
- part: 3
- function: quick-apologize
- level: 상급
- ja: ご迷惑をおかけしました
- reading: ごめいわくをおかけしました
- reading_match: true
- ko: 폐를 끼쳤습니다
- blank: ご迷惑をおかけ
- examples:
  - ja: 遅れてご迷惑をおかけしました。
    ko: 늦어서 폐를 끼쳤습니다.
  - ja: 騒音でご迷惑をおかけしました。
    ko: 소음으로 폐를 끼쳤습니다.
- matchers:
  - {"kind":"pattern","regex":"ご迷惑をおかけ"}
- questions: none

#### EXP-P3-09
- part: 3
- function: quick-request
- level: 상급
- ja: 〜ていただけませんか
- reading: ていただけませんか
- reading_match: true
- ko: ~해 주시겠습니까
- blank: ていただけませんか
- examples:
  - ja: 窓を閉めていただけませんか。
    ko: 창문을 닫아 주시겠습니까?
  - ja: もう一度説明していただけますか。
    ko: 한 번 더 설명해 주시겠습니까?
    blank: ていただけますか
- matchers:
  - {"kind":"pattern","regex":"(?:て|で)いただけ(?:ませんか|ますか|ないでしょうか)"}
- questions: Q3-12, Q3-14, Q3-15, Q3-16, Q3-19, Q4-01, Q4-04, Q4-07, Q4-09, Q4-13, Q4-14, Q4-15, Q4-16, Q4-17, Q4-18

#### EXP-P3-10
- part: 3
- function: quick-request
- level: 중급
- ja: 〜をお願いできますか
- reading: をおねがいできますか
- reading_match: true
- ko: ~을 부탁드려도 될까요
- blank: をお願いできますか
- examples:
  - ja: この書類の確認をお願いできますか。
    ko: 이 서류 확인을 부탁드려도 될까요?
  - ja: 席の変更をお願いできますか。
    ko: 자리 변경을 부탁드려도 될까요?
- matchers:
  - {"kind":"text","value":"をお願いできますか"}
  - {"kind":"text","value":"をお願いできますでしょうか"}
  - {"kind":"text","value":"をお願いします"}
- questions: Q3-07, Q3-15

#### EXP-P3-11
- part: 3
- function: quick-request
- level: 상급
- ja: 少しお時間をいただけますか
- reading: すこしおじかんをいただけますか
- reading_match: true
- ko: 잠시 시간을 내주시겠습니까
- blank: お時間をいただけ
- examples:
  - ja: 少しお時間をいただけますか。
    ko: 잠시 시간을 내주시겠습니까?
  - ja: お時間をいただければ、ご説明します。
    ko: 시간을 주시면 설명하겠습니다.
- matchers:
  - {"kind":"pattern","regex":"お時間をいただ|少し時間をいただ"}
- questions: none

#### EXP-P3-12
- part: 3
- function: quick-agree
- level: 상급
- ja: 承知しました
- reading: しょうちしました
- reading_match: true
- ko: 알겠습니다
- blank: 承知しました
- examples:
  - ja: はい、承知しました。すぐ確認します。
    ko: 네, 알겠습니다. 바로 확인하겠습니다.
  - ja: 変更の件、承知いたしました。
    ko: 변경 건, 알겠습니다.
    blank: 承知いたしました
- matchers:
  - {"kind":"text","value":"承知しました"}
  - {"kind":"text","value":"承知いたしました"}
- questions: none


### Part 4 — 短い応答, habits and experiences

#### EXP-P4-01
- part: 4
- function: habit
- level: 중급
- ja: いつも〜ています
- reading: いつもています
- reading_match: false
- ko: 늘 ~하고 있습니다
- blank: いつも
- examples:
  - ja: いつも七時に起きています。
    ko: 늘 7시에 일어납니다.
  - ja: いつも電車で通勤しています。
    ko: 늘 전철로 출근합니다.
- matchers:
  - {"kind":"pattern","regex":"いつも[\\s\\S]{0,24}(?:ています|ております)"}
- questions: none

#### EXP-P4-02
- part: 4
- function: habit
- level: 중급
- ja: よく〜します
- reading: よくします
- reading_match: false
- ko: 자주 ~합니다
- blank: よく
- examples:
  - ja: 週末はよく映画を見ます。
    ko: 주말에는 자주 영화를 봅니다.
  - ja: 家の近くのカフェによく行きます。
    ko: 집 근처 카페에 자주 갑니다.
- matchers:
  - {"kind":"pattern","regex":"(?:^|[はもにでを、。])よく(?!ない)"}
- questions: Q1-03, Q1-09, Q1-15

#### EXP-P4-03
- part: 4
- function: habit
- level: 중급
- ja: 〜たり〜たりします
- reading: たりたりします
- reading_match: false
- ko: ~하기도 하고 ~하기도 합니다
- blank: たり
- examples:
  - ja: 休みの日は本を読んだり、散歩したりします。
    ko: 쉬는 날에는 책을 읽기도 하고 산책하기도 합니다.
  - ja: 音楽を聴いたり、料理をしたりします。
    ko: 음악을 듣기도 하고 요리를 하기도 합니다.
- matchers:
  - {"kind":"pattern","regex":"[ただ]り[\\s\\S]{0,40}[ただ]り(?:します|しています|して)"}
- questions: Q1-06, Q1-11, Q1-17, Q1-19, Q2-05, Q2-15, Q2-16

#### EXP-P4-04
- part: 4
- function: habit
- level: 상급
- ja: 〜ようにしています
- reading: ようにしています
- reading_match: true
- ko: ~하도록 하고 있습니다
- blank: ようにしています
- examples:
  - ja: 夜は早く寝るようにしています。
    ko: 밤에는 일찍 자도록 하고 있습니다.
  - ja: 毎日日本語を聞くようにしています。
    ko: 매일 일본어를 듣도록 하고 있습니다.
- matchers:
  - {"kind":"text","value":"ようにしています"}
  - {"kind":"text","value":"ようにしております"}
- questions: Q1-16, Q1-19

#### EXP-P4-05
- part: 4
- function: habit
- level: 상급
- ja: 〜ことにしています
- reading: ことにしています
- reading_match: true
- ko: ~하기로 하고 있습니다
- blank: ことにしています
- examples:
  - ja: 朝はコーヒーを飲まないことにしています。
    ko: 아침에는 커피를 마시지 않기로 하고 있습니다.
  - ja: 休日はスマホを見ないことにしています。
    ko: 휴일에는 휴대폰을 보지 않기로 하고 있습니다.
- matchers:
  - {"kind":"text","value":"ことにしています"}
  - {"kind":"text","value":"ことにしております"}
- questions: none

#### EXP-P4-06
- part: 4
- function: habit
- level: 중급
- ja: 〜からです
- reading: からです
- reading_match: true
- ko: ~이기 때문입니다
- blank: からです
- examples:
  - ja: 春が好きです。花がきれいだからです。
    ko: 봄을 좋아합니다. 꽃이 예쁘기 때문입니다.
  - ja: 歩くようにしています。気分がよくなるからです。
    ko: 걷도록 하고 있습니다. 기분이 좋아지기 때문입니다.
- matchers:
  - {"kind":"text","value":"からです"}
- questions: Q1-07, Q1-18, Q6-01, Q6-02, Q6-03, Q6-05, Q6-06, Q6-07, Q6-08, Q6-23, Q6-25, Q6-28, Q6-30

#### EXP-P4-07
- part: 4
- function: experience
- level: 중급
- ja: 〜たことがあります
- reading: たことがあります
- reading_match: true
- ko: ~한 적이 있습니다
- blank: ことがあります
- examples:
  - ja: 京都に行ったことがあります。
    ko: 교토에 가 본 적이 있습니다.
  - ja: 富士山に登ったことがあります。
    ko: 후지산에 올라 본 적이 있습니다.
- matchers:
  - {"kind":"pattern","regex":"[ただ]ことがあります|[ただ]ことがある"}
- questions: Q1-12

#### EXP-P4-08
- part: 4
- function: experience
- level: 중급
- ja: 〜てみたいです
- reading: てみたいです
- reading_match: true
- ko: ~해 보고 싶습니다
- blank: てみたいです
- examples:
  - ja: 北海道に行ってみたいです。
    ko: 홋카이도에 가 보고 싶습니다.
  - ja: 着物を着てみたいです。
    ko: 기모노를 입어 보고 싶습니다.
- matchers:
  - {"kind":"pattern","regex":"てみたいです|てみたいと|でみたいです"}
- questions: Q1-12

#### EXP-P4-09
- part: 4
- function: experience
- level: 중급
- ja: 最近、〜ました
- reading: さいきん
- reading_match: false
- ko: 최근에 ~했습니다
- blank: 最近
- examples:
  - ja: 最近、日本の映画を見ました。
    ko: 최근에 일본 영화를 봤습니다.
  - ja: 最近、新しいカフェに行きました。
    ko: 최근에 새 카페에 갔습니다.
- matchers:
  - {"kind":"pattern","regex":"最近[\\s\\S]{0,30}(?:ました|ました)"}
- questions: Q1-10

#### EXP-P4-10
- part: 4
- function: experience
- level: 상급
- ja: きっかけは〜です
- reading: きっかけはです
- reading_match: false
- ko: 계기는 ~입니다
- blank: きっかけ
- examples:
  - ja: 日本語を始めたきっかけは旅行です。
    ko: 일본어를 시작한 계기는 여행입니다.
  - ja: アニメがきっかけで日本語を勉強しました。
    ko: 애니메이션이 계기가 되어 일본어를 공부했습니다.
- matchers:
  - {"kind":"pattern","regex":"きっかけは|がきっかけで"}
- questions: none


### Part 5 — 長い応答, opinion and comparison

#### EXP-P5-01
- part: 5
- function: claim
- level: 중급
- ja: 〜と思います
- reading: とおもいます
- reading_match: true
- ko: ~라고 생각합니다
- blank: と思います
- triggers: 주장, 主張
- examples:
  - ja: 私は在宅勤務を広げることに賛成だと思います。
    ko: 저는 재택근무를 늘리는 데 찬성한다고 생각합니다.
  - ja: 現金の方が安心だと思います。
    ko: 현금이 더 안심된다고 생각합니다.
- matchers:
  - {"kind":"text","value":"と思います"}
  - {"kind":"text","value":"と思う"}
  - {"kind":"text","value":"と思いました"}
  - {"kind":"text","value":"と思っています"}
- questions: Q2-02, Q3-15, Q3-16, Q3-18, Q6-01, Q6-03, Q6-04, Q6-06, Q6-07, Q6-08, Q6-10, Q6-11, Q6-13, Q6-15, Q6-16, Q6-17, Q6-18, Q6-21, Q6-22, Q6-23, Q6-24, Q6-25, Q6-26, Q6-27, Q6-29

#### EXP-P5-02
- part: 5
- function: claim
- level: 상급
- ja: 〜と考えます
- reading: とかんがえます
- reading_match: true
- ko: ~라고 봅니다
- blank: と考えます
- triggers: 주장, 主張
- examples:
  - ja: 週四日勤務制には賛成だと考えます。
    ko: 주 4일 근무제에는 찬성한다고 봅니다.
  - ja: 早期教育は必要だと考えます。
    ko: 조기 교육은 필요하다고 봅니다.
- matchers:
  - {"kind":"text","value":"と考えます"}
  - {"kind":"text","value":"と考えています"}
  - {"kind":"text","value":"と考えております"}
- questions: Q1-14, Q3-18, Q6-01, Q6-02, Q6-03, Q6-04, Q6-05, Q6-06, Q6-08, Q6-09, Q6-13, Q6-15, Q6-20, Q6-21, Q6-22, Q6-23, Q6-24, Q6-25, Q6-26, Q6-27, Q6-28, Q6-29, Q6-30

#### EXP-P5-03
- part: 5
- function: claim
- level: 중급
- ja: 〜に賛成です
- reading: にさんせいです
- reading_match: true
- ko: ~에 찬성합니다
- blank: 賛成です
- triggers: 주장, 主張
- examples:
  - ja: 私は在宅勤務を広げることに賛成です。
    ko: 저는 재택근무를 늘리는 데 찬성합니다.
  - ja: その制度には賛成です。
    ko: 그 제도에는 찬성합니다.
- matchers:
  - {"kind":"pattern","regex":"[には]賛成です|[には]賛成だ|賛成の立場"}
- questions: Q6-01, Q6-03, Q6-05, Q6-06, Q6-07, Q6-08, Q6-30

#### EXP-P5-04
- part: 5
- function: claim
- level: 중급
- ja: 〜に反対です
- reading: にはんたいです
- reading_match: true
- ko: ~에 반대합니다
- blank: 反対です
- triggers: 주장, 主張
- examples:
  - ja: 私はその案に反対です。
    ko: 저는 그 안에 반대합니다.
  - ja: 制服の義務化には反対です。
    ko: 교복 의무화에는 반대합니다.
- matchers:
  - {"kind":"pattern","regex":"[には]反対です|[には]反対だ|反対の立場"}
- questions: none

#### EXP-P5-05
- part: 5
- function: reason
- level: 중급
- ja: まず、〜
- reading: まず
- reading_match: false
- ko: 우선
- blank: まず
- triggers: 이유 1, 이유 2, 이유, 理由
- examples:
  - ja: まず、通勤時間が短くなります。
    ko: 우선, 통근 시간이 짧아집니다.
  - ja: 理由は二つあります。まず、費用が安いです。
    ko: 이유는 두 가지입니다. 우선, 비용이 쌉니다.
- matchers:
  - {"kind":"pattern","regex":"(?:^|[。、])まず"}
- questions: Q2-03, Q4-01, Q4-02, Q4-04, Q4-05, Q4-06, Q4-08, Q4-09, Q4-10, Q4-11, Q4-12, Q4-13, Q4-14, Q4-15, Q4-16, Q4-17, Q4-18, Q5-01, Q5-09, Q5-11, Q6-01, Q6-21, Q6-22, Q6-23, Q6-25, Q6-26, Q6-27, Q6-28, Q6-29, Q6-30

#### EXP-P5-06
- part: 5
- function: reason
- level: 중급
- ja: 次に、〜
- reading: つぎに
- reading_match: false
- ko: 다음으로
- blank: 次に
- triggers: 이유 1, 이유 2, 이유, 理由
- examples:
  - ja: 次に、自分のペースで働けます。
    ko: 다음으로, 자기 속도로 일할 수 있습니다.
  - ja: 第二に、家族との時間が増えます。
    ko: 둘째로, 가족과의 시간이 늘어납니다.
    blank: 第二に
- matchers:
  - {"kind":"pattern","regex":"次に|第二に"}
- questions: Q4-01, Q4-02, Q4-04, Q4-05, Q4-09, Q4-10, Q4-11, Q4-12, Q4-13, Q4-14, Q4-15, Q4-16, Q4-17, Q4-18, Q6-01, Q6-21, Q6-22, Q6-23, Q6-25, Q6-26, Q6-27, Q6-28, Q6-29, Q6-30

#### EXP-P5-07
- part: 5
- function: reason
- level: 상급
- ja: なぜなら〜からです
- reading: なぜならからです
- reading_match: false
- ko: 왜냐하면 ~이기 때문입니다
- blank: なぜなら
- triggers: 이유 1, 이유 2, 이유, 理由
- examples:
  - ja: なぜなら、持ち運びに便利だからです。
    ko: 왜냐하면 들고 다니기 편하기 때문입니다.
  - ja: なぜなら、目が疲れにくいからです。
    ko: 왜냐하면 눈이 덜 피로하기 때문입니다.
- matchers:
  - {"kind":"pattern","regex":"なぜなら[\\s\\S]{0,40}から"}
- questions: Q6-02

#### EXP-P5-08
- part: 5
- function: example
- level: 중급
- ja: 例えば、〜
- reading: たとえば
- reading_match: true
- ko: 예를 들어
- blank: 例えば
- examples:
  - ja: 例えば、通勤に毎日二時間かかります。
    ko: 예를 들어, 통근에 매일 두 시간이 걸립니다.
  - ja: 例えば、旅行先でもすぐ読めます。
    ko: 예를 들어, 여행지에서도 바로 읽을 수 있습니다.
- matchers:
  - {"kind":"text","value":"例えば"}
  - {"kind":"text","value":"たとえば"}
- questions: none

#### EXP-P5-09
- part: 5
- function: example
- level: 상급
- ja: 私の経験では
- reading: わたしのけいけんでは
- reading_match: true
- ko: 제 경험으로는
- blank: 経験では
- examples:
  - ja: 私の経験では、在宅の日の方が集中できます。
    ko: 제 경험으로는 재택인 날이 더 집중됩니다.
  - ja: 経験から言うと、紙の本の方が覚えやすいです。
    ko: 경험으로 말하면, 종이책이 더 기억하기 쉽습니다.
    blank: 経験から言うと
- matchers:
  - {"kind":"text","value":"私の経験では"}
  - {"kind":"text","value":"経験から言うと"}
  - {"kind":"text","value":"経験では"}
- questions: none

#### EXP-P5-10
- part: 5
- function: counter
- level: 상급
- ja: 一方で、〜
- reading: いっぽうで
- reading_match: true
- ko: 한편
- blank: 一方で
- examples:
  - ja: 一方で、対面の会話が減るという意見もあります。
    ko: 한편, 대면 대화가 줄어든다는 의견도 있습니다.
  - ja: 便利です。一方で、情報の管理が難しくなります。
    ko: 편리합니다. 한편, 정보 관리가 어려워집니다.
- matchers:
  - {"kind":"text","value":"一方で"}
  - {"kind":"text","value":"一方、"}
  - {"kind":"text","value":"その反面"}
- questions: Q6-04, Q6-06, Q6-07, Q6-09, Q6-10, Q6-11, Q6-15, Q6-19, Q6-21, Q6-22, Q6-23, Q6-30

#### EXP-P5-11
- part: 5
- function: counter
- level: 상급
- ja: 確かに〜しかし〜
- reading: たしかにしかし
- reading_match: false
- ko: 분명 ~지만
- blank: 確かに
- examples:
  - ja: 確かに費用はかかります。しかし、効果は大きいです。
    ko: 분명 비용이 듭니다. 그러나 효과는 큽니다.
  - ja: 確かに便利です。ですが、目が疲れます。
    ko: 분명 편리합니다. 하지만 눈이 피로합니다.
- matchers:
  - {"kind":"pattern","regex":"確かに[\\s\\S]{0,40}(?:しかし|ですが)"}
- questions: none

#### EXP-P5-12
- part: 5
- function: counter
- level: 상급
- ja: 〜という意見もあります
- reading: といういけんもあります
- reading_match: true
- ko: ~라는 의견도 있습니다
- blank: という意見もあります
- examples:
  - ja: 生産性が下がるという意見もあります。
    ko: 생산성이 떨어진다는 의견도 있습니다.
  - ja: 子供には早すぎるという指摘もあります。
    ko: 아이에게는 너무 이르다는 지적도 있습니다.
    blank: という指摘もあります
- matchers:
  - {"kind":"text","value":"という意見もあります"}
  - {"kind":"text","value":"という指摘もあります"}
  - {"kind":"text","value":"という見方もあります"}
- questions: none

#### EXP-P5-13
- part: 5
- function: conclusion
- level: 상급
- ja: したがって、〜
- reading: したがって
- reading_match: true
- ko: 따라서
- blank: したがって
- triggers: 결론, 結論
- examples:
  - ja: したがって、私は導入に賛成です。
    ko: 따라서 저는 도입에 찬성합니다.
  - ja: したがって、ルールを決めて使うべきです。
    ko: 따라서 규칙을 정하고 써야 합니다.
- matchers:
  - {"kind":"text","value":"したがって"}
- questions: Q6-01, Q6-06, Q6-21, Q6-23, Q6-25, Q6-27, Q6-28, Q6-29, Q6-30

#### EXP-P5-14
- part: 5
- function: conclusion
- level: 상급
- ja: 以上のことから、〜
- reading: いじょうのことから
- reading_match: true
- ko: 이상의 이유로
- blank: 以上のことから
- triggers: 결론, 結論
- examples:
  - ja: 以上のことから、電子書籍を勧めます。
    ko: 이상의 이유로 전자책을 권합니다.
  - ja: 以上のように、両方を使い分けるべきです。
    ko: 이상과 같이, 둘을 나눠 써야 합니다.
    blank: 以上のように
- matchers:
  - {"kind":"text","value":"以上のことから"}
  - {"kind":"text","value":"以上のように"}
- questions: none

#### EXP-P5-15
- part: 5
- function: conclusion
- level: 상급
- ja: 結論として、〜
- reading: けつろんとして
- reading_match: true
- ko: 결론적으로
- blank: 結論として
- triggers: 결론, 結論
- examples:
  - ja: 結論として、私は週四日勤務制に賛成です。
    ko: 결론적으로 저는 주 4일 근무제에 찬성합니다.
  - ja: 結論から言うと、使い分けが大切です。
    ko: 결론부터 말하면, 나눠 쓰는 것이 중요합니다.
    blank: 結論から言うと
- matchers:
  - {"kind":"text","value":"結論として"}
  - {"kind":"text","value":"結論から言うと"}
  - {"kind":"pattern","regex":"(?:^|[。、])結論"}
- questions: none

#### EXP-P5-16
- part: 5
- function: comparison
- level: 중급
- ja: 〜より〜の方が
- reading: よりのほうが
- reading_match: false
- ko: ~보다 ~쪽이
- blank: の方が
- examples:
  - ja: 紙の本より電子書籍の方が軽いです。
    ko: 종이책보다 전자책이 더 가볍습니다.
  - ja: 夜より朝の方が集中できます。
    ko: 밤보다 아침이 더 집중됩니다.
- matchers:
  - {"kind":"pattern","regex":"より[\\s\\S]{1,24}方が"}
- questions: none

#### EXP-P5-17
- part: 5
- function: comparison
- level: 상급
- ja: 〜に比べて
- reading: にくらべて
- reading_match: true
- ko: ~에 비해
- blank: に比べて
- examples:
  - ja: 紙の本に比べて、電子書籍は場所をとりません。
    ko: 종이책에 비해 전자책은 자리를 차지하지 않습니다.
  - ja: 都会と比べると、地方は静かです。
    ko: 도시에 비해 지방은 조용합니다.
    blank: と比べると
- matchers:
  - {"kind":"text","value":"に比べて"}
  - {"kind":"text","value":"と比べて"}
  - {"kind":"text","value":"と比べると"}
- questions: none

#### EXP-P5-18
- part: 5
- function: comparison
- level: 상급
- ja: 〜という点では
- reading: というてんでは
- reading_match: true
- ko: ~라는 점에서는
- blank: という点では
- examples:
  - ja: 費用という点では、電車の方が安いです。
    ko: 비용이라는 점에서는 전철이 더 쌉니다.
  - ja: 持ち運びという点で、電子書籍が有利です。
    ko: 휴대라는 점에서 전자책이 유리합니다.
    blank: という点で
- matchers:
  - {"kind":"text","value":"という点では"}
  - {"kind":"text","value":"という点で"}
- questions: Q6-04

#### EXP-P5-19
- part: 5
- function: comparison
- level: 중급
- ja: どちらも〜ですが
- reading: どちらもですが
- reading_match: false
- ko: 둘 다 ~지만
- blank: どちらも
- examples:
  - ja: どちらも便利ですが、私は電車を選びます。
    ko: 둘 다 편리하지만 저는 전철을 고릅니다.
  - ja: どちらにもよい点があります。
    ko: 둘 다 좋은 점이 있습니다.
    blank: どちらにも
- matchers:
  - {"kind":"pattern","regex":"どちらも|どちらにも"}
- questions: Q6-09, Q6-13, Q6-24

#### EXP-P5-20
- part: 5
- function: comparison
- level: 중급
- ja: メリットは〜です
- reading: めりっとはです
- reading_match: false
- ko: 장점은 ~입니다
- blank: メリットは
- examples:
  - ja: メリットは時間を節約できることです。
    ko: 장점은 시간을 아낄 수 있다는 것입니다.
  - ja: デメリットは顔を合わせる機会が減ることです。
    ko: 단점은 얼굴을 마주할 기회가 줄어든다는 것입니다.
- matchers:
  - {"kind":"pattern","regex":"メリットは[\\s\\S]{0,40}(?:です|こと)|デメリットは"}
- questions: Q6-01, Q6-04, Q6-10


### Part 6 — 場面設定, role-play

#### EXP-P6-01
- part: 6
- function: role-request
- level: 상급
- ja: 〜していただけますでしょうか
- reading: していただけますでしょうか
- reading_match: true
- ko: ~해 주실 수 있으실까요
- blank: いただけますでしょうか
- triggers: 부탁, 요청, 의뢰, 依頼
- examples:
  - ja: 日程を変更していただけますでしょうか。
    ko: 일정을 바꿔 주실 수 있으실까요?
  - ja: 資料を送っていただけますでしょうか。
    ko: 자료를 보내 주실 수 있으실까요?
- matchers:
  - {"kind":"pattern","regex":"いただけますでしょうか|いただけないでしょうか"}
- questions: Q3-05, Q3-11, Q3-14, Q3-15, Q3-16, Q3-19, Q4-08

#### EXP-P6-02
- part: 6
- function: role-request
- level: 상급
- ja: 〜をお願いしたいのですが
- reading: をおねがいしたいのですが
- reading_match: true
- ko: ~을 부탁드리고 싶은데요
- blank: をお願いしたいのですが
- triggers: 부탁, 요청, 의뢰, 依頼
- examples:
  - ja: 部屋の変更をお願いしたいのですが。
    ko: 방 변경을 부탁드리고 싶은데요.
  - ja: 見積もりをお願いしたいのですが。
    ko: 견적을 부탁드리고 싶은데요.
- matchers:
  - {"kind":"text","value":"をお願いしたいのですが"}
  - {"kind":"text","value":"をお願いしたいんですが"}
- questions: Q3-10, Q4-14

#### EXP-P6-03
- part: 6
- function: role-request
- level: 상급
- ja: 恐れ入りますが
- reading: おそれいりますが
- reading_match: true
- ko: 죄송하지만
- blank: 恐れ入りますが
- triggers: 부탁, 요청, 의뢰, 依頼
- examples:
  - ja: 恐れ入りますが、もう一度お願いできますか。
    ko: 죄송하지만 한 번만 더 부탁드려도 될까요?
  - ja: 恐れ入りますが、お名前を教えてください。
    ko: 죄송하지만 성함을 알려 주시겠습니까?
- matchers:
  - {"kind":"text","value":"恐れ入りますが"}
  - {"kind":"text","value":"恐れ入ります"}
- questions: Q3-07, Q3-13, Q3-15, Q3-20

#### EXP-P6-04
- part: 6
- function: complaint
- level: 중급
- ja: 実は〜のです
- reading: じつはのです
- reading_match: false
- ko: 사실 ~합니다
- blank: 実は
- triggers: 클레임, 불만, 苦情
- examples:
  - ja: 実は、昨日届いた品が動かないのです。
    ko: 사실 어제 도착한 물건이 작동하지 않습니다.
  - ja: 実は、隣の部屋が夜うるさいのです。
    ko: 사실 옆방이 밤에 시끄럽습니다.
- matchers:
  - {"kind":"pattern","regex":"実は[\\s\\S]{0,40}(?:のです|んです)"}
- questions: none

#### EXP-P6-05
- part: 6
- function: complaint
- level: 중급
- ja: 〜て困っています
- reading: てこまっています
- reading_match: true
- ko: ~해서 곤란합니다
- blank: 困っています
- triggers: 클레임, 불만, 苦情
- examples:
  - ja: 電源が入らなくて困っています。
    ko: 전원이 켜지지 않아서 곤란합니다.
  - ja: サイズが違って困っています。
    ko: 사이즈가 달라서 곤란합니다.
- matchers:
  - {"kind":"pattern","regex":"(?:て|で)困って(?:います|おります)"}
- questions: none

#### EXP-P6-06
- part: 6
- function: complaint
- level: 상급
- ja: 交換していただけますか
- reading: こうかんしていただけますか
- reading_match: true
- ko: 교환해 주시겠습니까
- blank: 交換して
- triggers: 클레임, 불만, 苦情
- examples:
  - ja: 新しいものに交換していただけますか。
    ko: 새것으로 교환해 주시겠습니까?
  - ja: 返金していただけますでしょうか。
    ko: 환불해 주실 수 있으실까요?
    blank: 返金して
- matchers:
  - {"kind":"pattern","regex":"交換していただけ|返金していただけ|返品していただけ"}
- questions: Q3-16

#### EXP-P6-07
- part: 6
- function: inquiry
- level: 상급
- ja: 〜について伺いたいのですが
- reading: についてうかがいたいのですが
- reading_match: true
- ko: ~에 대해 여쭙고 싶은데요
- blank: 伺いたい
- triggers: 문의, 질문
- examples:
  - ja: 料金について伺いたいのですが。
    ko: 요금에 대해 여쭙고 싶은데요.
  - ja: 予約の条件についてお聞きしたいのですが。
    ko: 예약 조건에 대해 여쭙고 싶은데요.
    blank: お聞きしたい
- matchers:
  - {"kind":"pattern","regex":"について(?:伺いたい|うかがいたい|お聞きしたい|聞きたい)"}
- questions: Q4-01

#### EXP-P6-08
- part: 6
- function: inquiry
- level: 중급
- ja: 〜はいくらですか
- reading: はいくらですか
- reading_match: true
- ko: ~은 얼마입니까
- blank: いくらですか
- triggers: 문의, 질문
- examples:
  - ja: 参加費はいくらですか。
    ko: 참가비는 얼마입니까?
  - ja: 一泊はいくらでしょうか。
    ko: 1박은 얼마입니까?
    blank: いくらでしょうか
- matchers:
  - {"kind":"pattern","regex":"はいくらですか|はおいくらですか|はいくらでしょうか"}
- questions: Q4-02, Q4-03, Q4-05, Q4-06, Q4-07, Q4-09, Q4-11, Q4-12, Q4-13, Q4-15, Q4-17, Q4-18

#### EXP-P6-09
- part: 6
- function: inquiry
- level: 상급
- ja: 〜は可能でしょうか
- reading: はかのうでしょうか
- reading_match: true
- ko: ~이 가능할까요
- blank: 可能でしょうか
- triggers: 문의, 질문
- examples:
  - ja: 当日のキャンセルは可能でしょうか。
    ko: 당일 취소가 가능할까요?
  - ja: 禁煙の部屋は可能でしょうか。
    ko: 금연실이 가능할까요?
- matchers:
  - {"kind":"pattern","regex":"可能でしょうか"}
- questions: Q4-02, Q4-09, Q4-14

#### EXP-P6-10
- part: 6
- function: refusal
- level: 중급
- ja: せっかくですが
- reading: せっかくですが
- reading_match: true
- ko: 모처럼이지만
- blank: せっかくですが
- triggers: 거절, 사양
- examples:
  - ja: せっかくですが、その日は先約があります。
    ko: 모처럼이지만 그날은 선약이 있습니다.
  - ja: せっかくですが、今回は参加できません。
    ko: 모처럼이지만 이번에는 참가할 수 없습니다.
- matchers:
  - {"kind":"text","value":"せっかくですが"}
- questions: Q3-11

#### EXP-P6-11
- part: 6
- function: refusal
- level: 상급
- ja: 遠慮させていただきます
- reading: えんりょさせていただきます
- reading_match: true
- ko: 사양하겠습니다
- blank: 遠慮させていただきます
- triggers: 거절, 사양
- examples:
  - ja: 今回は遠慮させていただきます。
    ko: 이번에는 사양하겠습니다.
  - ja: そのお話は辞退させていただきます。
    ko: 그 말씀은 사양하겠습니다.
    blank: 辞退させていただきます
- matchers:
  - {"kind":"pattern","regex":"遠慮させていただき|辞退させていただき"}
- questions: none

#### EXP-P6-12
- part: 6
- function: refusal
- level: 상급
- ja: 別の日に〜
- reading: べつのひに
- reading_match: true
- ko: 다른 날로 해 주십시오
- blank: 別の日に
- triggers: 거절, 사양
- examples:
  - ja: 別の日にしていただけませんか。
    ko: 다른 날로 해 주시겠습니까?
  - ja: 日を改めてご連絡してもよろしいでしょうか。
    ko: 날짜를 바꿔 연락드려도 될까요?
    blank: 日を改めて
- matchers:
  - {"kind":"text","value":"別の日に"}
  - {"kind":"text","value":"日を改めて"}
- questions: none

#### EXP-P6-13
- part: 6
- function: honorific
- level: 상급
- ja: 〜おります
- reading: おります
- reading_match: true
- ko: ~하고 있습니다, 또는 ~이 있습니다 (겸양)
- blank: おります
- examples:
  - ja: 受付には佐藤がおります。
    ko: 접수에는 사토가 있습니다.
  - ja: ただいま席を外しております。
    ko: 지금 자리를 비우고 있습니다.
- matchers:
  - {"kind":"pattern","regex":"(?:て|で)おります|におります|がおります"}
- questions: Q1-02, Q1-04, Q1-05, Q1-14, Q3-04, Q3-05, Q3-07, Q3-13, Q3-16, Q4-01, Q6-01, Q6-02

#### EXP-P6-14
- part: 6
- function: honorific
- level: 상급
- ja: いらっしゃいます
- reading: いらっしゃいます
- reading_match: true
- ko: 계십니다
- blank: いらっしゃいます
- examples:
  - ja: 先生は会議室にいらっしゃいます。
    ko: 선생님은 회의실에 계십니다.
  - ja: お客様が玄関にいらっしゃいました。
    ko: 손님이 현관에 오셨습니다.
    blank: いらっしゃいました
- matchers:
  - {"kind":"text","value":"いらっしゃいます"}
  - {"kind":"text","value":"いらっしゃいました"}
  - {"kind":"text","value":"いらっしゃる"}
- questions: none

#### EXP-P6-15
- part: 6
- function: honorific
- level: 상급
- ja: 拝見します
- reading: はいけんします
- reading_match: true
- ko: 보겠습니다 (겸양)
- blank: 拝見
- examples:
  - ja: 資料を拝見しました。
    ko: 자료를 봤습니다.
  - ja: 明日、資料を拝見いたします。
    ko: 내일 자료를 보겠습니다.
- matchers:
  - {"kind":"pattern","regex":"拝見(?:します|しました|して|いたします)"}
- questions: none

#### EXP-P6-16
- part: 6
- function: honorific
- level: 상급
- ja: かしこまりました
- reading: かしこまりました
- reading_match: true
- ko: 알겠습니다 (접객)
- blank: かしこまりました
- examples:
  - ja: かしこまりました。禁煙の部屋をご用意します。
    ko: 알겠습니다. 금연실을 준비하겠습니다.
  - ja: 三時ですね。かしこまりました。
    ko: 3시군요. 알겠습니다.
- matchers:
  - {"kind":"text","value":"かしこまりました"}
- questions: none


### Part 7 — 連続した絵, story connectors

#### EXP-P7-01
- part: 7
- function: connector
- level: 중급
- ja: ある日、〜
- reading: あるひ
- reading_match: false
- ko: 어느 날
- blank: ある日
- triggers: ある日, ある朝, ある晩
- examples:
  - ja: ある日、男性がカフェに入りました。
    ko: 어느 날 남성이 카페에 들어갔습니다.
  - ja: ある朝、傘を持たずに家を出ました。
    ko: 어느 아침, 우산 없이 집을 나섰습니다.
    blank: ある朝
- matchers:
  - {"kind":"pattern","regex":"(?:^|[。、])ある(?:日|朝|晩)"}
- questions: Q5-01, Q5-04, Q5-05, Q5-07, Q5-10, Q5-12

#### EXP-P7-02
- part: 7
- function: connector
- level: 중급
- ja: すると、〜
- reading: すると
- reading_match: false
- ko: 그러자
- blank: すると
- triggers: すると
- examples:
  - ja: ポケットを探しました。すると、財布がありませんでした。
    ko: 주머니를 뒤졌습니다. 그러자 지갑이 없었습니다.
  - ja: ドアを開けました。すると、雨が降っていました。
    ko: 문을 열었습니다. 그러자 비가 오고 있었습니다.
- matchers:
  - {"kind":"pattern","regex":"(?:^|[。、])すると(?!ころ)"}
- questions: Q5-08, Q5-09, Q5-12

#### EXP-P7-03
- part: 7
- function: connector
- level: 중급
- ja: ところが、〜
- reading: ところが
- reading_match: true
- ko: 그런데
- blank: ところが
- triggers: ところが
- examples:
  - ja: 天気がよかったです。ところが、急に雨が降りました。
    ko: 날씨가 좋았습니다. 그런데 갑자기 비가 왔습니다.
  - ja: 間に合うと思いました。ところが、電車が遅れていました。
    ko: 맞출 수 있다고 생각했습니다. 그런데 전철이 늦어 있었습니다.
- matchers:
  - {"kind":"text","value":"ところが"}
- questions: Q5-01, Q5-05, Q5-07, Q5-10, Q6-09, Q6-13, Q6-24

#### EXP-P7-04
- part: 7
- function: connector
- level: 중급
- ja: そこで、〜
- reading: そこで
- reading_match: false
- ko: 그래서
- blank: そこで
- triggers: そこで
- examples:
  - ja: 雨が強くなりました。そこで、コンビニで傘を買いました。
    ko: 비가 세졌습니다. 그래서 편의점에서 우산을 샀습니다.
  - ja: 財布がありませんでした。そこで、店員に相談しました。
    ko: 지갑이 없었습니다. 그래서 점원에게 상담했습니다.
- matchers:
  - {"kind":"pattern","regex":"そこで(?!は)"}
- questions: Q5-01, Q5-06, Q5-07, Q5-10

#### EXP-P7-05
- part: 7
- function: connector
- level: 중급
- ja: しかし、〜
- reading: しかし
- reading_match: true
- ko: 그러나
- blank: しかし
- triggers: しかし
- examples:
  - ja: ケーキを注文しました。しかし、財布を忘れていました。
    ko: 케이크를 주문했습니다. 그러나 지갑을 잊고 있었습니다.
  - ja: 急いで駅へ行きました。しかし、電車は出ていました。
    ko: 서둘러 역에 갔습니다. 그러나 전철은 떠나 있었습니다.
- matchers:
  - {"kind":"text","value":"しかし"}
- questions: Q5-01, Q5-02, Q5-05, Q5-09, Q6-07, Q6-09, Q6-12, Q6-14, Q6-16, Q6-18, Q6-21, Q6-22, Q6-24, Q6-26, Q6-27, Q6-29

#### EXP-P7-06
- part: 7
- function: connector
- level: 중급
- ja: 幸い、〜
- reading: さいわい
- reading_match: true
- ko: 다행히
- blank: 幸い
- triggers: 幸い, 幸いに
- examples:
  - ja: 幸い、カードで払うことができました。
    ko: 다행히 카드로 낼 수 있었습니다.
  - ja: 幸い、傘が売っていました。
    ko: 다행히 우산이 팔리고 있었습니다.
- matchers:
  - {"kind":"text","value":"幸い"}
  - {"kind":"text","value":"幸いに"}
- questions: Q3-12, Q3-14, Q5-01, Q5-02, Q5-04, Q5-10

#### EXP-P7-07
- part: 7
- function: connector
- level: 중급
- ja: 結局、〜
- reading: けっきょく
- reading_match: true
- ko: 결국
- blank: 結局
- triggers: 結局, 最終的には, 最終的に
- examples:
  - ja: 結局、スマホで支払いました。
    ko: 결국 휴대폰으로 냈습니다.
  - ja: 最終的には、傘を買って帰りました。
    ko: 최종적으로는 우산을 사서 돌아갔습니다.
    blank: 最終的には
- matchers:
  - {"kind":"text","value":"結局"}
  - {"kind":"text","value":"最終的には"}
  - {"kind":"text","value":"最終的に"}
- questions: Q5-01

#### EXP-P7-08
- part: 7
- function: connector
- level: 중급
- ja: おかげで、〜
- reading: おかげで
- reading_match: true
- ko: 덕분에
- blank: おかげで
- triggers: おかげで, おかげさまで
- examples:
  - ja: おかげで、濡れずに歩けました。
    ko: 덕분에 젖지 않고 걸을 수 있었습니다.
  - ja: 教えてもらったおかげで、間に合いました。
    ko: 알려 주신 덕분에 시간에 맞췄습니다.
- matchers:
  - {"kind":"text","value":"おかげで"}
  - {"kind":"text","value":"おかげさまで"}
- questions: Q5-07, Q5-09

#### EXP-P7-09
- part: 7
- function: connector
- level: 중급
- ja: 慌てて、〜
- reading: あわてて
- reading_match: true
- ko: 허둥지둥
- blank: 慌てて
- triggers: 慌てて, あわてて, 焦って
- conjugation: 慌てる with conjugate:true yields 慌てて, 慌てた, 慌てます, 慌てました. 焦って is an explicit literal. Do not pull it from PARAPHRASES.
- examples:
  - ja: 男性は慌てて家に戻りました。
    ko: 남성은 허둥지둥 집으로 돌아갔습니다.
  - ja: あわてて電車に飛び乗りました。
    ko: 허둥지둥 전철에 뛰어올랐습니다.
    blank: あわてて
- matchers:
  - {"kind":"text","value":"慌てる","conjugate":true}
  - {"kind":"text","value":"あわてて"}
  - {"kind":"text","value":"焦って"}
- questions: Q2-09, Q3-04, Q5-01, Q5-02, Q5-04, Q5-08

#### EXP-P7-10
- part: 7
- function: connector
- level: 중급
- ja: 最後に、〜
- reading: さいごに
- reading_match: true
- ko: 마지막으로
- blank: 最後に
- triggers: 最後に, 最後は
- examples:
  - ja: 最後に、二人で写真を撮りました。
    ko: 마지막으로 둘이 사진을 찍었습니다.
  - ja: 最後は、無事に家に着きました。
    ko: 마지막에는 무사히 집에 도착했습니다.
    blank: 最後は
- matchers:
  - {"kind":"text","value":"最後に"}
  - {"kind":"text","value":"最後は"}
- questions: Q4-01, Q4-02, Q4-03, Q4-04, Q4-05, Q4-06, Q4-07, Q4-08, Q4-09, Q4-10, Q4-11, Q4-12, Q4-13, Q4-14, Q4-15, Q4-16, Q4-17, Q5-11


### Part 0 — fillers and hedges

#### EXP-P0-01
- part: 0
- function: filler
- level: 중급
- ja: そうですね
- reading: そうですね
- reading_match: true
- ko: 그렇죠
- blank: そうですね
- examples:
  - ja: そうですね、私は電車の方がいいと思います。
    ko: 그렇죠, 저는 전철이 더 낫다고 생각합니다.
  - ja: そうですね、少し考えさせてください。
    ko: 그렇죠, 잠시 생각하게 해 주세요.
- matchers:
  - {"kind":"pattern","regex":"そうですね[えー]?"}
- questions: none

#### EXP-P0-02
- part: 0
- function: filler
- level: 중급
- ja: えーと
- reading: えーと
- reading_match: false
- ko: 음
- blank: えーと
- fluency_penalty: true
- examples:
  - ja: えーと、名前はキムです。
    ko: 음, 이름은 김입니다.
  - ja: えーと、趣味は読書です。
    ko: 음, 취미는 독서입니다.
- matchers:
  - {"kind":"pattern","regex":"えーと+|えーっと+|えっと+"}
- questions: none

#### EXP-P0-03
- part: 0
- function: filler
- level: 중급
- ja: あのう
- reading: あのう
- reading_match: false
- ko: 저기요
- blank: あのう
- fluency_penalty: true
- examples:
  - ja: あのう、少しよろしいですか。
    ko: 저기, 잠깐 괜찮으실까요?
  - ja: あのう、駅はどちらですか。
    ko: 저기, 역은 어느 쪽입니까?
- matchers:
  - {"kind":"pattern","regex":"あのう|あのー+"}
- questions: Q3-13

#### EXP-P0-04
- part: 0
- function: filler
- level: 상급
- ja: 少し考えさせてください
- reading: すこしかんがえさせてください
- reading_match: true
- ko: 잠시 생각하게 해 주세요
- blank: 考えさせてください
- examples:
  - ja: 少し考えさせてください。
    ko: 잠시 생각하게 해 주세요.
  - ja: すぐに答えるのは難しいので、少し考えさせてください。
    ko: 바로 대답하기는 어려워서, 잠시 생각하게 해 주세요.
- matchers:
  - {"kind":"text","value":"考えさせてください"}
- questions: none

#### EXP-P0-05
- part: 0
- function: filler
- level: 중급
- ja: 難しい質問ですね
- reading: むずかしいしつもんですね
- reading_match: true
- ko: 어려운 질문이네요
- blank: 難しい質問
- examples:
  - ja: 難しい質問ですね。私は賛成です。
    ko: 어려운 질문이네요. 저는 찬성합니다.
  - ja: それは難しい質問です。場合によります。
    ko: 그건 어려운 질문입니다. 경우에 따라 다릅니다.
- matchers:
  - {"kind":"text","value":"難しい質問ですね"}
  - {"kind":"text","value":"難しい質問です"}
- questions: none

#### EXP-P0-06
- part: 0
- function: filler
- level: 상급
- ja: 一概には言えませんが
- reading: いちがいにはいえませんが
- reading_match: true
- ko: 일률적으로 말할 수는 없지만
- blank: 一概には言えません
- examples:
  - ja: 一概には言えませんが、私は賛成です。
    ko: 일률적으로 말할 수는 없지만, 저는 찬성합니다.
  - ja: 一概には言えません。場面によります。
    ko: 일률적으로 말할 수는 없습니다. 상황에 따라 다릅니다.
- matchers:
  - {"kind":"text","value":"一概には言えません"}
  - {"kind":"text","value":"一概には言えない"}
  - {"kind":"text","value":"一概に"}
- questions: Q6-26

#### EXP-P0-07
- part: 0
- function: filler
- level: 중급
- ja: 場合によります
- reading: ばあいによります
- reading_match: true
- ko: 경우에 따라 다릅니다
- blank: 場合によります
- examples:
  - ja: そうですね、場合によります。
    ko: 그렇죠, 경우에 따라 다릅니다.
  - ja: 好き嫌いは人によります。
    ko: 좋고 싫음은 사람마다 다릅니다.
    blank: 人によります
- matchers:
  - {"kind":"text","value":"場合によります"}
  - {"kind":"text","value":"場合による"}
  - {"kind":"text","value":"人によります"}
- questions: none

#### EXP-P0-08
- part: 0
- function: filler
- level: 중급
- ja: なるほど
- reading: なるほど
- reading_match: true
- ko: 그렇군요
- blank: なるほど
- examples:
  - ja: なるほど、それで遅れたんですね。
    ko: 그렇군요, 그래서 늦었군요.
  - ja: なるほど。では、別の日にしましょう。
    ko: 그렇군요. 그럼 다른 날로 합시다.
- matchers:
  - {"kind":"text","value":"なるほど"}
- questions: none

## 3. Data schema

### Files

| File | Role |
| --- | --- |
| `content/source/expressions.md` | Source. The `#### EXP-` blocks from section 2, copied as they stand |
| `data/expressions.json` | Build output. `{ "version": 1, "expressions": [ ... ] }` |
| `tools/build-expressions.mjs` | Parse the source, run the linker, write JSON. `--check` fails when the committed JSON differs |
| `tools/validate-expressions.mjs` | Schema, Japanese text, example coverage, linker equality |
| `js/expressions.js` | `loadExpressions()`, filters, Korean labels. Fetches the JSON once, the way `loadQuestions` fetches the bank |
| `js/expressions-match.js` | `matchExpression(transcript, expression)`. Pure |
| `js/expressions-review.js` | Leitner. Pure |
| `js/expressions-drill.js` | Session picker and the pass/fail reducer. Pure |
| `js/expressions-link.js` | `expressionLinks(question, grade, expressions)` for the result screen |

`loadExpressions` uses `fetch` of `data/expressions.json` with the same cache-busting import style as `js/content.js`. The page does not fetch a second copy by hand.

Do not hand-edit `data/expressions.json`. CI runs `node tools/build-expressions.mjs --check` and `node tools/validate-expressions.mjs` beside the question-bank steps in `.github/workflows/ci.yml`.

### JSON object

```js
{
  id: "EXP-P5-01",
  part: 5,
  function: "claim",
  level: "중급",
  ja: "〜と思います",
  reading: "とおもいます",
  reading_match: true,
  ko: "~라고 생각합니다",
  blank: "と思います",
  fluency_penalty: false,
  triggers: ["주장", "主張"],
  examples: [
    { ja: "私は在宅勤務を広げることに賛成だと思います。", ko: "저는 재택근무를 늘리는 데 찬성한다고 생각합니다.", blank: null }
  ],
  matchers: [
    { kind: "text", value: "と思います" }
  ],
  questions: ["Q6-01"]
}
```

`fluency_penalty` defaults to false. `triggers` defaults to `[]`. An example `blank` of null means the entry `blank`. `questions: none` in the source becomes `[]`.

### Matcher

`matchExpression` is the only pass test. It does not import `surfaceVariants` from `js/grader-match.js`. That function folds `曲がる` into `右折` and `左折` through `PARAPHRASES`, and it mis-parses a word that already ends in `ます`. The drill wants the variants written on the entry.

Normalize, then test. `compact` is NFKC plus whitespace removed. `fold` is `compact`, then katakana `ァ`–`ヶ` (`U+30A1`–`U+30F6`) shifted down by `0x60`, then every `ー` deleted, then `すいません` replaced with `すみません`. Kanji stays in `compact`. The folded string is a second haystack.

An empty compact transcript fails immediately. Reason `empty`.

A text matcher hits when `compact` or `fold` contains the needle. `conjugate: true` also tries the forms below, on both haystacks, by `includes`. The flag is ignored, and the needle stays literal, when the value ends in `ます`, `ました`, or `です`.

Conjugation, local, no paraphrase list:

- A `する` compound longer than `する`: stem plus `する`, `します`, `しました`, `して`, `した`, `しない`, `しません`.
- Ichidan (`る`, previous kana in the い or え row, not in the godan-`る` set the grader already uses): stem plus `る`, `ます`, `ました`, `ません`, `て`, `た`, `ない`, `ています`, and the stem itself.
- Godan: the same onbin rows as `conjugateDictionary` in `js/grader-match.js` (`って` / `いた` / `んだ` / `した`), plus the stem. No extra synonyms.

A pattern matcher compiles `regex` and tests it on `compact` and on `fold`. An invalid regex fails the validator, not the learner.

When `reading_match` is true and the folded reading is at least 4 characters, a folded transcript that contains the reading passes. Shorter readings never pass on this path, even if the flag is true. Slots are why some readings are display-only: `しゅみはことです` is not a substring of `しゅみはえいがをみることです`, so those entries set `reading_match: false` and the regex does the work.

Matchers are OR. One hit is enough.

These cases are the unit-test floor. The implementation keeps them:

| Transcript | Expression | Result |
| --- | --- | --- |
| `窓を閉めてください。` | `EXP-P3-09` | fail |
| `窓を閉めていただけませんか。` | `EXP-P3-09` | pass |
| `あの人は先生です。` | `EXP-P0-03` | fail |
| `あのう、駅はどちらですか。` | `EXP-P0-03` | pass |
| `反対側に郵便局があります。` | `EXP-P5-04` | fail |
| `私はその案に反対です。` | `EXP-P5-04` | pass |
| `学校へ行こうとするところです。` | `EXP-P7-02` | fail |
| `目が覚めました。すると、駅を過ぎていました。` | `EXP-P7-02` | pass |
| `そこでは傘を売っています。` | `EXP-P7-04` | fail |
| `はい、そうです。` | `EXP-P0-01` | fail |
| `そうですねー、電車がいいです。` | `EXP-P0-01` | pass |
| `そこを左折します。` | `EXP-P2-06` | fail |
| `そこを右折します。` | `EXP-P2-06` | pass |
| `次の角を右に曲がってください。` | `EXP-P2-06` | pass |
| `すいません、遅れてしまいました。` | `EXP-P3-06` | pass |
| `ざいたくにさんせいだとおもいます。` | `EXP-P5-01` | pass |
| `本当に申し訳ない。` | `EXP-P3-07` | fail |
| `迷惑をかけました。` | `EXP-P3-08` | fail |
| `男性は元気よく外出しました。` | `EXP-P4-02` | fail |
| `週末はよく映画を見ます。` | `EXP-P4-02` | pass |
| `余裕がある日に自炊します。` | `EXP-P7-01` | fail |
| `途中で解約すると違約金はかかります。` | `EXP-P7-02` | fail |
| `反対派は制限されると言いますが。` | `EXP-P1-01` | fail |
| `私はキムと言います。` | `EXP-P1-01` | pass |
| `焦る` | `EXP-P7-09` | fail |
| `とても焦っていました。` | `EXP-P7-09` | pass |
| `男性は慌てました。` | `EXP-P7-09` | pass |

`conjugate("慌てる")` includes `慌てて` and `慌てました` and includes no form that contains `焦`.

### Validator

`validate-expressions` fails CI when any of these break:

- Count is 98. Ids match `EXP-P[0-7]-[0-9]{2}` and are unique. The part digit matches `part`.
- `level` is `중급` or `상급`. `function` is one of the ids in the table above.
- `reading` is hiragana, plus `ー` if a reading ever needs it. No kanji, no katakana, no Hangul.
- `ja` of the pattern and of both examples has no Hangul. Latin letters are limited to the bank's allowed set: `IT`, `SNS`, `AI`, `QR`, `SJPT`. The current list uses none.
- Both example `ko` strings contain Hangul.
- Each example contains its blank (its own, or the entry blank).
- `matchExpression` is true for both example sentences.
- Every `questions` id exists in `data/questions.json`.
- Re-running the linker on `answers.standard.ja` and `answers.advanced.ja` yields the same id list, in bank order.
- An example whose compact form is at least 18 characters is not a substring of any model answer.
- Every regex compiles.

`build-expressions.mjs --check` is a byte compare of the generated JSON against `data/expressions.json`, same idea as `build-content.mjs --check`.

### Store

Leitner cards live on the existing `sjpt_user_data_v1` object, field `expressions`. `normalizeState` today returns only `profile` and `history`, so a save would drop the field. Copy `expressions` through, defaulting to the empty object below. If a parallel change has already added `exams` or another field, keep that field too. An old backup with no `expressions` loads the empty object. `exportBackup` / `importBackup` already spread `normalizeState`, so the box is in the JSON file. There is no audio.

```js
expressions: {
  settings: { koja_prep_sec: 5, koja_answer_sec: 8 },
  cards: {
    "EXP-P5-01": {
      box: 1,            // 1–5
      due_at: 0,         // epoch ms. 0 means due
      seen: 0,
      pass: 0,
      fail: 0,
      last: null,        // null | "pass" | "fail"
      last_at: null
    }
  },
  session: null,         // the one running or just-finished session, or null
  sessions: []           // summaries, cap 20, oldest dropped
}
```

A missing card is box 1, `due_at: 0`, `last: null`. It is due, and it is not "wrong".

A pass does `box = min(5, box + 1)`, then sets `due_at` from the new box:

| Box after a pass | Next due |
| --- | --- |
| 2 | 1 day |
| 3 | 3 days |
| 4 | 7 days |
| 5 | 21 days |

A pass on box 5 stays on box 5 and schedules 21 days. The same pass also sets `last: "pass"`, `pass += 1`, `seen += 1`, `last_at: now`. A fail sets `box: 1`, `due_at: now`, `last: "fail"`, `fail += 1`, `seen += 1`. Write the card when the item is graded, before the next item starts, so a refresh keeps it.

`only-wrong` is `last === "fail"`. A card that was failed and later passed is not in the filter.

`settings.koja_prep_sec` is one of `0`, `3`, `5`, `10`. `koja_answer_sec` is one of `6`, `8`, `10`, `15`. Anything else normalizes back to `5` and `8`. Those two numbers apply only to mode `koja`.

Session summary, pushed when status becomes `completed` or `abandoned`:

```js
{
  id: "expr-1732860000000",
  mode: "shadow",          // shadow | cloze | koja
  status: "completed",     // running | completed | abandoned
  started_at: 1732860000000,
  finished_at: 1732860000000,
  seed: 1732860000000,
  cursor: 10,
  items: [{
    expr_id: "EXP-P5-01",
    example_index: 0,
    transcript: "",
    result: "fail",        // null while open, then "pass" | "fail"
    reason: "empty"        // null | "empty" | "miss" | "short"
  }]
}
```

Cap `sessions` at 20. Dropping a summary drops nothing else. No IndexedDB key.

Helpers: `normalizeExpressions`, `gradeExpressionCard`, `dueExpressions`, `pickDrill`. `resetState` already removes the JSON key, which clears the box with the rest of the backup.

## 4. Screens

Routes, checked before `:id`:

| Hash | Screen | `data-screen` |
| --- | --- | --- |
| `#/expr` | List | `expr-list` |
| `#/expr/review` | Review box | `expr-review` |
| `#/expr/drill` | Setup, then the session | `expr-drill` |
| `#/expr/result` | Last drill result | `expr-result` |
| `#/expr/:id` | Detail | `expr-detail` |

`matchRoute` keeps ignoring the query, as it does today. The drill and the list read the query from the raw hash. Unknown id: `없는 표현입니다.` and a link to `#/expr`. Nav gains `표현` after `파트 선택`. The existing nav wraps, so a sixth link wraps on a phone. Current state covers every `expr-*` screen. Footer `lab/` link and the build line stay. User-visible strings stay Korean.

The frame stays the page's `max-width: 1080px`. New rules go at the end of `css/style.css` under a comment `expressions`, using the existing custom properties (`--bg`, `--ink`, `--card`, `--accent`, `--ok-bg`, `--miss-bg`, `--ja`). The `720px` breakpoint is the mobile layout. Drill controls are at least 44px tall. The drill bar adds `padding-bottom: env(safe-area-inset-bottom)`.

### List (`#/expr`)

Desktop: a filter row, then a count line `98개 중 12개`, then one column of rows. Each row is a link to `#/expr/:id`. Line one is the pattern (`lang="ja"`, `font-family: var(--ja)`). Line two is the Korean gloss. Line three is chips for part, function, and level. A card with `last === "fail"` adds a chip `다시`. No eight-column table.

Filters are AND. Default is everything.

- Part: the nine chips above. They wrap on desktop.
- Function: a `<select>`, default `전체`.
- Level: `전체`, `중급`, `상급`.
- `틀린 것만`: checkbox, query `wrong=1`.

The query is `part`, `fn`, `level`, `wrong`. Empty or `all` means no filter. The list's primary button is `섀도잉 시작` and goes to `#/expr/drill` with the same query and `mode=shadow`. Two secondary buttons, `빈칸` and `한→일`, set `mode=cloze` or `mode=koja`. The button is disabled when the filter matches nothing, and the empty line is `조건에 맞는 표현이 없습니다.`

Mobile, `max-width: 720px`: the part chips are one horizontally scrolling row (`flex-wrap: nowrap`, `overflow-x: auto`). The function `<select>` is full width under them. Level chips and the checkbox wrap. The Japanese line uses the existing `.ja` size (`1.22rem`). A row's tap height is at least 44px. The document itself does not scroll sideways. The chip row is the thing that scrolls.

States: loading (the same quiet wait the question bank uses), load error `표현 목록을 읽지 못했습니다.`, empty filter, and the populated list.

### Detail (`#/expr/:id`)

Order, one column on both widths:

1. Back link `목록` to `#/expr`.
2. Pattern, large, `lang="ja"`. When `profile.furigana_enabled` is true, the reading sits on the next line. Slots are not split into ruby. When furigana is off, the reading line is absent.
3. Korean gloss, level, part, function.
4. Two examples. Each is Japanese, a `듣기` button, then Korean. The button calls `speakJapanese(example.ja, profile.tts_rate)`. The pattern itself is not a separate TTS target when it contains `〜`, because the slot is not a sentence. Both examples are speakable.
5. `관련 문항`. One link per id in `questions`, to `#/q/:id`, label `Q6-01` plus the question title once the bank is loaded. `none` renders `연결된 문항이 없습니다.`
6. `이 표현 연습`. Goes to `#/expr/drill?focus=EXP-P5-01&mode=koja`. The session is that expression first, then other expressions with the same `function`, shuffled, capped at 10. It does not repeat the same id.

TTS failure on a button: `일본어 음성을 재생하지 못했습니다.` The text stays. Mobile stacks the `듣기` button under the Japanese sentence, full width, 44px. Desktop keeps it on the same row.

A `fluency_penalty` entry shows one line: `본시험 답에서는 한 번이면 충분합니다. 유창성 점수는 두 번째부터 깎습니다.` `EXP-P0-02` (`えーと`) and `EXP-P0-03` (`あのう`) are the two. `そうですね` is not in `FILLER_PATTERN` in `js/speech.js`, so `EXP-P0-01` does not show the line. Hedges (`EXP-P0-04` through `EXP-P0-08`) do not show it either.

### Drill (`#/expr/drill`)

Setup first, `data-phase="setup"`. It shows the mode (three radios: `섀도잉`, `빈칸 말하기`, `한국어를 보고 말하기`), the item count, and the clocks from the next section. Mode `koja` also shows the two steppers for prep and answer, bound to `expressions.settings`. The other two modes print their fixed clocks and do not offer steppers.

Mic row, not a gate. Call `queryMicPermission`. `denied` shows `micDeniedHelp()` plus `마이크 없이 키보드로 할 수 있습니다.` `granted` shows `마이크 사용 가능`. Missing `SpeechRecognition` shows `이 브라우저는 일본어 음성 인식을 제공하지 않습니다. 키보드로 입력하면 같은 기준으로 채점합니다.` The start button stays enabled in every case. `profile.text_input_mode` forces the textarea for the whole session. Do not call `prepareModel`.

Start builds the 10-item queue (or fewer) with `pickDrill` and writes `expressions.session` with `status: "running"` and `cursor: 0` before the first listen or prep. A refresh resumes at `cursor`. The open item is graded from the transcript already stored, which is updated on each final recognition result. If that transcript passes, the resume keeps the pass. If it is empty or a miss, resume grades it fail and moves on. The setup screen, when a session is `running`, offers `이어하기` and `그만두기`. `그만두기` sets `abandoned` and opens the result.

One item, no button that holds the clock except `건너뛰기` and, while paused, `계속`:

1. `listen` — shadow only.
2. `prep` — cloze and koja.
3. `answer` — the clock in the next section. Live transcript is read-only.
4. `feedback` — 1 second. `통과`, or `들리지 않았습니다` / `표현이 받아쓰기에 없습니다` / `문장이 짧습니다`. The pattern is shown here even if the mode had hidden it.
5. Next item, or the result when `cursor` passes the end.

`건너뛰기` grades the open item now: `empty` when the transcript is empty, otherwise the same pass/fail rules.

`document.hidden` pauses. Store `remaining_ms`, set `data-phase="paused"`, and leave the mic down (`stop` the capture). Coming back does not resume by itself. `계속` starts the phase again with the remaining time and the transcript kept. A drill is practice, so a locked phone does not burn the queue. This is a different rule from a mock exam.

The clock is injected, the same shape practice tests use:

```js
{
  now: () => performance.now(),
  schedule: (fn) => setTimeout(() => fn(performance.now()), 100),
  cancel: (id) => clearTimeout(id),
}
```

Capture uses `startCapture` as it stands, including the Android restart inside that function. The drill discards the blob and does not call `saveRecording`. A fatal recognition error (`network`, `not-allowed`, `audio-capture`, `language-not-supported`) switches that item to the textarea, keeps the remaining time, and shows `음성 인식에 연결하지 못했습니다. 키보드로 입력해 주세요.`

Text entry: a textarea, `lang="ja"`, and `확인`. `확인` ends the answer early and grades what was typed. The timer still hits zero if they do not confirm.

Mobile: one column. The prompt is the top block. A sticky bottom bar holds the seconds in large type and `건너뛰기`. The bar is 44px plus the safe-area inset. No control exists only on hover.

Desktop is the same stack inside the frame. The bottom bar does not need to be sticky when the prompt already fits, but the same bar markup is fine.

### Result (`#/expr/result`)

`data-screen="expr-result"`. Reads the latest summary. Missing: `끝난 드릴이 없습니다.` and a link to `#/expr`.

- Line `7/10 통과`. The denominator is the number of items in that session, which is 10 unless the pool was shorter.
- One line under it: `표현 드릴은 시험 점수가 아닙니다.`
- Ten rows (or fewer). Each row: pattern, `통과` or `실패`, the reason when it failed, the transcript, a link to the detail.
- `틀린 것만 다시` starts a new session whose queue is the failed ids, in that order, same mode. No fill-up. Three failures make a 3-item session. The button is hidden when nothing failed.
- `목록으로` returns to `#/expr`.

No score out of 100, no `gradeAnswer`, no model name, no `이 답 AI 다듬기`.

### Review box (`#/expr/review`)

`data-screen="expr-review"`. Five rows:

| Row | Copy |
| --- | --- |
| 1 | `1상자 · 지금` plus the count |
| 2 | `2상자 · 1일 뒤` |
| 3 | `3상자 · 3일 뒤` |
| 4 | `4상자 · 7일 뒤` |
| 5 | `5상자 · 21일 뒤` |

Under the rows, the due list: pattern, Korean gloss, box number. Button `오늘 복습`. It starts `#/expr/drill?mode=koja&due=1`, lowest box first, cap 10. Cards left over stay due. Empty due list: `오늘 복습할 표현이 없습니다.` and the button is disabled. The same stack is the mobile layout. Counts of unseen due cards (no stored card yet) sit in box 1.

## 5. Drill modes

`pickDrill(expressions, cards, { now, seed, limit, mode, filter, focusId, dueOnly })` is pure. `seed` is the session id, `mulberry32` as the mock-exam plan describes it, only if that helper already exists. If it does not, copy the ten-line generator into `js/expressions-drill.js`. Do not import the exam module. The drill must build before or without the exam.

Queue:

1. `focus` set: that expression first, then the same `function` inside the filter, shuffled, cap 10. Due order is not used.
2. `dueOnly`: due cards in the filter, lowest box first. Inside one box, older `due_at` first, and ties shuffle with the seed. Cap 10.
3. Otherwise: due cards in the filter, in that same box order, then unseen and not-due cards shuffled. Cap 10. A short filter runs short. The setup line is `8문항 (조건에 맞는 표현이 8개)` when the pool has 8.

`example_index` is `0` on even positions and `1` on odd positions. Mode `koja` still stores the index, and the feedback screen can show that example, but the prompt does not.

Length is the number of Unicode code points in `compact`.

### Shadow — `shadow`

Listen, then speak. The example sentence stays on screen, because a TTS failure must still leave a sentence to say. `listen` calls `speakJapanese(example.ja, rate)`. The phase ends when the utterance ends, or at 15 seconds, whichever is first. TTS rejection shows `일본어 음성을 재생하지 못했습니다. 문장은 화면에 있습니다.` and a `다시 듣기` button, and also a `말하기` button that enters `answer`. No prep clock.

`answer` is 8 seconds.

Pass when the matcher hits and `compact` length is at least `ceil(0.5 * compact length of the example)`. Fail reasons, in order: empty transcript, matcher miss (`miss`), matcher hit but too short (`short`).

### Cloze — `cloze`

The example is on screen with the first occurrence of its blank replaced by `＿＿＿`. The Korean sentence is under it. Prep 5 seconds. Answer 12 seconds. The frame stays up through both.

Pass when the matcher hits and length is at least `ceil(0.6 * compact length of the example)`. The same reason order. A long sentence that never hits the matcher is `miss`, not `short`. Saying only the blanked word fails the length floor when the example is longer than that word. That is the rule that makes cloze a full sentence.

The blank is one substring, not a regex slice. Greedy patterns such as `いつも…ています` hide `いつも` (the entry `blank`) and leave the rest visible. The matcher still requires the whole pattern, so reading the visible `ています` without `いつも` fails.

### Korean to Japanese — `koja`

Prompt is the Korean gloss and the function chip. The Japanese pattern and the examples stay hidden until `feedback`. Prep 5 seconds. Answer 8 seconds. Those two numbers are the defaults and the ones the steppers change.

Pass when the matcher hits. No length floor. The pattern alone passes. A sentence that contains the pattern passes. Empty fails. A miss fails. `short` is not used in this mode.

### What the tolerance is

Kana and kanji: a kanji transcript hits the text or pattern needle. A hiragana or katakana transcript hits the folded needle and, when `reading_match` is true, the reading. `そうですねー` folds to `そうですね`. `すいません` folds to `すみません`. `ざいたくにさんせいだとおもいます` hits `EXP-P5-01` through the reading `とおもいます`.

Conjugation: the forms listed on the matcher, or `conjugate: true` for `EXP-P7-09`. A polite request is not a conjugation of a plain request. `てください` fails `EXP-P3-09`. A plain apology is not a conjugation of the humble one. `申し訳ない` fails `EXP-P3-07`.

The session is 10 items unless the pool or the retry queue is shorter. Cards update per item, as in the store section.

## 6. Integration

`expressionLinks(question, grade, expressions)` returns `{ practice: Expression[], related: Expression[] }`. Cap each array at 4. Do not key off `question.part`. The remap owns part numbers. This function reads labels.

`practice` (the `이 표현 연습` buttons), in this order:

1. An expression whose `triggers` hit a string in `grade.elements.missed`. A trigger hits when the label equals it, or the label contains it and the trigger is at least 2 characters. `이유` hits `이유 1`. `결론` hits `결론`.
2. Then, for `function` of `role-request`, `complaint`, `inquiry`, `refusal`, or `honorific` only: a missed keyword `source` that contains the entry `blank`, and the blank is at least 4 characters.

Today's grader already emits `주장`, `이유 1`, `이유 2`, and `결론` on bank part 6, which is official part 5 after the remap if the labels stay. It already emits connector labels from `connectors.steps[].options[0].ja` on bank part 5, which is official part 7. Request-form labels `부탁`, `요청`, `의뢰`, `依頼` are not emitted today. The buttons appear when the remap adds those labels, and the keyword-blank path covers a missed `いただけますでしょうか` group without a grader edit. This feature does not add element labels and does not edit `js/grader.js`.

`related` is every expression whose `questions` contains `question.id`, skipping ids already in `practice`.

### Result screen

On `#/result`, under the element card:

- When `practice` is non-empty, a heading `이 표현 연습` and one button per item. The label is the Korean gloss. The href is `#/expr/drill?focus=EXP-P5-13&mode=koja`.
- When `related` is non-empty, a heading `이 문항의 표현` and links to `#/expr/:id`.

Both blocks are absent when their arrays are empty. The score line is unchanged.

### Question screen, after an answer

`#/q/:id` renders `관련 표현` only when `history` has a row with that `question_id`. The block is the `related` list, links to detail, not a drill. Before the first attempt the block is absent, so the prompt does not show the frames. An empty `related` list stays absent. The missed-element buttons stay on `#/result`, where the grade is.

### Exam report

Export `expressionLinks` from `js/expressions-link.js`. When `js/views/exam.js` exists, the report calls it once per item and renders the same two blocks. When that file does not exist, do not create it. The expression work does not depend on the mock exam landing first.

## 7. Attribution and AI

The patterns are ordinary Japanese for this test. The example sentences are written for this app. They are not YBM items, and the validator keeps them from being copies of the bank. No phrase list is quoted from a textbook.

Drills do not call a model. A generated third example is a moving target: the matcher would be grading a sentence the rules did not store, or the screen would show a sentence the rules do not check. Qwen3.5-2B is also about a 1GB download, and this section has to work on a phone. The two stored sentences are the examples.

If a later change adds a generator anyway, the control shows the loaded id, `Qwen3.5-2B-q4f16_1-MLC` or `Qwen3.5-2B-q4f32_1-MLC`, and the weights license `Apache-2.0` ([Qwen/Qwen3.5-2B LICENSE](https://huggingface.co/Qwen/Qwen3.5-2B/blob/main/LICENSE)). The button does not run during a timed item. That change is not part of the PRs below.

## 8. Implementation split

Two PRs, after the seven-part remap has merged. Each is based on the previous. Neither edits `docs/SEVEN_PART_PLAN.md`, `content/source/question-bank.md`, `data/questions.json`, `js/content.js`, `js/grader.js`, `js/grader-match.js`, or `lab/**`.

Shared files, touched only where this section names the edit: `js/store.js` (the `expressions` field inside `normalizeState`, preserving any field a parallel PR added), `js/route.js` (the five routes, existing arms left in place), `js/ui.js` (the nav item, the result block, the question-screen block), `css/style.css` (appended section), `.github/workflows/ci.yml` (two steps).

### PR 1 — list, matcher, box, drill reducer

Files: `content/source/expressions.md`, `data/expressions.json`, `tools/build-expressions.mjs`, `tools/validate-expressions.mjs`, `js/expressions.js`, `js/expressions-match.js`, `js/expressions-review.js`, `js/expressions-drill.js`, `js/expressions-link.js`, their tests, `js/store.js`, `js/store.test.js`, and the two CI steps.

No routes and no CSS. `pickDrill` and the pass reducer take the transcript as a string. They do not open a microphone.

Acceptance, all under `node --test` plus the two new CI commands:

- The source parses to 98 expressions. `--check` passes. The validator passes.
- The floor table in section 3 passes, including `conjugate("慌てる")` and the `左折` / `と言いますが` / `元気よく` / `がある日` / `解約すると` rejects.
- Both examples of every expression match, and every listed question id matches, and no other id matches.
- A pass moves box 1 to box 2 with `due_at` one day out. A pass on box 5 stays on box 5 and schedules 21 days. A fail returns to box 1 and `last: "fail"`.
- `pickDrill` with a filter of 8 returns 8. With a full pool, due cards come first and the length is 10. `focus` puts that id first and fills with the same function.
- Shadow: matcher hit at 50% length passes, matcher hit below that is `short`, wrong text is `miss`, empty is `empty`. Cloze uses 60% and a 12 second answer in the phase table the reducer exposes. Koja passes on the matcher alone, with prep 5 and answer 8 unless settings say otherwise.
- `expressionLinks` on a grade whose `elements.missed` is `["주장", "결론"]` returns the claim and conclusion ids in `practice`, and does not look at `question.part`.
- `normalizeState` keeps `expressions` and still defaults a missing field to the empty object. It still keeps `history`. A backup round-trips a card and contains no blob.
- No test imports `js/ai.js`.

### PR 2 — screens and Chrome

Files: `js/views/expressions.js`, `js/route.js`, `js/route.test.js`, `js/ui.js`, `js/ui.test.js`, `css/style.css`, `tools/e2e-expressions.mjs`, and the CI step that runs it. Add the CONTRACTS paragraph from the next section.

Acceptance:

- `matchRoute` names `#/expr`, `#/expr/review`, `#/expr/drill`, `#/expr/result`, and `#/expr/EXP-P5-01`. `#/expr/drill` is not parsed as an id.
- The list view renders `data-screen="expr-list"`. A part filter leaves only that part. `wrong=1` leaves cards with `last: "fail"`.
- The detail view speaks nothing by itself. It renders both examples, the reading when furigana is on, and the question links.
- A shadow run in the node harness, with a stubbed `speakJapanese` and a transcript equal to example 0, ends `completed` with that item `pass`. A koja run whose transcript is `と思います` passes `EXP-P5-01`. A transcript `てください` fails `EXP-P3-09`.
- `#/result` with a missed `결론` renders `이 표현 연습` and an href containing `focus=EXP-P5-13`. The grade total in the fixture is unchanged. `#/q/:id` with an empty history does not render `관련 표현`. After one history row, it renders the linked expressions.
- `tools/e2e-expressions.mjs` follows `tools/e2e-result.mjs`: `python3 -m http.server`, `puppeteer-core` via `npm install --no-save puppeteer-core@23`, `CHROME_PATH` or `/usr/bin/google-chrome`, `--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`. `evaluateOnNewDocument` installs a `SpeechRecognition` that emits one final result equal to the first example of the opened expression. The script opens `#/expr`, filters part 5, opens a detail, starts shadow, and waits for `data-screen="expr-result"`. It asserts `통과`, the line `표현 드릴은 시험 점수가 아닙니다.`, and zero requests whose URL contains `webllm` or `huggingface`. Console errors fail the script.
- The same script then sets the viewport to 390×844, reloads `#/expr`, and asserts `document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1`. The part-chip scroller may scroll inside itself. It also runs one koja item with the fake recognizer emitting `と思います` and asserts a pass.
- A second path in that script deletes `SpeechRecognition`, opens the drill, types the example into the textarea, confirms, and reaches a pass. CI runs `node tools/e2e-expressions.mjs` after `node --test`. Chrome install matches the step the mock-exam plan names (`browser-actions/setup-chrome`), added here only if CI does not already install Chrome.

Manual check, not a CI gate: one shadow item and one koja item on a phone-sized Chrome window, then hide the tab during an answer and confirm the clock stays paused until `계속`. The node and Chrome tests do not cover a real recognizer.

## 9. CONTRACTS edits

Add a short subsection. State:

- `#/expr`, `#/expr/:id`, `#/expr/drill`, `#/expr/result`, `#/expr/review`.
- `matchExpression` is the drill score. `gradeAnswer` is unchanged and is not called by the drill.
- The drill does not call `commentOnAnswer` or load the model.
- `expressions` sits beside `history` on `sjpt_user_data_v1`. Audio is not stored for a drill.
- `#/q/:id` shows linked expressions only after that id is in `history`. `#/result` shows `이 표현 연습` from missed elements.

The implementer may edit `docs/CONTRACTS.md` only to match that subsection.

## 10. Open questions

Each default is already the spec above. Implement the default. Change the plan in the same PR as the code if a default is rejected.

1. **Does `てください` pass `〜ていただけませんか`?** Default: no. The humble request is its own matcher. Plain `ください` is a different expression and is not in this list.
2. **Where does the box live?** Default: `expressions` on `sjpt_user_data_v1`, included in the JSON backup. `normalizeState` must copy it and must keep any other field already being copied.
3. **Related expressions on the question screen before the first answer?** Default: hidden until `history` contains that question id. The result screen shows them as soon as the attempt exists.
4. **Cloze answer window.** Default: 12 seconds, with 5 seconds of prep. Shadow and Korean-to-Japanese answers stay at 8 seconds. Korean-to-Japanese prep stays at 5, and the steppers can change only that mode.
5. **An optional model that writes a third example?** Default: do not build it. The two stored sentences and the matchers are the feature. Section 7 is the rule if that default is rejected.
