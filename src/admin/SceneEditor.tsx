import { useEffect, useState } from 'react';
import { ATTR_NAMES, ATTRS, bonusFor, createHero, successChance, TAG_NAMES } from '../engine/rules';
import type { Attr, Check, Choice, Mood, Outcome, Profession, RulesConfig, Scene, Story, Tag } from '../engine/types';
import type { MediaItem, VideoItem } from './adminApi';
import { SoundPicker } from './SoundLibrary';
import { EffectsEditor, FlagsInput, NumberInput, SceneSelect } from './fields';
import { VideoPicker } from './VideoLibrary';

export const MOOD_NAMES: Record<Mood, string> = {
  night: 'Noc',
  fire: 'Oheň',
  forest: 'Les',
  cave: 'Jeskyně',
  crypt: 'Krypta',
  dawn: 'Úsvit',
};

export const ENDING_NAMES = {
  victory: 'Vítězství',
  bittersweet: 'Hořkosladký konec',
  defeat: 'Prohra',
  continued: 'Konec kapitoly (pokračování příště)',
} as const;

interface Props {
  story: Story;
  sceneId: string;
  rules: RulesConfig;
  professions: Profession[];
  videos: VideoItem[];
  onVideosChanged: () => void;
  sounds: MediaItem[];
  onSoundsChanged: () => void;
  onChange: (scene: Scene) => void;
  onRename: (to: string) => void;
  onDelete: () => void;
  onCreateScene: () => string | null;
  onPlaytest: () => void;
}

const emptyOutcome = (): Outcome => ({ goto: '' });

