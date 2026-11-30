import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { gradeAnswer, setTokenizer } from "../../../js/grader.js";
import { warmNodeTokenizer } from "../../../js/kuromoji-node.mjs";
import { estimateMora } from "../../../js/grader-match.js";

const invokedDirectly = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href
  && !process.env.NODE_TEST_CONTEXT;

if (invokedDirectly) {
  const { questions } = JSON.parse(readFileSync(new URL("../../../data/questions.json", import.meta.url)));
  const Q = (id) => questions.find((q) => q.id === id);
  const cases = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url)));
  const warm = process.argv[2] !== "cold";
  if (warm) setTokenizer(await warmNodeTokenizer());
  const rows = [];
  for (const c of cases) {
    const q = Q(c.id);
    const mora = estimateMora(c.t);
    const elapsedMs = c.ms ?? Math.min(q.timing.answer_sec * 1000, Math.max(1500, (mora / 4.5) * 1000));
    const g = gradeAnswer({ question: q, transcript: c.t, elapsedMs, answerLimitSec: q.timing.answer_sec,
      silence: { longPauses: 0, pauseMs: c.pauses || [] }, fillers: c.fillers || [], audio: null, part4Marks: null });
    const b = g.breakdown;
    rows.push({ id: c.id, label: c.label, exp: c.exp, total: Math.round(g.total), lv: g.expected_level.level, cap: g.expected_level.cap_reason,
      validity: g.validity, task: +b.task.toFixed(1), gram: +b.grammar.toFixed(1), voc: +b.vocab.toFixed(1), flu: +b.fluency.toFixed(1),
      mora: +mora.toFixed(1), missed: g.keywords.missed.join("|"), t: c.t });
  }
  console.table(rows.map(({ t, ...r }) => r));
  writeFileSync(new URL(`./results-${warm ? "warm" : "cold"}.json`, import.meta.url), JSON.stringify(rows, null, 1));
}
