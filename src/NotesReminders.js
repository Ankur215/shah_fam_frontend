import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import HabitTracker from './HabitTracker';
import Notebook from './Notebook';
import { loadNotebookReminders } from './notebookApi';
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
import { NotificationButtons, ReminderEditor } from './ReminderEditor';
import EmptyState from './EmptyState';
import SearchToolbar from './SearchToolbar';
import { describeRepeat, dueLabel, matchesReminderSearch } from './reminderDates';
import { readNotificationSettings } from './reminderNotifications';
import ShareDialog from './Sharing';
import UndoToast from './UndoToast';
import usePersistentState from './persistentState';
import { apiJson } from './api';
import { localDateString as localDate } from './dates';
import { daySummary } from './habits';
import useNotesRemindersData, {
  HABIT_VACATIONS_ENDPOINT,
  HABITS_ENDPOINT,
  NOTES_ENDPOINT,
  REMINDER_LISTS_ENDPOINT,
  REMINDERS_ENDPOINT,
} from './notesRemindersData';
import { notePreview } from './noteDocument';
import {
  NOTE_SORTS, duplicateTitle, exportFileName, noteExportText, sortNotes,
} from './noteActions';
import './NotesReminders.css';
import {
  ActionIconButton, AddIcon, CalendarIcon, ListIcon, PlaneIcon, StarIcon, TabIcon, TrashIcon, TrendIcon,
} from './icons';
import { REMINDERS_ICON_COLOR } from './sections';
import { FIRST_MAIN_VIEW, MAIN_VIEWS, notesAndRemindersOn, plannerTabOn } from './plannerTabs';
import useConfirm from './useConfirm';

// Unlocked notes lock again after this long without being opened or edited.
const NOTE_AUTO_LOCK_MS = 10 * 60000;


// One-line definition shown under the tabs so the three sections are easy to tell apart.
const MAIN_VIEW_DESCRIPTIONS = {
  Notebook: 'Notebooks are made of sections that fold: text to keep, and reminders with due dates and repeats.',
  Notes: 'Notes are for writing things down to keep: ideas, recipes, plans, and family information.',
  Reminders: 'Reminders are tasks to get done, organized into lists, with optional due dates and repeats.',
  Habits: 'Habits are routines you want to keep up, checked off day by day to build streaks.',
};

// Tab icons match the section colors used across the app. The glyph is drawn
// with CSS (data-icon), so it never becomes part of the tab's text.
const MAIN_VIEW_ICONS = {
  Notebook: { icon: '❏', color: 'indigo' },
  Notes: { icon: '✎', color: 'blue' },
  Reminders: { icon: '◷', color: REMINDERS_ICON_COLOR },
  Habits: { icon: '✓', color: 'green' },
};

const SUB_VIEWS = {
  Notes: ['Notes', 'Starred', 'Notes Trash'],
  Reminders: ['Reminders', 'Reminder Calendar', 'Reminders Trash'],
  Habits: ['Today', 'All Habits', 'Insights', 'Vacations', 'Habits Trash'],
};

// Icons for each page's own tabs, like the other sections' tab bars.
const SUB_VIEW_ICONS = {
  Notes: ['✎', 'blue'], Starred: [StarIcon, 'amber'], 'Notes Trash': [TrashIcon, 'gray'],
  Reminders: ['◷', REMINDERS_ICON_COLOR], 'Reminder Calendar': [CalendarIcon, 'teal'], 'Reminders Trash': [TrashIcon, 'gray'],
  Today: ['✓', 'green'], 'All Habits': [ListIcon, 'blue'], Insights: [TrendIcon, 'teal'], Vacations: [PlaneIcon, 'indigo'],
  'Habits Trash': [TrashIcon, 'gray'],
};

// Sub-views that show the note list beside the editor.
const NOTE_LIST_VIEWS = ['Notes', 'Starred'];
const NOTE_LIST_HEADINGS = { Notes: 'Notes', Starred: 'Starred notes' };
const NOTE_LIST_EMPTY = {
  Notes: 'No notes yet. Create one to get started!',
  Starred: 'Star a note to keep it close.',
};

// The main tab a tab belongs to: 'Starred' is part of Notes, for example.
function mainViewOf(view) {
  return Object.keys(SUB_VIEWS).find((main) => SUB_VIEWS[main].includes(view)) || view;
}

