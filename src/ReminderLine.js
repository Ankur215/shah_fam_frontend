// One reminder as an editable line, like a checklist in a note, plus the line
// for adding a new reminder. Used by list views and smart lists alike.
import { useEffect, useId, useRef, useState } from 'react';
import { ActionIconButton } from './icons';
import SwipeRow from './SwipeRow';
import { describeReminderQuickAdd, parseReminderText } from './quickAdd';
import {
  PRIORITY_MARKS, dateShortcuts, describeRepeat, dueLabel, isReminderOverdue, reminderDate, snoozeOptions, subtaskProgress,
} from './reminderDates';

// "⋯" menu with snooze, reschedule, skip, flag, and note actions. Closes on
// Escape, on a click outside it, or after choosing an action.
function ReminderActionsMenu({ item, now, snoozeTime, busy, onUpdate, onSkip }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function dismiss(event) {
      if (!root.current?.contains(event.target)) setOpen(false);
    }
    function escape(event) {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  // Moving one date of a repeating reminder keeps the rest of the series.
  const moveTo = (value) => onUpdate({ due_date: value, ...(item.recurrence ? { this_occurrence_only: true } : {}) });
  const shortcuts = dateShortcuts(now);
  const actions = item.is_completed ? [] : [
    ...snoozeOptions(now, snoozeTime).map((option) => [option.label, () => onUpdate({ snoozed_until: option.until.toISOString() })]),
    item.snoozed_until && ['Cancel snooze', () => onUpdate({ snoozed_until: null })],
    'divider',
    ...shortcuts.filter((shortcut) => shortcut.value !== item.due_date)
      .map((shortcut) => [`Move to ${shortcut.label.toLowerCase()}`, () => moveTo(shortcut.value)]),
    item.due_date && !item.recurrence && ['Remove due date', () => onUpdate({ due_date: null, due_time: null })],
    item.recurrence && onSkip && ['Skip this repeat', onSkip],
    'divider',
  ];
  // Drop empty entries and dividers at the edges or next to each other.
  const items = [
    ...actions,
    [item.is_flagged ? 'Remove flag' : 'Flag', () => onUpdate({ is_flagged: !item.is_flagged })],
  ].filter(Boolean).filter((entry, index, all) => entry !== 'divider'
    || (index > 0 && index < all.length - 1 && all[index - 1] !== 'divider'));

  return <div className="nr-line-menu-wrap" ref={root}>
    <button type="button" ref={trigger} aria-label={`More actions for ${item.title}`} title="More actions"
      aria-expanded={open} aria-haspopup="true" disabled={busy} onClick={() => setOpen(!open)}>⋯</button>
    {open && <div className="nr-line-menu" role="group" aria-label={`Actions for ${item.title}`}>
      {items.map((entry, index) => entry === 'divider'
        ? <hr key={`divider-${index}`} />
        : <button type="button" key={entry[0]} onClick={() => { setOpen(false); entry[1](); }}>{entry[0]}</button>)}
    </div>}
  </div>;
}

// Date, repeat, and list under a reminder. Only the word "Overdue" is red,
// so overdue reminders stand out without the whole line shouting.
function LineMeta({ item, now, listName }) {
  const overdue = isReminderOverdue(item, now);
  const parts = [];
  if (item.snoozed_until) parts.push(`Snoozed until ${reminderDate(item).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`);
  else if (item.due_date) parts.push(dueLabel(item, now));
  if (item.recurrence) parts.push(describeRepeat(item));
  if (listName) parts.push(listName);
  if (!overdue && !parts.length) return null;
  return <small className="nr-line-meta">
    {overdue && <><span className="nr-overdue">Overdue</span>{parts.length ? ' · ' : ''}</>}
    {parts.join(' · ')}
  </small>;
}

// Enter or leaving the title saves it (Enter then moves to the new-reminder
// line); Escape restores it; an empty title is not saved. `moveTarget` names where
// ⇄ moves it ("list", or "notebook or section" in a notebook). `dragHandle`
// (props for a button, see useDragReorder.js) adds a handle to drag it into place.
export function ReminderLine({
  item, disabled, busy, now, listName, snoozeTime, moveTarget = 'list', dragHandle, className = '',
  onSave, onToggle, onUpdate, onDetails, onMove, onMoveUp, onMoveDown, onTrash, onEnter, onSkip,
}) {
  const [draft, setDraft] = useState(item.title);
  const [showSteps, setShowSteps] = useState(false);
  const cancelled = useRef(false);
  const stepsId = useId();

  useEffect(() => { setDraft(item.title); }, [item.title]);

  function commit() {
    const title = draft.trim();
    if (cancelled.current || !title) {
      cancelled.current = false;
      setDraft(item.title);
      return;
    }
    if (title !== item.title) onSave(title);
  }

  const overdue = isReminderOverdue(item, now);
  const progress = subtaskProgress(item);
  const mark = PRIORITY_MARKS[item.priority];
  const hasChips = mark || item.is_flagged || item.tags?.length || progress;
  // On a touch screen: swipe right to complete (or reopen), left to trash.
  return <SwipeRow className={`nr-line${item.is_completed ? ' nr-line-done' : ''}${overdue ? ' nr-line-overdue' : ''}${item.is_flagged ? ' nr-line-flagged' : ''} ${className}`.trim()}
    disabled={busy || disabled}
    right={{ label: item.is_completed ? 'Reopen' : 'Complete', tone: 'complete', run: onToggle }}
    left={onTrash && { label: 'Trash', tone: 'delete', run: onTrash }}>
    <button type="button" className="nr-check" disabled={busy || disabled} aria-pressed={item.is_completed}
      aria-label={`${item.is_completed ? 'Reopen' : 'Complete'} ${item.title}`} onClick={onToggle}>
      {item.is_completed ? '✓' : ''}
    </button>
    <div className="nr-line-body">
      <input className="nr-line-text" aria-label={`Reminder ${item.title}`} maxLength={255}
        value={draft} readOnly={disabled} onChange={(event) => setDraft(event.target.value)} onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
            onEnter?.();
          } else if (event.key === 'Escape') {
            cancelled.current = true;
            event.currentTarget.blur();
          }
        }} />
      <LineMeta item={item} now={now} listName={listName} />
      {item.description && <p className="nr-line-notes">{item.description}</p>}
      {hasChips && <div className="nr-line-chips">
        {mark && <span className={`nr-priority-mark nr-priority-mark-${item.priority.toLowerCase()}`}
          title={`${item.priority} priority`} aria-label={`${item.priority} priority`}>{mark}</span>}
        {item.is_flagged && <span className="nr-flag-chip" title="Flagged" aria-label="Flagged">⚑</span>}
        {(item.tags || []).map((tag) => <span key={tag} className="nr-tag-chip">#{tag}</span>)}
        {progress && <button type="button" className="nr-steps-chip" aria-expanded={showSteps} aria-controls={stepsId}
          aria-label={`Subtasks: ${progress.done} of ${progress.total} done`} onClick={() => setShowSteps(!showSteps)}>
          ☑ {progress.done}/{progress.total}
        </button>}
      </div>}
      {progress && showSteps && <ul className="nr-line-steps" id={stepsId}>
        {item.subtasks.map((step) => <li key={step.id}><label>
          <input type="checkbox" checked={step.done} disabled={busy || disabled}
            onChange={(event) => onUpdate({
              subtasks: item.subtasks.map((entry) => entry.id === step.id ? { ...entry, done: event.target.checked } : entry),
            })} />
          <span>{step.title}</span>
        </label></li>)}
      </ul>}
    </div>
    {!disabled && <div className="nr-line-actions">
      {dragHandle && <button type="button" className="nr-drag-handle" disabled={busy} {...dragHandle}>⠿</button>}
      {(onMoveUp !== undefined || onMoveDown !== undefined) && <>
        <button type="button" aria-label={`Move ${item.title} up`} title="Move up" disabled={busy || !onMoveUp} onClick={onMoveUp}>↑</button>
        <button type="button" aria-label={`Move ${item.title} down`} title="Move down" disabled={busy || !onMoveDown} onClick={onMoveDown}>↓</button>
      </>}
      <button type="button" aria-label={`Details for ${item.title}`} title="Details" onClick={onDetails}>ⓘ</button>
      {onMove && <button type="button" aria-label={`Move ${item.title} to another ${moveTarget}`} title={`Move to another ${moveTarget}`}
        disabled={busy} onClick={onMove}>⇄</button>}
      <ReminderActionsMenu item={item} now={now} snoozeTime={snoozeTime} busy={busy}
        onUpdate={onUpdate} onSkip={onSkip} />
      <ActionIconButton action="delete" label={`Trash ${item.title}`} disabled={busy} onClick={onTrash} />
    </div>}
  </SwipeRow>;
}

// A line for adding a reminder: typing a title (dates, repeats, and #tags typed
// into it are understood) and pressing Enter adds it. `defaults` adds fields,
// e.g. today's date in the Today list. The list's last line stays in place; an
// inline line (`onCancel` given, opened by Enter on a reminder) closes again
// with Escape, or with Enter or leaving it while empty.
export function NewReminderLine({
  inputRef, busy, now, defaults = {}, placeholder, onAdd, label = 'New reminder', autoFocus = false, onCancel,
}) {
  const [text, setText] = useState('');
  const previewId = useId();
  const parsed = parseReminderText(text, now);
  const fields = { ...defaults, ...parsed };
  const preview = text.trim() ? describeReminderQuickAdd(fields, now) : '';

  async function add() {
    // The line stays enabled while a save runs (disabling it would drop the
    // cursor after Enter); just wait for that save before adding.
    if (!fields.title || busy) return;
    if (await onAdd(fields)) setText('');
    inputRef.current?.focus();
  }

  return <li className="nr-line nr-line-new">
    <span className="nr-check nr-check-placeholder" aria-hidden="true" />
    <div className="nr-line-body">
      <input ref={inputRef} className="nr-line-text" aria-label={label} autoFocus={autoFocus}
        placeholder={placeholder || 'New reminder (try “tomorrow 6pm #home”)'} aria-describedby={preview ? previewId : undefined}
        maxLength={255} value={text} onChange={(event) => setText(event.target.value)}
        onBlur={() => { if (onCancel && !text.trim()) onCancel(); }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            if (onCancel && !text.trim()) onCancel();
            else add();
          } else if (event.key === 'Escape') {
            if (onCancel) onCancel();
            else setText('');
          }
        }} />
      {preview && <small id={previewId} className="nr-line-meta">{fields.due_date ? 'Due ' : ''}{preview}</small>}
    </div>
  </li>;
}
