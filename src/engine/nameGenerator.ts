// Návrhy jmen pro bohy podle jejich ID a stylu zdroje
type NameVariant = 'viking' | 'lotr' | 'skyrim' | 'dragon';

export interface NameSuggestions {
  [id: string]: Record<NameVariant, string>;
}

export const NAME_SUGGESTIONS: NameSuggestions = {
  // Tvůrce
  kvedarion: { viking: 'Kvaedur', lotr: 'Manasil', skyrim: 'Ysgramor', dragon: 'Mulzulaas' },
  // Pán hor
  stenador: { viking: 'Bergvin', lotr: 'Ondorath', skyrim: 'Stonehelm', dragon: 'Gollaazmul' },
  // Paní vod
  sjoriel: { viking: 'Sjollaugr', lotr: 'Ulminë', skyrim: 'Tidemother', dragon: 'Vahmaar' },
  // Pán větrů
  stormandil: { viking: 'Vindhár', lotr: 'Manweth', skyrim: 'Stormking', dragon: 'Lokven' },
  // Matka Země
  jordien: { viking: 'Moldra', lotr: 'Yavanneth', skyrim: 'Earthmother', dragon: 'Laasgrim' },
  // Tkadlena osudu
  nornira: { viking: 'Nornvid', lotr: 'Valanis', skyrim: 'Fate-Singer', dragon: 'Tiidmaar' },
  // Strážce světla
  minnaril: { viking: 'Ljósmark', lotr: 'Taurion', skyrim: 'Starborn', dragon: 'Sulnir' },
  // Falešný hlas
  myrkagul: { viking: 'Myrkling', lotr: 'Uldagor', skyrim: 'Nightcaller', dragon: 'Durguul' },
  // Duch lesa
  skogaran: { viking: 'Lundarth', lotr: 'Silvandir', skyrim: 'Wildwood', dragon: 'Tauzziir' },
  // Průvodci vnitrozemí
  lindoriel: { viking: 'Sjolvar', lotr: 'Merendil', skyrim: 'Brookmist', dragon: 'Vah-Meril' },
  haldrim: { viking: 'Gromstein', lotr: 'Karendor', skyrim: 'Gatewarden', dragon: 'Gol-Kar' },
  elevara: { viking: 'Ljosmark', lotr: 'Serindor', skyrim: 'Lightfinder', dragon: 'Shul-Ser' },
  bretiel: { viking: 'Skogvald', lotr: 'Taurendis', skyrim: 'Wildwhisper', dragon: 'Tauzel' },
  gortandil: { viking: 'Forgeflame', lotr: 'Karendur', skyrim: 'Ironsmith', dragon: 'Gor-Krath' },
  silvaran: { viking: 'Vindsendur', lotr: 'Siorendor', skyrim: 'Windvoice', dragon: 'Lok-Shil' },
  nimrena: { viking: 'Morgundr', lotr: 'Serillë', skyrim: 'Dawnlady', dragon: 'Shul-Nim' },
  // Duchové Západu
  cuwinala: { viking: 'Vaka-Sjol', lotr: 'Vava-Meril', skyrim: 'Rain-Whisper', dragon: 'Vah-Čuin' },
  kapesila: { viking: 'Paha-Berg', lotr: 'Kape-Ondo', skyrim: 'Stone-Gate', dragon: 'Gol-Kape' },
  wikatala: { viking: 'Wita-Ljos', lotr: 'Wiki-Seril', skyrim: 'Star-Path', dragon: 'Shul-Wiki' },
  sinkaweya: { viking: 'Čan-Skogr', lotr: 'Šink-Taur', skyrim: 'Forest-Guard', dragon: 'Tauzel-Čan' },
  kiyatawa: { viking: 'Toki-Gor', lotr: 'Kiya-Kar', skyrim: 'Flame-Heart', dragon: 'Gor-Kiya' },
  tahiyela: { viking: 'Yahi-Vind', lotr: 'Tahi-Sior', skyrim: 'Wind-Rider', dragon: 'Lok-Tahi' },
  wihanala: { viking: 'Waho-Mor', lotr: 'Wiha-Seril', skyrim: 'Dawn-Bringer', dragon: 'Shul-Wiha' },
};

export function getSuggestions(deityId: string): Record<NameVariant, string> | null {
  return NAME_SUGGESTIONS[deityId] || null;
}

export const VARIANT_LABELS: Record<NameVariant, string> = {
  viking: 'Viking',
  lotr: 'LoTR',
  skyrim: 'Skyrim',
  dragon: 'Dračí',
};
