// A short, readable summary of consistency. Rates count only the days a habit
// was scheduled (paused and vacation days are excused).
import { HabitIcon, ProgressRing } from './HabitControls';
import EmptyState from './EmptyState';
import {
  addDays, combinedStats, formatHabitDay, habitStreaks, monthRange, percent, rankHabits, weekStart,
} from './habits';

function StatCard({ title, stats }) {
  return <div className="habit-insight-card">
    <ProgressRing percent={percent(stats)} label={`${title} completion`}
      valueText={`${stats.done} of ${stats.due} scheduled habits done`} />
    <div><strong>{title}</strong><span className="help-text">{stats.due ? `${stats.done} of ${stats.due} done` : 'Nothing scheduled'}</span></div>
  </div>;
}

function HabitRankList({ title, items, empty }) {
  return <section className="habit-insight-section" aria-label={title}>
    <h3>{title}</h3>
    {items.length ? <ol className="habit-rank-list">
      {items.map(({ habit, stats, rate }) => <li key={habit.id}>
        <HabitIcon habit={habit} size="small" />
        <span className="habit-rank-name">{habit.name}</span>
        <span className="habit-rank-bar" aria-hidden="true"><span style={{ width: `${rate}%` }} /></span>
        <span className="habit-rank-value">{rate}% <small>({stats.done}/{stats.due})</small></span>
      </li>)}
    </ol> : <p className="nr-empty">{empty}</p>}
  </section>;
}

export default function HabitInsights({ habits, today, vacations }) {
  const active = habits.filter((habit) => !habit.is_archived);
  if (!active.length) {
    return <section className="content-panel nr-section">
      <EmptyState icon="▥" color="purple" title="No insights yet.">Add a habit and check it off for a few days to see your progress here.</EmptyState>
    </section>;
  }
  const month = monthRange(today);
  const ranked = rankHabits(active, today, vacations, 30);
  const best = ranked.slice(0, 3);
  const lowest = ranked.length > 3 ? ranked.slice(-3).reverse() : [];
  const total = habits.reduce((sum, habit) => sum + habit.completed_dates.length, 0);
  const weeks = Array.from({ length: 8 }, (_, index) => {
    const from = addDays(weekStart(today), -(7 - index) * 7);
    return { from, stats: combinedStats(active, from, addDays(from, 6), today, vacations) };
  });
  const streaks = active.map((habit) => ({ habit, ...habitStreaks(habit, today, vacations) }))
    .sort((a, b) => b.current - a.current || b.longest - a.longest).slice(0, 5);

  return <div className="habit-insights">
    <section className="content-panel habit-insight-cards" aria-label="Completion">
      <StatCard title="Today" stats={combinedStats(active, today, today, today, vacations)} />
      <StatCard title="This week" stats={combinedStats(active, weekStart(today), addDays(weekStart(today), 6), today, vacations)} />
      <StatCard title="This month" stats={combinedStats(active, month.from, month.to, today, vacations)} />
      <div className="habit-insight-card habit-insight-total">
        <strong className="habit-insight-number">{total}</strong>
        <div><strong>Total completions</strong><span className="help-text">across all habits</span></div>
      </div>
    </section>
    <section className="content-panel habit-insight-section" aria-label="Weekly completion">
      <h3>Weekly completion</h3>
      <div className="habit-week-chart" role="list">
        {weeks.map(({ from, stats }) => <div role="listitem" key={from} className="habit-week-bar"
          aria-label={`Week of ${formatHabitDay(from, { month: 'short', day: 'numeric' })}: ${percent(stats)}%`}>
          <span className="habit-week-bar-value">{stats.due ? `${percent(stats)}%` : '–'}</span>
          <span className="habit-week-bar-track"><span style={{ height: `${percent(stats)}%` }} /></span>
          <small>{formatHabitDay(from, { month: 'numeric', day: 'numeric' })}</small>
        </div>)}
      </div>
    </section>
    <div className="habit-insight-columns">
      <section className="content-panel"><HabitRankList title="Most consistent (30 days)" items={best} empty="Not enough history yet." /></section>
      <section className="content-panel"><HabitRankList title="Needs attention (30 days)" items={lowest}
        empty="Shows up once you track more than three habits." /></section>
    </div>
    <section className="content-panel habit-insight-section" aria-label="Streaks">
      <h3>Streaks</h3>
      <table className="habit-streak-table">
        <thead><tr><th scope="col">Habit</th><th scope="col">Current</th><th scope="col">Longest</th></tr></thead>
        <tbody>{streaks.map(({ habit, current, longest }) => <tr key={habit.id}>
          <th scope="row"><HabitIcon habit={habit} size="small" /> {habit.name}</th><td>{current}</td><td>{longest}</td>
        </tr>)}</tbody>
      </table>
    </section>
  </div>;
}
