// Shared date, time, and grouping rules for reminders, so every view agrees on
// what "due", "today", and "overdue" mean.
//
// A reminder's due date ("2026-12-01") and time ("18:30:00") are stored as
// local calendar values without a time zone, the way a person writes them, so
// they never shift across time zones or daylight saving changes. A date
// without a time is an all-day reminder: it is due for the whole day and only
// becomes overdue after that day ends. Snoozes are real moments (UTC).
import { localDateString } from './dates';

export { localDateString };

export const PRIORITIES = ['None', 'Low', 'Medium', 'High'];
const PRIORITY_RANK = { High: 3, Medium: 2, Low: 1, None: 0 };
export const PRIORITY_MARKS = { High: '!!!', Medium: '!!', Low: '!' };

export const REPEAT_UNITS = {
  daily: ['day', 'days'],
  weekly: ['week', 'weeks'],
  monthly: ['month', 'months'],
  yearly: ['year', 'years'],
};
export const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function addDays(date, count) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + count);
}

// "2026-12-01" -> local midnight on that day (never parsed as UTC).
export function parseLocalDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

// The moment a reminder is due: the snooze end if snoozed, otherwise its date
// and time, or the last second of the day for an all-day reminder.
export function reminderDate(reminder) {
  if (reminder.snoozed_until) return new Date(reminder.snoozed_until);
  if (!reminder.due_date) return null;
  const [hours, minutes, seconds] = (reminder.due_time || '23:59:59').split(':').map(Number);
  const day = parseLocalDate(reminder.due_date);
  day.setHours(hours, minutes, seconds || 0, 0);
  return day;
}

// The local calendar day a reminder belongs to ("YYYY-MM-DD"), or null.
export function reminderDay(reminder) {
  const due = reminderDate(reminder);
  return due ? localDateString(due) : null;
}

// True when an open reminder's due moment (or snooze end) has passed.
export function isReminderOverdue(item, now) {
  const due = reminderDate(item);
  return Boolean(!item.is_completed && due && due < now);
}

export function formatDay(value) {
  return parseLocalDate(value).toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}

// "Today", "Tomorrow", "Yesterday", or a short date.
export function relativeDayLabel(value, now = new Date()) {
  if (value === localDateString(now)) return 'Today';
  if (value === localDateString(addDays(now, 1))) return 'Tomorrow';
  if (value === localDateString(addDays(now, -1))) return 'Yesterday';
  return formatDay(value);
}

// Section heading for a day in the Scheduled view: "Today", "Tomorrow", or "Fri, Dec 4".
export function dayHeading(value, now = new Date()) {
  const relative = relativeDayLabel(value, now);
  if (relative !== formatDay(value)) return relative;
  const date = parseLocalDate(value);
  return date.toLocaleDateString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

export function formatTime(value) {
  return value ? value.slice(0, 5) : '';
}

// "Today · 18:30", "Tomorrow", "Jan 15, 2028 · 09:00".
export function dueLabel(item, now = new Date()) {
  if (!item.due_date) return '';
  const time = formatTime(item.due_time);
  return `${relativeDayLabel(item.due_date, now)}${time ? ` · ${time}` : ''}`;
}

// Quick date choices for the editor and the reschedule menu.
export function dateShortcuts(now = new Date()) {
  const weekday = (now.getDay() + 6) % 7; // Monday = 0
  const toSaturday = weekday >= 5 ? 0 : 5 - weekday;
  return [
    { key: 'today', label: 'Today', value: localDateString(now) },
    { key: 'tomorrow', label: 'Tomorrow', value: localDateString(addDays(now, 1)) },
    { key: 'weekend', label: 'This weekend', value: localDateString(addDays(now, toSaturday)) },
    { key: 'next-week', label: 'Next week', value: localDateString(addDays(now, 7 - weekday)) },
  ];
}

// Snooze choices as real moments. `defaultTime` ("09:00") is used for "tomorrow".
export function snoozeOptions(now = new Date(), defaultTime = '09:00') {
  const [hours, minutes] = defaultTime.split(':').map(Number);
  const tomorrow = addDays(now, 1);
  tomorrow.setHours(hours, minutes, 0, 0);
  const tonight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 20, 0, 0);
  return [
    { label: 'Snooze 15 minutes', until: new Date(now.getTime() + 15 * 60000) },
    { label: 'Snooze 1 hour', until: new Date(now.getTime() + 3600000) },
    now < new Date(tonight.getTime() - 3600000) && { label: 'Snooze until tonight', until: tonight },
    { label: `Snooze until tomorrow ${defaultTime}`, until: tomorrow },
  ].filter(Boolean);
}

// "Repeats every 2 weeks on Tue, Thu until Mar 1, 2027".
export function describeRepeat(item) {
  if (!item.recurrence) return '';
  const interval = item.recurrence_interval || 1;
  let text;
  if (item.recurrence === 'weekdays') text = 'Repeats on weekdays';
  else {
    const [one, many] = REPEAT_UNITS[item.recurrence] || [item.recurrence, item.recurrence];
    text = interval === 1
      ? `Repeats ${{ day: 'daily', week: 'weekly', month: 'monthly', year: 'yearly' }[one] || one}`
      : `Repeats every ${interval} ${many}`;
    const days = item.recurrence === 'weekly' ? item.recurrence_days || [] : [];
    if (days.length) text += ` on ${days.map((day) => WEEKDAY_NAMES[day]).join(', ')}`;
  }
  if (item.recurrence_end) text += ` until ${formatDay(item.recurrence_end)}`;
  return text;
}

