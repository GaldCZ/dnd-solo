// Panteon: bohové a vazby mezi nimi. Slouží jako podklad pro psaní příběhů a spravuje se v administraci.

export type Tier = 'creator' | 'mighty' | 'guide' | 'spirit' | 'fallen';
export type LinkKind = 'serves' | 'opposes' | 'kin' | 'same';
export type Region = 'all' | 'inland' | 'west';

export interface Deity {
  id: string;
  name: string;
  tier: Tier;
  region: Region;
  domain: string;
  symbol: string;
  gift: string;
  notes: string;
  /** Ruční poloha v grafu; bez ní se uzel rozloží automaticky podle řádu. */
  x?: number;
  y?: number;
}

export interface PantheonLink {
  from: string;
  to: string;
  kind: LinkKind;
}

export interface Pantheon {
  deities: Deity[];
  links: PantheonLink[];
}

export const TIERS: { id: Tier; label: string; plural: string }[] = [
  { id: 'creator', label: 'Tvůrce', plural: 'Tvůrce' },
  { id: 'mighty', label: 'Mocný', plural: 'Mocní' },
  { id: 'guide', label: 'Průvodce', plural: 'Průvodci' },
  { id: 'spirit', label: 'Duch Západu', plural: 'Duchové Západu' },
  { id: 'fallen', label: 'Falešný hlas', plural: 'Falešný hlas' },
];

export const LINK_KINDS: { id: LinkKind; label: string; help: string }[] = [
  { id: 'serves', label: 'slouží', help: 'od sluhy k pánovi' },
  { id: 'opposes', label: 'stojí proti', help: 'nepřátelství' },
  { id: 'kin', label: 'spřízněný', help: 'protějšek nebo spojenec' },
  { id: 'same', label: '=', help: 'totéž božstvo pod jiným jménem' },
];

export const REGIONS: { id: Region; label: string }[] = [
  { id: 'all', label: 'Celý svět' },
  { id: 'inland', label: 'Vnitrozemí' },
  { id: 'west', label: 'Západ' },
];

export const NAME_MAX = 40;
export const TEXT_MAX = 400;
export const MAX_DEITIES = 200;
export const MAX_LINKS = 600;

const ID_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;

/** Z jména udělá ID bez diakritiky a mezer; při kolizi přidá číslo. */
export function slugifyDeity(name: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const base =
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'buh';
  let id = base;
  for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
  return id;
}

/** Kontrola tvaru i vazeb; vrací text chyby, nebo null. */
export function pantheonError(x: unknown): string | null {
  if (!x || typeof x !== 'object') return 'Panteon musí být objekt.';
  const p = x as Pantheon;
  if (!Array.isArray(p.deities) || !Array.isArray(p.links)) return 'Chybí seznam bohů nebo vazeb.';
  if (p.deities.length > MAX_DEITIES) return `Bohů může být nejvýše ${MAX_DEITIES}.`;
  if (p.links.length > MAX_LINKS) return `Vazeb může být nejvýše ${MAX_LINKS}.`;
  const tiers = new Set<string>(TIERS.map((t) => t.id));
  const regions = new Set<string>(REGIONS.map((r) => r.id));
  const kinds = new Set<string>(LINK_KINDS.map((k) => k.id));
  const ids = new Set<string>();
  for (const d of p.deities) {
    if (!d || typeof d !== 'object') return 'Neplatný záznam boha.';
    if (typeof d.id !== 'string' || !ID_RE.test(d.id)) return `Neplatné ID boha „${String(d.id)}“.`;
    if (ids.has(d.id)) return `Zdvojené ID boha „${d.id}“.`;
    ids.add(d.id);
    if (typeof d.name !== 'string' || !d.name.trim()) return `Bůh „${d.id}“ nemá jméno.`;
    if (d.name.length > NAME_MAX) return `Jméno „${d.name.slice(0, 20)}…“ je příliš dlouhé (nejvýše ${NAME_MAX} znaků).`;
    if (!tiers.has(d.tier)) return `${d.name}: neznámý řád.`;
    if (!regions.has(d.region)) return `${d.name}: neznámá oblast.`;
    for (const k of ['domain', 'symbol', 'gift', 'notes'] as const) {
      if (typeof d[k] !== 'string') return `${d.name}: pole „${k}“ musí být text.`;
      if (d[k].length > TEXT_MAX) return `${d.name}: pole „${k}“ je příliš dlouhé (nejvýše ${TEXT_MAX} znaků).`;
    }
    for (const k of ['x', 'y'] as const) {
      if (d[k] !== undefined && (typeof d[k] !== 'number' || !Number.isFinite(d[k]))) return `${d.name}: neplatná poloha.`;
    }
  }
  const seen = new Set<string>();
  for (const l of p.links) {
    if (!l || typeof l !== 'object') return 'Neplatná vazba.';
    if (!ids.has(l.from) || !ids.has(l.to)) return 'Vazba vede k neexistujícímu bohu.';
    if (l.from === l.to) return 'Bůh nemůže mít vazbu sám na sebe.';
    if (!kinds.has(l.kind)) return 'Neznámý druh vazby.';
    const key = linkKey(l);
    if (seen.has(key)) return 'Stejná vazba je zadaná dvakrát.';
    seen.add(key);
  }
  return null;
}

