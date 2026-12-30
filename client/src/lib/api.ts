import axios, {
  type AxiosError,
  type AxiosInstance,
  AxiosHeaders,
} from 'axios';
import { auth } from './firebase';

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

export function normalizeAxiosError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (axios.isAxiosError(error)) {
    const axiosErr = error as AxiosError<unknown>;
    const response = axiosErr.response;
    const data = response?.data;

    if (
      typeof data === 'object' &&
      data !== null &&
      'statusCode' in data &&
      'message' in data
    ) {
      return new ApiError(data as ApiErrorEnvelope);
    }

    const safeTextMessage =
      typeof data === 'string' &&
      data.trim().length > 0 &&
      data.length <= 300 &&
      !/<[a-z][\s\S]*>/i.test(data)
        ? data.trim()
        : null;

    return new ApiError({
      statusCode: response?.status ?? 0,
      error: response?.statusText || 'Network Error',
      message: safeTextMessage ?? (axiosErr.message || 'Request failed'),
    });
  }

  return new ApiError({
    statusCode: 0,
    error: 'Error',
    message: error instanceof Error ? error.message : 'Request failed',
  });
}

// Check the initiating account before and after fetching its token. An
// explicit header prevents the Axios interceptor from substituting a new session.
export async function mutationAuthConfig(uid: string) {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) {
    throw new ApiError({
      statusCode: 401,
      error: 'Unauthorized',
      message: 'Your account changed. Please retry.',
    });
  }

  const token = await user.getIdToken();
  if (auth.currentUser !== user) {
    throw new ApiError({
      statusCode: 401,
      error: 'Unauthorized',
      message: 'Your account changed. Please retry.',
    });
  }

  return { headers: { Authorization: `Bearer ${token}` } };
}

export interface CreateApiClientOptions {
  baseURL?: string;
  getToken?: () => Promise<string | null>;
}

export function createApiClient(
  options: CreateApiClientOptions = {},
): AxiosInstance {
  const {
    baseURL = import.meta.env.VITE_API_BASE_URL || '/api',
    getToken = async () => {
      await auth.authStateReady();
      return auth.currentUser ? auth.currentUser.getIdToken() : null;
    },
  } = options;

  const client = axios.create({
    baseURL,
    timeout: 15_000,
    headers: {
      Accept: 'application/json',
    },
  });

  client.interceptors.request.use(async config => {
    const headers = AxiosHeaders.from(config.headers);
    if (!headers.has('Authorization')) {
      const token = await getToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    }
    config.headers = headers;
    return config;
  });

  client.interceptors.response.use(
    response => response,
    (error: unknown) => Promise.reject(normalizeAxiosError(error)),
  );

  return client;
}

export const apiClient = createApiClient();
