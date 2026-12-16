// Shared habit rules: schedules, pauses, progress, streaks, and completion
// rates. Every habit screen uses these, so they always agree.
//
// Days are local calendar dates ("YYYY-MM-DD"), compared as strings and built
// from local Date parts, so daylight saving changes never shift a day.
// A day is "scheduled" when the habit's schedule (as it was on that day) says
// so. A scheduled day can still be excused: paused, or a family vacation.
// Excused and unscheduled days never count as missed and never break streaks.
import { localDateString } from './dates';

// Weekday numbers follow the backend: Monday = 0 ... Sunday = 6.
export const WEEKDAYS = [
  { value: 0, short: 'Mon', long: 'Monday' },
  { value: 1, short: 'Tue', long: 'Tuesday' },
  { value: 2, short: 'Wed', long: 'Wednesday' },
  { value: 3, short: 'Thu', long: 'Thursday' },
  { value: 4, short: 'Fri', long: 'Friday' },
  { value: 5, short: 'Sat', long: 'Saturday' },
  { value: 6, short: 'Sun', long: 'Sunday' },
];

// Schedule choices in the editor. Weekdays and weekends are weekday presets.
export const SCHEDULE_OPTIONS = [
  { value: 'daily', label: 'Every day' },
  { value: 'weekdays', label: 'Weekdays (Mon–Fri)' },
  { value: 'weekends', label: 'Weekends (Sat–Sun)' },
  { value: 'weekly', label: 'Once a week' },
  { value: 'custom', label: 'Chosen days of the week' },
  { value: 'interval', label: 'Every few days' },
  { value: 'monthly', label: 'Days of the month' },
];
const WEEKDAY_PRESETS = { weekdays: [0, 1, 2, 3, 4], weekends: [5, 6] };

export const HABIT_CATEGORIES = ['Health', 'Fitness', 'Learning', 'Productivity', 'Personal', 'Mindfulness'];
// Icon shown for a habit without its own icon, by category (case-insensitive).
const CATEGORY_ICONS = {
  health: '💧', fitness: '💪', learning: '📖', productivity: '💻', personal: '☀', mindfulness: '🧘',
};

// A habit's icon: its chosen one, else its category's, else its first letter.
export function habitIconText(habit) {
  return habit.icon || CATEGORY_ICONS[(habit.category || '').trim().toLowerCase()]
    || habit.name.trim().charAt(0).toUpperCase() || '•';
}

export const HABIT_COLORS = ['green', 'blue', 'purple', 'red', 'orange', 'yellow', 'brown', 'gray'];
export const HABIT_ICONS = ['✓', '💧', '📖', '🏃', '🧘', '💻', '🌙', '🥗', '💪', '✍', '🎵', '☀'];
export const GOAL_TYPES = [
  { value: 'check', label: 'Check it off' },
  { value: 'count', label: 'Reach a number' },
  { value: 'duration', label: 'Spend time (minutes)' },
];

export function parseLocalDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(value, count) {
  const date = parseLocalDate(value);
  date.setDate(date.getDate() + count);
  return localDateString(date);
}

export function weekdayOf(value) {
  return (parseLocalDate(value).getDay() + 6) % 7;
}

// Whole days from `from` to `to` (both "YYYY-MM-DD"), safe across DST changes.
function daysBetween(from, to) {
  const [a, b] = [parseLocalDate(from), parseLocalDate(to)];
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())
    - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
}

// Monday of the week containing `day`.
export function weekStart(day) {
  return addDays(day, -weekdayOf(day));
}

export function monthRange(day) {
  const date = parseLocalDate(day);
  return {
    from: localDateString(new Date(date.getFullYear(), date.getMonth(), 1)),
    to: localDateString(new Date(date.getFullYear(), date.getMonth() + 1, 0)),
  };
}

// Calls fn(day) for each date from `from` to `to` (inclusive).
export function eachDay(from, to, fn) {
  const cursor = parseLocalDate(from);
  for (let day = from; day <= to; day = localDateString(cursor)) {
    fn(day);
    cursor.setDate(cursor.getDate() + 1);
  }
}

