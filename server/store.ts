// Úložiště v souborech na volume: data/settings.json, data/stories/<id>.json, data/videos/*, data/sounds/*.
// Jeden autor a pár příběhů – databáze by tu nic nepřinesla.

import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { DEFAULT_PANTHEONS, type Pantheon, type PantheonSet } from '../src/engine/pantheon';
import { DEFAULT_CONFIG } from '../src/engine/rules';
import type { GameConfig, Story } from '../src/engine/types';
import { cernyBrod } from '../src/stories/cernyBrod';

export const DATA_DIR = path.resolve(process.env.DATA_DIR ?? 'data');
export const STORIES_DIR = path.join(DATA_DIR, 'stories');
export const VIDEOS_DIR = path.join(DATA_DIR, 'videos');
export const SOUNDS_DIR = path.join(DATA_DIR, 'sounds');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const pantheonFile = (set: PantheonSet) => path.join(DATA_DIR, set === 'main' ? 'pantheon.json' : `pantheon-${set}.json`);

export const ID_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;
const SCENE_ID_RE = /^[a-z0-9_-]{1,60}$/;

export interface StoryRecord {
  draft: Story;
  published: Story | null;
  updatedAt: string;
  publishedAt: string | null;
}

async function writeJson(file: string, data: unknown) {
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2));
  await rename(tmp, file);
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, 'utf8')) as T;
}

export async function initStore() {
  await mkdir(STORIES_DIR, { recursive: true });
  await mkdir(VIDEOS_DIR, { recursive: true });
  await mkdir(SOUNDS_DIR, { recursive: true });
  if (!existsSync(SETTINGS_FILE)) await writeJson(SETTINGS_FILE, DEFAULT_CONFIG);
  for (const set of Object.keys(DEFAULT_PANTHEONS) as PantheonSet[]) {
    if (!existsSync(pantheonFile(set))) await writeJson(pantheonFile(set), DEFAULT_PANTHEONS[set]);
  }
  if ((await listStoryIds()).length === 0) {
    const now = new Date().toISOString();
    await saveRecord({ draft: cernyBrod, published: cernyBrod, updatedAt: now, publishedAt: now });
  }
}

export async function getConfig(): Promise<GameConfig> {
  const stored = await readJson<Partial<GameConfig>>(SETTINGS_FILE);
  return {
    rules: { ...DEFAULT_CONFIG.rules, ...stored.rules },
    professions: stored.professions?.length ? stored.professions : DEFAULT_CONFIG.professions,
  };
}

export async function saveConfig(config: GameConfig) {
  await writeJson(SETTINGS_FILE, config);
}

export async function getPantheon(set: PantheonSet = 'main'): Promise<Pantheon> {
  return readJson<Pantheon>(pantheonFile(set));
}

export async function savePantheon(pantheon: Pantheon, set: PantheonSet = 'main') {
  await writeJson(pantheonFile(set), pantheon);
}

export async function listStoryIds(): Promise<string[]> {
  const files = await readdir(STORIES_DIR);
  return files.filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
}

const storyFile = (id: string) => path.join(STORIES_DIR, `${id}.json`);

export async function getRecord(id: string): Promise<StoryRecord | null> {
  if (!ID_RE.test(id) || !existsSync(storyFile(id))) return null;
  return readJson<StoryRecord>(storyFile(id));
}

export async function saveRecord(record: StoryRecord) {
  await writeJson(storyFile(record.draft.id), record);
}

export async function deleteRecord(id: string) {
  await rm(storyFile(id), { force: true });
}

export async function listRecords(): Promise<StoryRecord[]> {
  const ids = await listStoryIds();
  const records = await Promise.all(ids.map(getRecord));
  return records.filter((r): r is StoryRecord => r !== null);
}

/** Základní kontrola tvaru dat z administrace (obsahovou kontrolu dělá validateStory). */
export function storyShapeError(x: unknown, id: string): string | null {
  if (!x || typeof x !== 'object') return 'Příběh musí být objekt.';
  const s = x as Story;
  if (s.id !== id) return 'ID příběhu nesouhlasí s adresou.';
  if (typeof s.title !== 'string' || typeof s.intro !== 'string') return 'Chybí název nebo úvod.';
  if (typeof s.start !== 'string' || typeof s.deathScene !== 'string') return 'Chybí úvodní scéna nebo scéna smrti.';
  if (!s.scenes || typeof s.scenes !== 'object') return 'Chybí scény.';
  if (s.flagLabels !== undefined) {
    if (!s.flagLabels || typeof s.flagLabels !== 'object') return 'Texty příznaků musí být objekt.';
    if (Object.values(s.flagLabels).some((v) => typeof v !== 'string')) return 'Texty příznaků musí být text.';
  }
  for (const [sid, scene] of Object.entries(s.scenes)) {
    if (!SCENE_ID_RE.test(sid)) return `Neplatné ID scény „${sid}“.`;
    if (!scene || typeof scene !== 'object' || !Array.isArray(scene.text)) return `Scéna ${sid} nemá text.`;
    if (scene.title !== undefined && typeof scene.title !== 'string') return `Scéna ${sid}: název musí být text.`;
    if (scene.choices && !Array.isArray(scene.choices)) return `Scéna ${sid}: volby musí být seznam.`;
  }
  return null;
}
