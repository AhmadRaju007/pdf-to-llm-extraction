import type { PrismaClient } from "@prisma/client";

export interface SweptVersion {
  id: string;
  documentId: string;
  attempt: number;
  status: "queued" | "failed";
  /** The status the version was in before the sweep moved it. */
  fromStatus: "extracting" | "queued";
}

const EXHAUSTED_MESSAGE =
  "Extraction did not finish: the worker stopped responding on every attempt. Use Retry to try again.";

const NO_ATTEMPTS_LEFT_MESSAGE =
  "Extraction stopped with no attempts left. Use Retry to try again.";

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
 * Backstop for the invariant "a queued version is always claimable": a `queued`
 * version with `attempt >= attempt_limit` can never be claimed, so it is turned
 * into `failed` / `attempts_exhausted` (Retry then gives it a fresh budget).
 * `attempt` is never changed: it is the fence and only counts up.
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
          duration_ms = (EXTRACT(EPOCH FROM (now() - r.started_at)) * 1000)::int,
          error_code = 'lease_expired',
          error_message = 'The worker lease expired before this attempt finished.'
      FROM upd
      WHERE r.version_id = upd.id AND r.attempt = upd.attempt AND r.finished_at IS NULL
      RETURNING r.id
    ),
    stuck AS (
      SELECT id
      FROM document_versions
      WHERE status = 'queued' AND attempt >= attempt_limit
      FOR UPDATE SKIP LOCKED
    ),
    upd_stuck AS (
      UPDATE document_versions v
      SET status = 'failed'::version_status,
          lease_expires_at = NULL,
          error_code = 'attempts_exhausted',
          error_message = ${NO_ATTEMPTS_LEFT_MESSAGE},
          updated_at = now()
      FROM stuck s
      WHERE v.id = s.id AND v.status = 'queued' AND v.attempt >= v.attempt_limit
      RETURNING v.id, v.document_id, v.attempt, v.status::text AS status
    )
    SELECT id::text AS id, document_id AS "documentId", attempt, status, 'extracting'::text AS "fromStatus" FROM upd
    UNION ALL
    SELECT id::text AS id, document_id AS "documentId", attempt, status, 'queued'::text AS "fromStatus" FROM upd_stuck
  `;
}
