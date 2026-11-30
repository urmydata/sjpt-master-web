/**
 * Everyday semantic fields and per-question synonym clusters.
 * Rubric keywords still score a full task share. A cluster hit scores half.
 * A field hit can show the answer is on topic; it does not by itself score.
 * Nothing here is keyed by question id.
 */

/** Terms that are too common to count as a concept or a field. */
export const GENERIC_TERMS = new Set([
  "から", "ので", "ため", "です", "ます", "好き", "こと", "よく", "一番", "する", "ある", "いる",
  "毎日", "理由", "今", "本当", "少し", "思う", "考える", "いい", "とても", "最近",
]);

/** Same-meaning words for one rubric idea. Members expand that keyword group only. */
export const CLUSTERS = [
  ["パン", "ご飯", "ごはん", "味噌汁", "みそ汁", "朝食", "朝ごはん", "おにぎり", "果物", "ヨーグルト", "牛乳"],
  ["コーヒー", "紅茶", "牛乳", "飲み物", "ジュース"],
  ["アプリ", "文法", "文型", "単語", "復習", "字幕", "聞き取り", "ノート", "教科書", "テキスト", "勉強", "学習"],
  ["会話", "対話", "話し相手"],
  ["電車", "地下鉄", "列車"],
  ["バス", "自転車", "徒歩"],
  ["連絡", "メッセージ", "メール", "チャット", "電話"],
  ["ニュース", "情報", "天気予報", "記事", "報道"],
  ["音楽", "曲", "歌"],
  ["地図", "経路", "ナビ"],
  ["会費", "月額", "月会費", "入会金", "利用料金", "料金", "費用", "金額", "代金", "受講料"],
  ["トレーナー", "インストラクター", "指導", "プログラム", "トレーニング"],
  ["営業時間", "開店", "閉店", "開いて", "夜遅くまで"],
  ["駐車場", "駐車"],
  ["荷物", "かばん", "スーツケース"],
  ["重い", "重さ", "重すぎ", "重く"],
  ["超過", "オーバー", "制限", "上回"],
  ["図書館", "本棚", "閲覧"],
  ["ピクニック", "芝生", "シート", "お弁当", "弁当"],
  ["店内", "イートイン"],
  ["お願い", "いただきます"],
  ["咳", "せき", "喉"],
  ["熱", "熱っぽい", "だるい"],
  ["サイズ", "色違い", "試着", "予算"],
  ["残念", "ごめん", "ごめんなさい", "申し訳"],
  ["先約", "用事", "シフト"],
  ["次回", "別の日", "別の週末", "また今度"],
  ["賛成", "反対", "導入"],
  ["通勤時間", "移動", "通勤", "通学"],
  ["効率", "集中", "生産性"],
  ["コミュニケーション", "同僚", "チーム", "顔を合わせ"],
  ["一人暮らし", "親元", "実家"],
  ["自由", "自分の時間"],
  ["家事", "掃除", "片付け", "食事の準備"],
  ["生活費", "節約"],
  ["繋がり", "やり取り", "画面越し"],
  ["希薄", "すれ違い"],
  ["買い物", "スーパー", "食材"],
  ["家族", "家の人", "親子"],
  ["財布", "サイフ", "会計"],
  ["スマホ", "携帯", "決済"],
  ["安心", "ほっと"],
  ["カフェ", "喫茶", "喫茶店"],
  ["忘れる", "見当たら"],
  ["雨", "降り出し", "傘"],
  ["コンビニ", "近くの店"],
  ["寝坊", "目覚まし", "朝遅く"],
  ["急いで", "あわてて", "走る"],
  ["会社", "始業", "間に合"],
  ["プレゼント", "贈り物", "品"],
  ["おすすめ", "喜ばれ"],
  ["遅れる", "読み終える"],
  ["来週返す", "戻します", "お手元"],
  ["授業時間", "クラス", "レベル"],
  ["振り替え", "代わり"],
  ["食事", "朝ごはん", "朝食"],
  ["予約", "押さえ"],
  ["ホテル", "宿泊"],
  ["静か", "黙って"],
  ["学生", "若い人"],
  ["本", "読んで"],
  ["健康", "飲み物を減ら"],
  ["運動", "体をほぐ"],
  ["働く", "仕事", "事務", "オフィス"],
  ["勉強しています", "授業を受け"],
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
    "食材", "味", "甘い", "フルーツ", "牛乳",
  ],
  study: [
    "勉強", "学習", "文法", "文型", "単語", "復習", "字幕", "アプリ", "授業", "宿題", "教科書",
    "テキスト", "会話", "暗記", "ノート", "学校", "大学", "教室", "先生", "生徒", "学生", "本",
    "読む", "聞き取り", "ドラマ", "図書館", "試験", "クラス", "講座", "受講", "振り替え",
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
    "かばん", "重い", "重さ", "制限", "予約", "宿泊", "観光客", "上回",
  ],
  weather: [
    "天気", "雨", "晴れ", "雪", "暑い", "寒い", "季節", "春", "夏", "秋", "冬", "気温", "傘",
    "予報", "天気予報", "降り出し",
  ],
  family: ["家族", "父", "母", "兄", "姉", "弟", "妹", "子供", "親", "実家", "親子", "家の人", "親元"],
  media: [
    "連絡", "ニュース", "情報", "音楽", "メッセージ", "メール", "地図", "天気予報", "曲",
    "スマホ", "電話", "チャット", "記事", "報道", "携帯",
  ],
};

