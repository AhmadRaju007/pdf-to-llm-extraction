import { PrismaClient } from "@prisma/client";

export { Prisma, PrismaClient } from "@prisma/client";
export type {
  Document,
  DocumentVersion,
  ExtractionRun,
  ExtractedValue,
  Review,
} from "@prisma/client";
export {
  DocumentType,
  VersionStatus,
  GapReason,
  ChangeReason,
  ReviewDecision,
} from "@prisma/client";

export function createPrismaClient(url: string | undefined = process.env.DATABASE_URL): PrismaClient {
  if (!url) throw new Error("DATABASE_URL is not set");
  return new PrismaClient({ datasourceUrl: url });
}
