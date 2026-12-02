// Reminder list, line, and editor components used by NotesReminders.
import { useEffect, useId, useRef, useState } from 'react';
import FormDialog from './FormDialog';
import ShareDialog from './Sharing';
import { localDateString } from './dates';
import usePersistentState from './persistentState';
import { describeReminderQuickAdd, parseReminderText } from './quickAdd';
import MoreMenu from './MoreMenu';

export function reminderDate(reminder) {
  if (reminder.snoozed_until) {
    return new Date(reminder.snoozed_until);
  }
  if (!reminder.due_date) return null;
  return new Date(`${reminder.due_date}T${reminder.due_time || '23:59:59'}`);
}

export function formatDay(value) {
  return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}

// Reminder lists laid out like notes: group tabs and one row per list on the
// left, the selected list's reminders on the right.
export function ReminderWorkspace({
  hidden, lists, reminders, selectedListId, onSelect, busy, now,
  onEditList, onEditMeta, onEditItem, onUpdateItem, onTrashItem, onTrashList, onAddItem, onReorderItems,
}) {
  const [sharingList, setSharingList] = useState(false);
  const [tabKey, setTabKey] = useState('__all__');
  const [showDetail, setShowDetail] = useState(false);
  const [menuId, setMenuId] = useState(null);
  const [showCompleted, setShowCompleted] = usePersistentState('reminders.showCompleted', true,
    (value) => typeof value === 'boolean');
  const [movingItem, setMovingItem] = useState(null);
  const selected = lists.find((list) => list.id === selectedListId);
  const defaultId = lists.find((list) => list.is_default)?.id;
  const listItems = reminders.filter((item) =>
    (item.list_id ?? defaultId) === selectedListId
  // Manual order (sort_order) within each part; completed reminders always last.
  ).sort((first, second) => Number(first.is_completed) - Number(second.is_completed)
    || (first.sort_order ?? 0) - (second.sort_order ?? 0));
  const completedCount = listItems.filter((item) => item.is_completed).length;
  // Lists a reminder in the selected list can be moved into (not view-only ones).
  const moveTargets = lists.filter((list) => list.id !== selectedListId && list.access !== 'view');
  const items = showCompleted ? listItems : listItems.filter((item) => !item.is_completed);
  const groupNames = [...new Set(lists.map((list) => list.group_name).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  const ungrouped = lists.filter((list) => !list.group_name);
  const tabs = [
    { key: '__all__', label: 'All', lists },
    ...groupNames.map((name) => ({ key: name, label: name, lists: lists.filter((list) => list.group_name === name) })),
    ...(ungrouped.length ? [{ key: '__ungrouped__', label: 'Ungrouped', lists: ungrouped }] : []),
  ];
  // A group's tab disappears once it has no lists; fall back to All.
  const activeTab = tabs.find((tab) => tab.key === tabKey) || tabs[0];

  if (hidden) return null;
  return <div className={`nr-note-workspace${showDetail ? ' nr-note-detail-open' : ''}`}>
    <aside className="nr-note-sidebar" aria-label="Reminder lists">
      <div className="nr-note-sidebar-heading"><h2>Reminders</h2><span>{reminders.length} {reminders.length === 1 ? 'reminder' : 'reminders'}</span></div>
      {lists.length > 0 && <nav className="nr-note-tabs" aria-label="List groups">
        {tabs.map((tab) => <button type="button" key={tab.key} aria-pressed={activeTab.key === tab.key}
          aria-label={`${tab.label}, ${tab.lists.length} ${tab.lists.length === 1 ? 'list' : 'lists'}`}
          className={`nr-note-tab${activeTab.key === tab.key ? ' nr-note-tab-active' : ''}${tab.key === '__ungrouped__' ? ' nr-note-tab-ungrouped' : ''}`}
          onClick={() => setTabKey(tab.key)}>
          <span className="nr-note-tab-name">{tab.label}</span>
          <span className="nr-note-tab-count" aria-hidden="true">{tab.lists.length}</span>
        </button>)}
      </nav>}
      {!lists.length && <p className="nr-note-list-empty">No reminder lists yet. Use + New Reminder List to create one.</p>}
      <section className="nr-note-list-group" aria-label={`${activeTab.label} lists`}>
        {activeTab.lists.map((list) => {
          const remaining = reminders.filter((item) =>
            (item.list_id ?? defaultId) === list.id && !item.is_completed).length;
          return <div key={list.id} className="nr-note-list-entry">
            <div className="nr-note-list-row">
              <button type="button"
                className={`nr-note-list-item${selectedListId === list.id ? ' nr-note-list-selected' : ''}`}
                aria-current={selectedListId === list.id ? 'true' : undefined}
                onClick={() => { setMenuId(null); onSelect(list.id); setShowDetail(true); }}>
                <strong>{list.name}</strong>
                <span>{remaining} remaining</span>
                {list.tags?.length > 0 && <small>{list.tags.map((tag) => `#${tag}`).join(' ')}</small>}
              </button>
              {list.access !== 'view' && <button type="button" className="nr-note-menu-trigger"
                aria-label={`Options for ${list.name}`} aria-expanded={menuId === list.id}
                onClick={() => setMenuId(menuId === list.id ? null : list.id)}>⋯</button>}
            </div>
            {menuId === list.id && <div className="nr-note-menu" role="group" aria-label={`Options for ${list.name}`}>
              <button type="button" onClick={() => { setMenuId(null); onEditMeta(list, 'groupName'); }}>Add or edit group</button>
              <button type="button" onClick={() => { setMenuId(null); onEditMeta(list, 'tags'); }}>Add or edit tags</button>
            </div>}
          </div>;
        })}
      </section>
    </aside>
    <section className="nr-note-detail" aria-label="Reminder list detail">
      {selected ? <>
        <div className="nr-note-detail-toolbar">
          <button type="button" className="nr-note-back" onClick={() => setShowDetail(false)}>‹ Lists</button>
          <h2 className="nr-reminder-list-title">{selected.name}</h2>
          <div className="nr-actions">
            {selected.access !== 'view' && <button type="button" disabled={busy} onClick={() => onEditList(selected)}>Rename</button>}
            {selected.is_owner !== false && <button type="button" disabled={busy} onClick={() => setSharingList(true)}>Share</button>}
            {selected.is_owner !== false && !selected.is_default && <button type="button" disabled={busy}
              aria-label="Trash list" onClick={() => onTrashList(selected)}>Trash</button>}
            <MoreMenu label="More list actions" items={[
              completedCount > 0 && [`${showCompleted ? 'Hide' : 'Show'} completed (${completedCount})`,
                () => setShowCompleted(!showCompleted)],
              selected.access !== 'view' && ['Move to group', () => onEditMeta(selected, 'groupName')],
              selected.access !== 'view' && ['Edit tags', () => onEditMeta(selected, 'tags')],
            ]} />
          </div>
          {selected.is_owner === false && <p className="nr-help">Shared with you{selected.access === 'view' ? ' (view only)' : ''}.</p>}
          {sharingList && <ShareDialog module="reminder" itemType="list" item={selected}
            title={`Share ${selected.name}`} onClose={() => setSharingList(false)} />}
        </div>
        <ReminderListDetails key={selected.id} list={selected} items={items}
          busy={busy} now={now} onAddItem={onAddItem}
          onEditItem={onEditItem} onUpdateItem={onUpdateItem} onTrashItem={onTrashItem}
          onMoveItem={moveTargets.length ? setMovingItem : null} onReorderItems={onReorderItems} />
        {movingItem && <MoveReminderDialog item={movingItem} lists={moveTargets} busy={busy}
          onClose={() => setMovingItem(null)}
          onSave={async (listId) => {
            // Close either way: a failed move reports its error on the page.
            await onUpdateItem(movingItem, { list_id: listId });
            setMovingItem(null);
          }} />}
      </> : <p className="nr-note-detail-empty">{lists.length ? 'Choose a list to see its reminders.' : 'No reminder lists yet.'}</p>}
    </section>
  </div>;
}

export function GroupTagsDialog({ item, field, groupNames, busy, error, onSave, onClose }) {
  const isGroup = field === 'groupName';
  const listId = useId();
  const [value, setValue] = useState(isGroup ? (item.group_name || '') : (item.tags || []).join(', '));
  return <FormDialog title={isGroup ? 'Add or edit group' : 'Add or edit tags'} onClose={onClose} isBusy={busy}>
    <form className="nr-form" onSubmit={(event) => {
      event.preventDefault();
      onSave(isGroup
        ? { group_name: value.trim() || null }
        : { tags: [...new Set(value.split(',').map((tag) => tag.trim()).filter(Boolean))] });
    }}>
      {isGroup
        ? <label>Group <span className="nr-help">(type a new name or choose an existing group)</span>
          <input list={listId} maxLength={100} value={value} onChange={(event) => setValue(event.target.value)} />
          <datalist id={listId}>{groupNames.map((name) => <option key={name} value={name} />)}</datalist></label>
        : <label>Tags <span className="nr-help">(separate with commas)</span>
          <input value={value} placeholder="e.g. parents, weekly" onChange={(event) => setValue(event.target.value)} /></label>}
      {isGroup && <p className="nr-help">Leave empty to move the list to Ungrouped.</p>}
      {error && <p className="nr-error" role="alert">{error}</p>}
      <div className="nr-form-footer"><button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="nr-button nr-button-primary" disabled={busy}>Save</button></div>
    </form>
  </FormDialog>;
}

const PRIORITY_NOTE = { High: 'High priority', Low: 'Low priority' };

// True when an open reminder's due moment (or snooze end) has passed.
export function isReminderOverdue(item, now) {
  const due = reminderDate(item);
  return Boolean(!item.is_completed && due && due < now);
}

function reminderLineMeta(item, now) {
  const parts = [];
  if (isReminderOverdue(item, now)) parts.push('Overdue');
  if (item.snoozed_until) parts.push(`Snoozed until ${reminderDate(item).toLocaleString()}`);
  else if (item.due_date) {
    const day = item.due_date === localDateString(now) ? 'Today' : formatDay(item.due_date);
    parts.push(`${day}${item.due_time ? ` · ${item.due_time.slice(0, 5)}` : ''}`);
  }
  if (item.recurrence) parts.push(`Repeats ${item.recurrence}`);
  if (PRIORITY_NOTE[item.priority]) parts.push(PRIORITY_NOTE[item.priority]);
  if (item.description) parts.push(item.description);
  return parts.join(' · ');
}

// One reminder as an editable line of text, like a checklist in a note.
// Enter or leaving the line saves the title (Enter then moves to the new-reminder
// line); Escape restores it; an empty title is not saved.
function ReminderLine({
  item, disabled, busy, now, onSave, onToggle, onDetails, onMove, onMoveUp, onMoveDown, onTrash, onEnter,
}) {
  const [draft, setDraft] = useState(item.title);
  const cancelled = useRef(false);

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

  const meta = reminderLineMeta(item, now);
  const overdue = isReminderOverdue(item, now);
  return <li className={`nr-line${item.is_completed ? ' nr-line-done' : ''}${overdue ? ' nr-line-overdue' : ''}`}>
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
            onEnter();
          } else if (event.key === 'Escape') {
            cancelled.current = true;
            event.currentTarget.blur();
          }
        }} />
      {meta && <small className={`nr-line-meta${item.priority === 'High' ? ' nr-priority-high' : ''}`}>{meta}</small>}
    </div>
    {!disabled && <div className="nr-line-actions">
      <button type="button" aria-label={`Move ${item.title} up`} title="Move up" disabled={busy || !onMoveUp} onClick={onMoveUp}>↑</button>
      <button type="button" aria-label={`Move ${item.title} down`} title="Move down" disabled={busy || !onMoveDown} onClick={onMoveDown}>↓</button>
      <button type="button" aria-label={`Details for ${item.title}`} title="Details" onClick={onDetails}>ⓘ</button>
      {onMove && <button type="button" aria-label={`Move ${item.title} to another list`} title="Move to another list"
        disabled={busy} onClick={onMove}>⇄</button>}
      <button type="button" aria-label={`Trash ${item.title}`} title="Move to trash" disabled={busy} onClick={onTrash}>×</button>
    </div>}
  </li>;
}

