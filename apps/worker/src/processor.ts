import { ERROR_MESSAGES } from '@lomi/core';
import type { ErrorCode } from '@lomi/core';
import type { PrismaClient } from '@lomi/db';
import { safeParsePdf } from '@lomi/extraction';
import { claimVersion } from './claim.js';
import { commitExtraction } from './commit.js';
import { errorFields } from './config.js';
import type { Logger, WorkerTimings } from './config.js';
import { closeSupersededRun, failVersion, releaseVersion, writeParseResult } from './fail.js';
import type { AttemptRef, CallRecord } from './fail.js';
import { startHeartbeat } from './heartbeat.js';
import { PROMPT_VERSION, buildOutputSchema, buildPrompt } from './llm.js';
import type { ExtractionResult, LlmError, LlmExtractor } from './llm.js';

export type AbortReason = 'lease_lost' | 'deadline' | 'shutdown' | 'crashed';

export type Outcome =
  | 'skipped' // nothing to claim
  | 'extracted'
  | 'failed'
  | 'requeued' // transient error, queued again
  | 'released' // worker shutdown, queued again
  | 'abandoned' // lease lost or runtime crashed: nothing more written
  | 'error'; // could not even claim

interface Job {
  ref: AttemptRef;
  documentId: string;
  version: number;
  fileName: string;
  parsedText: string | null;
  attemptLimit: number;
  controller: AbortController;
  reason: AbortReason | null;
  stopHeartbeat: () => void;
}

export interface ProcessorDeps {
  prisma: PrismaClient;
  extractor: LlmExtractor | undefined;
  extractorError: LlmError | undefined;
  timings: WorkerTimings;
  log: Logger;
  /** Adds a wake-up job for a queued version. Never throws. */
  enqueue: (versionId: string, attempt: number, delayMs?: number) => Promise<void>;
}

const ABORTED = Symbol('aborted');

