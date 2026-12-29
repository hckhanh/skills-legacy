import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { triggers } from "./routing.mjs";

// Ignore punctuation, casing and spacing, but retain word order. For example,
// converting Markdown to HTML and converting HTML to Markdown are distinct.
function words(text) {
  return text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+[+#]*/gu) ?? [];
}

function normalized(text) {
  const key = words(text).join(" ");
  assert(key, "Expected meaningful text in routing definitions");
  return key;
}

export function expectedSkill(name, query) {
  return query.expected_skill ?? (query.should_trigger ? name : "NONE");
}

// Shared vocabulary is useful review evidence. Only identical descriptions,
// conflicting ownership and missing or failing boundary tests block a pair.
const common = new Set("a an and are as at by for from in is it of on or the this to use when with".split(" "));

export function checkConflicts(skills, read = triggers) {
  const names = new Set(skills.map(skill => skill.name));
  const descriptions = new Map();
  const owners = new Map();
  const plans = new Map();
  for (const { name, description } of skills) {
    const key = normalized(description).replace(/^use (?:this skill )?to /, "");
    const duplicate = descriptions.get(key);
    assert(!duplicate, `Conflicting descriptions for ${duplicate} and ${name}. Distinguish their responsibilities.`);
    descriptions.set(key, name);
    const queries = read(name);
    const targets = new Map();
    const terms = new Set(words(description).filter(word => !common.has(word)));
    for (const [i, item] of queries.entries()) {
      const label = `${name} trigger ${i + 1}`;
      const request = normalized(item.query);
      const text = item.query.normalize("NFKC").toLowerCase();
      assert(!skills.some(s => text.includes("$" + s.name) || (s.name.includes("-") && text.includes(s.name))),
        `${label} cannot invoke a skill`);
      const target = expectedSkill(name, item);
      assert(item.expected_skill !== null && (target === "NONE" || names.has(target)),
        `${label} has unknown expected_skill ${item.expected_skill}`);
      assert.equal(target === name, item.should_trigger, `${label} contradicts should_trigger`);
      const other = owners.get(request);
      assert(!other || other.name !== name, `${label} repeats the same request as ${other?.label}`);
      assert(!other || other.target === target,
        `${label} expects ${target}, but ${other?.label} expects ${other?.target} for "${item.query}"`);
      owners.set(request, { name, label, target });
      if (!targets.has(target)) targets.set(target, []);
      targets.get(target).push(i);
    }
    plans.set(name, { queries, targets, terms, rivals: [] });
  }

  const missing = [];
  for (const [name, plan] of plans) {
    for (const [peer, other] of plans) {
      if (peer === name) continue;
      const shared = [...plan.terms].filter(t => other.terms.has(t)).sort();
      const indexes = plan.targets.get(peer);
      if (!indexes) {
        const hint = shared.length ? ` (shared terms: ${shared.join(", ")})` : "";
        missing.push(`${name} needs a negative trigger with expected_skill "${peer}"${hint}`);
      } else {
        plan.rivals.push({ peer, shared, indexes });
      }
    }
  }
  assert(!missing.length, missing.join("\n"));
  return plans;
}

// Make renames explicit even in an unstaged checkout. Keep the chain so an
// older pull request base can be compared across more than one rename.
export function readRenames(path = "evals/renames.json") {
  if (!existsSync(path)) return new Map();
  const data = JSON.parse(readFileSync(path, "utf8"));
  assert(data && typeof data === "object" && !Array.isArray(data), "Expected a rename mapping");
  const renames = new Map(Object.entries(data));
  const valid = value => typeof value === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value);
  assert.equal(new Set(renames.values()).size, renames.size, "Two skills cannot rename to the same skill");
  for (const [from, to] of renames) {
    assert(valid(from) && valid(to), "Invalid skill rename");
    currentName(from, renames);
  }
  return renames;
}

export function currentName(name, renames) {
  const seen = new Set();
  while (renames.has(name)) {
    assert(!seen.has(name), "Circular skill rename");
    seen.add(name);
    name = renames.get(name);
  }
  return name;
}

export function preserveRoutes(plans, prior, renames = new Map()) {
  const owners = new Set([...prior.keys()].map(name => currentName(name, renames)));
  assert.equal(owners.size, prior.size, "Cannot rename over an existing skill");
  const added = new Set([...plans.keys()].filter(name => !owners.has(name)));
  for (const [original, old] of prior) {
    const name = currentName(original, renames);
    if (name !== original) assert(plans.has(name) && !plans.has(original), "Invalid rename for " + original);
    if (!plans.has(name)) continue;
    const current = new Map(plans.get(name).queries.map(q => [q.query, q]));
    for (const item of old) {
      const next = current.get(item.query);
      const target = next && expectedSkill(name, next);
      const previous = currentName(expectedSkill(original, item), renames);
      // A new skill can take an unassigned near miss only by explicitly
      // claiming it. Existing owners and explicit NONE labels stay protected.
      const newOwner = !item.should_trigger && item.expected_skill === undefined && added.has(target);
      assert(next && next.should_trigger === item.should_trigger && (target === previous || newOwner),
        `Catalog update changed ${name}'s route for "${item.query}" (expected ${previous})`);
    }
  }
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

export function checkHistory(plans, base = process.env.SKILLS_BASE_SHA) {
  const renames = readRenames();
  for (const from of renames.keys()) {
    assert(!plans.has(from) && plans.has(currentName(from, renames)), "Invalid rename for " + from);
  }
  const refs = new Set(git("rev-list", "--parents", "-n", "1", "HEAD").split(" ").slice(0, 2));
  if (base && !/^0+$/.test(base)) {
    assert(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(base), "Invalid comparison commit");
    refs.add(base);
  }
  for (const ref of refs) {
    const paths = git("ls-tree", "-r", "--name-only", ref, "--", "skills").split("\n");
    const names = paths.filter(p => /^skills\/[^/]+\/SKILL\.md$/.test(p)).map(p => p.split("/")[1]);
    if ([...plans.keys()].every(name => names.includes(name))) continue;
    const prior = new Map();
    for (const name of names) {
      const path = `skills/${name}/evals/triggers.json`;
      prior.set(name, paths.includes(path) ? JSON.parse(git("show", ref + ":" + path)) : []);
    }
    preserveRoutes(plans, prior, renames);
  }
}
