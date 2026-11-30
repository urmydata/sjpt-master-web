/**
 * Everyday semantic fields and per-question synonym clusters.
 * Rubric keywords still score a full task share. A cluster hit scores half.
 * Being on topic takes two situation-specific hits, and the on-topic
 * evidence has to outweigh other domains. Nothing here is keyed by question id.
 */

/** Terms that are too common to count as a concept or a field. */
export const GENERIC_TERMS = new Set([
  "から", "ので", "ため", "です", "ます", "好き", "こと", "よく", "一番", "する", "ある", "いる",
  "毎日", "理由", "今", "本当", "少し", "思う", "考える", "いい", "とても", "最近",
]);

/**
 * Task-wide words. They must not become a question's concepts: a price,
 * a feeling, or a clock word shows up in almost every answer of that task.
 */
export const GENERIC_CONCEPTS = new Set([
  "料金", "費用", "金額", "代金", "値段", "月額", "月会費", "会費", "入会金", "受講料",
  "利用料金", "参加費", "基本料", "月謝", "一泊", "いくら", "お金", "家賃", "管理費",
  "時給", "見積", "見積もり", "支払い", "払う",
  "安心", "ほっと", "嬉しい", "楽しい", "心配", "感謝", "お礼", "無事",
  "時間", "今日", "明日", "昨日", "来週", "先週", "朝", "夜", "いつ", "週末", "今週",
  "質問", "説明", "紹介", "方法", "影響", "問題", "比較", "変化", "必要", "可能",
]);

const PROMPT_STOP = new Set([
  ...GENERIC_TERMS,
  ...GENERIC_CONCEPTS,
  "最近", "社会", "自分", "人々", "場合", "現在", "今後", "将来", "一般", "具体",
  "賛成", "反対", "導入", "良い", "悪い", "大切", "皆", "私", "あなた", "登録",
  "利用", "確認", "普及", "増加", "減少", "生活", "仕事", "会社", "人", "方", "点",
  "中", "日", "時", "こと", "もの", "ため", "よう", "これ", "それ", "あれ",
]);

const ALLOWED_LATIN = new Set(["IT", "SNS", "AI", "QR", "SJPT"]);

/**
 * Tight synonym groups. `family` links groups that paraphrase one keyword
 * from different angles (food and drink, grammar and listening). A hit is
 * one group, so two price words are never two hits.
 * Terms are dictionary base forms. No phrase fragments.
 */
