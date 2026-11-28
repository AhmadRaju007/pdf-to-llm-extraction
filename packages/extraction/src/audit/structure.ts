import { PDFArray, PDFDict, PDFHexString, PDFName, PDFStream, PDFString } from 'pdf-lib';
import type { PDFDocument, PDFObject } from 'pdf-lib';
import type { OcConfig } from './interpret.js';
import {
  decodeStreamText,
  describeValue,
  getArray,
  getDict,
  getName,
  getNumber,
  getText,
  lookup,
  refKey,
} from './pdfutil.js';
import type { TextSource } from './text-checks.js';
import type { Finding, Severity } from './types.js';

export interface StructureResult {
  findings: Finding[];
  sources: TextSource[];
}

const HIGH_ACTIONS = new Set(['JavaScript', 'Launch', 'SubmitForm', 'ImportData', 'GoToR', 'GoToE']);
const MEDIUM_ACTIONS = new Set(['URI', 'Named', 'Movie', 'Sound', 'Rendition', 'RichMediaExecute', 'GoTo3DView', 'ResetForm', 'Hide', 'SetOCGState']);

const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n)}...` : s);

export function buildOcConfig(doc: PDFDocument): OcConfig {
  const ctx = doc.context;
  const ocp = getDict(ctx, doc.catalog, 'OCProperties');
  const cfg: OcConfig = { hasOCProperties: ocp !== undefined, offKeys: new Set(), onKeys: new Set(), baseOff: false };
  if (!ocp) return cfg;
  const d = getDict(ctx, ocp, 'D');
  cfg.baseOff = getName(ctx, d, 'BaseState') === 'OFF';
  for (const o of getArray(ctx, d, 'OFF')?.asArray() ?? []) {
    const k = refKey(o);
    if (k) cfg.offKeys.add(k);
  }
  for (const o of getArray(ctx, d, 'ON')?.asArray() ?? []) {
    const k = refKey(o);
    if (k) cfg.onKeys.add(k);
  }
  return cfg;
}

export function ocPropertiesFinding(doc: PDFDocument, cfg: OcConfig): Finding[] {
  if (!cfg.hasOCProperties) return [];
  const ocgs = getArray(doc.context, getDict(doc.context, doc.catalog, 'OCProperties'), 'OCGs')?.size() ?? 0;
  const off = cfg.baseOff ? `BaseState OFF (${cfg.onKeys.size} ON)` : `${cfg.offKeys.size} OFF`;
  return [
    {
      check: 'hidden_text',
      severity: cfg.offKeys.size > 0 || cfg.baseOff ? 'high' : 'medium',
      detail: `catalog /OCProperties present: ${ocgs} optional content group(s), ${off} (hidden layers possible)`,
    },
  ];
}

function walkDicts(o: PDFObject | undefined, visit: (d: PDFDict) => void, depth = 0): void {
  if (depth > 6 || o === undefined) return;
  if (o instanceof PDFDict) {
    visit(o);
    for (const [, v] of o.entries()) walkDicts(v, visit, depth + 1);
  } else if (o instanceof PDFArray) {
    for (const v of o.asArray()) walkDicts(v, visit, depth + 1);
  }
}

export function auditStructure(doc: PDFDocument, bytes: Uint8Array, max: number): StructureResult {
  const ctx = doc.context;
  const findings: Finding[] = [];
  const sources: TextSource[] = [];
  const seen = new Set<string>();
  const add = (severity: Severity, detail: string, evidence?: string): void => {
    const key = `${severity}|${detail}|${evidence ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ check: 'outside_page', severity, detail, ...(evidence !== undefined ? { evidence: clip(evidence, max) } : {}) });
  };
  const addSource = (label: string, text: string | undefined): void => {
    if (text !== undefined && text.length > 0) sources.push({ label, text, kind: 'outside' });
  };

  // file level: incremental updates, trailing data, encryption
  const latin = new TextDecoder('latin1').decode(bytes);
  const eofs = [...latin.matchAll(/%%EOF/g)];
  if (eofs.length > 1) add('medium', `file contains ${eofs.length} %%EOF markers (incremental updates: earlier revisions may hold different content)`);
  const lastEof = eofs[eofs.length - 1];
  if (lastEof) {
    const tail = latin.slice(lastEof.index + 5);
    if (tail.trim().length > 0) add('medium', `${tail.trim().length} non-whitespace byte(s) after the final %%EOF`, tail.trim());
  }
  if (ctx.trailerInfo.Encrypt) add('medium', 'document is encrypted (/Encrypt in trailer)');

  // Info dictionary: print all keys and values
  const info = lookup(ctx, ctx.trailerInfo.Info);
  if (info instanceof PDFDict) {
    for (const [k, v] of info.entries()) {
      const value = describeValue(ctx, v);
      add('info', `Info /${k.decodeText()}`, value);
      addSource(`Info /${k.decodeText()}`, value);
    }
  }

  // catalog
  const catalog = doc.catalog;
  add('info', `catalog entries: ${[...catalog.keys()].map((k) => k.decodeText()).join(', ')}`);
  const meta = lookup(ctx, catalog.get(PDFName.of('Metadata')));
  if (meta instanceof PDFStream) {
    let xmp = '';
    try {
      xmp = decodeStreamText(meta);
    } catch (err) {
      add('medium', `XMP /Metadata stream could not be decoded: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (xmp) {
      add('medium', `XMP /Metadata stream present (${xmp.length} chars)`, xmp);
      addSource('XMP metadata', xmp);
    }
  }
  const oa = lookup(ctx, catalog.get(PDFName.of('OpenAction')));
  if (oa instanceof PDFArray) add('info', '/OpenAction is a destination array (no action)', oa.asArray().map((x) => x.toString()).join(' '));
  const names = getDict(ctx, catalog, 'Names');
  if (names) {
    for (const k of names.keys()) {
      const key = k.decodeText();
      if (key === 'JavaScript') add('high', 'catalog /Names has a /JavaScript name tree');
      else if (key === 'EmbeddedFiles') add('high', 'catalog /Names has an /EmbeddedFiles name tree');
      else add('medium', `catalog /Names has a /${key} name tree`);
    }
  }
  if (getDict(ctx, catalog, 'AA')) add('medium', 'catalog has an /AA additional-actions dictionary');

  // generic object walk
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    const where = `obj ${ref.objectNumber}`;
    const dictHolder = obj instanceof PDFStream ? obj.dict : obj instanceof PDFDict ? obj : undefined;
    if (obj instanceof PDFStream) {
      const type = getName(ctx, obj.dict, 'Type');
      const sub = getName(ctx, obj.dict, 'Subtype');
      if (type === 'EmbeddedFile') add('high', `${where}: embedded file stream`, describeValue(ctx, obj.dict));
      if (type === 'Metadata' && obj !== meta && sub === 'XML') {
        try {
          const t = decodeStreamText(obj);
          add('medium', `${where}: additional XMP metadata stream`, t);
          addSource(`${where} XMP metadata`, t);
        } catch {
          add('medium', `${where}: metadata stream could not be decoded`);
        }
      }
    }
    walkDicts(dictHolder, (d) => {
      const s = getName(ctx, d, 'S');
      if (s && HIGH_ACTIONS.has(s)) {
        const code = getText(ctx, d, 'JS') ?? getText(ctx, d, 'URI') ?? getText(ctx, d, 'F');
        add('high', `${where}: /${s} action`, code);
        addSource(`${where} /${s} action`, code);
      } else if (s && MEDIUM_ACTIONS.has(s)) {
        const uri = getText(ctx, d, 'URI');
        add('medium', `${where}: /${s} action`, uri);
        addSource(`${where} /${s} action`, uri);
      }
      if (d.has(PDFName.of('JS')) && !(s && HIGH_ACTIONS.has(s))) {
        const code = getText(ctx, d, 'JS');
        add('high', `${where}: /JS entry (JavaScript)`, code);
        addSource(`${where} /JS`, code);
      }
      if (d.has(PDFName.of('AA'))) add('medium', `${where}: /AA additional-actions dictionary`);
      if (d.has(PDFName.of('EF')) || getName(ctx, d, 'Type') === 'Filespec') {
        add('high', `${where}: file specification / embedded file`, describeValue(ctx, d.get(PDFName.of('UF')) ?? d.get(PDFName.of('F'))));
      }
      if (d.has(PDFName.of('XFA'))) add('medium', `${where}: /XFA form data`);
      if (d.has(PDFName.of('RichMedia')) || getName(ctx, d, 'Subtype') === '3D' || getName(ctx, d, 'Subtype') === 'RichMedia') {
        add('medium', `${where}: rich media / 3D content`);
      }
      const title = d.get(PDFName.of('Title'));
      if ((title instanceof PDFString || title instanceof PDFHexString) && (d.has(PDFName.of('Parent')) || d.has(PDFName.of('Dest')) || d.has(PDFName.of('A')) || d.has(PDFName.of('First')))) {
        const t = title.decodeText();
        add('medium', `${where}: outline (bookmark) entry`, t);
        addSource(`${where} outline title`, t);
      }
    });
  }

  // annotations
  doc.getPages().forEach((page, pi) => {
    const annots = page.node.Annots();
    annots?.asArray().forEach((a, ai) => {
      const d = lookup(ctx, a);
      if (!(d instanceof PDFDict)) return;
      const sub = getName(ctx, d, 'Subtype') ?? '?';
      const flags = getNumber(ctx, d, 'F') ?? 0;
      const fields: Record<string, string> = {};
      for (const key of ['Contents', 'T', 'Subj', 'RC', 'TU', 'V', 'NM']) {
        const t = getText(ctx, d, key);
        if (t !== undefined && t.length > 0) {
          fields[key] = t;
          addSource(`page ${pi + 1} annotation #${ai + 1} /${key}`, t);
        }
      }
      const act = getDict(ctx, d, 'A');
      const uri = getText(ctx, act, 'URI');
      if (uri) fields.URI = uri;
      const hidden = (flags & 2) !== 0 || (flags & 32) !== 0;
      const hasText = Object.keys(fields).length > 0;
      const sev: Severity = sub === 'FileAttachment' || (hidden && hasText) ? 'high' : 'medium';
      add(sev, `page ${pi + 1} annotation #${ai + 1} /${sub}${hidden ? ' (hidden/noview flag)' : ''}`, JSON.stringify(fields));
    });
  });

  // AcroForm
  const form = getDict(ctx, catalog, 'AcroForm');
  if (form) {
    const walk = (fields: PDFArray | undefined, prefix: string, depth: number): void => {
      if (!fields || depth > 8) return;
      for (const f of fields.asArray()) {
        const fd = lookup(ctx, f);
        if (!(fd instanceof PDFDict)) continue;
        const t = getText(ctx, fd, 'T');
        const name = t !== undefined ? (prefix ? `${prefix}.${t}` : t) : prefix;
        const kids = getArray(ctx, fd, 'Kids');
        const hasValue = fd.has(PDFName.of('V')) || fd.has(PDFName.of('FT'));
        if (hasValue) {
          const v = getText(ctx, fd, 'V');
          const dv = getText(ctx, fd, 'DV');
          const tu = getText(ctx, fd, 'TU');
          add(
            'medium',
            `AcroForm field "${name}" (${getName(ctx, fd, 'FT') ?? '?'})`,
            JSON.stringify({ V: v, DV: dv, TU: tu }),
          );
          addSource(`AcroForm field "${name}" /V`, v);
          addSource(`AcroForm field "${name}" /DV`, dv);
          addSource(`AcroForm field "${name}" /TU`, tu);
        }
        walk(kids, name, depth + 1);
      }
    };
    walk(getArray(ctx, form, 'Fields'), '', 0);
    if (form.has(PDFName.of('XFA'))) add('medium', 'AcroForm has /XFA data');
  }

  return { findings, sources };
}

