import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { createTestDatabase } from "../src/testing.js";
import { createPrismaClient } from "../src/index.js";

let url: string;
let client: Client;

beforeAll(async () => {
  url = await createTestDatabase("lomi_test_migration");
  client = new Client({ connectionString: url });
  await client.connect();
});
afterAll(async () => {
  await client.end();
});

async function rejects(sql: string, params: unknown[] = []): Promise<string> {
  try {
    await client.query(sql, params);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error(`expected rejection: ${sql}`);
}

async function mkVersion(docId: string, version = 1): Promise<string> {
  await client.query(`INSERT INTO documents (id, type, title, current_version) VALUES ($1, 'invoice', 't', 1) ON CONFLICT DO NOTHING`, [docId]);
  const r = await client.query<{ id: string }>(
    `INSERT INTO document_versions (document_id, version, file_name, file_bytes, file_sha256, byte_size)
     VALUES ($1, $2, 'f.pdf', '\\x00', 'abc', 1) RETURNING id`,
    [docId, version],
  );
  return first(r.rows).id;
}

async function mkValue(versionId: string, field: string): Promise<string> {
  const r = await client.query<{ id: string }>(
    `INSERT INTO extracted_values (version_id, field, field_type, value, evidence, evidence_start, evidence_end)
     VALUES ($1, $2, 'string', 'v', 'v', 0, 1) RETURNING id`,
    [versionId, field],
  );
  return first(r.rows).id;
}

describe("migration", () => {
  it("applies on an empty database and the client can query it", async () => {
    const tables = await client.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY 1`,
    );
    expect(tables.rows.map((r) => r.tablename)).toEqual([
      "document_versions",
      "documents",
      "extracted_values",
      "extraction_runs",
      "reviews",
    ]);
    const prisma = createPrismaClient(url);
    try {
      expect(await prisma.document.count()).toBeGreaterThanOrEqual(0);
    } finally {
      await prisma.$disconnect();
    }
  });
});

describe("database rejects invalid rows", () => {
  it("a gap without a reason", async () => {
    const v = await mkVersion("doc-gap");
    const msg = await rejects(
      `INSERT INTO extracted_values (version_id, field, field_type) VALUES ($1, 'f', 'string')`,
      [v],
    );
    expect(msg).toContain("extracted_values_gap_has_reason");
  });

  it("a found value without evidence", async () => {
    const v = await mkVersion("doc-noev");
    const msg = await rejects(
      `INSERT INTO extracted_values (version_id, field, field_type, value) VALUES ($1, 'f', 'string', 'x')`,
      [v],
    );
    expect(msg).toContain("extracted_values_found_has_evidence");
  });

  it("a correction without corrected_value", async () => {
    const v = await mkVersion("doc-corr");
    const val = await mkValue(v, "f");
    const msg = await rejects(`INSERT INTO reviews (value_id, decision) VALUES ($1, 'corrected')`, [val]);
    expect(msg).toContain("reviews_correction_has_value");
  });

  it("duplicate (version_id, field)", async () => {
    const v = await mkVersion("doc-dupfield");
    await mkValue(v, "f");
    const msg = await rejects(
      `INSERT INTO extracted_values (version_id, field, field_type, value, evidence, evidence_start, evidence_end)
       VALUES ($1, 'f', 'string', 'v', 'v', 0, 1)`,
      [v],
    );
    expect(msg).toContain("extracted_values_version_id_field_key");
  });

  it("duplicate (document_id, version)", async () => {
    await mkVersion("doc-dupver");
    const msg = await rejects(
      `INSERT INTO document_versions (document_id, version, file_name, file_bytes, file_sha256, byte_size)
       VALUES ('doc-dupver', 1, 'f.pdf', '\\x00', 'abc', 1)`,
    );
    expect(msg).toContain("document_versions_document_id_version_key");
  });

  it("UPDATE and DELETE on reviews", async () => {
    const v = await mkVersion("doc-append");
    const val = await mkValue(v, "f");
    await client.query(`INSERT INTO reviews (value_id, decision) VALUES ($1, 'approved')`, [val]);
    expect(await rejects(`UPDATE reviews SET note = 'x'`)).toContain("append-only");
    expect(await rejects(`DELETE FROM reviews`)).toContain("append-only");
  });

  it("an approval with a corrected_value", async () => {
    const v = await mkVersion("doc-approval-value");
    const val = await mkValue(v, "f");
    const msg = await rejects(
      `INSERT INTO reviews (value_id, decision, corrected_value) VALUES ($1, 'approved', 'x')`,
      [val],
    );
    expect(msg).toContain("reviews_approval_has_no_value");
  });

  it("a found value whose evidence_end is not after evidence_start", async () => {
    const v = await mkVersion("doc-range-order");
    const msg = await rejects(
      `INSERT INTO extracted_values (version_id, field, field_type, value, evidence, evidence_start, evidence_end)
       VALUES ($1, 'f', 'string', 'v', 'v', 5, 5)`,
      [v],
    );
    expect(msg).toContain("extracted_values_evidence_range_valid");
  });

  it("a found value with a negative evidence_start", async () => {
    const v = await mkVersion("doc-range-negative");
    const msg = await rejects(
      `INSERT INTO extracted_values (version_id, field, field_type, value, evidence, evidence_start, evidence_end)
       VALUES ($1, 'f', 'string', 'v', 'v', -1, 3)`,
      [v],
    );
    expect(msg).toContain("extracted_values_evidence_range_valid");
  });

  it("a failed version without an error_code", async () => {
    const v = await mkVersion("doc-failed");
    const msg = await rejects(`UPDATE document_versions SET status = 'failed' WHERE id = $1`, [v]);
    expect(msg).toContain("document_versions_failed_has_error_code");
  });

  it("an attempt greater than attempt_limit", async () => {
    const v = await mkVersion("doc-attempt-limit");
    const msg = await rejects(
      `UPDATE document_versions SET attempt = attempt_limit + 1 WHERE id = $1`,
      [v],
    );
    expect(msg).toContain("document_versions_attempt_within_limit");
  });

  it("a second run row for the same (version_id, attempt)", async () => {
    const v = await mkVersion("doc-dup-run");
    const insertRun = `INSERT INTO extraction_runs (version_id, attempt, provider, model, prompt_version, started_at)
                       VALUES ($1, 1, 'fake', 'fake', 'p', now())`;
    await client.query(insertRun, [v]);
    const msg = await rejects(insertRun, [v]);
    expect(msg).toContain("extraction_runs_version_id_attempt_key");
  });

  it("a negative attempt", async () => {
    const v = await mkVersion("doc-attempt-negative");
    const msg = await rejects(`UPDATE document_versions SET attempt = -1 WHERE id = $1`, [v]);
    expect(msg).toContain("document_versions_attempt_non_negative");
  });

  it("a version number of zero", async () => {
    await mkVersion("doc-version-zero");
    const msg = await rejects(
      `INSERT INTO document_versions (document_id, version, file_name, file_bytes, file_sha256, byte_size)
       VALUES ('doc-version-zero', 0, 'f.pdf', '\\x00', 'abc', 1)`,
    );
    expect(msg).toContain("document_versions_version_positive");
  });

  it("status extracting without lease_expires_at", async () => {
    const v = await mkVersion("doc-lease");
    const msg = await rejects(`UPDATE document_versions SET status = 'extracting' WHERE id = $1`, [v]);
    expect(msg).toContain("document_versions_extracting_has_lease");
  });
});

function first<T>(rows: T[]): T {
  const row = rows[0];
  if (!row) throw new Error("no row returned");
  return row;
}
