import { lazy, Suspense, useEffect, useState } from 'react';
import { ApiError, fetchConfig, fetchStories, playerApi, type Me } from './api';
import { CharacterCreate } from './components/CharacterCreate';
import { Game, type GameAction } from './components/Game';
import { Resume } from './components/Resume';
import type { GameConfig, GameState, StorySummary } from './engine/types';

const AdminApp = lazy(() => import('./admin/AdminApp'));

/** Starší verze hry ukládala rozehranou hru jen do prohlížeče; při první návštěvě ji přeneseme na server. */
const OLD_SAVE_KEY = 'drd-solo-save';

function takeOldSave(): GameState | null {
  try {
    const raw = localStorage.getItem(OLD_SAVE_KEY);
    localStorage.removeItem(OLD_SAVE_KEY);
    localStorage.removeItem('drd-player-id');
    return raw ? (JSON.parse(raw) as GameState) : null;
  } catch {
    return null;
  }
}

export function App() {
  if (window.location.pathname.startsWith('/admin')) {
    return (
      <Suspense fallback={<p className="loading">Načítám administraci…</p>}>
        <AdminApp />
      </Suspense>
    );
  }
  return <Player />;
}

const message = (err: unknown) => (err instanceof ApiError ? err.message : 'Nepodařilo se spojit se serverem. Zkontroluj připojení a zkus to znovu.');

function Player() {
  const [config, setConfig] = useState<GameConfig | null>(null);
  const [stories, setStories] = useState<StorySummary[]>([]);
  const [me, setMe] = useState<Me | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fatal, setFatal] = useState('');
  // Hráč, který se vrací k rozehrané hře, nejdřív uvidí, že pokračuje (a může začít znovu).
  const [resuming, setResuming] = useState(false);

  useEffect(() => {
    (async () => {
      const [cfg, list, current] = await Promise.all([fetchConfig(), fetchStories(), playerApi.me()]);
      setConfig(cfg);
      setStories(list);
      const old = takeOldSave();
      if (old && !current.game) {
        try {
          setMe(await playerApi.importOld(old));
          return;
        } catch {
          /* starou hru nešlo přenést – hráč začne znovu */
        }
      }
      setResuming(!!current.game);
      setMe(current);
    })().catch(() => setFatal('Hru se nepodařilo načíst. Zkontroluj připojení a obnov stránku.'));
  }, []);

  const run = async (fn: () => Promise<Me>) => {
    setBusy(true);
    setError('');
    try {
      setMe(await fn());
      return true;
    } catch (err) {
      setError(message(err));
      // Při nesouladu (např. příběh se změnil) si načteme aktuální stav ze serveru.
      if (err instanceof ApiError && err.status === 409) setMe(await playerApi.me().catch(() => me));
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (fatal) return <p className="loading">{fatal}</p>;
  if (!config || !me) return <p className="loading">Načítám…</p>;

  const errorBar = error && (
    <p className="action-error" role="alert">
      {error}
      <button type="button" onClick={() => setError('')} aria-label="Zavřít">
        ✕
      </button>
    </p>
  );

  if (!me.game || !me.story) {
    return (
      <>
        {errorBar}
        <CharacterCreate
          config={config}
          stories={stories}
          notice={me.notice ?? ''}
          onStart={(storyId, form) => run(() => playerApi.start({ storyId, ...form }))}
          onEnterCode={async (code) => {
            try {
              setMe(await playerApi.enterCode(code));
              return null;
            } catch (err) {
              return message(err);
            }
          }}
        />
      </>
    );
  }

  if (resuming) {
    return (
      <>
        {errorBar}
        <Resume
          story={me.story}
          config={config}
          state={me.game}
          code={me.code}
          busy={busy}
          onContinue={() => setResuming(false)}
          onNewGame={() => run(() => playerApi.act('quit')).then((ok) => ok && setResuming(false))}
        />
      </>
    );
  }

  const onAction = (a: GameAction) =>
    run(() => (a.type === 'choose' ? playerApi.act('choose', a.choice.label) : playerApi.act(a.type)));

  return (
    <>
      {errorBar}
      <Game
        story={me.story}
        config={config}
        state={me.game}
        code={me.code}
        busy={busy}
        onAction={onAction}
        onQuit={() => run(() => playerApi.act('quit'))}
      />
    </>
  );
}
