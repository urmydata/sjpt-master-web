/**
 * Linguistic signals for the rules grader.
 * Keyword credit, grammar, and fluency are gated on real clauses.
 * Task credit follows the question's function (refusal, reason, stance,
 * asked category), not the wording of one model answer.
 * Kuromoji readings fold katakana to hiragana so STT kana matches kanji.
 */

const readingCaches = new WeakMap();

const TOPIC_STOP = new Set([
  "何", "誰", "どこ", "いつ", "どう", "なぜ", "どれ", "どの", "どんな", "こと", "もの", "もん",
  "ほう", "方", "ため", "よう", "時", "とき", "中", "後", "前", "人", "方々", "場合", "点",
  "私", "あなた", "これ", "それ", "あれ", "ここ", "そこ", "企業", "最近", "今", "今日",
  "一番", "よく", "普段", "大体", "だいたい", "紹介", "説明", "質問", "回答", "意見",
  "時間", "社会", "毎日", "自分", "皆", "みんな", "人間", "日", "年", "話", "問題",
  "必要", "関係", "使用", "利用", "最近", "今", "場合", "好き", "理由", "本当", "少し",
]);

const REFUSE_RE = /残念|できませ|できない|できなく|無理|難し|厳し|先約|都合|予定が|用事|行けない|行かない|参加でき|また今度|またの機会|別の日|お断り|辞退|今回は|難しい|行けません|行きません/;
const GENERIC_PREDICATES = new Set(["ある", "いる", "好き", "好く", "見る", "だ", "です", "である"]);
const QUESTION_DISCOURSE = new Set(["きっかけ", "方法", "順番", "やり方", "仕方", "原因", "目的", "意味", "違い"]);
const ACT_NOUNS = new Set(["予約", "変更", "時間", "電話", "お願い", "確認", "人数", "名前", "今日", "本日", "明日", "昨日", "調整", "キャンセル"]);
const ACCEPT_RE = /いいですね|いいね|いいよ|ぜひ|行きましょう|行きましょ|行こう|行こ[^う]|喜んで|もちろん|承知|了解|かしこまり|楽しみにして|参加します|お受け|構いません|大丈夫|うん|オッケー|OK|手伝います|手伝える|助けます/;
const LIGHT_VERBS = new Set([
  "する", "やる", "ある", "いる", "なる", "いう", "言う", "思う", "考える", "教える",
  "できる", "いく", "くる", "くださる", "しまう", "おく", "みる", "れる", "られる",
]);
const COPULA_LEMMAS = new Set(["です", "だ", "である"]);
const LOOSE_KANA = { ゃ: "や", ゅ: "ゆ", ょ: "よ", ぁ: "あ", ぃ: "い", ぅ: "う", ぇ: "え", ぉ: "お", っ: "つ", ゎ: "わ" };

export function kataToHira(text) {
  let out = "";
  for (const ch of String(text || "")) {
    const code = ch.codePointAt(0);
    if (code >= 0x30A1 && code <= 0x30F6) out += String.fromCodePoint(code - 0x60);
    else out += ch;
  }
  return out;
}

function compact(text) {
  return String(text || "").replace(/\s+/g, "");
}

function tokenReading(token) {
  const reading = token?.reading;
  if (reading && reading !== "*") return reading;
  const pron = token?.pronunciation;
  if (pron && pron !== "*") return pron;
  return token?.surface_form || "";
}

function readingOf(text, tokenize) {
  let cache = readingCaches.get(tokenize);
  if (!cache) {
    cache = new Map();
    readingCaches.set(tokenize, cache);
  }
  const key = String(text || "");
  if (cache.has(key)) return cache.get(key);
  let value = "";
  try {
    const tokens = tokenize(key) || [];
    value = kataToHira(tokens.filter((token) => token?.pos !== "記号").map(tokenReading).join(""));
  } catch {
    value = "";
  }
  if (!value) value = kataToHira(compact(key));
  cache.set(key, value);
  return value;
}

function loosenKana(text) {
  return kataToHira(String(text || "")).replace(/[ゃゅょぁぃぅぇぉっゎ]/g, (ch) => LOOSE_KANA[ch] || ch);
}

function katakanaShare(text) {
  let kata = 0;
  let other = 0;
  for (const ch of String(text || "")) {
    const code = ch.codePointAt(0);
    if (code >= 0x30A0 && code <= 0x30FF) kata += 1;
    else if ((code >= 0x3040 && code <= 0x309F) || (code >= 0x4E00 && code <= 0x9FFF)) other += 1;
  }
  const total = kata + other;
  return total ? kata / total : 0;
}

/** True when `synonym` matches the transcript on the surface or on a kuromoji reading. */
export function readingHit(transcript, synonym, tokenize) {
  const hay = kataToHira(compact(transcript));
  const needle = kataToHira(compact(synonym));
  if ([...needle].length >= 2 && /^[ぁ-んー]+$/.test(needle) && hay.includes(needle)) return true;
  const kataHeavy = katakanaShare(transcript) >= 0.75;
  if (kataHeavy) {
    const looseNeedle = loosenKana(needle);
    if ([...looseNeedle].length >= 2 && /^[ぁ-んー]+$/.test(looseNeedle) && loosenKana(hay).includes(looseNeedle)) return true;
  }
  if (typeof tokenize !== "function") return false;
  const synReading = readingOf(synonym, tokenize);
  if ([...synReading].length < 2) return false;
  if (!/[\u3040-\u30ff]/.test(synReading) && synReading === needle) return false;
  if (hay.includes(synReading)) return true;
  if (kataHeavy && loosenKana(hay).includes(loosenKana(synReading))) return true;
  const spoken = readingOf(transcript, tokenize);
  if (spoken && spoken.includes(synReading)) return true;
  return Boolean(kataHeavy && spoken && loosenKana(spoken).includes(loosenKana(synReading)));
}

