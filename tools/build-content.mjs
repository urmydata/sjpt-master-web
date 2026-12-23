/**
 * Turn content/source/question-bank.md into data/questions.json.
 *
 * Level is stored as a plain per-question string (초급 / 중급 / 상급).
 * Parts 1–3 read it from `난이도 / 카테고리`. Parts 4–6 read a trailing
 * `(초급|중급|상급)` on the heading. Part 5 defaults to 중급.
 *
 * Run: node tools/build-content.mjs
 * Check the committed file: node tools/build-content.mjs --check
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { legacyPartFromId, partForLegacyId } from "../js/bank-map.js";

export const LEVELS = ["초급", "중급", "상급"];

/** Official SJPT part clocks (seven parts). */
export const PART_TIMING = {
  1: { prep_sec: 0, answer_sec: 10 },
  2: { prep_sec: 3, answer_sec: 6 },
  3: { prep_sec: 2, answer_sec: 15 },
  4: { prep_sec: 15, answer_sec: 25 },
  5: { prep_sec: 30, answer_sec: 50 },
  6: { prep_sec: 30, answer_sec: 40 },
  7: { prep_sec: 30, answer_sec: 90 },
};

const LEGACY_ANSWER_SEC = { 1: 10, 2: 20, 3: 20, 4: 20, 5: 40, 6: 40 };

const Q1_COLLAPSE = new Set(["Q1-15", "Q1-16", "Q1-17", "Q1-18", "Q1-19", "Q1-20"]);

/**
 * @param {number} answerSec
 */
export function syllableCap(answerSec) {
  const cap = Math.round(answerSec * 5.5);
  return { cap, tight: Math.floor(cap / 1.6) };
}

/**
 * @param {number} min
 * @param {number} max
 * @param {number} oldSec
 * @param {number} newSec
 */
export function rescaleSyllables(min, max, oldSec, newSec) {
  const scale = newSec / oldSec;
  let nextMin = Math.max(4, Math.round(min * scale));
  let nextMax = Math.round(max * scale);
  const { tight } = syllableCap(newSec);
  nextMax = Math.min(tight, Math.max(nextMin + 4, nextMax));
  if (nextMin > nextMax - 4) nextMin = nextMax - 4;
  return { min: nextMin, max: nextMax };
}

/** @param {string} id @param {number|null} legacyPart */
export function taskForQuestion(id, legacyPart) {
  if (/^Q3N-\d{2}$/.test(id)) return "dialogue";
  if (/^Q4N-\d{2}$/.test(id)) return "explain";
  if (legacyPart == null) return null;
  return (
    {
      1: "intro",
      2: "picture-fact",
      3: "situation",
      4: "situation",
      5: "story",
      6: "opinion",
    }[legacyPart] ?? null
  );
}

/**
 * Open-class slots in keyword lists. The grader treats these as slots, not as
 * literal strings. `@place`, `@work`, and `@time` are the core three; the
 * others are the same idea for categories that show up in the bank.
 */
export const PLACEHOLDERS = {
  場所名: "@place",
  地名: "@place",
  店名: "@place",
  場所: "@place",
  趣味: "@hobby",
  goal: "@goal",
  experience: "@experience",
  作品名: "@work",
  時間: "@time",
  何時: "@time",
  期間: "@time",
  계절: "@time",
  기간: "@time",
  季節名: "@season",
  交通手段: "@transport",
  行動: "@action",
  瞬間: "@moment",
  選択: "@choice",
  候補日: "@date",
};

/** How far a `~` or `[slot]` may stretch in a recommended-pattern regex. */
export const PATTERN_WILDCARD = "[\\s\\S]{0,80}";

const KANJI = /\p{Script=Han}/u;
const KANA = /[\u3040-\u309f\u30a0-\u30ff]/;

export function repoRoot() {
  return dirname(dirname(fileURLToPath(import.meta.url)));
}

export function defaultPaths(root = repoRoot()) {
  return {
    root,
    source: join(root, "content/source/question-bank.md"),
    output: join(root, "data/questions.json"),
  };
}

