#!/usr/bin/env bash
# Chaos scenarios against the docker compose stack. Fake LLM provider only.
#
# Prereq: stack started with LLM_PROVIDER=fake and LLM_FAKE_DELAY_MS=8000, e.g.
#   THROTTLE_ENABLED=false LLM_PROVIDER=fake LLM_FAKE_DELAY_MS=8000 API_PORT=3011 POSTGRES_PORT=54339 REDIS_PORT=63809 WEB_PORT=5183 docker compose -p lomiv up -d --build
# Run:    COMPOSE_PROJECT=lomiv bash scripts/chaos.sh
# API_URL is optional: it must be a loopback URL on the port the project publishes for the API, and defaults to it.
# Writes docs/chaos-results.md. Exit code non-zero if any invariant or assertion fails.
set -euo pipefail

P=${COMPOSE_PROJECT:-lomiv}
ROOT=$(cd "$(dirname "$0")/.." && pwd)
FIX="$ROOT/fixtures/documents"
INV="$ROOT/scripts/lib/invariants.sql"
OUT="$ROOT/docs/chaos-results.md"
QUIESCE_TIMEOUT=${QUIESCE_TIMEOUT:-180}

cd "$ROOT"
dc() { docker compose -p "$P" "$@"; }
psql_q() { dc exec -T postgres psql -U lomi -d lomi -At -c "$1" </dev/null; }

# ---- HARD RULE: fake provider only -----------------------------------------
provider=$(dc exec -T worker printenv LLM_PROVIDER 2>/dev/null | tr -d '\r\n' || true)
if [ "$provider" != "fake" ]; then
  echo "REFUSING: worker LLM_PROVIDER is '$provider', not 'fake'." >&2
  exit 2
fi
DELAY=$(dc exec -T worker printenv LLM_FAKE_DELAY_MS 2>/dev/null | tr -d '\r\n' || true)
if ! [[ "$DELAY" =~ ^[0-9]+$ ]] || [ "$DELAY" -lt 8000 ]; then
  echo "REFUSING: worker LLM_FAKE_DELAY_MS is '${DELAY:-unset}'; start the stack with LLM_FAKE_DELAY_MS=8000." >&2
  exit 2
fi

# ---- HARD RULE: traffic goes only to the API of the project checked above ---
refuse_api() { echo "REFUSING: $1" >&2; exit 2; }

