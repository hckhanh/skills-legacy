import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const repeats = 3;

// Keep diagnostics separate from scored runs. Do not put raw client errors,
// shell commands or potentially sensitive paths into the public report.
export class InterruptedSession extends Error {}

function interrupted(directory, slot) {
  const reason = "Incomplete session";
  appendFileSync(join(directory, "interruptions.jsonl"), JSON.stringify({ slot, reason }) + "\n", { mode: 0o600 });
}

export function interruptions(directory) {
  const path = join(directory, "interruptions.jsonl");
  return existsSync(path) ? readFileSync(path, "utf8").trim().split("\n").map(line => JSON.parse(line)) : [];
}

export function checkInterruptions(entries) {
  assert(Array.isArray(entries), "Missing interruption history");
  for (const { slot, reason } of entries) {
    assert(/^(?:trigger-\d+|case-\d+-(?:without|previous|candidate))-[1-3]$/.test(slot)
      && reason === "Incomplete session", "Invalid interruption record");
  }
}

// Interleave cases so repetitions don't run consecutively. Each slot calls
// the client in its own workspace. Never retry an unfavorable verdict.
export async function repeat(items, measure, concurrency = 4) {
  // Limit simultaneous clients on a shared account without changing the
  // number of sessions, their order in the report or the retry policy.
  const limit = Number(process.env.SKILLS_BENCHMARK_CONCURRENCY ?? concurrency);
  assert(Number.isSafeInteger(limit) && limit > 0, "Expected a positive benchmark concurrency limit");
  const results = items.map(() => []);
  const errors = [];
  let next = 0;
  async function worker() {
    while (next < items.length * repeats) {
      const slot = next++;
      const index = slot % items.length;
      const attempt = Math.floor(slot / items.length);
      try {
        results[index][attempt] = await measure(items[index], index, attempt + 1);
      } catch (error) {
        errors.push(error);
        console.error(error.message);
        return;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, limit) }, worker));
  if (errors.length) throw new AggregateError(errors, "Incomplete benchmark");
  return results;
}

// Keep successful sessions across a transport interruption. Completed model
// answers are immutable, even if a later assertion fails.
export function checkpoint(directory) {
  mkdirSync(directory, { recursive: true });
  return async (label, key, run) => {
    const path = join(directory, label + ".json");
    if (existsSync(path)) {
      const saved = JSON.parse(readFileSync(path, "utf8"));
      assert.equal(saved.key, key, "Inputs changed for " + label);
      assert(!saved.failed, label + " failed permanently. Inspect the original failure before starting a new benchmark.");
      return saved.result;
    }
    let result;
    try {
      result = await run();
    } catch (error) {
      if (error instanceof InterruptedSession) interrupted(directory, label);
      else writeFileSync(path, JSON.stringify({ key, failed: true }), { flag: "wx", mode: 0o600 });
      throw new Error(label + ": " + error.message, { cause: error });
    }
    writeFileSync(path, JSON.stringify({ key, result }), { flag: "wx", mode: 0o600 });
    console.log(label, result.selection ?? "", result.metrics.ms, "ms");
    return result;
  };
}
