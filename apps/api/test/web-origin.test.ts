import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/common/config.js';
import { makeApp, makeDatabase } from './helpers.js';
import type { TestApp } from './helpers.js';

describe('WEB_ORIGIN parsing', () => {
  it('splits a comma list into trimmed origins', () => {
    expect(
      loadConfig({ WEB_ORIGIN: 'http://localhost:5173, http://127.0.0.1:5173' } as NodeJS.ProcessEnv).webOrigin,
    ).toEqual(['http://localhost:5173', 'http://127.0.0.1:5173']);
  });

  it('allows every origin when unset', () => {
    expect(loadConfig({} as NodeJS.ProcessEnv).webOrigin).toBe(true);
  });
});

describe('docker-compose WEB_ORIGIN', () => {
  it('allows both localhost and 127.0.0.1 on the web port', () => {
    const compose = readFileSync(fileURLToPath(new URL('../../../docker-compose.yml', import.meta.url)), 'utf8');
    const line = compose.split('\n').find((l) => l.trim().startsWith('WEB_ORIGIN:'));
    expect(line?.trim()).toBe('WEB_ORIGIN: http://localhost:${WEB_PORT:-5173},http://127.0.0.1:${WEB_PORT:-5173}');
  });
});

describe('CORS with a WEB_ORIGIN list', () => {
  let t: TestApp;
  beforeAll(async () => {
    const { url } = await makeDatabase('lomi_test_api_cors');
    t = await makeApp({
      databaseUrl: url,
      env: { WEB_ORIGIN: 'http://localhost:5173,http://127.0.0.1:5173' },
    });
  });
  afterAll(async () => {
    await t.close();
  });

  it('allows both listed origins', async () => {
    for (const origin of ['http://localhost:5173', 'http://127.0.0.1:5173']) {
      const res = await t.http.get('/documents').set('Origin', origin);
      expect(res.headers['access-control-allow-origin']).toBe(origin);
    }
  });

  it('does not allow another origin', async () => {
    const res = await t.http.get('/documents').set('Origin', 'http://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('throttle config', () => {
  it('defaults to enabled, 120 calls per 60 s, and ignores invalid numbers', () => {
    const defaults = loadConfig({} as NodeJS.ProcessEnv);
    expect([defaults.throttleEnabled, defaults.throttleLimit, defaults.throttleTtlMs]).toEqual([true, 120, 60000]);
    const custom = loadConfig({ THROTTLE_ENABLED: 'false', THROTTLE_LIMIT: 'x', THROTTLE_TTL_MS: '5' } as NodeJS.ProcessEnv);
    expect([custom.throttleEnabled, custom.throttleLimit, custom.throttleTtlMs]).toEqual([false, 120, 5]);
  });
});

describe('TRUST_PROXY', () => {
  it('is undefined when unset or empty', () => {
    expect(loadConfig({} as NodeJS.ProcessEnv).trustProxy).toBeUndefined();
    expect(loadConfig({ TRUST_PROXY: '' } as NodeJS.ProcessEnv).trustProxy).toBeUndefined();
  });

  it('sets Express "trust proxy" when configured and leaves it off otherwise', async () => {
    const { url, prisma } = await makeDatabase('lomi_test_api_trust_proxy');
    const trusting = await makeApp({ databaseUrl: url, env: { TRUST_PROXY: 'uniquelocal' } });
    const plain = await makeApp({ databaseUrl: url });
    try {
      const express = (app: TestApp) =>
        app.app.getHttpAdapter().getInstance() as { get(key: string): unknown };
      expect(express(trusting).get('trust proxy')).toBeTruthy();
      expect(express(plain).get('trust proxy')).toBe(false);
    } finally {
      await trusting.close();
      await plain.close();
      await prisma.$disconnect();
    }
  });
});
