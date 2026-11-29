import assert from "node:assert/strict";
import test from "node:test";
import {
  fixture,
  makeEchoRepairGenerator,
  makeLightPolishGenerator,
  makeReintroduceGenerator,
  passRate,
  runMockSuite,
} from "./mock-webllm.mjs";

test("mock 2B echo of the repaired draft passes every planted case", async () => {
  const verdicts = await runMockSuite(() => makeEchoRepairGenerator());
  assert.equal(verdicts.length, fixture.cases.length);
  assert.ok(passRate(verdicts) >= 0.99, `echo pass rate ${passRate(verdicts)}`);
  assert.ok(verdicts.every((v) => v.rewriteOk === true));
});

test("mock 2B light polish passes every planted case", async () => {
  const verdicts = await runMockSuite(() => makeLightPolishGenerator());
  assert.ok(passRate(verdicts) >= 0.99, `polish pass rate ${passRate(verdicts)}`);
});

test("mock 2B that echoes the broken transcript fails validation", async () => {
  const verdicts = await runMockSuite(makeReintroduceGenerator);
  const failing = verdicts.filter((v) => !v.pass && v.rewriteOk === false);
  assert.ok(failing.length >= fixture.cases.filter((c) => !c.clean).length * 0.8);
});