export function SceneEditor(props: Props) {
  const { story, sceneId, onChange } = props;
  const scene = story.scenes[sceneId];
  const [idDraft, setIdDraft] = useState(sceneId);
  useEffect(() => setIdDraft(sceneId), [sceneId]);

  const set = (patch: Partial<Scene>) => onChange({ ...scene, ...patch });
  const choices = scene.choices ?? [];
  const setChoice = (i: number, c: Choice) => set({ choices: choices.map((x, j) => (j === i ? c : x)) });
  const moveChoice = (i: number, d: number) => {
    const next = [...choices];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    set({ choices: next });
  };

  const isStart = story.start === sceneId;
  const isDeath = story.deathScene === sceneId;

  return (
    <div className="scene-editor">
      <div className="scene-head">
        <label className="grow">
          Název scény
          <input className="input-title" value={scene.title} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label>
          ID
          <input
            value={idDraft}
            onChange={(e) => setIdDraft(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
            onBlur={() => {
              if (idDraft && idDraft !== sceneId) {
                if (idDraft in story.scenes) {
                  window.alert(`Scéna „${idDraft}“ už existuje.`);
                  setIdDraft(sceneId);
                } else props.onRename(idDraft);
              }
            }}
          />
        </label>
      </div>
      <p className="scene-badges">
        {isStart && <span className="badge">Úvodní scéna</span>}
        {isDeath && <span className="badge badge-bad">Scéna smrti</span>}
        <button type="button" className="link" onClick={props.onPlaytest}>
          Hrát od této scény
        </button>
        {!isStart && !isDeath && (
          <button
            type="button"
            className="link link-danger"
            onClick={() => window.confirm(`Smazat scénu „${scene.title || sceneId}“?`) && props.onDelete()}
          >
            Smazat scénu
          </button>
        )}
      </p>

      <section className="panel">
        <h3>Video, zvuk a nálada</h3>
        <div className="row">
          <label className="grow">
            Video nebo GIF
            <VideoPicker
              value={scene.video}
              videos={props.videos}
              onChange={(video) => set({ video })}
              onUploaded={props.onVideosChanged}
            />
          </label>
          <label>
            Nálada (když video chybí)
            <select value={scene.mood} onChange={(e) => set({ mood: e.target.value as Mood })}>
              {Object.entries(MOOD_NAMES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="row">
          <label className="grow">
            Zvuk na pozadí (hraje ve smyčce, třeba oheň nebo hlahol)
            <SoundPicker
              value={scene.ambient}
              sounds={props.sounds}
              onChange={(ambient) => set({ ambient })}
              onUploaded={props.onSoundsChanged}
              emptyLabel="Bez zvuku na pozadí"
            />
          </label>
          <label className="grow">
            Zvuk při vstupu do scény (jednou)
            <SoundPicker
              value={scene.sound}
              sounds={props.sounds}
              onChange={(sound) => set({ sound })}
              onUploaded={props.onSoundsChanged}
            />
          </label>
        </div>
        <p className="help">Stejný zvuk na pozadí v navazujících scénách hraje dál bez přerušení, jiný se plynule prolne.</p>
      </section>

      <section className="panel">
        <h3>Text vypravěče</h3>
        <p className="help">
          Odstavce odděl prázdným řádkem. Hráči se zobrazují postupně. Jméno postavy vložíš jako {'{jmeno}'} (Radek) nebo
          oslovení jako {'{osloveni}'} (Radku). Funguje to i v textech voleb, výsledků hodů a zjištění.
        </p>
        <textarea
          className="narration-input"
          rows={Math.max(6, scene.text.join('\n\n').split('\n').length + 1)}
          value={scene.text.join('\n\n')}
          onChange={(e) => set({ text: e.target.value.split(/\n[ \t]*\n/) })}
        />
        <EffectsEditor label="Efekty při vstupu do scény" value={scene.onEnter} onChange={(onEnter) => set({ onEnter })} />
      </section>

      <section className="panel">
        <h3>Konec příběhu</h3>
        <select
          value={scene.ending ?? ''}
          onChange={(e) => set({ ending: (e.target.value || undefined) as Scene['ending'] })}
        >
          <option value="">Ne, příběh pokračuje volbami</option>
          {Object.entries(ENDING_NAMES).map(([k, v]) => (
            <option key={k} value={k}>
              Ano: {v}
            </option>
          ))}
        </select>
        {scene.ending && (
          <label>
            Vzkaz hráčům (zobrazí se jako dopis pod textem; můžeš použít {'{jmeno}'} a {'{osloveni}'})
            <textarea
              rows={5}
              value={scene.note ?? ''}
              placeholder="např. {jmeno}, než bude příběh pokračovat…"
              onChange={(e) => set({ note: e.target.value || undefined })}
            />
          </label>
        )}
      </section>

      {!scene.ending && (
        <section className="panel">
          <h3>Volby hráče</h3>
          {choices.length === 0 && <p className="help">Scéna zatím nemá žádnou volbu. Přidej aspoň jednu.</p>}
          <ol className="choice-list">
            {choices.map((c, i) => (
              <li key={i}>
                <ChoiceEditor
                  {...props}
                  index={i}
                  choice={c}
                  onChange={(next) => setChoice(i, next)}
                  onMove={(d) => moveChoice(i, d)}
                  canUp={i > 0}
                  canDown={i < choices.length - 1}
                  onRemove={() => set({ choices: choices.filter((_, j) => j !== i) })}
                />
              </li>
            ))}
          </ol>
          <div className="row">
            <button type="button" className="btn btn-small" onClick={() => set({ choices: [...choices, { label: '', goto: '' }] })}>
              Přidat volbu
            </button>
            <button
              type="button"
              className="btn btn-small"
              onClick={() =>
                set({
                  choices: [
                    ...choices,
                    { label: '', check: { attr: 'telo', success: emptyOutcome(), failure: emptyOutcome() } },
                  ],
                })
              }
            >
              Přidat volbu s hodem
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

interface ChoiceProps extends Omit<Props, 'onChange'> {
  index: number;
  choice: Choice;
  canUp: boolean;
  canDown: boolean;
  onChange: (c: Choice) => void;
  onMove: (d: number) => void;
  onRemove: () => void;
}

function ChoiceEditor({
  story,
  rules,
  professions,
  sounds,
  onSoundsChanged,
  choice,
  index,
  canUp,
  canDown,
  onChange,
  onMove,
  onRemove,
  onCreateScene,
}: ChoiceProps) {
  const set = (patch: Partial<Choice>) => onChange({ ...choice, ...patch });
  const check = choice.check;
  const setCheck = (patch: Partial<Check>) => set({ check: { ...check!, ...patch } });
  const hasConditions = !!(choice.requires || choice.hiddenIf || choice.classes);

  const toggleType = (withRoll: boolean) => {
    if (withRoll && !check) {
      onChange({
        ...choice,
        goto: undefined,
        check: { attr: 'telo', success: { goto: choice.goto ?? '' }, failure: emptyOutcome() },
      });
    } else if (!withRoll && check) {
      onChange({ ...choice, check: undefined, goto: check.success.goto });
    }
  };

  return (
    <article className={`choice-card ${check ? 'has-check' : ''}`}>
      <header className="choice-card-head">
        <span className="choice-num">{index + 1}.</span>
        <input
          className="grow"
          value={choice.label}
          placeholder="Text volby, např. Proplížit se dovnitř"
          onChange={(e) => set({ label: e.target.value })}
        />
        <button type="button" className="icon-btn" aria-label="Posunout nahoru" disabled={!canUp} onClick={() => onMove(-1)}>
          ↑
        </button>
        <button type="button" className="icon-btn" aria-label="Posunout dolů" disabled={!canDown} onClick={() => onMove(1)}>
          ↓
        </button>
        <button type="button" className="icon-btn icon-danger" aria-label="Smazat volbu" onClick={onRemove}>
          ✕
        </button>
      </header>

      <div className="segmented" role="radiogroup" aria-label="Typ volby">
        <button type="button" role="radio" aria-checked={!check} className={!check ? 'is-on' : ''} onClick={() => toggleType(false)}>
          Přechod bez hodu
        </button>
        <button type="button" role="radio" aria-checked={!!check} className={check ? 'is-on' : ''} onClick={() => toggleType(true)}>
          Hod 2k6
        </button>
      </div>

      {!check && (
        <label>
          Vede do scény
          <SceneSelect story={story} value={choice.goto} onChange={(goto) => set({ goto })} onCreate={onCreateScene} />
        </label>
      )}

      {check && (
        <>
          <div className="row">
            <label>
              Vlastnost
              <select value={check.attr} onChange={(e) => setCheck({ attr: e.target.value as Attr })}>
                {ATTRS.map((a) => (
                  <option key={a} value={a}>
                    {ATTR_NAMES[a]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Zaměření (+{rules.tagBonus})
              <select value={check.tag ?? ''} onChange={(e) => setCheck({ tag: (e.target.value || undefined) as Tag | undefined })}>
                <option value="">žádné</option>
                {Object.entries(TAG_NAMES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Obtížnost (kolik je úspěch)
              <NumberInput value={check.dc} min={2} max={40} placeholder={`${rules.defaultDc} (výchozí)`} onChange={(dc) => setCheck({ dc })} />
            </label>
          </div>
          <DcPreview check={check} rules={rules} professions={professions} />
          <label className="check">
            <input type="checkbox" checked={!!check.noReroll} onChange={(e) => setCheck({ noReroll: e.target.checked || undefined })} />
            Neúspěch nejde přehodit za bod osudu
          </label>
          <details className="conditions" open={!!check.dcMods?.length}>
            <summary>
              Úprava obtížnosti podle příznaku
              {check.dcMods?.length ? `: ${check.dcMods.map((m) => `${m.flag} ${m.add > 0 ? '+' : ''}${m.add}`).join(', ')}` : ': žádná'}
            </summary>
            {(check.dcMods ?? []).map((m, j) => {
              const mods = check.dcMods ?? [];
              const setMod = (patch: Partial<{ flag: string; add: number }>) =>
                setCheck({ dcMods: mods.map((x, k) => (k === j ? { ...x, ...patch } : x)) });
              return (
                <div className="row" key={j}>
                  <label className="grow">
                    Když má příznak
                    <input
                      value={m.flag}
                      list="story-flags"
                      onChange={(e) => setMod({ flag: e.target.value.trim().replace(/\s+/g, '_') })}
                    />
                  </label>
                  <label>
                    Obtížnost ±
                    <NumberInput value={m.add} onChange={(add) => setMod({ add: add ?? 0 })} />
                  </label>
                  <button
                    type="button"
                    className="icon-btn icon-danger"
                    aria-label="Smazat úpravu obtížnosti"
                    onClick={() => {
                      const next = mods.filter((_, k) => k !== j);
                      setCheck({ dcMods: next.length ? next : undefined });
                    }}
                  >
                    ✕
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              className="btn btn-small"
              onClick={() => setCheck({ dcMods: [...(check.dcMods ?? []), { flag: '', add: 2 }] })}
            >
              Přidat úpravu
            </button>
          </details>
          <div className="outcomes">
            <OutcomeEditor
              kind="success"
              story={story}
              value={check.success}
              onChange={(success) => setCheck({ success })}
              onCreateScene={onCreateScene}
              sounds={sounds}
              onSoundsChanged={onSoundsChanged}
            />
            <OutcomeEditor
              kind="failure"
              story={story}
              value={check.failure}
              onChange={(failure) => setCheck({ failure })}
              onCreateScene={onCreateScene}
              sounds={sounds}
              onSoundsChanged={onSoundsChanged}
            />
          </div>
        </>
      )}

      <label>
        {check ? 'Zvuk při hodu kostkami' : 'Zvuk při zvolení'}
        <SoundPicker value={choice.sound} sounds={sounds} onChange={(sound) => set({ sound })} onUploaded={onSoundsChanged} />
      </label>

      <details className="conditions" open={hasConditions}>
        <summary>Kdy se volba zobrazí{hasConditions ? '' : ': vždy'}</summary>
        <div className="row">
          <label className="grow">
            Jen s příznaky
            <FlagsInput value={choice.requires} listId="story-flags" onChange={(requires) => set({ requires })} />
          </label>
          <label className="grow">
            Skrýt, když má příznak
            <FlagsInput value={choice.hiddenIf} listId="story-flags" onChange={(hiddenIf) => set({ hiddenIf })} />
          </label>
        </div>
        <fieldset className="checks">
          <legend>Jen pro povolání (nic nezaškrtnuto = pro všechny)</legend>
          {professions.map((p) => (
            <label key={p.id} className="check">
              <input
                type="checkbox"
                checked={choice.classes?.includes(p.id) ?? false}
                onChange={(e) => {
                  const next = e.target.checked
                    ? [...(choice.classes ?? []), p.id]
                    : (choice.classes ?? []).filter((x) => x !== p.id);
                  set({ classes: next.length ? next : undefined });
                }}
              />
              {p.name}
            </label>
          ))}
        </fieldset>
      </details>
      <EffectsEditor label="Efekty volby (vždy)" value={choice.effects} onChange={(effects) => set({ effects })} />
    </article>
  );
}

/** Co obtížnost znamená pro jednotlivá povolání: kolik musí padnout na 2k6 a jaká je šance. */
function DcPreview({ check, rules, professions }: { check: Check; rules: RulesConfig; professions: Profession[] }) {
  const dc = check.dc ?? rules.defaultDc;
  return (
    <details className="dc-preview">
      <summary>
        Úspěch je součet <b>{dc}</b> a víc (2k6 + {ATTR_NAMES[check.attr]}
        {check.tag ? ` + ${rules.tagBonus} za zaměření ${TAG_NAMES[check.tag]}` : ''}). Kolik musí padnout podle povolání:
      </summary>
      <ul>
        {professions.map((p) => {
          const hero = createHero('', p, p.attrs, rules);
          const { attrBonus, tagBonus } = bonusFor(hero, check, rules);
          const need = dc - attrBonus - tagBonus;
          const roll = need <= 2 ? 'cokoli' : need > 12 ? (rules.criticals ? 'jen dvě šestky' : 'nejde') : `${need} a víc`;
          return (
            <li key={p.id}>
              <span>{p.name}</span>
              <span className="muted">{roll}</span>
              <b>{successChance(hero, { ...check, dcMods: undefined }, rules)} %</b>
            </li>
          );
        })}
      </ul>
      {check.dcMods?.length ? <p className="help">Úpravy podle příznaků (výše) tuhle tabulku ještě posunou.</p> : null}
    </details>
  );
}

function OutcomeEditor({
  kind,
  story,
  value,
  onChange,
  onCreateScene,
  sounds,
  onSoundsChanged,
}: {
  kind: 'success' | 'failure';
  story: Story;
  value: Outcome;
  onChange: (o: Outcome) => void;
  onCreateScene: () => string | null;
  sounds: MediaItem[];
  onSoundsChanged: () => void;
}) {
  return (
    <div className={`outcome outcome-${kind}`}>
      <h4>{kind === 'success' ? 'Při úspěchu' : 'Při neúspěchu'}</h4>
      <label>
        Vede do scény
        <SceneSelect story={story} value={value.goto} onChange={(goto) => onChange({ ...value, goto })} onCreate={onCreateScene} />
      </label>
      <label>
        Text vypravěče po hodu
        <textarea rows={3} value={value.text ?? ''} onChange={(e) => onChange({ ...value, text: e.target.value || undefined })} />
      </label>
      <label>
        Zvuk výsledku
        <SoundPicker value={value.sound} sounds={sounds} onChange={(sound) => onChange({ ...value, sound })} onUploaded={onSoundsChanged} />
      </label>
      <EffectsEditor value={value.effects} onChange={(effects) => onChange({ ...value, effects })} />
    </div>
  );
}
