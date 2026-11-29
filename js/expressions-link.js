/**
 * Links expressions to question results.
 */

const ROLE_FUNCTIONS = new Set(["role-request", "complaint", "inquiry", "refusal", "honorific"]);

/**
 * @param {string} label
 * @param {string} trigger
 */
function triggerHits(label, trigger) {
  if (!label || !trigger) return false;
  if (label === trigger) return true;
  return trigger.length >= 2 && label.includes(trigger);
}

/**
 * @param {object} question
 * @param {object} grade
 * @param {object[]} expressions
 */
export function expressionLinks(question, grade, expressions) {
  const missed = grade?.elements?.missed ?? [];
  const missedKw = grade?.keywords?.missed ?? [];
  /** @type {object[]} */
  const practice = [];
  /** @type {object[]} */
  const related = [];
  const used = new Set();

  for (const expr of expressions) {
    for (const label of missed) {
      if (expr.triggers?.some((t) => triggerHits(label, t))) {
        if (!used.has(expr.id)) {
          practice.push(expr);
          used.add(expr.id);
        }
      }
    }
  }

  for (const expr of expressions) {
    if (!ROLE_FUNCTIONS.has(expr.function)) continue;
    const blank = expr.blank ?? "";
    if (blank.length < 4) continue;
    for (const item of missedKw) {
      const source = item?.source ?? item;
      if (typeof source === "string" && source.includes(blank)) {
        if (!used.has(expr.id)) {
          practice.push(expr);
          used.add(expr.id);
        }
      }
    }
  }

  for (const expr of expressions) {
    if (expr.questions?.includes(question?.id) && !used.has(expr.id)) {
      related.push(expr);
      used.add(expr.id);
    }
  }

  return {
    practice: practice.slice(0, 4),
    related: related.slice(0, 4),
  };
}