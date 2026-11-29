/**
 * Rule-based checks and robust parsing for the on-device lab.
 * Heuristics are intentionally narrow so a phone can compare them with an LLM.
 */

const PARTICLE_SKIP_NOUN = new Set(["代名詞", "非自立", "接尾", "数"]);
const VERB_COMPOUND = new Set(["する", "できる", "出来る"]);
const INANIMATE = new Set(["予定", "用事", "都合", "時間", "先約"]);
const LOANWORDS = ["ビジー", "アテンド", "インポッシブル"];
const FILLER_PATTERN = /えーと|えーっと|えっと|あのー|そのー/g;

/**
 * @param {string} raw
 * @returns {{ ok: true, errors: {span: string, issue: string, fix: string}[], rewrite: string, score: number | null, raw: string } | { ok: false, raw: string }}
 */
export function parseFeedback(raw) {
  const original = typeof raw === "string" ? raw : "";
  let text = original.replace(/<think>[\s\S]*?<\/think>/gi, " ").trim();
  text = text.replace(/```(?:json)?/gi, "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return { ok: false, raw: original.trim() };

  let data;
  try {
    data = JSON.parse(text.slice(start, end + 1));
  } catch {
    return { ok: false, raw: original.trim() };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, raw: original.trim() };
  }

  const errors = Array.isArray(data.errors)
    ? data.errors.map(normalizeError).filter(Boolean)
    : [];
  const rewrite = typeof data.rewrite === "string" ? data.rewrite.trim() : "";
  const score = normalizeScore(data.score);
  if (!rewrite && errors.length === 0 && score === null) {
    return { ok: false, raw: original.trim() };
  }
  return { ok: true, errors, rewrite, score, raw: original.trim() };
}

function normalizeError(entry) {
  if (!entry || typeof entry !== "object") return null;
  const span = asText(entry.span ?? entry.original ?? entry.text);
  const issue = asText(entry.issue ?? entry.reason ?? entry.comment);
  const fix = asText(entry.fix ?? entry.correction ?? entry.corrected);
  if (!span && !issue && !fix) return null;
  return { span, issue, fix };
}

function normalizeScore(value) {
  const score = typeof value === "string" ? Number(value.trim()) : Number(value);
  if (!Number.isInteger(score) || score < 1 || score > 5) return null;
  return score;
}

function asText(value) {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * @param {string} text
 * @param {Array<Record<string, string>>} tokens kuromoji Ipadic features
 * @returns {{ kind: string, message: string }[]}
 */
export function analyzeJapanese(text, tokens) {
  const findings = [];
  const polite = [];
  const plain = [];
  const list = Array.isArray(tokens) ? tokens : [];

  for (let i = 0; i < list.length; i += 1) {
    const token = list[i];
    const next = list[i + 1];

    if (isPolite(token)) polite.push(token.surface_form);
    if (isPlainEnding(token, next) || isCasualInterjection(token)) {
      plain.push(token.surface_form);
    }
    if (isMissingParticle(token, next)) {
      findings.push({
        kind: "particle",
        message: `조사 누락 가능: 「${token.surface_form}」 바로 뒤에 동사 「${next.surface_form}」가 있습니다.`,
      });
    }
    if (isInanimateIru(list, i)) {
      findings.push({
        kind: "iru",
        message: `「${token.surface_form}」는 사물이라 いる보다 ある이 자연스러운 경우가 많습니다.`,
      });
    }
    if (isBrokenMasu(token, next)) {
      findings.push({
        kind: "conjugation",
        message: `활용 오류 가능: 「${token.surface_form}${next.surface_form}」. ます의 기본형 뒤에 ない나 た를 바로 붙이지 않습니다.`,
      });
    }
    if (isDoubleCaseParticle(token, next)) {
      findings.push({
        kind: "particle",
        message: `조사가 겹칩니다: 「${token.surface_form}${next.surface_form}」`,
      });
    }
    if (token.pos === "フィラー") {
      findings.push({ kind: "filler", message: `필러: 「${token.surface_form}」` });
    }
  }

  for (const word of LOANWORDS) {
    if (text.includes(word)) {
      findings.push({
        kind: "loanword",
        message: `부자연스러운 외래어 가능: 「${word}」`,
      });
    }
  }

  for (const match of text.matchAll(FILLER_PATTERN)) {
    if (!findings.some((item) => item.kind === "filler" && item.message.includes(match[0]))) {
      findings.push({ kind: "filler", message: `필러: 「${match[0]}」` });
    }
  }

  if (polite.length > 0 && plain.length > 0) {
    findings.unshift({
      kind: "politeness",
      message: `정중체와 보통체가 섞여 있습니다. 정중: ${unique(polite).join("·")} / 보통·반말: ${unique(plain).join("·")}`,
    });
  } else if (plain.length > 0) {
    findings.unshift({
      kind: "politeness",
      message: `보통체·반말로 보입니다. です·ます로 맞췄는지 확인하세요. (${unique(plain).join("·")})`,
    });
  }

  return findings;
}

export const FINDING_LABELS = {
  politeness: "경어",
  particle: "조사",
  iru: "ある·いる",
  conjugation: "활용",
  filler: "필러",
  loanword: "어휘",
};

function isPolite(token) {
  return token.basic_form === "ます" || token.basic_form === "です";
}

function isPlainEnding(token, next) {
  if (token.basic_form === "だ" && token.conjugated_form === "基本形") return true;
  const predicate = token.pos === "動詞" || token.pos === "形容詞";
  return predicate && token.conjugated_form === "基本形" && isClauseBoundary(next);
}

function isCasualInterjection(token) {
  if (token.pos !== "感動詞") return false;
  return token.surface_form.startsWith("ごめん") || token.basic_form === "ごめん";
}

function isClauseBoundary(next) {
  if (!next) return true;
  if (next.pos === "記号") return true;
  if (next.pos !== "助詞") return false;
  return next.pos_detail_1 === "終助詞" || next.pos_detail_1 === "接続助詞";
}

function isContentNoun(token) {
  return token.pos === "名詞" && !PARTICLE_SKIP_NOUN.has(token.pos_detail_1);
}

function isMissingParticle(token, next) {
  if (!next || !isContentNoun(token) || next.pos !== "動詞") return false;
  return !VERB_COMPOUND.has(next.basic_form);
}

function isInanimateIru(tokens, index) {
  const token = tokens[index];
  if (!INANIMATE.has(token.surface_form) && !INANIMATE.has(token.basic_form)) return false;
  for (let i = index + 1; i < Math.min(tokens.length, index + 4); i += 1) {
    const next = tokens[i];
    if (next.pos === "記号") break;
    if (next.pos === "動詞" && next.basic_form === "いる") return true;
  }
  return false;
}

function isBrokenMasu(token, next) {
  if (!next || token.basic_form !== "ます" || token.conjugated_form !== "基本形") return false;
  return next.basic_form === "ない" || next.basic_form === "た";
}

function isDoubleCaseParticle(token, next) {
  if (!next) return false;
  return (
    token.pos === "助詞" &&
    token.pos_detail_1 === "格助詞" &&
    next.pos === "助詞" &&
    next.pos_detail_1 === "格助詞"
  );
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}
