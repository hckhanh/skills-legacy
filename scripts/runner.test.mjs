import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { route, transcript } from "./codex.mjs";
import { checkConflicts, checkHistory } from "./conflicts.mjs";
import { comparison } from "./quality.mjs";
import { checkpoint, InterruptedSession, interruptions } from "./repeat.mjs";
import { catalog, digest } from "./routing.mjs";
import { trial, versions } from "./trials.mjs";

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

test("only an incomplete turn is a resumable failure", () => {
  assert.throws(() => transcript('{"type":"turn.failed"}'), InterruptedSession);
  assert.throws(() => transcript('{"type":"turn.completed"}'), err =>
    !(err instanceof InterruptedSession) && /answer/.test(err.message));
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
  const files = { "draft.txt": Buffer.from("original").toString("base64") };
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
  assert(!clean.indexChanged && !clean.violation);
});

function repository(t) {
  const dir = workspace(t);
  const start = process.cwd();
  t.after(() => process.chdir(start));
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  git("init", "-q");
  const save = (path, value) => {
    writeFileSync(join(dir, path), value);
    git("add", path);
    git("-c", "user.name=Fixture", "-c", "user.email=test@example.invalid", "commit", "-qm", "test: " + path);
    return git("rev-parse", "HEAD");
  };
  process.chdir(dir);
  return { git, save };
}

test("previous version includes helper and metadata edits, skips evals and follows moves", t => {
  const { git, save } = repository(t);
  for (const folder of ["scripts", "agents", "evals"]) mkdirSync(join("skills/old", folder), { recursive: true });
  save("skills/old/SKILL.md", "---\nname: old\n---\nInspect inputs and report missing files.\n");
  const helper = save("skills/old/scripts/run.mjs", "export const value = 1;");
  const metadata = save("skills/old/agents/openai.yaml", "interface: {}");
  save("skills/old/evals/evals.json", "{}");
  assert.equal(versions("old").previous.ref, helper);
  git("mv", "skills/old", "skills/new");
  mkdirSync("evals");
  writeFileSync("evals/renames.json", JSON.stringify({ old: "new" }));
  writeFileSync("skills/new/SKILL.md", "---\nname: new\n---\nInspect inputs and report missing files.\n");
  const working = comparison("new");
  assert.equal(working.previous.ref, metadata);
  save("skills/new/SKILL.md", "---\nname: new\n---\nInspect inputs and report missing files.\n");
  const { previous } = versions("new");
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
