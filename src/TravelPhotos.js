// Photo gallery, lightbox and uploader for Travel & Experiences.
import { useEffect, useRef, useState } from 'react';
import { photoUrl, travelApi, uploadPhoto } from './travelApi';
import { shortDate } from './travelFormat';
import { fileRules, isCancelled } from './uploads';
import { ActionIconButton, DownloadIcon, UploadIcon } from './icons';

// Travel photos: any image up to 15 MB (the server resizes large ones).
export const photoProblem = fileRules({ imagesOnly: true, maxBytes: 15 * 1024 * 1024 });

// Uploads files one at a time (keeps progress readable and server load low).
// Files that cannot be photos are skipped without sending them.
// Stops early when `signal` is aborted.
// Returns { uploaded, failed: [{ name, error }], cancelled }.
export async function uploadAll(files, target, targetId, onProgress = () => {}, signal) {
  const failed = [];
  let uploaded = 0;
  for (const [index, file] of files.entries()) {
    if (signal?.aborted) return { uploaded, failed, cancelled: files.length - index };
    const problem = photoProblem(file);
    if (problem) {
      failed.push({ name: file.name, error: problem });
      continue;
    }
    try {
      // eslint-disable-next-line no-await-in-loop
      await uploadPhoto(file, target, targetId, '', (percent) => onProgress({ index, count: files.length, name: file.name, percent }),
        { signal });
      uploaded += 1;
    } catch (error) {
      if (isCancelled(error)) return { uploaded, failed, cancelled: files.length - index };
      failed.push({ name: file.name, error: error.message });
    }
  }
  return { uploaded, failed, cancelled: 0 };
}

const photos = (count) => `${count} photo${count === 1 ? '' : 's'}`;

export function uploadSummary({ uploaded, failed, cancelled = 0 }) {
  const parts = [`${photos(uploaded)} added`];
  if (failed.length) parts.push(`${failed.length} could not be added (${failed[0].name}: ${failed[0].error})`);
  if (cancelled) parts.push(`upload cancelled, so ${photos(cancelled)} not added`);
  return `${parts.join('; ')}.`;
}

