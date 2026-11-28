import { canonicalise, err, ERROR_MESSAGES, FIELD_TYPES, ok, parseReviewBody } from '@lomi/core';
import type { FieldType, Result, ValueView } from '@lomi/core';
import { Inject, Injectable } from '@nestjs/common';
import { toValueView, valueInclude } from '../documents/views.js';
import { mapPrismaError } from '../common/prisma-error.js';
import { PrismaService, TX_OPTIONS } from '../prisma/prisma.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FORMAT_HINT: Record<FieldType, string> = {
  date: 'Enter a date as YYYY-MM-DD.',
  money: 'Enter an amount like 1250.00 (digits with up to two decimals).',
  number: 'Enter a number like 12 or 12.5.',
  percent: 'Enter a percentage like 7.5 or 7.5%.',
  string: 'Enter some text.',
};

function isFieldType(x: string): x is FieldType {
  return (FIELD_TYPES as readonly string[]).includes(x);
}

type Outcome =
  | { kind: 'ok'; view: ValueView }
  | { kind: 'failed'; result: Result<never> };

@Injectable()
export class ValuesService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async review(valueId: string, body: unknown): Promise<Result<ValueView>> {
    const parsed = parseReviewBody(body);
    if (!parsed.ok) return parsed;
    const input = parsed.data;
    if (!UUID.test(valueId)) return valueNotFound();

    try {
      const outcome = await this.prisma.client.$transaction(async (tx): Promise<Outcome> => {
        // NO KEY UPDATE: FOR UPDATE would deadlock with the worker's commit, whose inserts take KEY SHARE on this row.
        await tx.$queryRaw`SELECT id FROM extracted_values WHERE id = ${valueId}::uuid FOR NO KEY UPDATE`;
        const value = await tx.extractedValue.findUnique({
          where: { id: valueId },
          select: {
            fieldType: true,
            version: { select: { id: true, documentId: true, document: { select: { type: true } } } },
          },
        });
        if (!value) return { kind: 'failed', result: valueNotFound() };
        const { documentId } = value.version;

        // FOR SHARE serialises with a version upload's FOR UPDATE on the same row,
        // so "is this version current" cannot change before our insert commits.
        const doc = await tx.$queryRaw<{ current_version: number }[]>`
          SELECT current_version FROM documents WHERE id = ${documentId} FOR SHARE`;
        const current = doc[0]?.current_version;
        const version = await tx.documentVersion.findUnique({
          where: { id: value.version.id },
          select: { version: true, status: true },
        });
        if (current === undefined || !version) return { kind: 'failed', result: valueNotFound() };

        if (version.version !== current) {
          return {
            kind: 'failed',
            result: err(
              'version_not_current',
              `This document has a newer version (v${current}). Reviews can only be added to the current version.`,
            ),
          };
        }
        if (version.status !== 'extracted') {
          return {
            kind: 'failed',
            result: err(
              'version_not_extracted',
              `This version has not finished extracting (status: ${version.status}). Wait for extraction to complete, then try again.`,
            ),
          };
        }

        let correctedValue: string | null = null;
        if (input.decision === 'corrected') {
          const fieldType: FieldType = isFieldType(value.fieldType) ? value.fieldType : 'string';
          const canon = canonicalise(fieldType, input.correctedValue ?? '');
          if (!canon.ok) {
            return { kind: 'failed', result: err('correction_value_invalid', FORMAT_HINT[fieldType]) };
          }
          correctedValue = canon.value;
        }

        const note = input.note?.trim() || null;
        const latest = await tx.review.findFirst({
          where: { valueId },
          orderBy: { seq: 'desc' },
          select: { decision: true, correctedValue: true, note: true, carriedFromReviewId: true },
        });
        const isRepeat =
          latest !== null &&
          latest.carriedFromReviewId === null &&
          latest.decision === input.decision &&
          latest.correctedValue === correctedValue &&
          latest.note === note;
        if (!isRepeat) {
          await tx.review.create({ data: { valueId, decision: input.decision, correctedValue, note } });
        }
        const row = await tx.extractedValue.findUniqueOrThrow({
          where: { id: valueId },
          include: valueInclude,
        });
        return { kind: 'ok', view: toValueView(row, value.version.document.type) };
      }, TX_OPTIONS);

      return outcome.kind === 'ok' ? ok(outcome.view) : outcome.result;
    } catch (e) {
      return mapPrismaError(e, { P2003: 'value_not_found', P2025: 'value_not_found' });
    }
  }
}

function valueNotFound(): Result<never> {
  return err('value_not_found', ERROR_MESSAGES.value_not_found);
}
