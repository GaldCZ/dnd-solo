import type { GameConfig, GameState, Story, StorySummary } from './engine/types';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {};
  if (init?.body && typeof init.body === 'string') headers['Content-Type'] = 'application/json';
  const res = await fetch(url, { ...init, headers: { ...headers, ...(init?.headers as Record<string, string>) } });
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json() : await res.text();
  if (!res.ok) {
    const message = typeof data === 'string' ? data : (data.error ?? `Chyba ${res.status}`);
    throw new ApiError(message, res.status, typeof data === 'object' ? data : {});
  }
  return data as T;
}

const post = <T>(url: string, body: unknown = {}) => api<T>(url, { method: 'POST', body: JSON.stringify(body) });

export const fetchConfig = () => api<GameConfig>('/api/config');
export const fetchStories = () => api<StorySummary[]>('/api/stories');
export const fetchStory = (id: string) => api<Story>(`/api/stories/${encodeURIComponent(id)}`);

/** Stav hráče, jak ho drží server (hráče pozná podle cookie). */
export interface Me {
  code: string;
  game: GameState | null;
  story: Story | null;
  notice: string | null;
}

export const playerApi = {
  me: () => api<Me>('/api/me'),
  enterCode: (code: string) => post<Me>('/api/me/code', { code }),
  start: (body: { storyId: string; name: string; callName: string; professionId: string; attrs: Record<string, number> }) =>
    post<Me>('/api/game/start', body),
  act: (action: 'choose' | 'reroll' | 'continue' | 'quit', choice?: string) => post<Me>(`/api/game/${action}`, { choice }),
  importOld: (state: GameState) => post<Me>('/api/game/import', { state }),
};
