/**
 * Linguistic signals for the rules grader.
 * Readings fold katakana to hiragana so STT kana matches kanji keywords.
 * Clause shape catches keyword lists. Validity otherwise follows the
 * anchor rules in grader-match.js.
 */

const readingCaches = new WeakMap();

const REFUSE_RE = /残念|できませ|できない|できなく|無理|難し|厳し|先約|都合|予定があ|用事があ|行けない|行かない|参加でき|また今度|またの機会|別の日|お断り|辞退|今回は|難しい|行けません|行きません/;
const ACCEPT_RE = /いいですね|いいね|いいよ|ぜひ|行きましょう|行きましょ|行こう|行こ[^う]|喜んで|もちろん|承知|了解|かしこまり|楽しみにして|参加します|お受け|構いません|大丈夫|うん|オッケー|OK|手伝います|手伝える|助けます/;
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

function contentTokens(tokens) {
  return (tokens || []).filter((token) => {
    if (!token || token.pos === "記号") return false;
    const surface = String(token.surface_form || "");
    if (!surface.trim()) return false;
    return true;
  });
}

function unknownCharShare(tokens) {
  const content = contentTokens(tokens);
  let unknown = 0;
  let all = 0;
  for (const token of content) {
    const size = [...String(token.surface_form || "")].length;
    all += size;
    if (token.word_type === "UNKNOWN") unknown += size;
  }
  return all ? unknown / all : 0;
}

function isFragmentSplit(tokens) {
  const content = contentTokens(tokens);
  if (!content.length) return true;
  if (content.some((token) => token.pos === "助動詞")) return false;
  if (content.some((token) => [...String(token.surface_form || "")].length >= 3)) return false;
  const chars = content.reduce((sum, token) => sum + [...String(token.surface_form || "")].length, 0);
  return chars >= 4 && content.some((token) => (
    (token.pos === "動詞" || token.pos === "助詞") && [...String(token.surface_form || "")].length === 1
  ));
}

function retokenizeChunk(chunk, tokenize) {
  const punct = (String(chunk || "").match(/[。！？!?、，,\.]+/g) || []).join("");
  const body = String(chunk || "").replace(/[。！？!?、，,\.]+/g, "");
  if (!body) {
    try { return tokenize(chunk) || []; } catch { return []; }
  }
  let original = [];
  try { original = tokenize(body) || []; } catch { original = []; }
  const hira = kataToHira(body);
  let chosen = original;
  if (hira !== body) {
    let next = [];
    try { next = tokenize(hira) || []; } catch { next = []; }
    const known = contentTokens(original);
    const singleUnknown = known.length === 1 && known[0].word_type === "UNKNOWN";
    let useNext = unknownCharShare(next) + 1e-6 < unknownCharShare(original);
    if (singleUnknown && [...body].length >= 4 && isFragmentSplit(next)) useNext = false;
    const folded = contentTokens(next);
    if (folded.length === 1 && (folded[0].pos === "助詞" || folded[0].pos === "助動詞")) useNext = true;
    if (useNext) chosen = next;
  }
  if (!punct) return chosen;
  let marks = [];
  try { marks = tokenize(punct) || []; } catch { marks = []; }
  return [...chosen, ...marks];
}

/**
 * Spaced katakana is read as one unknown noun per word. Fold each word to
 * hiragana when that is what the dictionary knows, and keep the word breaks
 * so a real list is still a list. Returns null when there is nothing to repair.
 */
