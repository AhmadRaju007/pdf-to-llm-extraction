import { fieldsFor } from '@lomi/core';
import type { DocumentType, FieldType } from '@lomi/core';
import { z } from 'zod';
import type { ModelOutput } from './llm/types.js';

/** Expected value format per field type. Also repeated in the prompt. */
export const FORMAT_BY_TYPE: Record<FieldType, string> = {
  date: 'ISO date YYYY-MM-DD, for example 2025-09-14',
  money: 'plain decimal without currency symbol or thousands separators, for example 1234.50',
  number: 'plain integer or decimal using digits, for example 24',
  percent: 'number without the % sign, for example 4.2',
  string: 'the text as written in the document',
};

/**
 * One zod object keyed by every field of the document type. Every property is required and a
 * plain string ("" when not applicable): no nullable, no optional, no extra keys. That shape is
 * accepted by Anthropic structured outputs, OpenAI strict mode and Gemini.
 */
export function buildOutputSchema(type: DocumentType): {
  schema: z.ZodType<ModelOutput>;
  schemaName: string;
} {
  const shape: Record<string, z.ZodType> = {};
  for (const def of fieldsFor(type)) {
    shape[def.field] = z
      .object({
        status: z
          .enum(['found', 'not_found'])
          .describe('"found" only if the document states this value; otherwise "not_found".'),
        evidence: z
          .string()
          .describe(
            `One contiguous quote copied character for character from the document, including its label. "" when not_found. Field: ${def.label}.`,
          ),
        value: z
          .string()
          .describe(`The value in this format: ${FORMAT_BY_TYPE[def.type]}. "" when not_found.`),
        reason: z.string().describe('Short reason when not_found. "" when found.'),
      })
      .strict()
      .describe(`${def.label} (${def.type}). ${def.description}`);
  }
  return {
    schema: z.object(shape).strict() as unknown as z.ZodType<ModelOutput>,
    schemaName: `${type}_extraction`,
  };
}
