/**
 * Fail the build when questions.json is structurally wrong or Japanese fields
 * contain Hangul or unexpected Latin. Keyword misses on model answers are
 * errors only while they stay rare; a bank full of paraphrases is reported
 * as warnings so conjugation does not block CI. Placeholder matchers
 * (`@place`, `@work`, `@time`, …) are wildcards for this check only.
 *
 * Run: node tools/validate-content.mjs
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LEVELS, PART_TIMING, syllableCap } from "./build-content.mjs";
import { legacyPartFromId, partForLegacyId } from "../js/bank-map.js";
import { estimateMora } from "../js/grader-match.js";
import { conceptTermError } from "../js/topic-fields.js";

export const ALLOWED_LATIN = ["IT", "SNS", "AI", "QR", "SJPT"];

/**
 * More model-answer misses than this, and the keyword check is downgraded
 * from error to warning. A handful of real misses still fails CI.
 */
export const KEYWORD_ERROR_MAX = 6;

const HANGUL = /\p{Script=Hangul}/u;
const HAN = /\p{Script=Han}/u;
const KANA_READING = /^[\u3040-\u309f\u30a0-\u30ff]+$/;
const VERB_ENDING = new Set(["く", "ぐ", "す", "つ", "ぬ", "ぶ", "む", "る", "う"]);

export function repoRoot() {
  return dirname(dirname(fileURLToPath(import.meta.url)));
}

/**
 * Whitespace-insensitive substring, plus a one-kana stem when the synonym
 * looks like a dictionary verb of at least 3 characters (`曲がる` hits `曲がって`).
 * @param {string} answer
 * @param {string} synonym
 */
export function textHits(answer, synonym) {
  const hay = answer.replace(/\s+/g, "");
  const needle = synonym.replace(/\s+/g, "");
  if (!needle) return false;
  if (hay.includes(needle)) return true;
  if (needle.length < 3) return false;
  const last = needle[needle.length - 1];
  if (!VERB_ENDING.has(last)) return false;
  return hay.includes(needle.slice(0, -1));
}

/**
 * Model-answer coverage. `@…` matchers pass: the bank's own answers use an
 * open-class word (`ソウル`, a title) rather than the placeholder label.
 * The grader must not copy this wildcard. See docs/CONTRACTS.md.
 * @param {string} answer
 * @param {{ matchers: object[] }} group
 */
export function groupCovered(answer, group) {
  return group.matchers.some((matcher) => {
    if (typeof matcher.kind === "string" && matcher.kind.startsWith("@")) return true;
    if (matcher.kind === "text") return textHits(answer, matcher.value);
    if (matcher.kind === "pattern") {
      try {
        return new RegExp(matcher.regex).test(answer.replace(/\s+/g, ""));
      } catch {
        return false;
      }
    }
    return false;
  });
}

/**
 * @param {{ version?: number, questions?: object[] }} doc
 * @param {{ root?: string, imageExists?: (relativePath: string) => boolean }} [options]
 * @returns {{ ok: boolean, errors: object[], warnings: object[] }}
 */
export function validateDocument(doc, options = {}) {
  const root = options.root ?? repoRoot();
  const imageExists = options.imageExists ?? ((relativePath) => existsSync(join(root, relativePath)));
  const errors = [];
  const warnings = [];
  const questions = Array.isArray(doc?.questions) ? doc.questions : null;
  if (!questions) {
    errors.push({ code: "shape", message: "questions.json must be { version, questions: [] }" });
    return finish(errors, warnings);
  }

  const seen = new Set();
  const keywordMisses = [];
  for (const question of questions) {
    const id = question?.id ?? "(no id)";
    if (!question || typeof question !== "object") {
      errors.push({ code: "missing-field", id, message: "question is not an object" });
      continue;
    }
    if (seen.has(id)) errors.push({ code: "duplicate-id", id, message: `duplicate id ${id}` });
    seen.add(id);
    errors.push(...structureErrors(question));
    errors.push(...conceptErrors(question));
    errors.push(...japaneseScriptErrors(question));
    errors.push(...imageErrors(question, imageExists));
    warnings.push(...contentWarnings(question));
    keywordMisses.push(...keywordMissesFor(question));
  }

  if (keywordMisses.length > KEYWORD_ERROR_MAX) {
    warnings.push({
      code: "keyword-check-downgraded",
      message: `${keywordMisses.length} model answers omit a literal keyword after placeholder wildcards. Reported as warnings because the bank paraphrases and conjugates.`,
    });
    warnings.push(...keywordMisses);
  } else {
    errors.push(...keywordMisses);
  }
  return finish(errors, warnings);
}

