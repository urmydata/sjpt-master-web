/**
 * Drill pass/fail for expressions. Does not import grader-match.
 */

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
 * @param {string} text
 */
export function compact(text) {
  return String(text ?? "")
    .normalize("NFKC")
    .replace(/\s+/g, "");
}

/**
 * @param {string} text
 */
export function fold(text) {
  let out = compact(text);
  out = out.replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
  out = out.replace(/ー/g, "");
  out = out.replace(/すいません/g, "すみません");
  return out;
}

/**
 * @param {Set<string>} set
 * @param {string} form
 */
function addForm(set, form) {
  const text = compact(form);
  if ([...text].length >= 2) set.add(text);
}

/**
 * @param {Set<string>} set
 * @param {string} word
 */
function conjugateDictionary(set, word) {
  const w = compact(word);
  if (!w) return;
  addForm(set, w);
  if (w.endsWith("する") && [...w].length > 2) {
    const stem = w.slice(0, -2);
    for (const ending of ["する", "します", "しました", "して", "した", "しない", "しません"]) {
      addForm(set, stem + ending);
    }
    return;
  }
  const list = [...w];
  const last = list.at(-1);
  const stem = list.slice(0, -1).join("");
  if (!stem || !last) return;
  const prev = list.at(-2);
  const ichidan = last === "る" && !GODAN_RU.has(w) && (I_ROW.has(prev) || E_ROW.has(prev));
  if (ichidan) {
    for (const ending of ["る", "ます", "ました", "ません", "て", "た", "ない", "ています", "ております"]) {
      addForm(set, stem + ending);
    }
    addForm(set, stem);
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

/**
 * @param {string} word
 */
export function conjugate(word) {
  const set = new Set();
  conjugateDictionary(set, word);
  return [...set];
}

/**
 * @param {string} hayCompact
 * @param {string} hayFold
 * @param {{ kind: string, value?: string, regex?: string, conjugate?: boolean }} matcher
 */
function matcherHits(hayCompact, hayFold, matcher) {
  if (matcher.kind === "pattern") {
    let re;
    try {
      re = new RegExp(matcher.regex);
    } catch {
      return false;
    }
    return re.test(hayCompact) || re.test(hayFold);
  }
  if (matcher.kind !== "text") return false;
  const needle = compact(matcher.value);
  if (!needle) return false;
  const endsPolite = /(?:ます|ました|です)$/.test(needle);
  const forms = endsPolite || matcher.conjugate !== true ? [needle] : conjugate(matcher.value);
  if (!forms.includes(needle)) forms.unshift(needle);
  for (const form of forms) {
    const c = compact(form);
    const f = fold(form);
    if (hayCompact.includes(c) || hayFold.includes(f)) return true;
  }
  return false;
}

/**
 * @param {string} transcript
 * @param {object} expression
 * @returns {{ pass: boolean, reason: string | null }}
 */
export function matchExpression(transcript, expression) {
  const hayCompact = compact(transcript);
  const hayFold = fold(transcript);
  if (!hayCompact) return { pass: false, reason: "empty" };

  for (const matcher of expression.matchers ?? []) {
    if (matcherHits(hayCompact, hayFold, matcher)) return { pass: true, reason: null };
  }

  const reading = fold(expression.reading ?? "");
  if (expression.reading_match && reading.length >= 4 && hayFold.includes(reading)) {
    return { pass: true, reason: null };
  }

  return { pass: false, reason: "miss" };
}