# Testing and CI

Moved from the README (section 13). Counts from `pnpm turbo run lint typecheck test build --force` on 2026-11-29 after Step 11, 32 of 32 tasks, all passing:

| Package | Tests | Notes |
|---|---|---|
| `@lomi/core` | 182 | Evidence (with the quote fold), values (money, number, percent, date, string as typed), carry-over on real fixture text, contracts, warning text |
| `@lomi/extraction` | 170 | Parser, prompt and boundary, four adapters (`max_tokens` from the field count; a rejected key or unknown model is `llm_not_configured`), factory, timeout helper |
| `@lomi/db` | 21 | Real Postgres: a probe for every CHECK, unique and the trigger, seed, sweep |
| `@lomi/api` | 99 | Real Postgres and Redis: one test per error code (`rate_limited` included), status map, sweep, logging, CORS origins, `TRUST_PROXY`, helmet headers, identical uploads and reviews, a review on a carried-over value, a review racing a commit |
| `@lomi/worker` | 46 | Real Postgres and Redis: claim, fencing, reconcile pages and heartbeat, backoff order, size guard, shutdown, errors, config, carry-over end to end |
| `@lomi/web` | 158 | Component and polling tests (backoff after a failed fetch, a failed refetch keeps the page, identical upload message), the CSP hash against `index.html` |
| `@lomi/scripts` | 75 | Fixture audit (moved from extraction), adversarial PDF generation and handling, the API target check of `load` and `chaos` |
| `@lomi/logger` | 21 | Redaction, error serializer, `LOG_LEVEL` |
| Total | 772 | |

CI (`.github/workflows/ci.yml`) runs on pushes to `master` and on pull requests, on ubuntu with Postgres 17 and
Redis 8 as services (Redis set to `noeviction`), `LLM_PROVIDER=fake`, no secrets. Steps: `pnpm install --frozen-lockfile`,
`pnpm turbo run lint`, `typecheck`, `test`, `build`.

db, api and worker tests run against real Postgres and Redis (`pnpm infra:up`: Postgres on localhost:54329, Redis on
63799). The LLM is never called in tests: worker and api tests use the fake provider, the real adapters stubbed SDK
transports.
