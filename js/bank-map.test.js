import assert from "node:assert/strict";
import test from "node:test";
import { legacyPartFromId, migrateStoredPart, partForLegacyId } from "./bank-map.js";

test("partForLegacyId maps stable ids to official parts", () => {
  assert.equal(partForLegacyId("Q1-01"), 1);
  assert.equal(partForLegacyId("Q2-01"), 2);
  assert.equal(partForLegacyId("Q3-01"), 6);
  assert.equal(partForLegacyId("Q4-01"), 6);
  assert.equal(partForLegacyId("Q5-01"), 7);
  assert.equal(partForLegacyId("Q6-01"), 5);
  assert.equal(partForLegacyId("Q3N-01"), 3);
  assert.equal(partForLegacyId("Q4N-01"), 4);
});

test("migrateStoredPart prefers the table over stored part", () => {
  assert.equal(migrateStoredPart("Q6-01", 6), 5);
  assert.equal(legacyPartFromId("Q6-01"), 6);
  assert.equal(legacyPartFromId("Q3N-02"), null);
});