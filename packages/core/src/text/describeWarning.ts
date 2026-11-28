export interface WarningView {
  code: string;
  message: string;
}

const MAX_EXCERPT = 160;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

function clip(s: string): string {
  return s.length > MAX_EXCERPT ? `${s.slice(0, MAX_EXCERPT)}…` : s;
}

/**
 * Turns a stored parse warning into one readable sentence. Total: strings (older rows) and unknown
 * shapes are handled, and the output never contains "[object Object]".
 */
export function describeParseWarning(w: unknown): WarningView {
  if (typeof w === 'string') return { code: 'parse_warning', message: w };
  const code = isRecord(w) && typeof w.code === 'string' && w.code !== '' ? w.code : 'parse_warning';
  if (isRecord(w)) {
    if (code === 'invisible_chars_stripped' && typeof w.count === 'number' && Array.isArray(w.codepoints)) {
      const cps = w.codepoints.filter((c): c is string => typeof c === 'string');
      const list = cps.length > 0 ? ` (${cps.join(', ')})` : '';
      return {
        code,
        message: `Removed ${w.count} invisible ${plural(w.count, 'character', 'characters')} from the text${list}.`,
      };
    }
    if (code === 'unusual_whitespace_replaced' && typeof w.count === 'number') {
      return {
        code,
        message:
          w.count === 1
            ? 'Replaced 1 unusual space character with a plain space.'
            : `Replaced ${w.count} unusual space characters with plain spaces.`,
      };
    }
    if (code === 'instruction_like_text' && Array.isArray(w.matches)) {
      const excerpts = w.matches
        .map((m) => (isRecord(m) && typeof m.excerpt === 'string' ? `"${clip(m.excerpt)}"` : null))
        .filter((e): e is string => e !== null);
      if (excerpts.length > 0) {
        return {
          code,
          message: `The text contains wording that looks like an instruction to the extractor or a reviewer: ${excerpts.join('; ')}`,
        };
      }
    }
  }
  return { code, message: `The parser reported a warning (${code}).` };
}
