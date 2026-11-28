/**
 * Load test (autocannon) against the docker compose stack. Fake LLM provider only.
 * Start lomiv with THROTTLE_ENABLED=false (the API reads it at boot), then:
 * Run: COMPOSE_PROJECT=lomiv API_URL=http://localhost:3011 pnpm --filter @lomi/scripts load -- --confirm-fake [--uploads 200] [--read-seconds 20]
 * Writes docs/load-results.md. Exit code non-zero when any invariant or assertion fails.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import autocannon from 'autocannon';
import {
  assertFakeProvider,
  compose,
  machineLine,
  project,
  psql,
  repoRoot,
  resolveApiUrl,
  sleep,
  waitForInvariants,
} from './lib/sql.js';

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
const num = (name: string, dflt: number) => {
  const i = argv.indexOf(`--${name}`);
  const n = i >= 0 ? Number(argv[i + 1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : dflt;
};
const UPLOADS = num('uploads', 200);
const READ_SECONDS = num('read-seconds', 20);
const QUIESCE_MS = num('quiesce-seconds', 600) * 1000;

const FIXTURES = [
  { type: 'invoice', file: 'invoice-001.pdf' },
  { type: 'lease', file: 'lease-excerpt-001.pdf' },
  { type: 'market_report', file: 'market-report-excerpt-001.pdf' },
].map((f) => ({ ...f, bytes: readFileSync(resolve(repoRoot, 'fixtures/documents', f.file)) }));
const V2 = readFileSync(resolve(repoRoot, 'fixtures/documents/invoice-001.v2.pdf'));

let apiUrl = '';

// ---- helpers ----------------------------------------------------------------
let boundaryCounter = 0;
function multipart(fields: Record<string, string>, file: { name: string; bytes: Buffer }) {
  const boundary = `----loadtest${Date.now()}${boundaryCounter++}`;
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: application/pdf\r\n\r\n`,
    ),
    file.bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  );
  return { headers: { 'content-type': `multipart/form-data; boundary=${boundary}` }, body: Buffer.concat(parts) };
}

function pct(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return Math.round((sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0) * 10) / 10;
}

interface Stats {
  requests: number;
  rps: number;
  p50: number;
  p95: number;
  p99: number;
  non2xx: number;
  errors: number;
  codes: Record<number, number>;
}

async function fire(opts: autocannon.Options): Promise<Stats> {
  const times: number[] = [];
  const codes: Record<number, number> = {};
  const result = await new Promise<autocannon.Result>((res, rej) => {
    const inst = autocannon(opts, (err, r) => (err ? rej(err) : res(r)));
    inst.on('response', (_c, status, _b, ms) => {
      times.push(ms);
      codes[status] = (codes[status] ?? 0) + 1;
    });
  });
  times.sort((a, b) => a - b);
  return {
    requests: result.requests.total,
    rps: Math.round(result.requests.average),
    p50: pct(times, 50),
    p95: pct(times, 95),
    p99: pct(times, 99),
    non2xx: result.non2xx,
    errors: result.errors + result.timeouts,
    codes,
  };
}

interface Envelope {
  success?: boolean;
  data?: { redis?: string; pending?: number; approved?: number; total?: number } | null;
  code?: string;
}

async function json(path: string, init?: RequestInit): Promise<{ status: number; body: Envelope | null }> {
  const r = await fetch(`${apiUrl}${path}`, init);
  return { status: r.status, body: (await r.json().catch(() => null)) as Envelope | null };
}

interface Row {
  scenario: string;
  stats: Stats | null;
  extra: string;
  invariantsOk: boolean;
  assertsOk: boolean;
}
const rows: Row[] = [];
let overall = true;

function printStats(s: Stats) {
  console.log(
    `  requests=${s.requests} rps=${s.rps} p50=${s.p50}ms p95=${s.p95}ms p99=${s.p99}ms non2xx=${s.non2xx} errors=${s.errors} codes=${JSON.stringify(s.codes)}`,
  );
}

async function finish(scenario: string, stats: Stats | null, extra: string, asserts: [string, boolean][]) {
  if (stats) printStats(stats);
  let assertsOk = true;
  for (const [label, ok] of asserts) {
    console.log(`  ${ok ? 'PASS' : 'FAIL'} ${label}`);
    if (!ok) assertsOk = false;
  }
  const { results, seconds } = await waitForInvariants(QUIESCE_MS);
  for (const r of results) console.log(`  ${r.pass ? 'PASS' : 'FAIL'} invariant ${r.name}${r.pass ? '' : ` (${r.violations})`}`);
  const invariantsOk = results.every((r) => r.pass);
  console.log(`  quiescent after ${seconds.toFixed(1)}s of extra waiting`);
  rows.push({ scenario, stats, extra, invariantsOk, assertsOk });
  if (!invariantsOk || !assertsOk) overall = false;
}

async function drain(timeoutMs = QUIESCE_MS): Promise<number> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const n = Number(await psql("SELECT count(*) FROM document_versions WHERE status IN ('queued','extracting')"));
    if (n === 0) break;
    await sleep(500);
  }
  return (Date.now() - start) / 1000;
}

// ---- scenarios --------------------------------------------------------------
const docIds: string[] = [];

async function uploads() {
  console.log(`\n[1] Uploads: ${UPLOADS} POST /documents at concurrency 20`);
  const requests: autocannon.Request[] = FIXTURES.map((f) => {
    const mp = multipart({ type: f.type, title: `load-${f.type}` }, { name: f.file, bytes: f.bytes });
    return {
      method: 'POST',
      path: '/documents',
      headers: mp.headers,
      body: mp.body,
      onResponse: (status: number, body: string) => {
        if (status === 202) {
          try {
            docIds.push((JSON.parse(body) as { data: { documentId: string } }).data.documentId);
          } catch {
            /* counted by status */
          }
        }
      },
    };
  });
  const t0 = Date.now();
  const stats = await fire({ url: apiUrl, connections: 20, amount: UPLOADS, requests });
  const accepted = docIds.length;
  const drainS = await drain();
  const total = (Date.now() - t0) / 1000;
  console.log(`  accepted=${accepted}, queue drained ${drainS.toFixed(1)}s after the last upload (${total.toFixed(1)}s total)`);
  const extracted = Number(
    await psql(`SELECT count(*) FROM document_versions WHERE status='extracted' AND document_id IN (${sqlList(docIds)})`),
  );
  await finish('1 uploads', stats, `drain ${drainS.toFixed(1)}s after last upload, ${extracted}/${accepted} extracted`, [
    ['all uploads returned 202', stats.non2xx === 0 && accepted === stats.requests],
    ['all uploaded documents extracted', extracted === accepted],
  ]);
}

