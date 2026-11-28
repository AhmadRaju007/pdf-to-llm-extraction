import { createHash, randomUUID } from 'node:crypto';
import {
  createDocumentBody,
  describeParseWarning,
  err,
  ERROR_MESSAGES,
  MAX_ATTEMPTS,
  ok,
  reviewState,
  summariseProgress,
  versionQuery,
} from '@lomi/core';
import type {
  DocumentDetail,
  DocumentListItem,
  DocumentType,
  Progress,
  Result,
  VersionView,
} from '@lomi/core';
import { Inject, Injectable } from '@nestjs/common';
import { mapPrismaError } from '../common/prisma-error.js';
import { AppLogger } from '../logging/app-logger.js';
import { PrismaService, TX_OPTIONS } from '../prisma/prisma.service.js';
import { QueueService } from '../queue/queue.service.js';
import { sortByRegistry, toValueView, valueInclude } from './views.js';

export interface UploadedFile {
  originalname: string;
  buffer: Buffer;
}

export interface UploadAccepted {
  documentId: string;
  versionId: string;
  version: number;
  status: string;
}

export interface VersionUploadOutcome {
  accepted: UploadAccepted;
  created: boolean;
}

const PDF_MAGIC = '%PDF-';

function checkPdf(file: UploadedFile | undefined): Result<UploadedFile> {
  if (!file) return err('validation_failed', 'No file was sent. Attach a PDF in the "file" field and try again.');
  if (file.buffer.length === 0) {
    return err('invalid_file', 'The uploaded file is empty (0 bytes). Upload the PDF again.');
  }
  if (file.buffer.subarray(0, PDF_MAGIC.length).toString('latin1') !== PDF_MAGIC) {
    return err(
      'invalid_file',
      'The uploaded file is not a PDF (it does not start with "%PDF-"). Upload a valid PDF file.',
    );
  }
  return ok(file);
}

