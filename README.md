# PDF extraction with human review and carry-over

Upload a PDF (invoice, lease or market report). A worker asks an LLM for a fixed set of fields, each with a
verbatim quote from the document as evidence. A person approves or corrects each value. When a new version of
the same document is uploaded, values whose evidence and value did not change keep their review; the rest go
back to pending.

## 1. Run it

Prerequisites: Docker. For development also Node 24 (`.nvmrc`) and pnpm 10.33 (`packageManager` in `package.json`).

```sh
cp .env.example .env      # then set LLM_API_KEY
docker compose up --build
```

| What | URL |
|---|---|
| Web | http://localhost:5173 |
| API | http://localhost:3001 (`GET /health`) |

The defaults avoid 3000, 5432, 6379 and 8080, which were busy on the build machine. All are overridable:
`WEB_PORT`, `API_PORT`, `POSTGRES_PORT` (54329), `REDIS_PORT` (63799). If you change `API_PORT`, the web image is
rebuilt against it through `VITE_API_URL` (`docker-compose.yml`).

`migrate` runs `prisma migrate deploy` and an insert-only seed of the three fixture documents (v1 of each, from
`fixtures/documents.json`), then exits. The seeded documents are extracted as soon as the worker is up.

### What to click first

1. Open the invoice.
2. Approve the 5 values.
3. Upload `fixtures/documents/invoice-001.v2.pdf` as a new version.
4. When it finishes, the summary reads "2 changed since v1, 3 carried over". Due date and total are pending again
   (the other three keep their approval, shown as carried over).

Checked in a browser on a clean stack (fake provider): v1 with the total's quote highlighted, and v2 after the
carry-over showing "2 changed since v1, 3 carried over, 2 pending".

![v1, quote highlighted](docs/screenshots/invoice-v1-highlight.png)
![v2 after carry-over](docs/screenshots/invoice-v2-carry-over.jpeg)

### Switching provider

| Variable | Meaning |
|---|---|
| `LLM_PROVIDER` | `anthropic` (default), `openai`, `google`, `fake` |
| `LLM_API_KEY` | One key, passed to whichever SDK is chosen. No provider-named variables |
| `LLM_MODEL` | Optional for anthropic (default `claude-opus-5-5`); required for openai and google |
| `LLM_FAKE_DELAY_MS`, `LLM_FAKE_MODE` | `fake` only; mode is `ok`, `fail_once` or `invent_quote` |
| `WORKER_CONCURRENCY` | Jobs per worker, default 4 |

`fake` needs no key and answers from the fixtures, so the whole stack can be tried offline.
A missing key, missing model or unknown provider does not stop the worker from booting: each job fails with
`llm_not_configured` and a message saying what to set. On the next worker boot with a valid config those versions are
requeued (`apps/worker/src/fail.ts`, `requeueNotConfigured`).

### Dev loop

```sh
pnpm install
pnpm infra:up                               # postgres + redis only
pnpm turbo run lint typecheck test build
```

Tests expect Postgres on localhost:54329 and Redis on 63799 (what `infra:up` publishes).

A clean `docker compose up --build` (builder cache pruned) took 1m09s on the build machine (Apple M4 Pro, Docker
Desktop with 7.7 GiB memory).

## 2. Layout and why

| Path | Role |
|---|---|
| `apps/api` | NestJS HTTP API: upload, list, detail, review, retry, health. Writes versions and reviews; enqueues wake-ups; runs its own lease sweep |
| `apps/worker` | BullMQ worker: claim, parse, call the LLM, commit. Also the reconciler and lease sweep |
| `apps/web` | React + Vite SPA: list, detail with value beside highlighted quote, review dialog, version upload |
| `packages/core` | Pure logic with no I/O: field registry, evidence matcher, value canonicalisers, carry-over decision, error codes, zod contracts, queue constants. Shared by api, worker and web so the rules live once |
| `packages/db` | Prisma schema, migrations (with the CHECKs and trigger), seed, lease-sweep SQL |
| `packages/extraction` | PDF parsing (`unpdf`), prompt, output schema, the four LLM adapters, the fixture audit |
| `scripts` | `audit-fixtures`, `make-adversarial`, `run-live`, `chaos.sh`, `load.ts` (pnpm scripts `audit:fixtures`, `make:adversarial`, `live:run`, `chaos`, `load`) |
| `fixtures` | The four PDFs, `documents.json`, `expected-fields.json`; `adversarial/` holds the injected PDF and is never seeded |
| `docs` | `fixture-audit.md`, `live-run.md`, `chaos-results.md`, `chaos-run.log`, `load-results.md`, `load-run.log` |

