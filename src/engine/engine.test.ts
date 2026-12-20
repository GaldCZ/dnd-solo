import { describe, expect, it } from 'vitest';
import { cernyBrod } from '../stories/cernyBrod';
import {
  canReroll,
  newGame,
  renameScene,
  rerollWithFate,
  resolveCheck,
  resolvePending,
  startRoll,
  takeChoice,
  unreachableScenes,
  validateStory,
  visibleChoices,
} from './game';
import { attrsError, createHero, DEFAULT_PROFESSIONS, DEFAULT_RULES as R, rollCheck, successChance } from './rules';
import type { Check } from './types';

/** Generátor, který postupně vrací zadané hodnoty kostek. */
const dice = (...faces: number[]) => {
  let i = 0;
  return () => (faces[i++ % faces.length] - 1) / 6;
};
const [bojovnikProf, , zlodejProf] = DEFAULT_PROFESSIONS;
const bojovnik = createHero('Test', bojovnikProf, bojovnikProf.attrs, R);
const zlodej = createHero('Z', zlodejProf, zlodejProf.attrs, R);
const check: Check = {
  attr: 'telo',
  tag: 'boj',
  success: { goto: 'a' },
  failure: { goto: 'b' },
};

describe('pravidla', () => {
  it('výchozí povolání rozdělují přesně 15 bodů', () => {
    for (const p of DEFAULT_PROFESSIONS) expect(attrsError(p.attrs, R)).toBeNull();
    expect(attrsError({ telo: 8, duse: 6, vliv: 2 }, R)).toMatch(/víc/);
    expect(attrsError({ telo: 9, duse: 5, vliv: 1 }, R)).toMatch(/Tělo/);
  });

  it('zdraví = základ + Tělo', () => {
    expect(bojovnik.maxHealth).toBe(12);
  });

  it('sčítá 2k6 + vlastnost + zaměření proti obtížnosti', () => {
    const r = rollCheck(bojovnik, { ...check, dc: 14 }, R, dice(3, 2));
    expect(r.dice).toEqual([3, 2]);
    expect(r.total).toBe(14); // 5 + Tělo 7 + boj 2
    expect(r.success).toBe(true);
    expect(rollCheck(bojovnik, { ...check, dc: 14 }, R, dice(2, 2)).success).toBe(false);
  });

  it('dvě šestky vždy uspějí, dvě jedničky vždy selžou', () => {
    expect(rollCheck(bojovnik, { ...check, dc: 2 }, R, dice(1, 1)).success).toBe(false);
    expect(rollCheck(bojovnik, { ...check, dc: 40 }, R, dice(6, 6)).success).toBe(true);
    expect(rollCheck(bojovnik, { ...check, dc: 40 }, { ...R, criticals: false }, dice(6, 6)).success).toBe(false);
  });

  it('počítá šanci na úspěch', () => {
    // potřeba 2k6 ≥ 3 → vše kromě 1+1
    expect(successChance(bojovnik, check, R)).toBe(97);
    // potřeba 2k6 ≥ 7 → 21/36
    expect(successChance(bojovnik, { ...check, tag: undefined, dc: 14 }, R)).toBe(58);
  });
});

describe('příběh Černý Brod', () => {
  it('je konzistentní a všechny scény jsou dosažitelné', () => {
    expect(validateStory(cernyBrod)).toEqual([]);
    expect(unreachableScenes(cernyBrod)).toEqual([]);
  });

  it('vede hráče do scény smrti, když dojde zdraví', () => {
    let s = newGame(cernyBrod, { ...bojovnik, health: 1 });
    s = takeChoice(s, cernyBrod, visibleChoices(s, cernyBrod.scenes.brod)[2]);
    expect(s.sceneId).toBe('les');
    const najit = visibleChoices(s, cernyBrod.scenes.les)[0];
    s = resolveCheck(s, cernyBrod, najit, rollCheck(s.hero, najit.check!, R, dice(1, 1)));
    expect(s.sceneId).toBe('smrt');
  });

  it('skrývá volby podle příznaků a povolání', () => {
    const s = newGame(cernyBrod, bojovnik);
    const mlyn = { ...s, sceneId: 'mlyn' };
    expect(visibleChoices(mlyn, cernyBrod.scenes.mlyn)).toHaveLength(2);
    const hrbitov = visibleChoices(s, cernyBrod.scenes.hrbitov);
    expect(hrbitov.some((c) => c.requires?.includes('ma_klic'))).toBe(false);
  });

  it('přejmenování scény přepíše všechny odkazy', () => {
    const renamed = renameScene(cernyBrod, 'krypta', 'hrobka');
    expect(renamed.scenes.krypta).toBeUndefined();
    expect(validateStory(renamed)).toEqual([]);
    expect(JSON.stringify(renamed)).not.toContain('"krypta"');
  });

  it('hlásí volbu do neexistující scény', () => {
    const broken = structuredClone(cernyBrod);
    broken.scenes.brod.choices![1].goto = 'nikde';
    expect(validateStory(broken)).toEqual([expect.stringContaining('nikde')]);
  });
});