/**
 * Structured readings from `漢字(かな)` markup.
 * A reading attaches to the kanji run immediately before `(`, including a
 * trailing okurigana (`感じる(かんじる)`) and digits inside the same word
 * (`週休3日制(…)`, `30分(…)`). Kana before that run stays outside
 * (`お名前(なまえ)` → お + 名前). Fullwidth parentheses are not readings.
 *
 * @param {string} src
 * @returns {{ text: string, reading?: string }[]}
 */
export function parseFurigana(src) {
  const segments = [];
  let plain = "";
  const flush = () => {
    if (!plain) return;
    segments.push({ text: plain });
    plain = "";
  };
  for (let i = 0; i < src.length; i += 1) {
    if (src[i] !== "(") {
      plain += src[i];
      continue;
    }
    const close = src.indexOf(")", i + 1);
    if (close === -1) {
      plain += src[i];
      continue;
    }
    const inner = src.slice(i + 1, close);
    const base = isReadingInner(inner) ? peelReadingBase(plain) : null;
    if (!base) {
      plain += src[i];
      continue;
    }
    plain = plain.slice(0, plain.length - base.length);
    flush();
    segments.push({ text: base, reading: inner });
    i = close;
  }
  flush();
  return segments;
}

function isReadingInner(inner) {
  if (!inner || inner.length > 24) return false;
  if (/[\s、。,.!?！？・]/.test(inner)) return false;
  return /^[\u3040-\u309f\u30a0-\u30ff\p{Script=Han}]+$/u.test(inner);
}

function peelReadingBase(buf) {
  let endOfBase = buf.length;
  while (endOfBase > 0 && isKana(buf[endOfBase - 1])) endOfBase -= 1;
  const kanjiEnd = endOfBase;
  let start = endOfBase;
  while (start > 0 && (isKanji(buf[start - 1]) || isDigit(buf[start - 1]))) start -= 1;
  if (start === kanjiEnd) return null;
  const span = buf.slice(start);
  if (![...span].some(isKanji)) return null;
  return span;
}

function isKanji(ch) {
  return KANJI.test(ch);
}

function isKana(ch) {
  return KANA.test(ch);
}

function isDigit(ch) {
  return /[0-9０-９]/.test(ch);
}

export function normalizeSpaces(text) {
  return text.replace(/\u3000/g, " ").replace(/[ \t]+/g, " ").trim();
}

export function stripWhitespace(text) {
  return text.replace(/\s+/g, "");
}

/**
 * Best-effort regex for one recommended-pattern alternative.
 * `~`, `…`, and `[slots]` become {@link PATTERN_WILDCARD}. Spaces in the
 * literal parts match loosely. The result is a string, not a RegExp.
 * @param {string} text
 */
export function patternToRegex(text) {
  const wildcard = "\u0000";
  const slotted = text.replace(/\[[^\]]*\]/g, wildcard).replace(/[~…]+/g, wildcard);
  const bits = slotted.split(wildcard);
  const parts = [];
  for (let i = 0; i < bits.length; i += 1) {
    if (i > 0 && parts[parts.length - 1] !== PATTERN_WILDCARD) parts.push(PATTERN_WILDCARD);
    if (bits[i]) parts.push(escapeRegExp(bits[i]).replace(/[ \t\u3000]+/g, "\\s*"));
  }
  return parts.join("");
}

function escapeRegExp(text) {
  return text.replace(/[\\^$|.*+?()[\]{}]/g, "\\$&");
}

/**
 * Split on `sep` while ignoring separators inside (), （）, or [].
 * @param {string} input
 * @param {string} sep
 */
export function splitOutside(input, sep) {
  const parts = [];
  let buf = "";
  let depth = 0;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === "(" || ch === "（" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "）" || ch === "]") depth = Math.max(0, depth - 1);
    if (depth === 0 && input.startsWith(sep, i)) {
      parts.push(buf);
      buf = "";
      i += sep.length - 1;
      continue;
    }
    buf += ch;
  }
  parts.push(buf);
  return parts.map((part) => part.trim()).filter(Boolean);
}

function splitCommas(input) {
  const parts = [];
  let buf = "";
  let depth = 0;
  for (const ch of input) {
    if (ch === "(" || ch === "（" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "）" || ch === "]") depth = Math.max(0, depth - 1);
    if (depth === 0 && (ch === "," || ch === "、")) {
      parts.push(buf);
      buf = "";
      continue;
    }
    buf += ch;
  }
  parts.push(buf);
  return parts.map((part) => part.trim()).filter(Boolean);
}

