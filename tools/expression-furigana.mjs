/**
 * Build ja_furigana segments for expressions (Node + kuromoji).
 */


const KANJI = /\p{Script=Han}/u;

/** Fixed readings kuromoji gets wrong; matched before tokenizing. */
export const FIXED_READINGS = new Map([
  ["入社", "にゅうしゃ"],
  ["今年", "ことし"],
  ["一概", "いちがい"],
  ["日本語", "にほんご"],
  ["日本", "にほん"],
  ["一列", "いちれつ"],
  ["一泊", "いっぱく"],
  ["四日", "よっか"],
  ["降", "ふ"],
]);

/** Regex source per fixed key when the plain key would be too broad. */
const FIXED_SOURCE = new Map([["降", "(?<=雨が)降(?=り)"]]);

const NUM = { 一: "いち", 二: "に", 三: "さん", 四: "よん", 五: "ご", 六: "ろく", 七: "なな", 八: "はち", 九: "きゅう", 十: "じゅう" };
const SPECIAL = new Map([
  ["一人", "ひとり"], ["二人", "ふたり"], ["四時", "よじ"], ["九時", "くじ"], ["七時", "しちじ"],
  ["一年目", "いちねんめ"], ["四人", "よにん"], ["一枚", "いちまい"], ["一歳", "いっさい"], ["八歳", "はっさい"], ["十歳", "じゅっさい"],
]);
const COUNTER = { 時間: "じかん", 年目: "ねんめ", 時: "じ", 枚: "まい", 人: "にん", 歳: "さい" };

function readNumber(n) {
  if (n.length === 1) return NUM[n];
  if (n.length === 2 && n[0] === "十") return "じゅう" + NUM[n[1]];
  if (n.length === 2 && n[1] === "十") return NUM[n[0]] + "じゅう";
  if (n.length === 3 && n[1] === "十") return NUM[n[0]] + "じゅう" + NUM[n[2]];
  return null;
}

/**
 * Split text into fixed spans (with readings) and free spans for kuromoji.
 * @param {string} text
 * @param {boolean} afterTilde counter right after 〜 (pattern like 〜時です)
 */
function fixedSpans(text, afterTilde) {
  const re = new RegExp(
    `([一二三四五六七八九十]{1,3})(時間|年目|時|枚|人|歳)|${[...FIXED_READINGS.keys()].map((k) => FIXED_SOURCE.get(k) ?? k).join("|")}` + (afterTilde ? "|^(時間|年目|時|枚|人|歳)" : ""),
    "gu",
  );
  /** @type {{ text: string, reading?: string, fixed?: boolean }[]} */
  const out = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    let reading = null;
    if (m[1]) {
      reading = SPECIAL.get(m[0]) ?? (readNumber(m[1]) ? readNumber(m[1]) + COUNTER[m[2]] : null);
    } else if (m[3]) {
      reading = COUNTER[m[3]];
    } else {
      reading = FIXED_READINGS.get(m[0]);
    }
    if (!reading) continue;
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push({ text: m[0], reading, fixed: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/**
 * @param {string} [src]
 */
export function kataToHiragana(src) {
  if (!src) return "";
  return src.replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

const hira = (ch) => kataToHiragana(ch);

/** Put ruby only over kanji: peel kana shared with the reading (申し/もうし -> 申(もう)し, 飛び乗り -> 飛(と)び乗(の)り). */
function splitOkurigana(surface, reading) {
  let a = 0;
  while (a < surface.length - 1 && !KANJI.test(surface[a]) && hira(surface[a]) === reading[a]) a += 1;
  let b = 0;
  while (
    b < surface.length - a - 1 &&
    !KANJI.test(surface[surface.length - 1 - b]) &&
    hira(surface[surface.length - 1 - b]) === reading[reading.length - 1 - b]
  ) b += 1;
  const core = surface.slice(a, surface.length - b);
  const coreReading = reading.slice(a, reading.length - b);
  /** @type {{ text: string, reading?: string }[]} */
  const segs = [];
  if (a) segs.push({ text: surface.slice(0, a) });
  const mid = core.match(/^(\p{Script=Han}+)([^\p{Script=Han}]+)(.+)$/u);
  const at = mid ? coreReading.indexOf(hira(mid[2]), 1) : -1;
  if (mid && at > 0) {
    segs.push({ text: mid[1], reading: coreReading.slice(0, at) });
    segs.push(...splitOkurigana(mid[2] + mid[3], coreReading.slice(at)));
  } else {
    segs.push(coreReading && KANJI.test(core) ? { text: core, reading: coreReading } : { text: core });
  }
  if (b) segs.push({ text: surface.slice(surface.length - b) });
  return segs;
}

/**
 * @param {string} text
 * @param {import("@patdx/kuromoji").Tokenizer} tokenizer
 * @param {boolean} [afterTilde]
 * @returns {{ text: string, reading?: string }[]}
 */
export function tokenizeToFurigana(text, tokenizer, afterTilde = false) {
  if (!text) return [];
  /** @type {{ text: string, reading?: string }[]} */
  const segments = [];
  const push = (seg) => {
    const prev = segments[segments.length - 1];
    if (!seg.reading && prev && !prev.reading) prev.text += seg.text;
    else segments.push(seg);
  };
  for (const span of fixedSpans(text, afterTilde)) {
    if (span.fixed) {
      push({ text: span.text, reading: span.reading });
      continue;
    }
    for (const token of tokenizer.tokenize(span.text)) {
      const surface = token.surface_form;
      const reading = kataToHiragana(token.reading);
      if (KANJI.test(surface) && reading && reading !== "*") splitOkurigana(surface, reading).forEach(push);
      else push({ text: surface });
    }
  }
  return segments;
}

/**
 * @param {string} ja
 * @param {import("@patdx/kuromoji").Tokenizer} tokenizer
 */
export function buildJaFurigana(ja, tokenizer) {
  if (!ja) return [];
  const parts = ja.split("〜");
  /** @type {{ text: string, reading?: string }[]} */
  const segments = [];
  for (let i = 0; i < parts.length; i += 1) {
    if (i > 0) segments.push({ text: "〜" });
    segments.push(...tokenizeToFurigana(parts[i], tokenizer, i > 0));
  }
  return segments;
}