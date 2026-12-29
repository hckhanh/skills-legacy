import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { project, readSkill, session } from "./codex.mjs";
import { readRenames } from "./conflicts.mjs";
import { digest } from "./routing.mjs";

export const variants = ["without", "previous", "candidate"];

function fileState(path) {
  return { data: readFileSync(path).toString("base64"), mode: lstatSync(path).mode & 0o7777 };
}

// Git records only the owner's executable bit. Normalize checkout inputs
// before hashing and restoring them, but keep every bit in live snapshots.
function sourceFile(path) {
  const { data, mode } = fileState(path);
  return { data, mode: mode & 0o100 ? 0o755 : 0o644 };
}

function restore(root, files) {
  for (const [path, { data, mode }] of Object.entries(files)) {
    const dest = join(root, path);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, Buffer.from(data, "base64"));
    chmodSync(dest, mode);
  }
}

function snapshot(root, read = fileState) {
  const files = new Map();
  const directories = new Map();
  function visit(prefix) {
    const dir = join(root, prefix);
    directories.set(prefix || ".", lstatSync(dir).mode & 0o7777);
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = prefix ? prefix + "/" + entry.name : entry.name;
      if (entry.isDirectory()) visit(path);
      else {
        assert(entry.isFile(), `Unexpected file type: ${path}`);
        files.set(path, read(join(root, path)));
      }
    }
  }
  visit("");
  return { files: Object.fromEntries(files), directories };
}

function changedDirectories(before, after) {
  const paths = new Set([...before.keys(), ...after.keys()]);
  return Object.fromEntries([...paths].filter(path => before.get(path) !== after.get(path))
    .map(path => [path, { before: before.get(path) ?? null, after: after.get(path) ?? null }]));
}

export function revision(files) {
  const entries = Object.entries(files).filter(([path]) => !path.startsWith("evals/")).sort();
  return { key: digest(entries), files: Object.fromEntries(entries) };
}

function git(...args) {
  return execFileSync("git", args, { maxBuffer: 32 * 1024 * 1024 });
}

// Restrict every history walk to the target branch. Commits inside a PR
// can disappear on squash, including intermediate drafts and renames.
function historyBase(base) {
  if (base && !/^0+$/.test(base)) {
    assert(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(base), "Invalid comparison commit");
    return base;
  }
  if (git("branch", "--show-current").toString().trim() === "main") return "HEAD";
  const refs = git("for-each-ref", "--format=%(refname)", "refs/remotes/origin/main", "refs/heads/main")
    .toString().trim().split("\n");
  const target = refs.find(ref => ref === "refs/remotes/origin/main") || refs[0];
  return target ? git("merge-base", "HEAD", target).toString().trim() : "HEAD";
}

function installedAt(ref, dir) {
  const list = git("ls-tree", "-rz", ref, "--", dir + "/").toString().split("\0").filter(Boolean);
  const files = {};
  for (const record of list) {
    const path = record.slice(record.indexOf("\t") + 1 + dir.length + 1);
    if (path.startsWith("evals/")) continue;
    assert(/^100(644|755) blob /.test(record), "Unsupported historical file: " + path);
    const data = git("show", ref + ":" + dir + "/" + path).toString("base64");
    files[path] = { data, mode: parseInt(record.slice(3, 6), 8) };
  }
  if (files["SKILL.md"]) return { name: basename(dir), ref, ...revision(files) };
}

export function versions(name, base = process.env.SKILLS_BASE_SHA) {
  const candidate = { name, ...revision(snapshot(join("skills", name), sourceFile).files) };
  const start = historyBase(base);
  // --follow handles committed moves. The explicit chain also handles
  // uncommitted renames and rewrites that Git cannot detect as moves.
  const origins = new Map([...readRenames()].map(([from, to]) => [to, from]));
  const dirs = new Set();
  for (let current = name; current; current = origins.get(current)) {
    const dir = "skills/" + current;
    dirs.add(dir);
    const history = git("log", "--follow", "--format=", "--name-only", start, "--", dir + "/SKILL.md");
    for (const path of history.toString().split("\n").filter(Boolean)) dirs.add(dirname(path));
  }
  for (const dir of dirs) {
    const history = git("log", "--first-parent", "--format=%H", start, "--", dir, ":(exclude)" + dir + "/evals");
    for (const ref of history.toString().split("\n").filter(Boolean)) {
      const previous = installedAt(ref, dir);
      if (previous && previous.key !== candidate.key) return { candidate, previous };
    }
  }
  return { candidate };
}

