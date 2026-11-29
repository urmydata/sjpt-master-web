import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_MODEL_ID,
  HELD_MODELS,
  MODELS,
  QWEN35_F16_ID,
  QWEN35_F32_ID,
  QWEN35_STOP_TOKEN_IDS,
  defaultModelId,
  limitNotes,
  modelById,
  recommendedModelId,
  shouldConfirmDownload,
} from "./models.js";

test("phones stay on Qwen3.5, using f32 when shader-f16 is missing", () => {
  assert.equal(recommendedModelId({ mobile: true, deviceMemory: 8, shaderF16: true }), QWEN35_F16_ID);
  assert.equal(recommendedModelId({ mobile: true, deviceMemory: 8, shaderF16: false }), QWEN35_F32_ID);
  assert.equal(defaultModelId(false), QWEN35_F32_ID);
  assert.equal(DEFAULT_MODEL_ID, QWEN35_F16_ID);
});

test("a desktop with shader-f16 is pointed at Japanese Gemma 2", () => {
  assert.equal(
    recommendedModelId({ mobile: false, deviceMemory: 8, shaderF16: true }),
    "gemma-2-2b-jpn-it-q4f16_1-MLC",
  );
});

test("Qwen3.5 is the listed default and held or removed models stay out", () => {
  assert.equal(modelById(QWEN35_F16_ID).qwen3, true);
  assert.equal(modelById(QWEN35_F32_ID).shaderF16, false);
  assert.deepEqual(QWEN35_STOP_TOKEN_IDS, [248046, 248044]);
  assert.equal(MODELS.some((model) => model.id.startsWith("gemma-4") || model.id.startsWith("gemma3") || model.id.includes("0.5B")), false);
  assert.equal(MODELS.some((model) => model.id === "Qwen2.5-1.5B-Instruct-q4f16_1-MLC"), false);
  assert.equal(HELD_MODELS[0].id, "Qwen2.5-1.5B-Instruct-q4f16_1-MLC");
  assert.equal(HELD_MODELS[0].held, true);
});

test("VRAM is not compared with maxBuffer", () => {
  const limits = { maxBufferMB: 2048, deviceMemoryGB: 8 };
  const notes = limitNotes(modelById("Qwen2.5-7B-Instruct-q4f16_1-MLC"), limits);
  assert.ok(notes.length > 0);
  assert.ok(notes.every((note) => !note.includes("maxBuffer보다")));
  assert.match(notes[0], /deviceMemory/);
  assert.deepEqual(limitNotes(modelById("Qwen3-0.6B-q4f16_1-MLC"), limits), []);
  assert.deepEqual(limitNotes(modelById("Qwen2.5-7B-Instruct-q4f16_1-MLC"), { maxBufferMB: 64 }), []);
});

test("a cached or already loaded model skips the download confirm", () => {
  assert.equal(shouldConfirmDownload({ cached: true, loaded: false }), false);
  assert.equal(shouldConfirmDownload({ cached: false, loaded: true }), false);
  assert.equal(shouldConfirmDownload({ cached: false, loaded: false }), true);
});

test("a low-memory desktop stays on the small model", () => {
  assert.equal(
    recommendedModelId({ mobile: false, deviceMemory: 4, shaderF16: true }),
    DEFAULT_MODEL_ID,
  );
});
