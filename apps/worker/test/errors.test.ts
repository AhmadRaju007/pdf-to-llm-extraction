import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Queue } from 'bullmq';
import { EXTRACTION_QUEUE, extractionJobId } from '@lomi/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createStub,
  runsOf,
  seedInvoiceV1,
  transientResult,
  untilAborted,
  useHarness,
  valuesOf,
  versionRow,
  waitFor,
} from './helpers.js';
import type { ExtractionResult } from '../src/llm.js';

const h = useHarness('errors');

const statusIs = (id: string, ...wanted: string[]) => async () =>
  wanted.includes((await versionRow(h.prisma, id)).status);

afterEach(() => vi.restoreAllMocks());

describe('error handling', () => {
  it('the delayed retry job is added before the row is released, so a reconcile pass cannot skip the backoff', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const stub = createStub({ onCall: (n) => (n === 1 ? transientResult() : undefined) });
    const rt = h.runtime({ extractor: stub, retryDelayMs: () => 30_000, sweepIntervalMs: 60_000 });
    const originalAdd = Queue.prototype.add;
    let insideWrapper = false;
    vi.spyOn(Queue.prototype, 'add').mockImplementation(async function (
      this: Queue,
      ...args: Parameters<Queue['add']>
    ) {
      const isRetry = (args[2]?.delay ?? 0) > 0;
      if (insideWrapper || !isRetry) return originalAdd.apply(this, args);
      insideWrapper = true;
      await rt.reconcileOnce();
      const job = await originalAdd.apply(this, args);
      await rt.reconcileOnce();
      insideWrapper = false;
      return job;
    } as typeof Queue.prototype.add);

    await rt.start();
    await waitFor(async () => {
      const row = await versionRow(h.prisma, id);
      return row.status === 'queued' && row.attempt === 1;
    }, 'release for retry');

    const connection = h.redis.duplicate();
    const queue = new Queue(EXTRACTION_QUEUE, { connection, prefix: h.prefix });
    const retryJob = await queue.getJob(extractionJobId(id, 1));
    expect(await retryJob?.getState()).toBe('delayed');
    await queue.close();
    await connection.quit();
  });

  it('a transient error once, then success: extracted on attempt 2 with 2 run rows', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const stub = createStub({ onCall: (n) => (n === 1 ? transientResult('stub: 503 from provider') : undefined) });
    await h.runtime({ extractor: stub }).start();
    await waitFor(statusIs(id, 'extracted'), 'extraction');

    const v = await versionRow(h.prisma, id);
    expect(v.attempt).toBe(2);
    expect(v.errorCode).toBeNull();
    const runs = await runsOf(h.prisma, id);
    expect(runs).toHaveLength(2);
    expect(runs[0]).toMatchObject({ attempt: 1, errorCode: 'llm_transient', errorMessage: 'stub: 503 from provider' });
    expect(runs[0]?.request).toEqual({ sent: true });
    expect(runs[1]).toMatchObject({ attempt: 2, errorCode: null });
    expect(await valuesOf(h.prisma, id)).toHaveLength(5);
  });

  it('three transient errors: failed with attempts_exhausted naming the last error, 3 run rows', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const stub = createStub({ onCall: (n) => transientResult(`stub: failure number ${n}`) });
    await h.runtime({ extractor: stub }).start();
    await waitFor(statusIs(id, 'failed'), 'failure');

    const v = await versionRow(h.prisma, id);
    expect(v).toMatchObject({ status: 'failed', attempt: 3, errorCode: 'attempts_exhausted', leaseExpiresAt: null });
    expect(v.errorMessage).toContain('stub: failure number 3');
    expect(stub.calls).toHaveLength(3);
    const runs = await runsOf(h.prisma, id);
    expect(runs.map((r) => r.errorCode)).toEqual(['llm_transient', 'llm_transient', 'llm_transient']);
    expect(runs.every((r) => r.finishedAt !== null)).toBe(true);
    expect(await valuesOf(h.prisma, id)).toHaveLength(0);
  });

  it('attempts_exhausted adds a period when the last error has no sentence end', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const stub = createStub({ onCall: () => transientResult('upstream returned 529 overloaded_error') });
    await h.runtime({ extractor: stub }).start();
    await waitFor(statusIs(id, 'failed'), 'failure');

    const v = await versionRow(h.prisma, id);
    expect(v.errorMessage).toBe(
      'Extraction failed after 3 attempts. Last error (llm_transient): upstream returned 529 overloaded_error. Use Retry to try again.',
    );
  });

  it('a permanent error (llm_invalid_output) fails at once', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const bad: ExtractionResult = {
      ok: false,
      error: { kind: 'permanent', code: 'llm_invalid_output', message: 'stub: the model answered with something else' },
      call: { provider: 'fake', model: 'stub-model', request: { sent: true }, rawResponse: { junk: 1 } },
    };
    const stub = createStub({ onCall: () => bad });
    await h.runtime({ extractor: stub }).start();
    await waitFor(statusIs(id, 'failed'), 'failure');

    const v = await versionRow(h.prisma, id);
    expect(v).toMatchObject({ attempt: 1, errorCode: 'llm_invalid_output' });
    expect(v.errorMessage).toBe('stub: the model answered with something else');
    const runs = await runsOf(h.prisma, id);
    expect(runs).toHaveLength(1);
    expect(runs[0]?.rawResponse).toEqual({ junk: 1 });
    expect(stub.calls).toHaveLength(1);
  });

  it('a permanent error (llm_permanent, HTTP 400) fails at once with no retry', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const rejected: ExtractionResult = {
      ok: false,
      error: { kind: 'permanent', code: 'llm_permanent', status: 400, message: 'stub: the provider rejected the request with HTTP 400' },
      call: { provider: 'fake', model: 'stub-model', request: { sent: true }, rawResponse: { error: 'bad request' } },
    };
    const stub = createStub({ onCall: () => rejected });
    await h.runtime({ extractor: stub }).start();
    await waitFor(statusIs(id, 'failed'), 'failure');

    const v = await versionRow(h.prisma, id);
    expect(v).toMatchObject({ status: 'failed', attempt: 1, errorCode: 'llm_permanent', leaseExpiresAt: null });
    expect(v.errorMessage).toBe('stub: the provider rejected the request with HTTP 400');
    const runs = await runsOf(h.prisma, id);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ errorCode: 'llm_permanent' });
    expect(runs[0]?.finishedAt).not.toBeNull();
    expect(stub.calls).toHaveLength(1);
    expect(await valuesOf(h.prisma, id)).toHaveLength(0);
    await new Promise((r) => setTimeout(r, 400)); // longer than the harness retry delay: nothing may follow
    expect(stub.calls).toHaveLength(1);
    expect((await runsOf(h.prisma, id)).length).toBe(1);
  });

  it('a key the provider rejects (HTTP 401) fails at once with llm_not_configured and the fix-the-config message', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const message = 'stub: the model provider rejected the API key (HTTP 401). Check LLM_API_KEY.';
    const rejected: ExtractionResult = {
      ok: false,
      error: { kind: 'not_configured', code: 'llm_not_configured', status: 401, message },
      call: { provider: 'fake', model: 'stub-model', request: { sent: true }, rawResponse: null },
    };
    const stub = createStub({ onCall: () => rejected });
    const outcome = await h.runtime({ extractor: stub }).processVersion(id);

    expect(outcome).toBe('failed');
    const v = await versionRow(h.prisma, id);
    expect(v).toMatchObject({ status: 'failed', attempt: 1, errorCode: 'llm_not_configured', errorMessage: message });
    expect((await runsOf(h.prisma, id)).map((run) => run.errorCode)).toEqual(['llm_not_configured']);
    expect(stub.calls).toHaveLength(1);
  });

  it('bytes that are not a PDF fail with parse_failed and never reach the model', async () => {
    const id = await seedInvoiceV1(h.prisma);
    await h.prisma.documentVersion.update({
      where: { id },
      data: { fileBytes: Buffer.from('this is not a pdf at all') },
    });
    const stub = createStub();
    const outcome = await h.runtime({ extractor: stub }).processVersion(id);
    expect(outcome).toBe('failed');
    const v = await versionRow(h.prisma, id);
    expect(v).toMatchObject({ status: 'failed', errorCode: 'parse_failed', attempt: 1, parsedText: null });
    expect(stub.calls).toHaveLength(0);
    const runs = await runsOf(h.prisma, id);
    expect(runs).toHaveLength(1);
    expect(runs[0]?.errorCode).toBe('parse_failed');
  });

  it('a password-protected PDF fails with parse_failed and says so', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const bytes = await readFile(
      fileURLToPath(new URL('../../../packages/extraction/test/fixtures/password-protected.pdf', import.meta.url)),
    );
    await h.prisma.documentVersion.update({ where: { id }, data: { fileBytes: bytes } });
    const stub = createStub();
    expect(await h.runtime({ extractor: stub }).processVersion(id)).toBe('failed');
    const v = await versionRow(h.prisma, id);
    expect(v).toMatchObject({ status: 'failed', errorCode: 'parse_failed', parsedText: null });
    expect(v.errorMessage).toBe('The PDF is password-protected. Remove the password and upload it again.');
    expect(stub.calls).toHaveLength(0);
  });

  it('a PDF with no text layer (a scan) fails with parse_failed and no values; it does not become gaps', async () => {
    // One blank page and no content stream: what a scan without OCR looks like to the parser.
    const objs = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
    ];
    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [];
    objs.forEach((o, i) => {
      offsets.push(pdf.length);
      pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
    });
    const xref = pdf.length;
    pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
    pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    const id = await seedInvoiceV1(h.prisma);
    await h.prisma.documentVersion.update({ where: { id }, data: { fileBytes: Buffer.from(pdf, 'latin1') } });
    const stub = createStub();
    expect(await h.runtime({ extractor: stub }).processVersion(id)).toBe('failed');
    const v = await versionRow(h.prisma, id);
    expect(v).toMatchObject({ status: 'failed', errorCode: 'parse_failed' });
    expect(v.errorMessage).toBe('The PDF could not be read as text. Upload a text-based PDF instead of a scan.');
    expect(await valuesOf(h.prisma, id)).toHaveLength(0);
    expect(stub.calls).toHaveLength(0);
  });

  it('a truncated PDF fails with parse_failed and says it is damaged', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const whole = await readFile(fileURLToPath(new URL('../../../fixtures/documents/invoice-001.pdf', import.meta.url)));
    await h.prisma.documentVersion.update({ where: { id }, data: { fileBytes: whole.subarray(0, whole.length >> 1) } });
    expect(await h.runtime({ extractor: createStub() }).processVersion(id)).toBe('failed');
    const v = await versionRow(h.prisma, id);
    expect(v).toMatchObject({ status: 'failed', errorCode: 'parse_failed' });
    expect(v.errorMessage).toBe('The PDF is damaged or incomplete and could not be read. Upload the file again.');
  });

  it('an unknown exception is treated as transient with internal_error and never leaks its message', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const stub = createStub({
      onCall: (n) => {
        if (n === 1) throw new Error('secret internal detail');
      },
    });
    await h.runtime({ extractor: stub }).start();
    await waitFor(statusIs(id, 'extracted'), 'extraction after the exception');
    const runs = await runsOf(h.prisma, id);
    expect(runs[0]?.errorCode).toBe('internal_error');
    expect(runs[0]?.errorMessage).not.toContain('secret');
  });

  it('the job deadline aborts the call: job_deadline_exceeded is transient, then attempts_exhausted', async () => {
    const id = await seedInvoiceV1(h.prisma);
    let aborted = 0;
    const stub = createStub({
      onCall: async (_n, req) => {
        const r = await untilAborted(req.signal);
        aborted++;
        return r;
      },
    });
    await h.runtime({ extractor: stub, jobDeadlineMs: 250 }).start();
    await waitFor(statusIs(id, 'failed'), 'exhaustion by deadline');
    expect(aborted).toBe(3);
    const v = await versionRow(h.prisma, id);
    expect(v.errorCode).toBe('attempts_exhausted');
    expect(v.errorMessage).toContain('job_deadline_exceeded');
    const runs = await runsOf(h.prisma, id);
    expect(runs.map((r) => r.errorCode)).toEqual([
      'job_deadline_exceeded',
      'job_deadline_exceeded',
      'job_deadline_exceeded',
    ]);
  });

  it('llm_not_configured fails the version with the config message; booting with a valid extractor requeues it', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const message = 'LLM_API_KEY is not set for provider "anthropic".';
    const unconfigured = h.runtime({
      extractorError: { kind: 'not_configured', code: 'llm_not_configured', message },
    });
    await unconfigured.start();
    await waitFor(statusIs(id, 'failed'), 'llm_not_configured failure');
    const failed = await versionRow(h.prisma, id);
    expect(failed).toMatchObject({ errorCode: 'llm_not_configured', errorMessage: message, attempt: 1 });
    await unconfigured.stop();

    const stub = createStub();
    await h.runtime({ extractor: stub }).start();
    await waitFor(statusIs(id, 'extracted'), 'extraction after the requeue on boot');
    const v = await versionRow(h.prisma, id);
    expect(v).toMatchObject({ attempt: 2, attemptLimit: 4, errorCode: null, errorMessage: null });
    const runs = await runsOf(h.prisma, id);
    expect(runs.map((r) => r.errorCode)).toEqual(['llm_not_configured', null]);
    expect(await valuesOf(h.prisma, id)).toHaveLength(5);
  });

  it('a document over the character budget fails with document_too_long before the model, and keeps its text', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const stub = createStub();
    const outcome = await h.runtime({ extractor: stub, maxDocumentChars: 100 }).processVersion(id);
    expect(outcome).toBe('failed');
    const v = await versionRow(h.prisma, id);
    expect(v).toMatchObject({ status: 'failed', errorCode: 'document_too_long', attempt: 1 });
    const length = (v.parsedText ?? '').length;
    expect(length).toBeGreaterThan(100);
    expect(v.errorMessage).toContain(length.toLocaleString('en-US'));
    expect(v.errorMessage).toContain('100');
    expect(stub.calls).toHaveLength(0);
    expect(await runsOf(h.prisma, id)).toHaveLength(1);
    expect(await valuesOf(h.prisma, id)).toHaveLength(0);
  });

  it('a retry that reuses the stored text is held to the same character budget', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const stub = createStub({ onCall: (n) => (n === 1 ? transientResult() : undefined) });
    expect(await h.runtime({ extractor: stub }).processVersion(id)).toBe('requeued');
    expect(stub.calls).toHaveLength(1);
    const tight = createStub();
    expect(await h.runtime({ extractor: tight, maxDocumentChars: 100 }).processVersion(id, 1)).toBe('failed');
    expect(await versionRow(h.prisma, id)).toMatchObject({ status: 'failed', errorCode: 'document_too_long' });
    expect(tight.calls).toHaveLength(0);
  });

  it('a document under the character budget still extracts', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const stub = createStub();
    expect(await h.runtime({ extractor: stub, maxDocumentChars: 100_000 }).processVersion(id)).toBe('extracted');
    expect(stub.calls).toHaveLength(1);
  });
});
