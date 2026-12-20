import { api, ApiError } from '../api';
import type { Pantheon, PantheonSet } from '../engine/pantheon';
import type { GameConfig, Story } from '../engine/types';

export interface StoryListItem {
  id: string;
  title: string;
  updatedAt: string;
  publishedAt: string | null;
  isPublished: boolean;
  hasChanges: boolean;
}

export interface StoryRecord {
  draft: Story;
  published: Story | null;
  updatedAt: string;
  publishedAt: string | null;
}

/** Soubor v knihovně médií (video nebo zvuk). */
export interface VideoItem {
  name: string;
  url: string;
  size: number;
  modifiedAt: string;
  usedBy: string[];
}

export interface PlayEvent {
  at: string;
  type: 'start' | 'step' | 'reroll' | 'quit';
  fromScene?: string;
  choice?: string;
  roll?: { dice: number[]; total: number; dc: number; success: boolean };
  toScene?: string;
  gained?: string[];
  health?: number;
  fate?: number;
}

export interface PlayHero {
  name: string;
  callName?: string;
  professionId: string;
  attrs: Record<string, number>;
  health: number;
  maxHealth: number;
  fate: number;
}

export interface PlaySummary {
  gameId: string;
  playerId: string;
  code: string;
  storyId: string;
  hero: PlayHero;
  startedAt: string;
  updatedAt: string;
  sceneId: string;
  ending: string | null;
  quit: boolean;
  steps: number;
  rerolls: number;
  /** Poznámky Pána jeskyně k hráči (sdílené všemi jeho hrami). */
  notes: string;
}

export interface PlayRecord extends Omit<PlaySummary, 'steps' | 'rerolls'> {
  flags: string[];
  events: PlayEvent[];
}

const base = '/api/admin';
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
});

export const adminApi = {
  listStories: () => api<StoryListItem[]>(`${base}/stories`),
  getStory: (id: string) => api<StoryRecord>(`${base}/stories/${id}`),
  createStory: (id: string, title: string) => api<StoryRecord>(`${base}/stories`, json('POST', { id, title })),
  saveStory: (story: Story) => api<StoryRecord & { errors: string[] }>(`${base}/stories/${story.id}`, json('PUT', story)),
  publish: (id: string) => api<StoryRecord>(`${base}/stories/${id}/publish`, json('POST')),
  unpublish: (id: string) => api<StoryRecord>(`${base}/stories/${id}/unpublish`, json('POST')),
  deleteStory: (id: string) => api<{ ok: true }>(`${base}/stories/${id}`, json('DELETE')),
  listPlays: () => api<PlaySummary[]>(`${base}/plays`),
  getPlay: (id: string) => api<PlayRecord>(`${base}/plays/${encodeURIComponent(id)}`),
  savePlayerNotes: (playerId: string, notes: string) =>
    api<{ notes: string }>(`${base}/players/${encodeURIComponent(playerId)}/notes`, json('PUT', { notes })),
  deletePlay: (id: string) => api<{ ok: true }>(`${base}/plays/${encodeURIComponent(id)}`, json('DELETE')),
  getSettings: () => api<GameConfig>(`${base}/settings`),
  saveSettings: (c: GameConfig) => api<GameConfig>(`${base}/settings`, json('PUT', c)),
  getPantheon: (set: PantheonSet = 'main') => api<Pantheon>(`${base}/pantheon?set=${set}`),
  savePantheon: (p: Pantheon, set: PantheonSet = 'main') => api<Pantheon>(`${base}/pantheon?set=${set}`, json('PUT', p)),
  listVideos: () => api<VideoItem[]>(`${base}/videos`),
  listSounds: () => api<VideoItem[]>(`${base}/sounds`),
  deleteSound: (name: string, force = false) =>
    api<{ ok: true }>(`${base}/sounds/${encodeURIComponent(name)}${force ? '?force=1' : ''}`, json('DELETE')),
  deleteVideo: (name: string, force = false) =>
    api<{ ok: true }>(`${base}/videos/${encodeURIComponent(name)}${force ? '?force=1' : ''}`, json('DELETE')),
};

/** Nahrání videa s průběhem (fetch průběh odesílání neumí). */
export type MediaKind = 'videos' | 'sounds';
export type MediaItem = VideoItem;

export function uploadVideo(file: File, onProgress: (pct: number) => void) {
  return uploadMedia('videos', file, onProgress);
}

export function uploadMedia(kind: MediaKind, file: File, onProgress: (pct: number) => void): Promise<{ name: string; url: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${base}/${kind}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* není JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as { name: string; url: string });
      else reject(new ApiError(String(data.error ?? `Nahrání selhalo (${xhr.status}).`), xhr.status, data));
    };
    xhr.onerror = () => reject(new ApiError('Nahrání se přerušilo. Zkontroluj připojení.', 0));
    const form = new FormData();
    form.append('file', file);
    xhr.send(form);
  });
}

/** Před uložením: prázdné odstavce a prázdná volitelná pole pryč. */
export function normalizeStory(story: Story): Story {
  const clean = <T extends object>(o: T): T => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(o)) {
      if (v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) continue;
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const inner = clean(v);
        if (Object.keys(inner).length === 0 && (k === 'effects' || k === 'onEnter')) continue;
        out[k] = inner;
      } else out[k] = v;
    }
    return out as T;
  };
  const scenes: Story['scenes'] = {};
  for (const [id, scene] of Object.entries(story.scenes)) {
    scenes[id] = clean({ ...scene, choices: scene.choices?.map((c) => ({ ...clean(c), label: c.label ?? '' })) });
    scenes[id].title = scene.title ?? '';
    scenes[id].text = scene.text.map((p) => p.trim()).filter(Boolean);
    if (!scene.ending) scenes[id].choices ??= [];
  }
  const flagLabels = Object.fromEntries(
    Object.entries(story.flagLabels ?? {})
      .map(([k, v]) => [k, v.trim()])
      .filter(([, v]) => v),
  );
  const result: Story = { ...story, scenes };
  if (Object.keys(flagLabels).length) result.flagLabels = flagLabels;
  else delete result.flagLabels;
  return result;
}
