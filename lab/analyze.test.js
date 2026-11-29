import assert from "node:assert/strict";
import test from "node:test";
import { analyzeJapanese, applyRuleFixes, josa, parseFeedback, repairTruncatedJson, stripEmptyThink } from "./analyze.js";

function tok(surface, pos, detail, form, basic) {
  return {
    surface_form: surface,
    pos,
    pos_detail_1: detail,
    conjugated_form: form,
    basic_form: basic ?? surface,
  };
}

test("parseFeedback accepts fenced JSON and string scores", () => {
  const parsed = parseFeedback(
    '설명입니다\n```json\n{"errors":[{"span":"学校行きます","issue":"조사 빠짐","fix":"学校に行きます"}],"rewrite":"私は学校に行きます。","score":"2"}\n```',
  );
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.score, 2);
  assert.equal(parsed.errors[0].fix, "学校に行きます");
  assert.equal(parsed.rewrite, "私は学校に行きます。");
});

test("parseFeedback ignores think blocks and keeps the original when parsing fails", () => {
  const parsed = parseFeedback("<think>hmm</think>\n그냥 설명만 있습니다.");
  assert.equal(parsed.ok, false);
  assert.match(parsed.raw, /설명만/);
  assert.match(parsed.raw, /hmm/);

  const afterThink = parseFeedback(
    '<think>secret</think>{"errors":[],"rewrite":"大丈夫です。","score":5}',
  );
  assert.equal(afterThink.ok, true);
  if (!afterThink.ok) return;
  assert.equal(afterThink.rewrite, "大丈夫です。");
  assert.equal(afterThink.score, 5);
  assert.equal(afterThink.errors.length, 0);
});

test("parseFeedback maps alternate keys and drops empty errors", () => {
  const parsed = parseFeedback(
    '{"errors":[{"original":"予定います","reason":"조사","correction":"予定があります"},{}],"rewrite":"予定があります。","score":9}',
  );
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.score, null);
  assert.equal(parsed.errors.length, 1);
  assert.equal(parsed.errors[0].span, "予定います");
  assert.equal(parsed.errors[0].fix, "予定があります");
});

test("flags a missing particle and いる on 予定います", () => {
  const text = "すみません、週末は予定いますので、パーティーに行けません。";
  const tokens = [
    tok("すみません", "感動詞", "*", "*"),
    tok("、", "記号", "読点", "*"),
    tok("週末", "名詞", "副詞可能", "*"),
    tok("は", "助詞", "係助詞", "*"),
    tok("予定", "名詞", "サ変接続", "*"),
    tok("い", "動詞", "非自立", "連用形", "いる"),
    tok("ます", "助動詞", "*", "基本形"),
    tok("ので", "助詞", "接続助詞", "*"),
    tok("パーティー", "名詞", "一般", "*"),
    tok("に", "助詞", "格助詞", "*"),
    tok("行け", "動詞", "自立", "連用形", "行ける"),
    tok("ませ", "助動詞", "*", "未然形", "ます"),
    tok("ん", "助動詞", "*", "基本形"),
    tok("。", "記号", "句点", "*"),
  ];
  const findings = analyzeJapanese(text, tokens);
  const iru = findings.find((item) => item.kind === "iru");
  assert.ok(iru);
  assert.equal(iru.span, "予定います");
  assert.equal(iru.fix, "予定があります");
  assert.match(iru.message, /ある를/);
  assert.equal(findings.some((item) => item.kind === "particle"), false);
  assert.equal(applyRuleFixes(text, findings).includes("予定があります"), true);
});

test("flags ますない and ますた without treating ました as broken", () => {
  const broken = analyzeJapanese("行きますない。参加しますた。", [
    tok("行き", "動詞", "自立", "連用形", "行く"),
    tok("ます", "助動詞", "*", "基本形"),
    tok("ない", "助動詞", "*", "基本形"),
    tok("。", "記号", "句点", "*"),
    tok("参加", "名詞", "サ変接続", "*"),
    tok("し", "動詞", "自立", "連用形", "する"),
    tok("ます", "助動詞", "*", "基本形"),
    tok("た", "助動詞", "*", "基本形"),
    tok("。", "記号", "句点", "*"),
  ]);
  assert.equal(broken.filter((item) => item.kind === "conjugation").length, 2);
  assert.equal(broken.find((item) => item.span === "行きますない")?.fix, "行きません");
  assert.equal(broken.find((item) => item.span === "しますた")?.fix, "しました");
  assert.match(broken.find((item) => item.span === "行きますない").message, /「ません」으로/);
  assert.equal(
    analyzeJapanese("参加しました。", [
      tok("参加", "名詞", "サ変接続", "*"),
      tok("し", "動詞", "自立", "連用形", "する"),
      tok("まし", "助動詞", "*", "連用形", "ます"),
      tok("た", "助動詞", "*", "基本形"),
      tok("。", "記号", "句点", "*"),
    ]).some((item) => item.kind === "conjugation"),
    false,
  );
});

