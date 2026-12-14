// Create or edit a habit. Only a name is needed; everything else has a
// sensible default and lives under "More details".
import { useId, useState } from 'react';
import FormDialog from './FormDialog';
import {
  GOAL_TYPES, HABIT_CATEGORIES, HABIT_COLORS, HABIT_ICONS, SCHEDULE_OPTIONS, WEEKDAYS,
  scheduleChoice, scheduleFields, weekdayOf,
} from './habits';

export const DEFAULT_HABIT_LIST = 'Personal';

function ScheduleFields({ choice, setChoice, days, setDays, interval, setInterval, monthDays, setMonthDays, today }) {
  function toggleDay(value) {
    setDays((current) => {
      if (choice === 'weekly') return [value];
      return current.includes(value)
        ? current.filter((day) => day !== value)
        : [...current, value].sort((first, second) => first - second);
    });
  }
  function toggleMonthDay(value) {
    setMonthDays((current) => (current.includes(value)
      ? current.filter((day) => day !== value)
      : [...current, value].sort((first, second) => first - second)));
  }
  return <>
    <label>Repeats<select value={choice} onChange={(event) => {
      const next = event.target.value;
      setChoice(next);
      if (next === 'weekly') setDays((current) => (current.length ? current.slice(0, 1) : [weekdayOf(today)]));
      if (next === 'custom') setDays((current) => (current.length ? current : [weekdayOf(today)]));
      if (next === 'monthly') setMonthDays((current) => (current.length ? current : [Number(today.slice(8))]));
    }}>
      {SCHEDULE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select></label>
    {(choice === 'weekly' || choice === 'custom') && <fieldset className="habit-fieldset">
      <legend>{choice === 'weekly' ? 'Day of the week' : 'Days of the week'}</legend>
      <div className="habit-day-chips">
        {WEEKDAYS.map((weekday) => <button type="button" key={weekday.value}
          className={days.includes(weekday.value) ? 'habit-day-chip habit-day-chip-active' : 'habit-day-chip'}
          aria-pressed={days.includes(weekday.value)} aria-label={weekday.long}
          onClick={() => toggleDay(weekday.value)}>{weekday.short}</button>)}
      </div>
    </fieldset>}
    {choice === 'interval' && <label className="habit-inline-field">Every
      <span><input type="number" min="2" max="365" value={interval} onChange={(event) => setInterval(event.target.value)} /> days</span></label>}
    {choice === 'monthly' && <fieldset className="habit-fieldset">
      <legend>Days of the month</legend>
      <div className="habit-day-chips habit-month-chips">
        {Array.from({ length: 31 }, (_, index) => index + 1).map((value) => <button type="button" key={value}
          className={monthDays.includes(value) ? 'habit-day-chip habit-day-chip-active' : 'habit-day-chip'}
          aria-pressed={monthDays.includes(value)} aria-label={`Day ${value}`}
          onClick={() => toggleMonthDay(value)}>{value}</button>)}
      </div>
      <p className="help-text">The 29th–31st fall on the last day of shorter months.</p>
    </fieldset>}
  </>;
}

export function HabitEditor({ habit, today, busy, error, groupNames = [], onSave, onClose }) {
  const isNew = !habit.id;
  const [name, setName] = useState(habit.name || '');
  const [icon, setIcon] = useState(habit.icon || '');
  const [description, setDescription] = useState(habit.description || '');
  const [groupName, setGroupName] = useState(habit.group_name || DEFAULT_HABIT_LIST);
  const [category, setCategory] = useState(habit.category || '');
  const [color, setColor] = useState(habit.color || '');
  const [goalType, setGoalType] = useState(habit.goal_type || 'check');
  const [target, setTarget] = useState(habit.target_value ?? '');
  const [unit, setUnit] = useState(habit.target_unit || '');
  const [choice, setChoice] = useState(scheduleChoice(habit));
  const [days, setDays] = useState(habit.schedule_days || []);
  const [interval, setInterval] = useState(habit.schedule_interval || 2);
  const [monthDays, setMonthDays] = useState(habit.schedule_month_days || []);
  const [reminderTime, setReminderTime] = useState(habit.reminder_time || '');
  const [startDate, setStartDate] = useState(habit.start_date || today);
  const [endDate, setEndDate] = useState(habit.end_date || '');
  const [localError, setLocalError] = useState('');
  const groupListId = useId();
  const categoryListId = useId();

  function submit(event) {
    event.preventDefault();
    const problem = !name.trim() ? 'Enter a habit name.'
      : (choice === 'weekly' && days.length !== 1) ? 'Choose a day of the week.'
        : (choice === 'custom' && !days.length) ? 'Choose at least one day of the week.'
          : (choice === 'interval' && !(Number(interval) >= 2 && Number(interval) <= 365)) ? 'Repeat every 2 to 365 days.'
            : (choice === 'monthly' && !monthDays.length) ? 'Choose at least one day of the month.'
              : (goalType !== 'check' && !(Number(target) > 0)) ? 'Enter a target greater than 0.'
                : (endDate && endDate < startDate) ? 'The end date cannot be before the start date.' : '';
    if (problem) {
      setLocalError(problem);
      return;
    }
    setLocalError('');
    onSave(habit.id, {
      name: name.trim(),
      icon: icon || null,
      description: description.trim(),
      group_name: groupName.trim() || DEFAULT_HABIT_LIST,
      category: category.trim() || null,
      color: color || null,
      goal_type: goalType,
      ...(goalType !== 'check' ? { target_value: Number(target), target_unit: goalType === 'count' ? unit.trim() || null : null } : {}),
      ...scheduleFields(choice, { days, interval: Number(interval), monthDays }),
      reminder_time: reminderTime || null,
      start_date: startDate,
      end_date: endDate || null,
    });
  }

  return <FormDialog title={isNew ? 'New habit' : 'Edit habit'} onClose={onClose} isBusy={busy}>
    <form className="nr-form habit-form" onSubmit={submit}>
      <label>Name<input placeholder="e.g. Drink water" required maxLength={100} value={name}
        onChange={(event) => setName(event.target.value)} /></label>
      <fieldset className="habit-icon-picker">
        <legend>Icon <span className="help-text">(optional)</span></legend>
        <div className="habit-icon-row">
          {HABIT_ICONS.map((value) => <button type="button" key={value} aria-label={`Icon ${value}`}
            aria-pressed={icon === value} className={`habit-icon-choice${icon === value ? ' habit-icon-choice-active' : ''}`}
            onClick={() => setIcon(icon === value ? '' : value)}>{value}</button>)}
        </div>
      </fieldset>
      <div className="nr-form-row">
        <label>Goal<select value={goalType} onChange={(event) => setGoalType(event.target.value)}>
          {GOAL_TYPES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select></label>
        {goalType !== 'check' && <label>Target {goalType === 'duration' ? '(minutes)' : ''}
          <input type="number" min="1" step="any" required value={target} onChange={(event) => setTarget(event.target.value)} /></label>}
      </div>
      {goalType === 'count' && <label>Unit <span className="help-text">(e.g. glasses, pages, steps)</span>
        <input maxLength={20} value={unit} placeholder="times" onChange={(event) => setUnit(event.target.value)} /></label>}
      <ScheduleFields choice={choice} setChoice={setChoice} days={days} setDays={setDays} interval={interval}
        setInterval={setInterval} monthDays={monthDays} setMonthDays={setMonthDays} today={today} />
      <details className="nr-more-details" open={!isNew || undefined}>
        <summary>More details</summary>
        <div className="nr-more-details-body">
          <div className="nr-form-row">
            <label>List <span className="help-text">(empty means {DEFAULT_HABIT_LIST})</span>
              <input list={groupListId} maxLength={100} placeholder={DEFAULT_HABIT_LIST} value={groupName}
                onChange={(event) => setGroupName(event.target.value)} />
              <datalist id={groupListId}>{groupNames.map((value) => <option key={value} value={value} />)}</datalist></label>
            <label>Category <span className="help-text">(optional)</span>
              <input list={categoryListId} maxLength={40} value={category} placeholder="e.g. Health"
                onChange={(event) => setCategory(event.target.value)} />
              <datalist id={categoryListId}>{HABIT_CATEGORIES.map((value) => <option key={value} value={value} />)}</datalist></label>
          </div>
          <fieldset className="nr-color-picker">
            <legend>Color <span className="help-text">(Theme follows your family's theme color)</span></legend>
            <label className="nr-color-swatch nr-color-swatch-theme" title="Theme color">
              <input type="radio" name="habit-color" value="" checked={!color}
                onChange={() => setColor('')} aria-label="Theme color" />
            </label>
            {HABIT_COLORS.map((value) => <label key={value} className={`nr-color-swatch nr-list-color-${value}`}>
              <input type="radio" name="habit-color" value={value} checked={color === value}
                onChange={() => setColor(value)} aria-label={value} />
            </label>)}
          </fieldset>
          <div className="nr-form-row">
            <label>Start date<input type="date" required value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
            <label>End date <span className="help-text">(optional)</span>
              <input type="date" min={startDate} value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label>
          </div>
          <label>Reminder <span className="help-text">(optional; uses your reminder notification settings)</span>
            <input type="time" value={reminderTime} onChange={(event) => setReminderTime(event.target.value)} /></label>
          <label>Notes <span className="help-text">(optional)</span>
            <textarea rows="2" maxLength={500} placeholder="Why this habit matters, tips..." value={description}
              onChange={(event) => setDescription(event.target.value)} /></label>
          {!isNew && <p className="help-text">Schedule changes apply from today; past days keep the schedule they had.</p>}
        </div>
      </details>
      {(localError || error) && <p className="form-error" role="alert">{localError || error}</p>}
      <div className="form-footer">
        <button type="button" className="form-button form-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="form-button form-button-primary" disabled={busy}>Save Habit</button>
      </div>
    </form>
  </FormDialog>;
}
