import { describe, expect, it } from 'vitest';
import { checkApiTarget } from '../lib/apiTarget.js';

const project = 'lomiv';

describe('api target guard', () => {
  it.each([
    ['0.0.0.0:3011', 'http://localhost:3011'],
    ['0.0.0.0:3011', 'http://127.0.0.1:3011'],
    ['127.0.0.1:3011', 'http://localhost:3011'],
    ['127.0.0.1:3011', 'http://127.0.0.1:3011/'],
    ['[::]:3011', 'http://localhost:3011'],
    ['[::]:3011', 'http://127.0.0.1:3011'],
    ['0.0.0.0:3011\n[::]:3011\n', 'http://localhost:3011'],
  ])('an API_URL on the port the checked project publishes is accepted (%j, %s)', (composePortOutput, apiUrl) => {
    const result = checkApiTarget({ project, composePortOutput, apiUrl });
    expect(result).toMatchObject({ ok: true, port: 3011 });
  });

  it('an unset API_URL is derived from the published port', () => {
    const result = checkApiTarget({ project, composePortOutput: '0.0.0.0:3011\n' });
    expect(result).toEqual({ ok: true, apiUrl: 'http://localhost:3011', port: 3011 });
  });

  it('an API_URL on another port is refused', () => {
    const result = checkApiTarget({ project, composePortOutput: '0.0.0.0:3011', apiUrl: 'http://localhost:3001' });
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining('port 3001') });
    expect(result).toMatchObject({ reason: expect.stringContaining('publishes the API on port 3011') });
    expect(result).toMatchObject({ reason: expect.stringContaining(project) });
  });

  it.each([
    'http://example.com:3011',
    'http://10.0.0.5:3011',
    'http://localhost.evil.com:3011',
    'http://localhost@evil.com:3011',
    'http://user:pw@localhost:3011',
    'ftp://localhost:3011',
    'not a url',
  ])('an API_URL on a non-loopback host is refused (%s)', (apiUrl) => {
    const result = checkApiTarget({ project, composePortOutput: '0.0.0.0:3011', apiUrl });
    expect(result.ok).toBe(false);
  });

  it.each([
    '',
    '\n',
    'no port published',
    '0.0.0.0:',
    '0.0.0.0:0',
    '0.0.0.0:70000',
    'localhost:3011',
    '0.0.0.0:3011\n[::]:3012',
    '0.0.0.0:3011\ngarbage',
  ])('empty or malformed port output is refused (%j)', (composePortOutput) => {
    expect(checkApiTarget({ project, composePortOutput, apiUrl: 'http://localhost:3011' }).ok).toBe(false);
    expect(checkApiTarget({ project, composePortOutput }).ok).toBe(false);
  });
});
