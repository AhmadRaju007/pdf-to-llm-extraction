# Extraction, evidence, carry-over and open decisions

Moved from the README (sections 5, 6 and 10).

## Extraction and evidence

- The prompt (`packages/extraction/src/prompt.ts`, `PROMPT_VERSION` `extract-v2`) says the document is data and tells
  the model to ignore instructions inside it, never compute values, and say `not_found` rather than guess. The text is
  wrapped in `<document-HEX>` ... `</document-HEX>`, where HEX is random per request and is named in the system prompt.
  The text is embedded byte for byte (quotes are checked against it, so it is not escaped); a candidate boundary that
  occurs in the text is discarded and drawn again. A PDF that contains `</document>` therefore does not close the block
  (`extraction/test/prompt.test.ts`). The prompt changed from `extract-v1` to `extract-v2` for this.
- Structured output per provider: Anthropic `messages.parse` with a zod output format, OpenAI Responses API with a
  strict `json_schema`, Google `generateContent` with `responseJsonSchema`. Every field is required in the schema.
  Each call has a 60 s timeout; a job has a 180 s deadline.
- Evidence check (`packages/core/src/evidence`): the quote first gets the same character fold the parsed text got at
  parse time (`foldCharacters` in `packages/core/src/text/normalise.ts`: invisible characters, unusual whitespace, NFKC,
  curly quotes and dashes), so a quote with “curly” quotes or an en dash matches the stored text
  (`core/test/evidence.test.ts`). The stored evidence is still the slice of the parsed text. The quote must occur in that
  text after collapsing whitespace, on token boundaries (a quote starting or ending in a letter or digit cannot sit inside a longer
  word), and be at least 3 non-space characters. Offsets are mapped back to the original text.
- Value check (`packages/core/src/values`): the value is canonicalised by type (ISO date, decimal string math,
  no floats; a string is stored as typed with whitespace collapsed and trimmed, so "Acme Inc." keeps its period), then
  checked against its own quote:
  - money, number, percent: the canonical number must appear among the numbers in the quote. A value of 4.9 with the
    quote "4.2%" is rejected.
  - date: the value must equal a date written in the quote: year first (`2025-10-14`, `2025-9-14`, `2025/10/14`,
    `2025.10.14`, read only as Y-M-D), month names ("March 1, 2025", "1 March 2025", "14-Oct-2025", "Oct-14-2025",
    "14th of October 2025"), or numeric dates with a four-digit year read either way (day first or month first).
  - string: the value, folded (NFKC, case, quotes and dashes, whitespace, edge punctuation), must occur in the folded
    quote as whole tokens. Equality for carry-over ignores case and edge punctuation the same way. "INV-2025-08" is
    rejected in "INV-2025-0847".
  A miss is a gap `value_not_in_evidence`. Tests: `core/test/values.test.ts`, `core/test/buildValues.test.ts` (the 8
  string and date fields with a real quote and an unrelated value). Limit: digits inside an identifier still count as
  numbers for the number check (1500 is found in "INV-1500"; `docs/known-limits.md`).
- Any failure becomes a gap with a coded reason: `not_found`, `evidence_not_in_text`, `evidence_too_short`,
  `value_not_in_evidence`, `value_unparseable`, `missing_in_output`. The rejected quote is kept for display.
  `missing_in_output` cannot occur with the three real adapters: their strict schema requires every field, so a
  missing field fails the whole run first (`llm_invalid_output`). It is only reachable from an adapter that returns an
  output without a field.
- Text over `MAX_DOCUMENT_CHARS` (default 200000) fails the version with `document_too_long` before any model call,
  and the message names the length and the limit (`worker/test/errors.test.ts`). Anthropic `max_tokens` is
  2048 + 1024 per field, capped at 16000 (`extraction/test/anthropic.test.ts`).
- Unreadable files. An empty upload is refused at once (400 `invalid_file`, "The uploaded file is empty (0 bytes)...";
  `api/test/errors.test.ts`), as is a file that does not start with `%PDF-`. The worker fails a version with
  `parse_failed` and a message of its own for a password-protected PDF ("The PDF is password-protected...") and for a
  damaged one ("The PDF is damaged or incomplete...") (`worker/test/errors.test.ts`). A PDF with no text layer (a scan)
  also fails `parse_failed`, with "...Upload a text-based PDF instead of a scan." It does not become gaps and has no
  values (`worker/test/errors.test.ts`, a blank page with no text layer).
