import type { PrismaClient } from '@lomi/db';

/** What the provider call sent and received, kept on the run row. Null when no call happened. */
export interface CallRecord {
  request: unknown;
  rawResponse: unknown;
}

export interface AttemptRef {
  versionId: string;
  attempt: number;
}

const json = (value: unknown): string | null =>
  value === undefined || value === null ? null : JSON.stringify(value);

/** The provider-neutral prompt record written to the run row before the model is called. */
export interface RequestRecord {
  provider: string;
  model: string;
  promptVersion: string;
  schemaName: string;
  system: string;
  user: string;
}

/**
 * Stores the prompt on this attempt's open run row before the call, so an interrupted
 * attempt (lease lost, crash, supersede) still keeps it. Fenced like the other worker
 * writes. When the call returns, its exact request replaces this one (COALESCE keeps
 * this one when there is no call). Returns false when the fence rejected it.
 */
export async function writeRunRequest(prisma: PrismaClient, ref: AttemptRef, record: RequestRecord): Promise<boolean> {
  // Request write: store the prompt on my open run row, only if the version is still mine.
  const updated = await prisma.$executeRaw`
    UPDATE extraction_runs r
    SET request = ${JSON.stringify(record)}::jsonb
    FROM document_versions v
    WHERE r.version_id = v.id AND v.id = ${ref.versionId}::uuid
      AND v.status = 'extracting' AND v.attempt = ${ref.attempt}
      AND r.attempt = ${ref.attempt} AND r.finished_at IS NULL
  `;
  return updated === 1;
}

/**
 * Fails the version for good. Fenced: nothing is written unless this attempt still
 * owns the row. Closes this attempt's run row in the same statement.
 * Returns false when the fence rejected it.
 */
export async function failVersion(
  prisma: PrismaClient,
  ref: AttemptRef,
  code: string,
  message: string,
  call: CallRecord | null,
  /** What the run row records when it differs from the version (the cause behind attempts_exhausted). */
  run: { code: string; message: string } = { code, message },
): Promise<boolean> {
  // Fail: extracting -> failed with the error, and close the run row, only if still mine.
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    WITH v AS (
      UPDATE document_versions
      SET status = 'failed', lease_expires_at = NULL,
          error_code = ${code}, error_message = ${message}, updated_at = now()
      WHERE id = ${ref.versionId}::uuid AND status = 'extracting' AND attempt = ${ref.attempt}
      RETURNING id
    ),
    r AS (
      UPDATE extraction_runs
      SET finished_at = now(),
          duration_ms = (EXTRACT(EPOCH FROM (now() - started_at)) * 1000)::int,
          error_code = ${run.code}, error_message = ${run.message},
          request = COALESCE(${json(call?.request)}::jsonb, request), raw_response = ${json(call?.rawResponse)}::jsonb
      FROM v
      WHERE extraction_runs.version_id = v.id AND extraction_runs.attempt = ${ref.attempt}
      RETURNING extraction_runs.id
    )
    SELECT id::text AS id FROM v
  `;
  return rows.length === 1;
}

/**
 * Puts the version back to queued (transient error or shutdown), keeping the error
 * as the last error. Fenced like failVersion. Returns false when the fence rejected it.
 */
export async function releaseVersion(
  prisma: PrismaClient,
  ref: AttemptRef,
  code: string,
  message: string,
  call: CallRecord | null,
): Promise<boolean> {
  // Release: extracting -> queued, lease cleared, last error kept, and close the run row, only if still mine.
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    WITH v AS (
      UPDATE document_versions
      SET status = 'queued', lease_expires_at = NULL,
          error_code = ${code}, error_message = ${message}, updated_at = now()
      WHERE id = ${ref.versionId}::uuid AND status = 'extracting' AND attempt = ${ref.attempt}
      RETURNING id
    ),
    r AS (
      UPDATE extraction_runs
      SET finished_at = now(),
          duration_ms = (EXTRACT(EPOCH FROM (now() - started_at)) * 1000)::int,
          error_code = ${code}, error_message = ${message},
          request = COALESCE(${json(call?.request)}::jsonb, request), raw_response = ${json(call?.rawResponse)}::jsonb
      FROM v
      WHERE extraction_runs.version_id = v.id AND extraction_runs.attempt = ${ref.attempt}
      RETURNING extraction_runs.id
    )
    SELECT id::text AS id FROM v
  `;
  return rows.length === 1;
}

/** Stores the parse result. Fenced. Returns false when this attempt no longer owns the row. */
export async function writeParseResult(
  prisma: PrismaClient,
  ref: AttemptRef,
  parsed: { text: string; parser: string; warnings: unknown[] },
): Promise<boolean> {
  // Parse write: store text, parser and warnings, only if still mine.
  const updated = await prisma.$executeRaw`
    UPDATE document_versions
    SET parsed_text = ${parsed.text}, parser = ${parsed.parser},
        warnings = ${JSON.stringify(parsed.warnings)}::jsonb, updated_at = now()
    WHERE id = ${ref.versionId}::uuid AND status = 'extracting' AND attempt = ${ref.attempt}
  `;
  return updated === 1;
}

/**
 * On boot with a valid LLM configuration: current versions that failed only because
 * the model was not configured get a fresh budget of attempts and go back to queued.
 * Returns what was requeued so the caller can enqueue it.
 */
export async function requeueNotConfigured(
  prisma: PrismaClient,
  extraAttempts: number,
): Promise<{ id: string; attempt: number }[]> {
  // Requeue on boot: failed(llm_not_configured) current versions -> queued with attempt_limit = attempt + 3.
  return prisma.$queryRaw<{ id: string; attempt: number }[]>`
    UPDATE document_versions v
    SET status = 'queued', attempt_limit = v.attempt + ${extraAttempts},
        error_code = NULL, error_message = NULL, updated_at = now()
    FROM documents d
    WHERE v.document_id = d.id AND v.version = d.current_version
      AND v.status = 'failed' AND v.error_code = 'llm_not_configured'
    RETURNING v.id::text AS id, v.attempt
  `;
}

/** Closes this attempt's open run row when its version was superseded mid-run. */
/** Returns true when a run row was closed (the version really was superseded). */
export async function closeSupersededRun(prisma: PrismaClient, ref: AttemptRef): Promise<boolean> {
  // Only the run of this exact attempt, only if still open, only if the version is superseded.
  const closed = await prisma.$executeRaw`
    UPDATE extraction_runs r
    SET finished_at = now(),
        duration_ms = (EXTRACT(EPOCH FROM (now() - r.started_at)) * 1000)::int,
        error_code = 'version_superseded',
        error_message = 'A newer version was uploaded while this attempt was running.'
    FROM document_versions v
    WHERE r.version_id = v.id AND v.id = ${ref.versionId}::uuid AND v.status = 'superseded'
      AND r.attempt = ${ref.attempt} AND r.finished_at IS NULL
  `;
  return closed === 1;
}
