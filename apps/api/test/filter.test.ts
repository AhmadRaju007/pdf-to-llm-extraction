import 'reflect-metadata';
import { ERROR_MESSAGES } from '@lomi/core';
import { Controller, Get } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { createLogger } from '@lomi/logger';
import { Test } from '@nestjs/testing';
import { Writable } from 'node:stream';
import supertest from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { configureApp } from '../src/app.js';
import { CommonModule } from '../src/common/common.module.js';
import { ErrorStats } from '../src/common/error-stats.js';
import { ROOT_LOGGER } from '../src/logging/app-logger.js';

@Controller('boom')
class BoomController {
  @Get()
  boom(): never {
    throw new Error('secret: password=hunter2 at /srv/internal/db.ts');
  }
}

let app: INestApplication;
let stats: ErrorStats;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [CommonModule],
    controllers: [BoomController],
  })
    .overrideProvider(ROOT_LOGGER)
    .useValue(createLogger({ name: 'api', env: {}, destination: new Writable({ write: (_c, _e, done) => done() }) }))
    .compile();
  app = moduleRef.createNestApplication({ bufferLogs: true });
  configureApp(app);
  await app.init();
  stats = app.get(ErrorStats);
});
afterAll(async () => {
  await app.close();
});

it('answers an unexpected error with internal_error, a generic message and the request id', async () => {
  const before = stats.internalErrors;
  const res = await supertest(app.getHttpServer()).get('/boom').set('x-request-id', 'req-abc-123');
  expect(res.status).toBe(500);
  expect(res.headers['x-request-id']).toBe('req-abc-123');
  expect(res.body).toEqual({
    success: false,
    data: null,
    message: ERROR_MESSAGES.internal_error,
    code: 'internal_error',
    requestId: 'req-abc-123',
  });
  expect(JSON.stringify(res.body)).not.toContain('hunter2');
  expect(stats.internalErrors).toBe(before + 1);
});

it('makes a request id when none is sent', async () => {
  const res = await supertest(app.getHttpServer()).get('/boom');
  expect(res.status).toBe(500);
  expect(res.body.requestId).toMatch(/^[0-9a-f-]{36}$/);
  expect(res.headers['x-request-id']).toBe(res.body.requestId);
});

it('maps an unknown route to route_not_found without counting an internal error', async () => {
  const before = stats.internalErrors;
  const res = await supertest(app.getHttpServer()).get('/nope');
  expect(res.status).toBe(404);
  expect(res.body.code).toBe('route_not_found');
  expect(stats.internalErrors).toBe(before);
});
