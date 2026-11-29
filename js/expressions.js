/**
 * Load and filter expressions catalog.
 */

export const EXPRESSION_FUNCTIONS = [
  ["self-intro", "자기소개"],
  ["picture", "그림 위치·동작"],
  ["quick-agree", "즉답·수긍"],
  ["quick-decline", "즉답·거절"],
  ["quick-apologize", "즉답·사과"],
  ["quick-request", "즉답·요청"],
  ["habit", "습관"],
  ["experience", "경험"],
  ["claim", "주장"],
  ["reason", "이유"],
  ["example", "예시"],
  ["counter", "반론"],
  ["conclusion", "결론"],
  ["comparison", "비교"],
  ["role-request", "역할·부탁"],
  ["complaint", "역할·불만"],
  ["inquiry", "역할·문의"],
  ["refusal", "역할·정중 거절"],
  ["honorific", "경어"],
  ["connector", "이야기 연결"],
  ["filler", "필러·완곡"],
];

export const EXPRESSION_PARTS = [
  { key: "all", label: "전체" },
  { key: "1", label: "1 자기소개" },
  { key: "2", label: "2 그림" },
  { key: "3", label: "3 즉답" },
  { key: "4", label: "4 짧은 응답" },
  { key: "5", label: "5 의견" },
  { key: "6", label: "6 역할극" },
  { key: "7", label: "7 이야기" },
  { key: "0", label: "공통" },
];

export const EXPRESSION_LEVELS = ["초급", "중급", "상급"];

const FUNCTION_LABEL = Object.fromEntries(EXPRESSION_FUNCTIONS);

/**
 * @param {string | URL} [url]
 */
export async function loadExpressions(url) {
  const target = url ?? new URL("../data/expressions.json", import.meta.url);
  const response = await fetch(target);
  if (!response.ok) throw new Error(`표현 목록을 읽지 못했습니다 (${response.status}).`);
  const data = await response.json();
  if (!data || !Array.isArray(data.expressions)) throw new Error("expressions.json 형식이 아닙니다.");
  return data.expressions;
}

/**
 * @param {string} fn
 */
export function functionLabel(fn) {
  return FUNCTION_LABEL[fn] ?? fn;
}

/**
 * @param {number} part
 */
export function partLabel(part) {
  const row = EXPRESSION_PARTS.find((p) => String(p.key) === String(part));
  return row?.label ?? `part ${part}`;
}