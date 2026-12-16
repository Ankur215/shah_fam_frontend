// The Notebook tab of the Daily Planner: notebooks, each made of sections that
// fold, some for text and some for reminders (real reminders, with due dates,
// repeats and notifications). It is separate from the Notes and Reminders
// tabs: it loads and saves only notebooks and their reminders (notebookApi.js).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import EmptyState from './EmptyState';
import MoreMenu from './MoreMenu';
import { NoteLockScreen } from './NoteLockViews';
import { NoteRemindersContext } from './NotebookReminderBlock';
import { NotebookEditor } from './NotebookEditor';
import { MoveNotebookReminderDialog, NewNotebookReminderDialog, movePlaces, reminderPlaces } from './NotebookReminderDialogs';
import NotebookRemindersView from './NotebookRemindersView';
import { NotificationButtons, ReminderEditor } from './ReminderEditor';
import SearchToolbar from './SearchToolbar';
import SwipeRow from './SwipeRow';
import UndoToast from './UndoToast';
import ShareDialog from './Sharing';
import { ActionIconButton, AddIcon, StarIcon, TabIcon, TrashIcon } from './icons';
import {
  addNotebookReminder, createNotebook, duplicateNotebook, loadNotebookData, reorderReminders, restoreNotebook, restoreReminder,
  saveNotebook, skipReminder, trashNotebook, trashReminder, updateReminder,
} from './notebookApi';
import {
  NOTEBOOK_SORTS, NOTEBOOK_TEMPLATES, newNotebookContent, reminderStatus, sortNotebooks, notebookExportText, notebookText,
} from './notebookDocument';
import { readNotificationSettings } from './reminderNotifications';
import { duplicateTitle, exportFileName, formatNoteDate } from './noteActions';
import './Notebook.css';
import usePersistentState from './persistentState';
import useConfirm from './useConfirm';
import useNotebookLocks, { hasLock } from './useNotebookLocks';

const EMPTY = { notebooks: [], reminders: [], trashNotebooks: [], trashReminders: [] };

// The tabs under Notebook: every notebook's reminders by view (Today first),
// every notebook, the starred ones, and Trash. It opens on All notebooks.
const TABS = [
  ['reminders', 'Reminders', <TabIcon glyph="◷" color="amber" />],
  ['all', 'All notebooks', <TabIcon glyph="❏" color="indigo" />],
  ['starred', 'Starred', <TabIcon icon={StarIcon} color="amber" />],
  ['trash', 'Trash', <TabIcon icon={TrashIcon} color="gray" />],
];

// A notebook row's reminders: "3 open · 1 overdue" (overdue in red, with the
// word, so it does not rely on color). Nothing when all are done.
function ReminderStatus({ open, overdue }) {
  if (!open) return null;
  return <small className="nb-reminder-status">◷ {open} open
    {overdue > 0 && <> · <span className="nr-overdue">{overdue} overdue</span></>}</small>;
}

// A locked notebook's text is encrypted, so only its title and reminders are searched.
function matches(notebook, reminders, query) {
  return [notebook.title, hasLock(notebook) ? '' : notebookText(notebook.content), ...reminders.map((item) => item.title)]
    .some((value) => String(value || '').toLowerCase().includes(query));
}

