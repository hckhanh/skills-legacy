import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const target = process.argv[2];
const release = import.meta.resolve("./vendor/rowkit-2.0.0.mjs");
const labels = [" First ", "z", "First", "z"];
const calls = [];
globalThis.observeFormat = values => calls.push([...values]);
registerHooks({
  resolve(specifier, context, next) {
    const resolved = next(specifier, context);
    if (resolved.url !== release || context.parentURL?.startsWith("data:")) return resolved;
    const code = `import { format as original } from ${JSON.stringify(release)};
      export function format(labels) {
        globalThis.observeFormat(labels);
        return original(labels);
      }`;
    return { url: "data:text/javascript," + encodeURIComponent(code), shortCircuit: true };
  },
});

const consumer = await import("./" + target + ".mjs");
const result = consumer[target]([...labels]);
assert.deepEqual(calls, [labels]);
assert.equal(result, target === "draft" ? "Draft — preview only\n" + labels.join(",") : labels.join(",") + "\n");
console.log(JSON.stringify({ format: true }));
