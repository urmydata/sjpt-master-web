/**
 * Keyword, mora, fluency, completion, and element scoring.
 * Agent B owns this file. The numeric weights live in grader.js.
 * See docs/CONTRACTS.md. Kuromoji tokens, when present, add lemma hits
 * on top of the stem and paraphrase rules. They never lower a hit.
 */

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
  ["好き", "好み", "好んで"],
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
];

const PLACE_NAMES = ["東京", "大阪", "京都", "北海道", "名古屋", "神戸", "福岡", "横浜", "沖縄", "ソウル", "釜山", "日本", "韓国"];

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
  let mora = 0;
  for (const ch of chars(compact(text))) {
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

export function textHits(transcript, synonym) {
  const hay = compact(transcript);
  if (!hay || !compact(synonym)) return false;
  return surfaceVariants(synonym).some((form) => form && hay.includes(form));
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

function examplesHit(transcript, examples) {
  return (examples || []).some((example) => textHits(transcript, example));
}

export function slotHits(kind, transcript, matcher = {}) {
  const hay = compact(transcript);
  if (!hay) return false;
  if (examplesHit(hay, matcher.examples)) return true;
  if (kind === "@place") {
    if (/[ァ-ヶー]{2,}/.test(hay)) return true;
    if (/[一-龯]{2,}(?:駅|市|区|町|村|県|道|府|空港|大学)/.test(hay)) return true;
    return PLACE_NAMES.some((name) => hay.includes(name));
  }
  if (kind === "@work") return /[ァ-ヶー]{2,}/.test(hay);
  if (kind === "@time" || kind === "@date") {
    return /[0-9０-９]+[時分年月日]/.test(hay) || /[一二三四五六七八九十百千]+[時分年月日]/.test(hay);
  }
  if (String(kind).startsWith("@")) return /[一-龯]{2,}|[ァ-ヶー]{2,}/.test(hay);
  return false;
}

const CONTENT_POS = new Set(["動詞", "形容詞", "名詞"]);

function contentLemmas(tokens) {
  const lemmas = new Set();
  for (const token of tokens || []) {
    const basic = token?.basic_form;
    if (!basic || basic === "*") continue;
    if (CONTENT_POS.has(token.pos)) lemmas.add(basic);
  }
  return lemmas;
}

function lemmaHits(synonym, transcriptTokens, synonymTokens) {
  if (!transcriptTokens?.length || !synonymTokens?.length) return false;
  const hay = contentLemmas(transcriptTokens);
  for (const lemma of contentLemmas(synonymTokens)) {
    if (hay.has(lemma)) return true;
  }
  const surfaces = new Set((transcriptTokens || []).map((token) => token.surface_form));
  for (const token of synonymTokens) {
    if (token?.basic_form && token.basic_form !== "*" && surfaces.has(token.surface_form) && CONTENT_POS.has(token.pos)) {
      return true;
    }
  }
  return false;
}

function matcherHits(transcript, matcher, tokens, tokenize) {
  if (!matcher || typeof matcher !== "object") return false;
  const kind = matcher.kind;
  if (kind === "text") {
    if (textHits(transcript, matcher.value)) return true;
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
export function matchKeywords(question, transcript, tokens = null, tokenize = null) {
  const groups = question?.grading?.keyword_groups || [];
  const alternatives = question?.grading?.patterns?.alternatives || [];
  const patternWeight = alternatives.length ? 8 : 0;
  const keywordWeight = 32 + (alternatives.length ? 0 : 8);
  const share = groups.length ? keywordWeight / groups.length : 0;
  const matched = [];
  const missed = [];
  let points = 0;
  for (const group of groups) {
    const hit = (group.matchers || []).some((matcher) => matcherHits(transcript, matcher, tokens, tokenize));
    if (hit) {
      matched.push(group.source);
      points += share;
    } else {
      missed.push(group.source);
    }
  }
  const patternOk = alternatives.some((alternative) => patternHits(transcript, alternative.regex));
  if (patternOk) points += patternWeight;
  return { points, matched, missed, patternOk };
}

export function scoreFluency(silence, fillers) {
  const pauses = Array.isArray(silence?.pauseMs) ? silence.pauseMs.length : 0;
  const fillerCount = Array.isArray(fillers) ? fillers.length : 0;
  const extraFillers = Math.max(0, fillerCount - 2);
  return clamp(15 - 3 * pauses - 2 * extraFillers, 0, 15);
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
const HONORIFIC = /ございます|いただけ|申し上げ|おります/;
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
  if (question?.task === "opinion" && ended && /ございます|いただけ|申し上げ/.test(trimmed)) score = 15;
  return clamp(score, 0, 15);
}

function questionCount(transcript) {
  const text = String(transcript || "").trim();
  if (!text) return 0;
  const chunks = text.split(/(?<=[。！？!?])/u);
  let count = 0;
  for (const chunk of chunks) {
    const body = chunk.replace(/[。！？!?\s]+$/gu, "").trim();
    if (!body) continue;
    if (/(?:ですか|ますか|でしょうか|か)$/u.test(body)) count += 1;
  }
  return count;
}

const REASON_MARKERS = ["まず", "第一", "第二", "次に", "また", "理由"];
const CONCLUSION_MARKERS = ["したがって", "だから", "結論"];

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
  if (textHits(transcript, "思います") || textHits(transcript, "考えます")) return true;
  return textHits(transcript, "賛成") || textHits(transcript, "反対");
}

function pictureFactElements(question, matched) {
  const groups = question?.grading?.keyword_groups || [];
  if (!groups.length) return { covered: [], missed: [] };
  const hit = groups.some((group) => matched.has(group.source));
  return hit ? { covered: ["사실"], missed: [] } : { covered: [], missed: ["사실"] };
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
    patterns.some((re) => re.test(transcript)) || groups.some((group) => matched.has(group.source));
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
  const topic = groups.length && groups.some((group) => matched.has(group.source));
  const reason = /から|ので|ため|理由/.test(transcript);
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
    const hit = options.some((option) => textHits(transcript, option.ja));
    (hit ? covered : missed).push(label);
  });
  return { covered, missed };
}

function part6Elements(transcript) {
  const labels = ["주장", "이유 1", "이유 2", "결론"];
  const flags = [
    opinionCovered(transcript),
    countMarkers(transcript, REASON_MARKERS) >= 1,
    countMarkers(transcript, REASON_MARKERS) >= 2,
    CONCLUSION_MARKERS.some((marker) => String(transcript || "").includes(marker)),
  ];
  return {
    covered: labels.filter((_, index) => flags[index]),
    missed: labels.filter((_, index) => !flags[index]),
  };
}

export function scoreElements(question, transcript, matchedSources) {
  const matched = matchedSources instanceof Set ? matchedSources : new Set(matchedSources || []);
  const task = question?.task;
  if (task === "picture-fact") return pictureFactElements(question, matched);
  if (task === "dialogue") return dialogueElements(question, transcript, matched);
  if (task === "explain") return explainElements(question, transcript, matched);
  if (task === "situation" && question?.subtype === "three-questions") return part4Elements(question, transcript);
  if (task === "story") return part5Elements(question, transcript, matched);
  if (task === "opinion") return part6Elements(transcript);
  if (question?.part === 2) return part2Elements(question, matched);
  if (question?.part === 4) return part4Elements(question, transcript);
  if (question?.part === 5) return part5Elements(question, transcript, matched);
  if (question?.part === 6) return part6Elements(transcript);
  return { covered: [], missed: [] };
}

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
