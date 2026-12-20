// Hra se odehrává na serveru: prohlížeč posílá jen „co hráč zvolil“, hody a výsledky počítá server.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import {
  canReroll,
  newGame,
  pendingChoice,
  rerollWithFate,
  resolvePending,
  startRoll,
  takeChoice,
  visibleChoices,
} from '../src/engine/game';
import { ATTRS, attrsError, createHero } from '../src/engine/rules';
import type { Attr, GameConfig, GameState, Story } from '../src/engine/types';
import { recordEvent } from './plays';
import { createPlayer, findByCode, getPlayer, type PlayerRecord, updateGame } from './players';
import { getConfig, getRecord } from './store';

const COOKIE = 'drd_pid';
const YEAR = 365 * 24 * 3600;

class GameError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

async function publishedStory(id: string): Promise<Story | null> {
  return (await getRecord(id))?.published ?? null;
}

function setCookie(req: FastifyRequest, reply: FastifyReply, playerId: string) {
  reply.setCookie(COOKIE, playerId, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: req.protocol === 'https',
    maxAge: YEAR,
  });
}

/** Hráč podle cookie; když žádný není, založí se nový. */
async function currentPlayer(req: FastifyRequest, reply: FastifyReply): Promise<PlayerRecord> {
  const existing = await getPlayer(req.cookies[COOKIE]);
  if (existing) return existing;
  const rec = await createPlayer();
  setCookie(req, reply, rec.playerId);
  return rec;
}

function track(rec: PlayerRecord, story: Story, game: GameState, event: Parameters<typeof recordEvent>[1]['event']) {
  if (!game.gameId) return;
  const { hero } = game;
  void recordEvent(game.gameId, {
    playerId: rec.playerId,
    code: rec.code,
    storyId: game.storyId,
    sceneId: game.sceneId,
    ending: story.scenes[game.sceneId]?.ending ?? null,
    flags: game.flags,
    hero: {
      name: hero.name,
      callName: hero.callName,
      professionId: hero.professionId,
      attrs: hero.attrs,
      health: hero.health,
      maxHealth: hero.maxHealth,
      fate: hero.fate,
    },
    event: { ...event, health: hero.health, fate: hero.fate },
  }).catch(() => undefined);
}

/** Co dostane prohlížeč: hra, příběh (zveřejněný) a kód hráče. */
async function view(rec: PlayerRecord, notice?: string) {
  let game = rec.game;
  let story: Story | null = null;
  if (game) {
    story = await publishedStory(game.storyId);
    if (!story || !story.scenes[game.sceneId]) {
      // Příběh byl stažen nebo se změnil tak, že rozehraná scéna zmizela.
      notice = 'Příběh se mezitím změnil a tvoje rozehraná hra v něm už nepokračuje. Začni prosím znovu.';
      await updateGame(rec.playerId, () => ({ game: null, result: null }));
      game = null;
      story = null;
    } else if (game.pendingRoll && !pendingChoice(game, story)) {
      game = { ...game, pendingRoll: undefined };
    }
  }
  return { code: rec.code, game, story, notice: notice ?? null };
}

