#!/usr/bin/env bash
set -euo pipefail

base="${1:?usage: check-migration-order.sh <base-ref>}"
dir=supabase/migrations

latest=$(git ls-tree --name-only "$base" "$dir/" | sed -n 's|.*/\([0-9]\{14\}\)_.*\.sql$|\1|p' | sort | tail -n 1)
[ -n "$latest" ] || exit 0

status=0
while IFS= read -r file; do
  version=$(basename "$file" | sed -n 's/^\([0-9]\{14\}\)_.*\.sql$/\1/p')
  if [ -z "$version" ]; then
    echo "::error file=$file::Migration file name must start with a 14-digit timestamp."
    status=1
  elif [ "$version" -le "$latest" ]; then
    echo "::error file=$file::Migration $version is not newer than the latest migration on $base ($latest). Rename it with a fresh timestamp (supabase migration new) so production applies it in file order."
    status=1
  fi
done < <(git diff --name-only --diff-filter=A "$(git merge-base "$base" HEAD)" HEAD -- "$dir/*.sql")

exit "$status"
