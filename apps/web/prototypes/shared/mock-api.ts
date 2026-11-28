/*
 * In-memory mock of the API for the prototypes. It answers every fetch to MOCK_API_ORIGIN from the
 * recorded fixtures in e2e/fixtures and keeps state in memory, so the prototype is interactive.
 * A page reload resets everything.
 */
import type { DocumentDetail, DocumentListItem, ReviewView, ValueView } from '@lomi/core';
import detailExtracting from '../../e2e/fixtures/detail-extracting.json';
import detailFailed from '../../e2e/fixtures/detail-failed.json';
import detailInvoiceV1Old from '../../e2e/fixtures/detail-invoice-v1-old.json';
import detailInvoiceV1Pending from '../../e2e/fixtures/detail-invoice-v1-pending.json';
import detailInvoiceV2 from '../../e2e/fixtures/detail-invoice-v2.json';
import detailLease from '../../e2e/fixtures/detail-lease.json';
import detailLongTitle from '../../e2e/fixtures/detail-long-title.json';
import detailQueued from '../../e2e/fixtures/detail-queued.json';
import detailRejectedQuote from '../../e2e/fixtures/detail-rejected-quote.json';
import detailReport from '../../e2e/fixtures/detail-report.json';
import detailSuperseded from '../../e2e/fixtures/detail-superseded.json';
import detailWarnings from '../../e2e/fixtures/detail-warnings.json';
import errorFixtures from '../../e2e/fixtures/errors.json';
import listFixture from '../../e2e/fixtures/list.json';

export const MOCK_API_ORIGIN = 'https://mock.lomi.invalid';

const RESPONSE_DELAY_MS = 350;
const EXTRACTING_AFTER_MS = 2000;
const EXTRACTED_AFTER_MS = 5000;

type ErrorKey = 'document_not_found' | 'version_not_current' | 'correction_value_required' | 'retry_not_allowed';
type DocumentType = DocumentDetail['type'];

interface Envelope<T> {
  success: true;
  data: T;
}

interface ErrorFixture {
  status: number;
  body: unknown;
}

interface MockState {
  list: DocumentListItem[];
  details: DocumentDetail[];
}

interface ApiResult {
  status: number;
  body: unknown;
}

// ---- fixtures -> typed copies ----

function fixtureData<T>(fixture: { data: unknown }): T {
  return structuredClone(fixture.data) as T;
}

function loadInitialState(): MockState {
  const detailFixtures = [
    detailExtracting,
    detailFailed,
    detailInvoiceV1Old,
    detailInvoiceV2,
    detailLease,
    detailLongTitle,
    detailQueued,
    detailRejectedQuote,
    detailReport,
    detailSuperseded,
    detailWarnings,
  ];
  return {
    list: structuredClone(listFixture.data) as unknown as DocumentListItem[],
    details: detailFixtures.map((fixture) => fixtureData<DocumentDetail>(fixture)),
  };
}

let state: MockState = loadInitialState();
let pendingTimers: number[] = [];
let newDocumentCounter = 0;