export function subtaskProgress(item) {
  const steps = item.subtasks || [];
  return steps.length ? { done: steps.filter((step) => step.done).length, total: steps.length } : null;
}

// Smart lists shown above "My Lists", like Today and Flagged on iPhone.
export const SMART_VIEWS = [
  { key: 'today', label: 'Today', icon: '◷' },
  { key: 'scheduled', label: 'Scheduled', icon: '▦' },
  { key: 'all', label: 'All', icon: '☰' },
  { key: 'flagged', label: 'Flagged', icon: '⚑' },
  { key: 'overdue', label: 'Overdue', icon: '!' },
  { key: 'completed', label: 'Completed', icon: '✓' },
];

export function inSmartView(key, item, now = new Date()) {
  if (key === 'completed') return item.is_completed;
  if (item.is_completed) return false;
  if (key === 'today') {
    const day = reminderDay(item);
    return Boolean(day && day <= localDateString(now));
  }
  if (key === 'scheduled') return Boolean(reminderDate(item));
  if (key === 'flagged') return Boolean(item.is_flagged);
  if (key === 'overdue') return isReminderOverdue(item, now);
  return true;
}

const SORTS = {
  due: (a, b) => (reminderDate(a)?.getTime() ?? Infinity) - (reminderDate(b)?.getTime() ?? Infinity),
  priority: (a, b) => (PRIORITY_RANK[b.priority] || 0) - (PRIORITY_RANK[a.priority] || 0),
  created: (a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')),
  title: (a, b) => a.title.localeCompare(b.title),
  completed: (a, b) => String(b.completed_at || b.updated_at || '').localeCompare(String(a.completed_at || a.updated_at || '')),
};
export const SORT_OPTIONS = [['due', 'Due date'], ['priority', 'Priority'], ['created', 'Newest first'], ['title', 'Title']];

// Sorts by `sort`, then by due date, then by the manual order.
export function sortReminders(items, sort = 'due') {
  const primary = SORTS[sort] || SORTS.due;
  return [...items].sort((a, b) => primary(a, b) || SORTS.due(a, b) || (a.sort_order ?? 0) - (b.sort_order ?? 0));
}

// Splits a smart view into titled sections: [{ key, title, items }].
export function groupSmartView(key, items, { now = new Date(), lists = [], sort = 'due' } = {}) {
  const sorted = sortReminders(items, key === 'completed' && sort === 'due' ? 'completed' : sort);
  const today = localDateString(now);
  if (key === 'today' || key === 'scheduled') {
    const sections = new Map();
    sorted.forEach((item) => {
      const day = reminderDay(item);
      const section = day < today ? 'overdue' : key === 'today' ? today : day;
      if (!sections.has(section)) {
        sections.set(section, { key: section, title: section === 'overdue' ? 'Overdue' : dayHeading(section, now), items: [] });
      }
      sections.get(section).items.push(item);
    });
    return [...sections.values()].sort((a, b) => (a.key === 'overdue' ? -1 : b.key === 'overdue' ? 1 : a.key.localeCompare(b.key)));
  }
  if (key === 'all' || key === 'search') {
    // Search results include completed reminders; they come last in each list.
    const ordered = key === 'search'
      ? [...sorted].sort((a, b) => Number(a.is_completed) - Number(b.is_completed)) : sorted;
    const defaultId = lists.find((list) => list.is_default)?.id;
    const known = new Set(lists.map((list) => list.id));
    const sections = lists.map((list) => ({
      key: `list-${list.id}`, title: list.name,
      items: ordered.filter((item) => (item.list_id ?? defaultId) === list.id),
    }));
    // Reminders whose list is not loaded (e.g. not shared with you) still show.
    sections.push({ key: 'list-other', title: '', items: ordered.filter((item) => !known.has(item.list_id ?? defaultId)) });
    return sections.filter((section) => section.items.length);
  }
  return sorted.length ? [{ key, title: '', items: sorted }] : [];
}

// Tags used across reminders, most used first.
export function tagCounts(items) {
  const counts = new Map();
  items.forEach((item) => (item.tags || []).forEach((tag) => {
    const key = tag.toLowerCase();
    const entry = counts.get(key) || { tag, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }));
  return [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

// Applies the filter panel's choices: { tag, priority, listId, status }.
export function applyReminderFilters(items, filters, defaultListId) {
  return items.filter((item) => (!filters.tag || (item.tags || []).some((tag) => tag.toLowerCase() === filters.tag.toLowerCase()))
    && (!filters.priority || item.priority === filters.priority)
    && (!filters.listId || (item.list_id ?? defaultListId) === filters.listId)
    && (!filters.status || (filters.status === 'open' ? !item.is_completed : item.is_completed)));
}

export function matchesReminderSearch(item, query, lists = []) {
  if (!query) return true;
  const list = lists.find((entry) => entry.id === item.list_id);
  return [item.title, item.description, list?.name, ...(item.tags || []).flatMap((tag) => [tag, `#${tag}`]),
    ...(item.subtasks || []).map((step) => step.title)]
    .some((value) => String(value || '').toLowerCase().includes(query));
}
