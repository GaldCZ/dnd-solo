import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../api';
import { Game } from '../components/Game';
import { applyLocally } from '../components/localAction';
import { enterScene } from '../engine/game';
import { PANTHEON_SETS, type Pantheon, type PantheonSet } from '../engine/pantheon';
import { createHero } from '../engine/rules';
import type { GameConfig, GameState, Story } from '../engine/types';
import { adminApi, type MediaItem, type StoryListItem, type StoryRecord, type VideoItem } from './adminApi';
import { PantheonEditor } from './PantheonEditor';
import { SoundLibrary } from './SoundLibrary';
import { PlaysView } from './PlaysView';
import { RulesEditor } from './RulesEditor';
import { StoryEditor } from './StoryEditor';
import { VideoLibrary } from './VideoLibrary';
import './admin.css';

type View = { kind: 'story'; id: string } | { kind: 'rules' } | { kind: 'videos' } | { kind: 'sounds' } | { kind: 'plays' } | { kind: 'pantheon'; set: PantheonSet };

interface Playtest {
  story: Story;
  sceneId: string;
  professionId: string;
  state: GameState;
}

export default function AdminApp() {
  const [config, setConfig] = useState<GameConfig | null>(null);
  const [stories, setStories] = useState<StoryListItem[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [sounds, setSounds] = useState<MediaItem[]>([]);
  const [pantheons, setPantheons] = useState<Record<PantheonSet, Pantheon> | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [record, setRecord] = useState<StoryRecord | null>(null);
  const [dirty, setDirty] = useState(false);
  const [playtest, setPlaytest] = useState<Playtest | null>(null);
  const [error, setError] = useState('');

  const loadStories = useCallback(async () => setStories(await adminApi.listStories()), []);
  const loadVideos = useCallback(async () => setVideos(await adminApi.listVideos()), []);
  const loadSounds = useCallback(async () => setSounds(await adminApi.listSounds()), []);

  useEffect(() => {
    (async () => {
      const [cfg, list, main, tolkien] = await Promise.all([
        adminApi.getSettings(),
        adminApi.listStories(),
        adminApi.getPantheon('main'),
        adminApi.getPantheon('tolkien'),
        loadVideos(),
        loadSounds(),
      ]);
      setConfig(cfg);
      setPantheons({ main, tolkien });
      setStories(list);
      if (list[0]) setView({ kind: 'story', id: list[0].id });
      else setView({ kind: 'rules' });
    })().catch((err) =>
      setError(
        err instanceof ApiError && err.status === 401
          ? 'Přihlášení se nezdařilo. Obnov stránku a zadej jméno a heslo správce.'
          : err instanceof Error
            ? err.message
            : 'Administraci se nepodařilo načíst.',
      ),
    );
  }, [loadVideos, loadSounds]);

  useEffect(() => {
    if (view?.kind !== 'story') return;
    setRecord(null);
    adminApi.getStory(view.id).then(setRecord, () => setError('Příběh se nepodařilo načíst.'));
  }, [view]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const go = (next: View) => {
    if (dirty && !window.confirm('Máš neuložené úpravy. Opravdu odejít?')) return;
    setDirty(false);
    setView(next);
  };

  const newStory = async () => {
    const title = window.prompt('Název nového příběhu');
    if (!title) return;
    const suggested = title
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
    const id = window.prompt('ID příběhu (v adrese a v souborech, nejde později změnit)', suggested);
    if (!id) return;
    try {
      await adminApi.createStory(id, title);
      await loadStories();
      go({ kind: 'story', id });
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Příběh se nepodařilo založit.');
    }
  };

  const startPlaytest = (story: Story, sceneId: string, professionId = config!.professions[0].id) => {
    const prof = config!.professions.find((p) => p.id === professionId) ?? config!.professions[0];
    const hero = createHero('Testovací postava', prof, prof.attrs, config!.rules, 'Testovací postavo');
    const base: GameState = { storyId: story.id, hero, sceneId, flags: [], log: [] };
    setPlaytest({ story, sceneId, professionId: prof.id, state: enterScene(base, story, sceneId) });
  };

  if (error) return <p className="loading">{error}</p>;
  if (!config || !view || !pantheons) return <p className="loading">Načítám administraci…</p>;

  // Editor zůstává při testovací hře připojený (jen skrytý), aby se neztratil rozpracovaný koncept.
  const playtestView = playtest && (
    <div className="playtest">
      <div className="playtest-bar">
        <span>
          Testovací hra z konceptu, nic se neukládá. Hraješ za
          <select
            value={playtest.professionId}
            onChange={(e) => startPlaytest(playtest.story, playtest.sceneId, e.target.value)}
          >
            {config.professions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </span>
        <span className="row">
          <button type="button" className="btn btn-small" onClick={() => startPlaytest(playtest.story, playtest.sceneId, playtest.professionId)}>
            Začít znovu
          </button>
          <button type="button" className="btn btn-small btn-primary" onClick={() => setPlaytest(null)}>
            Zpět do editoru
          </button>
        </span>
      </div>
      <Game
        story={playtest.story}
        config={config}
        state={playtest.state}
        playtest
        onAction={(a) => setPlaytest((p) => p && { ...p, state: applyLocally(p.state, p.story, config.rules, a) })}
        onQuit={() => setPlaytest(null)}
      />
    </div>
  );

  return (
    <>
      {playtestView}
      <div className="admin" hidden={!!playtest}>
        <aside className="admin-nav">
          <h1 className="blackletter">Jeskyně</h1>
          <p className="muted">Správa dobrodružství</p>
          <h2 className="nav-heading">Příběhy</h2>
          <ul>
            {stories.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className={view.kind === 'story' && view.id === s.id ? 'is-on' : ''}
                  onClick={() => go({ kind: 'story', id: s.id })}
                >
                  {s.title}
                  <span className="nav-meta">{!s.isPublished ? 'nezveřejněno' : s.hasChanges ? 'neveřejné změny' : 'zveřejněno'}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-small" onClick={newStory}>
            Nový příběh
          </button>
          <h2 className="nav-heading">Hra</h2>
          <ul>
            {PANTHEON_SETS.map((ps) => (
              <li key={ps.id}>
                <button
                  type="button"
                  className={view.kind === 'pantheon' && view.set === ps.id ? 'is-on' : ''}
                  onClick={() => go({ kind: 'pantheon', set: ps.id })}
                >
                  {ps.label} <span className="nav-meta">{pantheons[ps.id].deities.length} božstev</span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" className={view.kind === 'plays' ? 'is-on' : ''} onClick={() => go({ kind: 'plays' })}>
                Hráči
              </button>
            </li>
          </ul>
          <h2 className="nav-heading">Nastavení</h2>
          <ul>
            <li>
              <button type="button" className={view.kind === 'rules' ? 'is-on' : ''} onClick={() => go({ kind: 'rules' })}>
                Pravidla a povolání
              </button>
            </li>
            <li>
              <button type="button" className={view.kind === 'videos' ? 'is-on' : ''} onClick={() => go({ kind: 'videos' })}>
                Videa <span className="nav-meta">{videos.length}</span>
              </button>
            </li>
            <li>
              <button type="button" className={view.kind === 'sounds' ? 'is-on' : ''} onClick={() => go({ kind: 'sounds' })}>
                Zvuky <span className="nav-meta">{sounds.length}</span>
              </button>
            </li>
          </ul>
          <a className="nav-play" href="/" target="_blank" rel="noreferrer">
            Otevřít hru
          </a>
        </aside>

        <main className="admin-main">
          {view.kind === 'story' &&
            (record ? (
              <StoryEditor
                record={record}
                config={config}
                videos={videos}
                onVideosChanged={loadVideos}
                sounds={sounds}
                onSoundsChanged={loadSounds}
                onRecordChanged={(r) => {
                  setRecord(r);
                  void loadStories();
                }}
                onDeleted={async () => {
                  setDirty(false);
                  const list = await adminApi.listStories();
                  setStories(list);
                  setView(list[0] ? { kind: 'story', id: list[0].id } : { kind: 'rules' });
                }}
                onPlaytest={(story, sceneId) => startPlaytest(story, sceneId)}
                onDirtyChange={setDirty}
              />
            ) : (
              <p className="loading">Načítám příběh…</p>
            ))}
          {view.kind === 'pantheon' && (
            <PantheonEditor
              key={view.set}
              set={view.set}
              pantheon={pantheons[view.set]}
              onSaved={(p) => setPantheons({ ...pantheons, [view.set]: p })}
              onDirtyChange={setDirty}
            />
          )}
          {view.kind === 'rules' && <RulesEditor config={config} onSaved={setConfig} />}
          {view.kind === 'videos' && <VideoLibrary videos={videos} onChanged={loadVideos} />}
          {view.kind === 'sounds' && <SoundLibrary sounds={sounds} onChanged={loadSounds} />}
          {view.kind === 'plays' && <PlaysView stories={stories} config={config} />}
        </main>
      </div>
    </>
  );
}