export function isForeignScript(text) {
  const raw = String(text || "");
  if (!raw.trim()) return false;
  let japanese = 0;
  let hangul = 0;
  let latin = 0;
  for (const ch of raw) {
    const code = ch.codePointAt(0);
    if ((code >= 0x3040 && code <= 0x30ff) || (code >= 0x4e00 && code <= 0x9fff)) japanese += 1;
    else if (code >= 0xac00 && code <= 0xd7a3) hangul += 1;
    else if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) latin += 1;
  }
  if (japanese === 0 && (hangul > 0 || latin >= 8)) return true;
  const denom = japanese + hangul;
  if (hangul >= 4 && denom > 0 && hangul / denom >= 0.34) return true;
  return false;
}

function isPredicateToken(token) {
  if (!token) return false;
  if (token.pos === "動詞" && token.pos_detail_1 === "自立") return true;
  if (token.pos === "形容詞" && token.pos_detail_1 === "自立") return true;
  if (token.pos === "助動詞" && (token.basic_form === "です" || token.basic_form === "だ")) return true;
  return false;
}

function isNominalToken(token) {
  if (!token || token.pos !== "名詞") return false;
  if (token.pos_detail_1 === "非自立" || token.pos_detail_1 === "接尾") return false;
  return true;
}

function isCaseParticleToken(token) {
  return token?.pos === "助詞" && /は|が|を|に|で|へ|と|も|から|の/.test(token.surface_form || "");
}

/** は・が・を・に・で・へ as their own particle. `です` is a copula, not a case particle. */
function isBindingParticleToken(token) {
  return token?.pos === "助詞" && /^(?:は|が|を|に|で|へ)$/.test(token.surface_form || "");
}

function spaceChunks(text) {
  return String(text || "").trim().split(/[\s\u3000]+/u).map((part) => part.trim()).filter(Boolean);
}

function chunkKey(chunk) {
  return kataToHira(compact(chunk)).replace(/[。！？!?、，,\.]+/g, "");
}

function lemmaOf(token) {
  const basic = token?.basic_form;
  if (basic && basic !== "*") return basic;
  return token?.surface_form || "";
}

function isLexicalPredicate(token) {
  if (!token) return false;
  if (token.pos === "形容詞" && token.pos_detail_1 === "自立") return true;
  if (token.pos === "動詞" && token.pos_detail_1 === "自立") return !COPULA_LEMMAS.has(lemmaOf(token));
  return false;
}

function isCopulaToken(token) {
  if (!token) return false;
  if (token.pos === "助動詞" && COPULA_LEMMAS.has(token.basic_form)) return true;
  if (token.pos === "動詞" && COPULA_LEMMAS.has(lemmaOf(token))) return true;
  return false;
}

function contentNounTokens(group) {
  return (group || []).filter((token) => (
    token?.pos === "名詞"
    && token.pos_detail_1 !== "非自立"
    && token.pos_detail_1 !== "接尾"
    && token.pos_detail_1 !== "代名詞"
    && token.pos_detail_1 !== "数"
  ));
}

function splitTokenClauses(tokens, { keepSpaces = false } = {}) {
  const groups = [];
  let current = [];
  const flush = () => {
    if (current.length) groups.push(current);
    current = [];
  };
  for (const token of tokens || []) {
    const surface = token?.surface_form || "";
    const blank = token?.pos === "記号" && (token.pos_detail_1 === "空白" || !surface.trim());
    const punct = token?.pos === "記号" && /[。！？!?]/.test(surface);
    if (punct) {
      if (/[？?]/.test(surface)) current.question = true;
      flush();
      continue;
    }
    if (blank) {
      if (keepSpaces) continue;
      const done = current.some((item) => isLexicalPredicate(item) || isCopulaToken(item));
      const bare = current.length > 0 && current.every((item) => item?.pos === "名詞" || item?.pos === "接頭詞");
      if (done || bare) flush();
      continue;
    }
    current.push(token);
  }
  flush();
  return groups;
}

/** Unpunctuated speech with particles is one utterance, not a word list. */
function isUnpunctuatedProse(tokens) {
  const punct = (tokens || []).filter((token) => /[。！？!?]/.test(token?.surface_form || "")).length;
  if (punct > 0) return false;
  const particles = (tokens || []).some(isBindingParticleToken);
  const pred = (tokens || []).some((token) => isLexicalPredicate(token) || isCopulaToken(token));
  return particles && pred;
}

function classifyClause(group) {
  const nouns = contentNounTokens(group);
  const lexical = group.some(isLexicalPredicate);
  const copula = group.some(isCopulaToken);
  const binding = group.some(isBindingParticleToken);
  const nounKey = kataToHira(nouns.map((token) => token.surface_form || "").join("+"));
  const text = group.map((token) => token?.surface_form || "").join("");
  const asks = Boolean(group.question)
    || /[？?]$/.test(text)
    || /(?:ですか|ますか|でしょうか|のか|かな|って|なの|んだ|の)$/.test(text);
  const predicates = group
    .filter((token) => isLexicalPredicate(token) || isCopulaToken(token))
    .map((token) => lemmaOf(token));
  let kind = "other";
  if (lexical || asks) kind = "substantive";
  else if (copula && nouns.length && binding) kind = "copulaFull";
  else if (copula && nouns.length) kind = "copulaThin";
  else if (nouns.length) kind = "bare";
  return {
    kind,
    nounKey,
    text,
    nouns: nouns.map((token) => token.surface_form || "").filter(Boolean),
    predicates,
    short: [...text].length <= 16 && nouns.length <= 2,
  };
}

function isMinimalGenericClause(clause) {
  if (!clause?.short) return false;
  if (clause.kind === "bare" || clause.kind === "copulaThin") return true;
  const preds = clause.predicates || [];
  if (!preds.length) return false;
  return preds.every((lemma) => GENERIC_PREDICATES.has(lemma));
}

/**
 * Keyword dumps are not real answers: repeated noun+copula clauses,
 * a run of bare keywords, or one real clause followed by keyword-only clauses.
 * One copula sentence ("図書館です", "ここは図書館です") is a sentence.
 */
