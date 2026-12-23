/**
 * Spoken-recall matching for vocabulary cards.
 * NFKC, then strip whitespace, punctuation, and commas.
 * Non-H decks may drop a trailing です. Deck H never strips endings.
 */

const STRIP = /[\s\u3000、。，．,.!?！？「」『』（）()・…―\-~～／/]/g;

/**
 * @param {string} text
 */
export function normalizeVocabText(text) {
  return String(text ?? "")
    .normalize("NFKC")
    .replace(STRIP, "");
}

/**
 * @param {string} text
 * @param {{ deck?: string }} [word]
 */
export function prepareSpoken(text, word = {}) {
  let out = normalizeVocabText(text);
  if (word.deck !== "H") out = out.replace(/です$/u, "");
  return out;
}

/**
 * @param {object} word
 * @returns {string[]}
 */
export function acceptedForms(word) {
  const forms = new Set();
  const push = (value) => {
    const prepared = prepareSpoken(value, word);
    if (prepared) forms.add(prepared);
    const raw = normalizeVocabText(value);
    if (raw) forms.add(raw);
  };
  push(word?.ja);
  push(word?.reading);
  for (const item of word?.accept ?? []) push(item);
  return [...forms];
}

/**
 * @param {string} spoken
 * @param {object} word
 */
export function matchVocabulary(spoken, word) {
  const heard = prepareSpoken(spoken, word);
  if (!heard) return { pass: false, heard: "", expected: word?.ja || "" };
  const forms = acceptedForms(word);
  const pass = word?.deck === "H"
    ? forms.some((form) => form === heard)
    : forms.some((form) => form === heard || (form.length >= 2 && (heard.includes(form) || form.includes(heard))));
  return { pass, heard, expected: word?.ja || "" };
}
