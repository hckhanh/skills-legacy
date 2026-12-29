import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { InterruptedSession } from "./repeat.mjs";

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
  if (!events.some(event => event.type === "turn.completed")) {
    const failure = events.find(event => event.type === "turn.failed" || event.type === "error");
    throw new InterruptedSession(failure?.error?.message ?? (failure ? "Codex session failed" : "Incomplete Codex session"));
  }
  const completed = events.filter(e => e.type === "item.completed").map(e => e.item);
  const error = events.find(e => e.type === "error" || e.type === "turn.failed")
    ?? completed.find(item => item.type === "error" && item.severity !== "warning");
  assert(!error, error?.message ?? error?.error?.message ?? "Codex session failed");
  const turn = events.at(-1);
  assert.equal(turn.type, "turn.completed", "Incomplete Codex session");
  const answer = completed.findLast(item => item.type === "agent_message")?.text;
  assert(answer?.trim(), "Codex did not return an answer");
  const commands = completed.filter(item => item.type === "command_execution");
  // Include started and failed probes. Keep tool arguments and results out
  // of the saved evidence, just as we do for command text.
  const mcpSkillAccess = events.some(({ item }) => item?.type === "mcp_tool_call" &&
    (/(?:^|[_.-])skills?(?:[_.-]|$)/i.test(item.server + "." + item.tool) ||
      /(?:\bSKILL\.md\b|(?:^|[\\/"'])skills?(?:[\\/"']|$))/i.test(JSON.stringify(item.arguments))));
  // Completion order alone hides work started before or during the skill read.
  const first = commands[0];
  const firstCommandIsolated = !!first && events.slice(0, events.findIndex(e => e.item === first))
    .every(({ item }) => item?.type !== "file_change" && item?.type !== "mcp_tool_call" &&
      (item?.type !== "command_execution" || item.id === first.id));
  const { input_tokens: input, output_tokens: generated, cached_input_tokens: cached } = turn.usage;
  const threads = events.filter(e => e.type === "thread.started");
  assert(threads.length === 1 && typeof threads[0].thread_id === "string" && threads[0].thread_id.trim(),
    "Expected a single Codex session");
  // Detect accidental reuse without publishing the client's thread identifier.
  const sessionId = createHash("sha256").update(threads[0].thread_id).digest("hex");
  return { answer, commands, firstCommandIsolated, mcpSkillAccess, sessionId,
    metrics: { input, output: generated, cached, commands: commands.length } };
}

export async function session(cwd, prompt, sandbox) {
  const started = performance.now();
  const args = ["exec", "--ephemeral", "--sandbox", sandbox, "--json", "-"];
  const output = await new Promise((accept, reject) => {
    const child = execFile("codex", args, { cwd, timeout: 300_000, maxBuffer: 32 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error && !stdout.includes('"turn.completed"')) {
          reject(new InterruptedSession(`Codex failed (${error.code ?? error.signal}): ${stderr.slice(-500)}`));
        } else if (error) reject(error);
        else accept(stdout);
      });
    // The exit callback can still contain a completed turn after a closed pipe.
    child.stdin.on("error", error => { if (error.code !== "EPIPE") reject(error); });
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

export async function route(catalog, query, execute = session) {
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
with max_output_tokens of 16000 for the complete file. Then reply with only its name.
Otherwise reply NONE without reading any skill.

${catalog.map(s => s.name + ": " + s.description).join("\n")}

Request: ${query}`;
    const { answer, commands, metrics, sessionId, mcpSkillAccess } = await execute(cwd, prompt, "read-only");
    const reads = catalog.filter(s => readSkill(commands, s.name, join(cwd, ".agents/skills", s.name)));
    const selection = answer.trim().replace(/^`|`$/g, "");
    const consulted = commands.filter(c => c.command.includes("SKILL.md"));
    const valid = !mcpSkillAccess && (selection === "NONE" ? !consulted.length :
      reads.length === 1 && reads[0].name === selection &&
      consulted.every(c => c.command.includes(`${selection}/SKILL.md`)));
    const violation = selection === "NONE" ? "Skill read despite NONE" : "Selection did not match the observed skill read";
    return { selection, metrics, sessionId, ...(!valid && { violation }) };
  });
}
