import { useCallback, useEffect, useMemo, useState } from 'react';
import { ATTR_NAMES, ATTRS } from '../engine/rules';
import type { GameConfig, Story } from '../engine/types';
import { adminApi, type PlayRecord, type PlaySummary, type StoryListItem } from './adminApi';
import { ENDING_NAMES } from './SceneEditor';

const REFRESH_MS = 20_000;
/** Bez aktivity déle než tohle už hru nepočítáme jako „právě hraje“. */
const ACTIVE_MS = 15 * 60_000;

function ago(iso: string) {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'právě teď';
  const m = Math.round(s / 60);
  if (m < 60) return `před ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `před ${h} h`;
  return new Date(iso).toLocaleDateString('cs-CZ');
}
const time = (iso: string) => new Date(iso).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

type Status = 'ending' | 'quit' | 'active' | 'idle';
function status(p: PlaySummary): Status {
  if (p.ending) return 'ending';
  if (p.quit) return 'quit';
  return Date.now() - new Date(p.updatedAt).getTime() < ACTIVE_MS ? 'active' : 'idle';
}
const STATUS_TEXT: Record<Status, string> = { ending: 'dohráno', quit: 'vzdal', active: 'právě hraje', idle: 'rozehráno' };

interface Props {
  stories: StoryListItem[];
  config: GameConfig;
}

export function PlaysView({ stories, config }: Props) {
  const [plays, setPlays] = useState<PlaySummary[] | null>(null);
  const [storyFilter, setStoryFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<PlayRecord | null>(null);
  const [storyData, setStoryData] = useState<Record<string, Story>>({});
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setPlays(await adminApi.listPlays());
      setError('');
    } catch {
      setError('Přehled hráčů se nepodařilo načíst.');
    }
  }, []);

  useEffect(() => {
    void load();
    const t = window.setInterval(load, REFRESH_MS);
    return () => window.clearInterval(t);
  }, [load]);

  // Názvy scén a texty zjištění bereme z aktuálního konceptu příběhu.
  useEffect(() => {
    for (const s of stories) {
      if (!storyData[s.id]) adminApi.getStory(s.id).then((r) => setStoryData((d) => ({ ...d, [s.id]: r.draft })), () => undefined);
    }
  }, [stories, storyData]);

  useEffect(() => {
    if (!selected) return setDetail(null);
    adminApi.getPlay(selected).then(setDetail, () => setDetail(null));
  }, [selected, plays]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/\s+/g, '');
    return (plays ?? []).filter(
      (p) =>
        (!storyFilter || p.storyId === storyFilter) &&
        (!q ||
          p.code?.toLowerCase().replace(/[\s-]/g, '').includes(q.replace(/-/g, '')) ||
          p.hero.name.toLowerCase().includes(q) ||
          p.notes?.toLowerCase().replace(/\s+/g, '').includes(q)),
    );
  }, [plays, storyFilter, search]);
  const sceneTitle = (storyId: string, sceneId?: string) =>
    (sceneId && storyData[storyId]?.scenes[sceneId]?.title) || sceneId || '';
  const storyTitle = (id: string) => stories.find((s) => s.id === id)?.title ?? id;
  const profName = (id: string) => config.professions.find((p) => p.id === id)?.name ?? id;

  const counts = useMemo(() => {
    const c = { total: visible.length, active: 0, ending: 0, quit: 0, idle: 0 };
    const endings = new Map<string, number>();
    for (const p of visible) {
      c[status(p)]++;
      if (p.ending) {
        const key = `${p.storyId}:${p.sceneId}`;
        endings.set(key, (endings.get(key) ?? 0) + 1);
      }
    }
    return { ...c, endings: [...endings.entries()].sort((a, b) => b[1] - a[1]) };
  }, [visible]);

  return (
    <div className="page-admin plays">
      <header className="page-admin-head">
        <h2>Hráči</h2>
        <div className="row">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Hledat kód, jméno, poznámku"
            aria-label="Hledat kód hráče, jméno postavy nebo text poznámky"
          />
          <select value={storyFilter} onChange={(e) => setStoryFilter(e.target.value)} aria-label="Příběh">
            <option value="">Všechny příběhy</option>
            {stories.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-small" onClick={load}>
            Obnovit
          </button>
        </div>
      </header>
      <p className="help">
        Přehled se obnovuje sám každých 20 sekund. Testovací hry z editoru se sem nezapočítávají. Když ti hráč pošle zprávu
        s kódem (např. VLK-4821), najdeš ho tady vyhledáváním.
      </p>
      {error && <p className="error-text">{error}</p>}

      {plays && (
        <section className="plays-stats">
          <div>
            <b>{counts.total}</b> her
          </div>
          <div>
            <b>{counts.active}</b> právě hraje
          </div>
          <div>
            <b>{counts.ending}</b> dohráno
          </div>
          <div>
            <b>{counts.idle}</b> rozehráno
          </div>
          <div>
            <b>{counts.quit}</b> vzdalo
          </div>
          {counts.endings.length > 0 && (
            <ul className="plays-endings">
              {counts.endings.map(([key, n]) => {
                const [sid, scene] = key.split(':');
                return (
                  <li key={key}>
                    {sceneTitle(sid, scene)}: <b>{n}×</b>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {!plays ? (
        <p className="loading">Načítám…</p>
      ) : visible.length === 0 ? (
        <p className="empty">Zatím nikdo nehrál. Jakmile hráč založí postavu, objeví se tady.</p>
      ) : (
        <div className="plays-layout">
          <table className="plays-table">
            <thead>
              <tr>
                <th>Postava</th>
                <th>Kde je</th>
                <th>Kroků</th>
                <th>Naposledy</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((p) => {
                const st = status(p);
                return (
                  <tr
                    key={p.gameId}
                    className={p.gameId === selected ? 'is-on' : ''}
                    tabIndex={0}
                    onClick={() => setSelected(p.gameId)}
                    onKeyDown={(e) => e.key === 'Enter' && setSelected(p.gameId)}
                  >
                    <td>
                      <strong>{p.hero.name}</strong>
                      {p.code && <span className="play-code">{p.code}</span>}
                      {p.notes && (
                        <span className="play-note-preview" title={p.notes}>
                          📜 {p.notes.split('\n')[0]}
                        </span>
                      )}
                      <span className="muted">
                        {profName(p.hero.professionId)}
                        {!storyFilter && stories.length > 1 && `, ${storyTitle(p.storyId)}`}
                      </span>
                    </td>
                    <td>
                      <span className={`status status-${st}`}>{STATUS_TEXT[st]}</span>
                      <span>{sceneTitle(p.storyId, p.sceneId)}</span>
                    </td>
                    <td>{p.steps}</td>
                    <td title={time(p.updatedAt)}>{ago(p.updatedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {detail && (
            <aside className="play-detail">
              <header>
                <h3>{detail.hero.name}</h3>
                {detail.code && (
                  <p className="play-code">
                    Kód hráče: <b>{detail.code}</b>
                  </p>
                )}
                <p className="muted">
                  {profName(detail.hero.professionId)}, oslovení „{detail.hero.callName || detail.hero.name}“
                </p>
                <p className="muted">
                  {ATTRS.map((a) => `${ATTR_NAMES[a]} ${detail.hero.attrs[a] ?? '?'}`).join(', ')}. Zdraví {detail.hero.health}/
                  {detail.hero.maxHealth}, osud {detail.hero.fate}.
                </p>
                <p className="muted">
                  Začal {time(detail.startedAt)}
                  {detail.ending && `, konec: ${ENDING_NAMES[detail.ending as keyof typeof ENDING_NAMES] ?? detail.ending}`}
                </p>
              </header>

              <PlayerNotes
                key={detail.playerId}
                playerId={detail.playerId}
                initial={detail.notes}
                onSaved={(notes) =>
                  setPlays((ps) => ps?.map((p) => (p.playerId === detail.playerId ? { ...p, notes } : p)) ?? ps)
                }
              />

              {detail.flags.some((f) => storyData[detail.storyId]?.flagLabels?.[f]) && (
                <section>
                  <h4>Zjištění a předměty</h4>
                  <ul className="play-flags">
                    {detail.flags
                      .filter((f) => storyData[detail.storyId]?.flagLabels?.[f])
                      .map((f) => (
                        <li key={f}>{storyData[detail.storyId]!.flagLabels![f]}</li>
                      ))}
                  </ul>
                </section>
              )}

              <section>
                <h4>Průběh</h4>
                <ol className="timeline">
                  {detail.events.map((e, i) => (
                    <li key={i} className={`ev ev-${e.type}`}>
                      <span className="ev-time">{time(e.at)}</span>
                      {e.type === 'start' && <span>Založil postavu a začal ve scéně „{sceneTitle(detail.storyId, e.toScene)}“.</span>}
                      {e.type === 'quit' && <span>Opustil dobrodružství ve scéně „{sceneTitle(detail.storyId, e.fromScene)}“.</span>}
                      {e.type === 'reroll' && <span>Přehodil neúspěch za bod osudu: „{e.choice}“.</span>}
                      {e.type === 'step' && (
                        <span>
                          <span className="muted">{sceneTitle(detail.storyId, e.fromScene)}:</span> „{e.choice}“
                          {e.roll && (
                            <span className={`ev-roll ${e.roll.success ? 'ok' : 'ko'}`}>
                              {' '}
                              {e.roll.dice.join('+')} → {e.roll.total}/{e.roll.dc} {e.roll.success ? 'úspěch' : 'neúspěch'}
                            </span>
                          )}
                          {' → '}
                          {sceneTitle(detail.storyId, e.toScene)}
                          {e.gained && e.gained.some((f) => storyData[detail.storyId]?.flagLabels?.[f]) && (
                            <span className="ev-gained">
                              {' '}
                              Zjistil:{' '}
                              {e.gained
                                .map((f) => storyData[detail.storyId]?.flagLabels?.[f])
                                .filter(Boolean)
                                .join(' ')}
                            </span>
                          )}
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              </section>

              <button
                type="button"
                className="btn btn-small btn-danger"
                onClick={async () => {
                  if (!window.confirm(`Smazat záznam hry „${detail.hero.name}“? Hráči to hru nesmaže, jen přehled.`)) return;
                  await adminApi.deletePlay(detail.gameId);
                  setSelected(null);
                  void load();
                }}
              >
                Smazat záznam
              </button>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

/** Poznámky k hráči (např. co odevzdal za pergamen). Patří hráči, ne jedné hře – vidíš je u všech jeho postav. */
function PlayerNotes({ playerId, initial, onSaved }: { playerId: string; initial: string; onSaved: (notes: string) => void }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const dirty = draft !== saved;

  // Automatické obnovení přehledu nesmí přepsat rozepsaný text.
  useEffect(() => {
    if (!dirty && initial !== saved) {
      setSaved(initial);
      setDraft(initial);
    }
  }, [initial]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setState('saving');
    try {
      const r = await adminApi.savePlayerNotes(playerId, draft);
      setSaved(r.notes);
      setDraft(r.notes);
      setState('saved');
      onSaved(r.notes);
    } catch {
      setState('error');
    }
  };

  return (
    <section className="play-notes">
      <h4>Poznámky k hráči</h4>
      <textarea
        value={draft}
        rows={4}
        maxLength={5000}
        placeholder="Např. co odevzdal za pergamen…"
        aria-label="Poznámky k hráči"
        onChange={(e) => {
          setDraft(e.target.value);
          setState('idle');
        }}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && dirty) void save();
        }}
      />
      <div className="row">
        <button type="button" className="btn btn-small" disabled={!dirty || state === 'saving'} onClick={save}>
          {state === 'saving' ? 'Ukládám…' : 'Uložit poznámku'}
        </button>
        {state === 'saved' && !dirty && <span className="muted">Uloženo.</span>}
        {state === 'error' && <span className="error-text">Poznámku se nepodařilo uložit.</span>}
        {dirty && state !== 'error' && <span className="muted">Neuloženo (Ctrl+Enter uloží)</span>}
      </div>
      <p className="help">Poznámka patří hráči s kódem, ne jen této postavě. Hráč ji nevidí.</p>
    </section>
  );
}
