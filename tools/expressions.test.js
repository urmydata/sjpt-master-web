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