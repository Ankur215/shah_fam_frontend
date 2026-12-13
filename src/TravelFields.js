// Form controls shared by the Travel & Experiences dialogs.
import { useEffect, useId, useRef, useState } from 'react';
import FileDropzone from './FileDropzone';
import { photoProblem } from './TravelPhotos';
import { isShortMapLink, parseCoordinates, parsePlaceLink } from './travelFormat';

export function Field({ label, hint, children, wide = false }) {
  return <label className={`tx-field${wide ? ' tx-field-wide' : ''}`}>
    <span className="tx-field-label">{label}</span>
    {children}
    {hint && <small className="tx-hint">{hint}</small>}
  </label>;
}

export function TextField({ label, value, onChange, hint, wide, ...props }) {
  return <Field label={label} hint={hint} wide={wide}>
    <input value={value ?? ''} onChange={(event) => onChange(event.target.value)} {...props} />
  </Field>;
}

export function TextArea({ label, value, onChange, hint, rows = 3, wide = true, ...props }) {
  return <Field label={label} hint={hint} wide={wide}>
    <textarea rows={rows} value={value ?? ''} onChange={(event) => onChange(event.target.value)} {...props} />
  </Field>;
}

export function SelectField({ label, value, onChange, options, placeholder = 'Choose…', hint, wide }) {
  return <Field label={label} hint={hint} wide={wide}>
    <select value={value ?? ''} onChange={(event) => onChange(event.target.value)}>
      <option value="">{placeholder}</option>
      {options.map((option) => {
        const [optionValue, optionLabel] = Array.isArray(option) ? option : [option, option];
        return <option key={optionValue} value={optionValue}>{optionLabel}</option>;
      })}
    </select>
  </Field>;
}

export function TriStateField({ label, value, onChange }) {
  return <SelectField label={label} value={value} onChange={onChange} placeholder="Not sure"
    options={[['yes', 'Yes'], ['no', 'No']]} />;
}

// 1–5 stars as a radio group: arrow keys move, a second click clears.
export function StarInput({ label, value, onChange, compact = false }) {
  const name = useId();
  const current = value ? Number(value) : 0;
  return <fieldset className={`tx-stars-input${compact ? ' tx-stars-compact' : ''}`}>
    <legend>{label}</legend>
    <div className="tx-stars-row">
      {[1, 2, 3, 4, 5].map((star) => <label key={star} className={star <= current ? 'tx-star-on' : ''}
        title={`${star} star${star === 1 ? '' : 's'}`}>
        <input type="radio" name={name} value={star} checked={current === star}
          onChange={() => onChange(star)}
          onClick={() => { if (current === star) onChange(null); }} />
        <span aria-hidden="true">★</span>
        <span className="visually-hidden">{star} star{star === 1 ? '' : 's'}</span>
      </label>)}
      {current > 0 && !compact && <button type="button" className="tx-link-button" onClick={() => onChange(null)}>Clear</button>}
    </div>
  </fieldset>;
}

export function StarDisplay({ rating, label }) {
  if (rating === null || rating === undefined) return null;
  const value = Number(rating);
  const rounded = Math.round(value);
  return <span className="tx-stars" role="img" aria-label={`${label ? `${label}: ` : ''}${Number.isInteger(value) ? value : value.toFixed(1)} out of 5 stars`}>
    <span aria-hidden="true">{'★'.repeat(rounded)}<span className="tx-stars-off">{'★'.repeat(5 - rounded)}</span></span>
    {!Number.isInteger(value) && <span className="tx-stars-number" aria-hidden="true">{value.toFixed(1)}</span>}
  </span>;
}

// Comma-separated names with suggestions from names used before.
export function NamesField({ label, value, onChange, suggestions = [], hint, placeholder = 'Type a name and press Enter' }) {
  const listId = useId();
  const [draft, setDraft] = useState('');
  const names = value || [];
  function add(name) {
    const clean = name.trim().replace(/,$/, '').trim();
    if (clean && !names.some((item) => item.toLowerCase() === clean.toLowerCase())) onChange([...names, clean]);
    setDraft('');
  }
  return <Field label={label} hint={hint} wide>
    <div className="tx-names">
      {names.map((name) => <span key={name} className="tx-chip">{name}
        <button type="button" aria-label={`Remove ${name}`} onClick={() => onChange(names.filter((item) => item !== name))}>×</button>
      </span>)}
      <input list={listId} value={draft} placeholder={names.length ? 'Add another…' : placeholder}
        onChange={(event) => {
          if (event.target.value.endsWith(',')) add(event.target.value);
          else setDraft(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') { event.preventDefault(); add(draft); }
          if (event.key === 'Backspace' && !draft && names.length) onChange(names.slice(0, -1));
        }}
        onBlur={() => draft && add(draft)} />
      <datalist id={listId}>{suggestions.filter((name) => !names.includes(name)).map((name) => <option key={name} value={name} />)}</datalist>
    </div>
  </Field>;
}

// Address, city, state, country and an optional map pin. A pasted Google
// Maps (or Apple / OpenStreetMap) link or "lat, lng" sets the pin; a place
// link also fills an empty name and address (not for trips, whose name is
// not a place name — they hide the address).
export function LocationFields({ values, onChange, showAddress = true }) {
  const [pinText, setPinText] = useState(
    values.latitude !== null && values.latitude !== undefined && values.latitude !== '' ? `${values.latitude}, ${values.longitude}` : '',
  );
  const [pinError, setPinError] = useState('');
  const [locating, setLocating] = useState(false);
  const set = (key) => (value) => onChange({ [key]: value });

  function applyPin(text) {
    setPinText(text);
    if (!text.trim()) {
      setPinError('');
      onChange({ latitude: null, longitude: null });
      return;
    }
    const coordinates = parseCoordinates(text);
    const place = showAddress ? parsePlaceLink(text) : null;
    setPinError(coordinates ? '' : isShortMapLink(text)
      ? 'Short share links don’t include the location. Open the link, then copy the full address from the browser bar.'
      : 'Paste a map link or coordinates like 35.71, -83.51.');
    if (!coordinates) return;
    const changes = { ...coordinates };
    if (place?.address && !(values.address || '').trim()) changes.address = place.address;
    if (place?.name && 'name' in values && !(values.name || '').trim()) changes.name = place.name;
    onChange(changes);
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setPinError('This browser cannot share its location.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition((position) => {
      setLocating(false);
      applyPin(`${position.coords.latitude.toFixed(6)}, ${position.coords.longitude.toFixed(6)}`);
    }, () => {
      setLocating(false);
      setPinError('Location was not shared. You can paste a map link instead.');
    }, { timeout: 10000 });
  }

  return <>
    {showAddress && <TextField label="Address" value={values.address} onChange={set('address')} wide maxLength={255} />}
    <TextField label="City" value={values.city} onChange={set('city')} maxLength={100} />
    <TextField label="State / region" value={values.state} onChange={set('state')} maxLength={100} />
    <TextField label="Country" value={values.country} onChange={set('country')} maxLength={100} />
    <Field label="Map pin (optional)" wide
      hint={pinError || (values.latitude !== null && values.latitude !== undefined && values.latitude !== ''
        ? `Pinned at ${values.latitude}, ${values.longitude} — it will show on your travel map.`
        : 'Paste a Google Maps link or coordinates to show this on your travel map.')}>
      <div className="tx-pin-row">
        <input value={pinText} onChange={(event) => applyPin(event.target.value)} aria-invalid={Boolean(pinError)}
          placeholder="https://maps.google.com/…  or  35.71, -83.51" />
        <button type="button" className="secondary-button" onClick={useCurrentLocation} disabled={locating}>
          {locating ? 'Locating…' : 'I’m here'}
        </button>
      </div>
    </Field>
  </>;
}

