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
]);

const FOOD_RE = /ご飯|ごはん|米飯|飯|味噌汁|みそしる|みそ汁|パン|コーヒー|紅茶|お茶|牛乳|卵|たまご|納豆|サラダ|スープ|麺|ラーメン|うどん|そば|果物|野菜|肉|魚|おにぎり|トースト|ヨーグルト|シリアル|弁当|サンドイッチ|バナナ|りんご|リンゴ|ジュース|おかゆ|チーズ|ハム|菓子|お菓子|餅|パスタ|丼|焼き魚|煮物|フルーツ|シリアル|パン粥|スープ/;

const REFUSE_RE = /残念|ごめん|すみません|すいません|申し訳|失礼|できませ|できない|できなく|無理|難し|厳し|遠慮|先約|都合|予定が|用事|行けない|行かない|参加でき|また今度|またの機会|別の日|お断り|辞退|今回は|難しい|行けません|行きません/;
const ACCEPT_RE = /いいですね|いいね|いいよ|ぜひ|行きましょう|行きましょ|行こう|行こ[^う]|喜んで|もちろん|承知|了解|かしこまり|楽しみにして|参加します|お受け|構いません|大丈夫|うん|オッケー|OK/;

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

/** True when `synonym` matches the transcript on the surface or on a kuromoji reading. */
export function readingHit(transcript, synonym, tokenize) {
  const hay = kataToHira(compact(transcript));
  const needle = kataToHira(compact(synonym));
  if ([...needle].length >= 2 && /^[ぁ-んー]+$/.test(needle) && hay.includes(needle)) return true;
  if (typeof tokenize !== "function") return false;
  const synReading = readingOf(synonym, tokenize);
  if ([...synReading].length < 2) return false;
  if (!/[\u3040-\u30ff]/.test(synReading) && synReading === needle) return false;
  if (hay.includes(synReading)) return true;
  const spoken = readingOf(transcript, tokenize);
  return Boolean(spoken && spoken.includes(synReading));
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
  if (hangul >= 4 && hangul > japanese) return true;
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

/**
 * A keyword list is a run of bare lexemes: several chunks, no clause that
 * ties a noun to a predicate, and almost no case particles.
 * A real sentence has at least one such clause, or particles binding the words.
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

  if (tokens?.length) {
    const groups = [[]];
    for (const token of tokens) {
      const blank = token?.pos === "記号" && (token.pos_detail_1 === "空白" || !String(token.surface_form || "").trim());
      if (blank) {
        if (groups.at(-1).length) groups.push([]);
        continue;
      }
      groups.at(-1).push(token);
    }
    for (const group of groups) {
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
  } else {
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
  }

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
    const noun = token?.pos === "名詞"
      && token.pos_detail_1 !== "代名詞"
      && token.pos_detail_1 !== "数"
      && token.pos_detail_1 !== "非自立"
      && token.pos_detail_1 !== "接尾"
      && !stop;
    if (noun) {
      buf += surface;
      if ([...surface].length >= 3 && !TOPIC_STOP.has(surface)) terms.push(surface);
    } else flush();
  }
  flush();
  return [...new Set(terms)];
}

function hasTerm(transcript, term, tokenize) {
  if (!term) return false;
  if (String(transcript || "").includes(term)) return true;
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
  const body = String(text || "");
  return {
    refuse: REFUSE_RE.test(body),
    accept: ACCEPT_RE.test(compact(body)),
    apologize: /すみません|すいません|ごめん|申し訳|失礼/.test(body),
    thank: /ありがとう|感謝|お礼/.test(body),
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

function foodConcrete(text, tokens) {
  if (FOOD_RE.test(String(text || ""))) return true;
  if (!tokens?.length) return false;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token?.pos !== "助詞" || token.surface_form !== "を") continue;
    const prev = tokens[i - 1];
    const next = tokens.slice(i + 1).find((item) => item?.pos === "動詞");
    if (!prev || prev.pos !== "名詞") continue;
    if (/何|こと|もの|の/.test(prev.surface_form || "")) continue;
    if (next && /食|飲/.test(`${next.basic_form || ""}${next.surface_form || ""}`)) return true;
  }
  return false;
}

function classHit(question, transcript, tokens) {
  const prompt = question?.question?.ja || "";
  const body = String(transcript || "");
  if (/食べ|飲み|ごはん|ご飯|朝食|昼食|夕食|料理/.test(prompt)) {
    const eat = /食べ|飲み|食い|食わ|食ベ/.test(body);
    const food = FOOD_RE.test(body);
    const concrete = foodConcrete(body, tokens);
    return { hit: eat || food, concrete, meal: true };
  }
  if (/どうやって/.test(prompt) && /行|通/.test(prompt)) {
    const hit = /電車|バス|徒歩|歩いて|歩き|車で|自転車|地下鉄|タクシー|バイク|新幹線|飛行機|乗って|通って|運転|歩きます|歩いて/.test(body);
    return { hit, concrete: hit, meal: false };
  }
  if (/天気|服装/.test(prompt)) {
    const hit = /天気|晴れ|曇り|曇|雨|雪|暑い|寒い|暖かい|涼しい|風|服|着て|コート|シャツ/.test(body);
    return { hit, concrete: hit, meal: false };
  }
  if (/季節/.test(prompt)) {
    const hit = /春|夏|秋|冬|梅雨/.test(body);
    return { hit, concrete: hit, meal: false };
  }
  if (/勉強|学習/.test(prompt)) {
    const hit = /勉強|学習|教科書|授業|単語|文法|聞く|読む|書く|アプリ|練習|学校/.test(body);
    return { hit, concrete: hit, meal: false };
  }
  if (/ストレス/.test(prompt)) {
    const hit = /ストレス|運動|音楽|寝|休|散歩|歩|走|趣味|発散|解消|リフレッシュ|ジム|ヨガ|お茶|気持ち/.test(body);
    return { hit, concrete: hit, meal: false };
  }
  if (/趣味/.test(prompt)) {
    const hit = /趣味|きっかけ|始め|好き|ハマ|夢中/.test(body);
    return { hit, concrete: /きっかけ|始め|理由|から|ので/.test(body) || hit, meal: false };
  }
  if (/携帯電話|スマホ|電話/.test(prompt)) {
    const hit = /電話|スマホ|メール|メッセージ|検索|地図|写真|アプリ|連絡|見ます|使/.test(body);
    return { hit, concrete: hit, meal: false };
  }
  if (/贈り物|プレゼント|祝い/.test(prompt)) {
    const hit = /プレゼント|贈り物|選び|趣味|好き|予算|役に立/.test(body);
    return { hit, concrete: hit, meal: false };
  }
  if (/旅行/.test(prompt)) {
    const hit = /旅行|予約|荷物|切符|ホテル|準備|調べ/.test(body);
    return { hit, concrete: hit, meal: false };
  }
  if (/仕事|休み/.test(prompt) && /切り替え|整理|一週間/.test(prompt)) {
    const hit = /仕事|休み|勤務|オフィス|帰宅|家|休|散歩|運動|趣味|家族|通知|予定|リスト|優先|睡眠|分け|整理|週末/.test(body);
    return { hit, concrete: hit, meal: false };
  }
  return { hit: false, concrete: false, meal: false };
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
  if (/거절/.test(blob)) return { act: "refuse", strict: question?.task === "situation" };
  if (question?.expected_act && map[question.expected_act]) {
    return { act: map[question.expected_act], strict: question?.task === "situation" };
  }
  if (/사과/.test(blob)) return { act: "apologize", strict: question?.task === "situation" };
  if (/부탁|요청/.test(blob)) return { act: "request", strict: false };
  if (/감사/.test(blob)) return { act: "thank", strict: false };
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
  };
}

/**
 * How well the answer performs the question's job.
 * Model-answer synonyms are not required: a refusal is a refusal,
 * a breakfast answer names food or says the speaker does not eat.
 */
export function assessFunction(question, transcript, { tokens = null, tokenize = null, mora = 0 } = {}) {
  const { act, strict } = requiredAct(question);
  const body = String(transcript || "");
  if (!body.trim()) return emptyFunction(act, strict);
  const signals = actSignals(body);
  const reason = hasReason(body, tokens);
  const terms = topicTerms(question, tokenize);
  const overlap = terms.some((term) => hasTerm(body, term, tokenize));

  if (act === "refuse") {
    if (signals.refuse) {
      return {
        score: reason ? 1 : 0.8,
        onTopic: true,
        offTopic: false,
        partial: false,
        mismatch: false,
        strict,
        capBelowQuestion: false,
        act,
      };
    }
    if (signals.accept) {
      return {
        score: 0,
        onTopic: false,
        offTopic: false,
        partial: false,
        mismatch: true,
        strict,
        capBelowQuestion: false,
        act,
      };
    }
    return {
      ...emptyFunction(act, strict),
      offTopic: mora >= 18 && !overlap,
    };
  }

  if (act === "accept" || (act === "respond" && question?.task === "dialogue")) {
    const invitation = /ませんか|ない？|ましょう|行こう|どうですか|行かない/.test(question?.question?.ja || "");
    if (question?.expected_act === "수락" || invitation) {
      if (signals.accept && !signals.refuse) {
        return { score: 0.95, onTopic: true, offTopic: false, partial: false, mismatch: false, strict: false, capBelowQuestion: false, act: "accept" };
      }
      if (signals.refuse) {
        return { score: reason ? 0.72 : 0.6, onTopic: true, offTopic: false, partial: false, mismatch: false, strict: false, capBelowQuestion: false, act: "accept" };
      }
    }
    return emptyFunction(act, false);
  }

  if (act === "opinion") {
    const stance = /賛成|反対|思い|考え|べき|望ましい|必要|よいかと|よくない|賛成です|反対です/.test(body);
    if (overlap && stance) {
      return {
        score: reason ? 1 : 0.75,
        onTopic: true,
        offTopic: false,
        partial: !reason,
        mismatch: false,
        strict,
        capBelowQuestion: false,
        act,
      };
    }
    if (!overlap && stance && mora >= 18) {
      return { ...emptyFunction(act, strict), offTopic: true };
    }
    return emptyFunction(act, strict);
  }

  if (act === "explain") {
    const klass = classHit(question, body, tokens);
    if (!klass.hit) {
      return { ...emptyFunction(act, strict), offTopic: mora >= 18 && !overlap };
    }
    let score = 0.9;
    if (reason) score += 0.05;
    if (klass.concrete || (overlap && !klass.meal)) score += 0.05;
    const concrete = klass.meal ? klass.concrete : (klass.concrete || overlap);
    const asksInstance = /何を|どんな|どれ/.test(question?.question?.ja || "");
    return {
      score: Math.min(1, score),
      onTopic: true,
      offTopic: false,
      partial: false,
      mismatch: false,
      strict,
      capBelowQuestion: Boolean(klass.meal && asksInstance && !concrete),
      act,
    };
  }

  if (act === "intro" && asksName(question)) {
    const nameScore = nameAnswerScore(body, tokens);
    if (nameScore >= 0.9) {
      return { score: nameScore, onTopic: true, offTopic: false, partial: false, mismatch: false, strict, capBelowQuestion: false, act };
    }
    if (nameScore >= 0.45) {
      return { score: nameScore, onTopic: true, offTopic: false, partial: true, mismatch: false, strict, capBelowQuestion: false, act };
    }
    if (mora >= 18) {
      return { ...emptyFunction(act, strict), offTopic: true };
    }
    return emptyFunction(act, strict);
  }

  if (overlap && (act === "intro" || act === "general")) {
    return { score: 0.7, onTopic: true, offTopic: false, partial: false, mismatch: false, strict, capBelowQuestion: false, act };
  }

  return emptyFunction(act, strict);
}
