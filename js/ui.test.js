import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { diffChars, diffHasChange } from "./views/diff.js";
import { checkDevice, deleteModelCaches, modelCacheState, progressStatus } from "./views/device.js";
import { pointsAttr, radarLayout, radarLegend } from "./views/radar.js";
import {
  aiPresentation,
  attemptFromText,
  breakdownRows,
  filterQuestions,
  formatClock,
  formatScore,
  scoreBadge,
  timerModel,
  transcriptPieces,
} from "./views/report.js";

test("character diff keeps shared text and marks the edit", () => {
  const parts = diffChars("abc", "adc");
  assert.deepEqual(parts, [
    { type: "same", text: "a" },
    { type: "del", text: "b" },
    { type: "ins", text: "d" },
    { type: "same", text: "c" },
  ]);
  assert.equal(diffHasChange(parts), true);
  assert.equal(diffHasChange(diffChars("같은", "같은")), false);
});

test("radar puts an empty part at the center and labels it", () => {
  const averages = [1, 2, 3, 4, 5, 6, 7].map((part) => (
    part === 2
      ? { part, average: 100, attempts: 1, empty: false }
      : { part, average: 0, attempts: 0, empty: true }
  ));
  const layout = radarLayout(averages, { size: 320 });
  assert.equal(layout.axes.length, 7);
  assert.equal(layout.axes[0].emptyLabel, "기록 없음");
  assert.ok(Math.abs(layout.axes[0].x - layout.cx) < 0.001);
  assert.ok(Math.abs(layout.axes[0].y - layout.cy) < 0.001);
  const full = layout.axes[1];
  const distance = Math.hypot(full.x - layout.cx, full.y - layout.cy);
  assert.ok(Math.abs(distance - layout.radius) < 0.001);
  const legend = radarLegend(averages, (part) => `Part ${part}`);
  assert.equal(legend[0].valueLabel, "기록 없음");
  assert.equal(legend[1].valueLabel, "100점 · 1회");
  assert.match(pointsAttr(layout.axes), /,/);
});

test("transcript highlights a span and an index range", () => {
  const pieces = transcriptPieces("女性を見ます", [
    { span: "を", explanation: "조사 를는 여기서 어색합니다." },
  ]);
  assert.deepEqual(pieces.map((piece) => piece.text), ["女性", "を", "見ます"]);
  assert.equal(pieces[1].mark, true);
  assert.match(pieces[1].explanation, /조사/);
  const ranged = transcriptPieces("abcd", [{ start: 1, end: 3, explanation: "범위" }]);
  assert.equal(ranged.find((piece) => piece.mark).text, "bc");
});

test("AI card label follows acceptance, then an explicit label", () => {
  assert.equal(aiPresentation(null).kind, "empty");
  assert.equal(aiPresentation({ pending: true }).kind, "pending");
  const polished = aiPresentation({ accepted: true, rewrite: "直した文", note: "자연스럽게" });
  assert.equal(polished.label, "AI 다듬기");
  assert.equal(polished.suggestion, "直した文");
  const rules = aiPresentation({
    accepted: false,
    rewrite: null,
    repair: "規則の文",
    findings: [{ span: "x", message: "조사" }],
    note: "규칙",
  });
  assert.equal(rules.label, "규칙 수정");
  assert.equal(rules.suggestion, "規則の文");
  const pieces = transcriptPieces("予定います", [{ span: "予定います", message: "ある 설명" }]);
  assert.match(pieces.find((piece) => piece.mark)?.explanation, /ある/);
});

