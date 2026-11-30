/**
 * Keyword, mora, fluency, completion, and element scoring.
 * Agent B owns this file. The numeric weights live in grader.js.
 * See docs/CONTRACTS.md. Kuromoji tokens, when present, add lemma hits
 * on top of the stem and paraphrase rules. They never lower a hit.
 * Readings, clause shape, and task function live in grader-signals.js.
 */
import {
  analyzeDelivery,
  blocksTaskCredit,
  dedupeUtterance,
  developmentCap,
  effectiveRegister,
  isForeignScript,
  readingHit,
  repairKanaTranscript,
  roleplayAdjustment,
} from "./grader-signals.js?v=__BUILD_SHA__";
import { fieldProfile, isOnTopicProfile, matchingConceptSources } from "./topic-fields.js?v=__BUILD_SHA__";

const VERB_ENDING = new Set([..."くぐすつぬぶむるう"]);
const SMALL_KANA = new Set([..."ゃゅょぁぃぅぇぉャュョァィゥェォ"]);
const PARTICLES = new Set([..."をにでへとがは"]);
const GODAN_RU = new Set(["帰る", "走る", "切る", "知る", "入る", "要る", "減る", "焦る", "限る", "蹴る", "混る"]);
const I_ROW = new Set([..."いきしちにひみりぎじぢびぴ"]);
const E_ROW = new Set([..."えけせてねへめれげぜでべぺ"]);

const GODAN = {
  う: { stem: "い", onbin: "っ", extra: ["え", "わ"] },
  く: { stem: "き", onbin: "い", extra: ["け"] },
  ぐ: { stem: "ぎ", onbin: "い", extra: ["げ"] },
  す: { stem: "し", onbin: "し", extra: ["せ"] },
  つ: { stem: "ち", onbin: "っ", extra: ["て"] },
  ぬ: { stem: "に", onbin: "ん", extra: ["ね"] },
  ぶ: { stem: "び", onbin: "ん", extra: ["べ"] },
  む: { stem: "み", onbin: "ん", extra: ["め"] },
  る: { stem: "り", onbin: "っ", extra: ["れ"] },
};

/**
 * Same-meaning surfaces seen when a model answer paraphrases a keyword.
 * Members are tried with the same conjugation variants as the printed synonym.
 * Short function words stay out of this list on purpose.
 */
export const PARAPHRASES = [
  ["曲がる", "右折", "左折"],
  ["まっすぐ", "直進"],
  ["カフェ", "喫茶店"],
  ["困る", "困惑"],
  ["焦る", "慌て"],
  ["楽しそう", "満喫"],
  ["違う", "異なる", "行き違い"],
  ["購入", "買った"],
  ["動かない", "作動", "故障"],
  ["ごめんなさい", "すみません", "申し訳"],
  ["お礼", "感謝", "ありがとう"],
  ["賛成", "肯定的"],
  ["反対", "否定的"],
  ["効率", "効率化", "生産性"],
  ["通勤時間", "通勤"],
  ["早期学習", "早期"],
  ["減給", "給料", "給与"],
  ["労働時間", "勤務時間"],
  ["大切な", "重要な"],
  ["紛失", "なくした"],
  ["走る", "駆け"],
  ["起きる", "起床", "起きて"],
  ["行ったことがある", "旅行したことがある"],
  ["行きたい", "行き"],
  ["バス停", "バス乗り場"],
  ["観光客", "旅行客", "旅行者"],
  ["迷う", "途方に暮れ"],
  ["レストラン", "飲食店"],
  ["真剣に聞く", "耳を傾け", "熱心"],
  ["プレゼント", "ギフト"],
  ["おすすめ", "人気のある"],
  ["大丈夫", "ご安心"],
  ["休んで", "静養"],
  ["お大事に", "良くなる"],
  ["変更", "再調整"],
  ["空きがある", "空きは"],
  ["禁煙ルーム", "禁煙"],
  ["履歴書", "持参すべき書類"],
  ["安心", "安堵"],
  ["アイデア", "創造的"],
  ["繋がり", "連絡が取れ"],
  ["比較", "比べ"],
  ["会社員", "営業事務"],
  ["働いています", "仕事をして"],
  ["勉強しています", "学習を"],
  ["休みの日", "休日"],
  ["ストレス", "気分転換"],
  ["解消", "図って"],
  ["努力", "練習を"],
  ["目標", "身につけ"],
  ["達成したい", "取得すること"],
  ["感じる", "覚え"],
  ["好き", "好み", "好んで", "趣味"],
  ["金曜日", "金曜"],
  ["大丈夫", "承知", "かしこまり", "了解"],
  ["申し訳", "恐れ入", "失礼", "ご迷惑"],
  ["静か", "落ち着", "音を"],
  ["気をつけ", "注意", "以後"],
  ["達成したい", "取得", "身につけ", "完成"],
  ["努力", "精進", "続け", "コツコツ"],
  ["成長", "学べる", "魅力", "深い"],
  ["誘い", "声をかけ", "誘って", "お誘い", "ご一緒"],
  ["感謝", "ありがとう", "光栄", "恐縮", "いただき"],
  ["次回", "またの機会", "今度", "改めて"],
  ["食事", "食べ", "夕食", "昼食"],
  ["通勤", "通っ", "出勤"],
  ["ルール", "門限", "生活習慣"],
  ["会社員", "サラリーマン", "勤め", "正社員", "雇用"],
  ["フリーランス", "自由", "独立", "自律", "リスク"],
  ["静か", "角", "眺め", "高い階", "ツイン"],
  ["友達", "友人", "仲間"],
  ["カフェ", "喫茶店", "コーヒー"],
  ["公園", "散歩", "広場"],
  ["住んで", "暮らし", "在住"],
  ["場所", "店名", "お店"],
  ["水", "水分", "飲み物"],
  ["旅行", "京都", "北海道", "観光"],
  ["角", "曲がる", "交差点"],
  ["予約", "予定", "ブッキング"],
  ["静か", "落ち着", "穏やか"],
  ["場所", "公園", "店名", "お店", "近所"],
  ["住んで", "暮らし", "在住", "町"],
  ["よく行く", "よく出かけ", "散歩"],
  ["安心", "安堵", "ほっと"],
  ["志望", "応募", "入社"],
  ["こちら", "席", "窓際", "こっち"],
  ["友達", "友人", "ドライブ", "気分転換", "リフレッシュ"],
  ["鍋", "料理", "旬", "食材"],
  ["ニュース", "情報", "記事", "報道"],
  ["先約", "予定", "都合", "埋まって"],
  ["来週返す", "来週まで", "返却", "お返し"],
  ["料金", "挙式", "費用", "見積", "コース"],
  ["質感", "風合い", "疲れ", "目"],
  ["便利", "交通", "アクセス", "乗り換え"],
  ["集中", "繰り返し", "復習", "暗記"],
  ["コーヒー", "紅茶", "ドリンク"],
  ["バス", "電車", "路線"],
  ["買い物", "ショッピング", "レジ"],
  ["寒い", "冷え", "寒さ"],
  ["毎日", "日々", "毎朝"],
  ["まず", "第一", "初めに"],
  ["賛成", "支持", "肯定的"],
  ["反対", "否定的", "異論"],
  ["角", "交差点"],
  ["会議室", "企画会議"],
  ["予約", "予約が取れ"],
  ["何から", "何でも"],
  ["静かにお願い", "トーンを落として", "小さくして"],
  ["来週返す", "来週まで"],
  ["褒めて", "嬉しい"],
  ["テキスト", "教材"],
  ["振り替え", "振替", "切り替え"],
  ["営業時間", "何時まで営業"],
  ["トレーナー", "トレーニング"],
  ["内見", "見に行く"],
  ["活動頻度", "活動場所"],
  ["返却場所", "乗り捨て"],
  ["高齢者", "お年寄り"],
  ["停電", "通信障害"],
  ["ワークライフバランス", "プライベート"],
  ["若者の雇用", "若年層"],
  ["社会保障", "年金"],
  ["母国語", "母語"],
  ["負担", "負荷"],
  ["利便性", "便利"],
  ["質感", "風合い"],
  ["持ち運び", "持ち運べ"],
  ["スマホ", "スマートフォン"],
  ["決済", "支払い"],
  ["並ぶ", "長蛇の列"],
  ["譲る", "譲り渡し"],
  ["急いで", "パニック"],
  ["外国人観光客", "外国人旅行"],
  ["記念写真", "写真を撮影"],
  ["寝坊", "二度寝"],
  ["届ける", "届けられており"],
  ["行列", "長蛇の列"],
  ["忘れる", "忘れて"],
  ["パソコン", "ノートパソコン"],
  ["スーツケース", "キャリア"],
  ["路線図", "案内図"],
  ["カート", "買い物カゴ", "買い物かご"],
  ["会計", "レジ"],
  ["ファクトチェック", "自分で確認"],
  ["依存", "使いこなす"],
  ["スピーディー", "手際"],
  ["システム障害", "通信障害"],
  ["リアルなコミュニケーション", "対面での"],
  ["希薄化", "希薄"],
  ["疲れ", "疲労"],
  ["利便性", "便利", "恩恵"],
  ["スピーディー", "効率的", "スムーズ", "効率化"],
  ["停電", "システム障害", "障害"],
  ["よく行く", "行き", "散歩", "出かけ"],
  ["お気に入り", "好き", "好み"],
  ["カフェ", "喫茶店", "公園"],
  ["秋", "紅葉", "食欲"],
  ["涼しい", "和らぎ", "過ごしやす"],
  ["から", "ので", "ため", "利点", "一方"],
  ["生活リズム", "起床", "睡眠", "夜型", "朝型"],
  ["集中", "集中力", "認知"],
  ["効率", "効率的", "有効"],
  ["休みの日", "休日", "週末", "自宅"],
  ["ありがとう", "褒め", "恐縮", "お礼", "精進"],
  ["励み", "期待", "努力"],
  ["まだ", "引き続き", "次回"],
  ["友達", "サークル", "仲間"],
  ["きっかけ", "大学時代", "触れ", "始め"],
  ["散歩", "歩き", "歩く", "ジム"],
  ["音楽", "お茶", "落ち着"],
  ["連絡", "メール", "チャット"],
  ["地図", "予定", "確認"],
  ["少なく", "見ない", "以外"],
  ["ルール", "深呼吸", "大切"],
  ["趣味", "散歩", "写真", "旅"],
  ["名前", "と申します", "といいます", "申します"],
  ["優先", "緊急度", "一番"],
  ["予定", "準備", "タスク"],
  ["睡眠", "休み", "夜"],
  ["鍋", "松茸", "ご飯", "料理", "食材"],
  ["旬", "松茸", "時期", "秋"],
  ["質感", "強み", "画面", "スペース", "即時"],
  ["目", "画面", "疲れ", "視覚"],
  ["リアル", "対面", "浅い", "浅く", "希薄"],
  ["電子書籍", "電子", "ライブラリ", "端末"],
  ["持ち運び", "スペース", "保管", "省スペース"],
  ["ツイン", "部屋", "ルーム", "禁煙"],
  ["眺望", "眺め", "角"],
  ["旅行", "訪れ", "行った", "印象", "心に残", "思い出"],
  ["京都", "北海道", "富良野", "大阪", "旅行先", "観光"],
  ["角", "左折", "右折", "交差点", "曲がる", "直進"],
  ["買い物", "公園", "散歩", "のんびり", "家族", "外出"],
  ["身分証", "住民票", "書類", "領収書", "証明"],
  ["冊数", "点", "冊", "何点", "貸出"],
  ["期間", "貸出", "返却", "同時"],
  ["利便性", "効率", "恩恵", "キャッシュレス", "支払い"],
  ["停電", "災害", "障害", "対策", "システム"],
  ["高齢者", "お年寄り", "高齢", "シニア"],
  ["住んで", "暮らし", "在住", "町", "閑静"],
  ["静か", "閑静", "落ち着", "穏やか", "暮らしやす"],
  ["交通", "駅", "アクセス", "スーパー", "便利"],
  ["乗り換え", "路線", "バス", "電車", "交通"],
  ["コーヒー", "紅茶", "ドリンク", "午前", "午後"],
  ["依存", "使いこなす", "確認", "ファクト", "情報"],
  ["静か", "眺め", "角", "ツイン", "景色"],
  ["団体旅行", "グループ", "費用", "割引", "予約"],
  ["結果", "受け取り", "時間", "日時", "診断"],
  ["静か", "緑", "小川", "のんびり", "自然"],
  ["団体旅行", "一人旅", "旅行", "一人"],
  ["費用", "支出", "割引", "予期せぬ", "コスト"],
  ["安心", "安堵", "ほっと", "助か"],
  ["すると", "ところが", "その間", "その後", "いざ"],
  ["幸い", "助か", "無事", "うまく", "スムーズ"],
  ["乗り換え", "急行", "直通", "特急", "行け"],
  ["コーヒー", "ヨーグルト", "パン", "朝食", "手早く"],
  ["働き方", "ワークライフ", "テレワーク", "リモート", "バランス"],
  ["節約", "コスト", "支出", "お金", "経済"],
  ["安定", "福利厚生", "保障", "制度", "大企業"],
  ["毎日", "日々", "毎朝", "続け", "習慣", "コツコツ"],
  ["問題ございません", "承知", "可能です", "調整", "かしこまり"],
  ["ある朝", "朝", "目覚め", "起床"],
  ["慌てて", "青ざめ", "気づ", "忘れ"],
  ["全力で", "走", "急い", "駆け"],
  ["ギリギリ", "間に合", "遅刻", "せいぜい"],
];

