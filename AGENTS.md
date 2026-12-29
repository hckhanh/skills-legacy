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
- Test both the response and the resulting state. Use harmless local stand-ins for external actions. Use `staged_files` to stage a subset of the inputs before the session when testing preservation of uncommitted work. A change to the project's Git index fails the candidate.
- List the exact project paths the agent may change in `allowed_changes`. Omit it or use `[]` for read-only tasks. An added, changed or deleted file outside the list fails the candidate. Changing existing file or directory permissions also fails, even on a path listed for content edits. Only new parent directories needed for allowed files may be created. The runner also checks the surrounding workspace, including hidden paths, the supplied skill and Git state.
- Update the cases when behavior changes. Add a regression case when a real failure reveals a gap.

Every skill must also meet these requirements.

1. **Selection.** Write `skills/<name>/evals/triggers.json` with at least ten requests that should select the skill and ten plausible near misses that should not. Use distinct, natural `query` strings and a boolean `should_trigger`. Never name the intended skill or tell the agent which to select. Include nearby tasks that share vocabulary but need a different workflow.
2. **Automated assertions.** Provide `evals/graders/<name>.mjs`. Export a synchronous `grade({ id, files, changes, answer, indexChanged, outside, directoryChanges })` returning one boolean per assertion in order. The file maps contain buffers keyed by project-relative path. A deletion is `null`. The `outside` array lists changed paths outside the task. The `directoryChanges` map records permissions before and after each directory change, including the task root (`.`). A missing directory has mode `null`. Exercise the output, check scope and verify each important behavior against the original inputs. Keep tests and grading logic outside the agent's workspace. Provide [negative tests](README.md#test-the-grader) in `evals/graders/<name>.negative.json` for every case. Include plausible answers that use the right vocabulary but reverse the facts.
3. **Comparison.** Run [the benchmark](README.md#run-the-benchmark) and include the generated `evals/results/<name>.json`. Each case needs independent runs without a skill, with the preceding version, and with the candidate. A supplied skill must be read in full as the first standalone command before inspecting or editing the project. Use a complete Git checkout and [compare against the PR base](README.md#choose-the-previous-version). For a new skill, save its first working draft as `evals/baselines/<name>.md` before refining it so the comparison survives a squash merge. Use the same supporting files for both first drafts. Never substitute the candidate for a missing baseline.
4. **Consistency.** Run every trigger three times and every task three times per condition. Keep all individual results. Every trigger and every candidate assertion must pass on all three runs. A majority vote cannot override a failure. Investigate intermittent results and preserve the evidence. Only incomplete sessions may be retried. A completed turn that fails a skill-read check is a blocking failure, including in either control.
5. **Quality and cost report.** Include the generated `evals/reports/<name>.md`. Review precision, recall, task and assertion pass rates, consistency, scope violations, gains against both controls, token overhead and elapsed time. Keep timing and usage measurements comparable across revisions. Establish a measured baseline before proposing any cost limits.
6. **Cross-skill routing.** Check the entire catalog. Every pair of skills needs two distinct boundary requests, one in each direction. In each skill's `triggers.json`, include a realistic near miss with `should_trigger: false` and `expected_skill` set to the other skill's name. Choose prompts where both descriptions sound relevant but one action clearly decides which skill should run. These cases count toward the ten negatives. All three runs must select the exact target. See the [routing examples](README.md#cross-skill-routing).

Positive queries must select their own skill. A negative query without an explicit target must return `NONE`. Set `expected_skill` to `NONE` explicitly for requests that should stay outside the collection as it grows. Reject duplicate descriptions and conflicting targets for the same normalized request. Review shared description terms in each report and clarify responsibilities where needed.

When adding a skill, preserve existing requests, their positive or negative labels and their assigned targets. A previously unassigned negative can name a newly added skill explicitly. Refresh routing evidence for the full catalog after adding or renaming a skill or editing a description. Never discard a failing query to resolve a conflict.

For a rename, record the old and new names in `evals/renames.json`, update every reference and keep the former requests in the renamed skill's suite. Preserve earlier mappings for multi-step renames. Do not merge owners or change which workflow handles a request.

## Review

Run `./scripts/check.sh` and inspect the files Vercel Skills CLI installs. Exercise any changed helpers with representative inputs and a failure case in a disposable workspace. If a catalog change affects routing across skills, refresh all affected results. All trigger labels and candidate assertions must pass. Preserve failures in the two controls for comparison.

For a new or changed behavior, run the skill's cases in separate fresh sessions using the [eval instructions](README.md#run-an-eval). Give the agent only the prepared prompt, skill and inputs. Grade each assertion against the response, file changes and command results. Review relevance, accuracy, omissions and cost across the three runs. Record the requests, expected outcomes, observed behavior and any gaps in the change summary. Inspect the generated evidence for sensitive data before committing it.

For example, `upgrade-dependencies` should investigate the project's actual usage for a full upgrade. A request to compare two releases should produce evidence while leaving the checkout unchanged.

Preserve the user's requested scope and approval boundaries. A request to author or test a skill does not authorize publishing it.
