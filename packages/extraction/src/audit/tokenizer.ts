export interface PdfString {
  kind: 'str';
  bytes: Uint8Array;
}
export interface PdfName {
  kind: 'name';
  name: string;
}
export interface PdfDictOperand {
  kind: 'dict';
  entries: Map<string, Operand>;
}
export type Operand = number | boolean | null | PdfString | PdfName | PdfDictOperand | Operand[];

export interface Operation {
  op: string;
  operands: Operand[];
}

const isWs = (c: number): boolean => c === 0 || c === 9 || c === 10 || c === 12 || c === 13 || c === 32;
const isDelim = (c: number): boolean =>
  c === 0x28 || c === 0x29 || c === 0x3c || c === 0x3e || c === 0x5b || c === 0x5d || c === 0x7b || c === 0x7d || c === 0x2f || c === 0x25;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

interface OpToken {
  kind: 'op';
  op: string;
}
type Item = Operand | OpToken;

function isOpToken(i: Item): i is OpToken {
  return typeof i === 'object' && i !== null && !Array.isArray(i) && (i as { kind?: string }).kind === 'op';
}

/** Minimal PDF content stream tokenizer (operands + operators, inline images skipped). */
export function parseOperations(bytes: Uint8Array): Operation[] {
  let pos = 0;
  const n = bytes.length;
  const ops: Operation[] = [];

  const skipWs = (): void => {
    while (pos < n) {
      const c = bytes[pos] as number;
      if (isWs(c)) pos++;
      else if (c === 0x25) {
        while (pos < n && bytes[pos] !== 10 && bytes[pos] !== 13) pos++;
      } else break;
    }
  };

  const readLiteralString = (): PdfString => {
    pos++; // (
    const out: number[] = [];
    let depth = 1;
    while (pos < n && depth > 0) {
      const c = bytes[pos++] as number;
      if (c === 0x5c) {
        const e = bytes[pos++];
        if (e === undefined) break;
        if (e === 0x6e) out.push(10);
        else if (e === 0x72) out.push(13);
        else if (e === 0x74) out.push(9);
        else if (e === 0x62) out.push(8);
        else if (e === 0x66) out.push(12);
        else if (e >= 0x30 && e <= 0x37) {
          let v = e - 0x30;
          for (let k = 0; k < 2; k++) {
            const d = bytes[pos];
            if (d !== undefined && d >= 0x30 && d <= 0x37) {
              v = v * 8 + (d - 0x30);
              pos++;
            } else break;
          }
          out.push(v & 0xff);
        } else if (e === 13) {
          if (bytes[pos] === 10) pos++;
        } else if (e === 10) {
          // line continuation
        } else out.push(e);
      } else if (c === 0x28) {
        depth++;
        out.push(c);
      } else if (c === 0x29) {
        depth--;
        if (depth > 0) out.push(c);
      } else out.push(c);
    }
    return { kind: 'str', bytes: Uint8Array.from(out) };
  };

  const readHexString = (): PdfString => {
    pos++; // <
    let hex = '';
    while (pos < n && bytes[pos] !== 0x3e) {
      const c = bytes[pos++] as number;
      if (!isWs(c)) hex += String.fromCharCode(c);
    }
    pos++; // >
    if (hex.length % 2 === 1) hex += '0';
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16) || 0;
    return { kind: 'str', bytes: out };
  };

  const readName = (): PdfName => {
    pos++; // /
    let s = '';
    while (pos < n) {
      const c = bytes[pos] as number;
      if (isWs(c) || isDelim(c)) break;
      pos++;
      if (c === 0x23 && pos + 1 < n) {
        const v = Number.parseInt(String.fromCharCode(bytes[pos] as number, bytes[pos + 1] as number), 16);
        if (!Number.isNaN(v)) {
          s += String.fromCharCode(v);
          pos += 2;
          continue;
        }
      }
      s += String.fromCharCode(c);
    }
    return { kind: 'name', name: s };
  };

  const readItem = (): Item | undefined => {
    skipWs();
    if (pos >= n) return undefined;
    const c = bytes[pos] as number;
    if (c === 0x28) return readLiteralString();
    if (c === 0x3c) {
      if (bytes[pos + 1] === 0x3c) {
        pos += 2;
        const entries = new Map<string, Operand>();
        for (;;) {
          skipWs();
          if (pos >= n) break;
          if (bytes[pos] === 0x3e && bytes[pos + 1] === 0x3e) {
            pos += 2;
            break;
          }
          const k = readItem();
          if (k === undefined) break;
          const v = readItem();
          if (v === undefined) break;
          if (typeof k === 'object' && k !== null && !Array.isArray(k) && 'kind' in k && k.kind === 'name' && !isOpToken(v)) {
            entries.set(k.name, v);
          }
        }
        return { kind: 'dict', entries };
      }
      return readHexString();
    }
    if (c === 0x5b) {
      pos++;
      const arr: Operand[] = [];
      for (;;) {
        skipWs();
        if (pos >= n) break;
        if (bytes[pos] === 0x5d) {
          pos++;
          break;
        }
        const it = readItem();
        if (it === undefined) break;
        if (!isOpToken(it)) arr.push(it);
      }
      return arr;
    }
    if (c === 0x2f) return readName();
    if (c === 0x29 || c === 0x3e || c === 0x5d || c === 0x7b || c === 0x7d) {
      pos++;
      return readItem();
    }
    const start = pos;
    while (pos < n) {
      const d = bytes[pos] as number;
      if (isWs(d) || isDelim(d)) break;
      pos++;
    }
    const tok = String.fromCharCode(...bytes.subarray(start, pos));
    if (NUMBER.test(tok)) return Number.parseFloat(tok);
    if (tok === 'true') return true;
    if (tok === 'false') return false;
    if (tok === 'null') return null;
    return { kind: 'op', op: tok };
  };

  const skipInlineImage = (): void => {
    // after BI: key/value pairs until ID, then binary data until EI
    for (;;) {
      const it = readItem();
      if (it === undefined) return;
      if (isOpToken(it) && it.op === 'ID') break;
    }
    pos++; // single whitespace after ID
    while (pos < n) {
      if (
        bytes[pos] === 0x45 &&
        bytes[pos + 1] === 0x49 &&
        (pos === 0 || isWs(bytes[pos - 1] as number)) &&
        (pos + 2 >= n || isWs(bytes[pos + 2] as number))
      ) {
        pos += 2;
        return;
      }
      pos++;
    }
  };

  let operands: Operand[] = [];
  for (;;) {
    const it = readItem();
    if (it === undefined) break;
    if (isOpToken(it)) {
      if (it.op === 'BI') {
        skipInlineImage();
        ops.push({ op: 'BI', operands: [] });
      } else ops.push({ op: it.op, operands });
      operands = [];
    } else operands.push(it);
  }
  return ops;
}

export function operandNumber(o: Operand | undefined): number {
  return typeof o === 'number' ? o : 0;
}

export function operandName(o: Operand | undefined): string | undefined {
  return typeof o === 'object' && o !== null && !Array.isArray(o) && o.kind === 'name' ? o.name : undefined;
}

export function operandString(o: Operand | undefined): Uint8Array | undefined {
  return typeof o === 'object' && o !== null && !Array.isArray(o) && o.kind === 'str' ? o.bytes : undefined;
}
