/**
 * Prebuilt WebLLM models (@mlc-ai/web-llm 0.2.89).
 * Download sizes are Hugging Face repo totals measured 2026-11-29, rounded,
 * plus the matching WASM from binary-mlc-llm-libs v0_2_87 (about 6MB).
 * vramMB is WebLLM's estimate at a 4096 context. This page uses 2048 on phones.
 */

export const WEBLLM_URL = "https://esm.sh/@mlc-ai/web-llm@0.2.89";

export const MODELS = [
  {
    id: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC",
    name: "Qwen2.5 0.5B Instruct",
    downloadMB: 290,
    wasmMB: 6,
    vramMB: 945,
    tier: "s24",
    group: "S24급에서 여유 있게 (8GB)",
    qwen3: false,
    shaderF16: false,
    blurb:
      "기본 선택입니다. 갤럭시 S24(8GB) 크롬에서 가장 무난하게 올라갑니다. 일본어가 학습에 포함되어 있지만 0.5B라 문법 설명은 짧고 틀릴 수 있습니다.",
  },
  {
    id: "gemma3-1b-it-q4f16_1-MLC",
    name: "Gemma 3 1B",
    downloadMB: 602,
    wasmMB: 7,
    vramMB: 711,
    tier: "s24",
    group: "S24급에서 여유 있게 (8GB)",
    qwen3: false,
    shaderF16: false,
    blurb:
      "S24급에서 더 가벼운 실행 메모리(약 0.7GB)를 보는 후보입니다. 받는 크기는 약 600MB로 0.5B보다 큽니다. 일본어 특화 모델은 아닙니다.",
  },
  {
    id: "Qwen3-0.6B-q4f16_1-MLC",
    name: "Qwen3 0.6B",
    downloadMB: 350,
    wasmMB: 7,
    vramMB: 1403,
    tier: "s24-tight",
    group: "S24급에서 빠듯할 수 있음",
    qwen3: true,
    shaderF16: false,
    blurb:
      "가장 작은 Qwen3입니다. 추론 모드는 끄고 바로 답을 받게 합니다. GPU 메모리가 약 1.4GB라 8GB 폰에서는 다른 탭을 닫아야 할 수 있습니다.",
  },
  {
    id: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
    name: "Qwen2.5 1.5B Instruct",
    downloadMB: 880,
    wasmMB: 6,
    vramMB: 1630,
    tier: "flagship",
    group: "플래그십 폰 · 데스크톱",
    qwen3: false,
    shaderF16: false,
    blurb:
      "S26 Ultra나 PC에서 0.5B보다 나은 일본어를 기대할 수 있습니다. S24(8GB)에서는 탭이 죽을 수 있습니다. Wi-Fi로 받으세요.",
  },
  {
    id: "gemma-2-2b-jpn-it-q4f16_1-MLC",
    name: "Gemma 2 2B 일본어",
    downloadMB: 1490,
    wasmMB: 6,
    vramMB: 1895,
    tier: "flagship",
    group: "플래그십 폰 · 데스크톱",
    qwen3: false,
    shaderF16: true,
    blurb:
      "일본어로 추가 학습된 Gemma 2 2B입니다. shader-f16이 필요하고 약 1.5GB를 받습니다. 품질 비교용이며 S24에는 권하지 않습니다.",
  },
  {
    id: "gemma-4-E2B-it-q4f16_1-MLC",
    name: "Gemma 4 E2B",
    downloadMB: 2831,
    wasmMB: 12,
    vramMB: 3387,
    tier: "s26",
    group: "플래그십 폰 (S26 Ultra) · PC",
    qwen3: false,
    shaderF16: true,
    blurb:
      "shader-f16이 있을 때의 Gemma 4 E2B입니다. 플래그십 폰이나 PC용. 가중치 약 2.8GB이고 예상 GPU 메모리는 약 3.4GB입니다. 이 페이지는 텍스트만 보냅니다. maxBuffer는 버퍼 하나의 한도라 이 숫자와 비교하지 않습니다. deviceMemory가 8GB로만 보이면 실패할 수 있습니다.",
  },
  {
    id: "gemma-4-E2B-it-q4f32_1-MLC",
    name: "Gemma 4 E2B f32",
    downloadMB: 2831,
    wasmMB: 12,
    vramMB: 3863,
    tier: "s26",
    group: "플래그십 폰 (S26 Ultra) · PC",
    qwen3: false,
    shaderF16: false,
    blurb:
      "shader-f16이 없는 GPU용 Gemma 4 E2B입니다. 다운로드는 f16과 같이 약 2.8GB이고, 예상 GPU 메모리는 약 3.9GB입니다. 텍스트만 사용합니다.",
  },
  {
    id: "Qwen3-1.7B-q4f16_1-MLC",
    name: "Qwen3 1.7B",
    downloadMB: 980,
    wasmMB: 7,
    vramMB: 2037,
    tier: "desktop",
    group: "데스크톱 권장",
    qwen3: true,
    shaderF16: false,
    blurb:
      "PC용입니다. 휴대폰에서는 선택되지 않습니다. 추론 모드는 끄고, GPU 메모리는 약 2GB입니다.",
  },
  {
    id: "Qwen2.5-3B-Instruct-q4f16_1-MLC",
    name: "Qwen2.5 3B Instruct",
    downloadMB: 1750,
    wasmMB: 6,
    vramMB: 2505,
    tier: "desktop",
    group: "데스크톱 권장",
    qwen3: false,
    shaderF16: false,
    blurb:
      "데스크톱에서 품질을 볼 때 권장하는 크기입니다. 약 1.8GB 다운로드, GPU 메모리 약 2.5GB. 공유 메모리 PC에서는 실패할 수 있습니다.",
  },
  {
    id: "Qwen2.5-7B-Instruct-q4f16_1-MLC",
    name: "Qwen2.5 7B Instruct",
    downloadMB: 4300,
    wasmMB: 6,
    vramMB: 5107,
    tier: "desktop-high",
    group: "고사양 데스크톱",
    qwen3: false,
    shaderF16: false,
    blurb:
      "VRAM 여유(약 5GB)가 있는 PC용입니다. 약 4.3GB를 받습니다. 노트북 대부분과 모든 휴대폰에는 맞지 않습니다.",
  },
];

