import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import HabitTracker from './HabitTracker';
import { NoteEditor, NoteFormatting } from './NoteEditor';
import { NoteInfoBar, NoteMoreMenu } from './NoteDetailBar';
import { NoteLockDialog, NoteLockScreen, RecoveryKeyDialog } from './NoteLockViews';
import {
  WrongPasswordError, canLockNotes, createLock, encryptWithSession, unlockContent, unlockWithRecoveryKey,
} from './noteLock';
import NoteSidebar from './NoteSidebar';
import {
  GroupTagsDialog, ReminderListEditor, ReminderWorkspace, formatDay, isReminderOverdue, isSmartViewKey, reminderDate,
} from './ReminderViews';
import { NotificationSettingsDialog, ReminderEditor } from './ReminderEditor';
import { describeRepeat, dueLabel, matchesReminderSearch } from './reminderDates';
import { readNotificationSettings } from './reminderNotifications';
import ShareDialog from './Sharing';
import UndoToast from './UndoToast';
import usePersistentState from './persistentState';
import { API_URL, apiJson } from './api';
import { localDateString as localDate } from './dates';
import { isHabitDue } from './habits';
import { notePreview } from './noteDocument';
import {
  NOTE_SORTS, duplicateTitle, exportFileName, noteExportText, sortNotes,
} from './noteActions';
import './NotesReminders.css';

const NOTES_ENDPOINT = `${API_URL}/api/notes`;
// Unlocked notes lock again after this long without being opened or edited.
const NOTE_AUTO_LOCK_MS = 10 * 60000;

const REMINDERS_ENDPOINT = `${API_URL}/api/reminders`;

const REMINDER_LISTS_ENDPOINT = `${API_URL}/api/reminder-lists`;
const HABITS_ENDPOINT = `${API_URL}/api/habits`;

const MAIN_VIEWS = ['Notes', 'Reminders', 'Habits'];

// One-line definition shown under the tabs so the three sections are easy to tell apart.
const MAIN_VIEW_DESCRIPTIONS = {
  Notes: 'Notes are for writing things down to keep: ideas, recipes, plans, and family information.',
  Reminders: 'Reminders are tasks to get done, organized into lists, with optional due dates and repeats.',
  Habits: 'Habits are routines you want to keep up, checked off day by day to build streaks.',
};

const SUB_VIEWS = {
  Notes: ['Notes', 'Pinned', 'Notes Trash'],
  Reminders: ['Reminders', 'Reminder Calendar', 'Reminders Trash'],
  Habits: ['All Habits', 'Habit Calendar', 'Archived'],
};

// Sub-views that show the note list beside the editor.
const NOTE_LIST_VIEWS = ['Notes', 'Pinned'];
const NOTE_LIST_HEADINGS = { Notes: 'Notes', Pinned: 'Pinned notes' };
const NOTE_LIST_EMPTY = {
  Notes: 'No notes yet. Create one to get started!',
  Pinned: 'Pin a note to keep it close.',
};

function matchesSearch(values, search) {
  return values.some((value) => String(value || '').toLowerCase().includes(search));
}

function FormattedText({ text, onChecklistToggle }) {
  return <div className="nr-formatted">{notePreview(text).split('\n').map((line, index) => {
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    const checklist = line.match(/^[-*]\s+\[([ xX])\]\s*(.*)$/);
    const bullet = !checklist && line.match(/^[-*]\s+(.+)$/);
    const numbered = line.match(/^(\d+)\.\s+(.+)$/);
    const content = heading ? heading[2] : checklist ? checklist[2] : bullet ? bullet[1] : numbered ? numbered[2] : line;
    const parts = content.split(/(\*\*[^*]+\*\*)/g).map((part, partIndex) =>
      part.startsWith('**') && part.endsWith('**')
        ? <strong key={partIndex}>{part.slice(2, -2)}</strong> : part
    );
    if (checklist) return <label className="nr-checklist-item" key={index}>
      <input type="checkbox" checked={checklist[1].toLowerCase() === 'x'} disabled={!onChecklistToggle}
        onChange={(event) => onChecklistToggle(index, event.target.checked)} />
      <span>{parts}</span>
    </label>;
    return <div className={heading ? 'nr-text-heading' : bullet || numbered ? 'nr-text-bullet' : ''}
      key={index}>{bullet ? '• ' : numbered ? `${numbered[1]}. ` : ''}{parts}{!line && '\u00a0'}</div>;
  })}</div>;
}