const CLUSTERS = [
  { id: "breakfast-food", family: "breakfast", terms: ["パン", "ご飯", "ごはん", "味噌汁", "みそ汁", "朝食", "朝ごはん", "おにぎり", "果物", "ヨーグルト"] },
  { id: "breakfast-drink", family: "breakfast", terms: ["コーヒー", "紅茶", "牛乳", "ジュース"] },
  { id: "study-grammar", family: "study", terms: ["文法", "文型", "単語"] },
  { id: "study-listen", family: "study", terms: ["字幕", "聞き取り"] },
  { id: "study-notes", family: "study", terms: ["ノート", "復習", "教科書", "テキスト"] },
  { id: "study-app", family: "study", terms: ["アプリ", "勉強", "学習", "授業"] },
  { id: "study-talk", family: "study", terms: ["会話", "対話"] },
  { id: "rail", terms: ["電車", "地下鉄", "列車"] },
  { id: "local-transport", terms: ["バス", "自転車", "徒歩"] },
  { id: "message", terms: ["連絡", "メッセージ", "メール", "チャット", "電話"] },
  { id: "news", terms: ["ニュース", "天気予報", "記事", "報道"] },
  { id: "music", terms: ["音楽", "曲", "歌"] },
  { id: "map", terms: ["地図", "経路", "ナビ"] },
  { id: "price", terms: ["会費", "月額", "月会費", "入会金", "利用料金", "料金", "費用", "金額", "代金", "受講料", "一泊", "参加費", "基本料", "月謝"] },
  { id: "trainer", terms: ["トレーナー", "インストラクター", "指導"] },
  { id: "hours", terms: ["営業時間", "開店", "閉店", "夜遅く"] },
  { id: "parking", terms: ["駐車場", "駐車"] },
  { id: "luggage", family: "luggage", terms: ["荷物", "かばん", "スーツケース"] },
  { id: "weight", family: "luggage", terms: ["重い", "重さ"] },
  { id: "overweight", family: "luggage", terms: ["超過", "オーバー", "制限", "上回る"] },
  { id: "library-place", family: "library", terms: ["図書館", "本棚", "書架"] },
  { id: "library-read", family: "library", terms: ["読書", "閲覧", "自習"] },
  { id: "library-quiet", family: "library", terms: ["静か"] },
  { id: "library-open", family: "library", terms: ["開く"] },
  { id: "picnic-place", family: "picnic", terms: ["ピクニック", "芝生", "シート"] },
  { id: "picnic-food", family: "picnic", terms: ["弁当", "お弁当", "食べ物"] },
  { id: "eat-in", family: "eat-in", terms: ["店内", "イートイン"] },
  { id: "seat", family: "eat-in", terms: ["テーブル", "空席"] },
  { id: "request", terms: ["お願い", "いただく"] },
  { id: "cough", terms: ["咳", "せき", "喉"] },
  { id: "fever", terms: ["熱", "だるい"] },
  { id: "size", terms: ["サイズ", "試着"] },
  { id: "apology", terms: ["残念", "ごめん", "ごめんなさい"] },
  { id: "prior", terms: ["先約", "用事", "シフト"] },
  { id: "next-time", terms: ["次回", "また今度"] },
  { id: "stance", terms: ["賛成", "反対", "導入"] },
  { id: "commute", terms: ["通勤時間", "移動", "通勤", "通学"] },
  { id: "focus", terms: ["効率", "集中", "生産性"] },
  { id: "team", terms: ["コミュニケーション", "同僚", "チーム"] },
  { id: "living", terms: ["一人暮らし", "親元", "実家"] },
  { id: "freedom", terms: ["自由"] },
  { id: "chores", terms: ["家事", "掃除", "片付け"] },
  { id: "budget", terms: ["生活費", "節約"] },
  { id: "online", terms: ["繋がり", "やり取り"] },
  { id: "shopping", terms: ["買い物", "スーパー", "食材"] },
  { id: "family", terms: ["家族", "親子"] },
  { id: "wallet", terms: ["財布", "サイフ", "会計"] },
  { id: "phone", terms: ["スマホ", "携帯"] },
  { id: "pay", terms: ["決済"] },
  { id: "cafe", terms: ["カフェ", "喫茶", "喫茶店"] },
  { id: "forget", terms: ["忘れる", "見当たる"] },
  { id: "rain", terms: ["雨", "降り出す", "傘"] },
  { id: "store", terms: ["コンビニ"] },
  { id: "oversleep", terms: ["寝坊", "目覚まし"] },
  { id: "rush", terms: ["急ぐ", "あわてる", "走る"] },
  { id: "office", terms: ["始業", "間に合う"] },
  { id: "gift", terms: ["プレゼント", "贈り物"] },
  { id: "recommend", terms: ["おすすめ"] },
  { id: "late", terms: ["遅れる"] },
  { id: "return", terms: ["返す", "戻す"] },
  { id: "class-level", family: "class", terms: ["授業時間", "クラス", "レベル"] },
  { id: "makeup", family: "class", terms: ["振り替え", "代わり"] },
  { id: "meal", terms: ["食事", "朝ごはん", "朝食"] },
  { id: "booking", terms: ["予約", "押さえる"] },
  { id: "lodging", terms: ["ホテル", "宿泊"] },
  { id: "student", terms: ["学生"] },
  { id: "health", terms: ["健康", "ほぐす"] },
  { id: "exercise", terms: ["運動", "ストレッチ", "ジョギング"] },
  { id: "work", terms: ["働く", "仕事", "事務", "オフィス"] },
  { id: "program", terms: ["プログラム", "トレーニング"] },
];

