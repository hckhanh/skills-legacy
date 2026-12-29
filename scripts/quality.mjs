import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";
import { fixtureRoot, readSuite } from "./evals.mjs";
import { catalog, digest, measureRoutes, routingKey } from "./routing.mjs";
import { inputs, trial, trialKey, variants, versions } from "./trials.mjs";
import { checkpoint, checkInterruptions, interruptions, repeat, repeats } from "./repeat.mjs";
import { render } from "./report.mjs";
import { checkConflicts, checkHistory, expectedSkill, readRenames } from "./conflicts.mjs";

// Git cannot follow an uncommitted rename, or a move that also rewrites most
// of SKILL.md. Recover the last installed tree under the declared former name.
function renamedBaseline(name) {
  const origins = new Map([...readRenames()].map(([from, to]) => [to, from]));
  const git = (...args) => execFileSync("git", args, { maxBuffer: 32 * 1024 * 1024 });
  for (let old = origins.get(name); old; old = origins.get(old)) {
    const dir = "skills/" + old + "/";
    const refs = git("log", "--format=%H", "--", dir, ":(exclude)" + dir + "evals").toString().split("\n").filter(Boolean);
    for (const ref of refs) {
      if (!git("ls-tree", ref, "--", dir + "SKILL.md").length) continue;
      const files = {};
      for (const entry of git("ls-tree", "-rz", ref + ":" + dir.slice(0, -1)).toString().split("\0")) {
        if (!entry) continue;
        const path = entry.slice(entry.indexOf("\t") + 1);
        if (path.startsWith("evals/")) continue;
        assert(/^100(644|755) blob /.test(entry), "Unsupported historical file: " + path);
        files[path] = git("show", ref + ":" + dir + path).toString("base64");
      }
      return { name: old, files, ref, key: digest(Object.entries(files).sort()) };
    }
  }
}

// A first release can be squash-merged without retaining a draft commit.
// Only use the saved draft when Git has no distinct predecessor.
export function comparison(name) {
  try {
    return versions(name);
  } catch (error) {
    if (error.message !== `${name} needs a distinct earlier skill revision in Git history`) throw error;
  }
  const root = resolve("skills", name);
  const files = {};
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    const file = relative(root, join(entry.parentPath, entry.name));
    if (entry.isDirectory() || file.startsWith("evals/")) continue;
    assert(entry.isFile(), "Unexpected file type: " + file);
    files[file] = readFileSync(join(root, file)).toString("base64");
  }
  function revision(files) {
    return { name, files, key: digest(Object.entries(files).sort()) };
  }
  const candidate = revision(files);
  const renamed = renamedBaseline(name);
  if (renamed) {
    assert(renamed.key !== candidate.key, "The renamed skill needs a distinct predecessor");
    return { candidate, previous: renamed };
  }
  const path = `evals/baselines/${name}.md`;
  const draft = readFileSync(path, "utf8");
  const header = draft.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n/);
  assert(header && draft.slice(header[0].length).trim(), path + " needs a complete first draft");
  const metadata = parse(header[1]);
  assert(metadata.name === name && metadata.description?.trim(), "Wrong first draft for " + name);
  const previous = revision({ ...files, "SKILL.md": Buffer.from(draft).toString("base64") });
  assert(previous.key !== candidate.key, "The first draft must differ from the candidate");
  return { previous, candidate };
}

export async function plan(name, skills = catalog(), plans = checkConflicts(skills)) {
  assert(skills.some(s => s.name === name), "Unknown skill: " + name);
  const { queries, rivals } = plans.get(name);
  const cases = [...readSuite(name).values()];
  const { grade } = await import(pathToFileURL(resolve("evals/graders", name + ".mjs")));
  assert.equal(typeof grade, "function", name + " needs a grade function");
  const revisions = comparison(name);
  const { name: previousName, key } = revisions.previous;
  return {
    name, skills, queries, rivals, grade, revisions,
    jobs: cases.map(item => ({ item, files: inputs(fixtureRoot(name, item.id), item) })),
    suite: digest(cases), previous: { name: previousName, key },
    path: "evals/results/" + name + ".json",
    negativesPath: "evals/graders/" + name + ".negative.json",
    reportPath: "evals/reports/" + name + ".md",
  };
}

