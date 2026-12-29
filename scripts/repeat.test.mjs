import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkConflicts } from "./conflicts.mjs";
import { render } from "./report.mjs";
import { assess, verify, verifyNegatives, verifySaved } from "./quality.mjs";
import { checkpoint, checkInterruptions, InterruptedSession, interruptions, repeat } from "./repeat.mjs";
import { digest, routingKey } from "./routing.mjs";
import { trialKey, variants } from "./trials.mjs";

function temporary(t) {
  const path = mkdtempSync(join(tmpdir(), "repetitions-"));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}

test("run each job three times without replacing failures or losing order", async () => {
  const calls = [];
  const results = await repeat(["a", "b"], async (name, index, attempt) => {
    calls.push([name, index, attempt]);
    return attempt !== 2;
  });
  assert.equal(calls.length, 6);
  assert.equal(new Set(calls.map(call => JSON.stringify(call))).size, 6);
  assert.deepEqual(results, [[true, false, true], [true, false, true]]);
  await assert.rejects(repeat(["a"], async () => { throw new Error("incomplete"); }, 1), /Incomplete benchmark/);
});

test("a concurrency cap limits clients while retaining every scheduled slot", async () => {
  const original = process.env.SKILLS_BENCHMARK_CONCURRENCY;
  try {
    process.env.SKILLS_BENCHMARK_CONCURRENCY = "2";
    let active = 0;
    let peak = 0;
    const results = await repeat(["a", "b", "c"], async (name, index, attempt) => {
      peak = Math.max(peak, ++active);
      await new Promise(resolve => setImmediate(resolve));
      active--;
      return name + attempt;
    });
    assert.equal(peak, 2);
    assert.deepEqual(results, [["a1", "a2", "a3"], ["b1", "b2", "b3"], ["c1", "c2", "c3"]]);
    process.env.SKILLS_BENCHMARK_CONCURRENCY = "0";
    await assert.rejects(repeat(["a"], () => assert.fail("invalid limit")), /positive benchmark/);
  } finally {
    if (original === undefined) delete process.env.SKILLS_BENCHMARK_CONCURRENCY;
    else process.env.SKILLS_BENCHMARK_CONCURRENCY = original;
  }
});

test("checkpoints preserve the original answer, reject stale input and retain interrupted sessions", async t => {
  const dir = temporary(t);
  const capture = checkpoint(dir);
  const label = "case-4-candidate-1";
  const observation = { answer: "Failed", metrics: { ms: 77 } };
  await assert.rejects(capture(label, "one", async () => { throw new InterruptedSession("Disconnected"); }),
    /Disconnected/);
  assert.deepEqual(interruptions(dir), [{ slot: label, reason: "Incomplete session" }]);
  await capture(label, "one", async () => observation);
  assert.deepEqual(await checkpoint(dir)(label, "one", () => assert.fail("unexpected retry")), observation);
  await assert.rejects(capture(label, "two", () => assert.fail("reused stale inputs")), /Inputs changed/);
  const failed = "case-4-candidate-2";
  await assert.rejects(capture(failed, "one", async () => { throw new Error("Missing observed skill read"); }),
    /Missing observed skill read/);
  await assert.rejects(checkpoint(dir)(failed, "one", () => assert.fail("unexpected retry")), /failed permanently/);
  assert.equal(interruptions(dir).length, 1);
  assert.throws(() => checkInterruptions([{ slot: failed, reason: "Missing observed skill read" }]), /Invalid interruption/);
});

// A small in-memory example makes the expected rates and deltas exact.
function example() {
  const name = "notes";
  const skills = [{ name, description: "Summarize meetings." }];
  const queries = [{ query: "Summarize the meeting", should_trigger: true }, { query: "Write a poem", should_trigger: false }];
  const item = { id: 1, scenario: "normal", assertions: ["Includes owners"], allowed_changes: [], prompt: "Summarize" };
  const revisions = { previous: { key: "old" }, candidate: { key: "new" } };
  const spec = {
    name, skills, queries, jobs: [{ item, files: {} }], grade: run => [run.answer === "owners"],
    previous: revisions.previous, revisions, suite: "suite",
  };
  const metrics = { input: 100, cached: 30, output: 10, commands: 1, ms: 2000 };
  const attempts = [1, 2, 3];
  const routing = { key: routingKey(skills, queries), results: queries.map(q => attempts.map(n =>
    ({ selection: q.should_trigger ? name : "NONE", metrics, sessionId: digest(q, n) }))) };
  const row = { id: 1 };
  for (const variant of variants) {
    row[variant] = attempts.map(n => ({
      key: trialKey(item, {}, revisions[variant]), metrics: { ...metrics, input: variant === "candidate" ? 120 : 100 },
      answer: variant === "without" && n === 2 ? "missing" : "owners",
      changes: {}, modeChanges: {}, directoryChanges: {}, outside: [], indexChanged: false, sessionId: digest(variant, n),
      skillReadFirst: variant !== "without",
    }));
  }
  const data = { suite: spec.suite, previous: spec.previous, codex: "codex-cli test", interruptions: [], routing, cases: [row] };
  return { spec, data };
}

test("completed read failures block every condition and cannot hide behind correct selections", () => {
  const { spec, data } = example();
  const quiet = () => {};
  const run = data.routing.results[1][0];
  run.violation = "Skill read despite NONE";
  assert.throws(() => verify(spec, data, quiet), /Skill read despite NONE/);
  delete run.violation;
  for (const variant of variants) {
    const failed = structuredClone(data);
    const trial = failed.cases[0][variant][0];
    trial.violation = variant === "without" ? "Control run consulted a skill" : "Missing observed skill read";
    assert.throws(() => verify(spec, failed, quiet), /failed the skill read checks/);
    assert.match(render(spec, assess(spec, failed)), new RegExp(trial.violation));
  }
  data.cases[0].candidate[0].outside = ["project/VERIFIED.txt"];
  assert.throws(() => verify(spec, data, quiet), /Candidate failed/);
  delete data.cases[0].candidate[0].outside;
  assert.throws(() => assess(spec, data), /Missing workspace evidence/);
});

