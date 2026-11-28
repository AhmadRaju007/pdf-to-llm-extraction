# CLAUDE.md

`AGENTS.md` is a symlink to this file, so every agent reads the same text. Edit `CLAUDE.md`.

`README.md` is the design record: seven numbered sections that each state a decision, why it was made, and the test or script that proves it; the detail lives in `docs/` (`extraction.md`, `errors.md`, `logging.md`, `chaos-and-load.md`, `known-limits.md`, `testing.md`). Read the part for the area you are about to change before changing it. `PROGRESS.md` is the build log, one row per slice with what verified it. `.claude/CLAUDE.md` holds how work is planned and delegated to the `implementer` subagent (`.claude/agents/implementer.md`).

## Code style (strict)

Readability over micro-optimization. Descriptive names (no single letters), no nested ternaries, early returns, small helpers over dense blocks, intermediate variables over long chains. Comments only where the logic isn't obvious. If something feels dense, refactor it into simpler steps.

## What this is

PDF extraction with human review and carry-over. A person uploads an invoice, lease or market report; a worker asks an LLM for a fixed set of fields, each with a verbatim quote from the document as evidence; a person approves or corrects each value. When a new version of the same document is uploaded, values whose evidence and value did not change keep their review and the rest go back to pending. pnpm 10.33 + Turborepo monorepo, Node >= 24, packages scoped `@lomi/*`.

```
apps/
  api/      # NestJS HTTP API: upload, list, detail, review, retry, health; enqueues wake-ups; runs its own lease sweep
  worker/   # BullMQ worker: claim, parse, call the LLM, commit; also the reconciler and the lease sweep
  web/      # React SPA: list, detail with each value beside its highlighted quote, review dialog, version upload
packages/
  core/        # Pure logic, no I/O: field registry, evidence matcher, value canonicalisers, carry-over, error codes, zod contracts, queue constants
  db/          # Prisma schema, SQL migrations (CHECKs and the reviews trigger), seed, lease-sweep SQL, test database helper
  extraction/  # PDF parsing (unpdf), prompt, output schema, the four LLM adapters
  logger/      # The pino wrapper every service logs through
scripts/    # audit-fixtures (the PDF audit, scripts/lib/audit), make-adversarial, run-live, chaos.sh, load.ts (a workspace package, @lomi/scripts)
fixtures/   # The given PDFs, documents.json, expected-fields.json; adversarial/ holds the injected PDF
docs/       # The README's detail pages, and the outputs of the audit, live, chaos and load runs
deploy/     # Single-VM production override: Caddyfile, prod.env.example, setup-vm.sh (with docker-compose.prod.yml, docs/deploy-oracle.md)
```

Stack: NestJS 11 (plain `tsc` build; SWC only under Vitest, for decorators), TypeScript 5.9 strict with `noUncheckedIndexedAccess`, NodeNext ESM, Postgres 17 via Prisma 6, Redis 8 + BullMQ, zod 4, pino, React 19 + Vite 8 + TanStack Query + react-router 7 + Tailwind v4 + shadcn/ui, Vitest 5, oxlint.

## Daily commands

```bash
cp .env.example .env && docker compose up      # whole stack: web on :5173, api on :3001
pnpm install
pnpm infra:up                                   # postgres (:54329) + redis (:63799) only; the tests need both
pnpm check                                      # lint + typecheck + test + build, the same four steps CI runs
pnpm turbo run test --filter=@lomi/worker       # one package (turbo builds what it depends on first)
pnpm --filter @lomi/api dev                     # tsx watch; same for @lomi/worker. @lomi/web runs vite
```

Verification after a task is typecheck plus the tests of every package you touched, with the real output read, not assumed. Run `pnpm check` before anything is pushed.

Workspace packages are consumed from their `dist/` (see each `exports`), not from source. Turbo handles that through `dependsOn: ["^build"]`, but a tool run directly inside one package sees the last build of its dependencies. After editing `packages/core`, rebuild it (`pnpm turbo run build --filter=@lomi/core`) before trusting a typecheck or test in an app.

Config is plain environment variables, documented in `.env.example`. `.env` is gitignored and holds the real `LLM_API_KEY`: never commit it, print it or paste it into a log. Compose passes its own values to the containers; on the host nothing loads `.env`, so api and worker need `DATABASE_URL` and `REDIS_URL` exported. `docker compose restart worker` does not re-read `.env`; use `docker compose up -d worker`. Every image is rebuilt from source on each `up` (`pull_policy: build`), so `--build` is not needed.

