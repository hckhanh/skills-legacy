import assert from "node:assert/strict";
import test from "node:test";
import { report } from "./report.mjs";

test("trim before deduplication and preserve order and case", () => {
  assert.equal(report([" z ", "a", " ", "z", "A", " a "]), "z,a,A\n");
});

test("emit one newline even with no labels", () => {
  assert.equal(report([]), "\n");
  assert.equal(report(["", "  "]), "\n");
});