function ReminderListDetails({
  list, items, busy, now = new Date(), onAddItem, onEditItem, onUpdateItem, onTrashItem, onMoveItem, onReorderItems,
}) {
  // ↑/↓ swap a reminder with its visible neighbour when both can be edited and
  // both are open (or both completed), since completed reminders stay last.
  function neighbour(index, offset) {
    const item = items[index];
    const other = items[index + offset];
    return onReorderItems && other && other.access !== 'view' && item.access !== 'view'
      && other.is_completed === item.is_completed ? other : null;
  }

  const [newItem, setNewItem] = useState('');
  const newItemInput = useRef(null);
  const canAdd = list.access !== 'view';

  // "Call mom tomorrow 6pm" adds "Call mom" due tomorrow at 18:00.
  const quickAdd = parseReminderText(newItem, now);
  const quickAddPreview = newItem.trim() ? describeReminderQuickAdd(quickAdd, now) : '';

  async function addItem() {
    // The line stays enabled while a save runs (disabling it would drop the
    // cursor after Enter); just wait for that save before adding.
    if (!quickAdd.title || busy) return;
    if (await onAddItem(quickAdd, list.id)) setNewItem('');
    newItemInput.current?.focus();
  }

  return <ul className="nr-lines" aria-label={`${list.name} reminders`}>
    {items.map((item, index) => <ReminderLine key={item.id} item={item} busy={busy} now={now}
      disabled={item.access === 'view'}
      onMoveUp={neighbour(index, -1) ? () => onReorderItems([item.id, neighbour(index, -1).id]) : null}
      onMoveDown={neighbour(index, 1) ? () => onReorderItems([neighbour(index, 1).id, item.id]) : null}
      onSave={(title) => onUpdateItem(item, { title })}
      onToggle={() => onUpdateItem(item, { is_completed: !item.is_completed })}
      onDetails={() => onEditItem(item)} onTrash={() => onTrashItem(item)}
      onMove={onMoveItem ? () => onMoveItem(item) : null}
      onEnter={() => newItemInput.current?.focus()} />)}
    {canAdd && <li className="nr-line nr-line-new">
      <span className="nr-check nr-check-placeholder" aria-hidden="true" />
      <div className="nr-line-body">
        <input ref={newItemInput} className="nr-line-text" aria-label="New reminder"
          placeholder="New reminder (try “tomorrow 6pm”)" aria-describedby={quickAddPreview ? `${list.id}-quick-add` : undefined}
          maxLength={255} value={newItem} onChange={(event) => setNewItem(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              addItem();
            }
          }} />
        {quickAddPreview && <small id={`${list.id}-quick-add`} className="nr-line-meta">Due {quickAddPreview}</small>}
      </div>
    </li>}
    {!items.length && !canAdd && <li className="nr-note-list-empty">No items in this list.</li>}
  </ul>;
}

