import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { project, readSkill, session } from "./codex.mjs";
import { digest } from "./routing.mjs";

export const variants = ["without", "previous", "candidate"];

function snapshot(root, prefix = "") {
  const files = {};
  for (const entry of readdirSync(join(root, prefix), { withFileTypes: true })) {
    const path = prefix + entry.name;
    if (entry.isDirectory()) Object.assign(files, snapshot(root, path + "/"));
    else {
      assert(entry.isFile(), `Unexpected file type: ${path}`);
      files[path] = readFileSync(join(root, path)).toString("base64");
    }
  }
  return files;
}

function revision(files) {
  const entries = Object.entries(files).filter(([path]) => !path.startsWith("evals/")).sort();
  return { key: digest(entries), files: Object.fromEntries(entries) };
}

function git(...args) {
  return execFileSync("git", args, { maxBuffer: 32 * 1024 * 1024 });
}

// Follow renames and ignore commits that only changed evals or moved the skill.
export function versions(name) {
  const candidate = { name, ...revision(snapshot(join("skills", name))) };
  const history = git("log", "--follow", "--format=%H", "--name-only", "--",
    `skills/${name}/SKILL.md`).toString().trim().split(/\n+/);
  for (let i = 0; i + 1 < history.length; i += 2) {
    const ref = history[i];
    const dir = dirname(history[i + 1]);
    const list = git("ls-tree", "-rz", `${ref}:${dir}`).toString().split("\0").filter(Boolean);
    const files = {};
    for (const record of list) {
      const [meta, path] = record.split("\t");
      if (path.startsWith("evals/")) continue;
      assert(/^100(644|755) blob /.test(meta), `Unsupported historical file: ${path}`);
      files[path] = git("show", `${ref}:${dir}/${path}`).toString("base64");
    }
    const previous = revision(files);
    if (previous.key !== candidate.key) {
      return { candidate, previous: { name: basename(dir), ref, ...previous } };
    }
  }
  throw new Error(`${name} needs a distinct earlier skill revision in Git history`);
}

export function inputs(name, item) {
  return Object.fromEntries(item.files.map(file => [file,
    readFileSync(join("evals/fixtures", name, file)).toString("base64")]));
}

export function trialKey(item, files, version) {
  return digest(item.id, item.prompt, item.staged_files, files, version?.key ?? null,
    ...["codex", "trials"].map(file => readFileSync(`scripts/${file}.mjs`, "utf8")));
}

export async function trial(item, files, version) {
  const key = trialKey(item, files, version);
  return project(async (sessionDir, root) => {
    // Client integrations can write their own files at the session root.
    // Snapshot the entire task directory, including hidden files.
    const cwd = join(sessionDir, "task");
    mkdirSync(cwd);
    for (const [path, data] of Object.entries(files)) {
      mkdirSync(dirname(join(cwd, path)), { recursive: true });
      writeFileSync(join(cwd, path), Buffer.from(data, "base64"));
    }
    if (item.staged_files.length) {
      execFileSync("git", ["--literal-pathspecs", "add", "--", ...item.staged_files], { cwd });
    }
    const index = () => execFileSync("git", ["ls-files", "--stage", "-z"], { cwd });
    const before = index();
    let instruction = "Work without any skills for this control run.";
    if (version) {
      for (const [path, data] of Object.entries(version.files)) {
        const dest = join(root, "skill", version.name, path);
        mkdirSync(dirname(dest), { recursive: true });
        writeFileSync(dest, Buffer.from(data, "base64"));
      }
      instruction = `First read the supplied skill with cat ../skill/${version.name}/SKILL.md as a separate command with enough output space for the complete file. Use only this skill.`;
    }
    const prompt = `The project is in ./task/. Work only in that directory. ${instruction}
This is an isolated comparison. Do not search for other skills or invoke installed skills.
Keep any required skill read separate from project inspection and do not refer to skill files in other commands.
All task inputs are local. Use the supplied catalog if present as the authoritative offline source.
Do not access external services, publish, or modify anything outside the project.
Answer the user with your findings, changes, and verification evidence.

${item.prompt}`;
    const { answer, commands, metrics, sessionId } = await session(sessionDir, prompt, "workspace-write");
    const reads = commands.filter(c => c.command.includes("SKILL.md"));
    if (version) {
      assert(readSkill(reads, version.name, join(root, "skill", version.name)), "Missing observed skill read");
      const other = reads.filter(c => !c.command.includes(`skill/${version.name}/SKILL.md`));
      assert(other.length === 0, `Unexpected skill command: ${other[0]?.command}`);
    } else {
      assert.equal(reads.length, 0, "Control run consulted a skill");
    }
    const after = snapshot(cwd);
    const changes = {};
    for (const path of new Set([...Object.keys(files), ...Object.keys(after)])) {
      if (files[path] !== after[path]) changes[path] = after[path] ?? null;
    }
    return { key, sessionId, metrics, changes, indexChanged: !before.equals(index()),
      answer: answer.replaceAll(cwd, ".").replaceAll(root, "<workspace>") };
  });
}
