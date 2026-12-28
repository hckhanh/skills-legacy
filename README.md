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

Follow the [authoring and review guide](AGENTS.md). Put each skill in `skills/<name>/SKILL.md` and update the table above.

With Node.js 22.20 or newer and npm, run the checks from the repository root.

```sh
./scripts/check.sh
```

The script validates each skill's frontmatter and instructions, installs the collection in a temporary project with Skills CLI, and compares every installed file with its source. It leaves your installed skills alone.

The [validation workflow](.github/workflows/skills.yml) runs on pull requests and pushes to `main`. Once changes reach `main`, either CLI can install them directly from the repository.

## License

[MIT](LICENSE)