const clusterIndex = new Map();
for (const group of CLUSTERS) {
  for (const term of group) {
    if (!clusterIndex.has(term)) clusterIndex.set(term, new Set());
    const bucket = clusterIndex.get(term);
    for (const other of group) bucket.add(other);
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

function usable(term) {
  const word = compact(term);
  if ([...word].length < 2 || GENERIC_TERMS.has(word)) return "";
  return word;
}

/**
 * @param {{ source?: string, matchers?: object[] }[]} groups
 * @returns {{ source: string, terms: string[] }[]}
 */
export function conceptsForKeywordGroups(groups) {
  return (groups || []).map((group) => {
    const terms = new Set();
    for (const matcher of group.matchers || []) {
      const values = [];
      if (typeof matcher?.value === "string") values.push(matcher.value);
      if (Array.isArray(matcher?.examples)) values.push(...matcher.examples);
      for (const value of values) {
        const word = usable(value);
        if (!word) continue;
        const related = clusterIndex.get(word);
        if (!related) continue;
        for (const term of related) {
          const clean = usable(term);
          if (clean) terms.add(clean);
        }
      }
    }
    return { source: group.source, terms: [...terms] };
  });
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
    for (const matcher of group.matchers || []) {
      absorb(matcher?.value);
      for (const example of matcher?.examples || []) absorb(example);
    }
  }
  for (const concept of question?.grading?.concepts || []) {
    for (const term of concept?.terms || []) absorb(term);
  }
  return names;
}

function termHits(hay, tokens, term) {
  const word = usable(term);
  if (!word) return false;
  if (hay.includes(word)) return true;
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
    if (!concept?.source) continue;
    if ((concept.terms || []).some((term) => termHits(hay, tokens, term))) hit.add(concept.source);
  }
  return hit;
}

/**
 * How many content terms sit in this question's fields, and how many sit in some other field.
 * Kuromoji base forms count, and so does a literal field term of two characters or more.
 */
export function fieldProfile(question, transcript, tokens = null) {
  const hay = compact(transcript);
  const expected = questionDomains(question);
  const seen = new Set();
  let onCount = 0;
  let offCount = 0;
  const consider = (key) => {
    const word = compact(key);
    if (!word || word === "*" || seen.has(word)) return;
    const domains = TERM_DOMAINS.get(word);
    if (!domains) return;
    // One-character fields only count as a whole token, not as a substring.
    if ([...word].length < 2 && hay && !seen.has(word)) {
      const whole = (tokens || []).some((token) => token?.surface_form === word || token?.basic_form === word);
      if (!whole && hay !== word) return;
    }
    seen.add(word);
    let on = false;
    for (const name of domains) {
      if (expected.has(name)) on = true;
    }
    if (on) onCount += 1;
    else offCount += 1;
  };
  for (const term of TERM_DOMAINS.keys()) {
    if ([...term].length >= 2 && hay.includes(term)) consider(term);
  }
  for (const token of tokens || []) {
    consider(token?.basic_form);
    consider(token?.surface_form);
  }
  const conceptGroupsHit = matchingConceptSources(question, transcript, tokens).size;
  return { onCount, offCount, conceptGroupsHit };
}

/** True when the answer's field is this question's field, not a passing overlap. */
export function isOnTopicProfile(profile) {
  if (!profile) return false;
  const on = profile.onCount || 0;
  const off = profile.offCount || 0;
  const concepts = profile.conceptGroupsHit || 0;
  if (on < 1 && concepts < 1) return false;
  if (concepts < 1 && off >= 2 && off > on * 2) return false;
  return true;
}
