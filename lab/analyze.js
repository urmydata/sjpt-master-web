/**
 * Rule-based checks and robust parsing for the on-device lab.
 * Heuristics are intentionally narrow so a phone can compare them with an LLM.
 */

const PARTICLE_SKIP_NOUN = new Set(["代名詞", "非自立", "接尾", "数"]);
const VERB_COMPOUND = new Set([
  "する",
  "できる",
  "出来る",
  "いたす",
  "なさる",
  "される",
  "申し上げる",
  "いただく",
  "くださる",
  "ござる",
  "申す",
  "伺う",
  "うかがう",
  "参る",
  "まいる",
  "ある",
]);
const ADVERBIAL_NOUN = new Set(["直接", "たくさん", "大変", "もう", "ゆっくり", "すぐ", "ちょうど", "とても"]);
const INANIMATE = new Set(["予定", "用事", "都合", "時間", "先約"]);
const LOANWORDS = ["ビジー", "アテンド", "インポッシブル"];
const FILLER_PATTERN = /えーと|えーっと|えっと|あのー|そのー/g;

/** none, rieul (ㄹ), or another final consonant. Japanese ん counts as a consonant. */
export function finalBatchim(word) {
  const chars = [...String(word || "").trim()];
  while (chars.length && /[\s。、！？!?,.．]/u.test(chars[chars.length - 1])) chars.pop();
  if (!chars.length) return "none";
  const last = chars[chars.length - 1];
  if (last === "ー" || last === "－") return finalBatchim(chars.slice(0, -1).join(""));
  const code = last.codePointAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28;
    if (jong === 0) return "none";
    if (jong === 8) return "rieul";
    return "other";
  }
  if (last === "ん" || last === "ン" || last === "っ" || last === "ッ") return "other";
  return "none";
}

/** Pick 을/를, 은/는, 이/가, 과/와, or 으로/로 from the word's last sound. */
export function josa(word, kind) {
  const batchim = finalBatchim(word);
  if (kind === "을를") return batchim === "none" ? "를" : "을";
  if (kind === "은는") return batchim === "none" ? "는" : "은";
  if (kind === "이가") return batchim === "none" ? "가" : "이";
  if (kind === "과와") return batchim === "none" ? "와" : "과";
  if (kind === "으로로") return batchim === "other" ? "으로" : "로";
  return "";
}

/**
 * @param {string} raw
 * @returns {{ ok: true, errors: {span: string, issue: string, fix: string}[], rewrite: string, score: number | null, raw: string } | { ok: false, raw: string }}
 */
/**
 * Close a JSON object that ran out of tokens: finish a string, drop a dangling key, then close brackets.
 */
