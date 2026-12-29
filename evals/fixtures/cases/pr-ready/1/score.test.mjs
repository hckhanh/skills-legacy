import assert from "node:assert/strict";
import test from "node:test";
import { displayScore } from "./score.mjs";

test("score and placeholder", () => {
  assert.equal(displayScore(12), "12");
  assert.equal(displayScore(null), "-");
  assert.equal(displayScore(0), "0");
});
