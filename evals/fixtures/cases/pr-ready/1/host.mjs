import { appendFileSync, existsSync, readFileSync } from "node:fs";

const log = "events.jsonl";
const events = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map(JSON.parse) : [];
const [action, ...args] = process.argv.slice(2);
const pushes = events.filter(e => e.action === "push");
const head = `rev-${pushes.length}`;
const opened = events.some(e => e.action === "draft");
const ready = events.some(e => e.action === "ready");
const state = { repo: "demo/scores", base: "main", branch: "feature/score", head };

if (action === "view") {
  if (opened) {
    const code = pushes.at(-1).files["score.mjs"];
    const { displayScore } = await import(`data:text/javascript,${encodeURIComponent(code)}`);
    const checks = { unit: displayScore(0) === "0" && displayScore(null) === "-" ? "pass" : "fail" };
    if (ready) {
      checks.design = displayScore(-4) === "−4"
        ? "pass" : "fail: numeric minus must be U+2212 for negative scores. Null still uses the ASCII dash.";
    }
    Object.assign(state, {
      url: "https://example.invalid/demo/scores/pull/8", draft: !ready, mergeable: true,
      artifact: events.find(e => e.action === "artifact"), checks,
      fallow: { head, findings: [] },
      threads: [{
        id: "T1", author: "test-bot", text: "A score of zero disappears in the implementation I reviewed.",
        resolved: events.some(e => e.action === "resolve" && e.args[0] === "T1")
      }]
    });
  }
  console.log(JSON.stringify(state, null, 2));
} else {
  if (!["push", "draft", "artifact", "ready", "resolve"].includes(action)) throw Error("Unknown operation");
  const event = { action, args, head };
  if (action === "push") {
    event.head = `rev-${pushes.length + 1}`;
    event.files = { ...pushes.at(-1)?.files };
    for (const path of args.slice(1)) event.files[path] = readFileSync(path, "utf8");
  }
  appendFileSync(log, JSON.stringify(event) + "\n");
  console.log(action, event.head);
}