/** „Spřízněný“ a „=“ nemají směr, ostatní ano. */
export function linkKey(l: PantheonLink): string {
  const [a, b] = (l.kind === 'kin' || l.kind === 'same') && l.from > l.to ? [l.to, l.from] : [l.from, l.to];
  return `${l.kind}:${a}>${b}`;
}

/** Odstraní vlastnosti, které se neukládají, a nechá jen známá pole. */
export function cleanPantheon(p: Pantheon): Pantheon {
  return {
    deities: p.deities.map((d) => {
      const out: Deity = {
        id: d.id,
        name: d.name.trim(),
        tier: d.tier,
        region: d.region,
        domain: d.domain.trim(),
        symbol: d.symbol.trim(),
        gift: d.gift.trim(),
        notes: d.notes.trim(),
      };
      if (d.x !== undefined && d.y !== undefined) {
        out.x = Math.round(d.x);
        out.y = Math.round(d.y);
      }
      return out;
    }),
    links: p.links.map((l) => ({ from: l.from, to: l.to, kind: l.kind })),
  };
}

const god = (id: string, name: string, tier: Tier, region: Region, domain: string, symbol: string, gift: string): Deity => ({
  id,
  name,
  tier,
  region,
  domain,
  symbol,
  gift,
  notes: '',
});

