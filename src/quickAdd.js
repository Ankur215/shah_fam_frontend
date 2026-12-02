// Reads dates, times, and schedules typed into the "New reminder" and
// "New habit" lines, e.g. "Call mom tomorrow 6pm" or "Walk every Mon Wed at 7am".
// Only clear phrases are recognized so ordinary titles are left alone: day-name
// abbreviations need "on", "next", or "every" in front, and times need am/pm or
// a colon. The recognized words are removed from the title.
import { localDateString } from './dates';
import { describeRepeat } from './reminderDates';

const DAYS = [
  ['monday', 'mon'], ['tuesday', 'tue', 'tues'], ['wednesday', 'wed'], ['thursday', 'thu', 'thur', 'thurs'],
  ['friday', 'fri'], ['saturday', 'sat'], ['sunday', 'sun'],
];
const FULL_DAY = DAYS.map(([full]) => full).join('|');
const ANY_DAY = DAYS.flat().sort((a, b) => b.length - a.length).join('|');
const SHORT_DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// Monday = 0 ... Sunday = 6, matching habit schedules.
function dayIndex(word) {
  return DAYS.findIndex((names) => names.includes(word.toLowerCase()));
}

function twoDigits(value) {
  return String(value).padStart(2, '0');
}

// Removes each match of `pattern` from `text`, calling `onMatch` for the first one.
function take(state, pattern, onMatch) {
  const match = state.text.match(pattern);
  if (!match) return false;
  onMatch(match);
  state.text = `${state.text.slice(0, match.index)} ${state.text.slice(match.index + match[0].length)}`;
  return true;
}

function takeTime(state) {
  let time = null;
  take(state, /\b(?:at\s+)?(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i, (match) => {
    const hours = Number(match[1]) % 12 + (match[3].toLowerCase() === 'pm' ? 12 : 0);
    time = `${twoDigits(hours)}:${match[2] || '00'}`;
  }) || take(state, /\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/, (match) => {
    time = `${twoDigits(match[1])}:${match[2]}`;
  }) || take(state, /\b(?:at\s+)?(noon|midnight)\b/i, (match) => {
    time = match[1].toLowerCase() === 'noon' ? '12:00' : '00:00';
  });
  return time;
}

function cleanTitle(text) {
  return text.replace(/\s+/g, ' ').replace(/^[\s,;-]+|[\s,;-]+$/g, '')
    .replace(/\s+\b(?:at|on|by|due)$/i, '').trim();
}

function addDays(date, count) {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + count);
  return next;
}

// Returns { title, due_date, due_time, recurrence } with only recognized fields set.
// Text that would leave an empty title is returned unchanged.
export function parseReminderText(input, now = new Date()) {
  const state = { text: ` ${input} ` };
  const result = {};

  // "#work #home" become tags (letters, digits, - and _ after the #).
  const tags = [];
  while (take(state, /(?:^|\s)#([\p{L}\p{N}_-]{1,40})(?=\s|$)/u, (match) => {
    if (!tags.some((tag) => tag.toLowerCase() === match[1].toLowerCase())) tags.push(match[1]);
  }));
  take(state, /\bevery\s+(weekday|day|week|month|year)\b/i, (match) => {
    result.recurrence = {
      weekday: 'weekdays', day: 'daily', week: 'weekly', month: 'monthly', year: 'yearly',
    }[match[1].toLowerCase()];
  });
  const time = takeTime(state);
  let date = null;
  take(state, /\b(today|tonight|tomorrow|tmrw)\b/i, (match) => {
    date = match[1].toLowerCase().startsWith('to') && match[1].toLowerCase() !== 'tomorrow'
      ? now : addDays(now, 1);
  }) || take(state, /\bthis\s+weekend\b/i, () => {
    const weekday = (now.getDay() + 6) % 7;
    date = addDays(now, weekday >= 5 ? 0 : 5 - weekday);
  }) || take(state, /\bin\s+(\d{1,3})\s+(days?|weeks?)\b/i, (match) => {
    date = addDays(now, Number(match[1]) * (match[2].toLowerCase().startsWith('week') ? 7 : 1));
  }) || take(state, /\b(\d{4}-\d{2}-\d{2})\b/, (match) => {
    const parsed = new Date(`${match[1]}T00:00:00`);
    if (!Number.isNaN(parsed.getTime()) && localDateString(parsed) === match[1]) date = parsed;
  }) || take(state, new RegExp(`\\b(?:(next)\\s+|on\\s+)(${ANY_DAY})\\b|\\b(${FULL_DAY})\\b`, 'i'), (match) => {
    const target = dayIndex(match[2] || match[3]);
    const todayIndex = (now.getDay() + 6) % 7;
    let offset = (target - todayIndex + 7) % 7;
    if (match[1] && offset === 0) offset = 7;
    date = addDays(now, offset);
  });

  const title = cleanTitle(state.text);
  if (!title) return { title: input.trim() };
  if (!date && !time && !result.recurrence) return tags.length ? { title, tags } : { title: input.trim() };
  // A time or a repeat needs a date: use today, or tomorrow if that time has passed.
  if (!date && (time || result.recurrence)) {
    const passed = time && `${twoDigits(now.getHours())}:${twoDigits(now.getMinutes())}` >= time;
    date = passed ? addDays(now, 1) : now;
  }
  return {
    title,
    due_date: localDateString(date),
    ...(time ? { due_time: time } : {}),
    ...(tags.length ? { tags } : {}),
    ...result,
  };
}