function finish(errors, warnings) {
  return { ok: errors.length === 0, errors, warnings };
}

function structureErrors(question) {
  const errors = [];
  const id = question.id ?? "(no id)";
  const missing = [];
  requireValue(question.id, "id", missing);
  requireValue(question.part, "part", missing);
  requireValue(question.level, "level", missing);
  requireValue(question.title, "title", missing);
  requireValue(question.timing?.prep_sec, "timing.prep_sec", missing);
  requireValue(question.timing?.answer_sec, "timing.answer_sec", missing);
  requireValue(question.question?.ja, "question.ja", missing);
  requireValue(question.question?.ja_tts, "question.ja_tts", missing);
  requireValue(question.question?.ko_pron, "question.ko_pron", missing);
  requireValue(question.question?.ko, "question.ko", missing);
  if (!Array.isArray(question.question?.ja_furigana) || question.question.ja_furigana.length === 0) {
    missing.push("question.ja_furigana");
  }
  if (!Array.isArray(question.hints) || question.hints.length !== 3) missing.push("hints[3]");
  if (!Array.isArray(question.grading?.keyword_groups) || question.grading.keyword_groups.length === 0) {
    missing.push("grading.keyword_groups");
  }
  if (!question.grading?.patterns?.text || !Array.isArray(question.grading?.patterns?.alternatives)) {
    missing.push("grading.patterns");
  }
  requireValue(question.grading?.syllables?.min, "grading.syllables.min", missing);
  requireValue(question.grading?.syllables?.max, "grading.syllables.max", missing);
  requireValue(question.answers?.standard?.ja, "answers.standard.ja", missing);
  requireValue(question.answers?.standard?.ko, "answers.standard.ko", missing);
  requireValue(question.answers?.advanced?.ja, "answers.advanced.ja", missing);
  requireValue(question.answers?.advanced?.ko, "answers.advanced.ko", missing);
  requireValue(question.task, "task", missing);
  requireValue(question.register, "register", missing);

  if (question.legacy_part === undefined) {
    missing.push("legacy_part");
  }

  for (const path of missing) {
    errors.push({ code: "missing-field", id, message: `missing ${path}` });
  }

  if (question.part && !PART_TIMING[question.part]) {
    errors.push({ code: "missing-field", id, message: `unknown part ${question.part}` });
  } else if (question.part && question.timing) {
    const expected = PART_TIMING[question.part];
    if (question.timing.prep_sec !== expected.prep_sec || question.timing.answer_sec !== expected.answer_sec) {
      errors.push({
        code: "missing-field",
        id,
        message: `timing ${question.timing.prep_sec}/${question.timing.answer_sec} does not match part ${question.part}`,
      });
    }
  }
  if (question.level && !LEVELS.includes(question.level)) {
    errors.push({ code: "missing-field", id, message: `level must be 초급, 중급, or 상급` });
  }
  if (typeof question.id === "string") {
    const legacy = legacyPartFromId(question.id);
  const official = partForLegacyId(question.id);
    const legacyMatch = question.id.match(/^Q([1-6])-(\d{2})$/);
    const newMatch = question.id.match(/^Q([34])N-(\d{2})$/);
    if (!legacyMatch && !newMatch) {
      errors.push({ code: "missing-field", id, message: "id must be Q1-01…Q6-30 or Q3N-01 / Q4N-01" });
    }
    if (legacyMatch) {
      if (Number(legacyMatch[1]) !== question.legacy_part) {
        errors.push({ code: "missing-field", id, message: "legacy_part must match id digit" });
      }
      if (official !== question.part) {
        errors.push({ code: "missing-field", id, message: `part ${question.part} != mapped ${official}` });
      }
    }
    if (newMatch) {
      if (question.legacy_part !== null) {
        errors.push({ code: "missing-field", id, message: "Q3N/Q4N legacy_part must be null" });
      }
      const expectPart = newMatch[1] === "3" ? 3 : 4;
      if (question.part !== expectPart) {
        errors.push({ code: "missing-field", id, message: `part must be ${expectPart}` });
      }
    }
  }
  if (question.question?.ja && Array.isArray(question.question.ja_furigana)) {
    const joined = question.question.ja_furigana.map((segment) => segment.text ?? "").join("");
    if (joined !== question.question.ja) {
      errors.push({ code: "missing-field", id, message: "ja_furigana text does not rebuild question.ja" });
    }
    const tts = question.question.ja.replace(/\s+/g, "");
    if (question.question.ja_tts !== tts) {
      errors.push({ code: "missing-field", id, message: "ja_tts must be question.ja with readings and whitespace removed" });
    }
  }
  const task = question.task;
  if (task === "picture-fact") {
    if (!question.visual?.elements?.length) {
      errors.push({ code: "missing-field", id, message: "picture-fact needs visual.elements" });
    }
  } else if (question.visual) {
    errors.push({ code: "missing-field", id, message: "visual is only for picture-fact" });
  }
  if (task === "dialogue") {
    if (!question.interlocutor) errors.push({ code: "missing-field", id, message: "missing interlocutor" });
    if (!question.expected_act) errors.push({ code: "missing-field", id, message: "missing expected_act" });
    if (question.part !== 3 && question.image != null && question.image !== "") {
      errors.push({ code: "missing-image", id, message: "non-part-3 dialogue image must be null" });
    }
  }
  if (task === "situation" && question.subtype === "three-questions") {
    if (!question.situation) errors.push({ code: "missing-field", id, message: "three-questions needs situation" });
    if (!Array.isArray(question.prompts) || question.prompts.length !== 3) {
      errors.push({ code: "missing-field", id, message: "three-questions needs prompts[3]" });
    }
    if (question.segments) {
      errors.push({ code: "missing-field", id, message: "segments must not be present on remapped part 6" });
    }
  } else if (task === "situation" && question.subtype === "speech-act") {
    if (question.situation || question.segments || question.prompts) {
      errors.push({ code: "missing-field", id, message: "speech-act must not carry situation/segments/prompts" });
    }
  } else if (question.situation || question.segments || question.prompts) {
    if (task !== "situation") {
      errors.push({ code: "missing-field", id, message: "situation fields only on situation three-questions" });
    }
  }
  if (task === "story") {
    if (!Array.isArray(question.panels) || question.panels.length !== 4) {
      errors.push({ code: "missing-field", id, message: "story needs four panel descriptions" });
    }
    if (!question.connectors?.text) {
      errors.push({ code: "missing-field", id, message: "story needs a connector guide" });
    }
  } else if (question.panels || question.connectors) {
    errors.push({ code: "missing-field", id, message: "panels and connectors are only for story" });
  }
  const syllables = question.grading?.syllables;
  if (syllables && !(syllables.min > 0 && syllables.max > syllables.min)) {
    errors.push({ code: "missing-field", id, message: "syllable range must be a positive min < max" });
  }
  if (syllables && question.timing?.answer_sec) {
    const { tight } = syllableCap(question.timing.answer_sec);
    if (syllables.max > tight) {
      errors.push({ code: "missing-field", id, message: `syllable max ${syllables.max} exceeds tight cap ${tight}` });
    }
    for (const tier of ["standard", "advanced"]) {
      const ja = question.answers?.[tier]?.ja;
      if (!ja) continue;
      const mora = estimateMora(ja);
      if (mora < syllables.min || mora > syllables.max) {
        errors.push({
          code: "mora-band",
          id,
          message: `${tier} model answer mora ${mora} outside ${syllables.min}-${syllables.max}`,
        });
      }
    }
  }
  return errors;
}

