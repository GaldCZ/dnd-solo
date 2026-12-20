# Dračí doupě – sólo dobrodružství

Webová hra pro jednoho hráče se zjednodušenými pravidly inspirovanými Dračím doupětem II.
Každá scéna = krátké video + text vypravěče + volby. Riskantní volby se rozhodují hodem 2k6.
Příběhy, pravidla a videa se spravují z webu v administraci na `/admin`.

## Spuštění

```bash
cp .env.example .env               # a vyplň ADMIN_PASSWORD
docker compose up -d --build       # http://localhost:8095, správa na /admin
```

Data (příběhy, pravidla, videa) jsou ve složce `data/` – tu zálohuj. Při prvním startu se založí ukázkový příběh.

Vývoj:

```bash
npm install
npm run dev:server                 # API na :3000 (heslo do administrace: dev)
npm run dev                        # Vite na :5173, /api a /videos přeposílá na :3000
npm test                           # pravidla, uložené hody, konzistence ukázkového příběhu
```

## Pravidla (výchozí, mění se v administraci)

- Hráč rozdělí **15 bodů** mezi **Tělo, Duši a Vliv** (každá 1–8). Povolání dává doporučené rozdělení a zaměření.
- **Test:** 2k6 + vlastnost + 2 (když sedí zaměření) ≥ **obtížnost** (výchozí 12, lze nastavit u každé volby).
- Dvě šestky = vždy úspěch, dvě jedničky = vždy neúspěch.
- **Body osudu** (2): přehodí neúspěšný hod. Hod se ukládá hned, obnovení stránky ho nezmění.
- **Zdraví** = 5 + Tělo; na 0 hra skočí do scény smrti.

## Administrace

- **Příběhy:** scény (název, video, nálada, text vypravěče, efekty při vstupu, konec), volby
  (přechod, nebo hod 2k6 s cíli pro úspěch a neúspěch), podmínky (příznaky, povolání) a efekty
  (zranění, léčení, osud, příznaky).
- **Mapa větvení** ukazuje, kam vedou úspěchy a neúspěchy; klik na scénu ji otevře.
- **Koncept a zveřejnění:** úpravy se ukládají jako koncept (Ctrl+S). Hráči vidí jen zveřejněnou verzi.
  Zveřejnit nejde příběh s chybami (volba do neexistující scény, scéna bez voleb…).
- **Hrát od této scény** spustí testovací hru z konceptu, nic neukládá.
- **Videa:** nahrávání MP4/WebM (do 300 MB, `MAX_VIDEO_MB`), přiřazení scéně. Bez videa hraje animace nálady.
- **Pravidla a povolání:** všechna čísla výše a seznam povolání.
- **Panteon:** graf božstev (Tvůrce, Mocní, Průvodci, Falešný hlas) s vazbami „slouží“, „stojí proti“
  a „spřízněný“. Božstva se přetahují myší, klik je upraví, „Propojit“ vytvoří vazbu. Ukládá se do
  `data/pantheon.json` (při prvním startu se založí výchozí panteon).
  Druhý panteon „Panteon Sindar“ (Aonar, Mocní, Neiri, Skarath a další; inspirovaný Silmarillionem, jména vlastní) je samostatný
  graf ve `data/pantheon-tolkien.json`; vlastní jména, vazby i úpravy má nezávislé na prvním.

Přihlášení je HTTP Basic (`ADMIN_USER` / `ADMIN_PASSWORD` v `.env`). Bez hesla je administrace vypnutá.

## Struktura

- `src/engine/` – pravidla a herní logika (sdílí je hra, administrace i server)
- `src/components/` – hra, `src/admin/` – administrace
- `server/` – Fastify API, ukládání do `data/*.json`
- `src/stories/cernyBrod.ts` – ukázkový příběh pro první spuštění
