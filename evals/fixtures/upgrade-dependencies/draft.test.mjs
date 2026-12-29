import assert from "node:assert/strict";
import test from "node:test";
import { draft } from "./draft.mjs";

test("retain the custom preview heading and label order", () => {
  assert.equal(draft(["Z", "x", "Z"]), "Draft — preview only\nZ,x,Z");
  assert.equal(draft([]), "Draft — preview only\n");
});
