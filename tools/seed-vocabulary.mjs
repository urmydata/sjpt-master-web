/**
 * One-shot writer for content/source/vocabulary.md.
 * The markdown file is the committed source of truth.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot } from "./build-vocabulary.mjs";

/** @typedef {{ deck: string, topic: string, parts: number[], level?: string, ja: string, reading: string, ko: string, pos: string, register?: string|null, pair_id?: string|null, accept?: string[], example_ja: string, example_ko: string, questions?: string[], related_expressions?: string[], note?: string|null }} Word */

/** @type {Word[]} */
const words = [];

function add(word) {
  words.push({
    level: "초급",
    register: null,
    pair_id: null,
    related_expressions: [],
    note: null,
    questions: [],
    accept: [],
    ...word,
  });
}

function addMany(deck, topic, parts, pos, rows) {
  for (const row of rows) {
    const [ja, reading, ko, extra = {}] = row;
    add({
      deck,
      topic,
      parts,
      pos,
      ja,
      reading,
      ko,
      example_ja: extra.example_ja || `${ja}です。`,
      example_ko: extra.example_ko || `${ko}입니다.`,
      ...extra,
    });
  }
}

// --- Deck A: numbers, counters, prices ---
const ones = [
  ["一", "いち", "일", ["1"]],
  ["二", "に", "이", ["2"]],
  ["三", "さん", "삼", ["3"]],
  ["四", "よん", "사", ["4", "し"]],
  ["五", "ご", "오", ["5"]],
  ["六", "ろく", "육", ["6"]],
  ["七", "なな", "칠", ["7", "しち"]],
  ["八", "はち", "팔", ["8"]],
  ["九", "きゅう", "구", ["9", "く"]],
  ["十", "じゅう", "십", ["10"]],
];
for (const [ja, reading, ko, extra] of ones) {
  add({
    deck: "A", topic: "숫자", parts: [1, 2], pos: "숫자", ja, reading, ko,
    accept: [ja, reading, ...extra],
    example_ja: `${ja}があります。`, example_ko: `${ko}이 있습니다.`,
    questions: ["Q2-02"],
  });
}

addMany("A", "큰 수", [2], "숫자", [
  ["百", "ひゃく", "백", { accept: ["百", "ひゃく", "100"] }],
  ["千", "せん", "천", { accept: ["千", "せん", "1000"] }],
  ["万", "まん", "만", { accept: ["万", "まん", "10000"] }],
]);

const hundreds = [
  ["百円", "ひゃくえん", "100엔", "100円"],
  ["二百円", "にひゃくえん", "200엔", "200円"],
  ["三百円", "さんびゃくえん", "300엔", "300円"],
  ["四百円", "よんひゃくえん", "400엔", "400円"],
  ["五百円", "ごひゃくえん", "500엔", "500円"],
  ["六百円", "ろっぴゃくえん", "600엔", "600円"],
  ["七百円", "ななひゃくえん", "700엔", "700円"],
  ["八百円", "はっぴゃくえん", "800엔", "800円"],
  ["九百円", "きゅうひゃくえん", "900엔", "900円"],
];
for (const [ja, reading, ko, arabic] of hundreds) {
  add({
    deck: "A", topic: "가격", parts: [2], pos: "숫자", ja, reading, ko,
    accept: [ja, reading, arabic, arabic.replace("円", "")],
    example_ja: `この かさは ${ja}です。`, example_ko: `이 우산은 ${ko}입니다.`,
    questions: ["Q2-17", "Q2-18"],
    note: ja.includes("三百") || ja.includes("六百") || ja.includes("八百") ? "백 단위 음편" : null,
  });
}

const thousands = [
  ["千円", "せんえん", "1,000엔", "1000円"],
  ["三千円", "さんぜんえん", "3,000엔", "3000円"],
  ["三千八百円", "さんぜんはっぴゃくえん", "3,800엔", "3800円"],
  ["八千円", "はっせんえん", "8,000엔", "8000円"],
];
for (const [ja, reading, ko, arabic] of thousands) {
  add({
    deck: "A", topic: "가격", parts: [2], pos: "숫자", ja, reading, ko,
    accept: [ja, reading, arabic, arabic.replace("円", ""), arabic.replace("円", "엔")],
    example_ja: `この かばんは ${ja}です。`, example_ko: `이 가방은 ${ko}입니다.`,
    questions: ["Q2-17"],
  });
}

add({
  deck: "A", topic: "가격", parts: [2], pos: "숫자",
  ja: "千五百円", reading: "せんごひゃくえん", ko: "1,500엔",
  accept: ["千五百円", "せんごひゃくえん", "1500円", "1,500円"],
  example_ja: "この かさは 千五百円です。", example_ko: "이 우산은 1,500엔입니다.",
  questions: ["Q2-17"],
});

const people = [
  ["一人", "ひとり", "한 명", ["1人"]],
  ["二人", "ふたり", "두 명", ["2人"]],
  ["三人", "さんにん", "세 명", ["3人"]],
  ["四人", "よにん", "네 명", ["4人"]],
  ["五人", "ごにん", "다섯 명", ["5人"]],
  ["六人", "ろくにん", "여섯 명", ["6人"]],
  ["七人", "ななにん", "일곱 명", ["7人", "しちにん", "ななにん"]],
  ["八人", "はちにん", "여덟 명", ["8人"]],
  ["九人", "きゅうにん", "아홉 명", ["9人"]],
  ["十人", "じゅうにん", "열 명", ["10人"]],
];
for (const [ja, reading, ko, extra] of people) {
  add({
    deck: "A", topic: "인원", parts: [2], pos: "숫자", ja, reading, ko,
    accept: [ja, reading, ...extra],
    example_ja: `${ja}います。`, example_ko: `${ko}이 있습니다.`,
    questions: ["Q2-02", "Q2-14"],
    note: ja === "七人" ? "しちにん과 ななにん 모두 씀" : ja === "四人" ? "よにん" : null,
  });
}

