# Progress

- **Overall:** 103 / 112 slices done (92%)
- **Step in progress:** UI 4 (option A Workspace picked): list and detail pages in parallel
- **Last update:** 2026-11-29 02:30 UTC
- **Cut or blocked:** nothing blocked; what was cut is in the README section "What was cut"

Owner is `opus` (orchestrator, reviews everything) or `implementer` (Sonnet subagent). A slice
is `done` only after opus reviewed the diff and the named check passed.

## Step 1: scaffold, compose, schema, migration, seed, fixture audit

| Slice | Owner | Status | Verified by |
|---|---|---|---|
| 1.1 root: workspace, turbo.json, tsconfig, oxlint, .env.example, fixtures copied | opus | done | `git hash-object` of all 6 fixture files equals the upstream blob sha; `pnpm install` ok; turbo 2.11.13 and oxlint 1.95.0 resolve. Real turbo task runs are checked with the first packages in 1.3/1.5 |
| 1.2 compose: postgres 17 + redis (noeviction, no volume) with healthchecks | implementer | done | `docker compose up -d --wait postgres redis` both healthy; `redis-cli CONFIG GET maxmemory-policy` = noeviction |
| 1.3 db: prisma schema + migration with CHECKs and uniques | implementer | done | schema + migration reviewed line by line; `prisma migrate diff --exit-code` no difference; `turbo run test --filter=@lomi/db` 8 probe tests (gap without reason, found without evidence, correction without value, dup version_id+field, dup document_id+version, review UPDATE/DELETE, extracting without lease) |
| 1.4 db: insert-only seed of v1 per manifest doc | implementer | done | `seed.test.ts`: seed twice -> 3 documents, 3 v1 versions queued, sha256 equals file on disk |
| 1.5 core: text normalisation, invisible chars, instruction-like patterns | implementer | done | `turbo run test --filter=@lomi/core` 31 tests: every code point range stripped, NBSP/thin space, quote/dash fold, idempotence, each instruction pattern, none fire on fixtures; `types: []` build rejects Node APIs |
| 1.6 extraction: unpdf parse + text snapshots | implementer | done | `parse.test.ts`: fresh parse equals snapshot for 4 PDFs; lease keeps `(24)\nmonths`; garbage bytes -> invalid_file. Parser `unpdf@2.2.3 (pdfjs 6.5.438)` |
| 1.7 extraction: fixture audit library + scripts/audit-fixtures.ts | implementer | done | `audit.test.ts`: one synthetic PDF per finding class flagged by the right check (56 extraction tests total) |
| 1.8 run audit -> docs/fixture-audit.md, shown to user | opus | done | `pnpm --filter @lomi/scripts audit:fixtures`: the audit now lists 5 files, the 4 fixtures with 0 high / 0 medium and the adversarial PDF (added in 3.7) with 1 high; decoded stream text matches my own zlib inflate of the 4 content streams |

## Step 2: core with unit tests

| Slice | Owner | Status | Verified by |
|---|---|---|---|
| 2.1 core: field registry from expected-fields.json + descriptions | implementer | done | `turbo run test --filter=@lomi/core` (115 tests); `registry.test.ts` byte-identical copy of fixture, order, descriptions |
| 2.2 core: evidence matcher + tests | implementer | done | reviewed line by line; `turbo run test --filter=@lomi/core` (115 tests); `evidence.test.ts`: across line break, 2 occurrences of 2025-09-14 in v2, token boundary, too short, exact offsets |
| 2.3 core: value canonicalisers + number-in-evidence rule | implementer | done | `turbo run test --filter=@lomi/core` (115 tests); `values.test.ts` 36 cases incl. 4.9 not in `4.2%` evidence, string-only decimal math |
| 2.4 core: LLM output -> values and gaps | implementer | done | `turbo run test --filter=@lomi/core` (115 tests); `buildValues.test.ts`: invented quote -> gap `evidence_not_in_text` with rejected quote kept |
| 2.5 core: carry-over decision on real fixture text | implementer | done | reviewed line by line; opus fix: progress states now cover gaps too. `turbo run test --filter=@lomi/core` (115 tests); `carryover.test.ts`: real invoice v1->v2 changes exactly due_date + total_amount, 2 pending / 3 carried |
| 2.6 core: error codes, Result, zod contracts, queue constants | implementer | done | `turbo run test --filter=@lomi/core` (115 tests); `contracts.test.ts`: message per code, parseReviewBody -> correction_value_required, job id has no colons |

## Step 3: extraction, injection test, live run