// Keep text diffs readable in code review. Preserve binary data and deletions.
export function record(run) {
  const changes = Object.entries(run.changes).map(([path, base64]) => {
    if (base64 === null) return [path, null];
    const bytes = Buffer.from(base64, "base64");
    const text = bytes.toString();
    return [path, Buffer.from(text).equals(bytes) ? text : { base64 }];
  });
  return { ...run, changes: Object.fromEntries(changes) };
}

function decode(data) {
  if (data === null) return null;
  if (typeof data === "string") return Buffer.from(data);
  const bytes = Buffer.from(data.base64, "base64");
  assert.equal(bytes.toString("base64"), data.base64, "Invalid file encoding");
  return bytes;
}

function checkMetrics(metrics) {
  for (const key of ["input", "output", "cached", "ms", "commands"]) {
    const min = ["cached", "commands"].includes(key) ? 0 : 1;
    assert(Number.isSafeInteger(metrics[key]) && metrics[key] >= min, "Invalid metric: " + key);
  }
  assert(metrics.cached <= metrics.input, "Cached tokens exceed input tokens");
}

function checkBatch(runs, label, seen) {
  assert(Array.isArray(runs) && runs.length === repeats, `${label} needs ${repeats} independent runs`);
  for (const run of runs) {
    assert.match(run.sessionId, /^[a-f0-9]{64}$/, "Missing session evidence for " + label);
    assert(!seen.has(run.sessionId), "Reused session in " + label);
    seen.add(run.sessionId);
  }
}

function usage() {
  return { input: 0, cached: 0, output: 0, ms: 0, commands: 0 };
}

function charge(total, metrics) {
  for (const key of Object.keys(total)) total[key] += metrics[key];
}

function assessTriggers({ skills, name, queries, rivals = [] }, routing, seen) {
  assert.equal(routing.key, routingKey(skills, queries), "Stale trigger results");
  assert.equal(routing.results.length, queries.length, "Missing or extra trigger results");
  const summary = { tp: 0, tn: 0, fp: 0, fn: 0, misses: [], consistent: 0, cost: usage() };
  for (const [i, query] of queries.entries()) {
    const runs = routing.results[i];
    const expected = expectedSkill(name, query);
    checkBatch(runs, "Trigger " + (i + 1), seen);
    if (runs.every(r => r.selection === runs[0].selection)) summary.consistent++;
    for (const [attempt, { selection, metrics, violation }] of runs.entries()) {
      checkMetrics(metrics);
      charge(summary.cost, metrics);
      if (violation !== undefined) {
        assert(["Skill read despite NONE", "Selection did not match the observed skill read"].includes(violation));
      } else if (selection !== "NONE") {
        assert(skills.some(s => s.name === selection) && metrics.commands > 0, "Invalid selection");
      }
      const selected = selection === name;
      summary[query.should_trigger ? (selected ? "tp" : "fn") : (selected ? "fp" : "tn")]++;
      if (violation || selected !== query.should_trigger || selection !== expected) {
        summary.misses.push(`${name} query ${i + 1}, run ${attempt + 1} (expected ${expected}, got ${selection})` +
          (violation ? " — " + violation : ""));
      }
    }
  }
  summary.rivals = rivals.map(({ peer, shared, indexes }) => ({
    peer, shared, indexes,
    passed: indexes.flatMap(i => routing.results[i]).filter(run => !run.violation && run.selection === peer).length,
  }));
  return summary;
}

function requireRouting({ misses }) {
  assert.equal(misses.length, 0, "Incorrect skill selection for " + misses.join(", "));
}

export function verifyTriggers(spec, routing) {
  requireRouting(assessTriggers(spec, routing, new Set()));
}

