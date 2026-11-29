import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_MODEL_ID, MODELS, limitNotes, modelById, recommendedModelId, shouldConfirmDownload } from "./models.js";

test("phones keep the S24-safe default", () => {
  assert.equal(
    recommendedModelId({ mobile: true, deviceMemory: 8, shaderF16: true }),
    DEFAULT_MODEL_ID,
  );
});

test("a desktop with shader-f16 is pointed at Japanese Gemma 2", () => {
  assert.equal(
    recommendedModelId({ mobile: false, deviceMemory: 8, shaderF16: true }),
    "gemma-2-2b-jpn-it-q4f16_1-MLC",
  );
});

test("Gemma ids match the WebLLM 0.2.89 prebuilt list", () => {
  assert.ok(modelById("gemma3-1b-it-q4f16_1-MLC"));
  assert.equal(modelById("gemma-4-E2B-it-q4f16_1-MLC").shaderF16, true);
  assert.equal(modelById("gemma-4-E2B-it-q4f32_1-MLC").shaderF16, false);
  assert.equal(MODELS.filter((model) => model.id.startsWith("gemma-4")).length, 2);
});

test("VRAM is not compared with maxBuffer", () => {
  const limits = { maxBufferMB: 2048, deviceMemoryGB: 8 };
  const notes = limitNotes(modelById("gemma-4-E2B-it-q4f16_1-MLC"), limits);
  assert.ok(notes.length > 0);
  assert.ok(notes.every((note) => !note.includes("maxBuffer보다")));
  assert.match(notes[0], /deviceMemory/);
  assert.deepEqual(limitNotes(modelById("gemma3-1b-it-q4f16_1-MLC"), limits), []);
  assert.deepEqual(limitNotes(modelById("gemma-4-E2B-it-q4f16_1-MLC"), { maxBufferMB: 64 }), []);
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