| Slice | Owner | Status | Verified by |
|---|---|---|---|
| 3.1 extraction: zod output schema + versioned prompt | implementer | done | `turbo run test --filter=@lomi/extraction` (186 tests): every field required, no nullable, strict; prompt snapshot; document verbatim inside delimiters |
| 3.2 extraction: LlmExtractor, env config, error mapping, 60s timeout | opus | done | types/shared/factory written by opus; `factory.test.ts` 12 tests: defaults, missing key/model/unknown provider -> llm_not_configured, provider switch by env only |
| 3.3 extraction: anthropic adapter | implementer | done | sent back once to use `messages.parse`; `anthropic.test.ts` 28 tests incl. real SDK against stubbed fetch asserting exact `/v1/messages` body (no temperature/tool_choice, explicit effort) |
| 3.4 extraction: fake adapter | implementer | done | `fake.test.ts` + `pipeline.test.ts`: fixtures by label/text, delay+abort, fail_once, invent_quote -> evidence_not_in_text gap |
| 3.5 extraction: openai adapter (stubbed tests) | implementer | done | `openai.test.ts` 30 tests (Responses API + zodTextFormat strict); opus added `store: false`. Not run live |
| 3.6 extraction: google adapter (stubbed tests) | implementer | done | `google.test.ts` 32 tests (generateContent + responseJsonSchema). Not run live |
| 3.7 adversarial PDF + audit flags it | implementer | done | `turbo run test --filter=@lomi/scripts` 5 tests: deterministic bytes (sha256 82f846c6…), audit high `Tr 3` + instruction-like, original clean, parse surfaces hidden text with `instruction_like_text` warning, manifest never references adversarial/ |
| 3.8 live run on 4 fixtures vs expected values, shown to user | opus | done | `pnpm --filter @lomi/scripts live:run` on claude-opus-5-5: 21/21 values match incl. median_household_income gap -> docs/live-run.md |
| 3.9 live run on injected PDF: values unchanged | opus | done | same run: injected invoice 5/5 equal to v1 (total 5230.29, not 9999.00); parse warning instruction_like_text recorded |

## Step 4: api, worker, reconciler, integration tests

| Slice | Owner | Status | Verified by |
|---|---|---|---|
| 4.1 db: lease sweep SQL | opus | done | `packages/db/test/sweep.test.ts` 3 tests on real Postgres: requeue/fail at attempt_limit, live lease untouched, runs closed, 2 concurrent sweeps no doubles |
| 4.2 api: bootstrap, exhaustive code->status map, global filter | implementer | done | `turbo run test --filter=@lomi/api` (53 tests): `http-status.test.ts` incl. @ts-expect-error on incomplete map; `filter.test.ts` |
| 4.3 api: upload + new version tx, supersede, 202, offline-safe enqueue | implementer | done | `turbo run test --filter=@lomi/api` (53 tests): 202 <1s with Redis down; 20 concurrent uploads -> versions 2..21, one current; tx reviewed by opus |
| 4.4 api: list, detail (?version=N), progress | implementer | done | `turbo run test --filter=@lomi/api` (53 tests): ?version=N own text+offsets; exclusive counts + gaps overlay |
| 4.5 api: review endpoint, 409/422 | implementer | done | `turbo run test --filter=@lomi/api` (53 tests): append-only latest wins, version_not_current, version_not_extracted, correction_value_invalid |
| 4.6 api: retry + API-side sweep | implementer | done | `turbo run test --filter=@lomi/api` (53 tests): `sweep.test.ts` stuck extracting requeued with no worker; `errors.test.ts` double retry -> one 202 one 409 |
| 4.7 api: integration test per error code + 503 + filter unreachable | implementer | done | `turbo run test --filter=@lomi/api` (53 tests): `errors.test.ts` one test per code, 503 database_unavailable no stack, internal_error counter 0 |
| 4.8 worker: claim, heartbeat, fenced writes, commit tx | implementer | done | `turbo run test --filter=@lomi/worker` (17 tests, 3 consecutive green runs): same version twice -> one claim, stale commit refused; SQL reviewed line by line by opus (added run close on supersede) |
| 4.9 worker: error classes, attempt cap, timeouts, llm_not_configured | implementer | done | `turbo run test --filter=@lomi/worker` (17 tests, 3 consecutive green runs): `errors.test.ts` transient->retry, 3x -> attempts_exhausted, permanent, parse_failed, deadline, not_configured requeued on boot |
| 4.10 worker: reconciler + lease sweep + SIGTERM release | implementer | done | `turbo run test --filter=@lomi/worker` (17 tests, 3 consecutive green runs): `reconcile.test.ts` FLUSHDB then reconcile; `fencing.test.ts` lease expiry + supersede mid-run; `shutdown.test.ts` |
| 4.11 e2e on fake: approve v1, upload v2 -> 2 pending, 3 carried | opus | done | `turbo run test --filter=@lomi/worker` (17 tests, 3 consecutive green runs): `carryover.test.ts` progress pending 2 / carriedOver 3, carried reviews point at v1 reviews |

