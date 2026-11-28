import { normaliseText } from '@lomi/core';
import type { ParseWarning } from '@lomi/core';
import { extractText, getDocumentProxy, getResolvedPDFJS } from 'unpdf';

/** Must equal the pinned `unpdf` version in package.json (checked by a test). */
export const UNPDF_VERSION = '2.2.3';

export interface ParsedPdf {
  text: string;
  parser: string;
  warnings: ParseWarning[];
}

export type ParseResult =
  | { ok: true; data: ParsedPdf }
  | { ok: false; error: { code: 'invalid_file'; message: string; kind: ParseFailureKind } };

/** Why a PDF could not be parsed: it needs a password, or it is damaged / not readable as a PDF. */
export type ParseFailureKind = 'password' | 'damaged';

/** pdf.js signals a password-protected file with a PasswordException (NEED_PASSWORD = 1, INCORRECT_PASSWORD = 2). */
export function classifyParseError(err: unknown): ParseFailureKind {
  return err instanceof Error && err.name === 'PasswordException' ? 'password' : 'damaged';
}

/**
 * Raw (un-normalised) text of all pages, each visual line terminated by '\n'.
 * unpdf's merged `extractText` keeps line breaks (pdf.js `hasEOL`), pages are joined by a newline.
 */
export async function extractRawText(bytes: Uint8Array): Promise<{ raw: string; pages: number; pdfjsVersion: string }> {
  // pdf.js may transfer/detach the buffer it is given, so hand it a copy
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  try {
    const { text, totalPages } = await extractText(pdf, { mergePages: true });
    const pdfjs = await getResolvedPDFJS();
    const raw = text.length > 0 && !text.endsWith('\n') ? `${text}\n` : text;
    return { raw, pages: totalPages, pdfjsVersion: pdfjs.version };
  } finally {
    await pdf.loadingTask.destroy();
  }
}

export async function parsePdf(bytes: Uint8Array): Promise<ParsedPdf> {
  const { raw, pdfjsVersion } = await extractRawText(bytes);
  const { text, warnings } = normaliseText(raw);
  return { text, parser: `unpdf@${UNPDF_VERSION} (pdfjs ${pdfjsVersion})`, warnings };
}

export async function safeParsePdf(bytes: Uint8Array): Promise<ParseResult> {
  try {
    return { ok: true, data: await parsePdf(bytes) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: { code: 'invalid_file', message, kind: classifyParseError(err) } };
  }
}