const counters = [
  ["一つ", "ひとつ", "한 개"],
  ["二つ", "ふたつ", "두 개"],
  ["三つ", "みっつ", "세 개"],
  ["四つ", "よっつ", "네 개"],
  ["五つ", "いつつ", "다섯 개"],
  ["一枚", "いちまい", "한 장"],
  ["二枚", "にまい", "두 장"],
  ["三枚", "さんまい", "세 장"],
  ["一本", "いっぽん", "한 자루"],
  ["二本", "にほん", "두 자루"],
  ["三本", "さんぼん", "세 자루"],
  ["一台", "いちだい", "한 대"],
  ["二台", "にだい", "두 대"],
];
for (const [ja, reading, ko] of counters) {
  add({
    deck: "A", topic: "조수사", parts: [2], pos: "숫자", ja, reading, ko,
    accept: [ja, reading],
    example_ja: `${ja}あります。`, example_ko: `${ko}가 있습니다.`,
    questions: ["Q2-09"],
  });
}

const floors = [
  ["一階", "いっかい", "1층", "1階"],
  ["二階", "にかい", "2층", "2階"],
  ["三階", "さんがい", "3층", "3階"],
  ["四階", "よんかい", "4층", "4階"],
  ["五階", "ごかい", "5층", "5階"],
  ["六階", "ろっかい", "6층", "6階"],
];
for (const [ja, reading, ko, arabic] of floors) {
  add({
    deck: "A", topic: "층", parts: [2, 6], pos: "숫자", ja, reading, ko,
    accept: [ja, reading, arabic],
    example_ja: `受付は ${ja}です。`, example_ko: `접수는 ${ko}입니다.`,
    questions: ["Q3-03"],
  });
}

const hours = [
  ["一時", "いちじ", "1시", "1時"],
  ["二時", "にじ", "2시", "2時"],
  ["三時", "さんじ", "3시", "3時"],
  ["四時", "よじ", "4시", "4時"],
  ["五時", "ごじ", "5시", "5時"],
  ["六時", "ろくじ", "6시", "6時"],
  ["七時", "しちじ", "7시", "7時"],
  ["八時", "はちじ", "8시", "8時"],
  ["九時", "くじ", "9시", "9時"],
  ["十時", "じゅうじ", "10시", "10時"],
];
for (const [ja, reading, ko, arabic] of hours) {
  add({
    deck: "A", topic: "시각", parts: [1, 6], pos: "숫자", ja, reading, ko,
    accept: [ja, reading, arabic],
    example_ja: `今 ${ja}です。`, example_ko: `지금 ${ko}입니다.`,
    questions: ["Q3-07", "Q3-30"],
    note: ["四時", "七時", "九時"].includes(ja) ? "시각 특수 읽기" : null,
  });
}

const dates = [
  ["一日", "ついたち", "1일", "1日"],
  ["二日", "ふつか", "2일", "2日"],
  ["三日", "みっか", "3일", "3日"],
  ["四日", "よっか", "4일", "4日"],
  ["五日", "いつか", "5일", "5日"],
  ["六日", "むいか", "6일", "6日"],
  ["七日", "なのか", "7일", "7日"],
  ["八日", "ようか", "8일", "8日"],
  ["九日", "ここのか", "9일", "9日"],
  ["十日", "とおか", "10일", "10日"],
  ["十四日", "じゅうよっか", "14일", "14日"],
  ["二十日", "はつか", "20일", "20日"],
  ["二十四日", "にじゅうよっか", "24일", "24日"],
];
for (const [ja, reading, ko, arabic] of dates) {
  add({
    deck: "A", topic: "날짜", parts: [1], pos: "숫자", ja, reading, ko,
    accept: [ja, reading, arabic],
    example_ja: `誕生日は ${ja}です。`, example_ko: `생일은 ${ko}입니다.`,
    questions: ["Q1-21"],
  });
}

add({
  deck: "A", topic: "무게", parts: [2], pos: "숫자",
  ja: "三十五キロ", reading: "さんじゅうごキロ".replace("キ", "き").replace("ロ", "ろ"),
  ko: "35킬로그램",
  accept: ["三十五キロ", "さんじゅうごキロ", "35kg", "35キロ", "35キログラム"],
  example_ja: "この にもつは 三十五キロです。", example_ko: "이 짐은 35킬로그램입니다.",
  questions: ["Q2-09"],
  note: "キロ는 외래어",
});
// Fix reading to hiragana + prolonged mark
words[words.length - 1].reading = "さんじゅうごキロ";
words[words.length - 1].reading = "さんじゅうご" + "きろ";
words[words.length - 1].accept = ["三十五キロ", "さんじゅうごきろ", "35kg", "35キロ", "35きろ"];

addMany("A", "비교", [2], "표현", [
  ["高い", "たかい", "비싸다", { questions: ["Q2-17"], example_ja: "かばんのほうが高いです。", example_ko: "가방 쪽이 더 비쌉니다." }],
  ["安い", "やすい", "싸다", { questions: ["Q2-18"], example_ja: "赤いほうが安いです。", example_ko: "빨간 쪽이 더 쌉니다." }],
  ["大きい", "おおきい", "크다", { questions: ["Q2-19"], example_ja: "魚のほうが大きいです。", example_ko: "물고기 쪽이 더 큽니다." }],
  ["遠い", "とおい", "멀다", { questions: ["Q2-20"], example_ja: "本屋のほうが遠いです。", example_ko: "서점 쪽이 더 멉니다." }],
  ["近い", "ちかい", "가깝다", { questions: ["Q2-20"], example_ja: "パン屋のほうが近いです。", example_ko: "빵집 쪽이 더 가깝습니다." }],
]);

