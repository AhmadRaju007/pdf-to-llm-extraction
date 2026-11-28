import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildValues, decideCarryOver, fieldsFor, reviewState, summariseProgress } from '../src/index.js';
import type { CarryOverBaseline, ModelFieldOutput, ValueDraft } from '../src/index.js';
import { fixtureText } from './helpers.js';

const found = (value: string, evidence: string): ModelFieldOutput => ({
  status: 'found',
  value,
  evidence,
  reason: '',
});
const notFound: ModelFieldOutput = { status: 'not_found', value: '', evidence: '', reason: 'absent' };

const v1 = fixtureText('invoice-001');
const v2 = fixtureText('invoice-001.v2');
const defs = fieldsFor('invoice');

const out1 = {
  invoice_number: found('INV-2025-0847', 'Invoice Number: INV-2025-0847'),
  issue_date: found('2025-09-14', 'Issue Date: 2025-09-14'),
  due_date: found('2025-10-14', 'Due Date: 2025-10-14'),
  vendor_name: found('MERIDIAN OFFICE SUPPLIES LLC', 'MERIDIAN OFFICE SUPPLIES LLC'),
  total_amount: found('5230.29', 'Total Due: $5,230.29'),
};
const out2 = {
  ...out1,
  due_date: found('2025-11-13', 'Due Date: 2025-11-13'),
  total_amount: found('6126.45', 'Total Due: $6,126.45'),
};

function baselineOf(
  d: ValueDraft,
  id: string,
  review: CarryOverBaseline['latestReview'] = null,
): CarryOverBaseline {
  return { valueId: id, value: d.value, evidence: d.evidence, gapReasonCode: d.gapReasonCode, latestReview: review };
}

function decide(
  d: ValueDraft,
  baseline: CarryOverBaseline | null,
  newText: string,
  hasBaselineVersion = true,
) {
  return decideCarryOver({ fieldType: d.fieldType, newText, draft: d, baseline, hasBaselineVersion });
}

describe('decideCarryOver on the real invoice fixtures', () => {
  const d1 = buildValues(defs, out1, v1);
  const d2 = buildValues(defs, out2, v2);
  const decisions = d2.map((d, i) => {
    const b = baselineOf(d1[i] as ValueDraft, `v1-${d.field}`, {
      id: `r-${d.field}`,
      decision: 'approved',
      correctedValue: null,
    });
    return decide(d, b, v2);
  });

  it('exactly due_date and total_amount changed', () => {
    const changed = decisions.flatMap((x) => (x.kind === 'changed' ? [x] : []));
    expect(changed.map((x) => x.draft.field)).toEqual(['due_date', 'total_amount']);
    expect(changed.map((x) => [x.changeReason, x.previousValueId])).toEqual([
      ['value_changed', 'v1-due_date'],
      ['value_changed', 'v1-total_amount'],
    ]);
  });

  it('the other three are unchanged, copy the review and re-anchor to v2 offsets', () => {
    const un = decisions.flatMap((x) => (x.kind === 'unchanged' ? [x] : []));
    expect(un).toHaveLength(3);
    expect(un.map((x) => x.copyReviewFromId)).toEqual(un.map((x) => `r-${x.draft.field}`));
    expect(un.map((x) => x.previousValueId)).toEqual(un.map((x) => `v1-${x.draft.field}`));
    expect(un.map((x) => v2.slice(x.draft.evidenceStart ?? -1, x.draft.evidenceEnd ?? -1))).toEqual(
      un.map((x) => x.draft.evidence),
    );
  });

  it('summariseProgress after copying reviews', () => {
    const states = decisions.map((x) => ({
      isGap: x.draft.value === null,
      state: reviewState(
        x.kind === 'unchanged' && x.copyReviewFromId
          ? { decision: 'approved', carriedFromReviewId: x.copyReviewFromId }
          : null,
      ),
    }));
    expect(summariseProgress(states)).toEqual({
      pending: 2,
      approved: 0,
      corrected: 0,
      carriedOver: 3,
      gaps: 0,
      total: 5,
    });
  });

  it('changed values never copy reviews', () => {
    const changed = decisions.filter((x) => x.kind === 'changed');
    expect(changed).toHaveLength(2);
    expect(changed.map((x) => 'copyReviewFromId' in x)).toEqual([false, false]);
  });
});