// The schedule in force on `day`: an older one from schedule_history, or the
// current one. Each has { from, type, days, interval, month_days }.
function scheduleOn(habit, day) {
  const past = (habit.schedule_history || []).find((entry) => day >= entry.from && day <= entry.until);
  if (past) return past;
  return {
    from: habit.schedule_from || habit.start_date,
    type: habit.schedule_type,
    days: habit.schedule_days || [],
    interval: habit.schedule_interval,
    month_days: habit.schedule_month_days || [],
  };
}

function matchesSchedule(schedule, day) {
  switch (schedule.type) {
    case 'daily': return true;
    case 'weekly':
    case 'custom': return schedule.days.includes(weekdayOf(day));
    case 'interval': {
      const offset = daysBetween(schedule.from, day);
      return offset >= 0 && offset % (schedule.interval || 1) === 0;
    }
    case 'monthly': {
      const date = parseLocalDate(day);
      const dayOfMonth = date.getDate();
      const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
      // The 29th–31st fall on the last day of shorter months.
      return schedule.month_days.some((value) => Math.min(value, lastDay) === dayOfMonth);
    }
    default: return false;
  }
}

// True when the habit is scheduled on `day` (ignoring pauses and vacations).
export function isHabitScheduled(habit, day) {
  if (day < habit.start_date || (habit.end_date && day > habit.end_date)) return false;
  return matchesSchedule(scheduleOn(habit, day), day);
}

export function pauseOn(habit, day) {
  return (habit.pauses || []).find((pause) => day >= pause.from && (!pause.until || day <= pause.until)) || null;
}

// "Skipped today" for a one-day pause (Skip today), otherwise how long it lasts.
export function describePause(pause, today) {
  if (pause.from === today && pause.until === today) return 'Skipped today';
  return `Paused ${pause.until
    ? `until ${formatHabitDay(pause.until, { month: 'short', day: 'numeric', year: 'numeric' })}` : 'until you resume it'}`;
}

export function isPausedOn(habit, day) {
  return Boolean(pauseOn(habit, day));
}

// Returns the vacation covering a date (inclusive), or null.
export function vacationOn(vacations, value) {
  return (vacations || []).find((vacation) => value >= vacation.start_date && value <= vacation.end_date) || null;
}

// Due means scheduled and not paused: something to do that day.
export function isHabitDue(habit, day) {
  return isHabitScheduled(habit, day) && !isPausedOn(habit, day);
}

// completed_dates and entries are replaced (never mutated) when they change,
// so lookups can be cached per array.
const doneSets = new WeakMap();
const entryMaps = new WeakMap();
function doneSet(habit) {
  let set = doneSets.get(habit.completed_dates);
  if (!set) {
    set = new Set(habit.completed_dates);
    doneSets.set(habit.completed_dates, set);
  }
  return set;
}

export function isDoneOn(habit, day) {
  return doneSet(habit).has(day);
}

// { done, value, note } for one day.
export function habitEntry(habit, day) {
  const entries = habit.entries || [];
  let map = entryMaps.get(entries);
  if (!map) {
    map = new Map(entries.map((entry) => [entry.date, entry]));
    entryMaps.set(entries, map);
  }
  const entry = map.get(day);
  const done = isDoneOn(habit, day);
  return {
    done,
    value: entry?.value ?? (done && isMeasured(habit) ? habit.target_value : null),
    note: entry?.note || '',
  };
}

export function isMeasured(habit) {
  return habit.goal_type === 'count' || habit.goal_type === 'duration';
}

export function goalUnit(habit) {
  if (habit.goal_type === 'duration') return 'min';
  return habit.target_unit || 'times';
}

function formatNumber(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '');
}

// "8 glasses", "30 min", or "" for check-off habits.
export function describeGoal(habit) {
  if (!isMeasured(habit) || !habit.target_value) return '';
  return `${formatNumber(habit.target_value)} ${goalUnit(habit)}`;
}