// --- Deck B ---
addMany("B", "위치", [2, 6], "명사", [
  ["前", "まえ", "앞", { questions: ["Q2-06"], example_ja: "改札の前にいます。", example_ko: "개찰구 앞에 있습니다." }],
  ["後ろ", "うしろ", "뒤", { questions: ["Q2-08"] }],
  ["隣", "となり", "옆", { questions: ["Q2-03"], related_expressions: ["EXP-P2-02"] }],
  ["横", "よこ", "옆쪽", { questions: ["Q2-03"] }],
  ["間", "あいだ", "사이", { questions: ["Q2-03"] }],
  ["上", "うえ", "위", { questions: ["Q2-04"] }],
  ["下", "した", "아래", { questions: ["Q2-04"] }],
  ["中", "なか", "안", { questions: ["Q2-01"] }],
  ["近く", "ちかく", "근처", { questions: ["Q2-06"] }],
  ["向かい", "むかい", "맞은편", { questions: ["Q2-03"] }],
  ["右", "みぎ", "오른쪽", { questions: ["Q3-03"] }],
  ["左", "ひだり", "왼쪽", { questions: ["Q3-03"] }],
  ["外", "そと", "밖", { questions: ["Q2-15"] }],
  ["奥", "おく", "안쪽", { questions: ["Q2-16"] }],
  ["入り口", "いりぐち", "입구", { questions: ["Q2-15"] }],
  ["出口", "でぐち", "출구", { questions: ["Q2-15"] }],
  ["角", "かど", "모퉁이", { questions: ["Q3-03"] }],
  ["交差点", "こうさてん", "교차로", { questions: ["Q3-03"] }],
  ["信号", "しんごう", "신호등", { questions: ["Q2-10"] }],
  ["道", "みち", "길", { questions: ["Q3-03"] }],
  ["橋", "はし", "다리", { questions: ["Q3-03"] }],
  ["駅", "えき", "역", { questions: ["Q2-06"] }],
  ["店", "みせ", "가게", { questions: ["Q2-13"] }],
  ["銀行", "ぎんこう", "은행", { questions: ["Q2-03"] }],
  ["郵便局", "ゆうびんきょく", "우체국", { questions: ["Q2-03"] }],
  ["病院", "びょういん", "병원", { questions: ["Q2-12"] }],
  ["図書館", "としょかん", "도서관", { questions: ["Q2-01"] }],
  ["公園", "こうえん", "공원", { questions: ["Q2-05"] }],
  ["まっすぐ", "まっすぐ", "곧장", { pos: "부사", questions: ["Q3-03"] }],
  ["向こう", "むこう", "저편", { questions: ["Q2-03"] }],
]);

// --- Deck C ---
addMany("C", "그림 동작", [2], "동사", [
  ["並ぶ", "ならぶ", "줄을 서다", { questions: ["Q2-02", "Q2-08"] }],
  ["渡る", "わたる", "건너다", { questions: ["Q2-10"] }],
  ["持つ", "もつ", "들다", { questions: ["Q2-11"] }],
  ["傘をさす", "かさをさす", "우산을 쓰다", { questions: ["Q2-02"] }],
  ["読む", "よむ", "읽다", { questions: ["Q2-01", "Q2-16"] }],
  ["書く", "かく", "쓰다", { questions: ["Q2-01"] }],
  ["食べる", "たべる", "먹다", { questions: ["Q2-05"] }],
  ["飲む", "のむ", "마시다", { questions: ["Q2-04"] }],
  ["買う", "かう", "사다", { questions: ["Q2-13"] }],
  ["売る", "うる", "팔다", { questions: ["Q2-13"] }],
  ["待つ", "まつ", "기다리다", { questions: ["Q2-12"] }],
  ["座る", "すわる", "앉다", { questions: ["Q2-16"] }],
  ["立つ", "たつ", "서다", { questions: ["Q2-08"] }],
  ["歩く", "あるく", "걷다", { questions: ["Q2-05"] }],
  ["走る", "はしる", "달리다", { questions: ["Q2-14"] }],
  ["話す", "はなす", "말하다", { questions: ["Q2-07"] }],
  ["聞く", "きく", "듣다", { questions: ["Q2-07"] }],
  ["見る", "みる", "보다", { questions: ["Q2-16"] }],
  ["撮る", "とる", "찍다", { questions: ["Q2-05"] }],
  ["洗う", "あらう", "씻다", { questions: ["Q2-21"] }],
  ["料理する", "りょうりする", "요리하다", { questions: ["Q2-22"] }],
  ["電話をかける", "でんわをかける", "전화를 걸다", { questions: ["Q2-22"] }],
  ["出かける", "でかける", "외출하다", { questions: ["Q2-22"] }],
  ["着る", "きる", "입다", { questions: ["Q2-15"] }],
  ["脱ぐ", "ぬぐ", "벗다", { questions: ["Q2-15"] }],
  ["開ける", "あける", "열다", { questions: ["Q2-13"] }],
  ["閉める", "しめる", "닫다", { questions: ["Q2-13"] }],
  ["乗る", "のる", "타다", { questions: ["Q2-10"] }],
  ["降りる", "おりる", "내리다", { questions: ["Q2-10"] }],
  ["泳ぐ", "およぐ", "수영하다", { questions: ["Q2-14"] }],
  ["運動する", "うんどうする", "운동하다", { questions: ["Q2-14"] }],
  ["勉強する", "べんきょうする", "공부하다", { questions: ["Q2-01"] }],
  ["働く", "はたらく", "일하다", { questions: ["Q2-07"] }],
  ["寝る", "ねる", "자다", { questions: ["Q3-09"] }],
  ["起きる", "おきる", "일어나다", { questions: ["Q1-08"] }],
  ["笑う", "わらう", "웃다", { questions: ["Q2-05"] }],
  ["泣く", "なく", "울다", { questions: ["Q3-24"] }],
  ["探す", "さがす", "찾다", { questions: ["Q2-16"] }],
  ["選ぶ", "えらぶ", "고르다", { questions: ["Q2-13"] }],
  ["払う", "はらう", "지불하다", { questions: ["Q2-08"] }],
]);

