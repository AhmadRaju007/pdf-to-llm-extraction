import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLogger } from '@lomi/logger';
import { parsePdf } from './parse.js';

export const FIXTURE_LABELS = [
  'invoice-001',
  'invoice-001.v2',
  'lease-excerpt-001',
  'market-report-excerpt-001',
] as const;

const here = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(here, '../../..');

async function main(): Promise<void> {
  const log = createLogger({ name: 'snapshot', env: process.env });
  const outDir = resolve(REPO_ROOT, 'packages/core/test/fixtures-text');
  await mkdir(outDir, { recursive: true });
  for (const label of FIXTURE_LABELS) {
    const bytes = new Uint8Array(await readFile(resolve(REPO_ROOT, `fixtures/documents/${label}.pdf`)));
    const { text } = await parsePdf(bytes);
    await writeFile(resolve(outDir, `${label}.txt`), text, 'utf8');
    log.info({ label, chars: text.length }, 'snapshot written');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
