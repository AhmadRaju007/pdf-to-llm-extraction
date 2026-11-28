import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch, apiUpload } from './api';
import { API_URL } from './config';

function mockFetch(impl: (url: string, init?: RequestInit) => Promise<Response>) {
  const spy = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(impl);
  vi.stubGlobal('fetch', spy);
  return spy;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

afterEach(() => vi.unstubAllGlobals());

describe('apiFetch', () => {
  it('returns data from a success envelope', async () => {
    const spy = mockFetch(async () => json({ success: true, data: { id: 'd1' } }));
    await expect(apiFetch<{ id: string }>('/documents')).resolves.toEqual({ id: 'd1' });
    expect(spy).toHaveBeenCalledWith(`${API_URL}/documents`, undefined);
  });

  it('throws ApiError with the server message, code and status', async () => {
    mockFetch(async () =>
      json({ success: false, data: null, message: 'Document is not a PDF', code: 'INVALID_FILE' }, 422),
    );
    const error = await apiFetch('/documents').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message: 'Document is not a PDF', code: 'INVALID_FILE', status: 422 });
  });

  it('falls back to a clear message on network failure', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch');
    });
    const error = await apiFetch('/documents').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toContain(`Cannot reach the API at ${API_URL}. Is it running?`);
    expect((error as ApiError).status).toBe(0);
  });

  it('falls back to a clear message when the body is not JSON', async () => {
    mockFetch(async () => new Response('<html>Bad Gateway</html>', { status: 502 }));
    const error = await apiFetch('/documents').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toContain(`Cannot reach the API at ${API_URL}. Is it running?`);
    expect((error as ApiError).status).toBe(502);
  });
});

describe('apiUpload', () => {
  it('posts the FormData without a Content-Type header', async () => {
    const spy = mockFetch(async () => json({ success: true, data: { ok: true } }));
    const form = new FormData();
    form.append('file', new Blob(['x']), 'a.pdf');
    await expect(apiUpload<{ ok: boolean }>('/documents', form)).resolves.toEqual({ ok: true });
    const init = spy.mock.calls[0]?.[1];
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(form);
    expect(init?.headers).toBeUndefined();
  });
});