/**
 * @param {string} source Comma-separated keyword field, or one group.
 * @returns {{ source: string, matchers: object[] }[]}
 */
export function parseKeywordGroups(source) {
  return splitCommas(source).map(parseKeywordGroup);
}

function parseKeywordGroup(source) {
  const wrapped = matchWrapper(source);
  if (wrapped) {
    return { source, matchers: matchersFromWrapped(wrapped.head, wrapped.inner) };
  }
  return { source, matchers: splitOutside(source, "/").map((atom) => parseAtom(atom)) };
}

function parseAtom(atom) {
  const wrapped = matchWrapper(atom);
  if (wrapped) return matchersFromWrapped(wrapped.head, wrapped.inner)[0];
  if (atom.startsWith("[") && atom.endsWith("]")) {
    return placeholderMatcher(atom.slice(1, -1).trim(), atom);
  }
  if (atom.includes("~") || atom.includes("…")) {
    return { kind: "pattern", value: atom, regex: patternToRegex(atom) };
  }
  if (PLACEHOLDERS[atom]) return { kind: PLACEHOLDERS[atom] };
  return { kind: "text", value: atom };
}

function matchWrapper(text) {
  const match = text.match(/^([^()（）]+)\(([^()]*)\)\s*$/);
  if (!match) return null;
  return { head: match[1].trim(), inner: match[2].trim() };
}

function matchersFromWrapped(head, inner) {
  const examples = splitOutside(inner, "/")
    .map((part) => part.replace(/など/g, "").trim())
    .filter(Boolean);
  if (/[~…]/.test(inner)) {
    return [{ kind: "pattern", value: inner, regex: patternToRegex(inner), label: head }];
  }
  const heads = splitOutside(head, "/");
  const matchers = heads.map((label) => {
    if (PLACEHOLDERS[label]) {
      const matcher = { kind: PLACEHOLDERS[label] };
      if (examples.length) matcher.examples = examples;
      return matcher;
    }
    return { kind: "text", value: label };
  });
  if (heads.every((label) => !PLACEHOLDERS[label])) {
    for (const example of examples) matchers.push({ kind: "text", value: example });
  }
  return matchers;
}

function placeholderMatcher(label, raw) {
  if (PLACEHOLDERS[label]) {
    const matcher = { kind: PLACEHOLDERS[label], label };
    return matcher;
  }
  return { kind: "@slot", label: label || raw };
}

export function parsePatternField(text) {
  const alternatives = splitOutside(text, " / ").map((alt) => ({
    text: alt,
    regex: patternToRegex(alt),
  }));
  return { text, alternatives };
}

export function parseConnectors(text) {
  const steps = splitOutside(text, "→").map((step) => {
    const options = splitOutside(step, "/").map((option) => {
      const wrapped = option.match(/^(.+?)\((.+)\)\s*$/);
      if (!wrapped) return { ja: option.trim(), ko: null };
      return { ja: wrapped[1].trim(), ko: wrapped[2].trim() };
    });
    return { options };
  });
  return { text, steps };
}

/**
 * @param {string} markdown
 * @returns {{ version: 2, questions: object[] }}
 */
export function buildDocument(markdown) {
  const questions = parseQuestions(markdown).map(finalizeQuestion);
  return { version: 2, questions };
}

/**
 * @param {object} question
 */
