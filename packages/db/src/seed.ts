import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createLogger } from "@lomi/logger";
import { createPrismaClient, type DocumentType } from "./client.js";

interface ManifestEntry {
  id: string;
  type: DocumentType;
  title: string;
  versions: { version: number; file: string; note?: string }[];
}

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function fixturesDir(): string {
  return process.env.FIXTURES_DIR ?? path.resolve(packageRoot, "..", "..", "fixtures");
}

/** Insert-only seed of version 1 of every fixture document. Safe to run repeatedly. */
export async function seed(databaseUrl?: string): Promise<string[]> {
  const dir = fixturesDir();
  const manifest = JSON.parse(await readFile(path.join(dir, "documents.json"), "utf8")) as ManifestEntry[];
  const prisma = createPrismaClient(databaseUrl);
  const lines: string[] = [];
  try {
    for (const doc of manifest) {
      const v1 = doc.versions.find((v) => v.version === 1);
      if (!v1) throw new Error(`${doc.id} has no version 1 in manifest`);
      const bytes = await readFile(path.join(dir, v1.file));
      const sha = createHash("sha256").update(bytes).digest("hex");

      const [docRows, verRows] = await prisma.$transaction([
        prisma.document.createMany({
          data: [{ id: doc.id, type: doc.type, title: doc.title, currentVersion: 1 }],
          skipDuplicates: true,
        }),
        prisma.documentVersion.createMany({
          data: [
            {
              documentId: doc.id,
              version: 1,
              fileName: path.basename(v1.file),
              fileBytes: bytes,
              fileSha256: sha,
              byteSize: bytes.length,
              status: "queued",
              attempt: 0,
            },
          ],
          skipDuplicates: true,
        }),
      ]);
      lines.push(
        `${doc.id}: document ${docRows.count ? "inserted" : "already present"}, version 1 ${verRows.count ? "inserted" : "already present"}`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
  return lines;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const log = createLogger({ name: "migrate", env: process.env });
  seed().then(
    (results) => log.info({ results }, "seed finished"),
    (err: unknown) => {
      log.error({ err }, "seed failed");
      process.exit(1);
    },
  );
}
