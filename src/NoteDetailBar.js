// Details and extra actions shown with the open note: dates, word count, tags,
// its reminder, and a "More" menu for copying, exporting, and duplicating.
import { useEffect, useRef, useState } from 'react';
import { formatNoteTimestamp, textStats } from './noteActions';

export function NoteInfoBar({ note, editor, reminder, onReminder, onEditTags }) {
  const [stats, setStats] = useState(null);

  // Recounted when the text changes, not on every cursor move.
  useEffect(() => {
    if (!editor) {
      setStats(null);
      return undefined;
    }
    function measure() {
      const { doc } = editor.state;
      setStats(textStats(doc.textBetween(0, doc.content.size, '\n', '\n')));
    }
    measure();
    editor.on('update', measure);
    return () => editor.off('update', measure);
  }, [editor]);
  const editable = note.access !== 'view';
  return <div className="nr-note-info" aria-label="Note details" role="group">
    <span>
      {note.created_at && <>Created {formatNoteTimestamp(note.created_at)}</>}
      {note.updated_at && <> · Edited {formatNoteTimestamp(note.updated_at)}</>}
    </span>
    {stats && <span>{stats.words} {stats.words === 1 ? 'word' : 'words'} · {stats.characters} {stats.characters === 1 ? 'character' : 'characters'}</span>}
    {note.tags?.length > 0 && <button type="button" className="nr-note-info-tags" disabled={!editable}
      aria-label={`Tags: ${note.tags.map((tag) => `#${tag}`).join(', ')}. Edit tags`} onClick={onEditTags}>
      {note.tags.map((tag) => <span key={tag}>#{tag}</span>)}
    </button>}
    {reminder && <button type="button" className={`nr-note-reminder${reminder.overdue ? ' nr-note-reminder-overdue' : ''}`}
      onClick={() => onReminder(reminder.item)}>
      {reminder.overdue ? 'Overdue reminder' : 'Reminder'}: {reminder.label}
    </button>}
  </div>;
}

export function NoteMoreMenu({ note, disabled, hasReminder, onDuplicate, onCopy, onExport, onSend, onReminder, onEditGroup, onEditTags }) {
  const menu = useRef(null);

  useEffect(() => {
    function dismiss(event) {
      if (menu.current?.open && !menu.current.contains(event.target)) menu.current.open = false;
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);

  const editable = note.access !== 'view';
  const items = [
    editable && [hasReminder ? 'Edit reminder' : 'Add reminder', onReminder],
    ['Duplicate note', onDuplicate],
    ['Copy text', onCopy],
    ['Export as text file', onExport],
    onSend && ['Send a copy…', onSend],
    editable && ['Move to group', onEditGroup],
    editable && ['Edit tags', onEditTags],
  ].filter(Boolean);

  return <details className="nr-format-menu nr-note-more" ref={menu}>
    <summary aria-disabled={disabled} onClick={(event) => { if (disabled) event.preventDefault(); }}>More</summary>
    <div className="nr-format-options nr-note-more-options" aria-label="More note actions">
      {items.map(([label, action]) => <button type="button" key={label} disabled={disabled} onClick={() => {
        menu.current.open = false;
        action();
      }}>{label}</button>)}
    </div>
  </details>;
}