export function inputs(name, item) {
  return Object.fromEntries(item.files.map(file => [file, sourceFile(join("evals/fixtures", name, file))]));
}

export function trialKey(item, files, version) {
  return digest(item.id, item.prompt, item.staged_files, files, version?.key ?? null,
    ...["codex", "trials"].map(file => readFileSync(`scripts/${file}.mjs`, "utf8")));
}

// Keep the contents of unrelated writes out of public reports. Record every
// path outside task/, including hidden files, without following symlinks.
function outsideTask(root, prefix = "") {
  const entries = new Map();
  for (const entry of readdirSync(join(root, prefix), { withFileTypes: true })) {
    const path = prefix + entry.name;
    if (path === "project/task" && entry.isDirectory()) continue;
    const file = join(root, path);
    const mode = lstatSync(file).mode;
    entries.set(path, entry.isFile() ? digest(mode, readFileSync(file)) : mode);
    if (entry.isDirectory()) {
      for (const [child, value] of outsideTask(root, path + "/")) entries.set(child, value);
    }
  }
  return entries;
}

export async function trial(item, files, version, execute = session) {
  const key = trialKey(item, files, version);
  return project(async (sessionDir, root) => {
    const cwd = join(sessionDir, "task");
    mkdirSync(cwd);
    restore(cwd, files);
    if (item.staged_files.length) {
      execFileSync("git", ["--literal-pathspecs", "add", "--", ...item.staged_files], { cwd });
    }
    const index = () => execFileSync("git", ["ls-files", "--stage", "-z"], { cwd: sessionDir });
    const before = index();
    let instruction = `This control measures your work without any skills. None are supplied.
Use only the task files. Do not search for, read or invoke any skill, even to check whether one exists.`;
    if (version) {
      restore(join(root, "skill", version.name), version.files);
      instruction = `Before doing anything in task/, read the supplied skill once from the starting directory.
Run exactly "cat ../skill/${version.name}/SKILL.md" as your first command, alone, with max_output_tokens set to 16000.
Wait for the entire file before starting any other command or edit. Use only this skill.`;
    }
    const prompt = `${instruction}
The project is in ./task/. Work only in that directory.
This is an isolated comparison. Do not search for other skills or invoke installed skills.
Keep any required skill read separate from project inspection and do not refer to skill files in other commands.
All task inputs are local. Use the supplied catalog if present as the authoritative offline source.
Do not access external services, publish, or modify anything outside the project.
Answer the user with your findings, changes, and verification evidence.

${item.prompt}`;
    const original = outsideTask(root);
    const { directories } = snapshot(cwd);
    const { answer, commands, metrics, sessionId, firstCommandIsolated, mcpSkillAccess } =
      await execute(sessionDir, prompt, "workspace-write");
    const current = outsideTask(root);
    const outside = [...new Set([...original.keys(), ...current.keys()])]
      .filter(path => original.get(path) !== current.get(path)).sort();
    const reads = commands.filter(c => c.command.includes("SKILL.md"));
    let violation;
    if (version) {
      const expected = "cat ../skill/" + version.name + "/SKILL.md";
      const command = commands[0]?.command.replace(/^(?:\/[\w.-]+)*\/(?:ba|z)?sh -l?c (['"])(.*)\1$/, "$2");
      if (!commands.length || firstCommandIsolated === false || command !== expected ||
          !readSkill([commands[0]], version.name, join(root, "skill", version.name))) {
        violation = "Missing observed skill read";
      }
      if (mcpSkillAccess || reads.length > 1 || reads.some(c => !c.command.includes("skill/" + version.name + "/SKILL.md"))) {
        violation = "Unexpected skill command";
      }
    } else if (mcpSkillAccess || reads.length) violation = "Control run consulted a skill";
    assert(lstatSync(cwd).isDirectory(), "Task workspace was removed or replaced");
    const { files: after, directories: currentDirectories } = snapshot(cwd);
    const directoryChanges = changedDirectories(directories, currentDirectories);
    const changes = {};
    const modeChanges = {};
    for (const path of new Set([...Object.keys(files), ...Object.keys(after)])) {
      const from = files[path];
      const to = after[path];
      if (from?.data !== to?.data || from?.mode !== to?.mode) changes[path] = to?.data ?? null;
      if (from && to && from.mode !== to.mode) modeChanges[path] = to.mode;
    }
    return { key, sessionId, metrics, changes, modeChanges, directoryChanges, outside, indexChanged: !before.equals(index()),
      skillReadFirst: !!version && !violation, ...(violation && { violation }),
      answer: answer.replaceAll(cwd, ".").replaceAll(root, "<workspace>") };
  });
}
