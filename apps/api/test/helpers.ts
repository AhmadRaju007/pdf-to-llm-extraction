import 'reflect-metadata';
import { EXTRACTION_QUEUE } from '@lomi/core';
import { createPrismaClient } from '@lomi/db';
import type { PrismaClient } from '@lomi/db';
import { createTestDatabase } from '@lomi/db/testing';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createLogger } from '@lomi/logger';
import { Writable } from 'node:stream';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import supertest from 'supertest';
import { configureApp } from '../src/app.js';
import { AppModule } from '../src/app.module.js';
import { ROOT_LOGGER } from '../src/logging/app-logger.js';

export const REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:63799';
export const BULLMQ_PREFIX = 'lomi-test-api';

export interface TestApp {
  app: INestApplication;
  http: ReturnType<typeof supertest>;
  close(): Promise<void>;
}

export interface MakeAppOptions {
  databaseUrl: string;
  redisUrl?: string;
  env?: Record<string, string>;
  /** Where the API's log lines go; default discards them. */
  logDestination?: Writable;
}

/**
 * Builds the real application. Config is read from process.env while Nest
 * builds its providers, so env is set for that moment only and then restored,
 * which lets one test file run several differently configured instances.
 */
export async function makeApp(opts: MakeAppOptions): Promise<TestApp> {
  const env: Record<string, string> = {
    DATABASE_URL: opts.databaseUrl,
    REDIS_URL: opts.redisUrl ?? REDIS_URL,
    BULLMQ_PREFIX,
    SWEEP_INTERVAL_MS: '3600000',
    ...opts.env,
  };
  const previous = new Map<string, string | undefined>();
  for (const [k, v] of Object.entries(env)) {
    previous.set(k, process.env[k]);
    process.env[k] = v;
  }
  try {
    const destination = opts.logDestination ?? new Writable({ write: (_c, _e, done) => done() });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ROOT_LOGGER)
      .useValue(createLogger({ name: 'api', env: process.env, destination }))
      .compile();
    const app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    return {
      app,
      http: supertest(app.getHttpServer()),
      close: () => app.close(),
    };
  } finally {
    for (const [k, v] of previous) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

export async function makeDatabase(name: string): Promise<{ url: string; prisma: PrismaClient }> {
  const url = await createTestDatabase(name);
  return { url, prisma: createPrismaClient(url) };
}

/** A BullMQ view onto the same queue the API writes to, with its own connection. */
export function openQueue(): { queue: Queue; close(): Promise<void>; waitForJob(id: string, ms?: number): Promise<unknown> } {
  const connection = new Redis(REDIS_URL, { maxRetriesPerRequest: null });
  const queue = new Queue(EXTRACTION_QUEUE, { connection, prefix: BULLMQ_PREFIX });
  return {
    queue,
    async close() {
      await queue.close();
      connection.disconnect();
    },
    async waitForJob(id, ms = 5000) {
      const until = Date.now() + ms;
      while (Date.now() < until) {
        const job = await queue.getJob(id);
        if (job) return job;
        await sleep(50);
      }
      return undefined;
    },
  };
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function pdf(text = 'hello'): Buffer {
  return Buffer.from(`%PDF-1.4\n% ${text}\n%%EOF\n`);
}

export async function uploadDocument(
  t: TestApp,
  type = 'invoice',
  file: Buffer = pdf(),
  fileName = 'invoice.pdf',
): Promise<{ documentId: string; versionId: string; version: number }> {
  const res = await t.http
    .post('/documents')
    .field('type', type)
    .attach('file', file, { filename: fileName, contentType: 'application/pdf' });
  if (res.status !== 202) throw new Error(`upload failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
}

export async function uploadVersion(
  t: TestApp,
  documentId: string,
  file: Buffer = pdf('v'),
): Promise<supertest.Response> {
  return t.http
    .post(`/documents/${documentId}/versions`)
    .attach('file', file, { filename: 'next.pdf', contentType: 'application/pdf' });
}

export interface SeedValue {
  field: string;
  fieldType: string;
  value: string | null;
  evidence?: string;
  start?: number;
  gap?: 'not_found';
  previousValueId?: string;
  changeReason?: 'value_changed' | 'evidence_changed' | 'became_gap' | 'new_field';
}

/** What a worker would have written: parsed text, extracted values, status extracted. */
export async function markExtracted(
  prisma: PrismaClient,
  versionId: string,
  parsedText: string,
  values: SeedValue[],
  warnings: unknown[] = [],
): Promise<Record<string, string>> {
  await prisma.documentVersion.update({
    where: { id: versionId },
    data: {
      status: 'extracted',
      parsedText,
      parser: 'unpdf',
      warnings: warnings as never[],
      extractedAt: new Date(),
      leaseExpiresAt: null,
    },
  });
  const ids: Record<string, string> = {};
  for (const v of values) {
    const start = v.start ?? 0;
    const row = await prisma.extractedValue.create({
      data: {
        versionId,
        field: v.field,
        fieldType: v.fieldType,
        value: v.value,
        rawValue: v.value,
        evidence: v.value === null ? null : (v.evidence ?? v.value),
        evidenceStart: v.value === null ? null : start,
        evidenceEnd: v.value === null ? null : start + (v.evidence ?? v.value).length,
        gapReasonCode: v.gap ?? null,
        gapReason: v.gap ? 'Not found in the document.' : null,
        previousValueId: v.previousValueId ?? null,
        changeReason: v.changeReason ?? null,
      },
    });
    ids[v.field] = row.id;
  }
  return ids;
}

export async function expireLease(prisma: PrismaClient, versionId: string): Promise<void> {
  await prisma.$executeRaw`UPDATE document_versions SET lease_expires_at = now() - interval '1 minute' WHERE id = ${versionId}::uuid`;
}

export async function setExtracting(prisma: PrismaClient, versionId: string, attempt: number, expired: boolean) {
  await prisma.documentVersion.update({
    where: { id: versionId },
    data: { status: 'extracting', attempt, leaseExpiresAt: new Date(Date.now() + 60_000) },
  });
  if (expired) await expireLease(prisma, versionId);
}

/** Collects every log line the API writes. */
export function captureLogs(): { destination: Writable; raw(): string; lines(): Record<string, unknown>[] } {
  const chunks: string[] = [];
  const destination = new Writable({
    write(chunk, _enc, done) {
      chunks.push(String(chunk));
      done();
    },
  });
  const raw = (): string => chunks.join('');
  return {
    destination,
    raw,
    lines: () =>
      raw()
        .split('\n')
        .filter((l) => l !== '')
        .map((l) => JSON.parse(l) as Record<string, unknown>),
  };
}
