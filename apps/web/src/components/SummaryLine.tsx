import type { DocumentDetail } from '@lomi/core';

export function summaryLine(summary: DocumentDetail['summary']): string {
  const parts: string[] = [];
  if (summary.baselineVersion !== null) {
    parts.push(`${summary.changed} changed since v${summary.baselineVersion}`);
    parts.push(`${summary.carriedOver} carried over`);
  }
  parts.push(`${summary.pending} pending`, `${summary.approved} approved`, `${summary.corrected} corrected`);
  if (summary.baselineVersion === null) parts.push(`${summary.carriedOver} carried over`);
  parts.push(`${summary.gaps} ${summary.gaps === 1 ? 'gap' : 'gaps'}`);
  return parts.join(', ');
}
