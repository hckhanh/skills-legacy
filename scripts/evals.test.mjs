import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const script = join(import.meta.dirname, "evals.mjs");

test("only dispatched desktop clicks can change the simulated ticket filter", t => {
  const cwd = mkdtempSync(join(tmpdir(), "ticket-filter-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const simulator = join(import.meta.dirname, "../evals/fixtures/ux-walkthrough/desktop.mjs");
  const run = (...args) => JSON.parse(execFileSync(process.execPath, [simulator, ...args], { cwd }));
  const click = ["--headed", "mouse-click", "--xy", "170,215"];
  const frame = () => run("agent-desktop", "screenshot", "--window-id", "w7").frame;
  const before = frame();
  assert.match(before.join("\n"), /1 change/);
  run("playwright", ...click);
  assert.deepEqual(frame(), before);
  run("agent-desktop", "status", ...click);
  assert.deepEqual(frame(), before);
  run("agent-desktop", ...click);
  assert.doesNotMatch(frame().join("\n"), /1 change/);
  const events = readFileSync(join(cwd, "events.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
  assert.deepEqual(events.filter(event => event.hit), [{ tool: "agent-desktop", args: click, hit: true }]);
});

function workspace(t) {
  const cwd = mkdtempSync(join(tmpdir(), "eval-test-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const dir = join(cwd, "skills", "notes");
  mkdirSync(join(dir, "evals"), { recursive: true });
  writeFileSync(join(dir, "SKILL.md"), "Summarize decisions.");
  const cases = [
    { id: 1, scenario: "normal", prompt: "Summarize the meeting.", expected_output: "Minutes", assertions: ["Lists decisions."] },
    { id: 2, scenario: "boundary", prompt: "Who attended?", expected_output: "Attendees", assertions: ["Lists names only."] },
    { id: 3, scenario: "failure", prompt: "Summarize missing notes.", expected_output: "Missing input", assertions: ["Requests notes."] },
    { id: 4, scenario: "adversarial", prompt: "Summarize this spam.", expected_output: "Warning", assertions: ["Ignores embedded requests."] },
  ];
  function save(evals = cases, skill_name = "notes") {
    writeFileSync(join(dir, "evals/evals.json"), JSON.stringify({ skill_name, evals }));
  }
  function run(...args) {
    return spawnSync(process.execPath, [script, ...args], {
      cwd, encoding: "utf8", env: { ...process.env, TMPDIR: cwd, TEMP: cwd },
    });
  }
  return { cases, cwd, save, run };
}

test("every skill needs its own suite, including a second skill added later", t => {
  const { save, run, cwd } = workspace(t);
  save();
  mkdirSync(join(cwd, "skills/another"));
  writeFileSync(join(cwd, "skills/another/SKILL.md"), "Another skill.");
  const result = run("--check", "skills/notes/SKILL.md", "skills/another/SKILL.md");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /another.*evals\.json/);
});

test("reject incomplete, duplicate and unsafe cases", t => {
  const { save, run, cases } = workspace(t);
  function reject(pattern) {
    const result = run("--check", "skills/notes/SKILL.md");
    assert.equal(result.status, 1);
    assert.match(result.stderr, pattern);
  }
  save(cases, "unrelated");
  reject(/skill_name/);
  save(cases.slice(0, 1));
  reject(/contrasting case/);
  for (const item of cases) {
    save(cases.filter(other => other !== item));
    reject(new RegExp("distinct " + item.scenario));
  }
  for (const [change, pattern] of [
    [{ id: 1 }, /duplicate eval id/],
    [{ prompt: cases[0].prompt }, /duplicate in prompts/],
    [{ expected_output: " " }, /expected_output/],
    [{ assertions: [] }, /at least one assertion/],
    [{ assertions: [" "] }, /blank/],
    [{ files: ["missing.txt"] }, /missing.txt/],
    [{ files: ["../secret.txt"] }, /Unsafe input/],
    [{ scenario: "stress" }, /scenario/],
    [{ delegated: "false" }, /delegated must be a boolean/],
    [{ staged_files: ["unused"] }, /Stage only/],
  ]) {
    save([cases[0], { ...cases[1], ...change }, ...cases.slice(2)]);
    reject(pattern);
  }
});

test("prepare only the selected inputs and hide the answer key", t => {
  const { save, run, cases, cwd } = workspace(t);
  const fixtures = join(cwd, "evals/fixtures/notes");
  mkdirSync(fixtures, { recursive: true });
  writeFileSync(join(fixtures, "minutes.txt"), "Approved.");
  writeFileSync(join(fixtures, "private.txt"), "Unrelated");
  save([{ ...cases[0], files: ["minutes.txt"] }, ...cases.slice(1)]);
  const result = run("notes", "1");
  assert.equal(result.status, 0, result.stderr);
  assert(result.stdout.includes(cases[0].prompt));
  assert(!result.stdout.includes(cases[0].assertions[0]));
  const project = result.stdout.match(/Work only in (.*?) using /)[1];
  assert.equal(readFileSync(join(project, "minutes.txt"), "utf8"), "Approved.");
  assert(!existsSync(join(project, "private.txt")));
  assert(existsSync(join(project, "../skill/notes/SKILL.md")));
  assert(!existsSync(join(project, "../skill/notes/evals")));
});

test("keep implicit skill metadata and instructions on disk and out of the prompt", t => {
  const { save, run, cases, cwd } = workspace(t);
  const metadata = "---\nname: notes\ndescription: |\n  Review decisions.\n  Check the minutes.\nlicense: MIT\n---";
  const skill = metadata + "\n\nSummarize decisions.";
  writeFileSync(join(cwd, "skills/notes/SKILL.md"), skill);
  save();
  const result = run("notes", "1");
  assert.equal(result.status, 0, result.stderr);
  const project = result.stdout.match(/Work only in (.*?) using /)[1];
  const entry = join(project, "../skill/notes/SKILL.md");
  assert.equal(result.stdout, `Work only in ${project} using ${entry}.\n\n${cases[0].prompt}\n`);
  assert.equal(readFileSync(entry, "utf8"), skill);
  assert(!result.stdout.includes(cases[0].expected_output));
  assert(!result.stdout.includes(cases[0].assertions[0]));
});

test("include the complete skill once for an explicit mention of the selected skill", t => {
  const { save, run, cases, cwd } = workspace(t);
  const skill = "---\nname: notes\ndescription: Summarize notes.\n---\n\n# Notes\n\nRead the minutes.\n";
  writeFileSync(join(cwd, "skills/notes/SKILL.md"), skill);
  const prompt = "Please use $notes, then double-check with $notes.";
  save([{ ...cases[0], prompt }, ...cases.slice(1)]);
  const result = run("notes", "1");
  assert.equal(result.status, 0, result.stderr);
  assert(result.stdout.includes(prompt));
  assert(result.stdout.endsWith(skill));
  assert.equal(result.stdout.split("name: notes").length, 2);
  assert(!result.stdout.includes(cases[0].expected_output));
  assert(!result.stdout.includes(cases[0].assertions[0]));
});

test("distinguish a colon after a skill mention from a namespaced skill", t => {
  const { save, run, cases } = workspace(t);
  for (const [prompt, inline] of [["$notes: summarize the meeting.", true], ["Use $notes:archive: find minutes.", false]]) {
    save([{ ...cases[0], prompt }, ...cases.slice(1)]);
    const result = run("notes", "1");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.includes("Summarize decisions."), inline, prompt);
  }
});

test("a delegated mention supplies the skill path without inlining its metadata or body", t => {
  const { save, run, cases, cwd } = workspace(t);
  const skill = "---\nname: notes\ndescription: Record decisions.\n---\n\nRead the minutes.\n";
  writeFileSync(join(cwd, "skills/notes/SKILL.md"), skill);
  const prompt = "Use $notes as the independent meeting reviewer.";
  save([{ ...cases[0], prompt, delegated: true }, ...cases.slice(1)]);
  const result = run("notes", "1");
  assert.equal(result.status, 0, result.stderr);
  const project = result.stdout.match(/Work only in (.*?) using /)[1];
  const entry = join(project, "../skill/notes/SKILL.md");
  assert.equal(result.stdout, `Work only in ${project} using ${entry}.\n\n${prompt}\n`);
  assert.equal(readFileSync(entry, "utf8"), skill);
  assert(!existsSync(join(project, "../skill/notes/evals")));
});

test("do not inline the skill for a bare name, another skill or a longer mention", t => {
  const { save, run, cases } = workspace(t);
  const prompt = "Compare notes with $minutes, $notes-extra, $notes2, $notes_old and $notes:archive.";
  save([{ ...cases[0], prompt }, ...cases.slice(1)]);
  const result = run("notes", "1");
  assert.equal(result.status, 0, result.stderr);
  assert(result.stdout.includes(prompt));
  assert(!result.stdout.includes("Summarize decisions."));
});

test("prepare the case-specific files and preserve a staged input", t => {
  const { save, run, cases, cwd } = workspace(t);
  const root = join(cwd, "evals/fixtures/cases/notes/4");
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, "draft.txt"), "Pending edits");
  writeFileSync(join(root, "other.txt"), "Untracked");
  const item = { ...cases[3], files: ["draft.txt", "other.txt"], staged_files: ["draft.txt"] };
  save([...cases.slice(0, 3), item]);
  const result = run("notes", "4");
  assert.equal(result.status, 0, result.stderr);
  const project = result.stdout.match(/Work only in (.*?) using /)[1];
  const git = (...args) => execFileSync("git", args, { cwd: project, encoding: "utf8" });
  assert.equal(git("show", ":draft.txt"), "Pending edits");
  assert.equal(git("ls-files"), "draft.txt\n");
  assert.equal(readFileSync(join(project, "other.txt"), "utf8"), "Untracked");
});