export function repairKanaTranscript(transcript, tokens, tokenize) {
  if (typeof tokenize !== "function") return null;
  const raw = String(transcript || "");
  const chunks = spaceChunks(raw);
  if (chunks.length < 2) return null;
  const kata = katakanaShare(raw) >= 0.75;
  const unknown = tokens?.length ? unknownCharShare(tokens) >= 0.45 : kata;
  if (!kata && !unknown) return null;
  const next = [];
  for (let index = 0; index < chunks.length; index += 1) {
    if (index) next.push({ surface_form: " ", pos: "記号", pos_detail_1: "空白", word_type: "KNOWN" });
    next.push(...retokenizeChunk(chunks[index], tokenize));
  }
  if (!contentTokens(next).length) return null;
  return { text: raw.trim(), tokens: next };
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

const LIST_VERBS = new Set(["ある", "いる", "好き", "好く", "見る"]);

/** A short clause whose only predicate is exist / like / see. Copulas are not this. */
function isListVerbClause(clause) {
  if (!clause?.short) return false;
  const preds = (clause.predicates || []).filter((lemma) => !COPULA_LEMMAS.has(lemma));
  const likes = (clause.nouns || []).some((noun) => /^(?:好き|嫌い|大好き|大嫌い)$/.test(noun));
  if (!preds.length) return likes;
  return preds.every((lemma) => LIST_VERBS.has(lemma));
}

/**
 * Keyword dumps are not real answers: repeated noun+copula clauses,
 * a run of bare keywords, or one real clause followed by keyword-only clauses.
 * One copula sentence ("図書館です", "ここは図書館です") is a sentence.
 */
function functionChunkRatio(tokens) {
  const groups = [];
  let current = [];
  const flush = () => {
    if (current.length) groups.push(current);
    current = [];
  };
  for (const token of tokens || []) {
    const surface = String(token?.surface_form || "");
    const blank = token?.pos === "記号" && (token.pos_detail_1 === "空白" || !surface.trim());
    if (blank || (token?.pos === "記号" && /[。！？!?]/.test(surface))) {
      flush();
      continue;
    }
    if (token?.pos === "記号") continue;
    current.push(token);
  }
  flush();
  if (!groups.length) return 0;
  let functional = 0;
  for (const group of groups) {
    const allFunction = group.every((token) => (
      token.pos === "助詞" || token.pos === "助動詞" || token.pos === "接頭詞" || token.pos === "接続詞"
    ));
    const onePredicate = group.length === 1 && (group[0].pos === "動詞" || group[0].pos === "形容詞");
    if (allFunction || onePredicate) functional += 1;
  }
  return functional / groups.length;
}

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
    const chunkLengths = chunks.map((chunk) => [...String(chunk).replace(/[。！？!?、]/g, "")].length);
    const shortChunks = chunkLengths.filter((length) => length > 0 && length <= 6).length;
    // One long katakana sentence is not a word list. A list that merely
    // contains one long loanword still is.
    const sentenceSizedKata = katakanaShare(transcript) >= 0.75
      && chunkLengths.some((length) => length >= 8)
      && shortChunks <= 1;
    const repeatedThin = thinKeys.length >= 2 && new Set(thinKeys).size < thinKeys.length;
    const thinDump = copulaThin >= 2 && subKeys.size <= 1 && (repeatedThin || copulaThin >= 3 || bare >= 1);
    const bareDump = !sentenceSizedKata && (bare >= 3 || (bare >= 2 && subKeys.size <= 1 && (copulaThin >= 1 || substantive >= 1)));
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
    const glossary = chunkLengths.length >= 3 && chunkLengths.every((length) => length > 0 && length <= 10);
    const spaceSeparatedList = glossary
      && !prose
      && chunks.length >= 3
      && boundClauses === 0
      && nounChunks >= 2
      && caseChunks === 0
      && (repeated || chunks.length >= 3);
    const connective = /そして|でも|しかし|まず|それから|だから|それに/.test(String(transcript || ""));
    const reasoned = hasReason(transcript, tokens);
    const minimal = meaningful.filter(isListVerbClause);
    // The whole answer is noun-plus-exist/like/see clauses, even when the verbs differ.
    const variedList = !prose
      && meaningful.length >= 2
      && minimal.length === meaningful.length
      && !connective
      && !reasoned;
    // One stance sentence, and the rest of the answer is that same minimal list.
    const stance = /賛成|反対/.test(String(transcript || ""));
    const nonMinimal = meaningful.filter((clause) => !isListVerbClause(clause));
    const stanceList = stance
      && !prose
      && minimal.length >= 2
      && nonMinimal.length <= 1
      && !connective
      && !reasoned;
    let listLike = Boolean(spaceSeparatedList || thinDump || bareDump || variedList || stanceList);
    // Spaced katakana prose is full of particles and auxiliaries. A keyword
    // list, even with a particle tail, is not.
    if (listLike && katakanaShare(transcript) >= 0.75 && functionChunkRatio(tokens) >= 0.35) {
      listLike = false;
    }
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
  // Down to 35% of the minimum, keep the answer within a level of a full score.
  // Thinner answers are the ones that read as a fragment.
  if (ratio >= 0.35) return 7;
  return 3;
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


const AVAILABILITY_RE = /予定がない|予定はない|予定がありません|予定はありません|予定がなかった|用事がない|用事はない|用事がありません|用事はありません/g;
const POLITE_ACCEPT_RE = /遠慮なく|ご遠慮なく|遠慮しないで|遠慮なさらず|ご遠慮なさらず/g;

function refusalBody(text) {
  return String(text || "").replace(POLITE_ACCEPT_RE, "").replace(AVAILABILITY_RE, "");
}

function actSignals(text) {
  const body = refusalBody(text);
  return {
    refuse: REFUSE_RE.test(body),
    accept: ACCEPT_RE.test(compact(String(text || ""))),
    apologize: /すみません|すいません|ごめん|申し訳|失礼|ご迷惑|お詫び/.test(String(text || "")),
  };
}

function expectsRefusal(question) {
  return /거절/.test(`${question?.category || ""} ${question?.expected_act || ""}`);
}

function isInvitationPrompt(question) {
  const ja = `${question?.question?.ja || ""}`;
  if (/助け|手伝/.test(ja)) return false;
  return /ませんか|ない？|ましょう|行こう|行かない|どうですか|見に|食べに|飲みに/.test(ja);
}

/** A pasted すみません／予定／用事／また今度 block, not a developed reply. */
function isRefusalTemplate(text) {
  const body = String(text || "");
  const soft = /すみません|すいません|ごめん|申し訳/.test(body);
  const defer = /また今度|またの機会|別の日/.test(body);
  const conflict = /予定があ|用事があ|先約|都合/.test(refusalBody(body));
  return soft && (defer || conflict);
}

/**
 * Task points only. This does not change validity.
 * A refusal template on a prompt that is not an invitation gets no task credit.
 * Accepting, when the prompt asks for a refusal, gets no task credit so it
 * stays under a real refusal.
 */
export function blocksTaskCredit(question, transcript) {
  const body = String(transcript || "");
  if (!body.trim()) return false;
  const signals = actSignals(body);
  if (expectsRefusal(question)) {
    const declines = signals.refuse
      || /すみません|すいません|ごめん|申し訳|失礼/.test(body)
      || /また今度|次回|別の日|機会を改め|先約|都合/.test(body)
      || /予定|用事/.test(refusalBody(body));
    return Boolean(signals.accept && !declines);
  }
  if (!isInvitationPrompt(question) && isRefusalTemplate(body)) return true;
  return false;
}