export function PhotoUploadButton({ target, targetId, onDone, label = 'Add photos' }) {
  const input = useRef(null);
  const controller = useRef(null);
  const [progress, setProgress] = useState(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function upload(files) {
    if (!files.length) return;
    controller.current = new AbortController();
    setProgress({ index: 0, count: files.length, percent: 0, name: files[0].name });
    const result = await uploadAll(files, target, targetId, setProgress, controller.current.signal);
    controller.current = null;
    setProgress(null);
    onDone(result);
  }
  return <>
    <input ref={input} type="file" accept="image/*" multiple hidden
      onChange={(event) => { upload([...event.target.files]); event.target.value = ''; }} />
    <button type="button" className="secondary-button" disabled={Boolean(progress)} onClick={() => input.current.click()}>
      {!progress && !label.startsWith('+') && <UploadIcon />}
      {progress ? `Uploading ${progress.index + 1} of ${progress.count}… ${progress.percent}%` : label}
    </button>
    {progress && <button type="button" className="tx-link-button" onClick={() => controller.current?.abort()}>Cancel upload</button>}
  </>;
}

export function Thumb({ photoId, alt = '', className = '', fallback = '🧭', full = false }) {
  const [failed, setFailed] = useState(false);
  if (!photoId || failed) {
    return <span className={`tx-thumb-fallback ${className}`} aria-hidden="true">{fallback}</span>;
  }
  return <img className={className} src={photoUrl(photoId, !full)} alt={alt} loading="lazy" onError={() => setFailed(true)} />;
}

export function PhotoGrid({ photos, onOpen, emptyText, limit }) {
  if (!photos.length) return emptyText ? <p className="tx-help">{emptyText}</p> : null;
  const shown = limit ? photos.slice(0, limit) : photos;
  return <ul className="tx-photo-grid">
    {shown.map((photo, index) => <li key={photo.id}>
      <button type="button" onClick={() => onOpen(index)} aria-label={`Open photo${photo.caption ? `: ${photo.caption}` : ` ${index + 1}`}`}>
        <img src={photoUrl(photo.id, true)} alt="" loading="lazy" />
        {photo.isCover && <span className="tx-photo-badge">Cover</span>}
      </button>
    </li>)}
  </ul>;
}

// Full-size viewer. Arrow keys move between photos; Escape closes.
export function Lightbox({ photos, index, onIndex, onClose, canEdit = false, onChanged, contextLabel }) {
  const photo = photos[index];
  const [caption, setCaption] = useState(photo?.caption || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const closeButton = useRef(null);

  useEffect(() => { setCaption(photo?.caption || ''); setError(''); }, [photo]);
  useEffect(() => {
    const previous = document.activeElement;
    closeButton.current?.focus();
    function onKey(event) {
      if (event.target.tagName === 'INPUT') return;
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight') onIndex((value) => Math.min(photos.length - 1, value + 1));
      if (event.key === 'ArrowLeft') onIndex((value) => Math.max(0, value - 1));
    }
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus?.(); };
  }, [photos.length, onClose, onIndex]);

  if (!photo) return null;

  async function run(action) {
    setBusy(true);
    setError('');
    try {
      await action();
      await onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="tx-lightbox" role="dialog" aria-modal="true" aria-label="Photo viewer"
    onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="tx-lightbox-panel">
      <div className="tx-lightbox-top">
        <span>{index + 1} / {photos.length}{contextLabel?.(photo) ? ` · ${contextLabel(photo)}` : ''}
          {photo.takenOn ? ` · ${shortDate(photo.takenOn)}` : ''}</span>
        <button ref={closeButton} type="button" className="form-dialog-close" aria-label="Close photo viewer" onClick={onClose}>×</button>
      </div>
      <div className="tx-lightbox-stage">
        <button type="button" className="tx-lightbox-nav" aria-label="Previous photo" disabled={index === 0}
          onClick={() => onIndex(index - 1)}>‹</button>
        <img src={photoUrl(photo.id)} alt={photo.caption || 'Travel photo'} />
        <button type="button" className="tx-lightbox-nav" aria-label="Next photo" disabled={index === photos.length - 1}
          onClick={() => onIndex(index + 1)}>›</button>
      </div>
      {canEdit ? <form className="tx-lightbox-edit" onSubmit={(event) => {
        event.preventDefault();
        run(() => travelApi.updatePhoto(photo.id, { caption }));
      }}>
        <input value={caption} maxLength={300} placeholder="Add a caption" aria-label="Caption"
          onChange={(event) => setCaption(event.target.value)} />
        <button type="submit" className="secondary-button" disabled={busy || caption === (photo.caption || '')}>Save caption</button>
        {!photo.isCover && <button type="button" className="secondary-button" disabled={busy}
          onClick={() => run(() => travelApi.updatePhoto(photo.id, { isCover: true }))}>Make cover</button>}
        <a className="secondary-button" href={`${photoUrl(photo.id)}?download=1`} download><DownloadIcon />Download</a>
        <ActionIconButton action="delete" label="Delete photo" disabled={busy} onClick={() => run(async () => {
          await travelApi.deletePhoto(photo.id);
          if (photos.length === 1) onClose();
          else onIndex(Math.max(0, index - 1));
        })} />
      </form> : photo.caption && <p className="tx-lightbox-caption">{photo.caption}</p>}
      {error && <p className="tx-error" role="alert">{error}</p>}
    </div>
  </div>;
}

// A grid that opens the lightbox, for trip and restaurant pages.
export function Gallery({ photos, canEdit, onChanged, emptyText, contextLabel }) {
  const [open, setOpen] = useState(null);
  return <>
    <PhotoGrid photos={photos} onOpen={setOpen} emptyText={emptyText} />
    {open !== null && photos.length > 0 && <Lightbox photos={photos} index={Math.min(open, photos.length - 1)} onIndex={setOpen}
      onClose={() => setOpen(null)} canEdit={canEdit} onChanged={onChanged} contextLabel={contextLabel} />}
  </>;
}