export function analyzeDelivery(transcript, tokens) {
  const chunks = spaceChunks(transcript);
  const repeated = (() => {
    const counts = new Map();
    for (const chunk of chunks) {
      const key = chunkKey(chunk);
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    let extra = 0;
    for (const count of counts.values()) if (count > 1) extra += count - 1;
    return chunks.length > 0 && extra / chunks.length >= 0.3;
  })();

  let boundClauses = 0;
  let predicateCount = 0;
  let particleCount = 0;
  let contentCount = 0;
  let nounChunks = 0;
  let caseChunks = 0;
  let substantive = 0;
  let copulaThin = 0;
  let copulaFull = 0;
  let bare = 0;
  let clauseCount = 0;

  if (tokens?.length) {
    const prose = isUnpunctuatedProse(tokens);
    const clauses = splitTokenClauses(tokens, { keepSpaces: prose }).map(classifyClause).filter((clause) => clause.kind !== "other" || clause.text);
    const meaningful = clauses.filter((clause) => clause.kind !== "other");
    clauseCount = meaningful.length;
    const thinKeys = [];
    const bareKeys = [];
    const subKeys = new Set();
    for (const clause of meaningful) {
      if (clause.kind === "substantive") {
        substantive += 1;
        subKeys.add(clause.nounKey || clause.text);
      } else if (clause.kind === "copulaThin") {
        copulaThin += 1;
        if (clause.nounKey) thinKeys.push(clause.nounKey);
      } else if (clause.kind === "copulaFull") copulaFull += 1;
      else if (clause.kind === "bare") {
        bare += 1;
        if (clause.nounKey) bareKeys.push(clause.nounKey);
      }
    }
    const repeatedThin = thinKeys.length >= 2 && new Set(thinKeys).size < thinKeys.length;
    const thinDump = copulaThin >= 2 && subKeys.size <= 1 && (repeatedThin || copulaThin >= 3 || bare >= 1);
    const bareDump = bare >= 3 || (bare >= 2 && subKeys.size <= 1 && (copulaThin >= 1 || substantive >= 1));
    const grouped = [[]];
    for (const token of tokens) {
      const blank = token?.pos === "記号" && (token.pos_detail_1 === "空白" || !String(token.surface_form || "").trim());
      if (blank) {
        if (grouped.at(-1).length) grouped.push([]);
        continue;
      }
      grouped.at(-1).push(token);
    }
    for (const group of grouped) {
      if (!group.length) continue;
      const pred = group.some(isPredicateToken);
      const nom = group.some(isNominalToken);
      if (pred && nom) boundClauses += 1;
      if (group.some(isBindingParticleToken)) caseChunks += 1;
      if (group.some(isNominalToken)) nounChunks += 1;
    }
    for (const token of tokens) {
      if (token?.pos === "記号") continue;
      if (isPredicateToken(token)) predicateCount += 1;
      if (isCaseParticleToken(token)) particleCount += 1;
      if (token.pos === "名詞" || token.pos === "動詞" || token.pos === "形容詞") contentCount += 1;
    }
    const spaceSeparatedList = !prose
      && chunks.length >= 3
      && boundClauses === 0
      && nounChunks >= 2
      && caseChunks === 0
      && (repeated || chunks.length >= 3);
    const connective = /そして|でも|しかし|まず|それから|だから/.test(String(transcript || ""));
    const minimal = meaningful.filter(isMinimalGenericClause);
    const variedList = !prose
      && meaningful.length >= 4
      && minimal.length >= 4
      && minimal.length === meaningful.length
      && !connective
      && !hasReason(transcript, tokens);
    const listLike = Boolean(spaceSeparatedList || thinDump || bareDump || variedList);
    const particleRatio = particleCount / Math.max(1, particleCount + contentCount);
    return {
      listLike,
      factor: listLike ? 0 : 1,
      boundClauses,
      predicateCount,
      particleRatio,
      chunks: chunks.length,
      nounChunks,
      caseChunks,
      substantive: subKeys.size,
      copulaThin,
      copulaFull,
      bare,
      clauses: clauseCount,
      unpunctuated: prose,
    };
  }

  for (const chunk of chunks) {
    const body = compact(chunk);
    const pred = /(?:です|ます|だ|た|ない|ません|でしょう|う|よう)$/.test(body) || /です|ます|ない|た/.test(body);
    const nom = /[一-龯ァ-ヴー]{1,}|[ぁ-ん]{3,}/.test(body);
    if (pred && nom && /[はがをにでへとのも]/.test(body)) boundClauses += 1;
    else if (/[一-龯ァ-ヴー]{2,}です|[ぁ-ん]{3,}です/.test(body)) boundClauses += 1;
    if (/[はがをにでへ]/.test(body.replace(/です|でしょう|でした/g, ""))) caseChunks += 1;
    if (/[一-龯ァ-ヴー]{1,}/.test(body) && !/^(?:です|ます|だ)$/.test(body)) nounChunks += 1;
    if (pred) predicateCount += 1;
  }
  particleCount = caseChunks;
  contentCount = Math.max(nounChunks, chunks.length);
  const particleRatio = particleCount / Math.max(1, particleCount + contentCount);
  const listLike = chunks.length >= 3
    && boundClauses === 0
    && nounChunks >= 2
    && caseChunks === 0
    && (repeated || chunks.length >= 3);
  return {
    listLike,
    factor: listLike ? 0 : 1,
    boundClauses,
    predicateCount,
    particleRatio,
    chunks: chunks.length,
    nounChunks,
    caseChunks,
    substantive: boundClauses,
    copulaThin: 0,
    copulaFull: 0,
    bare: 0,
    clauses: chunks.length,
    unpunctuated: !/[。！？!?]/.test(String(transcript || "")) && boundClauses > 0,
  };
}

export function dedupeUtterance(text) {
  const raw = String(text || "");
  const parts = raw.split(/(?<=[。！？!?])/u);
  const seen = new Set();
  const kept = [];
  for (const part of parts) {
    const key = kataToHira(compact(part)).replace(/[。！？!?、，,\.\s]/g, "");
    if (!key) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(part.trim());
  }
  const joined = kept.join("");
  return joined || raw.trim();
}

export function developmentCap(question, uniqueMora) {
  const min = Number(question?.grading?.syllables?.min) || 0;
  if (min < 24) return null;
  const ratio = (Number(uniqueMora) || 0) / min;
  if (ratio >= 0.9) return null;
  if (ratio >= 0.6) return 7;
  if (ratio >= 0.4) return 4;
  return 3;
}

const QUESTION_LEVEL_CAP = { 초급: 4, 중급: 8, 상급: 10 };

export function questionLevelCap(question) {
  return QUESTION_LEVEL_CAP[question?.level] || null;
}

export function effectiveRegister(question) {
  const stated = question?.register || "polite";
  if (stated === "casual" || stated === "honorific") return stated;
  const title = `${question?.title || ""} ${question?.interlocutor || ""}`;
  const category = `${question?.category || ""}`;
  if (question?.task === "situation" && /거절/.test(category) && /친구/.test(title)) return "casual";
  const ja = question?.question?.ja || "";
  if (/ない？|ようよ|だよ|じゃん|かな？/.test(ja)) return "casual";
  return stated;
}

function topicTerms(question, tokenize) {
  const ja = question?.question?.ja || "";
  if (!ja || typeof tokenize !== "function") {
    return [...ja.matchAll(/[一-龯ァ-ヴー]{2,}/g)].map((match) => match[0]).filter((term) => !TOPIC_STOP.has(term));
  }
  const tokens = tokenize(ja) || [];
  const terms = [];
  let buf = "";
  const flush = () => {
    if ([...buf].length >= 2 && !TOPIC_STOP.has(buf)) terms.push(buf);
    buf = "";
  };
  for (const token of tokens) {
    const surface = token?.surface_form || "";
    const basic = token?.basic_form && token.basic_form !== "*" ? token.basic_form : surface;
    const stop = TOPIC_STOP.has(surface) || TOPIC_STOP.has(basic);
    const nounish = token?.pos === "名詞"
      && token.pos_detail_1 !== "代名詞"
      && token.pos_detail_1 !== "数"
      && token.pos_detail_1 !== "非自立";
    if (nounish) {
      buf += surface;
      if ([...surface].length >= 2 && !stop) terms.push(surface);
    } else flush();
  }
  flush();
  return [...new Set(terms)];
}

function hasTerm(transcript, term, tokenize) {
  if (!term) return false;
  if ([...term].length === 1) {
    if (typeof tokenize !== "function") return false;
    return (tokenize(transcript) || []).some((token) => token?.surface_form === term || token?.basic_form === term);
  }
  const flat = compact(transcript);
  if (String(transcript || "").includes(term) || flat.includes(term)) return true;
  const needle = kataToHira(term);
  if ([...needle].length < 3 && typeof tokenize === "function") {
    return (tokenize(transcript) || []).some((token) => {
      const surface = kataToHira(token?.surface_form || "");
      const reading = token?.reading && token.reading !== "*" ? kataToHira(token.reading) : "";
      return surface === needle || reading === needle;
    });
  }
  return readingHit(transcript, term, tokenize);
}

const TE_AUX = new Set(["いる", "ある", "いく", "くる", "しまう", "おく", "みる", "くださる", "ちゃう", "じゃう"]);

export function hasReason(text, tokens) {
  if (/から|ので|ため|のに|けど|けれど|くら|したがって|よって|そのため/.test(String(text || ""))) return true;
  const list = tokens || [];
  return list.some((token, index) => {
    if (token?.pos !== "助詞" || token.pos_detail_1 !== "接続助詞") return false;
    const surface = token.surface_form || "";
    if (/から|ので|けど|のに/.test(surface)) return true;
    if (surface !== "て" && surface !== "で") return false;
    const next = list[index + 1];
    const nextLemma = next?.basic_form && next.basic_form !== "*" ? next.basic_form : next?.surface_form;
    return !TE_AUX.has(nextLemma || "");
  });
}

function actSignals(text) {
  const body = String(text || "").replace(/遠慮なく|ご遠慮なく|遠慮しないで|遠慮なさらず|ご遠慮なさらず/g, "");
  return {
    refuse: REFUSE_RE.test(body),
    accept: ACCEPT_RE.test(compact(body)),
    apologize: /すみません|すいません|ごめん|申し訳|失礼|ご迷惑|お詫び/.test(body),
    thank: /ありがとう|感謝|お礼|恐縮|お褒め/.test(body),
    request: /お願い|ください|いただけ|頂け|手伝|教え/.test(body),
  };
}

function asksName(question) {
  return /名前|なまえ/.test(question?.question?.ja || "");
}

function nameAnswerScore(transcript, tokens) {
  const body = String(transcript || "");
  const hira = kataToHira(compact(body));
  if (/名前|なまえ/.test(body) || /なまえ/.test(hira)) {
    if (/申します|といいます|です|だ|もうします|といいます/.test(body) || /もうします|といいます|です|だ/.test(hira)) {
      return 0.95;
    }
  }
  if (/と申します|といいます|ともうします|という/.test(body) || /ともうします|といいます/.test(hira)) return 0.95;
  if (!tokens?.length) return 0;
  for (let i = 0; i < tokens.length - 1; i += 1) {
    const token = tokens[i];
    const next = tokens[i + 1];
    if (token?.pos !== "名詞") continue;
    const nameLike = token.pos_detail_1 === "固有名詞"
      || !token.basic_form
      || token.basic_form === "*"
      || (token.pos_detail_1 === "一般" && /^[ァ-ヶー・]+$/.test(token.surface_form || ""));
    if (!nameLike) continue;
    if (next?.basic_form === "です" || next?.basic_form === "だ" || next?.surface_form === "と") return 0.55;
  }
  return 0;
}

function contentVerbs(text, tokenize) {
  if (typeof tokenize !== "function" || !text) return [];
  const found = [];
  for (const token of tokenize(text) || []) {
    if (token?.pos !== "動詞" || token.pos_detail_1 !== "自立") continue;
    const lemma = lemmaOf(token);
    if (!lemma || LIGHT_VERBS.has(lemma) || COPULA_LEMMAS.has(lemma)) continue;
    found.push(lemma);
  }
  return [...new Set(found)];
}

function answerHasVerb(tokens, lemmas) {
  if (!tokens?.length || !lemmas?.length) return false;
  return tokens.some((token) => token?.pos === "動詞" && lemmas.includes(lemmaOf(token)));
}

function verbNegated(tokens, lemmas) {
  if (!tokens?.length || !lemmas?.length) return false;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token?.pos !== "動詞" || !lemmas.includes(lemmaOf(token))) continue;
    const window = tokens.slice(i, i + 5);
    if (window.some((item) => item?.pos === "助動詞" && /ない|ぬ|ん|まい/.test(`${item.basic_form || ""}${item.surface_form || ""}`))) {
      return true;
    }
  }
  return false;
}