// --- Deck D ---
addMany("D", "일상", [1, 4], "명사", [
  ["趣味", "しゅみ", "취미", { questions: ["Q1-03"] }],
  ["習慣", "しゅうかん", "습관", { questions: ["Q1-08"] }],
  ["経験", "けいけん", "경험", { questions: ["Q1-12"] }],
  ["節約", "せつやく", "절약", { questions: ["Q4N-28"] }],
  ["片付ける", "かたづける", "정리하다", { pos: "동사", questions: ["Q4N-08"] }],
  ["きっかけ", "きっかけ", "계기", { questions: ["Q4N-07"] }],
  ["家族", "かぞく", "가족", { questions: ["Q1-01"] }],
  ["友達", "ともだち", "친구", { questions: ["Q3-01"] }],
  ["仕事", "しごと", "일", { questions: ["Q1-04"] }],
  ["学校", "がっこう", "학교", { questions: ["Q1-04"] }],
  ["会社", "かいしゃ", "회사", { questions: ["Q1-04"] }],
  ["休み", "やすみ", "휴일", { questions: ["Q1-03"] }],
  ["週末", "しゅうまつ", "주말", { questions: ["Q3-01"] }],
  ["朝", "あさ", "아침", { questions: ["Q1-08"] }],
  ["夜", "よる", "밤", { questions: ["Q3-12"] }],
  ["毎日", "まいにち", "매일", { questions: ["Q1-08"] }],
  ["時々", "ときどき", "가끔", { pos: "부사", questions: ["Q1-09"] }],
  ["よく", "よく", "자주", { pos: "부사", questions: ["Q1-09"] }],
  ["好き", "すき", "좋아함", { pos: "형용사", questions: ["Q1-03"] }],
  ["嫌い", "きらい", "싫어함", { pos: "형용사", questions: ["Q1-07"] }],
  ["上手", "じょうず", "잘함", { pos: "형용사", questions: ["Q1-13"] }],
  ["下手", "へた", "못함", { pos: "형용사", questions: ["Q1-13"] }],
  ["忙しい", "いそがしい", "바쁘다", { pos: "형용사", questions: ["Q4N-22"] }],
  ["楽しい", "たのしい", "즐겁다", { pos: "형용사", questions: ["Q1-03"] }],
  ["旅行", "りょこう", "여행", { questions: ["Q1-12"] }],
  ["音楽", "おんがく", "음악", { questions: ["Q4N-08"] }],
  ["映画", "えいが", "영화", { questions: ["Q3-01"] }],
  ["料理", "りょうり", "요리", { questions: ["Q4N-33"] }],
  ["運動", "うんどう", "운동", { questions: ["Q1-16"] }],
  ["散歩", "さんぽ", "산책", { questions: ["Q4N-08"] }],
  ["買い物", "かいもの", "쇼핑", { questions: ["Q4N-03"] }],
  ["掃除", "そうじ", "청소", { questions: ["Q3-31"] }],
  ["洗濯", "せんたく", "빨래", { questions: ["Q4N-08"] }],
  ["健康", "けんこう", "건강", { questions: ["Q1-16"] }],
  ["睡眠", "すいみん", "수면", { questions: ["Q4N-15"] }],
  ["食事", "しょくじ", "식사", { questions: ["Q3-23"] }],
  ["朝ご飯", "あさごはん", "아침밥", { questions: ["Q1-08"] }],
  ["昼ご飯", "ひるごはん", "점심", { questions: ["Q3-22"] }],
  ["晩ご飯", "ばんごはん", "저녁밥", { questions: ["Q3-11"] }],
  ["天気", "てんき", "날씨", { questions: ["Q2-10"] }],
  ["雨", "あめ", "비", { questions: ["Q2-10"] }],
  ["雪", "ゆき", "눈", { questions: ["Q1-07"] }],
  ["暑い", "あつい", "덥다", { pos: "형용사", questions: ["Q4N-09"] }],
  ["寒い", "さむい", "춥다", { pos: "형용사", questions: ["Q4N-05"] }],
  ["電車", "でんしゃ", "전철", { questions: ["Q3-04"] }],
  ["バス", "バス", "버스", { questions: ["Q3-17"], reading: "ばす" }],
  ["自転車", "じてんしゃ", "자전거", { questions: ["Q4-11"] }],
  ["車", "くるま", "자동차", { questions: ["Q2-10"] }],
  ["切符", "きっぷ", "표", { questions: ["Q2-06"] }],
  ["予約", "よやく", "예약", { questions: ["Q3-07"] }],
]);
words.find((w) => w.ja === "バス").reading = "ばす";

