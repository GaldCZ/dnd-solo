// Hráči a jejich rozehrané hry. Hráče poznáme podle cookie; kód hráče (např. VLK-4821)
// slouží k pokračování na jiném zařízení a k tomu, aby se mohl ohlásit Pánovi jeskyně.

import { randomInt, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { GameState } from '../src/engine/types';
import { serialize } from './plays';
import { DATA_DIR } from './store';

export const PLAYERS_DIR = path.join(DATA_DIR, 'players');
export const PLAYER_ID_RE = /^[a-f0-9-]{36}$/;

export interface PlayerRecord {
  playerId: string;
  code: string;
  createdAt: string;
  updatedAt: string;
  game: GameState | null;
  /** Poznámky Pána jeskyně (např. co hráč odevzdal za pergamen). Hráč je nevidí. */
  notes?: string;
}

export const MAX_NOTES = 5000;

// Krátká slova bez diakritiky, aby se kód dal snadno opsat i nadiktovat.
const WORDS = ['VLK', 'LIS', 'RYS', 'OREL', 'BOBR', 'SOVA', 'LOS', 'ZUBR', 'JELEN', 'SRNA', 'VYDRA', 'KRKAVEC', 'DATEL', 'JESTRAB', 'KUNA', 'MEDVED'];

/** kód → playerId; načte se při startu ze souborů. */
const byCode = new Map<string, string>();

const file = (id: string) => path.join(PLAYERS_DIR, `${id}.json`);

/** Sjednotí zápis kódu: „vlk 4821“, „Vlk-4821“ → „VLK-4821“. */
export function normalizeCode(raw: string): string {
  const m = raw
    .toUpperCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .match(/([A-Z]+)\W*(\d{4})/);
  return m ? `${m[1]}-${m[2]}` : '';
}

function newCode(): string {
  for (;;) {
    const code = `${WORDS[randomInt(WORDS.length)]}-${String(randomInt(10000)).padStart(4, '0')}`;
    if (!byCode.has(code)) return code;
  }
}

export async function initPlayers() {
  await mkdir(PLAYERS_DIR, { recursive: true });
  for (const f of await readdir(PLAYERS_DIR)) {
    if (!f.endsWith('.json')) continue;
    try {
      const rec = JSON.parse(await readFile(path.join(PLAYERS_DIR, f), 'utf8')) as PlayerRecord;
      byCode.set(rec.code, rec.playerId);
    } catch {
      /* rozbitý soubor přeskočíme */
    }
  }
}

async function write(rec: PlayerRecord) {
  const tmp = `${file(rec.playerId)}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(rec));
  await rename(tmp, file(rec.playerId));
}

export async function getPlayer(playerId: string | undefined): Promise<PlayerRecord | null> {
  if (!playerId || !PLAYER_ID_RE.test(playerId) || !existsSync(file(playerId))) return null;
  return JSON.parse(await readFile(file(playerId), 'utf8'));
}

export async function createPlayer(): Promise<PlayerRecord> {
  const now = new Date().toISOString();
  const rec: PlayerRecord = { playerId: randomUUID(), code: newCode(), createdAt: now, updatedAt: now, game: null };
  byCode.set(rec.code, rec.playerId);
  await write(rec);
  return rec;
}

export async function findByCode(raw: string): Promise<PlayerRecord | null> {
  const id = byCode.get(normalizeCode(raw));
  return id ? getPlayer(id) : null;
}

/** Změna hry hráče; kroky jednoho hráče se provádějí postupně, aby se dvojklik nepočítal dvakrát. */
export function updateGame<T>(
  playerId: string,
  fn: (rec: PlayerRecord) => Promise<{ game: GameState | null; result: T }> | { game: GameState | null; result: T },
): Promise<T> {
  return serialize(`player:${playerId}`, async () => {
    const rec = await getPlayer(playerId);
    if (!rec) throw new Error('Hráč neexistuje.');
    const { game, result } = await fn(rec);
    await write({ ...rec, game, updatedAt: new Date().toISOString() });
    return result;
  });
}

/** Uloží poznámky Pána jeskyně; ve stejné frontě jako kroky hry, aby se zápisy nepřepsaly. */
export function setNotes(playerId: string, notes: string): Promise<PlayerRecord | null> {
  return serialize(`player:${playerId}`, async () => {
    const rec = await getPlayer(playerId);
    if (!rec) return null;
    const next = { ...rec, notes: notes.trim() ? notes.slice(0, MAX_NOTES) : undefined };
    await write(next);
    return next;
  });
}

/** Poznámky k více hráčům najednou (pro přehled v administraci). */
export async function getNotes(playerIds: Iterable<string>): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const id of new Set(playerIds)) {
    try {
      const notes = (await getPlayer(id))?.notes;
      if (notes) out.set(id, notes);
    } catch {
      /* rozbitý soubor přeskočíme */
    }
  }
  return out;
}