export async function gameRoutes(app: FastifyInstance) {
  const send = async (reply: FastifyReply, fn: () => Promise<unknown>) => {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof GameError) return reply.code(err.status).send({ error: err.message });
      throw err;
    }
  };

  app.get('/api/me', async (req, reply) => view(await currentPlayer(req, reply)));

  // Pokračování na jiném zařízení: kód přepne cookie na hráče, kterému patří.
  const attempts = new Map<string, { n: number; until: number }>();
  app.post<{ Body: { code?: string } }>('/api/me/code', async (req, reply) => {
    const now = Date.now();
    const a = attempts.get(req.ip);
    if (a && a.until > now && a.n >= 10) {
      return reply.code(429).send({ error: 'Příliš mnoho pokusů. Zkus to znovu za pár minut.' });
    }
    const rec = await findByCode(String(req.body?.code ?? ''));
    if (!rec) {
      attempts.set(req.ip, { n: (a && a.until > now ? a.n : 0) + 1, until: now + 5 * 60_000 });
      return reply.code(404).send({ error: 'Takový kód neznáme. Zkontroluj, že jsi ho opsal přesně, např. VLK-4821.' });
    }
    setCookie(req, reply, rec.playerId);
    return view(rec);
  });

  app.post<{ Body: { storyId?: string; name?: string; callName?: string; professionId?: string; attrs?: Record<Attr, number> } }>(
    '/api/game/start',
    async (req, reply) =>
      send(reply, async () => {
        const rec = await currentPlayer(req, reply);
        const b = req.body ?? {};
        const story = await publishedStory(String(b.storyId ?? ''));
        if (!story) throw new GameError('Tohle dobrodružství není zveřejněné.', 404);
        const config: GameConfig = await getConfig();
        const prof = config.professions.find((p) => p.id === b.professionId);
        if (!prof) throw new GameError('Neznámé povolání.');
        const attrs = Object.fromEntries(ATTRS.map((a) => [a, Number(b.attrs?.[a])])) as Record<Attr, number>;
        const err = attrsError(attrs, config.rules);
        if (err) throw new GameError(err);
        const hero = createHero(String(b.name ?? '').slice(0, 30), prof, attrs, config.rules, String(b.callName ?? '').slice(0, 30));
        const game: GameState = { ...newGame(story, hero), gameId: randomUUID() };
        await updateGame(rec.playerId, () => ({ game, result: null }));
        track(rec, story, game, { type: 'start', toScene: game.sceneId, gained: game.gained });
        return view({ ...rec, game });
      }),
  );

  type Action = 'choose' | 'reroll' | 'continue' | 'quit';
  app.post<{ Params: { action: Action }; Body: { choice?: string } }>('/api/game/:action', async (req, reply) =>
    send(reply, async () => {
      const rec = await currentPlayer(req, reply);
      const action = req.params.action;
      if (!['choose', 'reroll', 'continue', 'quit'].includes(action)) throw new GameError('Neznámá akce.', 404);
      const config = await getConfig();

      const next = await updateGame(rec.playerId, async (cur) => {
        const prev = cur.game;
        if (!prev) throw new GameError('Nemáš rozehranou hru.', 409);
        const story = await publishedStory(prev.storyId);
        if (!story || !story.scenes[prev.sceneId]) throw new GameError('Příběh se změnil. Obnov stránku.', 409);

        if (action === 'quit') {
          if (!story.scenes[prev.sceneId].ending) track(cur, story, prev, { type: 'quit', fromScene: prev.sceneId });
          return { game: null, result: null };
        }

        let game: GameState;
        if (action === 'choose') {
          if (prev.pendingRoll) throw new GameError('Nejdřív dokonči hod.', 409);
          const choice = visibleChoices(prev, story.scenes[prev.sceneId]).find((c) => c.label === req.body?.choice);
          if (!choice) throw new GameError('Tahle volba teď není k dispozici. Obnov stránku.', 409);
          game = choice.check ? startRoll(prev, choice, config.rules) : takeChoice(prev, story, choice);
        } else if (action === 'reroll') {
          if (!canReroll(prev, story)) throw new GameError('Přehodit teď nejde.', 409);
          game = rerollWithFate(prev, story, config.rules);
          track(cur, story, game, { type: 'reroll', fromScene: game.sceneId, choice: game.pendingRoll?.choiceLabel });
        } else {
          if (!prev.pendingRoll) throw new GameError('Není co vyhodnotit.', 409);
          game = resolvePending(prev, story);
        }

        if (game.log.length > prev.log.length) {
          const entry = game.log[game.log.length - 1];
          track(cur, story, game, {
            type: 'step',
            fromScene: prev.sceneId,
            choice: entry.choice,
            roll: entry.roll && { dice: entry.roll.dice, total: entry.roll.total, dc: entry.roll.dc, success: entry.roll.success },
            toScene: game.sceneId,
            gained: game.gained,
          });
        }
        return { game, result: game };
      });
      return view({ ...rec, game: next });
    }),
  );

  // Jednorázový přenos hry rozehrané ve starší verzi (uložené jen v prohlížeči).
  app.post<{ Body: { state?: GameState } }>('/api/game/import', async (req, reply) =>
    send(reply, async () => {
      const rec = await currentPlayer(req, reply);
      if (rec.game) return view(rec);
      const s = req.body?.state;
      const story = s && (await publishedStory(String(s.storyId)));
      if (!s || !story || !story.scenes[s.sceneId] || !s.hero?.name) throw new GameError('Starou hru se nepodařilo přenést.', 422);
      const config = await getConfig();
      const prof = config.professions.find((p) => p.id === s.hero.professionId) ?? config.professions[0];
      const attrs = Object.fromEntries(ATTRS.map((a) => [a, Number(s.hero.attrs?.[a]) || config.rules.attrMin])) as Record<Attr, number>;
      const fresh = createHero(String(s.hero.name).slice(0, 30), prof, attrs, config.rules, String(s.hero.callName ?? '').slice(0, 30));
      const hero = {
        ...fresh,
        health: Math.min(fresh.maxHealth, Math.max(1, Number(s.hero.health) || fresh.maxHealth)),
        fate: Math.min(config.rules.startFate, Math.max(0, Number(s.hero.fate) || 0)),
      };
      const flags = Array.isArray(s.flags) ? s.flags.filter((f) => typeof f === 'string').slice(0, 200) : [];
      const game: GameState = {
        storyId: story.id,
        hero,
        sceneId: s.sceneId,
        flags,
        log: Array.isArray(s.log) ? s.log.slice(-200) : [],
        gameId: randomUUID(),
      };
      await updateGame(rec.playerId, () => ({ game: { ...game, gained: [] }, result: null }));
      track(rec, story, game, { type: 'start', toScene: game.sceneId });
      return view({ ...rec, game });
    }),
  );
}

