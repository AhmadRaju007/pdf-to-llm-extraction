# PDF extraction with human review and carry-over

Upload a PDF (invoice, lease or market report). A worker asks an LLM for a fixed set of fields, each with a
verbatim quote from the document as evidence. A person approves or corrects each value. When a new version of
the same document is uploaded, values whose evidence and value did not change keep their review; the rest go
back to pending.

More detail, moved out of this file: [extraction, evidence, carry-over and open decisions](docs/extraction.md),
[errors](docs/errors.md), [logging](docs/logging.md), [faults, chaos and load](docs/chaos-and-load.md),
[known limits](docs/known-limits.md), [testing and CI](docs/testing.md).

## 1. Run it

Prerequisites: Docker. For development also Node 24 (`.nvmrc`) and pnpm 10.33 (`packageManager` in `package.json`).

```sh
cp .env.example .env      # then set LLM_API_KEY, or set LLM_PROVIDER=fake to run with no key
docker compose up
```

`pull_policy: build` in `docker-compose.yml` builds every image from the current source on each `up`, so `--build` is
not needed (checked on Docker Compose 2.30: a plain `up` ran the build).

| What | URL |
|---|---|
| Web | http://localhost:5173 |
| API | http://localhost:3001 (`GET /health`) |

The defaults avoid 3000, 5432, 6379 and 8080, which were busy on the build machine. All are overridable: `WEB_PORT`,
`API_PORT`, `POSTGRES_PORT` (54329), `REDIS_PORT` (63799). Postgres and Redis are published on 127.0.0.1 only.
`VITE_API_URL` is a build argument of the web image, so a changed `API_PORT` reaches the web app on the next `up`.
`migrate` runs `prisma migrate deploy` and an insert-only seed of v1 of the three fixture documents, then exits; the
worker extracts them as soon as it is up.

### What to click first

1. Open the invoice and approve the 5 values.
2. Upload `fixtures/documents/invoice-001.v2.pdf` as a new version.
3. When it finishes, the summary reads "2 changed since v1, 3 carried over". Due date and total are pending again;
   the other three keep their approval, shown as carried over.

Checked in a browser on a clean stack (fake provider) and in headless Chromium at 1280 and 390 px. There is no browser
test suite in the repo or in CI.

### Provider and limits

| Variable | Meaning |
|---|---|
| `LLM_PROVIDER` | `anthropic` (default), `openai`, `google`, `fake` (canned answers keyed to the fixtures, no key) |
| `LLM_API_KEY`, `LLM_MODEL` | One key for whichever SDK is chosen; model optional for anthropic (default `claude-opus-5-5`) |
| `WORKER_CONCURRENCY` | Jobs per worker, default 4 |
| `MAX_DOCUMENT_CHARS` | Parsed text over this fails with `document_too_long` before any model call (default 200000) |
| `THROTTLE_ENABLED`, `THROTTLE_LIMIT`, `THROTTLE_TTL_MS` | The three POST routes, per client IP: 120 a minute by default |

A bad LLM config does not stop the worker from booting: each job fails with `llm_not_configured` and says what to set.
After fixing `.env`, run `docker compose up -d worker` (`restart` does not reload `.env`); the failed versions are
requeued on that boot.

Dev loop: `pnpm install`, `pnpm infra:up` (Postgres and Redis only), `pnpm check` (lint, typecheck, test, build, as CI).

## 2. Layout and why

| Path | Role |
|---|---|
| `apps/api` | NestJS HTTP API: upload, list, detail, review, retry, health. Writes versions and reviews, enqueues wake-ups, runs its own lease sweep |
| `apps/worker` | BullMQ worker: claim, parse, call the LLM, commit. Also the reconciler and the lease sweep |
| `apps/web` | React + Vite SPA: list, detail with each value beside its highlighted quote, review dialog, version upload |
| `packages/core` | Pure logic, no I/O, also imported by the browser: field registry, evidence matcher, value canonicalisers, carry-over, error codes, zod contracts, queue constants. The rules api, worker and web must agree on live here once |
| `packages/db` | Prisma schema, SQL migrations (CHECKs, the reviews trigger), seed, lease-sweep SQL |
| `packages/extraction` | PDF parsing (`unpdf`), prompt, output schema, the four LLM adapters |
| `packages/logger` | The pino wrapper every service logs through ([logging](docs/logging.md)) |
| `scripts` | `audit-fixtures` (the PDF audit, `scripts/lib/audit`: only scripts use it, so it moved here from `packages/extraction` in Step 10), `make-adversarial`, `run-live`, `chaos.sh`, `load.ts` |
| `fixtures` | The four PDFs, `documents.json`, `expected-fields.json`; `adversarial/` holds the injected PDF and is never seeded |

