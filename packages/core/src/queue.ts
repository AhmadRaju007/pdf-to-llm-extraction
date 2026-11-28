export const EXTRACTION_QUEUE = 'extraction';

/** BullMQ job ids must not contain colons. */
export function extractionJobId(versionId: string, attempt: number): string {
  return `extract-${versionId}-${attempt}`;
}

export const EXTRACTION_JOB_OPTIONS = {
  attempts: 1,
  removeOnComplete: true,
  removeOnFail: true,
} as const;

export const LEASE_SECONDS = 30;
export const HEARTBEAT_MS = 10_000;
export const SWEEP_INTERVAL_MS = 5_000;
export const MAX_ATTEMPTS = 3;
export const LLM_TIMEOUT_MS = 60_000;
export const JOB_DEADLINE_MS = 180_000;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export interface ExtractionJobData {
  versionId: string;
  attempt: number;
}
