import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { globSync, readFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { parse } from "yaml";
import { route } from "./codex.mjs";
import { repeat } from "./repeat.mjs";

export function digest(...inputs) {
  return createHash("sha256").update(JSON.stringify(inputs)).digest("hex");
}

export function catalog() {
  return globSync("skills/*/SKILL.md").sort().map(path => {
    const source = readFileSync(path, "utf8").replaceAll("\r\n", "\n");
    const { name, description } = parse(source.split(/^---[ \t]*$/m)[1]);
    assert.equal(name, basename(dirname(path)));
    return { name, description };
  });
}

export function triggers(name) {
  const cases = JSON.parse(readFileSync(`skills/${name}/evals/triggers.json`, "utf8"));
  assert(Array.isArray(cases), "Expected an array of trigger queries");
  const seen = new Set();
  for (const { query, should_trigger } of cases) {
    assert(typeof query === "string" && query.trim(), "Empty trigger query");
    assert.equal(typeof should_trigger, "boolean", "Missing boolean should_trigger");
    const key = query.trim().toLowerCase().replace(/\s+/g, " ");
    assert(!seen.has(key), `Duplicate trigger query: ${query}`);
    assert(!key.includes(`$${name}`), "Trigger queries must not force skill selection");
    seen.add(key);
  }
  for (const label of [true, false]) {
    assert(cases.filter(c => c.should_trigger === label).length >= 10,
      `${name} needs at least 10 trigger cases with should_trigger=${label}`);
  }
  return cases;
}

export function routingKey(skills, cases) {
  return digest(skills, cases, ...["codex", "routing"].map(file => readFileSync(`scripts/${file}.mjs`, "utf8")));
}

export async function measureRoutes(skills, cases, capture) {
  const key = routingKey(skills, cases);
  const results = await repeat(cases, async ({ query }, index, attempt) => {
    const label = `trigger-${index + 1}-${attempt}`;
    return capture(label, digest(key, query), () => route(skills, query));
  });
  return { key, results };
}