const PLACE_NAMES = [
  "東京", "大阪", "京都", "北海道", "名古屋", "神戸", "福岡", "横浜", "沖縄", "ソウル", "釜山", "日本", "韓国",
  "富良野", "京都", "奈良", "箱根", "鎌倉", "富士山", "札幌", "沖縄",
];

const paraphraseIndex = new Map();
for (const group of PARAPHRASES) {
  for (const word of group) {
    const key = compact(word);
    if (!paraphraseIndex.has(key)) paraphraseIndex.set(key, new Set());
    for (const other of group) paraphraseIndex.get(key).add(other);
  }
}

export function compact(text) {
  return String(text || "").replace(/\s+/g, "");
}

function chars(text) {
  return [...String(text || "")];
}

export function estimateMora(text) {
  const list = chars(compact(text));
  let mora = 0;
  for (const ch of list) {
    // Digits stay uncounted. Published model answers sit on the syllable max,
    // and validate-content rejects any mora above that max. A spoken reading
    // (2 → に) would push those answers out of the band.
    if (/[0-9０-９A-Za-z]/.test(ch)) continue;
    if (ch !== "ー" && /[、。！？!?「」『』（）()・…―\-\.,，．~～／/]/.test(ch)) continue;
    if (SMALL_KANA.has(ch)) continue;
    const code = ch.codePointAt(0);
    const kana = (code >= 0x3040 && code <= 0x309f) || (code >= 0x30a0 && code <= 0x30ff);
    const kanji = code >= 0x4e00 && code <= 0x9fff;
    if (kana) mora += 1;
    else if (kanji) mora += 1.8;
  }
  return mora;
}

/** Full credit through 1.6×max, or through the mora that fit in the answer time at 5.5 mora/s. */
export function amountCeiling(range, answerLimitSec) {
  const max = Number(range?.max);
  if (!Number.isFinite(max) || max <= 0) return 0;
  const sec = Number(answerLimitSec);
  const timed = Number.isFinite(sec) && sec > 0 ? sec * 5.5 : 0;
  return Math.max(max * 1.6, timed);
}

export function scoreAmount(mora, range, answerLimitSec) {
  const min = Number(range?.min);
  const max = Number(range?.max);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= 0) return 0;
  const value = Number(mora) || 0;
  if (value <= 0) return 0;
  if (value < min) return clamp(30 * value / min, 0, 30);
  const ceiling = amountCeiling(range, answerLimitSec);
  if (value <= ceiling) return 30;
  // Eight points off for each extra multiple of the ceiling, and never below half credit.
  return clamp(30 - 8 * (value / ceiling - 1), 15, 30);
}

