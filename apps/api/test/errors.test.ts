import { ERROR_MESSAGES } from '@lomi/core';
import type { PrismaClient } from '@lomi/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ErrorStats } from '../src/common/error-stats.js';
import {
  makeApp,
  makeDatabase,
  markExtracted,
  pdf,
  setExtracting,
  uploadDocument,
  uploadVersion,
} from './helpers.js';
import type { TestApp } from './helpers.js';

let t: TestApp;
let prisma: PrismaClient;
let dbUrl: string;
let stats: ErrorStats;

const MISSING_UUID = '00000000-0000-4000-8000-000000000000';

beforeAll(async () => {
  ({ url: dbUrl, prisma } = await makeDatabase('lomi_test_api'));
  t = await makeApp({ databaseUrl: dbUrl });
  stats = t.app.get(ErrorStats);
});
afterAll(async () => {
  await t.close();
  await prisma.$disconnect();
});

function expectError(res: { status: number; body: Record<string, unknown> }, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(res.body.success).toBe(false);
  expect(res.body.data).toBeNull();
  expect(res.body.code).toBe(code);
  expect(typeof res.body.message).toBe('string');
  expect(Object.keys(res.body).toSorted()).toEqual(['code', 'data', 'message', 'requestId', 'success']);
}

describe('validation_failed (400)', () => {
  it('rejects an unknown document type', async () => {
    const res = await t.http
      .post('/documents')
      .field('type', 'receipt')
      .attach('file', pdf(), { filename: 'a.pdf', contentType: 'application/pdf' });
    expectError(res, 400, 'validation_failed');
    expect(res.body.message).toBe('The "type" field is not valid. Choose one of: invoice, lease, market_report.');
  });

  it('rejects an upload without a file', async () => {
    const res = await t.http.post('/documents').field('type', 'invoice');
    expectError(res, 400, 'validation_failed');
    expect(res.body.message).toBe('No file was sent. Attach a PDF in the "file" field and try again.');
  });

  it('rejects a malformed JSON body', async () => {
    const res = await t.http
      .post(`/values/${MISSING_UUID}/review`)
      .set('content-type', 'application/json')
      .send('{"decision": "approved",');
    expectError(res, 400, 'validation_failed');
    expect(res.body.message).toBe(
      'The request body is not valid JSON. Send a well-formed JSON body and try again.',
    );
  });

  it('rejects a review with an unknown decision', async () => {
    const res = await t.http.post(`/values/${MISSING_UUID}/review`).send({ decision: 'maybe' });
    expectError(res, 400, 'validation_failed');
    expect(res.body.message).toBe(ERROR_MESSAGES.validation_failed);
  });

  it('rejects a bad ?version', async () => {
    const { documentId } = await uploadDocument(t);
    const res = await t.http.get(`/documents/${documentId}?version=abc`);
    expectError(res, 400, 'validation_failed');
    expect(res.body.message).toBe('The version must be a positive whole number, for example ?version=2.');
    expectError(await t.http.get(`/documents/${documentId}?version=0`), 400, 'validation_failed');
  });
});

describe('invalid_file (400)', () => {
  it('rejects bytes that are not a PDF', async () => {
    const res = await t.http
      .post('/documents')
      .field('type', 'invoice')
      .attach('file', Buffer.from('just some text, not a pdf'), { filename: 'a.pdf', contentType: 'application/pdf' });
    expectError(res, 400, 'invalid_file');
    expect(res.body.message).toBe(
      'The uploaded file is not a PDF (it does not start with "%PDF-"). Upload a valid PDF file.',
    );
  });

  it('gives an empty file its own message', async () => {
    const res = await t.http
      .post('/documents')
      .field('type', 'invoice')
      .attach('file', Buffer.alloc(0), { filename: 'empty.pdf', contentType: 'application/pdf' });
    expectError(res, 400, 'invalid_file');
    expect(res.body.message).toBe('The uploaded file is empty (0 bytes). Upload the PDF again.');
  });

  it('keeps a non-ASCII filename as UTF-8', async () => {
    const name = 'facture-été-№1.pdf';
    const { documentId } = await uploadDocument(t, 'invoice', pdf(), name);
    const res = await t.http.get(`/documents/${documentId}`);
    expect(res.body.data.title).toBe(name);
  });

  it('rejects a non-PDF new version and creates nothing', async () => {
    const { documentId } = await uploadDocument(t);
    const res = await t.http
      .post(`/documents/${documentId}/versions`)
      .attach('file', Buffer.from('nope'), { filename: 'a.pdf' });
    expectError(res, 400, 'invalid_file');
    expect(await prisma.documentVersion.count({ where: { documentId } })).toBe(1);
  });
});

