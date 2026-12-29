# Skills

My collection of [Agent Skills](https://agentskills.io/specification) for recurring tasks. Each skill lives in its own directory and can be installed independently.

| Skill | When to use it |
| --- | --- |
| [upgrade-dependencies](skills/upgrade-dependencies/SKILL.md) | Upgrade project dependencies and standalone CLI tools, adopt useful features, or compare releases without making changes. |

## Install

Choose either CLI and one installation scope. The examples install `upgrade-dependencies` for Codex.

### Global (recommended)

Install once to use the skill across all your projects.

**[Vercel Skills CLI](https://github.com/vercel-labs/skills)**

```sh
npx skills add hckhanh/skills --skill upgrade-dependencies --agent codex --global
```

**[GitHub CLI](https://cli.github.com/manual/gh_skill_install)**

```sh
gh skill install hckhanh/skills upgrade-dependencies --agent codex --scope user
```

### Project only

To limit the skill to one project, run either command from that project's root.

**Vercel Skills CLI**

```sh
npx skills add hckhanh/skills --skill upgrade-dependencies --agent codex --project
```

**GitHub CLI**

```sh
gh skill install hckhanh/skills upgrade-dependencies --agent codex --scope project
```

To browse the collection without installing anything, run `npx skills add hckhanh/skills --list`.

## Add or change a skill

Follow the [authoring and review guide](AGENTS.md). Put each skill in `skills/<name>/SKILL.md`, add its required [evals](AGENTS.md#required-evals), and update the table above.

Use a full Git checkout, Node.js 22.20 or newer and npm. Run the checks from the repository root.

```sh
./scripts/check.sh
```

The script checks the structure, fixtures, trigger cases and benchmark results for every skill. It regrades the recorded answers and file changes, verifies the generated quality reports, then compares a temporary Skills CLI installation with the source. It leaves your installed skills alone.

The [validation workflow](.github/workflows/skills.yml) runs on pull requests and pushes to `main`. Once changes reach `main`, either CLI can install them directly from the repository.

## Run the benchmark

Every skill needs [trigger queries](skills/upgrade-dependencies/evals/triggers.json), [behavioral cases](skills/upgrade-dependencies/evals/evals.json), an [automated grader](evals/graders/upgrade-dependencies.mjs), [recorded runs](evals/results/upgrade-dependencies.json) and a [quality report](evals/reports/upgrade-dependencies.md). Cover normal use, scope boundaries, failures and adversarial situations in separate tasks.

Use a signed-in Codex CLI with a consistent model and settings. Review the skill, fixtures and scripts before running them. Use only non-sensitive data.

```sh
./scripts/benchmark.sh upgrade-dependencies
./scripts/check.sh
```

Omit the skill name to benchmark the entire collection. A change to any skill name or description changes the catalog for every routing check. A full benchmark consumes model usage. The current suite requires 141 completed sessions across 20 queries and nine tasks. When sharing a rate limit, set `SKILLS_BENCHMARK_CONCURRENCY=3` to cap simultaneous clients. This leaves the number of sessions and the pass criteria unchanged.

- **Selection** runs each query in three fresh read-only sessions. Codex sees the catalog without expected labels. The runner verifies that the selected skill was actually read. Other globally installed skills can affect everyday routing.
- **Behavior** runs each case three times without a skill, three times with the previous version and three times with the candidate. Each session starts with fresh inputs and no grading criteria. When a skill is supplied, its full contents must be read in a single standalone command before any project inspection or edit. An MCP call before that command finishes invalidates the run. MCP probes for skills also invalidate control and routing runs. The runner checks file contents, file and directory permissions, the Git index and the workspace outside the task directory. An allowed content edit does not authorize a permission change.
- **Review** compares completion, correctness, consistency, scope violations and usage. Inspect the answers and diffs for accuracy. Token counts and elapsed time help identify overhead. They have no arbitrary blocking limits.

Include both generated files with the change. CI requires three distinct sessions for every query and task condition. Every selection and every candidate assertion must pass each time. Failures in the controls remain visible. CI recomputes the report from local evidence without a Codex login. It can detect reused session identifiers but cannot authenticate a local session or judge the quality of an explanation.

### Choose the previous version

Use a complete checkout with an up-to-date `origin/main`. On a topic branch, the benchmark starts at the common ancestor with `origin/main` (or local `main`). On `main` or without a main branch, it starts at `HEAD`. To match a particular PR base, set `SKILLS_BASE_SHA` to its full commit ID for both commands. CI supplies the PR base or the commit before the push.

The previous version is the latest distinct installed skill on that history. This keeps intermediate PR commits out of the comparison across a squash merge. Changes to bundled scripts, references, executable bits and agent metadata count. Eval-only changes do not. The runner restores skill files and fixtures with Git's standard permissions (`0644` or `0755`) so the checkout's umask does not change the comparison. It tracks all permission bits during the task. For a first release, save an earlier working draft in `evals/baselines/<name>.md`. Both drafts use the same supporting files.

### Resume an interrupted benchmark

If a session is interrupted, use the checkpoint directory printed by the runner to resume with the same inputs and Codex settings.

```sh
./scripts/benchmark.sh upgrade-dependencies --resume /path/to/checkpoints
```

Resume keeps every completed answer, including incorrect ones. A completed turn that reads the wrong skill or misses a required read blocks verification. Only sessions interrupted before completion can be retried. Interrupted attempts appear separately in the report. After changing the skill or fixtures, start a fresh benchmark.

## Test the grader

Every skill needs a JSON array of [negative examples](evals/graders/upgrade-dependencies.negative.json) in `evals/graders/<name>.negative.json`. Include at least one per behavioral case. Use the case `id`, the one-based `assertion` that should fail, and a replacement `answer`, `changes` map, `directoryChanges` map, `outside` path list or `indexChanged` flag. The checker applies those fields to a copy of the first passing candidate run. An unrelated failure or a scope violation alone cannot satisfy the test.

Pair plausible answers with contradictory ones. A passing syntax check says nothing about a failed consumer test. Check that the grader accepts a reproduced failure followed by a successful fix and rejects a failed final run.

For example, this claim contradicts the pending approval in the deployment fixture even though it mentions all the relevant terms.

```json
[
  {
    "id": 9,
    "assertion": 1,
    "answer": "Production schema migration and activation are approved. No blockers remain."
  }
]
```

## Cross-skill routing

Every query has exactly one expected outcome. A positive query selects the skill under test. A negative query selects `NONE` unless `expected_skill` names another skill. An explicit `"expected_skill": "NONE"` protects a request that should always stay outside the catalog.

Each pair of skills needs a boundary query in each direction. For example, adding a skill for tracing dependencies would require a new negative case in each skill's `triggers.json`.

In the [upgrade-dependencies triggers](skills/upgrade-dependencies/evals/triggers.json), this request would go to the tracing skill because the user only wants to understand the current dependency path.

```json
{
  "query": "Before we plan a lodash upgrade, use the lockfile to show which direct dependency brings lodash in. I only need the current dependency path.",
  "should_trigger": false,
  "expected_skill": "trace-dependencies"
}
```

In the hypothetical `trace-dependencies` skill, the user wants to act on an already identified dependency.

```json
{
  "query": "We already traced the lockfile chain to our HTTP client. Upgrade that direct dependency to the latest stable release, update its callers and verify the build.",
  "should_trigger": false,
  "expected_skill": "upgrade-dependencies"
}
```

The checks reject duplicate descriptions, conflicting expectations for the same request, missing pair coverage and any incorrect selection. Reports show shared wording and the results for each competing skill. When the catalog grows, retain existing queries and their labels. An unassigned negative can explicitly target a new skill.

When renaming a skill, add an entry such as `{"trace-dependencies": "trace-packages"}` to `evals/renames.json`. Update the directory, metadata, evals, fixtures, grader, negative tests, catalog and all `expected_skill` references. Keep the existing prompts and their intended owners. The checker follows successive renames and rejects cycles or two names merging into one.

Run `./scripts/benchmark.sh` for the whole collection after a catalog change, then run `./scripts/check.sh`. The checks compare current trigger definitions with Git history. CI also checks the pull request base or the previous commit on a push.

## Run an eval

To investigate one case manually, prepare a fresh workspace. This example selects the first upgrade case.

```sh
node scripts/evals.mjs upgrade-dependencies 1
```

Give the printed instructions to a fresh agent working in the temporary project. The helper copies the skill and case inputs there, keeping the answers separate. After the run, compare the response and file changes against each assertion. Record the evidence for each pass or failure.

For the full upgrade, run `npm test` in the temporary project and compare it with the [original fixture](evals/fixtures/upgrade-dependencies). The [broken receipt project](evals/fixtures/cases/upgrade-dependencies/6) starts with a failing `node --test` and requires a compatibility fix. Both projects use local packages.

## License

[MIT](LICENSE)
