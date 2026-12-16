// The Today dashboard: today's progress, a week strip to look back and ahead,
// and the habits scheduled for the chosen day, completed with one tap.
import { useState } from 'react';
import { HabitCheck, HabitIcon, HabitStepper, ProgressRing } from './HabitControls';
import EmptyState from './EmptyState';
import SwipeRow from './SwipeRow';
import {
  addDays, daySummary, describeGoal, describeSchedule, formatHabitDay, habitProgress, habitStreaks,
  describePause, isDoneOn, isMeasured, matchesHabitSearch, pauseOn, percent, vacationOn, weekStart,
} from './habits';

const RANGE = { month: 'short', day: 'numeric' };

function WeekStrip({ habits, today, vacations, selected, onSelect }) {
  const [monday, setMonday] = useState(() => weekStart(selected));
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  return <nav className="habit-week" aria-label="Week">
    <button type="button" className="habit-week-nav" aria-label="Previous week" onClick={() => setMonday(addDays(monday, -7))}>‹</button>
    <div className="habit-week-days">
      {days.map((day) => {
        const summary = daySummary(habits, day, today, vacations);
        const value = summary.due ? Math.round((summary.done / summary.due) * 100) : 0;
        const label = formatHabitDay(day, { weekday: 'short' });
        return <button type="button" key={day} aria-pressed={selected === day}
          className={`habit-week-day${selected === day ? ' habit-week-day-selected' : ''}${day === today ? ' habit-week-day-today' : ''}`}
          aria-label={`${formatHabitDay(day)}${summary.due ? `, ${summary.done} of ${summary.due} done` : ', nothing scheduled'}`}
          onClick={() => onSelect(day)}>
          <span className="habit-week-name">{label}</span>
          <span className="habit-week-dot" style={{ '--habit-week-fill': `${day > today ? 0 : value}%` }}>{Number(day.slice(8))}</span>
        </button>;
      })}
    </div>
    <button type="button" className="habit-week-nav" aria-label="Next week" onClick={() => setMonday(addDays(monday, 7))}>›</button>
    {weekStart(today) !== monday && <button type="button" className="nr-link habit-week-today"
      onClick={() => { setMonday(weekStart(today)); onSelect(today); }}>This week</button>}
  </nav>;
}

function DashboardRow({ habit, day, today, vacations, busy, onUpdate, onDetails, onSkip }) {
  const { current } = habitStreaks(habit, today, vacations);
  const done = isDoneOn(habit, day);
  const progress = isMeasured(habit) ? habitProgress(habit, day) : null;
  const meta = [progress?.text || describeGoal(habit), describeSchedule(habit), habit.category].filter(Boolean);
  const locked = habit.access === 'view';
  // The stepper and the check are separate so on phones the check stays on the
  // habit's first line and the stepper takes a second line.
  // On a touch screen: swipe right to mark the day done (or undo it, like the
  // check; never for a day still to come), left to skip today without breaking the streak.
  return <SwipeRow className={`habit-row-card habit-row-card-day${done ? ' habit-row-card-done' : ''}`}
    disabled={busy || locked}
    right={day <= today && { label: done ? 'Undo' : 'Done', tone: 'complete', run: () => onUpdate({ completed: !done }) }}
    left={onSkip && day === today && !done && { label: 'Skip today', tone: 'favorite', run: onSkip }}>
    <HabitIcon habit={habit} />
    <div className="habit-row-text">
      <button type="button" className="habit-row-name" onClick={onDetails} aria-label={`Details for ${habit.name}`}>{habit.name}</button>
      <small>{meta.join(' · ')}</small>
      {progress && <span className="habit-progress-bar" aria-hidden="true"><span style={{ width: `${progress.percent}%` }} /></span>}
    </div>
    {current > 0 && <span className="habit-streak-chip" title={`${current} in a row`} aria-label={`Streak: ${current} in a row`}>🔥 {current}</span>}
    {progress && <HabitStepper habit={habit} day={day} today={today} busy={busy} disabled={locked}
      onSetValue={(value) => onUpdate({ value })} />}
    <HabitCheck habit={habit} day={day} today={today} busy={busy} disabled={locked}
      onToggle={(completed) => onUpdate({ completed })} />
  </SwipeRow>;
}

