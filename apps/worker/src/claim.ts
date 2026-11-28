import type { PrismaClient } from '@lomi/db';

export interface ClaimedVersion {
  id: string;
  documentId: string;
  version: number;
  fileName: string;
  parsedText: string | null;
  attempt: number;
  attemptLimit: number;
  /** The extraction_runs row of this attempt. */
  runId: string;
  leaseExpiresAt: Date;
}

interface ClaimRow {
  id: string;
  document_id: string;
  version: number;
  file_name: string;
  parsed_text: string | null;
  attempt: number;
  attempt_limit: number;
  lease_expires_at: Date;
}

export interface RunInfo {
  provider: string;
  model: string;
  promptVersion: string;
}

/**
 * Claims a queued version for this worker. Returns null when there is nothing to
 * claim (not queued, or out of attempts): the caller does nothing then.
 */
export async function claimVersion(
  prisma: PrismaClient,
  versionId: string,
  leaseSeconds: number,
  run: RunInfo,
): Promise<ClaimedVersion | null> {
  return prisma.$transaction(async (tx) => {
    // Claim: queued -> extracting, attempt + 1, lease from the database clock; only if attempts remain.
    const rows = await tx.$queryRaw<ClaimRow[]>`
      UPDATE document_versions
      SET status = 'extracting',
          attempt = attempt + 1,
          lease_expires_at = now() + make_interval(secs => ${leaseSeconds}::double precision),
          updated_at = now()
      WHERE id = ${versionId}::uuid AND status = 'queued' AND attempt < attempt_limit
      RETURNING id::text AS id, document_id, version, file_name, parsed_text, attempt, attempt_limit,
                lease_expires_at
    `;
    const row = rows[0];
    if (!row) return null;

    // Same transaction: the run row for this attempt, so runs always equal attempts.
    const runs = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO extraction_runs (version_id, attempt, provider, model, prompt_version, started_at)
      VALUES (${row.id}::uuid, ${row.attempt}, ${run.provider}, ${run.model}, ${run.promptVersion}, now())
      RETURNING id::text AS id
    `;
    const runId = runs[0]?.id;
    if (!runId) throw new Error('extraction run row was not created');

    return {
      id: row.id,
      documentId: row.document_id,
      version: row.version,
      fileName: row.file_name,
      parsedText: row.parsed_text,
      attempt: row.attempt,
      attemptLimit: row.attempt_limit,
      runId,
      leaseExpiresAt: row.lease_expires_at,
    };
  });
}
