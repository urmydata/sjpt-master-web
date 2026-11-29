/**
 * On-device commentary. Agent B owns this file.
 * Rules own the spans, fixes, and Korean explanations. The model only
 * rewrites, and only a rewrite the lab accepts is returned as `rewrite`.
 * This module does not edit GradeResult.
 * See docs/CONTRACTS.md.
 */
import { buildComment, completeWithFormat, ruleFindings } from "./ai-comment.js?v=__BUILD_SHA__";
import { generateRaw, modelIsReady as engineModelReady } from "./ai-engine.js?v=__BUILD_SHA__";
import { peekTokenizer, warmTokenizer } from "./grader-tokenize.js?v=__BUILD_SHA__";

export { LABEL_AI, LABEL_CLEAN, LABEL_RULES, judgeAiCase, passRate, tokensFromCase } from "./ai-comment.js?v=__BUILD_SHA__";
export { describeProgress } from "./ai-progress.js?v=__BUILD_SHA__";
export {
  MANAGED_MODEL_IDS,
  checkCapability,
  deleteModel,
  getAiState,
  prepareModel,
  warmUp,
} from "./ai-engine.js?v=__BUILD_SHA__";
export { warmTokenizer } from "./grader-tokenize.js?v=__BUILD_SHA__";

export function modelIsReady() {
  return engineModelReady();
}

export class AiNotImplementedError extends Error {
  constructor() {
    super("commentOnAnswer는 아직 없습니다. js/ai.js의 Agent B가 실험실 모델을 감쌉니다. 점수는 바꾸지 않습니다.");
    this.name = "AiNotImplementedError";
  }
}

/**
 * @param {object} input
 * @param {string} input.transcript
 * @param {object} input.question
 * @param {object} [input.grade] Already final. Read it, do not replace the score.
 * @param {object[]} [input.tokens] kuromoji tokens. Optional when the tokenizer is warm.
 * @param {{ generate?: (request: object) => Promise<{ raw: string }>, llm?: boolean }} [options]
 *   `llm: false` keeps the rules (findings, Korean messages, repair) and does not call the model.
 * @returns {Promise<{ rewrite: string | null, note: string | null, accepted: boolean, label: string | null, findings: object[], naturalness: number | null, repair: string | null, source: string, warnings: string[] }>}
 */
export async function commentOnAnswer(input = {}, options = {}) {
  const transcript = String(input?.transcript || "");
  const tokens = await tokensFor(input, transcript);
  const findings = ruleFindings(transcript, tokens);
  if (!transcript || options.llm === false) return buildComment({ transcript, findings, modelRan: false });
  const generate = options.generate;
  if (typeof generate === "function") {
    try {
      const outcome = await completeWithFormat(generate, transcript, findings);
      return buildComment({ transcript, findings, raw: outcome.raw, modelRan: true });
    } catch {
      return buildComment({ transcript, findings, modelRan: false });
    }
  }
  if (!engineModelReady()) return buildComment({ transcript, findings, modelRan: false });
  try {
    const raw = await generateRaw(transcript, findings);
    return buildComment({ transcript, findings, raw: raw || "", modelRan: Boolean(raw) });
  } catch {
    return buildComment({ transcript, findings, modelRan: false });
  }
}

/**
 * Use tokens the caller already has. Otherwise wait until kuromoji is warm,
 * so a cold peek does not come back as an empty finding list.
 * @param {object} input
 * @param {string} transcript
 */
async function tokensFor(input, transcript) {
  if (Array.isArray(input?.tokens)) return input.tokens;
  let tokenizer = peekTokenizer();
  if (!tokenizer) {
    try {
      tokenizer = await warmTokenizer();
    } catch {
      tokenizer = peekTokenizer();
    }
  }
  if (!tokenizer || typeof tokenizer.tokenize !== "function") return [];
  try {
    return tokenizer.tokenize(transcript);
  } catch {
    return [];
  }
}
