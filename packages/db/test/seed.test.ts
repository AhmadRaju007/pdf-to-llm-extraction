import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { beforeAll, expect, it } from "vitest";
import { createTestDatabase } from "../src/testing.js";
import { createPrismaClient } from "../src/index.js";
import { fixturesDir, seed } from "../src/seed.js";

let url: string;
beforeAll(async () => {
  url = await createTestDatabase("lomi_test_seed");
});

it("seeds version 1 of each document, twice, without changes", async () => {
  await seed(url);
  const prisma = createPrismaClient(url);
  try {
    const first = await prisma.documentVersion.findMany({ orderBy: { documentId: "asc" } });
    await seed(url);
    const second = await prisma.documentVersion.findMany({ orderBy: { documentId: "asc" } });
    expect(second.map((v) => v.id)).toEqual(first.map((v) => v.id));

    const docs = await prisma.document.findMany({ orderBy: { id: "asc" } });
    expect(docs.map((d) => d.id)).toEqual(["doc-invoice-001", "doc-lease-001", "doc-report-001"]);
    expect(docs.every((d) => d.currentVersion === 1)).toBe(true);

    expect(second).toHaveLength(3);
    for (const v of second) {
      expect(v.version).toBe(1);
      expect(v.status).toBe("queued");
      expect(v.attempt).toBe(0);
      const onDisk = await readFile(path.join(fixturesDir(), "documents", v.fileName));
      expect(v.fileSha256).toBe(createHash("sha256").update(onDisk).digest("hex"));
      expect(v.byteSize).toBe(onDisk.length);
      expect(Buffer.compare(Buffer.from(v.fileBytes), onDisk)).toBe(0);
    }
  } finally {
    await prisma.$disconnect();
  }
});
