import {
  checkCapability,
  commentOnAnswer,
  deleteModel,
  getAiState,
  judgeAiCase,
  passRate,
  prepareModel,
  tokensFromCase,
  warmTokenizer,
  warmUp,
} from "../js/ai.js?v=__BUILD_SHA__";
import { modelRequest, ruleFindings } from "../js/ai-comment.js?v=__BUILD_SHA__";

const statusNode = document.querySelector("#status");
const progressNode = document.querySelector("#progress");
const outputNode = document.querySelector("#output");

function write(text) {
  outputNode.textContent = text;
}

async function loadCases() {
  const response = await fetch(new URL("../js/ai-cases.json", import.meta.url));
  if (!response.ok) throw new Error(`fixture ${response.status}`);
  const data = await response.json();
  return data.cases;
}

document.querySelector("#cap").addEventListener("click", async () => {
  const cap = await checkCapability();
  statusNode.textContent = cap.rulesOnly
    ? `규칙만 사용합니다. ${cap.reason}`
    : `WebGPU 사용 가능. shader-f16 ${cap.shaderF16 ? "있음" : "없음"}. 모델 ${cap.modelId}`;
});

document.querySelector("#prep").addEventListener("click", async () => {
  statusNode.textContent = "모델을 받는 중입니다. Wi-Fi에서 진행하세요.";
  const result = await prepareModel({
    onProgress(snap) {
      const mb = (bytes) => `${Math.round(bytes / 1e6)}MB`;
      const speed = snap.bytesPerSecond ? `${mb(snap.bytesPerSecond)}/s` : "—";
      const eta = snap.etaSec == null ? "—" : `${Math.ceil(snap.etaSec)}초`;
      progressNode.textContent = `${snap.text || "받는 중"} · ${mb(snap.loaded)} / ${snap.total ? mb(snap.total) : "—"} · ${speed} · 남은 시간 ${eta}`;
    },
  });
  statusNode.textContent = result.ok ? `모델을 올렸습니다. ${result.modelId}` : `모델을 올리지 않습니다. ${result.reason || "규칙만"}`;
});

document.querySelector("#warm").addEventListener("click", async () => {
  statusNode.textContent = "워밍업 중입니다.";
  const result = await warmUp({
    onProgress(snap) {
      progressNode.textContent = snap.text || "";
    },
  });
  statusNode.textContent = result.ok ? `워밍업 완료 ${Math.round(result.ms)}ms` : "워밍업을 건너뜁니다. 규칙만 사용합니다.";
});

document.querySelector("#drop").addEventListener("click", async () => {
  const result = await deleteModel();
  statusNode.textContent = `삭제한 모델: ${result.deleted.join(", ")}`;
});

document.querySelector("#run").addEventListener("click", async () => {
  const cases = await loadCases();
  statusNode.textContent = "kuromoji 사전을 불러옵니다.";
  let tokenizer = null;
  try {
    tokenizer = await warmTokenizer();
  } catch (error) {
    statusNode.textContent = `사전을 불러오지 못했습니다. 고정 토큰으로 검사합니다. ${error.message}`;
  }
  const lines = [];
  const verdicts = [];
  const comments = [];
  const modelReady = Boolean(getAiState().modelId);
  for (const item of cases) {
    const tokens = tokenizer ? tokenizer.tokenize(item.transcript) : tokensFromCase(item);
    const findings = ruleFindings(item.transcript, tokens);
    const llmIn = modelRequest(item.transcript, findings).messages[1]?.content || "";
    const started = performance.now();
    const comment = await commentOnAnswer({
      transcript: item.transcript,
      tokens,
      question: { id: item.questionId, part: item.part },
      grade: { total: 0, source: "rules" },
    });
    const ms = performance.now() - started;
    const verdict = judgeAiCase(item, { ...comment, modelRan: modelReady });
    verdicts.push(verdict);
    comments.push(comment);
    lines.push(
      `${item.id}\t${ms.toFixed(0)}ms\t${verdict.pass ? "통과" : "실패"}\t규칙 ${verdict.rulesOk ? "예" : "아니오"}\t${comment.label || "없음"}\t${comment.source}`,
    );
    if (modelReady) {
      lines.push(`  LLM入力: ${comment.llmUserPrompt || llmIn}`);
      lines.push(`  LLM生出力: ${comment.llmRaw ?? "—"}`);
    }
  }
  const passed = verdicts.filter((item) => item.pass).length;
  const rate = passRate(verdicts);
  const polishPass = comments.filter((comment, index) => verdicts[index].pass && comment.source === "llm").length;
  const unchangedPass = comments.filter(
    (comment, index) => verdicts[index].pass && comment.source === "llm-unchanged",
  ).length;
  const header = modelReady
    ? `검증 통과율 ${(rate * 100).toFixed(1)}% (합계 ${passed}/${verdicts.length}, AI 다듬기 ${polishPass}, 규칙 수정·그대로 ${unchangedPass}). 목표 80%.`
    : `모델이 없어 규칙 검출만 집계했습니다. ${(rate * 100).toFixed(1)}% (${passed}/${verdicts.length}). GPU가 있는 PC에서 모델 준비 후 다시 실행하면 재작성 검증 통과율이 나옵니다.`;
  write([header, "", ...lines].join("\n"));
  statusNode.textContent = header;
});