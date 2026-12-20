// Zvuky hry: podkres scény (nejvýš 3× za scénu, s plynulým prolínáním) a jednorázové efekty.
// Zapnutí/vypnutí zvuku sdílí s videem scény (jedno tlačítko, pamatuje se v prohlížeči).

const SOUND_KEY = 'drd-sound';
const AMBIENT_VOLUME = 0.35;
const EFFECT_VOLUME = 0.85;
const FADE_MS = 1200;
/** Kolikrát se podkres scény nejvýš zahraje, než utichne. */
const AMBIENT_MAX_PLAYS = 3;

type Listener = (on: boolean) => void;
const listeners = new Set<Listener>();

let soundOn = (() => {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
})();

export function isSoundOn() {
  return soundOn;
}

export function setSoundOn(on: boolean) {
  soundOn = on;
  try {
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
  } catch {
    /* úložiště nemusí být dostupné */
  }
  if (!on) stopEffects();
  if (current) {
    if (on) {
      if (current.plays < AMBIENT_MAX_PLAYS) {
        current.el.volume = AMBIENT_VOLUME;
        void current.el.play().catch(waitForGesture);
      }
    } else current.el.pause();
  }
  listeners.forEach((l) => l(on));
}

export function onSoundChange(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

// ---------- podkres ----------

/** plays = kolikrát už podkres v této scéně dohrál do konce. */
let current: { url: string; el: HTMLAudioElement; plays: number } | null = null;

function fade(el: HTMLAudioElement, to: number, done?: () => void) {
  const from = el.volume;
  const start = performance.now();
  const step = () => {
    const t = Math.min(1, (performance.now() - start) / FADE_MS);
    el.volume = from + (to - from) * t;
    if (t < 1) requestAnimationFrame(step);
    else done?.();
  };
  requestAnimationFrame(step);
}

/** Prohlížeč zablokoval zvuk bez kliknutí – pustíme podkres při první interakci. */
function waitForGesture() {
  const resume = () => {
    if (current && soundOn && current.plays < AMBIENT_MAX_PLAYS) void current.el.play().catch(() => undefined);
  };
  window.addEventListener('pointerdown', resume, { once: true });
  window.addEventListener('keydown', resume, { once: true });
}

/**
 * Nastaví podkres scény. Stejný zvuk hraje dál bez přerušení (a v nové scéně smí znovu zaznít až 3×),
 * jiný se plynule prolne. Po třetím přehrání podkres utichne.
 */
export function setAmbient(url: string | undefined) {
  if (url && current?.url === url) {
    const same = current;
    same.plays = 0;
    // Pokud už v minulé scéně dohrál, v nové scéně začne znovu.
    if (soundOn && (same.el.paused || same.el.ended)) {
      same.el.currentTime = 0;
      same.el.volume = AMBIENT_VOLUME;
      void same.el.play().catch(waitForGesture);
    }
    return;
  }
  const old = current;
  current = null;
  if (old) fade(old.el, 0, () => old.el.pause());
  if (!url) return;
  const el = new Audio(url);
  el.volume = 0;
  const entry = { url, el, plays: 0 };
  current = entry;
  el.onended = () => {
    entry.plays++;
    if (current === entry && entry.plays < AMBIENT_MAX_PLAYS && soundOn) {
      el.currentTime = 0;
      void el.play().catch(() => undefined);
    }
  };
  if (!soundOn) return;
  el.play()
    .then(() => fade(el, AMBIENT_VOLUME))
    .catch(() => {
      el.volume = AMBIENT_VOLUME;
      waitForGesture();
    });
}

export function stopAmbient() {
  setAmbient(undefined);
}

// ---------- efekty ----------

const DICE = ['/sounds/kostky-hod-1.mp3', '/sounds/kostky-hod-2.mp3', '/sounds/kostky-hod-3.mp3'];

/** Zvuk kostek při každém hodu; varianty se střídají náhodně. */
export function playDice() {
  playEffect(DICE[Math.floor(Math.random() * DICE.length)]);
}

/** Právě hrající jednorázové zvuky – ztlumení je musí umlčet taky (některé trvají desítky sekund). */
const effects = new Set<HTMLAudioElement>();

function stopEffects() {
  effects.forEach((el) => el.pause());
  effects.clear();
}

export function playEffect(url: string | undefined) {
  if (!url || !soundOn) return;
  const el = new Audio(url);
  el.volume = EFFECT_VOLUME;
  effects.add(el);
  el.onended = () => effects.delete(el);
  void el.play().catch(() => effects.delete(el));
}
