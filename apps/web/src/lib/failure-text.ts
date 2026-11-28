import { messageForCode } from '@/lib/errors';

interface FailedVersion {
  errorCode: string | null;
  errorMessage: string | null;
}

/** The failed version's own message (more specific than the per-code text), else the text for its code. */
export function failureText(version: FailedVersion): string | null {
  if (version.errorMessage?.trim()) return version.errorMessage;
  return messageForCode(version.errorCode);
}
