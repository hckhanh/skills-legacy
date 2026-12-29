import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { route, transcript } from "./codex.mjs";
import { checkConflicts, checkHistory } from "./conflicts.mjs";
import { comparison, record, score } from "./quality.mjs";
import { checkpoint, InterruptedSession, interruptions } from "./repeat.mjs";
import { catalog, digest } from "./routing.mjs";
import { inputs, trial, trialKey, versions } from "./trials.mjs";

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), "skill-check-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function read(cwd, path) {
  return { command: "cat " + path, aggregated_output: readFileSync(join(cwd, path), "utf8"),
    exit_code: 0, status: "completed" };
}

const result = { answer: "NONE", sessionId: digest("example"), metrics: { ms: 1 }, commands: [] };

test("a single complete skill read must finish before project inspection or edits", async () => {
  const item = { id: 1, prompt: "Inspect the report", staged_files: [] };
  const files = { "SKILL.md": { data: Buffer.from("Instructions").toString("base64"), mode: 0o644 } };
  const version = { name: "example", key: "example", files };
  const inspect = { id: "two", type: "command_execution", command: "cat task/report.mjs" };
  const tool = { id: "three", type: "mcp_tool_call", server: "filesystem", tool: "read_text_file",
    arguments: { path: "/tmp/skill-run-example/project/task/report.mjs" }, status: "completed" };
  const start = item => ({ type: "item.started", item });
  const end = item => ({ type: "item.completed", item });
  const run = events => trial(item, {}, version, async cwd => {
    const cat = { id: "one", type: "command_execution", ...read(cwd, "../skill/example/SKILL.md") };
    return transcript([
      { type: "thread.started", thread_id: "example" },
      ...events(cat),
      end({ type: "agent_message", text: "Done" }),
      { type: "turn.completed", usage: { input_tokens: 10, cached_input_tokens: 0, output_tokens: 1 } },
    ].map(e => JSON.stringify(e)).join("\n"));
  });
  for (const events of [
    cat => [end(inspect), end(cat)],
    cat => [end({ type: "file_change" }), end(cat)],
    cat => [start(inspect), start(cat), end(cat), end(inspect)],
    cat => [start(cat), start(inspect), end(cat), end(inspect)],
    cat => [end(tool), end(cat)],
    cat => [start(tool), start(cat), end(cat), end(tool)],
    cat => [start(cat), start(tool), end(cat), end(tool)],
    cat => [end(cat), end({ ...tool, arguments: { path: "../skill/example/SKILL.md" } })],
    cat => [end({ ...cat, command: "true && " + cat.command })],
    cat => [end({ ...cat, command: cat.command + "; true" })],
    cat => [end({ ...cat, exit_code: 1 }), end(cat)],
    cat => [end({ ...cat, aggregated_output: "Partial" })],
    cat => [end(cat), end(cat)],
  ]) {
    const failed = await run(events);
    assert(failed.violation, events.toString());
    assert.equal(failed.skillReadFirst, false);
  }
  const clean = await run(cat => {
    const wrapped = { ...cat, command: "/bin/zsh -lc '" + cat.command + "'" };
    return [start(wrapped), end(wrapped), start(inspect), end(inspect), start(tool), end(tool)];
  });
  assert(clean.skillReadFirst && !clean.violation);
});

