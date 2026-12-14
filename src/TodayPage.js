// The home page: what needs attention today across the sections this account
// can open, built only from the family's own records. Each card links to the
// place where the item lives.
import { useEffect, useState } from 'react';
import { API_URL, apiJson } from './api';
import { localDateString } from './dates';
import { isDoneOn, isHabitDue } from './habits';
import { nextDate } from './ImportantDates';
import { memberFullName } from './members';
import { REMINDERS_ICON_COLOR } from './sections';
import { BadgeGlyph } from './icons';
import { plannerTabOn } from './plannerTabs';

const DAY = 86400000;
const UPCOMING_DAYS = 30;

function daysFrom(today, isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  return Math.round((new Date(y, m - 1, d) - new Date(ty, tm - 1, td)) / DAY);
}

function whenLabel(days) {
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  if (days < 0) return `${-days} days ago`;
  return `In ${days} days`;
}

function shortDate(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function greeting(hour) {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

// Birthdays and anniversaries of living members, and milestones, in the next 30 days.
function upcomingEvents(members, milestones, today) {
  const events = [];
  members.filter((member) => !member.isDeceased && !member.dateOfDeath).forEach((member) => {
    [['dateOfBirth', 'Birthday'], ['anniversaryDate', 'Anniversary']].forEach(([field, type]) => {
      if (!member[field]) return;
      const next = nextDate(member[field], true, today);
      if (next) events.push({ key: `${member.id}-${field}`, date: next, title: `${type}: ${memberFullName(member)}`, kind: 'family' });
    });
  });
  milestones.forEach((item) => {
    const next = nextDate(item.date, item.repeatYearly, today);
    if (next) events.push({ key: `m-${item.id}`, date: next, title: item.title, kind: 'milestone' });
  });
  return events.map((event) => ({ ...event, days: daysFrom(today, event.date) }))
    .filter((event) => event.days >= 0 && event.days <= UPCOMING_DAYS)
    .sort((a, b) => a.days - b.days || a.title.localeCompare(b.title));
}

function useTodayData(access, today) {
  const [state, setState] = useState({ loading: true, data: {}, failed: [] });
  useEffect(() => {
    let current = true;
    const sources = [
      (access.milestones || access.family) && ['milestones', '/api/important-dates'],
      access.notes && plannerTabOn('Reminders') && ['reminders', '/api/reminders'],
      access.notes && ['notebookReminders', '/api/notebook-reminders'],
      access.notes && ['habits', '/api/habits'],
      access.notes && plannerTabOn('Notes') && ['notes', '/api/notes'],
      access.medical && ['reports', '/api/medical/reports'],
      access.travel && ['onThisDay', `/api/travel/on-this-day?date=${today}`],
      access.travel && ['trips', '/api/travel/trips'],
    ].filter(Boolean);
    Promise.allSettled(sources.map(([, url]) => apiJson(`${API_URL}${url}`))).then((results) => {
      if (!current) return;
      const data = {};
      const failed = [];
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') data[sources[index][0]] = result.value;
        else failed.push(sources[index][0]);
      });
      setState({ loading: false, data, failed });
    });
    return () => { current = false; };
  }, [access.family, access.milestones, access.notes, access.medical, access.travel, today]);
  return state;
}

function Card({ icon, color, title, action, onAction, children }) {
  return <section className="today-card" aria-label={title}>
    <header className="today-card-head">
      <span className={`today-card-icon icon-badge icon-badge-${color}`} aria-hidden="true"><BadgeGlyph glyph={icon} /></span>
      <h2>{title}</h2>
      {action && <button type="button" className="today-card-link" onClick={onAction}>{action} ›</button>}
    </header>
    {children}
  </section>;
}

function Empty({ children }) {
  return <p className="today-empty">{children}</p>;
}