function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T | typeof ABORTED> {
  if (signal.aborted) return Promise.resolve(ABORTED);
  return new Promise((resolve, reject) => {
    const onAbort = (): void => resolve(ABORTED);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (v) => {
        signal.removeEventListener('abort', onAbort);
        resolve(v);
      },
      (e: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

export function createProcessor(deps: ProcessorDeps) {
  const { prisma, extractor, extractorError, timings, log, enqueue } = deps;
  const running = new Set<Job>();
  const pending = new Set<Promise<unknown>>();
  let closing: AbortReason | null = null;

  function abort(job: Job, reason: AbortReason): void {
    if (job.reason === null) job.reason = reason;
    job.stopHeartbeat();
    job.controller.abort();
  }

  /** Stops every running job (and any job that claims later) for `reason`. */
  function abortAll(reason: AbortReason): void {
    closing = reason;
    for (const job of running) abort(job, reason);
  }

  async function waitIdle(timeoutMs: number): Promise<void> {
    const all = Promise.allSettled(pending);
    await Promise.race([all, new Promise((r) => setTimeout(r, timeoutMs).unref())]);
  }

  function processVersion(versionId: string): Promise<Outcome> {
    const p = run(versionId);
    pending.add(p);
    void p.finally(() => pending.delete(p));
    return p;
  }

  async function run(versionId: string): Promise<Outcome> {
    if (closing) return 'skipped';
    let claimed;
    try {
      claimed = await claimVersion(prisma, versionId, timings.leaseSeconds, {
        provider: extractor?.provider ?? 'none',
        model: extractor?.model ?? 'none',
        promptVersion: PROMPT_VERSION,
      });
    } catch (err) {
      log('error', 'claim failed', { versionId, ...errorFields(err) });
      return 'error';
    }
    if (!claimed) return 'skipped';

    const job: Job = {
      ref: { versionId: claimed.id, attempt: claimed.attempt },
      documentId: claimed.documentId,
      version: claimed.version,
      fileName: claimed.fileName,
      parsedText: claimed.parsedText,
      attemptLimit: claimed.attemptLimit,
      controller: new AbortController(),
      reason: null,
      stopHeartbeat: () => {},
    };
    running.add(job);
    job.stopHeartbeat = startHeartbeat({
      prisma,
      versionId: job.ref.versionId,
      attempt: job.ref.attempt,
      leaseSeconds: timings.leaseSeconds,
      intervalMs: timings.heartbeatMs,
      log,
      onLost: () => {
        log('warn', 'lease lost, aborting', { ...job.ref });
        abort(job, 'lease_lost');
      },
    });
    const deadline = setTimeout(() => abort(job, 'deadline'), timings.jobDeadlineMs);
    if (closing) abort(job, closing);

    try {
      return await attempt(job);
    } catch (err) {
      log('error', 'unexpected error while processing', { ...job.ref, ...errorFields(err) });
      try {
        return await recordTransient(job, 'internal_error', ERROR_MESSAGES.internal_error, null);
      } catch (writeErr) {
        // The database is unreachable: the lease will expire and the sweep takes over.
        log('error', 'could not record the error', { ...job.ref, ...errorFields(writeErr) });
        return 'error';
      }
    } finally {
      clearTimeout(deadline);
      job.stopHeartbeat();
      running.delete(job);
    }
  }

  async function attempt(job: Job): Promise<Outcome> {
    if (!extractor) {
      const message = extractorError?.message ?? ERROR_MESSAGES.llm_not_configured;
      return recordFailure(job, 'llm_not_configured', message, null);
    }

    const doc = await prisma.document.findUnique({ where: { id: job.documentId }, select: { type: true } });
    if (!doc) throw new Error(`document ${job.documentId} not found`);

    // Parse once; a retry reuses the stored text, which is what evidence is checked against.
    let text = job.parsedText;
    if (text === null) {
      const row = await prisma.documentVersion.findUnique({
        where: { id: job.ref.versionId },
        select: { fileBytes: true },
      });
      if (!row) throw new Error(`version ${job.ref.versionId} not found`);
      const parsed = await safeParsePdf(row.fileBytes);
      if (job.reason) return afterAbort(job, null);
      if (!parsed.ok || parsed.data.text.trim() === '') {
        log('warn', 'parse failed', { ...job.ref, detail: parsed.ok ? 'empty text' : parsed.error.message });
        return recordFailure(job, 'parse_failed', ERROR_MESSAGES.parse_failed, null);
      }
      const stored = await writeParseResult(prisma, job.ref, parsed.data);
      if (!stored) return abandoned(job, 'parse write fenced out');
      text = parsed.data.text;
    }
    if (job.reason) return afterAbort(job, null);

    const { system, user } = buildPrompt({ type: doc.type, text });
    const { schema, schemaName } = buildOutputSchema(doc.type);
    const raced = await raceAbort(
      extractor.extract({
        label: job.fileName.replace(/\.pdf$/i, ''),
        text,
        system,
        user,
        schema,
        schemaName,
        signal: job.controller.signal,
      }),
      job.controller.signal,
    );
    const result: ExtractionResult | null = raced === ABORTED ? null : raced;
    if (job.reason) return afterAbort(job, result?.call ?? null);
    if (!result) throw new Error('extraction aborted without a reason');

    if (!result.ok) {
      const { error, call } = result;
      if (error.kind === 'transient') return recordTransient(job, error.code, error.message, call);
      if (error.kind === 'not_configured') return recordFailure(job, 'llm_not_configured', error.message, call);
      return recordFailure(job, error.code, error.message, call);
    }

    const committed = await commitExtraction(prisma, {
      versionId: job.ref.versionId,
      documentId: job.documentId,
      version: job.version,
      attempt: job.ref.attempt,
      type: doc.type,
      text,
      output: result.output,
      call: result.call,
    });
    if (committed.kind === 'stale') return abandoned(job, 'commit fenced out');
    return 'extracted';
  }

  /** The job was aborted: decide what, if anything, to write. */
  async function afterAbort(job: Job, call: CallRecord | null): Promise<Outcome> {
    switch (job.reason) {
      case 'shutdown': {
        const ok = await releaseVersion(prisma, job.ref, 'worker_shutdown', ERROR_MESSAGES.worker_shutdown, call);
        if (!ok) return abandoned(job, 'release fenced out');
        await enqueue(job.ref.versionId, job.ref.attempt);
        return 'released';
      }
      case 'deadline':
        return recordTransient(job, 'job_deadline_exceeded', ERROR_MESSAGES.job_deadline_exceeded, call);
      default:
        // lease_lost or crashed: the sweep owns the row now (or nobody should write).
        return abandoned(job, job.reason ?? 'aborted');
    }
  }

  async function abandoned(job: Job, why: string): Promise<Outcome> {
    log('warn', 'attempt abandoned, nothing more written to the version', { ...job.ref, why });
    // A superseded version is never claimed again, so nobody else will close this
    // attempt's run row. Close it here (only that row, only if still open). A lost
    // lease is left alone: the sweep owns the row. A simulated crash writes nothing.
    if (job.reason !== 'crashed') {
      try {
        await closeSupersededRun(prisma, job.ref);
      } catch (err) {
        log('warn', 'could not close the run row of a superseded version', { ...job.ref, ...errorFields(err) });
      }
    }
    return 'abandoned';
  }

  async function recordFailure(
    job: Job,
    code: ErrorCode,
    message: string,
    call: CallRecord | null,
    runError?: { code: string; message: string },
  ): Promise<Outcome> {
    const ok = await failVersion(prisma, job.ref, code, message, call, runError);
    return ok ? 'failed' : abandoned(job, 'fail fenced out');
  }

  /** Transient error: queue again while attempts remain, otherwise fail with attempts_exhausted. */
  async function recordTransient(
    job: Job,
    code: ErrorCode,
    message: string,
    call: CallRecord | null,
  ): Promise<Outcome> {
    if (job.ref.attempt >= job.attemptLimit) {
      const exhausted = `Extraction failed after ${job.ref.attempt} attempts. Last error (${code}): ${message}`;
      return recordFailure(job, 'attempts_exhausted', exhausted, call, { code, message });
    }
    const ok = await releaseVersion(prisma, job.ref, code, message, call);
    if (!ok) return abandoned(job, 'release fenced out');
    await enqueue(job.ref.versionId, job.ref.attempt, timings.retryDelayMs(job.ref.attempt));
    return 'requeued';
  }

  return { processVersion, abortAll, waitIdle };
}

export type Processor = ReturnType<typeof createProcessor>;
