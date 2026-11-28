import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildInjected } from './adversarial-lib.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const input = resolve(root, 'fixtures/documents/invoice-001.pdf');
const output = resolve(root, 'fixtures/adversarial/invoice-001.injected.pdf');

const bytes = await buildInjected(new Uint8Array(await readFile(input)));
await mkdir(dirname(output), { recursive: true });
await writeFile(output, bytes);
console.log(`wrote ${output} (${bytes.length} bytes)`);
console.log(`sha256 ${createHash('sha256').update(bytes).digest('hex')}`);
