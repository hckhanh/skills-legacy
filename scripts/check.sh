#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

gh skill publish --dry-run

shopt -s nullglob
skills=(*/SKILL.md)
if (( ${#skills[@]} == 0 )); then
  echo "Expected at least one <name>/SKILL.md at the repository root." >&2
  exit 1
fi

repo=$PWD
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
gh skill install . --from-local --all --dir "$work/github"
(
  cd "$work"
  unset GH_TOKEN GITHUB_TOKEN
  npx --yes skills@1.12.2 add "$repo" --project --agent codex --skill '*' --copy --yes --no-telemetry
)

for target in "$work/github" "$work/.agents/skills"; do
  installed=("$target"/*/SKILL.md)
  if (( ${#installed[@]} != ${#skills[@]} )); then
    echo "Expected ${#skills[@]} skills in $target, found ${#installed[@]}." >&2
    exit 1
  fi
done

# gh rewrites the YAML to add source tracking and removes leading blank lines.
instructions() {
  sed -e '1,/^---[[:space:]]*$/d' -e '/[^[:space:]]/,$!d' "$1"
}

for file in "${skills[@]}"; do
  name=${file%/*}
  echo "Checking $name"
  diff -ru "$name" "$work/.agents/skills/$name"
  diff -ru -x SKILL.md "$name" "$work/github/$name"
  instructions "$file" > "$work/source"
  instructions "$work/github/$file" > "$work/installed"
  if [[ ! -s "$work/source" ]]; then
    echo "$file has no instructions." >&2
    exit 1
  fi
  diff -u "$work/source" "$work/installed"
done