function sqlList(ids: string[]): string {
  return ids.length === 0 ? "''" : ids.map((i) => `'${i.replace(/'/g, '')}'`).join(',');
}

async function reads() {
  console.log(`\n[2] Reads: GET /documents and /documents/:id for ${READ_SECONDS}s at 50 connections`);
  const sample = docIds.slice(0, 20);
  const requests: autocannon.Request[] = [
    { method: 'GET', path: '/documents' },
    ...sample.map((id) => ({ method: 'GET' as const, path: `/documents/${id}` })),
  ];
  const stats = await fire({ url: apiUrl, connections: 50, duration: READ_SECONDS, requests });
  await finish('2 reads', stats, `${READ_SECONDS}s, 50 connections`, [['no non-2xx', stats.non2xx === 0]]);
}

async function reviews() {
  console.log('\n[3] Reviews: approve every value of the extracted documents, one request per value');
  const ids = (
    await psql(
      `SELECT x.id FROM extracted_values x JOIN document_versions v ON v.id=x.version_id JOIN documents d ON d.id=v.document_id WHERE v.status='extracted' AND v.version=d.current_version AND d.id IN (${sqlList(docIds)})`,
    )
  )
    .split('\n')
    .filter(Boolean);
  let next = 0;
  const stats = await fire({
    url: apiUrl,
    connections: 50,
    amount: ids.length,
    requests: [
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'approved' }),
        setupRequest: (req: autocannon.Request) => ({ ...req, path: `/values/${ids[next++ % ids.length]}/review` }),
      },
    ],
  });
  const reviewCount = Number(await psql(`SELECT count(*) FROM reviews WHERE value_id IN (${sqlList(ids)})`));
  const distinct = Number(await psql(`SELECT count(DISTINCT value_id) FROM reviews WHERE value_id IN (${sqlList(ids)})`));
  let progressAgrees = true;
  const sample = docIds.slice(0, Math.min(docIds.length, 100));
  for (let i = 0; i < sample.length; i += 20) {
    await Promise.all(
      sample.slice(i, i + 20).map(async (id) => {
        const p = (await json(`/documents/${id}/progress`)).body?.data;
        if (!p || p.approved !== p.total || p.pending !== 0 || p.total === 0) progressAgrees = false;
      }),
    );
  }
  await finish('3 reviews', stats, `${ids.length} values approved, ${reviewCount} review rows`, [
    ['every review request returned 201', stats.non2xx === 0 && (stats.codes[201] ?? 0) === ids.length],
    [`reviews (${reviewCount}) == values reviewed (${ids.length})`, reviewCount === ids.length && distinct === ids.length],
    [`progress endpoints agree (${sample.length} docs: approved==total, pending 0)`, progressAgrees],
  ]);
}