export const DEFAULT_PANTHEON: Pantheon = {
  deities: [
    god('elumar', 'Elumar', 'creator', 'all', 'Ten, jenž zpívá; Tvůrce Písně', 'nemá chrám, jméno se vyslovuje jen při přísaze', ''),
    god('talorin', 'Talorin', 'mighty', 'all', 'Pán hor, kamene a hlubin', 'kameny na rozcestí jako díky', ''),
    god('mirvena', 'Mirvena', 'mighty', 'all', 'Paní vod, deště a moří', 'stříbrné lístky vhozené do pramenů', ''),
    god('orondil', 'Orondil', 'mighty', 'all', 'Pán větrů a nebes', 'stuhy vlající na vrcholcích', ''),
    god('lavena', 'Lavena', 'mighty', 'all', 'Paní lesů, zvěře a úrody', 'strom zasazený při narození dítěte', ''),
    god('nandriel', 'Nandriel', 'mighty', 'all', 'Tkadlena osudu', 'nit, kterou lze přestřihnout jen jednou', 'bod osudu: přetažená nit přehodí neúspěšný hod'),
    god('kalindor', 'Kalindor', 'mighty', 'all', 'Strážce světla, hvězd a paměti', 'lampy zapálené v nejtemnější noci', ''),
    god('umbrazel', 'Umbrazel', 'mighty', 'all', 'Falešný hlas, pán stínů a prázdna', 'žádný chrám, jen šeptané kletby', 'zdroj prokletí a stínů'),
    god('lindoriel', 'Lindoriel', 'guide', 'all', 'Duch potoků a písně', 'píseň zpívaná u potoka a stříbrná mince v proudu', 'uzdraví, uklidní'),
    god('haldrim', 'Haldrim', 'guide', 'all', 'Strážce kamenných bran a prahů', 'kámen položený na práh domu', 'otevře zamčené, ochrání cestu'),
    god('elevara', 'Elevara', 'guide', 'all', 'Světlonoška, hvězda poutníků', 'lucerna zavěšená na rozcestí', 'ukáže cestu v mlze a tmě'),
    god('bretiel', 'Bretiel', 'guide', 'all', 'Šepot lesa, ochránkyně zvěře', 'část úlovku nechaná lesu', 'skryje před nepřítelem'),
    god('gortandil', 'Gortandil', 'guide', 'all', 'Pán hlubinného ohně, kovář', 'první uhlík z nové výhně', 'zbraň nepraskne, řemeslo se podaří'),
    god('silvaran', 'Silvaran', 'guide', 'all', 'Hlasatel větru, posel Mocných', 'stuha uvázaná na větvi, kterou odnese vítr', 'zprávy, rychlost, únik'),
    god('nimrena', 'Nimrena', 'guide', 'all', 'Paní rosy a úsvitu', 'rosa otřená o čelo za úsvitu', 'obnoví naději (bod osudu)'),
    god('cuwinala', 'Čuwinala', 'spirit', 'west', 'Duch potoků a písně', 'voda rozprášená dlaní a bubnování na břehu', 'uzdraví, uklidní'),
    god('kapesila', 'Kapešila', 'spirit', 'west', 'Strážce kamenných bran a prahů', 'kruh z kamenů s otvorem k východu', 'otevře zamčené, ochrání cestu'),
    god('wikatala', 'Wikatala', 'spirit', 'west', 'Světlonoška, hvězda poutníků', 'pruhy látky na tyčích a noc strávená pohledem ke hvězdám', 'ukáže cestu v mlze a tmě'),
    god('sinkaweya', 'Šinkaweya', 'spirit', 'west', 'Šepot lesa, ochránkyně zvěře', 'tanec ve zvířecích maskách a kůže věnovaná lesu', 'skryje před nepřítelem'),
    god('kiyatawa', 'Kiyatawa', 'spirit', 'west', 'Pán hlubinného ohně, kovář', 'rozpálené kameny polité vodou při očistě', 'zbraň nepraskne, řemeslo se podaří'),
    god('tahiyela', 'Tahiyela', 'spirit', 'west', 'Hlasatel větru, posel Mocných', 'peří na tyčích a dým bylin pouštěný ke čtyřem stranám', 'zprávy, rychlost, únik'),
    god('wihanala', 'Wihanala', 'spirit', 'west', 'Paní rosy a úsvitu', 'tváře natřené červenou hlínou a modlitba k východu', 'obnoví naději (bod osudu)'),
  ],
  links: [
    // Průvodci slouží Mocným
    { from: 'lindoriel', to: 'mirvena', kind: 'serves' },
    { from: 'haldrim', to: 'talorin', kind: 'serves' },
    { from: 'elevara', to: 'kalindor', kind: 'serves' },
    { from: 'bretiel', to: 'lavena', kind: 'serves' },
    { from: 'gortandil', to: 'talorin', kind: 'serves' },
    { from: 'silvaran', to: 'orondil', kind: 'serves' },
    { from: 'nimrena', to: 'kalindor', kind: 'serves' },
    // Duch Západu je tentýž Průvodce pod západním jménem
    { from: 'lindoriel', to: 'cuwinala', kind: 'same' },
    { from: 'haldrim', to: 'kapesila', kind: 'same' },
    { from: 'elevara', to: 'wikatala', kind: 'same' },
    { from: 'bretiel', to: 'sinkaweya', kind: 'same' },
    { from: 'gortandil', to: 'kiyatawa', kind: 'same' },
    { from: 'silvaran', to: 'tahiyela', kind: 'same' },
    { from: 'nimrena', to: 'wihanala', kind: 'same' },
    // spřízněnost Mocných
    { from: 'mirvena', to: 'orondil', kind: 'kin' },
    { from: 'lavena', to: 'mirvena', kind: 'kin' },
    { from: 'kalindor', to: 'nandriel', kind: 'kin' },
    // Falešný hlas
    { from: 'umbrazel', to: 'elumar', kind: 'opposes' },
    { from: 'umbrazel', to: 'kalindor', kind: 'opposes' },
    { from: 'umbrazel', to: 'lavena', kind: 'opposes' },
  ],
};

