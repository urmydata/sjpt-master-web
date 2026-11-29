/**
 * On-device commentary. Agent B owns this file.
 * M1 reuses the lab (Qwen3.5-2B, kuromoji rules own the finding, the model only rewrites).
 * This function must not edit GradeResult.total, breakdown, keywords, elements, or expected_level.
 * See docs/CONTRACTS.md. Do not change lab/ to make this work; wrap it from here.
 */

export class AiNotImplementedError extends Error {
  constructor() {
    super("commentOnAnswer는 아직 없습니다. js/ai.js의 Agent B가 실험실 모델을 감쌉니다. 점수는 바꾸지 않습니다.");
    this.name = "AiNotImplementedError";
  }
}

/**
 * @param {object} _input
 * @param {string} _input.transcript
 * @param {object} _input.question
 * @param {object} _input.grade Already final. Read it, do not return a replacement score.
 * @returns {Promise<{ rewrite: string | null, note: string | null, accepted: boolean }>}
 */
export async function commentOnAnswer(_input) {
  throw new AiNotImplementedError();
}
