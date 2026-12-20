import { useRef, useState } from 'react';
import { ApiError } from '../api';
import { isImageUrl } from '../media';
import { adminApi, uploadMedia, type MediaKind, type VideoItem } from './adminApi';

const ACCEPT: Record<MediaKind, string> = {
  videos: 'video/mp4,video/webm,.mp4,.webm,.m4v,image/gif,.gif,image/webp,.webp,image/png,.png,image/jpeg,.jpg,.jpeg',
  sounds: 'audio/*,.mp3,.ogg,.wav,.m4a,.aac',
};

export function formatSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} kB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

export function UploadButton({ label, onDone, kind = 'videos' }: { label: string; onDone: (url: string) => void; kind?: MediaKind }) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  return (
    <span className="upload">
      <input
        ref={input}
        type="file"
        accept={ACCEPT[kind]}
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setError('');
          setProgress(0);
          try {
            const res = await uploadMedia(kind, file, setProgress);
            onDone(res.url);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Nahrání selhalo.');
          } finally {
            setProgress(null);
          }
        }}
      />
      <button type="button" className="btn btn-small" disabled={progress !== null} onClick={() => input.current?.click()}>
        {progress !== null ? `Nahrávám… ${progress} %` : label}
      </button>
      {error && <span className="error-text">{error}</span>}
    </span>
  );
}

/** Výběr videa ve scéně + rychlé nahrání nového. */
export function VideoPicker({
  value,
  videos,
  onChange,
  onUploaded,
}: {
  value?: string;
  videos: VideoItem[];
  onChange: (url: string | undefined) => void;
  onUploaded: () => void;
}) {
  const missing = value && !videos.some((v) => v.url === value);
  return (
    <div className="video-picker">
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">Bez videa i obrázku (jen animace nálady)</option>
        {missing && <option value={value}>{value.replace('/videos/', '')} (soubor chybí)</option>}
        {videos.map((v) => (
          <option key={v.name} value={v.url}>
            {v.name}
          </option>
        ))}
      </select>
      <UploadButton
        label="Nahrát nové"
        onDone={(url) => {
          onUploaded();
          onChange(url);
        }}
      />
      {value && !missing &&
        (isImageUrl(value) ? (
          <img className="video-thumb" src={value} alt="" />
        ) : (
          <video className="video-thumb" src={value} muted preload="metadata" controls />
        ))}
      {missing && <p className="help">Soubor zatím neexistuje, hráči uvidí animaci nálady.</p>}
    </div>
  );
}

export function VideoLibrary({ videos, onChanged }: { videos: VideoItem[]; onChanged: () => void }) {
  const [error, setError] = useState('');

  const remove = async (v: VideoItem) => {
    const msg = v.usedBy.length
      ? `Video „${v.name}“ používají tyto scény:\n${v.usedBy.join('\n')}\n\nPo smazání v nich hráči uvidí jen animaci nálady. Smazat?`
      : `Smazat video „${v.name}“?`;
    if (!window.confirm(msg)) return;
    try {
      await adminApi.deleteVideo(v.name, true);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Smazání selhalo.');
    }
  };

  return (
    <div className="page-admin">
      <header className="page-admin-head">
        <h2>Videa</h2>
        <UploadButton label="Nahrát video nebo GIF" onDone={onChanged} />
      </header>
      <p className="help">
        Video MP4 (H.264) nebo WebM, ideálně 5–15 s a 1280×720. Místo videa může být i GIF nebo obrázek (WebP, PNG, JPG),
        nejlépe na šířku v poměru 16:9.
      </p>
      {error && <p className="error-text">{error}</p>}
      {videos.length === 0 ? (
        <p className="empty">Zatím tu žádná videa nejsou. Nahraj první a pak ho přiřaď scéně.</p>
      ) : (
        <ul className="video-grid">
          {videos.map((v) => (
            <li key={v.name}>
              {isImageUrl(v.url) ? <img src={v.url} alt="" /> : <video src={v.url} muted preload="metadata" controls />}
              <div className="video-meta">
                <strong>{v.name}</strong>
                <span className="muted">{formatSize(v.size)}</span>
                <span className="muted">{v.usedBy.length ? `Ve scénách: ${v.usedBy.join(', ')}` : 'Zatím nepoužité'}</span>
                <button type="button" className="link link-danger" onClick={() => remove(v)}>
                  Smazat
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