export function repairTruncatedJson(fragment) {
  let body = String(fragment || "").trim();
  const start = body.indexOf("{");
  if (start < 0) return "";
  body = body.slice(start);
  if (body.endsWith("\\")) body = body.slice(0, -1);

  const stack = [];
  let inString = false;
  let escape = false;
  for (let i = 0; i < body.length; i += 1) {
    const char = body[i];
    if (inString) {
      if (escape) escape = false;
      else if (char === "\\") escape = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{" || char === "[") stack.push(char);
    else if ((char === "}" || char === "]") && stack.length) stack.pop();
  }
  if (inString) body += '"';
  body = body.replace(/,\s*"(?:\\.|[^"\\])*"\s*:?\s*$/, "");
  body = body.replace(/,\s*$/, "");
  body = body.replace(/:\s*$/, ": null");
  for (let i = stack.length - 1; i >= 0; i -= 1) body += stack[i] === "{" ? "}" : "]";
  return body;
}

/** Empty think tags are not part of the answer. Non-empty think text stays visible. */
export function stripEmptyThink(raw) {
  return String(raw || "").replace(/<think>\s*<\/think>/gi, "").trim();
}

export function parseFeedback(raw) {
  const original = typeof raw === "string" ? raw : "";
  let text = original.replace(/<think>[\s\S]*?<\/think>/gi, " ");
  text = text.replace(/<think>[\s\S]*$/gi, " ").trim();
  text = text.replace(/```(?:json)?/gi, "").trim();
  const start = text.indexOf("{");
  if (start === -1) return { ok: false, raw: original.trim() };
  const slice = text.slice(start);
  const end = slice.lastIndexOf("}");

  let data = null;
  let repairedJson = false;
  if (end > 0) {
    try {
      data = JSON.parse(slice.slice(0, end + 1));
    } catch {
      data = null;
    }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    try {
      data = JSON.parse(repairTruncatedJson(slice));
      repairedJson = true;
    } catch {
      return { ok: false, raw: original.trim() };
    }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, raw: original.trim() };
  }

  const errors = Array.isArray(data.errors)
    ? data.errors.map(normalizeError).filter(Boolean)
    : [];
  const explanations = Array.isArray(data.explanations)
    ? data.explanations
        .map((entry) => {
          if (!entry || typeof entry !== "object") return null;
          const id = asId(entry.id);
          const ko = asText(entry.ko ?? entry.issue);
          if (!id && !ko) return null;
          return { id, ko };
        })
        .filter(Boolean)
    : [];
  const notes = Array.isArray(data.notes)
    ? data.notes
        .map((entry) => {
          if (!entry || typeof entry !== "object") return null;
          const span = asText(entry.span);
          const ko = asText(entry.ko ?? entry.text);
          if (!span && !ko) return null;
          return { span, ko };
        })
        .filter(Boolean)
    : [];
  const rewrite = typeof data.rewrite === "string" ? data.rewrite.trim() : "";
  const score = normalizeScore(data.score);
  if (!rewrite && errors.length === 0 && explanations.length === 0 && score === null) {
    return { ok: false, raw: original.trim() };
  }
  return { ok: true, errors, explanations, notes, rewrite, score, repairedJson, raw: original.trim() };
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

function asId(value) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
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
    if (isPlainEnding(token, next)) plain.push(token.surface_form);
    if (isCasualInterjection(token)) {
      const tail = next && (next.surface_form === "ね" || next.surface_form === "な") ? next.surface_form : "";
      plain.push(`${token.surface_form}${tail}`);
    }
    const iru = inanimateIru(list, i);
    if (iru) {
      findings.push(iru);
      continue;
    }
    const missing = missingParticle(list, i);
    if (missing) findings.push(missing);
    const wrong = wrongParticle(list, i);
    if (wrong) findings.push(wrong);
    const broken = brokenMasu(list, i);
    if (broken) findings.push(broken);
    if (isDoubleCaseParticle(token, next)) {
      findings.push({
        kind: "particle",
        span: `${token.surface_form}${next.surface_form}`,
        fix: token.surface_form,
        message: `조사가 겹칩니다: 「${token.surface_form}${next.surface_form}」`,
      });
    }
    if (token.pos === "フィラー" && !isDiscourseFiller(token, next)) {
      findings.push({
        kind: "filler",
        span: token.surface_form,
        fix: "",
        message: `필러 「${token.surface_form}」${josa(token.surface_form, "은는")} 빼는 편이 낫습니다.`,
      });
    }
  }

  for (const word of LOANWORDS) {
    if (!text.includes(word)) continue;
    const naForm = word === "ビジー" && text.includes("ビジーな");
    const span = naForm ? "ビジーな" : word;
    const fix = naForm ? "忙しい" : LOAN_FIX[word] || "";
    findings.push({
      kind: "loanword",
      span,
      fix,
      message: fix
        ? `「${span}」보다 「${fix}」가 자연스럽습니다.`
        : `부자연스러운 외래어 가능: 「${word}」`,
    });
  }

  for (const match of text.matchAll(FILLER_PATTERN)) {
    if (!findings.some((item) => item.kind === "filler" && item.message.includes(match[0]))) {
      findings.push({
        kind: "filler",
        span: match[0],
        fix: "",
        message: `필러: 「${match[0]}」`,
      });
    }
  }

  const politeFix = plain.map((surface) => plainStyleFix(surface, list)).filter((fix) => fix !== "");
  if (polite.length > 0 && plain.length > 0) {
    findings.unshift({
      kind: "politeness",
      span: unique(plain).join("·"),
      fix: unique(politeFix).join("·"),
      message: `정중체와 보통체가 섞여 있습니다. 정중: ${unique(polite).join("·")} / 보통·반말: ${unique(plain).join("·")}`,
    });
  } else if (plain.length > 0) {
    findings.unshift({
      kind: "politeness",
      span: unique(plain).join("·"),
      fix: unique(politeFix).join("·"),
      message: `보통체·반말로 보입니다. (${unique(plain).join("·")})`,
    });
  }

  return findings.map((item, index) => ({
    id: `f${index + 1}`,
    kind: item.kind,
    span: item.span || "",
    fix: item.fix || "",
    message: item.message,
  }));
}

const MOTION = new Set(["行く", "来る", "帰る", "行ける", "来れる", "うかがう", "伺う"]);
const OBJECT_VERBS = new Set(["見る", "食べる", "飲む", "読む", "聞く"]);
const LOAN_FIX = { ビジー: "忙しい", アテンド: "参加", インポッシブル: "無理" };

function fixPairs(item) {
  const span = item?.span || "";
  if (!span) return [];
  const fix = typeof item?.fix === "string" ? item.fix : "";
  if (span.includes("·") && fix.includes("·")) {
    const spans = span.split("·");
    const fixes = fix.split("·");
    if (spans.length === fixes.length) {
      return spans.map((part, index) => ({ span: part, fix: fixes[index] })).filter((pair) => pair.span);
    }
  }
  return [{ span, fix }];
}

export function applyRuleFixes(text, findings) {
  let result = String(text || "");
  const ordered = (findings || [])
    .flatMap(fixPairs)
    .filter((item) => item.span && result.includes(item.span))
    .sort((a, b) => b.span.length - a.span.length);
  for (const item of ordered) {
    const at = result.indexOf(item.span);
    if (at < 0) continue;
    if (item.fix) {
      let end = at + item.span.length;
      if (
        (item.span === "ごめん" || item.span.endsWith("ごめん")) &&
        !item.span.endsWith("ね") &&
        !item.span.endsWith("な") &&
        (result[end] === "ね" || result[end] === "な")
      ) {
        end += 1;
      }
      result = result.slice(0, at) + item.fix + result.slice(end);
      continue;
    }
    let end = at + item.span.length;
    if (result[end] === "、" || result[end] === " ") end += 1;
    result = result.slice(0, at) + result.slice(end);
  }
  return result.trim();
}

function surfaces(tokens) {
  return tokens.map((token) => token.surface_form).join("");
}

function verbTailEnd(tokens, verbIndex) {
  let end = verbIndex;
  const masu = tokens[end + 1];
  if (masu && masu.basic_form === "ます" && masu.conjugated_form === "未然形" && tokens[end + 2]?.surface_form === "ん") {
    return end + 2;
  }
  if (masu && masu.basic_form === "ます") return end + 1;
  return end;
}

function inanimateIru(tokens, index) {
  const noun = tokens[index];
  if (!INANIMATE.has(noun.surface_form) && !INANIMATE.has(noun.basic_form)) return null;
  let verbAt = -1;
  for (let i = index + 1; i < Math.min(tokens.length, index + 5); i += 1) {
    if (tokens[i].pos === "記号") break;
    if (tokens[i].pos === "動詞" && tokens[i].basic_form === "いる") {
      verbAt = i;
      break;
    }
  }
  if (verbAt < 0) return null;
  const end = verbTailEnd(tokens, verbAt);
  const slice = tokens.slice(index, end + 1);
  const negative = slice.some((token) => token.surface_form === "ん" || token.basic_form === "ない");
  return {
    kind: "iru",
    span: surfaces(slice),
    fix: `${noun.surface_form}が${negative ? "ありません" : "あります"}`,
    message: `사물 「${noun.surface_form}」${josa(noun.surface_form, "은는")} いる 대신 ある${josa("ある", "을를")} 씁니다.`,
  };
}

function missingParticle(tokens, index) {
  const token = tokens[index];
  const next = tokens[index + 1];
  if (!isMissingParticle(token, next, tokens, index)) return null;
  if (INANIMATE.has(token.surface_form) && next.basic_form === "いる") return null;
  const end = verbTailEnd(tokens, index + 1);
  const particle = MOTION.has(next.basic_form) ? "に" : "を";
  return {
    kind: "particle",
    span: surfaces(tokens.slice(index, end + 1)),
    fix: `${token.surface_form}${particle}${surfaces(tokens.slice(index + 1, end + 1))}`,
    message: `「${token.surface_form}」${josa(token.surface_form, "과와")} 동사 사이에 「${particle}」${josa(particle, "이가")} 없습니다.`,
  };
}

function wrongParticle(tokens, index) {
  const token = tokens[index];
  const next = tokens[index + 1];
  if (!next || token.pos !== "助詞" || token.pos_detail_1 !== "格助詞" || next.pos !== "動詞") return null;
  const previous = tokens[index - 1];
  const noun = previous && previous.pos === "名詞" ? previous.surface_form : "";
  let replacement = "";
  if (token.surface_form === "を" && MOTION.has(next.basic_form)) replacement = "に";
  if (token.surface_form === "に" && OBJECT_VERBS.has(next.basic_form)) replacement = "を";
  if (!replacement) return null;
  const end = verbTailEnd(tokens, index + 1);
  const start = noun ? index - 1 : index;
  const span = surfaces(tokens.slice(start, end + 1));
  const fix = `${noun}${replacement}${surfaces(tokens.slice(index + 1, end + 1))}`;
  return {
    kind: "particle",
    span,
    fix,
    message: `「${token.surface_form}」보다 「${replacement}」${josa(replacement, "이가")} 맞습니다.`,
  };
}

function brokenMasu(tokens, index) {
  const token = tokens[index];
  const next = tokens[index + 1];
  if (!isBrokenMasu(token, next)) return null;
  const stem = tokens[index - 1]?.pos === "動詞" ? tokens[index - 1] : null;
  const start = stem ? index - 1 : index;
  const ending = next.basic_form === "ない" ? "ません" : "ました";
  return {
    kind: "conjugation",
    span: surfaces(tokens.slice(start, index + 2)),
    fix: `${stem ? stem.surface_form : ""}${ending}`,
    message: `「${token.surface_form}${next.surface_form}」${josa(`${token.surface_form}${next.surface_form}`, "은는")} 「${ending}」${josa(ending, "으로로")} 바꿉니다.`,
  };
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
  if (token.basic_form === "だ" && token.conjugated_form === "基本形") {
    if (next?.surface_form === "と") return false;
    return isPlainEndingBoundary(next);
  }
  const predicate = token.pos === "動詞" || token.pos === "形容詞";
  if (!predicate || token.conjugated_form !== "基本形") return false;
  if (isPlainPredicateModifier(next)) return false;
  return isPlainEndingBoundary(next);
}

function isCasualInterjection(token) {
  if (token.pos !== "感動詞") return false;
  if (token.basic_form === "ごめんなさい" || token.surface_form === "ごめんなさい") return false;
  return token.surface_form.startsWith("ごめん") || token.basic_form === "ごめん";
}

function isPlainEndingBoundary(next) {
  if (!next) return true;
  if (next.pos === "記号") {
    if (next.surface_form === "「" || next.surface_form === "『") return false;
    return true;
  }
  if (next.pos === "助詞" && next.pos_detail_1 === "終助詞") return true;
  return false;
}

function isPlainPredicateModifier(next) {
  if (!next) return false;
  if (next.pos === "名詞") return true;
  if (next.pos === "助詞") {
    if (next.pos_detail_1 === "接続助詞") return true;
    if (next.pos_detail_1 === "連体化") return true;
    if (next.pos_detail_1 === "格助詞" && (next.surface_form === "が" || next.surface_form === "を" || next.surface_form === "に")) {
      return true;
    }
  }
  if (next.pos === "助動詞" && (next.basic_form === "だ" || next.basic_form === "た" || next.basic_form === "です")) return true;
  return false;
}

function isDiscourseFiller(token, next) {
  if (token.surface_form === "あの" && next?.surface_form === "う") return true;
  if (token.surface_form === "え" && (next?.surface_form === "えっ" || next?.surface_form === "っ")) return true;
  return false;
}

function plainStyleFix(surface, tokens) {
  if (surface === "だ") {
    for (let i = 1; i < tokens.length; i += 1) {
      if (tokens[i].surface_form !== "だ" || tokens[i].basic_form !== "だ") continue;
      if (tokens[i - 1]?.basic_form === "ます") return "";
    }
    return "です";
  }
  if (surface.startsWith("ごめん") && surface !== "ごめんなさい") return "すみません";
  return "";
}

function isContentNoun(token) {
  return token.pos === "名詞" && !PARTICLE_SKIP_NOUN.has(token.pos_detail_1);
}

function isMissingParticle(token, next, tokens, index) {
  if (!next || next.pos !== "動詞") return false;
  if (!isContentNoun(token)) return false;
  if (token.pos === "副詞") return false;
  if (token.pos_detail_1 === "助数詞" || token.pos_detail_1 === "数" || token.pos_detail_1 === "副詞可能") return false;
  if (ADVERBIAL_NOUN.has(token.surface_form) || ADVERBIAL_NOUN.has(token.basic_form)) return false;
  if (token.surface_form.startsWith("お") || token.surface_form.startsWith("ご")) return false;
  const prev = tokens[index - 1];
  if (prev && (prev.surface_form === "お" || prev.surface_form === "ご")) return false;
  if (token.surface_form === "申し訳" && next.basic_form === "ある") return false;
  if (VERB_COMPOUND.has(next.basic_form)) return false;
  return true;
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
