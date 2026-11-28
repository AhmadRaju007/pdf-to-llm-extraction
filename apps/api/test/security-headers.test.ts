import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, makeDatabase } from './helpers.js';
import type { TestApp } from './helpers.js';

describe('security headers', () => {
  let t: TestApp;
  beforeAll(async () => {
    const { url } = await makeDatabase('lomi_test_api_helmet');
    t = await makeApp({ databaseUrl: url, env: { WEB_ORIGIN: 'http://localhost:5173' } });
  });
  afterAll(async () => {
    await t.close();
  });

  it('GET /health sends nosniff and no x-powered-by', async () => {
    const res = await t.http.get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('a cross-origin GET from the web origin stays readable', async () => {
    const res = await t.http.get('/health').set('origin', 'http://localhost:5173');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
  });
});
