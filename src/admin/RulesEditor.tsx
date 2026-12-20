import { useEffect, useState } from 'react';
import { ApiError } from '../api';
import { ATTR_NAMES, ATTRS, attrsError, TAG_NAMES } from '../engine/rules';
import type { GameConfig, Profession, RulesConfig, Tag } from '../engine/types';
import { adminApi } from './adminApi';
import { NumberInput } from './fields';

const RULE_FIELDS: { key: keyof RulesConfig; label: string; help: string }[] = [
  { key: 'attrPoints', label: 'Body na vlastnosti', help: 'Kolik bodů hráč rozdělí mezi Tělo, Duši a Vliv.' },
  { key: 'attrMin', label: 'Minimum vlastnosti', help: '' },
  { key: 'attrMax', label: 'Maximum vlastnosti', help: '' },
  { key: 'defaultDc', label: 'Výchozí obtížnost', help: '2k6 + vlastnost + zaměření musí dosáhnout aspoň tohoto čísla.' },
  { key: 'tagBonus', label: 'Bonus za zaměření', help: '' },
  { key: 'startFate', label: 'Body osudu na začátku', help: 'Každý přehodí jeden neúspěšný hod.' },
  { key: 'baseHealth', label: 'Základ zdraví', help: 'Zdraví = základ + Tělo.' },
];

export function RulesEditor({ config, onSaved }: { config: GameConfig; onSaved: (c: GameConfig) => void }) {
  const [draft, setDraft] = useState(config);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  useEffect(() => setDraft(config), [config]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(config);
  const setRule = (k: keyof RulesConfig, v: number | boolean | undefined) =>
    setDraft((d) => ({ ...d, rules: { ...d.rules, [k]: v } }));
  const setProf = (i: number, p: Profession) =>
    setDraft((d) => ({ ...d, professions: d.professions.map((x, j) => (j === i ? p : x)) }));

  const save = async () => {
    setStatus(null);
    try {
      const saved = await adminApi.saveSettings(draft);
      onSaved(saved);
      setStatus({ kind: 'ok', text: 'Pravidla uložena. Platí pro nové i rozehrané hry.' });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof ApiError ? err.message : 'Uložení selhalo.' });
    }
  };

  return (
    <div className="page-admin">
      <header className="page-admin-head">
        <h2>Pravidla a povolání</h2>
        <button type="button" className="btn btn-primary" disabled={!dirty} onClick={save}>
          Uložit pravidla
        </button>
      </header>
      {status && <p className={status.kind === 'ok' ? 'ok-text' : 'error-text'}>{status.text}</p>}

      <section className="panel">
        <h3>Pravidla</h3>
        <div className="rules-grid">
          {RULE_FIELDS.map((f) => (
            <label key={f.key}>
              {f.label}
              <NumberInput value={draft.rules[f.key] as number} min={0} max={99} onChange={(v) => setRule(f.key, v ?? 0)} />
              {f.help && <span className="help">{f.help}</span>}
            </label>
          ))}
          <label className="check">
            <input type="checkbox" checked={draft.rules.criticals} onChange={(e) => setRule('criticals', e.target.checked)} />
            Dvě šestky vždy uspějí, dvě jedničky vždy selžou
          </label>
        </div>
      </section>

      <section className="panel">
        <h3>Povolání</h3>
        <p className="help">Rozdělení bodů je doporučené; hráč si ho při tvorbě postavy může upravit.</p>
        <div className="prof-edit-list">
          {draft.professions.map((p, i) => {
            const err = attrsError(p.attrs, draft.rules);
            return (
              <article key={i} className="prof-edit">
                <div className="row">
                  <label className="grow">
                    Jméno
                    <input value={p.name} onChange={(e) => setProf(i, { ...p, name: e.target.value })} />
                  </label>
                  <label>
                    ID
                    <input
                      value={p.id}
                      onChange={(e) => setProf(i, { ...p, id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })}
                    />
                  </label>
                  <button
                    type="button"
                    className="icon-btn icon-danger"
                    aria-label={`Smazat povolání ${p.name}`}
                    disabled={draft.professions.length <= 1}
                    onClick={() =>
                      window.confirm(`Smazat povolání „${p.name}“?`) &&
                      setDraft((d) => ({ ...d, professions: d.professions.filter((_, j) => j !== i) }))
                    }
                  >
                    ✕
                  </button>
                </div>
                <label>
                  Popis
                  <input value={p.blurb} onChange={(e) => setProf(i, { ...p, blurb: e.target.value })} />
                </label>
                <div className="row">
                  {ATTRS.map((a) => (
                    <label key={a}>
                      {ATTR_NAMES[a]}
                      <NumberInput
                        value={p.attrs[a]}
                        min={draft.rules.attrMin}
                        max={draft.rules.attrMax}
                        onChange={(v) => setProf(i, { ...p, attrs: { ...p.attrs, [a]: v ?? 0 } })}
                      />
                    </label>
                  ))}
                </div>
                {err && <p className="error-text">{err}</p>}
                <fieldset className="checks">
                  <legend>Zaměření</legend>
                  {(Object.keys(TAG_NAMES) as Tag[]).map((t) => (
                    <label key={t} className="check">
                      <input
                        type="checkbox"
                        checked={p.tags.includes(t)}
                        onChange={(e) =>
                          setProf(i, { ...p, tags: e.target.checked ? [...p.tags, t] : p.tags.filter((x) => x !== t) })
                        }
                      />
                      {TAG_NAMES[t]}
                    </label>
                  ))}
                </fieldset>
              </article>
            );
          })}
        </div>
        <button
          type="button"
          className="btn btn-small"
          onClick={() =>
            setDraft((d) => {
              const base = Math.floor(d.rules.attrPoints / 3);
              const rest = d.rules.attrPoints - base * 3;
              return {
                ...d,
                professions: [
                  ...d.professions,
                  { id: `povolani-${d.professions.length + 1}`, name: 'Nové povolání', blurb: '', attrs: { telo: base + rest, duse: base, vliv: base }, tags: [] },
                ],
              };
            })
          }
        >
          Přidat povolání
        </button>
      </section>
    </div>
  );
}
