/**
 * WebLLM loader stub for ai-engine integration tests (see webllm-test-hook.mjs).
 * Hybrid polish simulators for the 20-case harness live in the same module.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyRuleFixes } from "../lab/analyze.js";
import { commentOnAnswer, judgeAiCase, tokensFromCase } from "../js/ai.js";
import { ruleFindings } from "../js/ai-comment.js";

export function mockEngine() {
  return {
    runtimeStatsText: async () => "",
    setInitProgressCallback: () => {},
    reload: async () => {},
    unload: async () => {},
    chat: {
      completions: {
        create: async () =>
          (async function* () {
            const rewrite =
              "申し訳ございませんが、週末は予定がありますので、パーティーに行けません。";
            yield {
              choices: [
                { delta: { content: `{"rewrite":${JSON.stringify(rewrite)},"score":5}` } },
              ],
            };
          })(),
      },
    },
  };
}

export async function CreateMLCEngine(modelId, opts) {
  opts?.initProgressCallback?.({ progress: 1, text: "ready" });
  return mockEngine();
}

export async function CreateWebWorkerMLCEngine() {
  throw new Error("worker unavailable in tests");
}

export async function deleteModelAllInfoInCache() {}

const fixture = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../js/ai-cases.json"), "utf8"),
);

/** Echo the repaired draft from the user message — should pass as llm-unchanged. */
export function makeEchoRepairGenerator() {
  return async (request) => {
    const user = request.messages?.find((m) => m.role === "user")?.content || "";
    const match = user.match(/「([^」]+)」/);
    const repaired = match?.[1] || "";
    return { raw: JSON.stringify({ rewrite: repaired, score: 3 }) };
  };
}

/** Prefix swap only — should pass validation when repair already fixed grammar. */
export function makeLightPolishGenerator() {
  return async (request) => {
    const user = request.messages?.find((m) => m.role === "user")?.content || "";
    const match = user.match(/「([^」]+)」/);
    let text = match?.[1] || "";
    if (text.startsWith("すみません、")) text = text.replace(/^すみません、/, "申し訳ございませんが、");
    return { raw: JSON.stringify({ rewrite: text, score: 4 }) };
  };
}

export async function runCaseWithGenerator(item, generate) {
  const tokens = tokensFromCase(item);
  const comment = await commentOnAnswer(
    { transcript: item.transcript, tokens, question: { id: item.questionId }, grade: { total: 0 } },
    { generate },
  );
  return judgeAiCase(item, { ...comment, modelRan: true, findings: comment.findings });
}

export async function runMockSuite(makeGenerator) {
  const verdicts = [];
  for (const item of fixture.cases) {
    const generate = makeGenerator(item);
    verdicts.push(await runCaseWithGenerator(item, generate));
  }
  return verdicts;
}

/** Put the raw transcript back — should fail validation and fall back to rules. */
export function makeReintroduceGenerator() {
  return (item) => async () => ({ raw: JSON.stringify({ rewrite: item.transcript, score: 2 }) });
}

export function passRate(verdicts) {
  if (!verdicts.length) return 0;
  return verdicts.filter((v) => v.pass).length / verdicts.length;
}

export { fixture, ruleFindings, applyRuleFixes };