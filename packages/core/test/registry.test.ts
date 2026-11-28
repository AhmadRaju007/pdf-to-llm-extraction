import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DOCUMENT_TYPES, FIELD_REGISTRY, fieldsFor, isDocumentType } from '../src/index.js';

const here = dirname(fileURLToPath(import.meta.url));

describe('registry', () => {
  it('copy is byte-identical to fixtures/expected-fields.json', () => {
    const a = readFileSync(join(here, '../src/registry/expected-fields.json'));
    const b = readFileSync(join(here, '../../../fixtures/expected-fields.json'));
    expect(a.equals(b)).toBe(true);
  });

  it('matches the fixture fields and types, in order', () => {
    const fx = JSON.parse(
      readFileSync(join(here, '../../../fixtures/expected-fields.json'), 'utf8'),
    ) as Record<string, { field: string; type: string }[]>;
    for (const t of DOCUMENT_TYPES) {
      expect(fieldsFor(t).map((f) => ({ field: f.field, type: f.type }))).toEqual(fx[t]);
    }
  });

  it('every field has a label and a description', () => {
    for (const t of DOCUMENT_TYPES) {
      for (const f of FIELD_REGISTRY[t]) {
        expect(f.label.length).toBeGreaterThan(2);
        expect(f.description.length).toBeGreaterThan(20);
      }
    }
  });

  it('isDocumentType', () => {
    expect(isDocumentType('invoice')).toBe(true);
    expect(isDocumentType('nope')).toBe(false);
    expect(isDocumentType(3)).toBe(false);
  });
});
