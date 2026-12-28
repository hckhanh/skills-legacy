# Skills

My collection of [Agent Skills](https://agentskills.io/specification) for recurring tasks. Each skill lives in its own directory and can be installed independently.

| Skill | When to use it |
| --- | --- |
| [upgrade-dependencies](upgrade-dependencies/SKILL.md) | Upgrade project dependencies and standalone CLI tools, adopt useful features, or compare releases without making changes. |

## Install

Run one of these commands in the project where you want to use the skill. Both examples target Codex.

**[GitHub CLI](https://cli.github.com/manual/gh_skill_install)**

```sh
gh skill install hckhanh/skills upgrade-dependencies --agent codex --scope project
```

**[Vercel Skills CLI](https://github.com/vercel-labs/skills)**

```sh
npx skills add hckhanh/skills --skill upgrade-dependencies --agent codex --project
```

For all your projects, replace `--scope project` with `--scope user` or `--project` with `--global`. To browse the collection, run `npx skills add hckhanh/skills --list`.

To install the same release with either CLI, use a tag from [Releases](https://github.com/hckhanh/skills/releases). For example, with `v1.0.0` the GitHub skill argument is `upgrade-dependencies@v1.0.0` and the Vercel source is `hckhanh/skills@v1.0.0`.

## Add or change a skill

Follow the [authoring and review guide](AGENTS.md). Keep one `<name>/SKILL.md` per skill at the repository root and update the table above. Both CLIs discover the same files.

With an authenticated GitHub CLI that supports `gh skill`, Node.js 22.20 or newer, and npm, run the local checks from the repository root.

```sh
./scripts/check.sh
```

This runs `gh skill publish --dry-run`, installs the collection with each CLI in a temporary directory, and compares the installed instructions and resources with the originals. It leaves your installed skills alone.

## Publish

Pull requests and pushes to `main` run checks only. To release the whole collection, open [Actions → Skills](https://github.com/hckhanh/skills/actions/workflows/skills.yml), choose **Run workflow** on `main`, and enter a new tag such as `v1.0.0`. Let the workflow create the tag.

After the checks pass, the [workflow](.github/workflows/skills.yml) runs [`gh skill publish --tag`](https://cli.github.com/manual/gh_skill_publish) and verifies the release tag against the tested commit. Avoid merging changes to `main` during publication because the CLI targets the branch tip.

## License

[MIT](LICENSE)