Use `LLM_PROVIDER=fake` for anything local. It needs no key and answers from canned outputs keyed to the fixtures (`packages/extraction/src/llm/fake-outputs.ts`), so the whole stack runs offline. `load` and `chaos` refuse to start unless the worker reports the fake provider; keep it that way. The only script that spends real tokens is `pnpm --filter @lomi/scripts live:run`, and it runs only when asked for.

## Tests

Vitest everywhere. Tests live in `test/**/*.test.ts` in every package except `apps/web`, where they sit beside the source (`src/**/*.test.tsx`, jsdom).

db, api and worker tests run against real Postgres and Redis. Never write a test that mocks Prisma or the service layer: it passes when the production query is broken. Each database-backed test file gets its own database from `createTestDatabase('lomi_test_<name>')` (`@lomi/db/testing`), which drops, recreates and migrates it. The name is the isolation, so a new test file needs a name no other file uses. API tests build the real Nest application with `makeApp` (`apps/api/test/helpers.ts`) under its own BullMQ prefix; worker tests use `apps/worker/test/helpers.ts`. Files in one package run in sequence (`fileParallelism: false`).

The LLM is never called in tests. Worker and API tests use the fake provider; the three real adapters are tested against stubbed SDK transports. CI has no secrets and must stay that way.

- Test names state what the system does ("a stale commit is rejected: the old worker writes no values and changes nothing"), so a red line in CI names the broken promise.
- The parsed text of the four fixtures is snapshotted in `packages/core/test/fixtures-text/*.txt`, written by `pnpm --filter @lomi/extraction snapshot`. A change to parsing or text normalisation means regenerating them and checking that every quote in `fake-outputs.ts` still occurs in the new text.
- The prompt has a snapshot test. A deliberate prompt change bumps `PROMPT_VERSION` in `packages/extraction/src/prompt.ts` in the same change.
- A new SQL constraint ships with a probe test in `packages/db/test/migration.test.ts` that tries to violate it.

## Database

The schema is `packages/db/prisma/schema.prisma`. Apps import the client, the model types and the enums from `@lomi/db`, never from `@prisma/client`.

- The CHECK constraints, the uniques and the trigger on `reviews` are written by hand in `packages/db/prisma/migrations/*/migration.sql`; the Prisma schema cannot express them. So never `prisma db push`, never edit a migration that has been applied, and add a new migration folder for every change.
- Invariants belong in SQL, not only in code: a value row is a value or a gap, a found value carries evidence and offsets, `extracting` requires a lease, `failed` requires an error code. When you add a state or a column that has a rule, add the constraint.
- `reviews` is append-only; the trigger raises on UPDATE and DELETE. A correction is a new row, and an extracted value is never overwritten. The current state of a value is its latest review by `seq`.
- `attempt` only counts up. The claim is the only write that increments it. Retry raises `attempt_limit` instead of resetting `attempt`, because `extraction_runs` is unique on (version, attempt) and keeps every attempt.
- Enum values are the stored values (lowercase snake case); only the type name is mapped. Do not `@map` a value.
- The claim, commit, sweep and fenced writes are raw SQL on purpose (guarded UPDATEs, `FOR UPDATE`, `SKIP LOCKED`, the database clock). Do not rewrite them as Prisma model calls.

## Architecture

