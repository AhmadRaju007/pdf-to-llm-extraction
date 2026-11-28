import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../src/index.js';

/** Collects every line the logger writes, parsed as JSON. */
function capture() {
  const raw: string[] = [];
  const destination = new Writable({
    write(chunk, _enc, done) {
      raw.push(...String(chunk).split('\n').filter((l) => l !== ''));
      done();
    },
  });
  return { destination, raw, lines: () => raw.map((l) => JSON.parse(l) as Record<string, unknown>) };
}

const SECRET = 'sk-ant-api03-SECRET-do-not-log';

describe('redaction', () => {
  it('redacts the API key at the top level of a log line', () => {
    const out = capture();
    const log = createLogger({ name: 'test', env: {}, destination: out.destination });

    log.info({ apiKey: SECRET }, 'config loaded');

    expect(out.raw.join('\n')).not.toContain(SECRET);
    expect(out.lines()[0]).toMatchObject({ msg: 'config loaded', apiKey: '[Redacted]' });
  });

  // Every field name a caller might reasonably use for something that must never be logged,
  // camelCase (code) and snake_case (SQL rows).
  const SENSITIVE_KEYS = [
    'apiKey',
    'api_key',
    'llmApiKey',
    'fileBytes',
    'file_bytes',
    'parsedText',
    'parsed_text',
    'prompt',
    'request',
    'rawResponse',
    'raw_response',
  ];

  it.each(SENSITIVE_KEYS)('redacts %s at the top level and one level down', (key) => {
    const out = capture();
    const log = createLogger({ name: 'test', env: {}, destination: out.destination });

    log.info({ [key]: SECRET, run: { [key]: SECRET }, version: { [key]: SECRET } }, 'line');

    expect(out.raw.join('\n')).not.toContain(SECRET);
    expect(out.lines()[0]).toMatchObject({
      [key]: '[Redacted]',
      run: { [key]: '[Redacted]' },
      version: { [key]: '[Redacted]' },
    });
  });

  it('redacts auth headers on requests and responses but keeps the rest', () => {
    const out = capture();
    const log = createLogger({ name: 'test', env: {}, destination: out.destination });

    log.info(
      {
        req: { headers: { authorization: `Bearer ${SECRET}`, cookie: SECRET, 'x-api-key': SECRET, 'x-request-id': 'r1' } },
        res: { headers: { 'set-cookie': SECRET } },
        headers: { authorization: SECRET },
      },
      'request',
    );

    expect(out.raw.join('\n')).not.toContain(SECRET);
    expect(out.lines()[0]).toMatchObject({
      req: { headers: { authorization: '[Redacted]', cookie: '[Redacted]', 'x-api-key': '[Redacted]', 'x-request-id': 'r1' } },
      res: { headers: { 'set-cookie': '[Redacted]' } },
      headers: { authorization: '[Redacted]' },
    });
  });

  it('keeps the stack and code of an Error and drops sensitive properties on it', () => {
    const out = capture();
    const log = createLogger({ name: 'test', env: {}, destination: out.destination });
    const err = Object.assign(new Error('provider rejected the request'), {
      code: 'llm_permanent',
      rawResponse: SECRET,
      headers: { authorization: SECRET },
    });

    log.error({ err }, 'llm call failed');

    expect(out.raw.join('\n')).not.toContain(SECRET);
    const line = out.lines()[0] as { err: Record<string, unknown> };
    expect(line.err).toMatchObject({
      type: 'Error',
      message: 'provider rejected the request',
      code: 'llm_permanent',
    });
    expect(line.err).not.toHaveProperty('rawResponse');
    expect(line.err).not.toHaveProperty('headers');
    expect(String(line.err.stack)).toContain('provider rejected the request\n    at ');
  });

  it('logs only type, message, stack, code and status of an Error: payloads hung on it never reach the line', () => {
    const out = capture();
    const log = createLogger({ name: 'test', env: {}, destination: out.destination });
    // Shapes real libraries attach: ioredis puts the AUTH command's args (the password) on a reply error,
    // body-parser puts the raw request body on a parse error, SDKs put request/response objects on theirs.
    const err = Object.assign(new Error('WRONGPASS invalid username-password pair'), {
      code: 'WRONGPASS',
      status: 401,
      command: { name: 'auth', args: ['default', SECRET] },
      body: `{"note":"${SECRET}"`,
      response: { data: { text: SECRET } },
    });

    log.warn({ err }, 'redis error');

    expect(out.raw.join('\n')).not.toContain(SECRET);
    const logged = (out.lines()[0] as { err: Record<string, unknown> }).err;
    expect(Object.keys(logged).toSorted()).toEqual(['code', 'message', 'stack', 'status', 'type']);
    expect(logged).toMatchObject({ type: 'Error', code: 'WRONGPASS', status: 401 });
  });

  it('logs a non-Error thrown value under err as a string, not its properties', () => {
    const out = capture();
    const log = createLogger({ name: 'test', env: {}, destination: out.destination });

    log.error({ err: { message: 'boom', payload: SECRET } }, 'odd throw');

    expect(out.raw.join('\n')).not.toContain(SECRET);
    expect(out.lines()[0]).toMatchObject({ err: { type: 'Object', message: 'boom' } });
  });

  it('redacts a key logged as part of a child logger binding', () => {
    const out = capture();
    const log = createLogger({ name: 'test', env: {}, destination: out.destination }).child({ apiKey: SECRET });

    log.info('bound');

    expect(out.raw.join('\n')).not.toContain(SECRET);
  });

  it('leaves ordinary fields untouched', () => {
    const out = capture();
    const log = createLogger({ name: 'test', env: {}, destination: out.destination });

    log.info({ versionId: 'v1', attempt: 2, provider: 'anthropic', durationMs: 812 }, 'llm call');

    expect(out.lines()[0]).toMatchObject({
      service: 'test',
      msg: 'llm call',
      versionId: 'v1',
      attempt: 2,
      provider: 'anthropic',
      durationMs: 812,
    });
  });
});

function levelsWritten(env: Record<string, string | undefined>) {
  const out = capture();
  const log = createLogger({ name: 'test', env, destination: out.destination });
  log.debug('d');
  log.info('i');
  log.warn('w');
  log.error('e');
  return out.lines().map((l) => l.msg);
}

describe('LOG_LEVEL', () => {
  it('defaults to info when LOG_LEVEL is not set', () => {
    expect(levelsWritten({})).toEqual(['i', 'w', 'e']);
  });

  it('honours a valid LOG_LEVEL, in any case', () => {
    expect(levelsWritten({ LOG_LEVEL: 'debug' })).toEqual(['d', 'i', 'w', 'e']);
    expect(levelsWritten({ LOG_LEVEL: 'WARN' })).toEqual(['w', 'e']);
  });

  it('falls back to info and says so when LOG_LEVEL is not a level', () => {
    const out = capture();
    const log = createLogger({ name: 'test', env: { LOG_LEVEL: 'verbose' }, destination: out.destination });
    log.debug('d');
    log.info('i');

    const lines = out.lines();
    expect(lines.map((l) => l.msg)).toEqual(['LOG_LEVEL is not a valid level; using info', 'i']);
    expect(lines[0]).toMatchObject({ level: 'warn', logLevel: 'verbose' });
  });
});
