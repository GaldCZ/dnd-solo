import { rerollWithFate, resolvePending, startRoll, takeChoice } from '../engine/game';
import type { GameState, RulesConfig, Story } from '../engine/types';
import type { GameAction } from './Game';

/** Vyhodnocení akce přímo v prohlížeči – jen pro testovací hru v editoru. Skutečnou hru vyhodnocuje server. */
export function applyLocally(state: GameState, story: Story, rules: RulesConfig, a: GameAction): GameState {
  switch (a.type) {
    case 'choose':
      return a.choice.check ? startRoll(state, a.choice, rules) : takeChoice(state, story, a.choice);
    case 'reroll':
      return rerollWithFate(state, story, rules);
    case 'continue':
      return resolvePending(state, story);
  }
}
