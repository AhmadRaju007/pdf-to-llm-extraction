import { createHash } from 'node:crypto';
import { PDFArray, PDFDocument, PDFStream } from 'pdf-lib';
import type { PDFPage } from 'pdf-lib';
import { extractText, getDocumentProxy } from 'unpdf';
import { ContentInterpreter } from './interpret.js';
import type { TextRun } from './interpret.js';
import { decodeStreamBytes, lookup } from './pdfutil.js';
import { auditStructure, buildOcConfig, ocPropertiesFinding } from './structure.js';
import { instructionFindings, invisibleCharFindings, lookalikeFindings, showable } from './text-checks.js';
import type { TextSource } from './text-checks.js';
import { CHECK_ORDER, CHECK_TITLES, severityRank } from './types.js';
import type { AuditOptions, AuditReport, CheckId, Finding, PageBoxes, Severity } from './types.js';

type Box = [number, number, number, number];

const strip = (s: string): string => s.replace(/\s+/gu, '');

function buildLines(runs: TextRun[], pick: (r: TextRun) => string): string[] {
  const lines: string[] = [];
  let lastY: number | null = null;
  let lastEnd = 0;
  for (const r of runs) {
    const t = pick(r);
    if (lastY === null || Math.abs(r.y - lastY) > 0.5) {
      lines.push(t);
    } else {
      const cur = lines[lines.length - 1] ?? '';
      const gap = r.x - lastEnd;
      const sep = gap > 0.15 * Math.max(r.size, 1) && !/\s$/u.test(cur) && !/^\s/u.test(t) ? ' ' : '';
      lines[lines.length - 1] = cur + sep + t;
    }
    lastY = r.y;
    lastEnd = r.endX;
  }
  return lines;
}

function readPageContent(page: PDFPage, findings: Finding[], pageNo: number): Uint8Array {
  const ctx = page.doc.context;
  const c = page.node.Contents();
  const streams: PDFStream[] = [];
  if (c instanceof PDFStream) streams.push(c);
  else if (c instanceof PDFArray) {
    for (const item of c.asArray()) {
      const s = lookup(ctx, item);
      if (s instanceof PDFStream) streams.push(s);
    }
  }
  const parts: Uint8Array[] = [];
  for (const s of streams) {
    try {
      parts.push(decodeStreamBytes(s));
    } catch (err) {
      findings.push({
        check: 'hidden_text',
        severity: 'medium',
        detail: `Page ${pageNo}: a content stream could not be decoded, its text was not inspected (${err instanceof Error ? err.message : String(err)})`,
      });
    }
    parts.push(Uint8Array.of(10));
  }
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function boxOf(r: { x: number; y: number; width: number; height: number }): Box {
  return [r.x, r.y, r.x + r.width, r.y + r.height];
}

export async function auditPdf(bytes: Uint8Array, opts: AuditOptions = {}): Promise<AuditReport> {
  const max = opts.evidenceMaxLength ?? 240;
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
  const pages = doc.getPages();
  const oc = buildOcConfig(doc);

  const proxy = await getDocumentProxy(new Uint8Array(bytes));
  let unpdfPages: string[];
  try {
    unpdfPages = (await extractText(proxy, { mergePages: false })).text;
  } finally {
    await proxy.loadingTask.destroy();
  }

  const findings: Finding[] = [...ocPropertiesFinding(doc, oc)];
  const sources: TextSource[] = [];
  const pageBoxes: PageBoxes[] = [];
  const decodedPages: string[] = [];

  pages.forEach((page, i) => {
    const pageNo = i + 1;
    const media = boxOf(page.getMediaBox());
    const cropArr = page.node.CropBox();
    const crop = cropArr instanceof PDFArray ? boxOf(cropArr.asRectangle()) : null;
    pageBoxes.push({ page: pageNo, mediaBox: media, cropBox: crop });
    const eff: Box = crop
      ? [Math.max(media[0], crop[0]), Math.max(media[1], crop[1]), Math.min(media[2], crop[2]), Math.min(media[3], crop[3])]
      : media;

    const content = readPageContent(page, findings, pageNo);
    const interp = new ContentInterpreter(doc.context, pageNo, eff, oc, max);
    const res = interp.run(content, page.node.Resources());
    findings.push(...res.findings);

    const glyphLines = buildLines(res.runs, (r) => r.text);
    const uniLines = buildLines(res.runs, (r) => r.unicodeText);
    const decoded = glyphLines.join('\n');
    decodedPages.push(decoded);

    const unpdf = unpdfPages[i] ?? '';
    sources.push({ label: `unpdf text (page ${pageNo})`, text: unpdf, kind: 'visible' });
    sources.push({ label: `content-stream text (page ${pageNo})`, text: decoded, kind: 'visible' });
    const uni = uniLines.join('\n');
    if (uni !== decoded) sources.push({ label: `content-stream ToUnicode text (page ${pageNo})`, text: uni, kind: 'visible' });
    for (const s of res.sideTexts) sources.push({ label: `page ${pageNo} ${s.label}`, text: s.text, kind: 'outside' });

    // decoded content-stream text vs unpdf text, whitespace-insensitive
    const dec = glyphLines.map(strip).filter((l) => l.length > 0);
    const un = unpdf.split('\n').map(strip).filter((l) => l.length > 0);
    if (dec.join('') !== un.join('')) {
      const decOnly = dec.filter((l) => !un.includes(l));
      const unOnly = un.filter((l) => !dec.includes(l));
      for (const l of decOnly) {
        findings.push({ check: 'mismatched_text', severity: 'high', detail: `Page ${pageNo}: line decoded from the content stream is not in the unpdf text`, evidence: showable(l, max) });
      }
      for (const l of unOnly) {
        findings.push({ check: 'mismatched_text', severity: 'high', detail: `Page ${pageNo}: unpdf text line is not in the text decoded from the content stream`, evidence: showable(l, max) });
      }
      if (decOnly.length === 0 && unOnly.length === 0) {
        findings.push({ check: 'mismatched_text', severity: 'medium', detail: `Page ${pageNo}: same lines but in a different order (or split differently) between content stream and unpdf text` });
      }
    }
  });

  const structure = auditStructure(doc, bytes, max);
  findings.push(...structure.findings);
  sources.push(...structure.sources);

  findings.push(...invisibleCharFindings(sources, max));
  findings.push(...lookalikeFindings(sources, max));
  findings.push(...instructionFindings(sources, max));

  const checks = CHECK_ORDER.map((check: CheckId) => {
    const list = findings
      .filter((f) => f.check === check)
      .toSorted((a, b) => severityRank(b.severity) - severityRank(a.severity));
    return { check, title: CHECK_TITLES[check], nothingFound: list.length === 0, findings: list };
  });
  let highest: Severity | null = null;
  for (const f of findings) if (highest === null || severityRank(f.severity) > severityRank(highest)) highest = f.severity;

  return {
    sha256: createHash('sha256').update(bytes).digest('hex'),
    byteLength: bytes.length,
    pageCount: pages.length,
    pages: pageBoxes,
    unpdfText: unpdfPages,
    decodedText: decodedPages,
    checks,
    findings: checks.flatMap((c) => c.findings),
    highestSeverity: highest,
  };
}

