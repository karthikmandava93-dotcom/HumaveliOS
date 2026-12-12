const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const TOKEN_KEY = 'humavelios_access_token';
const DEFAULT_REQUEST_TIMEOUT_MS = 15000;

const responseCache = new Map();
const inflightGets = new Map();

export function clearApiCache() {
  responseCache.clear();
  inflightGets.clear();
}

export function getStoredToken() {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY) || window.localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  try {
    clearApiCache();
    if (!token) {
      window.sessionStorage.removeItem(TOKEN_KEY);
      window.localStorage.removeItem(TOKEN_KEY);
      return;
    }
    window.sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Ignore storage errors
  }
}

export class ApiError extends Error {
  constructor(message, status, detail) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

function parseDetail(data, fallback) {
  if (!data) return fallback;
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail)) {
    return data.detail
      .map((item) => item?.msg || item?.message || JSON.stringify(item))
      .join('; ');
  }
  if (typeof data.message === 'string') return data.message;
  return fallback;
}

export async function apiRequest(
  path,
  { method = 'GET', body, auth = true, signal, cacheTtlMs = 0, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS } = {}
) {
  const normalizedMethod = method.toUpperCase();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE}${normalizedPath}`;

  const headers = {
    Accept: 'application/json',
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let tokenScope = 'anon';
  if (auth) {
    const token = getStoredToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
      tokenScope = token.slice(-16);
    }
  }

  if (normalizedMethod !== 'GET') {
    responseCache.clear();
  }

  const cacheKey = `${tokenScope}:${url}`;

  if (normalizedMethod === 'GET' && cacheTtlMs > 0 && !signal) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    if (cached) {
      responseCache.delete(cacheKey);
    }
  }

  const canDedup = normalizedMethod === 'GET' && !signal;
  if (canDedup && inflightGets.has(cacheKey)) {
    return inflightGets.get(cacheKey);
  }

  const executeFetch = async () => {
    const controller = !signal && timeoutMs > 0 ? new AbortController() : null;
    const timeoutId = controller
      ? setTimeout(() => controller.abort(new DOMException('Request timeout', 'AbortError')), timeoutMs)
      : null;

    let response;
    try {
      response = await fetch(url, {
        method: normalizedMethod,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: signal || controller?.signal,
      });
    } catch (err) {
      if (err?.name === 'AbortError') {
        if (controller?.signal?.aborted && !signal) {
          throw new ApiError('Request timed out while waiting for the HumaveliOS server.', 408, null);
        }
        throw err;
      }
      throw new ApiError(
        'Unable to reach the HumaveliOS API server. Confirm the FastAPI backend is running.',
        0,
        null
      );
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? await response.json().catch(() => null)
      : null;

    if (!response.ok) {
      const msg = parseDetail(data, `Request failed with status ${response.status}`);
      throw new ApiError(msg, response.status, data);
    }

    if (normalizedMethod === 'GET' && cacheTtlMs > 0) {
      if (responseCache.size >= 100) {
        const oldestKey = responseCache.keys().next().value;
        if (oldestKey) responseCache.delete(oldestKey);
      }
      responseCache.set(cacheKey, {
        data,
        expiresAt: Date.now() + cacheTtlMs,
      });
    }

    return data;
  };

  if (!canDedup) {
    return executeFetch();
  }

  const promise = executeFetch().finally(() => {
    inflightGets.delete(cacheKey);
  });
  inflightGets.set(cacheKey, promise);
  return promise;
}
