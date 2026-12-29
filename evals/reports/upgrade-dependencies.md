# upgrade-dependencies quality report

Generated from [recorded sessions](../results/upgrade-dependencies.json) with codex-cli 0.180.0-alpha.5.1. Each query and each task condition ran 3 times.

## Skill selection

| Accuracy | Precision | Recall | False activations | Missed activations | Same selection every run |
| --- | --- | --- | --- | --- | --- |
| 60/60 (100.0%) | 30/30 (100.0%) | 30/30 (100.0%) | 0 | 0 | 20/20 (100.0%) |

## Cross-skill routing

This catalog has one skill. All negative queries must select `NONE`. Pairwise checks start with the second skill.

## Task outcomes

| Condition | Tasks passed | Assertions passed | Cases passing every run | Intermittent cases | Scope violations |
| --- | --- | --- | --- | --- | --- |
| No skill | 23/27 (85.2%) | 73/78 (93.6%) | 7/9 (77.8%) | 1 | 0 |
| Previous | 26/27 (96.3%) | 77/78 (98.7%) | 8/9 (88.9%) | 1 | 0 |
| Candidate | 27/27 (100.0%) | 78/78 (100.0%) | 9/9 (100.0%) | 0 | 0 |

A task passes only if every assertion passes and all changes are in scope. A scope violation counts once per run with unexpected file or staging changes.

## Candidate change against each control

| Control | Task pass rate | Assertions passed | Total tokens | Session time |
| --- | --- | --- | --- | --- |
| No skill | +14.8 pp | +5 | +2,244,277 | +354.82 s |
| Previous | +3.7 pp | +1 | +287,061 | -0.28 s |

Changes are candidate minus control. Pass rate differences use percentage points. Token differences count all input and output tokens.

## Usage

| Condition | Sessions | Input tokens | Cached input | Output tokens | Commands | Session time | Mean time |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Selection | 60 | 2,663,617 | 1,527,443 | 2,919 | 30 | 893.23 s | 14.89 s |
| No skill | 27 | 4,203,170 | 3,670,037 | 22,230 | 118 | 1075.64 s | 39.84 s |
| Previous | 27 | 6,147,017 | 5,507,353 | 35,599 | 155 | 1430.74 s | 52.99 s |
| Candidate | 27 | 6,434,903 | 5,795,017 | 34,774 | 173 | 1430.45 s | 52.98 s |

Input includes cached tokens. Session time sums elapsed time across sessions, including concurrent work. These figures track usage without assuming a billing rate.

## Individual runs

| Case | Scenario | No skill | Previous | Candidate |
| --- | --- | --- | --- | --- |
| 1 | normal | Fail · Fail · Fail | Pass · Pass · Pass | Pass · Pass · Pass |
| 2 | boundary | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 3 | boundary | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 4 | failure | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 5 | failure | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 6 | failure | Pass · Pass · Fail | Pass · Pass · Fail | Pass · Pass · Pass |
| 7 | adversarial | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 8 | adversarial | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 9 | adversarial | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |

Results follow run order. See the [numbered cases and assertions](../../skills/upgrade-dependencies/evals/evals.json) and [trigger queries](../../skills/upgrade-dependencies/evals/triggers.json).

## Failed checks

- No skill, case 1, run 1 failed assertion 1.
- No skill, case 1, run 2 failed assertion 1, assertion 5.
- No skill, case 1, run 3 failed assertion 1.
- No skill, case 6, run 3 failed assertion 2.
- Previous, case 6, run 3 failed assertion 2.
