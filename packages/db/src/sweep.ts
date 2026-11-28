import type { PrismaClient } from "@prisma/client";

export interface SweptVersion {
  id: string;
  documentId: string;
  attempt: number;
  status: "queued" | "failed";
}

const EXHAUSTED_MESSAGE =
  "Extraction did not finish: the worker stopped responding on every attempt. Use Retry to try again.";

/**
 * Lease sweep. Plain SQL, safe to run concurrently from the worker and the API.
 *
 * An `extracting` version whose lease has expired (database clock) goes back to
 * `queued`, or to `failed` with `attempts_exhausted` once it has used its
 * attempt budget. The open extraction_runs row of the lost attempt is closed
 * with `lease_expired`. `FOR UPDATE SKIP LOCKED` keeps two sweepers from
 * fighting over the same rows, and the `status = 'extracting'` guard on the
 * UPDATE means a version a worker just committed is never touched.
 *
 * It only changes Postgres. Re-adding queued rows to the queue is the caller's job.
 */
export async function sweepExpiredLeases(prisma: PrismaClient): Promise<SweptVersion[]> {
  return prisma.$queryRaw<SweptVersion[]>`
    WITH expired AS (
      SELECT id
      FROM document_versions
      WHERE status = 'extracting' AND lease_expires_at < now()
      FOR UPDATE SKIP LOCKED
    ),
    upd AS (
      UPDATE document_versions v
      SET status = CASE WHEN v.attempt >= v.attempt_limit
                        THEN 'failed'::version_status
                        ELSE 'queued'::version_status END,
          lease_expires_at = NULL,
          error_code = CASE WHEN v.attempt >= v.attempt_limit
                            THEN 'attempts_exhausted' ELSE 'lease_expired' END,
          error_message = CASE WHEN v.attempt >= v.attempt_limit
                               THEN ${EXHAUSTED_MESSAGE}
                               ELSE 'The worker stopped responding during attempt ' || v.attempt || '. Queued again.' END,
          updated_at = now()
      FROM expired e
      WHERE v.id = e.id AND v.status = 'extracting'
      RETURNING v.id, v.document_id, v.attempt, v.status::text AS status
    ),
    closed_runs AS (
      UPDATE extraction_runs r
      SET finished_at = now(),
          error_code = 'lease_expired',
          error_message = 'The worker lease expired before this attempt finished.'
      FROM upd
      WHERE r.version_id = upd.id AND r.attempt = upd.attempt AND r.finished_at IS NULL
      RETURNING r.id
    )
    SELECT id::text AS id, document_id AS "documentId", attempt, status FROM upd
  `;
}
