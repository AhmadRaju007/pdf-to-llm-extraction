import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { createPrismaClient } from '@lomi/db';
import type { PrismaClient } from '@lomi/db';
import { createTestDatabase } from '@lomi/db/testing';
import { Redis } from 'ioredis';
import { createLogger } from '@lomi/logger';
import type { Logger } from '@lomi/logger';
import { Writable } from 'node:stream';
import type { ExtractionRequest, ExtractionResult, LlmError, LlmExtractor } from '../src/llm.js';
import { createWorkerRuntime } from '../src/runtime.js';
import type { WorkerRuntime, WorkerRuntimeOptions } from '../src/runtime.js';

// ---- logging ----

export const silentLogger: Logger = createLogger({ name: 'worker', env: { LOG_LEVEL: 'silent' } });

export type LogLine = Record<string, unknown> & { msg: string; level: string };

export interface CapturedLogs {
  log: Logger;
  raw: string[];
  lines: () => LogLine[];
}

/** A real logger writing into memory: `raw` is every line as written, `lines()` the parsed lines. */
export function captureLogger(): CapturedLogs {
  const raw: string[] = [];
  const destination = new Writable({
    write(chunk, _enc, done) {
      raw.push(...String(chunk).split('\n').filter((l) => l !== ''));
      done();
    },
  });
  const log = createLogger({ name: 'worker', env: { LOG_LEVEL: 'debug' }, destination });
  return { log, raw, lines: () => raw.map((l) => JSON.parse(l) as LogLine) };
}

// ---- fixtures ----

const fixturePath = (rel: string): string => fileURLToPath(new URL(`../../../fixtures/${rel}`, import.meta.url));

export const INVOICE_DOC_ID = 'doc-invoice-001';

export async function seedInvoiceV1(prisma: PrismaClient): Promise<string> {
  const bytes = await readFile(fixturePath('documents/invoice-001.pdf'));
  await prisma.document.create({
    data: { id: INVOICE_DOC_ID, type: 'invoice', title: 'Invoice - Meridian Office Supplies', currentVersion: 1 },
  });
  const v = await prisma.documentVersion.create({
    data: {
      documentId: INVOICE_DOC_ID,
      version: 1,
      fileName: 'invoice-001.pdf',
      fileBytes: bytes,
      fileSha256: createHash('sha256').update(bytes).digest('hex'),
      byteSize: bytes.length,
    },
  });
  return v.id;
}

/** Mirrors the API's upload transaction: lock the document, add the next version, supersede unfinished ones. */
export async function uploadInvoiceV2(prisma: PrismaClient): Promise<string> {
  return uploadInvoiceVersion(prisma, 'invoice-001.v2.pdf');
}

/** Adds the next version of the invoice document from a file under fixtures/documents. */
export async function uploadInvoiceVersion(prisma: PrismaClient, fileName: string): Promise<string> {
  const bytes = await readFile(fixturePath(`documents/${fileName}`));
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM documents WHERE id = ${INVOICE_DOC_ID} FOR UPDATE`;
    const last = await tx.documentVersion.findFirstOrThrow({
      where: { documentId: INVOICE_DOC_ID },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    await tx.$executeRaw`
      UPDATE document_versions
      SET status = 'superseded', lease_expires_at = NULL, updated_at = now()
      WHERE document_id = ${INVOICE_DOC_ID} AND status IN ('queued', 'extracting')
    `;
    const created = await tx.documentVersion.create({
      data: {
        documentId: INVOICE_DOC_ID,
        version: last.version + 1,
        fileName,
        fileBytes: bytes,
        fileSha256: createHash('sha256').update(bytes).digest('hex'),
        byteSize: bytes.length,
      },
    });
    await tx.$executeRaw`UPDATE documents SET current_version = ${created.version}, updated_at = now() WHERE id = ${INVOICE_DOC_ID}`;
    return created.id;
  });
}

// ---- stub LLM ----

const field = (evidence: string, value: string) => ({ status: 'found' as const, evidence, value, reason: '' });

/** Canned answers; every quote is copied from packages/core/test/fixtures-text/invoice-001(.v2).txt. */
export function cannedInvoice(text: string) {
  const v2 = text.includes('INVOICE (REVISED)');
  return {
    invoice_number: field('Invoice Number: INV-2025-0847', 'INV-2025-0847'),
    issue_date: field('Issue Date: 2025-09-14', '2025-09-14'),
    due_date: v2 ? field('Due Date: 2025-11-13', '2025-11-13') : field('Due Date: 2025-10-14', '2025-10-14'),
    vendor_name: field('MERIDIAN OFFICE SUPPLIES LLC', 'MERIDIAN OFFICE SUPPLIES LLC'),
    total_amount: v2 ? field('Total Due: $6,126.45', '6126.45') : field('Total Due: $5,230.29', '5230.29'),
  };
}

export const transientError = (message = 'stub: temporary provider problem'): LlmError => ({
  kind: 'transient',
  code: 'llm_transient',
  message,
});

export interface StubHandle extends LlmExtractor {
  calls: ExtractionRequest[];
}

export interface StubOptions {
  /**
   * Runs on every call (1-based number) before the answer. Return a result to use it instead of the
   * canned answer, or await something to keep the call in flight. May throw.
   */
  onCall?: (n: number, req: ExtractionRequest) => Promise<ExtractionResult | void> | ExtractionResult | void;
}

export function createStub(options: StubOptions = {}): StubHandle {
  const calls: ExtractionRequest[] = [];
  const stub: StubHandle = {
    provider: 'fake',
    model: 'stub-model',
    calls,
    async extract(req) {
      calls.push(req);
      const call = (rawResponse: unknown) => ({
        provider: 'fake' as const,
        model: 'stub-model',
        request: { label: req.label, schemaName: req.schemaName },
        rawResponse,
      });
      const custom = await options.onCall?.(calls.length, req);
      if (custom) return custom;
      const output = cannedInvoice(req.text);
      return { ok: true, output, call: call(output) };
    },
  };
  return stub;
}

export function transientResult(message?: string): ExtractionResult {
  return {
    ok: false,
    error: transientError(message),
    call: { provider: 'fake', model: 'stub-model', request: { sent: true }, rawResponse: null },
  };
}

export function abortedResult(): ExtractionResult {
  return {
    ok: false,
    error: { kind: 'transient', code: 'llm_transient', message: 'stub: aborted' },
    call: { provider: 'fake', model: 'stub-model', request: { sent: true }, rawResponse: null },
  };
}

/** A promise you resolve by hand. */
export function deferred<T = void>(): { promise: Promise<T>; resolve: (v: T) => void } {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

/** Resolves when the signal aborts, giving the aborted result a real adapter would return. */
export function untilAborted(signal: AbortSignal): Promise<ExtractionResult> {
  return new Promise((resolve) => {
    if (signal.aborted) resolve(abortedResult());
    else signal.addEventListener('abort', () => resolve(abortedResult()), { once: true });
  });
}

export async function waitFor<T>(
  check: () => Promise<T | false | null | undefined> | T | false | null | undefined,
  what: string,
  timeoutMs = 20_000,
): Promise<T> {
  const start = Date.now();
  for (;;) {
    const r = await check();
    if (r) return r;
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${what}`);
    await new Promise((res) => setTimeout(res, 40));
  }
}