// onRemindersChange receives the notebooks' reminders whenever they load, for
// the count on the Notebook tab.
export default function Notebook({ searchRequest = null, createRequest = null, onCreateHandled = () => {}, onRemindersChange }) {
  const [confirm, confirmDialog] = useConfirm();
  const [data, setData] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState('all');
  const [selectedId, setSelectedId] = useState(null);
  // On a phone the list and the open notebook take turns (see NotesReminders.css).
  const [showDetail, setShowDetail] = useState(false);
  const [search, setSearch] = useState('');
  const [reminderEditor, setReminderEditor] = useState(null);
  const [sharing, setSharing] = useState(null);
  // The reminder being moved, and the New reminder dialog (Quick Add).
  const [moving, setMoving] = useState(null);
  const [addingReminder, setAddingReminder] = useState(false);
  const [showCompleted, setShowCompleted] = usePersistentState('notebook.showCompleted', true,
    (value) => typeof value === 'boolean');
  const pageRef = useRef(null);
  const [sort, setSort] = usePersistentState('notebook.sort', 'recent',
    (value) => NOTEBOOK_SORTS.some(([key]) => key === value));
  const [now, setNow] = useState(() => new Date());
  const [notice, setNotice] = useState(null);
  // The notebook whose row menu (Star, Duplicate) is open.
  const [menuId, setMenuId] = useState(null);
  const menuRef = useRef(null);
  const templatesRef = useRef(null);
  const editorRef = useRef(null);
  const noticeCounter = useRef(0);
  const locks = useNotebookLocks({
    now, reload: () => reload(), onNotice: (message) => showNotice(message), onError: setError,
    flushEditor: async () => !editorRef.current || editorRef.current.flush(),
  });

  const reload = useCallback(async () => {
    const next = await loadNotebookData();
    setData(next);
    return next;
  }, []);

  useEffect(() => {
    let active = true;
    loadNotebookData().then((next) => {
      if (active) setData(next);
    }).catch((err) => {
      if (active) setError(`Could not load notebooks: ${err.message}`);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!loading) onRemindersChange?.(data.reminders);
  }, [data.reminders, loading, onRemindersChange]);

  // Due and overdue labels stay current while the tab is open.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  // The row menu closes on a click outside it or on Escape.
  useEffect(() => {
    if (menuId === null) return undefined;
    const closeOutside = (event) => {
      if (!menuRef.current?.contains(event.target)) setMenuId(null);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setMenuId(null);
    };
    document.addEventListener('mousedown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [menuId]);

  // Opened from the search across sections: that search, filled in.
  useEffect(() => {
    if (searchRequest) {
      setView('all');
      setSearch(searchRequest.query || '');
    }
  }, [searchRequest]);

  // Quick Add: once the notebooks have loaded, add a notebook as the "Notebook"
  // button does, or open New reminder.
  useEffect(() => {
    if (!createRequest || loading) return;
    onCreateHandled();
    if (createRequest.kind === 'reminder') setAddingReminder(true);
    else addNotebook();
    // Runs once per request after loading; addNotebook and the callback change every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createRequest, loading]);

  // Runs a change, then reloads; shows `failure` with the reason if it fails.
  async function change(action, failure) {
    setBusy(true);
    setError('');
    try {
      const result = await action();
      await reload();
      return result ?? true;
    } catch (err) {
      setError(`${failure}: ${err.message}`);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function open(notebookId) {
    if (editorRef.current && !(await editorRef.current.flush())) return;
    setSelectedId(notebookId);
    setShowDetail(true);
  }

  // A new notebook from a template (by default a Notes and a Reminders section).
  async function addNotebook(template = NOTEBOOK_TEMPLATES[0]) {
    if (templatesRef.current) templatesRef.current.open = false;
    if (editorRef.current && !(await editorRef.current.flush())) return;
    const created = await change(() => createNotebook(template.title, newNotebookContent(template.sections)),
      'Could not create the notebook');
    if (created) {
      setView('all');
      setSearch('');
      setSelectedId(created.id);
      setShowDetail(true);
    }
  }

  // A short message; with `onUndo`, it has an Undo button.
  function showNotice(message, onUndo) {
    setNotice({ id: ++noticeCounter.current, message, onUndo });
  }

  // Saved text and title go straight into the list, without loading everything again.
  function savedLocally(notebookId, changes) {
    const updatedAt = new Date().toISOString();
    setData((current) => ({
      ...current,
      notebooks: current.notebooks.map((notebook) => (notebook.id === notebookId
        ? { ...notebook, ...changes, updated_at: updatedAt } : notebook)),
    }));
  }

  // The notebook as plain text, with any changes still being saved.
  async function exportText(notebook) {
    if (locks.isLocked(notebook)) {
      setError(`Unlock "${notebook.title}" first.`);
      return null;
    }
    if (editorRef.current && !(await editorRef.current.flush())) return null;
    const latest = (await reload()).notebooks.find((item) => item.id === notebook.id) || notebook;
    return notebookExportText(locks.readable(latest), remindersOf(notebook.id));
  }

  async function copyText(notebook) {
    const text = await exportText(notebook);
    if (text === null) return;
    try {
      await navigator.clipboard.writeText(text);
      showNotice('Copied the notebook text.');
    } catch (err) {
      console.error(err);
      setError('Could not copy the notebook: this browser did not allow access to the clipboard.');
    }
  }

  async function exportFile(notebook) {
    if (typeof URL.createObjectURL !== 'function') {
      setError('Could not export the notebook: this browser cannot save files.');
      return;
    }
    const text = await exportText(notebook);
    if (text === null) return;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = exportFileName(notebook.title);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function sendCopy(notebook) {
    const text = await exportText(notebook);
    if (text === null) return;
    try {
      await navigator.share({ title: notebook.title, text });
    } catch (err) {
      // Closing the share sheet is not an error.
      if (err?.name !== 'AbortError') setError(`Could not send the notebook: ${err.message}`);
    }
  }

  // A copy of the notebook, with copies of its open reminders, opened in the editor.
  async function duplicate(notebook) {
    if (editorRef.current && !(await editorRef.current.flush())) return;
    const latest = (await reload()).notebooks.find((item) => item.id === notebook.id) || notebook;
    const title = duplicateTitle(latest.title, data.notebooks.map((item) => item.title));
    const created = await change(() => duplicateNotebook(latest, title, remindersOf(notebook.id)),
      'Could not duplicate the notebook');
    if (created) {
      if (view === 'starred') setView('all');
      setSearch('');
      setSelectedId(created.id);
      setShowDetail(true);
    }
  }

  // Runs a row menu action and closes the menu.
  function fromMenu(action) {
    setMenuId(null);
    action();
  }

  function toggleStar(notebook) {
    return change(() => saveNotebook(notebook.id, { is_pinned: !notebook.is_pinned }), 'Could not update the notebook');
  }

  async function moveToTrash(notebook) {
    if (await change(() => trashNotebook(notebook.id), 'Could not move the notebook to Trash')) {
      // A swipe can trash a notebook that is not the open one; that one stays open.
      if (notebook.id === selected?.id) {
        setSelectedId(null);
        setShowDetail(false);
      }
      showNotice(`Moved "${notebook.title}" to Trash.`, async () => {
        if (await change(() => restoreNotebook(notebook.id), 'Could not restore the notebook')) setSelectedId(notebook.id);
      });
    }
  }

  // Moves several reminders to Trash at once ("Clear completed"), with one Undo.
  async function trashMany(items) {
    const results = await change(() => Promise.allSettled(items.map((item) => trashReminder(item.id))),
      'Could not clear the completed reminders');
    if (!results) return;
    const moved = items.filter((_, index) => results[index].status === 'fulfilled');
    const failed = results.find((result) => result.status === 'rejected');
    if (failed) {
      const count = items.length - moved.length;
      setError(`Could not move ${count} ${count === 1 ? 'reminder' : 'reminders'} to Trash: ${failed.reason.message}`);
    }
    if (moved.length) {
      showNotice(`Moved ${moved.length} completed ${moved.length === 1 ? 'reminder' : 'reminders'} to Trash.`,
        () => change(() => Promise.all(moved.map((item) => restoreReminder(item.id))), 'Could not restore the reminders'));
    }
  }

  // The dialog closes either way, so a failure shows its error on the page.
  async function moveReminder(item, place) {
    const moved = await change(() => updateReminder(item.id, { notebook_id: place.notebookId, block_id: place.blockId }),
      'Could not move the reminder');
    setMoving(null);
    if (moved) showNotice(`Moved "${item.title}" to ${notebookTitles.get(place.notebookId)}.`);
  }

  // New reminder (Quick Add): below the last open reminder of the chosen section.
  async function addFromDialog(fields, place) {
    const lastOpen = data.reminders.filter((item) => item.notebook_id === place.notebookId
      && item.block_id === place.blockId && !item.is_completed).sort((a, b) => a.sort_order - b.sort_order).at(-1);
    const added = await change(() => addNotebookReminder(place.notebookId, place.blockId,
      { ...fields, ...(lastOpen ? { after_id: lastOpen.id } : {}) }), 'Could not add the reminder');
    setAddingReminder(false);
    if (added) showNotice(`Added "${fields.title}" to ${notebookTitles.get(place.notebookId)}.`);
  }

  // "n" (outside a text field) jumps to the open notebook's first new-reminder line.
  function jumpToNewReminder(event) {
    const typing = event.target.closest('input, textarea, select, [contenteditable="true"]');
    if (event.key !== 'n' || typing || event.metaKey || event.ctrlKey || event.altKey) return;
    const line = pageRef.current?.querySelector('.nr-line-new input');
    if (line) {
      event.preventDefault();
      line.focus();
    }
  }

  // Swiping a notebook to Trash may change which notebook is open, so the open
  // one's unsaved typing is saved first, as when picking another notebook.
  async function swipeToTrash(notebook) {
    if (editorRef.current && !(await editorRef.current.flush())) return;
    moveToTrash(notebook);
  }

  const query = search.trim().toLowerCase();
  const remindersOf = (notebookId) => data.reminders.filter((item) => item.notebook_id === notebookId);
  // The notebooks and sections reminders can be added or moved to.
  // A locked notebook's sections are only known while it is unlocked.
  const places = useMemo(() => reminderPlaces(data.notebooks.map(locks.readable)),
    [data.notebooks, locks.version]); // eslint-disable-line react-hooks/exhaustive-deps
  // Starred notebooks first, then the most recently changed.
  const shown = view === 'starred' ? data.notebooks.filter((notebook) => notebook.is_pinned) : data.notebooks;
  const statusOf = (notebook) => reminderStatus(remindersOf(notebook.id), now);
  const listed = sortNotebooks(shown.filter((notebook) => !query || matches(notebook, remindersOf(notebook.id), query)),
    sort, (notebook) => statusOf(notebook).open);
  const selected = ['reminders', 'trash'].includes(view) ? null : shown.find((notebook) => notebook.id === selectedId) || listed[0] || null;
  const canEdit = Boolean(selected) && selected.access !== 'view';
  const selectedLocked = locks.isLocked(selected);

  // What a reminder line can do, in a notebook's sections and in Today.
  const reminderActions = {
    busy, now, snoozeTime: readNotificationSettings().allDayTime,
    onUpdateItem: (item, changes) => change(() => updateReminder(item.id, changes), 'Could not update the reminder'),
    onEditItem: setReminderEditor,
    onSkipItem: (item) => change(() => skipReminder(item.id), 'Could not skip the reminder'),
    onTrashItem: async (item) => {
      if (await change(() => trashReminder(item.id), 'Could not move the reminder to Trash')) {
        showNotice(`Moved "${item.title}" to Trash.`,
          () => change(() => restoreReminder(item.id), 'Could not restore the reminder'));
      }
    },
    onReorder: (ids) => change(() => reorderReminders(ids), 'Could not reorder the reminders'),
    onMoveItem: setMoving,
    canMove: (item) => item.access !== 'view' && movePlaces(places, item).length > 0,
  };
  // What the reminder sections of the open notebook show and do (see NotebookReminderBlock.js).
  const reminderSections = selected ? {
    ...reminderActions,
    reminders: remindersOf(selected.id),
    canEdit,
    showCompleted,
    onToggleCompleted: () => setShowCompleted(!showCompleted),
    onClearCompleted: trashMany,
    onAdd: (fields, blockId) => change(async () => (await addNotebookReminder(selected.id, blockId, fields)).id,
      'Could not add the reminder'),
  } : null;

  const backButton = <button type="button" className="nr-note-back" onClick={async () => {
    if (!editorRef.current || await editorRef.current.flush()) setShowDetail(false);
  }}>‹ Notebooks</button>;
  // Share, Trash, Lock now, and the More menu of the open notebook.
  const detailActions = selected && <div className="nr-actions">
    {hasLock(selected) && !selectedLocked && <button type="button" disabled={busy} title="Lock this notebook again"
      onClick={() => locks.lock(selected.id)}>Lock now</button>}
    {selected.is_owner !== false && <ActionIconButton action="share" label="Share notebook" disabled={busy}
      onClick={() => setSharing(selected)} />}
    {canEdit && <ActionIconButton action="delete" label="Move notebook to Trash" disabled={busy}
      onClick={() => moveToTrash(selected)} />}
    <MoreMenu disabled={busy} label="More notebook actions" items={[
      !selectedLocked && ['Copy text', () => copyText(selected)],
      !selectedLocked && ['Export as text file', () => exportFile(selected)],
      !selectedLocked && typeof navigator !== 'undefined' && typeof navigator.share === 'function'
        && ['Send a copy…', () => sendCopy(selected)],
      canEdit && !hasLock(selected) && ['Lock notebook…', () => locks.openDialog('set', selected)],
      canEdit && hasLock(selected) && !selectedLocked && ['Change password…', () => locks.openDialog('change', selected)],
      canEdit && hasLock(selected) && ['Remove lock…', () => locks.openDialog('remove', selected)],
    ]} />
  </div>;

  function openNotebook(notebookId) {
    setView('all');
    setSearch('');
    setSelectedId(notebookId);
    setShowDetail(true);
  }

  const notebookTitles = new Map([...data.notebooks, ...data.trashNotebooks].map((item) => [item.id, item.title]));
  const trash = [
    ...data.trashNotebooks.map((item) => ({ ...item, type: 'notebook' })),
    ...data.trashReminders.map((item) => ({ ...item, type: 'reminder' })),
  ].filter((item) => !query || String(item.title).toLowerCase().includes(query));

  function restore(item) {
    return change(() => (item.type === 'notebook' ? restoreNotebook(item.id) : restoreReminder(item.id)), 'Could not restore');
  }

  async function deleteForever(item) {
    const what = item.type === 'notebook' ? `"${item.title}" and its reminders` : `"${item.title}"`;
    if (!(await confirm({ title: `Permanently delete ${what}?`, message: 'This cannot be undone.',
      confirmLabel: 'Delete forever' }))) return;
    change(() => (item.type === 'notebook' ? trashNotebook(item.id, true) : trashReminder(item.id, true)),
      'Could not permanently delete');
  }

  return <div className="nb-page" ref={pageRef} onKeyDown={jumpToNewReminder}>
    <nav className="section-tabs section-subtabs nr-subtabs" aria-label="Notebook sections">
      {TABS.map(([key, label, icon]) => <button key={key} type="button" aria-current={view === key ? 'page' : undefined}
          className={view === key ? 'active' : ''} onClick={async () => {
            if (editorRef.current && !(await editorRef.current.flush())) return;
            setView(key);
          }}>{icon}{label}</button>)}
    </nav>
    <SearchToolbar label="Search notebooks" value={search} disabled={loading} onChange={setSearch}
      placeholder={{ reminders: 'Search reminders...', trash: 'Search notebooks in Trash...' }[view] || 'Search notebooks...'}
      resultCount={query && !loading && view !== 'reminders' ? (view === 'trash' ? trash.length : listed.length) : null}>
      <NotificationButtons turnOnLabel="Turn on reminder notifications" />
      {view !== 'trash' && <details className="nr-format-menu nr-template-menu" ref={templatesRef}>
        <summary aria-disabled={loading || busy} aria-label="New notebook from template" title="New notebook from template"
          onClick={(event) => { if (loading || busy) event.preventDefault(); }}><AddIcon />Template</summary>
        <div className="nr-format-options" aria-label="Notebook templates">
          {NOTEBOOK_TEMPLATES.map((template) => <button type="button" key={template.key} disabled={loading || busy}
            onClick={() => addNotebook(template)}>{template.label}</button>)}
        </div>
      </details>}
      {view !== 'trash' && <button type="button" className="primary-button" disabled={loading || busy} onClick={() => addNotebook()}
        title="New notebook"><AddIcon /><span className="button-label">Notebook</span></button>}
    </SearchToolbar>
    {error && <p className="form-error" role="alert">{error}</p>}
    {loading ? <p className="nr-empty">Loading notebooks...</p> : view === 'reminders'
      ? <NotebookRemindersView reminders={data.reminders} notebooks={data.notebooks} context={reminderActions}
        query={query} now={now} onOpen={openNotebook} />
      : view === 'trash'
      ? <section className="content-panel nr-section"><div className="panel-heading"><h2>Trash</h2></div>
        {!trash.length ? <EmptyState icon="✓" color="green" title="Trash is empty.">Deleted notebooks and their reminders stay here until you delete them permanently.</EmptyState>
          : <div className="nr-list">{trash.map((item) => <article className="nr-reminder" key={`${item.type}-${item.id}`}>
            <div><h3>{item.title}</h3><span className="help-text">{item.type === 'notebook' ? 'Notebook'
              : notebookTitles.has(item.notebook_id) ? `Reminder in ${notebookTitles.get(item.notebook_id)}` : 'Reminder in a notebook'}</span></div>
            <div className="nr-actions"><button type="button" disabled={busy} onClick={() => restore(item)}>Restore</button>
              <ActionIconButton action="delete" label={`Delete ${item.title} permanently`} disabled={busy}
                onClick={() => deleteForever(item)} /></div>
          </article>)}</div>}
      </section>
      : <div className={`nr-note-workspace nb-workspace${showDetail && selected ? ' nr-note-detail-open' : ''}`}>
        <aside className="nr-note-sidebar" aria-label="Notebook list">
          <div className="nr-note-sidebar-heading"><h2>{view === 'starred' ? 'Starred notebooks' : 'Notebooks'}</h2>
            <span>{shown.length}</span></div>
          {shown.length > 1 && <label className="nr-note-sort nb-sort">
            <span className="visually-hidden">Sort notebooks by</span>
            <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort notebooks by">
              {NOTEBOOK_SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>}
          {!listed.length && <p className="nr-note-list-empty">{query ? 'No matching notebooks.'
            : view === 'starred' ? 'Star a notebook to keep it close.'
              : 'No notebooks yet. Create one to keep notes and reminders together.'}</p>}
          <ul className="nb-list">{listed.map((notebook) => <li key={notebook.id} className="nr-note-list-entry"
            ref={menuId === notebook.id ? menuRef : undefined}>
            {/* On a touch screen: swipe right to star or unstar, left to move to Trash. */}
            <SwipeRow as="div" className="nr-note-list-row" disabled={busy || notebook.access === 'view'}
              right={{ label: notebook.is_pinned ? 'Unstar' : 'Star', tone: 'favorite', run: () => toggleStar(notebook) }}
              left={{ label: 'Trash', tone: 'delete', run: () => swipeToTrash(notebook) }}><button type="button" className={`nr-note-list-item${selected?.id === notebook.id ? ' nr-note-list-selected' : ''}`}
              aria-current={selected?.id === notebook.id ? 'true' : undefined} onClick={() => open(notebook.id)}>
              <strong>{notebook.title}</strong>
              <span>{hasLock(notebook) ? '🔒 Locked' : notebookText(notebook.content) || 'No additional text'}</span>
              <small>{formatNoteDate(notebook.updated_at, now)}{notebook.is_pinned ? ' · Starred' : ''}
                {notebook.is_owner === false ? ' · Shared with you' : ''}</small>
              <ReminderStatus {...statusOf(notebook)} />
            </button>
            <button type="button" className="nr-note-menu-trigger" aria-label={`Options for ${notebook.title}`}
              aria-expanded={menuId === notebook.id}
              onClick={() => setMenuId(menuId === notebook.id ? null : notebook.id)}>⋯</button></SwipeRow>
            {menuId === notebook.id && <div className="nr-note-menu" role="group" aria-label={`Options for ${notebook.title}`}>
              {notebook.access !== 'view' && <button type="button" disabled={busy} onClick={() => fromMenu(() => toggleStar(notebook))}>
                {notebook.is_pinned ? 'Unstar notebook' : 'Star notebook'}</button>}
              <button type="button" disabled={busy} onClick={() => fromMenu(() => duplicate(notebook))}>Duplicate</button>
            </div>}
          </li>)}</ul>
        </aside>
        <section className="nr-note-detail" aria-label="Notebook editor">
          {selected ? <>
            {selected.is_owner === false && <p className="help-text">Shared with you{canEdit ? '' : ' (view only)'}.</p>}
            {selectedLocked ? <div className="nr-form nr-inline-editor nb-editor">
              <div className="nb-toolbar">{backButton}{detailActions}</div>
              <NoteLockScreen key={selected.id} kind="notebook" note={selected}
                onUnlock={(password) => locks.unlock(selected, password)}
                onRecover={(recoveryKey) => locks.recover(selected, recoveryKey)} />
            </div> : <NoteRemindersContext.Provider value={reminderSections}>
              <NotebookEditor key={selected.id} ref={editorRef} notebook={locks.readable(selected)} canEdit={canEdit}
                onSave={async (changes) => {
                  const sent = await locks.prepareSave(selected, changes);
                  await saveNotebook(selected.id, sent);
                  savedLocally(selected.id, sent);
                }}
                toolbarStart={backButton} toolbarEnd={detailActions} />
            </NoteRemindersContext.Provider>}
          </> : <div className="nr-note-detail-empty">
            {query && data.notebooks.length ? <EmptyState icon="⌕" title="No notebook matches your search." />
              : view === 'starred' && data.notebooks.length ? <EmptyState icon="★" color="amber" title="No starred notebooks">
                Star a notebook from its ⋯ menu to keep it here.</EmptyState>
              : <EmptyState icon="❏" color="indigo" title="Start your first notebook"
                action={<button type="button" className="primary-button" disabled={busy} onClick={() => addNotebook()}>
                  <AddIcon />New notebook</button>}>
                One per person or topic, with text sections and reminder sections you can fold.
              </EmptyState>}
          </div>}
        </section>
      </div>}
    {reminderEditor && <ReminderEditor reminder={reminderEditor} lists={[]} now={now} busy={busy} error={error}
      onSave={async (id, changes) => {
        if (await change(() => updateReminder(id, changes), 'Could not save the reminder')) setReminderEditor(null);
      }}
      onClose={() => setReminderEditor(null)} />}
    {moving && <MoveNotebookReminderDialog item={moving} places={movePlaces(places, moving)} busy={busy}
      onSave={(place) => moveReminder(moving, place)} onClose={() => setMoving(null)} />}
    {addingReminder && <NewNotebookReminderDialog places={places} now={now} busy={busy} notebookId={selected?.id}
      onAdd={addFromDialog} onNewNotebook={() => { setAddingReminder(false); addNotebook(); }}
      onClose={() => setAddingReminder(false)} />}
    {notice && <UndoToast key={notice.id} message={notice.message} onUndo={notice.onUndo} onDismiss={() => setNotice(null)} />}
    {sharing && <ShareDialog module="notebook" itemType="item" item={sharing} title={`Share ${sharing.title}`}
      onClose={() => { setSharing(null); reload().catch((err) => setError(`Could not refresh notebooks: ${err.message}`)); }} />}
    {locks.dialogs}
    {confirmDialog}
  </div>;
}