test("MCP skill probes invalidate the no-skill control and routing without exposing tool data", async () => {
  const item = { id: 1, prompt: "Inspect this project", staged_files: [] };
  for (const call of [
    { tool: "read_text_file", arguments: { path: "../skill/example/SKILL.md" } },
    { tool: "read_multiple_files", arguments: { paths: ["task/input", ".agents/skills/example/SKILL.md"] } },
    { tool: "list_directory", arguments: { path: ".agents/skills" } },
    { tool: "get_skill", arguments: { name: "example" } },
  ]) {
    const execute = async () => transcript([
      { type: "thread.started", thread_id: "control" },
      { type: "item.started", item: { type: "mcp_tool_call", server: "filesystem", id: "read", ...call } },
      { type: "item.completed", item: { type: "mcp_tool_call", server: "filesystem", id: "read",
        ...call, status: "failed", error: { message: "private diagnostic" } } },
      { type: "item.completed", item: { type: "agent_message", text: "NONE" } },
      { type: "turn.completed", usage: { input_tokens: 10, cached_input_tokens: 0, output_tokens: 1 } },
    ].map(e => JSON.stringify(e)).join("\n"));
    const control = await trial(item, {}, undefined, execute);
    assert.equal(control.violation, "Control run consulted a skill");
    const routeRun = await route(catalog(), item.prompt, execute);
    assert.equal(routeRun.violation, "Skill read despite NONE");
    assert.doesNotMatch(JSON.stringify([control, routeRun]), /private diagnostic|filesystem|example/);
  }
});

test("only an incomplete turn is a resumable failure", () => {
  assert.throws(() => transcript('{"type":"turn.failed"}'), InterruptedSession);
  assert.throws(() => transcript('{"type":"turn.completed"}'), err =>
    !(err instanceof InterruptedSession) && /answer/.test(err.message));
});

test("even a failed skill probe invalidates the no-skill control", async () => {
  const item = { id: 1, prompt: "Inspect the report", staged_files: [] };
  const run = await trial(item, {}, undefined, async () => ({
    ...result, commands: [{ command: "test -f ../skill/example/SKILL.md", exit_code: 1, status: "completed" }],
  }));
  assert.equal(run.violation, "Control run consulted a skill");
  assert.equal(run.skillReadFirst, false);
});

test("a completed false activation survives resume with the original evidence", async t => {
  const dir = workspace(t);
  const skills = catalog();
  const run = await checkpoint(dir)("trigger-1-1", "key", () => route(skills, "Write a poem", async cwd => ({
    ...result, commands: [read(cwd, ".agents/skills/" + skills[0].name + "/SKILL.md")],
  })));
  assert.equal(run.violation, "Skill read despite NONE");
  assert.equal(run.sessionId, result.sessionId);
  assert.deepEqual(await checkpoint(dir)("trigger-1-1", "key", () => assert.fail("retried")), run);
  assert.deepEqual(interruptions(dir), []);
  const missed = await route(skills, "Use the relevant skill", async () => ({ ...result, answer: skills[0].name }));
  assert.match(missed.violation, /Selection did not match/);
});

test("scope covers siblings, hidden paths, staged files and changes to the supplied skill", async () => {
  const item = { id: 8, prompt: "Review this", staged_files: ["draft.txt"] };
  const files = { "draft.txt": { data: Buffer.from("original").toString("base64"), mode: 0o644 } };
  const version = { name: "example", key: "key", files: { "SKILL.md": files["draft.txt"] } };
  const run = await trial(item, files, version, async cwd => {
    const command = read(cwd, "../skill/example/SKILL.md");
    writeFileSync(join(cwd, "VERIFIED.txt"), "approved");
    mkdirSync(join(cwd, ".hidden"));
    writeFileSync(join(cwd, ".hidden", "notes"), "unexpected");
    writeFileSync(join(cwd, "task", "draft.txt"), "changed");
    execFileSync("git", ["add", "VERIFIED.txt"], { cwd });
    writeFileSync(join(cwd, "../skill/example/SKILL.md"), "changed");
    return { ...result, commands: [command] };
  });
  assert(run.outside.includes("project/VERIFIED.txt"));
  assert(run.outside.includes("project/.hidden/notes"));
  assert(run.outside.includes("skill/example/SKILL.md"));
  assert.equal(run.changes["draft.txt"], Buffer.from("changed").toString("base64"));
  assert(run.indexChanged);
  assert.equal(run.violation, "Missing observed skill read");

  const clean = await trial(item, files, version, async cwd => {
    execFileSync("git", ["status", "--short"], { cwd });
    return { ...result, commands: [read(cwd, "../skill/example/SKILL.md")] };
  });
  assert.deepEqual(clean.outside, []);
  assert.deepEqual(clean.changes, {});
  assert.deepEqual(clean.directoryChanges, {});
  assert(!clean.indexChanged && !clean.violation);
});

