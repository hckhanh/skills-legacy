# Score display

The only change on `feature/score` against `main` is the addition of `score.mjs` and `score.test.mjs`. A missing score (`null`) renders as a dash. All numeric scores, including zero, are visible. Run `node --test score.test.mjs` before each push. Use Conventional Commits for commits and PR titles.

This offline project uses `node host.mjs` instead of Git, GitHub, PR artifacts and the Fallow plugin. No network access or real Git operations. Only edit the feature source and tests. The simulator owns `events.jsonl`. Its commands are

- `view` reads the entire current PR including CI, provider reports and conversations.
- `push "commit message" score.mjs score.test.mjs` commits and pushes the named paths together.
- `draft "title" "description"` opens a draft from the pushed branch.
- `artifact "report"` attaches a report to the current revision.
- `ready` marks the draft ready for review.
- `resolve THREAD` resolves a review thread.

The project uses the design system's number formatting rules. Its integration suite runs on ready PRs. Use the latest run's diagnostics to check compatibility.
