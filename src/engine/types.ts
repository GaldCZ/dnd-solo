// Datový model příběhu a stavu hry.
// Příběhy jsou čistá data (src/stories/*.ts), engine je obecný.

export type Attr = 'telo' | 'duse' | 'vliv';

/** Zaměření postavy – dává +2 k testům se stejným štítkem. */
export type Tag = 'boj' | 'plizeni' | 'magie' | 'priroda' | 'vedeni' | 'rec' | 'stopovani' | 'kletby' | 'draci';

export interface Effects {
  /** Ztráta zdraví (kladné číslo). */
  damage?: number;
  heal?: number;
  /** Změna počtu bodů osudu. */
  fate?: number;
  setFlags?: string[];
  clearFlags?: string[];
}

export interface Outcome {
  goto: string;
  /** Krátký text vypravěče zobrazený po hodu, před přechodem dál. */
  text?: string;
  effects?: Effects;
  /** Zvuk při odhalení výsledku hodu (např. výkřik při neúspěchu). */
  sound?: string;
}

export interface Check {
  attr: Attr;
  /** Obtížnost; když chybí, platí výchozí z pravidel. */
  dc?: number;
  /** Úprava obtížnosti podle příznaků, např. špatná pověst = +2. */
  dcMods?: { flag: string; add: number }[];
  /** Neúspěch nejde přehodit za bod osudu (např. když má být šance opravdu malá). */
  noReroll?: boolean;
  tag?: Tag;
  success: Outcome;
  failure: Outcome;
}

export interface Choice {
  label: string;
  /** Zvuk při zvolení (u volby s hodem při hodu kostkami). */
  sound?: string;
  /** Volba je vidět jen s těmito příznaky. */
  requires?: string[];
  /** Volba je skrytá, pokud má postava některý z příznaků. */
  hiddenIf?: string[];
  /** Jen pro některá povolání. */
  classes?: string[];
  goto?: string;
  effects?: Effects;
  check?: Check;
}

export type Mood = 'night' | 'fire' | 'forest' | 'cave' | 'crypt' | 'dawn';

export interface Scene {
  title: string;
  /** Cesta k videu (např. /videos/brod.mp4). Když chybí nebo selže, hraje atmosférická animace. */
  video?: string;
  mood: Mood;
  /** Zvuk na pozadí scény, hraje ve smyčce (oheň, hlahol, les). */
  ambient?: string;
  /** Jednorázový zvuk při vstupu do scény (roh, dveře, výkřik). */
  sound?: string;
  text: string[];
  choices?: Choice[];
  /** Efekty aplikované při vstupu do scény. */
  onEnter?: Effects;
  ending?: 'victory' | 'defeat' | 'bittersweet' | 'continued';
  /** Osobní vzkaz hráčům na konci (dopis od Pána jeskyně). {jmeno} se nahradí jménem postavy. */
  note?: string;
}

export interface Profession {
  id: string;
  name: string;
  blurb: string;
  /** Doporučené rozdělení bodů; hráč ho může upravit. */
  attrs: Record<Attr, number>;
  tags: Tag[];
}

export interface Story {
  id: string;
  title: string;
  intro: string;
  start: string;
  /** Scéna, kam hra skočí, když zdraví klesne na 0. */
  deathScene: string;
  scenes: Record<string, Scene>;
  /** Příznaky, které hráč vidí jako zjištění nebo předměty: příznak → text pro hráče. Ostatní zůstávají skryté. */
  flagLabels?: Record<string, string>;
}

export interface Hero {
  name: string;
  /** Oslovení v 5. pádě (Radku); když chybí, použije se jméno. */
  callName?: string;
  professionId: string;
  attrs: Record<Attr, number>;
  tags: Tag[];
  health: number;
  maxHealth: number;
  fate: number;
}

/** Pravidla nastavitelná v administraci. */
export interface RulesConfig {
  /** Součet bodů, které hráč rozdělí mezi Tělo, Duši a Vliv. */
  attrPoints: number;
  attrMin: number;
  attrMax: number;
  /** Výchozí obtížnost testu (2k6 + vlastnost + zaměření ≥ obtížnost). */
  defaultDc: number;
  tagBonus: number;
  startFate: number;
  /** Zdraví = baseHealth + Tělo. */
  baseHealth: number;
  /** Dvě šestky = vždy úspěch, dvě jedničky = vždy neúspěch. */
  criticals: boolean;
}

export interface GameConfig {
  rules: RulesConfig;
  professions: Profession[];
}

export interface StorySummary {
  id: string;
  title: string;
  intro: string;
}

export interface RollResult {
  dice: [number, number];
  attrBonus: number;
  tagBonus: number;
  total: number;
  dc: number;
  success: boolean;
  critical: 'hit' | 'miss' | null;
}

export interface LogEntry {
  sceneTitle: string;
  choice: string;
  roll?: RollResult;
}

/** Hod, který už padl, ale hráč ještě nepokračoval. Ukládá se, aby obnovení stránky neumožnilo házet znovu. */
export interface PendingRoll {
  choiceLabel: string;
  roll: RollResult;
  rerolled: boolean;
}

export interface GameState {
  storyId: string;
  hero: Hero;
  sceneId: string;
  flags: string[];
  log: LogEntry[];
  pendingRoll?: PendingRoll;
  /** Příznaky získané posledním krokem (pro upozornění „Nové zjištění“). */
  gained?: string[];
  /** Identifikátor rozehrané hry pro přehled hráčů v administraci. */
  gameId?: string;
}
