import type { PrismaClient } from '@lomi/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { captureLogs, makeApp, makeDatabase, pdf, sleep, uploadDocument } from './helpers.js';
import type { TestApp } from './helpers.js';

let t: TestApp;
let prisma: PrismaClient;
const logs = captureLogs();

beforeAll(async () => {
  let url: string;
  ({ url, prisma } = await makeDatabase('lomi_test_api_logging'));
  t = await makeApp({ databaseUrl: url, logDestination: logs.destination });
});
afterAll(async () => {
  await t.close();
  await prisma.$disconnect();
});

/** The access line is written when the response finishes, which can trail the client by a tick. */
async function linesFor(requestId: string): Promise<Record<string, unknown>[]> {
  for (let i = 0; i < 40; i++) {
    const mine = logs.lines().filter((l) => l.requestId === requestId);
    if (mine.some((l) => l.msg === 'request completed')) return mine;
    await sleep(25);
  }
  return logs.lines().filter((l) => l.requestId === requestId);
}

describe('request id', () => {
  it('puts x-request-id on every response and repeats it in an error body', async () => {
    const res = await t.http.get('/documents/doc-missing');
    expect(res.status).toBe(404);
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.body.requestId).toBe(res.headers['x-request-id']);

    const ok = await t.http.get('/documents');
    expect(ok.status).toBe(200);
    expect(ok.headers['x-request-id']).toBeTruthy();
    expect(ok.body).not.toHaveProperty('requestId');
  });

  it('echoes an incoming sane x-request-id and replaces an unsafe one', async () => {
    const res = await t.http.get('/documents/doc-missing').set('x-request-id', 'client-req.42');
    expect(res.headers['x-request-id']).toBe('client-req.42');
    expect(res.body.requestId).toBe('client-req.42');

    const bad = await t.http.get('/documents').set('x-request-id', 'has spaces & junk');
    expect(bad.headers['x-request-id']).not.toBe('has spaces & junk');
  });
});

describe('log lines', () => {
  it('carry the request id: access line and coded-error line of one request', async () => {
    const res = await t.http.get('/documents/doc-missing?secret=1').set('x-request-id', 'log-req-1');
    expect(res.status).toBe(404);
    const mine = await linesFor('log-req-1');

    const access = mine.find((l) => l.msg === 'request completed');
    expect(access).toMatchObject({
      level: 'info',
      service: 'api',
      method: 'GET',
      path: '/documents/:id',
      statusCode: 404,
      requestId: 'log-req-1',
    });
    expect(typeof access?.durationMs).toBe('number');
    const coded = mine.find((l) => l.msg === 'request failed');
    expect(coded).toMatchObject({ level: 'warn', code: 'document_not_found', statusCode: 404, requestId: 'log-req-1' });
    expect(logs.raw()).not.toContain('secret=1');
  });

  it('give service lines the request id of an upload', async () => {
    const res = await t.http
      .post('/documents')
      .set('x-request-id', 'log-req-2')
      .field('type', 'invoice')
      .attach('file', pdf('ordinary'), { filename: 'a.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(202);
    const mine = await linesFor('log-req-2');
    expect(mine.find((l) => l.msg === 'status changed')).toMatchObject({
      versionId: res.body.data.versionId,
      documentId: res.body.data.documentId,
      version: 1,
      fromStatus: null,
      toStatus: 'queued',
    });
    expect(mine.some((l) => l.msg === 'request completed' && l.statusCode === 202)).toBe(true);
  });

  it('never contain the uploaded file bytes or parsed text', async () => {
    const marker = 'UNIQUE-FILE-MARKER-9f3a';
    const file = pdf(marker);
    const { documentId } = await uploadDocument(t, 'invoice', file);
    await prisma.documentVersion.updateMany({ where: { documentId }, data: { parsedText: 'PARSED-TEXT-MARKER-77c1' } });
    await t.http.get(`/documents/${documentId}`);
    await t.http
      .post(`/documents/${documentId}/versions`)
      .attach('file', pdf(`${marker}-2`), { filename: 'b.pdf', contentType: 'application/pdf' });
    await sleep(100);

    const raw = logs.raw();
    expect(raw).toContain('"msg":"status changed"');
    expect(raw).not.toContain(marker);
    expect(raw).not.toContain(file.toString('base64'));
    expect(raw).not.toContain('PARSED-TEXT-MARKER-77c1');
    expect(raw).not.toContain('%PDF-');
  });

  it('log each superseded version', async () => {
    const { documentId, versionId } = await uploadDocument(t);
    const second = await t.http
      .post(`/documents/${documentId}/versions`)
      .set('x-request-id', 'log-req-3')
      .attach('file', pdf('v2'), { filename: 'b.pdf', contentType: 'application/pdf' });
    expect(second.status).toBe(202);
    const mine = await linesFor('log-req-3');
    expect(mine).toContainEqual(
      expect.objectContaining({ msg: 'status changed', versionId, fromStatus: 'queued', toStatus: 'superseded' }),
    );
  });
});
