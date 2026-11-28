#!/usr/bin/env bash
# Builds one prototype option into prototypes/dist/<option>/{index.html,app.html}.
# Usage: bash apps/web/prototypes/build.sh <option>
set -euo pipefail

option="${1:-}"
if [ -z "$option" ]; then
  echo "usage: build.sh <option>" >&2
  exit 1
fi

prototypes_dir="$(cd "$(dirname "$0")" && pwd)"
web_dir="$(dirname "$prototypes_dir")"
if [ ! -f "$prototypes_dir/$option/app.html" ]; then
  echo "build.sh: $prototypes_dir/$option/app.html does not exist" >&2
  exit 1
fi

cd "$web_dir"
PROTO_OPTION="$option" pnpm exec vite build --config prototypes/vite.config.ts
node prototypes/scripts/inline.mjs "$option"
node prototypes/scripts/outer.mjs "$option"

warn_bytes=$((4 * 1024 * 1024))
max_bytes=$((16 * 1024 * 1024))
status=0
for file in "$prototypes_dir/dist/$option/index.html" "$prototypes_dir/dist/$option/app.html"; do
  size=$(wc -c < "$file" | tr -d ' ')
  echo "$file  $size bytes"
  if [ "$size" -gt "$max_bytes" ]; then
    echo "ERROR: $file is over 16 MB" >&2
    status=1
  elif [ "$size" -gt "$warn_bytes" ]; then
    echo "WARNING: $file is over 4 MB" >&2
  fi
done
exit $status
