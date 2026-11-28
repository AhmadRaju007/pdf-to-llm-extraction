-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "document_type" AS ENUM ('invoice', 'lease', 'market_report');

-- CreateEnum
CREATE TYPE "version_status" AS ENUM ('queued', 'extracting', 'extracted', 'failed', 'superseded');

-- CreateEnum
CREATE TYPE "gap_reason" AS ENUM ('not_found', 'evidence_not_in_text', 'evidence_too_short', 'value_not_in_evidence', 'value_unparseable', 'missing_in_output');

-- CreateEnum
CREATE TYPE "change_reason" AS ENUM ('value_changed', 'evidence_changed', 'became_gap', 'new_field');

-- CreateEnum
CREATE TYPE "review_decision" AS ENUM ('approved', 'corrected');

-- CreateTable
CREATE TABLE "documents" (
    "id" TEXT NOT NULL,
    "type" "document_type" NOT NULL,
    "title" TEXT NOT NULL,
    "current_version" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "document_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_bytes" BYTEA NOT NULL,
    "file_sha256" TEXT NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "parsed_text" TEXT,
    "parser" TEXT,
    "warnings" JSONB NOT NULL DEFAULT '[]',
    "status" "version_status" NOT NULL DEFAULT 'queued',
    "attempt" INTEGER NOT NULL DEFAULT 0,
    "lease_expires_at" TIMESTAMPTZ(6),
    "error_code" TEXT,
    "error_message" TEXT,
    "extracted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "extraction_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "version_id" UUID NOT NULL,
    "attempt" INTEGER NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "prompt_version" TEXT NOT NULL,
    "request" JSONB,
    "raw_response" JSONB,
    "error_code" TEXT,
    "error_message" TEXT,
    "started_at" TIMESTAMPTZ(6) NOT NULL,
    "finished_at" TIMESTAMPTZ(6),
    "duration_ms" INTEGER,

    CONSTRAINT "extraction_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "extracted_values" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "version_id" UUID NOT NULL,
    "field" TEXT NOT NULL,
    "field_type" TEXT NOT NULL,
    "value" TEXT,
    "raw_value" TEXT,
    "evidence" TEXT,
    "evidence_start" INTEGER,
    "evidence_end" INTEGER,
    "gap_reason_code" "gap_reason",
    "gap_reason" TEXT,
    "rejected_evidence" TEXT,
    "previous_value_id" UUID,
    "change_reason" "change_reason",
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "extracted_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "seq" BIGSERIAL NOT NULL,
    "value_id" UUID NOT NULL,
    "decision" "review_decision" NOT NULL,
    "corrected_value" TEXT,
    "note" TEXT,
    "carried_from_review_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "document_versions_status_lease_expires_at_idx" ON "document_versions"("status", "lease_expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_document_id_version_key" ON "document_versions"("document_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "extraction_runs_version_id_attempt_key" ON "extraction_runs"("version_id", "attempt");

-- CreateIndex
CREATE UNIQUE INDEX "extracted_values_version_id_field_key" ON "extracted_values"("version_id", "field");

-- CreateIndex
CREATE INDEX "reviews_value_id_seq_idx" ON "reviews"("value_id", "seq" DESC);

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extraction_runs" ADD CONSTRAINT "extraction_runs_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extracted_values" ADD CONSTRAINT "extracted_values_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extracted_values" ADD CONSTRAINT "extracted_values_previous_value_id_fkey" FOREIGN KEY ("previous_value_id") REFERENCES "extracted_values"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_value_id_fkey" FOREIGN KEY ("value_id") REFERENCES "extracted_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_carried_from_review_id_fkey" FOREIGN KEY ("carried_from_review_id") REFERENCES "reviews"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Hand-written constraints (not expressible in the Prisma schema)

ALTER TABLE "extracted_values"
  ADD CONSTRAINT "extracted_values_gap_has_reason"
  CHECK ("value" IS NOT NULL OR ("gap_reason_code" IS NOT NULL AND "gap_reason" IS NOT NULL));

ALTER TABLE "extracted_values"
  ADD CONSTRAINT "extracted_values_found_has_evidence"
  CHECK ("value" IS NULL OR ("evidence" IS NOT NULL AND "evidence_start" IS NOT NULL AND "evidence_end" IS NOT NULL));

ALTER TABLE "extracted_values"
  ADD CONSTRAINT "extracted_values_evidence_range_valid"
  CHECK ("evidence_start" IS NULL OR ("evidence_start" >= 0 AND "evidence_end" > "evidence_start"));

ALTER TABLE "reviews"
  ADD CONSTRAINT "reviews_correction_has_value"
  CHECK ("decision" <> 'corrected' OR "corrected_value" IS NOT NULL);

ALTER TABLE "reviews"
  ADD CONSTRAINT "reviews_approval_has_no_value"
  CHECK ("decision" <> 'approved' OR "corrected_value" IS NULL);

ALTER TABLE "document_versions"
  ADD CONSTRAINT "document_versions_attempt_non_negative" CHECK ("attempt" >= 0);

ALTER TABLE "document_versions"
  ADD CONSTRAINT "document_versions_version_positive" CHECK ("version" >= 1);

ALTER TABLE "document_versions"
  ADD CONSTRAINT "document_versions_extracting_has_lease"
  CHECK ("status" <> 'extracting' OR "lease_expires_at" IS NOT NULL);

ALTER TABLE "document_versions"
  ADD CONSTRAINT "document_versions_failed_has_error_code"
  CHECK ("status" <> 'failed' OR "error_code" IS NOT NULL);

-- reviews is append-only
CREATE FUNCTION "reviews_reject_mutation"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'reviews is append-only: % is not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "reviews_append_only"
  BEFORE UPDATE OR DELETE ON "reviews"
  FOR EACH ROW EXECUTE FUNCTION "reviews_reject_mutation"();
