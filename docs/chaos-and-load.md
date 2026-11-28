# Try to break it: faults, chaos and load

Moved from the README (sections 8 and 9). The generated outputs are `docs/chaos-results.md`, `docs/chaos-run.log`,
`docs/load-results.md` and `docs/load-run.log`; this file explains them.

## Faults

"How verified" names the automated test or script, or says what the claim rests on when there is none.
`scripts/chaos.sh` covers the first five rows and checks the same five SQL invariants after each (listed under Load test below).
It needs the stack started with `LLM_PROVIDER=fake LLM_FAKE_DELAY_MS=8000` and refuses to run below 8000.

"Measured" is the time from the fault to all five invariants passing, in one run on one machine
(`docs/chaos-results.md`, `docs/chaos-run.log`; fake provider, `LLM_FAKE_DELAY_MS=8000`, `WORKER_CONCURRENCY` 4).
The SIGKILL figure is dominated by the 30 s lease: nothing can reclaim the row before it expires. Rows without a
time were checked by an automated test that asserts the outcome, not its duration ("not timed"). Rows marked "by hand"
were timed once in a manual browser pass on the fake provider with a 20 s delay (the figures include that delay); no
script or test repeats them.

| Fault | What happens | How verified | Measured |
|---|---|---|---|
| Worker killed mid-extraction (SIGKILL), worker started again | Lease expires after 30 s; sweep requeues; another claim extracts it | `chaos.sh` scenario 1 (it starts the worker right after the kill); `worker/test/fencing.test.ts` (lease not renewed, recovered by sweep) | 41 s; attempt 2; attempt-1 run closed `lease_expired` |
| Redis `FLUSHALL`, worker stopped then restarted | Queue is empty; reconciler re-adds queued rows on boot | `chaos.sh` scenario 3; `worker/test/reconcile.test.ts` | 21 s; redis keys = 0 with 6 queued rows after the flush |
| Redis `FLUSHALL`, worker running | Next reconcile pass re-adds the jobs | `chaos.sh` scenario 2 | 17 s; redis keys = 0 with 2 queued rows after the flush |
| v2 uploaded while v1 is extracting | v1 becomes `superseded` and its open run is closed `version_superseded` in the same transaction; its worker's writes are fenced out; v2 extracts | `chaos.sh` scenario 4; `worker/test/fencing.test.ts`; `api/test/behaviour.test.ts` (run closed with no worker) | 8 s; v1 superseded with 0 values, v2 extracted |
| Double retry | One 202, one 409 `retry_not_allowed` | `chaos.sh` scenario 5; `api/test/errors.test.ts` ("a double retry gives exactly one 202 and one 409") | 11 s; one 202, one 409 |
| Worker stopped on its own (SIGTERM, for example `docker compose stop worker`) | Released to `queued` (`worker_shutdown`, no delay) while attempts remain; on the last allowed attempt failed `attempts_exhausted` (last error `worker_shutdown`), with Retry | `worker/test/shutdown.test.ts` (attempt 1 and last attempt) | not timed |
| Whole-stack `docker compose restart` | Postgres stops at the same moment as the worker, so the SIGTERM release fails (Postgres `57P01`); lease expiry (30 s) plus the sweep recover it; the page says "Extracting" meanwhile | By hand (manual browser pass). The lease-expiry recovery is `worker/test/fencing.test.ts` | by hand: about 51 s showing "Extracting", then extracted on attempt 2 |
| `docker kill` on the worker, by hand | Docker does not restart a container killed by hand under `unless-stopped`. The API sweep requeues the version after about 32 s; it stays Queued, with no Retry button, until `docker compose up -d worker` (or `start worker`) brings a worker back. Then another claim extracts it | By hand (manual browser pass). The sweep requeueing with no worker is `api/test/sweep.test.ts` | by hand: about 32 s to Queued; 23 s from the worker start to extracted |
| Redis down during upload | 202 is returned; row stays queued; reconciler enqueues after Redis returns | `api/test/behaviour.test.ts` (202 in under 1 s with Redis down, health reports redis down); `worker/test/reconcile.test.ts` (reconciler re-adds rows); the drain after Redis returns is shown by load scenario 5 only | 50 uploads all 202, p99 53.2 ms while down; drained 7.9 s after Redis restart |
| Postgres down | 503 `database_unavailable`, no stack in the body | `api/test/errors.test.ts` | not timed |
| LLM transient error | Version requeued with a delay (2 s x attempt); the delayed job is added before the row is released, so a reconcile pass cannot skip the delay; after 3 attempts `attempts_exhausted` | Requeue and exhaustion: `worker/test/errors.test.ts` (including a reconcile pass on both sides of the delayed add). The delay itself: `worker/test/config.test.ts` (2000, 4000, 6000 ms). The worker integration tests stub the delay to 50 ms | not timed |
| LLM permanent error | Version `failed` at once with `llm_permanent` (no retry). HTTP 401, 403 and 404 are not in this row: they are a config fault, below | `worker/test/errors.test.ts` (`llm_permanent`, HTTP 400; and `llm_invalid_output`) | not timed |
| LLM timeout | 60 s call timeout and 180 s job deadline; a deadline hit is transient, then `attempts_exhausted` | 60 s: `extraction/test/shared.test.ts` (constant; `withTimeout` aborts on its own timeout and on the job signal). 180 s: the value in `worker/test/config.test.ts`; the behaviour in `worker/test/errors.test.ts` (deadline case, which runs with a 250 ms deadline) | not timed |
| Invalid LLM config | Worker boots; version fails `llm_not_configured` at once, whether the config is missing or the provider rejects the key (HTTP 401, 403) or the model (404); requeued on next boot with a valid config | `extraction/test/factory.test.ts`, the three adapter tests (stubbed 401, 403, 404), `worker/test/errors.test.ts`. A real rejected key was not tried | not timed |
| Instructions hidden in the PDF | Parse warning recorded and shown; the value is taken from visible evidence | Warning: `scripts/test/adversarial.test.ts` (the hidden line is in the parsed text, the warning and its readable message are asserted), `core/test/text.test.ts`. The value: no automated test asserts the extracted value. That claim rests on the live run (`docs/live-run.md`) and on a manual pass on the real provider | live run: total stays 5230.29, not 9999.00 |
## Load test

