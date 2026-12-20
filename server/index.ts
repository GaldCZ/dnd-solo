import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyMultipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { validateStory } from '../src/engine/game';
import { cleanPantheon, DEFAULT_PANTHEONS, pantheonError, type Pantheon, type PantheonSet } from '../src/engine/pantheon';
import { attrsError } from '../src/engine/rules';
import type { GameConfig, Story, StorySummary } from '../src/engine/types';
import {
  deleteRecord,
  getConfig,
  getPantheon,
  getRecord,
  ID_RE,
  initStore,
  listRecords,
  saveConfig,
  savePantheon,
  saveRecord,
  storyShapeError,
  SOUNDS_DIR,
  VIDEOS_DIR,
} from './store';
import { gameRoutes } from './gameRoutes';
import { registerMedia, sceneSoundRefs, sceneVideoRefs } from './media';
import { deletePlay, getPlay, initPlays, listPlays } from './plays';
import { getNotes, initPlayers, MAX_NOTES, PLAYER_ID_RE, setNotes } from './players';

const PORT = Number(process.env.PORT ?? 3000);
const ADMIN_USER = process.env.ADMIN_USER ?? 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? '';
const CLIENT_DIR = path.resolve(process.env.CLIENT_DIR ?? 'dist');
const MAX_VIDEO_MB = Number(process.env.MAX_VIDEO_MB ?? 300);
const MAX_SOUND_MB = Number(process.env.MAX_SOUND_MB ?? 30);

// trustProxy: za nginxem chceme skutečné https (bezpečná cookie) a IP hráče (omezení pokusů o kód).
const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' }, bodyLimit: 5 * 1024 * 1024, trustProxy: true });
await app.register(fastifyCookie);

// ---------- přihlášení do administrace (HTTP Basic) ----------

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
  if (!ADMIN_PASSWORD) {
    return reply.code(503).type('text/plain; charset=utf-8').send('Administrace je vypnutá: nastav ADMIN_PASSWORD.');
  }
  const header = req.headers.authorization ?? '';
  const [scheme, encoded] = header.split(' ');
  if (scheme === 'Basic' && encoded) {
    const decoded = Buffer.from(encoded, 'base64').toString();
    const sep = decoded.indexOf(':');
    if (safeEqual(decoded.slice(0, sep), ADMIN_USER) && safeEqual(decoded.slice(sep + 1), ADMIN_PASSWORD)) return;
  }
  return reply
    .code(401)
    .header('WWW-Authenticate', 'Basic realm="Jeskyne admin", charset="UTF-8"')
    .type('text/plain; charset=utf-8')
    .send('Přihlas se do administrace.');
}

// ---------- veřejné API pro hru ----------

app.get('/api/config', async () => getConfig());

app.get('/api/stories', async (): Promise<StorySummary[]> => {
  const records = await listRecords();
  return records
    .filter((r) => r.published)
    .map((r) => ({ id: r.published!.id, title: r.published!.title, intro: r.published!.intro }));
});

app.get<{ Params: { id: string } }>('/api/stories/:id', async (req, reply) => {
  const record = await getRecord(req.params.id);
  if (!record?.published) return reply.code(404).send({ error: 'Příběh neexistuje.' });
  return record.published;
});

await app.register(gameRoutes);

// ---------- administrace ----------

