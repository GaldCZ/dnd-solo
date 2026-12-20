// Záznamy odehraných her pro přehled „Hráči“ v administraci. Zapisuje je server sám při každém kroku hry.
// Jeden soubor na hru: data/plays/<gameId>.json. Neukládáme IP ani nic, co by hráče identifikovalo mimo hru.

import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from './store';

export const PLAYS_DIR = path.join(DATA_DIR, 'plays');
export const GAME_ID_RE = /^[a-z0-9-]{8,64}$/;
const MAX_EVENTS = 1000;

export interface PlayHero {
  name: string;
  callName?: string;
  professionId: string;
  attrs: Record<string, number>;
  health: number;
  maxHealth: number;
  fate: number;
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

export interface PlayRecord {
  gameId: string;
  playerId: string;
  /** Kód hráče (např. VLK-4821), pod kterým se hlásí Pánovi jeskyně. */
  code: string;
  storyId: string;
  hero: PlayHero;
  startedAt: string;
  updatedAt: string;
  sceneId: string;
  ending: string | null;
  quit: boolean;
  flags: string[];
  events: PlayEvent[];
}

export interface IncomingEvent {
  playerId: string;
  code: string;
  storyId: string;
  hero: PlayHero;
  sceneId: string;
  ending?: string | null;
  flags?: string[];
  event: Omit<PlayEvent, 'at'>;
}

const file = (id: string) => path.join(PLAYS_DIR, `${id}.json`);

// Události jedné hry zapisujeme postupně, aby se rychle po sobě jdoucí kroky nepřepsaly.
const queues = new Map<string, Promise<unknown>>();
export function serialize<T>(id: string, job: () => Promise<T>): Promise<T> {
  const prev = queues.get(id) ?? Promise.resolve();
  const next = prev.then(job, job);
  // Fronta nesmí nést chybu dál: odmítnutý krok (např. druhý hod) by jinak shodil celý server.
  const tail = next.then(
    () => undefined,
    () => undefined,
  );
  queues.set(id, tail);
  void tail.then(() => queues.get(id) === tail && queues.delete(id));
  return next;
}

export async function initPlays() {
  await mkdir(PLAYS_DIR, { recursive: true });
}

export function recordEvent(gameId: string, inc: IncomingEvent) {
  return serialize(gameId, async () => {
    const now = new Date().toISOString();
    let rec: PlayRecord;
    if (existsSync(file(gameId))) {
      rec = JSON.parse(await readFile(file(gameId), 'utf8'));
    } else {
      rec = {
        gameId,
        playerId: inc.playerId,
        code: inc.code,
        storyId: inc.storyId,
        hero: inc.hero,
        startedAt: now,
        updatedAt: now,
        sceneId: inc.sceneId,
        ending: null,
        quit: false,
        flags: [],
        events: [],
      };
    }
    if (rec.events.length >= MAX_EVENTS) return rec;
    rec.events.push({ at: now, ...inc.event });
    rec.hero = inc.hero;
    rec.code = inc.code;
    rec.sceneId = inc.sceneId;
    rec.flags = inc.flags ?? rec.flags;
    rec.updatedAt = now;
    if (inc.ending) rec.ending = inc.ending;
    if (inc.event.type === 'quit') rec.quit = true;
    const tmp = `${file(gameId)}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(rec));
    await rename(tmp, file(gameId));
    return rec;
  });
}

export async function getPlay(gameId: string): Promise<PlayRecord | null> {
  if (!GAME_ID_RE.test(gameId) || !existsSync(file(gameId))) return null;
  return JSON.parse(await readFile(file(gameId), 'utf8'));
}

export type PlaySummary = Omit<PlayRecord, 'events' | 'flags'> & { steps: number; rerolls: number };

export async function listPlays(): Promise<PlaySummary[]> {
  const files = (await readdir(PLAYS_DIR)).filter((f) => f.endsWith('.json'));
  const out: PlaySummary[] = [];
  for (const f of files) {
    try {
      const { events, flags, ...rest } = JSON.parse(await readFile(path.join(PLAYS_DIR, f), 'utf8')) as PlayRecord;
      out.push({ ...rest, steps: events.filter((e) => e.type === 'step').length, rerolls: events.filter((e) => e.type === 'reroll').length });
    } catch {
      /* rozbitý soubor přeskočíme */
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function deletePlay(gameId: string) {
  if (GAME_ID_RE.test(gameId)) await rm(file(gameId), { force: true });
}