// Progress on one day: { value, target, percent, text } ("5 of 8 glasses").
export function habitProgress(habit, day) {
  const entry = habitEntry(habit, day);
  if (!isMeasured(habit)) return { value: entry.done ? 1 : 0, target: 1, percent: entry.done ? 100 : 0, text: '' };
  const value = entry.value || 0;
  const target = habit.target_value || 1;
  return {
    value, target,
    percent: Math.min(100, Math.round((value / target) * 100)),
    text: `${formatNumber(value)} of ${formatNumber(target)} ${goalUnit(habit)}`,
  };
}

// Status of one day:
//   off      – not scheduled (or outside the start/end dates)
//   paused   – scheduled, but the habit was paused
//   vacation – scheduled, but a family vacation covers it
//   done     – completed
//   open     – today, not done yet
//   future   – scheduled after today
//   missed   – scheduled in the past and not done
// How each dayStatus() reads in the history calendar and in exports.
export const DAY_STATUS_LABELS = {
  done: 'Done', missed: 'Missed', vacation: 'Vacation', paused: 'Paused', open: 'Open today',
  future: 'Coming up', off: 'Not scheduled',
};

export const HABIT_HISTORY_HEADER = ['Habit', 'List', 'Date', 'Status', 'Amount', 'Unit', 'Note', 'Finished habit'];

// The history of habits as CSV rows: every scheduled day from each habit's start
// to today (or its end date), so missed days show too. `listName(habit)` names its list.
export function habitHistoryRows(habits, today, vacations, listName) {
  const rows = [];
  [...habits].sort((a, b) => a.name.localeCompare(b.name)).forEach((habit) => {
    const last = habit.end_date && habit.end_date < today ? habit.end_date : today;
    if (habit.start_date > last) return;
    eachDay(habit.start_date, last, (day) => {
      const status = dayStatus(habit, day, today, vacations);
      if (status === 'off') return;
      const entry = habitEntry(habit, day);
      rows.push([habit.name, listName(habit), day, DAY_STATUS_LABELS[status],
        isMeasured(habit) ? entry.value ?? '' : '', isMeasured(habit) ? goalUnit(habit) : '', entry.note,
        habit.is_archived ? 'Yes' : 'No']);
    });
  });
  return rows;
}

export function dayStatus(habit, day, today, vacations = []) {
  if (!isHabitScheduled(habit, day)) return 'off';
  if (isDoneOn(habit, day)) return 'done';
  if (isPausedOn(habit, day)) return 'paused';
  if (vacationOn(vacations, day)) return 'vacation';
  if (day > today) return 'future';
  return day === today ? 'open' : 'missed';
}

// Consecutive completed scheduled occurrences. Unscheduled, paused, and
// vacation days are skipped; today does not break a streak while it is open;
// future days never count.
export function habitStreaks(habit, today, vacations = []) {
  let current = 0;
  let longest = 0;
  const last = habit.end_date && habit.end_date < today ? habit.end_date : today;
  if (habit.start_date > last) return { current, longest };
  eachDay(habit.start_date, last, (day) => {
    const status = dayStatus(habit, day, today, vacations);
    if (status === 'done') {
      current += 1;
      longest = Math.max(longest, current);
    } else if (status === 'missed') {
      current = 0;
    }
  });
  return { current, longest };
}

// Expected and completed occurrences between two days (inclusive, never past
// today). Only scheduled, non-excused days are expected, so a habit due three
// times a week expects three per week, not seven. Today counts as expected.
export function completionStats(habit, from, to, today, vacations = []) {
  const start = habit.start_date > from ? habit.start_date : from;
  const end = to > today ? today : to;
  let due = 0;
  let done = 0;
  if (start > end) return { due, done };
  eachDay(start, end, (day) => {
    const status = dayStatus(habit, day, today, vacations);
    if (status === 'done') { due += 1; done += 1; } else if (status === 'missed' || status === 'open') due += 1;
  });
  return { due, done };
}