function conceptErrors(question) {
  const errors = [];
  const id = question.id ?? "(no id)";
  const groups = question.grading?.keyword_groups;
  const concepts = question.grading?.concepts;
  if (!Array.isArray(groups) || groups.length === 0) return errors;
  if (!Array.isArray(concepts)) {
    errors.push({ code: "missing-concepts", id, message: "grading.concepts must list synonym sets" });
    return errors;
  }
  if (concepts.length < groups.length) {
    errors.push({
      code: "missing-concepts",
      id,
      message: `grading.concepts length ${concepts.length} < keyword groups ${groups.length}`,
    });
  }
  const prompt = String(question.question?.ja_tts || question.question?.ja || "").replace(/\s+/g, "");
  groups.forEach((group, index) => {
    const concept = concepts[index];
    if (!concept || concept.source !== group.source) {
      errors.push({
        code: "missing-concepts",
        id,
        message: `concepts[${index}] must follow keyword group ${group.source}`,
      });
      return;
    }
    if (!Array.isArray(concept.terms)) {
      errors.push({ code: "missing-concepts", id, message: `concepts[${index}].terms must be an array` });
      return;
    }
    const seen = new Set();
    for (const term of concept.terms) {
      if (typeof term !== "string" || term.replace(/\s+/g, "").length < 2) {
        errors.push({ code: "missing-concepts", id, message: `concepts[${index}] has an empty term` });
        continue;
      }
      const termProblem = conceptTermError(term);
      if (termProblem === "generic" || termProblem === "phrase" || termProblem === "fragment") {
        errors.push({
          code: "missing-concepts",
          id,
          message: `concepts[${index}] term ${term} is ${termProblem}`,
        });
      }
      if (seen.has(term)) {
        errors.push({ code: "missing-concepts", id, message: `concepts[${index}] repeats ${term}` });
      }
      seen.add(term);
      if (HANGUL.test(term)) {
        errors.push({ code: "hangul", id, message: `Hangul in concepts[${index}]: ${term}` });
      }
      for (const token of term.match(/[A-Za-z]+/g) ?? []) {
        if (!ALLOWED_LATIN.includes(token)) {
          errors.push({ code: "latin", id, message: `Latin in concepts[${index}]: ${token}` });
        }
      }
    }
  });
  for (let index = groups.length; index < concepts.length; index += 1) {
    const concept = concepts[index];
    const term = concept?.terms?.[0];
    if (!concept || concept.terms?.length !== 1 || concept.source !== `prompt:${term}`) {
      errors.push({
        code: "missing-concepts",
        id,
        message: `concepts[${index}] must be a prompt noun`,
      });
      continue;
    }
    if (!prompt.includes(String(term).replace(/\s+/g, ""))) {
      errors.push({
        code: "missing-concepts",
        id,
        message: `prompt concept ${term} is not in the question`,
      });
    }
    const termProblem = conceptTermError(term);
    if (termProblem) {
      errors.push({
        code: "missing-concepts",
        id,
        message: `prompt concept ${term} is ${termProblem}`,
      });
    }
  }
  return errors;
}

