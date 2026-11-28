#!/usr/bin/env bash
# Build the web app against a same-origin API, serve it on :4173, run screenshots.py.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
PYTHON="${PYTHON:-$HOME/.cache/lomi-ui-e2e/venv/bin/python}"
PORT=4173

cd "$ROOT"
pnpm turbo run build --filter=@lomi/core >/dev/null
cd "$ROOT/apps/web"
VITE_API_URL="http://localhost:$PORT/api" pnpm exec vite build --outDir e2e/dist --emptyOutDir >/dev/null

SCRIPT="screenshots.py"
if [ "${1:-}" = "--script" ]; then
  SCRIPT="$2"
  shift 2
fi

SERVER="pnpm exec vite preview --outDir e2e/dist --port $PORT --strictPort"
WITH_SERVER="$ROOT/.claude/skills/webapp-testing/scripts/with_server.py"
if [ -f "$WITH_SERVER" ]; then
  exec "$PYTHON" "$WITH_SERVER" --server "cd $ROOT/apps/web && $SERVER" --port "$PORT" -- \
    "$PYTHON" "$HERE/$SCRIPT" --base-url "http://localhost:$PORT" "$@"
fi

$SERVER >/dev/null 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true' EXIT
for _ in $(seq 60); do
  (echo >"/dev/tcp/localhost/$PORT") 2>/dev/null && break
  sleep 0.5
done
"$PYTHON" "$HERE/$SCRIPT" --base-url "http://localhost:$PORT" "$@"
