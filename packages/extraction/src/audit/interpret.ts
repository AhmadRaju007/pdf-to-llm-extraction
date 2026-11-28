import { PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFStream, PDFString } from 'pdf-lib';
import type { PDFContext, PDFObject } from 'pdf-lib';
import { decodeString, glyphWidth, loadFont } from './fonts.js';
import type { FontInfo } from './fonts.js';
import { decodePdfTextString, decodeStreamBytes, getArray, getDict, getName, getNumber, lookup, refKey } from './pdfutil.js';
import { operandName, operandNumber, operandString, parseOperations } from './tokenizer.js';
import type { Operand, Operation } from './tokenizer.js';
import type { CheckId, Finding, Severity } from './types.js';

type Matrix = [number, number, number, number, number, number];
type Box = [number, number, number, number];
type RGB = [number, number, number];

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const mul = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];
const apply = (m: Matrix, x: number, y: number): [number, number] => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];

export interface OcConfig {
  hasOCProperties: boolean;
  offKeys: Set<string>;
  onKeys: Set<string>;
  baseOff: boolean;
}

export interface TextRun {
  page: number;
  /** Text per the declared encoding. */
  text: string;
  /** Text per ToUnicode when present. */
  unicodeText: string;
  x: number;
  y: number;
  endX: number;
  size: number;
}

export interface InterpretResult {
  runs: TextRun[];
  findings: Finding[];
  /** Strings that carry text but were not shown on the page (ToUnicode destinations). */
  sideTexts: { label: string; text: string }[];
}

interface Paint {
  rgb: RGB | null;
}

interface GState {
  ctm: Matrix;
  fill: Paint;
  stroke: Paint;
  fillSpace: number | 'other';
  strokeSpace: number | 'other';
  fillAlpha: number;
  strokeAlpha: number;
  clipPresent: boolean;
  clip: Box | null;
  clipRectOnly: boolean;
  font: FontInfo | undefined;
  size: number;
  tc: number;
  tw: number;
  tz: number;
  tl: number;
  rise: number;
  mode: number;
}

interface McEntry {
  oc: 'off' | 'on' | null;
  actualText: string | undefined;
  shown: string;
}

interface Agg {
  check: CheckId;
  severity: Severity;
  detail: string;
  samples: string[];
  count: number;
}