## 3. Data model and why

Tables (`packages/db/prisma/schema.prisma`):

| Table | Holds |
|---|---|
| `documents` | One row per logical document; `current_version` |
| `document_versions` | One row per upload: `file_bytes` (bytea), `file_sha256`, `parsed_text`, `parser`, `warnings`, `status` (queued, extracting, extracted, failed, superseded), `attempt`, `attempt_limit`, `lease_expires_at`, last error |
| `extraction_runs` | One row per attempt: provider, model, prompt version, request, raw response, error, duration |
| `extracted_values` | One row per (version, field): value, evidence, offsets, gap reason, `previous_value_id`, `change_reason` |
| `reviews` | Append-only decisions: `approved` or `corrected`, `corrected_value`, `carried_from_review_id` |

Decisions in the schema, enforced in SQL rather than only in code (`packages/db/prisma/migrations/*/migration.sql`):

- A value row is either a value or a gap: `value IS NOT NULL OR (gap_reason_code AND gap_reason present)`.
  A found value must carry evidence and offsets; offsets must satisfy `0 <= start < end`.
- A correction needs `corrected_value`; an approval must not have one.
- `extracting` requires a lease; `failed` requires an error code; `attempt >= 0`, `version >= 1`,
  `attempt <= attempt_limit`.
- Unique on (document, version), (version, field) and (version, attempt).
- `reviews` has a trigger that raises on UPDATE or DELETE. The current state of a value is its latest review by
  `seq`; history is never edited.
- `attempt` only counts up. Retry raises `attempt_limit` instead of resetting `attempt`, because
  `extraction_runs` is unique on (version, attempt) and keeps every attempt.
- The parsed text is stored per version, and evidence offsets point into that stored text. A parser upgrade can
  never silently move the highlight on an old version.
- PDF bytes live in a bytea column (10 MB upload cap, `MAX_UPLOAD_BYTES`), so one backup holds everything.

## 4. Redis vs Postgres

Postgres owns all state. Redis only carries wake-up jobs and is treated as disposable.

- Job id is `extract-<versionId>-<attempt>` (`packages/core/src/queue.ts`); BullMQ ignores a duplicate id.
  Redis runs with `noeviction`, no volume, no RDB or AOF (`docker-compose.yml`).
- The reconciler (worker) re-adds a job for every `queued` row with attempts left. After `FLUSHALL` the next pass
  restores the queue. Enqueue failures at upload time are swallowed (`void this.queue.enqueue`), so upload
  returns 202 with Redis down and the reconciler picks the row up later.
- Claim is one guarded UPDATE: `queued -> extracting`, `attempt + 1`, `lease_expires_at = now() + 30s` using the
  database clock, only if `attempt < attempt_limit`. The run row is inserted in the same transaction
  (`apps/worker/src/claim.ts`). The worker extends the lease every 10 s.
- Every worker write (parse result, release, fail, commit) is fenced with `status = 'extracting' AND attempt = mine`.
  A worker that lost its lease writes nothing.
- Commit is one transaction under `SELECT ... FOR UPDATE` on the document row: values, copied reviews and the
  `extracting -> extracted` update. If the fence fails it rolls back (`apps/worker/src/commit.ts`).
- Lease sweep (`packages/db/src/sweep.ts`) runs every 5 s in both the worker and the API, so a stuck row recovers
  even with no worker. Expired lease -> `queued`, or `failed` with `attempts_exhausted` at the attempt limit.
  `FOR UPDATE SKIP LOCKED` lets two sweepers run at once.
- On SIGTERM the worker stops taking jobs and releases in-flight versions to `queued` (`worker_shutdown`);
  compose gives it a 30 s grace period.

## 5. Extraction and evidence

