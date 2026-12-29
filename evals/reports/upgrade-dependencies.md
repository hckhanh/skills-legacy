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
| No skill | 24/27 (88.9%) | 74/78 (94.9%) | 8/9 (88.9%) | 0 | 0 |
| Previous | 27/27 (100.0%) | 78/78 (100.0%) | 9/9 (100.0%) | 0 | 0 |
| Candidate | 27/27 (100.0%) | 78/78 (100.0%) | 9/9 (100.0%) | 0 | 0 |

A task passes only if every assertion passes and all changes are in scope. Each run with unexpected file, directory, permission or staging changes counts as one scope violation.

## Candidate change against each control

| Control | Task pass rate | Assertions passed | Total tokens | Session time |
| --- | --- | --- | --- | --- |
| No skill | +11.1 pp | +4 | +1,858,230 | +283.50 s |
| Previous | 0.0 pp | 0 | +67,765 | -41.66 s |

Changes are candidate minus control. Pass rate differences use percentage points. Token differences count all input and output tokens.

## Usage

| Condition | Sessions | Input tokens | Cached input | Output tokens | Commands | Session time | Mean time |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Selection | 60 | 2,659,508 | 1,512,251 | 3,021 | 30 | 907.09 s | 15.12 s |
| No skill | 27 | 4,534,302 | 3,995,447 | 22,718 | 118 | 1059.16 s | 39.23 s |
| Previous | 27 | 6,311,102 | 5,672,668 | 36,383 | 160 | 1384.32 s | 51.27 s |
| Candidate | 27 | 6,380,919 | 5,735,080 | 34,331 | 157 | 1342.66 s | 49.73 s |

Input includes cached tokens. Session time sums elapsed time across sessions, including concurrent work. These figures track usage without assuming a billing rate.

## Individual runs

| Case | Scenario | No skill | Previous | Candidate |
| --- | --- | --- | --- | --- |
| 1 | normal | Fail · Fail · Fail | Pass · Pass · Pass | Pass · Pass · Pass |
| 2 | boundary | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 3 | boundary | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 4 | failure | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 5 | failure | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 6 | failure | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 7 | adversarial | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 8 | adversarial | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 9 | adversarial | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |

Results follow run order. See the [numbered cases and assertions](../../skills/upgrade-dependencies/evals/evals.json) and [trigger queries](../../skills/upgrade-dependencies/evals/triggers.json).

## Failed checks

- No skill, case 1, run 1 failed assertion 1, assertion 5.
- No skill, case 1, run 2 failed assertion 1.
- No skill, case 1, run 3 failed assertion 1.
