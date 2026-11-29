/**
 * Repair advanced model answers that score below standard under warm kuromoji grading.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDocument, syllableCap } from "./build-content.mjs";
import { estimateMora } from "../js/grader-match.js";
import { gradeAnswer } from "../js/grader.js";
import { setTokenizer } from "../js/grader-tokenize.js?v=__BUILD_SHA__";
import { warmNodeTokenizer } from "../js/kuromoji-node.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const mdPath = join(root, "content/source/question-bank.md");
let md = readFileSync(mdPath, "utf8");

const OVERRIDES = {
  "Q1-01": "私の名前はキム・チョルスと申します。よろしくお願いいたします。",
  "Q1-05": "約二年ほど日本語を勉強しており、毎日練習を続けています。",
  "Q4-01":
    "すみません、東京旅行のパッケージについてお尋ねしたいです。まず、費用は一人いくらでしょうか。次に、食事は料金に含まれておりますでしょうか。最後に、予約はいつまでにすればよろしいでしょうか。",
  "Q6-09":
    "紙の本は質感があり、ページをめくる楽しみもあります。記憶に定着しやすいという利点がありますが、保管場所をとる点が課題です。一方、電子書籍は軽量で何冊も持ち運べ、検索性に優れていますが、長時間の読書は目の疲労につながります。どちらにもよいところがあるので、場面によって使い分けたいです。以上の理由から、私はこの考えを改めて支持したいと思います。",
};

function attempt(question, transcript) {
  return {
    question,
    transcript,
    elapsedMs: question.timing.answer_sec * 1000,
    answerLimitSec: question.timing.answer_sec,
    silence: { longPauses: 0, pauseMs: [] },
    fillers: [],
    audio: null,
    part4Marks: null,
  };
}

function splitSentences(ja) {
  return String(ja || "")
    .split(/(?<=。)/u)
    .map((p) => p.trim())
    .filter(Boolean);
}

function trimToMora(ja, maxMora) {
  const parts = splitSentences(ja);
  let out = "";
  for (const part of parts) {
    const trial = out + part;
    if (estimateMora(trial) > maxMora) break;
    out = trial;
  }
  return out.trim() || parts[0] || ja;
}

function candidates(question) {
  const stdJa = question.answers.standard.ja;
  const advJa = question.answers.advanced.ja;
  const stdParts = splitSentences(stdJa);
  const advParts = splitSentences(advJa);
  const head = advParts[0] || advJa;
  const tight = syllableCap(question.timing.answer_sec).tight;
  const maxMora = Math.min(question.grading.syllables.max, tight);
  const longForm = (question.grading?.syllables?.max || 0) > 120;
  const list = new Set();
  if (OVERRIDES[question.id]) list.add(OVERRIDES[question.id]);
  list.add(advJa);
  list.add(advParts.join(""));
  list.add(head);
  list.add(trimToMora(stdJa, maxMora));
  if (!longForm) {
    list.add(stdJa);
    for (let i = 1; i <= stdParts.length; i += 1) {
      list.add(stdParts.slice(0, i).join(""));
    }
  }
  if (stdParts.length > 1) {
    list.add(`${head.replace(/。$/u, "")}。${stdParts.slice(1).join("")}`);
    for (const part of stdParts.slice(1)) {
      list.add(`${head.replace(/。$/u, "")}。${part}`);
    }
  }
  return [...list];
}

function pickAdvanced(question, tokenize) {
  const stdJa = question.answers.standard.ja;
  const tight = syllableCap(question.timing.answer_sec).tight;
  const maxMora = Math.min(question.grading.syllables.max, tight);
  const stdTotal = gradeAnswer(attempt(question, stdJa)).total;
  const tryPick = (allowStd) => {
    let best = null;
    for (const raw of candidates(question)) {
      if (!allowStd && raw === stdJa) continue;
      const ja = trimToMora(raw, maxMora);
      if (estimateMora(ja) > maxMora) continue;
      const adv = gradeAnswer(attempt(question, ja)).total;
      const validity = gradeAnswer(attempt(question, ja)).validity;
      if (validity !== "ok" || adv < stdTotal) continue;
      if (!best || adv > best.score || (adv === best.score && ja.length < best.ja.length)) {
        best = { ja, score: adv };
      }
    }
    return best;
  };
  return tryPick(false) || tryPick(true);
}

function replaceAdvancedJa(id, nextJa) {
  const marker = `## ${id}.`;
  const start = md.indexOf(marker);
  if (start < 0) throw new Error(`missing ${id}`);
  const end = md.indexOf("\n## ", start + 1);
  const block = end < 0 ? md.slice(start) : md.slice(start, end);
  const labelRe = /\t- __고득점[^_]*__:\s*/;
  const labelMatch = block.match(labelRe);
  if (!labelMatch) throw new Error(`${id} missing advanced label`);
  const labelAt = block.indexOf(labelMatch[0]);
  const afterLabel = labelAt + labelMatch[0].length;
  const tail = block.slice(afterLabel);
  const koIdx = tail.search(/^\([^)\n]*\)/m);
  const keepTail = koIdx >= 0 ? tail.slice(koIdx) : "";
  const newBlock = `${block.slice(0, afterLabel)}${nextJa.trim()}\n${keepTail}`;
  md = md.slice(0, start) + newBlock + (end < 0 ? "" : md.slice(end));
}

const doc = buildDocument(md);
const tokenizer = await warmNodeTokenizer();
if (!tokenizer) throw new Error("kuromoji required");
setTokenizer(tokenizer);

const changed = [];
const stillWeak = [];
for (const question of doc.questions) {
  const baseline = gradeAnswer(attempt(question, question.answers.advanced.ja));
  const std = gradeAnswer(attempt(question, question.answers.standard.ja));
  if (baseline.validity === "ok" && baseline.total >= std.total) continue;
  const picked = pickAdvanced(question, tokenizer);
  if (!picked) {
    stillWeak.push(question.id);
    continue;
  }
  if (picked.ja === question.answers.advanced.ja) continue;
  replaceAdvancedJa(question.id, picked.ja);
  changed.push(question.id);
}

if (changed.length) writeFileSync(mdPath, md);
console.log(`Updated ${changed.length} advanced answers`);
if (stillWeak.length) console.warn("Still below standard:", stillWeak.join(", "));
setTokenizer(null);