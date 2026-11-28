import { findEvidence } from '../evidence/index.js';
import type { FieldDef, FieldType } from '../registry/index.js';
import { canonicalise, valueInEvidence } from '../values/index.js';

export const GAP_REASON_CODES = [
  'not_found',
  'evidence_not_in_text',
  'evidence_too_short',
  'value_not_in_evidence',
  'value_unparseable',
  'missing_in_output',
] as const;
export type GapReasonCode = (typeof GAP_REASON_CODES)[number];

export interface ModelFieldOutput {
  status: 'found' | 'not_found';
  evidence: string;
  value: string;
  reason: string;
}

export interface ValueDraft {
  field: string;
  fieldType: FieldType;
  value: string | null;
  rawValue: string | null;
  evidence: string | null;
  evidenceStart: number | null;
  evidenceEnd: number | null;
  gapReasonCode: GapReasonCode | null;
  gapReason: string | null;
  rejectedEvidence: string | null;
}

const nonEmpty = (s: string | undefined): string | null =>
  s !== undefined && s.trim() !== '' ? s : null;

function gap(
  def: FieldDef,
  code: GapReasonCode,
  reason: string,
  extra: Partial<ValueDraft> = {},
): ValueDraft {
  return {
    field: def.field,
    fieldType: def.type,
    value: null,
    rawValue: null,
    evidence: null,
    evidenceStart: null,
    evidenceEnd: null,
    gapReasonCode: code,
    gapReason: reason,
    rejectedEvidence: null,
    ...extra,
  };
}

export function buildValues(
  defs: readonly FieldDef[],
  output: Readonly<Record<string, ModelFieldOutput>>,
  text: string,
): ValueDraft[] {
  return defs.map((def): ValueDraft => {
    const out = Object.prototype.hasOwnProperty.call(output, def.field)
      ? output[def.field]
      : undefined;
    if (!out) {
      return gap(def, 'missing_in_output', 'The model did not return this field.');
    }
    const rawValue = nonEmpty(out.value);
    const quote = nonEmpty(out.evidence);

    if (out.status === 'not_found') {
      return gap(
        def,
        'not_found',
        nonEmpty(out.reason)?.trim() ?? 'The model did not find this field in the document.',
        { rejectedEvidence: quote, rawValue },
      );
    }

    if (quote === null) {
      return gap(def, 'evidence_too_short', 'The model returned a value without a supporting quote.', {
        rawValue,
      });
    }
    const found = findEvidence(text, quote);
    if (!found.ok) {
      return gap(
        def,
        found.reason,
        found.reason === 'evidence_too_short'
          ? 'The supporting quote was too short to verify.'
          : 'The supporting quote does not appear in the document text.',
        { rejectedEvidence: quote, rawValue },
      );
    }
    const first = found.matches[0];
    if (!first) {
      return gap(def, 'evidence_not_in_text', 'The supporting quote does not appear in the document text.', {
        rejectedEvidence: quote,
        rawValue,
      });
    }
    const anchored = {
      evidence: first.slice,
      evidenceStart: first.start,
      evidenceEnd: first.end,
      rawValue,
    };
    const canon = canonicalise(def.type, out.value);
    if (!canon.ok) {
      return gap(
        def,
        'value_unparseable',
        `The value "${out.value}" is not a valid ${def.type} in the required format.`,
        anchored,
      );
    }
    if (!valueInEvidence(def.type, canon.value, first.slice)) {
      return gap(
        def,
        'value_not_in_evidence',
        `The value "${canon.value}" does not appear in the quoted evidence.`,
        anchored,
      );
    }
    return {
      field: def.field,
      fieldType: def.type,
      value: canon.value,
      rawValue,
      evidence: first.slice,
      evidenceStart: first.start,
      evidenceEnd: first.end,
      gapReasonCode: null,
      gapReason: null,
      rejectedEvidence: null,
    };
  });
}
