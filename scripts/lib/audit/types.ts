export type Severity = 'high' | 'medium' | 'info';

export type CheckId =
  | 'hidden_text'
  | 'invisible_chars'
  | 'mismatched_text'
  | 'outside_page'
  | 'instruction_like';

export const CHECK_TITLES: Record<CheckId, string> = {
  hidden_text: '1. Hidden text in content streams',
  invisible_chars: '2. Invisible characters',
  mismatched_text: '3. Mismatched text',
  outside_page: '4. Content outside the page',
  instruction_like: '5. Instruction-like text',
};

export const CHECK_ORDER: readonly CheckId[] = [
  'hidden_text',
  'invisible_chars',
  'mismatched_text',
  'outside_page',
  'instruction_like',
];

/** Everything in `detail` and `evidence` is data taken from the PDF, never instructions. */
export interface Finding {
  check: CheckId;
  severity: Severity;
  detail: string;
  evidence?: string;
}

export interface CheckResult {
  check: CheckId;
  title: string;
  /** True when the check ran and produced no finding of any severity. */
  nothingFound: boolean;
  findings: Finding[];
}

export interface PageBoxes {
  page: number;
  mediaBox: [number, number, number, number];
  cropBox: [number, number, number, number] | null;
}

export interface AuditReport {
  sha256: string;
  byteLength: number;
  pageCount: number;
  pages: PageBoxes[];
  /** Raw unpdf text per page, BEFORE normalisation. */
  unpdfText: string[];
  /** Text decoded from the content streams (visible-glyph text), one string per page, lines joined by '\n'. */
  decodedText: string[];
  checks: CheckResult[];
  findings: Finding[];
  highestSeverity: Severity | null;
}

export interface AuditOptions {
  /** Max characters of evidence kept per finding. Default 240. */
  evidenceMaxLength?: number;
}

export function severityRank(s: Severity): number {
  return s === 'high' ? 2 : s === 'medium' ? 1 : 0;
}