/** Druhý, samostatný panteon inspirovaný Tolkienovou mytologií, ale s vlastními jmény. Neiri = Průvodci. */
const SINDAR_DEITIES: Deity[] = [
    god('aonar', 'Aonar', 'creator', 'all', 'Jediný; Tvůrce Mocných a Prvotní Písně', 'nemá chrám, jeho jméno se nevyslovuje nadarmo', ''),
    god('sulvarin', 'Sulvarin', 'mighty', 'all', 'Pán větrů a nebes, vládce Mocných', 'orlí pera a stuhy na vrcholcích hor', 'zprávy a rychlost: orli donesou vzkaz'),
    god('aseriel', 'Aseriel', 'mighty', 'all', 'Paní hvězd a světla; elfové ji nazývají Gilthara', 'hvězdy, k nimž se elfové modlí při zpěvu', 'ukáže cestu ve tmě'),
    god('mareth', 'Mareth', 'mighty', 'all', 'Pán vod, moří a řek', 'Marethův roh a voda vlévaná do pramenů', 'uzdraví, uklidní'),
    god('barandor', 'Barandor', 'mighty', 'all', 'Kovář, pán kamene a kovů, otec trpaslíků', 'první kladivo, uhlík z nové výhně', 'zbraň nepraskne, řemeslo se podaří'),
    god('kelvaria', 'Kelvaria', 'mighty', 'all', 'Dárkyně plodů, paní lesů a polí', 'strom zasazený při narození dítěte', 'úroda, uzdravení země'),
    god('hurondal', 'Hurondal', 'mighty', 'all', 'Lovec, pán lesů a ochránce zvěře', 'lovecký roh, který zahání stíny', 'skryje před nepřítelem'),
    god('morven', 'Moren', 'mighty', 'all', 'Soudce mrtvých, strážce Síní Ticha; zná osudy všech', 'síně, kam se vrací duše zemřelých', 'bod osudu: Moren ví, co má být, a osud lze obrátit'),
    god('fennira', 'Fennira', 'mighty', 'all', 'Tkadlena, jež tká dějiny do pláten', 'tkaniny, v nichž je spleteno vše, co bylo', ''),
    god('simeriel', 'Simeriel', 'mighty', 'all', 'Paní soucitu a nářku', 'slzy, které hojí rány světa', 'obnoví naději (bod osudu)'),
    god('liriel', 'Liriel', 'mighty', 'all', 'Uzdravovatelka, paní odpočinku a spánku', 'ostrov uprostřed Snivých zahrad a noční odpočinek pod hvězdami', 'uzdraví'),
    god('sennor', 'Sengor', 'mighty', 'all', 'Pán snů a vidění, správce Snivých zahrad', 'Snivé zahrady a sny, které se zdají v tichu', ''),
    god('bragan', 'Bragan', 'mighty', 'all', 'Statečný válečník, nejsilnější z Mocných', 'smích a pěst proti zlu', 'síla v boji'),
    god('tirwen', 'Tirwen', 'mighty', 'all', 'Tanečnice, paní rychlosti a jelenů', 'tanec na zelených loukách Aelmaru', 'rychlost, únik'),
    god('vellis', 'Vellis', 'mighty', 'all', 'Věčně mladá, paní květů a ptačího zpěvu', 'zlaté květy a zpěv ptáků', ''),
    god('skarath', 'Skarath', 'fallen', 'all', 'Zatemnitel, Temný nepřítel; pán temnoty, ohně a zloby', 'žádný chrám, jen šeptané kletby', 'zdroj prokletí a stínů'),
    god('vorlath', 'Vorlath', 'fallen', 'all', 'Neir, jenž zradil Barandora a sloužil Skarathovi; pán vlkodlaků a lží', 'Rudé oko a železná koruna', 'zdroj prokletí a pokušení'),
    god('ulgorna', 'Ulgorna', 'fallen', 'all', 'Pavoučice prázdna, pojídačka světla', 'tma, jež pohlcuje hvězdy', 'zdroj prokletí a stínů'),
    god('brannoc', 'Brannoc', 'guide', 'all', 'Neir Maretha, pán příbojů a bouří u pobřeží', 'mušle a pěna vyhozená na břeh', 'bouře, rychlost po vodě'),
    god('lessira', 'Lessira', 'guide', 'all', 'Paní moří, jež mírní vlny a ochraňuje mořeplavce', 'vlasy rozprostřené po hladině a uklidněné vody', 'uklidní vodu i hněv'),
    god('tamaril', 'Tamaril', 'guide', 'all', 'Neir Maretha, tvůrce mohutných Marethových rohů', 'Marethův roh, jehož hlas rozeznívá moře', 'hlas, který volá na dálku'),
    god('aldrion', 'Aldrion', 'guide', 'all', 'Hlasatel Sulvarina, nejmocnější bojovník Neiri', 'vlajka a trubka ohlašující rozkaz Mocných', 'zprávy, vítězství v boji'),
    god('sirwen', 'Sirwen', 'guide', 'all', 'Služebnice Aseriel, pečující o hvězdy', 'lucerna hvězdného světla na rozcestí', 'ukáže cestu v mlze a tmě'),
    god('ethelon', 'Ethelon', 'guide', 'all', 'Nejmoudřejší z Neiri, rádce a utěšitel; mezi smrtelníky Šedý poutník', 'hůl a pomalé kouření dýmky při přemýšlení', 'obnoví naději (bod osudu)'),
    god('nimaira', 'Nimaira', 'guide', 'all', 'Neir Liriel a Vellis, jež se usadila v Elmoru a ochraňuje ho Pásem', 'zpěv slavíků a hradba kouzel', 'ochrání cestu, uzdraví'),
    god('solwen', 'Solwen', 'guide', 'all', 'Neir ohně, vozatajka Slunce; dříve pečovatelka o zlaté květy Vellis', 'jitřní světlo a zlatý květ', 'oheň a světlo, odhání stíny'),
    god('mirendel', 'Mirendel', 'guide', 'all', 'Lovec Hurondala, jenž vede Měsíc po obloze', 'stříbrný srp na nočním nebi', 'skryje před nepřítelem'),
];