function objectOfVerb(tokens, lemmas) {
  if (!tokens?.length) return "";
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token?.pos !== "助詞" || token.surface_form !== "を") continue;
    const prev = tokens[i - 1];
    if (!prev || prev.pos !== "名詞") continue;
    if (/^(?:何|なに|こと|もの|の)$/.test(prev.surface_form || "")) continue;
    if (TOPIC_STOP.has(prev.surface_form)) continue;
    const nextVerb = tokens.slice(i + 1, i + 6).find((item) => item?.pos === "動詞" && item.pos_detail_1 === "自立");
    if (lemmas?.length && nextVerb && !lemmas.includes(lemmaOf(nextVerb))) continue;
    return prev.surface_form || "";
  }
  return "";
}

function clauseRecords(transcript, tokens) {
  if (tokens?.length) {
    return splitTokenClauses(tokens, { keepSpaces: isUnpunctuatedProse(tokens) }).map(classifyClause);
  }
  return String(transcript || "")
    .split(/(?<=[。！？!?])/u)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((text) => ({ kind: "other", nounKey: "", text, nouns: [] }));
}

function clauseHitsTerm(clause, term, tokenize) {
  if (!clause?.text || !term) return false;
  if ([...term].length === 1) {
    return (clause.nouns || []).includes(term) || clause.text === term;
  }
  return hasTerm(clause.text, term, tokenize);
}

