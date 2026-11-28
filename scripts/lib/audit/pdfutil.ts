import {
  PDFArray,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
  decodePDFRawStream,
} from 'pdf-lib';
import type { PDFContext, PDFObject } from 'pdf-lib';

export function lookup(ctx: PDFContext, o: PDFObject | undefined): PDFObject | undefined {
  return o === undefined ? undefined : ctx.lookup(o);
}

export function getDict(ctx: PDFContext, d: PDFDict | undefined, key: string): PDFDict | undefined {
  const v = lookup(ctx, d?.get(PDFName.of(key)));
  if (v instanceof PDFDict) return v;
  if (v instanceof PDFStream) return v.dict;
  return undefined;
}

export function getArray(ctx: PDFContext, d: PDFDict | undefined, key: string): PDFArray | undefined {
  const v = lookup(ctx, d?.get(PDFName.of(key)));
  return v instanceof PDFArray ? v : undefined;
}

export function getName(ctx: PDFContext, d: PDFDict | undefined, key: string): string | undefined {
  const v = lookup(ctx, d?.get(PDFName.of(key)));
  return v instanceof PDFName ? v.decodeText() : undefined;
}

export function getNumber(ctx: PDFContext, d: PDFDict | undefined, key: string): number | undefined {
  const v = lookup(ctx, d?.get(PDFName.of(key)));
  return v instanceof PDFNumber ? v.asNumber() : undefined;
}

export function getText(ctx: PDFContext, d: PDFDict | undefined, key: string): string | undefined {
  const v = lookup(ctx, d?.get(PDFName.of(key)));
  if (v instanceof PDFString || v instanceof PDFHexString) return v.decodeText();
  if (v instanceof PDFName) return v.decodeText();
  if (v instanceof PDFRawStream) return decodeStreamText(v);
  return undefined;
}

export function decodeStreamBytes(s: PDFStream): Uint8Array {
  if (s instanceof PDFRawStream) return decodePDFRawStream(s).decode();
  return s.getContents();
}

export function decodeStreamText(s: PDFStream): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(decodeStreamBytes(s));
}

export function refKey(o: PDFObject | undefined): string | undefined {
  return o instanceof PDFRef ? `${o.objectNumber} ${o.generationNumber}` : undefined;
}

export function describeValue(ctx: PDFContext, v: PDFObject | undefined, depth = 0): string {
  const r = lookup(ctx, v);
  if (r === undefined) return '';
  if (r instanceof PDFString || r instanceof PDFHexString) return r.decodeText();
  if (r instanceof PDFName) return `/${r.decodeText()}`;
  if (r instanceof PDFNumber) return String(r.asNumber());
  if (r instanceof PDFArray && depth < 3) {
    return `[${r.asArray().map((x) => describeValue(ctx, x, depth + 1)).join(', ')}]`;
  }
  if (r instanceof PDFDict && depth < 3) {
    return `<<${[...r.entries()].map(([k, x]) => `${k.toString()} ${describeValue(ctx, x, depth + 1)}`).join(' ')}>>`;
  }
  if (r instanceof PDFStream) return `<stream ${describeValue(ctx, r.dict, depth + 1)}>`;
  return r.toString();
}

/** PDF text string: UTF-16BE with BOM, UTF-8 with BOM, else PDFDocEncoding (approximated by latin1). */
export function decodePdfTextString(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  return new TextDecoder('windows-1252').decode(bytes);
}