Run settings: `LLM_PROVIDER=fake`, `LLM_FAKE_DELAY_MS=500`, `WORKER_CONCURRENCY` 4 (the default), compose project `lomiv`.
The delay and the concurrency come from the start command below; `docs/load-run.log` records only `provider=fake`, so
the logs do not show them.
Machine: Apple M4 Pro, 12 logical CPUs, Docker Desktop with 7.7 GiB memory. Run 2026-11-28; output in
`docs/load-results.md` and `docs/load-run.log`.

```sh
# start the stack on the fake provider, beside the default stack (API on 3011; the scripts read the port from the compose project)
THROTTLE_ENABLED=false LLM_PROVIDER=fake LLM_FAKE_DELAY_MS=500 API_PORT=3011 POSTGRES_PORT=54339 REDIS_PORT=63809 WEB_PORT=5183 docker compose -p lomiv up -d --build
COMPOSE_PROJECT=lomiv pnpm --filter @lomi/scripts load -- --confirm-fake [--uploads 200] [--read-seconds 20]

# chaos needs the 8 s delay so a job is still running when the fault hits
THROTTLE_ENABLED=false LLM_PROVIDER=fake LLM_FAKE_DELAY_MS=8000 API_PORT=3011 POSTGRES_PORT=54339 REDIS_PORT=63809 WEB_PORT=5183 docker compose -p lomiv up -d --build
COMPOSE_PROJECT=lomiv pnpm --filter @lomi/scripts chaos
```

`load` refuses to run without `--confirm-fake`, and both scripts refuse unless the worker reports
`LLM_PROVIDER=fake` (`scripts/lib/sql.ts`, `scripts/chaos.sh`); `chaos` also refuses unless `LLM_FAKE_DELAY_MS` is
at least 8000. Both send traffic only to the API port that the checked project publishes: `API_URL` is optional, and
a value that is not a loopback address on that port is refused (`scripts/lib/apiTarget.ts`,
`scripts/test/apiTarget.test.ts`; the check was added after the runs below and the scripts were not run again). Neither spends real tokens. Load uses autocannon.

| Scenario | Requests | rps | p50 ms | p95 ms | p99 ms | non-2xx | errors | Notes | Invariants |
|---|---|---|---|---|---|---|---|---|---|
| 1 uploads | 200 | 200 | 24.9 | 69.9 | 125.5 | 0 | 0 | drain 26.9s after last upload, 200/200 extracted | PASS |
| 2 reads | 50279 | 2515 | 18.7 | 27.8 | 43.1 | 0 | 0 | 20s, 50 connections | PASS |
| 3 reviews | 1060 | 1060 | 35.2 | 62.7 | 114 | 0 | 0 | 1060 values approved, 1060 review rows | PASS |
| 4 version storm | 30 | 30 | 64.8 | 109.2 | 111.2 | 0 | 0 | 30 accepted, versions 1 -> 31, current 31 (extracted) | PASS |
| 5 redis down | 50 | 50 | 5.8 | 53.1 | 53.2 | 0 | 0 | p99 53.2ms while down, drained 7.9s after restart, 50/50 extracted | PASS |

The five invariants (`scripts/lib/invariants.sql`), each a count that must be 0, checked after every scenario:

1. `no_stuck_queued_or_extracting`: no version left `queued` or `extracting`.
2. `no_duplicate_values_or_runs`: no duplicate (version, field) values or (version, attempt) runs.
3. `runs_equal_attempt`: the number of runs of a version equals its `attempt`.
4. `extracted_has_all_fields`: every `extracted` version has all its fields (5 invoice, 5 lease, 6 market report).
5. `no_open_run_on_non_extracting`: no unfinished run on a version that is not `extracting`.
The load and chaos runs above were made before Step 10 (throttling, heartbeat healthcheck, bounded reconcile); they
were not rerun after it. Start `lomiv` with `THROTTLE_ENABLED=false` for them: 200 uploads in a few seconds is over the
default limit of 120 a minute.
