/**
 * The only place that imports the extraction package's prompt, schema and factory.
 * If one of their signatures changes, fix it here.
 */
export { buildPrompt, PROMPT_VERSION, buildOutputSchema, createExtractorFromEnv } from '@lomi/extraction';
export type { LlmExtractor, LlmError, ExtractionRequest, ExtractionResult } from '@lomi/extraction';
