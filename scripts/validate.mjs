import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { basename, dirname, normalize } from "node:path";
import { parse } from "yaml";

// Skills CLI can skip invalid entries or normalize their names during installation.
function validate(file) {
  const source = readFileSync(file, "utf8").replaceAll("\r\n", "\n");
  const match = source.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  assert(match, "Expected YAML frontmatter delimited by ---");
  const body = source.slice(match[0].length);
  assert(body.trim(), "Skill has no instructions");

  const { name, description, license, metadata = {}, "allowed-tools": tools } = parse(match[1]);
  assert.equal(name, basename(dirname(file)), "Skill name must match the directory name");
  assert(name.length <= 64 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name), "Invalid skill name");
  assert(typeof description === "string" && description.trim(), "Missing description");
  assert(tools === undefined || typeof tools === "string", "allowed-tools must be a string");
  assert(metadata && typeof metadata === "object" && !Array.isArray(metadata), "Expected a metadata mapping");
  for (const key of Object.keys(metadata)) {
    assert(!key.startsWith("github-") && key !== "local-path", `Remove installer metadata ${key}`);
  }

  assert(license === undefined || typeof license === "string", "License must be a string");
  if (!license) console.warn(`${file}: missing recommended license`);
  if (Buffer.byteLength(description) > 1024) console.warn(`${file}: description exceeds 1024 bytes`);
  if (body.split("\n").length > 500) console.warn(`${file}: instructions exceed 500 lines`);
}

const skills = new Set(process.argv.slice(2).map(normalize));
for (const file of globSync("**/SKILL.md")) {
  if (!skills.has(file)) {
    console.error(`${file}: expected skills/<name>/SKILL.md`);
    process.exitCode = 1;
  }
}

for (const file of skills) {
  try {
    validate(file);
  } catch (error) {
    console.error(`${file}: ${error.message}`);
    process.exitCode = 1;
  }
}