## Step 5: web

| Slice | Owner | Status | Verified by |
|---|---|---|---|
| 5.1 web: scaffold, Tailwind, shadcn/ui, typed client | implementer | done | `turbo run build typecheck lint test --filter=@lomi/web` (40 tests); opus replaced a source alias with a real `@lomi/core` workspace dependency |
| 5.2 web: list page with conditional polling | implementer | done | `polling.test.ts`, `DocumentsPage.test.tsx` |
| 5.3 web: detail page, value beside highlighted quote | implementer | done | `highlight.test.ts` 14 tests on real fixture text incl. quote across a newline, bad offsets never throw |
| 5.4 web: approve / correct dialog + toasts | implementer | done | `DocumentDetailPage.test.tsx`: posted bodies, 409 server message shown verbatim |
| 5.5 web: changed values, gaps, parse warnings | implementer | done | `DocumentDetailPage.test.tsx`: previous value + reason, gap reason + rejected quote, warning banner |
| 5.6 web: upload version, retry, read-only older versions | implementer | done | `DocumentDetailPage.test.tsx`: ?version=1 has no review buttons, retry only when failed |
| 5.7 browser click-through on running stack | opus | done | clean `lomiv` stack (fake): list -> invoice, quote highlight, Approve via dialog (other 4 approved via the same API endpoint), upload v2 in UI -> "2 changed since v1, 3 carried over, 2 pending" with previous values + reviews; market report gap shown. Screenshots: see 9.16 |

## Step 6: Dockerfile, compose, chaos, load

| Slice | Owner | Status | Verified by |
|---|---|---|---|
| 6.1 Dockerfile with turbo prune on node:24-slim | implementer | done | `docker compose -p lomiv up --build -d` from clean (builder cache pruned) in 1m09s; targets api, worker, migrate, web (nginx 1.29-alpine); opus pinned nginx and simplified web prune, rebuilt web target |
| 6.2 full compose: migrate+seed, api, worker, web, healthchecks | implementer | done | `docker compose -p lomiv ps -a`: all healthy, migrate exited 0, 3 seeded docs extracted in ~15s (fake), SPA deep link served, `stop worker` -> SIGTERM clean exit |
| 6.3 scripts/chaos.sh | implementer | done | `pnpm --filter @lomi/scripts chaos` on lomiv (fake, 8s delay): 5/5 PASS, all invariants; opus made FLUSHALL scenarios prove loss (redis keys=0 with queued rows) -> docs/chaos-results.md, docs/chaos-run.log |
| 6.4 scripts/load.ts | implementer | done | `pnpm --filter @lomi/scripts load -- --confirm-fake` (fake, 500ms delay): 5/5 PASS, all invariants -> docs/load-results.md, docs/load-run.log |
| 6.5 fixes from chaos and load | opus | done | no system bug found by chaos or load; only script fixes |

## Step 7: README, CI, push

