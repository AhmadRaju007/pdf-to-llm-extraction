import { API_URL } from './config';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(params: { code: string; message: string; status: number }) {
    super(params.message);
    this.name = 'ApiError';
    this.code = params.code;
    this.status = params.status;
  }
}

interface SuccessEnvelope<T> {
  success: true;
  data: T;
}

interface ErrorEnvelope {
  success: false;
  data: null;
  message: string;
  code: string;
}

function unreachable(cause?: unknown): ApiError {
  const detail = cause instanceof Error && cause.message ? ` (${cause.message})` : '';
  return new ApiError({
    code: 'NETWORK_ERROR',
    message: `Cannot reach the API at ${API_URL}. Is it running?${detail}`,
    status: 0,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

async function parse<T>(response: Response): Promise<T> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    // Body is not JSON at all (proxy error page, empty body, ...).
    throw new ApiError({
      code: 'INVALID_RESPONSE',
      message: `Cannot reach the API at ${API_URL}. Is it running? (HTTP ${response.status} with a non-JSON body)`,
      status: response.status,
    });
  }

  if (isRecord(body) && body.success === true) {
    return (body as unknown as SuccessEnvelope<T>).data;
  }

  if (isRecord(body) && body.success === false) {
    const env = body as Partial<ErrorEnvelope>;
    throw new ApiError({
      code: typeof env.code === 'string' ? env.code : 'UNKNOWN',
      message: typeof env.message === 'string' ? env.message : `Request failed with HTTP ${response.status}`,
      status: response.status,
    });
  }

  throw new ApiError({
    code: 'INVALID_RESPONSE',
    message: `The API at ${API_URL} returned an unexpected response (HTTP ${response.status}).`,
    status: response.status,
  });
}

export async function apiFetchWithStatus<T>(path: string, init?: RequestInit): Promise<{ data: T; httpStatus: number }> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, init);
  } catch (error) {
    throw unreachable(error);
  }
  const data = await parse<T>(response);
  return { data, httpStatus: response.status };
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { data } = await apiFetchWithStatus<T>(path, init);
  return data;
}

export function apiUpload<T>(path: string, formData: FormData, init?: RequestInit): Promise<T> {
  // No Content-Type header: the browser sets the multipart boundary itself.
  return apiFetch<T>(path, { ...init, method: init?.method ?? 'POST', body: formData });
}

export function apiUploadWithStatus<T>(path: string, formData: FormData) {
  return apiFetchWithStatus<T>(path, { method: 'POST', body: formData });
}
