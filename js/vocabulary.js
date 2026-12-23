/**
 * Load and filter the vocabulary catalog.
 */

export const VOCAB_DECKS = [
  ["A", "숫자·수사·조수사"],
  ["B", "위치·방향어"],
  ["C", "그림 묘사 동사"],
  ["D", "일상·경험 어휘"],
  ["E", "사회·의견 어휘"],
  ["F", "논리 연결어"],
  ["G", "상황 대응 어휘"],
  ["H", "말투별 짝 표현"],
  ["I", "감정·반응어"],
];

export const VOCAB_LEVELS = ["초급", "중급", "상급"];

const DECK_LABEL = Object.fromEntries(VOCAB_DECKS);

/**
 * @param {string | URL} [url]
 */
export async function loadVocabulary(url) {
  const target = url ?? new URL("../data/vocabulary.json", import.meta.url);
  const response = await fetch(target);
  if (!response.ok) throw new Error(`단어 목록을 읽지 못했습니다 (${response.status}).`);
  const data = await response.json();
  if (!data || !Array.isArray(data.words)) throw new Error("vocabulary.json 형식이 아닙니다.");
  return data.words;
}

/**
 * @param {string} deck
 */
export function deckLabel(deck) {
  return DECK_LABEL[deck] || deck;
}

/**
 * @param {object[]} words
 * @param {object} filter
 * @param {object} [cards]
 */
export function filterVocabulary(words, filter = {}, cards = {}) {
  return (words ?? []).filter((word) => {
    if (filter.deck && filter.deck !== "all" && word.deck !== filter.deck) return false;
    if (filter.part && filter.part !== "all" && !(word.parts || []).includes(Number(filter.part))) return false;
    if (filter.register && filter.register !== "all" && word.register !== filter.register) return false;
    if (filter.level && filter.level !== "all" && word.level !== filter.level) return false;
    const card = cards[word.id];
    if (filter.status === "new" && card) return false;
    if (filter.status === "due" && !(card && card.due_at && card.due_at <= Date.now())) return false;
    if (filter.status === "weak" && !(card && (card.fail > 0 || card.last === "fail"))) return false;
    if (filter.starred && !filter.starredIds?.includes(word.id)) return false;
    return true;
  });
}

/**
 * Words whose Japanese form appears in a model answer.
 * @param {string} text
 * @param {object[]} words
 */
export function wordsInText(text, words) {
  const hay = String(text ?? "").replace(/\s+/g, "");
  if (!hay) return [];
  return (words ?? []).filter((word) => {
    const needle = String(word.ja ?? "").replace(/\s+/g, "").replace(/^〜/, "");
    return needle.length >= 2 && hay.includes(needle);
  });
}