function promptText(question) {
  return question?.question?.ja || "";
}

function isHelpPrompt(question) {
  const ja = promptText(question);
  return /助けて|手伝|もらえ|いただけ|代わって|貸して/.test(ja);
}

function isInvitationPrompt(question) {
  const ja = promptText(question);
  if (isHelpPrompt(question)) return false;
  return /ませんか|ない？|ましょう|行こう|行かない|どうですか|見に|食べに|飲みに/.test(ja);
}

function requiredAct(question) {
  const map = {
    수락: "accept",
    거절: "refuse",
    사과: "apologize",
    감사: "thank",
    요청: "request",
    제안: "suggest",
    정보: "inform",
    이유: "reason",
  };
  const blob = `${question?.category || ""} ${question?.title || ""}`;
  const situation = question?.task === "situation";
  const prompt = promptText(question);
  if (otherIsLate(prompt)) return { act: "reassure", strict: false };
  if (/へ\s*行きたい|道を\s*教|行き方/.test(prompt)) return { act: "direct", strict: false };
  if (/거절/.test(blob)) return { act: "refuse", strict: situation };
  if (question?.expected_act && map[question.expected_act]) {
    const act = map[question.expected_act];
    return { act, strict: situation && act === "refuse" };
  }
  if (/사과/.test(blob)) return { act: "apologize", strict: situation };
  if (isHelpPrompt(question) && /부탁|依頼|助け|手伝/.test(`${blob} ${promptText(question)}`)) {
    return { act: "accept-help", strict: true };
  }
  if (/감사/.test(blob)) return { act: "thank", strict: false };
  if (/부탁|요청/.test(blob)) return { act: "request", strict: false };
  if (question?.task === "opinion") return { act: "opinion", strict: true };
  if (question?.task === "explain") return { act: "explain", strict: true };
  if (question?.task === "intro") return { act: "intro", strict: false };
  if (question?.task === "picture-fact") return { act: "fact", strict: true };
  if (question?.task === "story") return { act: "story", strict: false };
  if (question?.task === "dialogue") return { act: "respond", strict: false };
  if (question?.subtype === "three-questions") return { act: "ask", strict: true };
  return { act: "general", strict: false };
}

function emptyFunction(act, strict) {
  return {
    score: 0,
    onTopic: false,
    offTopic: false,
    partial: false,
    mismatch: false,
    strict,
    capBelowQuestion: false,
    act,
    mainlyOffTopic: false,
    unrelated: false,
    grounded: false,
    genericOnly: false,
    strong: false,
  };
}

function relatesToPrompt(body, question, tokens, tokenize, terms) {
  if (terms.some((term) => hasTerm(body, term, tokenize))) return true;
  const prompt = promptText(question);
  const verbs = contentVerbs(prompt, tokenize);
  if (answerHasVerb(tokens, verbs)) return true;
  if (verbs.some((lemma) => {
    const stem = lemma.match(/^[一-龯]+/)?.[0] || "";
    if (!stem) return false;
    return (tokens || []).some((token) => {
      const surface = token?.surface_form || "";
      const basic = lemmaOf(token);
      return surface.startsWith(stem) || basic.startsWith(stem);
    });
  })) return true;
  const invitation = /ませんか|ない？|ましょう|行こう|行かない|見に|食べに|飲みに|終わったら/.test(prompt);
  if (invitation && /その日|その件|今回|今度|また今度|またの機会|次の機会|その話|さっき|一緒|ご一緒|参加/.test(body)) return true;
  const timeStems = ["週末", "今晩", "今夜", "今日", "本日", "明日", "昨日", "来週", "今週", "先週"];
  if ((invitation || /遅れ|貸|助け|手伝|予約|約束/.test(prompt))
    && timeStems.some((stem) => prompt.includes(stem) && body.includes(stem))) return true;
  return false;
}

function relevanceTerms(terms) {
  return (terms || []).filter((term) => term && !TOPIC_STOP.has(term) && !QUESTION_DISCOURSE.has(term));
}

