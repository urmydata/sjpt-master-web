export const REPORT_KEY = "sjpt-lab-last-report";

export function serializeReport(state) {
  return JSON.stringify({
    savedAt: state.savedAt || new Date().toISOString(),
    build: state.build || "",
    presetId: state.presetId || "",
    answer: state.answer || "",
    baseline: state.baseline ?? null,
    llm: state.llm ?? null,
  });
}

export function parseStoredReport(raw) {
  if (!raw) return null;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const baseline = data.baseline && typeof data.baseline === "object" ? data.baseline : null;
  const llm = data.llm && typeof data.llm === "object" ? data.llm : null;
  if (!baseline && !llm && typeof data.answer !== "string") return null;
  return {
    savedAt: typeof data.savedAt === "string" ? data.savedAt : "",
    build: typeof data.build === "string" ? data.build : "",
    presetId: typeof data.presetId === "string" ? data.presetId : "",
    answer: typeof data.answer === "string" ? data.answer : "",
    baseline,
    llm,
  };
}