@Injectable()
export class DocumentsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(QueueService) private readonly queue: QueueService,
    @Inject(AppLogger) private readonly logs: AppLogger,
  ) {}

  private statusChanged(fields: Record<string, unknown>): void {
    this.logs.current.info(fields, 'status changed');
  }

  async create(file: UploadedFile | undefined, body: unknown): Promise<Result<UploadAccepted>> {
    const fields = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
    const parsed = createDocumentBody.safeParse({ type: fields.type, title: fields.title });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const where = issue?.path.join('.') || 'request';
      const hint = where === 'type' ? 'Choose one of: invoice, lease, market_report.' : issue?.message;
      return err('validation_failed', `The "${where}" field is not valid. ${hint ?? ''}`.trim(), parsed.error.issues);
    }
    const checked = checkPdf(file);
    if (!checked.ok) return checked;
    const pdf = checked.data;

    const documentId = `doc-${randomUUID()}`;
    const title = parsed.data.title?.trim() || pdf.originalname;
    try {
      const versionId = await this.prisma.client.$transaction(async (tx) => {
        await tx.document.create({
          data: { id: documentId, type: parsed.data.type, title, currentVersion: 1 },
        });
        const v = await tx.documentVersion.create({
          data: versionData(documentId, 1, pdf),
          select: { id: true },
        });
        return v.id;
      }, TX_OPTIONS);
      this.statusChanged({ versionId, documentId, version: 1, fromStatus: null, toStatus: 'queued' });
      void this.queue.enqueue(versionId, 0);
      return ok({ documentId, versionId, version: 1, status: 'queued' });
    } catch (e) {
      return mapPrismaError(e);
    }
  }

  async uploadVersion(documentId: string, file: UploadedFile | undefined): Promise<Result<VersionUploadOutcome>> {
    const checked = checkPdf(file);
    if (!checked.ok) return checked;
    const pdf = checked.data;
    try {
      const created = await this.prisma.client.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<{ current_version: number }[]>`
          SELECT current_version FROM documents WHERE id = ${documentId} FOR UPDATE`;
        const current = locked[0]?.current_version;
        if (current === undefined) return null;

        const currentFile = await tx.$queryRaw<{ id: string; file_sha256: string; status: string }[]>`
          SELECT id::text AS id, file_sha256, status::text AS status
          FROM document_versions
          WHERE document_id = ${documentId} AND version = ${current}`;
        const existing = currentFile[0];
        if (existing && existing.file_sha256 === sha256Of(pdf.buffer)) {
          return { kind: 'unchanged', versionId: existing.id, version: current, status: existing.status } as const;
        }

        const next = current + 1;
        // The status guard is part of the write: failVersion, releaseVersion and the sweep do not
        // lock the documents row, so a version may leave queued/extracting at any moment. Only rows
        // this statement really moved are reported, with the status they had when it locked them.
        const open = await tx.$queryRaw<{ id: string; version: number; status: string }[]>`
          WITH open AS (
            SELECT id, status FROM document_versions
            WHERE document_id = ${documentId} AND status IN ('queued', 'extracting')
            FOR UPDATE
          )
          UPDATE document_versions v
          SET status = 'superseded', lease_expires_at = NULL, updated_at = now()
          FROM open
          WHERE v.id = open.id AND v.status IN ('queued', 'extracting')
          RETURNING v.id, v.version, open.status::text AS status`;
        // A version superseded while extracting may have no live worker to close its run row.
        // Only rows this statement moved, only runs still open; a live worker's own close is then a no-op.
        if (open.length > 0) {
          const ids = open.map((o) => o.id);
          await tx.$executeRaw`
            UPDATE extraction_runs
            SET finished_at = now(),
                duration_ms = (EXTRACT(EPOCH FROM (now() - started_at)) * 1000)::int,
                error_code = 'version_superseded',
                error_message = 'A newer version was uploaded while this attempt was running.'
            WHERE version_id = ANY(${ids}::uuid[]) AND finished_at IS NULL`;
        }
        const v = await tx.documentVersion.create({
          data: versionData(documentId, next, pdf),
          select: { id: true },
        });
        await tx.document.update({ where: { id: documentId }, data: { currentVersion: next } });
        return { kind: 'created', versionId: v.id, version: next, superseded: open } as const;
      }, TX_OPTIONS);
      if (!created) return documentNotFound();
      if (created.kind === 'unchanged') {
        const accepted = { documentId, versionId: created.versionId, version: created.version, status: created.status };
        return ok({ accepted, created: false });
      }
      for (const o of created.superseded) {
        this.statusChanged({
          versionId: o.id,
          documentId,
          version: o.version,
          fromStatus: o.status,
          toStatus: 'superseded',
        });
      }
      this.statusChanged({
        versionId: created.versionId,
        documentId,
        version: created.version,
        fromStatus: null,
        toStatus: 'queued',
      });
      void this.queue.enqueue(created.versionId, 0);
      const accepted = { documentId, versionId: created.versionId, version: created.version, status: 'queued' };
      return ok({ accepted, created: true });
    } catch (e) {
      return mapPrismaError(e, { P2003: 'document_not_found', P2025: 'document_not_found' });
    }
  }

  async list(): Promise<Result<DocumentListItem[]>> {
    try {
      const rows = await this.prisma.client.$queryRaw<
        {
          id: string;
          type: DocumentType;
          title: string;
          current_version: number;
          status: string;
          error_code: string | null;
          error_message: string | null;
          has_warnings: boolean;
          needs_review: number;
          updated_at: Date;
        }[]
      >`
        SELECT d.id, d.type::text AS type, d.title, d.current_version,
               v.status::text AS status, v.error_code, v.error_message,
               (jsonb_array_length(v.warnings) > 0) AS has_warnings,
               CASE WHEN v.status = 'extracted' THEN (
                 SELECT count(*)::int FROM extracted_values ev
                 WHERE ev.version_id = v.id
                   AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.value_id = ev.id)
               ) ELSE 0 END AS needs_review,
               GREATEST(d.updated_at, v.updated_at) AS updated_at
        FROM documents d
        JOIN document_versions v ON v.document_id = d.id AND v.version = d.current_version
        ORDER BY d.created_at DESC, d.id DESC`;
      return ok(
        rows.map((r) => ({
          id: r.id,
          type: r.type,
          title: r.title,
          currentVersion: r.current_version,
          status: r.status,
          needsReview: r.needs_review,
          hasWarnings: r.has_warnings,
          errorCode: r.error_code,
          errorMessage: r.error_message,
          updatedAt: r.updated_at.toISOString(),
        })),
      );
    } catch (e) {
      return mapPrismaError(e);
    }
  }

  async get(documentId: string, query: unknown): Promise<Result<DocumentDetail>> {
    const q = versionQuery.safeParse({
      version: typeof query === 'object' && query !== null ? (query as Record<string, unknown>).version : undefined,
    });
    if (!q.success) {
      return err(
        'validation_failed',
        'The version must be a positive whole number, for example ?version=2.',
        q.error.issues,
      );
    }
    try {
      const doc = await this.prisma.client.document.findUnique({
        where: { id: documentId },
        include: {
          versions: {
            orderBy: { version: 'desc' },
            select: { version: true, status: true, createdAt: true },
          },
        },
      });
      if (!doc) return documentNotFound();
      const wanted = q.data.version ?? doc.currentVersion;
      const version = await this.prisma.client.documentVersion.findUnique({
        where: { documentId_version: { documentId, version: wanted } },
        omit: { fileBytes: true },
        include: { values: { include: valueInclude } },
      });
      if (!version) {
        return err(
          'version_not_found',
          `This document has no version ${wanted}. Pick one of its versions (1 to ${doc.currentVersion}).`,
        );
      }
      const docType = doc.type;
      const values = sortByRegistry(version.values, docType).map((v) => toValueView(v, docType));
      const counts = summariseProgress(values.map((v) => ({ isGap: v.gap !== null, state: v.state })));
      const baselines = values.flatMap((v) => (v.previous ? [v.previous.version] : []));
      const versionView: VersionView = {
        id: version.id,
        version: version.version,
        status: version.status,
        attempt: version.attempt,
        errorCode: version.errorCode,
        errorMessage: version.errorMessage,
        warnings: Array.isArray(version.warnings) ? version.warnings.map(describeParseWarning) : [],
        parser: version.parser,
        parsedText: version.parsedText,
        createdAt: version.createdAt.toISOString(),
        extractedAt: version.extractedAt?.toISOString() ?? null,
      };
      return ok({
        id: doc.id,
        type: docType,
        title: doc.title,
        currentVersion: doc.currentVersion,
        isCurrent: version.version === doc.currentVersion,
        version: versionView,
        versions: doc.versions.map((v) => ({
          version: v.version,
          status: v.status,
          createdAt: v.createdAt.toISOString(),
        })),
        values,
        summary: {
          changed: values.filter((v) => v.changeReason !== null).length,
          carriedOver: counts.carriedOver,
          pending: counts.pending,
          approved: counts.approved,
          corrected: counts.corrected,
          gaps: counts.gaps,
          baselineVersion: baselines.length > 0 ? Math.max(...baselines) : null,
        },
      });
    } catch (e) {
      return mapPrismaError(e);
    }
  }

  async progress(documentId: string): Promise<Result<Progress>> {
    try {
      const doc = await this.prisma.client.document.findUnique({ where: { id: documentId } });
      if (!doc) return documentNotFound();
      const version = await this.prisma.client.documentVersion.findUnique({
        where: { documentId_version: { documentId, version: doc.currentVersion } },
        select: {
          status: true,
          values: {
            select: {
              gapReasonCode: true,
              reviews: { orderBy: { seq: 'desc' }, take: 1, select: { decision: true, carriedFromReviewId: true } },
            },
          },
        },
      });
      if (!version || version.status !== 'extracted') return ok(summariseProgress([]));
      return ok(
        summariseProgress(
          version.values.map((v) => ({
            isGap: v.gapReasonCode !== null,
            state: reviewState(v.reviews[0] ?? null),
          })),
        ),
      );
    } catch (e) {
      return mapPrismaError(e);
    }
  }

  async retry(documentId: string): Promise<Result<UploadAccepted>> {
    try {
      const outcome = await this.prisma.client.$transaction(async (tx) => {
        // Serialise with version uploads (which take FOR UPDATE on this row).
        const doc = await tx.$queryRaw<{ current_version: number }[]>`
          SELECT current_version FROM documents WHERE id = ${documentId} FOR SHARE`;
        const currentVersion = doc[0]?.current_version;
        if (currentVersion === undefined) return { kind: 'no_document' } as const;

        const rows = await tx.$queryRaw<{ id: string; status: string; attempt: number }[]>`
          SELECT id::text AS id, status::text AS status, attempt
          FROM document_versions
          WHERE document_id = ${documentId} AND version = ${currentVersion}
          FOR UPDATE`;
        const row = rows[0];
        if (!row) return { kind: 'no_document' } as const;

        const updated = await tx.$queryRaw<{ attempt_limit: number }[]>`
          UPDATE document_versions
          SET status = 'queued', lease_expires_at = NULL, attempt_limit = attempt + ${MAX_ATTEMPTS},
              error_code = NULL, error_message = NULL, updated_at = now()
          WHERE id = ${row.id}::uuid
            AND (status = 'failed' OR (status = 'extracting' AND lease_expires_at < now()))
          RETURNING attempt_limit`;
        const stored = updated[0];
        if (!stored) return { kind: 'refused', status: row.status } as const;

        if (row.status === 'extracting') {
          await tx.$executeRaw`
            UPDATE extraction_runs
            SET finished_at = now(),
                duration_ms = (EXTRACT(EPOCH FROM (now() - started_at)) * 1000)::int,
                error_code = 'lease_expired',
                error_message = 'The worker lease expired before this attempt finished.'
            WHERE version_id = ${row.id}::uuid AND attempt = ${row.attempt} AND finished_at IS NULL`;
        }
        return {
          kind: 'queued',
          versionId: row.id,
          version: currentVersion,
          attempt: row.attempt,
          fromStatus: row.status,
          attemptLimit: stored.attempt_limit,
        } as const;
      }, TX_OPTIONS);

      if (outcome.kind === 'no_document') return documentNotFound();
      if (outcome.kind === 'refused') return err('retry_not_allowed', retryRefusal(outcome.status));
      this.statusChanged({
        versionId: outcome.versionId,
        documentId,
        version: outcome.version,
        fromStatus: outcome.fromStatus,
        toStatus: 'queued',
        attempt: outcome.attempt,
        attemptLimit: outcome.attemptLimit,
      });
      void this.queue.enqueue(outcome.versionId, outcome.attempt);
      return ok({ documentId, versionId: outcome.versionId, version: outcome.version, status: 'queued' });
    } catch (e) {
      return mapPrismaError(e);
    }
  }
}

function documentNotFound(): Result<never> {
  return err('document_not_found', ERROR_MESSAGES.document_not_found);
}

function retryRefusal(status: string): string {
  switch (status) {
    case 'queued':
      return 'This version is already queued for extraction. Wait for it to finish.';
    case 'extracting':
      return 'This version is being extracted right now. It can be retried if the worker stops responding.';
    case 'extracted':
      return 'This version already extracted successfully (status: extracted). Only failed versions can be retried.';
    case 'superseded':
      return 'This version has been superseded by a newer upload (status: superseded). Only failed versions can be retried.';
    default:
      return `This version cannot be retried (status: ${status}). Only failed versions can be retried.`;
  }
}

function sha256Of(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function versionData(documentId: string, version: number, file: UploadedFile) {
  return {
    documentId,
    version,
    fileName: file.originalname,
    fileBytes: new Uint8Array(file.buffer),
    fileSha256: sha256Of(file.buffer),
    byteSize: file.buffer.length,
    status: 'queued' as const,
  };
}
