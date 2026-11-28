import { DOCUMENT_TYPES, fieldsFor } from '@lomi/core';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { buildOutputSchema } from '../src/schema.js';

describe('buildOutputSchema', () => {
  it.each(DOCUMENT_TYPES)('%s: strict JSON schema with every field required and no null', (type) => {
    const { schema, schemaName } = buildOutputSchema(type);
    expect(schemaName).toBe(`${type}_extraction`);
    const js = z.toJSONSchema(schema) as {
      required: string[];
      additionalProperties: boolean;
      properties: Record<string, { required: string[]; additionalProperties: boolean }>;
    };
    const names = fieldsFor(type).map((f) => f.field);
    expect([...js.required].sort()).toEqual([...names].sort());
    expect(js.additionalProperties).toBe(false);
    for (const n of names) {
      expect([...(js.properties[n]?.required ?? [])].sort()).toEqual(['evidence', 'reason', 'status', 'value']);
      expect(js.properties[n]?.additionalProperties).toBe(false);
    }
    expect(JSON.stringify(js)).not.toMatch(/"null"|nullable|anyOf/);
  });

  it('accepts a valid output and rejects extra keys or missing properties', () => {
    const { schema } = buildOutputSchema('invoice');
    const f = { status: 'not_found', evidence: '', value: '', reason: 'x' };
    const ok = Object.fromEntries(fieldsFor('invoice').map((d) => [d.field, f]));
    expect(schema.safeParse(ok).success).toBe(true);
    expect(schema.safeParse({ ...ok, extra: f }).success).toBe(false);
    expect(schema.safeParse({ ...ok, due_date: { ...f, extra: 1 } }).success).toBe(false);
    expect(schema.safeParse({ ...ok, due_date: { status: 'found' } }).success).toBe(false);
  });
});