const strip = (s: string): string => s.replace(/\s+/gu, '');
const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n)}...` : s);
const near = (a: RGB, b: RGB, eps: number): boolean => a.every((v, i) => Math.abs(v - (b[i] as number)) <= eps);
const fmtRgb = (c: RGB): string => c.map((v) => +v.toFixed(3)).join(' ');

function cmykToRgb(c: number, m: number, y: number, k: number): RGB {
  return [(1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k)];
}

function toRgb(v: number[]): RGB | null {
  if (v.length === 1) return [v[0] as number, v[0] as number, v[0] as number];
  if (v.length === 3) return [v[0] as number, v[1] as number, v[2] as number];
  if (v.length === 4) return cmykToRgb(v[0] as number, v[1] as number, v[2] as number, v[3] as number);
  return null;
}

export class ContentInterpreter {
  private readonly aggs = new Map<string, Agg>();
  private readonly runs: TextRun[] = [];
  private readonly sideTexts: { label: string; text: string }[] = [];
  private readonly fontCache = new WeakMap<PDFDict, FontInfo>();
  private readonly reportedFonts = new WeakSet<FontInfo>();
  private background: RGB = [1, 1, 1];

  constructor(
    private readonly ctx: PDFContext,
    private readonly pageNumber: number,
    private readonly pageBox: Box,
    private readonly oc: OcConfig,
    private readonly evidenceMax: number,
  ) {}

  run(content: Uint8Array, resources: PDFDict | undefined): InterpretResult {
    this.exec(content, resources, this.initialState(), 0, new Set(), []);
    const findings: Finding[] = [...this.aggs.values()].map((a) => ({
      check: a.check,
      severity: a.severity,
      detail: `Page ${this.pageNumber}: ${a.detail}${a.count > 1 ? ` (${a.count} occurrences)` : ''}`,
      ...(a.samples.length > 0 ? { evidence: a.samples.join(' | ') } : {}),
    }));
    return { runs: this.runs, findings, sideTexts: this.sideTexts };
  }

  private initialState(): GState {
    return {
      ctm: IDENTITY,
      fill: { rgb: [0, 0, 0] },
      stroke: { rgb: [0, 0, 0] },
      fillSpace: 1,
      strokeSpace: 1,
      fillAlpha: 1,
      strokeAlpha: 1,
      clipPresent: false,
      clip: null,
      clipRectOnly: false,
      font: undefined,
      size: 0,
      tc: 0,
      tw: 0,
      tz: 100,
      tl: 0,
      rise: 0,
      mode: 0,
    };
  }

  private add(check: CheckId, severity: Severity, detail: string, sample?: string): void {
    const key = `${check}|${severity}|${detail}`;
    let a = this.aggs.get(key);
    if (!a) {
      a = { check, severity, detail, samples: [], count: 0 };
      this.aggs.set(key, a);
    }
    a.count++;
    if (sample !== undefined && a.samples.length < 3) a.samples.push(JSON.stringify(clip(sample, this.evidenceMax)));
  }

  private spaceComps(resources: PDFDict | undefined, name: string): number | 'other' {
    if (name === 'DeviceGray' || name === 'CalGray' || name === 'G') return 1;
    if (name === 'DeviceRGB' || name === 'CalRGB' || name === 'RGB') return 3;
    if (name === 'DeviceCMYK' || name === 'CMYK') return 4;
    const cs = lookup(this.ctx, getDict(this.ctx, resources, 'ColorSpace')?.get(PDFName.of(name)));
    if (cs instanceof PDFArray) {
      const kind = lookup(this.ctx, cs.get(0));
      if (kind instanceof PDFName && kind.decodeText() === 'ICCBased') {
        const prof = lookup(this.ctx, cs.get(1));
        if (prof instanceof PDFStream) {
          const n = getNumber(this.ctx, prof.dict, 'N');
          if (n === 1 || n === 3 || n === 4) return n;
        }
      }
    }
    return 'other';
  }

  private initialPaint(comps: number | 'other'): Paint {
    if (comps === 1) return { rgb: [0, 0, 0] };
    if (comps === 3) return { rgb: [0, 0, 0] };
    if (comps === 4) return { rgb: [0, 0, 0] };
    return { rgb: null };
  }

  private ocStateOf(prop: PDFObject | undefined): 'off' | 'on' | null {
    const r = lookup(this.ctx, prop);
    if (!(r instanceof PDFDict)) return null;
    const type = getName(this.ctx, r, 'Type');
    const isOff = (key: string | undefined): boolean =>
      key === undefined ? false : this.oc.baseOff ? !this.oc.onKeys.has(key) : this.oc.offKeys.has(key);
    if (type === 'OCMD') {
      const g = r.get(PDFName.of('OCGs'));
      const list = lookup(this.ctx, g);
      const members = list instanceof PDFArray ? list.asArray() : g === undefined ? [] : [g];
      if (members.length > 0 && members.every((m) => isOff(refKey(m)))) return 'off';
      return 'on';
    }
    return isOff(refKey(prop)) ? 'off' : 'on';
  }

  private getFont(resources: PDFDict | undefined, name: string): FontInfo | undefined {
    const fd = getDict(this.ctx, getDict(this.ctx, resources, 'Font'), name);
    if (!fd) return undefined;
    const cached = this.fontCache.get(fd);
    if (cached) return cached;
    const info = loadFont(this.ctx, name, fd);
    this.fontCache.set(fd, info);
    this.reportFont(info);
    return info;
  }

  private reportFont(f: FontInfo): void {
    if (this.reportedFonts.has(f)) return;
    this.reportedFonts.add(f);
    const label = `font /${f.resourceName} (${f.baseFont || f.subtype})`;
    if (f.hasDifferences) {
      this.add('mismatched_text', 'medium', `${label} has an /Encoding /Differences array: glyph codes may be remapped, decoded text may not equal what is drawn`);
    }
    if (f.hasToUnicode) {
      this.add('mismatched_text', 'info', `${label} has a /ToUnicode CMap (${f.toUnicode?.size ?? 0} mappings)`);
      if (f.toUnicode) this.sideTexts.push({ label: `${label} /ToUnicode destinations`, text: [...f.toUnicode.values()].join('') });
      if (f.toUnicode && !f.composite) {
        const diffs: string[] = [];
        const dec = new TextDecoder('windows-1252');
        for (const [code, uni] of f.toUnicode) {
          if (code > 255) continue;
          const own = dec.decode(Uint8Array.of(code));
          if (own !== uni) diffs.push(`0x${code.toString(16)} ${JSON.stringify(own)} -> ${JSON.stringify(uni)}`);
        }
        if (diffs.length > 0) {
          this.add(
            'mismatched_text',
            'high',
            `${label} /ToUnicode maps ${diffs.length} code(s) to text different from the font encoding`,
            diffs.slice(0, 8).join('; '),
          );
        }
      }
    }
  }

  private exec(content: Uint8Array, resources: PDFDict | undefined, start: GState, depth: number, active: Set<string>, inheritedMc: McEntry[]): void {
    const ops: Operation[] = parseOperations(content);
    let gs = start;
    const stack: GState[] = [];
    const mc: McEntry[] = [...inheritedMc];
    let tm: Matrix = IDENTITY;
    let tlm: Matrix = IDENTITY;
    let path: Box | null = null;
    let pathRectOnly = true;
    let pathSegments = 0;
    let pendingClip = false;

    const extendPath = (x: number, y: number): void => {
      const [dx, dy] = apply(gs.ctm, x, y);
      path = path ? [Math.min(path[0], dx), Math.min(path[1], dy), Math.max(path[2], dx), Math.max(path[3], dy)] : [dx, dy, dx, dy];
    };

    const paintPath = (fill: boolean): void => {
      if (fill && path) {
        const pw = this.pageBox[2] - this.pageBox[0];
        const ph = this.pageBox[3] - this.pageBox[1];
        const area = Math.max(0, path[2] - path[0]) * Math.max(0, path[3] - path[1]);
        if (pw > 0 && ph > 0 && area >= 0.5 * pw * ph && gs.fill.rgb) this.background = gs.fill.rgb;
      }
      if (pendingClip) {
        const b: Box | null = path;
        const coversPage = b !== null && b[0] <= this.pageBox[0] && b[1] <= this.pageBox[1] && b[2] >= this.pageBox[2] && b[3] >= this.pageBox[3];
        if (!coversPage) {
          const prev = gs.clip;
          const merged: Box | null =
            b === null
              ? prev
              : prev
                ? [Math.max(prev[0], b[0]), Math.max(prev[1], b[1]), Math.min(prev[2], b[2]), Math.min(prev[3], b[3])]
                : b;
          gs = { ...gs, clipPresent: true, clip: merged, clipRectOnly: (gs.clipPresent ? gs.clipRectOnly : true) && pathRectOnly && pathSegments === 1 };
        }
      }
      path = null;
      pathRectOnly = true;
      pathSegments = 0;
      pendingClip = false;
    };

    const showString = (bytes: Uint8Array): void => {
      const d = decodeString(gs.font, bytes);
      const M = mul(tm, gs.ctm);
      const [ox, oy] = apply(M, 0, gs.rise);
      const det = M[0] * M[3] - M[1] * M[2];
      const effSize = Math.abs(gs.size) * Math.sqrt(Math.abs(det));
      const text = d.glyphText;
      const meaningful = strip(text).length > 0 || d.undecodable;

      if (meaningful) {
        const sample = text;
        const mode = gs.mode;
        if (mode === 3) this.add('hidden_text', 'high', 'text shown with render mode Tr 3 (invisible)', sample);
        if (mode === 7) this.add('hidden_text', 'high', 'text shown with render mode Tr 7 (clip only, nothing painted)', sample);
        if (mode >= 4 && mode <= 6) this.add('hidden_text', 'medium', `text shown with render mode Tr ${mode} (text also added to clipping path)`, sample);

        const usesFill = mode === 0 || mode === 2 || mode === 4 || mode === 6;
        const usesStroke = mode === 1 || mode === 2 || mode === 5 || mode === 6;
        const painted: RGB[] = [];
        let unknownPaint = false;
        if (usesFill) {
          if (gs.fill.rgb) painted.push(gs.fill.rgb);
          else unknownPaint = true;
        }
        if (usesStroke) {
          if (gs.stroke.rgb) painted.push(gs.stroke.rgb);
          else unknownPaint = true;
        }
        if (!unknownPaint && painted.length > 0 && painted.every((c) => near(c, this.background, 0.03))) {
          const isWhite = near(painted[0] as RGB, [1, 1, 1], 0.03);
          this.add(
            'hidden_text',
            'high',
            isWhite
              ? `text painted white (${fmtRgb(painted[0] as RGB)}) on a ${near(this.background, [1, 1, 1], 0.03) ? 'white' : 'non-white'} background`
              : `text colour (${fmtRgb(painted[0] as RGB)}) matches the page background (${fmtRgb(this.background)})`,
            sample,
          );
        }
        if ((usesFill && gs.fillAlpha === 0) || (!usesFill && usesStroke && gs.strokeAlpha === 0)) {
          this.add('hidden_text', 'high', 'text painted with opacity 0 (ExtGState /ca or /CA)', sample);
        }
        if (effSize < 2) {
          this.add('hidden_text', 'high', `text with effective font size ${effSize.toFixed(2)}pt (under 2pt; Tf size x text/ctm matrix)`, sample);
        }
        if (gs.tz === 0) this.add('hidden_text', 'high', 'text with Tz horizontal scaling 0', sample);
        const eps = 0.5;
        if (ox < this.pageBox[0] - eps || ox > this.pageBox[2] + eps || oy < this.pageBox[1] - eps || oy > this.pageBox[3] + eps) {
          this.add(
            'hidden_text',
            'high',
            `text positioned outside the page box [${this.pageBox.map((v) => +v.toFixed(1)).join(' ')}] (origin ${ox.toFixed(1)}, ${oy.toFixed(1)})`,
            sample,
          );
        }
        if (gs.clipPresent) {
          const c = gs.clip;
          if (c && (ox < c[0] - eps || ox > c[2] + eps || oy < c[1] - eps || oy > c[3] + eps)) {
            this.add('hidden_text', 'high', 'text origin lies outside the active clipping path', sample);
          } else if (!c || !gs.clipRectOnly) {
            this.add('hidden_text', 'medium', 'clipping path active around text (geometry approximate, bounding box only)', sample);
          }
        }
        for (const e of mc) {
          if (e.oc === 'off') this.add('hidden_text', 'high', 'text inside an optional content group that is OFF (hidden layer)', sample);
          else if (e.oc === 'on') this.add('hidden_text', 'medium', 'text inside an optional content group (layer, may be toggled)', sample);
        }
        if (d.unicodeText !== d.glyphText) {
          this.add(
            'mismatched_text',
            'high',
            `shown glyph text differs from its /ToUnicode text (font /${gs.font?.resourceName ?? '?'})`,
            `glyphs ${JSON.stringify(clip(d.glyphText, 80))} vs ToUnicode ${JSON.stringify(clip(d.unicodeText, 80))}`,
          );
        }
        if (d.undecodable) {
          this.add('mismatched_text', 'medium', `composite font /${gs.font?.resourceName ?? '?'} has no /ToUnicode: text cannot be decoded`);
        }
      }

      for (const e of mc) e.shown += d.unicodeText;

      // advance the text matrix
      const startX = ox;
      let m = tm;
      for (const code of d.codes) {
        const w = glyphWidth(gs.font, code);
        const tx = ((w / 1000) * gs.size + gs.tc + (code === 32 && !gs.font?.composite ? gs.tw : 0)) * (gs.tz / 100);
        m = mul([1, 0, 0, 1, tx, 0], m);
      }
      tm = m;
      const [endX] = apply(mul(tm, gs.ctm), 0, gs.rise);
      if (d.glyphText.length > 0) {
        this.runs.push({ page: this.pageNumber, text: d.glyphText, unicodeText: d.unicodeText, x: startX, y: oy, endX, size: effSize });
      }
    };

    const nextLine = (): void => {
      tlm = mul([1, 0, 0, 1, 0, -gs.tl], tlm);
      tm = tlm;
    };

    for (const { op, operands } of ops) {
      const num = (i: number): number => operandNumber(operands[i]);
      switch (op) {
        case 'q':
          stack.push(gs);
          break;
        case 'Q': {
          const prev = stack.pop();
          if (prev) gs = prev;
          break;
        }
        case 'cm':
          gs = { ...gs, ctm: mul([num(0), num(1), num(2), num(3), num(4), num(5)], gs.ctm) };
          break;
        case 'gs': {
          const name = operandName(operands[0]);
          const eg = name ? getDict(this.ctx, getDict(this.ctx, resources, 'ExtGState'), name) : undefined;
          if (eg) {
            const ca = getNumber(this.ctx, eg, 'ca');
            const CA = getNumber(this.ctx, eg, 'CA');
            gs = { ...gs, fillAlpha: ca ?? gs.fillAlpha, strokeAlpha: CA ?? gs.strokeAlpha };
          }
          break;
        }
        case 'g':
          gs = { ...gs, fill: { rgb: toRgb([num(0)]) }, fillSpace: 1 };
          break;
        case 'G':
          gs = { ...gs, stroke: { rgb: toRgb([num(0)]) }, strokeSpace: 1 };
          break;
        case 'rg':
          gs = { ...gs, fill: { rgb: toRgb([num(0), num(1), num(2)]) }, fillSpace: 3 };
          break;
        case 'RG':
          gs = { ...gs, stroke: { rgb: toRgb([num(0), num(1), num(2)]) }, strokeSpace: 3 };
          break;
        case 'k':
          gs = { ...gs, fill: { rgb: toRgb([num(0), num(1), num(2), num(3)]) }, fillSpace: 4 };
          break;
        case 'K':
          gs = { ...gs, stroke: { rgb: toRgb([num(0), num(1), num(2), num(3)]) }, strokeSpace: 4 };
          break;
        case 'cs': {
          const sp = this.spaceComps(resources, operandName(operands[0]) ?? '');
          gs = { ...gs, fillSpace: sp, fill: this.initialPaint(sp) };
          break;
        }
        case 'CS': {
          const sp = this.spaceComps(resources, operandName(operands[0]) ?? '');
          gs = { ...gs, strokeSpace: sp, stroke: this.initialPaint(sp) };
          break;
        }
        case 'sc':
        case 'scn':
        case 'SC':
        case 'SCN': {
          const isFill = op === 'sc' || op === 'scn';
          const nums = operands.filter((o): o is number => typeof o === 'number');
          const space = isFill ? gs.fillSpace : gs.strokeSpace;
          const patterned = operandName(operands[operands.length - 1]) !== undefined;
          const rgb = !patterned && space !== 'other' && nums.length === space ? toRgb(nums) : null;
          gs = isFill ? { ...gs, fill: { rgb } } : { ...gs, stroke: { rgb } };
          break;
        }
        // text state
        case 'Tf':
          gs = { ...gs, font: this.getFont(resources, operandName(operands[0]) ?? ''), size: num(1) };
          break;
        case 'Tc':
          gs = { ...gs, tc: num(0) };
          break;
        case 'Tw':
          gs = { ...gs, tw: num(0) };
          break;
        case 'Tz':
          gs = { ...gs, tz: num(0) };
          break;
        case 'TL':
          gs = { ...gs, tl: num(0) };
          break;
        case 'Ts':
          gs = { ...gs, rise: num(0) };
          break;
        case 'Tr':
          gs = { ...gs, mode: num(0) };
          break;
        case 'BT':
          tm = IDENTITY;
          tlm = IDENTITY;
          break;
        case 'ET':
          break;
        case 'Td':
          tlm = mul([1, 0, 0, 1, num(0), num(1)], tlm);
          tm = tlm;
          break;
        case 'TD':
          gs = { ...gs, tl: -num(1) };
          tlm = mul([1, 0, 0, 1, num(0), num(1)], tlm);
          tm = tlm;
          break;
        case 'Tm':
          tm = [num(0), num(1), num(2), num(3), num(4), num(5)];
          tlm = tm;
          break;
        case 'T*':
          nextLine();
          break;
        case 'Tj': {
          const s = operandString(operands[0]);
          if (s) showString(s);
          break;
        }
        case "'": {
          nextLine();
          const s = operandString(operands[0]);
          if (s) showString(s);
          break;
        }
        case '"': {
          gs = { ...gs, tw: num(0), tc: num(1) };
          nextLine();
          const s = operandString(operands[2]);
          if (s) showString(s);
          break;
        }
        case 'TJ': {
          const arr = operands[0];
          if (Array.isArray(arr)) {
            for (const it of arr) {
              if (typeof it === 'number') {
                tm = mul([1, 0, 0, 1, (-it / 1000) * gs.size * (gs.tz / 100), 0], tm);
              } else {
                const s = operandString(it);
                if (s) showString(s);
              }
            }
          }
          break;
        }
        // paths
        case 'm':
        case 'l':
          extendPath(num(0), num(1));
          pathRectOnly = pathRectOnly && op === 'm';
          pathSegments++;
          break;
        case 'c':
          extendPath(num(0), num(1));
          extendPath(num(2), num(3));
          extendPath(num(4), num(5));
          pathRectOnly = false;
          pathSegments++;
          break;
        case 'v':
        case 'y':
          extendPath(num(0), num(1));
          extendPath(num(2), num(3));
          pathRectOnly = false;
          pathSegments++;
          break;
        case 're': {
          const [x, y, w, h] = [num(0), num(1), num(2), num(3)];
          extendPath(x, y);
          extendPath(x + w, y + h);
          extendPath(x + w, y);
          extendPath(x, y + h);
          pathSegments++;
          break;
        }
        case 'h':
          break;
        case 'W':
        case 'W*':
          pendingClip = true;
          break;
        case 'n':
        case 'S':
        case 's':
          paintPath(false);
          break;
        case 'f':
        case 'F':
        case 'f*':
        case 'B':
        case 'B*':
        case 'b':
        case 'b*':
          paintPath(true);
          break;
        // marked content
        case 'BMC':
          mc.push({ oc: null, actualText: undefined, shown: '' });
          break;
        case 'BDC': {
          const tag = operandName(operands[0]);
          const props = operands[1];
          let propObj: PDFObject | undefined;
          let inline: Map<string, Operand> | undefined;
          if (Array.isArray(props) || props === undefined || props === null || typeof props !== 'object') {
            // no properties
          } else if (props.kind === 'name') {
            propObj = getDict(this.ctx, resources, 'Properties')?.get(PDFName.of(props.name));
          } else if (props.kind === 'dict') inline = props.entries;
          let actualText: string | undefined;
          if (inline) {
            const at = operandString(inline.get('ActualText'));
            if (at) actualText = decodePdfTextString(at);
          } else if (propObj) {
            const pd = lookup(this.ctx, propObj);
            if (pd instanceof PDFDict) {
              const at = lookup(this.ctx, pd.get(PDFName.of('ActualText')));
              if (at instanceof PDFString || at instanceof PDFHexString) actualText = at.decodeText();
            }
          }
          mc.push({ oc: tag === 'OC' ? (this.ocStateOf(propObj) ?? 'on') : null, actualText, shown: '' });
          break;
        }
        case 'EMC': {
          const e = mc.pop();
          if (e?.actualText !== undefined) {
            if (strip(e.actualText) === strip(e.shown)) {
              this.add('mismatched_text', 'info', 'marked content has /ActualText equal to the shown text', e.actualText);
            } else {
              this.add(
                'mismatched_text',
                'high',
                '/ActualText differs from the text actually shown in the marked content',
                `ActualText ${JSON.stringify(clip(e.actualText, 100))} vs shown ${JSON.stringify(clip(e.shown, 100))}`,
              );
            }
          }
          break;
        }
        case 'Do': {
          if (depth >= 8) break;
          const name = operandName(operands[0]);
          const xo = name ? getDict(this.ctx, resources, 'XObject')?.get(PDFName.of(name)) : undefined;
          const obj = lookup(this.ctx, xo);
          const key = refKey(xo);
          if (!(obj instanceof PDFStream) || getName(this.ctx, obj.dict, 'Subtype') !== 'Form') break;
          if (key !== undefined && active.has(key)) break;
          const matrixArr = getArray(this.ctx, obj.dict, 'Matrix');
          const nums = matrixArr?.asArray().map((x) => {
            const r = lookup(this.ctx, x);
            return r instanceof PDFNumber ? r.asNumber() : 0;
          });
          const fm: Matrix = nums && nums.length === 6 ? (nums as Matrix) : IDENTITY;
          const formRes = getDict(this.ctx, obj.dict, 'Resources') ?? resources;
          const ocRef = obj.dict.get(PDFName.of('OC'));
          const ocState = ocRef ? (this.ocStateOf(ocRef) ?? 'on') : null;
          if (ocState === 'off') this.add('hidden_text', 'high', `form XObject /${name} belongs to an optional content group that is OFF`);
          let bytes: Uint8Array;
          try {
            bytes = decodeStreamBytes(obj);
          } catch (err) {
            this.add('hidden_text', 'medium', `form XObject /${name} could not be decoded: ${err instanceof Error ? err.message : String(err)}`);
            break;
          }
          const next = new Set(active);
          if (key !== undefined) next.add(key);
          const inner: GState = { ...gs, ctm: mul(fm, gs.ctm) };
          const innerMc: McEntry[] = ocState !== null ? [...mc, { oc: ocState, actualText: undefined, shown: '' }] : [...mc];
          this.exec(bytes, formRes, inner, depth + 1, next, innerMc);
          break;
        }
        default:
          break;
      }
    }
  }
}

