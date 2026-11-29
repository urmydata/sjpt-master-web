/**
 * Official part numbers for legacy question ids. Single source for store
 * migration and content remap. See docs/SEVEN_PART_PLAN.md.
 */

const LEGACY_TO_PART = {
  1: 1,
  2: 2,
  3: 6,
  4: 6,
  5: 7,
  6: 5,
};

/**
 * @param {string} id
 * @returns {1|2|3|4|5|6|7|null}
 */
export function partForLegacyId(id) {
  if (typeof id !== "string") return null;
  if (/^Q3N-\d{2}$/.test(id)) return 3;
  if (/^Q4N-\d{2}$/.test(id)) return 4;
  const match = id.match(/^Q([1-6])-(\d{2})$/);
  if (!match) return null;
  const legacy = Number(match[1]);
  return LEGACY_TO_PART[legacy] ?? null;
}

/**
 * @param {string} id
 * @returns {number|null}
 */
export function legacyPartFromId(id) {
  if (typeof id !== "string") return null;
  if (/^Q[34]N-\d{2}$/.test(id)) return null;
  const match = id.match(/^Q([1-6])-(\d{2})$/);
  return match ? Number(match[1]) : null;
}

/**
 * @param {string} questionId
 * @param {number} [storedPart]
 * @returns {number|null}
 */
export function migrateStoredPart(questionId, storedPart) {
  const mapped = partForLegacyId(questionId);
  if (mapped != null) return mapped;
  const num = Number(storedPart);
  return Number.isFinite(num) ? num : null;
}

export { LEGACY_TO_PART };