resolve_api_url() {
  local port_output line match_port port="" requested scheme host url_port
  port_output=$(dc port api 3001 2>/dev/null </dev/null | tr -d '\r' || true)
  while IFS= read -r line; do
    [ -z "$line" ] && continue
    if ! [[ "$line" =~ ^(\[[0-9a-fA-F:]+\]|[0-9.]+):([0-9]{1,5})$ ]]; then
      refuse_api "could not read the API port of compose project '$P' (docker compose -p $P port api 3001 printed '$port_output'). Start that project, or set COMPOSE_PROJECT to the one that is running."
    fi
    match_port=$((10#${BASH_REMATCH[2]}))
    if [ "$match_port" -lt 1 ] || [ "$match_port" -gt 65535 ] || { [ -n "$port" ] && [ "$port" != "$match_port" ]; }; then
      refuse_api "could not read the API port of compose project '$P' (docker compose -p $P port api 3001 printed '$port_output'). Start that project, or set COMPOSE_PROJECT to the one that is running."
    fi
    port=$match_port
  done <<< "$port_output"
  if [ -z "$port" ]; then
    refuse_api "could not read the API port of compose project '$P' (docker compose -p $P port api 3001 printed '${port_output}'). Start that project, or set COMPOSE_PROJECT to the one that is running."
  fi

  if [ -z "${API_URL:-}" ]; then
    API="http://localhost:$port"
    return
  fi

  requested=${API_URL%/}
  if ! [[ "$requested" =~ ^(http|https)://(localhost|127\.0\.0\.1|\[::1\])(:([0-9]+))?(/.*)?$ ]]; then
    refuse_api "API_URL '$API_URL' is not a plain loopback address (localhost, 127.0.0.1 or [::1]), so it may not be the stack of compose project '$P'. Unset API_URL to use http://localhost:$port."
  fi
  scheme=${BASH_REMATCH[1]}
  url_port=${BASH_REMATCH[4]:-}
  if [ -z "$url_port" ]; then
    if [ "$scheme" = "https" ]; then url_port=443; else url_port=80; fi
  fi
  if [ "$((10#$url_port))" != "$port" ]; then
    refuse_api "API_URL '$API_URL' uses port $((10#$url_port)), but compose project '$P' (the one whose worker was checked for LLM_PROVIDER=fake) publishes the API on port $port. Set API_URL=http://localhost:$port, or point COMPOSE_PROJECT at the stack that owns port $((10#$url_port))."
  fi
  API=$requested
}
resolve_api_url

SUMMARY=()
OVERALL=0
LAST_RESULT_LINES=""

# upload_doc <type> <file> -> prints "documentId versionId"
upload_doc() {
  local type=$1 file=$2 body
  body=$(curl -s -X POST "$API/documents" -F "type=$type" -F "title=chaos-$RANDOM" -F "file=@$file;type=application/pdf")
  echo "$body" | jq -er '.data | "\(.documentId) \(.versionId)"'
}

wait_status() { # versionId status timeoutSeconds
  local t=0
  until [ "$(psql_q "SELECT status FROM document_versions WHERE id='$1'")" = "$2" ]; do
    sleep 0.5; t=$((t + 1))
    if [ "$t" -gt $(($3 * 2)) ]; then echo "timeout waiting for $1 to be $2" >&2; return 1; fi
  done
}

# Runs every invariant once; sets INV_FAIL and INV_LINES.
check_invariants_once() {
  INV_FAIL=0; INV_LINES=""
  local name sql n
  while IFS='|' read -r name sql; do
    [ -z "$name" ] && continue
    n=$(psql_q "$sql")
    if [ "$n" = "0" ]; then INV_LINES+="    PASS $name"$'\n'; else INV_LINES+="    FAIL $name (violations: $n)"$'\n'; INV_FAIL=1; fi
  done < "$INV"
}

# Waits for quiescence (all invariants pass) from epoch $1; sets RECOVERY (seconds), INV_FAIL.
await_quiescence() {
  local t0=$1
  while :; do
    check_invariants_once
    [ "$INV_FAIL" = 0 ] && break
    if [ $(( $(date +%s) - t0 )) -gt "$QUIESCE_TIMEOUT" ]; then break; fi
    sleep 1
  done
  RECOVERY=$(( $(date +%s) - t0 ))
  printf '%s' "$INV_LINES"
}

ASSERT_FAIL=0
assert_eq() { # label actual expected
  if [ "$2" = "$3" ]; then echo "    PASS $1 ($2)"; else echo "    FAIL $1: got '$2', expected '$3'"; ASSERT_FAIL=1; fi
}

finish_scenario() { # name notes
  local res=PASS
  if [ "$INV_FAIL" != 0 ] || [ "$ASSERT_FAIL" != 0 ]; then res=FAIL; OVERALL=1; fi
  echo "  => $1: $res, recovery ${RECOVERY}s"
  SUMMARY+=("$1|${RECOVERY}|$res|$2")
  ASSERT_FAIL=0
}

# Proof that jobs were really lost: queued rows in Postgres while Redis holds no keys.
report_lost_jobs() {
  local keys queued
  keys=$(dc exec -T redis redis-cli DBSIZE | tr -d '[:space:]')
  queued=$(psql_q "SELECT count(*) FROM document_versions WHERE status='queued'")
  echo "    after FLUSHALL: redis keys=$keys, queued rows in postgres=$queued (only the reconciler can re-add these)"
}

# ---- Scenario 1: SIGKILL the worker mid-extraction --------------------------
s1() {
  echo "[1] Kill the worker mid-extraction (SIGKILL)"
  local ids doc ver
  ids=$(upload_doc invoice "$FIX/invoice-001.pdf"); doc=${ids% *}; ver=${ids#* }
  echo "  uploaded $doc, waiting for extracting"
  wait_status "$ver" extracting 30
  local t0; t0=$(date +%s)
  echo "  docker compose kill -s SIGKILL worker; then start it again"
  dc kill -s SIGKILL worker >/dev/null
  dc start worker >/dev/null
  wait_status "$ver" extracted 150 || true
  await_quiescence "$t0"
  assert_eq "attempt == 2" "$(psql_q "SELECT attempt FROM document_versions WHERE id='$ver'")" 2
  assert_eq "attempt-1 run closed lease_expired" "$(psql_q "SELECT coalesce(error_code,'') FROM extraction_runs WHERE version_id='$ver' AND attempt=1")" lease_expired
  finish_scenario "1 kill worker (SIGKILL) mid-extraction" "lease 30s + sweep expected"
}

# ---- Scenario 3: FLUSHALL, restart redis and worker -------------------------
s3() {
  echo "[3] FLUSHALL, then restart redis and worker"
  # Worker stopped first, so after FLUSHALL only the reconciler can bring the jobs back.
  dc stop worker >/dev/null
  local i; for i in 1 2 3 4 5 6; do upload_doc invoice "$FIX/invoice-001.pdf" >/dev/null; done
  local t0; t0=$(date +%s)
  echo "  worker stopped, 6 uploads, redis FLUSHALL, restart redis, start worker"
  dc exec -T redis redis-cli FLUSHALL >/dev/null
  report_lost_jobs
  dc restart redis >/dev/null
  dc start worker >/dev/null
  await_quiescence "$t0"
  finish_scenario "3 FLUSHALL + restart redis and worker" "reconciler re-adds queued rows"
}

# ---- Scenario 2: FLUSHALL with worker running ------------------------------
s2() {
  echo "[2] FLUSHALL right after uploads, worker running"
  local i; for i in 1 2 3 4 5 6; do upload_doc lease "$FIX/lease-excerpt-001.pdf" >/dev/null; done
  local t0; t0=$(date +%s)
  dc exec -T redis redis-cli FLUSHALL >/dev/null
  echo "  6 uploads then FLUSHALL"
  report_lost_jobs
  await_quiescence "$t0"
  finish_scenario "2 FLUSHALL with worker running" "reconciler re-adds queued rows"
}

# ---- Scenario 4: upload v2 while v1 is extracting ---------------------------
s4() {
  echo "[4] Upload v2 while v1 is extracting"
  local ids doc ver
  ids=$(upload_doc invoice "$FIX/invoice-001.pdf"); doc=${ids% *}; ver=${ids#* }
  wait_status "$ver" extracting 30
  local t0; t0=$(date +%s)
  local code
  code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/documents/$doc/versions" -F "file=@$FIX/invoice-001.v2.pdf;type=application/pdf")
  echo "  POST /versions -> $code"
  assert_eq "POST /versions status" "$code" 202
  await_quiescence "$t0"
  # let a still-running v1 attempt finish writing (or being discarded), then re-check
  sleep $(( DELAY / 1000 + 3 ))
  check_invariants_once; printf '%s' "$INV_LINES"
  assert_eq "v1 status" "$(psql_q "SELECT status FROM document_versions WHERE document_id='$doc' AND version=1")" superseded
  assert_eq "v1 value count" "$(psql_q "SELECT count(*) FROM extracted_values x JOIN document_versions v ON v.id=x.version_id WHERE v.document_id='$doc' AND v.version=1")" 0
  assert_eq "v2 status" "$(psql_q "SELECT status FROM document_versions WHERE document_id='$doc' AND version=2")" extracted
  assert_eq "document current_version" "$(psql_q "SELECT current_version FROM documents WHERE id='$doc'")" 2
  finish_scenario "4 upload v2 while v1 extracting" "v1 superseded, v2 extracted"
}

# ---- Scenario 5: double retry ----------------------------------------------
s5() {
  echo "[5] Double retry on a failed version"
  local ids doc ver
  dc stop worker >/dev/null   # so the version stays where we put it
  ids=$(upload_doc invoice "$FIX/invoice-001.pdf"); doc=${ids% *}; ver=${ids#* }
  psql_q "UPDATE document_versions SET status='failed', error_code='llm_transient', error_message='chaos', lease_expires_at=NULL WHERE id='$ver'" >/dev/null
  echo "  version $ver set failed (llm_transient) via SQL; worker stopped"
  local t0; t0=$(date +%s)
  local d; d=$(mktemp -d)
  curl -s -o "$d/a.body" -w '%{http_code}\n' -X POST "$API/documents/$doc/retry" > "$d/a.code" &
  curl -s -o "$d/b.body" -w '%{http_code}\n' -X POST "$API/documents/$doc/retry" > "$d/b.code" &
  wait
  local codes; codes=$(cat "$d/a.code" "$d/b.code" | sort | tr '\n' ' ')
  echo "  retry status codes: $codes"
  assert_eq "retry codes" "$codes" "202 409 "
  local refused; refused=$(cat "$d/a.body" "$d/b.body" | jq -r 'select(.success==false) | .code')
  assert_eq "refusal code" "$refused" retry_not_allowed
  rm -rf "$d"
  dc start worker >/dev/null
  wait_status "$ver" extracted 120 || true
  await_quiescence "$t0"
  assert_eq "final status" "$(psql_q "SELECT status FROM document_versions WHERE id='$ver'")" extracted
  finish_scenario "5 double retry" "one 202, one 409 retry_not_allowed"
}

echo "chaos: project=$P api=$API provider=$provider delay=${DELAY}ms"
curl -sf "$API/health" >/dev/null || { echo "API not healthy at $API" >&2; exit 2; }

s1; s3; s2; s4; s5

# ---- Summary ----------------------------------------------------------------
machine="$(sysctl -n machdep.cpu.brand_string 2>/dev/null || echo unknown), $(sysctl -n hw.ncpu 2>/dev/null || echo '?') logical CPUs, Docker memory $(docker info --format '{{.MemTotal}}' 2>/dev/null | awk '{printf "%.1f GiB", $1/1073741824}')"
{
  echo "# Chaos results"
  echo
  echo "Run: $(date -u +%Y-%m-%dT%H:%M:%SZ) | project \`$P\` | LLM_PROVIDER=fake, LLM_FAKE_DELAY_MS=$DELAY"
  echo
  echo "Machine: $machine"
  echo
  echo "| Scenario | Recovery (s) | Result | Expectation |"
  echo "|---|---|---|---|"
  for row in "${SUMMARY[@]}"; do IFS='|' read -r a b c d <<<"$row"; echo "| $a | $b | $c | $d |"; done
  echo
  echo "Invariants checked after every scenario: nothing queued/extracting; no duplicate (version, field) values or (version, attempt) runs; run count == attempt; extracted versions have all fields; no open run on a non-extracting version."
} > "$OUT"

echo
echo "== Summary =="
printf '%-45s %-10s %s\n' scenario recovery_s result
for row in "${SUMMARY[@]}"; do IFS='|' read -r a b c _ <<<"$row"; printf '%-45s %-10s %s\n' "$a" "$b" "$c"; done
echo "written $OUT"
exit "$OVERALL"