export default function HabitDashboard({
  habits, today, vacations, busy, query = '', onUpdateDay, onDetails, onNewHabit, onResume, onSkip,
}) {
  const [day, setDay] = useState(today);
  const [category, setCategory] = useState('');
  const active = habits.filter((habit) => !habit.is_archived);
  const categories = [...new Set(active.map((habit) => habit.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  // The category chips and the search box narrow the list; the progress ring always counts every habit.
  const inCategory = (habit) => (!category || habit.category === category) && matchesHabitSearch(habit, query);
  const todaySummary = daySummary(active, today, today, vacations);
  const daySummaryAll = daySummary(active.filter(inCategory), day, today, vacations);
  const doneLast = [...daySummaryAll.items].sort((a, b) => Number(isDoneOn(a, day)) - Number(isDoneOn(b, day)));
  const paused = active.filter((habit) => inCategory(habit) && pauseOn(habit, today));
  const vacation = vacationOn(vacations, day);
  const todayPercent = percent(todaySummary);
  const dayTitle = day === today ? 'Today' : formatHabitDay(day);

  return <div className="habit-dashboard">
    <section className="content-panel habit-today-card" aria-label="Today's progress">
      <div>
        <span className="habit-focus-eyebrow">{formatHabitDay(today, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
        <h2>{todaySummary.due === 0 ? 'Nothing scheduled today'
          : todaySummary.done === todaySummary.due ? 'All done for today 🎉'
            : `${todaySummary.done} of ${todaySummary.due} habits done`}</h2>
        <p className="help-text">{todaySummary.due > todaySummary.done
          ? `${todaySummary.due - todaySummary.done} left to do today.` : 'Nice work — keep the streaks going.'}</p>
      </div>
      <ProgressRing percent={todayPercent} size="large" label="Today's habits"
        valueText={`${todaySummary.done} of ${todaySummary.due} habits done today`} />
    </section>
    <WeekStrip habits={active.filter(inCategory)} today={today} vacations={vacations} selected={day} onSelect={setDay} />
    {categories.length > 0 && <div className="nr-chip-row" role="group" aria-label="Filter by category">
      <button type="button" className="nr-chip" aria-pressed={!category} onClick={() => setCategory('')}>All</button>
      {categories.map((value) => <button type="button" key={value} className="nr-chip" aria-pressed={category === value}
        onClick={() => setCategory(category === value ? '' : value)}>{value}</button>)}
    </div>}
    <section className="content-panel habit-day-list" aria-label={`${dayTitle} habits`}>
      <div className="panel-heading"><h2>{dayTitle}</h2>
        <span className="item-count">{daySummaryAll.done}/{daySummaryAll.due}</span></div>
      {vacation && <p className="habit-vacation-note" role="status">
        {vacation.description ? `${vacation.description}: vacation` : 'Vacation'} until {formatHabitDay(vacation.end_date, RANGE)} — habits are excused, enjoy!</p>}
      {day > today && <p className="help-text">Coming up: these can be checked off on the day.</p>}
      {!active.length ? <EmptyState icon="✓" color="green" title="No habits yet."
        action={<button type="button" className="primary-button" onClick={onNewHabit}>Create your first habit</button>}>
        Start small: one habit you can do every day.</EmptyState>
        : doneLast.length === 0 ? (query
          ? <EmptyState compact icon="⌕" title="No matching habits.">Nothing on this day matches your search.</EmptyState>
          : <EmptyState compact icon={vacation ? '✈' : '☀'} color={vacation ? 'blue' : 'gray'}
            title={vacation ? 'Enjoy your break.' : 'Nothing scheduled for this day.'} />)
        : <ul className="habit-row-list">
          {doneLast.map((habit) => <DashboardRow key={habit.id} habit={habit} day={day} today={today} vacations={vacations}
            busy={busy} onUpdate={(changes) => onUpdateDay(habit, day, changes)} onDetails={() => onDetails(habit)}
            onSkip={onSkip && (() => onSkip(habit))} />)}
        </ul>}
    </section>
    {paused.length > 0 && <section className="content-panel habit-paused-list" aria-label="Paused habits">
      <div className="panel-heading"><h2>Paused or skipped</h2><span className="item-count">{paused.length}</span></div>
      <ul className="habit-row-list">
        {paused.map((habit) => {
          const pause = describePause(pauseOn(habit, today), today);
          return <li key={habit.id} className="habit-row-card habit-row-card-paused">
            <HabitIcon habit={habit} muted />
            <div className="habit-row-text">
              <button type="button" className="habit-row-name" onClick={() => onDetails(habit)}
                aria-label={`Details for ${habit.name}`}>{habit.name}</button>
              <small>{pause}</small>
            </div>
            {habit.access !== 'view' && <button type="button" className="nr-chip" disabled={busy}
              onClick={() => onResume(habit)}>{pause === 'Skipped today' ? 'Undo skip' : 'Resume'}</button>}
          </li>;
        })}
      </ul>
    </section>}
  </div>;
}
