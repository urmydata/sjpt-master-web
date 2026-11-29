/**
 * Download progress for the on-device model. Agent B owns this file.
 * Bytes come from the WebLLM status line when it names a size, otherwise
 * from the 0–1 progress times the published download size.
 */

export function describeProgress(report, previous, expectedBytes) {
  const now = Number.isFinite(report?.now) ? report.now : Date.now();
  const ratio = clamp01(Number(report?.progress));
  const fromText = readBytes(report?.text);
  const total = positive(expectedBytes) || fromText || 0;
  const loaded = fromText || (total && Number.isFinite(ratio) ? Math.round(total * ratio) : 0);
  let bytesPerSecond = 0;
  let etaSec = null;
  if (previous && now > previous.at && loaded > previous.loaded) {
    bytesPerSecond = (loaded - previous.loaded) / ((now - previous.at) / 1000);
    if (total > loaded && bytesPerSecond > 0) etaSec = (total - loaded) / bytesPerSecond;
  }
  return {
    loaded,
    total,
    bytesPerSecond,
    etaSec,
    ratio: total ? clamp01(loaded / total) : ratio || 0,
    text: String(report?.text || ""),
  };
}

function readBytes(text) {
  const match = /([0-9]+(?:\.[0-9]+)?)\s*(GB|MB|KB)/i.exec(String(text || ""));
  if (!match) return 0;
  const value = Number(match[1]);
  const unit = match[2].toUpperCase();
  if (unit === "GB") return Math.round(value * 1e9);
  if (unit === "MB") return Math.round(value * 1e6);
  return Math.round(value * 1e3);
}

function positive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}
