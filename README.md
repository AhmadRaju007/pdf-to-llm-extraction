# PDF extraction with human review and carry-over

Upload an invoice, lease or market report. An LLM extracts a fixed set of fields, **each with a verbatim quote as
evidence**. A person approves or corrects each value. Upload a new version and every value whose evidence and value
did not change **keeps its review**; the rest go back to pending.

![Architecture: web, api, Postgres, Redis, worker, LLM](docs/diagrams/architecture.png)

**At a glance**

- **Postgres owns all state.** Redis only carries wake-up jobs; flush it and the reconciler rebuilds the queue.
- **Evidence is the product.** A value is kept only if its quote is in the stored text and the value is in its quote.
  Anything else is a gap with a coded reason, never a guess.
- **Reviews are append-only.** A correction is a new row; the latest by `seq` wins; carry-over copies it forward.
- **Worker writes are fenced** by `status = 'extracting' AND attempt = mine`, so a worker that lost its lease
  writes nothing (three deliberate exceptions, listed in section 4).

| Read next | For |
|---|---|
| [docs/extraction.md](docs/extraction.md) | Prompt, evidence and value checks, carry-over rules, open decisions |
| [docs/chaos-and-load.md](docs/chaos-and-load.md) | Every fault, how it was verified, measured times, load figures |
| [docs/errors.md](docs/errors.md) · [docs/logging.md](docs/logging.md) | Error codes and HTTP statuses · log events and what is never logged |
| [docs/known-limits.md](docs/known-limits.md) · [docs/testing.md](docs/testing.md) | Documented limits · test counts and CI |

## 1. Run it

```sh
cp .env.example .env      # set LLM_API_KEY, or LLM_PROVIDER=fake to run with no key
docker compose up         # web http://localhost:5173 · api http://localhost:3001/health
```

`pull_policy: build` rebuilds every image from source on each `up` (checked on Compose 2.30), so no `--build`.
Postgres (54329) and Redis (63799) are published on 127.0.0.1 only; web and api are published on every interface and
have no auth, so run this on a network you trust. `migrate` seeds v1 of the three fixtures and the
worker extracts them at once.

**What to click first:** open the invoice → approve the 5 values → upload `fixtures/documents/invoice-001.v2.pdf` as
a new version → the summary reads "2 changed since v1, 3 carried over" (due date and total pending again).

| Variable | Default | Meaning |
|---|---|---|
| `LLM_PROVIDER` · `LLM_API_KEY` · `LLM_MODEL` | `anthropic` · none · `claude-opus-5-5` | Also `openai`, `google`, `fake` (canned answers, no key) |
| `WORKER_CONCURRENCY` | 4 | Jobs per worker |
| `MAX_DOCUMENT_CHARS` | 200000 | Longer text fails `document_too_long` before any model call |
| `THROTTLE_LIMIT` per `THROTTLE_TTL_MS` | 120 per 60 s | Uploads and reviews (three POST routes; Retry is not throttled), per client IP; `THROTTLE_ENABLED=false` turns it off |

A bad LLM config never stops the worker: each job fails `llm_not_configured` and says what to set. That covers a
missing key or model and one the provider rejects (HTTP 401, 403, 404). Fix `.env`, then
`docker compose up -d worker` (`restart` does not reload `.env`); the worker requeues those documents on boot. Dev loop: `pnpm install`, `pnpm infra:up`,
`pnpm check` (lint, typecheck, test, build, as CI).

## 2. Layout and why

```
apps/api              NestJS: upload, list, detail, review, retry, health; enqueues; runs a lease sweep
apps/worker           BullMQ: claim → parse → LLM → evidence check → commit; reconciler; lease sweep
apps/web              React SPA: list, value beside its highlighted quote, review dialog, version upload
packages/core         Pure rules shared by api, worker and browser: evidence, values, carry-over, errors, contracts
packages/db           Prisma schema, hand-written SQL constraints and the reviews trigger, seed, sweep SQL
packages/extraction   PDF parsing (unpdf), prompt, output schema, four LLM adapters
packages/logger       The one pino wrapper (docs/logging.md)
scripts               chaos.sh, load.ts, run-live, make-adversarial, audit-fixtures (+ lib/audit, the PDF audit)
fixtures              The given PDFs and expected fields; adversarial/ is never seeded
```

**Why:** the worker that writes a value, the API that checks a correction and the browser that explains a gap must
apply the same rule, so each rule lives once in `packages/core`, which has no I/O.

![One upload, end to end](docs/diagrams/pipeline.png)

## 3. Data model and why

![Database schema](docs/diagrams/schema.png)

| Rule | Where it is enforced |
|---|---|
| A value is a value with evidence and `0 <= start < end` offsets, or a gap with a reason | SQL CHECK |
| A correction has a `corrected_value`, an approval has none | SQL CHECK |
| `extracting` needs a lease, `failed` an error code, `attempt <= attempt_limit` | SQL CHECK |
| One version number per document, one value per field, one run per attempt | SQL UNIQUE |
| `reviews` is never updated or deleted | trigger |
| `attempt` only counts up (the claim is the only increment; Retry raises `attempt_limit`) | code |

All probed in `packages/db/test/migration.test.ts`. **Why:**

