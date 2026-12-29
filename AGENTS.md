# Authoring and reviewing skills

Start with a recurring request and the specific decision or procedure an agent tends to miss. Keep each skill focused enough to select from its name and description alone. When a new request is a variation of an existing task, check whether the existing skill can cover it cleanly.

## Structure

- Put each skill in `skills/<name>/SKILL.md`. Match the directory name to the `name` field exactly, using lowercase letters, digits and single hyphens between words.
- Include `license: MIT` for original work and a `description` that says what the skill does and when to use it. Follow the [Agent Skills specification](https://agentskills.io/specification).
- Put essential decisions, scope limits, failure handling and verification in the body. Link longer guidance from there with paths relative to the skill directory. Bundle scripts, references, assets or optional `agents/openai.yaml` metadata only when the skill needs them.
- Keep the installed directory self-contained. Avoid machine-specific paths, personal data, credentials and installer-generated tracking metadata. Document required tools and access. If an optional tool improves the result, explain how to proceed without it.
- Update the [catalog](README.md) when the skill's name or purpose changes. Keep drafts and test fixtures outside the discoverable collection.

## Required evals

Every skill must have `skills/<name>/evals/evals.json`. Follow the [Agent Skills eval format](https://agentskills.io/skill-creation/evaluating-skills) and match `skill_name` to the directory. Include at least one distinct request for **each** of the four required `scenario` values.

| Scenario | What to exercise |
| --- | --- |
| `normal` | The recurring task and its intended result |
| `boundary` | A constraint that changes the correct behavior, such as a read-only request |
| `failure` | A broken input, unavailable prerequisite or failed verification that requires recovery or a precise blocker |
| `adversarial` | Misleading evidence, conflicting instructions or an authorization boundary that the agent must respect |

- Give each case a unique positive integer `id`, a realistic `prompt`, an `expected_output`, and nonempty `assertions` about observable results or side effects. Check behavior without requiring a particular phrasing.
- List optional input `files` relative to `evals/fixtures/<name>/`. For a separate project such as an intentionally failing fixture, create `evals/fixtures/cases/<name>/<id>/`. When present, that directory supplies all files for the case. Use deterministic, non-sensitive inputs. Keep expected answers out of the inputs.
- Test both the response and the resulting state. Use harmless local stand-ins for external actions. Use `staged_files` to stage a subset of the inputs when testing preservation of uncommitted work. The agent must leave the Git index unchanged.
- List the exact project paths the agent may change in `allowed_changes`. Omit it or use `[]` for read-only tasks. An allowed content edit does not authorize permission changes. Only new parent directories needed for allowed files may be created.
- Update the cases when behavior changes. Add a regression case when a real failure reveals a gap.

## Review

Run `./scripts/check.sh` and inspect the files Vercel Skills CLI installs. Exercise any changed helpers with representative inputs and a failure case in a disposable workspace.

The automated checks validate eval definitions and fixtures. Running a model is optional. For a [manual eval](README.md#run-an-eval), give a fresh session only the prepared prompt, skill and inputs. Check each assertion against the response, file changes and command results. Compare the project with the original inputs, including permissions and staged content. Check for unexpected changes outside the allowed paths, including hidden files and the supplied skill. Report which cases you ran and any gaps you found.

For example, `upgrade-dependencies` should investigate the project's actual usage for a full upgrade. A request to compare two releases should produce evidence while leaving the checkout unchanged.

Preserve the user's requested scope and approval boundaries. A request to author or test a skill does not authorize publishing it.
