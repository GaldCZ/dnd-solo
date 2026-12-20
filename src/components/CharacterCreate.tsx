import { useState } from 'react';
import { ATTR_NAMES, ATTRS, attrsError, attrSum, TAG_NAMES } from '../engine/rules';
import type { Attr, GameConfig, StorySummary } from '../engine/types';
import { plural } from '../format';

interface Props {
  config: GameConfig;
  stories: StorySummary[];
  notice?: string;
  onStart: (storyId: string, form: NewHero) => Promise<unknown>;
  /** Pokračování na jiném zařízení. Vrací chybovou hlášku, nebo null. */
  onEnterCode: (code: string) => Promise<string | null>;
}

export interface NewHero {
  name: string;
  callName: string;
  professionId: string;
  attrs: Record<Attr, number>;
}

function HowToPlay({ config }: { config: GameConfig }) {
  const { rules } = config;
  const fate = `${rules.startFate} ${plural(rules.startFate, 'bod', 'body', 'bodů')} osudu`;
  return (
    <details className="rules">
      <summary>Jak se hraje</summary>
      <div className="rules-body">
        <section>
          <h3>Příběh</h3>
          <p>
            Každá scéna začíná krátkým videem a textem vypravěče. Pak se rozhodneš, co uděláš. Tvoje volby mění, co se stane dál,
            koho potkáš a co zjistíš. Některé cesty se otevřou jen tomu, kdo něco ví, něco našel, nebo má správné povolání.
          </p>
        </section>
        <section>
          <h3>Postava</h3>
          <p>
            Rozdělíš {rules.attrPoints} bodů mezi tři vlastnosti (každá {rules.attrMin}–{rules.attrMax}):
          </p>
          <ul>
            <li><b>Tělo</b>: síla, boj, vytrvalost a zdraví.</li>
            <li><b>Duše</b>: vnímání, magie, stopy, poznání.</li>
            <li><b>Vliv</b>: řeč, přesvědčování, autorita.</li>
          </ul>
          <p>
            Povolání ti dá doporučené rozdělení, <b>zaměření</b> (třeba boj nebo stopování) a vlastní volby v příběhu, které jiní nemají.
          </p>
        </section>
        <section>
          <h3>Hod kostkami</h3>
          <p>
            U riskantní volby hodíš dvěma šestistěnnými kostkami a přičteš vlastnost. Když se hod týká tvého zaměření, přičteš ještě
            +{rules.tagBonus}. Dosáhneš-li obtížnosti (obvykle {rules.defaultDc}), uspěješ. U každé volby vidíš šanci na úspěch.
          </p>
          {rules.criticals && <p>Dvě šestky jsou vždy úspěch, dvě jedničky vždy neúspěch.</p>}
          <p>
            Tvoje dřívější činy mohou hod usnadnit i ztížit: co víš, s kým ses usmířil, nebo jak dopadla včerejší medovina.
          </p>
        </section>
        <section>
          <h3>Osud a zdraví</h3>
          <p>
            Máš {fate}. Každým můžeš jednou přehodit neúspěšný hod, ale ne každý hod jde přehodit. Zdraví ti ubírají rány; když
            klesne na nulu, tvoje cesta končí.
          </p>
        </section>
        <section>
          <h3>Co si hra pamatuje</h3>
          <ul>
            <li><b>Zjištění a předměty</b>: v přehledu postavy vidíš, co jsi zjistil a našel.</li>
            <li><b>Deník</b>: všechny tvé volby a hody.</li>
            <li><b>Kód hráče</b>: s ním pokračuješ na jiném zařízení. Uveď ho i ve zprávě Pánovi jeskyně.</li>
          </ul>
          <p>Hra se ukládá sama, můžeš ji kdykoli zavřít a vrátit se.</p>
        </section>
        <section>
          <h3>Zvuk</h3>
          <p>Hra má zvuky a hudbu scén. Tlačítkem „Ztlumit“ u obrazu scény je vypneš.</p>
        </section>
      </div>
    </details>
  );
}

function CodeEntry({ onEnterCode }: { onEnterCode: Props['onEnterCode'] }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="code-entry"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError((await onEnterCode(code)) ?? '');
        setBusy(false);
      }}
    >
      <label className="field">
        <span>Kód hráče</span>
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="např. VLK-4821" autoCapitalize="characters" />
      </label>
      <button className="btn btn-ghost" type="submit" disabled={busy || !code.trim()}>
        Pokračovat
      </button>
      {error && <p className="form-error">{error}</p>}
    </form>
  );
}

/** Dvě cesty z úvodní stránky: založit novou postavu, nebo pokračovat v rozehrané hře kódem hráče. */
function StartPaths({ onEnterCode }: { onEnterCode: Props['onEnterCode'] }) {
  return (
    <div className="start-paths">
      <section className="start-path start-path-new">
        <h2>Nová hra</h2>
        <p>Vytvoř si postavu a vydej se na cestu od začátku.</p>
        <a className="btn btn-primary" href="#nova-postava">
          Vytvořit postavu
        </a>
      </section>
      <section className="start-path">
        <h2>Rozehraná hra</h2>
        <p>Hraješ na jiném zařízení nebo v jiném prohlížeči? Zadej svůj kód hráče a pokračuj tam, kde jsi skončil.</p>
        <CodeEntry onEnterCode={onEnterCode} />
      </section>
    </div>
  );
}

