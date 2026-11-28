import { ERROR_MESSAGES, PARSE_FAILED_MESSAGES } from '@lomi/core';
import type { ErrorCode } from '@lomi/core';
import type { PrismaClient } from '@lomi/db';
import { safeParsePdf } from '@lomi/extraction';
import { claimVersion } from './claim.js';
import { commitExtraction } from './commit.js';
import { CodedError } from './config.js';
import { serializeError } from '@lomi/logger';
import type { Logger, WorkerTimings } from './config.js';
import { closeSupersededRun, failVersion, releaseVersion, writeParseResult, writeRunRequest } from './fail.js';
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
  /** Child logger carrying documentId, versionId, attempt and runId. */
  log: Logger;
  controller: AbortController;
  reason: AbortReason | null;
  stopHeartbeat: () => void;
}

export interface ProcessorDeps {
  prisma: PrismaClient;
  extractor: LlmExtractor | undefined;
  extractorError: LlmError | undefined;
  timings: WorkerTimings;
  /** Parsed text longer than this is refused before the model is called. */
  maxDocumentChars: number;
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
  const { prisma, extractor, extractorError, timings, maxDocumentChars, log, enqueue } = deps;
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

  function processVersion(versionId: string, attemptHint?: number): Promise<Outcome> {
    const p = run(versionId, attemptHint);
    pending.add(p);
    void p.finally(() => pending.delete(p));
    return p;
  }

  async function run(versionId: string, attemptHint?: number): Promise<Outcome> {
    // Before the claim only the version and the attempt the job was queued for are known.
    const received = log.child({ versionId, ...(attemptHint === undefined ? {} : { attempt: attemptHint }) });
    received.info('job received');
    if (closing) {
      received.info({ reason: 'worker_stopping' }, 'claim refused');
      return 'skipped';
    }
    let claimed;
    try {
      claimed = await claimVersion(prisma, versionId, timings.leaseSeconds, {
        provider: extractor?.provider ?? 'none',
        model: extractor?.model ?? 'none',
        promptVersion: PROMPT_VERSION,
      });
    } catch (err) {
      received.error({ err: err }, 'claim failed');
      return 'error';
    }
    if (!claimed) {
      received.info({ reason: 'not_queued_or_out_of_attempts' }, 'claim refused');
      return 'skipped';
    }
    const jobLog = log.child({
      documentId: claimed.documentId,
      versionId: claimed.id,
      attempt: claimed.attempt,
      runId: claimed.runId,
    });
    jobLog.info(
      { fromStatus: 'queued', toStatus: 'extracting', leaseExpiresAt: claimed.leaseExpiresAt.toISOString() },
      'status changed',
    );

    const job: Job = {
      ref: { versionId: claimed.id, attempt: claimed.attempt },
      documentId: claimed.documentId,
      version: claimed.version,
      fileName: claimed.fileName,
      parsedText: claimed.parsedText,
      attemptLimit: claimed.attemptLimit,
      log: jobLog,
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
      log: jobLog,
      onLost: () => {
        jobLog.warn({ code: 'lease_expired' }, 'lease lost, aborting');
        abort(job, 'lease_lost');
      },
    });
    const deadline = setTimeout(() => abort(job, 'deadline'), timings.jobDeadlineMs);
    if (closing) abort(job, closing);

    try {
      return await attempt(job);
    } catch (err) {
      try {
        return await recordTransient(job, 'internal_error', ERROR_MESSAGES.internal_error, null, err);
      } catch (writeErr) {
        // The database is unreachable: the lease will expire and the sweep takes over.
        jobLog.error({ err, writeErr: serializeError(writeErr) }, 'could not record the error');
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
        const cause = new CodedError('parse_failed', parsed.ok ? 'the PDF has no text' : parsed.error.message);
        const message = PARSE_FAILED_MESSAGES[parsed.ok ? 'no_text' : parsed.error.kind];
        return recordFailure(job, 'parse_failed', message, null, undefined, cause);
      }
      const stored = await writeParseResult(prisma, job.ref, parsed.data);
      if (!stored) return abandoned(job, 'parse write fenced out');
      text = parsed.data.text;
    }
    if (job.reason) return afterAbort(job, null);