describe('uložený hod', () => {
  const vyptat = (s: ReturnType<typeof newGame>) => visibleChoices(s, cernyBrod.scenes.brod)[0];

  it('výsledek hodu je součástí stavu a nelze házet znovu', () => {
    let s = newGame(cernyBrod, zlodej);
    s = startRoll(s, vyptat(s), R, dice(1, 2));
    expect(s.pendingRoll?.roll.success).toBe(false);
    // „obnovení stránky“ = serializace a načtení stavu
    const reloaded = JSON.parse(JSON.stringify(s));
    expect(startRoll(reloaded, vyptat(reloaded), R, dice(6, 6))).toEqual(reloaded);
  });

  it('neúspěch se po pokračování promítne do příběhu', () => {
    let s = newGame(cernyBrod, zlodej);
    s = startRoll(s, vyptat(s), R, dice(1, 2));
    s = resolvePending(s, cernyBrod);
    expect(s.sceneId).toBe('rozcesti');
    expect(s.flags).not.toContain('vi_o_havranovi');
    expect(s.pendingRoll).toBeUndefined();
    expect(s.log.at(-1)?.roll?.success).toBe(false);
  });

  it('přehození stojí bod osudu a jde jen jednou', () => {
    let s = newGame(cernyBrod, zlodej);
    s = startRoll(s, vyptat(s), R, dice(1, 2));
    s = rerollWithFate(s, cernyBrod, R, dice(1, 1));
    expect(s.hero.fate).toBe(1);
    expect(canReroll(s)).toBe(false);
    expect(rerollWithFate(s, cernyBrod, R, dice(6, 6))).toEqual(s);
  });
});

describe('úprava obtížnosti podle příznaku', () => {
  const modded: Check = { ...check, dc: 14, dcMods: [{ flag: 'slaba_povest_piti', add: 2 }] };
  it('platí jen s příznakem', () => {
    expect(rollCheck(bojovnik, modded, R, dice(3, 2)).success).toBe(true); // 14 proti 14
    const r = rollCheck(bojovnik, modded, R, dice(3, 2), ['slaba_povest_piti']);
    expect(r.dc).toBe(16);
    expect(r.success).toBe(false);
    expect(successChance(bojovnik, modded, R, ['slaba_povest_piti'])).toBeLessThan(successChance(bojovnik, modded, R));
  });
});

describe('zjištění pro hráče', () => {
  it('ukazuje jen příznaky s textem a hlásí nově získané', async () => {
    const { playerFlags } = await import('./game');
    const story = { ...cernyBrod, flagLabels: { vi_o_havranovi: 'Hrobník Havran má klíč od krypty.' } };
    let s = newGame(story, zlodej);
    s = startRoll(s, visibleChoices(s, story.scenes.brod)[0], R, dice(6, 6));
    s = resolvePending(s, story);
    expect(s.gained).toContain('vi_o_havranovi');
    expect(playerFlags(story, s.flags)).toEqual([{ flag: 'vi_o_havranovi', label: 'Hrobník Havran má klíč od krypty.' }]);
    s = takeChoice(s, story, visibleChoices(s, story.scenes.rozcesti)[0]);
    expect(s.gained).not.toContain('vi_o_havranovi');
  });
});

describe('hod, který nejde přehodit', () => {
  it('nedovolí utratit bod osudu', () => {
    const story = structuredClone(cernyBrod);
    story.scenes.brod.choices![0].check!.noReroll = true;
    let s = newGame(story, zlodej);
    s = startRoll(s, visibleChoices(s, story.scenes.brod)[0], R, dice(1, 2));
    expect(canReroll(s)).toBe(true); // bez příběhu nevíme, o jakou volbu jde
    expect(canReroll(s, story)).toBe(false);
    expect(rerollWithFate(s, story, R, dice(6, 6))).toEqual(s);
  });
});