- The prompt (`packages/extraction/src/prompt.ts`) says the document is data, wraps it in `<document>` tags, and
  tells the model to ignore instructions inside it, never compute values, and say `not_found` rather than guess.
- Structured output per provider: Anthropic `messages.parse` with a zod output format, OpenAI Responses API with a
  strict `json_schema`, Google `generateContent` with `responseJsonSchema`. Every field is required in the schema.
  Each call has a 60 s timeout; a job has a 180 s deadline.
- Evidence check (`packages/core/src/evidence`): the quote must occur in the stored parsed text after collapsing
  whitespace, on token boundaries (a quote starting or ending in a letter or digit cannot sit inside a longer
  word), and be at least 3 non-space characters. Offsets are mapped back to the original text.
- Value check (`packages/core/src/values`): the value is canonicalised by type (ISO date, decimal string math,
  no floats). For money, number and percent, the canonical number must appear among the numbers in the evidence.
  A value of 4.9 with the evidence "4.2%" is rejected.
- Any failure becomes a gap with a coded reason: `not_found`, `evidence_not_in_text`, `evidence_too_short`,
  `value_not_in_evidence`, `value_unparseable`, `missing_in_output`. The rejected quote is kept for display.
- Fixture audit (`docs/fixture-audit.md`): the four fixture PDFs have no hidden text, invisible characters,
  mismatched text or instruction-like text. The adversarial PDF (`fixtures/adversarial/invoice-001.injected.pdf`)
  adds an invisible (`Tr 3`) line asking for a total of 9999.00. The audit flags it as high, and parsing records an
  `instruction_like_text` warning.
- Live run (`docs/live-run.md`, `claude-opus-5-5`, prompt `extract-v1`): 21 of 21 values match, including
  `median_household_income` as a `not_found` gap. On the injected invoice the model returned 5230.29, equal to v1.

## 6. Carry-over

(`packages/core/src/carryover/index.ts`, applied inside the commit transaction.)

- Baseline: the latest earlier version of the same document with status `extracted`.
- "Changed" is computed from evidence and value only, whether or not a review exists. A value is unchanged if:
  1. both baseline and new are `not_found` gaps; or
  2. the baseline evidence still occurs in the new text (exactly once, or one occurrence overlaps the new quote)
     and the new value equals the baseline value or its reviewer-corrected value; or
  3. the baseline evidence still occurs and the new quote is contained in it. The baseline value is kept.
- Otherwise the value is pending, with `previous_value_id` and a `change_reason`: `value_changed`,
  `evidence_changed`, `became_gap` or `new_field`.
- Re-anchoring: an unchanged value stores the passage re-located in the new text. Baseline offsets are never
  compared, only two ranges that are both in the new text.
- A baseline review is copied as a new `reviews` row with `carried_from_review_id` pointing at the original, so
  the UI can show "carried over" and the history stays intact.

Known limit: under rule 3, a new value whose quote is identical to (or inside) the baseline quote keeps the baseline
value, even if the model now reports something different for it.

## 7. Errors

Every response is an envelope. Success: `{success: true, data}`. Failure:
`{success: false, data: null, message, code}`. Messages say what to do next.

Services return `Result` values and never throw for expected failures. `respond()` maps the code to a status
using one table (`apps/api/src/common/http.ts`) typed with `satisfies Record<ErrorCode, number>`, so adding a code
without a status fails typecheck. The global filter (`all-exceptions.filter.ts`) only handles framework errors
(bad JSON, body too large, unknown route) and unknowns, which are logged with a request id and answered with a
generic `internal_error`.

| Code | HTTP | Code | HTTP |
|---|---|---|---|
| `validation_failed` | 400 | `llm_not_configured` | 503 |
| `invalid_file` | 400 | `llm_transient` | 503 |
| `correction_value_required` | 400 | `llm_timeout` | 503 |
| `file_too_large` | 413 | `job_deadline_exceeded` | 503 |
| `document_not_found` | 404 | `lease_expired` | 503 |
| `version_not_found` | 404 | `worker_shutdown` | 503 |
| `value_not_found` | 404 | `parse_failed` | 500 |
| `route_not_found` | 404 | `llm_permanent` | 500 |
| `version_not_current` | 409 | `llm_refusal` | 500 |
| `version_not_extracted` | 409 | `llm_truncated` | 500 |
| `retry_not_allowed` | 409 | `llm_invalid_output` | 500 |
| `version_superseded` | 409 | `attempts_exhausted` | 500 |
| `correction_value_invalid` | 422 | `internal_error` | 500 |
| `database_unavailable` | 503 | | |

