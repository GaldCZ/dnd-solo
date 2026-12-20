import type { Story } from '../engine/types';

// Ukázkové dobrodružství – při prvním spuštění serveru se z něj založí data
// (data/stories/cerny-brod.json). Další úpravy už probíhají v administraci.

export const cernyBrod: Story = {
  id: 'cerny-brod',
  title: 'Stín nad Černým Brodem',
  intro:
    'Ve vsi u brodu mizí děti. Poslední zmizel mlynářův syn Mikuláš, včera za soumraku. Přicházíš do vsi jako poutník – a odcházet se ti nechce.',
  start: 'brod',
  deathScene: 'smrt',
  scenes: {
    brod: {
      title: 'Náves u brodu',
      video: '/videos/brod.mp4',
      mood: 'fire',
      text: [
        'Na návsi hoří oheň a kolem něj stojí hlouček lidí se sekerami a vidlemi. Nikdo nemluví nahlas.',
        'Starosta Vojtěch tě pozná podle prachu na plášti. „Poutníku, děti nám mizí. Jedno za druhým. Hledali jsme u mlýna i v lese – a v noci někdo vidí světla na starém hřbitově.“',
        'Mlynářka pláče u studny. Kdosi ti podá pochodeň.',
      ],
      choices: [
        {
          label: 'Vyptat se starosty, co tají',
          check: {
            attr: 'vliv',
            tag: 'rec',
            success: {
              goto: 'rozcesti',
              text: 'Starosta sklopí oči. „Hrobník Havran… před rokem ho vyhnali. Říkal, že mrtví mu odpovídají. Klíč od krypty si odnesl.“',
              effects: { setFlags: ['vi_o_havranovi'] },
            },
            failure: {
              goto: 'rozcesti',
              text: 'Starosta zrudne. „Nemám co tajit! Jdi a hledej, když jsi tak chytrý.“',
            },
          },
        },
        { label: 'Vyrazit ke mlýnu', goto: 'mlyn' },
        { label: 'Jít po stopách do lesa', goto: 'les' },
      ],
    },

    rozcesti: {
      title: 'Rozcestí za vsí',
      video: '/videos/rozcesti.mp4',
      mood: 'night',
      text: [
        'Za poslední chalupou se cesta dělí. Doleva k mlýnu, kde vrzá kolo, i když potok je mělký. Doprava do lesa, kam vedou drobné stopy bosých nohou.',
        'Na kopci nad vsí se mezi náhrobky mihne bledé světlo.',
      ],
      choices: [
        { label: 'Ke mlýnu', goto: 'mlyn', hiddenIf: ['mlyn_hotovo'] },
        { label: 'Do lesa po stopách', goto: 'les', hiddenIf: ['les_hotovo'] },
        { label: 'Rovnou na hřbitov', goto: 'hrbitov' },
      ],
    },

    mlyn: {
      title: 'Starý mlýn',
      video: '/videos/mlyn.mp4',
      mood: 'night',
      onEnter: { setFlags: ['mlyn_hotovo'] },
      text: [
        'Mlýnské kolo se točí naprázdno. Uvnitř svítí lucerna a ozývají se dva hlasy – drsné, šeptavé.',
        '„Mistr chce ještě jedno. Do úplňku.“ – „A pak nám dá, co slíbil?“',
      ],
      choices: [
        {
          label: 'Proplížit se dovnitř a naslouchat',
          check: {
            attr: 'telo',
            tag: 'plizeni',
            success: {
              goto: 'mlyn_uvnitr',
              text: 'Prkna pod tebou ani nevrznou. Přikrčíš se za pytli s moukou.',
            },
            failure: {
              goto: 'mlyn_boj',
              text: 'Shnilé prkno praskne. Hlasy utichnou – a pak zazvoní ocel.',
            },
          },
        },
        {
          label: 'Vtrhnout dovnitř se zbraní',
          goto: 'mlyn_boj',
        },
        {
          label: 'Zaklít světlo lucerny, aby zhaslo',
          classes: ['kouzelnik'],
          check: {
            attr: 'duse',
            tag: 'magie',
            dc: 10,
            success: {
              goto: 'mlyn_uvnitr',
              text: 'Plamen se schoulí a zhasne. Ve tmě uslyšíš, jak oba muži v panice utíkají ven.',
            },
            failure: {
              goto: 'mlyn_boj',
              text: 'Lucerna místo zhasnutí vzplane oslnivě bíle. Všimli si tě.',
              effects: { damage: 1 },
            },
          },
        },
      ],
    },

    mlyn_boj: {
      title: 'Boj ve mlýně',
      video: '/videos/mlyn_boj.mp4',
      mood: 'fire',
      text: [
        'Dva otrhanci s kosami se na tebe vrhají. V očích mají strach, ale i něco horšího – zoufalou poslušnost.',
      ],
      choices: [
        {
          label: 'Bojovat',
          check: {
            attr: 'telo',
            tag: 'boj',
            success: {
              goto: 'mlyn_uvnitr',
              text: 'Jednoho srazíš, druhý odhodí kosu a prchá do tmy. Utržíš jen škrábnutí.',
              effects: { damage: 1 },
            },
            failure: {
              goto: 'rozcesti',
              text: 'Ostří kosy ti rozsekne rameno. Vypotácíš se ven, zatímco oba muži zmizí s lucernou.',
              effects: { damage: 4 },
            },
          },
        },
        {
          label: 'Zakřičet, že přichází celá ves',
          check: {
            attr: 'vliv',
            tag: 'rec',
            success: {
              goto: 'mlyn_uvnitr',
              text: 'Uvěří ti. Prchají zadními dveřmi a nechávají všechno za sebou.',
            },
            failure: {
              goto: 'mlyn_uvnitr',
              text: 'Vysmějí se ti a zaútočí. Nakonec utečou, ale krvácíš.',
              effects: { damage: 3 },
            },
          },
        },
      ],
    },

    mlyn_uvnitr: {
      title: 'Tajemství mlýna',
      video: '/videos/mlyn_uvnitr.mp4',
      mood: 'fire',
      onEnter: { setFlags: ['ma_klic'] },
      text: [
        'Na stole leží těžký železný klíč s vyrytým havranem a útržek pergamenu: „Krypta. Úplněk. Sedm.“',
        'Pod stolem najdeš dětskou dřevěnou píšťalku. Mikulášovu – mlynářka ti ji popsala.',
      ],
      choices: [
        { label: 'Vzít klíč a jít na hřbitov', goto: 'hrbitov' },
        { label: 'Nejdřív prohledat les', goto: 'les', hiddenIf: ['les_hotovo'] },
      ],
    },

    les: {
      title: 'Les pod kopcem',
      video: '/videos/les.mp4',
      mood: 'forest',
      onEnter: { setFlags: ['les_hotovo'] },
      text: [
        'Mezi smrky je ticho, jako by les zadržoval dech. Stopy bosých nohou se tu rozbíhají do tří směrů a mizí v kapradí.',
        'Někde daleko se ozve tlumený dětský vzlyk.',
      ],
      choices: [
        {
          label: 'Najít správnou stopu',
          check: {
            attr: 'duse',
            tag: 'priroda',
            success: {
              goto: 'les_dite',
              text: 'Dvě stopy jsou falešné, nakreslené klackem. Třetí vede k vývratu.',
            },
            failure: {
              goto: 'hrbitov',
              text: 'Bloudíš hodinu v kruhu. Trny ti rozedřou ruce a nakonec vyjdeš u hřbitovní zdi.',
              effects: { damage: 2 },
            },
          },
        },
        {
          label: 'Zavolat do tmy klidným hlasem',
          check: {
            attr: 'vliv',
            dc: 13,
            success: {
              goto: 'les_dite',
              text: 'Vzlyk utichne. Pak se z kapradí vynoří malá ušmudlaná tvář.',
            },
            failure: {
              goto: 'hrbitov',
              text: 'Odpoví ti jen sova. Vzlyk se vzdálí. Nezbývá než jít nahoru ke hřbitovu.',
            },
          },
        },
      ],
    },

    les_dite: {
      title: 'Dítě pod vývratem',
      video: '/videos/les_dite.mp4',
      mood: 'forest',
      onEnter: { setFlags: ['mikulas_zachranen'], heal: 1 },
      text: [
        'Pod kořeny vyvráceného buku se krčí Mikuláš. Utekl jim, když je vedli nahoru.',
        '„Ostatní jsou v kryptě,“ šeptá. „Hrobník Havran zpívá a svíčky hoří zeleně. Říká, že na mě se ještě dostane.“',
        'Odvedeš ho na okraj vsi a mlynářka ti ho vytrhne z náruče. Na chvíli se ti uleví.',
      ],
      choices: [{ label: 'Jít na hřbitov', goto: 'hrbitov' }],
    },

    hrbitov: {
      title: 'Hřbitov na kopci',
      video: '/videos/hrbitov.mp4',
      mood: 'crypt',
      text: [
        'Kamenná zeď, pokřivené kříže a uprostřed krypta s okovanými dveřmi. Škvírou prosvítá zelené světlo a zní z ní monotónní zpěv.',
        'Na dveřích jsou vyryté runy, které se ve tmě slabě lesknou.',
      ],
      choices: [
        {
          label: 'Odemknout klíčem s havranem',
          requires: ['ma_klic'],
          goto: 'krypta',
          effects: { setFlags: ['prekvapeni'] },
        },
        {
          label: 'Vyrazit dveře ramenem',
          check: {
            attr: 'telo',
            tag: 'boj',
            dc: 13,
            success: {
              goto: 'krypta',
              text: 'Závora povolí s ranou jako hrom.',
            },
            failure: {
              goto: 'krypta',
              text: 'Dveře povolí až napotřetí. Runy vzplanou a spálí ti dlaně.',
              effects: { damage: 3 },
            },
          },
        },
        {
          label: 'Rozluštit a zlomit runy',
          check: {
            attr: 'duse',
            tag: 'vedeni',
            success: {
              goto: 'krypta',
              text: 'Je to ochranná pečeť proti živým. Obrátíš jeden znak a ochrana se rozpadne – i ta, která kryje Havrana.',
              effects: { setFlags: ['pecet_zlomena'] },
            },
            failure: {
              goto: 'krypta',
              text: 'Runy ti vypálí do mysli cizí šepot. Dveře se sice otevřou, ale hlava ti třeští.',
              effects: { damage: 2 },
            },
          },
        },
      ],
    },

    krypta: {
      title: 'Krypta',
      video: '/videos/krypta.mp4',
      mood: 'crypt',
      text: [
        'Uvnitř hoří kruh zelených svící. Šest dětí sedí na zemi se skelným pohledem. Nad nimi stojí vyzáblý muž v černém – hrobník Havran – a zpívá do otevřeného hrobu.',
        'Z hrobu stoupá mlha, která má skoro lidský tvar.',
      ],
      choices: [
        {
          label: 'Zaútočit na Havrana',
          check: {
            attr: 'telo',
            tag: 'boj',
            success: {
              goto: 'finale',
              text: 'Tvůj úder ho odhodí od hrobu. Zpěv se přeruší a mlha zakolísá.',
            },
            failure: {
              goto: 'finale',
              text: 'Havran uhne s nelidskou rychlostí a jeho kostnatá ruka ti sevře hrdlo.',
              effects: { damage: 3 },
            },
          },
        },
        {
          label: 'Oslovit ho a přesvědčit, ať přestane',
          check: {
            attr: 'vliv',
            tag: 'rec',
            dc: 14,
            success: {
              goto: 'konec_slovo',
            },
            failure: {
              goto: 'finale',
              text: '„Nerozumíš,“ zasyčí. „Nikdo mi nikdy nerozuměl.“ Mlha se obrátí k tobě.',
              effects: { damage: 2 },
            },
          },
        },
        {
          label: 'Promluvit o jeho mrtvé ženě',
          requires: ['vi_o_havranovi'],
          check: {
            attr: 'vliv',
            tag: 'vedeni',
            dc: 10,
            success: {
              goto: 'konec_slovo',
              text: 'Při jménu Marta se mu zlomí hlas.',
            },
            failure: {
              goto: 'finale',
              text: 'Trefíš se do nejbolavějšího místa – a on zuří.',
              effects: { damage: 2 },
            },
          },
        },
        {
          label: 'Rozbít kruh svící',
          check: {
            attr: 'duse',
            tag: 'magie',
            success: {
              goto: 'konec_ritual',
            },
            failure: {
              goto: 'finale',
              text: 'Zelený plamen ti vyšlehne do tváře. Rituál pokračuje.',
              effects: { damage: 4 },
            },
          },
        },
      ],
    },

    finale: {
      title: 'Poslední střet',
      video: '/videos/finale.mp4',
      mood: 'crypt',
      text: [
        'Havran stojí mezi tebou a hrobem, mlha za ním sílí. Děti se začínají probírat a pláčou.',
        'Máš jedinou šanci, než rituál skončí.',
      ],
      choices: [
        {
          label: 'Vrhnout se na něj ze všech sil',
          check: {
            attr: 'telo',
            tag: 'boj',
            success: { goto: 'konec_vitez' },
            failure: {
              goto: 'konec_horkosladky',
              effects: { damage: 3 },
            },
          },
        },
        {
          label: 'Popadnout děti a utéct',
          check: {
            attr: 'telo',
            dc: 9,
            success: { goto: 'konec_horkosladky' },
            failure: {
              goto: 'konec_horkosladky',
              effects: { damage: 4 },
            },
          },
        },
        {
          label: 'Útok, dokud pečeť nechrání Havrana',
          requires: ['pecet_zlomena'],
          check: {
            attr: 'duse',
            dc: 9,
            success: { goto: 'konec_vitez' },
            failure: { goto: 'konec_horkosladky', effects: { damage: 2 } },
          },
        },
      ],
    },

    konec_vitez: {
      title: 'Úsvit nad brodem',
      video: '/videos/konec_vitez.mp4',
      mood: 'dawn',
      ending: 'victory',
      text: [
        'Havran padne a mlha se s tichým vzdechem vrátí do hrobu. Svíce zhasnou jedna po druhé.',
        'Za svítání vedeš šest dětí dolů do vsi. Zvony zvoní, i když nikdo netahá za provaz.',
        'Starosta ti nabízí měšec. Mlynářka ti nabízí chleba. Vezmeš si ten chleba.',
      ],
    },

    konec_slovo: {
      title: 'Slova místo meče',
      video: '/videos/konec_slovo.mp4',
      mood: 'dawn',
      ending: 'victory',
      text: [
        'Havran klesne na kolena. „Chtěl jsem ji jen slyšet. Ještě jednou.“ Zpěv utichne a mlha se rozplyne.',
        'Děti se probouzejí. Havran sám jde s tebou dolů do vsi a vydá se soudu.',
        'Černý Brod si tě bude pamatovat jako toho, kdo nikoho nezabil.',
      ],
    },

    konec_ritual: {
      title: 'Zlomený kruh',
      video: '/videos/konec_ritual.mp4',
      mood: 'dawn',
      ending: 'victory',
      text: [
        'Svíce se rozletí po podlaze a zelený plamen zhasne. Mlha zakvílí a zmizí v hrobě.',
        'Havran stojí bez moci, jen starý zlomený muž. Vesničané si ho odvedou.',
        'Děti se probouzejí a ptají se, proč je jim zima. Venku už svítá.',
      ],
    },

    konec_horkosladky: {
      title: 'Útěk za úsvitu',
      video: '/videos/konec_horkosladky.mp4',
      mood: 'night',
      ending: 'bittersweet',
      text: [
        'Vyvlečeš děti ven do chladné noci. Za vámi se krypta zavře sama od sebe.',
        'Když se ráno vrátíte s celou vsí, krypta je prázdná. Havran zmizel – a s ním i to, co volal z hrobu.',
        'Děti jsou doma. Ale v noci se tu už nikdo neodváží chodit sám.',
      ],
    },

    smrt: {
      title: 'Tma',
      video: '/videos/smrt.mp4',
      mood: 'cave',
      ending: 'defeat',
      text: [
        'Tvé síly došly. Svět se zúží do jediného bodu světla a pak zmizí i ten.',
        'V Černém Brodu budou vyprávět o poutníkovi, který se nevrátil.',
      ],
    },
  },
};
