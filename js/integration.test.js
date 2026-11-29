import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    const query = specifier.indexOf("?");
    if (query === -1) return nextResolve(specifier, context);
    return nextResolve(specifier.slice(0, query), context);
  },
});

const { LABEL_CLEAN, LABEL_RULES, commentOnAnswer } = await import("./ai.js");
const { hostOwnsChrome } = await import("./practice.js");
const { aiPresentation, transcriptPieces } = await import("./views/report.js");

const PLANTED = "予定います。私は行きますだよ。";

function kuromojiToken(surface, pos, detail, form, basic) {
  return {
    surface_form: surface,
    pos,
    pos_detail_1: detail || "*",
    conjugated_form: form || "*",
    basic_form: basic || surface,
  };
}

const PLANTED_TOKENS = [
  kuromojiToken("予定", "名詞", "サ変接続"),
  kuromojiToken("い", "動詞", "非自立", "連用形", "いる"),
  kuromojiToken("ます", "助動詞", "*", "基本形"),
  kuromojiToken("。", "記号", "句点"),
  kuromojiToken("私", "名詞", "代名詞"),
  kuromojiToken("は", "助詞", "係助詞"),
  kuromojiToken("行き", "動詞", "自立", "連用形", "行く"),
  kuromojiToken("ます", "助動詞", "*", "基本形"),
  kuromojiToken("だ", "助動詞", "*", "基本形"),
  kuromojiToken("よ", "助詞", "終助詞"),
  kuromojiToken("。", "記号", "句点"),
];

test("planted errors with llm off yield Korean messages and a repair", async () => {
  const result = await commentOnAnswer(
    { transcript: PLANTED, tokens: PLANTED_TOKENS, question: { id: "Q3-01", part: 3 } },
    { llm: false },
  );
  assert.equal(result.accepted, false);
  assert.equal(result.label, LABEL_RULES);
  assert.ok(result.findings.length > 0);
  for (const finding of result.findings) {
    assert.match(finding.message, /[\uac00-\ud7a3]/, `missing Korean message for ${finding.kind}`);
  }
  assert.match(result.repair, /予定があります/);
  assert.match(result.note, /[\uac00-\ud7a3]/);
});

test("the report view renders repair and finding messages", () => {
  const ai = {
    accepted: false,
    label: LABEL_RULES,
    repair: "予定があります。私は行きます。",
    note: "테스트",
    findings: [{ span: "予定います", message: "사물에는 ある를 씁니다." }],
  };
  const view = aiPresentation(ai);
  assert.equal(view.label, LABEL_RULES);
  assert.equal(view.suggestion, ai.repair);
  const pieces = transcriptPieces(PLANTED, ai.findings);
  const marked = pieces.filter((piece) => piece.mark);
  assert.ok(marked.length > 0);
  assert.match(marked[0].explanation, /ある/);
});

test("a clean answer is not titled 규칙 수정", () => {
  const view = aiPresentation({
    accepted: false,
    label: LABEL_CLEAN,
    repair: null,
    findings: [],
    note: null,
  });
  assert.equal(view.label, LABEL_CLEAN);
  assert.equal(view.suggestion, null);
});

test("hostOwnsChrome prevents a second auto-mounted practice panel", () => {
  const sessionCard = {
    classList: { contains: (name) => name === "session-card" },
    querySelector: () => null,
  };
  const stubCard = {
    classList: { contains: () => false },
    querySelector: (sel) => (sel === ".timer-clock" ? {} : null),
  };
  const plainCard = {
    classList: { contains: () => false },
    querySelector: () => null,
  };
  assert.equal(hostOwnsChrome(sessionCard), true);
  assert.equal(hostOwnsChrome(stubCard), true);
  assert.equal(hostOwnsChrome(plainCard), false);
});