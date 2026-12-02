// The note list beside the editor: group tabs, tag filter, sort order,
// templates, per-note options, and selecting several notes to move to Trash.
import { useEffect, useRef, useState } from 'react';
import { NOTE_SORTS, NOTE_TEMPLATES, formatNoteDate } from './noteActions';
import { noteListText } from './noteDocument';

function noteCount(count) {
  return `${count} ${count === 1 ? 'note' : 'notes'}`;
}

function groupTabs(notes) {
  const groups = new Map();
  notes.forEach((note) => {
    const group = note.group_name || null;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(note);
  });
  const names = [...groups.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b));
  return [
    { key: '__all__', label: 'All', notes },
    ...names.map((name) => ({ key: name, label: name, notes: groups.get(name) })),
    ...(groups.has(null) ? [{ key: '__ungrouped__', label: 'Ungrouped', notes: groups.get(null) }] : []),
  ];
}

export default function NoteSidebar({
  heading, notes, emptyMessage, selectedId, switching, busy, now, reminderFor,
  sort, onSortChange, groupTab, onGroupTab, tagFilter, onTagFilter,
  onSelect, onEditMetadata, onTogglePin, onDuplicate, onTrash, onTrashMany, onCreateFromTemplate,
}) {
  const [menuId, setMenuId] = useState(null);
  const [selecting, setSelecting] = useState(false);
  const [checked, setChecked] = useState(() => new Set());
  const menu = useRef(null);
  const menuButton = useRef(null);
  const templates = useRef(null);

  useEffect(() => {
    if (menuId === null) return undefined;
    function dismiss(event) {
      if (!menu.current?.contains(event.target)) setMenuId(null);
    }
    function keyDown(event) {
      if (event.key === 'Escape') {
        setMenuId(null);
        menuButton.current?.focus();
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', keyDown);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', keyDown);
    };
  }, [menuId]);

  const tags = [...new Set(notes.flatMap((note) => note.tags || []))].sort((a, b) => a.localeCompare(b));
  const activeTag = tags.includes(tagFilter) ? tagFilter : null;
  const tagged = activeTag ? notes.filter((note) => note.tags?.includes(activeTag)) : notes;
  const tabs = groupTabs(tagged);
  // A group's tab disappears once it has no notes; fall back to All.
  const activeTab = tabs.find((tab) => tab.key === groupTab) || tabs[0];
  const selectable = activeTab.notes.filter((note) => note.access !== 'view');
  const chosen = selectable.filter((note) => checked.has(note.id));

  function runMenuAction(action) {
    setMenuId(null);
    action();
  }

  function stopSelecting() {
    setSelecting(false);
    setChecked(new Set());
  }

  function toggleChecked(id) {
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  return <aside className="nr-note-sidebar" aria-label="Note list">
    <div className="nr-note-sidebar-heading">
      <h2>{heading}</h2>
      <span>{noteCount(notes.length)}</span>
    </div>
    <div className="nr-note-sidebar-tools">
      <details className="nr-format-menu nr-template-menu" ref={templates}>
        <summary aria-disabled={switching || busy} onClick={(event) => {
          if (switching || busy) event.preventDefault();
        }}>New from template</summary>
        <div className="nr-format-options" aria-label="Note templates">
          {NOTE_TEMPLATES.map((template) => <button type="button" key={template.key} disabled={switching || busy}
            onClick={() => {
              templates.current.open = false;
              onCreateFromTemplate(template);
            }}>{template.label}</button>)}
        </div>
      </details>
      {onSortChange && notes.length > 1 && <label className="nr-note-sort">
        <span className="visually-hidden">Sort notes by</span>
        <select value={sort} onChange={(event) => onSortChange(event.target.value)} aria-label="Sort notes by">
          {NOTE_SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>}
      {notes.some((note) => note.access !== 'view') && <button type="button" className="nr-link"
        aria-pressed={selecting} disabled={switching} onClick={() => (selecting ? stopSelecting() : setSelecting(true))}>
        {selecting ? 'Done' : 'Select'}
      </button>}
    </div>
    {!notes.length && <p className="nr-note-list-empty">{emptyMessage}</p>}
    {notes.length > 0 && <>
      {tags.length > 0 && <div className="nr-tag-filter" role="group" aria-label="Filter notes by tag">
        {tags.map((tag) => <button type="button" key={tag} aria-pressed={activeTag === tag}
          onClick={() => onTagFilter(activeTag === tag ? null : tag)}>#{tag}</button>)}
      </div>}
      <nav className="nr-note-tabs" aria-label="Note groups">
        {tabs.map((tab) => <button type="button" key={tab.key}
          aria-pressed={activeTab.key === tab.key}
          aria-label={`${tab.label}, ${noteCount(tab.notes.length)}`}
          className={`nr-note-tab${activeTab.key === tab.key ? ' nr-note-tab-active' : ''}${tab.key === '__ungrouped__' ? ' nr-note-tab-ungrouped' : ''}`}
          onClick={() => onGroupTab(tab.key)}>
          <span className="nr-note-tab-name">{tab.label}</span>
          <span className="nr-note-tab-count" aria-hidden="true">{tab.notes.length}</span>
        </button>)}
      </nav>
      {selecting && <div className="nr-note-selection-bar" role="group" aria-label="Selected notes">
        <span>{chosen.length} selected</span>
        <button type="button" className="nr-link" disabled={!selectable.length}
          onClick={() => setChecked(new Set(chosen.length === selectable.length ? [] : selectable.map((note) => note.id)))}>
          {chosen.length === selectable.length && selectable.length ? 'Clear selection' : 'Select all'}
        </button>
        <button type="button" className="nr-link nr-link-danger" disabled={!chosen.length || busy}
          onClick={async () => { if (await onTrashMany(chosen)) stopSelecting(); }}>
          Move to Trash
        </button>
      </div>}
      <section className="nr-note-list-group" aria-label={`${activeTab.label} notes`}>
        {activeTab.notes.map((note) => {
          const reminder = reminderFor(note.id);
          return <div key={note.id} className="nr-note-list-entry"
            ref={menuId === note.id ? menu : undefined}
            onContextMenu={(event) => {
              if (switching) return;
              event.preventDefault();
              setMenuId(note.id);
            }}>
            <div className="nr-note-list-row">
              {selecting && <input type="checkbox" className="nr-note-check" aria-label={`Select ${note.title}`}
                disabled={note.access === 'view'} checked={checked.has(note.id)} onChange={() => toggleChecked(note.id)} />}
              <button type="button"
                className={`nr-note-list-item${selectedId === note.id ? ' nr-note-list-selected' : ''}`}
                aria-current={selectedId === note.id ? 'true' : undefined}
                disabled={switching}
                onClick={() => {
                  setMenuId(null);
                  if (selecting && note.access !== 'view') toggleChecked(note.id);
                  else onSelect(note);
                }}>
                <strong>{note.title}</strong>
                <span>{noteListText(note.content) || 'No additional text'}</span>
                <small>
                  {formatNoteDate(note.updated_at, now)}{note.is_pinned ? ' · Pinned' : ''}
                  {reminder && <span className="nr-note-reminder-mark"> · Reminder {reminder.label}</span>}
                  {note.tags?.length > 0 && <span className="nr-note-tag-mark"> · {note.tags.map((tag) => `#${tag}`).join(' ')}</span>}
                </small>
              </button>
              <button type="button" className="nr-note-menu-trigger" aria-label={`Options for ${note.title}`}
                aria-expanded={menuId === note.id} disabled={switching}
                ref={menuId === note.id ? menuButton : undefined}
                onClick={() => setMenuId(menuId === note.id ? null : note.id)}>⋯</button>
            </div>
            {menuId === note.id && <div className="nr-note-menu" role="group" aria-label={`Options for ${note.title}`}>
              {note.access !== 'view' && <button type="button" disabled={busy}
                onClick={() => runMenuAction(() => onTogglePin(note))}>{note.is_pinned ? 'Unpin note' : 'Pin note'}</button>}
              <button type="button" disabled={busy} onClick={() => runMenuAction(() => onDuplicate(note))}>Duplicate</button>
              <button type="button" onClick={() => runMenuAction(() => onEditMetadata(note, 'groupName'))}>Add or edit group</button>
              <button type="button" onClick={() => runMenuAction(() => onEditMetadata(note, 'tags'))}>Add or edit tags</button>
              {note.access !== 'view' && <button type="button" disabled={busy}
                onClick={() => runMenuAction(() => onTrash(note))}>Move to Trash</button>}
            </div>}
          </div>;
        })}
        {!activeTab.notes.length && <p className="nr-note-list-empty">No notes with this tag in this group.</p>}
      </section>
    </>}
  </aside>;
}