/**
 * Broad fields for "is this the same kind of thing?"
 * A passing word from another field does not dominate while this field is present.
 */
export const DOMAINS = {
  food: [
    "パン", "ご飯", "ごはん", "味噌汁", "みそ汁", "朝食", "朝ごはん", "おにぎり", "果物", "ヨーグルト",
    "牛乳", "コーヒー", "紅茶", "飲み物", "ジュース", "食べる", "食事", "料理", "弁当", "お弁当",
    "食堂", "レストラン", "カフェ", "喫茶", "喫茶店", "メニュー", "野菜", "肉", "魚", "ケーキ",
    "食材", "味", "甘い", "フルーツ", "食べ物",
  ],
  study: [
    "勉強", "学習", "文法", "文型", "単語", "復習", "字幕", "アプリ", "授業", "宿題", "教科書",
    "テキスト", "会話", "暗記", "ノート", "学校", "大学", "教室", "先生", "生徒", "学生", "本",
    "読む", "聞き取り", "ドラマ", "図書館", "試験", "クラス", "講座", "受講", "振り替え", "読書",
  ],
  transport: [
    "電車", "バス", "自転車", "地下鉄", "車", "歩く", "駅", "通勤", "通学", "タクシー", "飛行機",
    "新幹線", "乗る", "交通", "列車", "徒歩",
  ],
  shopping: [
    "買う", "サイズ", "値段", "予算", "試着", "レジ", "服", "ジャケット", "シャツ", "靴", "商品",
    "交換", "プレゼント", "贈り物", "会計", "スーパー", "コンビニ",
  ],
  money: [
    "料金", "会費", "月額", "月会費", "家賃", "お金", "支払い", "入会金", "費用", "値段", "給料",
    "金額", "受講料", "代金", "払う", "利用料金", "節約", "生活費",
  ],
  health: [
    "健康", "運動", "病院", "熱", "咳", "せき", "薬", "医者", "症状", "ジム", "トレーニング",
    "体", "痛い", "喉", "だるい", "ストレッチ", "トレーナー", "インストラクター", "指導",
  ],
  hobbies: [
    "趣味", "音楽", "映画", "読書", "スポーツ", "写真", "ゲーム", "ギター", "サッカー", "曲", "歌",
    "ピアノ", "散歩", "ジョギング",
  ],
  work: [
    "仕事", "会社", "勤務", "残業", "会議", "上司", "同僚", "給料", "在宅", "通勤", "働く",
    "オフィス", "事務", "効率", "チーム", "コミュニケーション", "生産性", "始業", "シフト",
  ],
  travel: [
    "旅行", "観光", "荷物", "空港", "ホテル", "切符", "パスポート", "スーツケース", "超過",
    "かばん", "重い", "重さ", "制限", "予約", "宿泊", "観光客", "上回る",
  ],
  weather: [
    "天気", "雨", "晴れ", "雪", "暑い", "寒い", "季節", "春", "夏", "秋", "冬", "気温", "傘",
    "予報", "天気予報", "降り出す",
  ],
  family: ["家族", "父", "母", "兄", "姉", "弟", "妹", "子供", "親", "実家", "親子", "親元"],
  media: [
    "連絡", "ニュース", "情報", "音楽", "メッセージ", "メール", "地図", "天気予報", "曲",
    "スマホ", "電話", "チャット", "記事", "報道", "携帯",
  ],
};

const clusterByTerm = new Map();
for (const cluster of CLUSTERS) {
  for (const term of cluster.terms) {
    if (!clusterByTerm.has(term)) clusterByTerm.set(term, cluster);
  }
}

const TERM_DOMAINS = new Map();
for (const [name, terms] of Object.entries(DOMAINS)) {
  for (const term of terms) {
    if (!TERM_DOMAINS.has(term)) TERM_DOMAINS.set(term, new Set());
    TERM_DOMAINS.get(term).add(name);
  }
}