Why: the evidence and carry-over rules must give the same answer in the worker that writes values, the API that
checks corrections and the browser that explains them, so they live once in `packages/core` with no I/O.

## 3. Data model and why

| Table | Holds |
|---|---|
| `documents` | One row per logical document; `current_version` |
| `document_versions` | One row per upload: `file_bytes` (bytea), `file_sha256`, `parsed_text`, `warnings`, `status` (queued, extracting, extracted, failed, superseded), `attempt`, `attempt_limit`, `lease_expires_at`, last error |
| `extraction_runs` | One row per attempt: provider, model, prompt version, the request, the raw response, error, `duration_ms` |
| `extracted_values` | One row per (version, field): value, evidence, offsets, gap reason, `previous_value_id`, `change_reason` |
| `reviews` | Append-only decisions: `approved` or `corrected`, `corrected_value`, `note`, `carried_from_review_id` |

Enforced in SQL, not only in code (`packages/db/prisma/migrations/*/migration.sql`, probed in
`db/test/migration.test.ts`):

- A value row is a value or a gap with a reason; a found value carries evidence and `0 <= start < end` offsets.
- A correction has a `corrected_value`, an approval has none. `extracting` requires a lease, `failed` an error code,
  `attempt <= attempt_limit`.
- Unique on (document, version), (version, field) and (version, attempt). `reviews` has a trigger that raises on UPDATE
  or DELETE: a correction is a new row, the current state of a value is its latest review by `seq`.

Why: the parsed text is stored per version and evidence offsets point into it, so a parser upgrade cannot move an old
highlight. The extracted value is never overwritten, so the model output, the correction and the history all stay. PDF
bytes in bytea keep one system to back up (10 MB cap). `file_sha256` makes an upload of the current version's bytes
return that version with 200 and write nothing, checked under the same `FOR UPDATE` as the version insert (20
concurrent identical uploads make one version, `api/test/behaviour.test.ts`). A review equal to the latest one writes
no row. `attempt` only counts up (by code: the claim is the only write that increments it); retry raises
`attempt_limit` instead, so every attempt keeps its run row.

## 4. Redis vs Postgres

Postgres owns all state. Redis only carries wake-up jobs and is disposable: no volume, no persistence, `noeviction`.

- The job id is `extract-<versionId>-<attempt>`, so a duplicate enqueue is ignored. An enqueue that fails at upload is
  swallowed: the upload still returns 202 and the reconciler picks the row up.
- The reconciler re-adds a job for every `queued` row with attempts left, oldest first, in keyset pages of
  `RECONCILE_BATCH_SIZE` (500). After `FLUSHALL` the next pass restores the queue (`worker/test/reconcile.test.ts`).
  Each successful pass touches a heartbeat file, and the worker's compose healthcheck fails when it is older than
  30 s (by hand: a frozen worker turned unhealthy within a minute and healthy 6 s after it resumed).
- The claim is one guarded UPDATE (`queued -> extracting`, `attempt + 1`, a 30 s lease on the database clock) that
  inserts the run row in the same transaction (`apps/worker/src/claim.ts`). The lease is extended every 10 s.
- Fencing: every worker write to a version or its run row carries `status = 'extracting' AND attempt = mine`, so a
  worker that lost its lease writes nothing. Three writes are deliberately not fenced that way: `requeueNotConfigured`
  at boot (no attempt owns the row), `closeSupersededRun` (touches only the run of a superseded version) and the
  sweep (lease expiry is its fence).
- Commit is one transaction under `SELECT ... FOR UPDATE` on the document row: values, carried reviews and the status
  change together (`apps/worker/src/commit.ts`).
- The lease sweep (`packages/db/src/sweep.ts`, `FOR UPDATE SKIP LOCKED`) runs every 5 s in both the worker and the API,
  so a stuck row recovers with no worker alive: expired lease -> `queued`, or `failed` at the attempt limit.
