// One habit in depth: stats, a month calendar of its history (step back
// through earlier months), editing a past day's progress or note, and
// pause / resume. Opened from the Today dashboard and the habit lists.
import { useEffect, useState } from 'react';
import FormDialog from './FormDialog';
import { HabitDayControl, HabitIcon } from './HabitControls';
import {
  addDays, completionStats, dayStatus, describeGoal, describeSchedule, formatHabitDay, formatReminderTime,
  habitEntry, habitProgress, habitStreaks, isMeasured, monthRange, parseLocalDate, pauseOn, percent, weekdayOf,
} from './habits';

export const STATUS_LABELS = {
  done: 'Done', missed: 'Missed', vacation: 'Vacation', paused: 'Paused', open: 'Open today',
  future: 'Coming up', off: 'Not scheduled',
};
const RANGE = { month: 'short', day: 'numeric', year: 'numeric' };

function HabitMonth({ habit, today, vacations, month, onMonth, selected, onSelect }) {
  const { from, to } = monthRange(month);
  const days = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  const title = parseLocalDate(from).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return <section className="habit-month" aria-label={`${habit.name} in ${title}`}>
    <div className="nr-calendar-header">
      <button type="button" aria-label="Previous month" disabled={from <= habit.start_date}
        onClick={() => onMonth(addDays(from, -1))}>‹</button>
      <h4>{title}</h4>
      <button type="button" aria-label="Next month" onClick={() => onMonth(addDays(to, 1))}>›</button>
    </div>
    <div className="habit-month-grid">
      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, index) => <span className="nr-weekday" key={index}>{label}</span>)}
      {Array.from({ length: weekdayOf(from) }, (_, index) => <span key={`blank-${index}`} />)}
      {days.map((day) => {
        const status = dayStatus(habit, day, today, vacations);
        const progress = isMeasured(habit) && status !== 'off' ? habitProgress(habit, day) : null;
        const note = habitEntry(habit, day).note;
        const selectable = status !== 'off' && day <= today;
        return <button type="button" key={day}
          className={`habit-cal-day habit-day-${status}${selected === day ? ' nr-date-selected' : ''}`}
          aria-pressed={selected === day} disabled={!selectable}
          aria-label={`${formatHabitDay(day)}: ${STATUS_LABELS[status]}${progress ? `, ${progress.text}` : ''}${note ? ', has a note' : ''}`}
          onClick={() => onSelect(day)}>
          <span>{Number(day.slice(8))}</span>
          {note && <i className="habit-note-dot" aria-hidden="true" />}
        </button>;
      })}
    </div>
  </section>;
}

function DayEditor({ habit, day, today, vacations, busy, disabled, onUpdate }) {
  const entry = habitEntry(habit, day);
  const [note, setNote] = useState(entry.note);
  useEffect(() => { setNote(entry.note); }, [entry.note, day]);
  const status = dayStatus(habit, day, today, vacations);
  return <div className="habit-day-editor" aria-label={`Record for ${formatHabitDay(day)}`} role="group">
    <div className="habit-day-editor-head">
      <strong>{formatHabitDay(day)}</strong>
      <span className={`habit-status-chip habit-day-${status}`}>{STATUS_LABELS[status]}</span>
    </div>
    <HabitDayControl habit={habit} day={day} today={today} busy={busy} disabled={disabled} onUpdate={onUpdate} />
    <label className="habit-note-field">Note for this day <span className="nr-help">(optional)</span>
      <textarea rows="2" maxLength={500} value={note} disabled={disabled}
        placeholder="How did it go?" onChange={(event) => setNote(event.target.value)} /></label>
    {note !== entry.note && <div className="nr-chip-row">
      <button type="button" className="nr-chip" disabled={busy} onClick={() => onUpdate({ note })}>Save note</button>
      <button type="button" className="nr-link" onClick={() => setNote(entry.note)}>Cancel</button>
    </div>}
  </div>;
}

