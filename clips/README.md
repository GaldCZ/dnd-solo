# Klipy scén

Animace ve stylu ostatních klipů (plochá ilustrace, zlatý rámeček) napsané v HTML/SVG
a vyrenderované do MP4 1280×720, 30 fps.

```bash
node clips/render.mjs <scena> [sekund] [výstup]
# např.
node clips/render.mjs noc 12            # → data/videos/noc-clip.mp4
```

- `scenes/<scena>.html` – jedna scéna. Musí vystavit `window.render(t)`, která vykreslí čas `t` v sekundách.
- `scenes/common.js` – rámeček, zrnitost papíru, vinětace a kreslicí prvky
  (postava, skřet, pytel, teepee, smrk, pochodeň, noční obloha, tráva).
- Render jednoho 12s klipu trvá asi 4 minuty. Potřebuje `ffmpeg` a Playwright (Chromium).

| Scéna v příběhu | Soubor |
|---|---|
| Noc | `noc.html` |
| Poplach | `poplach.html` |
| Sám proti tlupě | `sam-proti-tlupe.html` |
| Jedenáct pytlů | `jedenact-pytlu.html` |
| Konec cesty | `konec-cesty.html` |
