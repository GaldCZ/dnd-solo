import { personalize, playerFlags } from '../engine/game';
import { ATTR_NAMES, ATTRS, TAG_NAMES } from '../engine/rules';
import type { GameState, Profession, Story } from '../engine/types';

interface Props {
  state: GameState;
  story: Story;
  professions: Profession[];
  playtest?: boolean;
  code?: string;
  onQuit: () => void;
}

export function Sheet({ state, story, professions, playtest, code, onQuit }: Props) {
  const { hero, log } = state;
  const prof = professions.find((p) => p.id === hero.professionId);
  const low = hero.health <= hero.maxHealth / 3;

  return (
    <aside className="sheet">
      <header className="sheet-head">
        <h2>{hero.name}</h2>
        <p>
          {prof?.name ?? 'Poutník'}
          {hero.tags.length > 0 && `, zaměření ${hero.tags.map((t) => TAG_NAMES[t]).join(' a ')}`}
        </p>
      </header>

      <dl className="attrs">
        {ATTRS.map((a) => (
          <div key={a}>
            <dt>{ATTR_NAMES[a]}</dt>
            <dd>{hero.attrs[a]}</dd>
          </div>
        ))}
      </dl>

      <div className={`meter ${low ? 'is-low' : ''}`}>
        <span className="meter-label">
          Zdraví <b>{hero.health}</b> z {hero.maxHealth}
        </span>
        <span className="notches" aria-hidden="true">
          {Array.from({ length: hero.maxHealth }, (_, i) => (
            <i key={i} className={i < hero.health ? 'on' : ''} />
          ))}
        </span>
      </div>

      <div className="meter">
        <span className="meter-label">
          Body osudu <b>{hero.fate}</b>
        </span>
      </div>

      <section className="knowledge">
        <h3>Zjištění a předměty</h3>
        {playerFlags(story, state.flags).length === 0 ? (
          <p className="knowledge-empty">Zatím nic.</p>
        ) : (
          <ul>
            {playerFlags(story, state.flags).map((k) => (
              <li key={k.flag} className={state.gained?.includes(k.flag) ? 'is-new' : ''}>
                {personalize(k.label, hero)}
              </li>
            ))}
          </ul>
        )}
      </section>

      {code && (
        <section className="player-code">
          <h3>Tvůj kód hráče</h3>
          <p className="code-value">{code}</p>
          <p className="code-help">S ním můžeš pokračovat na jiném zařízení. Uveď ho i ve zprávě Pánovi jeskyně.</p>
        </section>
      )}

      <details className="journal">
        <summary>Deník ({log.length})</summary>
        <ol>
          {log
            .slice()
            .reverse()
            .map((e, i) => (
              <li key={log.length - i}>
                <span className="j-scene">{e.sceneTitle}</span>
                <span className="j-choice">{personalize(e.choice, hero)}</span>
                {e.roll && (
                  <span className={`j-roll ${e.roll.success ? 'ok' : 'ko'}`}>
                    {e.roll.dice.join(' + ')} → {e.roll.total} / {e.roll.dc}
                  </span>
                )}
              </li>
            ))}
        </ol>
      </details>

      <button
        type="button"
        className="btn btn-ghost sheet-quit"
        onClick={() => {
          if (playtest || window.confirm('Opustit dobrodružství? Postup se ztratí.')) onQuit();
        }}
      >
        {playtest ? 'Ukončit test' : 'Opustit dobrodružství'}
      </button>
    </aside>
  );
}