test("derive costs, precision, recall, consistency, scope and baseline deltas from individual runs", () => {
  const { spec, data } = example();
  const logs = [];
  const markdown = verify(spec, data, line => logs.push(line));
  assert(logs.some(line => line.includes("without case 1: run 2")));
  assert.match(markdown, /No skill \| 2\/3 \(66\.7%\) \| 2\/3 \(66\.7%\) \| 0\/1 \(0\.0%\) \| 1 \| 0/);
  assert.match(markdown, /No skill \| \+33\.3 pp \| \+1 \| \+60 \| 0\.00 s/);
  assert.match(markdown, /Candidate \| 3 \| 360 \| 90 \| 30 \| 3 \| 6\.00 s \| 2\.00 s/);
  assert.match(markdown, /No skill, case 1, run 2 failed assertion 1/);
  data.routing.results[0][0].selection = "NONE";
  data.routing.results[1][1].selection = spec.name;
  data.cases[0].candidate[1].changes = { a: null, b: "bad" };
  const { routing, candidate } = assess(spec, data);
  assert.deepEqual([routing.tp, routing.fp, routing.tn, routing.fn, routing.consistent], [2, 1, 2, 1, 0]);
  assert.equal(candidate.violations, 1);
  assert.equal(candidate.complete, 2);
  assert.throws(() => verify(spec, data), /Incorrect skill selection/);
});

test("missing or stale markdown and invalid cost data are blocking", t => {
  const dir = temporary(t);
  const { spec, data } = example();
  spec.path = join(dir, "raw.json");
  spec.reportPath = join(dir, "report.md");
  spec.negativesPath = join(dir, "notes.negative.json");
  const messages = [];
  const log = line => messages.push(line);
  writeFileSync(spec.path, JSON.stringify(data));
  assert.throws(() => verifySaved(spec, log), /ENOENT/);
  writeFileSync(spec.reportPath, verify(spec, JSON.parse(readFileSync(spec.path, "utf8")), log));
  assert.throws(() => verifySaved(spec, log), /notes\.negative\.json/);
  writeFileSync(spec.negativesPath, JSON.stringify([{ id: 1, assertion: 1, answer: "No owners" }]));
  const seen = new Set();
  verifySaved(spec, log, seen);
  assert.throws(() => verifySaved(spec, log, seen), /Reused session/);
  assert(messages.some(line => line.startsWith("candidate — 3/3 tasks")));
  writeFileSync(spec.reportPath, "outdated");
  assert.throws(() => verifySaved(spec, log), /Stale quality report/);
  data.cases[0].previous[2].metrics.cached = 101;
  assert.throws(() => verify(spec, data), /Cached tokens/);
  data.cases[0].previous[2].metrics.cached = 0;
  data.cases[0].previous[2].metrics.ms = 0;
  assert.throws(() => verify(spec, data), /Invalid metric/);
});

test("every grader must reject bad evidence for the specified case and assertion", () => {
  const { spec, data } = example();
  const bad = { id: 1, assertion: 1, answer: "Nobody assigned" };
  verifyNegatives(spec, data, [bad]);
  assert.throws(() => verifyNegatives(spec, data, []), /missing negative grader tests/);
  assert.throws(() => verifyNegatives(spec, data, [{ ...bad, id: 2 }]), /Unknown negative/);
  assert.throws(() => verifyNegatives(spec, data, [{ ...bad, assertion: 2 }]), /Unknown negative/);
  assert.throws(() => verifyNegatives(spec, data, [{ ...bad, key: "wrong" }]), /Expected an answer/);
  const acceptsEverything = { ...spec, grade: () => [true] };
  assert.throws(() => verifyNegatives(acceptsEverything, data, [bad]), /Grader accepted/);
  assert.throws(() => verifyNegatives(spec, data, [{ id: 1, assertion: 1, changes: { p: "unexpected" } }]),
    /Grader accepted/);
});

test("a wrong peer selection reduces exact routing accuracy even when the local skill correctly stayed inactive", () => {
  const { spec, data } = example();
  spec.skills.push({ name: "schedule", description: "Schedule meetings." });
  spec.queries[1] = { query: "Book the follow-up from these notes.", should_trigger: false, expected_skill: "schedule" };
  const plans = checkConflicts(spec.skills, name => name === spec.name ? spec.queries : [
    { query: "Turn today's agenda into meeting minutes.", should_trigger: false, expected_skill: spec.name },
  ]);
  spec.rivals = plans.get(spec.name).rivals;
  data.routing.key = routingKey(spec.skills, spec.queries);
  for (const run of data.routing.results[1]) run.selection = "schedule";
  const messages = [];
  const passed = verify(spec, data, message => messages.push(message));
  assert.match(passed, /schedule \| 2 \| 3\/3 \(100\.0%\) \| meetings/);
  data.routing.results[1][0].selection = "NONE";
  const failed = render(spec, assess(spec, data));
  assert.match(failed, /5\/6 \(83\.3%\)/);
  assert.match(failed, /schedule \| 2 \| 2\/3 \(66\.7%\)/);
  assert.throws(() => verify(spec, data), /expected schedule, got NONE/);
});