// Returns { name, schedule_type, schedule_days, reminder_time } with only
// recognized fields set. Text that would leave an empty name is returned unchanged.
export function parseHabitText(input) {
  const state = { text: ` ${input} ` };
  const result = {};
  const time = takeTime(state);
  if (time) result.reminder_time = time;

  take(state, /\b(?:every\s+day|daily)\b/i, () => {
    result.schedule_type = 'daily';
    result.schedule_days = [];
  }) || take(state, /\b(?:every\s+weekday|on\s+weekdays|weekdays)\b/i, () => {
    result.schedule_type = 'custom';
    result.schedule_days = [0, 1, 2, 3, 4];
  }) || take(state, /\b(?:every\s+weekend|on\s+weekends|weekends)\b/i, () => {
    result.schedule_type = 'custom';
    result.schedule_days = [5, 6];
  }) || take(state, new RegExp(`\\b(?:every|on)\\s+((?:${ANY_DAY})(?:\\s*(?:,|and|&)?\\s*(?:${ANY_DAY})\\b)*)`, 'i'), (match) => {
    const days = [...new Set(match[1].split(/[\s,&]+|and/i).filter(Boolean).map(dayIndex))]
      .filter((day) => day >= 0).sort((a, b) => a - b);
    result.schedule_type = days.length === 1 ? 'weekly' : 'custom';
    result.schedule_days = days;
  });

  const name = cleanTitle(state.text);
  if (!name || Object.keys(result).length === 0) return { name: input.trim() };
  return { name, ...result };
}

// Short description of what was recognized, shown under the input as a preview.
export function describeReminderQuickAdd(parsed, now = new Date()) {
  const tags = (parsed.tags || []).map((tag) => `#${tag}`).join(' ');
  if (!parsed.due_date) return tags;
  const today = localDateString(now);
  const tomorrow = localDateString(addDays(now, 1));
  const day = parsed.due_date === today ? 'Today' : parsed.due_date === tomorrow ? 'Tomorrow'
    : new Date(`${parsed.due_date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  return [day + (parsed.due_time ? ` · ${parsed.due_time}` : ''), describeRepeat(parsed), tags]
    .filter(Boolean).join(' · ');
}

export function describeHabitQuickAdd(parsed) {
  const parts = [];
  if (parsed.schedule_type === 'daily') parts.push('Every day');
  else if (parsed.schedule_days) parts.push(`Every ${parsed.schedule_days.map((day) => SHORT_DAY_NAMES[day]).join(', ')}`);
  if (parsed.reminder_time) parts.push(`Reminder ${parsed.reminder_time}`);
  return parts.join(' · ');
}
