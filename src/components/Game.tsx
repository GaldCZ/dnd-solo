import { useEffect, useRef, useState } from 'react';
import { playEffect, setAmbient, stopAmbient } from '../audio';
import { canReroll, pendingChoice, personalize, playerFlags, visibleChoices } from '../engine/game';
import { successChance } from '../engine/rules';
import type { Choice, GameConfig, GameState, Story } from '../engine/types';
import { DiceRoll } from './DiceRoll';
import { Sheet } from './Sheet';
import { Stage } from './Stage';

interface Props {
  story: Story;
  config: GameConfig;
  /** Testovací hra z administrace – nic neukládá a tlačítka vedou zpět do editoru. */
  playtest?: boolean;
  state: GameState;
  /** Co hráč udělal. Ve hře to vyhodnotí server, v testovací hře z editoru přímo prohlížeč. */
  onAction: (a: GameAction) => void;
  /** Čeká se na odpověď serveru. */
  busy?: boolean;
  /** Kód hráče pro pokračování na jiném zařízení a pro vzkaz Pánovi jeskyně. */
  code?: string;
  onQuit: () => void;
}

export type GameAction = { type: 'choose'; choice: Choice } | { type: 'reroll' } | { type: 'continue' };

export const ENDING_LABEL = {
  victory: 'Vítězství',
  bittersweet: 'Hořkosladký konec',
  defeat: 'Konec cesty',
  continued: 'Konec kapitoly',
} as const;

export function Game({ story, config, playtest, state, onAction, busy = false, code, onQuit }: Props) {
  const { rules } = config;
  const scene = story.scenes[state.sceneId];
  // Vybraná volba s hodem, dokud se nehodilo; po hodu ji drží uložený stav (pendingRoll).
  const [selected, setSelected] = useState<Choice | null>(null);
  const pending = pendingChoice(state, story) ?? selected;
  const [shown, setShown] = useState(1);
  const pageRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const firstScene = useRef(true);

  // Po přechodu do nové scény posuneme stránku na video (na telefonu je nad textem a hráč by zůstal dole u voleb).
  useEffect(() => {
    if (firstScene.current) {
      firstScene.current = false;
      return;
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    stageRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }, [state.sceneId]);

  // Zvuky scény: podkres ve smyčce a jednorázový zvuk při vstupu.
  useEffect(() => {
    setAmbient(scene.ambient);
    playEffect(scene.sound);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.sceneId]);
  useEffect(() => () => stopAmbient(), []);

  // Vypravěč odkrývá odstavce postupně; kliknutím se odkryje vše.
  useEffect(() => {
    setShown(1);
    setSelected(null);
    pageRef.current?.focus({ preventScroll: true });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setShown(scene.text.length);
  }, [state.sceneId, scene.text.length]);

  useEffect(() => {
    if (shown >= scene.text.length) return;
    const t = window.setTimeout(() => setShown((n) => n + 1), 1600);
    return () => window.clearTimeout(t);
  }, [shown, scene.text.length]);

  const allShown = shown >= scene.text.length || !!state.pendingRoll;
  const gained = playerFlags(story, state.gained ?? []);
  const choices = visibleChoices(state, scene);

  const choose = (c: Choice) => {
    if (busy) return;
    if (c.check) setSelected(c);
    else {
      playEffect(c.sound);
      onAction({ type: 'choose', choice: c });
    }
  };

  return (
    <div className="game">
      <div className="game-main">
        <div ref={stageRef} className="stage-anchor">
          <Stage sceneId={state.sceneId} video={scene.video} mood={scene.mood} title={scene.title} hasAmbient={!!scene.ambient} />
        </div>

        <article
          ref={pageRef}
          tabIndex={-1}
          className="page"
          onClick={() => !allShown && setShown(scene.text.length)}
        >
          {scene.ending && <p className={`ending-mark ending-${scene.ending}`}>{ENDING_LABEL[scene.ending]}</p>}

          {gained.length > 0 && (
            <aside className="gained" aria-live="polite">
              <span className="gained-title">{gained.length === 1 ? 'Nové zjištění' : 'Nová zjištění'}</span>
              <ul>
                {gained.map((g) => (
                  <li key={g.flag}>{personalize(g.label, state.hero)}</li>
                ))}
              </ul>
            </aside>
          )}

          <div className="narration">
            {scene.text.slice(0, shown).map((p, i) => (
              <p key={`${state.sceneId}-${i}`} className="para">
                {personalize(p, state.hero)}
              </p>
            ))}
            {!allShown && <p className="hint">Klepnutím zobrazíš celý text</p>}
          </div>

          {allShown && pending && (
            <DiceRoll
              key={pending.label}
              hero={state.hero}
              choice={pending}
              rules={rules}
              flags={state.flags}
              result={state.pendingRoll?.roll ?? null}
              canReroll={canReroll(state, story)}
              busy={busy}
              onRoll={() => {
                playEffect(pending.sound);
                onAction({ type: 'choose', choice: pending });
              }}
              onReroll={() => onAction({ type: 'reroll' })}
              onCancel={() => setSelected(null)}
              onDone={() => onAction({ type: 'continue' })}
            />
          )}

          {allShown && !pending && !scene.ending && (
            <ol className="choices">
              {choices.map((c) => (
                <li key={c.label}>
                  <button type="button" className="choice" disabled={busy} onClick={() => choose(c)}>
                    <span className="choice-label">{personalize(c.label, state.hero)}</span>
                    {/* Volby bez hodu ukazují 99 %, aby nebylo poznat, které cesty jsou jisté. */}
                    <span className="choice-risk">šance {c.check ? successChance(state.hero, c.check, rules, state.flags) : 99} %</span>
                  </button>
                </li>
              ))}
            </ol>
          )}

          {scene.ending && allShown && scene.note?.trim() && (
            <aside className="note" aria-label="Vzkaz od Pána jeskyně">
              <p className="note-from">Vzkaz od Pána jeskyně</p>
              {personalize(scene.note, state.hero, code)
                .split(/\n[ \t]*\n/)
                .map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              {code && !scene.note.includes('{kod}') && (
                <p className="note-code">
                  Tvůj kód hráče: <b>{code}</b>. Napiš ho Pánovi jeskyně, ať ví, od koho zpráva je.
                </p>
              )}
            </aside>
          )}

          {scene.ending && allShown && (
            <div className="ending-actions">
              <button
                type="button"
                className={scene.ending === 'continued' && !playtest ? 'btn btn-ghost btn-on-page' : 'btn btn-primary'}
                onClick={() => {
                  if (playtest || scene.ending !== 'continued' || window.confirm('Začít znovu s novou postavou? Tahle postava se smaže.')) onQuit();
                }}
              >
                {playtest ? 'Zpět do editoru' : scene.ending === 'continued' ? 'Začít znovu s novou postavou' : 'Nová postava'}
              </button>
            </div>
          )}
        </article>
      </div>

      <Sheet state={state} story={story} professions={config.professions} playtest={playtest} code={code} onQuit={onQuit} />
    </div>
  );
}