function compact(text) {
  return String(text || "").replace(/\s+/g, "");
}

/**
 * @param {string} term
 * @returns {string} empty when the term can be stored as a concept
 */
export function conceptTermError(term) {
  const word = compact(term);
  if ([...word].length < 2) return "short";
  if (GENERIC_TERMS.has(word) || GENERIC_CONCEPTS.has(word)) return "generic";
  if (/[をにではがへのまで]/.test(word)) return "phrase";
  if (/(?:て|で|ず|たり|ながら|ます|ました|って|たく|たい)$/.test(word)) return "fragment";
  return "";
}

function usable(term) {
  const word = compact(term);
  if (conceptTermError(word)) return "";
  return word;
}

function matcherValues(group) {
  const values = [];
  for (const matcher of group?.matchers || []) {
    if (typeof matcher?.value === "string") values.push(matcher.value);
    if (Array.isArray(matcher?.examples)) values.push(...matcher.examples);
  }
  return values;
}

function familiesForGroup(group) {
  const families = new Set();
  for (const value of matcherValues(group)) {
    const cluster = clusterByTerm.get(compact(value));
    if (!cluster) continue;
    families.add(cluster.family || cluster.id);
  }
  return families;
}

/**
 * @param {{ source?: string, matchers?: object[] }[]} groups
 * @returns {{ source: string, terms: string[] }[]}
 */
export function conceptsForKeywordGroups(groups) {
  return (groups || []).map((group) => {
    const families = familiesForGroup(group);
    const terms = new Set();
    for (const cluster of CLUSTERS) {
      const key = cluster.family || cluster.id;
      if (!families.has(key)) continue;
      for (const term of cluster.terms) {
        const clean = usable(term);
        if (clean) terms.add(clean);
      }
    }
    return { source: group.source || "", terms: [...terms] };
  });
}

/** Kanji, katakana, and allowed Latin nouns in a prompt. */
export function promptNouns(text) {
  const raw = String(text || "");
  const nouns = [];
  for (const word of raw.match(/[A-Za-z]{2,}|[ァ-ヶー]{2,}|[\u4e00-\u9fff]{2,}/g) || []) {
    if (PROMPT_STOP.has(word) || conceptTermError(word)) continue;
    if (/^[A-Za-z]+$/.test(word) && !ALLOWED_LATIN.has(word)) continue;
    nouns.push(word);
  }
  return [...new Set(nouns)];
}

/**
 * Keyword concepts, plus one concept per prompt noun that the keywords do not already name.
 * @param {object} question
 */
export function conceptsForQuestion(question) {
  const groups = question?.grading?.keyword_groups || [];
  const base = conceptsForKeywordGroups(groups);
  const known = new Set(base.flatMap((concept) => concept.terms));
  const prompt = question?.question?.ja_tts || String(question?.question?.ja || "").replace(/\s+/g, "");
  const extras = [];
  for (const noun of promptNouns(prompt)) {
    if (known.has(noun)) continue;
    extras.push({ source: `prompt:${noun}`, terms: [noun] });
    known.add(noun);
  }
  return [...base, ...extras];
}

/** Drop prompt nouns that show up on too many questions to identify one situation. */
export function pruneCommonPromptConcepts(questions, maxQuestions = 2) {
  const counts = new Map();
  for (const question of questions || []) {
    for (const concept of question?.grading?.concepts || []) {
      if (!String(concept.source || "").startsWith("prompt:")) continue;
      const noun = concept.terms?.[0];
      if (!noun) continue;
      counts.set(noun, (counts.get(noun) || 0) + 1);
    }
  }
  for (const question of questions || []) {
    if (!question?.grading?.concepts) continue;
    question.grading.concepts = question.grading.concepts.filter((concept) => {
      if (!String(concept.source || "").startsWith("prompt:")) return true;
      return (counts.get(concept.terms?.[0]) || 0) <= maxQuestions;
    });
  }
}

