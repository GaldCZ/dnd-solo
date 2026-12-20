import { useRef, useState } from 'react';
import { ApiError } from '../api';
import { adminApi, type MediaItem } from './adminApi';
import { formatSize, UploadButton } from './VideoLibrary';

/** Přehraje ukázku zvuku; druhé kliknutí ji zastaví. */
function PreviewButton({ url }: { url?: string }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  if (!url) return null;
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={playing ? 'Zastavit ukázku' : 'Přehrát ukázku'}
      onClick={() => {
        if (playing) {
          audio.current?.pause();
          setPlaying(false);
          return;
        }
        audio.current?.pause();
        const el = new Audio(url);
        el.onended = () => setPlaying(false);
        audio.current = el;
        setPlaying(true);
        void el.play().catch(() => setPlaying(false));
      }}
    >
      {playing ? '■' : '▶'}
    </button>
  );
}

/** Výběr zvuku u scény, volby nebo výsledku hodu. */
export function SoundPicker({
  value,
  sounds,
  onChange,
  onUploaded,
  emptyLabel = 'Bez zvuku',
}: {
  value?: string;
  sounds: MediaItem[];
  onChange: (url: string | undefined) => void;
  onUploaded: () => void;
  emptyLabel?: string;
}) {
  const missing = value && !sounds.some((s) => s.url === value);
  return (
    <div className="sound-picker">
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">{emptyLabel}</option>
        {missing && <option value={value}>{value.replace('/sounds/', '')} (soubor chybí)</option>}
        {sounds.map((s) => (
          <option key={s.name} value={s.url}>
            {s.name.replace(/\.[a-z0-9]+$/, '')}
          </option>
        ))}
      </select>
      <PreviewButton url={value && !missing ? value : undefined} />
      <UploadButton
        kind="sounds"
        label="Nahrát"
        onDone={(url) => {
          onUploaded();
          onChange(url);
        }}
      />
    </div>
  );
}

export function SoundLibrary({ sounds, onChanged }: { sounds: MediaItem[]; onChanged: () => void }) {
  const [error, setError] = useState('');

  const remove = async (s: MediaItem) => {
    const msg = s.usedBy.length
      ? `Zvuk „${s.name}“ používají tyto scény:\n${s.usedBy.join('\n')}\n\nPo smazání tam nebude hrát nic. Smazat?`
      : `Smazat zvuk „${s.name}“?`;
    if (!window.confirm(msg)) return;
    try {
      await adminApi.deleteSound(s.name, true);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Smazání selhalo.');
    }
  };

  return (
    <div className="page-admin">
      <header className="page-admin-head">
        <h2>Zvuky</h2>
        <UploadButton kind="sounds" label="Nahrát zvuk" onDone={onChanged} />
      </header>
      <p className="help">
        Zvuk přiřadíš ve scéně (na pozadí ve smyčce, nebo jednorázově při vstupu), u volby (při kliknutí) nebo u výsledku hodu.
        Nejlépe MP3. Základní sada je volně použitelná (CC0), zdroje jsou v souboru ZDROJE.txt ve složce se zvuky.
      </p>
      {error && <p className="error-text">{error}</p>}
      {sounds.length === 0 ? (
        <p className="empty">Zatím tu žádné zvuky nejsou. Nahraj první a pak ho přiřaď scéně.</p>
      ) : (
        <ul className="sound-list">
          {sounds.map((s) => (
            <li key={s.name}>
              <PreviewButton url={s.url} />
              <strong>{s.name.replace(/\.[a-z0-9]+$/, '')}</strong>
              <span className="muted">{formatSize(s.size)}</span>
              <span className="muted sound-used">{s.usedBy.length ? s.usedBy.join(', ') : 'nepoužitý'}</span>
              <button type="button" className="link link-danger" onClick={() => remove(s)}>
                Smazat
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