export function PrivacyField({ value, onChange, noun }) {
  return <Field label="Who can see this" wide
    hint={value ? `Only you, plus anyone you share this ${noun} with.` : `Everyone in your family with Travel access can see and edit this ${noun}.`}>
    <select value={value ? 'private' : 'family'} onChange={(event) => onChange(event.target.value === 'private')}>
      <option value="private">Only me (share with chosen people later)</option>
      <option value="family">Everyone in the family</option>
    </select>
  </Field>;
}

export function DialogActions({ busy, onCancel, submitLabel, error }) {
  return <>
    {error && <p className="tx-error" role="alert">{error}</p>}
    <div className="tx-form-actions">
      <button type="button" className="cancel-button" onClick={onCancel} disabled={busy}>Cancel</button>
      <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
    </div>
  </>;
}

// Picks photo files to upload after the record is saved.
export function PhotoPicker({ files, onChange, label = 'Photos' }) {
  const usable = files.filter((file) => !photoProblem(file)).length;
  return <div className="tx-field tx-field-wide">
    <span className="tx-field-label">{label}</span>
    <FileDropzone files={files} onChange={onChange} accept="image/*" fileProblem={photoProblem} maxFiles={100}
      inputLabel={label} listLabel="Photos to upload" title="Choose photos or drop them here" />
    <small className="tx-hint">{usable
      ? `${usable} photo${usable === 1 ? '' : 's'} will be uploaded when you save. Large photos are resized and location data is removed.`
      : 'Add as many as you like, up to 15 MB each. Large photos are resized and location data is removed.'}</small>
  </div>;
}

const DRAFT_DAYS = 14;

// Keeps an unsaved form in this browser so closing a dialog by accident does
// not lose what was typed. Pass a null key to turn it off. Photos are not kept.
export function useDraft(key, form, replace, initial) {
  const storageKey = key ? `shahFamily.travel.draft.${key}` : null;
  const initialJson = useRef(JSON.stringify(initial));
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    if (!storageKey) return;
    try {
      const saved = JSON.parse(window.localStorage.getItem(storageKey) || 'null');
      if (!saved?.form || Date.now() - saved.savedAt > DRAFT_DAYS * 86400000) {
        window.localStorage.removeItem(storageKey);
        return;
      }
      if (JSON.stringify(saved.form) !== initialJson.current) {
        replace({ ...JSON.parse(initialJson.current), ...saved.form });
        setRestored(true);
      }
    } catch {
      // Storage unavailable or unreadable: start fresh.
    }
    // Restore once, when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey) return undefined;
    const timer = setTimeout(() => {
      try {
        const json = JSON.stringify(form);
        if (json === initialJson.current) window.localStorage.removeItem(storageKey);
        else window.localStorage.setItem(storageKey, JSON.stringify({ savedAt: Date.now(), form }));
      } catch {
        // Not saved; the form still works.
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [form, storageKey]);

  const clear = () => {
    if (!storageKey) return;
    try { window.localStorage.removeItem(storageKey); } catch { /* nothing to clear */ }
  };
  return {
    restored,
    clear,
    discard: () => { clear(); replace(JSON.parse(initialJson.current)); setRestored(false); },
  };
}

export function DraftNotice({ drafts }) {
  const list = Array.isArray(drafts) ? drafts : [drafts];
  if (!list.some((draft) => draft.restored)) return null;
  return <p className="tx-field-wide tx-draft-note" role="status">
    <span aria-hidden="true">📝 </span>Picked up where you left off — your unsaved draft is back.
    <button type="button" className="tx-link-button" onClick={() => list.forEach((draft) => draft.discard())}>Start over</button>
  </p>;
}