await app.register(async (admin) => {
  admin.addHook('onRequest', requireAdmin);
  await admin.register(fastifyMultipart, { limits: { fileSize: Math.max(MAX_VIDEO_MB, MAX_SOUND_MB) * 1024 * 1024, files: 1 } });

  admin.get('/stories', async () => {
    const records = await listRecords();
    return records.map((r) => ({
      id: r.draft.id,
      title: r.draft.title,
      updatedAt: r.updatedAt,
      publishedAt: r.publishedAt,
      isPublished: !!r.published,
      hasChanges: JSON.stringify(r.draft) !== JSON.stringify(r.published),
    }));
  });

  admin.get<{ Params: { id: string } }>('/stories/:id', async (req, reply) => {
    const record = await getRecord(req.params.id);
    if (!record) return reply.code(404).send({ error: 'Příběh neexistuje.' });
    return record;
  });

  admin.post<{ Body: { id?: string; title?: string } }>('/stories', async (req, reply) => {
    const id = String(req.body?.id ?? '').trim();
    const title = String(req.body?.title ?? '').trim();
    if (!ID_RE.test(id)) return reply.code(400).send({ error: 'ID smí obsahovat jen malá písmena bez diakritiky, číslice a pomlčky.' });
    if (await getRecord(id)) return reply.code(409).send({ error: `Příběh „${id}“ už existuje.` });
    const draft: Story = {
      id,
      title: title || 'Nový příběh',
      intro: '',
      start: 'zacatek',
      deathScene: 'smrt',
      scenes: {
        zacatek: { title: 'Začátek', mood: 'night', text: ['Tady začíná příběh.'], choices: [] },
        smrt: { title: 'Konec cesty', mood: 'cave', text: ['Tvé síly došly.'], ending: 'defeat' },
      },
    };
    const record = { draft, published: null, updatedAt: new Date().toISOString(), publishedAt: null };
    await saveRecord(record);
    return reply.code(201).send(record);
  });

  admin.put<{ Params: { id: string }; Body: Story }>('/stories/:id', async (req, reply) => {
    const record = await getRecord(req.params.id);
    if (!record) return reply.code(404).send({ error: 'Příběh neexistuje.' });
    const shape = storyShapeError(req.body, req.params.id);
    if (shape) {
      req.log.warn({ story: req.params.id, reason: shape }, 'koncept odmítnut');
      return reply.code(400).send({ error: shape });
    }
    for (const scene of Object.values(req.body.scenes)) scene.title ??= '';
    const next = { ...record, draft: req.body, updatedAt: new Date().toISOString() };
    await saveRecord(next);
    return { ...next, errors: validateStory(req.body) };
  });

  admin.post<{ Params: { id: string } }>('/stories/:id/publish', async (req, reply) => {
    const record = await getRecord(req.params.id);
    if (!record) return reply.code(404).send({ error: 'Příběh neexistuje.' });
    const errors = validateStory(record.draft);
    if (errors.length) return reply.code(422).send({ error: 'Příběh obsahuje chyby.', errors });
    const now = new Date().toISOString();
    const next = { ...record, published: record.draft, publishedAt: now };
    await saveRecord(next);
    return next;
  });

  admin.post<{ Params: { id: string } }>('/stories/:id/unpublish', async (req, reply) => {
    const record = await getRecord(req.params.id);
    if (!record) return reply.code(404).send({ error: 'Příběh neexistuje.' });
    const next = { ...record, published: null, publishedAt: null };
    await saveRecord(next);
    return next;
  });

  admin.delete<{ Params: { id: string } }>('/stories/:id', async (req, reply) => {
    if (!(await getRecord(req.params.id))) return reply.code(404).send({ error: 'Příběh neexistuje.' });
    await deleteRecord(req.params.id);
    return { ok: true };
  });

  admin.get('/plays', async () => {
    const plays = await listPlays();
    const notes = await getNotes(plays.map((p) => p.playerId));
    return plays.map((p) => ({ ...p, notes: notes.get(p.playerId) ?? '' }));
  });

  admin.get<{ Params: { gameId: string } }>('/plays/:gameId', async (req, reply) => {
    const play = await getPlay(req.params.gameId);
    if (!play) return reply.code(404).send({ error: 'Hra neexistuje.' });
    const notes = await getNotes([play.playerId]);
    return { ...play, notes: notes.get(play.playerId) ?? '' };
  });

  admin.put<{ Params: { playerId: string }; Body: { notes?: unknown } }>('/players/:playerId/notes', async (req, reply) => {
    if (!PLAYER_ID_RE.test(req.params.playerId)) return reply.code(400).send({ error: 'Neplatný hráč.' });
    const notes = req.body?.notes;
    if (typeof notes !== 'string') return reply.code(400).send({ error: 'Poznámky musí být text.' });
    if (notes.length > MAX_NOTES) return reply.code(400).send({ error: `Poznámky můžou mít nejvýš ${MAX_NOTES} znaků.` });
    const rec = await setNotes(req.params.playerId, notes);
    if (!rec) return reply.code(404).send({ error: 'Hráč neexistuje.' });
    return { notes: rec.notes ?? '' };
  });

  admin.delete<{ Params: { gameId: string } }>('/plays/:gameId', async (req) => {
    await deletePlay(req.params.gameId);
    return { ok: true };
  });

  admin.get('/settings', async () => getConfig());

  admin.put<{ Body: GameConfig }>('/settings', async (req, reply) => {
    const c = req.body;
    const r = c?.rules;
    const nums = r && [r.attrPoints, r.attrMin, r.attrMax, r.defaultDc, r.tagBonus, r.startFate, r.baseHealth];
    if (!nums || nums.some((n) => !Number.isInteger(n) || n < 0 || n > 99)) {
      return reply.code(400).send({ error: 'Pravidla musí být celá čísla 0–99.' });
    }
    if (r.attrMin > r.attrMax || r.attrMin * 3 > r.attrPoints || r.attrMax * 3 < r.attrPoints) {
      return reply.code(400).send({ error: 'Součet bodů nejde rozdělit při zadaném minimu a maximu vlastností.' });
    }
    if (!Array.isArray(c.professions) || c.professions.length === 0) {
      return reply.code(400).send({ error: 'Musí existovat aspoň jedno povolání.' });
    }
    const ids = new Set<string>();
    for (const p of c.professions) {
      if (!ID_RE.test(p.id) || ids.has(p.id)) return reply.code(400).send({ error: `Neplatné nebo zdvojené ID povolání „${p.id}“.` });
      ids.add(p.id);
      if (!p.name?.trim()) return reply.code(400).send({ error: 'Každé povolání musí mít jméno.' });
      const attrErr = attrsError(p.attrs, r);
      if (attrErr) return reply.code(400).send({ error: `${p.name}: ${attrErr}` });
    }
    await saveConfig({ rules: { ...r, criticals: !!r.criticals }, professions: c.professions });
    return getConfig();
  });

  const pantheonSet = (q: { set?: string }): PantheonSet | null => {
    const set = q.set ?? 'main';
    return Object.hasOwn(DEFAULT_PANTHEONS, set) ? (set as PantheonSet) : null;
  };

  admin.get<{ Querystring: { set?: string } }>('/pantheon', async (req, reply) => {
    const set = pantheonSet(req.query);
    if (!set) return reply.code(404).send({ error: 'Neznámý panteon.' });
    return getPantheon(set);
  });

  admin.put<{ Body: Pantheon; Querystring: { set?: string } }>('/pantheon', async (req, reply) => {
    const set = pantheonSet(req.query);
    if (!set) return reply.code(404).send({ error: 'Neznámý panteon.' });
    const error = pantheonError(req.body);
    if (error) return reply.code(400).send({ error });
    await savePantheon(cleanPantheon(req.body), set);
    return getPantheon(set);
  });

  registerMedia(admin, {
    key: 'videos',
    dir: VIDEOS_DIR,
    ext: new Set(['.mp4', '.webm', '.m4v', '.gif', '.webp', '.png', '.jpg', '.jpeg']),
    maxMb: MAX_VIDEO_MB,
    noun: { one: 'video', formats: 'MP4, WebM, GIF, WebP, PNG, JPG' },
    refs: sceneVideoRefs,
  });
  registerMedia(admin, {
    key: 'sounds',
    dir: SOUNDS_DIR,
    ext: new Set(['.mp3', '.ogg', '.wav', '.m4a', '.aac']),
    maxMb: MAX_SOUND_MB,
    noun: { one: 'zvuk', formats: 'MP3, OGG, WAV, M4A' },
    refs: sceneSoundRefs,
  });
}, { prefix: '/api/admin' });

