import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createTestDatabase } from "../src/testing.js";
import { createPrismaClient, sweepExpiredLeases, type PrismaClient } from "../src/index.js";

let prisma: PrismaClient;

beforeAll(async () => {
  prisma = createPrismaClient(await createTestDatabase("lomi_test_sweep"));
});
afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await prisma.$executeRaw`TRUNCATE documents, document_versions, extraction_runs CASCADE`;
  await prisma.document.create({ data: { id: "doc-1", type: "invoice", title: "t", currentVersion: 4 } });
});

async function version(n: number, data: { status: "queued" | "extracting" | "extracted"; attempt: number; leaseSeconds?: number; attemptLimit?: number }) {
  const v = await prisma.documentVersion.create({
    data: {
      documentId: "doc-1",
      version: n,
      fileName: "f.pdf",
      fileBytes: Buffer.from("x"),
      fileSha256: "x",
      byteSize: 1,
      status: data.status,
      attempt: data.attempt,
      attemptLimit: data.attemptLimit ?? 3,
      // placeholder to satisfy the extracting-has-lease CHECK; set from the DB clock below
      leaseExpiresAt: data.leaseSeconds !== undefined ? new Date() : null,
    },
  });
  if (data.leaseSeconds !== undefined) {
    // database clock, like the worker
    await prisma.$executeRaw`UPDATE document_versions SET lease_expires_at = now() + make_interval(secs => ${data.leaseSeconds}) WHERE id = ${v.id}::uuid`;
  }
  if (data.attempt > 0) {
    await prisma.extractionRun.create({
      data: { versionId: v.id, attempt: data.attempt, provider: "fake", model: "fake", promptVersion: "p1", startedAt: new Date() },
    });
  }
  return v.id;
}

it("requeues an expired lease under the limit, fails one at the limit, leaves live leases and other states alone", async () => {
  const expired = await version(1, { status: "extracting", attempt: 1, leaseSeconds: -1 });
  const exhausted = await version(2, { status: "extracting", attempt: 3, leaseSeconds: -1 });
  const live = await version(3, { status: "extracting", attempt: 1, leaseSeconds: 30 });
  const queued = await version(4, { status: "queued", attempt: 0 });

  const swept = await sweepExpiredLeases(prisma);
  expect(swept.map((s) => [s.id, s.status]).toSorted()).toEqual(
    [
      [expired, "queued"],
      [exhausted, "failed"],
    ].toSorted(),
  );

  const rows = await prisma.documentVersion.findMany();
  const byId = new Map(rows.map((r) => [r.id, r]));
  expect(byId.get(expired)).toMatchObject({ status: "queued", attempt: 1, leaseExpiresAt: null, errorCode: "lease_expired" });
  expect(byId.get(exhausted)).toMatchObject({ status: "failed", attempt: 3, leaseExpiresAt: null, errorCode: "attempts_exhausted" });
  expect(byId.get(live)).toMatchObject({ status: "extracting", attempt: 1 });
  expect(byId.get(queued)).toMatchObject({ status: "queued", attempt: 0 });

  // the lost attempts' runs are closed, the live one is not
  const runs = await prisma.extractionRun.findMany();
  const run = (id: string) => runs.find((r) => r.versionId === id);
  expect(run(expired)).toMatchObject({ errorCode: "lease_expired" });
  expect(run(expired)?.finishedAt).not.toBeNull();
  expect(run(expired)?.durationMs).not.toBeNull();
  expect(run(exhausted)?.durationMs).not.toBeNull();
  expect(run(exhausted)).toMatchObject({ errorCode: "lease_expired" });
  expect(run(live)?.finishedAt).toBeNull();

  // idempotent
  expect(await sweepExpiredLeases(prisma)).toEqual([]);
});

it("a retried version gets a fresh budget through attempt_limit", async () => {
  const id = await version(1, { status: "extracting", attempt: 3, attemptLimit: 6, leaseSeconds: -1 });
  const swept = await sweepExpiredLeases(prisma);
  expect(swept).toEqual([{ id, documentId: "doc-1", attempt: 3, status: "queued", fromStatus: "extracting" }]);
});

it("a queued version with no attempts left becomes failed/attempts_exhausted, attempt unchanged; one with budget is untouched", async () => {
  const stuck = await version(1, { status: "queued", attempt: 3, attemptLimit: 3 });
  const fine = await version(2, { status: "queued", attempt: 1, attemptLimit: 3 });

  const swept = await sweepExpiredLeases(prisma);
  expect(swept).toEqual([{ id: stuck, documentId: "doc-1", attempt: 3, status: "failed", fromStatus: "queued" }]);

  const rows = await prisma.documentVersion.findMany();
  const byId = new Map(rows.map((r) => [r.id, r]));
  expect(byId.get(stuck)).toMatchObject({ status: "failed", attempt: 3, attemptLimit: 3, errorCode: "attempts_exhausted", leaseExpiresAt: null });
  expect(byId.get(stuck)?.errorMessage).toContain("Retry");
  expect(byId.get(fine)).toMatchObject({ status: "queued", attempt: 1, attemptLimit: 3 });
  expect(await sweepExpiredLeases(prisma)).toEqual([]);
});

it("two concurrent sweeps never double-process a row", async () => {
  for (let n = 1; n <= 4; n++) await version(n, { status: "extracting", attempt: 1, leaseSeconds: -1 });
  const [a, b] = await Promise.all([sweepExpiredLeases(prisma), sweepExpiredLeases(prisma)]);
  expect(a.length + b.length).toBe(4);
  expect(new Set([...a, ...b].map((s) => s.id)).size).toBe(4);
});
