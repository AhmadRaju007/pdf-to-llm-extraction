# Logging

Moved from the README (section 7a).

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