// Details and extra actions shown with the open note: dates, word count, tags, and a "More" menu for copying, exporting, and duplicating.
import { useEffect, useState } from 'react';
import MoreMenu from './MoreMenu';
import { formatNoteTimestamp, textStats } from './noteActions';
import { dueLabel } from './reminderDates';

// `reminders` are the open reminders linked to this note; each opens in the reminder editor.
export function NoteInfoBar({ note, editor, onEditTags, reminders = [], onOpenReminder }) {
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
    {reminders.map((reminder) => <button type="button" key={reminder.id} className="nr-note-info-reminder"
      onClick={() => onOpenReminder?.(reminder)} aria-label={`Reminder: ${reminder.title}${reminder.due_date ? `, due ${dueLabel(reminder)}` : ''}. Edit reminder`}>
      ⏰ {reminder.title}{reminder.due_date ? ` · ${dueLabel(reminder)}` : ''}
    </button>)}
  </div>;
}

// `locked` is true while a locked note has not been unlocked: then only
// actions that do not need its text are offered.
export function NoteMoreMenu({
  note, disabled, locked = false, onTogglePin, onDuplicate, onCopy, onExport, onSend, onEditGroup, onEditTags, onRemind,
  onLock, onChangePassword, onRemoveLock,
}) {
  const editable = note.access !== 'view';
  return <MoreMenu disabled={disabled} label="More note actions" items={[
    editable && [note.is_pinned ? 'Unpin note' : 'Pin note', onTogglePin],
    onRemind && ['Remind me about this note…', onRemind],
    !locked && ['Duplicate note', onDuplicate],
    !locked && ['Copy text', onCopy],
    !locked && ['Export as text file', onExport],
    !locked && onSend && ['Send a copy…', onSend],
    editable && !note.is_locked && onLock && ['Lock note…', onLock],
    editable && note.is_locked && !locked && onChangePassword && ['Change password…', onChangePassword],
    editable && note.is_locked && !locked && onRemoveLock && ['Remove lock…', onRemoveLock],
    editable && ['Move to group', onEditGroup],
    editable && ['Edit tags', onEditTags],
  ]} />;
}
