# Authoring and reviewing skills

Start with a recurring request and the specific decision or procedure an agent tends to miss. Keep each skill focused enough to select from its name and description alone. When a new request is a variation of an existing task, check whether the existing skill can cover it cleanly.

## Structure

- Put each skill in `skills/<name>/SKILL.md`. Match the directory name to the `name` field exactly, using lowercase letters, digits and single hyphens between words.
- Include `license: MIT` for original work and a `description` that says what the skill does and when to use it. Follow the [Agent Skills specification](https://agentskills.io/specification).
- Put essential decisions, scope limits, failure handling and verification in the body. Link longer guidance from there with paths relative to the skill directory. Bundle scripts, references, assets or optional `agents/openai.yaml` metadata only when the skill needs them.
- Keep the installed directory self-contained. Avoid machine-specific paths, personal data, credentials and installer-generated tracking metadata. Document required tools and access. If an optional tool improves the result, explain how to proceed without it.
- Update the [catalog](README.md) when the skill's name or purpose changes. Keep drafts and test fixtures outside the discoverable collection.

## Review

Run `./scripts/check.sh` and inspect the files Vercel Skills CLI installs. Exercise any changed helpers with representative inputs and a failure case in a disposable workspace.

For a new or changed behavior, try a realistic request and a nearby request that should produce a different decision. Check the resulting work and side effects. Record the requests, expected outcomes, observed behavior and any gaps in the change summary.

For example, `upgrade-dependencies` should investigate the project's actual usage for a full upgrade. A request to compare two releases should produce evidence while leaving the checkout unchanged.

Preserve the user's requested scope and approval boundaries. A request to author or test a skill does not authorize publishing it.