test("flags mixed politeness and fillers, and leaves a polite answer alone", () => {
  const mixed = analyzeJapanese("えーと、その日はちょっと無理だ。ごめんね。でも行けません。", [
    tok("えーと", "フィラー", "*", "*"),
    tok("、", "記号", "読点", "*"),
    tok("その", "連体詞", "*", "*"),
    tok("日", "名詞", "非自立", "*"),
    tok("は", "助詞", "係助詞", "*"),
    tok("ちょっと", "副詞", "助詞類接続", "*"),
    tok("無理", "名詞", "形容動詞語幹", "*"),
    tok("だ", "助動詞", "*", "基本形"),
    tok("。", "記号", "句点", "*"),
    tok("ごめん", "感動詞", "*", "*"),
    tok("ね", "助詞", "終助詞", "*"),
    tok("。", "記号", "句点", "*"),
    tok("でも", "接続詞", "*", "*"),
    tok("行け", "動詞", "自立", "連用形", "行ける"),
    tok("ませ", "助動詞", "*", "未然形", "ます"),
    tok("ん", "助動詞", "*", "基本形"),
    tok("。", "記号", "句点", "*"),
  ]);
  assert.ok(mixed.some((item) => item.kind === "politeness" && item.message.includes("섞여")));
  assert.ok(mixed.some((item) => item.kind === "filler"));
  const polite = applyRuleFixes("えーと、その日はちょっと無理だ。ごめんね。でも行けません。", mixed);
  assert.equal(polite.includes("すみませんね"), false);
  assert.match(polite, /すみません。/);

  const clean = analyzeJapanese("すみません、その日は先約がありますので、うかがえません。", [
    tok("すみません", "感動詞", "*", "*"),
    tok("先約", "名詞", "一般", "*"),
    tok("が", "助詞", "格助詞", "*"),
    tok("あり", "動詞", "自立", "連用形", "ある"),
    tok("ます", "助動詞", "*", "基本形"),
    tok("ので", "助詞", "接続助詞", "*"),
    tok("うかがえ", "動詞", "自立", "連用形", "うかがえる"),
    tok("ませ", "助動詞", "*", "未然形", "ます"),
    tok("ん", "助動詞", "*", "基本形"),
    tok("。", "記号", "句点", "*"),
    tok("お願い", "名詞", "サ変接続", "*"),
    tok("し", "動詞", "自立", "連用形", "する"),
    tok("ます", "助動詞", "*", "基本形"),
  ]);
  assert.deepEqual(clean, []);
});

test("a truncated JSON object is closed and then parsed", () => {
  const cutOff = '{"explanations":[{"id":"f1","ko":"조사를 빠뜨렸습니다."}],"rewrite":"すみません、予定があります。","score":2';
  const parsed = parseFeedback(cutOff);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.repairedJson, true);
  assert.equal(parsed.explanations[0].id, "f1");
  assert.equal(parsed.rewrite, "すみません、予定があります。");
  assert.equal(parsed.score, 2);

  const midString = parseFeedback('{"explanations":[{"id":1,"ko":"조사를 빠뜨');
  assert.equal(midString.ok, true);
  assert.equal(midString.explanations[0].id, "1");
  assert.match(midString.explanations[0].ko, /조사를 빠뜨/);
  assert.equal(JSON.parse(repairTruncatedJson('{"score":2,"rew')).score, 2);
});

test("empty think tags are removed from the raw text", () => {
  assert.equal(stripEmptyThink("<think></think>\n{\"rewrite\":\"大丈夫です。\"}"), "{\"rewrite\":\"大丈夫です。\"}");
  assert.equal(stripEmptyThink("<think>\n</think>{\"a\":1}"), "{\"a\":1}");
  assert.match(stripEmptyThink("<think>secret</think>ok"), /secret/);
});

test("josa follows the final consonant, including Japanese ん", () => {
  assert.equal(josa("ある", "을를"), "를");
  assert.equal(josa("ません", "으로로"), "으로");
  assert.equal(josa("ました", "으로로"), "로");
  assert.equal(josa("を", "이가"), "가");
  assert.equal(josa("ん", "은는"), "은");
  assert.equal(josa("학교", "과와"), "와");
  assert.equal(josa("집", "과와"), "과");
});

