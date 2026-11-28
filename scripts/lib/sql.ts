/** Shared helpers for load.ts: psql/redis via docker compose, invariants from lib/invariants.sql. */
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { checkApiTarget } from './apiTarget.js';

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
export const repoRoot = resolve(here, '..', '..');

export const project = process.env.COMPOSE_PROJECT ?? 'lomiv';

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function compose(...args: string[]): Promise<string> {
  const { stdout } = await run('docker', ['compose', '-p', project, ...args], {
    cwd: repoRoot,
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout.trim();
}

export function psql(sql: string): Promise<string> {
  return compose('exec', '-T', 'postgres', 'psql', '-U', 'lomi', '-d', 'lomi', '-At', '-c', sql);
}

export interface InvariantResult {
  name: string;
  violations: number;
  pass: boolean;
}

const INVARIANTS: { name: string; sql: string }[] = readFileSync(resolve(here, 'invariants.sql'), 'utf8')
  .split('\n')
  .filter((l) => l.trim() !== '')
  .map((l) => {
    const i = l.indexOf('|');
    return { name: l.slice(0, i), sql: l.slice(i + 1) };
  });

export async function checkInvariants(): Promise<InvariantResult[]> {
  const out: InvariantResult[] = [];
  for (const inv of INVARIANTS) {
    const violations = Number(await psql(inv.sql));
    out.push({ name: inv.name, violations, pass: violations === 0 });
  }
  return out;
}

/** Polls until every invariant passes (quiescence) or the timeout elapses. */
export async function waitForInvariants(timeoutMs: number): Promise<{ results: InvariantResult[]; seconds: number }> {
  const start = Date.now();
  for (;;) {
    const results = await checkInvariants();
    if (results.every((r) => r.pass) || Date.now() - start > timeoutMs) {
      return { results, seconds: (Date.now() - start) / 1000 };
    }
    await sleep(1000);
  }
}

export async function assertFakeProvider(): Promise<void> {
  const v = await compose('exec', '-T', 'worker', 'printenv', 'LLM_PROVIDER').catch(() => '');
  if (v !== 'fake') {
    throw new Error(`Refusing to run: worker LLM_PROVIDER is "${v}", not "fake". Never load test a real provider.`);
  }
}

/** Returns the API URL to send traffic to, refusing unless it is the API of the project whose worker was checked. */
export async function resolveApiUrl(): Promise<string> {
  const composePortOutput = await compose('port', 'api', '3001').catch(() => '');
  const check = checkApiTarget({ project, composePortOutput, apiUrl: process.env.API_URL });
  if (!check.ok) throw new Error(check.reason);
  return check.apiUrl;
}

export async function machineLine(): Promise<string> {
  const sh = async (cmd: string, args: string[]) => run(cmd, args).then((r) => r.stdout.trim()).catch(() => 'unknown');
  const cpu = await sh('sysctl', ['-n', 'machdep.cpu.brand_string']);
  const ncpu = await sh('sysctl', ['-n', 'hw.ncpu']);
  const mem = Number(await sh('docker', ['info', '--format', '{{.MemTotal}}']));
  const gib = Number.isFinite(mem) ? `${(mem / 1024 ** 3).toFixed(1)} GiB` : 'unknown';
  return `${cpu}, ${ncpu} logical CPUs, Docker memory ${gib}`;
}