// ---------- statické soubory ----------

await initStore();
await initPlays();
await initPlayers();

await app.register(fastifyStatic, {
  root: VIDEOS_DIR,
  prefix: '/videos/',
  decorateReply: false,
  maxAge: '7d',
});
await app.register(fastifyStatic, {
  root: SOUNDS_DIR,
  prefix: '/sounds/',
  decorateReply: false,
  maxAge: '7d',
});

if (existsSync(CLIENT_DIR)) {
  await app.register(fastifyStatic, { root: CLIENT_DIR, prefix: '/', index: false });
  const html = (_req: FastifyRequest, reply: FastifyReply) => reply.header('Cache-Control', 'no-cache').sendFile('index.html');
  app.get('/admin', { onRequest: requireAdmin }, html);
  app.get('/admin/*', { onRequest: requireAdmin }, html);
  app.get('/', html);
  app.setNotFoundHandler((req, reply) => {
    const isFile = /^\/(api|videos|sounds|assets)\//.test(req.url);
    if (req.method !== 'GET' || isFile) return reply.code(404).send({ error: 'Nenalezeno.' });
    return html(req, reply);
  });
}

await app.listen({ port: PORT, host: '0.0.0.0' });
if (!ADMIN_PASSWORD) app.log.warn('ADMIN_PASSWORD není nastavené – administrace je vypnutá.');
