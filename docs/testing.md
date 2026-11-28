# Testing and CI

Moved from the README (section 13). Counts from `pnpm check` on 2026-11-28 after Step 10, all passing:

| Package | Tests | Notes |
|---|---|---|
| `@lomi/core` | 180 | Evidence (with the quote fold), values (money, number, percent, date, string as typed), carry-over on real fixture text, contracts, warning text |
| `@lomi/extraction` | 157 | Parser, prompt and boundary, four adapters (`max_tokens` from the field count), factory, timeout helper |
| `@lomi/db` | 13 | Real Postgres: CHECKs, trigger, seed, sweep |
| `@lomi/api` | 93 | Real Postgres and Redis: one test per error code (`rate_limited` included), status map, sweep, logging, CORS origins, helmet headers, identical uploads and reviews |
| `@lomi/worker` | 45 | Real Postgres and Redis: claim, fencing, reconcile pages and heartbeat, backoff order, size guard, shutdown, errors, config, carry-over end to end |
| `@lomi/web` | 92 | Component and polling tests (backoff after a failed fetch) |
| `@lomi/scripts` | 50 | Fixture audit (moved from extraction), adversarial PDF generation and handling |
| `@lomi/logger` | 21 | Redaction, error serializer, `LOG_LEVEL` |
| Total | 651 | |

CI (`.github/workflows/ci.yml`) runs on pushes to `master` and on pull requests, on ubuntu with Postgres 17 and
Redis 8 as services (Redis set to `noeviction`), `LLM_PROVIDER=fake`, no secrets. Steps: `pnpm install --frozen-lockfile`,
`pnpm turbo run lint`, `typecheck`, `test`, `build`.

db, api and worker tests run against real Postgres and Redis (`pnpm infra:up`: Postgres on localhost:54329, Redis on
63799). The LLM is never called in tests: worker and api tests use the fake provider, the real adapters stubbed SDK
transports.
