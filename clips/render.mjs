// Vyrenderuje animovanou scénu (HTML + SVG) do MP4 1280×720, 30 fps.
// Použití: node clips/render.mjs <scena> [sekund]  → data/videos/<scena>-clip.mp4
// Scéna je soubor clips/scenes/<scena>.html, který vystaví window.render(t) (t v sekundách).

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pwPath = process.env.PLAYWRIGHT_CORE ?? 'playwright-core';
const { chromium } = require(pwPath);

const here = path.dirname(fileURLToPath(import.meta.url));
const scene = process.argv[2];
const seconds = Number(process.argv[3] ?? 12);
const out = process.argv[4] ?? path.join(here, '..', 'data', 'videos', `${scene}-clip.mp4`);
const FPS = 30;
const frames = Math.round(seconds * FPS);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('file://' + path.join(here, 'scenes', `${scene}.html`));
await page.waitForFunction(() => typeof window.render === 'function');

const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', '20', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });

for (let i = 0; i < frames; i++) {
  await page.evaluate((t) => window.render(t), i / FPS);
  const png = await page.screenshot({ type: 'png' });
  if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
  if (i % 60 === 0) process.stdout.write(`\r${scene}: ${i}/${frames}`);
}
ff.stdin.end();
await new Promise((r) => ff.on('close', r));
await browser.close();
console.log(`\r${scene}: hotovo → ${out}`);