function otherIsLate(prompt) {
  if (/[？?]/.test(prompt) || /ですか|ますか|でしょうか|どこ|どうして|なぜ/.test(prompt)) return false;
  return /遅れ/.test(prompt);
}

function openContentSlot(prompt) {
  if (/何を|どれ|どんな|どうやって|どのように|どんなふうに|どちら|どっち|どこ/.test(prompt)) return true;
  return /どう/.test(prompt) && !/どうして|どう思|どうですか/.test(prompt);
}

function markedNouns(tokens) {
  const found = [];
  for (let i = 0; i < (tokens || []).length; i += 1) {
    const token = tokens[i];
    if (token?.pos !== "助詞") continue;
    const particle = token.surface_form || "";
    if (!/^(?:を|へ|まで|に)$/.test(particle)) continue;
    const prev = tokens[i - 1];
    if (prev?.pos !== "名詞") continue;
    const noun = prev.surface_form || "";
    if (!noun || TOPIC_STOP.has(noun) || ACT_NOUNS.has(noun)) continue;
    if (/^(?:何|なに|こと|もの|の|どこ|どちら|どっち|どなた)$/.test(noun)) continue;
    if (particle === "に" && [...noun].length < 2) continue;
    const verb = tokens.slice(i + 1, i + 6).find((item) => item?.pos === "動詞" && item.pos_detail_1 === "自立");
    found.push({
      noun,
      particle,
      verb: verb ? lemmaOf(verb) : "",
    });
  }
  return found;
}

function serviceHead(prompt) {
  const match = String(prompt || "").match(/([一-龯ァ-ヴー]{2,})(?:予約|係)/);
  if (!match) return [];
  const head = match[1].replace(/予約$/, "");
  if (!head || TOPIC_STOP.has(head) || ACT_NOUNS.has(head)) return [];
  return [head];
}

function subjectClash(prompt, promptTokens, answerTokens, body) {
  if (openContentSlot(prompt)) return false;
  const places = markedNouns(promptTokens)
    .filter((item) => item.particle === "へ" || item.particle === "まで")
    .map((item) => item.noun);
  const preserve = [...new Set([...places, ...serviceHead(prompt)])];
  if (!preserve.length) return false;
  const flat = compact(body);
  if (preserve.some((noun) => flat.includes(noun))) return false;
  const motion = new Set(["行く", "来る", "向かう", "着く", "入る", "出る", "帰る", "渡る", "曲がる", "進む", "歩く", "走る", "戻る", "寄る", "泊まる", "滞在"]);
  const destinations = [];
  for (const item of markedNouns(answerTokens)) {
    if (item.particle === "へ" || item.particle === "まで") destinations.push(item.noun);
    else if (item.particle === "に" && [...item.noun].length >= 2 && motion.has(item.verb)) destinations.push(item.noun);
    else if (serviceHead(prompt).length && item.particle === "を" && [...item.noun].length >= 2) destinations.push(item.noun);
  }
  return destinations.some((noun) => !preserve.includes(noun));
}

function lexicalAnswerVerb(tokens) {
  return (tokens || []).some((token) => {
    if (token?.pos !== "動詞" || token.pos_detail_1 !== "自立") return false;
    const lemma = lemmaOf(token);
    return Boolean(lemma) && !LIGHT_VERBS.has(lemma) && !COPULA_LEMMAS.has(lemma);
  });
}

function methodVerb(tokens) {
  if (lexicalAnswerVerb(tokens)) return true;
  return (tokens || []).some((token, index) => {
    if (token?.pos !== "動詞" || token.pos_detail_1 !== "自立") return false;
    const lemma = lemmaOf(token);
    if (lemma !== "する" && lemma !== "やる") return false;
    return tokens.slice(Math.max(0, index - 3), index).some((item) => {
      const noun = item?.surface_form || "";
      return item?.pos === "名詞" && noun && !TOPIC_STOP.has(noun) && !ACT_NOUNS.has(noun);
    });
  });
}

function dutyVerb(tokens) {
  const list = tokens || [];
  return list.some((token, index) => {
    if (token?.pos !== "動詞" || token.pos_detail_1 !== "自立") return false;
    const lemma = lemmaOf(token);
    if (lemma !== "する" && lemma !== "やる") return false;
    return list.slice(Math.max(0, index - 4), index).some((item) => {
      const noun = item?.surface_form || "";
      return item?.pos === "名詞" && [...noun].length >= 1 && !TOPIC_STOP.has(noun) && !ACT_NOUNS.has(noun);
    });
  });
}

function nounSelection(tokens) {
  const list = tokens || [];
  for (let i = 0; i < list.length; i += 1) {
    if (list[i]?.pos !== "助詞" || list[i].surface_form !== "に") continue;
    const next = list.slice(i + 1, i + 4).find((token) => token?.pos === "動詞" && token.pos_detail_1 === "自立");
    if (lemmaOf(next) !== "する") continue;
    const prev = list.slice(Math.max(0, i - 4), i);
    if (prev.some((token) => token?.pos === "名詞" && token.surface_form && !TOPIC_STOP.has(token.surface_form))) return true;
  }
  return false;
}

function describesKind(tokens) {
  const clauses = splitTokenClauses(tokens || [], { keepSpaces: isUnpunctuatedProse(tokens) }).map(classifyClause);
  return clauses.some((clause) => (
    (clause.kind === "copulaThin" || clause.kind === "copulaFull")
    && (clause.nouns || []).some((noun) => noun && !TOPIC_STOP.has(noun))
  ));
}

function themeInsert(transcript, tokens, tokenize, terms) {
  const lexicon = relevanceTerms(terms);
  const clauses = clauseRecords(transcript, tokens).filter((clause) => clause.text && clause.kind !== "other");
  let theme = 0;
  let other = 0;
  let themeMora = 0;
  let otherMora = 0;
  let otherText = "";
  for (const clause of clauses) {
    const hit = lexicon.some((term) => clauseHitsTerm(clause, term, tokenize));
    const weight = Math.max(1, [...clause.text].length);
    if (hit) {
      theme += 1;
      themeMora += weight;
    } else if (clause.kind === "substantive" || clause.kind === "copulaFull" || clause.nouns?.length) {
      other += 1;
      otherMora += weight;
      otherText += clause.text;
    }
  }
  const developed = /から|ので|ため|まず|しかし|一方|理由|思い|考え/.test(otherText);
  return theme === 1 && other >= 4 && otherMora > themeMora && !developed;
}