// `startOnFirstTab` opens Notes › Notes instead of the tab used last time
// (the app passes it when the page is opened from the side navigation).
const NotesReminders = forwardRef(function NotesReminders({ startOnFirstTab = false }, ref) {
  const [view, setView] = usePersistentState('notes.view', 'Notes',
    (value) => MAIN_VIEWS.includes(value) || Object.values(SUB_VIEWS).some((views) => views.includes(value)),
    startOnFirstTab);
  const [notes, setNotes] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [reminderLists, setReminderLists] = useState([]);
  const [trashReminderLists, setTrashReminderLists] = useState([]);
  const [selectedListId, setSelectedListId] = usePersistentState('reminders.selectedListId', null,
    (value) => value === null || Number.isInteger(value));
  // A smart list (Today, Scheduled, ...) shown instead of the selected list, or null.
  const [smartView, setSmartView] = usePersistentState('reminders.smartView', null, isSmartViewKey);
  const [notificationSettingsOpen, setNotificationSettingsOpen] = useState(false);
  // Unlocked notes, by id: { session, plaintext }. Kept only in memory, so
  // reloading the page locks every note again.
  const unlockedNotes = useRef(new Map());
  const lastLockActivity = useRef(0);
  const [, setLockVersion] = useState(0);
  const [lockDialog, setLockDialog] = useState(null);
  const [lockBusy, setLockBusy] = useState(false);
  // { noteTitle, recoveryKey } shown once after a password is set.
  const [newRecoveryKey, setNewRecoveryKey] = useState(null);
  const notesRef = useRef([]);
  const [listEditor, setListEditor] = useState(null);
  const [noteShare, setNoteShare] = useState(null);
  const [noteGroupTab, setNoteGroupTab] = useState('__all__');
  const [noteTagFilter, setNoteTagFilter] = useState(null);
  const [noteSort, setNoteSort] = usePersistentState('notes.sort', 'edited',
    (value) => NOTE_SORTS.some(([key]) => key === value));
  const [trashNotes, setTrashNotes] = useState([]);
  const [trashReminders, setTrashReminders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [noteEditor, setNoteEditor] = useState(null);
  const [selection, setSelection] = useState(null);
  const [showNoteDetail, setShowNoteDetail] = useState(false);
  const [switchingNote, setSwitchingNote] = useState(false);
  const [activeEditor, setActiveEditor] = useState(null);
  const [metadataEdit, setMetadataEdit] = useState(null);
  const inlineEditor = useRef(null);
  const dialogEditor = useRef(null);
  const selectionCounter = useRef(0);
  const switching = useRef(false);
  const [reminderEditor, setReminderEditor] = useState(null);
  const [listMeta, setListMeta] = useState(null);
  const [search, setSearch] = useState('');
  // Ticks every minute so overdue labels and tab counts stay current.
  const [now, setNow] = useState(() => new Date());
  // Habits for the Habits tab count; HabitTracker keeps them current once opened.
  const [badgeHabits, setBadgeHabits] = useState([]);
  const [undo, setUndo] = useState(null);
  const undoCounter = useRef(0);
  const [notificationPermission, setNotificationPermission] = useState(() =>
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  );
  const [selectedDate, setSelectedDate] = useState(localDate());
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  useImperativeHandle(ref, () => ({
    openFirstTab: () => switchView('Notes'),
    async flush() {
      if (switching.current) return false;
      switching.current = true;
      setSwitchingNote(true);
      try {
        if (dialogEditor.current && !(await dialogEditor.current.flush())) return false;
        return !inlineEditor.current || await inlineEditor.current.flush();
      } finally {
        switching.current = false;
        setSwitchingNote(false);
      }
    },
  }));

  const loadData = useCallback(async () => {
    const [nextNotes, nextReminders, nextTrashNotes, nextTrashReminders, nextLists, nextTrashLists] = await Promise.all([
      apiJson(NOTES_ENDPOINT),
      apiJson(REMINDERS_ENDPOINT),
      apiJson(`${NOTES_ENDPOINT}?trash=true`),
      apiJson(`${REMINDERS_ENDPOINT}?trash=true`),
      apiJson(REMINDER_LISTS_ENDPOINT),
      apiJson(`${REMINDER_LISTS_ENDPOINT}?trash=true`),
    ]);
    setNotes(nextNotes);
    setReminders(nextReminders);
    setTrashNotes(nextTrashNotes);
    setTrashReminders(nextTrashReminders);
    setReminderLists(nextLists);
    setTrashReminderLists(nextTrashLists);
  }, []);

  const loadNotes = useCallback(async () => {
    try {
      const nextNotes = await apiJson(NOTES_ENDPOINT);
      setNotes(nextNotes);
    } catch (err) {
      setLoadError(`Note saved, but the list could not be refreshed: ${err.message}`);
    }
  }, []);

  useEffect(() => {
    let active = true;
    loadData().then(() => {
      if (active) setHasLoaded(true);
    }).catch((err) => {
      if (active) setLoadError(`Could not load notes and reminders: ${err.message}`);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [loadData]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  // Unlocked notes lock again after a while without use.
  useEffect(() => {
    if (unlockedNotes.current.size && now - lastLockActivity.current > NOTE_AUTO_LOCK_MS) lockNotes();
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let active = true;
    apiJson(HABITS_ENDPOINT).then((habits) => {
      if (active && Array.isArray(habits)) setBadgeHabits(habits);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  async function retryLoading() {
    setRefreshing(true);
    try {
      await loadData();
      setHasLoaded(true);
      setLoadError('');
    } catch (err) {
      setLoadError(`Could not refresh notes and reminders: ${err.message}`);
    } finally {
      setRefreshing(false);
    }
  }

  async function refreshAfterChange() {
    try {
      await loadData();
      setLoadError('');
    } catch (err) {
      setLoadError(`Change saved, but the lists could not be refreshed: ${err.message}`);
    }
  }

  async function mutate(url, options, action) {
    setBusy(true);
    setError('');
    try {
      await apiJson(url, options);
      await refreshAfterChange();
      return true;
    } catch (err) {
      setError(`${action}: ${err.message}`);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function changeSelection(note, showDetail = true) {
    if (switching.current) return false;
    if (note?.id && note.id === selection?.note.id) {
      setShowNoteDetail(showDetail);
      return true;
    }
    switching.current = true;
    setSwitchingNote(true);
    try {
      if (inlineEditor.current && !(await inlineEditor.current.flush())) return false;
      setSelection(note ? { note, key: ++selectionCounter.current } : null);
      setShowNoteDetail(showDetail);
      return true;
    } finally {
      switching.current = false;
      setSwitchingNote(false);
    }
  }

  async function openNoteDialog(note) {
    if (note.is_locked) {
      // Locked notes open in the notes list, behind their lock screen.
      await switchView('Notes');
      await changeSelection({ ...note });
      return;
    }
    if (switching.current) return;
    switching.current = true;
    setSwitchingNote(true);
    try {
      if (inlineEditor.current && !(await inlineEditor.current.flush())) return;
      setNoteEditor({ ...note });
    } finally {
      switching.current = false;
      setSwitchingNote(false);
    }
  }

  async function editNoteMetadata(note, field) {
    if (await changeSelection({ ...note })) setMetadataEdit(field);
  }

  async function switchView(nextView) {
    if (switching.current) return;
    switching.current = true;
    setSwitchingNote(true);
    try {
      if (inlineEditor.current && !(await inlineEditor.current.flush())) return;
      if (nextView === 'Pinned' && selection &&
          !notes.find((note) => note.id === selection.note.id)?.is_pinned) {
        setSelection(null);
        setShowNoteDetail(false);
      }
      setView(nextView);
      setSearch('');
    } finally {
      switching.current = false;
      setSwitchingNote(false);
    }
  }

  async function saveNote(id, draft) {
    const open = id && unlockedNotes.current.get(id);
    if (open) {
      // A locked note's text is encrypted before it leaves the browser.
      lastLockActivity.current = Date.now();
      unlockedNotes.current.set(id, { ...open, plaintext: draft.content });
      draft = { ...draft, content: await encryptWithSession(draft.content, open.session) };
    } else if (id && notesRef.current.find((item) => item.id === id)?.is_locked) {
      throw new Error('This note is locked. Unlock it to keep editing.');
    }
    const saved = await apiJson(id ? `${NOTES_ENDPOINT}/${id}` : NOTES_ENDPOINT, {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(draft),
    });
    return saved.id;
  }

  async function saveReminder(id, draft) {
    setBusy(true);
    setError('');
    try {
      await apiJson(id ? `${REMINDERS_ENDPOINT}/${id}` : REMINDERS_ENDPOINT, {
        method: id ? 'PUT' : 'POST', body: JSON.stringify(draft),
      });
      await refreshAfterChange();
      setReminderEditor(null);
    } catch (err) {
      setError(`Failed to save reminder: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function saveReminderList(id, draft) {
    setBusy(true);
    setError('');
    try {
      const saved = await apiJson(id ? `${REMINDER_LISTS_ENDPOINT}/${id}` : REMINDER_LISTS_ENDPOINT, {
        method: id ? 'PUT' : 'POST', body: JSON.stringify(draft),
      });
      await refreshAfterChange();
      setSelectedListId(saved.id);
      setListEditor(null);
    } catch (err) {
      setError(`Failed to save reminder list: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  function offerUndo(message, action) {
    setUndo({ id: ++undoCounter.current, message, action });
  }

  function showNotice(message) {
    setUndo({ id: ++undoCounter.current, message, action: null });
  }

  // The note as it is being edited, including changes not saved yet.
  function liveNote(note) {
    const draft = note.id && note.id === selection?.note.id ? inlineEditor.current?.draft() : null;
    if (draft) return { ...note, title: draft.title.trim() || note.title, content: draft.content };
    const open = unlockedNotes.current.get(note.id);
    return open ? { ...note, content: open.plaintext } : note;
  }

  const isNoteLocked = (note) => Boolean(note?.is_locked && !unlockedNotes.current.has(note.id));

  // Copying, exporting, or duplicating a locked note needs it unlocked first.
  function requireUnlocked(note) {
    if (!isNoteLocked(note)) return true;
    setError(`Unlock “${note.title}” first.`);
    return false;
  }

  function bumpLocks() {
    setLockVersion((version) => version + 1);
  }

  async function unlockNote(note, password) {
    try {
      const { plaintext, session } = await unlockContent(note.content, password);
      unlockedNotes.current.set(note.id, { session, plaintext });
      lastLockActivity.current = Date.now();
      bumpLocks();
      // Remount the editor with the readable text.
      setSelection((current) => current?.note.id === note.id
        ? { note: { ...current.note, ...note, content: plaintext }, key: ++selectionCounter.current } : current);
      return null;
    } catch (err) {
      return err instanceof WrongPasswordError ? 'Wrong password. Try again.' : err.message;
    }
  }

  // Opens a note with its recovery key, then asks for a new password.
  async function recoverNote(note, recoveryKey) {
    try {
      const { plaintext, session } = await unlockWithRecoveryKey(note.content, recoveryKey);
      unlockedNotes.current.set(note.id, { session, plaintext });
      lastLockActivity.current = Date.now();
      bumpLocks();
      setSelection((current) => current?.note.id === note.id
        ? { note: { ...current.note, ...note, content: plaintext }, key: ++selectionCounter.current } : current);
      setLockDialog({ mode: 'reset', note });
      return null;
    } catch (err) {
      return err.message;
    }
  }

  // Saves any edits, then forgets the passwords of every unlocked note (or one).
  async function lockNotes(noteId = null) {
    const ids = noteId ? [noteId] : [...unlockedNotes.current.keys()];
    if (!ids.length) return true;
    if (ids.includes(selection?.note.id) && inlineEditor.current && !(await inlineEditor.current.flush())) return false;
    ids.forEach((id) => unlockedNotes.current.delete(id));
    bumpLocks();
    setSelection((current) => current && ids.includes(current.note.id)
      ? { note: notesRef.current.find((item) => item.id === current.note.id) || current.note, key: ++selectionCounter.current }
      : current);
    return true;
  }

  // Adds, changes, resets (after using the recovery key), or removes a note's
  // lock. Returns an error message or null.
  async function submitLock(mode, note, { current, password, hint }) {
    setLockBusy(true);
    try {
      if (note.id === selection?.note.id && inlineEditor.current && !(await inlineEditor.current.flush())) {
        return 'Could not save the note first. Try again.';
      }
      const stored = notesRef.current.find((item) => item.id === note.id) || note;
      let plaintext = liveNote(stored).content || '';
      if (mode === 'reset' && !unlockedNotes.current.has(note.id)) return 'Open the note with its recovery key first.';
      if (mode === 'change' || mode === 'remove') {
        try {
          const opened = await unlockContent(stored.content, current);
          if (!unlockedNotes.current.has(note.id)) plaintext = opened.plaintext;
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
        // Every new password comes with a new note key and recovery key.
        ({ session, recoveryKey } = await createLock(password));
        changes = { content: await encryptWithSession(plaintext, session), is_locked: true, lock_hint: hint };
      }
      await apiJson(`${NOTES_ENDPOINT}/${note.id}`, { method: 'PUT', body: JSON.stringify(changes) });
      if ((mode === 'change' || mode === 'reset') && unlockedNotes.current.has(note.id)) {
        unlockedNotes.current.set(note.id, { session, plaintext });
      } else {
        unlockedNotes.current.delete(note.id);
      }
      bumpLocks();
      await refreshAfterChange();
      const updated = { ...stored, ...changes, content: mode === 'remove' ? plaintext : changes.content };
      if (mode === 'set' || mode === 'remove') {
        setSelection((currentSelection) => currentSelection?.note.id === note.id
          ? { note: updated, key: ++selectionCounter.current } : currentSelection);
      }
      setLockDialog(null);
      if (recoveryKey) setNewRecoveryKey({ noteTitle: stored.title || note.title, recoveryKey });
      showNotice({
        set: `Locked “${note.title}”.`, change: 'Changed the note password.', reset: 'Saved the new password.',
        remove: `Removed the lock from “${note.title}”.`,
      }[mode]);
      return null;
    } catch (err) {
      return `Could not update the lock: ${err.message}`;
    } finally {
      setLockBusy(false);
    }
  }

  function openLockDialog(mode, note) {
    if (mode === 'set' && !canLockNotes()) {
      setError('Locking notes needs a secure (https) connection to this app.');
      return;
    }
    setLockDialog({ mode, note });
  }

  async function createNote(fields) {
    setBusy(true);
    setError('');
    let created;
    try {
      created = await apiJson(NOTES_ENDPOINT, { method: 'POST', body: JSON.stringify(fields) });
    } catch (err) {
      setError(`Could not create note: ${err.message}`);
      return false;
    } finally {
      setBusy(false);
    }
    await refreshAfterChange();
    setNoteTagFilter(null);
    const stamp = new Date().toISOString();
    if (view !== 'Notes') await switchView('Notes');
    return changeSelection({
      is_pinned: false, created_at: stamp, updated_at: stamp, tags: [], group_name: null, ...fields, id: created.id,
    });
  }

  function createFromTemplate(template) {
    const group = noteGroupTab.startsWith('__') ? null : noteGroupTab;
    return createNote({ title: template.title(new Date()), content: template.content, tags: [], group_name: group });
  }

  async function duplicateNote(note) {
    if (!requireUnlocked(note)) return false;
    const source = liveNote(note);
    const open = unlockedNotes.current.get(note.id);
    // A copy of a locked note is locked with the same password.
    return createNote({
      title: duplicateTitle(source.title, notes.map((item) => item.title)),
      content: open ? await encryptWithSession(source.content || '', open.session) : source.content || '',
      tags: note.tags || [],
      group_name: note.group_name || null,
      ...(open ? { is_locked: true, lock_hint: note.lock_hint || null } : {}),
    });
  }

  function togglePin(note) {
    return mutate(`${NOTES_ENDPOINT}/${note.id}`, {
      method: 'PUT', body: JSON.stringify({ is_pinned: !note.is_pinned }),
    }, 'Could not update note');
  }

  async function trashNote(note) {
    const open = note.id === selection?.note.id;
    if (open && inlineEditor.current && !(await inlineEditor.current.flush())) return false;
    const moved = await moveToTrash('note', note);
    if (moved && open) {
      setSelection(null);
      setShowNoteDetail(false);
    }
    return moved;
  }

  async function restoreNotes(items) {
    const results = await Promise.allSettled(items.map((item) =>
      apiJson(`${NOTES_ENDPOINT}/${item.id}/restore`, { method: 'POST' })));
    const failed = results.find((result) => result.status === 'rejected');
    if (failed) setError(`Could not restore every note: ${failed.reason.message}`);
    await refreshAfterChange();
  }

  async function trashSelectedNotes(items) {
    const includesOpen = items.some((item) => item.id === selection?.note.id);
    if (includesOpen && inlineEditor.current && !(await inlineEditor.current.flush())) return false;
    setBusy(true);
    setError('');
    try {
      const results = await Promise.allSettled(items.map((item) =>
        apiJson(`${NOTES_ENDPOINT}/${item.id}`, { method: 'DELETE' })));
      const moved = items.filter((_, index) => results[index].status === 'fulfilled');
      const failed = results.find((result) => result.status === 'rejected');
      if (failed) {
        const count = items.length - moved.length;
        setError(`Could not move ${count} ${count === 1 ? 'note' : 'notes'} to Trash: ${failed.reason.message}`);
      }
      await refreshAfterChange();
      if (moved.some((item) => item.id === selection?.note.id)) {
        setSelection(null);
        setShowNoteDetail(false);
      }
      if (moved.length) {
        offerUndo(`Moved ${moved.length} ${moved.length === 1 ? 'note' : 'notes'} to Trash.`, () => restoreNotes(moved));
      }
      return !failed;
    } finally {
      setBusy(false);
    }
  }

  async function copyNote(note) {
    if (!requireUnlocked(note)) return;
    try {
      await navigator.clipboard.writeText(noteExportText(liveNote(note)));
      showNotice('Copied the note text.');
    } catch {
      setError('Could not copy the note: this browser did not allow access to the clipboard.');
    }
  }

  function exportNote(note) {
    if (!requireUnlocked(note)) return;
    const source = liveNote(note);
    if (typeof URL.createObjectURL !== 'function') {
      setError('Could not export the note: this browser cannot save files.');
      return;
    }
    const url = URL.createObjectURL(new Blob([noteExportText(source)], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = exportFileName(source.title);
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Some browsers read the file after click() returns, so release it on the next task.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async function sendNote(note) {
    if (!requireUnlocked(note)) return;
    const source = liveNote(note);
    try {
      await navigator.share({ title: source.title, text: noteExportText(source) });
    } catch (err) {
      if (err?.name !== 'AbortError') setError(`Could not share the note: ${err.message}`);
    }
  }

  async function moveToTrash(type, item) {
    const endpoint = type === 'note' ? NOTES_ENDPOINT : REMINDERS_ENDPOINT;
    const moved = await mutate(`${endpoint}/${item.id}`, { method: 'DELETE' }, 'Could not move to trash');
    if (moved) offerUndo(`Moved “${item.title}” to Trash.`, () => restore(type, item));
    return moved;
  }

  async function trashList(list) {
    const moved = await mutate(`${REMINDER_LISTS_ENDPOINT}/${list.id}`, { method: 'DELETE' }, 'Could not move list to trash');
    if (moved) offerUndo(`Moved “${list.name}” to Trash.`, () => restore('list', list));
    return moved;
  }

  function restore(type, item) {
    const endpoint = type === 'note' ? NOTES_ENDPOINT : type === 'list' ? REMINDER_LISTS_ENDPOINT : REMINDERS_ENDPOINT;
    return mutate(`${endpoint}/${item.id}/restore`, { method: 'POST' }, 'Could not restore item');
  }

  function permanentlyDelete(type, item) {
    const contents = type === 'list' ? ' and all its items' : '';
    if (!window.confirm(`Permanently delete "${item.title}"${contents}? This cannot be undone.`)) return;
    const endpoint = type === 'note' ? NOTES_ENDPOINT : type === 'list' ? REMINDER_LISTS_ENDPOINT : REMINDERS_ENDPOINT;
    mutate(`${endpoint}/${item.id}?permanent=true`, { method: 'DELETE' }, 'Could not permanently delete item');
  }

  function putReminder(item, changes) {
    return mutate(`${REMINDERS_ENDPOINT}/${item.id}`, {
      method: 'PUT', body: JSON.stringify(changes),
    }, 'Could not update reminder');
  }

  // Completing or moving a reminder can take it out of view, so both offer Undo.
  async function updateReminder(item, changes) {
    const updated = await putReminder(item, changes);
    if (!updated) return false;
    if (changes.is_completed === true) {
      offerUndo(`Completed “${item.title}”.`, () => putReminder(item, { is_completed: false }));
    } else if ('list_id' in changes) {
      const previousListId = item.list_id ?? reminderLists.find((list) => list.is_default)?.id;
      const target = reminderLists.find((list) => list.id === changes.list_id);
      if (previousListId) {
        offerUndo(`Moved “${item.title}” to ${target?.name || 'another list'}.`,
          () => putReminder(item, { list_id: previousListId }));
      }
    }
    return true;
  }

  async function skipReminder(item) {
    setBusy(true);
    setError('');
    try {
      const result = await apiJson(`${REMINDERS_ENDPOINT}/${item.id}/skip`, { method: 'POST' });
      await refreshAfterChange();
      showNotice(`Skipped to ${dueLabel({ ...item, due_date: result.due_date }, new Date())}.`);
      return true;
    } catch (err) {
      setError(`Could not skip reminder: ${err.message}`);
      return false;
    } finally {
      setBusy(false);
    }
  }

  // Moves several reminders to Trash at once (e.g. "Clear completed"), with one Undo.
  async function trashManyReminders(items) {
    if (!items.length) return false;
    setBusy(true);
    setError('');
    try {
      const results = await Promise.allSettled(items.map((item) =>
        apiJson(`${REMINDERS_ENDPOINT}/${item.id}`, { method: 'DELETE' })));
      const moved = items.filter((_, index) => results[index].status === 'fulfilled');
      const failed = results.find((result) => result.status === 'rejected');
      if (failed) {
        const count = items.length - moved.length;
        setError(`Could not move ${count} ${count === 1 ? 'reminder' : 'reminders'} to Trash: ${failed.reason.message}`);
      }
      await refreshAfterChange();
      if (moved.length) {
        offerUndo(`Moved ${moved.length} ${moved.length === 1 ? 'reminder' : 'reminders'} to Trash.`, async () => {
          await Promise.allSettled(moved.map((item) =>
            apiJson(`${REMINDERS_ENDPOINT}/${item.id}/restore`, { method: 'POST' })));
          await refreshAfterChange();
        });
      }
      return !failed;
    } finally {
      setBusy(false);
    }
  }

  // Opens a note linked to a reminder in the Notes section.
  async function openLinkedNote(note) {
    setReminderEditor(null);
    await switchView('Notes');
    await changeSelection({ ...note });
  }

  // "Remind me" on a note: a new reminder titled after the note and linked to it.
  function remindAboutNote(note) {
    const source = liveNote(note);
    setReminderEditor({ title: source.title || 'Untitled note', note_id: note.id });
  }

  async function enableNotifications() {
    setNotificationPermission(await Notification.requestPermission());
  }

  const query = search.trim().toLowerCase();
  const matchingNotes = notes.filter((note) => matchesSearch([
    note.title, note.is_locked ? '' : notePreview(note.content), note.group_name,
    ...(note.tags || []), ...(note.tags || []).map((tag) => `#${tag}`),
  ], query));
  const pinnedNotes = notes.filter((note) => note.is_pinned);
  const matchingReminders = reminders.filter((reminder) =>
    matchesSearch([reminder.title, reminder.description, reminder.priority, reminder.recurrence], query));
  const matchingLists = reminderLists.filter((list) =>
    matchesSearch([list.name, list.group_name, ...(list.tags || [])], query));

  const noteList = (items, empty = 'No notes yet. Create one to get started!') => items.length
    ? <div className="nr-note-grid">{items.map((note) => (
      <article className="nr-card" key={note.id}>
        <div className="nr-card-top"><h3>{note.title}</h3>{note.is_pinned && <span className="nr-badge">Pinned</span>}</div>
        {note.group_name && <span className="nr-card-group">{note.group_name}</span>}
        {note.is_locked ? <p className="nr-help">🔒 Locked note</p> : <FormattedText text={note.content} />}
        {!!note.tags?.length && <div className="nr-tags">{note.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>}
        <div className="nr-card-footer">
          <span>Updated {new Date(note.updated_at).toLocaleDateString()}</span>
          <div className="nr-actions">
            <button type="button" disabled={busy} onClick={() => mutate(`${NOTES_ENDPOINT}/${note.id}`, {
              method: 'PUT', body: JSON.stringify({ is_pinned: !note.is_pinned }),
            }, 'Could not update note')}>{note.is_pinned ? 'Unpin' : 'Pin'}</button>
            <button type="button" onClick={() => openNoteDialog(note)}>Edit</button>
            <button type="button" disabled={busy} onClick={() => moveToTrash('note', note)}>Trash</button>
          </div>
        </div>
      </article>
    ))}</div> : <p className="nr-empty">{empty}</p>;

  // Completed reminders always come last; the sort keeps the order within each part.
  // `readOnly` (the Reminder Calendar) shows reminders without any actions.
  const reminderList = (items, empty = 'No reminders here yet.', readOnly = false) => items.length
    ? <div className="nr-list">{[...items].sort((a, b) => Number(a.is_completed) - Number(b.is_completed)).map((item) => {
      const effective = reminderDate(item);
      const snoozed = Boolean(item.snoozed_until);
      const overdue = isReminderOverdue(item, now);
      const dueDay = item.due_date === localDate(now) ? 'today' : formatDay(item.due_date);
      return <article className={`nr-reminder${overdue ? ' nr-reminder-overdue' : ''}`} key={item.id}>
        <div className="nr-reminder-main">
          {readOnly
            ? <span className="nr-check nr-check-placeholder" aria-hidden="true">{item.is_completed ? '✓' : ''}</span>
            : <button type="button" className="nr-check" disabled={busy} aria-pressed={item.is_completed}
              aria-label={`${item.is_completed ? 'Reopen' : 'Complete'} ${item.title}`}
              onClick={() => updateReminder(item, { is_completed: !item.is_completed })}>
              {item.is_completed ? '✓' : ''}
            </button>}
          <div><h3>{item.title}</h3>{item.description && <p>{item.description}</p>}
            <div className="nr-meta">
              {readOnly && item.is_completed && <span>Completed</span>}
              {overdue && <span className="nr-overdue">Overdue</span>}
              <span>{snoozed ? `Snoozed until ${effective.toLocaleString()}` : item.due_date ? `Due ${dueDay}${item.due_time ? ` · ${item.due_time.slice(0, 5)}` : ''}` : 'No due date'}</span>
              {item.priority && item.priority !== 'None' && <span className={`nr-priority nr-priority-${item.priority.toLowerCase()}`}>{item.priority}</span>}
              {item.recurrence && <span>{describeRepeat(item)}</span>}
              {item.is_flagged && <span>Flagged</span>}
            </div>
          </div>
        </div>
        {!readOnly && <div className="nr-actions">
          {!item.is_completed && <>
            <button type="button" disabled={busy} onClick={() => updateReminder(item, { snoozed_until: new Date(Date.now() + 3600000).toISOString() })}>Snooze 1h</button>
            <button type="button" disabled={busy} onClick={() => updateReminder(item, { snoozed_until: new Date(Date.now() + 86400000).toISOString() })}>Snooze 1d</button>
          </>}
          <button type="button" onClick={() => setReminderEditor({ ...item })}>Edit</button>
          <button type="button" disabled={busy} onClick={() => moveToTrash('reminder', item)}>Trash</button>
        </div>}
      </article>;
    })}</div> : <p className="nr-empty">{empty}</p>;

  const section = (title, items, render, empty) => <section className="members-panel nr-section">
    <div className="panel-heading"><h2>{title}</h2><span className="member-count">{items.length}</span></div>
    {render(items, empty)}
  </section>;

  const groupNames = [...new Set(notes.map((note) => note.group_name).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const isNoteListView = NOTE_LIST_VIEWS.includes(view);
  const notesById = new Map(notes.map((note) => [note.id, note]));
  notesRef.current = notes;
  const selectedLockedNote = notesById.get(selection?.note.id);
  const selectedLocked = isNoteLocked(selectedLockedNote);
  const listedNotes = sortNotes(view === 'Pinned' ? pinnedNotes : notes, noteSort, view !== 'Pinned');
  // Searching from a note list narrows the list in place instead of opening a results page.
  const searchingNoteList = Boolean(query) && isNoteListView;
  const matchingNoteIds = new Set(matchingNotes.map((note) => note.id));
  const visibleNotes = searchingNoteList ? listedNotes.filter((note) => matchingNoteIds.has(note.id)) : listedNotes;
  const firstVisibleNote = visibleNotes[0];
  const selectedNote = notesById.get(selection?.note.id) || selection?.note;
  const selectedEditor = activeEditor && activeEditor.key === selection?.key ? activeEditor.editor : null;

  // Wait for the lists to load, so a remembered list is not dropped before it appears.
  useEffect(() => {
    if (hasLoaded && !reminderLists.some((list) => list.id === selectedListId)) {
      setSelectedListId(reminderLists[0]?.id ?? null);
    }
  }, [hasLoaded, reminderLists, selectedListId, setSelectedListId]);

  useEffect(() => {
    if (isNoteListView && !selection && firstVisibleNote) {
      setSelection({ note: firstVisibleNote, key: ++selectionCounter.current });
    }
  }, [isNoteListView, selection, firstVisibleNote]);

  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const selectedReminders = reminders.filter((item) => reminderDate(item) && localDate(reminderDate(item)) === selectedDate);
  const changeMonth = (offset) => {
    const next = new Date(month.getFullYear(), month.getMonth() + offset, 1);
    setMonth(next);
    setSelectedDate(localDate(next));
  };
  const activeMainView = Object.keys(SUB_VIEWS).find((main) =>
    SUB_VIEWS[main].includes(view)) || view;
  // Searching from the Reminders tab shows results in the reminders workspace.
  const searchingReminders = Boolean(query) && activeMainView === 'Reminders';
  const reminderResultCount = searchingReminders
    ? reminders.filter((item) => matchesReminderSearch(item, query, reminderLists)).length : 0;
  const isTrash = view === 'Notes Trash' || view === 'Reminders Trash';
  const trashItems = view === 'Notes Trash'
    ? trashNotes.map((item) => ({ ...item, type: 'note' }))
    : [...trashReminders.map((item) => ({ ...item, type: 'reminder' })),
      ...trashReminderLists.map((item) => ({ ...item, type: 'list', title: item.name }))];

  // Counts on the main tabs: reminders overdue or due today, and habits still to do today.
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const today = localDate(now);
  const tabCounts = {
    Reminders: reminders.filter((item) => !item.is_completed && reminderDate(item) && reminderDate(item) < endOfToday).length,
    Habits: badgeHabits.filter((habit) => !habit.is_archived && Array.isArray(habit.completed_dates) && habit.start_date
      && isHabitDue(habit, today) && !habit.completed_dates.includes(today)).length,
  };
  const tabCountText = {
    Reminders: (count) => `${count} ${count === 1 ? 'reminder' : 'reminders'} overdue or due today`,
    Habits: (count) => `${count} ${count === 1 ? 'habit' : 'habits'} left to do today`,
  };

  return <div className="page-content notes-reminders-container">
    <h1 className="visually-hidden">Notes, Reminders, Habits</h1>
    <div className="nr-navigation">
      <nav className="section-tabs nr-nav" aria-label="Notes and reminders navigation">
        {MAIN_VIEWS.map((item) => {
          const count = tabCounts[item] || 0;
          const describedBy = [activeMainView === item && 'nr-view-description', count > 0 && `nr-tab-count-${item}`]
            .filter(Boolean).join(' ');
          return <button key={item} type="button" aria-current={activeMainView === item ? 'page' : undefined}
            aria-describedby={describedBy || undefined}
            className={activeMainView === item ? 'active' : ''} onClick={() => switchView(item === 'Habits' ? SUB_VIEWS.Habits[0] : item)}>
            {item}{count > 0 && <span className="nr-tab-badge" aria-hidden="true">{count}</span>}
          </button>;
        })}
        {MAIN_VIEWS.filter((item) => tabCounts[item] > 0).map((item) =>
          <span key={item} id={`nr-tab-count-${item}`} className="visually-hidden">{tabCountText[item](tabCounts[item])}</span>)}
      </nav>
      <p id="nr-view-description" className="visually-hidden">{MAIN_VIEW_DESCRIPTIONS[activeMainView]}</p>
      {SUB_VIEWS[activeMainView] && <nav className="nr-subnav" aria-label={`${activeMainView} sections`}>
        {SUB_VIEWS[activeMainView].map((item) => <button key={item} type="button" aria-current={view === item ? 'page' : undefined}
          className={view === item ? 'nr-subnav-active' : ''} onClick={() => switchView(item)}>{item.endsWith(' Trash') ? 'Trash' : item}</button>)}
      </nav>}
    </div>
    <div className="members-panel nr-search-panel" hidden={activeMainView === 'Habits'}>
      <div className="member-toolbar nr-search-toolbar">
        <label className="search-box">
          <span className="search-icon" aria-hidden="true">⌕</span>
          <input type="search" aria-label="Search notes and reminders" placeholder={isNoteListView ? 'Search notes...' : activeMainView === 'Reminders' ? 'Search reminders...' : 'Search notes and reminders...'} value={search} disabled={!hasLoaded}
            onChange={(event) => setSearch(event.target.value)} />
        </label>
        <div className="nr-search-actions">
          {query && hasLoaded && !loading && (() => {
            const count = searchingNoteList ? visibleNotes.length : searchingReminders ? reminderResultCount
              : matchingNotes.length + matchingReminders.length + matchingLists.length;
            return <span className="member-count">{count} {count === 1 ? 'result' : 'results'}</span>;
          })()}
          {activeMainView !== 'Reminders' && !isTrash && <button type="button" className="primary-button" disabled={!hasLoaded || loading || switchingNote} onClick={async () => {
            if (activeMainView === 'Notes' && (!query || isNoteListView)) {
              if (await changeSelection({})) { setView('Notes'); setSearch(''); setMetadataEdit('title'); }
            } else {
              openNoteDialog({});
            }
          }}>+ New Note</button>}
          {activeMainView === 'Reminders' && notificationPermission === 'default' && <button type="button" className="secondary-button"
            onClick={enableNotifications}>Turn on reminder notifications</button>}
          {activeMainView === 'Reminders' && notificationPermission === 'denied' && <span className="nr-help">
            Browser notifications are blocked for reminders.{' '}
            {!readNotificationSettings().inApp && 'Turn on in-app alerts in Notification settings.'}</span>}
          {activeMainView === 'Reminders' && <button type="button" className="secondary-button"
            onClick={() => setNotificationSettingsOpen(true)}>Notification settings</button>}
          {activeMainView === 'Reminders' && !isTrash && view !== 'Reminder Calendar' && <button type="button" className="primary-button" disabled={!hasLoaded || loading || busy}
            onClick={() => setListEditor({})}>+ New Reminder List</button>}
        </div>
      </div>
    </div>
    {error && <p className="nr-error" role="alert">{error}</p>}
    {loadError && <div className="nr-load-error" role="alert">
      <span>{loadError}{hasLoaded && ' Displayed data may be out of date.'}</span>
      <button type="button" className="secondary-button" disabled={refreshing} onClick={retryLoading}>
        {refreshing ? 'Retrying…' : 'Retry loading'}
      </button>
    </div>}
    {activeMainView === 'Habits' ? <HabitTracker view={view} onHabitsChange={setBadgeHabits} /> : loading ? <p className="nr-empty">Loading notes and reminders...</p> : !hasLoaded ? null : query && !searchingNoteList && !searchingReminders ? <>
      {section('Notes', matchingNotes, noteList, 'No matching notes.')}
      {section('Reminders', matchingReminders, reminderList, 'No matching reminders.')}
      {section('Reminder lists', matchingLists, (lists, empty) => lists.length
        ? <div className="nr-list">{lists.map((list) => <button type="button" className="nr-search-list"
          key={list.id} onClick={async () => {
            if (inlineEditor.current && !(await inlineEditor.current.flush())) return;
            setSelectedListId(list.id);
            setView('Reminders');
            setSearch('');
          }}><strong>{list.name}</strong></button>)}</div>
        : <p className="nr-empty">{empty}</p>, 'No matching reminder lists.')}
    </> : isNoteListView || view === 'Reminders' || searchingReminders ? null
      : view === 'Reminder Calendar' ? <div className="nr-calendar-layout">
        <section className="members-panel nr-calendar">
          <div className="nr-calendar-header"><button type="button" aria-label="Previous month" onClick={() => changeMonth(-1)}>‹</button>
            <h2>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
            <button type="button" aria-label="Next month" onClick={() => changeMonth(1)}>›</button></div>
          <div className="nr-calendar-grid">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <span className="nr-weekday" key={day}>{day}</span>)}
            {Array.from({ length: firstDay }, (_, index) => <span key={`blank-${index}`} />)}
            {Array.from({ length: daysInMonth }, (_, index) => {
              const dateValue = localDate(new Date(month.getFullYear(), month.getMonth(), index + 1));
              const count = reminders.filter((item) => reminderDate(item) && localDate(reminderDate(item)) === dateValue).length;
              return <button type="button" key={dateValue} aria-label={`${formatDay(dateValue)}${count ? `, ${count} reminders` : ''}`}
                aria-pressed={selectedDate === dateValue} className={selectedDate === dateValue ? 'nr-date-selected' : ''}
                onClick={() => setSelectedDate(dateValue)}><span>{index + 1}</span>{count > 0 && <small>{count}</small>}</button>;
            })}
          </div>
        </section>
        <section className="members-panel nr-section"><div className="panel-heading"><h2>{formatDay(selectedDate)}</h2></div>
          {reminderList(selectedReminders, 'No reminders on this date.', true)}</section>
      </div> : <section className="members-panel nr-section"><div className="panel-heading"><h2>Trash</h2></div>
        <p className="nr-help">Restore an item or permanently delete it.</p>
        {!trashItems.length ? <p className="nr-empty">Trash is empty.</p> :
          <div className="nr-list">{trashItems.map((item) =>
            <article className="nr-reminder" key={`${item.type}-${item.id}`}><div><h3>{item.title}</h3><span className="nr-help">{item.type === 'note' ? 'Note' : item.type === 'list' ? 'Reminder list and its items' : 'Reminder'}</span></div>
              <div className="nr-actions"><button type="button" disabled={busy} onClick={() => restore(item.type, item)}>Restore</button>
                <button type="button" disabled={busy} onClick={() => permanentlyDelete(item.type, item)}>Delete permanently</button></div></article>)}</div>}
      </section>}
    <ReminderWorkspace
      hidden={!hasLoaded || loading || (query ? !searchingReminders : view !== 'Reminders')}
      search={searchingReminders ? query : ''}
      lists={reminderLists} reminders={reminders} notes={notes} selectedListId={selectedListId}
      onSelect={(listId) => { setSmartView(null); setSelectedListId(listId); setView('Reminders'); setSearch(''); }}
      smartView={smartView} onSelectSmart={(key) => { setSmartView(key); setView('Reminders'); setSearch(''); }}
      busy={busy} now={now} snoozeTime={readNotificationSettings().allDayTime}
      onSkipItem={skipReminder} onOpenNote={openLinkedNote} onTrashMany={trashManyReminders}
      onEditList={(list) => setListEditor(list)} onEditMeta={(list, field) => setListMeta({ list, field })}
      onEditItem={(item) => setReminderEditor(item)}
      onUpdateItem={updateReminder} onTrashItem={(item) => moveToTrash('reminder', item)}
      onTrashList={trashList}
      onReorderItems={(ids) => mutate(`${REMINDERS_ENDPOINT}/order`, {
        method: 'PUT', body: JSON.stringify({ ids }),
      }, 'Could not reorder reminders')}
      onAddItem={async (fields, listId) => mutate(REMINDERS_ENDPOINT, {
        method: 'POST', body: JSON.stringify({ ...fields, list_id: listId }),
      }, 'Could not add reminder')} />
    <div className={`nr-note-workspace${showNoteDetail ? ' nr-note-detail-open' : ''}`}
      hidden={!hasLoaded || loading || !isNoteListView}>
      {(!query || searchingNoteList) && <NoteSidebar heading={NOTE_LIST_HEADINGS[view] || 'Notes'} notes={visibleNotes}
        emptyMessage={searchingNoteList ? 'No matching notes.' : NOTE_LIST_EMPTY[view] || NOTE_LIST_EMPTY.Notes}
        selectedId={selection?.note.id} switching={switchingNote} busy={busy} now={now}
        sort={noteSort} onSortChange={setNoteSort}
        groupTab={noteGroupTab} onGroupTab={setNoteGroupTab}
        tagFilter={noteTagFilter} onTagFilter={setNoteTagFilter}
        onSelect={(note) => changeSelection({ ...note })} onEditMetadata={editNoteMetadata}
        onTogglePin={togglePin} onDuplicate={duplicateNote} onTrash={trashNote} onTrashMany={trashSelectedNotes}
        onCreateFromTemplate={createFromTemplate} />}
      <section className="nr-note-detail" aria-label="Note editor">
        <div className="nr-note-detail-toolbar">
            {selection && <button type="button" className="nr-note-back" onClick={async () => {
              if (!inlineEditor.current || await inlineEditor.current.flush()) setShowNoteDetail(false);
            }}>‹ Notes</button>}
            <NoteFormatting editor={selectedEditor} disabled={!selection || switchingNote || selectedLocked} />
            {selectedNote?.id && <div className="nr-actions">
              {selectedNote.is_locked && !selectedLocked && <button type="button" disabled={busy || switchingNote}
                title="Lock this note again" onClick={() => lockNotes(selectedNote.id)}>Lock now</button>}
              {selectedNote.access !== 'view' && <button type="button" disabled={busy || switchingNote}
                onClick={() => editNoteMetadata(selectedNote, 'title')}>Rename</button>}
              {selectedNote.is_owner !== false && <button type="button" disabled={busy}
                onClick={() => setNoteShare(selectedNote)}>Share</button>}
              {selectedNote.access !== 'view' && <button type="button" disabled={busy}
                onClick={() => trashNote(selectedNote)}>Trash</button>}
              <NoteMoreMenu note={selectedNote} disabled={busy || switchingNote} locked={selectedLocked}
                onLock={() => openLockDialog('set', selectedNote)}
                onChangePassword={() => openLockDialog('change', selectedNote)}
                onRemoveLock={() => openLockDialog('remove', selectedNote)}
                onTogglePin={() => togglePin(selectedNote)}
                onDuplicate={() => duplicateNote(selectedNote)}
                onCopy={() => copyNote(selectedNote)}
                onExport={() => exportNote(selectedNote)}
                onSend={typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? () => sendNote(selectedNote) : null}
                onRemind={() => remindAboutNote(selectedNote)}
                onEditGroup={() => editNoteMetadata(selectedNote, 'groupName')}
                onEditTags={() => editNoteMetadata(selectedNote, 'tags')} />
            </div>}
        </div>
        {selectedNote?.id && <NoteInfoBar note={selectedNote} editor={selectedEditor}
          reminders={reminders.filter((item) => item.note_id === selectedNote.id && !item.is_completed)}
          onOpenReminder={(item) => setReminderEditor({ ...item })}
          onEditTags={() => editNoteMetadata(selectedNote, 'tags')} />}
        {selection && selectedLocked ? <NoteLockScreen key={selectedNote.id} note={selectedNote}
          onUnlock={(password) => unlockNote(selectedNote, password)}
          onRecover={(recoveryKey) => recoverNote(selectedNote, recoveryKey)} />
        : selection ? <>
          <fieldset className="nr-note-editor-fields" disabled={switchingNote}>
            <NoteEditor key={selection.key} ref={inlineEditor} inline disabled={switchingNote} note={selection.note} groupNames={groupNames}
              visible={!loading && isNoteListView}
              editorKey={selection.key} onEditorReady={setActiveEditor} metadataEdit={metadataEdit}
              onEditTitle={() => setMetadataEdit('title')}
              onCloseMetadata={() => setMetadataEdit(null)}
              onSave={saveNote} onRefresh={loadNotes} onPersisted={(id) => setSelection((current) =>
                current?.key === selection.key ? { ...current, note: { ...current.note, id } } : current)} />
          </fieldset>
        </> : <p className="nr-note-detail-empty">Choose a note to read and edit it.</p>}
      </section>
    </div>
    {noteEditor && <NoteEditor ref={dialogEditor} disabled={switchingNote} note={noteEditor} groupNames={groupNames} onSave={saveNote} onRefresh={loadNotes} onClose={() => setNoteEditor(null)} />}
    {listMeta && <GroupTagsDialog item={listMeta.list} field={listMeta.field}
      groupNames={[...new Set(reminderLists.map((list) => list.group_name).filter(Boolean))].sort((a, b) => a.localeCompare(b))}
      busy={busy} error={error} onClose={() => setListMeta(null)}
      onSave={async (changes) => {
        if (await mutate(`${REMINDER_LISTS_ENDPOINT}/${listMeta.list.id}`, {
          method: 'PUT', body: JSON.stringify(changes),
        }, 'Could not update reminder list')) setListMeta(null);
      }} />}
    {reminderEditor && <ReminderEditor reminder={reminderEditor} lists={reminderLists.filter((list) => list.access !== 'view')}
      notes={notes} now={now} busy={busy} error={error} onSave={saveReminder} onOpenNote={openLinkedNote}
      onClose={() => setReminderEditor(null)} />}
    {notificationSettingsOpen && <NotificationSettingsDialog onClose={() => setNotificationSettingsOpen(false)}
      onPermissionChange={setNotificationPermission} />}
    {newRecoveryKey && <RecoveryKeyDialog noteTitle={newRecoveryKey.noteTitle} recoveryKey={newRecoveryKey.recoveryKey}
      onClose={() => setNewRecoveryKey(null)} />}
    {lockDialog && <NoteLockDialog mode={lockDialog.mode} note={lockDialog.note} busy={lockBusy}
      onSubmit={(values) => submitLock(lockDialog.mode, lockDialog.note, values)}
      onClose={() => setLockDialog(null)} />}
    {noteShare && <ShareDialog module="note" itemType="item" item={noteShare}
      title={`Share ${noteShare.title}`} onClose={() => { setNoteShare(null); refreshAfterChange(); }} />}
    {listEditor && <ReminderListEditor list={listEditor} busy={busy} error={error} onSave={saveReminderList} onClose={() => setListEditor(null)} />}
    {undo && <UndoToast key={undo.id} message={undo.message} onUndo={undo.action} onDismiss={() => setUndo(null)} />}
  </div>;
});

export default NotesReminders;