    if (text.length > maxDocumentChars) {
      const message =
        `The document has ${text.length.toLocaleString('en-US')} characters of text; this server extracts at most ` +
        `${maxDocumentChars.toLocaleString('en-US')} in one request. Split the PDF and upload the parts.`;
      return recordFailure(job, 'document_too_long', message, null);
    }

    const { system, user } = buildPrompt({ type: doc.type, text });
    const { schema, schemaName } = buildOutputSchema(doc.type);
    // Keep the prompt on the run row before the call, so an interrupted attempt still has it.
    // Written to the database only: never logged.
    const stored = await writeRunRequest(prisma, job.ref, {
      provider: extractor.provider,
      model: extractor.model,
      promptVersion: PROMPT_VERSION,
      schemaName,
      system,
      user,
    });
    if (!stored) return abandoned(job, 'request write fenced out');
    const startedAt = performance.now();
    const logCall = (outcome: string, call: ExtractionResult['call'] | null): void => {
      const usage = call?.usage ?? null;
      job.log.info(
        {
          provider: extractor.provider,
          model: extractor.model,
          promptVersion: PROMPT_VERSION,
          durationMs: Math.round(performance.now() - startedAt),
          inputTokens: usage?.inputTokens ?? null,
          outputTokens: usage?.outputTokens ?? null,
          outcome,
        },
        'llm call',
      );
    };
    let raced: ExtractionResult | typeof ABORTED;
    try {
      raced = await raceAbort(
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
    } catch (err) {
      logCall('exception', null);
      throw err;
    }
    const result: ExtractionResult | null = raced === ABORTED ? null : raced;
    logCall(result === null ? 'aborted' : result.ok ? 'ok' : result.error.code, result?.call ?? null);
    if (job.reason) return afterAbort(job, result?.call ?? null);
    if (!result) throw new Error('extraction aborted without a reason');

    if (!result.ok) {
      const { error, call } = result;
      // Not the provider's own error object: only its code, message (already free of the key) and HTTP status.
      const cause = new CodedError(error.code, error.message, error.status);
      if (error.kind === 'transient') return recordTransient(job, error.code, error.message, call, cause);
      if (error.kind === 'not_configured') {
        return recordFailure(job, 'llm_not_configured', error.message, call, undefined, cause);
      }
      return recordFailure(job, error.code, error.message, call, undefined, cause);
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
    // Rejected evidence: field, reason and the quote's length only, never the quote, the value or the text.
    for (const r of committed.rejected) {
      job.log.info(
        { field: r.field, gapReasonCode: r.gapReasonCode, quoteLength: r.quoteLength },
        'evidence rejected',
      );
    }
    job.log.info({ fromStatus: 'extracting', toStatus: 'extracted', ...committed.counts }, 'status changed');
    return 'extracted';
  }

  /** The job was aborted: decide what, if anything, to write. */
  async function afterAbort(job: Job, call: CallRecord | null): Promise<Outcome> {
    switch (job.reason) {
      case 'shutdown':
        // Same budget rule as a transient error, but no retry delay: the next worker may take it at once.
        return recordTransient(job, 'worker_shutdown', ERROR_MESSAGES.worker_shutdown, call, undefined, true);
      case 'deadline':
        return recordTransient(job, 'job_deadline_exceeded', ERROR_MESSAGES.job_deadline_exceeded, call);
      default:
        // lease_lost or crashed: the sweep owns the row now (or nobody should write).
        return abandoned(job, job.reason ?? 'aborted');
    }
  }

  async function abandoned(job: Job, why: string): Promise<Outcome> {
    // A superseded version is never claimed again, so nobody else will close this
    // attempt's run row. Close it here (only that row, only if still open). A lost
    // lease is left alone: the sweep owns the row. A simulated crash writes nothing.
    let superseded = false;
    if (job.reason !== 'crashed') {
      try {
        superseded = await closeSupersededRun(prisma, job.ref);
      } catch (err) {
        job.log.warn({ err: err }, 'could not close the run row of a superseded version');
      }
    }
    job.log.warn(
      { why, abortReason: job.reason, superseded, ...(superseded ? { fromStatus: 'superseded' } : {}) },
      'attempt abandoned, nothing more written to the version',
    );
    return 'abandoned';
  }

  /** The coded error behind a failure or retry, with its stack. `cause` is the real error when there is one. */
  function logCodedError(
    job: Job,
    level: 'warn' | 'error',
    code: string,
    message: string,
    cause: Error | undefined,
    extra: Record<string, unknown> = {},
  ): void {
    job.log[level]({ code, ...extra, err: cause ?? new CodedError(code, message) }, 'extraction error');
  }

  async function recordFailure(
    job: Job,
    code: ErrorCode,
    message: string,
    call: CallRecord | null,
    runError?: { code: string; message: string },
    cause?: Error,
  ): Promise<Outcome> {
    const ok = await failVersion(prisma, job.ref, code, message, call, runError);
    if (!ok) return abandoned(job, 'fail fenced out');
    // Logged only once the write took: a fenced-out failure never happened.
    logCodedError(job, 'error', code, message, cause, runError ? { causeCode: runError.code } : {});
    job.log.info({ fromStatus: 'extracting', toStatus: 'failed', code }, 'status changed');
    return 'failed';
  }

  /**
 * Transient error (or worker shutdown): queue again while attempts remain, otherwise fail with
 * attempts_exhausted. A shutdown is released without a retry delay and without an error log.
 */
  async function recordTransient(
    job: Job,
    code: ErrorCode,
    message: string,
    call: CallRecord | null,
    cause?: unknown,
    shutdown = false,
  ): Promise<Outcome> {
    const error = cause instanceof Error ? cause : cause === undefined ? undefined : new Error(String(cause));
    if (job.ref.attempt >= job.attemptLimit) {
      // Only the last error's first sentence: its follow-up ("queued again automatically") is no longer true.
      const sentence = /^.*?[.!?](?=\s|$)/s.exec(message.trim())?.[0] ?? message.trim();
      const firstSentence = /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
      const n = job.ref.attempt;
      const exhausted = `Extraction failed after ${n} ${n === 1 ? 'attempt' : 'attempts'}. Last error (${code}): ${firstSentence} Use Retry to try again.`;
      return recordFailure(job, 'attempts_exhausted', exhausted, call, { code, message }, error);
    }
    if (shutdown) {
      const ok = await releaseVersion(prisma, job.ref, code, message, call);
      if (!ok) return abandoned(job, 'release fenced out');
      await enqueue(job.ref.versionId, job.ref.attempt);
      job.log.info({ fromStatus: 'extracting', toStatus: 'queued', code }, 'status changed');
      return 'released';
    }
    const retryDelayMs = timings.retryDelayMs(job.ref.attempt);
    // Delayed job first: once the row is queued, a reconcile pass would add this job id with no delay.
    await enqueue(job.ref.versionId, job.ref.attempt, retryDelayMs);
    const ok = await releaseVersion(prisma, job.ref, code, message, call);
    if (!ok) return abandoned(job, 'release fenced out');
    logCodedError(job, code === 'internal_error' ? 'error' : 'warn', code, message, error, { retryDelayMs });
    job.log.info({ fromStatus: 'extracting', toStatus: 'queued', code, retryDelayMs }, 'status changed');
    return 'requeued';
  }

  return { processVersion, abortAll, waitIdle };
}

export type Processor = ReturnType<typeof createProcessor>;
