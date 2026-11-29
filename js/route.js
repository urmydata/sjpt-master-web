/**
 * Hash routes. Agent C owns this file.
 * Browsers percent-encode Korean segments (`#/browse/1/초급`), so compare
 * decoded text to question.level.
 */

/**
 * @param {string} hash
 * @returns {{ parts: string[] }}
 */
export function parseRoute(hash) {
  const path = (hash || "#/").replace(/^#/, "").split("?")[0];
  const parts = path.split("/").filter(Boolean).map(decodePart);
  return { parts };
}

function decodePart(part) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}
