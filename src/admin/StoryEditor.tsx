import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../api';
import { plural } from '../format';
import { renameScene, unreachableScenes, validateStory } from '../engine/game';
import type { GameConfig, Scene, Story } from '../engine/types';
import { adminApi, normalizeStory, type MediaItem, type StoryRecord, type VideoItem } from './adminApi';
import { storyFlags } from './fields';
import { ENDING_NAMES, SceneEditor } from './SceneEditor';
import { StoryMap } from './StoryMap';

type Tab = 'scenes' | 'map' | 'story';

interface Props {
  record: StoryRecord;
  config: GameConfig;
  videos: VideoItem[];
  onVideosChanged: () => void;
  sounds: MediaItem[];
  onSoundsChanged: () => void;
  onRecordChanged: (r: StoryRecord) => void;
  onDeleted: () => void;
  onPlaytest: (story: Story, sceneId: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}

/** Záloha rozpracovaného konceptu v prohlížeči – pojistka, kdyby uložení selhalo nebo se zavřela karta. */
interface Backup {
  draft: Story;
  at: number;
}
const backupKey = (id: string) => `drd-admin-backup:${id}`;

function readBackup(record: StoryRecord): Backup | null {
  try {
    const raw = localStorage.getItem(backupKey(record.draft.id));
    if (!raw) return null;
    const b = JSON.parse(raw) as Backup;
    return JSON.stringify(b.draft) === JSON.stringify(record.draft) ? null : b;
  } catch {
    return null;
  }
}

function writeBackup(id: string, b: Backup | null) {
  try {
    if (b) localStorage.setItem(backupKey(id), JSON.stringify(b));
    else localStorage.removeItem(backupKey(id));
  } catch {
    /* úložiště nemusí být dostupné */
  }
}

const sceneCount = (s: Story) => {
  const n = Object.keys(s.scenes).length;
  return `${n} ${plural(n, 'scéna', 'scény', 'scén')}`;
};

/** ID scény z ID chyby („krypta: …“ → krypta). */
const sceneOfError = (e: string) => e.split(':')[0];

export function StoryEditor({ record, config, videos, onVideosChanged, sounds, onSoundsChanged, onRecordChanged, onDeleted, onPlaytest, onDirtyChange }: Props) {
  const [draft, setDraft] = useState<Story>(record.draft);
  const [saved, setSaved] = useState(JSON.stringify(record.draft));
  const [tab, setTab] = useState<Tab>('scenes');
  const [onlyNoVideo, setOnlyNoVideo] = useState(false);
  const [selected, setSelected] = useState(record.draft.start);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [backupOffer, setBackupOffer] = useState<Backup | null>(() => readBackup(record));

  useEffect(() => {
    setDraft(record.draft);
    setSaved(JSON.stringify(record.draft));
    setSelected((s) => (s in record.draft.scenes ? s : record.draft.start));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record.draft.id]);

  const dirty = JSON.stringify(draft) !== saved;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  useEffect(() => {
    if (dirty) writeBackup(draft.id, { draft, at: Date.now() });
    else if (!backupOffer) writeBackup(draft.id, null);
  }, [draft, dirty, backupOffer]);

  const errors = useMemo(() => validateStory(draft), [draft]);
  const orphans = useMemo(() => unreachableScenes(draft), [draft]);
  const problemScenes = useMemo(() => new Set(errors.map(sceneOfError)), [errors]);
  const flags = useMemo(() => storyFlags(draft), [draft]);
  const publishedSame = record.published && JSON.stringify(normalizeStory(draft)) === JSON.stringify(record.published);

  const save = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      const normalized = normalizeStory(draft);
      const res = await adminApi.saveStory(normalized);
      setDraft(res.draft);
      setSaved(JSON.stringify(res.draft));
      onRecordChanged(res);
      setMessage({ kind: 'ok', text: 'Koncept uložen. Hráči ho uvidí až po zveřejnění.' });
      return true;
    } catch (err) {
      const reason = err instanceof ApiError ? err.message : 'Server neodpovídá.';
      setMessage({ kind: 'error', text: `Koncept se NEULOŽIL: ${reason} Úpravy zůstávají zálohované v tomto prohlížeči.` });
      return false;
    } finally {
      setBusy(false);
    }
  }, [draft, onRecordChanged]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        if (dirty && !busy) void save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dirty, busy, save]);

  const publish = async () => {
    if (dirty && !(await save())) return;
    setBusy(true);
    try {
      const res = await adminApi.publish(draft.id);
      onRecordChanged(res);
      setMessage({ kind: 'ok', text: 'Zveřejněno. Hráči teď hrají tuto verzi.' });
    } catch (err) {
      const list = err instanceof ApiError && Array.isArray(err.data.errors) ? ` ${(err.data.errors as string[]).join(' ')}` : '';
      setMessage({ kind: 'error', text: `${err instanceof Error ? err.message : 'Zveřejnění selhalo.'}${list}` });
    } finally {
      setBusy(false);
    }
  };

  const unpublish = async () => {
    if (!window.confirm('Stáhnout příběh? Hráči ho přestanou vidět a rozehrané hry skončí.')) return;
    const res = await adminApi.unpublish(draft.id);
    onRecordChanged(res);
    setMessage({ kind: 'ok', text: 'Příběh stažen. Koncept zůstává.' });
  };

  const remove = async () => {
    const answer = window.prompt(`Smazání nejde vrátit. Pro potvrzení napiš ID příběhu: ${draft.id}`);
    if (answer !== draft.id) return;
    await adminApi.deleteStory(draft.id);
    onDeleted();
  };

  const setScene = (id: string, scene: Scene) => setDraft((d) => ({ ...d, scenes: { ...d.scenes, [id]: scene } }));

  const createScene = (): string | null => {
    const raw = window.prompt('ID nové scény (malá písmena, číslice, podtržítko), např. mlyn_sklep');
    if (!raw) return null;
    const id = raw
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60);
    if (!id) return null;
    if (id in draft.scenes) {
      window.alert(`Scéna „${id}“ už existuje.`);
      return null;
    }
    setDraft((d) => ({
      ...d,
      scenes: { ...d.scenes, [id]: { title: '', mood: 'night', text: [''], choices: [] } },
    }));
    return id;
  };

  const status = !record.published
    ? 'Nezveřejněno'
    : publishedSame && !dirty
      ? 'Zveřejněno, bez změn'
      : 'Zveřejněno, koncept má změny';

  return (
    <div className="story-editor">
      <datalist id="story-flags">
        {flags.map((f) => (
          <option key={f} value={f} />
        ))}
      </datalist>

      {backupOffer && (
        <div className="backup-offer" role="alert">
          <p>
            V tomto prohlížeči je neuložená verze příběhu z {new Date(backupOffer.at).toLocaleString('cs-CZ')} (
            {sceneCount(backupOffer.draft)}). Na serveru je uložená jiná verze ({sceneCount(record.draft)}).
          </p>
          <div className="row">
            <button
              type="button"
              className="btn btn-primary btn-small"
              onClick={() => {
                setDraft(backupOffer.draft);
                setBackupOffer(null);
                setMessage({ kind: 'ok', text: 'Neuložená verze obnovena. Ulož ji tlačítkem Uložit koncept.' });
              }}
            >
              Obnovit neuloženou verzi
            </button>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => window.confirm('Zahodit neuloženou verzi? Nejde to vrátit.') && setBackupOffer(null)}
            >
              Zahodit
            </button>
          </div>
        </div>
      )}

      <header className="editor-bar">
        <div>
          <h2>{draft.title || draft.id}</h2>
          <p className="muted">
            {status}
            {dirty && <strong className="dirty"> · neuložené úpravy</strong>}
          </p>
          {message && <p className={message.kind === 'ok' ? 'ok-text' : 'error-text save-error'}>{message.text}</p>}
        </div>
        <div className="editor-actions">
          <button type="button" className="btn" disabled={!dirty || busy} onClick={save} title="Ctrl+S">
            Uložit koncept
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || errors.length > 0 || (!!publishedSame && !dirty)}
            onClick={publish}
            title={errors.length ? 'Nejdřív oprav chyby v příběhu.' : ''}
          >
            Zveřejnit
          </button>
        </div>
      </header>

      {(errors.length > 0 || orphans.length > 0) && (
        <details className="problems" open={errors.length > 0}>
          <summary>
            {errors.length > 0 && `${errors.length} ${errors.length === 1 ? 'chyba brání' : 'chyb brání'} zveřejnění`}
            {errors.length > 0 && orphans.length > 0 && ', '}
            {orphans.length > 0 && `${orphans.length} nedosažitelných scén`}
          </summary>
          <ul>
            {errors.map((e) => (
              <li key={e}>
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    if (sceneOfError(e) in draft.scenes) {
                      setSelected(sceneOfError(e));
                      setTab('scenes');
                    }
                  }}
                >
                  {e}
                </button>
              </li>
            ))}
            {orphans.map((id) => (
              <li key={id} className="muted">
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    setSelected(id);
                    setTab('scenes');
                  }}
                >
                  {id}: žádná volba sem nevede.
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <nav className="tabs" role="tablist">
        {(
          [
            ['scenes', 'Scény'],
            ['map', 'Mapa větvení'],
            ['story', 'Nastavení příběhu'],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </nav>

      {tab === 'scenes' && (
        <div className="scenes-layout">
          <aside className="scene-list">
            {(() => {
              const missing = Object.values(draft.scenes).filter((s) => !s.video).length;
              return missing > 0 ? (
                <label className="check no-video-filter">
                  <input type="checkbox" checked={onlyNoVideo} onChange={(e) => setOnlyNoVideo(e.target.checked)} />
                  Jen bez videa ({missing})
                </label>
              ) : (
                <p className="all-video">Všechny scény mají video.</p>
              );
            })()}
            <ul>
              {Object.entries(draft.scenes)
                .filter(([id, s]) => !onlyNoVideo || !s.video || id === selected)
                .map(([id, s]) => (
                <li key={id}>
                  <button
                    type="button"
                    className={[id === selected ? 'is-on' : '', s.video ? '' : 'no-video'].join(' ')}
                    onClick={() => setSelected(id)}
                  >
                    <span className="scene-list-title">
                      {problemScenes.has(id) && <span className="dot-error" aria-label="obsahuje chybu" />}
                      {s.title || <em>bez názvu</em>}
                      {!s.video && <span className="tag-no-video">bez videa</span>}
                    </span>
                    <span className="scene-list-meta">
                      {id}
                      {id === draft.start && ' · start'}
                      {s.ending && ` · ${ENDING_NAMES[s.ending]}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                const id = createScene();
                if (id) setSelected(id);
              }}
            >
              Přidat scénu
            </button>
          </aside>
          {draft.scenes[selected] && (
            <SceneEditor
              story={draft}
              sceneId={selected}
              rules={config.rules}
              professions={config.professions}
              videos={videos}
              onVideosChanged={onVideosChanged}
              sounds={sounds}
              onSoundsChanged={onSoundsChanged}
              onChange={(scene) => setScene(selected, scene)}
              onRename={(to) => {
                setDraft((d) => renameScene(d, selected, to));
                setSelected(to);
              }}
              onDelete={() => {
                setDraft((d) => {
                  const scenes = { ...d.scenes };
                  delete scenes[selected];
                  return { ...d, scenes };
                });
                setSelected(draft.start);
              }}
              onCreateScene={createScene}
              onPlaytest={() => onPlaytest(normalizeStory(draft), selected)}
            />
          )}
        </div>
      )}

      {tab === 'map' && (
        <StoryMap
          story={draft}
          selected={selected}
          problems={problemScenes}
          onSelect={(id) => {
            setSelected(id);
            setTab('scenes');
          }}
        />
      )}

      {tab === 'story' && (
        <section className="panel story-meta">
          <label>
            Název
            <input className="input-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          </label>
          <label>
            Úvod (zobrazí se při tvorbě postavy)
            <textarea rows={3} value={draft.intro} onChange={(e) => setDraft({ ...draft, intro: e.target.value })} />
          </label>
          <div className="row">
            <label className="grow">
              Úvodní scéna
              <select value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })}>
                {Object.entries(draft.scenes).map(([id, s]) => (
                  <option key={id} value={id}>
                    {s.title || id} ({id})
                  </option>
                ))}
              </select>
            </label>
            <label className="grow">
              Scéna při smrti (zdraví 0)
              <select value={draft.deathScene} onChange={(e) => setDraft({ ...draft, deathScene: e.target.value })}>
                {Object.entries(draft.scenes).map(([id, s]) => (
                  <option key={id} value={id}>
                    {s.title || id} ({id})
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flag-labels">
            <h3>Zjištění a předměty pro hráče</h3>
            <p className="help">
              Příznak s vyplněným textem hráč uvidí v přehledu postavy a při jeho získání se mu ukáže „Nové zjištění“.
              Příznaky bez textu zůstávají skryté (např. „prohledan_druid“).
            </p>
            {flags.length === 0 ? (
              <p className="help">Příběh zatím nepoužívá žádné příznaky.</p>
            ) : (
              <div className="flag-label-grid">
                {flags.map((f) => (
                  <label key={f}>
                    <code>{f}</code>
                    <input
                      value={draft.flagLabels?.[f] ?? ''}
                      placeholder="skryté"
                      onChange={(e) => {
                        const next = { ...(draft.flagLabels ?? {}), [f]: e.target.value };
                        if (!e.target.value) delete next[f];
                        setDraft({ ...draft, flagLabels: Object.keys(next).length ? next : undefined });
                      }}
                    />
                  </label>
                ))}
              </div>
            )}
          </div>
          <div className="danger-zone">
            {record.published && (
              <button type="button" className="btn btn-small" onClick={unpublish}>
                Stáhnout ze hry
              </button>
            )}
            <button type="button" className="btn btn-small btn-danger" onClick={remove}>
              Smazat příběh
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
