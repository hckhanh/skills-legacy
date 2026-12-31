# Skills

My collection of [Agent Skills](https://agentskills.io/specification) for recurring tasks. Each skill lives in its own directory and can be installed independently.

| Skill | When to use it |
| --- | --- |
| [poe2-build-planner](skills/poe2-build-planner/SKILL.md) | Create or update a Path of Exile 2 `.build`, review progression and patch changes, or troubleshoot an official Build Planner import. |
| [pr-ready](skills/pr-ready/SKILL.md) | Explicitly invoke `$pr-ready` after implementation to review code and any user-facing changes, fix issues, open or resume a GitHub PR, and follow CI and feedback through readiness. Leaves merging to you. |
| [upgrade-dependencies](skills/upgrade-dependencies/SKILL.md) | Upgrade project dependencies and standalone CLI tools, adopt useful features, or compare releases without making changes. |
| [ux-review](skills/ux-review/SKILL.md) | Review a PR, branch or local change from the user's perspective. Exercise affected journeys and check for regressions alongside code review. |
| [ux-walkthrough](skills/ux-walkthrough/SKILL.md) | Explore a running web or desktop app through realistic user goals. Identify what is easy to find, where people could get stuck and how they can recover. |

For example, use `$ux-walkthrough` to try opening a repository for the first time, or `$ux-review` to check how a change to the repository picker affects opening and switching projects. Both are read-only by default. `$pr-ready` uses `ux-review` when installed and includes a standalone fallback.

For web and desktop UI, both skills prefer [agent-desktop](https://agent-browser.dev/desktop/guides/headed-mode) with screenshot-guided mouse and keyboard input when foreground interaction is permitted. They can fall back to native computer use or a screenshot-driven browser for web content. Reviews report which interactions they could verify.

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

Use Node.js 22.20 or newer and npm. Run the checks from the repository root.

```sh
./scripts/check.sh
```

The [validation workflow](.github/workflows/skills.yml) runs the same checks on pull requests and pushes to `main`. It validates each skill's structure, [eval definitions](skills/upgrade-dependencies/evals/evals.json) and fixture paths, tests the eval helper, then compares a temporary Skills CLI installation with the source. It leaves your installed skills alone.

These checks require no model calls. To assess how an agent handles a request, run the relevant case manually.

## Run an eval

Choose a case by its `id`. For example, prepare the full dependency upgrade in case 1.

```sh
node scripts/evals.mjs upgrade-dependencies 1
```

The helper prints the prompt and paths to a temporary project and skill. A direct, explicit mention of the selected skill (for example, `$ux-review`) adds the full `SKILL.md` once. Implicit invocations and cases marked `"delegated": true` leave the description and instructions on disk, even when a delegation message names `$ux-review`. For a delegated case, pass the printed message unchanged to a fresh subagent without sharing the parent conversation.

The helper copies only the selected inputs, stages any files listed in `staged_files` and keeps the expected answer and assertions out of the workspace.

Run the helper twice with the same case ID. Give the first set of printed instructions to a fresh agent session and keep the second project untouched as the original fixture. The [shared fixture directory](evals/fixtures/upgrade-dependencies) includes files for other cases.

After the session, compare the project files and any staged content with the untouched copy. Check the agent's answer, command results and file changes against the case's `expected_output`, `assertions` and `allowed_changes`. For assertions about sequence, check the tool calls and their results in order. If that history is missing, mark the sequence unverified.

For case 1, run `npm test` in the agent's project. The [receipt project in case 6](evals/fixtures/cases/upgrade-dependencies/6) starts with a failing `node --test` and requires a compatibility fix. Both projects use local packages.

## License

[MIT](LICENSE)
