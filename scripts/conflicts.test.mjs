import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkConflicts, expectedSkill, preserveRoutes, readRenames } from "./conflicts.mjs";
import { verifyTriggers } from "./quality.mjs";
import { digest, routingKey } from "./routing.mjs";

const upgrade = { name: "upgrade", description: "Upgrade dependencies and migrate callers." };
const trace = { name: "trace", description: "Trace dependencies to their owners in a lockfile." };
const notes = { name: "notes", description: "Write release notes from a changelog." };
const pair = [upgrade, trace];

function example() {
  return {
    upgrade: [
      { query: "Please update TypeScript.", should_trigger: true },
      { query: "Explain a lockfile.", should_trigger: false },
      { query: "Before considering an upgrade, which import brings in lodash?", should_trigger: false, expected_skill: "trace" },
    ],
    trace: [
      { query: "Trace this installed package.", should_trigger: true },
      { query: "We found the parent in the lockfile. Upgrade it and migrate callers.", should_trigger: false, expected_skill: "upgrade" },
    ],
  };
}

function plans(definitions, skills = pair) {
  return checkConflicts(skills, name => definitions[name]);
}

test("distinguish shared vocabulary from duplicate descriptions and conflicting ownership", () => {
  const definitions = example();
  const checked = plans(definitions);
  assert.deepEqual(checked.get("upgrade").rivals, [{ peer: "trace", indexes: [2], shared: ["dependencies"] }]);
  assert.throws(() => plans(definitions, [upgrade, { ...trace, description: "  UPGRADE dependencies, and migrate CALLERS!" }]),
    /Conflicting descriptions.*upgrade.*trace/);
  assert.throws(() => plans(definitions, [upgrade, { ...trace, description: "Use this skill to upgrade dependencies and migrate callers." }]),
    /Conflicting descriptions/);
  definitions.trace[0].query = "Please  update TYPESCRIPT!";
  assert.throws(() => plans(definitions), /trace trigger 1 expects trace.*upgrade trigger 1 expects upgrade/);
  definitions.trace[0] = { query: "Please update TypeScript.", should_trigger: false, expected_skill: "upgrade" };
  assert.doesNotThrow(() => plans(definitions));
});

test("every pair needs a distinct boundary query in each direction, including a third skill", () => {
  const definitions = example();
  definitions.upgrade.pop();
  assert.throws(() => plans(definitions), /upgrade needs.*trace.*shared terms: dependencies/);
  const expanded = { ...example(), notes: [{ query: "Summarize the new release", should_trigger: true }] };
  assert.throws(() => plans(expanded, [...pair, notes]), error =>
    ["upgrade needs", "trace needs", "notes needs"].every(text => error.message.includes(text)));
  assert.equal(plans(definitions, [upgrade]).get("upgrade").rivals.length, 0);
});

test("reject unknown targets, contradictory labels and forced invocations across skills", () => {
  for (const [change, pattern] of [
    [{ expected_skill: "missing" }, /unknown expected_skill/],
    [{ expected_skill: null }, /unknown expected_skill/],
    [{ expected_skill: "upgrade" }, /contradicts/],
    [{ should_trigger: true }, /contradicts/],
    [{ query: "Use $TRACE before upgrading" }, /cannot invoke/],
  ]) {
    const definitions = example();
    Object.assign(definitions.upgrade[2], change);
    assert.throws(() => plans(definitions), pattern);
  }
  const forced = example();
  forced.upgrade[2].query = "Select trace-dependencies please";
  assert.throws(() => plans(forced, [upgrade, { ...trace, name: "trace-dependencies" }]), /cannot invoke/);
  const repeated = example();
  repeated.upgrade.push({ query: "Please update TypeScript!", should_trigger: true });
  assert.throws(() => plans(repeated), /repeats the same request/);
});

test("all three runs must select the exact owner, including NONE, with the current catalog", () => {
  const skills = [...pair, notes];
  const name = upgrade.name;
  const queries = example().upgrade;
  const spec = { skills, name, queries };
  const routing = {
    key: routingKey(skills, queries),
    results: queries.map((q, i) => [1, 2, 3].map(attempt => ({
      selection: expectedSkill(name, q),
      sessionId: digest(i, attempt),
      metrics: { input: 100, cached: 10, output: 10, commands: 1, ms: 2000 },
    }))),
  };
  verifyTriggers(spec, routing);
  for (const [index, selection] of [[0, "trace"], [1, "notes"], [2, "notes"], [2, "NONE"]]) {
    const changed = structuredClone(routing);
    changed.results[index][1].selection = selection;
    assert.throws(() => verifyTriggers(spec, changed), /run 2 \(expected .* got /);
  }
  assert.throws(() => verifyTriggers({ ...spec, skills: pair }, routing), /Stale trigger/);
  const changed = structuredClone(queries);
  changed[2].expected_skill = "notes";
  assert.throws(() => verifyTriggers({ ...spec, queries: changed }, routing), /Stale trigger/);
});

test("adding a skill preserves existing requests, owners and explicit no-skill decisions", () => {
  const definitions = example();
  const prior = new Map([["upgrade", definitions.upgrade.slice(0, 2)]]);
  preserveRoutes(plans(definitions), prior);
  const dropped = example();
  dropped.upgrade.shift();
  assert.throws(() => preserveRoutes(plans(dropped), prior), /changed upgrade's route/);
  const relabeled = example();
  relabeled.upgrade[0].should_trigger = false;
  assert.throws(() => preserveRoutes(plans(relabeled), prior), /expected upgrade/);
  const expanded = example();
  expanded.upgrade[1].expected_skill = "trace";
  preserveRoutes(plans(expanded), prior);
  prior.get("upgrade")[1].expected_skill = "NONE";
  assert.throws(() => preserveRoutes(plans(expanded), prior), /expected NONE/);
});

test("rename both sides of a pair without losing old requests or changing their owners", t => {
  const dir = mkdtempSync(join(tmpdir(), "skill-renames-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "renames.json");
  const read = mapping => {
    writeFileSync(path, JSON.stringify(mapping));
    return readRenames(path);
  };
  const before = example();
  before.trace[0].expected_skill = "trace";
  const prior = new Map(Object.entries(before));
  const renames = read({ trace: "lookup", lookup: "locate" });
  const skills = [upgrade, { ...trace, name: "locate" }];
  const current = { upgrade: example().upgrade, locate: example().trace };
  assert.throws(() => plans(current, skills), /unknown expected_skill/);
  current.upgrade[2].expected_skill = "locate";
  const checked = plans(current, skills);
  assert.throws(() => preserveRoutes(checked, prior), /expected trace/);
  preserveRoutes(checked, prior, renames);
  current.upgrade[1].expected_skill = "locate";
  assert.throws(() => preserveRoutes(checked, prior, renames), /expected NONE/);
  delete current.upgrade[1].expected_skill;
  current.locate.shift();
  assert.throws(() => preserveRoutes(checked, prior, renames), /changed locate's route/);
  assert.throws(() => preserveRoutes(checked, prior, read({ trace: "upgrade" })), /existing skill/);
  assert.throws(() => read({ trace: "lookup", lookup: "trace" }), /Circular/);
  assert.throws(() => read({ trace: "new", upgrade: "new" }), /same skill/);
  assert.throws(() => read({ trace: "../other" }), /Invalid skill rename/);
});