// ---- harness ----

export interface Harness {
  prisma: PrismaClient;
  redisUrl: string;
  prefix: string;
  redis: Redis;
  /** Builds a runtime with short test timings and registers it for cleanup. */
  runtime(extra?: Partial<WorkerRuntimeOptions>): WorkerRuntime;
}

function testRedisUrl(): string {
  const url = new URL(process.env.TEST_REDIS_URL ?? 'redis://localhost:63799');
  url.pathname = '/7'; // a database index of its own: FLUSHDB never touches other tests' data
  return url.toString();
}

/**
 * One database and one BullMQ prefix per test file. Every test starts from empty tables and an
 * empty Redis database, and ends by checking the two invariants that must always hold.
 */
export function useHarness(name: string): Harness {
  const harness = {} as Harness;
  const runtimes: WorkerRuntime[] = [];

  beforeAll(async () => {
    const url = await createTestDatabase(`lomi_test_worker_${name}`);
    harness.prisma = createPrismaClient(url);
    harness.redisUrl = testRedisUrl();
    harness.prefix = `lomi-test-${name}`;
    harness.redis = new Redis(harness.redisUrl);
    harness.runtime = (extra = {}) => {
      const rt = createWorkerRuntime({
        prisma: harness.prisma,
        redisUrl: harness.redisUrl,
        prefix: harness.prefix,
        leaseSeconds: 2,
        heartbeatMs: 500,
        sweepIntervalMs: 300,
        jobDeadlineMs: 20_000,
        retryDelayMs: () => 50,
        concurrency: 2,
        log: silentLogger,
        ...extra,
      });
      runtimes.push(rt);
      return rt;
    };
  });

  beforeEach(async () => {
    await harness.prisma.$executeRawUnsafe(
      'TRUNCATE reviews, extracted_values, extraction_runs, document_versions, documents CASCADE',
    );
    await harness.redis.flushdb();
  });

  afterEach(async () => {
    await Promise.all(runtimes.splice(0).map((rt) => rt.stop().catch(() => undefined)));
    await expectInvariants(harness.prisma);
  });

  afterAll(async () => {
    harness.redis.disconnect();
    await harness.prisma.$disconnect();
  });

  return harness;
}

/** No (version_id, field) twice, and exactly one run row per attempt. */
export async function expectInvariants(prisma: PrismaClient): Promise<void> {
  const dupes = await prisma.$queryRaw<{ version_id: string; field: string }[]>`
    SELECT version_id::text AS version_id, field FROM extracted_values
    GROUP BY version_id, field HAVING count(*) > 1
  `;
  expect(dupes).toEqual([]);
  const mismatched = await prisma.$queryRaw<{ id: string; attempt: number; runs: number }[]>`
    SELECT v.id::text AS id, v.attempt, (SELECT count(*)::int FROM extraction_runs r WHERE r.version_id = v.id) AS runs
    FROM document_versions v
    WHERE v.attempt <> (SELECT count(*) FROM extraction_runs r WHERE r.version_id = v.id)
  `;
  expect(mismatched).toEqual([]);
}

export async function versionRow(prisma: PrismaClient, id: string) {
  return prisma.documentVersion.findUniqueOrThrow({ where: { id } });
}

export async function valuesOf(prisma: PrismaClient, versionId: string) {
  return prisma.extractedValue.findMany({ where: { versionId }, orderBy: { field: 'asc' } });
}

export async function runsOf(prisma: PrismaClient, versionId: string) {
  return prisma.extractionRun.findMany({ where: { versionId }, orderBy: { attempt: 'asc' } });
}