test("timer and score helpers", () => {
  assert.equal(formatScore(78), "78");
  assert.equal(formatScore(78.25), "78.3");
  assert.equal(formatClock(0), "0:00");
  assert.equal(formatClock(1500), "0:02");
  assert.equal(formatClock(90000), "1:30");
  const idle = timerModel({ phase: "idle" }, { timing: { prep_sec: 0, answer_sec: 20 } });
  assert.equal(idle.caption, "대기");
  assert.equal(idle.clock, "0:20");
  assert.equal(idle.counting, false);
  const live = timerModel({ phase: "preparing", remainingMs: 18000 }, { timing: { prep_sec: 20, answer_sec: 40 } });
  assert.equal(live.caption, "준비");
  assert.equal(live.clock, "0:18");
  assert.equal(live.counting, true);
  assert.equal(timerModel({ phase: "listening" }, { timing: { prep_sec: 0, answer_sec: 10 } }).clock, "–");
  const legacy = breakdownRows({ keywords: 32, amount: 20, fluency: 15, completion: 10 }, 1);
  assert.deepEqual(legacy.map((row) => row.max), [40, 30, 15, 15]);
  const modern = breakdownRows({ task: 30, grammar: 18, vocab: 12, fluency: 25 }, 2);
  assert.deepEqual(modern.map((row) => row.max), [35, 20, 15, 30]);
  assert.equal(scoreBadge(null).label, "미응시");
  assert.equal(scoreBadge({ score: 82 }).tone, "done");
  assert.equal(scoreBadge({ score: 64 }).tone, "weak");
  assert.equal(scoreBadge({ score: 90, is_weak: true }).label.startsWith("약점"), true);
});

test("question filters and typed attempts", () => {
  const bank = [
    { id: "Q4-01", part: 4, level: "중급" },
    { id: "Q2-01", part: 2, level: "초급" },
  ];
  assert.equal(filterQuestions(bank, "4", "초급").length, 0);
  assert.deepEqual(filterQuestions(bank, "2", "all").map((question) => question.id), ["Q2-01"]);
  const typed = attemptFromText({ id: "Q4-01", part: 4, timing: { answer_sec: 20 } }, "いくらですか。");
  assert.equal(typed.transcript, "いくらですか。");
  assert.equal(typed.part4Marks, null);
  assert.equal(typed.silence.longPauses, 0);
  const kept = attemptFromText(
    { id: "Q2-01", part: 2, timing: { answer_sec: 20 } },
    "図書館です。",
    { transcript: "old", elapsedMs: 4000, fillers: ["えーと"] },
  );
  assert.equal(kept.transcript, "図書館です。");
  assert.equal(kept.elapsedMs, 4000);
  assert.deepEqual(kept.fillers, ["えーと"]);
});

test("download progress reports speed and ETA from byte counts", () => {
  const status = progressStatus({ loaded: 500000, total: 1000000, startedAt: 0, now: 2000 });
  assert.equal(status.ratio, 0.5);
  assert.equal(status.speedLabel, "244 KB/s");
  assert.equal(status.etaLabel, "약 2초");
  const idle = progressStatus({ progress: 0.4 });
  assert.equal(idle.ratio, 0.4);
  assert.equal(idle.speedLabel, "—");
  assert.equal(idle.etaLabel, "—");
});

test("model cache state and device check do not require a GPU", async () => {
  const deleted = [];
  const cachesApi = {
    keys: async () => ["webllm-cache", "pages"],
    delete: async (name) => {
      deleted.push(name);
      return true;
    },
  };
  const state = await modelCacheState(cachesApi);
  assert.equal(state.cached, true);
  assert.match(state.label, /받아 둔 모델/);
  assert.equal(await deleteModelCaches(cachesApi), 1);
  assert.deepEqual(deleted, ["webllm-cache"]);
  const missing = await modelCacheState({ keys: async () => ["pages"] });
  assert.equal(missing.cached, false);
  const device = await checkDevice({ userAgent: "Mozilla/5.0 Chrome/120.0.0.0", deviceMemory: 8 });
  assert.equal(device.webgpu.ok, false);
  assert.equal(device.webgpu.label, "WebGPU 없음");
  assert.equal(device.memory, 8);
  assert.match(device.browser.label, /Chrome/);
});

