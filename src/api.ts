import { useEffect, useRef } from 'react';
import type { ServerView } from './views';

export const sessionExpiredEvent = 'santa-session-expired';
export class ApiError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}

export async function api<T = void>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api' + path, {
      method: options.method ?? 'GET',
      signal: options.signal,
      cache: 'no-store',
      credentials: 'same-origin',
      headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch (issue) {
    if (options.signal?.aborted) throw issue;
    throw new ApiError('Нет связи с сервером. Попробуйте ещё раз.', 0);
  }
  if (response.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event(sessionExpiredEvent));
  if (response.status === 204) return undefined as T;
  const json = await response.json().catch(() => undefined);
  if (!response.ok || json === undefined) throw new ApiError(json?.error ?? 'Сервис временно недоступен.', response.status);
  return json as T;
}

export const readEvent = (signal?: AbortSignal) => api<ServerView>('/state', { signal });

export function useVisiblePolling(task: (signal: AbortSignal) => Promise<void>, interval: number) {
  const latest = useRef(task);
  useEffect(() => { latest.current = task; }, [task]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController | undefined;
    let backoff = interval;
    async function run() {
      if (document.hidden) return;
      const request = new AbortController();
      controller = request;
      try {
        await latest.current(request.signal);
        backoff = interval;
      } catch {
        backoff = Math.min(60_000, backoff * 2);
      }
      if (!request.signal.aborted && !document.hidden) timer = setTimeout(() => void run(), backoff);
    }
    function visibility() {
      clearTimeout(timer);
      controller?.abort();
      if (!document.hidden) void run();
    }
    document.addEventListener('visibilitychange', visibility);
    visibility();
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      clearTimeout(timer);
      controller?.abort();
    };
  }, [interval]);
}
