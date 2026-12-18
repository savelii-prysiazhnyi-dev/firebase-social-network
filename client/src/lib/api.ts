export interface ApiErrorEnvelope {
  statusCode: number;
  error: string;
  message: string | string[];
  requestId?: string | null;
  timestamp?: string;
}

export class ApiError extends Error {
  readonly statusCode: number;
  readonly error: string;
  readonly details: string | string[];

  constructor(envelope: ApiErrorEnvelope) {
    const msg = Array.isArray(envelope.message)
      ? envelope.message.join(', ')
      : envelope.message;
    super(msg);
    this.name = 'ApiError';
    this.statusCode = envelope.statusCode;
    this.error = envelope.error;
    this.details = envelope.message;
  }
}

export interface ApiFetchOptions extends Omit<RequestInit, 'headers'> {
  token?: string | null;
  headers?: Record<string, string>;
  baseUrl?: string;
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const { token, headers = {}, baseUrl = '/api', ...rest } = options;
  const url = `${baseUrl.replace(/\/$/, '')}${path.startsWith('/') ? path : `/${path}`}`;

  const mergedHeaders: Record<string, string> = {
    Accept: 'application/json',
    ...headers,
  };

  if (rest.body && !mergedHeaders['Content-Type']) {
    mergedHeaders['Content-Type'] = 'application/json';
  }

  if (token) {
    mergedHeaders.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...rest,
    headers: mergedHeaders,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') ?? '';
  const data: unknown = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    if (typeof data === 'object' && data !== null && 'statusCode' in data) {
      throw new ApiError(data as ApiErrorEnvelope);
    }
    throw new ApiError({
      statusCode: response.status,
      error: response.statusText || 'Error',
      message: typeof data === 'string' && data ? data : 'Request failed',
    });
  }

  return data as T;
}
