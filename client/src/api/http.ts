import type { StreamEvent } from '@shared/answer';
import { ApiError, type SupportApi } from './types';

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Can’t reach the support server. Is it running on port 4300?');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.message ?? `Request failed (${res.status})`);
  return data as T;
}

export const httpApi: SupportApi = {
  health: () => request('GET', '/health'),
  listDocs: () => request('GET', '/kb'),
  getDoc: (id) => request('GET', `/kb/${encodeURIComponent(id)}`),
  addDoc: (title, content) => request('POST', '/kb', { title, content }),
  deleteDoc: (id) => request('DELETE', `/kb/${encodeURIComponent(id)}`),
  feedback: (vote) => request('POST', '/feedback', { vote }),
  insights: () => request('GET', '/insights'),

  /** POSTs the conversation and reads the Server-Sent Events stream. */
  async chat(messages, onEvent, signal) {
    let res: Response;
    try {
      res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages }),
        signal,
      });
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      throw new ApiError('Can’t reach the support server.');
    }
    if (!res.ok || !res.body) {
      const data = await res.json().catch(() => ({}));
      throw new ApiError(data.message ?? `Chat failed (${res.status})`);
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        let boundary: number;
        while ((boundary = buffer.indexOf('\n\n')) >= 0) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          if (frame.startsWith('data: ')) onEvent(JSON.parse(frame.slice(6)) as StreamEvent);
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') throw err;
    }
  },
};