export function finalizeQuestion(question) {
  const id = question.id;
  const legacyPart = legacyPartFromId(id);
  const officialPart = partForLegacyId(id);
  if (officialPart == null) throw new Error(`${id} has no official part mapping`);
  const task = taskForQuestion(id, legacyPart);
  const timing = { ...PART_TIMING[officialPart] };
  const next = {
    ...question,
    part: officialPart,
    legacy_part: legacyPart,
    task,
    register: question.register || "polite",
    timing,
    practice_only: Boolean(question.practice_only),
    official_intro: Boolean(question.official_intro),
  };

  if (legacyPart === 2) {
    next.level = "초급";
    next.grading = { ...next.grading, syllables: { min: 8, max: 18 } };
    next.image = `assets/img/${id}.webp`;
  } else if (officialPart === 7 || officialPart === 3) {
    next.image = `assets/img/${id}.webp`;
  } else if (task === "dialogue") {
    next.image = null;
  } else if (officialPart === 2) {
    next.image = `assets/img/${id}.webp`;
  } else {
    next.image = null;
  }

  if (Q1_COLLAPSE.has(id)) {
    const min = question.level === "초급" ? 12 : 16;
    const max = question.level === "초급" ? 28 : 34;
    next.grading = { ...next.grading, syllables: { min, max } };
  }

  if (legacyPart === 3) {
    next.subtype = "speech-act";
    next.segments = null;
    next.situation = question.situation || null;
  }
  if (legacyPart === 4) {
    next.subtype = "three-questions";
    next.prompts = (question.segments || []).map((segment) => segment.guide);
    next.segments = null;
  }
  if (task === "explain" || task === "dialogue") {
    next.visual = null;
    next.situation = task === "explain" ? null : next.situation;
    next.panels = null;
    next.connectors = null;
  }
  if (task === "story") {
    next.situation = null;
    next.segments = null;
    next.prompts = null;
    next.subtype = null;
  }
  if (task === "opinion") {
    next.situation = null;
    next.segments = null;
    next.prompts = null;
    next.panels = null;
    next.connectors = null;
    next.subtype = null;
  }
  if (task === "intro" || task === "picture-fact") {
    next.subtype = null;
    next.prompts = null;
  }
  if (task === "situation" && next.subtype === "speech-act") {
    next.prompts = null;
    const speechImage = `assets/img/${id}.webp`;
    // Keep the expected path once the WebP exists. Until the illustration
    // archive lands, leave the field empty so the UI does not request a 404.
    next.image = existsSync(join(repoRoot(), speechImage)) ? speechImage : null;
  }

  return next;
}

export function toJson(doc) {
  return `${JSON.stringify(doc, null, 2)}\n`;
}

