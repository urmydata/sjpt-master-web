import assert from "node:assert/strict";
import test from "node:test";
import { missingCalleeImports, scanSourceRoots } from "./import-guard.mjs";

test("every local js/lab named import resolves to an exported binding", () => {
  const errors = scanSourceRoots(["js", "lab"]);
  assert.deepEqual(errors, []);
});

test("the AI prepare → comment path imports its cross-module helpers", () => {
  const errors = missingCalleeImports();
  assert.deepEqual(errors, []);
});