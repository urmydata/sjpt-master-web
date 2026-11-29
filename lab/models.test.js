import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_MODEL_ID, recommendedModelId } from "./models.js";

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

test("a low-memory desktop stays on the small model", () => {
  assert.equal(
    recommendedModelId({ mobile: false, deviceMemory: 4, shaderF16: true }),
    DEFAULT_MODEL_ID,
  );
});
