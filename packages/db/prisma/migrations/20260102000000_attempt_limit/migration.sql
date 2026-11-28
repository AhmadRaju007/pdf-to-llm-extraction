-- Retry grants a fresh budget of attempts without resetting `attempt`, because
-- extraction_runs is unique on (version_id, attempt) and keeps every attempt.
ALTER TABLE "document_versions" ADD COLUMN "attempt_limit" INTEGER NOT NULL DEFAULT 3;

ALTER TABLE "document_versions"
  ADD CONSTRAINT "document_versions_attempt_within_limit" CHECK ("attempt" <= "attempt_limit");
