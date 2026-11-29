/** Replaced by GitHub Actions on deploy. Local and tests keep the placeholders. */
export const BUILD_SHA = "__BUILD_SHA__";
export const BUILD_TIME = "__BUILD_TIME__";

export function buildLabel(sha = BUILD_SHA, time = BUILD_TIME) {
  const shownSha = sha.startsWith("__") ? "dev" : sha;
  if (!time || time.startsWith("__")) return shownSha;
  return `${shownSha} · ${time}`;
}
