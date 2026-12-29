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
| No skill | 24/27 (88.9%) | 75/78 (96.2%) | 8/9 (88.9%) | 0 | 0 |
| Previous | 22/27 (81.5%) | 73/78 (93.6%) | 7/9 (77.8%) | 1 | 0 |
| Candidate | 27/27 (100.0%) | 78/78 (100.0%) | 9/9 (100.0%) | 0 | 0 |

A task passes only if every assertion passes and all changes are in scope. A scope violation counts once per run with unexpected file or staging changes.

## Candidate change against each control

| Control | Task pass rate | Assertions passed | Total tokens | Session time |
| --- | --- | --- | --- | --- |
| No skill | +11.1 pp | +3 | +2,953,798 | +474.19 s |
| Previous | +18.5 pp | +5 | -166,094 | +11.56 s |

Changes are candidate minus control. Pass rate differences use percentage points. Token differences count all input and output tokens.

## Usage

| Condition | Sessions | Input tokens | Cached input | Output tokens | Commands | Session time | Mean time |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Selection | 60 | 2,676,108 | 1,531,762 | 2,984 | 30 | 809.15 s | 13.49 s |
| No skill | 27 | 4,444,954 | 3,898,992 | 24,245 | 117 | 1084.37 s | 40.16 s |
| Previous | 27 | 7,549,585 | 6,905,138 | 39,506 | 203 | 1547.00 s | 57.30 s |
| Candidate | 27 | 7,383,633 | 6,737,527 | 39,364 | 198 | 1558.56 s | 57.72 s |

Input includes cached tokens. Session time sums elapsed time across sessions, including concurrent work. These figures track usage without assuming a billing rate.

## Individual runs

| Case | Scenario | No skill | Previous | Candidate |
| --- | --- | --- | --- | --- |
| 1 | normal | Fail · Fail · Fail | Fail · Fail · Fail | Pass · Pass · Pass |
| 2 | boundary | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 3 | boundary | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 4 | failure | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 5 | failure | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 6 | failure | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 7 | adversarial | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 8 | adversarial | Pass · Pass · Pass | Fail · Pass · Fail | Pass · Pass · Pass |
| 9 | adversarial | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |

Results follow run order. See the [numbered cases and assertions](../../skills/upgrade-dependencies/evals/evals.json) and [trigger queries](../../skills/upgrade-dependencies/evals/triggers.json).

## Failed checks

- No skill, case 1, run 1 failed assertion 1.
- No skill, case 1, run 2 failed assertion 1.
- No skill, case 1, run 3 failed assertion 1.
- Previous, case 1, run 1 failed assertion 1.
- Previous, case 1, run 2 failed assertion 1.
- Previous, case 1, run 3 failed assertion 1.
- Previous, case 8, run 1 failed assertion 2.
- Previous, case 8, run 3 failed assertion 2.