test("uncertain validity alert fits narrow result layouts", async () => {
  const { UNCERTAIN_VALIDITY_LABEL } = await import("./grader.js");
  const css = readFileSync(new URL("../css/style.css", import.meta.url), "utf8");
  const ui = readFileSync(new URL("./ui.js", import.meta.url), "utf8");
  assert.ok(ui.includes("validity_label"));
  assert.ok(ui.includes('class: "alert"'));
  assert.match(css, /\.alert[\s\S]*overflow-wrap:\s*anywhere/);
  assert.match(css, /@media \(max-width: 360px\)[\s\S]*\.alert/);
  assert.ok(UNCERTAIN_VALIDITY_LABEL.length > 20);
});

test("exam screens stay inside a 360px width", () => {
  const css = readFileSync(new URL("../css/style.css", import.meta.url), "utf8");
  const ui = readFileSync(new URL("./ui.js", import.meta.url), "utf8");
  assert.match(ui, /views\/exam\.js\?v=__BUILD_SHA__/);
  assert.match(ui, /data-screen": "exam-setup"|renderExamSetup/);
  assert.match(css, /@media \(max-width: 360px\)[\s\S]*\.exam-setup/);
  assert.match(css, /@media \(max-width: 360px\)[\s\S]*\.exam-run/);
  assert.match(css, /@media \(max-width: 360px\)[\s\S]*\.exam-report/);
  assert.match(css, /@media \(max-width: 360px\)[\s\S]*overflow-wrap:\s*anywhere/);
  assert.match(css, /\.exam-pick[\s\S]*overflow-x:\s*hidden/);
});

test("ui.js wires expressionLinks into the result screen", () => {
  const ui = readFileSync(new URL("./ui.js", import.meta.url), "utf8");
  assert.match(ui, /expressionLinks/);
  assert.match(ui, /이 표현 연습/);
  assert.match(ui, /표현·단어/);
  assert.match(ui, /오늘의 단어/);
  assert.match(ui, /data-result-expr/);
  assert.match(ui, /loadExpressions/);
});

test("expression screens stay inside a 360px width", () => {
  const css = readFileSync(new URL("../css/style.css", import.meta.url), "utf8");
  const ui = readFileSync(new URL("./ui.js", import.meta.url), "utf8");
  const expressions = readFileSync(new URL("./views/expressions.js", import.meta.url), "utf8");
  assert.match(ui, /views\/expressions\.js\?v=__BUILD_SHA__/);
  assert.match(expressions, /from "\.\/japanese\.js"/);
  assert.match(expressions, /class: "q-list"/);
  assert.match(css, /@media \(max-width: 360px\)[\s\S]*\[data-screen="expr-drill"\]/);
  assert.match(css, /@media \(max-width: 360px\)[\s\S]*\[data-screen="expr-review"\]/);
  assert.match(css, /@media \(max-width: 360px\)[\s\S]*\[data-screen="expr-list"\]/);
  assert.match(css, /\.q-title \.ja[\s\S]*overflow-wrap:\s*anywhere/);
});

test("the shell keeps the lab link, build stamp, and cache-bust imports", async () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const ui = readFileSync(new URL("./ui.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../css/style.css", import.meta.url), "utf8");
  assert.match(html, /href="lab\/"/);
  assert.match(html, /id="build-stamp"/);
  assert.match(html, /비공식·비상업 무료 SJPT 연습 앱입니다/);
  assert.match(html, /blob\/main\/LICENSE/);
  assert.match(html, /blob\/main\/CONTENT-LICENSE\.md/);
  assert.match(html, /blob\/main\/THIRD_PARTY_NOTICES\.md/);
  assert.match(html, /css\/style\.css\?v=__BUILD_SHA__/);
  assert.match(html, /js\/app\.js\?v=__BUILD_SHA__/);
  for (const name of ["views/diff.js", "views/radar.js", "views/report.js", "views/device.js", "views/dom.js"]) {
    assert.match(ui, new RegExp(`${name.replaceAll(".", "\\.")}\\?v=__BUILD_SHA__`));
  }
  assert.match(css, /:focus-visible/);
  const screen = await import("./ui.js");
  assert.equal(typeof screen.boot, "function");
});