export function CharacterCreate({ config, stories, notice, onStart, onEnterCode }: Props) {
  const { rules, professions } = config;
  const [storyId, setStoryId] = useState(stories[0]?.id ?? '');
  const [name, setName] = useState('');
  const [callName, setCallName] = useState('');
  const [callTouched, setCallTouched] = useState(false);
  const [profId, setProfId] = useState(professions[0].id);
  const [attrs, setAttrs] = useState<Record<Attr, number>>({ ...professions[0].attrs });
  const [starting, setStarting] = useState(false);
  const story = stories.find((s) => s.id === storyId);
  const prof = professions.find((p) => p.id === profId)!;
  const error = attrsError(attrs, rules);
  const left = rules.attrPoints - attrSum(attrs);

  if (!story) {
    return (
      <main className="create">
        <header className="create-head">
          <h1 className="blackletter">Dračí doupě</h1>
          <p className="create-intro">Zatím tu není žádné zveřejněné dobrodružství. Vrať se později.</p>
        </header>
        <section className="start-path">
          <h2>Rozehraná hra</h2>
          <p>Máš kód hráče? Zadej ho a pokračuj tam, kde jsi skončil.</p>
          <CodeEntry onEnterCode={onEnterCode} />
        </section>
      </main>
    );
  }

  const pickProfession = (id: string) => {
    setProfId(id);
    setAttrs({ ...professions.find((p) => p.id === id)!.attrs });
  };

  const bump = (a: Attr, d: number) => setAttrs((cur) => ({ ...cur, [a]: cur[a] + d }));

  return (
    <main className="create">
      {notice && <p className="notice">{notice}</p>}
      <header className="create-head">
        <p className="create-kicker">Sólo dobrodružství podle Dračího doupěte II</p>
        <h1 className="blackletter">{story.title}</h1>
        <p className="create-intro">{story.intro}</p>
      </header>

      <StartPaths onEnterCode={onEnterCode} />

      <HowToPlay config={config} />

      <form
        id="nova-postava"
        className="create-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (error) return;
          setStarting(true);
          void onStart(story.id, { name, callName, professionId: prof.id, attrs }).finally(() => setStarting(false));
        }}
      >
        <h2 className="create-form-title">Nová hra: tvoje postava</h2>
        {stories.length > 1 && (
          <fieldset className="stories">
            <legend>Dobrodružství</legend>
            {stories.map((s) => (
              <label key={s.id} className={`story-pick ${s.id === storyId ? 'is-on' : ''}`}>
                <input type="radio" name="story" checked={s.id === storyId} onChange={() => setStoryId(s.id)} />
                {s.title}
              </label>
            ))}
          </fieldset>
        )}

        <label className="field">
          <span>Jméno postavy</span>
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!callTouched) setCallName(e.target.value);
            }}
            placeholder="Bezejmenný"
            maxLength={30}
          />
        </label>

        <label className="field">
          <span>Jak tě mají ostatní oslovovat?</span>
          <input
            value={callName}
            onChange={(e) => {
              setCallName(e.target.value);
              setCallTouched(true);
            }}
            placeholder="např. Radku, Wyanet, Medvědí Tlapo"
            maxLength={30}
          />
          <span className="field-help">Pátý pád, tak jak na tebe přátelé zavolají: „Vítej doma, {callName.trim() || '…'}!“</span>
        </label>

        <fieldset className="profs">
          <legend>Povolání</legend>
          {professions.map((p) => (
            <label key={p.id} className={`prof ${p.id === profId ? 'is-on' : ''}`}>
              <input type="radio" name="prof" value={p.id} checked={p.id === profId} onChange={() => pickProfession(p.id)} />
              <strong>{p.name}</strong>
              <span className="prof-blurb">{p.blurb}</span>
              <span className="prof-tags">Zaměření: {p.tags.map((t) => TAG_NAMES[t]).join(', ') || 'žádné'}</span>
            </label>
          ))}
        </fieldset>

        <fieldset className="points">
          <legend>
            Vlastnosti <span className={`points-left ${left !== 0 ? 'is-off' : ''}`}>{left === 0 ? 'vše rozděleno' : left > 0 ? `zbývá ${left} ${plural(left, 'bod', 'body', 'bodů')}` : `o ${-left} navíc`}</span>
          </legend>
          {ATTRS.map((a) => (
            <div key={a} className="stepper">
              <span className="stepper-name">{ATTR_NAMES[a]}</span>
              <button type="button" aria-label={`Ubrat ${ATTR_NAMES[a]}`} disabled={attrs[a] <= rules.attrMin} onClick={() => bump(a, -1)}>
                −
              </button>
              <output aria-live="polite">{attrs[a]}</output>
              <button
                type="button"
                aria-label={`Přidat ${ATTR_NAMES[a]}`}
                disabled={attrs[a] >= rules.attrMax || left <= 0}
                onClick={() => bump(a, 1)}
              >
                +
              </button>
            </div>
          ))}
          <p className="points-help">
            Tělo určuje zdraví ({rules.baseHealth} + Tělo = {rules.baseHealth + attrs.telo}). Každá vlastnost {rules.attrMin}–{rules.attrMax}.
          </p>
        </fieldset>


        {error && left === 0 && <p className="form-error">{error}</p>}
        <button className="btn btn-primary" type="submit" disabled={!!error || starting}>
          Vydat se na cestu
        </button>
      </form>
    </main>
  );
}
