// Knihovny médií v administraci: videa scén a zvuky. Obě fungují stejně, liší se složkou,
// povolenými formáty a tím, kde je v příběhu hledáme.

import type { FastifyInstance } from 'fastify';
import { createWriteStream, existsSync } from 'node:fs';
import { readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Scene, Story } from '../src/engine/types';
import { listRecords } from './store';

export interface MediaKind {
  /** URL i název složky: /videos/…, /sounds/… */
  key: 'videos' | 'sounds';
  dir: string;
  ext: Set<string>;
  maxMb: number;
  noun: { one: string; formats: string };
  /** Všechny odkazy na média ve scéně. */
  refs: (scene: Scene) => (string | undefined)[];
}

export const sceneVideoRefs = (s: Scene) => [s.video];
export const sceneSoundRefs = (s: Scene) => [
  s.ambient,
  s.sound,
  ...(s.choices ?? []).flatMap((c) => [c.sound, c.check?.success.sound, c.check?.failure.sound]),
];

/** Scény, které soubor používají (v konceptu nebo ve zveřejněné verzi). */
async function usage(kind: MediaKind, name: string): Promise<string[]> {
  const url = `/${kind.key}/${name}`;
  const uses = new Set<string>();
  for (const r of await listRecords()) {
    for (const story of [r.draft, r.published] as (Story | null)[]) {
      for (const [sid, scene] of Object.entries(story?.scenes ?? {})) {
        if (kind.refs(scene).includes(url)) uses.add(`${r.draft.title} › ${scene.title || sid}`);
      }
    }
  }
  return [...uses];
}

function safeName(filename: string, ext: string, fallback: string) {
  return (
    path
      .basename(filename, ext)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || fallback
  );
}

export function registerMedia(admin: FastifyInstance, kind: MediaKind) {
  const { key, dir, ext: EXT } = kind;

  admin.get(`/${key}`, async () => {
    const files = (await readdir(dir)).filter((f) => EXT.has(path.extname(f).toLowerCase()));
    return Promise.all(
      files.sort().map(async (name) => {
        const s = await stat(path.join(dir, name));
        return { name, url: `/${key}/${name}`, size: s.size, modifiedAt: s.mtime.toISOString(), usedBy: await usage(kind, name) };
      }),
    );
  });

  admin.post(`/${key}`, async (req, reply) => {
    const file = await req.file({ limits: { fileSize: kind.maxMb * 1024 * 1024 } });
    if (!file) return reply.code(400).send({ error: 'Chybí soubor.' });
    const ext = path.extname(file.filename).toLowerCase();
    if (!EXT.has(ext)) return reply.code(400).send({ error: `Podporované formáty: ${kind.noun.formats}.` });
    const base = safeName(file.filename, ext, kind.noun.one);
    let name = `${base}${ext}`;
    for (let i = 2; existsSync(path.join(dir, name)); i++) name = `${base}-${i}${ext}`;
    const target = path.join(dir, name);
    await pipeline(file.file, createWriteStream(target));
    if (file.file.truncated) {
      await rm(target, { force: true });
      return reply.code(413).send({ error: `Soubor je větší než ${kind.maxMb} MB.` });
    }
    return reply.code(201).send({ name, url: `/${key}/${name}` });
  });

  admin.delete<{ Params: { name: string }; Querystring: { force?: string } }>(`/${key}/:name`, async (req, reply) => {
    const name = path.basename(req.params.name);
    const file = path.join(dir, name);
    if (!existsSync(file) || !EXT.has(path.extname(name).toLowerCase())) return reply.code(404).send({ error: 'Soubor neexistuje.' });
    const usedBy = await usage(kind, name);
    if (usedBy.length && req.query.force !== '1') return reply.code(409).send({ error: 'Soubor používají scény.', usedBy });
    await rm(file);
    return { ok: true };
  });
}