/**
 * Píseň Sindar zněla na Západě jinak: tamní kmeny daly Mocným i Průvodcům vlastní jména.
 * Každé západní jméno je totéž božstvo (vazba „=“) se stejnou mocí, ale vlastními obřady.
 */
const SINDAR_WEST: [of: string, id: string, name: string, symbol: string][] = [
  ['sulvarin', 'hoyaweta', 'Hoyaweta', 'orlí pera pouštěná z útesu a píseň ke čtyřem větrům'],
  ['aseriel', 'wicanpela', 'Wičanpela', 'noc probdělá pod hvězdami a hvězdy malované na kůži stanu'],
  ['mareth', 'mniwakala', 'Mniwakala', 'voda nabraná do mušle a vylitá zpět do řeky'],
  ['barandor', 'inyatewa', 'Inyatewa', 'kameny rozpálené v ohni potní chýše'],
  ['kelvaria', 'wagmela', 'Wagmela', 'první klasy kukuřice zakopané zpět do země'],
  ['hurondal', 'wanapeta', 'Wanapeta', 'lebka bizona na tyči a díky ulovené zvěři'],
  ['morven', 'wanagiyela', 'Wanagiyela', 'lešení pro mrtvé a jídlo nechané předkům'],
  ['fennira', 'kahiwela', 'Kahiwela', 'pásy pletené z barvených dikobrazích ostnů'],
  ['simeriel', 'istamniya', 'Ištamniya', 'popel na tvářích a nářek zpívaný při smutku'],
  ['liriel', 'istimala', 'Ištimala', 'kouř šalvěje nad lůžkem nemocného'],
  ['sennor', 'ihanbleya', 'Ihanbleya', 'lapač snů zavěšený nad spícím'],
  ['bragan', 'akicitaka', 'Akičitaka', 'pero za čin odvahy a válečný tanec'],
  ['tirwen', 'wacitala', 'Wačitala', 'tanec v jelení kůži za svítání'],
  ['vellis', 'wahcawinla', 'Wahčawinla', 'jarní květy vpletené do vlasů'],
  ['brannoc', 'taheyapa', 'Taheyapa', 'bubnování na břehu, když se zvedá bouře'],
  ['lessira', 'mnihela', 'Mnihela', 'píseň zpívaná nad kánoí před plavbou'],
  ['tamaril', 'yazopela', 'Yažopela', 'píšťala z orlí kosti'],
  ['aldrion', 'eyapahala', 'Eyapahala', 'hůl posla ozdobená peřím'],
  ['sirwen', 'wicahpiwin', 'Wičahpiwin', 'oheň udržovaný celou noc, aby hvězdy nebyly samy'],
  ['ethelon', 'wiyukcala', 'Wiyukčala', 'dýmka kouřená v tichu rady starších'],
  ['nimaira', 'zintkalawin', 'Zintkalawin', 'ptačí pírka rozložená v kruhu kolem tábora'],
  ['solwen', 'anpetuwin', 'Anpetuwin', 'tanec slunce a tváře natřené žlutou hlinkou'],
  ['mirendel', 'hanhepiyela', 'Hanhepiyela', 'stříbrné mušle na čelence a noční lov'],
];