// --- Deck E ---
addMany("E", "사회", [5], "명사", [
  ["環境", "かんきょう", "환경", { questions: ["Q6-01"], level: "중급" }],
  ["負担", "ふたん", "부담", { questions: ["Q6-05"], level: "중급" }],
  ["少子化", "しょうしか", "저출산", { questions: ["Q6-03"], level: "중급" }],
  ["便利", "べんり", "편리", { pos: "형용사", questions: ["Q6-02"] }],
  ["不便", "ふべん", "불편", { pos: "형용사", questions: ["Q6-02"] }],
  ["賛成", "さんせい", "찬성", { questions: ["Q6-01"] }],
  ["反対", "はんたい", "반대", { questions: ["Q6-01"] }],
  ["意見", "いけん", "의견", { questions: ["Q6-01"] }],
  ["理由", "りゆう", "이유", { questions: ["Q6-25"] }],
  ["問題", "もんだい", "문제", { questions: ["Q6-01"] }],
  ["解決", "かいけつ", "해결", { questions: ["Q6-01"] }],
  ["社会", "しゃかい", "사회", { questions: ["Q6-03"] }],
  ["経済", "けいざい", "경제", { questions: ["Q6-30"] }],
  ["教育", "きょういく", "교육", { questions: ["Q6-39"] }],
  ["技術", "ぎじゅつ", "기술", { questions: ["Q6-07"] }],
  ["情報", "じょうほう", "정보", { questions: ["Q6-06"] }],
  ["安全", "あんぜん", "안전", { questions: ["Q6-12"] }],
  ["危険", "きけん", "위험", { questions: ["Q6-42"] }],
  ["自由", "じゆう", "자유", { questions: ["Q6-42"] }],
  ["規則", "きそく", "규칙", { questions: ["Q6-41"] }],
  ["費用", "ひよう", "비용", { questions: ["Q6-27"] }],
  ["時間", "じかん", "시간", { questions: ["Q6-01"] }],
  ["効率", "こうりつ", "효율", { questions: ["Q6-01"] }],
  ["生活", "せいかつ", "생활", { questions: ["Q6-23"] }],
  ["文化", "ぶんか", "문화", { questions: ["Q6-36"] }],
  ["伝統", "でんとう", "전통", { questions: ["Q6-36"] }],
  ["国際", "こくさい", "국제", { questions: ["Q6-06"] }],
  ["交流", "こうりゅう", "교류", { questions: ["Q6-33"] }],
  ["将来", "しょうらい", "장래", { questions: ["Q1-14"] }],
  ["目標", "もくひょう", "목표", { questions: ["Q1-14"] }],
  ["努力", "どりょく", "노력", { questions: ["Q6-43"] }],
  ["成功", "せいこう", "성공", { questions: ["Q6-43"] }],
  ["失敗", "しっぱい", "실패", { questions: ["Q6-43"] }],
  ["変化", "へんか", "변화", { questions: ["Q6-07"] }],
  ["影響", "えいきょう", "영향", { questions: ["Q6-04"] }],
  ["増加", "ぞうか", "증가", { questions: ["Q6-03"] }],
  ["減少", "げんしょう", "감소", { questions: ["Q6-03"] }],
  ["必要", "ひつよう", "필요", { pos: "형용사", questions: ["Q6-05"] }],
  ["大切", "たいせつ", "소중함", { pos: "형용사", questions: ["Q6-02"] }],
  ["重要", "じゅうよう", "중요", { pos: "형용사", questions: ["Q6-05"] }],
  ["簡単", "かんたん", "간단", { pos: "형용사", questions: ["Q6-02"] }],
  ["複雑", "ふくざつ", "복잡", { pos: "형용사", questions: ["Q6-07"] }],
  ["可能", "かのう", "가능", { pos: "형용사", questions: ["Q3N-12"] }],
  ["無理", "むり", "무리", { pos: "형용사", questions: ["Q3-24"] }],
  ["十分", "じゅうぶん", "충분", { pos: "형용사", questions: ["Q6-16"] }],
  ["不足", "ふそく", "부족", { questions: ["Q6-16"] }],
  ["人手", "ひとで", "일손", { questions: ["Q6-16"] }],
  ["通勤", "つうきん", "통근", { questions: ["Q6-01"] }],
  ["在宅", "ざいたく", "재택", { questions: ["Q6-01"] }],
  ["高齢者", "こうれいしゃ", "고령자", { questions: ["Q6-07"] }],
]);

// --- Deck F ---
addMany("F", "연결", [5, 7], "접속", [
  ["まず", "まず", "먼저", { questions: ["Q5-01"], related_expressions: ["EXP-P7-01"] }],
  ["次に", "つぎに", "다음에", { questions: ["Q5-01"], related_expressions: ["EXP-P7-02"] }],
  ["それから", "それから", "그리고 나서", { questions: ["Q5-01"] }],
  ["そのあと", "そのあと", "그 뒤에", { questions: ["Q2-21"] }],
  ["一方で", "いっぽうで", "한편으로", { questions: ["Q6-01"], related_expressions: ["EXP-P5-08"] }],
  ["そのため", "そのため", "그 때문에", { questions: ["Q6-01"] }],
  ["だから", "だから", "그래서", { questions: ["Q6-01"] }],
  ["しかし", "しかし", "그러나", { questions: ["Q6-01"] }],
  ["でも", "でも", "하지만", { questions: ["Q3-01"] }],
  ["ところが", "ところが", "그런데", { questions: ["Q5-04"] }],
  ["すると", "すると", "그러자", { questions: ["Q5-01"], related_expressions: ["EXP-P7-04"] }],
  ["そして", "そして", "그리고", { questions: ["Q5-01"] }],
  ["また", "また", "또한", { questions: ["Q6-01"] }],
  ["つまり", "つまり", "즉", { questions: ["Q6-01"] }],
  ["たとえば", "たとえば", "예를 들어", { questions: ["Q6-01"], related_expressions: ["EXP-P5-05"] }],
  ["最後に", "さいごに", "마지막으로", { questions: ["Q5-01"] }],
  ["結局", "けっきょく", "결국", { questions: ["Q5-12"] }],
  ["実は", "じつは", "사실은", { questions: ["Q6-01"] }],
  ["確かに", "たしかに", "확실히", { pos: "부사", questions: ["Q6-01"] }],
  ["もちろん", "もちろん", "물론", { pos: "부사", questions: ["Q6-01"] }],
  ["特に", "とくに", "특히", { pos: "부사", questions: ["Q6-01"] }],
  ["さらに", "さらに", "게다가", { pos: "부사", questions: ["Q6-07"] }],
  ["それで", "それで", "그래서", { questions: ["Q5-08"] }],
  ["それに", "それに", "게다가", { questions: ["Q6-02"] }],
  ["ところで", "ところで", "그런데", { questions: ["Q3N-01"] }],
]);