export const DEFAULT_MODEL_ID = "Qwen2.5-0.5B-Instruct-q4f16_1-MLC";

const TIER_LABEL = {
  s24: "S24급 권장",
  "s24-tight": "S24급 주의",
  flagship: "플래그십·PC",
  s26: "S26·PC",
  desktop: "데스크톱",
  "desktop-high": "고사양 PC",
};

export function tierLabel(tier) {
  return TIER_LABEL[tier] ?? tier;
}

export function modelById(id) {
  return MODELS.find((model) => model.id === id) ?? MODELS[0];
}

export function formatSizeMB(mb) {
  if (mb >= 1000) {
    const gb = mb / 1000;
    return `약 ${Number.isInteger(gb) ? gb : gb.toFixed(1)}GB`;
  }
  return `약 ${mb}MB`;
}

export function isDesktopTier(tier) {
  return tier === "desktop" || tier === "desktop-high";
}

/** A model that is already cached or loaded does not need another download confirm. */
export function shouldConfirmDownload({ cached = false, loaded = false } = {}) {
  return !(cached || loaded);
}

/**
 * Total-memory hint only. maxBuffer is one buffer's limit, not the model's VRAM budget.
 */
export function limitNotes(model, limits) {
  const notes = [];
  const deviceMemoryGB = limits?.deviceMemoryGB;
  if (!deviceMemoryGB) return notes;
  const heavy = model.tier === "s26" || model.tier === "desktop" || model.tier === "desktop-high" || model.vramMB > deviceMemoryGB * 1024 * 0.45;
  if (!heavy) return notes;
  notes.push(
    `deviceMemory ${deviceMemoryGB}GB 기준 예상 GPU 메모리 ${Math.round(model.vramMB)}MB입니다. maxBuffer는 버퍼 하나의 한도라 전체 메모리와 비교하지 않습니다.`,
  );
  return notes;
}

/**
 * Suggest a model. The page still leaves the S24-safe 0.5B selected
 * until the user applies this.
 * @param {{ mobile: boolean, deviceMemory: number | null, shaderF16: boolean }} env
 */
export function recommendedModelId(env) {
  if (env.mobile) return DEFAULT_MODEL_ID;
  if (env.deviceMemory !== null && env.deviceMemory <= 4) return DEFAULT_MODEL_ID;
  if (env.shaderF16) return "gemma-2-2b-jpn-it-q4f16_1-MLC";
  if (env.deviceMemory !== null && env.deviceMemory < 8) return "Qwen2.5-1.5B-Instruct-q4f16_1-MLC";
  return "Qwen2.5-3B-Instruct-q4f16_1-MLC";
}
