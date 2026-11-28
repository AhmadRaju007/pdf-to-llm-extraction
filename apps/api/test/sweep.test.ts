import type { PrismaClient } from '@lomi/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ErrorStats } from '../src/common/error-stats.js';
import { makeApp, makeDatabase, openQueue, setExtracting, sleep, uploadDocument } from './helpers.js';
import type { TestApp } from './helpers.js';

let t: TestApp;
let prisma: PrismaClient;
let q: ReturnType<typeof openQueue>;

beforeAll(async () => {
  let url: string;
  ({ url, prisma } = await makeDatabase('lomi_test_api_sweep'));
  q = openQueue();
  await q.queue.obliterate({ force: true });
  // no worker is running in these tests: only the API-side sweep can rescue a version
  t = await makeApp({ databaseUrl: url, env: { SWEEP_INTERVAL_MS: '200' } });
});
afterAll(async () => {
  await t.close();
  await q.close();
  await prisma.$disconnect();
});

async function until<T>(read: () => Promise<T>, done: (v: T) => boolean, ms = 10_000): Promise<T> {
  const end = Date.now() + ms;
  let last = await read();
  while (!done(last) && Date.now() < end) {
    await sleep(100);
    last = await read();
  }
  return last;
}

describe('API-side lease sweep', () => {
  it('turns an expired extracting version into queued and enqueues it', async () => {
    const { versionId } = await uploadDocument(t);
    await setExtracting(prisma, versionId, 1, true);
    await prisma.extractionRun.create({
      data: { versionId, attempt: 1, provider: 'fake', model: 'm', promptVersion: 'p1', startedAt: new Date() },
    });

    const v = await until(
      () => prisma.documentVersion.findUniqueOrThrow({ where: { id: versionId } }),
      (r) => r.status !== 'extracting',
    );
    expect(v).toMatchObject({ status: 'queued', attempt: 1, leaseExpiresAt: null, errorCode: 'lease_expired' });
    const job = (await q.waitForJob(`extract-${versionId}-1`)) as { data: unknown } | undefined;
    expect(job?.data).toEqual({ versionId, attempt: 1 });
    const run = await prisma.extractionRun.findFirstOrThrow({ where: { versionId, attempt: 1 } });
    expect(run.errorCode).toBe('lease_expired');
    expect(run.finishedAt).not.toBeNull();
    expect(run.durationMs).not.toBeNull();
  });

  it('fails a queued version that has no attempts left and does not enqueue it', async () => {
    const { versionId } = await uploadDocument(t);
    await prisma.documentVersion.update({ where: { id: versionId }, data: { attempt: 3, attemptLimit: 3 } });
    await prisma.extractionRun.createMany({
      data: [1, 2, 3].map((attempt) => ({
        versionId, attempt, provider: 'fake', model: 'm', promptVersion: 'p1', startedAt: new Date(), finishedAt: new Date(),
      })),
    });
    await q.queue.obliterate({ force: true });

    const v = await until(
      () => prisma.documentVersion.findUniqueOrThrow({ where: { id: versionId } }),
      (r) => r.status !== 'queued',
    );
    expect(v).toMatchObject({ status: 'failed', attempt: 3, errorCode: 'attempts_exhausted' });
    await sleep(300);
    expect(await q.queue.getJob(`extract-${versionId}-3`)).toBeUndefined();
  });

  it('fails an expired extracting version that has used its attempts', async () => {
    const { versionId } = await uploadDocument(t);
    await setExtracting(prisma, versionId, 3, true);

    const v = await until(
      () => prisma.documentVersion.findUniqueOrThrow({ where: { id: versionId } }),
      (r) => r.status !== 'extracting',
    );
    expect(v.status).toBe('failed');
    expect(v.errorCode).toBe('attempts_exhausted');
    expect(await q.queue.getJob(`extract-${versionId}-3`)).toBeUndefined();
  });

  it('leaves a version with a live lease alone', async () => {
    const { versionId } = await uploadDocument(t);
    await setExtracting(prisma, versionId, 1, false);
    await sleep(700);
    expect((await prisma.documentVersion.findUniqueOrThrow({ where: { id: versionId } })).status).toBe('extracting');
  });

  it('never answered internal_error', () => {
    expect(t.app.get(ErrorStats).internalErrors).toBe(0);
  });
});