- **Parsed text stored per version** → evidence offsets point into it, so a parser upgrade cannot move an old highlight.
- **Corrections as new rows** → the model output, the correction and the history all survive.
- **PDF bytes in bytea** (10 MB cap) → one system to back up.
- **`file_sha256`** → uploading the current version's bytes again returns it with 200 and writes nothing, decided under
  the same row lock as the insert (20 concurrent identical uploads make one version). A review equal to the latest one
  writes no row either, unless the latest one was carried over: approving that is recorded as a new decision.

## 4. Redis vs Postgres

![Version lifecycle](docs/diagrams/lifecycle.png)

| Concern | How |
|---|---|
| Duplicate jobs | Job id `extract-<versionId>-<attempt>`; BullMQ ignores a second add |
| Redis lost or flushed | Reconciler re-adds queued rows every 5 s, oldest first, in pages of `RECONCILE_BATCH_SIZE` (500) |
| Redis down at upload | Enqueue failure is swallowed; upload still answers 202; the reconciler catches up |
| Two workers, one row | Claim is one guarded UPDATE: `queued → extracting`, `attempt + 1`, 30 s lease on the database clock, run row in the same transaction |
| A worker that lost its lease | Every write is fenced on `status` and `attempt`. Three are not, by design: `requeueNotConfigured` at boot (no attempt owns the row), `closeSupersededRun` (touches only the run of a superseded version) and the sweep (lease expiry is its fence) |
| A crashed worker | Lease sweep in **both** worker and API (`FOR UPDATE SKIP LOCKED`): expired → `queued`, or `failed` at the limit |
| Partial commit | One transaction under `SELECT … FOR UPDATE` on the document: values, carried reviews, status |
| Retry storm | Delay 2 s × attempt; the delayed job is added *before* the row is released, so a reconcile pass cannot skip it |
| A review during the next version's commit | The review locks its value row `FOR NO KEY UPDATE`, which the commit's foreign-key check does not wait for, so the two cannot deadlock (`api/test/behaviour.test.ts`) |
| A hung worker | Each reconcile pass touches a heartbeat file; the compose healthcheck fails past 30 s (by hand: frozen → unhealthy in under a minute, healthy 6 s after resuming) |

## 5. Try to break it

`scripts/chaos.sh` and `scripts/load.ts` run on the fake provider only and check five SQL invariants after every
scenario. Full table with how each row was verified: [docs/chaos-and-load.md](docs/chaos-and-load.md).

| Fault | Outcome |
|---|---|
| Worker SIGKILL mid-extraction | Lease expires, sweep requeues, attempt 2 extracts (chaos: 41 s) |
| Redis `FLUSHALL`, worker running / restarted | Next reconcile pass re-adds the jobs (17 s / 21 s) |
| v2 uploaded while v1 extracts | v1 `superseded` in the same transaction, its worker fenced out, v2 extracts |
| Double retry · double review · 20 identical uploads | One 202 + one 409 · one review row · one new version |
| SIGTERM on the worker | Released to `queued`, or `attempts_exhausted` with Retry on the last attempt |
| Redis down during 50 uploads | All 202; drained 7.9 s after Redis returned |
| Postgres down | 503 `database_unavailable`, no stack; the page backs off up to 30 s (unit-tested, not tried in a browser) |
| LLM transient · permanent · slow · misconfigured | Retry then `attempts_exhausted` · fail at once · 60 s call / 180 s job · `llm_not_configured` |
| Text over `MAX_DOCUMENT_CHARS` · a flood of POSTs | `document_too_long`, no model call · 429 `rate_limited` with `Retry-After` |
| Instructions hidden in the PDF | Warning shown with the hidden line; in one live run (prompt `extract-v1`, not repeated on `extract-v2`) the model kept 5230.29, not 9999.00 |

Chaos and load figures predate Step 10 and were not rerun; start `lomiv` with `THROTTLE_ENABLED=false` to rerun them.

## 6. What was cut

| Cut | Why |
|---|---|
| Chunking, long documents | One request per document keeps every quote checkable against one stored text; over the limit fails visibly |
| Auth, reviewer identity | Target is one machine; a review records what was decided, not who |
| Delete | Reviews are append-only and versions are history; needs a retention design first |
| OCR | A scan fails `parse_failed` and says to upload a text-based PDF |
| In-page PDF rendering | Evidence offsets point into the parsed text; a rendered page needs a text-to-coordinates map |
| SSE | Polling every 2 s while something is in flight is enough for one machine |
| Live OpenAI and Google runs | Tested against stubbed SDK transports only; only Anthropic ran live (`docs/live-run.md`) |

Also not done: auth, multi-tenancy, image slimming (api ≈ 710 MB), pagination, timestamps, favicon, metrics. A
single-VM deploy with Caddy HTTPS exists as a compose override ([docs/deploy-oracle.md](docs/deploy-oracle.md)); it
is not verified. Everything known but unfixed: [docs/known-limits.md](docs/known-limits.md).

## 7. At 10,000 documents

- PDF bytes to object storage; keep the key and sha256 in Postgres.
- Replace the reconciler's scan with an outbox table or LISTEN/NOTIFY, so a pass costs the new rows, not every queued one.
- Keyset pagination and filters on `GET /documents`, with an index for the sort and status filter.
- Partition or age out `extraction_runs` (full request and response per attempt).
- Several worker replicas (claim and fencing allow it); tune concurrency to provider rate limits; backoff on 429 and a
  budget cap.
- Throttle counters in Redis so API replicas share them.
- Server-sent events instead of polling; read replicas for list and detail; metrics and alerts on queue depth, oldest
  queued row and lease expiries.