async function storm() {
  console.log('\n[4] Version storm: 30 concurrent POST /documents/:id/versions on one document');
  const doc = docIds[0];
  if (!doc) throw new Error('no document available for the version storm');
  const before = Number(await psql(`SELECT max(version) FROM document_versions WHERE document_id='${doc}'`));
  let n = 0;
  const stats = await fire({
    url: apiUrl,
    connections: 30,
    amount: 30,
    requests: [
      {
        method: 'POST',
        path: `/documents/${doc}/versions`,
        setupRequest: (req: autocannon.Request) => {
          // the document is an invoice; vary the trailing bytes so every upload has a distinct hash
          const mp = multipart({}, { name: `storm-${n}.pdf`, bytes: Buffer.concat([V2, Buffer.from(`\n%storm-${n++}\n`)]) });
          return { ...req, headers: mp.headers, body: mp.body };
        },
      },
    ],
  });
  await waitForInvariants(QUIESCE_MS);
  const [cnt, mx, mn, cur] = (
    await psql(
      `SELECT count(*), max(version), min(version), (SELECT current_version FROM documents WHERE id='${doc}') FROM document_versions WHERE document_id='${doc}'`,
    )
  )
    .split('|')
    .map(Number);
  const curStatus = await psql(`SELECT status FROM document_versions WHERE document_id='${doc}' AND version=${cur}`);
  const stuckOlder = Number(
    await psql(
      `SELECT count(*) FROM document_versions WHERE document_id='${doc}' AND version < ${cur} AND status IN ('queued','extracting')`,
    ),
  );
  const accepted = stats.codes[202] ?? 0;
  await finish('4 version storm', stats, `${accepted} accepted, versions ${before} -> ${mx}, current ${cur} (${curStatus})`, [
    [`versions contiguous (1..${mx}, count ${cnt})`, mn === 1 && cnt === mx],
    ['new versions == accepted uploads', mx === before + accepted],
    ['current_version == max version', cur === mx],
    ['current version extracted', curStatus === 'extracted'],
    ['no older version queued/extracting', stuckOlder === 0],
  ]);
}

