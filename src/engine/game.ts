import { applyEffects, rollCheck } from './rules';
import type { Choice, GameState, Hero, Outcome, RollResult, RulesConfig, Scene, Story } from './types';

export function newGame(story: Story, hero: Hero): GameState {
  const base: GameState = { storyId: story.id, hero, sceneId: story.start, flags: [], log: [] };
  return enterScene(base, story, story.start);
}

/** Přesun do scény: aplikuje onEnter a hlídá smrt postavy. */
export function enterScene(state: GameState, story: Story, sceneId: string): GameState {
  const scene = story.scenes[sceneId];
  if (!scene) throw new Error(`Scéna "${sceneId}" v příběhu ${story.id} neexistuje`);
  let next = applyEffects({ ...state, sceneId }, scene.onEnter);
  if (next.hero.health <= 0 && sceneId !== story.deathScene) {
    next = { ...next, sceneId: story.deathScene };
  }
  return next;
}

export function visibleChoices(state: GameState, scene: Scene): Choice[] {
  return (scene.choices ?? []).filter(
    (c) =>
      (!c.requires || c.requires.every((f) => state.flags.includes(f))) &&
      (!c.hiddenIf || !c.hiddenIf.some((f) => state.flags.includes(f))) &&
      (!c.classes || c.classes.includes(state.hero.professionId)),
  );
}

/** Zapamatuje si, které příznaky přibyly posledním krokem. */
function markGained(prev: GameState, next: GameState): GameState {
  return { ...next, gained: next.flags.filter((f) => !prev.flags.includes(f)) };
}

/** Dosadí do textu jméno postavy: {jmeno} = 1. pád, {osloveni} = 5. pád, {kod} = kód hráče. */
export function personalize(text: string, hero: Hero, code = ''): string {
  return text
    .replaceAll('{jmeno}', hero.name)
    .replaceAll('{osloveni}', hero.callName || hero.name)
    .replaceAll('{kod}', code);
}

/** Zjištění a předměty, které hráč vidí (v pořadí, jak je získal). */
export function playerFlags(story: Story, flags: string[]): { flag: string; label: string }[] {
  const labels = story.flagLabels ?? {};
  return flags.filter((f) => labels[f]?.trim()).map((f) => ({ flag: f, label: labels[f] }));
}

/** Volba bez testu. */
export function takeChoice(state: GameState, story: Story, choice: Choice): GameState {
  if (!choice.goto) throw new Error(`Volba "${choice.label}" nemá cíl`);
  const scene = story.scenes[state.sceneId];
  let next = applyEffects(state, choice.effects);
  next = { ...next, log: [...next.log, { sceneTitle: scene.title, choice: choice.label }] };
  if (next.hero.health <= 0) return markGained(state, enterScene(next, story, story.deathScene));
  return markGained(state, enterScene(next, story, choice.goto));
}

/** Volba s hodem, kterou hráč právě vyhodnocuje (nebo undefined). */
export function pendingChoice(state: GameState, story: Story): Choice | undefined {
  if (!state.pendingRoll) return undefined;
  const scene = story.scenes[state.sceneId];
  return visibleChoices(state, scene).find((c) => c.check && c.label === state.pendingRoll!.choiceLabel);
}

/** Hodí kostkou a výsledek hned uloží do stavu – od té chvíle ho nelze vzít zpět. */
export function startRoll(state: GameState, choice: Choice, rules: RulesConfig, rng?: () => number): GameState {
  if (!choice.check || state.pendingRoll) return state;
  const roll = rollCheck(state.hero, choice.check, rules, rng, state.flags);
  return { ...state, pendingRoll: { choiceLabel: choice.label, roll, rerolled: false } };
}

export function canReroll(state: GameState, story?: Story): boolean {
  const p = state.pendingRoll;
  if (!p || p.roll.success || p.rerolled || state.hero.fate <= 0) return false;
  return !(story && pendingChoice(state, story)?.check?.noReroll);
}

/** Přehození neúspěšného hodu za bod osudu (jednou na test). */
export function rerollWithFate(state: GameState, story: Story, rules: RulesConfig, rng?: () => number): GameState {
  const choice = pendingChoice(state, story);
  if (!choice || !canReroll(state, story)) return state;
  const roll = rollCheck(state.hero, choice.check!, rules, rng, state.flags);
  return {
    ...state,
    hero: { ...state.hero, fate: state.hero.fate - 1 },
    pendingRoll: { choiceLabel: choice.label, roll, rerolled: true },
  };
}