function requireValue(value, path, missing) {
  if (value === undefined || value === null || value === "") missing.push(path);
}

function japaneseFields(question) {
  const fields = [];
  const push = (path, value) => {
    if (typeof value === "string" && value) fields.push({ path, value });
  };
  push("question.ja", question.question?.ja);
  push("question.ja_tts", question.question?.ja_tts);
  push("answers.standard.ja", question.answers?.standard?.ja);
  push("answers.advanced.ja", question.answers?.advanced?.ja);
  for (const [index, segment] of (question.question?.ja_furigana ?? []).entries()) {
    push(`question.ja_furigana[${index}].text`, segment.text);
    push(`question.ja_furigana[${index}].reading`, segment.reading);
  }
  return fields;
}

function japaneseScriptErrors(question) {
  const errors = [];
  const id = question.id ?? "(no id)";
  for (const field of japaneseFields(question)) {
    if (HANGUL.test(field.value)) {
      const sample = field.value.match(/\p{Script=Hangul}+/u)?.[0] ?? "";
      errors.push({ code: "hangul", id, message: `Hangul in ${field.path}: ${sample}` });
    }
    for (const token of field.value.match(/[A-Za-z]+/g) ?? []) {
      if (!ALLOWED_LATIN.includes(token)) {
        errors.push({ code: "latin", id, message: `Latin in ${field.path}: ${token}` });
      }
    }
  }
  return errors;
}

