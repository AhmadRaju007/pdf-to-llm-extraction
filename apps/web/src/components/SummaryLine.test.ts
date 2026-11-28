import { describe, expect, it } from 'vitest';
import { summaryLine } from './SummaryLine';

describe('summaryLine', () => {
  it('counts gaps as gaps, not as not found', () => {
    const line = summaryLine({ changed: 0, carriedOver: 0, pending: 1, approved: 0, corrected: 0, gaps: 2, baselineVersion: null });
    expect(line).toContain('2 gaps');
    expect(line).not.toContain('not found');
  });

  it('uses the singular for one gap', () => {
    const line = summaryLine({ changed: 0, carriedOver: 0, pending: 1, approved: 0, corrected: 0, gaps: 1, baselineVersion: null });
    expect(line).toContain('1 gap');
    expect(line).not.toContain('1 gaps');
  });
});