// ---- small helpers ----

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `mock-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function errorResult(key: ErrorKey | 'route_not_found', fallbackMessage?: string): ApiResult {
  if (key === 'route_not_found') {
    const body = { success: false, data: null, message: fallbackMessage ?? 'Route not found.', code: key };
    return { status: 404, body };
  }
  const fixture = (errorFixtures as Record<string, ErrorFixture>)[key];
  if (!fixture) return { status: 500, body: { success: false, data: null, message: `Missing error fixture ${key}`, code: key } };
  return { status: fixture.status, body: fixture.body };
}

function okResult<T>(data: T, status = 200): ApiResult {
  const body: Envelope<T> = { success: true, data };
  return { status, body };
}

function schedule(delayMs: number, action: () => void): void {
  pendingTimers.push(window.setTimeout(action, delayMs));
}

// ---- state lookups ----

function currentDetail(documentId: string): DocumentDetail | undefined {
  return state.details.find((detail) => detail.id === documentId && detail.isCurrent);
}

function detailsOf(documentId: string): DocumentDetail[] {
  return state.details.filter((detail) => detail.id === documentId);
}

function findDetail(documentId: string, version: number | null): DocumentDetail | undefined {
  if (version === null) return currentDetail(documentId);
  const current = currentDetail(documentId);
  if (current?.version.version === version) return current;
  return detailsOf(documentId).find((detail) => detail.version.version === version);
}

function findListItem(documentId: string): DocumentListItem | undefined {
  return state.list.find((item) => item.id === documentId);
}

function findValue(valueId: string): { detail: DocumentDetail; value: ValueView } | undefined {
  for (const detail of state.details) {
    const value = detail.values.find((candidate) => candidate.id === valueId);
    if (value) return { detail, value };
  }
  return undefined;
}

// ---- state updates ----

function countState(values: ValueView[], wanted: ValueView['state']): number {
  return values.filter((value) => value.state === wanted).length;
}

function recomputeReviewCounts(detail: DocumentDetail): void {
  detail.summary.pending = countState(detail.values, 'pending');
  detail.summary.approved = countState(detail.values, 'approved');
  detail.summary.corrected = countState(detail.values, 'corrected');
}

function syncListItem(detail: DocumentDetail): void {
  if (!detail.isCurrent) return;
  const item = findListItem(detail.id);
  if (!item) return;
  item.status = detail.version.status;
  item.currentVersion = detail.version.version;
  item.needsReview = detail.summary.pending;
  item.errorCode = detail.version.errorCode;
  item.errorMessage = detail.version.errorMessage;
  item.hasWarnings = detail.version.warnings.length > 0;
  item.updatedAt = nowIso();
}

function setVersionStatus(detail: DocumentDetail, status: string): void {
  detail.version.status = status;
  const entry = detail.versions.find((candidate) => candidate.version === detail.version.version);
  if (entry) entry.status = status;
  syncListItem(detail);
}

function cloneValuesAsPending(values: ValueView[]): ValueView[] {
  return values.map((value) => ({
    ...structuredClone(value),
    id: newId(),
    state: 'pending',
    review: null,
    previous: null,
    changeReason: null,
  }));
}

function cloneValuesAsCarriedOver(values: ValueView[], previousVersion: number): ValueView[] {
  return values.map((value) => ({
    ...structuredClone(value),
    id: newId(),
    state: 'carried_over',
    changeReason: null,
    review: value.review ? { ...value.review, id: newId(), carriedFromReviewId: value.review.id } : null,
    previous: {
      valueId: value.id,
      version: previousVersion,
      value: value.value,
      evidence: value.evidence,
      gap: value.gap,
      review: value.review,
    },
  }));
}

function cloneValuesWithNewIds(values: ValueView[]): ValueView[] {
  return values.map((value) => ({ ...structuredClone(value), id: newId() }));
}

interface ExtractedContent {
  values: ValueView[];
  parsedText: string | null;
  parser: string | null;
  baselineVersion: number | null;
}

function finishExtraction(documentId: string, version: number, content: ExtractedContent): void {
  const detail = findDetail(documentId, version);
  if (!detail) return;
  detail.values = content.values;
  detail.version.parsedText = content.parsedText;
  detail.version.parser = content.parser;
  detail.version.extractedAt = nowIso();
  detail.version.errorCode = null;
  detail.version.errorMessage = null;
  detail.summary = {
    changed: content.values.filter((value) => value.changeReason !== null).length,
    carriedOver: countState(content.values, 'carried_over'),
    pending: countState(content.values, 'pending'),
    approved: countState(content.values, 'approved'),
    corrected: countState(content.values, 'corrected'),
    gaps: content.values.filter((value) => value.gap !== null).length,
    baselineVersion: content.baselineVersion,
  };
  setVersionStatus(detail, 'extracted');
}

/** queued now (set by the caller), extracting after 2 s, extracted after 5 s. */
function runExtractionTimeline(documentId: string, version: number, buildContent: () => ExtractedContent): void {
  schedule(EXTRACTING_AFTER_MS, () => {
    const detail = findDetail(documentId, version);
    if (detail) setVersionStatus(detail, 'extracting');
  });
  schedule(EXTRACTED_AFTER_MS, () => finishExtraction(documentId, version, buildContent()));
}

function leaseContent(): ExtractedContent {
  const lease = fixtureData<DocumentDetail>(detailLease);
  return {
    values: cloneValuesAsPending(lease.values),
    parsedText: lease.version.parsedText,
    parser: lease.version.parser,
    baselineVersion: null,
  };
}

function contentForType(type: DocumentType): ExtractedContent {
  if (type === 'invoice') {
    const invoice = fixtureData<DocumentDetail>(detailInvoiceV1Pending);
    return {
      values: cloneValuesAsPending(invoice.values),
      parsedText: invoice.version.parsedText,
      parser: invoice.version.parser,
      baselineVersion: null,
    };
  }
  if (type === 'market_report') {
    const report = fixtureData<DocumentDetail>(detailReport);
    return {
      values: cloneValuesAsPending(report.values),
      parsedText: report.version.parsedText,
      parser: report.version.parser,
      baselineVersion: null,
    };
  }
  return leaseContent();
}

// ---- route handlers ----

function readVersionParam(url: URL): number | null {
  const raw = url.searchParams.get('version');
  if (!raw) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function handleGetDetail(documentId: string, url: URL): ApiResult {
  const detail = findDetail(documentId, readVersionParam(url));
  if (!detail) return errorResult('document_not_found');
  return okResult(detail);
}

interface ReviewRequest {
  decision?: unknown;
  correctedValue?: unknown;
  note?: unknown;
}

function parseJsonBody(body: BodyInit | null | undefined): ReviewRequest {
  if (typeof body !== 'string') return {};
  try {
    return JSON.parse(body) as ReviewRequest;
  } catch {
    return {};
  }
}

function handleReview(valueId: string, body: BodyInit | null | undefined): ApiResult {
  const found = findValue(valueId);
  if (!found) return errorResult('route_not_found', 'This value does not exist.');
  const { detail, value } = found;
  if (!detail.isCurrent) return errorResult('version_not_current');

  const request = parseJsonBody(body);
  const decision = request.decision === 'corrected' ? 'corrected' : 'approved';
  const correctedValue = typeof request.correctedValue === 'string' ? request.correctedValue : '';
  const note = typeof request.note === 'string' && request.note.trim() ? request.note : null;
  if (decision === 'corrected' && !correctedValue.trim()) return errorResult('correction_value_required');

  const review: ReviewView = {
    id: newId(),
    decision,
    correctedValue: decision === 'corrected' ? correctedValue : null,
    note,
    createdAt: nowIso(),
    carriedFromReviewId: null,
  };
  value.state = decision;
  value.review = review;
  recomputeReviewCounts(detail);
  syncListItem(detail);
  return okResult(structuredClone(value));
}

function handleRetry(documentId: string): ApiResult {
  const detail = currentDetail(documentId);
  if (!detail) return errorResult('document_not_found');
  if (detail.version.status !== 'failed') return errorResult('retry_not_allowed');

  detail.version.attempt += 1;
  setVersionStatus(detail, 'queued');
  detail.version.errorCode = null;
  detail.version.errorMessage = null;
  syncListItem(detail);
  runExtractionTimeline(documentId, detail.version.version, leaseContent);
  return okResult({ documentId, versionId: detail.version.id, version: detail.version.version, status: 'queued' }, 202);
}

function readFormText(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

function readDocumentType(form: FormData): DocumentType {
  const raw = readFormText(form, 'type');
  if (raw === 'invoice' || raw === 'lease' || raw === 'market_report') return raw;
  return 'lease';
}

function readFileName(form: FormData): string {
  const file = form.get('file');
  if (file instanceof File && file.name) return file.name.replace(/\.pdf$/i, '');
  return 'Uploaded document';
}

function handleCreateDocument(body: BodyInit | null | undefined): ApiResult {
  const form = body instanceof FormData ? body : new FormData();
  const type = readDocumentType(form);
  const title = readFormText(form, 'title') || readFileName(form);

  newDocumentCounter += 1;
  const documentId = `doc-new-${newDocumentCounter}`;
  const detail = fixtureData<DocumentDetail>(detailQueued);
  const createdAt = nowIso();
  detail.id = documentId;
  detail.type = type;
  detail.title = title;
  detail.currentVersion = 1;
  detail.isCurrent = true;
  detail.version = { ...detail.version, id: newId(), version: 1, status: 'queued', createdAt, extractedAt: null };
  detail.versions = [{ version: 1, status: 'queued', createdAt }];
  detail.values = [];
  state.details.unshift(detail);
  state.list.unshift({
    id: documentId,
    type,
    title,
    currentVersion: 1,
    status: 'queued',
    needsReview: 0,
    hasWarnings: false,
    errorCode: null,
    errorMessage: null,
    updatedAt: createdAt,
  });

  runExtractionTimeline(documentId, 1, () => contentForType(type));
  return okResult({ documentId, versionId: detail.version.id, version: 1, status: 'queued' }, 202);
}

function contentForNewVersion(previous: DocumentDetail): ExtractedContent {
  if (previous.id === 'doc-invoice-001') {
    const invoiceV2 = fixtureData<DocumentDetail>(detailInvoiceV2);
    return {
      values: cloneValuesWithNewIds(invoiceV2.values),
      parsedText: invoiceV2.version.parsedText,
      parser: invoiceV2.version.parser,
      baselineVersion: previous.version.version,
    };
  }
  return {
    values: cloneValuesAsCarriedOver(previous.values, previous.version.version),
    parsedText: previous.version.parsedText,
    parser: previous.version.parser,
    baselineVersion: previous.version.version,
  };
}

function handleCreateVersion(documentId: string): ApiResult {
  const previous = currentDetail(documentId);
  if (!previous) return errorResult('document_not_found');

  const nextVersion = previous.version.version + 1;
  const createdAt = nowIso();
  const previousSnapshot = structuredClone(previous);
  const detail = structuredClone(previous);
  detail.currentVersion = nextVersion;
  detail.isCurrent = true;
  detail.version = {
    ...previous.version,
    id: newId(),
    version: nextVersion,
    status: 'queued',
    attempt: 0,
    errorCode: null,
    errorMessage: null,
    warnings: [],
    parsedText: null,
    createdAt,
    extractedAt: null,
  };
  detail.values = [];
  detail.summary = { changed: 0, carriedOver: 0, pending: 0, approved: 0, corrected: 0, gaps: 0, baselineVersion: null };
  detail.versions = [{ version: nextVersion, status: 'queued', createdAt }, ...previous.versions];

  for (const older of detailsOf(documentId)) {
    older.isCurrent = false;
    older.currentVersion = nextVersion;
    older.versions = detail.versions;
  }
  state.details.unshift(detail);
  syncListItem(detail);

  runExtractionTimeline(documentId, nextVersion, () => contentForNewVersion(previousSnapshot));
  return okResult({ documentId, versionId: detail.version.id, version: nextVersion, status: 'queued' }, 202);
}

function routeRequest(method: string, url: URL, body: BodyInit | null | undefined): ApiResult | null {
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const segments = path.split('/').filter(Boolean).map(decodeURIComponent);
  const [first, second, third] = segments;

  if (method === 'GET' && path === '/documents') return okResult(structuredClone(state.list));
  if (method === 'GET' && first === 'documents' && second && segments.length === 2) return handleGetDetail(second, url);
  if (method === 'POST' && path === '/documents') return handleCreateDocument(body);
  if (method === 'POST' && first === 'documents' && second && third === 'retry') return handleRetry(second);
  if (method === 'POST' && first === 'documents' && second && third === 'versions') return handleCreateVersion(second);
  if (method === 'POST' && first === 'values' && second && third === 'review') return handleReview(second, body);
  return null;
}

// ---- fetch wrapper ----

function readRequestUrl(input: RequestInfo | URL): URL | null {
  const raw = input instanceof Request ? input.url : input.toString();
  try {
    return new URL(raw, window.location.href);
  } catch {
    return null;
  }
}

function toResponse(result: ApiResult): Response {
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'content-type': 'application/json' },
  });
}

function wait(delayMs: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, delayMs));
}

let originalFetch: typeof window.fetch | null = null;

async function mockFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = readRequestUrl(input);
  if (!url || url.origin !== MOCK_API_ORIGIN) return (originalFetch ?? window.fetch)(input, init);

  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const result = routeRequest(method, url, init?.body);
  if (!result) {
    console.warn(`[mock-api] route not found: ${method} ${url.pathname}`);
    await wait(RESPONSE_DELAY_MS);
    return toResponse(errorResult('route_not_found', `No mock route for ${method} ${url.pathname}.`));
  }
  await wait(method === 'GET' ? 40 : RESPONSE_DELAY_MS);
  return toResponse(result);
}

export function installMockApi(): void {
  if (originalFetch) return;
  originalFetch = window.fetch.bind(window);
  window.fetch = mockFetch;
}

export function resetMockApi(): void {
  for (const timer of pendingTimers) window.clearTimeout(timer);
  pendingTimers = [];
  newDocumentCounter = 0;
  state = loadInitialState();
}