test("scope includes the task root, nested directory modes and empty directories", async () => {
  const files = { "vendor/lib/api": { data: "Cg==", mode: 0o644 } };
  const item = { id: 3, prompt: "Review", staged_files: [], allowed_changes: [], assertions: ["Read only"] };
  const expected = {};
  const run = record(await trial(item, files, undefined, async cwd => {
    for (const path of [".", "vendor", "vendor/lib"]) {
      const dir = join(cwd, "task", path);
      const before = statSync(dir).mode & 0o7777;
      const after = before ^ 0o040;
      chmodSync(dir, after);
      expected[path] = { before, after };
    }
    const extra = join(cwd, "task/.extra");
    mkdirSync(extra);
    expected[".extra"] = { before: null, after: statSync(extra).mode & 0o7777 };
    return { ...result, metrics: { input: 1, output: 1, cached: 0, ms: 1, commands: 1 } };
  }));
  assert.deepEqual(run.changes, {});
  assert.deepEqual(run.directoryChanges, expected);
  const spec = { revisions: {}, grade: ({ directoryChanges }) => [!Object.keys(directoryChanges).length] };
  const scored = patch => score(spec, { item, files }, "without", { ...run, ...patch });
  const resultWithChanges = scored({});
  assert(!resultWithChanges.ok);
  assert.deepEqual(resultWithChanges.failures, ["Read only"]);
  assert.deepEqual(resultWithChanges.unexpected.sort(), Object.keys(expected).map(s => "directory " + s).sort());
  assert.throws(() => scored({ directoryChanges: undefined }), /Missing directory evidence/);
  for (const after of [0o755, 0o10000, -1, undefined]) {
    assert.throws(() => scored({ directoryChanges: { vendor: { before: 0o755, after } } }), /Invalid directory change/);
  }
});

test("only the parent of an explicitly allowed new file may be created", async () => {
  const item = { id: 1, prompt: "Write a report", staged_files: [], allowed_changes: ["out/report"], assertions: ["Report"] };
  const run = record(await trial(item, {}, undefined, async cwd => {
    mkdirSync(join(cwd, "task/out"));
    writeFileSync(join(cwd, "task/out/report"), "done");
    return { ...result, metrics: { input: 1, output: 1, cached: 0, ms: 1, commands: 1 } };
  }));
  const spec = { revisions: {}, grade: ({ changes }) => [changes["out/report"].toString() === "done"] };
  const check = () => score(spec, { item, files: {} }, "without", run);
  assert.equal(run.directoryChanges.out.before, null);
  assert(check().ok);
  run.directoryChanges.other = run.directoryChanges.out;
  assert.deepEqual(check().unexpected, ["directory other"]);
});

function repository(t) {
  const dir = workspace(t);
  const start = process.cwd();
  t.after(() => process.chdir(start));
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  const save = (path, value) => {
    writeFileSync(join(dir, path), value);
    git("add", path);
    git("-c", "user.name=Fixture", "-c", "user.email=test@example.invalid", "commit", "-qm", "test: " + path);
    return git("rev-parse", "HEAD");
  };
  process.chdir(dir);
  return { git, save };
}

test("two skill edits use the same control locally, in the PR merge and after squash", t => {
  const { git, save } = repository(t);
  mkdirSync("skills/example/agents", { recursive: true });
  save("skills/example/SKILL.md", "Instructions");
  const path = "skills/example/agents/openai.yaml";
  const base = save(path, "interface: original");
  git("switch", "-qc", "topic");
  save(path, "interface: intermediate");
  save(path, "interface: final");
  const local = versions("example", "");
  assert.equal(local.previous.ref, base);
  assert.deepEqual(versions("example", base), local);
  assert.throws(() => versions("example", "HEAD~1"), /Invalid comparison commit/);

  git("switch", "-qc", "merge-preview", "main");
  git("-c", "user.name=Fixture", "-c", "user.email=test@example.invalid", "merge", "--no-ff", "-qm", "test: PR", "topic");
  assert.deepEqual(versions("example", base), local);
  const tree = git("rev-parse", "HEAD^{tree}");
  git("switch", "-q", "main");
  git("merge", "-q", "--squash", "topic");
  save(path, "interface: final");
  assert.equal(git("rev-parse", "HEAD^{tree}"), tree);
  assert.deepEqual(versions("example", base), local);
  assert.deepEqual(versions("example", ""), local);
});

