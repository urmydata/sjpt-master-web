/**
 * Compare deployed version.json with the running build stamp.
 */

import { BUILD_SHA } from "./build.js";

/**
 * @param {string} remoteSha
 * @param {string} [localSha]
 * @returns {boolean}
 */
export function versionMismatch(remoteSha, localSha = BUILD_SHA) {
  const remote = String(remoteSha || "").trim();
  const local = String(localSha || "").trim();
  if (!remote || !local) return false;
  if (local.startsWith("__BUILD")) return false;
  if (remote.startsWith("__")) return false;
  return remote !== local;
}

/**
 * @param {{ fetch?: typeof fetch, buildSha?: string, throttleMs?: number, onBanner?: () => void }} [opts]
 */
export function createVersionChecker(opts = {}) {
  const fetchFn = opts.fetch ?? globalThis.fetch;
  const buildSha = opts.buildSha ?? BUILD_SHA;
  const throttleMs = opts.throttleMs ?? 60_000;
  let lastCheck = 0;
  let bannerShown = false;

  async function check() {
    const now = Date.now();
    if (now - lastCheck < throttleMs) return { checked: false, mismatch: false };
    lastCheck = now;
    if (typeof fetchFn !== "function") return { checked: false, mismatch: false };
    try {
      const response = await fetchFn(`version.json?t=${now}`, { cache: "no-store" });
      if (!response?.ok) return { checked: true, mismatch: false };
      const data = await response.json();
      const mismatch = versionMismatch(data?.sha, buildSha);
      if (mismatch && !bannerShown) {
        bannerShown = true;
        opts.onBanner?.();
      }
      return { checked: true, mismatch, remoteSha: data?.sha };
    } catch {
      return { checked: true, mismatch: false };
    }
  }

  return { check, resetBanner: () => { bannerShown = false; } };
}