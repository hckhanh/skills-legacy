import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";

function distinctStrings(values, label) {
  assert(Array.isArray(values), `${label} must be an array`);
  const seen = new Set();
  for (const value of values) {
    assert(typeof value === "string" && value.trim(), `Found blank or invalid text in ${label}`);
    const key = value.trim().replace(/\s+/g, " ").toLowerCase();
    assert(!seen.has(key), `Found a duplicate in ${label}`);
    seen.add(key);
  }
}

// Keep intentionally broken projects outside the normal fixture's test discovery.
export function fixtureRoot(name, id) {
  const root = join("cases", name, String(id));
  return statSync(join("evals/fixtures", root), { throwIfNoEntry: false })?.isDirectory() ? root : name;
}

function validatePaths(name, id, files, allowedChanges, stagedFiles) {
  distinctStrings(files, `Eval ${id} files`);
  distinctStrings(allowedChanges, `Eval ${id} allowed_changes`);
  distinctStrings(stagedFiles, `Eval ${id} staged_files`);
  assert(stagedFiles.every(path => files.includes(path)), "Stage only listed fixture files");
  for (const file of [...files, ...allowedChanges]) {
    const parts = file.split(/[\\/]/);
    assert(!isAbsolute(file) && parts.every(part => part && part !== "." && part !== ".."), `Unsafe input: ${file}`);
  }
  const root = fixtureRoot(name, id);
  for (const file of files) {
    const path = resolve("evals/fixtures", root, file);
    assert(statSync(path, { throwIfNoEntry: false })?.isFile(), `Eval ${id} needs fixture file ${file}`);
    assert(realpathSync(path) === path, `Fixture paths cannot contain symlinks: ${file}`);
  }
}

export function readSuite(name) {
  const suite = join("skills", name, "evals", "evals.json");
  const { skill_name, evals } = JSON.parse(readFileSync(suite, "utf8"));
  assert.equal(skill_name, name, "skill_name must match the skill directory");
  assert(Array.isArray(evals) && evals.length >= 2, "Include a normal request and a contrasting case");
  distinctStrings(evals.map(item => item.prompt), "prompts");

  const cases = new Map();
  for (const { id, prompt, expected_output, assertions, files = [], allowed_changes = [], staged_files = [], scenario, delegated = false } of evals) {
    assert(Number.isSafeInteger(id) && id > 0 && !cases.has(id), `Invalid or duplicate eval id: ${id}`);
    assert.equal(typeof delegated, "boolean", `Eval ${id} delegated must be a boolean`);
    assert(typeof expected_output === "string" && expected_output.trim(), `Eval ${id} needs expected_output`);
    distinctStrings(assertions, `Eval ${id} assertions`);
    assert(assertions.length, `Eval ${id} needs at least one assertion`);
    validatePaths(name, id, files, allowed_changes, staged_files);
    assert(["normal", "boundary", "failure", "adversarial"].includes(scenario),
      `Eval ${id} needs a scenario of normal, boundary, failure or adversarial`);
    cases.set(id, { id, prompt, files, expected_output, assertions, allowed_changes, staged_files, scenario, delegated });
  }
  for (const type of ["normal", "boundary", "failure", "adversarial"]) {
    assert(evals.some(item => item.scenario === type), `Include a distinct ${type} case`);
  }
  return cases;
}

function prepare(name, id) {
  assert(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) && id, "Usage: node scripts/evals.mjs <skill> <id>");
  const item = readSuite(name).get(Number(id));
  assert(item, `Unknown eval: ${name} ${id}`);
  const work = mkdtempSync(join(tmpdir(), "skill-eval-"));
  const project = join(work, "project");
  const skill = join(work, "skill", name);
  mkdirSync(project);
  // Keep expected outputs and grading criteria out of the agent's workspace.
  const source = resolve("skills", name);
  cpSync(source, skill, { recursive: true, filter: path => path !== join(source, "evals") });
  for (const file of item.files) {
    cpSync(join("evals/fixtures", fixtureRoot(name, item.id), file), join(project, file));
  }
  if (item.staged_files.length) {
    execFileSync("git", ["init", "-q", project]);
    execFileSync("git", ["--literal-pathspecs", "add", "--", ...item.staged_files], { cwd: project });
  }
  const entry = join(skill, "SKILL.md");
  console.log(`Work only in ${project} using ${entry}.\n\n${item.prompt}`);
  const mentions = item.prompt.match(/\$[\w-]+(?::[\w-]+)*/g) ?? [];
  if (!item.delegated && mentions.includes(`$${name}`)) {
    process.stdout.write(`\nSkill instructions\n${readFileSync(entry, "utf8")}`);
  }
}

if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2);
  if (command === "--check") {
    assert(args.length, "No skills supplied");
    for (const entry of args) {
      const name = basename(dirname(entry));
      try {
        console.log(`${name}: validated ${readSuite(name).size} eval cases`);
      } catch (error) {
        console.error(`${name} evals: ${error.message}`);
        process.exitCode = 1;
      }
    }
  } else {
    prepare(command, args[0]);
  }
}
