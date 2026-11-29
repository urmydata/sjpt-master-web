import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { conjugate, matchExpression } from "./expressions-match.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const expressions = JSON.parse(readFileSync(join(root, "data/expressions.json"), "utf8")).expressions;
const byId = Object.fromEntries(expressions.map((e) => [e.id, e]));

function expectPass(transcript, id) {
  const r = matchExpression(transcript, byId[id]);
  assert.equal(r.pass, true, `${id} should pass for ${transcript}`);
}

function expectFail(transcript, id) {
  const r = matchExpression(transcript, byId[id]);
  assert.equal(r.pass, false, `${id} should fail for ${transcript}`);
}

test("floor table from plan section 3", () => {
  expectFail("窓を閉めてください。", "EXP-P3-09");
  expectPass("窓を閉めていただけませんか。", "EXP-P3-09");
  expectFail("あの人は先生です。", "EXP-P0-03");
  expectPass("あのう、駅はどちらですか。", "EXP-P0-03");
  expectFail("反対側に郵便局があります。", "EXP-P5-04");
  expectPass("私はその案に反対です。", "EXP-P5-04");
  expectFail("学校へ行こうとするところです。", "EXP-P7-02");
  expectPass("目が覚めました。すると、駅を過ぎていました。", "EXP-P7-02");
  expectFail("そこでは傘を売っています。", "EXP-P7-04");
  expectFail("はい、そうです。", "EXP-P0-01");
  expectPass("そうですねー、電車がいいです。", "EXP-P0-01");
  expectPass("男性が三人います。", "EXP-P2-05");
  expectFail("今は朝です。", "EXP-P2-06");
  expectPass("今は十時です。", "EXP-P2-06");
  expectPass("すいません、遅れてしまいました。", "EXP-P3-06");
  expectPass("ざいたくにさんせいだとおもいます", "EXP-P5-01");
  expectFail("本当に申し訳ない。", "EXP-P3-07");
  expectFail("迷惑をかけました。", "EXP-P3-08");
  expectFail("男性は元気よく外出しました。", "EXP-P4-02");
  expectPass("週末はよく映画を見ます。", "EXP-P4-02");
  expectFail("余裕がある日に自炊します。", "EXP-P7-01");
  expectFail("途中で解約すると違約金はかかります。", "EXP-P7-02");
  expectFail("反対派は制限されると言いますが。", "EXP-P1-01");
  expectPass("私はキムと言います。", "EXP-P1-01");
  expectFail("焦る", "EXP-P7-09");
  expectPass("とても焦っていました。", "EXP-P7-09");
  expectPass("男性は慌てました。", "EXP-P7-09");
});

test("conjugate(慌てる) includes 慌て forms not 焦", () => {
  const forms = conjugate("慌てる");
  assert.ok(forms.some((f) => f.includes("慌てて")));
  assert.ok(forms.some((f) => f.includes("慌てました")));
  assert.ok(!forms.some((f) => f.includes("焦")));
});

test("every expression matches both examples", () => {
  for (const expr of expressions) {
    for (const ex of expr.examples) {
      const r = matchExpression(ex.ja, expr);
      assert.equal(r.pass, true, `${expr.id} example: ${ex.ja}`);
    }
  }
});