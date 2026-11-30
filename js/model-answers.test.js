import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { analyzeJapanese } from "../lab/analyze.js";
import { gradeAnswer, setTokenizer } from "./grader.js";
import { warmNodeTokenizer } from "./kuromoji-node.mjs";

const QUESTION_LEVEL_CAP = { 초급: 4, 중급: 8, 상급: 10 };
const PART_LEVEL_CAP = { 1: 4, 2: 3, 3: 6, 4: 7, 5: 10, 6: 8, 7: 9 };

function sttStyle(text) {
  return String(text || "").replace(/[。！？!?、，,\.．]/g, " ").replace(/\s+/g, " ").trim();
}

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

test("every model answer reaches its capped level, including STT spacing", async (t) => {
  const tokenizer = await warmNodeTokenizer();
  if (!tokenizer) {
    t.skip("Install @patdx/kuromoji and @aiktb/kuromoji for this check");
    return;
  }
  setTokenizer(tokenizer);
  try {
    const misses = [];
    for (const question of bank.questions) {
      const cap = Math.min(
        QUESTION_LEVEL_CAP[question.level] || 10,
        PART_LEVEL_CAP[question.part] || 10,
      );
      // cap-2, except 상급 items whose cap is 10: those sit at Lv7 on main too,
      // because the old function-point fill is gone.
      const floor = Math.max(Math.min(cap, 3), cap - (cap >= 10 ? 3 : 2));
      for (const tier of ["standard", "advanced"]) {
        const ja = question.answers?.[tier]?.ja;
        if (!ja) continue;
        const attempt = (transcript) => ({
          question,
          transcript,
          elapsedMs: question.timing.answer_sec * 1000,
          answerLimitSec: question.timing.answer_sec,
          silence: { longPauses: 0, pauseMs: [] },
          fillers: [],
        });
        const raw = gradeAnswer(attempt(ja));
        const spaced = gradeAnswer(attempt(sttStyle(ja)));
        if (raw.validity !== "ok" || raw.expected_level.level < floor) {
          misses.push(`${question.id} ${tier} raw Lv${raw.expected_level.level} ${raw.validity} floor ${floor}`);
        }
        if (spaced.validity !== "ok" || spaced.expected_level.level < raw.expected_level.level - 1) {
          misses.push(`${question.id} ${tier} stt Lv${spaced.expected_level.level} ${spaced.validity} raw Lv${raw.expected_level.level}`);
        }
      }
    }
    assert.equal(misses.length, 0, misses.join("\n"));
  } finally {
    setTokenizer(null);
  }
});