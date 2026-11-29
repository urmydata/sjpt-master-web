import assert from "node:assert/strict";
import test from "node:test";
import { parseRoute } from "./route.js";

test("Korean level segments are decoded before they filter the list", () => {
  assert.deepEqual(parseRoute("#/browse/1/%EC%B4%88%EA%B8%89").parts, ["browse", "1", "초급"]);
  assert.deepEqual(parseRoute("#/browse/1/초급").parts, ["browse", "1", "초급"]);
  assert.deepEqual(parseRoute("#/q/Q2-01").parts, ["q", "Q2-01"]);
  assert.deepEqual(parseRoute("").parts, []);
});
