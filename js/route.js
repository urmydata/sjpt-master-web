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

/**
 * @param {string} hash
 */
export function matchRoute(hash) {
  const { parts } = parseRoute(hash);
  const [head, arg, extra] = parts;
  if (!head) return { name: "home", parts };
  if (head === "browse") return { name: "browse", part: arg || "all", level: extra || "all", parts };
  if (head === "select") return { name: "select", parts };
  if (head === "q") return { name: "question", id: arg || "", parts };
  if (head === "practice") return { name: "practice", id: arg || "", parts };
  if (head === "result") return { name: "result", parts };
  if (head === "review") return { name: "review", parts };
  if (head === "settings") return { name: "settings", parts };
  if (head === "expr") {
    if (arg === "review") return { name: "expr-review", parts };
    if (arg === "drill") return { name: "expr-drill", parts };
    if (arg === "result") return { name: "expr-result", parts };
    if (arg) return { name: "expr-detail", id: arg, parts };
    return { name: "expr-list", parts };
  }
  if (head === "vocab") {
    if (arg === "today") return { name: "vocab-today", parts };
    if (arg === "drill") return { name: "vocab-drill", parts };
    if (arg) return { name: "vocab-detail", id: arg, parts };
    return { name: "vocab-list", parts };
  }
  if (head === "exam") {
    if (arg === "run") return { name: "exam-run", parts };
    if (arg === "report") return { name: "exam-report", id: extra || "", parts };
    return { name: "exam", parts };
  }
  return { name: "missing", parts };
}

function decodePart(part) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}
