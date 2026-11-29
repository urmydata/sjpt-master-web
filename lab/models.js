/**
 * Prebuilt WebLLM models (@mlc-ai/web-llm 0.2.89).
 * Download sizes are Hugging Face repo totals measured 2026-11-29, rounded,
 * plus the matching WASM from binary-mlc-llm-libs v0_2_87 (about 6MB).
 * vramMB is WebLLM's estimate at a 4096 context. This page uses 2048 on phones.
 */

export const WEBLLM_URL = "https://esm.sh/@mlc-ai/web-llm@0.2.89";

/** Confirmed in @mlc-ai/web-llm@0.2.89 prebuiltAppConfig overrides.conv_config. */
export const QWEN35_STOP_TOKEN_IDS = [248046, 248044];
export const QWEN35_F16_ID = "Qwen3.5-2B-q4f16_1-MLC";
export const QWEN35_F32_ID = "Qwen3.5-2B-q4f32_1-MLC";

/**
 * Not shown in the selector. Move this object back into MODELS to restore it.
 * @type {Array<Record<string, unknown>>}
 */
export const HELD_MODELS = [
  {
    id: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
    held: true,
    name: "Qwen2.5 1.5B Instruct",
    downloadMB: 880,
    wasmMB: 6,
    vramMB: 1630,
    tier: "flagship",
    group: "보류",
    qwen3: false,
    shaderF16: false,
    blurb: "선택 목록에서 빼 두었습니다. 다시 쓰려면 MODELS로 옮기세요.",
  },
];

export const MODELS = [
  {
    id: QWEN35_F16_ID,
    name: "Qwen3.5 2B",
    downloadMB: 1010,
    wasmMB: 7,
    vramMB: 2245,
    tier: "flagship",
    group: "기본",
    qwen3: true,
    shaderF16: true,
    variant: "qwen35",
    blurb:
      "기본 선택입니다. shader-f16이 있을 때의 Qwen3.5 2B입니다. 약 1.0GB, 예상 GPU 메모리 약 2.2GB, 컨텍스트 4096. 생각 모드는 끄고 문장만 고칩니다. 종료 토큰은 WebLLM 설정이 처리합니다.",
  },
  {
    id: QWEN35_F32_ID,
    name: "Qwen3.5 2B",
    downloadMB: 1100,
    wasmMB: 7,
    vramMB: 2592,
    tier: "flagship",
    group: "기본",
    qwen3: true,
    shaderF16: false,
    variant: "qwen35",
    blurb:
      "shader-f16이 없을 때 자동으로 쓰는 Qwen3.5 2B입니다. 약 1.1GB, 예상 GPU 메모리 약 2.6GB. 생각 모드는 끄고 문장만 고칩니다.",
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

export const DEFAULT_MODEL_ID = QWEN35_F16_ID;

/** f16 when the GPU has shader-f16, otherwise the f32 build. */
export function defaultModelId(shaderF16) {
  return shaderF16 ? QWEN35_F16_ID : QWEN35_F32_ID;
}

const TIER_LABEL = {
  s24: "S24급 권장",
  "s24-tight": "S24급 주의",
  flagship: "플래그십·PC",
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
  const heavy = model.tier === "desktop" || model.tier === "desktop-high" || model.vramMB > deviceMemoryGB * 1024 * 0.45;
  if (!heavy) return notes;
  notes.push(
    `deviceMemory ${deviceMemoryGB}GB 기준 예상 GPU 메모리 ${Math.round(model.vramMB)}MB입니다. maxBuffer는 버퍼 하나의 한도라 전체 메모리와 비교하지 않습니다.`,
  );
  return notes;
}

/**
 * Suggest a model. Phones and low-memory desktops stay on Qwen3.5 2B.
 * @param {{ mobile: boolean, deviceMemory: number | null, shaderF16: boolean }} env
 */
export function recommendedModelId(env) {
  const qwen35 = defaultModelId(env.shaderF16);
  if (env.mobile) return qwen35;
  if (env.deviceMemory !== null && env.deviceMemory <= 4) return qwen35;
  if (env.shaderF16 && (env.deviceMemory === null || env.deviceMemory >= 8)) {
    return "gemma-2-2b-jpn-it-q4f16_1-MLC";
  }
  if (env.deviceMemory !== null && env.deviceMemory >= 8) return "Qwen2.5-3B-Instruct-q4f16_1-MLC";
  return qwen35;
}