export function recentCompletionRate(habit, today, days = 30, vacations = []) {
  return completionStats(habit, addDays(today, -(days - 1)), today, today, vacations);
}

export function percent({ due, done }) {
  return due ? Math.round((done / due) * 100) : 0;
}

// The same stats summed over several habits.
export function combinedStats(habits, from, to, today, vacations = []) {
  return habits.reduce((total, habit) => {
    const stats = completionStats(habit, from, to, today, vacations);
    return { due: total.due + stats.due, done: total.done + stats.done };
  }, { due: 0, done: 0 });
}

// Habits to do on `day` (scheduled, not paused, not on vacation) and how many are done.
export function daySummary(habits, day, today, vacations = []) {
  const items = habits.filter((habit) => !habit.is_archived && isHabitScheduled(habit, day)
    && !isPausedOn(habit, day) && !vacationOn(vacations, day));
  return { items, due: items.length, done: items.filter((habit) => isDoneOn(habit, day)).length };
}

// Habits ranked by their completion rate over the last `days` days (best first).
export function rankHabits(habits, today, vacations = [], days = 30) {
  return habits
    .map((habit) => ({ habit, stats: recentCompletionRate(habit, today, days, vacations) }))
    .filter(({ stats }) => stats.due > 0)
    .map((item) => ({ ...item, rate: percent(item.stats) }))
    .sort((a, b) => b.rate - a.rate || b.stats.done - a.stats.done || a.habit.name.localeCompare(b.habit.name));
}

function ordinal(value) {
  const suffix = value % 10 === 1 && value !== 11 ? 'st' : value % 10 === 2 && value !== 12 ? 'nd'
    : value % 10 === 3 && value !== 13 ? 'rd' : 'th';
  return `${value}${suffix}`;
}

export function describeSchedule(habit) {
  const days = habit.schedule_days || [];
  switch (habit.schedule_type) {
    case 'daily': return 'Every day';
    case 'interval': return `Every ${habit.schedule_interval} days`;
    case 'monthly': return `Monthly on the ${(habit.schedule_month_days || []).map(ordinal).join(', ')}`;
    case 'weekly': return `Once a week on ${WEEKDAYS.find((weekday) => weekday.value === days[0])?.long || 'a chosen day'}`;
    default: {
      if (days.join() === WEEKDAY_PRESETS.weekdays.join()) return 'Weekdays';
      if (days.join() === WEEKDAY_PRESETS.weekends.join()) return 'Weekends';
      const names = days.map((day) => WEEKDAYS.find((weekday) => weekday.value === day)?.long).filter(Boolean);
      return names.length ? names.join(', ') : 'Custom days';
    }
  }
}

// The editor's schedule choice for a habit, e.g. weekday presets.
export function scheduleChoice(habit) {
  if (habit.schedule_type === 'custom') {
    const days = (habit.schedule_days || []).join();
    if (days === WEEKDAY_PRESETS.weekdays.join()) return 'weekdays';
    if (days === WEEKDAY_PRESETS.weekends.join()) return 'weekends';
  }
  return habit.schedule_type || 'daily';
}

// Turns an editor choice back into the fields the API stores.
export function scheduleFields(choice, { days = [], interval = 2, monthDays = [] } = {}) {
  if (WEEKDAY_PRESETS[choice]) return { schedule_type: 'custom', schedule_days: WEEKDAY_PRESETS[choice] };
  if (choice === 'weekly') return { schedule_type: 'weekly', schedule_days: days.slice(0, 1) };
  if (choice === 'custom') return { schedule_type: 'custom', schedule_days: days };
  if (choice === 'interval') return { schedule_type: 'interval', schedule_interval: interval };
  if (choice === 'monthly') return { schedule_type: 'monthly', schedule_month_days: monthDays };
  return { schedule_type: 'daily', schedule_days: [] };
}