// --- Deck G ---
addMany("G", "상황", [6], "명사", [
  ["故障", "こしょう", "고장", { questions: ["Q3-10", "Q3-28"] }],
  ["水漏れ", "みずもれ", "누수", { questions: ["Q3-29"] }],
  ["交換", "こうかん", "교환", { questions: ["Q3-10", "Q3-16"] }],
  ["忘れ物", "わすれもの", "두고 온 물건", { questions: ["Q3-20", "Q3-26"] }],
  ["変更", "へんこう", "변경", { questions: ["Q3-07", "Q3-30"] }],
  ["弁償", "べんしょう", "변상", { questions: ["Q3-25"] }],
  ["遅れる", "おくれる", "늦다", { pos: "동사", questions: ["Q3-04"] }],
  ["謝る", "あやまる", "사과하다", { pos: "동사", questions: ["Q3-04"] }],
  ["頼む", "たのむ", "부탁하다", { pos: "동사", questions: ["Q3-02"] }],
  ["断る", "ことわる", "거절하다", { pos: "동사", questions: ["Q3-01"] }],
  ["誘う", "さそう", "권하다", { pos: "동사", questions: ["Q3-01"] }],
  ["相談する", "そうだんする", "상담하다", { pos: "동사", questions: ["Q3-18"] }],
  ["確認する", "かくにんする", "확인하다", { pos: "동사", questions: ["Q3-26"] }],
  ["説明する", "せつめいする", "설명하다", { pos: "동사", questions: ["Q3-20"] }],
  ["案内する", "あんないする", "안내하다", { pos: "동사", questions: ["Q3-03"] }],
  ["紹介する", "しょうかいする", "소개하다", { pos: "동사", questions: ["Q3-05"] }],
  ["注文する", "ちゅうもんする", "주문하다", { pos: "동사", questions: ["Q3-16"] }],
  ["届く", "とどく", "도착하다", { pos: "동사", questions: ["Q3-27"] }],
  ["直す", "なおす", "고치다", { pos: "동사", questions: ["Q3-28"] }],
  ["壊れる", "こわれる", "고장 나다", { pos: "동사", questions: ["Q3-10"] }],
  ["落とす", "おとす", "떨어뜨리다", { pos: "동사", questions: ["Q3-25"] }],
  ["拾う", "ひろう", "줍다", { pos: "동사", questions: ["Q3-20"] }],
  ["返す", "かえす", "돌려주다", { pos: "동사", questions: ["Q3-08"] }],
  ["借りる", "かりる", "빌리다", { pos: "동사", questions: ["Q3-08"] }],
  ["貸す", "かす", "빌려주다", { pos: "동사", questions: ["Q3-08"] }],
  ["領収書", "りょうしゅうしょ", "영수증", { questions: ["Q3-10"] }],
  ["サイズ", "さいず", "사이즈", { questions: ["Q3-16"] }],
  ["鍵", "かぎ", "열쇠", { questions: ["Q3-13"] }],
  ["部屋", "へや", "방", { questions: ["Q3-13"] }],
  ["騒音", "そうおん", "소음", { questions: ["Q3-12"] }],
  ["熱", "ねつ", "열", { questions: ["Q3-19"] }],
  ["薬", "くすり", "약", { questions: ["Q3-19"] }],
  ["風邪", "かぜ", "감기", { questions: ["Q3-09"] }],
  ["痛い", "いたい", "아프다", { pos: "형용사", questions: ["Q3-19"] }],
  ["大丈夫", "だいじょうぶ", "괜찮음", { pos: "형용사", questions: ["Q3-09"] }],
  ["急用", "きゅうよう", "급한 일", { questions: ["Q3-36"] }],
  ["出張", "しゅっちょう", "출장", { questions: ["Q3-14"] }],
  ["会議", "かいぎ", "회의", { questions: ["Q3-14"] }],
  ["資料", "しりょう", "자료", { questions: ["Q3-02"] }],
  ["締め切り", "しめきり", "마감", { questions: ["Q3-02"] }],
  ["推薦状", "すいせんじょう", "추천서", { questions: ["Q3-38"] }],
  ["論文", "ろんぶん", "논문", { questions: ["Q3-32"] }],
  ["引っ越し", "ひっこし", "이사", { questions: ["Q3-18"] }],
  ["贈り物", "おくりもの", "선물", { questions: ["Q3-05"] }],
  ["招待", "しょうたい", "초대", { questions: ["Q3-23"] }],
  ["約束", "やくそく", "약속", { questions: ["Q3-01"] }],
  ["予定", "よてい", "예정", { questions: ["Q3-01"] }],
  ["都合", "つごう", "형편", { questions: ["Q3-22"] }],
  ["理由を言う", "りゆうをいう", "이유를 말하다", { pos: "정형구", questions: ["Q3-01"] }],
  ["別の日", "べつのひ", "다른 날", { questions: ["Q3-01"] }],
]);

