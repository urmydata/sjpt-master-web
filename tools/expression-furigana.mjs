/**
 * Build ja_furigana segments for expressions (Node + kuromoji).
 */

import { parseFurigana } from "./build-content.mjs";

const KANJI = /\p{Script=Han}/u;

/** When kuromoji splits a fixed compound, replace the span with this reading. */
export const COMPOUND_READINGS = new Map([
  ["三年目", "さんねんめ"],
  ["十時", "じゅうじ"],
  ["二枚", "にまい"],
]);

/** Phrase-level markup before single-word compounds. */
const PHRASE_MARKS = [
  ["入社三年目", "入社(にゅうしゃ)三年目(さんねんめ)"],
];

/**
 * @param {string} [src]
 */
export function kataToHiragana(src) {
  if (!src) return "";
  return src.replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

/**
 * @param {string} ja
 */
export function applyCompoundReadings(ja) {
  let out = ja;
  for (const [from, to] of PHRASE_MARKS) {
    if (out.includes(from)) out = out.split(from).join(to);
  }
  for (const [word, reading] of COMPOUND_READINGS) {
    if (!out.includes(word) || out.includes(`${word}(`)) continue;
    if (word === "三年目") {
      out = out.replace(/(?<!入社)三年目(?!\()/g, `三年目(${reading})`);
      continue;
    }
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(escaped, "g"), `${word}(${reading})`);
  }
  return out;
}

/**
 * @param {string} text
 * @param {import("@patdx/kuromoji").Tokenizer} tokenizer
 * @returns {{ text: string, reading?: string }[]}
 */
export function tokenizeToFurigana(text, tokenizer) {
  if (!text) return [];
  const marked = applyCompoundReadings(text);
  if (marked.includes("(")) return parseFurigana(marked);
  const tokens = tokenizer.tokenize(text);
  /** @type {{ text: string, reading?: string }[]} */
  const segments = [];
  let plain = "";
  const flush = () => {
    if (!plain) return;
    segments.push({ text: plain });
    plain = "";
  };
  for (const token of tokens) {
    const surface = token.surface_form;
    const reading = kataToHiragana(token.reading);
    if (KANJI.test(surface) && reading) {
      flush();
      segments.push({ text: surface, reading });
    } else {
      plain += surface;
    }
  }
  flush();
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
    segments.push(...tokenizeToFurigana(parts[i], tokenizer));
  }
  return segments;
}