export function speechRate(mora, elapsedMs) {
  const ms = Number(elapsedMs);
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const rate = (Number(mora) || 0) / (ms / 1000);
  return {
    moraPerSec: rate,
    inBand: rate >= 4 && rate <= 5.5,
  };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function addForm(set, form) {
  const text = compact(form);
  if ([...text].length >= 2) set.add(text);
}

function conjugateDictionary(set, word) {
  const w = compact(word);
  if (!w) return;
  addForm(set, w);
  if (w.endsWith("する") && [...w].length > 2) {
    const stem = w.slice(0, -2);
    for (const ending of ["する", "します", "しました", "して", "した", "しない", "しません", "できる", "できます"]) {
      addForm(set, stem + ending);
    }
    return;
  }
  const list = chars(w);
  const last = list.at(-1);
  const stem = list.slice(0, -1).join("");
  if (!stem || !last) return;
  const prev = list.at(-2);
  const ichidan = last === "る" && !GODAN_RU.has(w) && (I_ROW.has(prev) || E_ROW.has(prev));
  if (ichidan) {
    for (const ending of ["る", "ます", "ました", "ません", "て", "た", "ない", "てい", "ています", "ております"]) {
      addForm(set, stem + ending);
    }
    return;
  }
  if (w === "行く" || w.endsWith("行く")) {
    const prefix = w.slice(0, -2);
    addForm(set, `${prefix}行って`);
    addForm(set, `${prefix}行った`);
    addForm(set, `${prefix}行きます`);
    addForm(set, `${prefix}行き`);
    return;
  }
  const row = GODAN[last];
  if (!row) return;
  addForm(set, stem + last);
  addForm(set, stem + row.stem);
  addForm(set, stem + row.stem + "ます");
  addForm(set, stem + row.stem + "ました");
  addForm(set, stem + row.stem + "ません");
  for (const extra of row.extra) addForm(set, stem + extra);
  if (row.onbin === "っ") {
    addForm(set, stem + "って");
    addForm(set, stem + "った");
    addForm(set, stem + "っています");
  } else if (row.onbin === "い" && last === "く") {
    addForm(set, stem + "いて");
    addForm(set, stem + "いた");
    addForm(set, stem + "いています");
  } else if (row.onbin === "い" && last === "ぐ") {
    addForm(set, stem + "いで");
    addForm(set, stem + "いだ");
  } else if (row.onbin === "ん") {
    addForm(set, stem + "んで");
    addForm(set, stem + "んだ");
    addForm(set, stem + "んでいます");
    addForm(set, stem + "んでおります");
  } else if (row.onbin === "し") {
    addForm(set, stem + "して");
    addForm(set, stem + "した");
    addForm(set, stem + "しています");
  }
}

/** Surfaces that count as the same word, including polite and plain forms. */
export function surfaceVariants(word) {
  const w = compact(word);
  const set = new Set();
  if (!w) return [];
  addForm(set, w);
  const list = chars(w);
  if (list.length >= 3 && VERB_ENDING.has(list.at(-1))) {
    addForm(set, list.slice(0, -1).join(""));
  }
  if (w.includes("ています") || w.includes("でいます")) {
    addForm(set, w.replaceAll("ています", "ております").replaceAll("でいます", "でおります"));
    addForm(set, w.replaceAll("ています", "ている").replaceAll("でいます", "でいる"));
    addForm(set, w.replaceAll("ています", "て").replaceAll("でいます", "で"));
  }
  if (w.endsWith("ます")) {
    const stem = w.slice(0, -2);
    addForm(set, stem);
    addForm(set, stem + "ました");
    addForm(set, stem + "ません");
    addForm(set, stem + "ましょう");
    if (stem.endsWith("て") || stem.endsWith("で")) {
      addForm(set, stem + "おります");
    }
  }
  if (/(?:たい|たく|たかった)$/.test(w)) {
    const stem = w.replace(/(?:たい|たく|たかった)$/, "");
    addForm(set, stem);
    const last = [...stem].at(-1);
    const dictEnd = { い: "う", き: "く", ぎ: "ぐ", し: "す", ち: "つ", に: "ぬ", び: "ぶ", み: "む", り: "る" }[last];
    if (dictEnd) conjugateDictionary(set, [...stem].slice(0, -1).join("") + dictEnd);
  }
  if (w.endsWith("ました")) addForm(set, w.slice(0, -3) + "る");
  if (w.endsWith("た") && list.length >= 2 && !w.endsWith("ました")) {
    addForm(set, w.slice(0, -1) + "ました");
  }
  if (w.endsWith("て") && list.length >= 2) {
    addForm(set, w + "います");
    addForm(set, w + "おります");
  }
  if (w.endsWith("ない") && list.length > 2) {
    addForm(set, w.slice(0, -2) + "ません");
    addForm(set, w.slice(0, -2) + "ありません");
  }
  if (w.endsWith("んだ") && list.length > 2) {
    addForm(set, w.slice(0, -2) + "みました");
    addForm(set, w.slice(0, -2) + "んで");
  }
  conjugateDictionary(set, w);
  const related = paraphraseIndex.get(w);
  if (related) {
    for (const other of related) {
      if (compact(other) === w) continue;
      for (const form of surfaceVariantsWithoutParaphrase(other)) set.add(form);
    }
  }
  return [...set];
}

function surfaceVariantsWithoutParaphrase(word) {
  const saved = paraphraseIndex.get(compact(word));
  if (saved) paraphraseIndex.delete(compact(word));
  try {
    return surfaceVariants(word);
  } finally {
    if (saved) paraphraseIndex.set(compact(word), saved);
  }
}

export function textHits(transcript, synonym, tokenize = null) {
  const hay = compact(transcript);
  const word = compact(synonym);
  if (!hay || !word) return false;
  if ([...word].length === 1 && hay.includes(word)) return true;
  if (surfaceVariants(synonym).some((form) => form && hay.includes(form))) return true;
  if (readingHit(transcript, synonym, tokenize)) return true;
  if (word.endsWith("日") && [...word].length > 2) {
    const stem = word.slice(0, -1);
    if (hay.includes(stem)) return true;
  }
  if (word === "こと" && /こと(です|で|に|は|が)/.test(hay)) return true;
  if (word.endsWith("ない") && word.length > 2) {
    const stem = word.slice(0, -2);
    if (stem.length >= 2 && hay.includes(stem)) return true;
  }
  if (word.endsWith("い") && word.length > 2) {
    const stem = word.slice(0, -1);
    if (stem.length >= 2 && hay.includes(stem + "って")) return true;
  }
  return false;
}

function patternHits(transcript, regex) {
  const hay = compact(transcript);
  if (!hay || !regex) return false;
  const sources = [regex];
  if (regex.includes("-")) sources.push(regex.replace(/-/g, ""));
  return sources.some((source) => {
    try {
      return new RegExp(source).test(hay);
    } catch {
      return false;
    }
  });
}

function structuralPatternHit(transcript, patternText) {
  const hay = compact(transcript);
  const sample = compact(patternText);
  if (!hay || !sample) return false;
  if (/たり.*たり|たりします/.test(sample)) {
    return (hay.match(/たり/g) || []).length >= 2 && /します|しています|します/.test(hay);
  }
  if (/前から|年間/.test(sample) && /勉強|学習|習う|続け/.test(sample)) {
    return (/前から|時代から|頃から|から/.test(hay)) && /勉強|学習|続け|勉強を/.test(hay);
  }
  if (/待っています/.test(sample)) return /待って|待ち|待っています/.test(hay);
  if (/でしょうか|ますか/.test(sample)) return questionCount(transcript) >= 1;
  if (/質問|聞かせ|確認|お伺い|教えて/.test(sample)) return questionCount(transcript) >= 1;
  if (/毎朝/.test(sample) && /起き|起床/.test(hay) && /通っ|通勤/.test(hay)) return true;
  if (/与えてくれるが/.test(sample) && /与え|もたら|癒やし|潤い/.test(hay) && /責任/.test(hay)) return true;
  if (/推進すべき/.test(sample) && /推進|不可避|望ましい/.test(hay) && /考え|捉え/.test(hay)) return true;
  return false;
}

/** Accept rubric pattern intent when key content words appear with paraphrase/lemma rules. */
function flexiblePatternHit(transcript, patternText) {
  const hay = compact(transcript);
  const sample = compact(patternText);
  if (!hay || !sample) return false;
  if (patternHits(transcript, sample)) return true;
  if (structuralPatternHit(transcript, patternText)) return true;
  if (/印象に残|心に残/.test(sample) && /心に残|印象/.test(hay)) return true;
  if (/なぜなら/.test(sample) && /からです|ので|ため/.test(hay) && /心に残|印象/.test(hay)) return true;
  const chunks = sample
    .split(/[をにのでが、。!?！？~〜\[\]]/u)
    .map((part) => compact(part))
    .filter((part) => [...part].length >= 2 && !/動詞/.test(part));
  if (!chunks.length) return false;
  const required = Math.max(1, Math.ceil(chunks.length * 0.55));
  let hits = 0;
  for (const chunk of chunks) {
    if (textHits(transcript, chunk)) hits += 1;
  }
  return hits >= required;
}

function examplesHit(transcript, examples) {
  return (examples || []).some((example) => textHits(transcript, example));
}

function questionPromptHay(question) {
  return compact(question?.question?.ja || "");
}

function questionExpectsResidence(question) {
  return (question?.grading?.keyword_groups || []).some((group) =>
    (group.matchers || []).some(
      (matcher) => matcher.kind === "text" && /住/.test(String(matcher.value || "")),
    ),
  );
}

function travelPlaceAnchorRequired(question) {
  return /行ったこと|行きたい/.test(questionPromptHay(question));
}

function frequentPlaceAnchorRequired(question) {
  return /よく行く/.test(questionPromptHay(question));
}

const PLACE_FACILITY_RE =
  /(?:駅|市|区|町|村|県|道|府|空港|大学|公園|図書館|カフェ|喫茶|病院|学校|店|館|スーパー|コンビニ|デパート|百貨店|郵便局|銀行|市場|レストラン|飲食店|薬局|ホテル|神社|寺)/;

function placeNounHit(hay) {
  if (PLACE_FACILITY_RE.test(hay)) return true;
  if (
    /[一-龯]{2,}(?:駅|市|区|町|村|県|道|府|空港|大学|公園|図書館|カフェ|喫茶|病院|学校|店|館|スーパー|コンビニ)/.test(
      hay,
    )
  ) return true;
  return PLACE_NAMES.some((name) => {
    if (!hay.includes(name)) return false;
    if (name === "日本" && hay.includes("日本語")) return false;
    if (name === "韓国" && /韓国(語|人|製)/.test(hay)) return false;
    return true;
  });
}

/** Natural hobby answers without the lemma 趣味 alone. */
export function hobbySlotHit(transcript, matcher = {}, { anchor = false } = {}) {
  if (!anchor && examplesHit(transcript, matcher.examples)) return true;
  const hay = compact(transcript);
  if (!hay) return false;
  if (/(?:目標|計画|級|レベル|SJPT|就職|仕事|達成|資格|受験|合格).{0,40}(?:こと|たい|取得)/.test(hay)) {
    return false;
  }
  if (/趣味/.test(hay)) return true;
  if (/^春|^夏|^秋|^冬/.test(hay) && /好き/.test(hay) && !/趣味|こと|ている|ています|てます/.test(hay)) {
    return false;
  }
  if (/季節/.test(hay) && /好き/.test(hay) && !/こと|ている|ています|趣味/.test(hay)) return false;
  if (/のが好き/.test(hay)) {
    if (/(?:をする|弾|読|見|聴|撮|泳|走|書|歌|踊|練習|する|作る|料理)/.test(hay)) return true;
  }
  if (/こと(?:です|だ|で|に|は)/.test(hay)) {
    if (/(?:見る|読む|する|弾く|聴く|撮る|書く|泳ぐ|走る|作る)/.test(hay)) return true;
    if (/[ぁ-ん一-龯ァ-ヶー]{1,}[ぁ-ん一-龯ァ-ヶー]*(?:る|う|く|ぐ|す|つ|む|ぶ|ぬ)こと(?:です|だ)/.test(hay)) {
      return true;
    }
  }
  if (/(?:ています|てます|ております|んでいます|でいます|いています)/.test(hay)
    && /(?:弾|読|見|聴|撮|泳|走|歌|踊|練習|料理|作っ|描)/.test(hay)) {
    if (/友達と|連絡|ニュース|新聞|情報|仕事|会議/.test(hay) && !/趣味/.test(hay)) return false;
    return true;
  }
  if (
    /(?:料理|ギター|ピアノ|読書|散歩|ジョギング|スポーツ|サッカー|写真|音楽|ゲーム|釣り|手芸|絵|漫画|アニメ)/.test(
      hay,
    )
  ) {
    return /趣味|のが好き|こと(?:です|だ)|好きな|好きです/.test(hay);
  }
  return false;
}

/** Future plans / credentials without always saying 目標. */
export function goalSlotHit(transcript, matcher = {}) {
  if (examplesHit(transcript, matcher.examples)) return true;
  const hay = compact(transcript);
  if (!hay) return false;
  if (/(?:目標|計画|将来|予定|夢|ビジョン|希望)/.test(hay)) return true;
  if (/つもり|ようと思|留学/.test(hay)) return true;
  if (/たい(?:です|と|な|った)/.test(hay)) return true;
  if (/(?:級|レベル).{0,16}(?:取|目指|合格|取得|達)/.test(hay)) return true;
  if (/(?:取|取得|目指|合格).{0,16}(?:級|レベル)/.test(hay)) return true;
  if (/達成/.test(hay)) return true;
  return false;
}

/** Yes/no and experience patterns for travel / 〜たことがある questions. */
export function experienceSlotHit(transcript, matcher = {}, { anchor = false } = {}) {
  if (!anchor && examplesHit(transcript, matcher.examples)) return true;
  const hay = compact(transcript);
  if (!hay) return false;
  if (/^(?:はい|いいえ)/.test(hay)) return true;
  if (/いいえ/.test(hay) && /(?:まだ)?(?:ありません|ないです|ありませんでした)/.test(hay)) return true;
  if (/たことがある|ったことが|行ったこと/.test(hay)) return true;
  if (/行きたい/.test(hay)) return true;
  return false;
}

function placeTopicHit(hay, question, forValidity) {
  if (!placeNounHit(hay)) return false;
  if (questionExpectsResidence(question) && !/に住|住んでい|住んでおり|に暮ら|で暮ら|住んでいる/.test(hay)) {
    return false;
  }
  if (travelPlaceAnchorRequired(question) && !/行ったこと|行きたい|旅行|観光|訪れ|行って/.test(hay)) {
    return false;
  }
  if (frequentPlaceAnchorRequired(question)) {
    if (/よく行|お気に入り|通っ|足を運/.test(hay)) return true;
    if (/よく[^。]{0,12}(?:行|出かけ|通)/.test(hay)) return true;
    if (forValidity && /近所|近く|家の|駅前|駅の前/.test(hay)) return true;
    if (!forValidity) return true;
    return false;
  }
  return true;
}

/** Stricter slot checks for validity anchoring (no bare katakana / loose @work). */
function anchoringSlotHits(kind, transcript, matcher = {}, question = null) {
  const hay = compact(transcript);
  if (!hay) return false;
  if (kind === "@hobby") return hobbySlotHit(transcript, matcher, { anchor: true });
  if (kind === "@goal") return goalSlotHit(transcript, matcher);
  if (kind === "@experience") return experienceSlotHit(transcript, matcher, { anchor: true });
  if (kind === "@place") {
    return placeTopicHit(hay, question, true);
  }
  if (kind === "@work") {
    if (examplesHit(transcript, matcher.examples)) return true;
    return /映画|小説|本|アニメ|ドラマ|漫画|作品/.test(hay);
  }
  if (kind === "@choice") return examplesHit(transcript, matcher.examples);
  if (kind === "@action" || kind === "@moment") return examplesHit(transcript, matcher.examples);
  if (kind === "@season") {
    if (!slotHits(kind, transcript, matcher)) return false;
    if (/鍋|料理|食べ|食欲|味覚|服装|体感/.test(hay) && !/(?:季節|好きな季|一番好き|一番の季)/.test(hay)) {
      return false;
    }
    return true;
  }
  return slotHits(kind, transcript, matcher);
}

export function slotHits(kind, transcript, matcher = {}) {
  const hay = compact(transcript);
  if (!hay) return false;
  if (examplesHit(transcript, matcher.examples)) return true;
  if (kind === "@choice") {
    if (examplesHit(transcript, matcher.examples)) return true;
    return /紙|電子|一方|どちら|比較|一長一短|両方/.test(hay);
  }
  if (kind === "@hobby") return hobbySlotHit(transcript, matcher);
  if (kind === "@goal") return goalSlotHit(transcript, matcher);
  if (kind === "@experience") return experienceSlotHit(transcript, matcher);
  if (kind === "@place") {
    if (/[ァ-ヶー]{2,}/.test(hay)) return true;
    return placeNounHit(hay);
  }
  if (kind === "@work") return /[ァ-ヶー]{2,}/.test(hay);
  if (kind === "@time" || kind === "@date") {
    return /[0-9０-９]+[時分年月日]/.test(hay) || /[一二三四五六七八九十百千]+[時分年月日]/.test(hay);
  }
  if (kind === "@season") {
    if (examplesHit(transcript, matcher.examples)) return true;
    return /春|夏|秋|冬|梅雨/.test(hay);
  }
  if (kind === "@transport") {
    if (examplesHit(transcript, matcher.examples)) return true;
    return /電車|バス|地下鉄|バイク|自転車|徒歩|タクシー|飛行機|新幹線|JR|車/.test(hay);
  }
  if (kind === "@action") {
    return examplesHit(transcript, matcher.examples);
  }
  if (kind === "@moment") {
    return examplesHit(transcript, matcher.examples);
  }
  return false;
}

const CONTENT_POS = new Set(["動詞", "形容詞", "名詞"]);

/** Map honorific or formal lemmas to plain bases for learner paraphrase matching. */
const LEMMA_BASE = new Map([
  ["いたす", "する"],
  ["致す", "する"],
  ["申す", "言う"],
  ["申し上げる", "言う"],
  ["伺う", "聞く"],
  ["うかがう", "聞く"],
  ["おります", "いる"],
  ["ございます", "ある"],
  ["御座います", "ある"],
  ["存じます", "知る"],
  ["参る", "行く"],
  ["参ります", "行く"],
  ["利用する", "使う"],
  ["利用", "使う"],
]);

export function normalizeLemma(lemma) {
  const value = String(lemma || "").trim();
  if (!value || value === "*") return value;
  return LEMMA_BASE.get(value) || value;
}

function contentLemmas(tokens) {
  const lemmas = new Set();
  for (const token of tokens || []) {
    const basic = token?.basic_form;
    if (!basic || basic === "*") continue;
    if (CONTENT_POS.has(token.pos)) lemmas.add(normalizeLemma(basic));
  }
  return lemmas;
}

function lemmaSetMatches(hayLemmas, targetLemma) {
  const base = normalizeLemma(targetLemma);
  if (hayLemmas.has(base)) return true;
  for (const lemma of hayLemmas) {
    if (normalizeLemma(lemma) === base) return true;
  }
  return false;
}

function lemmaHits(synonym, transcriptTokens, synonymTokens) {
  if (!transcriptTokens?.length || !synonymTokens?.length) return false;
  const hay = contentLemmas(transcriptTokens);
  const targets = [...contentLemmas(synonymTokens)];
  if (!targets.length) return false;
  // A compound keyword (通勤時間 → 通勤 + 時間) matches only when every piece is present.
  // A single lemma still matches a conjugated form of that word.
  const lemmaOk = targets.length === 1
    ? lemmaSetMatches(hay, targets[0])
    : targets.every((lemma) => lemmaSetMatches(hay, lemma));
  if (lemmaOk) return true;
  const surfaces = new Set((transcriptTokens || []).map((token) => token.surface_form));
  const contentTokens = synonymTokens.filter((token) => (
    token?.basic_form && token.basic_form !== "*" && CONTENT_POS.has(token.pos)
  ));
  if (!contentTokens.length) return false;
  return contentTokens.every((token) => surfaces.has(token.surface_form));
}

/** Surface forms that may score in task but must not alone establish validity. */
/** Paraphrase aliases that may score task credit but must not establish validity. */
const ANCHOR_BLOCKED_PARAPHRASE_ALIASES = new Set(["散歩", "写真", "旅", "歩く", "歩き"]);

const NON_ANCHOR_TERMS = new Set([
  "好き", "好む", "好んで", "好み", "一番", "よく", "思う", "思います", "考える", "考えます", "いい", "楽しい", "大切",
  "する", "ある", "いる", "こと", "毎日", "時々", "など", "ほう", "方", "なぜ", "どう",
  "とても", "本当", "少し", "最近", "現在", "今", "から", "ので", "ため", "理由",
  "です", "ます", "だ", "である", "でした", "ました",
]);

const ANCHOR_NON_VERB_ENDINGS = /(?:住んでいます|働いています|勉強しています|しています)$/;

function isNonAnchoringMatcher(matcher) {
  if (!matcher || typeof matcher !== "object") return false;
  if (matcher.kind === "text") {
    const value = compact(matcher.value);
    if (NON_ANCHOR_TERMS.has(value)) return true;
    if (ANCHOR_NON_VERB_ENDINGS.test(value)) return true;
  }
  if (matcher.kind === "pattern") {
    const hint = String(matcher.value || matcher.label || "");
    if (/から|理由|ため/.test(hint)) return true;
  }
  return false;
}

function anchoringTextHit(transcript, synonym, tokenize = null) {
  const hay = compact(transcript);
  const word = compact(synonym);
  if (!hay || !word) return false;
  if (NON_ANCHOR_TERMS.has(word)) return false;
  if ([...word].length === 1 && hay.includes(word)) return true;
  if (surfaceVariantsWithoutParaphrase(synonym).some((form) => form && hay.includes(form))) return true;
  if (readingHit(transcript, synonym, tokenize)) return true;
  const related = paraphraseIndex.get(word);
  if (!related) return false;
  for (const other of related) {
    const alias = compact(other);
    if (!alias || NON_ANCHOR_TERMS.has(alias) || ANCHOR_BLOCKED_PARAPHRASE_ALIASES.has(alias)) continue;
    if (surfaceVariantsWithoutParaphrase(alias).some((form) => form && hay.includes(form))) return true;
    if (readingHit(transcript, alias, tokenize)) return true;
  }
  return false;
}

const ANCHOR_AUX_LEMMAS = new Set([
  "いる", "ある", "する", "なる", "れる", "られる", "です", "だ", "である",
]);

function distinctiveContentLemmas(tokens) {
  const out = [];
  for (const lemma of contentLemmas(tokens)) {
    const base = normalizeLemma(lemma);
    if (!base || ANCHOR_AUX_LEMMAS.has(base) || NON_ANCHOR_TERMS.has(base)) continue;
    out.push(base);
  }
  return out;
}

function anchoringLemmaHit(value, transcriptTokens, tokenize) {
  if (!transcriptTokens?.length || typeof tokenize !== "function") return false;
  const word = compact(value);
  if (!word || NON_ANCHOR_TERMS.has(word)) return false;
  const checkSynonym = (label) => {
    const synonymTokens = tokenize(label);
    const targets = distinctiveContentLemmas(synonymTokens);
    if (!targets.length) return false;
    const spoken = new Set(distinctiveContentLemmas(transcriptTokens));
    return targets.some((lemma) => spoken.has(lemma) || lemmaSetMatches(spoken, lemma));
  };
  if (checkSynonym(word)) return true;
  const related = paraphraseIndex.get(word);
  if (!related) return false;
  for (const other of related) {
    const alias = compact(other);
    if (!alias || NON_ANCHOR_TERMS.has(alias) || ANCHOR_BLOCKED_PARAPHRASE_ALIASES.has(alias)) continue;
    if (checkSynonym(alias)) return true;
  }
  return false;
}

function anchoringMatcherHits(transcript, matcher, tokens, tokenize, question = null) {
  if (!matcher || typeof matcher !== "object") return false;
  if (isNonAnchoringMatcher(matcher)) return false;
  const kind = matcher.kind;
  if (kind === "text") {
    if (anchoringTextHit(transcript, matcher.value, tokenize)) return true;
    if (tokens?.length && typeof tokenize === "function") {
      return anchoringLemmaHit(matcher.value, tokens, tokenize);
    }
    return false;
  }
  if (kind === "pattern") return false;
  if (typeof kind === "string" && kind.startsWith("@")) {
    return anchoringSlotHits(kind, transcript, matcher, question);
  }
  return false;
}

function topicMatcherHits(transcript, matcher, tokens, tokenize) {
  if (!matcher || typeof matcher !== "object") return false;
  const kind = matcher.kind;
  if (kind === "text") {
    if (textHits(transcript, matcher.value, tokenize)) return true;
    if (tokens?.length && typeof tokenize === "function") {
      const synonymTokens = tokenize(String(matcher.value || ""));
      if (lemmaHits(matcher.value, tokens, synonymTokens)) return true;
      const related = paraphraseIndex.get(compact(matcher.value));
      if (related) {
        for (const other of related) {
          const otherTokens = tokenize(other);
          if (lemmaHits(other, tokens, otherTokens)) return true;
        }
      }
    }
    return false;
  }
  if (kind === "pattern") {
    if (patternHits(transcript, matcher.regex)) return true;
    const hint = String(matcher.value || matcher.label || "");
    if (/から|理由|ため/.test(hint)) {
      return /から|ので|ため|理由/.test(transcript);
    }
    return false;
  }
  if (typeof kind === "string" && kind.startsWith("@")) return slotHits(kind, transcript, matcher);
  return false;
}

function anchorGroups(question) {
  const groups = question?.grading?.keyword_groups || [];
  if (!groups.length) return groups;
  const task = question?.task;
  const part = Number(question?.part);
  if (task === "intro" && part === 1 && groups.length > 1) {
    const firstMatchers = groups[0].matchers || [];
    const slotLed = firstMatchers.length > 0
      && firstMatchers.every((matcher) => typeof matcher.kind === "string" && matcher.kind.startsWith("@"));
    if (slotLed) return [groups[0]];
  }
  return groups;
}

export function hasTopicAnchor(question, transcript, tokens = null, tokenize = null) {
  const trimmed = String(transcript || "").trim();
  if (!trimmed) return false;
  const groups = anchorGroups(question);
  if (!groups.length) return true;
  const resolved = tokens?.length
    ? tokens
    : (typeof tokenize === "function" ? tokenize(trimmed) : null);
  return groups.some((group) =>
    (group.matchers || []).some((matcher) => anchoringMatcherHits(transcript, matcher, resolved, tokenize, question)),
  );
}

function matcherHits(transcript, matcher, tokens, tokenize) {
  if (!matcher || typeof matcher !== "object") return false;
  const kind = matcher.kind;
  if (kind === "text") {
    if (textHits(transcript, matcher.value, tokenize)) return true;
    if (tokens?.length && typeof tokenize === "function") {
      const synonymTokens = tokenize(String(matcher.value || ""));
      if (lemmaHits(matcher.value, tokens, synonymTokens)) return true;
      const related = paraphraseIndex.get(compact(matcher.value));
      if (related) {
        for (const other of related) {
          const otherTokens = tokenize(other);
          if (lemmaHits(other, tokens, otherTokens)) return true;
        }
      }
    }
    return false;
  }
  if (kind === "pattern") return patternHits(transcript, matcher.regex);
  if (typeof kind === "string" && kind.startsWith("@")) return slotHits(kind, transcript, matcher);
  return false;
}

/**
 * @param {object} question
 * @param {string} transcript
 * @param {object[] | null} [tokens] kuromoji tokens for the transcript
 * @param {(text: string) => object[] | null} [tokenize]
 */
export const VARIETY_TARGETS = {
  intro: 4,
  "picture-fact": 3,
  dialogue: 6,
  explain: 8,
  situation: 10,
  opinion: 12,
  story: 16,
};

/** Rubric sources like `身分証/書類` list interchangeable concepts; any match counts. */
function groupSourceAliasHit(transcript, group, tokenize = null) {
  const parts = String(group.source || "")
    .split(/[/|／]/)
    .map((part) => compact(part))
    .filter((part) => [...part].length >= 2);
  if (parts.length < 2) return false;
  return parts.some((part) => textHits(transcript, part, tokenize));
}

function travelOrPlaceGroupHit(transcript, group, tokens, tokenize) {
  const matchers = group.matchers || [];
  if (!matchers.length || !matchers.every((m) => m.kind === "text")) return false;
  const values = matchers.map((m) => compact(m.value));
  const travelGroup = values.includes("旅行") || values.some((v) => PLACE_NAMES.includes(v));
  if (!travelGroup) return false;
  if (values.some((v) => textHits(transcript, v))) return true;
  if (textHits(transcript, "旅行") || textHits(transcript, "観光")) return true;
  return slotHits("@place", transcript, { examples: values });
}

/** Concept synonyms score half of a rubric hit. They stay in `missed`. */
const CONCEPT_POINT_RATIO = 0.5;

export function matchKeywords(question, transcript, tokens = null, tokenize = null) {
  const groups = question?.grading?.keyword_groups || [];
  const alternatives = question?.grading?.patterns?.alternatives || [];
  const patternWeight = alternatives.length ? 5 : 0;
  const keywordWeight = 20 + (alternatives.length ? 0 : 5);
  const share = groups.length ? keywordWeight / groups.length : 0;
  const conceptTokens = tokens?.length
    ? tokens
    : (typeof tokenize === "function" ? tokenize(transcript) : null);
  const conceptSources = matchingConceptSources(question, transcript, conceptTokens);
  const matched = [];
  const missed = [];
  let points = 0;
  for (const group of groups) {
    const hit = travelOrPlaceGroupHit(transcript, group, tokens, tokenize)
      || groupSourceAliasHit(transcript, group, tokenize)
      || (group.matchers || []).some((matcher) => matcherHits(transcript, matcher, tokens, tokenize));
    if (hit) {
      matched.push(group.source);
      points += share;
    } else if (conceptSources.has(group.source)) {
      missed.push(group.source);
      points += share * CONCEPT_POINT_RATIO;
    } else {
      missed.push(group.source);
    }
  }
  const rubricPattern = question?.grading?.patterns?.text;
  const templateOk = alternatives.some((alternative) => (
    patternHits(transcript, alternative.regex)
    || flexiblePatternHit(transcript, alternative.text || alternative.regex)
  )) || (rubricPattern && flexiblePatternHit(transcript, rubricPattern));
  const fullKeywords = groups.length > 0 && matched.length >= groups.length;
  const patternOk = templateOk || fullKeywords;
  if (patternOk) points += patternWeight;
  return { points, matched, missed, patternOk };
}

/** @deprecated Version-1 fluency slice; version 2 uses `scoreFluencyV2`. */
export function scoreFluency(silence, fillers) {
  const pauses = Array.isArray(silence?.pauseMs) ? silence.pauseMs.length : 0;
  const fillerCount = Array.isArray(fillers) ? fillers.length : 0;
  const extraFillers = Math.max(0, fillerCount - 2);
  return clamp(15 - 3 * pauses - 2 * extraFillers, 0, 15);
}

export function scoreFluencyRate(mora, elapsedMs) {
  const ms = Number(elapsedMs);
  const value = Number(mora) || 0;
  if (!Number.isFinite(ms) || ms <= 0 || value <= 0) return 0;
  const r = value / (ms / 1000);
  if (r >= 3.5 && r <= 5.5) return 8;
  if (r < 2 || r > 7) return 0;
  if (r < 3.5) return clamp((8 * (r - 2)) / 1.5, 0, 8);
  return clamp((8 * (7 - r)) / 1.5, 0, 8);
}

export function scoreFluencyV2({ mora, syllables, answerLimitSec, elapsedMs, silence, fillers, validity }) {
  const pauses = Array.isArray(silence?.pauseMs) ? silence.pauseMs.length : 0;
  const fillerCount = Array.isArray(fillers) ? fillers.length : 0;
  const rawAmount = scoreAmount(mora, syllables, answerLimitSec);
  const amount = validity === "ok" || validity === "uncertain"
    ? clamp((rawAmount * 14) / 30, 0, 14)
    : 0;
  const rate = scoreFluencyRate(mora, elapsedMs);
  const pausePts = clamp(5 - 2 * pauses, 0, 5);
  const fillerPts = clamp(3 - Math.max(0, fillerCount - 1), 0, 3);
  return clamp(amount + rate + pausePts + fillerPts, 0, 30);
}

export function scoreElementPoints(elements) {
  const covered = elements?.covered?.length || 0;
  const missed = elements?.missed?.length || 0;
  const required = covered + missed;
  if (!required) return 10;
  return clamp((10 * covered) / required, 0, 10);
}

const SENTENCE_ENDINGS = [
  "でしょう",
  "ください",
  "ませんでした",
  "ません",
  "ましょう",
  "ました",
  "です",
  "ます",
  "ない",
  "だ",
  "た",
  "ね",
  "よ",
  "か",
  "な",
  "よう",
  "う",
  "て",
  "で",
];

function stripTailPunctuation(text) {
  return String(text || "").replace(/[。！？!?]+$/u, "").trim();
}

export function hasSentenceEnding(transcript) {
  const body = stripTailPunctuation(String(transcript || "").trim());
  if (!body) return false;
  return SENTENCE_ENDINGS.some((ending) => body.endsWith(ending));
}

const RICH_START = 1.05;
const RICH_SPAN = 0.5;
const HONORIFIC = /ございます|いただけ|申し上げ|おります|いたしました|いたします|承知|恐れ入|申し訳/;
const CONNECTOR = /まず|そこで|しかし|そして|また|したがって|だから|次に|第一|ところが|幸い|最後に/;
const POLITE_STYLE = /です|ます|ござ|ません|ましょう|ました|でした|ください/;

export function scoreCompletion(question, transcript, mora = 0) {
  const trimmed = String(transcript || "").trim();
  if (!trimmed) return 0;
  const ended = hasSentenceEnding(trimmed);
  const polite = POLITE_STYLE.test(trimmed);
  const last = chars(trimmed).at(-1) || "";
  let score = ended && polite ? 6 : ended ? 3 : 0;
  if (PARTICLES.has(last)) score -= 5;
  const max = Number(question?.grading?.syllables?.max);
  if (ended && polite && max > 0) {
    const ratio = (Number(mora) || 0) / max;
    let rich = clamp((9 * (ratio - RICH_START)) / RICH_SPAN, 0, 9);
    if (HONORIFIC.test(trimmed)) rich += 1.5;
    if (CONNECTOR.test(trimmed)) rich += 1;
    const sentences = trimmed.split(/[。！？!?]/u).filter((part) => part.trim()).length;
    if (sentences >= 3) rich += 0.5;
    score += Math.min(9, rich);
  }
  return clamp(score, 0, 15);
}

const GRAMMAR_COMPLETION_MAX = 8;
const SKIP_LEMMAS = new Set(["する", "できる", "いる", "ある", "です", "ます"]);
const VOCAB_POS = new Set(["名詞", "動詞", "形容詞"]);

export function grammarCompletionPoints(transcript, register = "polite") {
  const trimmed = String(transcript || "").trim();
  if (!trimmed) return 0;
  const ended = hasSentenceEnding(trimmed);
  if (!ended) return 0;
  const plainEnding = /(?:だ|た|ない|ね|よ|な|う|よう|わ|ぞ|さ|ろ|んだ|て|で)$/.test(stripTailPunctuation(trimmed));
  const polite = POLITE_STYLE.test(trimmed);
  const honorific = HONORIFIC.test(trimmed);
  const last = chars(trimmed).at(-1) || "";
  let score = 0;
  if (polite) score = 6;
  else if (plainEnding) score = 4;
  else score = 2;
  if (register === "casual" && plainEnding && !polite) score = 6;
  if (register !== "casual" && honorific) score = Math.min(GRAMMAR_COMPLETION_MAX, score + 2);
  if (PARTICLES.has(last)) score = Math.max(0, score - 3);
  return clamp(score, 0, GRAMMAR_COMPLETION_MAX);
}

export function grammarFindingPoints(findings, register, warm) {
  if (!warm) return null;
  let points = 12;
  for (const finding of findings || []) {
    if (!finding || finding.kind === "filler") continue;
    if (
      finding.kind === "politeness"
      && register === "casual"
      && !String(finding.message || "").includes("섞여")
    ) continue;
    points -= 3;
  }
  return clamp(points, 0, 12);
}

export function scoreGrammar({ transcript, register, findings, warm }) {
  const completion = grammarCompletionPoints(transcript, register);
  const findingPts = grammarFindingPoints(findings, register, warm);
  if (findingPts == null) {
    return {
      points: clamp((completion * 20) / GRAMMAR_COMPLETION_MAX, 0, 20),
      completion,
      findings: 0,
      grammar_source: "endings",
      warning: "문법 사전을 아직 읽지 못했습니다. 문법 점수는 문장 완결과 경어만 반영했습니다.",
    };
  }
  let points = clamp(findingPts + completion, 0, 20);
  if (warm && HONORIFIC.test(transcript) && CONNECTOR.test(transcript)) {
    points = clamp(points + 1, 0, 20);
  }
  return { points, completion, findings: findingPts, grammar_source: "kuromoji", warning: null };
}

function contentLemmaSet(tokens) {
  const lemmas = new Set();
  for (const token of tokens || []) {
    if (!token || !VOCAB_POS.has(token.pos)) continue;
    const basic = token.basic_form;
    if (!basic || basic === "*" || SKIP_LEMMAS.has(basic)) continue;
    lemmas.add(normalizeLemma(basic));
  }
  return lemmas;
}

function countVarietyCold(transcript) {
  const hay = String(transcript || "");
  const matches = hay.match(/[一-龯]{2,}|[ァ-ヶー]{2,}/g) || [];
  return new Set(matches).size;
}

function rubricLemmaCoverage(groups, transcript, tokens, tokenize) {
  if (!groups.length || typeof tokenize !== "function") return null;
  const transcriptTokens = tokens?.length ? tokens : tokenize(transcript);
  const spoken = contentLemmaSet(transcriptTokens);
  const targets = new Set();
  for (const group of groups) {
    for (const matcher of group.matchers || []) {
      if (matcher.kind !== "text" || !matcher.value) continue;
      for (const lemma of contentLemmaSet(tokenize(String(matcher.value)))) {
        targets.add(lemma);
      }
      const related = paraphraseIndex.get(compact(matcher.value));
      if (related) {
        for (const other of related) {
          for (const lemma of contentLemmaSet(tokenize(other))) targets.add(lemma);
        }
      }
    }
  }
  if (!targets.size) return null;
  let hits = 0;
  for (const lemma of targets) {
    if (spoken.has(lemma) || textHits(transcript, lemma, tokenize)) hits += 1;
  }
  return clamp((9 * hits) / targets.size, 0, 9);
}

export function scoreVocabulary({ question, transcript, keywords, tokenize, tokens, warm }) {
  const task = question?.task || "intro";
  const target = VARIETY_TARGETS[task] ?? 8;
  const groups = question?.grading?.keyword_groups || [];
  if (warm && (typeof tokenize === "function" || tokens?.length)) {
    const keywordCoverage = groups.length
      ? clamp((9 * keywords.matched.length) / groups.length, 0, 9)
      : 9;
    const transcriptTokens = tokens?.length ? tokens : (typeof tokenize === "function" ? tokenize(transcript) : []);
    const spoken = contentLemmaSet(transcriptTokens);
    const rubricCoverage = rubricLemmaCoverage(groups, transcript, transcriptTokens, tokenize);
    const maxMora = Number(question?.grading?.syllables?.max) || 0;
    const spokenMora = estimateMora(transcript);
    const varietyTarget = maxMora > 0 && spokenMora > maxMora
      ? target * clamp(spokenMora / maxMora, 1, 1.6)
      : target;
    const variety = clamp((6 * spoken.size) / varietyTarget, 0, 6);
    const coverage = rubricCoverage == null
      ? keywordCoverage
      : Math.max(keywordCoverage, rubricCoverage);
    return { points: clamp(coverage + variety, 0, 15), vocab_source: "kuromoji" };
  }
  const ratio = groups.length ? keywords.matched.length / groups.length : 0;
  const coverage = clamp(9 * ratio, 0, 9);
  const variety = clamp((6 * countVarietyCold(transcript)) / target, 0, 6);
  return { points: clamp(coverage + variety, 0, 15), vocab_source: "surface" };
}

function questionCount(transcript) {
  const text = String(transcript || "").trim();
  if (!text) return 0;
  const marked = /[。！？!?？?]/.test(text);
  const chunks = marked ? text.split(/(?<=[。！？!?？?])/u) : text.split(/[\s\u3000]+/u);
  let count = 0;
  for (const chunk of chunks) {
    const raw = chunk.trim();
    if (!raw) continue;
    const body = raw.replace(/[。！？!?？?\s　]+$/gu, "").trim();
    if (!body) continue;
    if (/[？?]/.test(raw)) {
      count += 1;
      continue;
    }
    if (/(?:です|ます|でしょう|ません)\s*か$/u.test(body) || /(?:ですか|ますか|でしょうか|ませんか|のか|かな|かい|か)$/u.test(body)) {
      count += 1;
      continue;
    }
    if (/(?:って|なの|んだ)$/u.test(body)) {
      count += 1;
      continue;
    }
    if (/って/.test(body) && /いくら|何|なに|いつ|どこ|どう|どの|誰|どれ/.test(body)) {
      count += 1;
      continue;
    }
    if ([...body].length >= 6 && /の$/u.test(body) && !/(?:ので|のに|のは|のが|のを)$/u.test(body)) {
      count += 1;
      continue;
    }
    if (/(?:教えてください|お願いします|確認させて|お伺いします|聞かせてください|お聞かせ)/u.test(body)) {
      count += 1;
      continue;
    }
    if (casualQuestionClause(body)) count += 1;
  }
  return count;
}

function withoutIndefinite(body) {
  return String(body || "")
    .replace(/どうぞ/g, "")
    .replace(/(?:なに|何|いつ|どこ|だれ|誰|どれ)[かも]/g, "");
}

function hasInterrogative(body) {
  return /(?:いくら|なぜ|なんで|いかが|どうして|どうやって|どういう|どの|何|なに|いつ|どこ|だれ|誰|どれ)/.test(
    withoutIndefinite(body),
  );
}

/** Unpunctuated casual questions: a question-word ending, or a rising plain form that asks. */
function casualQuestionClause(body) {
  if (/(?:いくら|なぜ|なんで|いかが|どうして|どうやって|どういう|どの|(?:何|なに|いつ|どこ|だれ|誰|どれ)(?:まで|ぐらい|くらい|ごろ|頃)?)$/u.test(body)) {
    return true;
  }
  return hasInterrogative(body)
    && /(?:る|た|ない|たい)$/u.test(body)
    && !/(?:ます|です|でした|ました)$/u.test(body);
}

const REASON_MARKERS = [
  "まず", "第一", "第二", "次に", "また", "理由", "一方で", "一方", "反面", "しかし",
  "ところが", "懸念", "リスク", "課題", "強み", "側面", "の点で", "利点", "同時に",
  "さらに", "ただし", "毎日", "恩恵", "負担", "世話",
];
const CONCLUSION_MARKERS = [
  "したがって", "だから", "結論", "べき", "必要", "とも言え", "推進", "導入",
  "望ましい", "不可避", "進める",
];

function reasonClauseCount(transcript) {
  const text = String(transcript || "");
  const chunkCount = text.split(/[。！？!?]/u).filter((part) => part.trim()).filter((chunk) =>
    /から|ので|ため|一方|しかし|また|反面|懸念|リスク|利点|課題|一方で|同時に|さらに/.test(chunk),
  ).length;
  const contrastCount = (text.match(/が、|けど、|一方、|しかし|反面|一方で/g) || []).length;
  return Math.max(chunkCount, contrastCount);
}

function countMarkers(transcript, markers) {
  let rest = String(transcript || "");
  let count = 0;
  const ordered = [...markers].sort((a, b) => b.length - a.length);
  while (rest.length) {
    let foundAt = -1;
    let found = "";
    for (const marker of ordered) {
      const at = rest.indexOf(marker);
      if (at >= 0 && (foundAt < 0 || at < foundAt)) {
        foundAt = at;
        found = marker;
      }
    }
    if (foundAt < 0) break;
    count += 1;
    rest = rest.slice(foundAt + found.length);
  }
  return count;
}

function opinionCovered(transcript) {
  const hay = compact(transcript);
  if (textHits(transcript, "思います") || textHits(transcript, "考えます")) return true;
  if (textHits(transcript, "賛成") || textHits(transcript, "反対")) return true;
  return /捉えています|考えております|立場|一長一短|期待があります|利用しております|好んで|重視|べきです|べき|賛成いたします|反対いたします|望ましい|不可避|必要不可欠|伴います|もたらします|責任|覚悟|メリット|デメリット|課題|対策として|避けられない|推進|利点|懸念|不可欠/.test(
    hay,
  );
}

function pictureFactElements(question, matched) {
  const groups = question?.grading?.keyword_groups || [];
  if (!groups.length) return { covered: [], missed: [] };
  const hit = groups.some((group) => matched.has(group.source));
  return hit ? { covered: ["사실"], missed: [] } : { covered: [], missed: ["사실"] };
}

function introElements(question, transcript, matched) {
  const groups = question?.grading?.keyword_groups || [];
  const answer = groups.length
    ? groups.some((group) => matched.has(group.source))
    : false;
  const sentence = hasSentenceEnding(transcript);
  const polite = POLITE_STYLE.test(transcript);
  const covered = [];
  const missed = [];
  (answer ? covered : missed).push("답");
  (sentence ? covered : missed).push("문장");
  (polite ? covered : missed).push("경어");
  return { covered, missed };
}

function situationSpeechElements(question, transcript, matched) {
  const groups = question?.grading?.keyword_groups || [];
  const act = groups.some((group) => matched.has(group.source));
  const register = effectiveRegister(question);
  const polite = register === "casual"
    ? (hasSentenceEnding(transcript) || POLITE_STYLE.test(transcript) || /(?:だ|た|ない|ね|よ|な|う)$/.test(stripTailPunctuation(transcript)))
    : (POLITE_STYLE.test(transcript) || HONORIFIC.test(transcript));
  const sentence = hasSentenceEnding(transcript);
  const covered = [];
  const missed = [];
  (act ? covered : missed).push("화행");
  (polite ? covered : missed).push("경어");
  (sentence ? covered : missed).push("문장");
  return { covered, missed };
}

export function storyPanelsCovered(question, matched) {
  const panels = question?.panels || [];
  const groups = question?.grading?.keyword_groups || [];
  let count = 0;
  panels.forEach((panel, index) => {
    const own = [];
    if (groups.length <= panels.length) {
      if (groups[index]) own.push(groups[index].source);
    } else if (index < panels.length - 1) {
      if (groups[index]) own.push(groups[index].source);
    } else {
      for (let i = index; i < groups.length; i += 1) own.push(groups[i].source);
    }
    if (own.some((source) => matched.has(source))) count += 1;
  });
  return count;
}

function part2Elements(question, matched) {
  const visuals = question?.visual?.elements || [];
  if (!visuals.length) return { covered: [], missed: [] };
  const groups = question?.grading?.keyword_groups || [];
  const buckets = visuals.map(() => []);
  groups.forEach((group, index) => {
    const bucket = Math.min(visuals.length - 1, Math.floor((index * visuals.length) / Math.max(1, groups.length)));
    buckets[bucket].push(group.source);
  });
  const covered = [];
  const missed = [];
  visuals.forEach((element, index) => {
    const hit = buckets[index].some((source) => matched.has(source));
    (hit ? covered : missed).push(element.label);
  });
  return { covered, missed };
}

const ACT_PATTERNS = {
  수락: [/いいですね/, /行きたい/, /いきましょう/, /お願いします/, /いいですよ/, /構いません/],
  거절: [/ちょっと/, /できません/, /難しい/, /無理/, /厳しい/],
  사과: [/すみません/, /ごめんなさい/, /申し訳/, /失礼/],
  감사: [/ありがとう/, /感謝/, /お礼/],
  정보: [],
  요청: [/お願いします/, /ください/, /頂け/, /いただけ/],
  제안: [/いかが/, /どうですか/, /しませんか/],
  이유: [/から/, /ので/, /ため/, /理由/],
};

function dialogueElements(question, transcript, matched) {
  const trimmed = String(transcript || "").trim();
  const covered = [];
  const missed = [];
  const act = question?.expected_act;
  const patterns = ACT_PATTERNS[act] || [];
  const groups = question?.grading?.keyword_groups || [];
  const actHit =
    patterns.some((re) => re.test(transcript))
    || groups.some((group) => matched.has(group.source));
  (actHit ? covered : missed).push("화행");
  const register = question?.register || "polite";
  let politeHit = false;
  if (register === "casual") {
    politeHit = trimmed.length > 0 && !/(です|ます)/.test(transcript);
  } else if (register === "honorific") {
    politeHit = POLITE_STYLE.test(transcript) && HONORIFIC.test(transcript);
  } else {
    politeHit = POLITE_STYLE.test(transcript);
  }
  (politeHit ? covered : missed).push("대우");
  return { covered, missed };
}

function explainElements(question, transcript, matched) {
  const groups = question?.grading?.keyword_groups || [];
  const matchedSet = matched instanceof Set ? matched : new Set(matched || []);
  const topic = groups.length && groups.some((group) => matchedSet.has(group.source));
  const reason = /から|ので|ため|理由|好き|魅力|楽しんで|よい|よく/.test(transcript);
  const covered = [];
  const missed = [];
  (topic ? covered : missed).push("설명");
  (reason ? covered : missed).push("이유");
  return { covered, missed };
}

function part4Elements(question, transcript) {
  const guides = Array.isArray(question?.prompts)
    ? question.prompts.filter(Boolean)
    : (question?.segments || []).map((segment) => segment.guide).filter(Boolean);
  const asked = questionCount(transcript);
  const coveredCount = Math.min(guides.length, asked);
  return {
    covered: guides.slice(0, coveredCount),
    missed: guides.slice(coveredCount),
  };
}

function part5Elements(question, transcript, matched) {
  const covered = [];
  const missed = [];
  const panels = question?.panels || [];
  const groups = question?.grading?.keyword_groups || [];
  panels.forEach((panel, index) => {
    const own = [];
    if (groups.length <= panels.length) {
      if (groups[index]) own.push(groups[index].source);
    } else if (index < panels.length - 1) {
      if (groups[index]) own.push(groups[index].source);
    } else {
      for (let i = index; i < groups.length; i += 1) own.push(groups[i].source);
    }
    const label = panel.label || `${panel.index}컷`;
    (own.some((source) => matched.has(source)) ? covered : missed).push(label);
  });
  const steps = question?.connectors?.steps || [];
  steps.forEach((step, index) => {
    const options = step.options || [];
    const label = options[0]?.ja || `연결 ${index + 1}`;
    const hit = options.some((option) => textHits(transcript, option.ja))
      || textHits(transcript, label);
    (hit ? covered : missed).push(label);
  });
  return { covered, missed };
}

function part6Elements(transcript) {
  const hay = compact(transcript);
  const reasonCount = Math.max(countMarkers(transcript, REASON_MARKERS), reasonClauseCount(transcript));
  const conclusion = CONCLUSION_MARKERS.some((marker) => String(transcript || "").includes(marker))
    || /一長一短|総じて|結局/.test(hay)
    || (opinionCovered(transcript) && reasonCount >= 2 && hasSentenceEnding(transcript));
  const labels = ["주장", "이유 1", "이유 2", "결론"];
  const flags = [
    opinionCovered(transcript),
    reasonCount >= 1,
    reasonCount >= 2,
    conclusion,
  ];
  return {
    covered: labels.filter((_, index) => flags[index]),
    missed: labels.filter((_, index) => !flags[index]),
  };
}

const MIN_VALID_MORA = 4;

function collectQuestionTopicKinds(question) {
  const kinds = new Set();
  for (const group of question?.grading?.keyword_groups || []) {
    for (const matcher of group.matchers || []) {
      if (typeof matcher.kind === "string" && matcher.kind.startsWith("@")) {
        kinds.add(matcher.kind);
      }
    }
  }
  const prompt = questionPromptHay(question);
  if (/季節|好きな季/.test(prompt)) kinds.add("@season");
  if (questionExpectsResidence(question)) kinds.add("@residence");
  if (travelPlaceAnchorRequired(question)) {
    kinds.add("@experience");
  }
  if (frequentPlaceAnchorRequired(question)) kinds.add("@frequent-place");
  return kinds;
}

function collectTranscriptTopicKinds(transcript) {
  const kinds = new Set();
  const hay = compact(transcript);
  if (!hay) return kinds;
  if (hobbySlotHit(transcript, {}, { anchor: true })) kinds.add("@hobby");
  if (goalSlotHit(transcript, {}) || /つもり|ようと思|留学/.test(hay)) kinds.add("@goal");
  if (experienceSlotHit(transcript, {}, { anchor: true })) kinds.add("@experience");
  if (slotHits("@season", transcript, {})) kinds.add("@season");
  if (/に住|住んでい|住んでおり|暮らして|に暮ら/.test(hay)) kinds.add("@residence");
  if (placeNounHit(hay)) {
    if (/よく行|お気に入り|通っ|足を運/.test(hay)) kinds.add("@frequent-place");
    else if (/行ったこと|行きたい|旅行|観光/.test(hay)) kinds.add("@travel-place");
    else if (/会社|勤め|職場|オフィス|駅の近く|近くにあり/.test(hay)) kinds.add("@workplace-place");
    else kinds.add("@place");
  }
  return kinds;
}

function topicKindExpected(expected, foundKind) {
  if (expected.has(foundKind)) return true;
  if (foundKind === "@travel-place" && (expected.has("@place") || expected.has("@experience"))) return true;
  if (foundKind === "@experience" && expected.has("@place") && expected.has("@experience")) return true;
  if (foundKind === "@place" && (expected.has("@place") || expected.has("@frequent-place"))) return true;
  if (foundKind === "@workplace-place" && expected.has("@place")) return true;
  return false;
}

function hasForeignTopicAnchor(question, transcript, profile = null) {
  const expected = collectQuestionTopicKinds(question);
  const found = collectTranscriptTopicKinds(transcript);
  if (!found.size) return false;
  let unexpected = false;
  for (const kind of found) {
    if (!topicKindExpected(expected, kind)) unexpected = true;
  }
  if (!unexpected) return false;
  // A passing word (趣味, a season) only fails the answer when the rest
  // is not already on this question. One overlap is not on topic.
  if (isOnTopicProfile(profile)) return false;
  return true;
}

function sentenceCount(transcript) {
  const parts = String(transcript || "").split(/[。！？!?？?]/u).map((part) => part.trim()).filter(Boolean);
  return parts.length;
}

/** Right shape for the task: sentences, questions, or a complete reply. Not a keyword list. */
function taskShaped(question, transcript) {
  const text = String(transcript || "").trim();
  if (!text) return false;
  const mora = estimateMora(text);
  if (mora < 8) return false;
  const ended = hasSentenceEnding(text) || /[？?]/.test(text) || questionCount(text) > 0;
  if (!ended) return false;
  const task = question?.task;
  const subtype = question?.subtype;
  if (task === "situation" && subtype === "three-questions") {
    const need = Array.isArray(question?.prompts) ? question.prompts.length : 3;
    return questionCount(text) >= Math.max(2, need - 1);
  }
  if (task === "story") return sentenceCount(text) >= 2 && mora >= 16;
  if (task === "opinion") return sentenceCount(text) >= 2 || opinionCovered(text);
  if (task === "picture-fact" || task === "explain" || task === "intro") return true;
  if (task === "dialogue" || (task === "situation" && subtype === "speech-act")) return true;
  return mora >= 12;
}

export function assessValidity(
  question,
  transcript,
  keywords,
  elements,
  matchedSources,
  tokens = null,
  tokenize = null,
  signal = null,
) {
  const trimmed = String(transcript || "").trim();
  if (!trimmed) return "missing";
  if (isForeignScript(trimmed)) return "invalid";
  const anchored = hasTopicAnchor(question, transcript, tokens, tokenize);
  const profileTokens = tokens?.length
    ? tokens
    : (typeof tokenize === "function" ? tokenize(trimmed) : null);
  const profile = fieldProfile(question, trimmed, profileTokens);
  const onTopic = isOnTopicProfile(profile);
  const shaped = taskShaped(question, trimmed);
  // Question counting runs before the list check. An unpunctuated
  // three-question answer is questions, and still has to be on topic.
  if (
    question?.task === "situation"
    && question?.subtype === "three-questions"
    && questionCount(trimmed) > 0
    && anchored
  ) {
    return "ok";
  }
  if (signal?.delivery?.listLike) return "invalid";
  if (estimateMora(trimmed) < MIN_VALID_MORA && !anchored) return "invalid";
  if (!anchored) {
    if (hasForeignTopicAnchor(question, transcript, profile)) return "invalid";
    // Missing rubric words alone are not a failed task when the answer is
    // fluent, the right shape, and in this question's field.
    if (shaped && onTopic) return "uncertain";
    const task = question?.task;
    const softUncertain = task === "intro"
      || task === "opinion"
      || (task === "situation" && question?.subtype === "speech-act");
    return softUncertain ? "uncertain" : "invalid";
  }
  const matched = matchedSources instanceof Set ? matchedSources : new Set(matchedSources || []);
  const task = question?.task;
  const groups = question?.grading?.keyword_groups || [];
  let strict = "ok";
  if (task === "intro" || task === "opinion" || (task === "situation" && question?.subtype === "speech-act")) {
    strict = "ok";
  } else if (task === "picture-fact") {
    strict = groups.some((group) => matched.has(group.source)) ? "ok" : "invalid";
  } else if (task === "dialogue") {
    strict = elements.covered.includes("화행") ? "ok" : "invalid";
  } else if (task === "explain") {
    strict = elements.covered.includes("설명") ? "ok" : "invalid";
  } else if (task === "situation" && question?.subtype === "three-questions") {
    strict = questionCount(transcript) > 0 ? "ok" : "invalid";
  } else if (task === "story") {
    strict = storyPanelsCovered(question, matched) >= 2 ? "ok" : "invalid";
  }
  if (strict === "invalid" && shaped && onTopic) return "uncertain";
  return strict;
}

export function scoreElements(question, transcript, matchedSources) {
  const matched = matchedSources instanceof Set ? matchedSources : new Set(matchedSources || []);
  const task = question?.task;
  if (task === "intro") return introElements(question, transcript, matched);
  if (task === "picture-fact") return pictureFactElements(question, matched);
  if (task === "dialogue") return dialogueElements(question, transcript, matched);
  if (task === "explain") return explainElements(question, transcript, matched);
  if (task === "situation" && question?.subtype === "speech-act") return situationSpeechElements(question, transcript, matched);
  if (task === "situation" && question?.subtype === "three-questions") return part4Elements(question, transcript);
  if (task === "story") return part5Elements(question, transcript, matched);
  if (task === "opinion") return part6Elements(transcript);
  if (question?.part === 2) return part2Elements(question, matched);
  if (question?.part === 4) return part4Elements(question, transcript);
  if (question?.part === 5) return part5Elements(question, transcript, matched);
  if (question?.part === 6) return part6Elements(transcript);
  return { covered: [], missed: [] };
}

/** Version-1 part scores for tests that still need the old slice layout. */
export function gradeParts(attempt, tokenize = null) {
  const question = attempt?.question || {};
  const transcript = String(attempt?.transcript || "");
  const tokens = Array.isArray(attempt?.tokens) ? attempt.tokens : null;
  const keywords = matchKeywords(question, transcript, tokens, tokenize);
  const mora = estimateMora(transcript);
  const answerLimitSec = attempt?.answerLimitSec ?? question?.timing?.answer_sec;
  const amount = scoreAmount(mora, question?.grading?.syllables, answerLimitSec);
  const fluency = scoreFluency(attempt?.silence, attempt?.fillers);
  const completion = scoreCompletion(question, transcript, mora);
  const elements = scoreElements(question, transcript, keywords.matched);
  const pace = speechRate(mora, attempt?.elapsedMs);
  return {
    mora,
    pace,
    keywords,
    amount,
    fluency,
    completion,
    elements,
  };
}

function emptyAttemptScore(validity, warm) {
  return {
    mora: 0,
    pace: null,
    keywords: { points: 0, matched: [], missed: [], patternOk: false },
    elements: { covered: [], missed: [] },
    validity,
    task: 0,
    grammar: {
      points: 0,
      completion: 0,
      findings: 0,
      grammar_source: warm ? "kuromoji" : "endings",
      warning: null,
    },
    vocab: { points: 0, vocab_source: warm ? "kuromoji" : "surface" },
    fluency: 0,
    findings: [],
    level_cap: validity === "missing" ? 1 : 1,
    level_cap_reason: "validity",
  };
}

export function scoreAttemptV2(attempt, tokenize, analyzeJapanese) {
  const question = attempt?.question || {};
  const transcript = String(attempt?.transcript || "");
  const trimmed = transcript.trim();
  const warm = Boolean(tokenize) || Boolean(attempt?.tokens?.length);
  if (!trimmed) return { ...emptyAttemptScore("missing", warm), level_cap: 1 };
  if (isForeignScript(trimmed)) return emptyAttemptScore("invalid", warm);

  const callerTokens = Array.isArray(attempt?.tokens) && attempt.tokens.length ? attempt.tokens : null;
  const initialTokens = callerTokens
    || (typeof tokenize === "function" ? tokenize(trimmed) : null);
  const originalDelivery = analyzeDelivery(trimmed, initialTokens);
  const repaired = repairKanaTranscript(trimmed, initialTokens, tokenize);
  // Folded tokens replace the original only when the sentence is clearly speech.
  // A list that merely fragments into pieces keeps the original analysis.
  const useFolded = Boolean(repaired?.better);
  const text = trimmed;
  const tokens = useFolded ? repaired.tokens : initialTokens;
  let delivery = useFolded ? analyzeDelivery(text, tokens) : originalDelivery;
  const speechLike = Boolean(repaired?.predicateEachSentence && repaired?.predicateDense);
  if (repaired?.forceList || (originalDelivery.listLike && !speechLike)) {
    delivery = { ...delivery, listLike: true, factor: 0 };
  }
  // Keyword lemmas stay on the caller's tokens. Auto-tokenizing here made
  // conjugated standard answers outscore paraphrased advanced answers.
  // A kana repair is the exception: scoring uses the retokenized reading.
  const keywordTokens = useFolded ? tokens : callerTokens;
  let keywords = matchKeywords(question, text, keywordTokens, tokenize);
  if (delivery.listLike) {
    keywords = { ...keywords, points: 0 };
  }
  const elements = scoreElements(question, text, keywords.matched);
  let validity = assessValidity(
    question,
    text,
    keywords,
    elements,
    keywords.matched,
    keywordTokens,
    tokenize,
    { delivery },
  );
  const anchored = hasTopicAnchor(question, text, keywordTokens, tokenize);
  const roleplay = roleplayAdjustment(question, text);
  const deduped = dedupeUtterance(text);
  const dedupedTokens = deduped === text
    ? keywordTokens
    : (typeof tokenize === "function" ? tokenize(deduped) : null);
  const mora = estimateMora(deduped);
  const answerLimitSec = attempt?.answerLimitSec ?? question?.timing?.answer_sec;
  const syllables = question?.grading?.syllables;
  const elementPts = scoreElementPoints(elements);
  let taskPts = validity === "missing" || validity === "invalid" || delivery.listLike
    ? 0
    : clamp(keywords.points + elementPts, 0, 35);
  if (blocksTaskCredit(question, text)) taskPts = 0;
  const findings = warm && typeof analyzeJapanese === "function"
    ? analyzeJapanese(text, tokens?.length ? tokens : [])
    : [];
  const register = effectiveRegister(question);
  const statedRegister = question?.register || "polite";
  const grammarFindings = register !== statedRegister
    ? findings.filter((finding) => finding?.kind !== "politeness")
    : findings;
  const grammar = scoreGrammar({
    transcript: text,
    register,
    findings: grammarFindings,
    warm,
  });
  if (delivery.listLike) grammar.points = Math.min(grammar.points, 4);
  const vocab = scoreVocabulary({
    question,
    transcript: deduped,
    keywords,
    tokenize,
    tokens: dedupedTokens,
    warm,
  });
  let fluency = validity === "missing"
    ? 0
    : scoreFluencyV2({
      mora,
      syllables,
      answerLimitSec,
      elapsedMs: attempt?.elapsedMs,
      silence: attempt?.silence,
      fillers: attempt?.fillers,
      validity,
    });
  if (delivery.listLike) fluency = Math.min(fluency, 6);
  const pace = speechRate(mora, attempt?.elapsedMs);
  if (roleplay && validity !== "invalid" && validity !== "missing") validity = "uncertain";
  let levelCap = developmentCap(question, mora, delivery);
  let levelCapReason = levelCap ? "development" : null;
  if (roleplay && validity !== "invalid" && validity !== "missing" && (levelCap == null || levelCap > roleplay.levelCap)) {
    levelCap = roleplay.levelCap;
    levelCapReason = roleplay.reason;
  }
  // Missing the rubric keywords can be uncertain, but never Lv6–7.
  // The question band still caps one level lower, in applyLevelCaps.
  if (!anchored && validity === "uncertain" && (levelCap == null || levelCap > 5)) {
    levelCap = 5;
    levelCapReason = "validity_uncertain";
  }
  return {
    mora,
    pace,
    keywords,
    elements,
    validity,
    task: taskPts,
    grammar,
    vocab,
    fluency,
    findings,
    level_cap: levelCap,
    level_cap_reason: levelCapReason,
  };
}
