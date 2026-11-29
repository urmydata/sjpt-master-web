/**
 * Adjust grading syllable bands in question-bank.md so standard/advanced mora fit,
 * capped by official tight limits. Run after build output is inspected.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDocument, syllableCap } from "./build-content.mjs";
import { estimateMora } from "../js/grader-match.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const mdPath = join(root, "content/source/question-bank.md");
let md = readFileSync(mdPath, "utf8");
const doc = buildDocument(md);

for (const q of doc.questions) {
  const std = estimateMora(q.answers.standard.ja);
  const adv = estimateMora(q.answers.advanced.ja);
  const tight = syllableCap(q.timing.answer_sec).tight;
  let min = Math.floor(Math.min(std, adv));
  let max = Math.ceil(Math.max(std, adv));
  if (max - min < 4) max = min + 4;
  max = Math.min(max, tight);
  if (min > max - 4) min = Math.max(4, max - 4);
  const needle = `## ${q.id}.`;
  const start = md.indexOf(needle);
  if (start < 0) continue;
  const end = md.indexOf("\n## ", start + 1);
  const block = end < 0 ? md.slice(start) : md.slice(start, end);
  const oldRange = block.match(/적정 음절 수: (\d+)~(\d+)음절/);
  if (!oldRange) continue;
  const next = block.replace(oldRange[0], `적정 음절 수: ${min}~${max}음절`);
  if (next !== block) {
    md = md.slice(0, start) + next + (end < 0 ? "" : md.slice(end));
  }
}

writeFileSync(mdPath, md);
console.log("Updated syllable bands in question-bank.md");