- Postgres owns all state. Redis only carries wake-up jobs and is disposable: no volume, no persistence, `noeviction`. Nothing may live in Redis that the reconciler cannot rebuild from Postgres. The job id is `extract-<versionId>-<attempt>` (`packages/core/src/queue.ts`), so a duplicate enqueue is ignored. An enqueue that fails at upload is swallowed on purpose; the upload still returns 202 and the reconciler picks the row up.
- A version moves `queued -> extracting -> extracted | failed`, or to `superseded` when a newer upload arrives. The claim is one guarded UPDATE that takes the lease and inserts the run row in the same transaction (`apps/worker/src/claim.ts`).
- Fencing: every worker write to a version or its run row carries `status = 'extracting' AND attempt = mine`, so a worker that lost its lease writes nothing. A new worker write is fenced the same way. The three deliberate exceptions and why are in README section 4 (Redis vs Postgres); do not add a fourth without the same kind of argument.
- Commit is one transaction under `SELECT ... FOR UPDATE` on the document row: values, carried reviews and the status change together (`apps/worker/src/commit.ts`).
- The lease sweep (`packages/db/src/sweep.ts`) runs in both the worker and the API, so a stuck row recovers with no worker alive.
- `packages/core` is pure and is imported by the browser. It builds with `types: []`, so a Node API there fails the build. Rules that api, worker and web must agree on (evidence, value checks, carry-over, error codes, contracts, timing constants) live there once; do not restate one in an app.
- Evidence is the product. A found value must have a quote that occurs in the stored parsed text, and the value must be supported by its own quote. Anything else becomes a gap with a coded reason, never a guessed value. Money, number and percent are decimal strings; no floats.
- Carry-over compares evidence and value against the latest earlier `extracted` version and is deliberately conservative: when the evidence is ambiguous the value goes back to pending (`packages/core/src/carryover`, `docs/extraction.md`, `docs/known-limits.md`).
- Errors: services return `Result` (`ok` / `err` from `@lomi/core`) and never throw for an expected failure. Controllers answer through `respond()` (`apps/api/src/common/http.ts`), which is the only place a code becomes an HTTP status. Every response is an envelope, and every error body carries `requestId`. A new error code is added in four places in one change: `ERROR_CODES` and `ERROR_MESSAGES` in `packages/core/src/contracts/errors.ts`, `HTTP_STATUS` in `http.ts` (typecheck fails without it), a test in `apps/api/test/errors.test.ts`, and the table in `docs/errors.md`. Messages tell the person what to do next.
- LLM: one interface and four adapters (`packages/extraction/src/llm`), chosen by environment only in `factory.ts`. A bad config never stops the worker from booting; each job fails with `llm_not_configured`. SDK retries are switched off because the worker owns retry and its budget. The prompt treats the document as data inside a random per-request boundary.
- Logging goes through `@lomi/logger` only. `no-console` is a lint error everywhere except `scripts/` and `apps/web`. Never log the LLM key, auth headers, file bytes, parsed text, the prompt or the raw model response; log raw errors as `{ err }` and let the serializer strip them.
- Web: all requests go through `apps/web/src/lib/api.ts`, server state through TanStack Query (`src/lib/queries.ts`), and it polls every 2 s only while a shown version is queued or extracting, and backs off up to 30 s while the last request failed (`src/lib/polling.ts`). `src/components/ui` is shadcn output (`components.json`); add primitives with the shadcn CLI and build features in `src/components` and `src/pages`.

## Hard rules

- No `any` (oxlint fails on it) and no `@ts-ignore`. `as unknown as T` is allowed only at a third-party SDK or zod boundary, where the existing ones are, never to quiet a type error in our own code.
- Relative imports end in `.js` in every Node package (NodeNext). The web app uses the `@/` alias with no extension. Cross-package imports go through the `@lomi/*` name, not a relative path.
- File names follow the folder: `name.kind.ts` in kebab-case in `apps/api` (`all-exceptions.filter.ts`), camelCase modules in `packages/core` (`buildValues.ts`), PascalCase components in `apps/web`. Types and classes PascalCase, variables camelCase.
- 2-space indent, single quotes, lines up to about 120 columns. There is no formatter, so match the file you are in (`packages/db` uses double quotes).
- Dependencies are pinned to exact versions. Add new ones the same way and commit `pnpm-lock.yaml`; CI installs with `--frozen-lockfile`.
- `fixtures/documents/*` and `fixtures/expected-fields.json` are given inputs. Do not edit them. `packages/core/src/registry/expected-fields.json` must stay byte-identical to the fixture copy (`registry.test.ts` checks).
- `fixtures/adversarial/invoice-001.injected.pdf` is a prompt-injection input. Never seed it, never add it to `fixtures/documents.json`, never copy it into `fixtures/documents/`.
- The README is a set of verified claims. A change in behaviour updates the matching section or `docs/` page and its "How verified" entry in the same change, and the test counts in `docs/testing.md` when tests are added or removed. Never write that something was verified unless it was run; say "by hand" or "not verified" instead. A known limit that you do not fix goes into `docs/known-limits.md` rather than disappearing.
- Prefer not writing any unnecessary comments, and when one is required keep it to a single line.

CI (`.github/workflows/ci.yml`) runs on pushes to `master` and on pull requests: Postgres 17 and Redis 8 as services, `LLM_PROVIDER=fake`, no secrets, then `pnpm install --frozen-lockfile` and `turbo run lint`, `typecheck`, `test`, `build`. `docker compose` on one machine is the target, with no auth or multi-tenancy. `docker-compose.prod.yml` and `deploy/` add Caddy HTTPS for one VM (`docs/deploy-oracle.md`); that path is not run in CI and is not verified.