// The tab to open for a requested one; a tab that is switched off (plannerTabs.js) opens the first tab.
function openableView(view) {
  return view && plannerTabOn(mainViewOf(view)) ? view : FIRST_MAIN_VIEW;
}

function matchesSearch(values, search) {
  return values.some((value) => String(value || '').toLowerCase().includes(search));
}

// startView opens a particular tab ('Notebook', 'Notes', 'Reminders' or 'Habits'), as the
// Today page and search do; onMainViewChange reports the tab shown, so the
// breadcrumb can name it.
const NotesReminders = forwardRef(function NotesReminders({
  startOnFirstTab = false, startView = null, onMainViewChange, searchRequest = null, createRequest = null,
}, ref) {
  const [confirm, confirmDialog] = useConfirm();
  const [view, setView] = usePersistentState('notes.view', startView === 'Habits' ? SUB_VIEWS.Habits[0] : openableView(startView || 'Notes'),
    (value) => (MAIN_VIEWS.includes(value) || Object.values(SUB_VIEWS).some((views) => views.includes(value)))
      && plannerTabOn(mainViewOf(value)),
    startOnFirstTab || Boolean(startView));
  const {
    notes,
    reminders,
    reminderLists,
    trashReminderLists,
    trashNotes,
    trashReminders,
    loading,
    hasLoaded,
    refreshing,
    loadError,
    loadNotes,
    retryLoading,
    refreshAfterChange,
  } = useNotesRemindersData(notesAndRemindersOn());
  const [selectedListId, setSelectedListId] = usePersistentState('reminders.selectedListId', null,
    (value) => value === null || Number.isInteger(value));
  // A smart list (Today, Scheduled, ...) shown instead of the selected list, or null.
  const [smartView, setSmartView] = usePersistentState('reminders.smartView', null, isSmartViewKey);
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
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [selection, setSelection] = useState(null);
  const [showNoteDetail, setShowNoteDetail] = useState(false);
  const [switchingNote, setSwitchingNote] = useState(false);
  const [activeEditor, setActiveEditor] = useState(null);
  const [metadataEdit, setMetadataEdit] = useState(null);
  const inlineEditor = useRef(null);
  const selectionCounter = useRef(0);
  const switching = useRef(false);
  const [reminderEditor, setReminderEditor] = useState(null);
  const [listMeta, setListMeta] = useState(null);
  const [search, setSearch] = useState('');
  // Ticks every minute so overdue labels and tab counts stay current.
  const [now, setNow] = useState(() => new Date());
  // Habits for the Habits tab count; HabitTracker keeps them current once opened.
  const [badgeHabits, setBadgeHabits] = useState([]);
  const [badgeVacations, setBadgeVacations] = useState([]);
  const [badgeNotebookReminders, setBadgeNotebookReminders] = useState([]);
  // The Habits view reports changes so the tab count stays current.
  const updateHabitBadge = useCallback((habits, vacations) => {
    setBadgeHabits(habits);
    if (Array.isArray(vacations)) setBadgeVacations(vacations);
  }, []);
  const [undo, setUndo] = useState(null);
  const undoCounter = useRef(0);
  const [selectedDate, setSelectedDate] = useState(localDate());
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  useImperativeHandle(ref, () => ({
    openFirstTab: () => switchView(FIRST_MAIN_VIEW),
    openMainView: (main) => switchView(main === 'Habits' ? SUB_VIEWS.Habits[0] : openableView(main)),
    async flush() {
      if (switching.current) return false;
      switching.current = true;
      setSwitchingNote(true);
      try {
        return !inlineEditor.current || await inlineEditor.current.flush();
      } finally {
        switching.current = false;
        setSwitchingNote(false);
      }
    },
  }));

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  // Unlocked notes lock again after a while without use. Only the minute
  // tick should trigger the check; lockNotes is rebuilt on every render.
  useEffect(() => {
    if (unlockedNotes.current.size && now - lastLockActivity.current > NOTE_AUTO_LOCK_MS) lockNotes();
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  // The counts on the Habits and Notebook tabs are extra: without them the
  // tabs still work, so a failure is only logged.
  useEffect(() => {
    let active = true;
    const logBadgeError = (error) => console.error('Could not load a tab count.', error);
    apiJson(HABITS_ENDPOINT).then((habits) => {
      if (active && Array.isArray(habits)) setBadgeHabits(habits);
    }).catch(logBadgeError);
    loadNotebookReminders().then((reminders) => {
      if (active && Array.isArray(reminders)) setBadgeNotebookReminders(reminders);
    }).catch(logBadgeError);
    // Vacation days excuse every habit, so they do not count as left to do.
    apiJson(HABIT_VACATIONS_ENDPOINT).then((vacations) => {
      if (active && Array.isArray(vacations)) setBadgeVacations(vacations);
    }).catch(logBadgeError);
    return () => { active = false; };
  }, []);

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

  async function editNoteMetadata(note, field) {
    if (await changeSelection({ ...note })) setMetadataEdit(field);
  }

  async function switchView(nextView) {
    if (switching.current) return false;
    switching.current = true;
    setSwitchingNote(true);
    try {
      if (inlineEditor.current && !(await inlineEditor.current.flush())) return false;
      if (nextView === 'Starred' && selection &&
          !notes.find((note) => note.id === selection.note.id)?.is_pinned) {
        setSelection(null);
        setShowNoteDetail(false);
      }
      setView(nextView);
      setSearch('');
      return true;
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

  function toggleStar(note) {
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

  async function permanentlyDelete(type, item) {
    const contents = type === 'list' ? ' and all its items' : '';
    if (!(await confirm({ title: `Permanently delete "${item.title}"${contents}?`, message: 'This cannot be undone.',
      confirmLabel: 'Delete forever' }))) return;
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
      const previousListId = item.list_id;
      const target = reminderLists.find((list) => list.id === changes.list_id);
      if (previousListId) {
        offerUndo(`Moved “${item.title}” to ${target?.name || 'another list'}.`,
          () => putReminder(item, { list_id: previousListId }));
      }
    }
    return true;
  }

  // Adds a reminder and returns its id (false if it could not be saved).
  async function addReminder(fields, listId) {
    setBusy(true);
    setError('');
    try {
      const created = await apiJson(REMINDERS_ENDPOINT, {
        method: 'POST', body: JSON.stringify({ ...fields, list_id: listId }),
      });
      await refreshAfterChange();
      return created?.id ?? true;
    } catch (err) {
      setError(`Could not add reminder: ${err.message}`);
      return false;
    } finally {
      setBusy(false);
    }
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


  const query = search.trim().toLowerCase();
  const matchingNotes = notes.filter((note) => matchesSearch([
    note.title, note.is_locked ? '' : notePreview(note.content), note.group_name,
    ...(note.tags || []), ...(note.tags || []).map((tag) => `#${tag}`),
  ], query));
  const starredNotes = notes.filter((note) => note.is_pinned);

  // The Reminder Calendar's day list: read-only, completed reminders last.
  const calendarList = (items, empty) => items.length
    ? <div className="nr-list">{[...items].sort((a, b) => Number(a.is_completed) - Number(b.is_completed)).map((item) => {
      const overdue = isReminderOverdue(item, now);
      const dueDay = item.due_date === localDate(now) ? 'today' : formatDay(item.due_date);
      return <article className={`nr-reminder${overdue ? ' nr-reminder-overdue' : ''}`} key={item.id}>
        <div className="nr-reminder-main">
          <span className="nr-check nr-check-placeholder" aria-hidden="true">{item.is_completed ? '✓' : ''}</span>
          <div><h3>{item.title}</h3>{item.description && <p>{item.description}</p>}
            <div className="nr-meta">
              {item.is_completed && <span>Completed</span>}
              {overdue && <span className="nr-overdue">Overdue</span>}
              <span>{item.snoozed_until ? `Snoozed until ${reminderDate(item).toLocaleString()}` : `Due ${dueDay}${item.due_time ? ` · ${item.due_time.slice(0, 5)}` : ''}`}</span>
              {item.priority && item.priority !== 'None' && <span className={`nr-priority nr-priority-${item.priority.toLowerCase()}`}>{item.priority}</span>}
              {item.recurrence && <span>{describeRepeat(item)}</span>}
              {item.is_flagged && <span>Flagged</span>}
            </div>
          </div>
        </div>
      </article>;
    })}</div> : <EmptyState icon="◷" color={REMINDERS_ICON_COLOR} title={empty} compact />;

  const groupNames = [...new Set(notes.map((note) => note.group_name).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const isNoteListView = NOTE_LIST_VIEWS.includes(view);
  const notesById = new Map(notes.map((note) => [note.id, note]));
  notesRef.current = notes;
  const selectedLockedNote = notesById.get(selection?.note.id);
  const selectedLocked = isNoteLocked(selectedLockedNote);
  const listedNotes = sortNotes(view === 'Starred' ? starredNotes : notes, noteSort, view !== 'Starred');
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
  // Searching in the Reminder Calendar narrows the calendar itself to matching reminders.
  const searchingCalendar = Boolean(query) && view === 'Reminder Calendar';
  const calendarReminders = reminders.filter((item) => reminderDate(item)
    && (!searchingCalendar || matchesReminderSearch(item, query, reminderLists)));
  const selectedReminders = calendarReminders.filter((item) => localDate(reminderDate(item)) === selectedDate);
  const changeMonth = (offset) => {
    const next = new Date(month.getFullYear(), month.getMonth() + offset, 1);
    setMonth(next);
    setSelectedDate(localDate(next));
  };
  const activeMainView = mainViewOf(view);
  const shownMainViews = MAIN_VIEWS.filter(plannerTabOn);
  useEffect(() => { onMainViewChange?.(activeMainView); }, [activeMainView, onMainViewChange]);
  // Opened from the search across sections: that tab, with its search filled in.
  useEffect(() => {
    if (!searchRequest) return;
    const main = searchRequest.view;
    switchView(main === 'Habits' ? (searchRequest.habitInTrash ? 'Habits Trash' : 'All Habits') : main).then((switched) => {
      if (switched && main !== 'Habits') setSearch(searchRequest.query);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchRequest]);
  // Quick Add: once loaded, start a new notebook or note (as their buttons do)
  // or jump to the new-reminder line. Each request is handled once. Notebook
  // remounts when its tab is left, so it clears its request when it starts.
  const handledCreate = useRef(null);
  const [focusNewReminderAt, setFocusNewReminderAt] = useState(null);
  const [notebookCreateRequest, setNotebookCreateRequest] = useState(null);
  useEffect(() => {
    // The Notebook loads its own data; only notes and the Reminders tab wait for
    // theirs (which never load while those tabs are off).
    const forNotebook = createRequest?.kind === 'notebook'
      || (createRequest?.kind === 'reminder' && !plannerTabOn('Reminders'));
    if (!createRequest || (!hasLoaded && !forNotebook) || handledCreate.current === createRequest.at) return;
    handledCreate.current = createRequest.at;
    if (forNotebook) {
      switchView('Notebook').then((switched) => { if (switched) setNotebookCreateRequest(createRequest); });
    } else if (createRequest.kind === 'note') {
      changeSelection({}).then((changed) => {
        if (changed) { setView('Notes'); setSearch(''); setMetadataEdit('title'); }
      });
    } else {
      switchView('Reminders').then((switched) => { if (switched) setFocusNewReminderAt(createRequest.at); });
    }
    // Runs for a new request or when loading finishes; the helpers it calls
    // change every render and would repeat it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createRequest, hasLoaded]);
  const isTrash = view === 'Notes Trash' || view === 'Reminders Trash';
  // Searching from the Reminders tab shows results in the reminders workspace.
  const searchingReminders = Boolean(query) && activeMainView === 'Reminders' && !isTrash && view !== 'Reminder Calendar';
  const reminderResultCount = searchingReminders
    ? reminders.filter((item) => matchesReminderSearch(item, query, reminderLists)).length : 0;
  const trashItems = view === 'Notes Trash'
    ? trashNotes.map((item) => ({ ...item, type: 'note' }))
    : [...trashReminders.map((item) => ({ ...item, type: 'reminder' })),
      ...trashReminderLists.map((item) => ({ ...item, type: 'list', title: item.name }))];
  // Searching in a Trash view looks only through that Trash (a locked note by title only).
  const shownTrash = isTrash && query ? trashItems.filter((item) => matchesSearch([
    item.title, item.group_name, ...(item.tags || []), ...(item.tags || []).map((tag) => `#${tag}`),
    item.type === 'note' ? (item.is_locked ? '' : notePreview(item.content)) : item.description,
  ], query)) : trashItems;

  // Counts on the main tabs: reminders (in notebooks or lists) overdue or due
  // today, and habits still to do today.
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const today = localDate(now);
  const dueNow = (items) => items.filter((item) => !item.is_completed && reminderDate(item) && reminderDate(item) < endOfToday).length;
  const tabCounts = {
    Notebook: dueNow(badgeNotebookReminders),
    Reminders: dueNow(reminders),
    // Same rule as the Today view: scheduled, not paused, not on vacation, not done.
    Habits: (({ due, done }) => due - done)(daySummary(
      badgeHabits.filter((habit) => Array.isArray(habit.completed_dates) && habit.start_date),
      today, today, badgeVacations,
    )),
  };
  const tabCountText = {
    Notebook: (count) => `${count} ${count === 1 ? 'reminder' : 'reminders'} in notebooks overdue or due today`,
    Reminders: (count) => `${count} ${count === 1 ? 'reminder' : 'reminders'} overdue or due today`,
    Habits: (count) => `${count} ${count === 1 ? 'habit' : 'habits'} left to do today`,
  };

  return <div className="page-content notes-reminders-container">
    <h1 className="visually-hidden">Daily Planner</h1>
    <div className="nr-navigation">
      {/* The Daily Planner's one sidebar entry opens here; these tabs switch
          between Notes, Reminders and Habits. */}
      <nav className="section-tabs nr-nav nr-main-tabs" aria-label="Notes and reminders navigation">
        {shownMainViews.map((item) => {
          const count = tabCounts[item] || 0;
          const describedBy = [activeMainView === item && 'nr-view-description', count > 0 && `nr-tab-count-${item}`]
            .filter(Boolean).join(' ');
          return <button key={item} type="button" aria-current={activeMainView === item ? 'page' : undefined}
            aria-describedby={describedBy || undefined}
            className={activeMainView === item ? 'active' : ''} onClick={() => switchView(item === 'Habits' ? SUB_VIEWS.Habits[0] : item)}>
            <span className={`nr-tab-icon icon-badge icon-badge-${MAIN_VIEW_ICONS[item].color}`} data-icon={MAIN_VIEW_ICONS[item].icon} aria-hidden="true" />
            {item}{count > 0 && <span className="nr-tab-badge" aria-hidden="true">{count}</span>}
          </button>;
        })}
        {shownMainViews.filter((item) => tabCounts[item] > 0).map((item) =>
          <span key={item} id={`nr-tab-count-${item}`} className="visually-hidden">{tabCountText[item](tabCounts[item])}</span>)}
      </nav>
      <p id="nr-view-description" className="visually-hidden">{MAIN_VIEW_DESCRIPTIONS[activeMainView]}</p>
      {SUB_VIEWS[activeMainView] && <nav className="section-tabs section-subtabs nr-subtabs" aria-label={`${activeMainView} sections`}>
        {SUB_VIEWS[activeMainView].map((item) => <button key={item} type="button" aria-current={view === item ? 'page' : undefined}
          className={view === item ? 'active' : ''} onClick={() => switchView(item)}>
          {SUB_VIEW_ICONS[item] && (typeof SUB_VIEW_ICONS[item][0] === 'string'
            ? <TabIcon glyph={SUB_VIEW_ICONS[item][0]} color={SUB_VIEW_ICONS[item][1]} />
            : <TabIcon icon={SUB_VIEW_ICONS[item][0]} color={SUB_VIEW_ICONS[item][1]} />)}
          {item === 'Notes' ? 'All notes' : item.endsWith(' Trash') ? 'Trash' : item}</button>)}
      </nav>}
    </div>
    <SearchToolbar hidden={activeMainView === 'Habits' || activeMainView === 'Notebook'} label="Search notes and reminders"
      placeholder={view === 'Notes Trash' ? 'Search notes in Trash...' : view === 'Reminders Trash' ? 'Search reminders in Trash...'
        : view === 'Reminder Calendar' ? 'Search the calendar...' : activeMainView === 'Reminders' ? 'Search reminders...' : 'Search notes...'}
      value={search} disabled={!hasLoaded} onChange={setSearch}
      resultCount={query && hasLoaded && !loading ? (isTrash ? shownTrash.length : searchingCalendar ? calendarReminders.length
        : searchingReminders ? reminderResultCount : visibleNotes.length) : null}>
      {activeMainView !== 'Reminders' && !isTrash && <button type="button" className="primary-button" disabled={!hasLoaded || loading || switchingNote} onClick={async () => {
        if (await changeSelection({})) { setView('Notes'); setSearch(''); setMetadataEdit('title'); }
      }} title="New note"><AddIcon /><span className="button-label">Note</span></button>}
      {activeMainView === 'Reminders' && <NotificationButtons turnOnLabel="Turn on reminder notifications" />}
      {activeMainView === 'Reminders' && !isTrash && view !== 'Reminder Calendar' && <button type="button" className="primary-button" disabled={!hasLoaded || loading || busy}
        onClick={() => setListEditor({})} title="New reminder list"><AddIcon /><span className="button-label">Reminder List</span></button>}
    </SearchToolbar>
    {error && <p className="form-error" role="alert">{error}</p>}
    {loadError && ['Notes', 'Reminders'].includes(activeMainView) && <div className="nr-load-error" role="alert">
      <span>{loadError}{hasLoaded && ' Displayed data may be out of date.'}</span>
      <button type="button" className="secondary-button" disabled={refreshing} onClick={retryLoading}>
        {refreshing ? 'Retrying…' : 'Retry loading'}
      </button>
    </div>}
    {activeMainView === 'Habits' ? <HabitTracker view={view} onHabitsChange={updateHabitBadge}
      searchRequest={searchRequest?.view === 'Habits' ? searchRequest : null} />
      : activeMainView === 'Notebook' ? <Notebook searchRequest={searchRequest?.view === 'Notebook' ? searchRequest : null}
        createRequest={notebookCreateRequest} onCreateHandled={() => setNotebookCreateRequest(null)}
        onRemindersChange={setBadgeNotebookReminders} />
      : loading ? <p className="nr-empty">Loading notes and reminders...</p> : !hasLoaded ? null : isNoteListView || view === 'Reminders' || searchingReminders ? null
      : view === 'Reminder Calendar' ? <div className="nr-calendar-layout">
        <section className="content-panel nr-calendar">
          <div className="nr-calendar-header"><button type="button" aria-label="Previous month" onClick={() => changeMonth(-1)}>‹</button>
            <h2>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
            <button type="button" aria-label="Next month" onClick={() => changeMonth(1)}>›</button></div>
          <div className="nr-calendar-grid">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <span className="nr-weekday" key={day}>{day}</span>)}
            {Array.from({ length: firstDay }, (_, index) => <span key={`blank-${index}`} />)}
            {Array.from({ length: daysInMonth }, (_, index) => {
              const dateValue = localDate(new Date(month.getFullYear(), month.getMonth(), index + 1));
              const count = calendarReminders.filter((item) => localDate(reminderDate(item)) === dateValue).length;
              return <button type="button" key={dateValue} aria-label={`${formatDay(dateValue)}${count ? `, ${count} reminders` : ''}`}
                aria-pressed={selectedDate === dateValue} className={selectedDate === dateValue ? 'nr-date-selected' : ''}
                onClick={() => setSelectedDate(dateValue)}><span>{index + 1}</span>{count > 0 && <small>{count}</small>}</button>;
            })}
          </div>
        </section>
        <section className="content-panel nr-section"><div className="panel-heading"><h2>{formatDay(selectedDate)}</h2></div>
          {calendarList(selectedReminders, searchingCalendar ? 'No matching reminders on this date.' : 'No reminders on this date.')}</section>
      </div> : <section className="content-panel nr-section"><div className="panel-heading"><h2>Trash</h2></div>
        <p className="help-text">Restore an item or permanently delete it.</p>
        {!trashItems.length ? <EmptyState icon="✓" color="green" title="Trash is empty.">Deleted items stay here until you delete them permanently.</EmptyState>
          : !shownTrash.length ? <EmptyState icon="⌕" title="Nothing in Trash matches your search." /> :
          <div className="nr-list">{shownTrash.map((item) =>
            <article className="nr-reminder" key={`${item.type}-${item.id}`}><div><h3>{item.title}</h3><span className="help-text">{item.type === 'note' ? 'Note' : item.type === 'list' ? 'Reminder list and its items' : 'Reminder'}</span></div>
              <div className="nr-actions"><button type="button" disabled={busy} onClick={() => restore(item.type, item)}>Restore</button>
                <ActionIconButton action="delete" label={`Delete ${item.title} permanently`} disabled={busy}
                  onClick={() => permanentlyDelete(item.type, item)} /></div></article>)}</div>}
      </section>}
    <ReminderWorkspace
      hidden={!hasLoaded || loading || (query ? !searchingReminders : view !== 'Reminders')}
      search={searchingReminders ? query : ''}
      lists={reminderLists} reminders={reminders} selectedListId={selectedListId}
      onSelect={(listId) => { setSmartView(null); setSelectedListId(listId); setView('Reminders'); setSearch(''); }}
      smartView={smartView} onSelectSmart={(key) => { setSmartView(key); setView('Reminders'); setSearch(''); }}
      busy={busy} now={now} snoozeTime={readNotificationSettings().allDayTime} focusNewLineAt={focusNewReminderAt}
      onSkipItem={skipReminder} onTrashMany={trashManyReminders}
      onEditList={(list) => setListEditor(list)} onEditMeta={(list, field) => setListMeta({ list, field })}
      onEditItem={(item) => setReminderEditor(item)}
      onUpdateItem={updateReminder} onTrashItem={(item) => moveToTrash('reminder', item)}
      onTrashList={trashList}
      onReorderItems={(ids) => mutate(`${REMINDERS_ENDPOINT}/order`, {
        method: 'PUT', body: JSON.stringify({ ids }),
      }, 'Could not reorder reminders')}
      onAddItem={addReminder} />
    <div className={`nr-note-workspace${showNoteDetail ? ' nr-note-detail-open' : ''}`}
      hidden={!hasLoaded || loading || !isNoteListView}>
      {(!query || searchingNoteList) && <NoteSidebar heading={NOTE_LIST_HEADINGS[view] || 'Notes'} notes={visibleNotes}
        emptyMessage={searchingNoteList ? 'No matching notes.' : NOTE_LIST_EMPTY[view] || NOTE_LIST_EMPTY.Notes}
        selectedId={selection?.note.id} switching={switchingNote} busy={busy} now={now}
        sort={noteSort} onSortChange={setNoteSort}
        groupTab={noteGroupTab} onGroupTab={setNoteGroupTab}
        tagFilter={noteTagFilter} onTagFilter={setNoteTagFilter}
        onSelect={(note) => changeSelection({ ...note })}
        onToggleStar={toggleStar} onDuplicate={duplicateNote} onTrashMany={trashSelectedNotes}
        onCreateFromTemplate={createFromTemplate} />}
      <section className="nr-note-detail" aria-label="Note editor">
        {selection && <div className="nr-note-detail-toolbar">
            {selection && <button type="button" className="nr-note-back" onClick={async () => {
              if (!inlineEditor.current || await inlineEditor.current.flush()) setShowNoteDetail(false);
            }}>‹ Notes</button>}
            <NoteFormatting editor={selectedEditor} disabled={!selection || switchingNote || selectedLocked} />
            {selectedNote?.id && <div className="nr-actions">
              {selectedNote.is_locked && !selectedLocked && <button type="button" disabled={busy || switchingNote}
                title="Lock this note again" onClick={() => lockNotes(selectedNote.id)}>Lock now</button>}
              {selectedNote.access !== 'view' && <button type="button" disabled={busy || switchingNote}
                onClick={() => editNoteMetadata(selectedNote, 'title')}>Rename</button>}
              {selectedNote.is_owner !== false && <ActionIconButton action="share" label="Share note" disabled={busy}
                onClick={() => setNoteShare(selectedNote)} />}
              {selectedNote.access !== 'view' && <ActionIconButton action="delete" label="Move note to Trash" disabled={busy}
                onClick={() => trashNote(selectedNote)} />}
              <NoteMoreMenu note={selectedNote} disabled={busy || switchingNote} locked={selectedLocked}
                onLock={() => openLockDialog('set', selectedNote)}
                onChangePassword={() => openLockDialog('change', selectedNote)}
                onRemoveLock={() => openLockDialog('remove', selectedNote)}
                onCopy={() => copyNote(selectedNote)}
                onExport={() => exportNote(selectedNote)}
                onSend={typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? () => sendNote(selectedNote) : null}
                onEditGroup={() => editNoteMetadata(selectedNote, 'groupName')}
                onEditTags={() => editNoteMetadata(selectedNote, 'tags')} />
            </div>}
        </div>}
        {selectedNote?.id && <NoteInfoBar note={selectedNote} editor={selectedEditor}
          onEditTags={() => editNoteMetadata(selectedNote, 'tags')} />}
        {selection && selectedLocked ? <NoteLockScreen key={selectedNote.id} note={selectedNote}
          onUnlock={(password) => unlockNote(selectedNote, password)}
          onRecover={(recoveryKey) => recoverNote(selectedNote, recoveryKey)} />
        : selection ? <>
          <fieldset className="nr-note-editor-fields" disabled={switchingNote}>
            <NoteEditor key={selection.key} ref={inlineEditor} inline disabled={switchingNote} note={selection.note} groupNames={groupNames}
              visible={!loading && isNoteListView}
              editorKey={selection.key} onEditorReady={setActiveEditor} metadataEdit={metadataEdit}
              onCloseMetadata={() => setMetadataEdit(null)}
              onSave={saveNote} onRefresh={loadNotes} onPersisted={(id) => setSelection((current) =>
                current?.key === selection.key ? { ...current, note: { ...current.note, id } } : current)} />
          </fieldset>
        </> : <div className="nr-note-detail-empty">
          <EmptyState icon="✎" color="blue" title={notes.length ? 'Choose a note to read and edit it.' : 'Write your first note'}
            action={!notes.length && view === 'Notes' && <button type="button" className="primary-button"
              disabled={!hasLoaded || loading || switchingNote} onClick={async () => {
                if (await changeSelection({})) { setSearch(''); setMetadataEdit('title'); }
              }}><AddIcon />New note</button>}>
            {notes.length ? '' : 'Ideas, recipes, plans and family information you want to keep.'}
          </EmptyState>
        </div>}
      </section>
    </div>
    {listMeta && <GroupTagsDialog item={listMeta.list} field={listMeta.field}
      groupNames={[...new Set(reminderLists.map((list) => list.group_name).filter(Boolean))].sort((a, b) => a.localeCompare(b))}
      busy={busy} error={error} onClose={() => setListMeta(null)}
      onSave={async (changes) => {
        if (await mutate(`${REMINDER_LISTS_ENDPOINT}/${listMeta.list.id}`, {
          method: 'PUT', body: JSON.stringify(changes),
        }, 'Could not update reminder list')) setListMeta(null);
      }} />}
    {reminderEditor && <ReminderEditor reminder={reminderEditor} lists={reminderLists.filter((list) => list.access !== 'view')}
      now={now} busy={busy} error={error} onSave={saveReminder}
      onClose={() => setReminderEditor(null)} />}
    {newRecoveryKey && <RecoveryKeyDialog noteTitle={newRecoveryKey.noteTitle} recoveryKey={newRecoveryKey.recoveryKey}
      onClose={() => setNewRecoveryKey(null)} />}
    {lockDialog && <NoteLockDialog mode={lockDialog.mode} note={lockDialog.note} busy={lockBusy}
      onSubmit={(values) => submitLock(lockDialog.mode, lockDialog.note, values)}
      onClose={() => setLockDialog(null)} />}
    {noteShare && <ShareDialog module="note" itemType="item" item={noteShare}
      title={`Share ${noteShare.title}`} onClose={() => { setNoteShare(null); refreshAfterChange(); }} />}
    {listEditor && <ReminderListEditor list={listEditor} busy={busy} error={error} onSave={saveReminderList} onClose={() => setListEditor(null)} />}
    {undo && <UndoToast key={undo.id} message={undo.message} onUndo={undo.action} onDismiss={() => setUndo(null)} />}
    {confirmDialog}
  </div>;
});

export default NotesReminders;