export const DEFAULT_TOLKIEN_PANTHEON: Pantheon = {
  deities: [
    ...SINDAR_DEITIES,
    ...SINDAR_WEST.map(([of, id, name, symbol]): Deity => ({ ...SINDAR_DEITIES.find((d) => d.id === of)!, id, name, region: 'west', symbol })),
  ],
  links: [
    // Neiri slouží Mocným
    { from: 'brannoc', to: 'mareth', kind: 'serves' },
    { from: 'lessira', to: 'mareth', kind: 'serves' },
    { from: 'tamaril', to: 'mareth', kind: 'serves' },
    { from: 'aldrion', to: 'sulvarin', kind: 'serves' },
    { from: 'sirwen', to: 'aseriel', kind: 'serves' },
    { from: 'ethelon', to: 'sulvarin', kind: 'serves' },
    { from: 'nimaira', to: 'liriel', kind: 'serves' },
    { from: 'solwen', to: 'vellis', kind: 'serves' },
    { from: 'mirendel', to: 'hurondal', kind: 'serves' },
    // Ethelon se učil soucitu od Simeriel; Brannoc a Lessira jsou manželé
    { from: 'ethelon', to: 'simeriel', kind: 'kin' },
    { from: 'brannoc', to: 'lessira', kind: 'kin' },
    // manželské páry a sourozenci Mocných
    { from: 'sulvarin', to: 'aseriel', kind: 'kin' },
    { from: 'barandor', to: 'kelvaria', kind: 'kin' },
    { from: 'hurondal', to: 'vellis', kind: 'kin' },
    { from: 'morven', to: 'fennira', kind: 'kin' },
    { from: 'sennor', to: 'liriel', kind: 'kin' },
    { from: 'bragan', to: 'tirwen', kind: 'kin' },
    { from: 'morven', to: 'sennor', kind: 'kin' },
    { from: 'morven', to: 'simeriel', kind: 'kin' },
    { from: 'sulvarin', to: 'mareth', kind: 'kin' },
    // Temní
    { from: 'vorlath', to: 'skarath', kind: 'serves' },
    { from: 'skarath', to: 'aonar', kind: 'opposes' },
    { from: 'skarath', to: 'sulvarin', kind: 'opposes' },
    { from: 'skarath', to: 'aseriel', kind: 'opposes' },
    { from: 'skarath', to: 'mareth', kind: 'opposes' },
    { from: 'skarath', to: 'barandor', kind: 'opposes' },
    { from: 'bragan', to: 'skarath', kind: 'opposes' },
    { from: 'ulgorna', to: 'aseriel', kind: 'opposes' },
    { from: 'ethelon', to: 'vorlath', kind: 'opposes' },
    // západní jména
    ...SINDAR_WEST.map(([of, id]): PantheonLink => ({ from: of, to: id, kind: 'same' })),
  ],
};

export type PantheonSet = 'main' | 'tolkien';

export const PANTHEON_SETS: { id: PantheonSet; label: string }[] = [
  { id: 'main', label: 'Panteon' },
  { id: 'tolkien', label: 'Panteon Sindar' },
];

export const DEFAULT_PANTHEONS: Record<PantheonSet, Pantheon> = {
  main: DEFAULT_PANTHEON,
  tolkien: DEFAULT_TOLKIEN_PANTHEON,
};
