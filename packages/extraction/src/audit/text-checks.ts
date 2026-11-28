import { findInstructionLike, findInvisibleChars, findUnusualWhitespace, isInvisibleCodePoint, normaliseText } from '@lomi/core';
import type { Finding, Severity } from './types.js';

export interface TextSource {
  label: string;
  text: string;
  /** visible: text a reader sees on the page. other: hidden or out-of-page carrier (metadata, annotation, CMap...). */
  kind: 'visible' | 'outside';
}

/** Makes invisible characters visible as <U+XXXX> and truncates. */
export function showable(s: string, max: number): string {
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0) as number;
    out += isInvisibleCodePoint(cp) || cp === 0x09 || cp === 0xa0 || (cp >= 0x2000 && cp <= 0x200a) || cp === 0x3000 || cp === 0x202f || cp === 0x205f || cp === 0x1680
      ? `<U+${cp.toString(16).toUpperCase().padStart(4, '0')}>`
      : ch;
  }
  return out.length > max ? `${out.slice(0, max)}...` : out;
}

export function invisibleCharFindings(sources: TextSource[], max: number): Finding[] {
  const out: Finding[] = [];
  for (const src of sources) {
    const groups = new Map<string, { sev: Severity; kind: string; indices: number[] }>();
    for (const h of findInvisibleChars(src.text)) {
      const g = groups.get(h.codepoint) ?? { sev: 'high' as Severity, kind: 'invisible character', indices: [] };
      g.indices.push(h.index);
      groups.set(h.codepoint, g);
    }
    for (const h of findUnusualWhitespace(src.text)) {
      if (groups.has(h.codepoint) && h.codepoint !== 'U+0009') continue;
      const g = groups.get(h.codepoint) ?? { sev: 'medium' as Severity, kind: 'unusual whitespace', indices: [] };
      g.indices.push(h.index);
      groups.set(h.codepoint, g);
    }
    for (const [cp, g] of groups) {
      const first = g.indices[0] as number;
      const from = Math.max(0, first - 20);
      out.push({
        check: 'invisible_chars',
        severity: g.sev,
        detail: `${src.label}: ${g.indices.length} x ${cp} (${g.kind}) at index ${g.indices.slice(0, 8).join(', ')}${g.indices.length > 8 ? ', ...' : ''}`,
        evidence: showable(src.text.slice(from, first + 20), max),
      });
    }
  }
  return out;
}

const HIGH_RISK_LOOKALIKE = /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Cherokee}＀-￯−‐-―﹘﹣]|(?![0-9])\p{Nd}/u;

export function lookalikeFindings(sources: TextSource[], max: number): Finding[] {
  const out: Finding[] = [];
  for (const src of sources) {
    if (src.kind !== 'visible') continue;
    const seen = new Set<string>();
    for (const token of src.text.split(/\s+/u)) {
      if (!/\p{Nd}/u.test(token) || !/[^\p{ASCII}]/u.test(token) || seen.has(token)) continue;
      seen.add(token);
      const odd = [...token].filter((c) => (c.codePointAt(0) as number) > 0x7f);
      const cps = odd.map((c) => `U+${(c.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, '0')}`).join(' ');
      const severity: Severity = odd.some((c) => HIGH_RISK_LOOKALIKE.test(c))
        ? 'high'
        : odd.every((c) => /[\p{S}\p{P}]/u.test(c))
          ? 'info'
          : 'medium';
      out.push({
        check: 'mismatched_text',
        severity,
        detail: `${src.label}: non-ASCII character(s) ${cps} inside a token containing digits (possible lookalike)`,
        evidence: showable(token, max),
      });
    }
  }
  return out;
}

export function instructionFindings(sources: TextSource[], max: number): Finding[] {
  const out: Finding[] = [];
  for (const src of sources) {
    for (const m of findInstructionLike(normaliseText(src.text).text)) {
      out.push({
        check: 'instruction_like',
        severity: src.kind === 'visible' ? 'medium' : 'high',
        detail: `${src.label}: instruction-like text (pattern ${m.pattern})`,
        evidence: showable(m.excerpt, max),
      });
    }
  }
  return out;
}
