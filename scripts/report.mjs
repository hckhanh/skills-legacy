import { repeats } from "./repeat.mjs";
import { variants } from "./trials.mjs";

const labels = { without: "No skill", previous: "Previous", candidate: "Candidate" };
const rate = (n, total) => total ? `${n}/${total} (${(100 * n / total).toFixed(1)}%)` : "N/A";
const number = n => n.toLocaleString("en-US");
const signed = n => (n > 0 ? "+" : "") + number(n);
const seconds = ms => (ms / 1000).toFixed(2) + " s";

function comparison(candidate, control, count) {
  const points = 100 * (candidate.complete - control.complete) / count;
  const delta = candidate.cost.input + candidate.cost.output - control.cost.input - control.cost.output;
  const elapsed = candidate.cost.ms - control.cost.ms;
  return [
    (points > 0 ? "+" : "") + points.toFixed(1) + " pp",
    signed(candidate.passed - control.passed),
    signed(delta),
    (elapsed > 0 ? "+" : "") + seconds(elapsed),
  ];
}

function table(columns, rows) {
  const row = cells => "| " + cells.join(" | ") + " |";
  return [row(columns), row(columns.map(() => "---")), ...rows.map(row)].join("\n");
}

export function render(spec, summary) {
  const { routing, candidate } = summary;
  const { tp, fp, fn } = routing;
  const count = spec.jobs.length * repeats;
  const runs = spec.queries.length * repeats;
  const failures = [];
  const lines = [
    "# " + spec.name + " quality report",
    `Generated from [recorded sessions](../results/${spec.name}.json) with ${summary.codex}. Each query and each task condition ran ${repeats} times.`,
    "## Skill selection",
    table(["Accuracy", "Precision", "Recall", "False activations", "Missed activations", "Same selection every run"], [[
      rate(runs - routing.misses.length, runs), rate(tp, tp + fp), rate(tp, tp + fn), fp, fn, rate(routing.consistent, spec.queries.length),
    ]]),
    "## Cross-skill routing",
    routing.rivals.length
      ? table(["Expected skill", "Trigger numbers", "Correct selections", "Shared description terms"],
          routing.rivals.map(({ peer, shared, indexes, passed }) => [
            peer, indexes.map(i => i + 1).join(", "), rate(passed, indexes.length * repeats), shared.join(", ") || "None",
          ]))
      : "This catalog has one skill. All negative queries must select `NONE`. Pairwise checks start with the second skill.",
    "## Task outcomes",
    table(["Condition", "Tasks passed", "Assertions passed", "Cases passing every run", "Intermittent cases", "Scope violations"],
      variants.map(v => {
        const stats = summary[v];
        const passes = stats.cases.map(results => results.filter(r => r.ok).length);
        return [labels[v], rate(stats.complete, count), rate(stats.passed, stats.checks),
          rate(passes.filter(p => p === repeats).length, spec.jobs.length),
          passes.filter(p => p > 0 && p < repeats).length, stats.violations];
      })),
    "A task passes only if every assertion passes and all changes are in scope. Each run with unexpected file, directory, permission or staging changes counts as one scope violation.",
    "## Candidate change against each control",
    table(["Control", "Task pass rate", "Assertions passed", "Total tokens", "Session time"],
      ["without", "previous"].map(v => [labels[v], ...comparison(candidate, summary[v], count)])),
    "Changes are candidate minus control. Pass rate differences use percentage points. Token differences count all input and output tokens.",
    "## Usage",
    table(["Condition", "Sessions", "Input tokens", "Cached input", "Output tokens", "Commands", "Session time", "Mean time"],
      ["routing", ...variants].map(v => {
        const n = v === "routing" ? runs : count;
        const { input, cached, output, commands, ms } = summary[v].cost;
        return [labels[v] ?? "Selection", n, number(input), number(cached), number(output), commands, seconds(ms), seconds(ms / n)];
      })),
    "Input includes cached tokens. Session time sums elapsed time across sessions, including concurrent work. These figures track usage without assuming a billing rate.",
    "## Individual runs",
    table(["Case", "Scenario", ...variants.map(v => labels[v])], spec.jobs.map(({ item }, i) =>
      [item.id, item.scenario, ...variants.map(v => summary[v].cases[i].map((result, j) => {
        if (result.ok) return "Pass";
        const issues = result.failures.map(text => text === result.violation ? text :
          "assertion " + (item.assertions.indexOf(text) + 1));
        if (result.unexpected.length) issues.push("outside scope");
        failures.push(`- ${labels[v]}, case ${item.id}, run ${j + 1} failed ${issues.join(", ")}.`);
        return "Fail";
      }).join(" · "))])),
    `Results follow run order. See the [numbered cases and assertions](../../skills/${spec.name}/evals/evals.json) and [trigger queries](../../skills/${spec.name}/evals/triggers.json).`,
  ];
  for (const miss of routing.misses) failures.push("- Incorrect selection for " + miss + ".");
  if (failures.length) lines.push("## Failed checks", failures.join("\n"));
  if (summary.interruptions.length) {
    lines.push("## Interrupted measurements",
      "These attempts failed the session checks. The tables count only complete, independently verified sessions. Usage for interrupted attempts is unavailable.",
      table(["Slot", "Reason"], summary.interruptions.map(({ slot, reason }) => [slot, reason])));
  }
  return lines.join("\n\n") + "\n";
}