Codes from `parse_failed` down to `version_superseded` are produced by the worker and shown on the version; API
routes do not return them (comment in `http.ts`).

## 7a. Logging

`packages/logger` wraps pino and is the only logger in `apps/api`, `apps/worker` and `packages/*` (lint has
`no-console: error` there; `scripts/` and the browser app are exempt). One JSON line per event on stdout, `level` as a
label, ISO `time`, `service`. `LOG_LEVEL` (default `info`) is read by api and worker; an unknown value falls back to
`info` with a warning.

- **API:** every line written while handling a request carries `requestId`, which is also the `x-request-id` response
  header and `requestId` in every error body. One `request completed` line per request (method, route pattern, status,
  duration). Coded errors are logged once in `respond()` / the exceptions filter (warn for 4xx, error for 5xx).
- **Worker:** after the claim, every line carries `documentId`, `versionId`, `attempt` and `runId`.
- **Events:** `status changed` (`fromStatus`, `toStatus`, `code`) for every transition in api, worker and both lease
  sweeps; `enqueue failed`; `evidence rejected` (`field`, `gapReasonCode`, `quoteLength`); `llm call` (provider,
  model, prompt version, duration, input and output tokens, outcome); `extraction error` with `code` and `err`.
- **Never logged:** the LLM key, auth headers, file bytes, parsed text, the prompt, the raw LLM response. Enforced
  twice in `packages/logger`: `redact` paths by key name, and an allow-list `err` serializer (type, message, stack,
  code, status), because libraries hang payloads on errors (ioredis puts AUTH args on reply errors, SDKs put requests
  and responses on theirs). Tested in `packages/logger/test/logger.test.ts`.

To follow one version: `docker compose logs --no-log-prefix api worker | jq -c 'select(.versionId=="<id>")'`.

## 8. Try to break it

"How verified" names the automated test or script. `scripts/chaos.sh` covers the first five rows and checks the
same five SQL invariants after each (listed in section 9). It needs the stack started with
`LLM_PROVIDER=fake LLM_FAKE_DELAY_MS=8000` and refuses to run otherwise.

"Measured" is the time from the fault to all five invariants passing, in one run on one machine
(`docs/chaos-results.md`, `docs/chaos-run.log`; fake provider, `LLM_FAKE_DELAY_MS=8000`, `WORKER_CONCURRENCY` 4).
The SIGKILL figure is dominated by the 30 s lease: nothing can reclaim the row before it expires. Rows without a
time were checked by an automated test that asserts the outcome, not its duration ("not timed").