- A transient LLM error requeues with a delay of 2 s x attempt. The delayed job is added before the row is released,
  so a reconcile pass cannot add the same job id without the delay (`worker/test/errors.test.ts`).

## 5. Try to break it

The full table, with how each row was verified and the measured times, and the load test are in
[docs/chaos-and-load.md](docs/chaos-and-load.md). `scripts/chaos.sh` and `scripts/load.ts` run on the fake provider
only and check five SQL invariants after every scenario (nothing stuck queued or extracting, no duplicate values or
runs, runs equal attempts, every extracted version complete, no open run on a settled version).

| Fault | What happens |
|---|---|
| Worker SIGKILL mid-extraction | Lease expires after 30 s, the sweep requeues, another claim extracts it (chaos: 41 s, attempt 2) |
| Redis `FLUSHALL`, worker running or restarted | The next reconcile pass re-adds the jobs (chaos: 17 s and 21 s) |
| v2 uploaded while v1 extracts | v1 `superseded`, its run closed in the same transaction, its worker fenced out; v2 extracts |
| Double retry, double review, 20 identical uploads | One 202 and one 409; one review row; one new version |
| SIGTERM on the worker | Released to `queued` while attempts remain, else `attempts_exhausted` with Retry |
| Redis down during upload | 202 anyway; drained 7.9 s after Redis returned (load scenario 5) |
| Postgres down | 503 `database_unavailable`, no stack in the body; the page keeps polling with a backoff up to 30 s (`polling.test.ts`; not tried in a browser) |
| LLM transient, permanent, timeout, bad config | Retry with delay then `attempts_exhausted`; `llm_permanent` at once; 60 s call and 180 s job limits; `llm_not_configured` |
| Parsed text over `MAX_DOCUMENT_CHARS` | `document_too_long` naming the length and the limit, no model call |
| A flood of POSTs | 429 `rate_limited` with `Retry-After` |
| Instructions hidden in the PDF | Parse warning shown with the hidden line; the live model kept the visible total (5230.29, not 9999.00) |

The chaos and load figures were measured before Step 10 and not rerun after it; start `lomiv` with
`THROTTLE_ENABLED=false` to rerun them.

## 6. What was cut

- **Chunking and long documents.** One request per document keeps every quote checkable against one stored text;
  over `MAX_DOCUMENT_CHARS` the version fails visibly instead.
- **Auth and reviewer identity.** The target is `docker compose` on one machine; a review row records what was decided,
  not who decided it.
- **Delete.** Reviews are append-only and versions are history; a delete endpoint would need a retention design first.
- **OCR.** A scan with no text layer fails with `parse_failed` and says to upload a text-based PDF.
- **In-page PDF rendering.** The detail page shows the stored parsed text, which is what the evidence offsets point
  into; a rendered page would need a second mapping from text to page coordinates.
- **SSE.** Polling every 2 s while something is in flight is enough for one machine (see section 7).
- **Live runs of the OpenAI and Google adapters.** They are tested against stubbed SDK transports only; only
  Anthropic ran live (`docs/live-run.md`).
- Also not done: deployment, multi-tenancy, TLS, image slimming (api about 710 MB), pagination, timestamps and a
  favicon in the UI, metrics. Limits that are documented but not fixed are in
  [docs/known-limits.md](docs/known-limits.md).

## 7. At 10,000 documents

- Move PDF bytes to object storage and keep only a key and sha256 in Postgres.
- Replace the reconciler's scan of queued rows with an outbox table drained by the worker, or LISTEN/NOTIFY on insert,
  so a pass costs the new rows rather than every queued one.
- Paginate and filter `GET /documents` (it returns the whole list today) with keyset pagination and an index for the
  sort and status filter.
- Partition or age out `extraction_runs`: it stores the full request and raw response per attempt.
- Run several worker replicas (claim and fencing already allow it) and tune `WORKER_CONCURRENCY` against the
  provider's rate limits; add per-provider backoff on 429 and a budget cap.
- Move throttling counters to Redis so several API replicas share them.
- Replace polling with server-sent events once the number of open tabs grows.
- Read replicas for list and detail reads; the commit transaction stays on the primary.
- Metrics and alerts (queue depth, oldest queued row, lease expiries) and a real log pipeline.