function parseQuestions(markdown) {
  const text = markdown.replace(/\r\n/g, "\n");
  const blocks = text.split(/\n(?=## Q(?:\dN?|\d)-\d\d\b)/);
  const questions = [];
  for (const block of blocks) {
    if (!block.startsWith("## Q")) continue;
    // The next `# Part N` heading sits in the last question's block.
    const question = block.split(/\n# /)[0];
    questions.push(parseQuestion(question));
  }
  return questions;
}

function parseQuestion(block) {
  const lines = block.split("\n");
  const heading = lines[0].match(/^## (Q(?:\dN?|\d)-\d+)\.\s*(.*)$/);
  if (!heading) throw new Error(`Bad question heading: ${lines[0]}`);
  const id = heading[1];
  const legacyDigit = id.match(/^Q(\d)/)?.[1];
  const part = legacyDigit === "3" && id.includes("N") ? 3 : legacyDigit === "4" && id.includes("N") ? 4 : Number(legacyDigit);
  const titleInfo = levelFromTitle(heading[2].trim());
  const fields = parseFields(lines.slice(1));
  const field = (name) => fields.find((item) => item.name === name) ?? null;

  const levelField = field("난이도 / 카테고리");
  let level = null;
  let category = null;
  if (levelField) {
    const inline = levelField.inline.trim();
    const split = inline.split(/\s*\/\s*/);
    level = split[0]?.trim() || null;
    category = split.slice(1).join(" / ").trim() || null;
  }
  if (titleInfo.level && level && titleInfo.level !== level) {
    throw new Error(`${id} level conflict: field ${level}, title ${titleInfo.level}`);
  }
  if (!level) level = titleInfo.level;
  if (!level && part === 5) level = "중급";
  if (!level && /^Q4N-/.test(id)) level = titleInfo.level;
  if (!LEVELS.includes(level)) throw new Error(`${id} missing or unknown level: ${level}`);

  const interlocutorField = field("상대");
  const registerField = field("경어");
  const actField = field("화행");
  const drawField = field("출제");
  const drawLabel = drawField?.inline.trim() || "";
  const practiceOnly = drawLabel.includes("연습");
  const officialIntro = drawLabel.includes("공식 자기소개");
  let register = "polite";
  if (registerField?.inline.trim()) {
    const raw = registerField.inline.trim();
    if (["casual", "polite", "honorific"].includes(raw)) register = raw;
    else throw new Error(`${id} unknown register ${raw}`);
  }

  const prompt = parsePrompt(requireField(fields, "질문 (일본어 / 후리가나 / 한국어)", id));
  const furigana = parseFurigana(prompt.ja);
  const ja = furigana.map((segment) => segment.text).join("");
  const gradingField = requireField(fields, "채점 기준", id);
  const keywords = bulletValue(gradingField, "필수 키워드");
  const patterns = bulletValue(gradingField, "권장 문형");
  const syllables = bulletValue(gradingField, "적정 음절 수");
  const syllableMatch = syllables.match(/(\d+)\s*~\s*(\d+)/);
  if (!syllableMatch) throw new Error(`${id} bad syllable range: ${syllables}`);

  const answers = parseAnswers(requireField(fields, "모범 답안", id), id);
  const hints = parseHints(requireField(fields, "초급자용 3단계 힌트", id));

  const visualField = field("시각 요소 명세");
  const situationField = field("상황 설명");
  const segmentField = field("구간 배분 가이드");
  const panelField = field("각 컷별 상황 묘사");
  const connectorField = field("접속사 가이드");

  const interlocutor = interlocutorField?.inline.trim() || null;
  const expectedAct = actField?.inline.trim() || null;
  const imageField = field("이미지");
  const imageFromField = imageField?.inline.trim() || "";
  const defaultImage = part === 2 || part === 5 || /^Q3N-/.test(id) ? `assets/img/${id}.webp` : null;
  if (imageFromField && imageFromField !== `assets/img/${id}.webp`) {
    throw new Error(`${id} unexpected image path: ${imageFromField}`);
  }

  const question = {
    id,
    part,
    level,
    category,
    title: titleInfo.title,
    timing: PART_TIMING[partForLegacyId(id) ?? part] ? { ...PART_TIMING[partForLegacyId(id) ?? part] } : { prep_sec: 0, answer_sec: 10 },
    register,
    practice_only: practiceOnly,
    official_intro: officialIntro,
    interlocutor,
    expected_act: expectedAct,
    image: imageFromField || defaultImage,
    question: {
      ja,
      ja_furigana: furigana,
      ja_tts: stripWhitespace(ja),
      ko_pron: prompt.koPron,
      ko: prompt.ko,
    },
    hints,
    grading: {
      keyword_groups: parseKeywordGroups(keywords),
      patterns: parsePatternField(patterns),
      syllables: { min: Number(syllableMatch[1]), max: Number(syllableMatch[2]) },
    },
    answers: {
      standard: answers.standard,
      advanced: answers.advanced,
    },
    visual: visualField ? { elements: parseBracketBullets(visualField) } : null,
    situation: situationField ? situationField.inline.trim() || null : null,
    segments: segmentField ? parseSegments(segmentField) : null,
    panels: panelField ? parsePanels(panelField) : null,
    connectors: connectorField?.inline.trim() ? parseConnectors(connectorField.inline.trim()) : null,
  };
  const official = partForLegacyId(id);
  if (!official) throw new Error(`${id} unknown part mapping`);
  return question;
}

function levelFromTitle(title) {
  const match = title.match(/^(.*)\s*\((초급|중급|상급)\)\s*$/);
  if (!match) return { title, level: null };
  return { title: match[1].trim(), level: match[2] };
}

function parseFields(lines) {
  const fields = [];
  let current = null;
  for (const line of lines) {
    const match = line.match(/^- __(.+?)__:\s*(.*)$/);
    if (match) {
      current = { name: match[1], inline: match[2], lines: [] };
      fields.push(current);
      continue;
    }
    if (current) current.lines.push(line);
  }
  return fields;
}

function requireField(fields, name, id) {
  const found = fields.find((item) => item.name === name);
  if (!found) throw new Error(`${id} missing field ${name}`);
  return found;
}

function fieldLines(field) {
  const lines = [];
  if (field.inline.trim()) lines.push(field.inline.trim());
  for (const line of field.lines) {
    const trimmed = line.trim();
    if (trimmed) lines.push(trimmed);
  }
  return lines;
}

function parsePrompt(field) {
  const ja = [];
  const pron = [];
  const ko = [];
  for (const line of fieldLines(field)) {
    if (line.startsWith("[")) {
      let inner = line.slice(1);
      if (inner.endsWith("]")) inner = inner.slice(0, -1);
      pron.push(inner.trim());
      continue;
    }
    if (hasHangul(line) && !hasKana(line)) ko.push(line);
    else ja.push(normalizeSpaces(line));
  }
  return {
    ja: normalizeSpaces(ja.join("")),
    koPron: pron.join(" ").trim(),
    ko: ko.join(" ").trim(),
  };
}

function parseHints(field) {
  const hints = [];
  for (const line of field.lines) {
    const match = line.match(/^\t- (\d)단계 \(([^)]*)\):\s*(.*)$/);
    if (!match) continue;
    hints.push({ step: Number(match[1]), kind: match[2].trim(), text: match[3].trim() });
  }
  return hints;
}

function bulletValue(field, label) {
  for (const line of field.lines) {
    const match = line.match(new RegExp(`^\\t- ${label}:\\s*(.*)$`));
    if (match) return match[1].trim();
  }
  throw new Error(`Missing bullet ${label}`);
}

function parseAnswers(field, id) {
  const chunks = [];
  let current = null;
  for (const line of field.lines) {
    const match = line.match(/^\t- __(.+?)__:\s*(.*)$/);
    if (match) {
      current = { label: match[1], lines: [] };
      if (match[2].trim()) current.lines.push(match[2].trim());
      chunks.push(current);
      continue;
    }
    if (current && line.trim()) current.lines.push(line.trim());
  }
  const standard = chunks.find((chunk) => chunk.label.startsWith("표준형"));
  const advanced = chunks.find((chunk) => chunk.label.startsWith("고득점"));
  if (!standard || !advanced) throw new Error(`${id} missing a model answer`);
  return { standard: splitAnswer(standard.lines), advanced: splitAnswer(advanced.lines) };
}

function splitAnswer(lines) {
  const ja = [];
  const ko = [];
  for (const line of lines) {
    if (hasHangul(line) && !hasKana(line)) {
      ko.push(stripWrappingParens(line));
    } else {
      ja.push(normalizeSpaces(line));
    }
  }
  return { ja: normalizeSpaces(ja.join("")), ko: ko.join(" ").trim() };
}

function stripWrappingParens(line) {
  if (line.startsWith("(") && line.endsWith(")")) return line.slice(1, -1).trim();
  return line.trim();
}

function parseBracketBullets(field) {
  const elements = [];
  for (const line of field.lines) {
    const match = line.match(/^\t- \[([^\]]+)\]:\s*(.*)$/);
    if (match) elements.push({ label: match[1].trim(), text: match[2].trim() });
  }
  return elements;
}

function parsePanels(field) {
  return parseBracketBullets(field).map((element) => {
    const index = Number(element.label.match(/\d+/)?.[0] ?? 0);
    return { index, label: element.label, text: element.text };
  });
}

function parseSegments(field) {
  const segments = [];
  for (const line of field.lines) {
    const match = line.match(/^\t- (\d+)~(\d+)초:\s*(.*)$/);
    if (!match) continue;
    segments.push({
      start_sec: Number(match[1]),
      end_sec: Number(match[2]),
      guide: match[3].trim(),
    });
  }
  return segments;
}

function hasHangul(text) {
  return /\p{Script=Hangul}/u.test(text);
}

function hasKana(text) {
  return KANA.test(text);
}

function readSource(paths) {
  return readFileSync(paths.source, "utf8");
}

function generatedJson(root = repoRoot()) {
  const paths = defaultPaths(root);
  const doc = buildDocument(readSource(paths));
  return { paths, doc, json: toJson(doc) };
}

function main() {
  const check = process.argv.includes("--check");
  const { paths, json } = generatedJson();
  if (check) {
    const current = readFileSync(paths.output, "utf8");
    if (current !== json) {
      console.error("data/questions.json does not match tools/build-content.mjs output.");
      console.error("Regenerate with: node tools/build-content.mjs");
      process.exit(1);
    }
    console.log(`data/questions.json matches the generator.`);
    return;
  }
  mkdirSync(dirname(paths.output), { recursive: true });
  writeFileSync(paths.output, json);
  const count = JSON.parse(json).questions.length;
  console.log(`Wrote ${paths.output} (${count} questions).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
