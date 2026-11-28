# Known limits

Documented, not fixed. Moved from the README (section 11a). Step 10 removed three entries it fixed: the skippable
retry backoff, the page that did not recover from a 503, and duplicate version uploads and reviews.

Carry-over (`apps/worker/src/commit.ts`). The baseline is the latest earlier version that is `extracted`, reviewed or not.
It is conservative, and it means:

- Uploading again before reviewing loses the previous value and review context: the new version is compared with the
  unreviewed one.
- Going back to a value that was approved two versions earlier does not bring the approval back.
- Uploading v2 before v1 finishes supersedes v1, so v2 has no baseline and every value is pending.
- Carry-over on a reflowed or rewritten PDF was exercised only with the fake provider, which returns the same quotes
  every time. A real model quoting a different span was not tried.

Evidence and values:

- A quote that occurs twice is anchored to its first occurrence (`packages/core/src/extract/buildValues.ts`), so the
  highlight can land on the wrong line.
- Digits inside identifiers count for the number check (1500 is found in "INV-1500").
- A string value must match its quote apart from case, whitespace, edge punctuation, and quote and dash variants. A
  model that changes inner punctuation ("Q3 2025" for "Q3-2025") or joins a word hyphenated across a line gets a
  `value_not_in_evidence` gap, which the reviewer corrects. None of the 16 seeded values does this.
- The offset CHECKs only bind a found value. A gap row may carry `evidence_start` without `evidence_end` and SQL
  accepts it (tried by hand against the test database); the worker never writes one.
- Dates with a two-digit year ("10/14/25") are not read, so such a quote cannot support a date value.
- String values stored before Step 10 had edge punctuation stripped. They stay as stored; carry-over compares them
  with the new form as equal.

API:

- Two `POST /documents` with the same file make two documents, on purpose. A new version with the bytes of the current
  one returns that version with 200 and writes nothing, whatever its status: a failed current version is retried with
  Retry, not by uploading the same file again.
- Throttling counts per client IP and route in the API process's memory. Behind a proxy every client shares the
  proxy's address unless `TRUST_PROXY` is set (`docker-compose.prod.yml` sets `uniquelocal`;
  `api/test/web-origin.test.ts`). Several API replicas would each count on their own.
- `docker compose up` publishes the web and api ports on every interface, and there is no auth: anyone who can reach
  the machine can upload, review and retry. Postgres and Redis are on 127.0.0.1 only.

Web and nginx:

- No timestamps and no favicon.
- The CSP allows `connect-src` to any `http://localhost:*` and `http://127.0.0.1:*` port, because the API URL is a build
  argument and the target is one machine. `style-src` has `'unsafe-inline'`: the theme switcher, toaster and scroll lock
  inject `<style>` at runtime. The inline theme script is allowed by its sha256 in `docker/nginx.conf`, which has to be
  updated when that script changes; `apps/web/src/csp.test.ts` fails when the two drift. (They had drifted since UI
  4.1, so the image blocked the script until the final review; the corrected image was not re-checked in a browser.)
- The console shows one CSP report on load: zod 4 probes `Function('')` inside a try/catch to decide whether to compile
  its parsers, and falls back when it is blocked. `z.config({ jitless: true })` would silence it; not done.

Not verified:

- The single-VM deploy (`docker-compose.prod.yml`, `deploy/`, `docs/deploy-oracle.md`): the merged compose file
  parses; it was not run on a VM.
- `scripts/chaos.sh` and `scripts/load.ts` after the final review added the API-port check: unit-tested
  (`scripts/test`), not executed against a stack.
- Carry-over on reflowed or rewritten PDFs with a real model.
- The OpenAI and Google adapters against live APIs.
- The Anthropic `max_tokens` sizing (2048 + 1024 per field) against the live model: tested only against a stubbed
  transport. A full fake answer is about 220 tokens for 6 fields.
- The polling backoff in a browser during a real outage: covered by `apps/web/src/lib/polling.test.ts` only.
- Whether the worker's reconcile loop stalls when it boots before Redis is reachable. Reading BullMQ suggests it
  waits; not run. If it does, the heartbeat goes stale and the healthcheck reports the worker unhealthy.