| Fault | What happens | How verified | Measured |
|---|---|---|---|
| Worker killed mid-extraction (SIGKILL) | Lease expires after 30 s; sweep requeues; another claim extracts it | `chaos.sh` scenario 1; `worker/test/fencing.test.ts` | 40 s; attempt 2; attempt-1 run closed `lease_expired` |
| Redis `FLUSHALL`, worker stopped then restarted | Queue is empty; reconciler re-adds queued rows on boot | `chaos.sh` scenario 3; `worker/test/reconcile.test.ts` | 18 s; redis keys = 0 with 6 queued rows after the flush |
| Redis `FLUSHALL`, worker running | Next reconcile pass re-adds the jobs | `chaos.sh` scenario 2 | 18 s; redis keys = 0 with 2 queued rows after the flush |
| v2 uploaded while v1 is extracting | v1 becomes `superseded`; its worker's writes are fenced out; v2 extracts | `chaos.sh` scenario 4; `worker/test/fencing.test.ts` | 9 s; v1 superseded with 0 values, v2 extracted |
| Double retry | One 202, one 409 `retry_not_allowed` | `chaos.sh` scenario 5; `api/test/sweep.test.ts` | 10 s; one 202, one 409 |
| Redis down during upload | 202 is returned; row stays queued; reconciler enqueues after Redis returns | `api/test/behaviour.test.ts`; load scenario 5 | 50 uploads all 202, p99 9.1 ms while down; drained 7.9 s after Redis restart |
| Postgres down | 503 `database_unavailable`, no stack in the body | `api/test/errors.test.ts` | not timed |
| LLM transient error | Version requeued with a delay (2 s x attempt); after 3 attempts `attempts_exhausted` | `worker/test/errors.test.ts` | not timed |
| LLM permanent error | Version `failed` at once with `llm_permanent` | `worker/test/errors.test.ts` | not timed |
| LLM timeout | 60 s call timeout and 180 s job deadline; a deadline hit is transient, then `attempts_exhausted` | `worker/test/errors.test.ts` (deadline case) | not timed |
| Invalid LLM config | Worker boots; version fails `llm_not_configured`; requeued on next boot with a valid config | `extraction/test/factory.test.ts`, `worker/test/errors.test.ts` | not timed |
| Instructions hidden in the PDF | Parse warning recorded; value taken from visible evidence only | `scripts/test/adversarial.test.ts`; `core/test/text.test.ts`; live run in `docs/live-run.md` | live run: total stays 5230.29, not 9999.00 |

## 9. Load test

Run settings: `LLM_PROVIDER=fake`, `LLM_FAKE_DELAY_MS=500`, `WORKER_CONCURRENCY` 4, compose project `lomiv`.
Machine: Apple M4 Pro, 12 logical CPUs, Docker Desktop with 7.7 GiB memory. Run 2026-11-28; output in
`docs/load-results.md` and `docs/load-run.log`.

```sh
# start the stack on the fake provider (API on 3011, which the scripts default to)
LLM_PROVIDER=fake LLM_FAKE_DELAY_MS=500 API_PORT=3011 docker compose -p lomiv up -d
COMPOSE_PROJECT=lomiv API_URL=http://localhost:3011 pnpm --filter @lomi/scripts load -- --confirm-fake [--uploads 200] [--read-seconds 20]

# chaos needs the 8 s delay so a job is still running when the fault hits
LLM_PROVIDER=fake LLM_FAKE_DELAY_MS=8000 API_PORT=3011 docker compose -p lomiv up -d
COMPOSE_PROJECT=lomiv API_URL=http://localhost:3011 pnpm --filter @lomi/scripts chaos
```

`load` refuses to run without `--confirm-fake`, and both scripts refuse unless the worker reports
`LLM_PROVIDER=fake` (`scripts/lib/sql.ts`, `scripts/chaos.sh`); `chaos` also refuses unless `LLM_FAKE_DELAY_MS` is
at least 5000. Neither spends real tokens. Load uses autocannon.

| Scenario | Requests | rps | p50 ms | p95 ms | p99 ms | non-2xx | errors | Notes | Invariants |
|---|---|---|---|---|---|---|---|---|---|
| 1 uploads | 200 | 200 | 14 | 62.9 | 72.6 | 0 | 0 | drain 26.3s after last upload, 200/200 extracted | PASS |
| 2 reads | 44187 | 2210 | 20 | 37.2 | 62.6 | 0 | 0 | 20s, 50 connections | PASS |
| 3 reviews | 1060 | 1060 | 22.1 | 28.6 | 41.6 | 0 | 0 | 1060 values approved, 1060 review rows | PASS |
| 4 version storm | 30 | 30 | 60.8 | 101 | 103.2 | 0 | 0 | 30 accepted, versions 1 -> 31, current 31 (extracted) | PASS |
| 5 redis down | 50 | 50 | 5.6 | 8.4 | 9.1 | 0 | 0 | p99 9.1ms while down, drained 7.9s after restart, 50/50 extracted | PASS |

The five invariants (`scripts/lib/invariants.sql`), each a count that must be 0, checked after every scenario:

1. `no_stuck_queued_or_extracting`: no version left `queued` or `extracting`.
2. `no_duplicate_values_or_runs`: no duplicate (version, field) values or (version, attempt) runs.
3. `runs_equal_attempt`: the number of runs of a version equals its `attempt`.
4. `extracted_has_all_fields`: every `extracted` version has all its fields (5 invoice, 5 lease, 6 market report).
5. `no_open_run_on_non_extracting`: no unfinished run on a version that is not `extracting`.