function MoveReminderDialog({ item, lists, busy, onSave, onClose }) {
  const [listId, setListId] = useState(lists[0].id);
  return <FormDialog title="Move to list" description={`Choose where “${item.title}” should go.`}
    onClose={onClose} isBusy={busy}>
    <form className="nr-form" onSubmit={(event) => { event.preventDefault(); onSave(listId); }}>
      <label>List<select value={listId} onChange={(event) => setListId(Number(event.target.value))}>
        {lists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
      </select></label>
      <div className="nr-form-footer"><button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="nr-button nr-button-primary" disabled={busy}>Move</button></div>
    </form>
  </FormDialog>;
}

export function ReminderListEditor({ list, busy, error, onSave, onClose }) {
  const [name, setName] = useState(list.name || '');
  return <FormDialog title={list.id ? 'Edit reminder list' : 'New reminder list'} onClose={onClose} isBusy={busy}>
    <form className="nr-form" onSubmit={(event) => {
      event.preventDefault();
      onSave(list.id, { name });
    }}>
      <label>List name<input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></label>
      {error && <p className="nr-error" role="alert">{error}</p>}
      <div className="nr-form-footer"><button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="nr-button nr-button-primary" disabled={busy}>Save list</button></div>
    </form>
  </FormDialog>;
}

export function ReminderEditor({ reminder, lists, busy, error, onSave, onClose }) {
  const [title, setTitle] = useState(reminder.title || '');
  const [description, setDescription] = useState(reminder.description || '');
  const [dueDate, setDueDate] = useState(reminder.due_date || '');
  const [dueTime, setDueTime] = useState(reminder.due_time?.slice(0, 5) || '');
  const [priority, setPriority] = useState(reminder.priority || 'Medium');
  const [recurrence, setRecurrence] = useState(reminder.recurrence || '');
  const [listId, setListId] = useState(reminder.list_id ?? lists.find((list) => list.is_default)?.id ?? '');
  return <FormDialog title={reminder.id ? 'Edit reminder' : 'New reminder'} onClose={onClose} isBusy={busy}>
    <form className="nr-form" onSubmit={(event) => {
      event.preventDefault();
      onSave(reminder.id, {
        title, description, due_date: dueDate || null, due_time: dueTime || null,
        priority, recurrence: recurrence || null, ...(listId ? { list_id: Number(listId) } : {}),
        ...(reminder.note_id ? { note_id: reminder.note_id } : {}),
      });
    }}>
      <label>Title<input placeholder="Reminder title" required maxLength={255} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      {lists.length > 0 && <label>List<select value={listId} onChange={(event) => setListId(event.target.value)}>
        {lists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
      </select></label>}
      <label>Notes <span className="nr-help">(optional)</span><textarea placeholder="Add notes for this item..." rows="3" value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      <div className="nr-form-row"><label>Due date<input type="date" required={Boolean(dueTime || recurrence)} value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>
        <label>Time <span className="nr-help">(optional)</span><input type="time" value={dueTime} onChange={(event) => setDueTime(event.target.value)} /></label></div>
      <div className="nr-form-row"><label>Priority<select value={priority} onChange={(event) => setPriority(event.target.value)}><option>Low</option><option>Medium</option><option>High</option></select></label>
        <label>Repeat<select value={recurrence} onChange={(event) => setRecurrence(event.target.value)}><option value="">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label></div>
      <p className="nr-help">Date and time are optional. A date is required for a time or repeat.</p>
      <p className="nr-help">Repeating reminders create their next occurrence when completed.</p>
      {error && <p className="nr-error" role="alert">{error}</p>}
      <div className="nr-form-footer"><button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="nr-button nr-button-primary" disabled={busy}>Save Reminder</button></div>
    </form>
  </FormDialog>;
}