export function score({ grade, revisions }, { item, files }, variant, run) {
  const label = variant + " case " + item.id;
  assert(run, "Missing " + label);
  assert.equal(run.key, trialKey(item, files, revisions[variant]), "Stale " + label);
  assert(typeof run.answer === "string" && run.answer.trim(), "Missing answer for " + label);
  checkMetrics(run.metrics);
  if (run.violation !== undefined) {
    assert(["Missing observed skill read", "Unexpected skill command", "Control run consulted a skill"].includes(run.violation));
  } else if (variant !== "without") assert(run.metrics.commands > 0, "Missing skill read");
  assert(run.changes && typeof run.changes === "object" && !Array.isArray(run.changes), "Missing changes");
  const changes = Object.fromEntries(Object.entries(run.changes).map(([path, data]) => [path, decode(data)]));
  const unexpected = Object.keys(changes).filter(path => !item.allowed_changes.includes(path));
  assert(Array.isArray(run.outside) && run.outside.every(path => typeof path === "string" && path), "Missing workspace evidence");
  unexpected.push(...run.outside.map(path => "outside task/ (" + path + ")"));
  assert.equal(typeof run.indexChanged, "boolean", "Missing Git index evidence");
  if (run.indexChanged) unexpected.push("Git index");
  const evidence = {
    id: item.id, answer: run.answer, changes, indexChanged: run.indexChanged, outside: run.outside,
    files: Object.fromEntries(Object.entries(files).map(([path, data]) => [path, Buffer.from(data, "base64")])),
  };
  const checks = grade(evidence);
  assert(Array.isArray(checks) && checks.length === item.assertions.length &&
    [...checks].every(value => typeof value === "boolean"), "Return one boolean per assertion for " + label);
  const failures = item.assertions.filter((_, i) => !checks[i]);
  if (run.violation) failures.push(run.violation);
  return { failures, unexpected, violation: run.violation, passed: checks.filter(Boolean).length,
    ok: !failures.length && !unexpected.length };
}

export function assess(spec, report, seen = new Set()) {
  assert.match(report.codex, /^codex-cli [\w.+-]+$/);
  assert.equal(report.suite, spec.suite, "Stale eval definitions");
  assert.deepEqual(report.previous, spec.previous, "Wrong previous revision");
  const routing = assessTriggers(spec, report.routing, seen);
  assert.deepEqual(report.cases.map(c => c.id), spec.jobs.map(j => j.item.id), "Mismatched cases");
  checkInterruptions(report.interruptions);
  const summary = { routing, codex: report.codex, interruptions: report.interruptions };
  for (const variant of variants) {
    const totals = { complete: 0, passed: 0, checks: 0, violations: 0, cost: usage(), cases: [] };
    for (const [i, job] of spec.jobs.entries()) {
      const runs = report.cases[i][variant];
      checkBatch(runs, variant + " case " + job.item.id, seen);
      const results = [];
      for (const run of runs) {
        const result = score(spec, job, variant, run);
        results.push(result);
        if (result.ok) totals.complete++;
        totals.passed += result.passed;
        totals.checks += job.item.assertions.length;
        if (result.unexpected.length) totals.violations++;
        charge(totals.cost, run.metrics);
      }
      totals.cases.push(results);
    }
    summary[variant] = totals;
  }
  return summary;
}

function enforce(spec, summary, log) {
  requireRouting(summary.routing);
  log(`${spec.name} passed all ${spec.queries.length * repeats} trigger runs`);
  for (const variant of variants) {
    const totals = summary[variant];
    for (const [i, runs] of totals.cases.entries()) {
      for (const [j, { failures, unexpected }] of runs.entries()) {
        for (const message of [...failures, ...unexpected.map(p => "Unexpected change to " + p)]) {
          log(`${variant} case ${spec.jobs[i].item.id}: run ${j + 1} — ${message}`);
        }
      }
    }
    const { ms, input, cached, output } = totals.cost;
    log(`${variant} — ${totals.complete}/${spec.jobs.length * repeats} tasks, ${totals.passed}/${totals.checks} assertions, ` +
      `${totals.violations} scope violations, ${ms} ms, ${input} input tokens (${cached} cached), ${output} output tokens`);
  }
  assert(!variants.some(v => summary[v].cases.flat().some(result => result.violation)),
    "Completed session failed the skill read checks");
  assert.equal(summary.candidate.complete, spec.jobs.length * repeats, "Candidate failed one or more cases");
}

export function verify(spec, report, log = console.log, seen = new Set()) {
  const summary = assess(spec, report, seen);
  enforce(spec, summary, log);
  return render(spec, summary);
}

export async function measureCases(spec, capture) {
  const jobs = spec.jobs.flatMap(job => variants.map(variant => ({ ...job, variant })));
  const results = await repeat(jobs, async ({ item, files, variant }, index, attempt) => {
    const revision = spec.revisions[variant];
    const label = `case-${item.id}-${variant}-${attempt}`;
    return capture(label, trialKey(item, files, revision), async () => record(await trial(item, files, revision)));
  }, 8);
  return spec.jobs.map(({ item }, i) => ({
    id: item.id,
    ...Object.fromEntries(variants.map((variant, v) => [variant, results[i * variants.length + v]])),
  }));
}

