/**
 * Opt-in WebLLM loader. Agent B owns this file.
 * Nothing downloads until prepareModel or warmUp. No WebGPU means rules only.
 * The worker, the Qwen3.5 2B choice, thinking off, and the reload check
 * follow lab/.
 */
import { stripEmptyThink } from "../lab/analyze.js?v=__BUILD_SHA__";
import { ensureLoaded, generateAfterLoad, isModelNotLoadedError } from "../lab/engine-session.js?v=__BUILD_SHA__";
import {
  QWEN35_F16_ID,
  QWEN35_F32_ID,
  WEBLLM_URL,
  defaultModelId,
  modelById,
} from "../lab/models.js?v=__BUILD_SHA__";
import { completeWithFormat } from "./ai-comment.js?v=__BUILD_SHA__";
import { describeProgress } from "./ai-progress.js?v=__BUILD_SHA__";
import { BUILD_SHA } from "./build.js?v=__BUILD_SHA__";

export const MANAGED_MODEL_IDS = [QWEN35_F16_ID, QWEN35_F32_ID];

const state = {
  webllm: null,
  engine: null,
  worker: null,
  loadedId: null,
  capability: null,
};

export function getAiState() {
  return {
    status: state.loadedId ? "ready" : "idle",
    modelId: state.loadedId,
    rulesOnly: !state.loadedId,
    capability: state.capability,
  };
}

export function modelIsReady() {
  return Boolean(state.loadedId && state.engine);
}

export async function checkCapability(gpu) {
  const source = gpu === undefined ? globalThis.navigator?.gpu : gpu;
  if (!source?.requestAdapter) {
    state.capability = { webgpu: false, shaderF16: false, modelId: null, rulesOnly: true, reason: "WebGPU 없음" };
    return state.capability;
  }
  try {
    const adapter = await source.requestAdapter();
    if (!adapter) {
      state.capability = { webgpu: false, shaderF16: false, modelId: null, rulesOnly: true, reason: "GPU 어댑터 없음" };
      return state.capability;
    }
    const features = adapter.features ? [...adapter.features] : [];
    const shaderF16 = features.includes("shader-f16");
    state.capability = {
      webgpu: true,
      shaderF16,
      modelId: defaultModelId(shaderF16),
      rulesOnly: false,
      reason: "",
    };
    return state.capability;
  } catch (error) {
    state.capability = {
      webgpu: false,
      shaderF16: false,
      modelId: null,
      rulesOnly: true,
      reason: error?.message || "WebGPU 확인 실패",
    };
    return state.capability;
  }
}

async function loadLibrary() {
  if (!state.webllm) state.webllm = await import(WEBLLM_URL);
  return state.webllm;
}

function expectedBytes(modelId) {
  const model = modelById(modelId);
  return Math.round(((model?.downloadMB || 0) + (model?.wasmMB || 0)) * 1e6);
}

async function reload(modelId, chatOpts, onProgress) {
  const webllm = await loadLibrary();
  let last = null;
  const callback = (report) => {
    const snap = describeProgress(
      { ...report, progress: report?.progress, text: report?.text || "", now: Date.now() },
      last,
      expectedBytes(modelId),
    );
    last = { at: Date.now(), loaded: snap.loaded };
    onProgress?.(snap);
  };
  if (!state.engine) {
    const created = new Worker(new URL(`./ai-worker.js?v=${encodeURIComponent(BUILD_SHA)}`, import.meta.url), { type: "module" });
    let sawProgress = false;
    const workerCallback = (report) => {
      sawProgress = true;
      callback(report);
    };
    try {
      state.engine = await webllm.CreateWebWorkerMLCEngine(created, modelId, { initProgressCallback: workerCallback }, chatOpts);
      state.worker = created;
      return;
    } catch (error) {
      created.terminate();
      if (sawProgress) throw error;
      state.engine = await webllm.CreateMLCEngine(modelId, { initProgressCallback: callback }, chatOpts);
      return;
    }
  }
  if (typeof state.engine.setInitProgressCallback === "function") state.engine.setInitProgressCallback(callback);
  await state.engine.reload(modelId, chatOpts);
}

async function confirm(modelId) {
  if (!state.engine || typeof state.engine.runtimeStatsText !== "function") return false;
  try {
    await state.engine.runtimeStatsText(modelId);
    return true;
  } catch (error) {
    if (isModelNotLoadedError(error)) return false;
    throw error;
  }
}

async function readRaw(request) {
  const stream = await state.engine.chat.completions.create(request);
  let raw = "";
  for await (const chunk of stream) {
    raw += chunk?.choices?.[0]?.delta?.content || "";
  }
  return { raw: stripEmptyThink(raw) };
}

export async function prepareModel({ onProgress, gpu } = {}) {
  const capability = state.capability || (await checkCapability(gpu));
  if (capability.rulesOnly || !capability.modelId) {
    return { ok: false, rulesOnly: true, modelId: null, reason: capability.reason };
  }
  if (globalThis.navigator?.storage?.persist) {
    try {
      await globalThis.navigator.storage.persist();
    } catch {
      /* the browser may refuse persistent storage */
    }
  }
  const modelId = capability.modelId;
  await ensureLoaded({
    modelId,
    chatOpts: { context_window_size: 4096 },
    loadedId: state.loadedId === modelId ? state.loadedId : null,
    reload: (id, chatOpts) => reload(id, chatOpts, onProgress),
    confirm,
    onProgress: (text) => onProgress?.({ text, loaded: 0, total: expectedBytes(modelId), bytesPerSecond: 0, etaSec: null, ratio: 0 }),
  });
  state.loadedId = modelId;
  return { ok: true, rulesOnly: false, modelId };
}

export async function generateRaw(transcript, findings) {
  if (!modelIsReady()) return null;
  const outcome = await generateAfterLoad(
    {
      modelId: state.loadedId,
      chatOpts: { context_window_size: 4096 },
      loadedId: state.loadedId,
      reload: (id, chatOpts) => reload(id, chatOpts),
      confirm,
    },
    () => completeWithFormat((next) => readRaw(next), transcript, findings),
  );
  return outcome.result?.raw || "";
}

export async function warmUp(options = {}) {
  const prepared = await prepareModel(options);
  if (!prepared.ok) return { ok: false, rulesOnly: true, modelId: null, ms: 0 };
  const started = globalThis.performance?.now?.() ?? Date.now();
  await generateRaw("テストです。", []);
  const ms = (globalThis.performance?.now?.() ?? Date.now()) - started;
  return { ok: true, rulesOnly: false, modelId: prepared.modelId, ms };
}

export async function deleteModel() {
  const current = state.engine;
  const worker = state.worker;
  state.engine = null;
  state.worker = null;
  state.loadedId = null;
  try {
    await current?.unload();
  } catch {
    /* already gone */
  }
  worker?.terminate();
  if (state.webllm || globalThis.caches) {
    try {
      const webllm = await loadLibrary();
      for (const id of MANAGED_MODEL_IDS) {
        await webllm.deleteModelAllInfoInCache(id);
      }
    } catch {
      /* the weight cache was already empty */
    }
  }
  return { deleted: [...MANAGED_MODEL_IDS] };
}