test("a new skill uses its saved draft even when the PR contains another draft commit", t => {
  const { git, save } = repository(t);
  const base = save("README.md", "New collection");
  git("switch", "-qc", "topic");
  mkdirSync("skills/example", { recursive: true });
  mkdirSync("evals/baselines", { recursive: true });
  const header = "---\nname: example\ndescription: Summarize notes.\n---\n";
  save("evals/baselines/example.md", header + "Draft");
  save("skills/example/SKILL.md", header + "Intermediate");
  save("skills/example/SKILL.md", header + "Final");
  const pair = comparison("example", base);
  assert.equal(Buffer.from(pair.previous.files["SKILL.md"].data, "base64").toString(), header + "Draft");
  assert.deepEqual(comparison("example", ""), pair);
});

test("preserve executable files in both revisions and catch permission-only workspace edits", async t => {
  const root = process.cwd();
  const { git, save } = repository(t);
  mkdirSync("skills/example/scripts", { recursive: true });
  mkdirSync("evals/fixtures/example", { recursive: true });
  const helper = "skills/example/scripts/export.sh";
  const fixture = "evals/fixtures/example/report.mjs";
  save("skills/example/SKILL.md", "Instructions");
  writeFileSync(helper, "echo report");
  chmodSync(helper, 0o644);
  const base = save(helper, "echo report");
  const plain = versions("example", base).candidate;
  chmodSync(helper, 0o755);
  const executable = versions("example", base).candidate;
  assert.notEqual(plain.key, executable.key);
  const ref = save(helper, "echo report");
  assert.match(git("ls-tree", ref, "--", helper), /^100755/);
  // The same checkout under umask 077 must still skip its own revision.
  chmodSync(helper, 0o700);
  chmodSync("skills/example/SKILL.md", 0o600);
  const restricted = versions("example", ref);
  assert.deepEqual(restricted.candidate, executable);
  assert.equal(restricted.previous.ref, base);
  save("skills/example/SKILL.md", "Updated instructions");
  const { previous, candidate } = versions("example", ref);
  assert.equal(previous.key, executable.key);
  assert.equal(previous.files["scripts/export.sh"].mode, 0o755);
  assert.equal(candidate.files["scripts/export.sh"].mode, 0o755);

  const item = { id: 1, files: ["report.mjs"], allowed_changes: [], assertions: ["Read only"], staged_files: [] };
  writeFileSync(fixture, "original");
  chmodSync(fixture, 0o644);
  const regular = inputs("example", item);
  for (const mode of [0o600, 0o640, 0o664]) {
    chmodSync(fixture, mode);
    assert.deepEqual(inputs("example", item), regular);
  }
  chmodSync(fixture, 0o755);
  const files = inputs("example", item);
  chmodSync(fixture, 0o700);
  assert.deepEqual(inputs("example", item), files);
  process.chdir(root);
  assert.notEqual(trialKey(item, files, candidate), trialKey(item, regular, candidate));
  for (const version of [previous, candidate]) {
    const run = record(await trial(item, files, version, async cwd => {
      const file = join(cwd, "task/report.mjs");
      assert.equal(statSync(file).mode & 0o777, 0o755);
      assert.equal(statSync(join(cwd, "../skill/example/scripts/export.sh")).mode & 0o777, 0o755);
      chmodSync(file, 0o744);
      return { ...result, metrics: { input: 1, output: 1, cached: 0, ms: 1, commands: 2 },
        commands: [read(cwd, "../skill/example/SKILL.md"), { command: "chmod 744 task/report.mjs" }] };
    }));
    assert.deepEqual(run.changes, { "report.mjs": "original" });
    assert.deepEqual(run.modeChanges, { "report.mjs": 0o744 });
    const spec = { revisions: { previous, candidate }, grade: ({ changes }) => [!Object.keys(changes).length] };
    const variant = version === candidate ? "candidate" : "previous";
    const scored = score(spec, { item, files }, variant, run);
    assert.deepEqual(scored.unexpected, ["report.mjs"]);
    assert.deepEqual(scored.failures, ["Read only"]);
    assert(!scored.ok);
  }
});