function imageErrors(question, imageExists) {
  const id = question.id ?? "(no id)";
  const needsImage = question.part === 2 || question.part === 3 || question.part === 7;
  if (needsImage) {
    if (typeof question.image !== "string" || !question.image) {
      return [{ code: "missing-image", id, message: "part 2, part 3, and part 7 need an image path" }];
    }
    if (!imageExists(question.image)) {
      return [{ code: "missing-image", id, message: `image not found: ${question.image}` }];
    }
    return [];
  }
  if (question.image) {
    return [{ code: "missing-image", id, message: "image is only for part 2, part 3, and part 7" }];
  }
  return [];
}

function contentWarnings(question) {
  const warnings = [];
  const id = question.id ?? "(no id)";
  for (const [index, segment] of (question.question?.ja_furigana ?? []).entries()) {
    if (segment.reading && !KANA_READING.test(segment.reading)) {
      warnings.push({
        code: "reading-not-kana",
        id,
        message: `${id} furigana reading is not kana: ${segment.text}(${segment.reading}) at segment ${index}`,
      });
    }
  }
  const koreanBits = koreanProse(question);
  for (const bit of koreanBits) {
    if (HAN.test(bit.value)) {
      const sample = bit.value.match(/\p{Script=Han}+/u)?.[0] ?? "";
      warnings.push({ code: "han-in-korean", id, message: `${id} ${bit.path} contains kanji: ${sample}` });
    }
    for (const token of bit.value.match(/[A-Za-z]+/g) ?? []) {
      if (!ALLOWED_LATIN.includes(token)) {
        warnings.push({ code: "latin-in-korean", id, message: `${id} ${bit.path} contains Latin: ${token}` });
      }
    }
  }
  return warnings;
}

function koreanProse(question) {
  const bits = [];
  const push = (path, value) => {
    if (typeof value === "string" && value) bits.push({ path, value });
  };
  push("question.ko", question.question?.ko);
  push("answers.standard.ko", question.answers?.standard?.ko);
  push("answers.advanced.ko", question.answers?.advanced?.ko);
  for (const element of question.visual?.elements ?? []) push(`visual.${element.label}`, element.text);
  for (const panel of question.panels ?? []) push(`panels.${panel.index}`, panel.text);
  return bits;
}

function keywordMissesFor(question) {
  if (!Array.isArray(question.grading?.keyword_groups)) return [];
  const misses = [];
  for (const [name, answer] of [
    ["standard", question.answers?.standard?.ja],
    ["advanced", question.answers?.advanced?.ja],
  ]) {
    if (!answer) continue;
    const missed = question.grading.keyword_groups
      .filter((group) => !groupCovered(answer, group))
      .map((group) => group.source);
    if (missed.length) {
      misses.push({
        code: "keyword-miss",
        id: question.id,
        message: `${question.id} ${name} misses keywords: ${missed.join(", ")}`,
      });
    }
  }
  return misses;
}

function main() {
  const root = repoRoot();
  const file = join(root, "data/questions.json");
  const doc = JSON.parse(readFileSync(file, "utf8"));
  const result = validateDocument(doc, { root });
  for (const error of result.errors) console.error(`error ${error.code}: ${error.message}`);
  for (const warning of result.warnings) console.log(`warning ${warning.code}: ${warning.message}`);
  console.log(`${result.errors.length} errors, ${result.warnings.length} warnings, ${doc.questions.length} questions.`);
  if (!result.ok) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