async function redisDown() {
  console.log('\n[5] Redis down: 50 uploads must return 202 quickly, then drain after redis returns');
  await compose('stop', 'redis');
  const ids: string[] = [];
  try {
    const f = FIXTURES[0];
    if (!f) throw new Error('no fixtures');
    const mp = multipart({ type: f.type, title: 'load-redis-down' }, { name: f.file, bytes: f.bytes });
    const stats = await fire({
      url: apiUrl,
      connections: 10,
      amount: 50,
      requests: [
        {
          method: 'POST',
          path: '/documents',
          headers: mp.headers,
          body: mp.body,
          onResponse: (status: number, body: string) => {
            if (status === 202) ids.push((JSON.parse(body) as { data: { documentId: string } }).data.documentId);
          },
        },
      ],
    });
    let redisState = '';
    for (let i = 0; i < 20 && redisState !== 'down'; i++) {
      redisState = String((await json('/health')).body?.data?.redis);
      if (redisState !== 'down') await sleep(500);
    }
    console.log(`  /health redis = ${redisState}`);
    await compose('start', 'redis');
    docIds.push(...ids);
    const drainS = await drain();
    const extracted = Number(
      await psql(`SELECT count(*) FROM document_versions WHERE status='extracted' AND document_id IN (${sqlList(ids)})`),
    );
    const healthAfter = String((await json('/health')).body?.data?.redis);
    await finish('5 redis down', stats, `p99 ${stats.p99}ms while down, drained ${drainS.toFixed(1)}s after restart, ${extracted}/${ids.length} extracted`, [
      ['all 50 uploads returned 202', (stats.codes[202] ?? 0) === 50 && stats.non2xx === 0],
      [`p99 ${stats.p99}ms < 1000ms`, stats.p99 < 1000],
      ['/health reports redis down', redisState === 'down'],
      [`/health redis recovers (${healthAfter})`, healthAfter === 'ok'],
      ['all drained to extracted', extracted === ids.length],
    ]);
  } finally {
    await compose('start', 'redis').catch(() => undefined);
  }
}

const f = (n: number) => String(n);

function writeReport(machine: string) {
  const lines = [
    '# Load results',
    '',
    `Run: ${new Date().toISOString()} | project \`${project}\` | LLM_PROVIDER=fake`,
    '',
    `Machine: ${machine}`,
    '',
    '| Scenario | Requests | rps | p50 ms | p95 ms | p99 ms | non-2xx | errors | Notes | Invariants |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...rows.map((r) => {
      const s = r.stats;
      const ok = r.invariantsOk && r.assertsOk ? 'PASS' : 'FAIL';
      return `| ${r.scenario} | ${s ? f(s.requests) : '-'} | ${s ? f(s.rps) : '-'} | ${s ? f(s.p50) : '-'} | ${s ? f(s.p95) : '-'} | ${s ? f(s.p99) : '-'} | ${s ? f(s.non2xx) : '-'} | ${s ? f(s.errors) : '-'} | ${r.extra} | ${ok} |`;
    }),
    '',
  ];
  writeFileSync(resolve(repoRoot, 'docs/load-results.md'), lines.join('\n'));
}

async function main() {
  if (!flag('confirm-fake')) {
    console.error('Refusing to run without --confirm-fake (load tests must only run against LLM_PROVIDER=fake).');
    process.exit(2);
  }
  await assertFakeProvider();
  apiUrl = await resolveApiUrl();
  const health = await json('/health');
  if (health.status !== 200) throw new Error(`API not healthy at ${apiUrl}: ${health.status}`);
  const machine = await machineLine();
  console.log(`load: project=${project} api=${apiUrl} provider=fake\n${machine}`);
  try {
    await uploads();
    await reads();
    await reviews();
    await storm();
    await redisDown();
  } finally {
    writeReport(machine);
  }
  console.log(`\n== ${overall ? 'ALL PASS' : 'FAILURES'} == results in docs/load-results.md`);
  process.exit(overall ? 0 : 1);
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
