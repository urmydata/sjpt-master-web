import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildExpressions, parseExpressions, repoRoot } from "./build-expressions.mjs";
import { loadQuestions } from "./link-expressions.mjs";
import { validateExpressions } from "./validate-expressions.mjs";
import { warmNodeTokenizer } from "../js/kuromoji-node.mjs";
import { buildJaFurigana } from "./expression-furigana.mjs";

test("parseExpressions yields 98 items", () => {
  const source = readFileSync(join(repoRoot(), "content/source/expressions.md"), "utf8");
  const list = parseExpressions(source);
  assert.equal(list.length, 98);
});

test("furigana covers fixed compounds and names", async () => {
  const tokenizer = await warmNodeTokenizer();
  assert.ok(tokenizer);
  const kim = buildJaFurigana("私はキム・ミンジと申します。", tokenizer);
  assert.equal(kim.map((s) => s.text).join(""), "私はキム・ミンジと申します。");
  assert.ok(kim.some((s) => s.text === "私" && s.reading === "わたし"));
  const year = buildJaFurigana("今年で入社三年目になります。", tokenizer);
  assert.ok(year.some((s) => s.text === "三年目" && s.reading === "さんねんめ"));
  assert.ok(year.some((s) => s.text === "入社" && s.reading === "にゅうしゃ"));
  const time = buildJaFurigana("今は十時です。", tokenizer);
  assert.ok(time.some((s) => s.text === "十時" && s.reading === "じゅうじ"));
  const sheets = buildJaFurigana("机の上に紙が二枚あります。", tokenizer);
  assert.ok(sheets.some((s) => s.text === "二枚" && s.reading === "にまい"));
  for (const ja of ["承知しました", "拝見しました", "一概には言えません"]) {
    const segments = buildJaFurigana(`はい、${ja}。`, tokenizer);
    assert.equal(segments.map((s) => s.text).join(""), `はい、${ja}。`);
    assert.ok(segments.some((s) => s.reading));
  }
});

test("build and validate pass", async () => {
  const { doc } = await buildExpressions({ link: true });
  assert.equal(doc.expressions.length, 98);
  const questions = loadQuestions(repoRoot());
  const result = validateExpressions(doc.expressions, questions);
  assert.equal(result.ok, true, result.errors?.map((e) => e.message).join("; "));
});
test("expression furigana: counters, fixed readings, okurigana outside ruby", async () => {
  const { readFileSync } = await import("node:fs");
  const data = JSON.parse(readFileSync(new URL("../data/expressions.json", import.meta.url), "utf8"));
  const list = data.expressions ?? data;
  const flat = (segs) => segs.map((s) => (s.reading ? `${s.text}(${s.reading})` : s.text)).join("");
  const all = list.flatMap((e) => [flat(e.ja_furigana), ...e.examples.map((x) => flat(x.ja_furigana))]).join("\n");
  for (const want of ["年目(ねんめ)", "時(じ)です", "十時(じゅうじ)", "二時間(にじかん)", "四日(よっか)", "日本語(にほんご)", "日本(にほん)の", "申(もう)します", "お願(ねが)い", "降(ふ)りました", "飛(と)び乗(の)り", "バス停(てい)"]) {
    assert.ok(all.includes(want), `missing ${want}`);
  }
  for (const bad of ["年(とし)目", "時(とき)", "降(お)り", "語(かたり)", "申し(もうし)"]) {
    assert.ok(!all.includes(bad), `unexpected ${bad}`);
  }
});
