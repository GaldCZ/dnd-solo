import { useEffect, useRef, useState } from 'react';
import { isSoundOn, onSoundChange, setSoundOn as saveSoundPref } from '../audio';
import type { Mood } from '../engine/types';
import { isImageUrl } from '../media';

interface Props {
  sceneId: string;
  video?: string;
  mood: Mood;
  title: string;
  /** Scéna má zvuk na pozadí – tlačítko zvuku se ukáže i bez videa. */
  hasAmbient?: boolean;
}

/** Krátké video scény. Když soubor chybí, hraje atmosférická animace podle nálady. */
export function Stage({ sceneId, video, mood, title, hasAmbient = false }: Props) {
  const [failed, setFailed] = useState(false);
  const [soundOn, setSoundOn] = useState(isSoundOn);
  // Prohlížeč zablokoval zvuk (stránka ještě nedostala klik) – video hraje potichu, dokud hráč neklikne.
  const [blocked, setBlocked] = useState(false);
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => setFailed(false), [sceneId]);
  useEffect(() => onSoundChange(setSoundOn), []);

  // Místo videa může scéna mít obrázek nebo GIF – ten jen zobrazíme, nic se nespouští.
  const isImage = isImageUrl(video);
  const showVideo = !!video && !failed && !isImage;
  const showImage = !!video && !failed && isImage;

  // Spuštění videa: nejdřív se zvukem, a když to prohlížeč nedovolí, potichu.
  useEffect(() => {
    const el = ref.current;
    if (!showVideo || !el) return;
    let cancelled = false;
    el.muted = !soundOn;
    el.play()
      .then(() => !cancelled && setBlocked(false))
      .catch(() => {
        if (cancelled || !soundOn) return;
        el.muted = true;
        setBlocked(true);
        void el.play().catch(() => undefined);
      });
    return () => {
      cancelled = true;
    };
    // soundOn záměrně chybí: přepnutí zvuku řeší handler níž, video se kvůli tomu nespouští znovu
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneId, video, showVideo]);

  // Zvuk zablokovaný prohlížečem zapneme při prvním kliknutí nebo klávese kdekoli na stránce.
  useEffect(() => {
    if (!blocked) return;
    const unlock = () => {
      const el = ref.current;
      if (el) {
        el.muted = false;
        void el.play().catch(() => undefined);
      }
      setBlocked(false);
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [blocked]);

  const toggleSound = () => {
    const next = blocked ? true : !soundOn;
    setBlocked(false);
    saveSoundPref(next);
    const el = ref.current;
    if (el) {
      el.muted = !next;
      if (next) void el.play().catch(() => undefined);
    }
  };

  const audible = soundOn && !blocked;

  return (
    <figure className={`stage mood-${mood}`}>
      <div className="ambient" aria-hidden="true">
        <span className="fog fog-a" />
        <span className="fog fog-b" />
        <span className="embers" />
      </div>
      {showVideo && (
        <video key={sceneId} ref={ref} src={video} playsInline onError={() => setFailed(true)} />
      )}
      {showImage && <img key={sceneId} className="stage-media" src={video} alt="" onError={() => setFailed(true)} />}
      <figcaption className="stage-title blackletter">{title}</figcaption>
      {(showVideo || hasAmbient) && (
        <div className="stage-controls">
          <button
            type="button"
            className="chip"
            aria-pressed={audible}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={toggleSound}
          >
            {audible ? 'Ztlumit' : 'Zapnout zvuk'}
          </button>
          {showVideo && (
            <button
              type="button"
              className="chip"
              onClick={() => {
                if (ref.current) {
                  ref.current.currentTime = 0;
                  void ref.current.play();
                }
              }}
            >
              Přehrát znovu
            </button>
          )}
        </div>
      )}
    </figure>
  );
}