- Upload filenames are read as UTF-8 (`defParamCharset`), so `facture-été-№1.pdf` keeps its name
  (`api/test/errors.test.ts`).
- Fixture audit (`docs/fixture-audit.md`, code in `scripts/lib/audit`, run by `pnpm --filter @lomi/scripts audit:fixtures`): the four fixture PDFs have no hidden text, invisible characters,
  mismatched text or instruction-like text. The adversarial PDF (`fixtures/adversarial/invoice-001.injected.pdf`)
  adds an invisible (`Tr 3`) line asking for a total of 9999.00. The audit flags it as high, and parsing records an
  `instruction_like_text` warning. The API returns warnings as `{code, message}` (`describeParseWarning`,
  `packages/core/src/text/describeWarning.ts`) and the detail page shows the message, which quotes the hidden line
  (`scripts/test/adversarial.test.ts`, `core/test/describeWarning.test.ts`).
- Live run (`docs/live-run.md`, `claude-opus-5-5`, prompt `extract-v1`): 21 of 21 values match, including
  `median_household_income` as a `not_found` gap. On the injected invoice the model returned 5230.29, equal to v1.
  That run predates the prompt boundary; the 16 seeded values were re-checked on `extract-v2` on 2026-11-28 (PROGRESS.md 9.23).

## Carry-over

![Carry-over decision for one value](diagrams/carryover.png)

(`packages/core/src/carryover/index.ts`, applied inside the commit transaction.)

- Baseline: the latest earlier version of the same document with status `extracted`.
- "Changed" is computed from evidence and value only, whether or not a review exists. A value is unchanged if:
  1. both baseline and new are `not_found` gaps, and no reviewer corrected the baseline gap. If one did (they typed
     the value the model missed), the new gap goes back to pending as `became_gap`, so the correction is looked at
     again instead of being copied onto a document nobody compared (`core/test/carryover.test.ts`); or
  2. the baseline evidence still occurs in the new text (exactly once, or one occurrence overlaps the new quote)
     and the new value equals the baseline value or its reviewer-corrected value; or
  3. the baseline evidence still occurs (exactly once, or one occurrence overlaps the new quote) and the new quote
     is contained in it. The baseline value is kept.
- Otherwise the value is pending, with `previous_value_id` and a `change_reason`: `value_changed`,
  `evidence_changed`, `became_gap` or `new_field`.
- Re-anchoring: an unchanged value stores the passage re-located in the new text. Baseline offsets are never
  compared, only two ranges that are both in the new text.
- A baseline review, if there is one, is copied as a new `reviews` row with `carried_from_review_id` pointing at the original human
  review, also from v3 on (never at an earlier copy: `COALESCE(carried_from_review_id, id)` in
  `apps/worker/src/commit.ts`; `apps/worker/test/carryover.test.ts`, v1 -> v2 -> v3). So the UI can show "carried over"
  and the history stays intact.

Known limit: under rule 3, a new value whose quote is identical to (or inside) the baseline quote keeps the baseline
value, even if the model now reports something different for it. More limits of the baseline rule: `docs/known-limits.md`.

## Decisions left open and trade-offs

- **Supersede, not queue.** A new upload supersedes any queued or extracting older version of the document and
  closes their open run rows (`version_superseded`) in the same transaction. Only
  the latest matters to a reviewer; the cost is that a superseded version is never extracted. Older extracted
  versions stay readable (`?version=N`) but not reviewable.
- **Corrections are review rows, not edits.** The extracted value is never overwritten, so the model output, the
  correction and the history are all kept.
- **Parsed text is stored** with each version (extra storage) so evidence and highlights are stable.
- **Polling, not websockets.** The web app polls every 2 s only while a shown version is queued or extracting, and
  keeps polling with a backoff (up to 30 s) while the last request failed, so a 503 clears without a reload
  (`apps/web/src/lib/polling.ts`). Simple and stateless; latency up to 2 s.
- **bytea, not object storage.** One system to run and back up; bloats Postgres at scale (README, At 10,000 documents).
- **Carry-over rule.** Deliberately conservative: when the evidence is ambiguous (several occurrences, none
  overlapping the new quote) the value goes back to pending. See the known limit above and `docs/known-limits.md`.
- Retry grants a fresh budget (`attempt_limit = attempt + 3`) rather than resetting counters.
