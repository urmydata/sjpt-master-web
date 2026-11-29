import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDocument, syllableCap } from "./build-content.mjs";
import { estimateMora } from "../js/grader-match.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const mdPath = join(root, "content/source/question-bank.md");
let md = readFileSync(mdPath, "utf8");

function trimJa(ja, maxMora) {
  const parts = ja.split(/(?<=。)/u).map((p) => p.trim()).filter(Boolean);
  let out = "";
  for (const part of parts) {
    const trial = out + part;
    if (estimateMora(trial) > maxMora) break;
    out = trial;
  }
  if (!out && parts[0]) {
    out = parts[0];
    while (out.length > 1 && estimateMora(out) > maxMora) {
      out = out.slice(0, -1);
    }
  }
  return out.trim();
}

const targets = new Set([
  ...Array.from({ length: 14 }, (_, i) => `Q1-${String(i + 1).padStart(2, "0")}`),
  "Q4-08",
  "Q4-15",
  "Q4-17",
]);

const doc = buildDocument(md);
for (const q of doc.questions) {
  if (!targets.has(q.id)) continue;
  const tight = syllableCap(q.timing.answer_sec).tight;
  const max = Math.min(q.grading.syllables.max, tight);
  for (const tier of ["standard", "advanced"]) {
    const ja = q.answers[tier].ja;
    if (estimateMora(ja) <= max) continue;
    const trimmed = trimJa(ja, max);
    const marker = `## ${q.id}.`;
    const start = md.indexOf(marker);
    const end = md.indexOf("\n## ", start + 1);
    const block = end < 0 ? md.slice(start) : md.slice(start, end);
    const label = tier === "standard" ? "표준형" : "고득점";
    const re = new RegExp(
      `(- __${label}[^_]*__:)\\s*([^\\n]+)`,
    );
    const m = block.match(re);
    if (!m) continue;
    const newBlock = block.replace(m[0], `${m[1]} ${trimmed}`);
    md = md.slice(0, start) + newBlock + (end < 0 ? "" : md.slice(end));
  }
}

writeFileSync(mdPath, md);
console.log("Trimmed model answers");