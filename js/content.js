/**
 * Loads data/questions.json. Shared by every screen. M1 agents read this
 * module and do not edit it. Schema: docs/CONTRACTS.md.
 */

export const PART_META = {
  1: { name: "자기소개", prep_sec: 0, answer_sec: 10 },
  2: { name: "그림 보고 답하기", prep_sec: 3, answer_sec: 6 },
  3: { name: "대화 완성", prep_sec: 2, answer_sec: 15 },
  4: { name: "일상 화제에 대해 설명하기", prep_sec: 15, answer_sec: 25 },
  5: { name: "의견 제시", prep_sec: 30, answer_sec: 50 },
  6: { name: "상황 대응", prep_sec: 30, answer_sec: 40 },
  7: { name: "스토리 구성", prep_sec: 30, answer_sec: 90 },
};

export const LEVELS = ["초급", "중급", "상급"];

/**
 * @param {string | URL} [url]
 * @returns {Promise<object[]>}
 */
export async function loadQuestions(url) {
  const target = url ?? new URL("../data/questions.json", import.meta.url);
  const response = await fetch(target);
  if (!response.ok) throw new Error(`문제 은행을 읽지 못했습니다 (${response.status}).`);
  const data = await response.json();
  if (!data || !Array.isArray(data.questions)) throw new Error("questions.json 형식이 아닙니다.");
  return data.questions;
}

/**
 * @param {object[]} questions
 * @returns {{ part: number, name: string, prep_sec: number, answer_sec: number, questions: object[] }[]}
 */
export function questionsByPart(questions) {
  return [1, 2, 3, 4, 5, 6, 7].map((part) => ({
    part,
    ...PART_META[part],
    questions: questions.filter((question) => question.part === part),
  }));
}