/** Pokračování po hodu: příběh se odvine podle uloženého výsledku. */
export function resolvePending(state: GameState, story: Story): GameState {
  const choice = pendingChoice(state, story);
  if (!choice) return { ...state, pendingRoll: undefined };
  return resolveCheck(state, story, choice, state.pendingRoll!.roll);
}

/** Dokončení testu: zapíše hod do deníku, aplikuje výsledek a přesune hráče. */
export function resolveCheck(
  state: GameState,
  story: Story,
  choice: Choice,
  roll: RollResult,
): GameState {
  const check = choice.check!;
  const outcome: Outcome = roll.success ? check.success : check.failure;
  const scene = story.scenes[state.sceneId];
  let next = applyEffects({ ...state, pendingRoll: undefined }, choice.effects);
  next = applyEffects(next, outcome.effects);
  next = { ...next, log: [...next.log, { sceneTitle: scene.title, choice: choice.label, roll }] };
  if (next.hero.health <= 0) return markGained(state, enterScene(next, story, story.deathScene));
  return markGained(state, enterScene(next, story, outcome.goto));
}

/** Všechny cíle, kam volba může vést. */
export function choiceTargets(c: Choice): { goto: string; kind: 'goto' | 'success' | 'failure' }[] {
  if (c.check) {
    return [
      { goto: c.check.success.goto, kind: 'success' },
      { goto: c.check.failure.goto, kind: 'failure' },
    ];
  }
  return c.goto ? [{ goto: c.goto, kind: 'goto' }] : [];
}

/** Kontrola konzistence příběhu – vrací seznam chyb, které brání zveřejnění. */
export function validateStory(story: Story): string[] {
  const errors: string[] = [];
  const has = (id: string) => id in story.scenes;
  if (!story.title?.trim()) errors.push('Příběh nemá název.');
  if (!has(story.start)) errors.push(`Úvodní scéna „${story.start}“ neexistuje.`);
  if (!has(story.deathScene)) errors.push(`Scéna smrti „${story.deathScene}“ neexistuje.`);
  for (const [id, scene] of Object.entries(story.scenes)) {
    if (!scene.title?.trim()) errors.push(`${id}: scéna nemá název.`);
    if (!scene.ending && !scene.choices?.length) errors.push(`${id}: scéna nemá volby ani není konec.`);
    const labels = new Set<string>();
    for (const c of scene.choices ?? []) {
      if (!c.label?.trim()) errors.push(`${id}: volba bez textu.`);
      if (labels.has(c.label)) errors.push(`${id}: dvě volby se stejným textem „${c.label}“.`);
      labels.add(c.label);
      if (!c.check && !c.goto) errors.push(`${id}: „${c.label}“ nikam nevede.`);
      if (c.check?.dcMods?.some((m) => !m.flag)) errors.push(`${id}: „${c.label}“ má úpravu obtížnosti bez příznaku.`);
      for (const t of choiceTargets(c)) {
        if (!t.goto) errors.push(`${id}: „${c.label}“ nemá cíl pro ${t.kind === 'failure' ? 'neúspěch' : 'úspěch'}.`);
        else if (!has(t.goto)) errors.push(`${id}: „${c.label}“ vede do neexistující scény „${t.goto}“.`);
      }
    }
  }
  return errors;
}

/** Scény, na které se ze začátku nedá dostat (kromě scény smrti). */
export function unreachableScenes(story: Story): string[] {
  const seen = new Set<string>([story.start, story.deathScene]);
  const queue = [story.start];
  while (queue.length) {
    const scene = story.scenes[queue.shift()!];
    for (const c of scene?.choices ?? []) {
      for (const t of choiceTargets(c)) {
        if (t.goto && !seen.has(t.goto)) {
          seen.add(t.goto);
          queue.push(t.goto);
        }
      }
    }
  }
  return Object.keys(story.scenes).filter((id) => !seen.has(id));
}

/** Přejmenuje scénu a přepíše všechny odkazy na ni. */
export function renameScene(story: Story, from: string, to: string): Story {
  if (from === to || !(from in story.scenes) || to in story.scenes) return story;
  const swap = (id: string) => (id === from ? to : id);
  const scenes: Story['scenes'] = {};
  for (const [id, scene] of Object.entries(story.scenes)) {
    scenes[swap(id)] = {
      ...scene,
      choices: scene.choices?.map((c) => ({
        ...c,
        goto: c.goto && swap(c.goto),
        check: c.check && {
          ...c.check,
          success: { ...c.check.success, goto: swap(c.check.success.goto) },
          failure: { ...c.check.failure, goto: swap(c.check.failure.goto) },
        },
      })),
    };
  }
  return { ...story, start: swap(story.start), deathScene: swap(story.deathScene), scenes };
}
