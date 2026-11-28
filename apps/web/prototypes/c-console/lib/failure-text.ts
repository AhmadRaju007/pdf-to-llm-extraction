import { messageForCode } from '@/lib/errors';

/** The version's own failure message (more specific than the per-code text), else the text for its code. */
export function failureText(document: { errorCode: string | null; errorMessage: string | null }): string | null {
  return document.errorMessage?.trim() ? document.errorMessage : messageForCode(document.errorCode);
}