export async function measure(spec, resume) {
  const codex = execFileSync("codex", ["--version"], { encoding: "utf8" }).trim();
  const metadata = { codex, suite: spec.suite, previous: spec.previous };
  const directory = resume ?? mkdtempSync(join(tmpdir(), spec.name + "-benchmark-"));
  const manifest = join(directory, "spec.json");
  if (resume) {
    assert.deepEqual(JSON.parse(readFileSync(manifest, "utf8")), metadata, "Checkpoint belongs to another benchmark");
  } else {
    writeFileSync(manifest, JSON.stringify(metadata), { flag: "wx" });
  }
  console.log("Benchmark checkpoints for", spec.name, directory);
  const capture = checkpoint(directory);
  const routing = await measureRoutes(spec.skills, spec.queries, capture);
  const cases = await measureCases(spec, capture);
  return { ...metadata, routing, cases, interruptions: interruptions(directory) };
}

export function saveResults(spec, report) {
  const summary = assess(spec, report);
  // Keep the full evidence for review, even on a failed candidate.
  mkdirSync("evals/results", { recursive: true });
  mkdirSync("evals/reports", { recursive: true });
  writeFileSync(spec.path, JSON.stringify(report, null, 2) + "\n");
  writeFileSync(spec.reportPath, render(spec, summary));
  enforce(spec, summary, console.log);
  verifyNegatives(spec, report);
}

function negativeCases(spec, tests = JSON.parse(readFileSync(spec.negativesPath, "utf8"))) {
  assert(Array.isArray(tests), spec.name + " needs an array of negative grader tests");
  const pending = new Set(spec.jobs.map(job => job.item.id));
  const cases = tests.map(test => {
    const { id, assertion, ...patch } = test;
    const job = spec.jobs.find(job => job.item.id === id);
    const label = `${spec.name} case ${id}, assertion ${assertion}`;
    assert(job && Number.isSafeInteger(assertion) && assertion > 0 && assertion <= job.item.assertions.length,
      "Unknown negative test for " + label);
    const fields = Object.keys(patch);
    assert(fields.length && fields.every(key => ["answer", "changes", "indexChanged", "outside"].includes(key)),
      "Expected an answer or side effect for " + label);
    pending.delete(id);
    return { job, patch, label, assertion };
  });
  assert(!pending.size, `${spec.name} missing negative grader tests for cases ${[...pending].join(", ")}`);
  return cases;
}

// Change only the proposed answer or side effects of a passing candidate.
// A rejection by the generic scope guard cannot stand in for the grader.
export function verifyNegatives(spec, report, tests) {
  const cases = negativeCases(spec, tests);
  for (const { job, patch, label, assertion } of cases) {
    const original = report.cases.find(row => row.id === job.item.id).candidate[0];
    const result = score(spec, job, "candidate", { ...original, ...patch });
    assert(result.failures.includes(job.item.assertions[assertion - 1]), "Grader accepted incorrect evidence for " + label);
  }
  return cases.length;
}

export function verifySaved(spec, log = console.log, seen = new Set()) {
  const report = JSON.parse(readFileSync(spec.path, "utf8"));
  const expected = verify(spec, report, log, seen);
  assert(readFileSync(spec.reportPath, "utf8") === expected, "Stale quality report for " + spec.name);
  const count = verifyNegatives(spec, report);
  log(`${spec.name} rejected all ${count} negative grader tests`);
}

if (import.meta.main) {
  const [mode, target, ...extra] = process.argv.slice(2);
  const resume = extra.length === 2 && extra[0] === "--resume" && extra[1];
  assert((mode === "--measure" && (extra.length === 0 || resume)) || (mode === "--verify" && !target && !extra.length),
    "Usage: quality.mjs --verify | --measure [skill [--resume directory]]");
  const skills = catalog();
  assert(skills.length, "No skills found");
  const plans = checkConflicts(skills);
  checkHistory(plans);
  const seen = new Set();
  console.log(`Checked ${skills.length} skills and ${skills.length * (skills.length - 1) / 2} skill pairs for conflicts`);
  const specs = [];
  for (const name of target ? [target] : skills.map(s => s.name)) {
    const spec = await plan(name, skills, plans);
    negativeCases(spec);
    specs.push(spec);
  }
  for (const spec of specs) {
    if (mode === "--measure") {
      const report = await measure(spec, resume || undefined);
      saveResults(await plan(spec.name), report);
    } else {
      verifySaved(spec, console.log, seen);
    }
  }
}
