import type { GameConfig, GameState, Story } from '../engine/types';
import { ENDING_LABEL } from './Game';

interface Props {
  story: Story;
  config: GameConfig;
  state: GameState;
  code: string;
  busy: boolean;
  onContinue: () => void;
  onNewGame: () => void;
}

/** Úvodní obrazovka pro hráče, který už má rozehranou hru. */
export function Resume({ story, config, state, code, busy, onContinue, onNewGame }: Props) {
  const { hero } = state;
  const scene = story.scenes[state.sceneId];
  const prof = config.professions.find((p) => p.id === hero.professionId);
  const ended = scene?.ending;

  return (
    <main className="create resume">
      <header className="create-head">
        <p className="create-kicker">Rozehraná hra</p>
        <h1 className="blackletter">{story.title}</h1>
        <p className="create-intro">Vítej zpět, {hero.callName || hero.name}. Tvoje cesta na tebe čeká tam, kde jsi ji opustil.</p>
      </header>

      <section className="resume-card" aria-label="Tvoje postava">
        <h2>{hero.name}</h2>
        <p className="resume-prof">{prof?.name}</p>
        <dl>
          <div>
            <dt>{ended ? 'Konec' : 'Kde jsi skončil'}</dt>
            <dd>{ended ? `${ENDING_LABEL[ended]}: ${scene.title}` : scene?.title}</dd>
          </div>
          <div>
            <dt>Zdraví</dt>
            <dd>
              {hero.health} / {hero.maxHealth}
            </dd>
          </div>
          <div>
            <dt>Osud</dt>
            <dd>{hero.fate}</dd>
          </div>
          <div>
            <dt>Kód hráče</dt>
            <dd className="resume-code">{code}</dd>
          </div>
        </dl>
      </section>

      <div className="resume-actions">
        <button className="btn btn-primary" type="button" autoFocus onClick={onContinue}>
          {ended ? 'Zobrazit konec' : 'Pokračovat v cestě'}
        </button>
        <button
          className="btn btn-ghost"
          type="button"
          disabled={busy}
          onClick={() => {
            if (ended || window.confirm('Začít novou hru s novou postavou? Tahle rozehraná hra se smaže.')) onNewGame();
          }}
        >
          Začít novou hru
        </button>
      </div>
    </main>
  );
}
