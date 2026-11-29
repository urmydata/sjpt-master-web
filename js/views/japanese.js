/**
 * Shared Japanese rendering with optional ruby furigana.
 */

import { h } from "./dom.js";

/**
 * @param {{ text: string, reading?: string }[]} segments
 * @param {string} ja
 * @param {boolean} furiganaOn
 * @param {string} [className]
 */
function appendJaSegments(node, segments, ja, furiganaOn) {
  if (!furiganaOn || !segments?.length) {
    node.textContent = ja;
    return;
  }
  for (const segment of segments) {
    if (!segment.reading) {
      node.append(segment.text);
      continue;
    }
    node.append(h("ruby", {}, [segment.text, h("rt", {}, [segment.reading])]));
  }
}

export function renderJaParagraph(segments, ja, furiganaOn, className = "ja") {
  const paragraph = h("p", { class: className, lang: "ja" });
  appendJaSegments(paragraph, segments, ja, furiganaOn);
  return paragraph;
}

export function renderJaInline(segments, ja, furiganaOn, className = "ja") {
  const span = h("span", { class: className, lang: "ja" });
  appendJaSegments(span, segments, ja, furiganaOn);
  return span;
}

/**
 * Cloze prompt: blank is plain underscores without furigana inside it.
 *
 * @param {string} ja
 * @param {{ text: string, reading?: string }[]} segments
 * @param {string} blank
 * @param {boolean} furiganaOn
 */
export function renderClozePrompt(ja, segments, blank, furiganaOn) {
  const blankText = String(blank || "").trim();
  const index = blankText ? ja.indexOf(blankText) : -1;
  if (index < 0) return renderJaParagraph(segments, ja, furiganaOn);
  const clozeJa = `${ja.slice(0, index)}＿＿＿${ja.slice(index + blankText.length)}`;
  if (!furiganaOn || !segments?.length) {
    return h("p", { class: "ja", lang: "ja" }, [clozeJa]);
  }
  /** @type {{ text: string, reading?: string }[]} */
  const pieces = [];
  let cursor = 0;
  for (const segment of segments) {
    const text = segment.text;
    const start = cursor;
    const end = cursor + text.length;
    cursor = end;
    if (end <= index || start >= index + blankText.length) {
      pieces.push(segment);
      continue;
    }
    if (start < index) {
      pieces.push({ text: text.slice(0, index - start), reading: segment.reading });
    }
    if (start <= index && end > index && !pieces.some((piece) => piece.text === "＿＿＿")) {
      pieces.push({ text: "＿＿＿" });
    }
    if (end > index + blankText.length) {
      const from = Math.max(start, index + blankText.length);
      const slice = text.slice(from - start);
      if (slice) pieces.push({ text: slice, reading: segment.reading });
    }
  }
  return renderJaParagraph(pieces, clozeJa, true);
}