describe('file_too_large (413)', () => {
  it('rejects a file just over the limit', async () => {
    const small = await makeApp({ databaseUrl: dbUrl, env: { MAX_UPLOAD_BYTES: '1024' } });
    try {
      const over = Buffer.concat([pdf(), Buffer.alloc(1024)]);
      const res = await small.http
        .post('/documents')
        .field('type', 'invoice')
        .attach('file', over, { filename: 'big.pdf', contentType: 'application/pdf' });
      expectError(res, 413, 'file_too_large');
      expect(res.body.message).toBe('The uploaded file is larger than 1 KB. Upload a smaller PDF.');

      const exactly = Buffer.concat([pdf(), Buffer.alloc(1024 - pdf().length)]);
      expect(exactly.length).toBe(1024);
      const ok = await small.http
        .post('/documents')
        .field('type', 'invoice')
        .attach('file', exactly, { filename: 'edge.pdf', contentType: 'application/pdf' });
      expect(ok.status).toBe(202);
    } finally {
      await small.close();
    }
  });
});

describe('document_not_found (404)', () => {
  const message = ERROR_MESSAGES.document_not_found;

  it('on GET /documents/:id', async () => {
    const res = await t.http.get('/documents/doc-missing');
    expectError(res, 404, 'document_not_found');
    expect(res.body.message).toBe(message);
  });

  it('on POST /documents/:id/versions', async () => {
    const res = await uploadVersion(t, 'doc-missing');
    expectError(res, 404, 'document_not_found');
    expect(res.body.message).toBe(message);
  });

  it('on POST /documents/:id/retry', async () => {
    const res = await t.http.post('/documents/doc-missing/retry');
    expectError(res, 404, 'document_not_found');
    expect(res.body.message).toBe(message);
  });

  it('on GET /documents/:id/progress', async () => {
    const res = await t.http.get('/documents/doc-missing/progress');
    expectError(res, 404, 'document_not_found');
    expect(res.body.message).toBe(message);
  });
});

describe('version_not_found (404)', () => {
  it('on GET /documents/:id?version=99', async () => {
    const { documentId } = await uploadDocument(t);
    const res = await t.http.get(`/documents/${documentId}?version=99`);
    expectError(res, 404, 'version_not_found');
    expect(res.body.message).toBe('This document has no version 99. Pick one of its versions (1 to 1).');
  });
});

describe('value_not_found (404)', () => {
  it('for an id that does not exist', async () => {
    const res = await t.http.post(`/values/${MISSING_UUID}/review`).send({ decision: 'approved' });
    expectError(res, 404, 'value_not_found');
    expect(res.body.message).toBe(ERROR_MESSAGES.value_not_found);
  });

  it('for an id that is not even a uuid', async () => {
    const res = await t.http.post('/values/not-a-uuid/review').send({ decision: 'approved' });
    expectError(res, 404, 'value_not_found');
    expect(res.body.message).toBe(ERROR_MESSAGES.value_not_found);
  });
});