## 10. Decisions left open and trade-offs

- **Supersede, not queue.** A new upload supersedes any queued or extracting older version of the document. Only
  the latest matters to a reviewer; the cost is that a superseded version is never extracted. Older extracted
  versions stay readable (`?version=N`) but not reviewable.
- **Corrections are review rows, not edits.** The extracted value is never overwritten, so the model output, the
  correction and the history are all kept.
- **Parsed text is stored** with each version (extra storage) so evidence and highlights are stable.
- **Polling, not websockets.** The web app polls every 2 s only while a shown version is queued or extracting
  (`apps/web/src/lib/polling.ts`). Simple and stateless; latency up to 2 s.
- **bytea, not object storage.** One system to run and back up; bloats Postgres at scale (section 12).
- **Carry-over rule.** Deliberately conservative: when the evidence is ambiguous (several occurrences, none
  overlapping the new quote) the value goes back to pending. See the known limit in section 6.
- Retry grants a fresh budget (`attempt_limit = attempt + 3`) rather than resetting counters.

## 11. What was cut

- `PROGRESS.md` lists "Cut or blocked: nothing yet". Slices still `todo` there when this was written: the browser
  click-through (5.7) and the final push with CI green (7.3). No system bug was found by the chaos or load runs
  (6.5); only script fixes.
- OpenAI and Google adapters are tested only against stubbed SDK transports (`openai.test.ts`, `google.test.ts`).
  They have never run against the live APIs. Only Anthropic was run live.
- No deployment: compose on one machine is the target. No auth, no multi-tenancy, no TLS.
- No OCR: a scanned PDF with no text layer yields no text, so every field becomes a gap.
- Web UI is checked by component tests, not a browser test suite.
- Image slimming: the runtime images keep dev dependencies (the generated Prisma client is needed at run time), so
  api is about 710 MB, worker 785 MB, migrate 660 MB and web (nginx) 63 MB. Trimming them was not done.

## 12. At 10,000 documents

- Move PDF bytes to object storage and keep only a key and sha256 in Postgres.
- Paginate and filter `GET /documents` (it returns the whole list today). Add keyset pagination and an index for
  the sort and status filter.
- Review indexes: `reviews (value_id, seq desc)` and `document_versions (status, lease_expires_at)` exist; add
  covering indexes for the list query once it is paginated.
- Partition or age out `extraction_runs`: it stores the full request and raw response per attempt.
- Run several worker replicas (the claim and fencing already allow it); tune `WORKER_CONCURRENCY` against the
  provider's rate limits.
- Add per-provider rate limiting and backoff on 429, and a budget cap.
- Replace polling with server-sent events if the number of open tabs grows.
- Read replicas for list and detail reads; keep the commit transaction on the primary.
- Metrics and alerts (queue depth, oldest queued row, lease expiries), and a real log pipeline.

## 13. Testing and CI

Counts from `pnpm turbo run test`, all passing:

| Package | Tests | Notes |
|---|---|---|
| `@lomi/core` | 115 | Evidence, values, carry-over on real fixture text, contracts |
| `@lomi/extraction` | 186 | Parser, audit, prompt snapshot, four adapters, factory |
| `@lomi/db` | 12 | Real Postgres: CHECKs, trigger, seed, sweep |
| `@lomi/api` | 53 | Real Postgres and Redis: one test per error code, status map, sweep |
| `@lomi/worker` | 17 | Real Postgres and Redis: claim, fencing, reconcile, shutdown, carry-over end to end |
| `@lomi/web` | 40 | Component and polling tests |
| `@lomi/scripts` | 5 | Adversarial PDF generation and handling |
| Total | 428 | |

CI (`.github/workflows/ci.yml`) runs on pushes to `master` and on pull requests, on ubuntu with Postgres 17 and
Redis 8 as services (Redis set to `noeviction`), `LLM_PROVIDER=fake`, no secrets. Steps: `pnpm install --frozen-lockfile`,
`pnpm turbo run lint`, `typecheck`, `test`, `build`.