const REASSURE_RE = /大丈夫|気にし|気をつけ|待って|待ち|仕方|了解|わかった|分かった|いいよ|いいですよ|お大事|ありがとう|構わ|問題ない|安心/;
const DIRECT_RE = /まっすぐ|曲が|進ん|直進|左折|右折|渡っ|突き当|角|信号|右側|左側|右手|左手|この道|この通り|あの道|着き|徒歩/;
const REQUEST_RE = /お願い|ください|いただけ|頂け|てもらえ|てください|たいのですが|できますか|でしょうか|変更|おすすめ|お勧め|相談|ありますか|見せて/;

function done(act, strict, fields) {
  return { ...emptyFunction(act, strict), ...fields };
}

/**
 * How well the answer performs the question's job.
 * Credit follows the asked act and the question's content nouns,
 * not a cue list that fires on every topic.
 */
export function assessFunction(question, transcript, { tokens = null, tokenize = null, mora = 0 } = {}) {
  const { act, strict } = requiredAct(question);
  const body = String(transcript || "");
  if (!body.trim()) return emptyFunction(act, strict);
  const warm = typeof tokenize === "function";
  const signals = actSignals(body);
  const reason = hasReason(body, tokens);
  const prompt = promptText(question);
  const promptTokens = warm ? (tokenize(prompt) || []) : [];
  const terms = topicTerms(question, tokenize).filter((term) => !TOPIC_STOP.has(term));
  const asked = relevanceTerms(terms);
  const overlap = asked.some((term) => hasTerm(body, term, tokenize));
  const genericHit = ["今日", "今", "時間", "人", "こと", "もの", "社会", "自分"].some((term) => body.includes(term));
  const genericOnly = !overlap && genericHit;
  const related = relatesToPrompt(body, question, tokens, tokenize, asked);
  const askTask = question?.subtype === "three-questions";
  const insert = warm && !askTask && themeInsert(body, tokens, tokenize, asked);
  const clash = warm && !askTask && subjectClash(prompt, promptTokens, tokens, body);
  const strongOff = (fields = {}) => done(act, strict, {
    offTopic: true,
    strong: true,
    mainlyOffTopic: true,
    genericOnly,
    ...fields,
  });

  if (clash || insert) return strongOff();

  if (act === "reassure") {
    const template = /予定|用事|また今度|またの機会/.test(body) && !REASSURE_RE.test(body);
    if (template) return strongOff({ unrelated: true });
    if (REASSURE_RE.test(body) || related) {
      return done(act, strict, { score: 0.9, onTopic: true, grounded: true });
    }
    return done(act, strict, { offTopic: mora >= 18, strong: false, genericOnly });
  }

  if (act === "direct") {
    if (DIRECT_RE.test(body)) {
      return done(act, strict, { score: overlap ? 1 : 0.85, onTopic: true, grounded: true });
    }
    return done(act, strict, { offTopic: mora >= 18 && !overlap, strong: false, genericOnly });
  }

  if (act === "refuse") {
    const softRefuse = /予定|先約|都合|用事/.test(body) && /また|別|難し|無理|でき/.test(body);
    const refuses = signals.refuse || softRefuse;
    if (refuses && related) {
      return done(act, strict, { score: reason ? 1 : 0.8, onTopic: true, grounded: true });
    }
    if (signals.accept && !signals.refuse) {
      return done(act, strict, { mismatch: true, offTopic: false });
    }
    const missed = mora >= 18 && !overlap && !related;
    return done(act, strict, {
      offTopic: missed,
      strong: missed && !refuses,
      mainlyOffTopic: missed && !refuses,
      unrelated: warm && refuses && !related,
      genericOnly,
    });
  }

  if (act === "accept-help") {
    const accepts = !signals.refuse && (signals.accept || /手伝|助け|任|承知|代わり/.test(body));
    if (accepts) {
      return done(act, true, { score: 0.95, onTopic: true, grounded: true, act: "accept-help" });
    }
    if (signals.refuse) {
      return done(act, true, { mismatch: true, strict: true, unrelated: !related, strong: true, mainlyOffTopic: true });
    }
    return done(act, true, { offTopic: mora >= 18 && !overlap, strong: false, genericOnly });
  }

  if (act === "accept") {
    const invitation = isInvitationPrompt(question) || question?.expected_act === "수락";
    const help = isHelpPrompt(question);
    if (invitation || help) {
      if (signals.accept && !signals.refuse && (related || invitation)) {
        return done("accept", false, {
          score: 0.95,
          onTopic: true,
          grounded: related || asked.length === 0,
          act: "accept",
        });
      }
      if (signals.refuse && help) {
        return done("accept", true, { mismatch: true, strict: true, unrelated: !related, strong: true, mainlyOffTopic: true, act: "accept" });
      }
      if (signals.refuse && invitation && related) {
        return done("accept", false, {
          score: reason ? 0.72 : 0.6,
          onTopic: true,
          grounded: false,
          act: "accept",
        });
      }
      if (signals.refuse && !related) {
        return done("accept", false, {
          unrelated: warm,
          offTopic: mora >= 12,
          strong: mora >= 18,
          mainlyOffTopic: mora >= 18,
          act: "accept",
        });
      }
    }
    return done(act, false, { genericOnly });
  }

  if (act === "apologize") {
    const refusalTemplate = /予定|用事|また今度|またの機会/.test(body) && !overlap;
    if (signals.apologize && !refusalTemplate) {
      return done(act, strict, { score: reason ? 1 : 0.85, onTopic: true, grounded: true });
    }
    if (refusalTemplate) return strongOff({ unrelated: true });
    return done(act, strict, { offTopic: mora >= 18 && !related, strong: false, genericOnly });
  }

  if (act === "thank") {
    if (signals.thank && !signals.refuse) {
      return done(act, strict, { score: related ? 0.95 : 0.85, onTopic: true, grounded: true });
    }
    return done(act, strict, { offTopic: mora >= 18 && !signals.thank, strong: false, genericOnly });
  }

  if (act === "request") {
    const asks = REQUEST_RE.test(body);
    if (asks && !signals.refuse) {
      return done(act, strict, { score: reason ? 0.95 : 0.85, onTopic: true, grounded: true });
    }
    const missed = mora >= 18 && !related && !asks;
    return done(act, strict, {
      offTopic: missed,
      strong: Boolean(missed && signals.refuse),
      mainlyOffTopic: Boolean(missed && signals.refuse),
      genericOnly,
    });
  }

  if (act === "opinion") {
    const stance = /賛成|反対|思い|考え|べき|望ましい|必要|よいかと|よくない|一方|メリット|デメリット|利点|懸念|捉え/.test(body);
    const askedHit = overlap || asked.some((term) => [...term].length >= 3 && compact(body).includes([...term].slice(-2).join("")));
    if (askedHit && stance) {
      return done(act, strict, {
        score: reason ? 1 : 0.75,
        onTopic: true,
        partial: !reason,
        grounded: Boolean(reason),
        genericOnly: false,
      });
    }
    const missed = warm && !askedHit && (stance || genericOnly) && mora >= 18;
    return done(act, strict, {
      offTopic: missed,
      strong: missed,
      mainlyOffTopic: missed,
      genericOnly,
    });
  }

  if (act === "explain") {
    const verbs = contentVerbs(prompt, tokenize);
    const verbHit = answerHasVerb(tokens, verbs);
    const negated = verbNegated(tokens, verbs);
    const instance = objectOfVerb(tokens, verbs);
    const clauses = clauseRecords(body, tokens).filter((clause) => clause.kind === "substantive" || clause.kind === "copulaFull" || clause.kind === "copulaThin").length;
    const how = /どうやって|どのように|どんなふうに|教えて/.test(prompt)
      || (/どう/.test(prompt) && !/どうして|どう思|どうですか|どんな/.test(prompt));
    const whatObj = /何を|どれ/.test(prompt);
    const whatKind = /どんな/.test(prompt);
    const why = /なぜ|どうして|きっかけ|理由/.test(prompt);
    const direct = overlap || clauses <= 3;
    let hit = false;
    const selected = nounSelection(tokens);
    if (whatObj && (instance || (verbHit && negated) || ((describesKind(tokens) || selected) && direct))) hit = true;
    else if (whatKind && direct && (describesKind(tokens) || methodVerb(tokens) || verbHit)) hit = true;
    else if (how && direct && (methodVerb(tokens) || verbHit)) hit = true;
    else if (why && (overlap || verbHit || reason)) hit = true;
    else if (overlap && (verbHit || reason || lexicalAnswerVerb(tokens) || mora >= 8)) hit = true;
    if (hit) {
      const concrete = Boolean(instance || describesKind(tokens) || selected || (whatKind && methodVerb(tokens)) || (how && methodVerb(tokens)) || (overlap && !negated && !whatObj));
      return done(act, strict, {
        score: Math.min(1, 0.9 + (reason ? 0.05 : 0) + (concrete ? 0.05 : 0)),
        onTopic: true,
        grounded: clauses >= 2 || verbHit || overlap,
        capBelowQuestion: Boolean(whatObj && !instance && !describesKind(tokens) && !selected && !(overlap && !negated)),
        genericOnly: false,
      });
    }
    const hardMiss = warm && whatObj && mora >= 18 && clauses >= 2 && !instance && !negated && !describesKind(tokens) && !nounSelection(tokens);
    return done(act, strict, {
      offTopic: hardMiss,
      strong: hardMiss,
      mainlyOffTopic: hardMiss,
      genericOnly,
    });
  }

  if (act === "intro" && asksName(question)) {
    const nameScore = nameAnswerScore(body, tokens);
    if (nameScore >= 0.9) return done(act, strict, { score: nameScore, onTopic: true });
    if (nameScore >= 0.45) return done(act, strict, { score: nameScore, onTopic: true, partial: true });
    if (mora >= 18) return strongOff();
    return done(act, strict, { genericOnly });
  }

  if (act === "intro") {
    const verbs = contentVerbs(prompt, tokenize);
    const verbHit = answerHasVerb(tokens, verbs);
    const clauses = clauseRecords(body, tokens).filter((clause) => clause.kind === "substantive" || clause.kind === "copulaFull" || clause.kind === "copulaThin").length;
    const likes = /好き/.test(prompt) && /好き/.test(body) && clauses <= 3;
    const asksAim = /目標|計画|達成/.test(prompt) && /たい|つもり|目指/.test(body);
    const openWhat = /お仕事|仕事は|何をしています|何をされて/.test(prompt) && dutyVerb(tokens);
    const asksHow = /どうやって|どのように|どんなふうに/.test(prompt) && methodVerb(tokens) && clauses <= 3;
    if (overlap || verbHit || likes || asksAim || openWhat || asksHow) {
      return done(act, strict, {
        score: 0.75,
        onTopic: true,
        grounded: Boolean(verbHit || likes && reason || (overlap && clauses >= 2)),
      });
    }
    const missed = warm && /[。！？!?]/.test(body) && mora >= 18 && clauses >= 2 && !asksAim && !openWhat && !asksHow;
    return done(act, strict, {
      offTopic: missed,
      strong: missed,
      mainlyOffTopic: missed,
      genericOnly,
    });
  }

  if ((act === "inform" || act === "general" || act === "respond") && openContentSlot(prompt)) {
    const named = markedNouns(tokens).some((item) => item.particle === "まで" || item.particle === "へ");
    if (named || DIRECT_RE.test(body)) {
      return done(act, strict, { score: 0.85, onTopic: true, grounded: true });
    }
  }

  return done(act, strict, { genericOnly });
}
