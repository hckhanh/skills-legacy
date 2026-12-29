#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

shopt -s nullglob
misplaced=(*/SKILL.md)
if [[ -e SKILL.md ]] || (( ${#misplaced[@]} > 0 )); then
  echo "Move root-level skills to skills/<name>/SKILL.md." >&2
  exit 1
fi

skills=(skills/*/SKILL.md)
if (( ${#skills[@]} == 0 )); then
  echo "Expected at least one skills/<name>/SKILL.md." >&2
  exit 1
fi

node scripts/evals.mjs --check "${skills[@]}"
node --test scripts/evals.test.mjs

repo=$PWD
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# Keep the validator and its dependencies together outside the checkout.
cp scripts/*.mjs "$work/"
(
  unset GH_TOKEN GITHUB_TOKEN
  npm install --prefix "$work" --no-save skills@1.12.2 yaml@2.9.1
  node "$work/validate.mjs" "${skills[@]}"
  node --test "$work/quality.test.mjs" "$work/repeat.test.mjs" "$work/conflicts.test.mjs" "$work/runner.test.mjs"
  node "$work/quality.mjs" --verify
  cd "$work"
  ./node_modules/.bin/skills add "$repo" --project --agent codex --skill '*' --copy --yes --no-telemetry
)

target="$work/.agents/skills"
installed=("$target"/*/SKILL.md)
if (( ${#installed[@]} != ${#skills[@]} )); then
  echo "Expected ${#skills[@]} skills in $target, found ${#installed[@]}." >&2
  exit 1
fi

for file in "${skills[@]}"; do
  dir=${file%/*}
  name=${dir##*/}
  echo "Checking $name"
  diff -ru "$dir" "$target/$name"
done
