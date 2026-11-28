import { PDFDict, PDFName, PDFNumber, PDFRawStream } from 'pdf-lib';
import type { PDFContext } from 'pdf-lib';
import { decodeStreamText, getArray, getDict, getName, getNumber, lookup } from './pdfutil.js';

export interface FontInfo {
  resourceName: string;
  baseFont: string;
  subtype: string;
  composite: boolean;
  encoding: string | null;
  hasDifferences: boolean;
  hasToUnicode: boolean;
  toUnicode: Map<number, string> | null;
  /** Raw ToUnicode CMap source (for scanning destinations). */
  toUnicodeSource: string | null;
  firstChar: number;
  widths: number[] | null;
  missingWidth: number;
}

function dst(hex: string): string {
  const bytes = hex.match(/../g) ?? [];
  const buf = Uint8Array.from(bytes.map((b) => Number.parseInt(b, 16)));
  return new TextDecoder('utf-16be').decode(buf);
}

/** Parses bfchar/bfrange sections of a ToUnicode CMap. */
export function parseToUnicode(src: string): Map<number, string> {
  const map = new Map<number, string>();
  for (const block of src.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of (block[1] ?? '').matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) {
      map.set(Number.parseInt(m[1] as string, 16), dst(m[2] as string));
    }
  }
  for (const block of src.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const body = block[1] ?? '';
    for (const m of body.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]*)>|\[([^\]]*)\])/g)) {
      const lo = Number.parseInt(m[1] as string, 16);
      const hi = Number.parseInt(m[2] as string, 16);
      if (hi - lo > 0xffff) continue;
      if (m[3] !== undefined) {
        const base = dst(m[3]);
        const last = base.codePointAt(base.length - 1) ?? 0;
        const head = base.slice(0, Math.max(0, base.length - 1));
        for (let c = lo; c <= hi; c++) map.set(c, head + String.fromCodePoint(last + (c - lo)));
      } else {
        const items = [...(m[4] ?? '').matchAll(/<([0-9a-fA-F]*)>/g)];
        items.forEach((it, i) => map.set(lo + i, dst(it[1] as string)));
      }
    }
  }
  return map;
}

export function loadFont(ctx: PDFContext, resourceName: string, fontDict: PDFDict): FontInfo {
  const subtype = getName(ctx, fontDict, 'Subtype') ?? '';
  const composite = subtype === 'Type0';
  const enc = lookup(ctx, fontDict.get(PDFName.of('Encoding')));
  let encoding: string | null = null;
  let hasDifferences = false;
  if (enc instanceof PDFName) encoding = enc.decodeText();
  else if (enc instanceof PDFDict) {
    encoding = getName(ctx, enc, 'BaseEncoding') ?? null;
    hasDifferences = getArray(ctx, enc, 'Differences') !== undefined;
  }
  const tu = lookup(ctx, fontDict.get(PDFName.of('ToUnicode')));
  let toUnicode: Map<number, string> | null = null;
  let toUnicodeSource: string | null = null;
  if (tu instanceof PDFRawStream) {
    toUnicodeSource = decodeStreamText(tu);
    toUnicode = parseToUnicode(toUnicodeSource);
  }
  const widthsArr = getArray(ctx, fontDict, 'Widths');
  const widths = widthsArr
    ? widthsArr.asArray().map((w) => {
        const r = lookup(ctx, w);
        return r instanceof PDFNumber ? r.asNumber() : 0;
      })
    : null;
  const descriptor = getDict(ctx, fontDict, 'FontDescriptor');
  return {
    resourceName,
    baseFont: getName(ctx, fontDict, 'BaseFont') ?? '',
    subtype,
    composite,
    encoding,
    hasDifferences,
    hasToUnicode: tu !== undefined,
    toUnicode,
    toUnicodeSource,
    firstChar: getNumber(ctx, fontDict, 'FirstChar') ?? 0,
    widths,
    missingWidth: getNumber(ctx, descriptor, 'MissingWidth') ?? 0,
  };
}

const win1252 = new TextDecoder('windows-1252');
const macRoman = new TextDecoder('macintosh');

export interface DecodedString {
  /** Text per the font's declared encoding (what glyphs the viewer draws, approximately). */
  glyphText: string;
  /** Text per the font's /ToUnicode map when present, else equals glyphText. */
  unicodeText: string;
  /** Total advance in 1/1000 text-space units, excluding Tc/Tw. */
  codes: number[];
  undecodable: boolean;
}

export function decodeString(font: FontInfo | undefined, bytes: Uint8Array): DecodedString {
  const codes: number[] = [];
  if (font?.composite) {
    for (let i = 0; i + 1 < bytes.length; i += 2) codes.push(((bytes[i] as number) << 8) | (bytes[i + 1] as number));
    if (bytes.length % 2 === 1) codes.push(bytes[bytes.length - 1] as number);
    const text = codes.map((c) => font.toUnicode?.get(c) ?? '�').join('');
    return { glyphText: text, unicodeText: text, codes, undecodable: font.toUnicode === null };
  }
  for (const b of bytes) codes.push(b);
  const glyphText = (font?.encoding === 'MacRomanEncoding' ? macRoman : win1252).decode(bytes);
  const glyphChars = [...glyphText];
  const unicodeText = font?.toUnicode
    ? codes.map((c, i) => font.toUnicode?.get(c) ?? glyphChars[i] ?? '').join('')
    : glyphText;
  return { glyphText, unicodeText, codes, undecodable: false };
}

/** Glyph advance in 1/1000 em (approximate when the font has no /Widths). */
export function glyphWidth(font: FontInfo | undefined, code: number): number {
  if (font?.widths) {
    const w = font.widths[code - font.firstChar];
    return w !== undefined && w > 0 ? w : font.missingWidth;
  }
  if (font?.baseFont.startsWith('Courier')) return 600;
  return 500;
}