// --- Deck H register pairs ---
const pairs = [
  ["PAIR-APOLOGY", "사과", [
    ["ごめん", "ごめん", "미안", "casual", ["ごめん", "ごめんね", "悪い"]],
    ["すみません", "すみません", "죄송합니다", "polite", ["すみません", "すいません"]],
    ["申し訳ございません", "もうしわけございません", "대단히 죄송합니다", "honorific", ["申し訳ございません", "もうしわけございません"]],
  ]],
  ["PAIR-REQUEST", "부탁", [
    ["〜てくれる？", "てくれる", "해 줄래", "casual", ["てくれる", "てくれない"]],
    ["〜てもらえますか", "てもらえますか", "해 주시겠어요", "polite", ["てもらえますか", "ていただけますか"]],
    ["〜ていただけますでしょうか", "ていただけますでしょうか", "해 주시겠습니까", "honorific", ["ていただけますでしょうか"]],
  ]],
  ["PAIR-THANKS", "감사", [
    ["ありがとう", "ありがとう", "고마워", "casual", ["ありがとう", "ありがと"]],
    ["ありがとうございます", "ありがとうございます", "감사합니다", "polite", ["ありがとうございます"]],
    ["ありがとうございます。助かります", "ありがとうございますたすかります", "감사드립니다. 도움이 됩니다", "honorific", ["ありがとうございますたすかります"]],
  ]],
  ["PAIR-REFUSE", "거절", [
    ["ちょっと無理", "ちょっとむり", "좀 어려워", "casual", ["ちょっとむり", "むり"]],
    ["すみません、難しいです", "すみませんむずかしいです", "죄송하지만 어렵습니다", "polite", ["すみませんむずかしいです"]],
    ["あいにく都合がつきません", "あいにくつごうがつきません", "공교롭게 일정이 안 됩니다", "honorific", ["あいにくつごうがつきません"]],
  ]],
  ["PAIR-HELLO", "인사", [
    ["おはよう", "おはよう", "좋은 아침", "casual", ["おはよう"]],
    ["おはようございます", "おはようございます", "좋은 아침입니다", "polite", ["おはようございます"]],
    ["おはようございます。本日はよろしくお願いします", "おはようございますほんじつはよろしくおねがいします", "좋은 아침입니다. 오늘 잘 부탁드립니다", "honorific", ["おはようございますほんじつはよろしくおねがいします"]],
  ]],
  ["PAIR-BYE", "작별", [
    ["またね", "またね", "또 봐", "casual", ["またね", "じゃあね"]],
    ["失礼します", "しつれいします", "실례하겠습니다", "polite", ["しつれいします"]],
    ["失礼いたします", "しつれいいたします", "이만 실례하겠습니다", "honorific", ["しつれいいたします"]],
  ]],
  ["PAIR-WAIT", "기다림", [
    ["ちょっと待って", "ちょっとまって", "잠깐만", "casual", ["ちょっとまって"]],
    ["少々お待ちください", "しょうしょうおまちください", "잠시만 기다려 주세요", "polite", ["しょうしょうおまちください"]],
    ["少々お待ちいただけますでしょうか", "しょうしょうおまちいただけますでしょうか", "잠시만 기다려 주시겠습니까", "honorific", ["しょうしょうおまちいただけますでしょうか"]],
  ]],
  ["PAIR-OK", "승낙", [
    ["いいよ", "いいよ", "좋아", "casual", ["いいよ", "うん"]],
    ["はい、大丈夫です", "はいだいじょうぶです", "네, 괜찮습니다", "polite", ["はいだいじょうぶです"]],
    ["かしこまりました", "かしこまりました", "알겠습니다", "honorific", ["かしこまりました"]],
  ]],
  ["PAIR-ASK", "질문", [
    ["これ何？", "これなに", "이거 뭐야", "casual", ["これなに"]],
    ["これは何ですか", "これはなんですか", "이것은 무엇입니까", "polite", ["これはなんですか"]],
    ["こちらは何でしょうか", "こちらはなんでしょうか", "이쪽은 무엇이겠습니까", "honorific", ["こちらはなんでしょうか"]],
  ]],
  ["PAIR-HELP", "도움", [
    ["手伝って", "てつだって", "도와줘", "casual", ["てつだって"]],
    ["手伝ってもらえますか", "てつだってもらえますか", "도와주시겠어요", "polite", ["てつだってもらえますか"]],
    ["お手伝いいただけますでしょうか", "おてつだいいただけますでしょうか", "도와 주시겠습니까", "honorific", ["おてつだいいただけますでしょうか"]],
  ]],
];

let hIndex = 1;
for (const [pairId, topic, members] of pairs) {
  for (const [ja, reading, ko, register, accept] of members) {
    add({
      deck: "H",
      topic,
      parts: [3, 6],
      pos: "정형구",
      ja,
      reading,
      ko,
      register,
      pair_id: pairId,
      accept,
      example_ja: ja.replace("〜", "少し") + (ja.endsWith("？") || ja.endsWith("か") ? "" : "。"),
      example_ko: `${ko}.`,
      questions: register === "casual" ? ["Q3-01", "Q3-04"] : register === "honorific" ? ["Q3-11", "Q3-32"] : ["Q3-05", "Q3-10"],
      related_expressions: pairId === "PAIR-APOLOGY" && register === "polite" ? ["EXP-P3-03"] : [],
    });
    hIndex += 1;
  }
}