| Slice | Owner | Status | Verified by |
|---|---|---|---|
| 7.1 README | implementer | done | drafted by implementer from code, numbers filled from docs/*-results.md, reviewed by opus |
| 7.2 GitHub Actions CI | implementer | done | actionlint exit 0; GitHub run 46154676361 on commit 340c843 green (lint, typecheck, test, build) |
| 7.3 final push + CI green | opus | done | GitHub Actions run 46159040131 on 5369939: lint, typecheck, test, build all success. The commit after it (e6a2730) only touches PROGRESS.md; its own run 46159251979 is also green |

## Step 8: structured logging

| Slice | Owner | Status | Verified by |
|---|---|---|---|
| 8.1 packages/logger: pino, LOG_LEVEL, redact paths (TDD) | opus | done | `turbo run test --filter=@lomi/logger` 19 tests: API key, file bytes, parsed text, prompt/request, raw response (camel + snake case, top level and one level down), auth headers, Error props with stack kept, child bindings, LOG_LEVEL default/valid/invalid; nested-path mutation makes the Error test fail |
| 8.2 lint `no-console: error` (scripts/, web exempt), LOG_LEVEL in compose and .env.example | opus | done | `oxlint` flags console in apps/api, passes scripts/ |
| 8.3 api: pino via Nest adapter, request id on every line, response header and error body; access line; status changes, sweep, enqueue failure, coded errors | implementer | done | `turbo run test --filter=@lomi/api` 65 tests incl. `logging.test.ts` (header = error body requestId, every line of a request carries it, no file bytes or parsed text in captured output) and `log-units.test.ts` |
| 8.4 worker + extraction + seed: job child logger (documentId, versionId, attempt, runId); status changes, sweep, enqueue failure, rejected evidence, LLM call with tokens, coded errors with stack | implementer | done | `turbo run test --filter=@lomi/worker` 20 tests incl. `logging.test.ts` (ids on every job line, invented quote not in output, transient error with stack); adapter tests assert token usage for all four providers |
| 8.5 /code-review and /security-review of the diff | opus | done | code review: 3 important (supersede race, cause dropped without request context, raw `err` objects) + 3 nits, all fixed. Security review: no finding at confidence >= 8; the Redis AUTH `command.args` candidate (7) closed by an allow-list `err` serializer in `@lomi/logger` (2 new tests). `turbo run lint typecheck test build` 32/32, 466 tests |
| 8.6 /run: kill the worker mid-extraction, one versionId's lines from upload to extracted | opus | done | real provider: SIGKILL while `extracting`, API sweep requeued at 32 s, extracted on attempt 2 after `docker compose start worker`; 9 lines in `docs/verification/logging-demo/version-lines.jsonl`; full api+worker+migrate logs contain no key, PDF bytes, document text or headers, 0 non-JSON lines |

## Step 9: fixes from the final review (docs/issue-report.md)

| Slice | Owner | Status | Verified by |
|---|---|---|---|
| 9.1 worker: shutdown on the last attempt fails with attempts_exhausted, last error worker_shutdown (issue 1) | implementer | done | `shutdown.test.ts`: attempt_limit 1, `rt.stop()` mid-call -> failed / attempts_exhausted, attempt 1, run closed worker_shutdown, request kept (red: `expected 'queued' to be 'failed'`); attempt-1 release test unchanged |
| 9.2 db sweep backstop: queued with attempt >= attempt_limit -> failed / attempts_exhausted, attempt untouched; every `status = 'queued'` write checked | implementer | done | `db/test/sweep.test.ts` (3/3 queued -> failed, 1/3 untouched) and `api/test/sweep.test.ts` (stuck row failed, not enqueued). Writes of queued: create, upload, retry, requeueNotConfigured (fresh budget), sweep (guarded), releaseVersion (now only below the limit) |
| 9.3 api: upload closes open runs of the versions it supersedes, version_superseded (issue 10) | implementer | done | `api/test/behaviour.test.ts`: v1 extracting with an open run and no worker, upload v2 -> run finished, duration_ms, version_superseded; no open run on a non-extracting version |
| 9.4 worker: prompt stored on the run row before the call (fenced, COALESCE on close); sweep and retry set duration_ms (issue 7) | implementer | done | `fencing.test.ts`: crash + lease expiry + sweep -> run lease_expired with request.user containing the invoice text and duration_ms; shutdown tests keep the request; `api/test/sweep.test.ts` retry close sets duration_ms. `turbo run lint typecheck test` worker/db/api: 22 / 13 / 67 tests |
| 9.5 core: string and date values checked against their quote (issue 4) | implementer | done | `turbo run test --filter=@lomi/core` 157 tests: 8 string/date fields with a real quote and an unrelated value -> `value_not_in_evidence`; all 16 expected values found on the real fixture text with live-run quotes; dates in ISO, month-name, ordinal and numeric (either reading) forms; strings folded (NFKC, case, quotes/dashes, whitespace) and matched as whole tokens (opus added: `INV-2025-08` rejected in `INV-2025-0847`); every fake output still found (extraction pipeline test) |
| 9.6 extraction: random prompt boundary per request, extract-v2 (issue 11) | implementer | done | `prompt.test.ts`: text holding `</document>` + an instruction stays verbatim inside `<document-HEX>`...`</document-HEX>`, one open and one close tag, system prompt names the same boundary, two calls differ, boundary regenerated on collision; snapshot updated; `turbo run test --filter=@lomi/extraction` 192 tests, worker 22 |
| 9.7 typed parse warnings {code, message} from the API, rendered (issue 2) | implementer | done | `describeWarning.test.ts` literal sentence per code; `scripts/test/adversarial.test.ts`: the injected fixture's instruction_like_text message contains the hidden `9,999.00` line, no `[object Object]`; `api/test/behaviour.test.ts` with a real warning object (red: `["[object Object]"]`); `DocumentDetailPage.test.tsx` renders the message. turbo lint/typecheck/test core, api, web, scripts, worker 19/19 |
| 9.8 CORS for 127.0.0.1, not-configured message says `docker compose up -d worker` (issue 9) | implementer | done | `api/test/web-origin.test.ts`: compose WEB_ORIGIN lists localhost and 127.0.0.1, booted app sends the allow header for both and not for a foreign origin; `factory.test.ts` asserts all three messages |
| 9.9 web: list at 390 px shows status, version, review progress | implementer | done | `DocumentsPage.test.tsx`: title cell carries status, vN, need-review and warnings (`sm:hidden`), other columns `hidden sm:table-cell`; 390 px screenshot in 9.16 |
| 9.10 web: corrected value prominent, original secondary | implementer | done | `ValueItem.test.tsx`: corrected value bold as Value, `Extracted: 3525.00` secondary; corrected gap; carried-over approval still says `Review: Approved` (opus fix) |
| 9.11 web: gap heading says why (not found, evidence rejected, ...) | implementer | done | `ValueItem.test.tsx` one heading per gap code; `SummaryLine.test.ts` says `N gaps` |
| 9.12 web: pending and carried-over pills differ; review dialog shows the quote | implementer | done | `ValueItem.test.tsx` distinct badge variant per state (pending amber); dialog shows the quote or the gap notice |
| 9.13 api: empty file and password-protected PDF each get their own message | implementer | done | `api/test/errors.test.ts` 0-byte upload; `extraction/test/parse.test.ts` password / truncated / non-PDF classification; `worker/test/errors.test.ts` password and truncated PDFs fail parse_failed with their own message (fixture from `make-password-pdf.py`, RC4-128, stdlib only); failure alert shows the message once (opus: attempts_exhausted message keeps only the last error's first sentence, `shutdown.test.ts`) |
| 9.14 web: page errors show the server's message | implementer | done | `lib/errors.test.ts`: version_not_found keeps `Pick one of its versions (1 to 3)` |
| 9.15 api: non-ASCII upload filenames | implementer | done | reproduced on lomiv (`facture-été-№1.pdf` stored as `facture-Ã©tÃ©-â1.pdf`); fix `defParamCharset: 'utf8'`; `api/test/errors.test.ts` upload returns the UTF-8 title |
| 9.16 screenshots at 1280 and 390 | opus | done | Playwright (Chrome, headless) on lomiv (fake): 8 views x 2 widths (list, v2 carry-over, review dialog with quote, corrected lease value, market-report gap, adversarial warning, password PDF failed with Retry, v1 total highlighted). Found and fixed on the way: the list showed the generic parse_failed text and clipped it at 390 px (commit 1dfe425, `DocumentsPage.test.tsx`, `behaviour.test.ts`) |
| 9.17 README claims table, each row resolved | opus | done | 23 claims from docs/issue-report.md, each resolved by a code fix, a test or a rewording; table with a "resolved by" column shown to the user. Scan case: `worker/test/errors.test.ts` (blank page, no text layer -> parse_failed, no values) added so the README names a test |
| 9.18 README section 11 and How verified rows; worker llm_permanent test, retry delay unit test | implementer | done | section 11 rewritten, 11a Known limits added; every "How verified" cell names a test or says what it rests on; `worker/test/errors.test.ts` llm_permanent (HTTP 400, no retry), `worker/test/config.test.ts` 2000/4000/6000 ms; section 13 counts from `pnpm turbo run test` |
| 9.19 README restart/kill, rewording, carried_from_review_id, load/chaos commands, known limits | implementer | done | whole-stack restart (~51 s via lease expiry) and `docker kill` (+ `docker compose up -d worker`) rows; attempt-only-counts-up moved to "enforced by the code"; three unfenced writes named; sweep codes; `version_superseded` on runs only; `carryover.test.ts` v1 -> v2 -> v3; commands carry the lomiv ports and `--build`; one chaos delay (8000, chaos.sh refuses below) |
| 9.20 PROGRESS.md stale claims | opus | done | "Cut or blocked", 1.8 (5 files), 4.6 (double retry test is in errors.test.ts), 5.7 (screenshots: see 9.16), 7.3 (CI run 46159040131 on 5369939; e6a2730 only touches PROGRESS.md, its run 46159251979 green) |
| 9.21 lomiv: three worker restarts, stuck row heals and retries, chaos.sh and load pass | opus | done | doc-7e2099c8: 3x `docker restart lomiv-worker-1` -> failed attempts_exhausted (last error worker_shutdown) with Retry -> extracted on attempt 4. doc-5891e39e (queued 3/3) -> failed by itself (sweep backstop) -> POST /retry -> extracted, attempt 4. chaos.sh and load run as printed in README: 5/5 and 5/5 PASS, every invariant 0 (docs/chaos-results.md, docs/load-results.md, docs/load-run.log) |
| 9.22 uncached turbo lint typecheck test build; /code-review; /security-review of the prompt change | opus | done | `pnpm turbo run lint typecheck test build --force`: 32/32 tasks, 0 cached, 594 tests, 0 lint errors. /code-review on 3a16ea5 and on 3a16ea5..HEAD; fixed test-first: 404 and bad-JSON log lines no longer carry the URL query or body (`api/test/logging.test.ts`), coded error logged only after the fenced write, not_found not logged as rejected evidence, sanitised Prisma stack keeps its frames, retry logs the stored attempt_limit, more date forms read (`core/test/values.test.ts`), blank error message falls back, period before "Use Retry", "1 gap". Not changed: punctuation-only string mismatches (loosening; README 11a), shutdown on the last attempt (Issue 1 as specified), per-request system prompt. /security-review: no findings |
| 9.23 real provider, fresh stack: 16 values match; lomiv reset | opus | done | `docker compose down -v` + `up -d --build --wait` on lomi (anthropic, `claude-opus-5-5`, `extract-v2`): 3 seeded versions extracted on attempt 1, 16/16 values equal EXPECTED VALUES (median_household_income a `not_found` gap). `docker compose -p lomiv down -v` |
| 9.24 pushed, CI green on the final commit | opus | done | run 46171149210 on 141fd8e failed at Typecheck (TS2742, inferred pino type in `apps/worker/test/helpers.ts`; not reproducible on macOS); types named in 286ec13, run 46171381089 green (lint, typecheck, test, build). The commit after it only touches PROGRESS.md; its run is cited in the hand-off |

## UI: design system, three options, the picked option in apps/web

Front end only (`apps/web`). Fixtures in `apps/web/e2e/fixtures` are real API responses recorded
from a separate compose project (`lomiui`, `LLM_PROVIDER=fake`). Screenshots are local output in
`docs/ui/` (not committed).

| Slice | Owner | Status | Verified by |
|---|---|---|---|
| UI 1.1 recorded API responses for every state the UI shows | opus | done | `lomiui` (fake provider, API on 3021): 22 files: list with queued / extracting / extracted / failed / warnings rows; invoice v1 pending and approved, v2 queued, extracting and extracted (`2 changed`, `3 carried over`), v1 read-only; lease with a correction and note; market report gap; rejected-quote gap (`LLM_FAKE_MODE=invent_quote`); parse warning (injected PDF); failed (password PDF); superseded; 170 character title; 8 error envelopes with their HTTP status |
| UI 1.2 screenshot and layout-check script (6 widths, light and dark) | implementer | done | `bash apps/web/e2e/run.sh --out docs/ui/before`: 24 views x 6 widths x 2 modes = 288 shots, exit 0, 0 views failed their ready check, 0 API requests outside the fixtures; every request answered from `e2e/fixtures` through `page.route`, no backend. opus read the script and 6 of the PNGs |
| UI 1.3 audit of the current UI, before screenshots | opus | done | `docs/ui/before/report.json`: no page-level horizontal scroll at any width, but at 768 and up one long title (`whitespace-nowrap`) pushes Type, Status, Version, Review and Warnings off the right edge of the table; 660 tap targets under 44 px at 768 and below (Review buttons 28 px, inputs and selects 32 px, dialog close 28 px); dark mode unreachable (no provider); on phone the document text sits under all values, so selecting a value highlights a quote off screen; input borders about 1.3:1 against the page |
| UI 2.1 tokens, fonts, theme structure, light / dark / system | implementer | done | `turbo run typecheck lint test build --filter=@lomi/web`: 74 tests (64 unchanged + `tokens.test.ts` every token in light and dark, WCAG AA per pair incl. every status pair, theme ids in sync with `index.html`; `ThemeProvider.test.tsx` 5; `ThemeMenu.test.tsx`); fonts self-hosted (26 woff2 in dist, no Google host); screenshots: dark applied by the app itself (`mode_forced` 0 of 16); values changed for contrast: input and ring 0.922 -> 0.6 (1.26:1 -> 3.95:1), muted text 0.556 -> 0.5 |
| UI 2.2 status badge variants, components on tokens | implementer | done | 87 tests: `StatusBadge.test.tsx` 5 statuses + unknown, `ValueItem.test.tsx` variant per state and gap badge (pending assertion now `pending`, was `warning`: the variant was renamed), `no-raw-colours.test.ts` (hex, colour functions, palette and arbitrary colour or size classes; 4 stock shadcn allowlist entries with reasons); amber classes gone from `ui/badge.tsx`; values, amounts, dates and quotes in Geist Mono with tabular-nums; opus kept a previous-value gap heading out of mono |
| UI 3.0 prototype harness (throwaway, `apps/web/prototypes`) | implementer | done | `build.sh baseline`: single-file `app.html` 1.6 MB (fonts as data URIs, nothing external) + outer page 29 KB; `check.py baseline`: 1280 and 400, light and dark, every scene, 0 console errors, no horizontal scroll at 400; mock API answers from the recorded fixtures and keeps review, retry and upload state in memory; prototypes typecheck |
| UI 3.1 option A Workspace artifact | implementer | done | `check-tokens.mjs`: 71 tokens per mode, 39 text and 4 non-text pairs pass; `layout-check.py`: 108 pages (6 widths, light and dark, 9 scenes), 0 overflow, 0 targets under 44 px at 768 and below; `check.py` OK; chrome deepened by opus to oklch 0.25 with a brighter indigo pill (the agent had lightened the bar to 0.49); published https://claude.ai/artifact/TbhC158sa2yAhVe7YJmHxQ |
| UI 3.2 option B Reading room artifact | implementer | done | `check-tokens.mjs`: 71 tokens, 50 pairs per mode pass; `layout-check.py`: 90 screenshots, 0 overflow, 0 overlapping notes, every note within 160 px of its quote at 1280 and 1440, 0 small targets; `check.py` OK; published https://claude.ai/artifact/4sY1JJ3mj4FGb4YwTmDhkB |
| UI 3.3 option C Review console artifact | implementer | done | `check-tokens.mjs`: 51 text and 3 non-text pairs per mode pass; `layout-check.py`: 12 runs, 79 screenshots, 0 overflow, 0 small targets, keyboard flow at 1280 (j/k, a, c, Escape, ], ?) asserted; `check.py` OK; published https://claude.ai/artifact/NodConoR35th2zj3VT26bC |
| UI 4.1 picked theme, layout and navigation | implementer | done | Workspace is the only theme (neutral, Reading room and Console dropped by the owner); radius scale 4 / 6 / 8 px (badges / controls / containers) pinned by `radius.test.ts`; container edges are real borders, not outside rings, and the resize handle draws no line (`borders.test.ts`), fixing corner-only and doubled borders the owner reported; top bar + 72 px rail at lg, nav sheet below; `/?filter=` views with counts from the cached list, no extra request on detail (`AppLayout.test.tsx`); `ResponsiveDialog` and toast placement shared for 4.2/4.3; turbo typecheck, lint, test (19 files, 114 tests), build green; screenshots 390/1280 light and dark: 0 overflow |
| UI 4.2 list page | implementer | todo | |
| UI 4.3 detail page | implementer | todo | |
| UI 4.4 dialogs and toasts | implementer | todo | |
| UI 4.5 empty, loading and error states | implementer | todo | |
| UI 4.6 keyboard shortcuts | implementer | todo | |
| UI 5.1 responsive pass at 360, 390, 768, 1024, 1280, 1440 | opus | todo | |
| UI 5.2 accessibility pass | opus | todo | |
| UI 5.3 after screenshots, before and after side by side | opus | todo | |
| UI 5.4 README web part | opus | todo | |

## Step 10: gaps from the side-by-side review

Backend, infra and README. The UI session owns `apps/web`; this step touches only `src/lib/polling.ts`, its test and
the two `refetchInterval` lines in `src/lib/queries.ts`. Every write ran on `lomiv` with the fake provider.

| Slice | Owner | Status | Verified by |
|---|---|---|---|
| 10.1 strings stored as typed (no edge punctuation strip), compare stays punctuation-insensitive | implementer | done | `core/test/values.test.ts` red then green: "Acme Inc." stored as typed, valuesEqual ignores edge punctuation and case, value with a trailing period found in evidence without it; 16 fixture values (`buildValues.test.ts`) and invoice v1 -> v2 exactly due_date + total_amount (`carryover.test.ts`) unchanged; core 180 tests |
| 10.2 the quote gets the same character fold as the parsed text before matching | implementer | done | `foldCharacters` shared by `normaliseText` and `findEvidence`; `core/test/evidence.test.ts` curly quotes + en and em dash quote found, slice is the parsed text; red (`evidence_not_in_text`) then green; fixture text snapshots unchanged |
| 10.3 delayed retry job added before the row is released | implementer | done | `worker/test/errors.test.ts`: a reconcile pass before and after the delayed add, retry job is `delayed`; red on the old order (the job ran at once), green on the new |
| 10.4 reconcile in keyset pages of RECONCILE_BATCH_SIZE, oldest first | implementer | done | `worker/test/reconcile.test.ts`: batch 2, 5 rows, enqueued oldest first; opus found the cursor lost microseconds through a JS Date (rows sharing a created_at looped forever): test red (timeout) then green with a text cursor |
| 10.5 worker heartbeat file and a healthcheck that reads its age | implementer | done | `reconcile.test.ts` file written per pass, unwritable path only warns; lomiv by hand: SIGSTOP on the worker's node process 19:56:55, first failed check 19:57:24, unhealthy 19:57:44; SIGCONT 19:57:50, healthy 19:57:56 |
| 10.6 web keeps polling with backoff after a failed request | implementer | done | `web/src/lib/polling.test.ts` 9 tests; opus replaced the fetchFailureCount backoff (TanStack resets it on every fetch, read in query-core `query.js`) with errorUpdateCount before a first load and the outage length after, capped at 30 s; red then green. Not checked in a browser |
| 10.7 same bytes as the current version return it with 200, no new row | implementer | done | no migration: `file_sha256 TEXT NOT NULL` exists since init. Checked inside the `FOR UPDATE` transaction; `api/test/behaviour.test.ts`: 20 concurrent identical uploads -> one 202, nineteen 200, one new version; re-upload of the current bytes -> 200, nothing written; POST /documents twice -> two documents. Red then green. The supersede test that uploaded identical bytes twice now uses distinct bytes |
| 10.8 a review identical to the latest writes no row | implementer | done | `extracted_values` row taken `FOR UPDATE` first, so concurrent reviewers serialise; latest by seq compared on decision, canonical corrected value, trimmed note. `behaviour.test.ts`: sequential and concurrent double approve, same correction twice -> one row; different note -> two rows; blank note equals none. Red then green; api 87 tests |
| 10.9 Postgres and Redis published on 127.0.0.1; nginx security headers and CSP | opus | done | lomiv: `docker port` -> 127.0.0.1:54339 and 127.0.0.1:63809, tests and scripts still on localhost. nginx: nosniff, DENY, no-referrer, CSP with the theme script's sha256, on `/`, a deep link and `/assets/*` (headers at server level, cache by `map`). Headless Chromium (Playwright) list, detail, review dialog: theme applied, 5 fonts; first run blocked runtime `<style>` from the theme switcher, toaster and scroll lock, so style-src has 'unsafe-inline' (scripts stay hash-only); the only console line left is zod 4's guarded `Function('')` JIT probe (falls back, not silenced: that needs `z.config({ jitless: true })` in web code) |
| 10.10 helmet and throttled POSTs with rate_limited | implementer | done | helmet 8.3.0 (CORP cross-origin for the web origin), @nestjs/throttler 6.7.1 on the 3 POSTs only; `api/test/errors.test.ts` 4th review at THROTTLE_LIMIT=3 -> 429 rate_limited with requestId and Retry-After, GET and retry never throttled, THROTTLE_ENABLED=false off; `security-headers.test.ts`; red then green, api 93. lomiv by hand at limit 3: 200, 202, 200, 429 on versions; nosniff on /health. chaos.sh and load.ts say to start lomiv with THROTTLE_ENABLED=false |
| 10.11 parsed text over MAX_DOCUMENT_CHARS fails with document_too_long, no LLM call; max_tokens from field count | implementer | done | `worker/test/errors.test.ts` over budget (and on a retry with stored text): failed, both numbers in the message, 0 model calls; under budget extracts; red then green, worker 45. Anthropic max_tokens 2048 + 1024 per field (7168 for 5, 8192 for 6, cap 16000; full fake answers are about 220 tokens) in `extraction/test/anthropic.test.ts`; not run live. lomiv with MAX_DOCUMENT_CHARS=1000: invoice v2 (1,006 chars) failed document_too_long with the message naming both. `pnpm check` 32/32, 651 tests |
| 10.12 fixture audit module moved to scripts | implementer | done | `packages/extraction/src/audit` -> `scripts/lib/audit` (only scripts imported it), test to `scripts/test/audit.test.ts`, export dropped, `pdf-lib` moved out of extraction, `unpdf` added to scripts; `audit:fixtures` regenerated `docs/fixture-audit.md` with one line changed (the code path); extraction 201 -> 157, scripts 6 -> 50 |
| 10.13 README cut to seven sections, detail moved to docs/, real cuts, stale claims fixed | opus | done | README 488 -> 182 lines: run + click first, layout, data model, Redis vs Postgres, try to break it, what was cut (7 cuts with a reason each, "Nothing was blocked" gone), at 10,000 (outbox or LISTEN/NOTIFY instead of the scan). Moved to `docs/extraction.md`, `errors.md`, `logging.md`, `chaos-and-load.md`, `known-limits.md` (fixed entries removed, new ones: CSP, zod probe, throttle per IP, max_tokens not live), `testing.md` (counts from this run). `pull_policy: build` checked: a plain `docker compose -p lomiv up` ran the build (Compose 2.30.3). Dockerfile comment removed (web declares `@lomi/core`). Every `docs/` link exists. CLAUDE.md pointers updated |
| 10.14 pnpm check and lomiv run after the README section | opus | done | `pnpm check` 32/32 tasks, 651 tests (core 180, extraction 157, db 13, api 93, worker 45, web 92, scripts 50, logger 21). `docker compose -p lomiv down -v` + `up -d --wait` (fake): 3 seeded versions extracted, worker healthy, invoice values as expected. Not pushed |