// "3 in a row · best 5". Streaks count scheduled occurrences, not calendar days.
export function streakText(habit, today, vacations = []) {
  const { current, longest } = habitStreaks(habit, today, vacations);
  if (!current && !longest) return 'No streak yet';
  return `${current} in a row · best ${longest}`;
}

export function formatHabitDay(value, options = { weekday: 'long', month: 'short', day: 'numeric' }) {
  return parseLocalDate(value).toLocaleDateString(undefined, options);
}

export function formatReminderTime(value) {
  if (!value) return '';
  const [hours, minutes] = value.split(':').map(Number);
  const date = new Date(2000, 0, 1, hours, minutes);
  return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

// A copy of the habit with one day's record replaced by { done, value, note }
// (no record at all when nothing is left: not done, no value, no note).
export function withDayEntry(habit, day, { done, value = null, note = null }) {
  const completed = habit.completed_dates.filter((date) => date !== day);
  if (done) completed.push(day);
  const entries = (habit.entries || []).filter((entry) => entry.date !== day);
  if (value !== null || note || !done) {
    if (done || value !== null || note) entries.push({ date: day, done, value, note: note || null });
  }
  return { ...habit, completed_dates: completed.sort(), entries };
}

// Applies { completed?, value?, note? } the way the server does, so the screen
// can update at once: measured habits are done at their target, checking one
// off fills in the target, and un-checking clears the progress.
export function applyDayChange(habit, day, changes) {
  const stored = (habit.entries || []).find((entry) => entry.date === day);
  let done = isDoneOn(habit, day);
  let value = stored?.value ?? null;
  let note = stored?.note ?? null;
  if ('value' in changes) value = changes.value || null;
  if ('note' in changes) note = (changes.note || '').trim() || null;
  if ('completed' in changes) {
    done = changes.completed;
    if (isMeasured(habit)) {
      if (done && (value || 0) < (habit.target_value || 0)) value = habit.target_value;
      else if (!done && !('value' in changes)) value = null;
    }
  } else if ('value' in changes && isMeasured(habit)) {
    done = (value || 0) >= (habit.target_value || 0);
  }
  return withDayEntry(habit, day, { done, value, note });
}

// Search text (lowercase) against a habit's name, notes, category, list, and schedule.
export function matchesHabitSearch(habit, query) {
  if (!query) return true;
  return [habit.name, habit.description, habit.category, habit.group_name, describeSchedule(habit)]
    .some((value) => String(value || '').toLowerCase().includes(query));
}

const VACATION_RANGE = { month: 'short', day: 'numeric', year: 'numeric' };
const VACATION_ORDER = { Now: 0, Upcoming: 1, Past: 2 };

// What a vacation card shows: { status: 'Now' | 'Upcoming' | 'Past', days, range }.
export function vacationSummary(vacation, today) {
  const status = vacation.end_date < today ? 'Past' : vacation.start_date > today ? 'Upcoming' : 'Now';
  return {
    status,
    days: daysBetween(vacation.start_date, vacation.end_date) + 1,
    range: `${formatHabitDay(vacation.start_date, VACATION_RANGE)} – ${formatHabitDay(vacation.end_date, VACATION_RANGE)}`,
  };
}

// Current vacations first, then upcoming, then past; earlier first within each.
export function sortVacations(vacations, today) {
  return [...vacations].sort((a, b) => VACATION_ORDER[vacationSummary(a, today).status]
    - VACATION_ORDER[vacationSummary(b, today).status] || a.start_date.localeCompare(b.start_date));
}

// Search text (lowercase) against what a vacation card shows: its dates (as
// written and as YYYY-MM-DD), its status, and its length ("7 days").
export function matchesVacationSearch(vacation, query, today) {
  if (!query) return true;
  const { status, days, range } = vacationSummary(vacation, today);
  return [range, status, `${days} ${days === 1 ? 'day' : 'days'}`, vacation.start_date, vacation.end_date,
    vacation.description || '']
    .some((value) => value.toLowerCase().includes(query));
}
