// Screens for locked notes and notebooks: the lock screen shown in place of the
// editor, and one dialog to add a lock, change its password, or remove it.
// `kind` ('note' or 'notebook') names what is locked.
import { useState } from 'react';
import FormDialog from './FormDialog';
import { MIN_PASSWORD_LENGTH, hasRecoveryKey } from './noteLock';

const capitalized = (word) => word.charAt(0).toUpperCase() + word.slice(1);

// `onUnlock(password)` and `onRecover(recoveryKey)` return an error message or null.
export function NoteLockScreen({ note, kind = 'note', onUnlock, onRecover }) {
  const [password, setPassword] = useState('');
  const [usingRecovery, setUsingRecovery] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError('');
    const problem = await (usingRecovery ? onRecover : onUnlock)(password);
    setBusy(false);
    if (problem) {
      setError(problem);
      setPassword('');
    }
  }

  return <form className="nr-lock-screen" onSubmit={submit} aria-label={`${note.title} is locked`}>
    <span className="nr-lock-icon icon-badge icon-badge-gray" aria-hidden="true">🔒</span>
    <h3>This {kind} is locked</h3>
    <p className="help-text">{usingRecovery
      ? <>Enter the recovery key you saved when you locked “{note.title}”. You will then choose a new password.</>
      : <>Enter the password for “{note.title}” to view it.</>}</p>
    <label className="visually-hidden" htmlFor={`unlock-${note.id}`}>{usingRecovery ? 'Recovery key' : `${capitalized(kind)} password`}</label>
    <div className="nr-lock-row">
      <input id={`unlock-${note.id}`} key={usingRecovery ? 'recovery' : 'password'} autoFocus value={password}
        type={usingRecovery ? 'text' : 'password'} autoComplete={usingRecovery ? 'off' : 'current-password'}
        spellCheck={false} className={usingRecovery ? 'nr-recovery-input' : undefined}
        placeholder={usingRecovery ? 'XXXX-XXXX-XXXX-…' : 'Password'} disabled={busy}
        onChange={(event) => setPassword(event.target.value)} />
      <button type="submit" className="form-button form-button-primary" disabled={busy || !password}>
        {busy ? 'Unlocking…' : 'Unlock'}
      </button>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {!usingRecovery && note.lock_hint && (showHint
      ? <p className="help-text">Hint: {note.lock_hint}</p>
      : <button type="button" className="nr-link" onClick={() => setShowHint(true)}>Show password hint</button>)}
    {hasRecoveryKey(note.content) && onRecover && <button type="button" className="nr-link" onClick={() => {
      setUsingRecovery(!usingRecovery);
      setPassword('');
      setError('');
    }}>{usingRecovery ? 'Use the password instead' : 'Forgot password? Use recovery key'}</button>}
  </form>;
}

const titles = (kind) => ({ set: `Lock ${kind}`, change: `Change ${kind} password`, remove: 'Remove lock', reset: 'Choose a new password' });
const actions = (kind) => ({ set: `Lock ${kind}`, change: 'Change password', remove: 'Remove lock', reset: 'Save new password' });

// mode: 'set' (new lock), 'change' (new password), 'remove', or 'reset' (a new
// password after opening the note with its recovery key).
// `extra` is shown below the explanation when adding a lock.
export function NoteLockDialog({ mode, note, kind = 'note', extra = null, busy, onSubmit, onClose }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [hint, setHint] = useState(mode === 'change' ? note.lock_hint || '' : '');
  const [error, setError] = useState('');
  const needsCurrent = mode === 'change' || mode === 'remove';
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

  return <FormDialog title={titles(kind)[mode]} description={`“${note.title}”`} onClose={onClose} isBusy={busy}>
    <form className="nr-form" onSubmit={submit}>
      {mode === 'set' && <p className="help-text nr-lock-warning">
        This {kind} gets its own password. Its text is encrypted in your browser before it is saved, so nobody
        can read it without the password. Next you will get a <strong>recovery key</strong>: the only way back
        in if you forget the password. Anyone you share the {kind} with will need the password too.
      </p>}
      {mode === 'set' && extra}
      {mode === 'reset' && <p className="help-text">You opened this {kind} with its recovery key. Choose a new password;
        a new recovery key will replace the old one.</p>}
      {mode === 'change' && <p className="help-text">A new recovery key will replace the old one.</p>}
      {needsCurrent && <label>Current password<input type="password" autoComplete="current-password" required
        value={current} onChange={(event) => setCurrent(event.target.value)} /></label>}
      {needsNew && <>
        <label>{mode === 'change' ? 'New password' : 'Password'}<input type="password" autoComplete="new-password" required
          value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <label>Confirm password<input type="password" autoComplete="new-password" required
          value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>
        <label>Hint <span className="help-text">(optional, shown on the lock screen)</span>
          <input maxLength={100} value={hint} onChange={(event) => setHint(event.target.value)} /></label>
      </>}
      {mode === 'remove' && <p className="help-text">The {kind} will be saved without encryption and open without a password.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-footer"><button type="button" className="form-button form-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="form-button form-button-primary" disabled={busy}>{busy ? 'Working…' : actions(kind)[mode]}</button></div>
    </form>
  </FormDialog>;
}

// Shown once after a password is set: the note's recovery key, to save
// somewhere safe. It cannot be shown again, so closing needs a confirmation.
export function RecoveryKeyDialog({ noteTitle, recoveryKey, kind = 'note', onClose }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(recoveryKey);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function download() {
    const text = `Recovery key for the locked ${kind} “${noteTitle}”\n\n${recoveryKey}\n\n`
      + `Use it on the ${kind}’s lock screen (Forgot password? Use recovery key) if you forget the password.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `Recovery key - ${noteTitle.replace(/[\\/:*?"<>|]/g, '').trim() || kind}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  return <FormDialog title="Save your recovery key" description={`“${noteTitle}”`} isBusy={!saved}
    onClose={() => { if (saved) onClose(); }}>
    <div className="nr-form">
      <p className="help-text">If you forget this {kind}’s password, this key is the only way to open it. Keep it somewhere
        safe, like a password manager or a printed copy. <strong>It will not be shown again.</strong></p>
      <output className="nr-recovery-key" aria-label="Recovery key">{recoveryKey}</output>
      <div className="nr-chip-row">
        {typeof navigator !== 'undefined' && navigator.clipboard && <button type="button" className="nr-chip" onClick={copy}>
          {copied ? 'Copied' : 'Copy key'}</button>}
        {typeof URL.createObjectURL === 'function' && <button type="button" className="nr-chip" onClick={download}>Download as file</button>}
        <button type="button" className="nr-chip" onClick={() => window.print()}>Print</button>
      </div>
      <label className="nr-check-label"><input type="checkbox" checked={saved} onChange={(event) => setSaved(event.target.checked)} />
        I have saved this recovery key</label>
      <div className="form-footer">
        <button type="button" className="form-button form-button-primary" disabled={!saved} onClick={onClose}>Done</button>
      </div>
    </div>
  </FormDialog>;
}