describe('review conflicts (409)', () => {
  it('version_not_current: reviewing a v1 value after v2 exists', async () => {
    const { documentId, versionId } = await uploadDocument(t);
    const ids = await markExtracted(prisma, versionId, 'Invoice INV-1', [
      { field: 'invoice_number', fieldType: 'string', value: 'INV-1', start: 8 },
    ]);
    expect((await uploadVersion(t, documentId)).status).toBe(202);

    const res = await t.http.post(`/values/${ids.invoice_number}/review`).send({ decision: 'approved' });
    expectError(res, 409, 'version_not_current');
    expect(res.body.message).toBe(
      'This document has a newer version (v2). Reviews can only be added to the current version.',
    );
    expect(await prisma.review.count()).toBe(0);
  });

  it('version_not_extracted: reviewing while the current version is not extracted', async () => {
    const { documentId, versionId } = await uploadDocument(t);
    const ids = await markExtracted(prisma, versionId, 'Invoice INV-2', [
      { field: 'invoice_number', fieldType: 'string', value: 'INV-2', start: 8 },
    ]);
    await prisma.documentVersion.update({ where: { id: versionId }, data: { status: 'queued' } });
    const res = await t.http.post(`/values/${ids.invoice_number}/review`).send({ decision: 'approved' });
    expectError(res, 409, 'version_not_extracted');
    expect(res.body.message).toBe(
      'This version has not finished extracting (status: queued). Wait for extraction to complete, then try again.',
    );
    expect(documentId).toBeTruthy();
  });

  it('retry_not_allowed: retrying an extracted version', async () => {
    const { documentId, versionId } = await uploadDocument(t);
    await markExtracted(prisma, versionId, 'text', []);
    const res = await t.http.post(`/documents/${documentId}/retry`);
    expectError(res, 409, 'retry_not_allowed');
    expect(res.body.message).toBe(
      'This version already extracted successfully (status: extracted). Only failed versions can be retried.',
    );
  });

  it('retry_not_allowed: retrying an extracting version whose lease is still valid', async () => {
    const { documentId, versionId } = await uploadDocument(t);
    await setExtracting(prisma, versionId, 1, false);
    const res = await t.http.post(`/documents/${documentId}/retry`);
    expectError(res, 409, 'retry_not_allowed');
    expect(res.body.message).toBe(
      'This version is being extracted right now. It can be retried if the worker stops responding.',
    );
  });

  it('retry_not_allowed: a double retry gives exactly one 202 and one 409', async () => {
    const { documentId, versionId } = await uploadDocument(t);
    await prisma.documentVersion.update({
      where: { id: versionId },
      data: { status: 'failed', attempt: 3, errorCode: 'attempts_exhausted', errorMessage: 'gave up' },
    });
    const [a, b] = await Promise.all([
      t.http.post(`/documents/${documentId}/retry`),
      t.http.post(`/documents/${documentId}/retry`),
    ]);
    const statuses = [a.status, b.status].toSorted();
    expect(statuses).toEqual([202, 409]);
    const loser = a.status === 409 ? a : b;
    expectError(loser, 409, 'retry_not_allowed');
    expect(loser.body.message).toBe('This version is already queued for extraction. Wait for it to finish.');
  });
});

async function extractedValue(fieldType: string, field: string, value: string): Promise<string> {
  const { versionId } = await uploadDocument(t);
  const ids = await markExtracted(prisma, versionId, value, [{ field, fieldType, value }]);
  return ids[field] as string;
}

describe('correction errors', () => {
  it('correction_value_required (400): corrected without a value', async () => {
    const id = await extractedValue('date', 'issue_date', '2025-01-05');
    for (const body of [{ decision: 'corrected' }, { decision: 'corrected', correctedValue: '   ' }]) {
      const res = await t.http.post(`/values/${id}/review`).send(body);
      expectError(res, 400, 'correction_value_required');
      expect(res.body.message).toBe(ERROR_MESSAGES.correction_value_required);
    }
  });

  it('correction_value_invalid (422): a date that is not a date', async () => {
    const id = await extractedValue('date', 'issue_date', '2025-01-05');
    const res = await t.http.post(`/values/${id}/review`).send({ decision: 'corrected', correctedValue: 'next tuesday' });
    expectError(res, 422, 'correction_value_invalid');
    expect(res.body.message).toBe('Enter a date as YYYY-MM-DD.');
    expect(await prisma.review.count({ where: { valueId: id } })).toBe(0);
  });

  it('correction_value_invalid (422): money with three decimals', async () => {
    const id = await extractedValue('money', 'total_amount', '100.00');
    const res = await t.http.post(`/values/${id}/review`).send({ decision: 'corrected', correctedValue: '10.123' });
    expectError(res, 422, 'correction_value_invalid');
    expect(res.body.message).toBe('Enter an amount like 1250.00 (digits with up to two decimals).');
  });
});

