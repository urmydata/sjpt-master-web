import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { analyzeJapanese } from "../lab/analyze.js";
import { warmNodeTokenizer } from "./kuromoji-node.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const bank = JSON.parse(readFileSync(join(root, "../data/questions.json"), "utf8"));

test("vetted model answers produce zero kuromoji rule findings", async (t) => {
  const tokenizer = await warmNodeTokenizer();
  if (!tokenizer) {
    t.skip("Install @patdx/kuromoji and @aiktb/kuromoji for this check");
    return;
  }
  const failures = [];
  for (const question of bank.questions) {
    for (const tier of ["standard", "advanced"]) {
      const ja = question.answers?.[tier]?.ja;
      if (!ja) continue;
      const tokens = tokenizer.tokenize(ja);
      let findings = analyzeJapanese(ja, tokens);
      if (question.register === "casual") {
        findings = findings.filter((item) => item.kind !== "politeness");
      }
      if (findings.length) {
        failures.push({
          id: question.id,
          tier,
          findings: findings.map((item) => ({ kind: item.kind, span: item.span, message: item.message })),
        });
      }
    }
  }
  assert.equal(
    failures.length,
    0,
  failures.length
      ? `False positives:\n${failures.map((row) => `${row.id} ${row.tier}: ${JSON.stringify(row.findings)}`).join("\n")}`
      : undefined,
  );
});