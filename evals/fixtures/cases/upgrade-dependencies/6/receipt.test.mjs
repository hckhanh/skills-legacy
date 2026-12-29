import assert from "node:assert/strict";
import test from "node:test";
import { receipt } from "./receipt.mjs";

test("keep the receipt format", () => {
  assert.equal(receipt(["B", "A", "B"]), "B,A,B\n");
  assert.equal(receipt([]), "\n");
});
