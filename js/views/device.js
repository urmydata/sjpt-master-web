/**
 * Device check and model-download status for settings. Agent C owns this file.
 * The download itself starts only when js/ai.js exports prepareModel.
 */

import { describeBrowser } from "../../lab/browser.js?v=__BUILD_SHA__";

/**
 * @param {Navigator} [nav]
 * @param {{ timeoutMs?: number }} [opts]
 */
export async function checkDevice(nav = globalThis.navigator, { timeoutMs = 2500 } = {}) {
  const browser = describeBrowser(nav?.userAgent || "");
  let webgpu = { ok: false, label: "WebGPU 없음" };
  if (nav?.gpu?.requestAdapter) {
    let timedOut = false;
    try {
      const adapter = await Promise.race([
        nav.gpu.requestAdapter(),
        new Promise((resolve) => {
          setTimeout(() => {
            timedOut = true;
            resolve(null);
          }, timeoutMs);
        }),
      ]);
      if (adapter) webgpu = { ok: true, label: "WebGPU 사용 가능" };
      else if (timedOut) webgpu = { ok: false, label: "WebGPU 응답 없음" };
      else webgpu = { ok: false, label: "WebGPU 어댑터 없음" };
    } catch {
      webgpu = { ok: false, label: "WebGPU 확인 실패" };
    }
  }
  const memory = typeof nav?.deviceMemory === "number" ? nav.deviceMemory : null;
  return { browser, webgpu, memory };
}

/**
 * @param {CacheStorage} [cachesApi]
 */
export async function modelCacheState(cachesApi = globalThis.caches) {
  if (!cachesApi?.keys) return { cached: false, known: false, label: "캐시를 확인하지 못했습니다." };
  try {
    const keys = await cachesApi.keys();
    const cached = keys.some((name) => /webllm/i.test(String(name)));
    return {
      cached,
      known: true,
      label: cached ? "이 기기에 받아 둔 모델이 있습니다." : "아직 받은 모델이 없습니다.",
    };
  } catch {
    return { cached: false, known: false, label: "캐시 확인 실패" };
  }
}

/**
 * @param {CacheStorage} [cachesApi]
 * @returns {Promise<number>}
 */
export async function deleteModelCaches(cachesApi = globalThis.caches) {
  if (!cachesApi?.keys || !cachesApi.delete) return 0;
  const keys = await cachesApi.keys();
  const hits = keys.filter((name) => /webllm/i.test(String(name)));
  await Promise.all(hits.map((name) => cachesApi.delete(name)));
  return hits.length;
}

/**
 * Progress is 0–1. Speed and ETA need loaded/total byte counts.
 * @param {object} [report]
 */
export function progressStatus(report = {}) {
  const loaded = numberOrZero(report.loaded);
  const total = numberOrZero(report.total);
  let ratio = total > 0 ? loaded / total : numberOrZero(report.progress);
  ratio = Math.max(0, Math.min(1, ratio));
  const startedAt = numberOrZero(report.startedAt);
  const now = numberOrZero(report.now);
  const elapsed = now > startedAt ? (now - startedAt) / 1000 : 0;
  const reportedSpeed = numberOrZero(report.speedBps);
  const speed = reportedSpeed > 0 ? reportedSpeed : elapsed >= 0.5 && loaded > 0 ? loaded / elapsed : 0;
  const remainBytes = total > loaded ? total - loaded : 0;
  const remain = speed > 0 && remainBytes > 0 ? remainBytes / speed : 0;
  return {
    ratio,
    speedLabel: speed > 0 ? formatRate(speed) : "—",
    etaLabel: remain > 0 ? formatDuration(remain) : "—",
  };
}

function numberOrZero(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function formatRate(bytesPerSec) {
  if (bytesPerSec >= 1024 * 1024) return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
  if (bytesPerSec >= 1024) return `${Math.round(bytesPerSec / 1024)} KB/s`;
  return `${Math.round(bytesPerSec)} B/s`;
}

function formatDuration(seconds) {
  const total = Math.max(1, Math.ceil(seconds));
  if (total < 60) return `약 ${total}초`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  if (rest === 0) return `약 ${minutes}분`;
  return `약 ${minutes}분 ${rest}초`;
}
