// Zjednodušená pravidla inspirovaná Dračím doupětem II.
//
// - Hráč rozdělí body (výchozí 15) mezi Tělo, Duši a Vliv.
// - Test: 2k6 + vlastnost + bonus za odpovídající zaměření ≥ obtížnost (výchozí 12).
// - Dvě šestky uspějí vždy, dvě jedničky vždy selžou (lze vypnout).
// - Bod osudu lze utratit na přehození neúspěšného hodu.
// - Zdraví = základ + Tělo. Při 0 postava padá.
//
// Všechna čísla jsou v RulesConfig a dají se měnit v administraci.

import type { Attr, Check, Effects, GameConfig, GameState, Hero, Profession, RollResult, RulesConfig } from './types';

export const ATTRS: Attr[] = ['telo', 'duse', 'vliv'];

export const ATTR_NAMES: Record<Attr, string> = {
  telo: 'Tělo',
  duse: 'Duše',
  vliv: 'Vliv',
};

export const TAG_NAMES = {
  boj: 'boj',
  plizeni: 'plížení',
  magie: 'magie',
  priroda: 'příroda',
  vedeni: 'vědění',
  rec: 'řeč',
  stopovani: 'stopování',
  kletby: 'prokletí',
  draci: 'draci',
} as const;

export const DEFAULT_RULES: RulesConfig = {
  attrPoints: 15,
  attrMin: 1,
  attrMax: 8,
  defaultDc: 12,
  tagBonus: 2,
  startFate: 2,
  baseHealth: 5,
  criticals: true,
};

export const DEFAULT_PROFESSIONS: Profession[] = [
  {
    id: 'bojovnik',
    name: 'Bojovník',
    blurb: 'Meč, štít a tvrdá hlava. Vydrží nejvíc ran.',
    attrs: { telo: 7, duse: 3, vliv: 5 },
    tags: ['boj'],
  },
  {
    id: 'hranicar',
    name: 'Hraničář',
    blurb: 'Stopař z pohraničních lesů. Čte krajinu jako knihu.',
    attrs: { telo: 6, duse: 5, vliv: 4 },
    tags: ['priroda', 'boj'],
  },
  {
    id: 'zlodej',
    name: 'Zloděj',
    blurb: 'Tichý krok, rychlé prsty a jazyk jako břitva.',
    attrs: { telo: 5, duse: 4, vliv: 6 },
    tags: ['plizeni', 'rec'],
  },
  {
    id: 'kouzelnik',
    name: 'Kouzelník',
    blurb: 'Vládne slovům moci. Křehké tělo, ostrá mysl.',
    attrs: { telo: 3, duse: 8, vliv: 4 },
    tags: ['magie'],
  },
  {
    id: 'ucenec',
    name: 'Učenec',
    blurb: 'Zná staré svazky a jména démonů.',
    attrs: { telo: 3, duse: 7, vliv: 5 },
    tags: ['vedeni', 'rec'],
  },
];

export const DEFAULT_CONFIG: GameConfig = { rules: DEFAULT_RULES, professions: DEFAULT_PROFESSIONS };

export function attrSum(attrs: Record<Attr, number>) {
  return ATTRS.reduce((n, a) => n + attrs[a], 0);
}

/** Vrací chybu rozdělení bodů, nebo null. */
export function attrsError(attrs: Record<Attr, number>, rules: RulesConfig): string | null {
  for (const a of ATTRS) {
    if (attrs[a] < rules.attrMin || attrs[a] > rules.attrMax) {
      return `${ATTR_NAMES[a]} musí být mezi ${rules.attrMin} a ${rules.attrMax}.`;
    }
  }
  const left = rules.attrPoints - attrSum(attrs);
  if (left > 0) return `Zbývá rozdělit ${left} b.`;
  if (left < 0) return `Rozděleno o ${-left} b. víc, než je možné.`;
  return null;
}

export function createHero(
  name: string,
  profession: Profession,
  attrs: Record<Attr, number>,
  rules: RulesConfig,
  callName = '',
): Hero {
  const maxHealth = rules.baseHealth + attrs.telo;
  return {
    name: name.trim() || 'Bezejmenný',
    callName: callName.trim() || name.trim() || 'poutníku',
    professionId: profession.id,
    attrs: { ...attrs },
    tags: [...profession.tags],
    health: maxHealth,
    maxHealth,
    fate: rules.startFate,
  };
}

export function bonusFor(hero: Hero, check: Pick<Check, 'attr' | 'tag'>, rules: RulesConfig) {
  const attrBonus = hero.attrs[check.attr];
  const tagBonus = check.tag && hero.tags.includes(check.tag) ? rules.tagBonus : 0;
  return { attrBonus, tagBonus };
}

function judge(dice: [number, number], bonus: number, dc: number, rules: RulesConfig) {
  const critical = !rules.criticals
    ? null
    : dice[0] === 6 && dice[1] === 6
      ? ('hit' as const)
      : dice[0] === 1 && dice[1] === 1
        ? ('miss' as const)
        : null;
  const total = dice[0] + dice[1] + bonus;
  const success = critical === 'hit' || (critical !== 'miss' && total >= dc);
  return { total, success, critical };
}

/** Obtížnost testu po započtení úprav podle příznaků postavy. */
export function effectiveDc(check: Check, rules: RulesConfig, flags: string[] = []): number {
  const mods = (check.dcMods ?? []).filter((m) => flags.includes(m.flag)).reduce((n, m) => n + m.add, 0);
  return (check.dc ?? rules.defaultDc) + mods;
}

/** Pravděpodobnost úspěchu v procentech (pro nápovědu u volby). */
export function successChance(hero: Hero, check: Check, rules: RulesConfig, flags: string[] = []): number {
  const dc = effectiveDc(check, rules, flags);
  const { attrBonus, tagBonus } = bonusFor(hero, check, rules);
  let wins = 0;
  for (let a = 1; a <= 6; a++) {
    for (let b = 1; b <= 6; b++) {
      if (judge([a, b], attrBonus + tagBonus, dc, rules).success) wins++;
    }
  }
  return Math.round((wins / 36) * 100);
}

export function rollCheck(
  hero: Hero,
  check: Check,
  rules: RulesConfig,
  rng: () => number = Math.random,
  flags: string[] = [],
): RollResult {
  const dc = effectiveDc(check, rules, flags);
  const dice: [number, number] = [Math.floor(rng() * 6) + 1, Math.floor(rng() * 6) + 1];
  const { attrBonus, tagBonus } = bonusFor(hero, check, rules);
  return { dice, attrBonus, tagBonus, dc, ...judge(dice, attrBonus + tagBonus, dc, rules) };
}

export function applyEffects(state: GameState, effects?: Effects): GameState {
  if (!effects) return state;
  const hero = { ...state.hero };
  if (effects.damage) hero.health = Math.max(0, hero.health - effects.damage);
  if (effects.heal) hero.health = Math.min(hero.maxHealth, hero.health + effects.heal);
  if (effects.fate) hero.fate = Math.max(0, hero.fate + effects.fate);
  let flags = state.flags;
  if (effects.setFlags?.length) flags = [...new Set([...flags, ...effects.setFlags])];
  if (effects.clearFlags?.length) flags = flags.filter((f) => !effects.clearFlags!.includes(f));
  return { ...state, hero, flags };
}
