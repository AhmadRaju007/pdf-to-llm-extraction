import { createFakeExtractor } from '@lomi/extraction';
import { describe, expect, it } from 'vitest';
import { buildPrompt } from '../src/llm.js';
import {
  cannedInvoice,
  captureLogger,
  createStub,
  runsOf,
  seedInvoiceV1,
  transientResult,
  uploadInvoiceV2,
  useHarness,
  versionRow,
} from './helpers.js';

const h = useHarness('logging');

describe('structured logging', () => {
  it('an extraction logs job context on every line, the status changes and the llm call', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const out = captureLogger();
    const outcome = await h.runtime({ extractor: createFakeExtractor(), log: out.log }).processVersion(id);
    expect(outcome).toBe('extracted');

    const run = (await runsOf(h.prisma, id))[0];
    const version = await versionRow(h.prisma, id);
    const lines = out.lines();

    // Before the claim only the version is known; every line after it carries the whole context.
    expect(lines[0]).toMatchObject({ msg: 'job received', versionId: id, service: 'worker' });
    const jobLines = lines.slice(1);
    expect(jobLines.length).toBeGreaterThan(2);
    for (const line of jobLines) {
      expect(line).toMatchObject({ documentId: version.documentId, versionId: id, attempt: 1, runId: run?.id });
    }

    expect(jobLines).toContainEqual(
      expect.objectContaining({ msg: 'status changed', fromStatus: 'queued', toStatus: 'extracting' }),
    );
    expect(jobLines).toContainEqual(
      expect.objectContaining({
        msg: 'status changed',
        fromStatus: 'extracting',
        toStatus: 'extracted',
        values: 5,
        gaps: 0,
        carriedOver: 0,
        pending: 5,
      }),
    );
    const call = jobLines.find((l) => l.msg === 'llm call');
    expect(call).toMatchObject({ provider: 'fake', model: 'fake-fixtures', outcome: 'ok', inputTokens: null });
    expect(typeof call?.durationMs).toBe('number');
    expect(call?.promptVersion).toEqual(expect.any(String));
  });

  it('logs a rejected quote by field, reason and length, and never the quote, the text or the prompt', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const out = captureLogger();
    const rt = h.runtime({ extractor: createFakeExtractor({ mode: 'invent_quote' }), log: out.log });
    expect(await rt.processVersion(id)).toBe('extracted');

    const rejected = out.lines().filter((l) => l.msg === 'evidence rejected');
    expect(rejected).toEqual([
      expect.objectContaining({
        field: 'total_amount',
        gapReasonCode: 'evidence_not_in_text',
        quoteLength: 'Total Due: $9,999.00'.length,
      }),
    ]);

    const text = (await versionRow(h.prisma, id)).parsedText ?? '';
    const prompt = buildPrompt({ type: 'invoice', text });
    const everything = out.raw.join('\n');
    expect(everything).not.toContain('Total Due: $9,999.00');
    expect(everything).not.toContain('9999.00');
    expect(everything).not.toContain(prompt.system.slice(0, 60));
    expect(everything).not.toContain(prompt.user.slice(0, 60));
    for (const textLine of text.split('\n').filter((l) => l.trim().length > 12)) {
      expect(everything).not.toContain(textLine.trim());
    }
    expect(out.lines().find((l) => l.msg === 'status changed' && l.toStatus === 'extracted')).toMatchObject({
      values: 5,
      gaps: 1,
    });
  });

  it('a transient failure logs the coded error with a stack, then the requeue', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const out = captureLogger();
    const stub = createStub({ onCall: () => transientResult('stub: 503 from provider') });
    const rt = h.runtime({ extractor: stub, log: out.log });
    expect(await rt.processVersion(id)).toBe('requeued');

    const lines = out.lines();
    const error = lines.find((l) => l.msg === 'extraction error');
    expect(error).toMatchObject({ level: 'warn', code: 'llm_transient', attempt: 1, retryDelayMs: 50 });
    expect(error?.err).toMatchObject({ message: "stub: 503 from provider" });
    const err = (error?.err ?? {}) as { stack?: string };
    expect(err.stack).toContain('stub: 503 from provider');
    expect(lines).toContainEqual(
      expect.objectContaining({
        msg: 'llm call',
        outcome: 'llm_transient',
      }),
    );
    expect(lines).toContainEqual(
      expect.objectContaining({
        msg: 'status changed',
        fromStatus: 'extracting',
        toStatus: 'queued',
        code: 'llm_transient',
        retryDelayMs: 50,
      }),
    );
  });

  it('a failure the fence rejects (superseded mid-call) logs no extraction error, only the abandoned attempt', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const out = captureLogger();
    const stub = createStub({
      onCall: async () => {
        await uploadInvoiceV2(h.prisma);
        return {
          ok: false,
          error: { kind: 'permanent', code: 'llm_permanent', message: 'stub: provider refused' },
          call: { provider: 'fake', model: 'stub-model', request: { sent: true }, rawResponse: null },
        };
      },
    });
    const rt = h.runtime({ extractor: stub, log: out.log, heartbeatMs: 60_000, leaseSeconds: 30 });
    expect(await rt.processVersion(id)).toBe('abandoned');
    const lines = out.lines().filter((l) => l.versionId === id);
    expect(lines.filter((l) => l.msg === 'extraction error')).toEqual([]);
    expect(lines).toContainEqual(expect.objectContaining({ msg: 'attempt abandoned, nothing more written to the version' }));
  });

  it('a retry the fence rejects logs no extraction error either', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const out = captureLogger();
    const stub = createStub({
      onCall: async () => {
        await uploadInvoiceV2(h.prisma);
        return transientResult('stub: 503 from provider');
      },
    });
    const rt = h.runtime({ extractor: stub, log: out.log, heartbeatMs: 60_000, leaseSeconds: 30 });
    expect(await rt.processVersion(id)).toBe('abandoned');
    const lines = out.lines().filter((l) => l.versionId === id);
    expect(lines.filter((l) => l.msg === 'extraction error')).toEqual([]);
  });

  it('a not_found gap is not logged as rejected evidence, an invented quote still is', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const out = captureLogger();
    const stub = createStub({
      onCall: (_n, req) => {
        const output = {
          ...cannedInvoice(req.text),
          due_date: { status: 'not_found' as const, evidence: '', value: '', reason: 'not stated' },
          total_amount: { status: 'found' as const, evidence: 'Total Due: $9,999.00', value: '9999.00', reason: '' },
        };
        return {
          ok: true,
          output,
          call: { provider: 'fake', model: 'stub-model', request: { sent: true }, rawResponse: output },
        };
      },
    });
    expect(await h.runtime({ extractor: stub, log: out.log }).processVersion(id)).toBe('extracted');
    const rejected = out.lines().filter((l) => l.msg === 'evidence rejected');
    expect(rejected.map((l) => l.field)).toEqual(['total_amount']);
  });
});
