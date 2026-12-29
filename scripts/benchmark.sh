#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
unset GH_TOKEN GITHUB_TOKEN
cp scripts/*.mjs "$work/"
npm install --prefix "$work" --no-save yaml@2.9.1
node "$work/validate.mjs" skills/*/SKILL.md
node "$work/quality.mjs" --measure "$@"