describe('decideCarryOver rules', () => {
  const issueOnly = { ...out1, issue_date: found('2025-09-14', '2025-09-14') };
  const issueIdx = 1;

  it('first version: plain pending', () => {
    const d = buildValues(defs, out1, v1)[0] as ValueDraft;
    expect(decide(d, null, v1, false)).toEqual({
      kind: 'changed',
      draft: d,
      previousValueId: null,
      changeReason: null,
    });
  });

  it('new_field when a baseline version exists but no baseline value', () => {
    const d = buildValues(defs, out1, v1)[0] as ValueDraft;
    expect(decide(d, null, v1, true)).toMatchObject({ kind: 'changed', changeReason: 'new_field', previousValueId: null });
  });

  it('both not_found -> unchanged, draft as is, review copied', () => {
    const lease = fixtureText('lease-excerpt-001');
    const d = buildValues(fieldsFor('lease'), { tenant_name: notFound }, lease)[0] as ValueDraft;
    const b = baselineOf(d, 'b1', { id: 'rv', decision: 'approved', correctedValue: null });
    const r = decide(d, b, lease);
    expect(r).toMatchObject({ kind: 'unchanged', rule: 'both_not_found', copyReviewFromId: 'rv', previousValueId: 'b1' });
    expect(r.draft).toBe(d);
  });

  it('both not_found with no review -> unchanged, nothing to copy', () => {
    const lease = fixtureText('lease-excerpt-001');
    const d = buildValues(fieldsFor('lease'), { tenant_name: notFound }, lease)[0] as ValueDraft;
    const r = decide(d, baselineOf(d, 'b1'), lease);
    expect(r).toMatchObject({ kind: 'unchanged', rule: 'both_not_found', copyReviewFromId: null, previousValueId: 'b1' });
    expect(r.draft).toBe(d);
  });

  it('both not_found, baseline corrected by a reviewer -> pending again as became_gap, the correction is not copied', () => {
    const lease = fixtureText('lease-excerpt-001');
    const d = buildValues(fieldsFor('lease'), { tenant_name: notFound }, lease)[0] as ValueDraft;
    const b = baselineOf(d, 'b1', { id: 'rv', decision: 'corrected', correctedValue: 'ACME LLC' });
    const r = decide(d, b, lease);
    expect(r).toMatchObject({ kind: 'changed', changeReason: 'became_gap', previousValueId: 'b1' });
    expect(r.draft).toBe(d);
    expect(r).not.toHaveProperty('copyReviewFromId');
  });

  it('issue_date quoted only as the bare date: overlap picks the right occurrence in v2', () => {
    const b1 = buildValues(defs, issueOnly, v1)[issueIdx] as ValueDraft;
    const d2 = buildValues(defs, issueOnly, v2)[issueIdx] as ValueDraft; // first occurrence (Issue Date line)
    const r = decide(d2, baselineOf(b1, 'b', { id: 'rv', decision: 'approved', correctedValue: null }), v2);
    expect(r).toMatchObject({ kind: 'unchanged', rule: 'same_evidence_same_value', copyReviewFromId: 'rv' });
    expect(r.draft.evidenceStart).toBe(d2.evidenceStart);
  });

  it('the new quote pointing at the OTHER occurrence still picks the overlapping one', () => {
    const b1 = buildValues(defs, issueOnly, v1)[issueIdx] as ValueDraft;
    const second = v2.lastIndexOf('2025-09-14');
    const d2: ValueDraft = {
      ...(buildValues(defs, issueOnly, v2)[issueIdx] as ValueDraft),
      evidence: '2025-09-14',
      evidenceStart: second,
      evidenceEnd: second + 10,
    };
    const r = decide(d2, baselineOf(b1, 'b'), v2);
    expect(r.kind).toBe('unchanged');
    expect(r.draft.evidenceStart).toBe(second);
    expect(v2.slice(r.draft.evidenceStart ?? 0, r.draft.evidenceEnd ?? 0)).toBe('2025-09-14');
  });

  it('ambiguous occurrences with no overlap are not unchanged', () => {
    const b1 = buildValues(defs, issueOnly, v1)[issueIdx] as ValueDraft;
    const d2: ValueDraft = {
      ...(buildValues(defs, issueOnly, v2)[issueIdx] as ValueDraft),
      evidence: 'Due Date: 2025-11-13',
      evidenceStart: v2.indexOf('Due Date'),
      evidenceEnd: v2.indexOf('Due Date') + 20,
    };
    const r = decide(d2, baselineOf(b1, 'b'), v2);
    expect(r.kind).toBe('changed');
  });

  it('a corrected baseline whose correctedValue equals the new value -> unchanged', () => {
    const b1 = buildValues(defs, out1, v1)[4] as ValueDraft;
    const d2 = buildValues(defs, { ...out1, total_amount: found('5230.29', 'Total Due: $5,230.29') }, v1)[4] as ValueDraft;
    // baseline extracted 5230.29 but reviewer corrected to 6126.45; new extraction says 6126.45
    const text = v1.replace('$5,230.29', '$6,126.45').replace('Total Due: $5,230.29', 'Total Due: $6,126.45');
    expect(text).toContain('Total Due: $6,126.45');
    const nd = buildValues(defs, { ...out1, total_amount: found('6126.45', 'Total Due: $6,126.45') }, text)[4] as ValueDraft;
    const base = { ...baselineOf(b1, 'b', { id: 'rv', decision: 'corrected', correctedValue: '6,126.45' }) };
    // evidence of baseline ("Total Due: $5,230.29") no longer occurs in new text, so changed:
    expect(decide(nd, base, text).kind).toBe('changed');
    // when the baseline evidence still occurs, the corrected value counts
    const nd2 = { ...d2, value: '6126.45' };
    const r = decide(nd2, base, v1);
    expect(r).toMatchObject({ kind: 'unchanged', copyReviewFromId: 'rv' });
    expect(r.draft.value).toBe('6126.45');
  });

  it('value differs from baseline and corrected -> value_changed; equal value, different evidence -> evidence_changed', () => {
    const b1 = buildValues(defs, out1, v1)[4] as ValueDraft;
    const d = buildValues(defs, out1, v1)[4] as ValueDraft;
    const base = baselineOf(b1, 'b', { id: 'rv', decision: 'corrected', correctedValue: '1.00' });
    const other = buildValues(defs, { ...out1, total_amount: found('4815.00', 'Subtotal: $4,815.00') }, v1)[4] as ValueDraft;
    expect(d.value).toBe('5230.29');
    expect(decide(other, base, v1)).toMatchObject({ kind: 'changed', changeReason: 'value_changed' });
    // same value, but baseline evidence no longer in the text
    const moved = v1.replace('Total Due: $5,230.29', 'Amount Payable: $5,230.29');
    const nd = buildValues(defs, { ...out1, total_amount: found('5230.29', 'Amount Payable: $5,230.29') }, moved)[4] as ValueDraft;
    expect(decide(nd, baselineOf(b1, 'b'), moved)).toMatchObject({ kind: 'changed', changeReason: 'evidence_changed' });
  });

  it('rule (c): new quote contained in baseline evidence keeps the baseline value', () => {
    const b1 = buildValues(defs, out1, v1)[4] as ValueDraft;
    const nd = buildValues(defs, { ...out1, total_amount: found('5230.29', '$5,230.29') }, v1)[4] as ValueDraft;
    const base = baselineOf(b1, 'b', { id: 'rv', decision: 'approved', correctedValue: null });
    // force a differing new value so (b) does not apply
    const r = decide({ ...nd, value: '5230.30' }, base, v1);
    expect(r).toMatchObject({ kind: 'unchanged', rule: 'quote_within_baseline', copyReviewFromId: 'rv' });
    expect(r.draft.value).toBe('5230.29');
    expect(r.draft.evidence).toBe('Total Due: $5,230.29');
    expect(v1.slice(r.draft.evidenceStart ?? 0, r.draft.evidenceEnd ?? 0)).toBe('Total Due: $5,230.29');
  });

  it('became_gap (found -> gap, and a different gap -> gap)', () => {
    const b1 = buildValues(defs, out1, v1)[2] as ValueDraft;
    const gapNow = buildValues(defs, { ...out1, due_date: notFound }, v1)[2] as ValueDraft;
    expect(decide(gapNow, baselineOf(b1, 'b'), v1)).toMatchObject({
      kind: 'changed',
      changeReason: 'became_gap',
      previousValueId: 'b',
    });
    const badBase = buildValues(defs, { ...out1, due_date: found('2025-10-14', 'nope nope') }, v1)[2] as ValueDraft;
    expect(badBase.gapReasonCode).toBe('evidence_not_in_text');
    expect(decide(gapNow, baselineOf(badBase, 'b0'), v1)).toMatchObject({ changeReason: 'became_gap' });
  });

  it('gap -> found is value_changed', () => {
    const gapBase = buildValues(defs, { ...out1, due_date: notFound }, v1)[2] as ValueDraft;
    const d = buildValues(defs, out1, v1)[2] as ValueDraft;
    expect(decide(d, baselineOf(gapBase, 'b'), v1)).toMatchObject({ kind: 'changed', changeReason: 'value_changed' });
  });

  it('never reads baseline offsets (grep-proof)', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(join(here, '../src/carryover/index.ts'), 'utf8');
    const code = src
      .split('\n')
      .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
      .join('\n');
    expect(code).not.toMatch(/baseline\.evidence(Start|End)/);
    expect(code).not.toMatch(/baseline\??\.(start|end)\b/);
    const iface = /export interface CarryOverBaseline \{[^}]*\}/.exec(src)?.[0] ?? '';
    expect(iface).not.toMatch(/Start|End|offset/i);
  });
});

describe('reviewState / summariseProgress', () => {
  it('states', () => {
    expect(reviewState(null)).toBe('pending');
    expect(reviewState({ decision: 'approved', carriedFromReviewId: null })).toBe('approved');
    expect(reviewState({ decision: 'corrected', carriedFromReviewId: null })).toBe('corrected');
    expect(reviewState({ decision: 'corrected', carriedFromReviewId: 'x' })).toBe('carried_over');
  });
  it('states are exclusive and cover gaps too; gaps is an overlay count', () => {
    const p = summariseProgress([
      { isGap: true, state: 'pending' },
      { isGap: true, state: 'approved' },
      { isGap: false, state: 'pending' },
      { isGap: false, state: 'approved' },
      { isGap: false, state: 'corrected' },
      { isGap: false, state: 'carried_over' },
    ]);
    expect(p).toEqual({ pending: 2, approved: 2, corrected: 1, carriedOver: 1, gaps: 2, total: 6 });
    expect(p.pending + p.approved + p.corrected + p.carriedOver).toBe(p.total);
  });
});
