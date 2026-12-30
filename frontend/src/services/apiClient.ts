import { API_BASE } from '../constants/agenda';

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

export const formatearErrorApi = (detail: unknown, fallback: string): string => {
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const mensajes = detail
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object' && 'msg' in item) {
          const campo =
            'loc' in item && Array.isArray(item.loc)
              ? item.loc[item.loc.length - 1]
              : '';
          return campo ? `${String(campo)}: ${String(item.msg)}` : String(item.msg);
        }
        return '';
      })
      .filter(Boolean);
    if (mensajes.length > 0) return mensajes.join(' · ');
  }
  if (detail && typeof detail === 'object' && 'msg' in detail) {
    return String((detail as { msg?: unknown }).msg || fallback);
  }
  return fallback;
};

export interface RequestOptions extends Omit<RequestInit, 'headers'> {
  token?: string | null;
  headers?: Record<string, string>;
  onUnauthorized?: () => void;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const { token, headers = {}, onUnauthorized, body, ...rest } = options;

  const mergedHeaders: Record<string, string> = {
    ...headers,
  };

  if (body !== undefined && !mergedHeaders['Content-Type']) {
    mergedHeaders['Content-Type'] = 'application/json';
  }

  if (token) {
    mergedHeaders.Authorization = `Bearer ${token}`;
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const response = await fetch(`${API_BASE}${normalizedPath}`, {
    ...rest,
    body,
    headers: mergedHeaders,
  });

  if (response.status === 401) {
    onUnauthorized?.();
    throw new ApiError(401, 'La sesión expiró o no es válida.');
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message = formatearErrorApi(
      data?.detail ?? data?.message,
      `Error HTTP ${response.status}`
    );
    throw new ApiError(response.status, message, data);
  }

  return data as T;
}
