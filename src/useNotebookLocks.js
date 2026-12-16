// Locked notebooks (Notebook.js): a notebook's text is encrypted in the browser
// with its own password, as a locked note's is (noteLock.js). Its reminders are
// not encrypted, so they still show in the Reminders tab and still notify.
// Passwords are only kept in memory, and unlocked notebooks lock again after a
// while without use.
import { useEffect, useRef, useState } from 'react';
import { NoteLockDialog, RecoveryKeyDialog } from './NoteLockViews';
import { saveNotebook } from './notebookApi';
import {
  AUTO_LOCK_MS, WrongPasswordError, canLockNotes, createLock, encryptWithSession, isEncrypted, unlockContent,
  unlockWithRecoveryKey,
} from './noteLock';

// Whether a notebook has a lock. Encrypted text counts even without the
// is_locked flag (an API that dropped the flag), so ciphertext is never shown
// or edited as if it were the notebook's text.
export function hasLock(notebook) {
  return Boolean(notebook?.is_locked || isEncrypted(notebook?.content));
}

const REMINDERS_STAY_VISIBLE = <p className="help-text">Reminders in this notebook are not locked: they still show
  in the Reminders tab and still send notifications.</p>;

// `flushEditor()` saves the open notebook's typing (false if it could not);
// `reload()` loads the notebooks again; `onNotice` and `onError` show a message.
export default function useNotebookLocks({ now, flushEditor, reload, onNotice, onError }) {
  // Notebook id → { session, plaintext } for each notebook unlocked in this tab.
  const unlocked = useRef(new Map());
  const lastUse = useRef(Date.now());
  // Bumped when `unlocked` changes, so the page shows the lock screen or the text.
  const [version, setVersion] = useState(0);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [recovery, setRecovery] = useState(null);

  const isLocked = (notebook) => hasLock(notebook) && !unlocked.current.has(notebook.id);
  // The notebook with its readable text when it is unlocked.
  const readable = (notebook) => {
    const open = notebook && unlocked.current.get(notebook.id);
    return open ? { ...notebook, content: open.plaintext } : notebook;
  };

  function remember(notebookId, entry) {
    if (entry) unlocked.current.set(notebookId, entry);
    else unlocked.current.delete(notebookId);
    lastUse.current = Date.now();
    setVersion((current) => current + 1);
  }

  // Forgets the password of one notebook, or of all of them, after saving any typing.
  async function lock(notebookId = null) {
    if (!unlocked.current.size) return true;
    if (!(await flushEditor())) return false;
    if (notebookId) unlocked.current.delete(notebookId);
    else unlocked.current.clear();
    setVersion((current) => current + 1);
    return true;
  }

  // Only the minute tick should trigger the check; `lock` is rebuilt on every render.
  useEffect(() => {
    if (unlocked.current.size && now - lastUse.current > AUTO_LOCK_MS) lock();
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  // Returns an error message or null.
  async function unlock(notebook, password) {
    try {
      const { plaintext, session } = await unlockContent(notebook.content, password);
      remember(notebook.id, { session, plaintext });
      return null;
    } catch (err) {
      return err instanceof WrongPasswordError ? 'Wrong password. Try again.' : err.message;
    }
  }

  // Opens a notebook with its recovery key, then asks for a new password.
  async function recover(notebook, recoveryKey) {
    try {
      const { plaintext, session } = await unlockWithRecoveryKey(notebook.content, recoveryKey);
      remember(notebook.id, { session, plaintext });
      setDialog({ mode: 'reset', notebook });
      return null;
    } catch (err) {
      return err.message;
    }
  }

  // The changes to send when the editor saves: an unlocked notebook's text is
  // encrypted first. A notebook locked while being edited cannot be saved.
  async function prepareSave(notebook, changes) {
    if (!hasLock(notebook) || !('content' in changes)) return changes;
    const open = unlocked.current.get(notebook.id);
    if (!open) throw new Error('This notebook is locked. Unlock it to keep editing.');
    lastUse.current = Date.now();
    unlocked.current.set(notebook.id, { ...open, plaintext: changes.content });
    const content = await encryptWithSession(changes.content, open.session);
    // Puts back a lock flag the API lost, so the notebook stays locked.
    return { ...changes, content, ...(notebook.is_locked ? {} : { is_locked: true }) };
  }

  function openDialog(mode, notebook) {
    if (mode === 'set' && !canLockNotes()) {
      onError('Locking needs a secure (https) connection to this app.');
      return;
    }
    setDialog({ mode, notebook });
  }

  // Adds, changes, resets (after the recovery key), or removes a lock. Returns
  // an error message or null.
  async function submit(mode, notebook, { current, password, hint }) {
    setBusy(true);
    try {
      if (!(await flushEditor())) return 'Could not save the notebook first. Try again.';
      const stored = (await reload()).notebooks.find((item) => item.id === notebook.id) || notebook;
      const open = unlocked.current.get(notebook.id);
      let plaintext = open ? open.plaintext : stored.content || '';
      if (mode === 'reset' && !open) return 'Open the notebook with its recovery key first.';
      if (mode === 'change' || mode === 'remove') {
        try {
          const opened = await unlockContent(stored.content, current);
          if (!open) plaintext = opened.plaintext;
        } catch (err) {
          return err instanceof WrongPasswordError ? 'The current password is wrong.' : err.message;
        }
      }
      let changes;
      let session = null;
      let recoveryKey = null;
      if (mode === 'remove') {
        changes = { content: plaintext, is_locked: false, lock_hint: null };
      } else {
        // Every new password comes with a new notebook key and recovery key.
        ({ session, recoveryKey } = await createLock(password));
        changes = { content: await encryptWithSession(plaintext, session), is_locked: true, lock_hint: hint };
      }
      await saveNotebook(notebook.id, changes);
      // A changed password keeps an open notebook open; a new lock locks it now.
      remember(notebook.id, (mode === 'change' || mode === 'reset') && open ? { session, plaintext } : null);
      const saved = (await reload()).notebooks.find((item) => item.id === notebook.id);
      if (mode !== 'remove' && saved && !saved.is_locked) {
        // The text is encrypted, but an out-of-date API did not keep the lock.
        if (recoveryKey) setRecovery({ title: stored.title, recoveryKey });
        setDialog(null);
        onError('The notebook text was encrypted, but the server did not save the lock. Restart the API, then open the '
          + 'notebook with your password.');
        return null;
      }
      setDialog(null);
      if (recoveryKey) setRecovery({ title: stored.title, recoveryKey });
      onNotice({ set: `Locked "${stored.title}".`, change: 'Changed the password.', reset: 'Saved the new password.',
        remove: `Removed the lock from "${stored.title}".` }[mode]);
      return null;
    } catch (err) {
      return `Could not update the lock: ${err.message}`;
    } finally {
      setBusy(false);
    }
  }

  const dialogs = <>
    {dialog && <NoteLockDialog key={`${dialog.mode}-${dialog.notebook.id}`} kind="notebook" mode={dialog.mode}
      note={dialog.notebook} busy={busy} extra={REMINDERS_STAY_VISIBLE}
      onSubmit={(values) => submit(dialog.mode, dialog.notebook, values)}
      onClose={() => { if (!busy) setDialog(null); }} />}
    {recovery && <RecoveryKeyDialog kind="notebook" noteTitle={recovery.title} recoveryKey={recovery.recoveryKey}
      onClose={() => setRecovery(null)} />}
  </>;

  return { version, isLocked, readable, unlock, recover, lock, prepareSave, openDialog, dialogs };
}