test("an empty fix deletes the span and a following comma", () => {
  assert.equal(
    applyRuleFixes("えーと、その日は無理だ。", [{ kind: "filler", span: "えーと", fix: "" }]),
    "その日は無理だ。",
  );
});

test("を before a motion verb becomes に, and に before 見る becomes を", () => {
  const wo = analyzeJapanese("パーティーを行けません。", [
    tok("パーティー", "名詞", "一般", "*"),
    tok("を", "助詞", "格助詞", "*"),
    tok("行け", "動詞", "自立", "連用形", "行ける"),
    tok("ませ", "助動詞", "*", "未然形", "ます"),
    tok("ん", "助動詞", "*", "基本形"),
    tok("。", "記号", "句点", "*"),
  ]);
  assert.equal(wo[0].span, "パーティーを行けません");
  assert.equal(wo[0].fix, "パーティーに行けません");

  const ni = analyzeJapanese("映画に見ません。", [
    tok("映画", "名詞", "一般", "*"),
    tok("に", "助詞", "格助詞", "*"),
    tok("見", "動詞", "自立", "連用形", "見る"),
    tok("ませ", "助動詞", "*", "未然形", "ます"),
    tok("ん", "助動詞", "*", "基本形"),
    tok("。", "記号", "句点", "*"),
  ]);
  assert.equal(ni[0].fix, "映画を見ません");
});

test("politeness pairs are applied as separate replacements", () => {
  const text = "ごめん、その日は無理だ。";
  const fixed = applyRuleFixes(text, [
    { span: "ごめん·だ", fix: "すみません·です" },
  ]);
  assert.equal(fixed, "すみません、その日は無理です。");
});

test("does not flag お願いいたします and drops だ after ます in a style mix", () => {
  const honorific = analyzeJapanese("よろしくお願いいたします。", [
    tok("よろしく", "副詞", "一般", "*"),
    tok("お願い", "名詞", "サ変接続", "*"),
    tok("いたし", "動詞", "非自立", "連用形", "いたす"),
    tok("ます", "助動詞", "*", "基本形"),
    tok("。", "記号", "句点", "*"),
  ]);
  assert.equal(honorific.some((item) => item.kind === "particle"), false);

  const mixed = analyzeJapanese("予定います。私は行きますだよ。", [
    tok("予定", "名詞", "サ変接続", "*"),
    tok("い", "動詞", "非自立", "連用形", "いる"),
    tok("ます", "助動詞", "*", "基本形"),
    tok("。", "記号", "句点", "*"),
    tok("私", "名詞", "代名詞", "*"),
    tok("は", "助詞", "係助詞", "*"),
    tok("行き", "動詞", "自立", "連用形", "行く"),
    tok("ます", "助動詞", "*", "基本形"),
    tok("だ", "助動詞", "*", "基本形"),
    tok("よ", "助詞", "終助詞", "*"),
    tok("。", "記号", "句点", "*"),
  ]);
  const fixed = applyRuleFixes("予定います。私は行きますだよ。", mixed);
  assert.match(fixed, /行きますよ/);
  assert.equal(fixed.includes("ですよ"), false);
  assert.equal(fixed.includes("予定があります"), true);
});

test("flags listed loanwords but not スケジュール", () => {
  const findings = analyzeJapanese("スケジュールがビジーなのでアテンドできません。", [
    tok("スケジュール", "名詞", "一般", "*"),
    tok("が", "助詞", "格助詞", "*"),
    tok("ビジー", "名詞", "一般", "*"),
    tok("な", "助動詞", "*", "体言接続", "だ"),
    tok("ので", "助詞", "接続助詞", "*"),
    tok("アテンド", "名詞", "一般", "*", "*"),
    tok("でき", "動詞", "自立", "連用形", "できる"),
    tok("ませ", "助動詞", "*", "未然形", "ます"),
    tok("ん", "助動詞", "*", "基本形"),
  ]);
  const loans = findings.filter((item) => item.kind === "loanword").map((item) => item.message);
  assert.equal(loans.length, 2);
  assert.equal(findings.some((item) => item.kind === "particle"), false);
  assert.equal(findings.some((item) => item.message.includes("スケジュール")), false);
  assert.equal(
    applyRuleFixes("スケジュールがビジーなのでアテンドできません。", findings),
    "スケジュールが忙しいので参加できません。",
  );
});
