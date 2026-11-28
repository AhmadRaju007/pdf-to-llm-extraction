# Errors

Moved from the README (section 7). Every new code is added in four places in one change: `ERROR_CODES` and
`ERROR_MESSAGES` in `packages/core/src/contracts/errors.ts`, `HTTP_STATUS` in `apps/api/src/common/http.ts`, a test in
`apps/api/test/errors.test.ts`, and this table.

Every response is an envelope. Success: `{success: true, data}`. Failure:
`{success: false, data: null, message, code, requestId}`. Messages say what to do next. `requestId` is the same value
as the `x-request-id` response header; every coded error built by `respond()` and the exceptions filter carries it,
`internal_error` included (`apps/api/src/common/http.ts`, `all-exceptions.filter.ts`).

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
| `database_unavailable` | 503 | `document_too_long` | 500 |
| `rate_limited` | 429 | | |

Codes from `parse_failed` to `worker_shutdown`, and `document_too_long`, are written by the worker and shown on the version. `lease_expired` and
`attempts_exhausted` are also written by the lease sweep, which runs in the API as well as in the worker; retry closes
an expired run row with `lease_expired`. `version_superseded` is only ever written to a run row (by the upload
transaction or by the worker), never to a version. API routes do not return any of these (comment in `http.ts`).
When the worker fails a version with `attempts_exhausted`, the message has the form "Extraction failed after N
attempt(s). Last error (code): <first sentence of that error> Use Retry to try again."; the run row keeps the last
error's own code. The sweep writes its own messages for the same code.
`rate_limited` (429) answers a throttled `POST /documents`, `POST /documents/:id/versions` or `POST /values/:id/review`
(`@nestjs/throttler`, per client IP and route; `THROTTLE_LIMIT` per `THROTTLE_TTL_MS`, off with `THROTTLE_ENABLED=false`)
and carries `Retry-After` (`api/test/errors.test.ts`). `document_too_long` fails a version whose parsed text is longer
than `MAX_DOCUMENT_CHARS` (default 200000) before any model call; the message names both numbers
(`worker/test/errors.test.ts`).

`llm_not_configured` covers every failure that only a change to `.env` can fix: an unsupported `LLM_PROVIDER`, a
missing `LLM_API_KEY` or `LLM_MODEL` (`extraction/test/factory.test.ts`), a key the provider rejects (HTTP 401 or 403;
for Google also HTTP 400 with reason `API_KEY_INVALID`) and a model the provider does not know (HTTP 404)
(`extraction/test/anthropic.test.ts`, `openai.test.ts`, `google.test.ts`). The message names the variable to check and
ends with the same instruction: run `docker compose up -d worker`. It fails the version at once with no retry, and a
worker that boots with a usable config puts those versions back to `queued` (`worker/test/errors.test.ts`). Any other
4xx stays `llm_permanent`.
