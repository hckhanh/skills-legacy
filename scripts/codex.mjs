import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { performance } from "node:perf_hooks";

export async function project(run) {
  const root = mkdtempSync(join(tmpdir(), "skill-run-"));
  try {
    const cwd = join(root, "project");
    execFileSync("git", ["init", "-q", cwd]);
    return await run(cwd, root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export function copySkill(source, target) {
  const path = resolve(source);
  cpSync(path, target, { recursive: true, filter: file => file !== join(path, "evals") });
}

export function transcript(output) {
  const events = output.trim().split("\n").map(line => JSON.parse(line));
  const completed = events.filter(e => e.type === "item.completed").map(e => e.item);
  const error = events.find(e => e.type === "error" || e.type === "turn.failed")
    ?? completed.find(item => item.type === "error" && item.severity !== "warning");
  assert(!error, error?.message ?? error?.error?.message ?? "Codex session failed");
  const turn = events.at(-1);
  assert.equal(turn.type, "turn.completed", "Incomplete Codex session");
  const answer = completed.findLast(item => item.type === "agent_message")?.text;
  assert(answer?.trim(), "Codex did not return an answer");
  const commands = completed.filter(item => item.type === "command_execution");
  const { input_tokens: input, output_tokens: generated, cached_input_tokens: cached } = turn.usage;
  const threads = events.filter(e => e.type === "thread.started");
  assert(threads.length === 1 && typeof threads[0].thread_id === "string" && threads[0].thread_id.trim(),
    "Expected a single Codex session");
  // Detect accidental reuse without publishing the client's thread identifier.
  const sessionId = createHash("sha256").update(threads[0].thread_id).digest("hex");
  return { answer, commands, sessionId, metrics: { input, output: generated, cached, commands: commands.length } };
}

export async function session(cwd, prompt, sandbox) {
  const started = performance.now();
  const args = ["exec", "--ephemeral", "--sandbox", sandbox, "--json", "-"];
  const output = await new Promise((accept, reject) => {
    const child = execFile("codex", args, { cwd, timeout: 300_000, maxBuffer: 32 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) reject(new Error(`Codex failed (${error.code ?? error.signal}): ${stderr.slice(-500)}`));
        else accept(stdout);
      });
    child.stdin.on("error", reject);
    child.stdin.end(prompt);
  });
  const result = transcript(output);
  result.metrics.ms = Math.round(performance.now() - started);
  return result;
}

export function readSkill(commands, name, source) {
  const content = readFileSync(join(source, "SKILL.md"), "utf8").trim();
  return commands.some(item => item.exit_code === 0 && item.status === "completed"
    && item.command.includes(`${name}/SKILL.md`) && item.aggregated_output?.trim() === content);
}

export async function route(catalog, query) {
  return project(async cwd => {
    for (const { name } of catalog) {
      copySkill(join("skills", name), join(cwd, ".agents/skills", name));
    }
    // Supply the same catalog to every query, even if the client's global
    // skill budget would otherwise truncate descriptions. Never include labels.
    const prompt = `This is a read-only skill routing check. Consider the request below.
Only the project skills listed here are eligible. Use their descriptions to decide
which one you would normally use. Do not perform the task or access external services.
If a skill applies, run cat .agents/skills/<name>/SKILL.md as a separate command
with enough output space for the complete file. Then reply with only its name.
Otherwise reply NONE without reading any skill.

${catalog.map(s => s.name + ": " + s.description).join("\n")}

Request: ${query}`;
    const { answer, commands, metrics, sessionId } = await session(cwd, prompt, "read-only");
    const reads = catalog.filter(s => readSkill(commands, s.name, join(cwd, ".agents/skills", s.name)));
    const selection = answer.trim().replace(/^`|`$/g, "");
    if (selection === "NONE") {
      assert(!commands.some(c => c.command.includes("SKILL.md")), "Skill read despite NONE");
    } else {
      assert.deepEqual(reads.map(s => s.name), [selection], "Selection did not match the observed skill read");
    }
    return { selection, metrics, sessionId };
  });
}
