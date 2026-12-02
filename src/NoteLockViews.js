// Screens for locked notes: the lock screen shown in place of the editor, and
// one dialog to add a lock, change its password, or remove it.
import { useState } from 'react';
import FormDialog from './FormDialog';
import { MIN_PASSWORD_LENGTH } from './noteLock';

export function NoteLockScreen({ note, onUnlock }) {
  const [password, setPassword] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError('');
    const problem = await onUnlock(password);
    setBusy(false);
    if (problem) {
      setError(problem);
      setPassword('');
    }
  }

  return <form className="nr-lock-screen" onSubmit={submit} aria-label={`${note.title} is locked`}>
    <span className="nr-lock-icon icon-badge icon-badge-gray" aria-hidden="true">🔒</span>
    <h3>This note is locked</h3>
    <p className="nr-help">Enter the password for “{note.title}” to view it.</p>
    <label className="visually-hidden" htmlFor={`unlock-${note.id}`}>Note password</label>
    <div className="nr-lock-row">
      <input id={`unlock-${note.id}`} type="password" autoComplete="current-password" autoFocus value={password}
        placeholder="Password" disabled={busy} onChange={(event) => setPassword(event.target.value)} />
      <button type="submit" className="nr-button nr-button-primary" disabled={busy || !password}>
        {busy ? 'Unlocking…' : 'Unlock'}
      </button>
    </div>
    {error && <p className="nr-error" role="alert">{error}</p>}
    {note.lock_hint && (showHint
      ? <p className="nr-help">Hint: {note.lock_hint}</p>
      : <button type="button" className="nr-link" onClick={() => setShowHint(true)}>Show password hint</button>)}
  </form>;
}

const TITLES = { set: 'Lock note', change: 'Change note password', remove: 'Remove lock' };
const ACTIONS = { set: 'Lock note', change: 'Change password', remove: 'Remove lock' };

// mode: 'set' (new lock), 'change' (new password), or 'remove'.
export function NoteLockDialog({ mode, note, busy, onSubmit, onClose }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [hint, setHint] = useState(mode === 'change' ? note.lock_hint || '' : '');
  const [error, setError] = useState('');
  const needsCurrent = mode !== 'set';
  const needsNew = mode !== 'remove';

  async function submit(event) {
    event.preventDefault();
    if (needsNew && password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use a password of at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (needsNew && password !== confirm) {
      setError('The passwords do not match.');
      return;
    }
    if (needsNew && hint.trim() && password.toLowerCase().includes(hint.trim().toLowerCase())) {
      setError('The hint should not contain the password.');
      return;
    }
    setError('');
    const problem = await onSubmit({ current, password, hint: hint.trim() || null });
    if (problem) setError(problem);
  }

  return <FormDialog title={TITLES[mode]} description={`“${note.title}”`} onClose={onClose} isBusy={busy}>
    <form className="nr-form" onSubmit={submit}>
      {mode === 'set' && <p className="nr-help nr-lock-warning">
        This note gets its own password. Its text is encrypted in your browser before it is saved, so nobody
        can read it without the password — <strong>if you forget it, the note cannot be recovered</strong>.
        Anyone you share the note with will need the password too.
      </p>}
      {needsCurrent && <label>Current password<input type="password" autoComplete="current-password" required
        value={current} onChange={(event) => setCurrent(event.target.value)} /></label>}
      {needsNew && <>
        <label>{mode === 'change' ? 'New password' : 'Password'}<input type="password" autoComplete="new-password" required
          value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <label>Confirm password<input type="password" autoComplete="new-password" required
          value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>
        <label>Hint <span className="nr-help">(optional, shown on the lock screen)</span>
          <input maxLength={100} value={hint} onChange={(event) => setHint(event.target.value)} /></label>
      </>}
      {mode === 'remove' && <p className="nr-help">The note will be saved without encryption and open without a password.</p>}
      {error && <p className="nr-error" role="alert">{error}</p>}
      <div className="nr-form-footer"><button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="nr-button nr-button-primary" disabled={busy}>{busy ? 'Working…' : ACTIONS[mode]}</button></div>
    </form>
  </FormDialog>;
}
