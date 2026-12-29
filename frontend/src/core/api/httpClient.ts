import { env } from '../config/env';
import { ApiError, type ApiEnvelope } from './types';

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function getStoredToken(): string | null {
  return localStorage.getItem('employee_token');
}

function isEnvelope(value: unknown): value is ApiEnvelope<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'success' in value &&
    'status_code' in value &&
    'message' in value &&
    'data' in value
  );
}

function buildUrl(path: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  const base = env.API_BASE_URL.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  token?: string | null;
  skipAuth?: boolean;
  body?: BodyInit | null;
}

async function requestRaw<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { token, skipAuth, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);

  if (!skipAuth) {
    const authToken = token !== undefined ? token : getStoredToken();
    if (authToken && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${authToken}`);
    }
  }

  const response = await fetch(buildUrl(path), {
    ...rest,
    headers,
  });

  if (response.status === 401 && !skipAuth && unauthorizedHandler) {
    unauthorizedHandler();
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new ApiError(text || `Request failed (${response.status})`, response.status, text || null);
    }
    return (await response.text()) as unknown as T;
  }

  const json: unknown = await response.json();

  if (isEnvelope(json)) {
    if (!response.ok || !json.success) {
      throw new ApiError(
        json.message || json.error || `Request failed (${response.status})`,
        json.status_code || response.status,
        json.error || json.message || null,
      );
    }
    return json.data as T;
  }

  if (!response.ok) {
    const detail =
      typeof json === 'object' && json !== null && 'detail' in json
        ? String((json as { detail: unknown }).detail)
        : `Request failed (${response.status})`;
    throw new ApiError(detail, response.status, detail);
  }

  return json as T;
}

export const api = {
  get<T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<T> {
    return requestRaw<T>(path, { ...options, method: 'GET' });
  },

  post<T>(
    path: string,
    payload?: unknown,
    options?: Omit<RequestOptions, 'method' | 'body'>,
  ): Promise<T> {
    const headers = new Headers(options?.headers);
    if (payload !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return requestRaw<T>(path, {
      ...options,
      method: 'POST',
      headers,
      body: payload !== undefined ? JSON.stringify(payload) : undefined,
    });
  },

  put<T>(
    path: string,
    payload?: unknown,
    options?: Omit<RequestOptions, 'method' | 'body'>,
  ): Promise<T> {
    const headers = new Headers(options?.headers);
    if (payload !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return requestRaw<T>(path, {
      ...options,
      method: 'PUT',
      headers,
      body: payload !== undefined ? JSON.stringify(payload) : undefined,
    });
  },

  patch<T>(
    path: string,
    payload?: unknown,
    options?: Omit<RequestOptions, 'method' | 'body'>,
  ): Promise<T> {
    const headers = new Headers(options?.headers);
    if (payload !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return requestRaw<T>(path, {
      ...options,
      method: 'PATCH',
      headers,
      body: payload !== undefined ? JSON.stringify(payload) : undefined,
    });
  },

  delete<T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<T> {
    return requestRaw<T>(path, { ...options, method: 'DELETE' });
  },

  postForm<T>(
    path: string,
    params: Record<string, string>,
    options?: Omit<RequestOptions, 'method' | 'body'>,
  ): Promise<T> {
    const headers = new Headers(options?.headers);
    headers.set('Content-Type', 'application/x-www-form-urlencoded');
    return requestRaw<T>(path, {
      ...options,
      method: 'POST',
      headers,
      body: new URLSearchParams(params).toString(),
    });
  },

  upload<T>(
    path: string,
    formData: FormData,
    options?: Omit<RequestOptions, 'method' | 'body'>,
  ): Promise<T> {
    return requestRaw<T>(path, {
      ...options,
      method: 'POST',
      body: formData,
    });
  },

  async downloadBlob(
    path: string,
    filename?: string,
    options?: Omit<RequestOptions, 'method' | 'body'>,
  ): Promise<Blob> {
    const { token, skipAuth, headers: customHeaders, ...rest } = options || {};
    const headers = new Headers(customHeaders);
    if (!skipAuth) {
      const authToken = token !== undefined ? token : getStoredToken();
      if (authToken && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${authToken}`);
      }
    }
    const response = await fetch(buildUrl(path), { ...rest, method: 'GET', headers });
    if (!response.ok) {
      throw new ApiError(`Download failed (${response.status})`, response.status);
    }
    const blob = await response.blob();
    if (filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }
    return blob;
  },
};