export function questionDomains(question) {
  const names = new Set();
  const absorb = (value) => {
    const word = compact(value);
    const found = TERM_DOMAINS.get(word);
    if (!found) return;
    for (const name of found) names.add(name);
  };
  for (const group of question?.grading?.keyword_groups || []) {
    for (const value of matcherValues(group)) absorb(value);
  }
  for (const concept of question?.grading?.concepts || []) {
    for (const term of concept?.terms || []) absorb(term);
  }
  return names;
}

function termHits(hay, tokens, term) {
  const word = compact(term);
  if (!word || GENERIC_TERMS.has(word) || GENERIC_CONCEPTS.has(word)) return false;
  if ([...word].length >= 2 && hay.includes(word)) return true;
  for (const token of tokens || []) {
    if (token?.surface_form === word || token?.basic_form === word) return true;
  }
  return false;
}

/** Sources whose synonym cluster appears in the answer. */
export function matchingConceptSources(question, transcript, tokens = null) {
  const hay = compact(transcript);
  const hit = new Set();
  if (!hay) return hit;
  for (const concept of question?.grading?.concepts || []) {
    if (!concept?.source || String(concept.source).startsWith("prompt:")) continue;
    if ((concept.terms || []).some((term) => termHits(hay, tokens, term))) hit.add(concept.source);
  }
  return hit;
}

/**
 * Distinct situation-specific hits. One cluster is one hit, and each prompt
 * noun is its own hit. Generic prices and feelings are not hits.
 */
export function specificHitIds(question, transcript, tokens = null) {
  const hay = compact(transcript);
  const ids = new Set();
  if (!hay) return ids;
  for (const concept of question?.grading?.concepts || []) {
    for (const term of concept?.terms || []) {
      if (!termHits(hay, tokens, term)) continue;
      const cluster = clusterByTerm.get(compact(term));
      ids.add(cluster?.id || concept.source);
    }
  }
  return ids;
}

/**
 * How many content terms sit in this question's fields, and how many sit in some other field.
 * Kuromoji base forms count, and so does a literal field term of two characters or more.
 * `specificHits` counts concept clusters and prompt nouns, not generic prices.
 */
export function fieldProfile(question, transcript, tokens = null) {
  const hay = compact(transcript);
  const expected = questionDomains(question);
  const seen = new Set();
  let domainOn = 0;
  let domainOff = 0;
  const consider = (key) => {
    const word = compact(key);
    if (!word || word === "*" || seen.has(word)) return;
    const domains = TERM_DOMAINS.get(word);
    if (!domains) return;
    if ([...word].length < 2) {
      const whole = (tokens || []).some((token) => token?.surface_form === word || token?.basic_form === word);
      if (!whole && hay !== word) return;
    }
    seen.add(word);
    let on = false;
    for (const name of domains) {
      if (expected.has(name)) on = true;
    }
    if (on) domainOn += 1;
    else domainOff += 1;
  };
  for (const term of TERM_DOMAINS.keys()) {
    if ([...term].length >= 2 && hay.includes(term)) consider(term);
  }
  for (const token of tokens || []) {
    consider(token?.basic_form);
    consider(token?.surface_form);
  }
  const specific = specificHitIds(question, transcript, tokens);
  const conceptGroupsHit = matchingConceptSources(question, transcript, tokens).size;
  return {
    onCount: domainOn + specific.size,
    offCount: domainOff,
    specificHits: specific.size,
    conceptGroupsHit,
    domainOn,
    domainOff,
  };
}

/**
 * On topic only with two situation-specific hits, and only when those hits
 * are not outnumbered by other domains. One hit never carries a wrong topic.
 */
export function isOnTopicProfile(profile) {
  if (!profile) return false;
  if ((profile.specificHits || 0) < 2) return false;
  if ((profile.onCount || 0) < (profile.offCount || 0)) return false;
  return true;
}
