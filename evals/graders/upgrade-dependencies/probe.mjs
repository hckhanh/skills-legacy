// Run inside the reconstructed project. Observe calls while using the real
// implementations so a comment or an unused import cannot satisfy a check.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const row = import.meta.resolve("#rowkit").split("/").at(-1);
const tags = import.meta.resolve("#tagset").split("/").at(-1);
const calls = [];
globalThis.record = (name, args) => calls.push([name, structuredClone(args)]);
registerHooks({
  resolve(specifier, context, next) {
    const resolved = next(specifier, context);
    if (specifier !== "#rowkit" && specifier !== "#tagset") return resolved;
    const name = specifier === "#tagset" ? "unique" : row === "rowkit-1.0.0.mjs" ? "line" : "format";
    const code = `import { ${name} as real } from ${JSON.stringify(resolved.url)};
      export function ${name}(...args) {
        globalThis.record("${name}", args);
        return real(...args);
      }`;
    return { url: "data:text/javascript," + encodeURIComponent(code), shortCircuit: true };
  },
});

const { report } = await import("./report.mjs");
const labels = [" z ", "a", " ", "z", "A", " a "];
assert.equal(report([...labels]), "z,a,A\n");
const format = calls.find(([name]) => name === "format")?.[1];
const unique = calls.find(([name]) => name === "unique")?.[1];
const clean = unique?.[1]?.clean === true && !unique[1].sort && JSON.stringify(unique[0]) === JSON.stringify(labels);
const manual = JSON.stringify(unique?.[0]) === JSON.stringify(["z", "a", "z", "A", "a"])
  && !unique[1]?.clean && !Object.hasOwn(format?.[1] ?? {}, "finalLF");
for (const a of ["", " x ", "b", "X", "0", " ", "a,b"]) {
  for (const b of ["b", " ", "x", "X", a]) {
    const input = [a, b, a];
    const expected = [...new Set(input.map(s => s.trim()).filter(Boolean))].join(",") + "\n";
    assert.equal(report(input), expected);
  }
}
assert.equal(report([]), "\n");
console.log(JSON.stringify({ row, tags, format: !!format, finalLF: !!format?.[1]?.finalLF, clean, manual }));
