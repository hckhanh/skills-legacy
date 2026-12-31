import assert from "node:assert/strict";
import test from "node:test";
import { total } from "./total.mjs";

test("empty receipt", () => {
  assert.equal(total([]), 0);
});
