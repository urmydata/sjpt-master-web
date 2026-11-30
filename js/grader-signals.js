/**
 * Linguistic signals for the rules grader.
 * Readings fold katakana to hiragana so STT kana matches kanji keywords.
 * Katakana-dominant answers do not use that fold; gradeAnswer sends them
 * through the main scorer. The fold stays here for a follow-up.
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

/**
 * Most of the Japanese letters are katakana. A normal sentence that only
 * borrows a few loanwords stays under this line and keeps the branch scorer.
 */
export function isKatakanaDominant(text) {
  return katakanaShare(text) >= 0.6;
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

function safeTokenize(text, tokenize) {
  if (!text) return [];
  try { return tokenize(text) || []; } catch { return []; }
}

/** Hiragana sentence with the spaces removed and commas left where they were. */
function hiraganaSentence(body) {
  return kataToHira(body).replace(/[\s\u3000]+/gu, "");
}

/**
 * Fold one spaced word. Grammatical kana (です・ます・を) becomes hiragana.
 * A whole word the dictionary already knows, or one unknown katakana word,
 * stays in katakana so a loanword is not glued into the following grammar.
 * The caller still tokenizes the joined sentence once.
 */
function moraCount(surface) {
  return [...String(surface || "")].filter((ch) => !/[ゃゅょぁぃぅぇぉっ]/u.test(ch)).length;
}

function foldChunk(chunk, tokenize) {
  if (!/[ァ-ヶー]/u.test(chunk)) return kataToHira(chunk);
  const hira = kataToHira(chunk);
  const hTokens = contentTokens(safeTokenize(hira, tokenize));
  const onlyFunction = hTokens.length > 0 && hTokens.every((token) => (
    token.word_type !== "UNKNOWN"
    && (token.pos === "助詞" || token.pos === "助動詞" || token.pos === "動詞" || token.pos === "形容詞" || token.pos === "接続詞")
  ));
  // Short grammatical chunks (です、ます、して). します ends in ます, so it
  // folds too. ホテル → ほてる is a verb reading of a noun, and stays katakana.
  const auxiliaryEnding = /(?:です|ます|でした|ました|でしょう|ません)$/u.test(hira);
  const particlesOnly = hTokens.every((token) => token.pos === "助詞" || token.pos === "助動詞");
  if (onlyFunction && (moraCount(hira) <= 2 || auxiliaryEnding || particlesOnly)) return hira;
  // One dictionary word (わたし、こと). A one-mora noun (ブ、シ) stays katakana
  // so it does not glue onto the next word.
  if (hTokens.length === 1 && hTokens[0].word_type !== "UNKNOWN") {
    // ホテル → ほてる is a verb the dictionary invented. A katakana noun
    // stays katakana so a keyword list does not grow a predicate.
    if ((hTokens[0].pos === "動詞" || hTokens[0].pos === "形容詞") && /^[ァ-ヶー]+$/u.test(chunk)) return chunk;
    // Short katakana nouns (シュウ、サン、カイ) stay katakana. Folding them
    // makes しゅうにさんかい, which the tokenizer reads as one unknown word.
    if (hTokens[0].pos === "名詞" && moraCount(hira) <= 2 && /^[ァ-ヶー]+$/u.test(chunk)) return chunk;
    return hira;
  }
  if (/^[ァ-ヶー]+$/u.test(chunk)) return chunk;
  return hira;
}

const SPACE_TOKEN = { surface_form: " ", pos: "記号", pos_detail_1: "空白", word_type: "KNOWN" };

/** A hiragana reading that starts a token on a small kana split a compound. */
function badFragment(tokens) {
  return contentTokens(tokens).some((token) => (
    token.word_type === "UNKNOWN" && /^[ゃゅょぁぃぅぇぉ]/u.test(token.surface_form || "")
  ));
}

const CASE_PARTICLE_1 = new Set(["は", "が", "を", "に", "で", "へ", "と", "も", "の", "や", "か"]);
const CASE_PARTICLE_2 = new Set(["から", "まで", "より"]);

function particleToken(surface) {
  return {
    surface_form: surface,
    basic_form: surface,
    pos: "助詞",
    pos_detail_1: /^(?:は|も)$/u.test(surface) ? "係助詞" : "格助詞",
    word_type: "KNOWN",
  };
}

/** One katakana run, kept whole. Hiragana fragments of it are not emitted. */
function nounToken(stem, tokenize) {
  const kata = contentTokens(safeTokenize(stem, tokenize));
  if (kata.length === 1 && kata[0].pos === "名詞") return kata;
  return [{
    surface_form: stem,
    basic_form: stem,
    reading: kataToHira(stem),
    pos: "名詞",
    pos_detail_1: "一般",
    word_type: "UNKNOWN",
  }];
}

function splitCaseParticle(body) {
  const chars = [...body];
  for (const size of [2, 1]) {
    if (chars.length <= size) continue;
    const tail = kataToHira(chars.slice(-size).join(""));
    const particles = size === 2 ? CASE_PARTICLE_2 : CASE_PARTICLE_1;
    if (!particles.has(tail)) continue;
    const stem = chars.slice(0, -size).join("");
    if (!/^[ァ-ヶー]+$/u.test(stem)) continue;
    return { stem, tail };
  }
  return null;
}

/** The stem is only a verb or adjective, not a noun that happens to end in one. */
function pureVerbStem(stem, tokenize) {
  const tokens = contentTokens(safeTokenize(kataToHira(stem), tokenize));
  if (!tokens.length || badFragment(tokens)) return false;
  if (tokens.some((token) => token.word_type === "UNKNOWN")) return false;
  const last = tokens.at(-1);
  if (last.pos !== "動詞" && last.pos !== "形容詞") return false;
  return tokens.every((token) => token.pos === "動詞" || token.pos === "形容詞" || token.pos === "接頭詞");
}

/**
 * A real conjugated ending (ます・た・て・たり・です), not a bare stem
 * kuromoji found inside a noun (あんぜ, ひよ, ほてる).
 */
function realConjugation(hiraText, tokens) {
  if (badFragment(tokens)) return false;
  const content = contentTokens(tokens);
  if (!content.length) return false;
  if (content.some((token) => token.word_type === "UNKNOWN" && [...String(token.surface_form || "")].length >= 3)) return false;
  const last = content.at(-1);
  const prev = content.at(-2);
  if (
    last.pos === "助動詞"
    && ["です", "ます", "た", "ない", "だ"].includes(last.basic_form)
    && /(?:ます|ません|ましょう|ました|です|でした|でしょう|ない|なかった|た|だ)$/u.test(hiraText)
  ) {
    if (last.basic_form === "です" || (last.basic_form === "だ" && last.surface_form === "だ")) return true;
    return content.some((token) => (
      (token.pos === "動詞" || token.pos === "形容詞")
      && token.pos_detail_1 !== "非自立"
      && token.pos_detail_1 !== "接尾"
    ));
  }
  if (last.pos === "助詞" && /^(?:て|で|たり|だり)$/u.test(last.surface_form || "")) {
    return Boolean(prev && (prev.pos === "動詞" || prev.pos === "形容詞"));
  }
  return false;
}

/**
 * A chunk that is one katakana run, plus at most a trailing particle, stays
 * one noun. Only the particle is written in hiragana. A dictionary verb
 * (ホテル → ほてる) therefore stays katakana, and so does アンゼン → あんぜ.
 * A chunk that already is a conjugated form (します、みたり、えらんで) still folds.
 */
function readChunk(body, tokenize) {
  if (!/^[ァ-ヶー]+$/u.test(body)) return safeTokenize(kataToHira(body), tokenize);
  const hiraText = kataToHira(body);
  if (CASE_PARTICLE_1.has(hiraText) || CASE_PARTICLE_2.has(hiraText)) return [particleToken(hiraText)];
  const kata = contentTokens(safeTokenize(body, tokenize));
  if (kata.length === 1 && kata[0].pos === "名詞" && kata[0].word_type !== "UNKNOWN") return kata;
  const peeled = splitCaseParticle(body);
  // で after a verb stem is て-form (えらんで). で after a noun is the particle.
  const conjunctiveDe = Boolean(peeled && peeled.tail === "で" && pureVerbStem(peeled.stem, tokenize));
  if (peeled && !conjunctiveDe) return [...nounToken(peeled.stem, tokenize), particleToken(peeled.tail)];
  const hira = safeTokenize(hiraText, tokenize);
  if (realConjugation(hiraText, hira)) return hira;
  return nounToken(body, tokenize);
}

/** One token list per spaced chunk, with the space left between chunks. */
function chunkTokens(body, tokenize) {
  const chunks = String(body || "").split(/[\s\u3000]+/u).filter(Boolean);
  const out = [];
  chunks.forEach((chunk, index) => {
    if (index) out.push(SPACE_TOKEN);
    const mark = chunk.match(/[。！？!?、，,]+$/u)?.[0] || "";
    const core = mark ? chunk.slice(0, -mark.length) : chunk;
    if (core) out.push(...readChunk(core, tokenize));
    if (mark) out.push(...safeTokenize(mark, tokenize));
  });
  return out;
}

function mixedSentence(body, tokenize) {
  let out = "";
  for (const piece of String(body || "").split(/([、，,])/u)) {
    if (!piece) continue;
    if (/^[、，,]$/u.test(piece)) {
      out += piece;
      continue;
    }
    for (const chunk of piece.split(/[\s\u3000・]+/u).filter(Boolean)) out += foldChunk(chunk, tokenize);
  }
  return out;
}

/** An unknown token that covers more than one spaced chunk is a failed reading. */
function spansChunks(tokens, body) {
  const lengths = String(body || "").split(/[\s\u3000]+/u).filter(Boolean)
    .map((chunk) => [...chunk.replace(/[。！？!?、，,]/gu, "")].length)
    .filter((length) => length > 0);
  if (lengths.length < 2) return false;
  const max = Math.max(...lengths);
  return (tokens || []).some((token) => (
    token?.word_type === "UNKNOWN" && [...String(token.surface_form || "")].length > max
  ));
}

function sentenceTokens(body, tokenize) {
  const hira = hiraganaSentence(body);
  const hiraTokens = safeTokenize(hira, tokenize);
  const mixed = mixedSentence(body, tokenize);
  if (!mixed || mixed === hira) {
    return spansChunks(hiraTokens, body) ? chunkTokens(body, tokenize) : hiraTokens;
  }
  const mixedTokens = safeTokenize(mixed, tokenize);
  const hiraSwallowed = spansChunks(hiraTokens, body);
  const mixedSwallowed = spansChunks(mixedTokens, body);
  if (hiraSwallowed && mixedSwallowed) return chunkTokens(body, tokenize);
  if (hiraSwallowed !== mixedSwallowed) return hiraSwallowed ? mixedTokens : hiraTokens;
  const rank = (list) => list.reduce((best, token) => {
    if (token?.pos === "助動詞" && (token.basic_form === "です" || token.basic_form === "ます")) return Math.max(best, 3);
    if (isRealPredicate(token)) return Math.max(best, 2);
    return best;
  }, 0);
  const hiraRank = rank(hiraTokens);
  const mixedRank = rank(mixedTokens);
  // A reading that still has です/ます beats one that swallowed the ending,
  // even when the swallowed reading has a lower unknown share.
  if ((hiraRank >= 3) !== (mixedRank >= 3)) return hiraRank >= 3 ? hiraTokens : mixedTokens;
  const hiraUnknown = unknownCharShare(hiraTokens);
  const mixedUnknown = unknownCharShare(mixedTokens);
  if (Math.abs(hiraUnknown - mixedUnknown) > 0.08) {
    return hiraUnknown < mixedUnknown ? hiraTokens : mixedTokens;
  }
  if (hiraRank !== mixedRank) return hiraRank > mixedRank ? hiraTokens : mixedTokens;
  return hiraUnknown <= mixedUnknown ? hiraTokens : mixedTokens;
}

const SMALL_KANA_RE = /[ゃゅょぁぃぅぇぉっ]/u;

/** A verb, adjective, or copula that is a real ending, not a one-kana fragment. */
function isRealPredicate(token) {
  if (!token) return false;
  const surface = String(token.surface_form || "");
  if (token.pos === "助動詞") {
    const basic = token.basic_form;
    if (basic === "です" || basic === "ます") return true;
    if (basic === "だ" && surface === "だ") return true;
    if (basic === "た" && (surface === "た" || surface === "だ")) return true;
    if (basic === "ない" && surface.startsWith("な")) return true;
    return false;
  }
  const lexical = (token.pos === "動詞" && token.pos_detail_1 === "自立")
    || (token.pos === "形容詞" && token.pos_detail_1 === "自立");
  const mora = [...surface].filter((ch) => !SMALL_KANA_RE.test(ch)).length;
  return Boolean(lexical && mora >= 2);
}

/** A folded verb counts only when this ending closes the clause. A mid-chunk stem does not. */
function isClauseEnding(token, prev) {
  if (!token) return false;
  if (token.pos === "助動詞" && (token.basic_form === "です" || (token.basic_form === "だ" && token.surface_form === "だ"))) {
    return true;
  }
  if (token.pos === "助動詞" && ["ます", "た", "ない"].includes(token.basic_form)) {
    return Boolean(prev && (prev.pos === "動詞" || prev.pos === "形容詞"));
  }
  if (token.pos === "助詞" && /^(?:て|で|たり|だり)$/u.test(token.surface_form || "")) {
    return Boolean(prev && (prev.pos === "動詞" || prev.pos === "形容詞"));
  }
  return false;
}

function contentBefore(tokens) {
  const content = contentTokens(tokens);
  while (content.length && content.at(-1).pos === "助詞" && /^(?:か|よ|ね|わ|な)$/u.test(content.at(-1).surface_form || "")) {
    content.pop();
  }
  return content;
}

function endsWithClausePredicate(tokens) {
  const content = contentBefore(tokens);
  if (content.length < 1) return false;
  return isClauseEnding(content.at(-1), content.at(-2));
}

function countClauseEndPredicates(tokens) {
  let count = 0;
  let prev = null;
  for (const token of tokens || []) {
    const blank = token?.pos === "記号" && (token.pos_detail_1 === "空白" || !String(token.surface_form || "").trim());
    if (blank) {
      prev = null;
      continue;
    }
    if (token?.pos === "記号") continue;
    if (isClauseEnding(token, prev)) count += 1;
    prev = token;
  }
  return count;
}

/** Every sentence ends in a real predicate, or is only a short set phrase. A noun list does not. */
function sentencesAreSpeech(tokens) {
  const groups = [];
  let current = [];
  const flush = () => {
    if (contentTokens(current).length) groups.push(current);
    current = [];
  };
  for (const token of tokens || []) {
    const surface = String(token?.surface_form || "");
    if (token?.pos === "記号" && /[。！？!?]/u.test(surface)) {
      flush();
      continue;
    }
    current.push(token);
  }
  flush();
  if (!groups.length) return false;
  const predicated = groups.some((group) => endsWithClausePredicate(group));
  return groups.every((group) => {
    if (endsWithClausePredicate(group)) return true;
    const content = contentTokens(group);
    if (content.length > 0 && content.every((token) => (
      token.pos === "感動詞" || token.pos === "接続詞" || token.pos === "フィラー"
    ))) return true;
    // A short set phrase next to real sentences (お大事に) is not a noun list.
    const chars = content.reduce((sum, token) => sum + [...String(token.surface_form || "")].length, 0);
    return predicated && chars > 0 && chars <= 8;
  });
}

/**
 * A katakana list written with commas and no spaces (ヒトリグラシ、ジッカ、…)
 * never becomes spaced tokens, so the list check never sees it. Read each
 * word on its own. Return those tokens only when they are still a list.
 */
function commaKatakanaList(raw, tokenize) {
  if (/[\s\u3000]/u.test(raw) || katakanaShare(raw) < 0.75) return null;
  const parts = String(raw || "").split(/[、，,]/u).map((part) => part.trim()).filter(Boolean);
  if (parts.length < 3) return null;
  // Keep each word in katakana. Folding it to hiragana invents verb fragments
  // and the list stops looking like a list.
  const tokens = [];
  parts.forEach((part, index) => {
    if (index) tokens.push(SPACE_TOKEN);
    tokens.push(...safeTokenize(part, tokenize));
  });
  if (!analyzeDelivery(parts.join(" "), tokens).listLike) return null;
  return tokens;
}

/**
 * Spaced katakana is one unknown noun per word. Split on sentence punctuation
 * first and leave each mark where it was. Within a sentence, fold kana and
 * drop the spaces, then tokenize that sentence once. When that reading glues
 * chunks into one unknown token, each chunk is read on its own instead. The
 * folded tokens are used only when they are clearly speech: mostly known, and
 * a predicate in each sentence. Otherwise the caller keeps the original
 * analysis, so a list stays a list. Returns null when there is nothing to fold.
 */
export function repairKanaTranscript(transcript, tokens, tokenize) {
  if (typeof tokenize !== "function") return null;
  const raw = String(transcript || "");
  if (spaceChunks(raw).length < 2) {
    const listed = commaKatakanaList(raw, tokenize);
    if (!listed) return null;
    return {
      text: raw.trim(),
      tokens: listed,
      better: false,
      predicateEachSentence: false,
      forceList: true,
    };
  }
  const kata = katakanaShare(raw) >= 0.75;
  // A digit or a symbol can be unknown inside an ordinary sentence. Fold only
  // when the unknown part is actually kana.
  const unknown = Boolean(tokens?.length)
    && unknownCharShare(tokens) >= 0.45
    && katakanaShare(raw) >= 0.3;
  // Mixed hiragana and katakana that the spaced reading calls a list.
  // Folding is still adopted only when the sentence reading is clearly better.
  const listed = Boolean(tokens?.length)
    && katakanaShare(raw) >= 0.3
    && analyzeDelivery(raw, tokens).listLike;
  if (!kata && !unknown && !listed) return null;
  const next = [];
  for (const part of raw.split(/(?<=[。！？!?])/u)) {
    if (!part) continue;
    const mark = part.match(/[。！？!?]$/u)?.[0] || "";
    const body = mark ? part.slice(0, -1) : part;
    next.push(...sentenceTokens(body, tokenize));
    if (mark) next.push(...safeTokenize(mark, tokenize));
  }
  if (!contentTokens(next).length) return null;
  const predicateEachSentence = sentencesAreSpeech(next);
  const chunkCount = raw.split(/(?<=[。！？!?])/u).reduce((sum, part) => {
    const body = part.replace(/[。！？!?]+$/u, "");
    return sum + spaceChunks(body).length;
  }, 0);
  const clauseEnds = countClauseEndPredicates(next);
  // One ます at the end of a short sentence still counts. One fragment in a
  // long noun dump does not: about one real ending per three chunks.
  const predicateDense = clauseEnds >= 1 && clauseEnds * 3 >= Math.max(chunkCount - 1, 1);
  const foldedUnknown = unknownCharShare(next);
  const originalUnknown = tokens?.length ? unknownCharShare(tokens) : 1;
  const auxiliary = (list) => (list || []).some((token) => (
    token?.pos === "助動詞"
    && (token.basic_form === "です" || token.basic_form === "ます" || token.basic_form === "た" || token.basic_form === "ない")
  ));
  // Spaced マス/デス is a noun to the tokenizer. Finding ます/です is the
  // improvement, even when the unknown-character share barely moves.
  const revealed = auxiliary(next) && !auxiliary(tokens);
  const foldedDelivery = analyzeDelivery(raw.trim(), next);
  const originalList = Boolean(tokens?.length && analyzeDelivery(raw.trim(), tokens).listLike);
  const hasParticle = next.some(isBindingParticleToken);
  // A fully known sentence, with a real particle, is better than a spaced list of the same words.
  const unlisted = originalList && hasParticle && !foldedDelivery.listLike && foldedUnknown <= 0.42;
  const improved = foldedUnknown + 0.12 < originalUnknown
    || (revealed && foldedUnknown <= originalUnknown + 0.15)
    || unlisted;
  const better = predicateEachSentence
    && predicateDense
    && foldedUnknown <= 0.68
    && improved
    && !foldedDelivery.listLike;
  return {
    text: raw.trim(),
    tokens: next,
    better,
    predicateEachSentence,
    predicateDense,
  };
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
    // A lone verb or adjective is a fragment. A clause needs a noun with its predicate.
    const wellFormed = meaningful.filter((clause) => (
      (clause.kind === "substantive" || clause.kind === "copulaFull")
      && (clause.predicates || []).length > 0
      && (clause.nouns || []).length > 0
    )).length;
    const repeatedThin = thinKeys.length >= 2 && new Set(thinKeys).size < thinKeys.length;
    const thinDump = copulaThin >= 2 && subKeys.size <= 1 && (repeatedThin || copulaThin >= 3 || bare >= 1);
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
    // Bare keywords are a list only when no clause pairs a noun with a predicate.
    // A particle in the sentence keeps a short real answer from looking like one.
    const bareDump = wellFormed < 2
      && !sentenceSizedKata
      && (
        bare >= 3
        || (caseChunks === 0 && bare >= 2 && subKeys.size <= 1 && (copulaThin >= 1 || substantive >= 1))
      );
    const glossary = chunkLengths.length >= 3 && chunkLengths.every((length) => length > 0 && length <= 10);
    const anyParticle = (tokens || []).some((token) => token?.pos === "助詞");
    // A spaced sentence with a particle is not a glossary. A spaced line with
    // no particle (毎朝 7 時に起きます) still is.
    const spaceSeparatedList = wellFormed < 2
      && (predicateCount === 0 || !anyParticle)
      && glossary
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
    // リンゴデス バナナデス is a copula list even after the spaces are folded away.
    // Kanji questions also contain several です, so this only applies to a katakana transcript.
    const desuCount = (tokens || []).filter((token) => token?.pos === "助動詞" && token.basic_form === "です").length;
    const lexicalSpeech = (tokens || []).some((token) => {
      if (token?.pos === "動詞" && token.pos_detail_1 === "自立") {
        const mora = [...String(token.surface_form || "")].filter((ch) => !SMALL_KANA_RE.test(ch)).length;
        return mora >= 2;
      }
      return token?.pos === "形容詞" && token.pos_detail_1 === "自立";
    });
    const desuDump = katakanaShare(transcript) >= 0.6 && desuCount >= 3 && !lexicalSpeech;
    const listLike = Boolean(spaceSeparatedList || thinDump || bareDump || variedList || stanceList || desuDump);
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
      wellFormed,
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
    wellFormed: boundClauses,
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

export function developmentCap(question, uniqueMora, delivery = null) {
  const min = Number(question?.grading?.syllables?.min) || 0;
  if (min < 24) return null;
  const ratio = (Number(uniqueMora) || 0) / min;
  if (ratio >= 0.9) return null;
  // Down to 35% of the minimum, keep the answer within a level of a full score.
  // Below that, a couple of real predicate clauses stay at Lv4. Fragments sit lower.
  if (ratio >= 0.35) return 7;
  if ((Number(delivery?.wellFormed) || 0) >= 2) return 4;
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
function distantAddressee(question) {
  const who = `${question?.interlocutor || ""}`;
  const cat = `${question?.category || ""} ${question?.title || ""}`;
  if (/친구|같은 반|동료/.test(who)) return false;
  if (/점원|역무|의사|상사|면접|거래처|선생|선배|호텔|손님/.test(who)) return true;
  if (question?.register === "honorific") return true;
  if (question?.task === "situation" && /문의|교환|클레임|호텔|분실|길 안내|상점|약국|상사|비즈니스/.test(cat)) {
    return true;
  }
  if (question?.register === "polite" && question?.task === "dialogue" && who && !/친구|동료|같은 반/.test(who)) {
    return true;
  }
  return false;
}

/** Plain endings, and none of the polite frames a clerk or a superior expects. */
function isPlainSpeech(text) {
  if (/です|ます|ません|ました|でしょう|ください|お願い|ござい|いたし|いただ|伺/.test(text)) return false;
  return /(?:だ|た|ない|ね|よ|な|う|る)(?:[。！？!?]|$)/.test(text)
    || /だよ|だね|じゃん|かな|んだけど|んだ/.test(text);
}

/**
 * Role-play answers that take the wrong act, or talk casually to a clerk,
 * stranger, or superior. Level cap only; keyword scoring is unchanged.
 * @returns {{ levelCap: number, reason: string } | null}
 */
export function roleplayAdjustment(question, transcript) {
  const task = question?.task;
  const role = task === "dialogue" || (task === "situation" && question?.subtype === "speech-act");
  if (!role) return null;
  const text = String(transcript || "");
  if (!text.trim()) return null;
  if (expectsRefusal(question)) {
    const signals = actSignals(text);
    const declines = signals.refuse
      || signals.apologize
      || /ちょっと|また今度|別の日|先約|都合|用事|シフト/.test(text);
    if (signals.accept && !declines) return { levelCap: 4, reason: "roleplay" };
  }
  if (distantAddressee(question) && isPlainSpeech(text)) {
    return { levelCap: 4, reason: "roleplay" };
  }
  return null;
}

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