export default function TodayPage({ familyName, access, members, onOpen, onOpenAccess, onOpenHelp }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const updateNow = () => setNow(new Date());
    const timer = window.setInterval(updateNow, 60000);
    window.addEventListener('focus', updateNow);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', updateNow);
    };
  }, []);
  const today = localDateString(now);
  const { loading, data, failed } = useTodayData(access, today);
  const anyAccess = Object.values(access).some(Boolean);

  const upcoming = upcomingEvents(members, Array.isArray(data.milestones) ? data.milestones : [], today);
  // Reminders due, from lists (while the Reminders tab is on) and from notebooks;
  // each opens the tab it lives in.
  const reminders = [
    ...(Array.isArray(data.reminders) ? data.reminders : []).map((item) => ({ ...item, key: `list-${item.id}`, opens: 'Reminders' })),
    ...(Array.isArray(data.notebookReminders) ? data.notebookReminders : [])
      .map((item) => ({ ...item, key: `notebook-${item.id}`, opens: 'Notebook' })),
  ].filter((item) => !item.is_completed && item.due_date && item.due_date <= today)
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  const overdue = reminders.filter((item) => item.due_date < today).length;
  const habits = (Array.isArray(data.habits) ? data.habits : [])
    .filter((habit) => !habit.is_archived && isHabitDue(habit, today));
  const habitsDone = habits.filter((habit) => isDoneOn(habit, today)).length;
  const notes = (Array.isArray(data.notes) ? data.notes : [])
    .slice().sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))).slice(0, 4);
  const toReview = (Array.isArray(data.reports) ? data.reports : []).filter((report) => report.status === 'review_required');
  const memories = Array.isArray(data.onThisDay?.items) ? data.onThisDay.items : [];
  const latestTrip = (Array.isArray(data.trips) ? data.trips : [])
    .filter((trip) => trip.startDate <= today)
    .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];

  // `keys`: what the card shows; it says so if any of it could not load.
  const status = (keys, content) => (loading ? <p className="today-empty" role="status">Loading…</p>
    : [keys].flat().some((key) => failed.includes(key)) ? <p className="today-empty">Could not load this right now.</p> : content);
  const remindersTab = plannerTabOn('Reminders') ? 'Reminders' : 'Notebook';

  return <section className="page-content today-page" aria-labelledby="today-heading">
    <header className="section-header introduction-hero welcome-banner today-hero">
      <div className="welcome-copy">
        <p className="today-date">{now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        <h1 id="today-heading">Today</h1>
        <p>{greeting(now.getHours())} — here’s what’s happening in {familyName}.</p>
      </div>
      <div className="welcome-art" aria-hidden="true">
        <span className="art-sun" />
        <span className="art-person art-person-one">●</span>
        <span className="art-person art-person-two">●</span>
        <span className="art-person art-person-three">●</span>
        <span className="art-ground" />
        <span className="art-heart">♥</span>
      </div>
    </header>

    {!anyAccess && <p className="today-empty">No sections are turned on for this account yet.</p>}

    <div className="today-grid">
      {(access.family || access.milestones) && <Card icon="♡" color="rose" title="Coming up" action="Milestones" onAction={() => onOpen('milestones')}>
        {status('milestones', upcoming.length ? <ul className="today-list">
          {upcoming.slice(0, 6).map((event) => <li key={event.key}>
            <button type="button" onClick={() => onOpen(event.kind === 'milestone' ? 'milestones' : 'members')}>
              <span className="today-when">{whenLabel(event.days)}</span>
              <span className="today-item-title">{event.title}</span>
              <span className="today-item-meta">{shortDate(event.date)}</span>
            </button>
          </li>)}
        </ul> : <Empty>No birthdays, anniversaries or milestones in the next {UPCOMING_DAYS} days.</Empty>)}
      </Card>}

      {access.notes && <Card icon="◷" color={REMINDERS_ICON_COLOR} title="Reminders" action={remindersTab} onAction={() => onOpen(remindersTab)}>
        {status(['reminders', 'notebookReminders'], reminders.length ? <>
          <p className="today-summary">{reminders.length} due{overdue ? `, ${overdue} overdue` : ''}</p>
          <ul className="today-list">
            {reminders.slice(0, 5).map((item) => <li key={item.key}>
              <button type="button" onClick={() => onOpen(item.opens)}>
                <span className={`today-when${item.due_date < today ? ' today-when-late' : ''}`}>
                  {item.due_date < today ? `Overdue · ${shortDate(item.due_date)}` : 'Today'}</span>
                <span className="today-item-title">{item.title}</span>
              </button>
            </li>)}
          </ul>
        </> : <Empty>Nothing due today.</Empty>)}
      </Card>}

      {access.notes && <Card icon="✓" color="green" title="Habits today" action="Habits" onAction={() => onOpen('Habits')}>
        {status('habits', habits.length ? <>
          <div className="today-progress" role="img" aria-label={`${habitsDone} of ${habits.length} habits done today`}>
            <span style={{ width: `${Math.round((habitsDone / habits.length) * 100)}%` }} />
          </div>
          <p className="today-summary">{habitsDone} of {habits.length} done</p>
          <ul className="today-list today-checks">
            {habits.slice(0, 6).map((habit) => <li key={habit.id}>
              <button type="button" onClick={() => onOpen('Habits')}>
                <span className={`today-check${isDoneOn(habit, today) ? ' today-check-done' : ''}`} aria-hidden="true">
                  {isDoneOn(habit, today) ? '✓' : ''}</span>
                <span className="today-item-title">{habit.name}</span>
                <span className="visually-hidden">{isDoneOn(habit, today) ? 'done' : 'not done yet'}</span>
              </button>
            </li>)}
          </ul>
        </> : <Empty>No habits scheduled today.</Empty>)}
      </Card>}

      {access.medical && <Card icon="✚" color="red" title="Medical" action="Medical" onAction={() => onOpen('medical')}>
        {status('reports', toReview.length ? <>
          <p className="today-summary">{toReview.length} {toReview.length === 1 ? 'report needs' : 'reports need'} your review</p>
          <ul className="today-list">
            {toReview.slice(0, 4).map((report) => <li key={report.id}>
              <button type="button" onClick={() => onOpen('medical')}>
                <span className="today-item-title">{report.title}</span>
                {report.reportDate && <span className="today-item-meta">{shortDate(report.reportDate)}</span>}
              </button>
            </li>)}
          </ul>
        </> : <Empty>No reports waiting for review.</Empty>)}
      </Card>}

      {access.notes && plannerTabOn('Notes') && <Card icon="✎" color="blue" title="Recent notes" action="Notes" onAction={() => onOpen('Notes')}>
        {status('notes', notes.length ? <ul className="today-list">
          {notes.map((note) => <li key={note.id}>
            <button type="button" onClick={() => onOpen('Notes', note.title)}>
              <span className="today-item-title">{note.is_locked ? '🔒 ' : ''}{note.title || 'Untitled note'}</span>
              {note.updated_at && <span className="today-item-meta">Edited {shortDate(note.updated_at.slice(0, 10))}</span>}
            </button>
          </li>)}
        </ul> : <Empty>No notes yet.</Empty>)}
      </Card>}

      {access.travel && <Card icon="✈" color="indigo" title="Travel" action="Travel" onAction={() => onOpen('travel')}>
        {status('trips', memories.length || latestTrip ? <ul className="today-list">
          {memories.slice(0, 3).map((item) => <li key={`${item.type}-${item.id}`}>
            <button type="button" onClick={() => onOpen('travel')}>
              <span className="today-when">{item.yearsAgo === 1 ? '1 year ago today' : `${item.yearsAgo} years ago today`}</span>
              <span className="today-item-title">{item.title}</span>
            </button>
          </li>)}
          {latestTrip && <li>
            <button type="button" onClick={() => onOpen('travel')}>
              <span className="today-when">Latest trip</span>
              <span className="today-item-title">{latestTrip.name}</span>
              <span className="today-item-meta">{shortDate(latestTrip.startDate)}</span>
            </button>
          </li>}
        </ul> : <Empty>No trips yet.</Empty>)}
      </Card>}
    </div>

    <p className="introduction-access-hint today-access-hint">
      <span className="introduction-permission-icon icon-badge icon-badge-indigo" aria-hidden="true">i</span>
      <span>Missing a section? See which sections your account can open in{' '}
        <button type="button" className="introduction-access-link" onClick={onOpenAccess}>Your access</button>.
        {onOpenHelp && <>{' '}New here? Read{' '}
          <button type="button" className="introduction-access-link" onClick={onOpenHelp}>how this site works</button>.</>}</span>
    </p>
  </section>;
}
