import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const indexHtml = readFileSync(resolve(here, '../index.html'), 'utf8');
const nginxConf = readFileSync(resolve(here, '../../../docker/nginx.conf'), 'utf8');

function inlineScriptBodies(html: string): string[] {
  const bodies: string[] = [];
  for (const match of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attributes = match[1] ?? '';
    if (/\ssrc\s*=/i.test(attributes)) continue;
    bodies.push(match[2] ?? '');
  }
  return bodies;
}

describe('content security policy', () => {
  it('the CSP in docker/nginx.conf allows the inline theme script in index.html', () => {
    const bodies = inlineScriptBodies(indexHtml);
    expect(bodies.length).toBeGreaterThan(0);
    for (const body of bodies) {
      const hash = createHash('sha256').update(body, 'utf8').digest('base64');
      expect(nginxConf).toContain(`'sha256-${hash}'`);
    }
  });
});