export function PauseDialog({ habit, today, busy, onSave, onClose }) {
  const [mode, setMode] = useState('date');
  const [until, setUntil] = useState(addDays(today, 6));
  return <FormDialog title={`Pause ${habit.name}`} description="Paused days are not counted as missed and do not break your streak."
    onClose={onClose} isBusy={busy}>
    <form className="nr-form" onSubmit={(event) => {
      event.preventDefault();
      onSave(mode === 'date' ? until : null);
    }}>
      <fieldset className="nr-scope">
        <legend>Pause from today</legend>
        <label><input type="radio" name="pause-mode" checked={mode === 'date'} onChange={() => setMode('date')} /> Until a date</label>
        {mode === 'date' && <input type="date" aria-label="Pause until" min={today} required value={until}
          onChange={(event) => setUntil(event.target.value)} />}
        <label><input type="radio" name="pause-mode" checked={mode === 'open'} onChange={() => setMode('open')} /> Until I resume it</label>
      </fieldset>
      <div className="nr-form-footer"><button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="nr-button nr-button-primary" disabled={busy}>Pause habit</button></div>
    </form>
  </FormDialog>;
}

export function HabitDetail({
  habit, today, vacations = [], busy, onUpdateDay, onEdit, onArchive, onDelete, onShare, onPause, onResume, onClose,
}) {
  const [month, setMonth] = useState(today);
  const [selected, setSelected] = useState(today >= habit.start_date ? today : null);
  const streaks = habitStreaks(habit, today, vacations);
  const allTime = completionStats(habit, habit.start_date, today, today, vacations);
  const pause = pauseOn(habit, today);
  const editable = habit.access !== 'view';
  const goal = describeGoal(habit);
  return <FormDialog title={habit.name} description={describeSchedule(habit)} onClose={onClose} isBusy={busy}>
    <div className="habit-detail">
      <div className="habit-detail-tags">
        <HabitIcon habit={habit} muted={Boolean(pause)} />
        {goal && <span className="habit-tag">Goal: {goal}</span>}
        {habit.category && <span className="habit-tag">{habit.category}</span>}
        {habit.reminder_time && <span className="habit-tag">Reminder {formatReminderTime(habit.reminder_time)}</span>}
        {habit.end_date && <span className="habit-tag">Ends {formatHabitDay(habit.end_date, RANGE)}</span>}
      </div>
      {pause && <p className="habit-paused-note" role="status">
        Paused {pause.until ? `until ${formatHabitDay(pause.until, RANGE)}` : 'until you resume it'}.
        {editable && <> <button type="button" className="nr-link" disabled={busy} onClick={onResume}>Resume now</button></>}
      </p>}
      {habit.description && <p className="nr-help">{habit.description}</p>}
      <dl className="habit-stats">
        <div><dt>Current streak</dt><dd>{streaks.current}</dd></div>
        <div><dt>Longest streak</dt><dd>{streaks.longest}</dd></div>
        <div><dt>Completion</dt><dd>{percent(allTime)}%</dd></div>
        <div><dt>Total done</dt><dd>{habit.completed_dates.length}</dd></div>
      </dl>
      <p className="nr-help">Streaks count scheduled days in a row. Days off, paused days, and vacations never break them.</p>
      <HabitMonth habit={habit} today={today} vacations={vacations} month={month} onMonth={setMonth}
        selected={selected} onSelect={setSelected} />
      {selected && <DayEditor key={selected} habit={habit} day={selected} today={today} vacations={vacations}
        busy={busy} disabled={!editable} onUpdate={(changes) => onUpdateDay(selected, changes)} />}
      <div className="nr-form-footer habit-detail-actions">
        {editable && !habit.is_archived && (pause
          ? <button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onResume}>Resume</button>
          : <button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onPause}>Pause…</button>)}
        {editable && <button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onArchive}>
          {habit.is_archived ? 'Restore' : 'Archive'}
        </button>}
        {habit.is_owner && <button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onShare}>Share</button>}
        {habit.is_owner && <button type="button" className="nr-button nr-button-secondary" disabled={busy} onClick={onDelete}>Delete</button>}
        {editable && <button type="button" className="nr-button nr-button-primary" disabled={busy} onClick={onEdit}>Edit habit</button>}
      </div>
    </div>
  </FormDialog>;
}