describe('database_unavailable (503)', () => {
  it('answers 503 with a plain message and no stack when Postgres is unreachable', async () => {
    const down = await makeApp({ databaseUrl: 'postgresql://lomi:lomi@localhost:1/nothing' });
    try {
      const downStats = down.app.get(ErrorStats);
      const requests = [
        await down.http.get('/documents'),
        await down.http.get('/documents/doc-x'),
        await down.http.get('/health'),
        await down.http
          .post('/documents')
          .field('type', 'invoice')
          .attach('file', pdf(), { filename: 'a.pdf', contentType: 'application/pdf' }),
      ];
      for (const res of requests) {
        expectError(res, 503, 'database_unavailable');
        expect(res.body.message).toBe(ERROR_MESSAGES.database_unavailable);
        const text = JSON.stringify(res.body);
        expect(text).not.toMatch(/prisma|stack|ECONNREFUSED|localhost|\bat \w/i);
      }
      expect(downStats.internalErrors).toBe(0);
    } finally {
      await down.close();
    }
  });
});

describe('rate_limited (429)', () => {
  const review = (app: TestApp) => app.http.post(`/values/${MISSING_UUID}/review`).send({ decision: 'maybe' });

  it('answers the call over the limit with the envelope and Retry-After', async () => {
    const { url } = await makeDatabase('lomi_test_api_throttle');
    const limited = await makeApp({ databaseUrl: url, env: { THROTTLE_LIMIT: '3', THROTTLE_TTL_MS: '60000' } });
    try {
      for (let call = 0; call < 3; call++) expect((await review(limited)).status).toBe(400);
      const res = await review(limited);
      expectError(res, 429, 'rate_limited');
      expect(res.body.message).toBe(ERROR_MESSAGES.rate_limited);
      expect(typeof res.body.requestId).toBe('string');
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      expect(limited.app.get(ErrorStats).internalErrors).toBe(0);
    } finally {
      await limited.close();
    }
  });

  it('never throttles reads or retry under the low limit', async () => {
    const { url } = await makeDatabase('lomi_test_api_throttle_reads');
    const limited = await makeApp({ databaseUrl: url, env: { THROTTLE_LIMIT: '3' } });
    try {
      for (let call = 0; call < 10; call++) expect((await limited.http.get('/documents')).status).toBe(200);
      for (let call = 0; call < 10; call++) {
        const res = await limited.http.post(`/documents/${MISSING_UUID}/retry`);
        expect(res.status).toBe(404);
      }
    } finally {
      await limited.close();
    }
  });

  it('lets every call through when THROTTLE_ENABLED is false', async () => {
    const { url } = await makeDatabase('lomi_test_api_throttle_off');
    const open = await makeApp({ databaseUrl: url, env: { THROTTLE_LIMIT: '3', THROTTLE_ENABLED: 'false' } });
    try {
      for (let call = 0; call < 10; call++) expect((await review(open)).status).toBe(400);
    } finally {
      await open.close();
    }
  });
});

describe('route_not_found (404)', () => {
  it('answers unknown routes with the envelope', async () => {
    const res = await t.http.get('/nothing/here');
    expectError(res, 404, 'route_not_found');
    expect(res.body.message).toBe(ERROR_MESSAGES.route_not_found);
    expectError(await t.http.delete('/documents'), 404, 'route_not_found');
  });
});

describe('internal_error', () => {
  it('was never answered in any known scenario above', () => {
    expect(stats.internalErrors).toBe(0);
  });
});
