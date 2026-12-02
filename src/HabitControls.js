// Small habit building blocks shared by the Today dashboard, lists, calendar,
// and detail views: the icon badge, the completion check, and the progress
// stepper for count and duration habits.
import { useEffect, useState } from 'react';
import { formatHabitDay, goalUnit, habitEntry, habitIconText, habitProgress, isMeasured } from './habits';

const DAY_LABEL = { weekday: 'long', month: 'short', day: 'numeric' };

// A habit's own color when one was chosen in the editor; otherwise the family theme color.
// `muted` greys the icon out, e.g. for a paused habit.
export function HabitIcon({ habit, size = 'normal', muted = false }) {
  return <span aria-hidden="true"
    className={`habit-icon icon-badge icon-badge-${habit.color || 'brand'}${size === 'small' ? ' habit-icon-small' : ''}${muted ? ' habit-icon-muted' : ''}`}>
    {habitIconText(habit)}
  </span>;
}

// One tap marks the day done (or undoes it). Future days cannot be completed.
export function HabitCheck({ habit, day, today, busy, disabled, onToggle }) {
  const done = habitEntry(habit, day).done;
  return <button type="button" className={`habit-check${done ? ' habit-check-done' : ''}`}
    aria-pressed={done} aria-label={`${done ? 'Undo' : 'Complete'} ${habit.name} for ${formatHabitDay(day, DAY_LABEL)}`}
    disabled={disabled || busy || day > today} onClick={() => onToggle(!done)}>{done ? '✓' : ''}</button>;
}

// − value + for measured habits; the value can also be typed. Counts step by 1,
// durations by 5 minutes. Reaching the target marks the day done.
export function HabitStepper({ habit, day, today, busy, disabled, onSetValue }) {
  const progress = habitProgress(habit, day);
  const [draft, setDraft] = useState(String(progress.value));
  useEffect(() => { setDraft(String(progress.value)); }, [progress.value]);
  const step = habit.goal_type === 'duration' ? 5 : 1;
  const locked = disabled || busy || day > today;
  const commit = (value) => {
    const next = Math.max(0, Math.round(Number(value) * 100) / 100);
    if (Number.isFinite(next) && next !== progress.value) onSetValue(next);
    else setDraft(String(progress.value));
  };
  return <div className={`habit-stepper${progress.percent >= 100 ? ' habit-stepper-done' : ''}`}
    role="group" aria-label={`${habit.name} progress: ${progress.text}`}>
    <button type="button" aria-label={`Less ${habit.name}`} disabled={locked || progress.value <= 0}
      onClick={() => commit(progress.value - step)}>−</button>
    <input type="number" min="0" step="any" inputMode="decimal" aria-label={`${habit.name} amount (${goalUnit(habit)})`}
      value={draft} disabled={locked} onChange={(event) => setDraft(event.target.value)}
      onBlur={(event) => commit(event.target.value)}
      onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }} />
    <span className="habit-stepper-target">/ {progress.target} {goalUnit(habit)}</span>
    <button type="button" aria-label={`More ${habit.name}`} disabled={locked}
      onClick={() => commit(progress.value + step)}>+</button>
  </div>;
}

// The right control for a habit: a check, or a stepper plus a check.
export function HabitDayControl({ habit, day, today, busy, disabled, onUpdate }) {
  if (!isMeasured(habit)) {
    return <HabitCheck habit={habit} day={day} today={today} busy={busy} disabled={disabled}
      onToggle={(completed) => onUpdate({ completed })} />;
  }
  return <div className="habit-measured-control">
    <HabitStepper habit={habit} day={day} today={today} busy={busy} disabled={disabled}
      onSetValue={(value) => onUpdate({ value })} />
    <HabitCheck habit={habit} day={day} today={today} busy={busy} disabled={disabled}
      onToggle={(completed) => onUpdate({ completed })} />
  </div>;
}

// A progress ring: `percent` 0–100 with a label in the middle.
export function ProgressRing({ percent, label, valueText, size = 'normal' }) {
  return <div className={`habit-ring${size === 'large' ? ' habit-ring-large' : ''}`} role="progressbar"
    aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={valueText}
    style={{ background: `conic-gradient(var(--family-primary) ${percent * 3.6}deg, var(--family-tint) 0deg)` }}>
    <span>{percent}%</span>
  </div>;
}
