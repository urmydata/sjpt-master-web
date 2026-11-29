import assert from "node:assert/strict";
import test from "node:test";
import { ensureLoaded, generateAfterLoad, isModelNotLoadedError } from "./engine-session.js";

const NOT_LOADED = "ModelNotLoadedError: Model not loaded before trying to complete ChatCompletionRequest. Please ensure you have called MLCEngine.reload(model)";

test("generation does not start when reload returns without a model", async () => {
  let generated = 0;
  await assert.rejects(
    () =>
      ensureLoaded({
        modelId: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
        chatOpts: { context_window_size: 2048 },
        loadedId: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC",
        reload: async () => {},
        confirm: async () => false,
      }),
    /not loaded/,
  );
  assert.equal(generated, 0);
});

test("a reload error is kept and generation is not called", async () => {
  let generated = 0;
  await assert.rejects(
    () =>
      generateAfterLoad(
        {
          modelId: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
          chatOpts: {},
          loadedId: null,
          reload: async () => {
            throw new Error("out of memory while fetching shard 3");
          },
          confirm: async () => true,
        },
        async () => {
          generated += 1;
          return "nope";
        },
      ),
    /shard 3/,
  );
  assert.equal(generated, 0);
});

test("switching models reloads before each generation", async () => {
  const loaded = [];
  const generated = [];
  const session = {
    chatOpts: { context_window_size: 2048 },
    loadedId: null,
    reload: async (modelId) => {
      loaded.push(modelId);
      session.loadedId = modelId;
    },
    confirm: async (modelId) => session.loadedId === modelId,
  };
  for (const modelId of [
    "Qwen2.5-0.5B-Instruct-q4f16_1-MLC",
    "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
    "gemma3-1b-it-q4f16_1-MLC",
  ]) {
    const outcome = await generateAfterLoad({ ...session, modelId }, async () => {
      generated.push(modelId);
      return { raw: "{}" };
    });
    assert.equal(outcome.result.raw, "{}");
  }
  assert.deepEqual(loaded, [
    "Qwen2.5-0.5B-Instruct-q4f16_1-MLC",
    "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
    "gemma3-1b-it-q4f16_1-MLC",
  ]);
  assert.deepEqual(generated, loaded);
});

test("cached 0.5B then 1.5B reloads, and a missing model reloads before retry", async () => {
  let resident = "Qwen2.5-0.5B-Instruct-q4f16_1-MLC";
  const reloads = [];
  let attempts = 0;
  const outcome = await generateAfterLoad(
    {
      modelId: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
      chatOpts: {},
      loadedId: resident,
      reload: async (modelId) => {
        reloads.push(modelId);
        resident = modelId;
      },
      confirm: async (modelId) => resident === modelId,
    },
    async () => {
      attempts += 1;
      if (attempts === 1) throw NOT_LOADED;
      return { raw: "{\"score\":3}" };
    },
  );
  assert.deepEqual(reloads, [
    "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
    "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
  ]);
  assert.equal(outcome.loadStage, "generate-retry");
  assert.equal(isModelNotLoadedError(NOT_LOADED), true);
});

test("an already confirmed model is not reloaded", async () => {
  let reloads = 0;
  const outcome = await ensureLoaded({
    modelId: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC",
    chatOpts: {},
    loadedId: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC",
    reload: async () => {
      reloads += 1;
    },
    confirm: async () => true,
  });
  assert.equal(reloads, 0);
  assert.equal(outcome.reloaded, false);
});
