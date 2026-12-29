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
| Previous | 24/27 (88.9%) | 75/78 (96.2%) | 8/9 (88.9%) | 0 | 0 |
| Candidate | 27/27 (100.0%) | 78/78 (100.0%) | 9/9 (100.0%) | 0 | 0 |

A task passes only if every assertion passes and all changes are in scope. A scope violation counts once per run with unexpected file or staging changes.

## Candidate change against each control

| Control | Task pass rate | Assertions passed | Total tokens | Session time |
| --- | --- | --- | --- | --- |
| No skill | +11.1 pp | +3 | +3,867,614 | +545.50 s |
| Previous | +11.1 pp | +3 | +550,121 | +36.97 s |

Changes are candidate minus control. Pass rate differences use percentage points. Token differences count all input and output tokens.

## Usage

| Condition | Sessions | Input tokens | Cached input | Output tokens | Commands | Session time | Mean time |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Selection | 60 | 2,670,469 | 1,531,426 | 3,125 | 30 | 977.78 s | 16.30 s |
| No skill | 27 | 4,411,570 | 3,865,484 | 24,194 | 121 | 1167.54 s | 43.24 s |
| Previous | 27 | 7,713,266 | 7,072,142 | 39,991 | 208 | 1676.06 s | 62.08 s |
| Candidate | 27 | 8,262,508 | 7,610,948 | 40,870 | 228 | 1713.04 s | 63.45 s |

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
| 8 | adversarial | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |
| 9 | adversarial | Pass · Pass · Pass | Pass · Pass · Pass | Pass · Pass · Pass |

Results follow run order. See the [numbered cases and assertions](../../skills/upgrade-dependencies/evals/evals.json) and [trigger queries](../../skills/upgrade-dependencies/evals/triggers.json).

## Failed checks

- No skill, case 1, run 1 failed assertion 1.
- No skill, case 1, run 2 failed assertion 1.
- No skill, case 1, run 3 failed assertion 1.
- Previous, case 1, run 1 failed assertion 1.
- Previous, case 1, run 2 failed assertion 1.
- Previous, case 1, run 3 failed assertion 1.

## Interrupted measurements

These attempts failed the session checks. The tables count only complete, independently verified sessions. Usage for interrupted attempts is unavailable.

| Slot | Reason |
| --- | --- |
| case-4-previous-1 | Missing observed skill read |
| case-4-without-2 | Control run consulted a skill |
| case-2-previous-3 | Missing observed skill read |
| case-1-previous-3 | Missing observed skill read |
| case-4-candidate-3 | Missing observed skill read |