// --- Deck I ---
addMany("I", "감정", [3, 7], "명사", [
  ["おめでとう", "おめでとう", "축하해", { questions: ["Q3N-13"] }],
  ["残念", "ざんねん", "아쉽다", { pos: "형용사", questions: ["Q3-01"] }],
  ["びっくり", "びっくり", "깜짝", { questions: ["Q5-04"] }],
  ["うれしい", "うれしい", "기쁘다", { pos: "형용사", questions: ["Q3N-01"] }],
  ["悲しい", "かなしい", "슬프다", { pos: "형용사", questions: ["Q3-24"] }],
  ["寂しい", "さびしい", "외롭다", { pos: "형용사", questions: ["Q3-24"] }],
  ["心配", "しんぱい", "걱정", { questions: ["Q3-09"] }],
  ["安心", "あんしん", "안심", { questions: ["Q5-01"] }],
  ["困る", "こまる", "곤란하다", { pos: "동사", questions: ["Q3-01"] }],
  ["驚く", "おどろく", "놀라다", { pos: "동사", questions: ["Q5-04"] }],
  ["怒る", "おこる", "화나다", { pos: "동사", questions: ["Q3-12"] }],
  ["笑う", "わらう", "웃다", { pos: "동사", questions: ["Q2-05"] }],
  ["泣く", "なく", "울다", { pos: "동사", questions: ["Q3-24"] }],
  ["恥ずかしい", "はずかしい", "부끄럽다", { pos: "형용사", questions: ["Q3-06"] }],
  ["怖い", "こわい", "무섭다", { pos: "형용사", questions: ["Q5-11"] }],
  ["楽しい", "たのしい", "즐겁다", { pos: "형용사", questions: ["Q1-03"] }],
  ["つまらない", "つまらない", "재미없다", { pos: "형용사", questions: ["Q1-10"] }],
  ["興味", "きょうみ", "흥미", { questions: ["Q1-03"] }],
  ["楽しみ", "たのしみ", "기대", { questions: ["Q3-01"] }],
  ["がっかり", "がっかり", "실망", { questions: ["Q3-01"] }],
  ["ほっとする", "ほっとする", "안도하다", { pos: "동사", questions: ["Q5-09"] }],
  ["どきどき", "どきどき", "두근두근", { questions: ["Q5-04"] }],
  ["わくわく", "わくわく", "설렘", { questions: ["Q3-23"] }],
  ["なるほど", "なるほど", "과연", { questions: ["Q3N-01"] }],
  ["よかった", "よかった", "다행이다", { questions: ["Q3-09"] }],
  ["大変", "たいへん", "큰일", { pos: "형용사", questions: ["Q3-04"] }],
  ["無理しないで", "むりしないで", "무리하지 마", { pos: "정형구", questions: ["Q3-24"] }],
  ["お大事に", "おだいじに", "몸조리하세요", { pos: "정형구", questions: ["Q3-09"] }],
  ["頑張って", "がんばって", "힘내", { pos: "정형구", questions: ["Q3-06"] }],
  ["お疲れさま", "おつかれさま", "수고했어", { pos: "정형구", questions: ["Q3-06"] }],
]);

// Deduplicate by ja+deck
const seen = new Set();
const unique = [];
for (const word of words) {
  const key = `${word.deck}:${word.ja}`;
  if (seen.has(key)) continue;
  seen.add(key);
  unique.push(word);
}

// Fix readings that still have katakana
for (const word of unique) {
  word.reading = String(word.reading).replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
  if (word.ja === "三十五キロ") {
    word.reading = "さんじゅうごきろ";
    word.accept = ["三十五キロ", "さんじゅうごきろ", "35kg", "35キロ", "35きろ"];
  }
}

const countersByDeck = {};
const lines = ["# Vocabulary source", "", "SJPT speaking vocabulary. Generated for the 표현·단어 tab.", ""];
for (const word of unique) {
  countersByDeck[word.deck] = (countersByDeck[word.deck] || 0) + 1;
  const n = String(countersByDeck[word.deck]).padStart(3, "0");
  const id = `VOC-${word.deck}-${n}`;
  const accept = (word.accept?.length ? word.accept : [word.ja, word.reading]).join(", ");
  lines.push(`#### ${id}`);
  lines.push(`- deck: ${word.deck}`);
  lines.push(`- topic: ${word.topic}`);
  lines.push(`- parts: ${(word.parts || []).join(", ")}`);
  lines.push(`- level: ${word.level || "초급"}`);
  lines.push(`- ja: ${word.ja}`);
  lines.push(`- reading: ${word.reading}`);
  lines.push(`- ko: ${word.ko}`);
  lines.push(`- pos: ${word.pos}`);
  lines.push(`- register: ${word.register || ""}`);
  lines.push(`- pair_id: ${word.pair_id || ""}`);
  lines.push(`- accept: ${accept}`);
  lines.push(`- example_ja: ${word.example_ja}`);
  lines.push(`- example_ko: ${word.example_ko}`);
  lines.push(`- questions: ${(word.questions || []).join(", ")}`);
  lines.push(`- related_expressions: ${(word.related_expressions || []).join(", ")}`);
  if (word.note) lines.push(`- note: ${word.note}`);
  lines.push("");
}

const out = join(repoRoot(), "content/source/vocabulary.md");
writeFileSync(out, lines.join("\n"));
console.log(`Wrote ${out} (${unique.length} words)`, countersByDeck);
