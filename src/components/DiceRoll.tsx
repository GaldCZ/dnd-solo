import { useEffect, useRef, useState } from 'react';
import { playDice, playEffect } from '../audio';
import { personalize } from '../engine/game';
import { ATTR_NAMES, bonusFor, effectiveDc, successChance, TAG_NAMES } from '../engine/rules';
import type { Choice, Hero, RollResult, RulesConfig } from '../engine/types';

interface Props {
  hero: Hero;
  choice: Choice;
  rules: RulesConfig;
  /** Příznaky postavy – mohou upravit obtížnost. */
  flags: string[];
  /** Uložený výsledek hodu (přežije obnovení stránky). */
  result: RollResult | null;
  canReroll: boolean;
  /** Čeká se na odpověď serveru – kostky se točí a tlačítka jsou vypnutá. */
  busy?: boolean;
  onRoll: () => void;
  onReroll: () => void;
  onDone: () => void;
  onCancel: () => void;
}

const ROLL_MS = 1100;

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 26], [72, 26], [28, 50], [72, 50], [28, 74], [72, 74]],
};

function Die({ value, spin }: { value: number; spin: boolean }) {
  return (
    <svg className={`d6 ${spin ? 'is-rolling' : ''}`} viewBox="0 0 100 100" aria-hidden="true">
      <rect x="5" y="5" width="90" height="90" rx="16" />
      {PIPS[value].map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="8.5" />
      ))}
    </svg>
  );
}

const randomFace = () => Math.floor(Math.random() * 6) + 1;

export function DiceRoll({ hero, choice, rules, flags, result, canReroll, busy = false, onRoll, onReroll, onDone, onCancel }: Props) {
  const check = choice.check!;
  const dc = effectiveDc(check, rules, flags);
  const { attrBonus, tagBonus } = bonusFor(hero, check, rules);
  const [rolling, setRolling] = useState(false);
  const [faces, setFaces] = useState<[number, number]>([6, 6]);
  const timer = useRef<number>(0);
  const continueRef = useRef<HTMLButtonElement>(null);

  useEffect(() => () => window.clearInterval(timer.current), []);

  // Výsledek je uložen okamžitě; animace ho jen chvíli „dokutálí“.
  const animate = () => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setRolling(true);
    const start = performance.now();
    window.clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      if (performance.now() - start >= ROLL_MS) {
        window.clearInterval(timer.current);
        setRolling(false);
      } else {
        setFaces([randomFace(), randomFace()]);
      }
    }, 80);
  };

  const spin = rolling || busy;
  const roll = spin ? null : result;
  const shown = spin ? faces : (result?.dice ?? faces);

  // Zvuk výsledku hraje jen u hodu, který hráč právě udělal (ne po obnovení stránky).
  const rolledHere = useRef(false);
  useEffect(() => {
    if (!roll) return;
    continueRef.current?.focus();
    if (rolledHere.current) {
      rolledHere.current = false;
      playEffect((roll.success ? check.success : check.failure).sound);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roll]);

  const outcome = roll ? (roll.success ? check.success : check.failure) : null;
  const verdict = roll ? (roll.success ? 'success' : 'failure') : '';

  return (
    <section className={`dice ${verdict}`} aria-live="polite">
      <p className="dice-choice">{personalize(choice.label, hero)}</p>

      <div className="dice-body">
        <div className="d6-pair" aria-label={roll ? `Padlo ${roll.dice[0]} a ${roll.dice[1]}` : 'Dvě kostky'}>
          <Die value={shown[0]} spin={spin} />
          <Die value={shown[1]} spin={spin} />
        </div>

        <div className="dice-math">
          {roll ? (
            <>
              <p className="equation">
                {roll.dice[0]} + {roll.dice[1]} + {ATTR_NAMES[check.attr]} {roll.attrBonus}
                {roll.tagBonus > 0 && <> + {TAG_NAMES[check.tag!]} {roll.tagBonus}</>} = <b>{roll.total}</b>
                <span className="vs"> proti {roll.dc}</span>
              </p>
              <p className="verdict">
                {roll.critical === 'hit' && 'Dvě šestky! '}
                {roll.critical === 'miss' && 'Dvě jedničky. '}
                {roll.success ? 'Úspěch.' : 'Nepovedlo se.'}
              </p>
            </>
          ) : (
            <>
              <p className="equation">
                2k6 + {ATTR_NAMES[check.attr]} {attrBonus}
                {tagBonus > 0 && <> + {TAG_NAMES[check.tag!]} {tagBonus}</>}
                <span className="vs"> proti {dc}</span>
              </p>
              <p className="chance">Šance na úspěch {successChance(hero, check, rules, flags)} %</p>
            </>
          )}
        </div>
      </div>

      {outcome?.text && <p className="dice-outcome">{personalize(outcome.text, hero)}</p>}
      {outcome?.effects?.damage ? <p className="dice-damage">Ztrácíš {outcome.effects.damage} zdraví.</p> : null}

      <div className="dice-actions">
        {!result && (
          <>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              autoFocus
              onClick={() => {
                rolledHere.current = true;
                playDice();
                onRoll();
                animate();
              }}
            >
              Hodit kostkami
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={onCancel}>
              Zvolit jinak
            </button>
          </>
        )}
        {roll && (
          <>
            <button ref={continueRef} type="button" className="btn btn-primary" disabled={busy} onClick={onDone}>
              Pokračovat
            </button>
            {canReroll && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  rolledHere.current = true;
                  playDice();
                  onReroll();
                  animate();
                }}
              >
                Přehodit za bod osudu ({hero.fate})
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
