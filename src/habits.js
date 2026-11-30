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

export const SCHEDULE_OPTIONS = [
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Once a week' },
  { value: 'custom', label: 'Custom days' },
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

function dueOn(habit, day, weekday) {
  if (day < habit.start_date) return false;
  return habit.schedule_type === 'daily' || habit.schedule_days.includes(weekday);
}

export function isHabitDue(habit, value) {
  return dueOn(habit, value, weekdayOf(value));
}

// Calls fn(day, weekday) for each date from `from` to `to` (inclusive), stepping
// one Date forward instead of re-parsing a date string per day.
function eachDay(from, to, fn) {
  const cursor = parseLocalDate(from);
  for (let day = from; day <= to; day = localDateString(cursor)) {
    fn(day, (cursor.getDay() + 6) % 7);
    cursor.setDate(cursor.getDate() + 1);
  }
}

// completed_dates is replaced (never mutated) when it changes, so the Set can be
// cached per array and membership checks stay O(1) inside day loops.
const completedSets = new WeakMap();
function completedSet(habit) {
  let set = completedSets.get(habit.completed_dates);
  if (!set) {
    set = new Set(habit.completed_dates);
    completedSets.set(habit.completed_dates, set);
  }
  return set;
}

// Returns the vacation covering a date (inclusive), or null.
export function vacationOn(vacations, value) {
  return vacations.find((vacation) => value >= vacation.start_date && value <= vacation.end_date) || null;
}

// Status of one day: done, missed, vacation, open (today, not yet done), or off (not due or before start).
export function dayStatus(habit, day, today, vacations = []) {
  if (day < habit.start_date || !isHabitDue(habit, day)) return 'off';
  if (vacationOn(vacations, day)) return 'vacation';
  if (completedSet(habit).has(day)) return 'done';
  return day === today ? 'open' : 'missed';
}

// Status of each of the last `count` days, oldest first.
export function dayStates(habit, today, count, vacations = []) {
  const states = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const day = addDays(today, -offset);
    states.push({ day, status: dayStatus(habit, day, today, vacations) });
  }
  return states;
}

// Columns are weeks (oldest first, Monday to Sunday), ending with the week of today.
// Days after today are returned with day: null.
export function heatmapWeeks(habit, today, vacations = [], weeks = 12) {
  const thisMonday = addDays(today, -weekdayOf(today));
  const firstMonday = addDays(thisMonday, -(weeks - 1) * 7);
  const columns = [];
  for (let week = 0; week < weeks; week += 1) {
    const column = [];
    for (let row = 0; row < 7; row += 1) {
      const day = addDays(firstMonday, week * 7 + row);
      column.push(day > today
        ? { day: null, status: 'future' }
        : { day, status: dayStatus(habit, day, today, vacations) });
    }
    columns.push(column);
  }
  return columns;
}

export function describeSchedule(habit) {
  if (habit.schedule_type === 'daily') return 'Every day';
  const names = habit.schedule_days
    .map((day) => WEEKDAYS.find((weekday) => weekday.value === day)?.long)
    .filter(Boolean);
  if (habit.schedule_type === 'weekly') return `Once a week on ${names[0] || 'a chosen day'}`;
  return names.length ? names.join(', ') : 'Custom days';
}

// Counts consecutive completed due days, ending at the latest due day. Today
// is skipped while it is still open, so an unfinished day does not break a streak.
export function habitStreaks(habit, today) {
  const completed = completedSet(habit);
  let current = 0;
  let longest = 0;
  eachDay(habit.start_date, today, (day, weekday) => {
    if (!dueOn(habit, day, weekday)) return;
    if (completed.has(day)) {
      current += 1;
      longest = Math.max(longest, current);
    } else if (day !== today) {
      current = 0;
    }
  });
  return { current, longest };
}

export function recentCompletionRate(habit, today, days = 30) {
  const from = habit.start_date > addDays(today, -(days - 1))
    ? habit.start_date
    : addDays(today, -(days - 1));
  const completed = completedSet(habit);
  let due = 0;
  let done = 0;
  eachDay(from, today, (day, weekday) => {
    if (!dueOn(habit, day, weekday)) return;
    due += 1;
    if (completed.has(day)) done += 1;
  });
  return { due, done };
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