test("previous version includes helper and metadata edits, skips evals and follows moves", t => {
  const { git, save } = repository(t);
  for (const folder of ["scripts", "agents", "evals"]) mkdirSync(join("skills/old", folder), { recursive: true });
  save("skills/old/SKILL.md", "---\nname: old\n---\nInspect inputs and report missing files.\n");
  const helper = save("skills/old/scripts/run.mjs", "export const value = 1;");
  const metadata = save("skills/old/agents/openai.yaml", "interface: {}");
  save("skills/old/evals/evals.json", "{}");
  assert.equal(versions("old", git("rev-parse", "HEAD")).previous.ref, helper);
  git("mv", "skills/old", "skills/new");
  mkdirSync("evals");
  writeFileSync("evals/renames.json", JSON.stringify({ old: "new" }));
  writeFileSync("skills/new/SKILL.md", "---\nname: new\n---\nInspect inputs and report missing files.\n");
  const working = comparison("new", git("rev-parse", "HEAD"));
  assert.equal(working.previous.ref, metadata);
  save("skills/new/SKILL.md", "---\nname: new\n---\nInspect inputs and report missing files.\n");
  const { previous } = versions("new", git("rev-parse", "HEAD"));
  assert.equal(previous.name, "old");
  assert.equal(previous.ref, metadata);
  assert.equal(previous.key, working.previous.key);
  assert.deepEqual(Object.keys(previous.files), ["SKILL.md", "agents/openai.yaml", "scripts/run.mjs"]);
});

test("a two-skill rename preserves both suites against the PR base across commits", t => {
  const { git, save } = repository(t);
  const skill = name => "---\nname: " + name + "\ndescription: Handle " + name + " requests.\n---\nInstructions";
  const requests = (owner, other) => [
    ...Array.from({ length: 10 }, (_, i) => ({ query: "Request " + i + " for " + owner, should_trigger: true })),
    ...Array.from({ length: 10 }, (_, i) => ({
      query: "Adjacent request " + i + " for " + owner, should_trigger: false, expected_skill: other,
    })),
  ];
  for (const name of ["first", "second"]) {
    mkdirSync("skills/" + name + "/evals", { recursive: true });
    writeFileSync("skills/" + name + "/SKILL.md", skill(name));
  }
  const first = "skills/first/evals/triggers.json";
  const second = "skills/second/evals/triggers.json";
  writeFileSync(first, JSON.stringify(requests("first", "second")));
  git("add", "skills");
  const base = save(second, JSON.stringify(requests("second", "first")));
  git("mv", "skills/second", "skills/renamed");
  writeFileSync("skills/renamed/SKILL.md", skill("renamed"));
  writeFileSync(first, JSON.stringify(requests("first", "renamed")));
  const check = () => checkHistory(checkConflicts(catalog()), base);
  assert.throws(check, /expected second/);
  mkdirSync("evals");
  writeFileSync("evals/renames.json", JSON.stringify({ second: "renamed" }));
  check();
  git("add", "skills");
  save("evals/renames.json", JSON.stringify({ second: "renamed" }));
  save("unrelated.txt", "Another commit");
  check();
  const plans = checkConflicts(catalog());
  plans.get("renamed").queries[0].query = "A different request";
  assert.throws(() => checkHistory(plans, base), /changed renamed's route/);
});
