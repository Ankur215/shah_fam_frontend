// Dialogs for creating and editing reminders: the full editor (with an
// expandable details section) and reminder notification settings.
import { useState } from 'react';
import FormDialog from './FormDialog';
import {
  DEFAULT_NOTIFICATION_SETTINGS, isValidTime, readNotificationSettings, saveNotificationSettings, useNotificationPermission,
} from './reminderNotifications';
import {
  PRIORITIES, REPEAT_UNITS, WEEKDAY_NAMES, dateShortcuts, describeRepeat, formatDay, parseLocalDate,
} from './reminderDates';
import { BellIcon, SettingsIcon } from './icons';

const REPEAT_CHOICES = [
  ['', 'Never'], ['daily', 'Daily'], ['weekdays', 'Weekdays'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly'],
];

let subtaskCounter = 0;
function newSubtaskId() {
  subtaskCounter += 1;
  return `s${Date.now().toString(36)}${subtaskCounter}`;
}

// "work, #home  errands" -> ['work', 'home', 'errands']
export function parseTagText(value) {
  const seen = new Map();
  value.split(/[\s,]+/).map((tag) => tag.replace(/^#+/, '').trim()).filter(Boolean)
    .forEach((tag) => { if (!seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag); });
  return [...seen.values()];
}

function DateShortcuts({ value, onChange, now }) {
  return <div className="nr-chip-row" role="group" aria-label="Quick dates">
    {dateShortcuts(now).map((shortcut) => <button type="button" key={shortcut.key} className="nr-chip"
      aria-pressed={value === shortcut.value} onClick={() => onChange(shortcut.value)}>{shortcut.label}</button>)}
    <button type="button" className="nr-chip" aria-pressed={!value} onClick={() => onChange('')}>No date</button>
  </div>;
}

// Steps inside a reminder. Completing every step does not complete the reminder.
export function SubtaskEditor({ subtasks, onChange, disabled }) {
  const [draft, setDraft] = useState('');
  function add() {
    const title = draft.trim();
    if (!title) return;
    onChange([...subtasks, { id: newSubtaskId(), title, done: false }]);
    setDraft('');
  }
  const done = subtasks.filter((step) => step.done).length;
  return <fieldset className="nr-subtasks" disabled={disabled}>
    <legend>Subtasks {subtasks.length > 0 && <span className="help-text">({done} of {subtasks.length} done)</span>}</legend>
    <ul>
      {subtasks.map((step) => <li key={step.id}>
        <input type="checkbox" checked={step.done} aria-label={`Done: ${step.title}`}
          onChange={(event) => onChange(subtasks.map((item) => item.id === step.id ? { ...item, done: event.target.checked } : item))} />
        <input value={step.title} maxLength={255} aria-label={`Subtask ${step.title}`}
          onChange={(event) => onChange(subtasks.map((item) => item.id === step.id ? { ...item, title: event.target.value } : item))} />
        <button type="button" className="nr-icon-button" aria-label={`Remove subtask ${step.title}`}
          onClick={() => onChange(subtasks.filter((item) => item.id !== step.id))}>×</button>
      </li>)}
    </ul>
    <div className="nr-subtask-add">
      <input value={draft} maxLength={255} placeholder="Add a step" aria-label="New subtask"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} />
      <button type="button" className="form-button form-button-secondary" onClick={add} disabled={!draft.trim()}>Add</button>
    </div>
  </fieldset>;
}

function RepeatFields({ repeat, setRepeat, dueDate }) {
  const unit = REPEAT_UNITS[repeat.recurrence];
  const anchorDay = dueDate ? (parseLocalDate(dueDate).getDay() + 6) % 7 : null;
  function toggleDay(day) {
    // With no days chosen, the due date's weekday is the implied one.
    const current = repeat.days.length || anchorDay === null ? repeat.days : [anchorDay];
    const days = current.includes(day) ? current.filter((item) => item !== day) : [...current, day];
    setRepeat({ ...repeat, days: days.sort((a, b) => a - b) });
  }
  return <div className="nr-repeat">
    <label>Repeat<select value={repeat.recurrence} onChange={(event) => setRepeat({ ...repeat, recurrence: event.target.value })}>
      {REPEAT_CHOICES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    {unit && <label className="nr-repeat-interval">Every
      <span><input type="number" min="1" max="365" value={repeat.interval}
        onChange={(event) => setRepeat({ ...repeat, interval: event.target.value })} />
        {Number(repeat.interval) === 1 ? unit[0] : unit[1]}</span></label>}
    {repeat.recurrence === 'weekly' && <div className="nr-chip-row" role="group" aria-label="Repeat on">
      {WEEKDAY_NAMES.map((name, day) => {
        const on = repeat.days.length ? repeat.days.includes(day) : day === anchorDay;
        return <button type="button" key={name} className="nr-chip" aria-pressed={on} onClick={() => toggleDay(day)}>{name}</button>;
      })}
    </div>}
    {repeat.recurrence && <label>End repeat <span className="help-text">(optional)</span>
      <input type="date" min={dueDate || undefined} value={repeat.end}
        onChange={(event) => setRepeat({ ...repeat, end: event.target.value })} /></label>}
  </div>;
}

// The full editor. Only the title is needed; everything else is optional and
// the less-used fields sit in an expandable "More details" section.
export function ReminderEditor({ reminder, lists, busy, error, onSave, onClose, now = new Date() }) {
  const [title, setTitle] = useState(reminder.title || '');
  const [description, setDescription] = useState(reminder.description || '');
  const [dueDate, setDueDate] = useState(reminder.due_date || '');
  const [dueTime, setDueTime] = useState(reminder.due_time?.slice(0, 5) || '');
  const [priority, setPriority] = useState(reminder.priority || 'None');
  const [flagged, setFlagged] = useState(Boolean(reminder.is_flagged));
  const [tagText, setTagText] = useState((reminder.tags || []).join(', '));
  const [subtasks, setSubtasks] = useState(reminder.subtasks || []);
  const [repeat, setRepeat] = useState({
    recurrence: reminder.recurrence || '',
    interval: reminder.recurrence_interval || 1,
    days: reminder.recurrence_days || [],
    end: reminder.recurrence_end || '',
  });
  const [scope, setScope] = useState('occurrence');
  const [listId, setListId] = useState(reminder.list_id ?? '');
  const hasDetails = Boolean(reminder.recurrence || (reminder.priority && reminder.priority !== 'None')
    || reminder.tags?.length || reminder.subtasks?.length);
  const ruleChanged = repeat.recurrence !== (reminder.recurrence || '')
    || Number(repeat.interval) !== (reminder.recurrence_interval || 1)
    || repeat.days.join() !== (reminder.recurrence_days || []).join();
  // Moving one date of a repeating series asks whether later dates move too.
  const askScope = Boolean(reminder.id && reminder.recurrence && repeat.recurrence && !ruleChanged
    && dueDate && dueDate !== reminder.due_date);
  const repeatPreview = describeRepeat({
    recurrence: repeat.recurrence, recurrence_interval: Number(repeat.interval) || 1,
    recurrence_days: repeat.days, recurrence_end: repeat.end,
  });

  function submit(event) {
    event.preventDefault();
    const interval = Math.min(365, Math.max(1, Math.round(Number(repeat.interval)) || 1));
    onSave(reminder.id, {
      title, description, due_date: dueDate || null, due_time: dueTime || null,
      priority, is_flagged: flagged, tags: parseTagText(tagText),
      subtasks: subtasks.filter((step) => step.title.trim()),
      recurrence: repeat.recurrence || null,
      ...(repeat.recurrence ? {
        recurrence_interval: interval,
        recurrence_days: repeat.recurrence === 'weekly' ? repeat.days : [],
        recurrence_end: repeat.end || null,
      } : {}),
      ...(listId && Number(listId) !== reminder.list_id ? { list_id: Number(listId) } : {}),
      ...(askScope ? { this_occurrence_only: scope === 'occurrence' } : {}),
    });
  }

  return <FormDialog title={reminder.id ? 'Edit reminder' : 'New reminder'} onClose={onClose} isBusy={busy}>
    <form className="nr-form nr-reminder-form" onSubmit={submit}>
      <label>Title<input placeholder="Reminder title" required maxLength={255} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <label>Notes <span className="help-text">(optional)</span><textarea placeholder="Add notes for this item..." rows="3" value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      <DateShortcuts value={dueDate} now={now} onChange={(value) => {
        setDueDate(value);
        if (!value) { setDueTime(''); setRepeat({ ...repeat, recurrence: '' }); }
      }} />
      <div className="nr-form-row">
        <label>Due date<input type="date" required={Boolean(dueTime || repeat.recurrence)} value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>
        <label>Time <span className="help-text">(optional)</span><input type="time" value={dueTime} onChange={(event) => setDueTime(event.target.value)} /></label>
      </div>
      {dueDate && <p className="help-text nr-inline-help">
        {dueTime ? <>Alerts at {dueTime} on {formatDay(dueDate)}. <button type="button" className="nr-link" onClick={() => setDueTime('')}>Make all-day</button></>
          : 'All-day reminder: due any time that day.'}
      </p>}
      {askScope && <fieldset className="nr-scope">
        <legend>This reminder repeats. Change the date for:</legend>
        <label><input type="radio" name="scope" checked={scope === 'occurrence'} onChange={() => setScope('occurrence')} /> This reminder only</label>
        <label><input type="radio" name="scope" checked={scope === 'series'} onChange={() => setScope('series')} /> This and all later reminders</label>
      </fieldset>}
      <label className="nr-check-label"><input type="checkbox" checked={flagged} onChange={(event) => setFlagged(event.target.checked)} /> Flag this reminder</label>
      <details className="nr-more-details" open={hasDetails || undefined}>
        <summary>More details</summary>
        <div className="nr-more-details-body">
          <div className="nr-form-row">
            {lists.length > 0 && <label>List<select value={listId} required={!reminder.id} onChange={(event) => setListId(event.target.value)}>
              <option value="">Choose a list</option>
              {reminder.list_id && !lists.some((list) => list.id === reminder.list_id) && <option value={reminder.list_id}>Current list</option>}
              {lists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
            </select></label>}
            <label>Priority<select value={priority} onChange={(event) => setPriority(event.target.value)}>
              {PRIORITIES.map((value) => <option key={value} value={value}>{value}</option>)}
            </select></label>
          </div>
          <label>Tags <span className="help-text">(separate with spaces or commas)</span>
            <input value={tagText} placeholder="e.g. work, health" onChange={(event) => setTagText(event.target.value)} /></label>
          <RepeatFields repeat={repeat} setRepeat={setRepeat} dueDate={dueDate} />
          {repeatPreview && <p className="help-text">{repeatPreview}. Completing it adds the next one.</p>}
          <SubtaskEditor subtasks={subtasks} onChange={setSubtasks} />
        </div>
      </details>
      <p className="help-text">Date and time are optional. A date is required for a time or repeat.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-footer"><button type="button" className="form-button form-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="form-button form-button-primary" disabled={busy}>Save Reminder</button></div>
    </form>
  </FormDialog>;
}

const PERMISSION_TEXT = {
  granted: 'Browser notifications are allowed.',
  denied: 'Browser notifications are blocked for this site. Allow them in your browser’s site settings to get system alerts.',
  default: 'Browser notifications are not turned on yet.',
  unsupported: 'This browser does not support notifications.',
};

export function NotificationSettingsDialog({ onClose, onPermissionChange }) {
  const [settings, setSettings] = useState(readNotificationSettings);
  const [permission, request] = useNotificationPermission();
  const update = (changes) => setSettings((current) => ({ ...current, ...changes }));

  async function requestPermission() {
    onPermissionChange?.(await request());
  }

  return <FormDialog title="Reminder notifications" onClose={onClose}>
    <form className="nr-form" onSubmit={(event) => {
      event.preventDefault();
      saveNotificationSettings({ ...settings, allDayTime: isValidTime(settings.allDayTime) ? settings.allDayTime : DEFAULT_NOTIFICATION_SETTINGS.allDayTime });
      onClose();
    }}>
      <p className="help-text">{PERMISSION_TEXT[permission]}{' '}
        {permission === 'default' && <button type="button" className="nr-link" onClick={requestPermission}>Allow notifications</button>}</p>
      <p className="help-text">Alerts appear while this app is open in a browser tab. These settings apply to this browser only.</p>
      <label className="nr-check-label"><input type="checkbox" checked={settings.enabled}
        onChange={(event) => update({ enabled: event.target.checked })} /> Alert me when reminders are due</label>
      <fieldset className="nr-settings-group" disabled={!settings.enabled}>
        <label>Alert time for all-day reminders<input type="time" required value={settings.allDayTime}
          onChange={(event) => update({ allDayTime: event.target.value })} /></label>
        <label className="nr-check-label"><input type="checkbox" checked={settings.silent}
          onChange={(event) => update({ silent: event.target.checked })} /> Silent alerts (no sound)</label>
        <label className="nr-check-label"><input type="checkbox" checked={settings.missedSummary}
          onChange={(event) => update({ missedSummary: event.target.checked })} /> When I open the app, summarize reminders I missed</label>
        <label className="nr-check-label"><input type="checkbox" checked={settings.inApp}
          onChange={(event) => update({ inApp: event.target.checked })} /> Show alerts inside the app when browser notifications are off</label>
      </fieldset>
      <div className="form-footer"><button type="button" className="form-button form-button-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="form-button form-button-primary">Save settings</button></div>
    </form>
  </FormDialog>;
}

// "Turn on notifications" (while the browser has not been asked), a note when
// they are blocked, and "Notification settings". Reminders and Habits share
// these, because both use the same notifications.
export function NotificationButtons({ turnOnLabel = 'Turn on notifications' }) {
  const [permission, request, setPermission] = useNotificationPermission();
  const [settingsOpen, setSettingsOpen] = useState(false);
  return <>
    {permission === 'default' && <button type="button" className="secondary-button" title={turnOnLabel} onClick={request}><BellIcon /><span className="button-label">{turnOnLabel}</span></button>}
    {permission === 'denied' && <span className="help-text nr-notification-warning">Browser notifications are blocked.{' '}
      {!readNotificationSettings().inApp && 'Turn on in-app alerts in Notification settings.'}</span>}
    <button type="button" className="secondary-button nr-icon-only-button" title="Notification settings" onClick={() => setSettingsOpen(true)}><SettingsIcon /><span className="button-label">Notification settings</span></button>
    {settingsOpen && <NotificationSettingsDialog onClose={() => setSettingsOpen(false)} onPermissionChange={setPermission} />}
  </>;
}
