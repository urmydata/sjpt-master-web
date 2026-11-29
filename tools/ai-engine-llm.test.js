import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("..", import.meta.url));
const hook = fileURLToPath(new URL("./webllm-test-hook.mjs", import.meta.url));
const suite = fileURLToPath(new URL("./ai-engine-llm.integration.mjs", import.meta.url));

test("prepareModel → warmUp → commentOnAnswer with a mocked WebLLM engine", () => {
  const result = spawnSync(process.execPath, ["--import", hook, "--test", suite], {
    cwd: root,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    assert.fail([result.stdout, result.stderr].filter(Boolean).join("\n") || `exit ${result.status}`);
  }
});