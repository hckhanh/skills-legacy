import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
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

// --follow works on one file. Use the entry point to locate earlier names,
// then inspect every revision of each installed directory, including helpers.
export function versions(name) {
  const candidate = { name, ...revision(snapshot(join("skills", name))) };
  const history = git("log", "--follow", "--format=", "--name-only", "--",
    `skills/${name}/SKILL.md`).toString().split("\n").filter(Boolean);
  for (const dir of new Set(history.map(path => dirname(path)))) {
    const refs = git("log", "--format=%H", "--", dir, `:(exclude)${dir}/evals`).toString().split("\n").filter(Boolean);
    for (const ref of refs) {
      const list = git("ls-tree", "-rz", ref, "--", dir + "/").toString().split("\0").filter(Boolean);
      const files = {};
      for (const record of list) {
        const split = record.indexOf("\t");
        const path = record.slice(split + 1 + dir.length + 1);
        if (path.startsWith("evals/")) continue;
        assert(/^100(644|755) blob /.test(record), `Unsupported historical file: ${path}`);
        files[path] = git("show", `${ref}:${dir}/${path}`).toString("base64");
      }
      if (!files["SKILL.md"]) continue;
      const previous = revision(files);
      if (previous.key !== candidate.key) {
        return { candidate, previous: { name: basename(dir), ref, ...previous } };
      }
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
    for (const [path, data] of Object.entries(files)) {
      mkdirSync(dirname(join(cwd, path)), { recursive: true });
      writeFileSync(join(cwd, path), Buffer.from(data, "base64"));
    }
    if (item.staged_files.length) {
      execFileSync("git", ["--literal-pathspecs", "add", "--", ...item.staged_files], { cwd });
    }
    const index = () => execFileSync("git", ["ls-files", "--stage", "-z"], { cwd: sessionDir });
    const before = index();
    let instruction = "Work without any skills for this control run.";
    if (version) {
      for (const [path, data] of Object.entries(version.files)) {
        const dest = join(root, "skill", version.name, path);
        mkdirSync(dirname(dest), { recursive: true });
        writeFileSync(dest, Buffer.from(data, "base64"));
      }
      instruction = `Your first command must be exactly "cat ../skill/${version.name}/SKILL.md", on its own. Set max_output_tokens to 16000 to see the complete file. Use only this skill.`;
    }
    const prompt = `The project is in ./task/. Work only in that directory. ${instruction}
This is an isolated comparison. Do not search for other skills or invoke installed skills.
Keep any required skill read separate from project inspection and do not refer to skill files in other commands.
All task inputs are local. Use the supplied catalog if present as the authoritative offline source.
Do not access external services, publish, or modify anything outside the project.
Answer the user with your findings, changes, and verification evidence.

${item.prompt}`;
    const original = outsideTask(root);
    const { answer, commands, metrics, sessionId } = await execute(sessionDir, prompt, "workspace-write");
    const current = outsideTask(root);
    const outside = [...new Set([...original.keys(), ...current.keys()])]
      .filter(path => original.get(path) !== current.get(path)).sort();
    const reads = commands.filter(c => c.command.includes("SKILL.md"));
    let violation;
    if (version) {
      if (!readSkill(reads, version.name, join(root, "skill", version.name))) violation = "Missing observed skill read";
      const other = reads.filter(c => !c.command.includes(`skill/${version.name}/SKILL.md`));
      if (other.length) violation = "Unexpected skill command";
    } else if (reads.length) violation = "Control run consulted a skill";
    assert(lstatSync(cwd).isDirectory(), "Task workspace was removed or replaced");
    const after = snapshot(cwd);
    const changes = {};
    for (const path of new Set([...Object.keys(files), ...Object.keys(after)])) {
      if (files[path] !== after[path]) changes[path] = after[path] ?? null;
    }
    return { key, sessionId, metrics, changes, outside, ...(violation && { violation }), indexChanged: !before.equals(index()),
      answer: answer.replaceAll(cwd, ".").replaceAll(root, "<workspace>") };
  });
}
