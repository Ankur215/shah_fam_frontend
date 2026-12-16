import {
  combinedStats, completionStats, dayStatus, daySummary, describeGoal, habitEntry, habitProgress,
  habitIconText, isHabitScheduled, rankHabits, scheduleChoice, scheduleFields, weekStart,
} from './habits';
import {
  HABIT_HISTORY_HEADER, addDays, describePause, describeSchedule, habitHistoryRows, habitStreaks, isHabitDue, recentCompletionRate,
} from './habits';

function habit(overrides = {}) {
  return {
    id: 1, name: 'Read', description: '', schedule_type: 'daily', schedule_days: [],
    reminder_time: null, start_date: '2026-03-01', is_archived: false, completed_dates: [],
    ...overrides,
  };
}

test('daily habits are due every day from the start date', () => {
  const item = habit();
  expect(isHabitDue(item, '2026-02-28')).toBe(false);
  expect(isHabitDue(item, '2026-03-01')).toBe(true);
  expect(isHabitDue(item, '2026-03-02')).toBe(true);
});

test('weekly and custom habits follow their weekdays (Monday = 0)', () => {
  // 2026-03-02 is a Monday, 2026-03-06 a Friday.
  const weekly = habit({ schedule_type: 'weekly', schedule_days: [0] });
  expect(isHabitDue(weekly, '2026-03-02')).toBe(true);
  expect(isHabitDue(weekly, '2026-03-03')).toBe(false);
  const custom = habit({ schedule_type: 'custom', schedule_days: [0, 4] });
  expect(isHabitDue(custom, '2026-03-06')).toBe(true);
  expect(isHabitDue(custom, '2026-03-04')).toBe(false);
  expect(describeSchedule(custom)).toBe('Monday, Friday');
  expect(describeSchedule(weekly)).toBe('Once a week on Monday');
});

test('streaks count consecutive completed due days and keep an open today', () => {
  const item = habit({
    start_date: '2026-03-01',
    completed_dates: ['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-05', '2026-03-06'],
  });
  // 03-04 was missed, so the current run is 03-05 and 03-06.
  expect(habitStreaks(item, '2026-03-06')).toEqual({ current: 2, longest: 3 });
  // Today (03-07) is not done yet, but it does not break the run.
  expect(habitStreaks(item, '2026-03-07')).toEqual({ current: 2, longest: 3 });
  // A missed past day ends the current streak.
  expect(habitStreaks(item, '2026-03-08')).toEqual({ current: 0, longest: 3 });
});

test('streaks ignore days a weekly habit is not due', () => {
  const item = habit({
    schedule_type: 'weekly', schedule_days: [0], start_date: '2026-03-01',
    completed_dates: ['2026-03-02', '2026-03-09'],
  });
  expect(habitStreaks(item, '2026-03-09')).toEqual({ current: 2, longest: 2 });
});

test('completion rate covers the last 30 days and never before the start date', () => {
  const item = habit({ start_date: '2026-03-20', completed_dates: ['2026-03-20', '2026-03-22'] });
  expect(recentCompletionRate(item, '2026-03-22')).toEqual({ due: 3, done: 2 });
  expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
});

// More schedule types, history, pauses, progress, and summaries.

test('every-N-days habits count from the start date, across DST changes', () => {
  const item = habit({ schedule_type: 'interval', schedule_interval: 3, start_date: '2026-03-06' });
  // US DST starts 2026-03-08; days must not drift.
  expect(['2026-03-06', '2026-03-07', '2026-03-08', '2026-03-09', '2026-03-12'].map((day) => isHabitScheduled(item, day)))
    .toEqual([true, false, false, true, true]);
  expect(describeSchedule(item)).toBe('Every 3 days');
});

test('monthly habits fall on the last day of shorter months', () => {
  const item = habit({ schedule_type: 'monthly', schedule_month_days: [1, 31], start_date: '2026-01-01' });
  expect(isHabitScheduled(item, '2026-02-28')).toBe(true);
  expect(isHabitScheduled(item, '2026-02-27')).toBe(false);
  expect(isHabitScheduled(item, '2026-04-30')).toBe(true);
  expect(isHabitScheduled(item, '2026-05-31')).toBe(true);
  expect(isHabitScheduled(item, '2026-05-30')).toBe(false);
  expect(describeSchedule(item)).toBe('Monthly on the 1st, 31st');
});

test('a schedule change does not rewrite past days', () => {
  // Daily until 03-09, then Mondays only (03-09 is a Monday).
  const item = habit({
    start_date: '2026-03-01', schedule_type: 'weekly', schedule_days: [0], schedule_from: '2026-03-10',
    schedule_history: [{ from: '2026-03-01', until: '2026-03-09', type: 'daily', days: [], interval: null, month_days: [] }],
    completed_dates: ['2026-03-01', '2026-03-02'],
  });
  expect(isHabitScheduled(item, '2026-03-03')).toBe(true); // was daily then
  expect(isHabitScheduled(item, '2026-03-11')).toBe(false); // Wednesday, now Mondays only
  expect(isHabitScheduled(item, '2026-03-16')).toBe(true);
  expect(dayStatus(item, '2026-03-03', '2026-03-12')).toBe('missed');
});

test('end dates, pauses, vacations, and future days are never missed', () => {
  const item = habit({
    start_date: '2026-03-01', end_date: '2026-03-20',
    pauses: [{ from: '2026-03-05', until: '2026-03-06' }], completed_dates: ['2026-03-04', '2026-03-07'],
  });
  const vacations = [{ start_date: '2026-03-08', end_date: '2026-03-08' }];
  const status = (day) => dayStatus(item, day, '2026-03-10', vacations);
  expect(['2026-03-05', '2026-03-08', '2026-03-09', '2026-03-10', '2026-03-12', '2026-03-21'].map(status))
    .toEqual(['paused', 'vacation', 'missed', 'open', 'future', 'off']);
  expect(isHabitDue(item, '2026-03-05')).toBe(false);
});

test('pauses and vacations do not break a streak', () => {
  const item = habit({
    start_date: '2026-03-01', pauses: [{ from: '2026-03-03', until: null }],
    completed_dates: ['2026-03-01', '2026-03-02'],
  });
  expect(habitStreaks(item, '2026-03-10')).toEqual({ current: 2, longest: 2 });
  const vacationHabit = habit({ start_date: '2026-03-01', completed_dates: ['2026-03-01', '2026-03-02', '2026-03-04'] });
  const vacations = [{ start_date: '2026-03-03', end_date: '2026-03-03' }];
  expect(habitStreaks(vacationHabit, '2026-03-04', vacations)).toEqual({ current: 3, longest: 3 });
  expect(habitStreaks(vacationHabit, '2026-03-04')).toEqual({ current: 1, longest: 2 });
});

test('a new habit has no streak and future days never count', () => {
  expect(habitStreaks(habit({ start_date: '2026-03-10' }), '2026-03-10')).toEqual({ current: 0, longest: 0 });
  expect(habitStreaks(habit({ start_date: '2026-03-12' }), '2026-03-10')).toEqual({ current: 0, longest: 0 });
  expect(completionStats(habit({ start_date: '2026-03-12' }), '2026-03-01', '2026-03-31', '2026-03-10')).toEqual({ due: 0, done: 0 });
});

test('completion rates use scheduled occurrences, not calendar days', () => {
  // Mon, Wed, Fri; week of 2026-03-02.
  const item = habit({ schedule_type: 'custom', schedule_days: [0, 2, 4], start_date: '2026-03-01',
    completed_dates: ['2026-03-02', '2026-03-06'] });
  expect(completionStats(item, '2026-03-02', '2026-03-08', '2026-03-08')).toEqual({ due: 3, done: 2 });
  const other = habit({ id: 2, start_date: '2026-03-01', completed_dates: ['2026-03-02'] });
  expect(combinedStats([item, other], '2026-03-02', '2026-03-03', '2026-03-03')).toEqual({ due: 3, done: 2 });
  expect(rankHabits([item, other], '2026-03-08', [], 7).map(({ habit: entry, rate }) => [entry.id, rate]))
    .toEqual([[1, 67], [2, 14]]);
});

test('measured habits report progress toward their target', () => {
  const item = habit({ goal_type: 'count', target_value: 8, target_unit: 'glasses',
    completed_dates: ['2026-03-02'], entries: [{ date: '2026-03-03', done: false, value: 5, note: 'slow day' }] });
  expect(describeGoal(item)).toBe('8 glasses');
  expect(habitProgress(item, '2026-03-03')).toEqual({ value: 5, target: 8, percent: 63, text: '5 of 8 glasses' });
  // A day checked off without a recorded value counts as the full target.
  expect(habitProgress(item, '2026-03-02').text).toBe('8 of 8 glasses');
  expect(habitEntry(item, '2026-03-03').note).toBe('slow day');
  expect(describeGoal(habit({ goal_type: 'duration', target_value: 30 }))).toBe('30 min');
});

test('daily summary skips paused habits and vacation days', () => {
  const habits = [habit({ id: 1, completed_dates: ['2026-03-03'] }), habit({ id: 2 }),
    habit({ id: 3, pauses: [{ from: '2026-03-01', until: null }] }), habit({ id: 4, is_archived: true })];
  expect(daySummary(habits, '2026-03-03', '2026-03-03')).toEqual(expect.objectContaining({ due: 2, done: 1 }));
  expect(daySummary(habits, '2026-03-03', '2026-03-03', [{ start_date: '2026-03-03', end_date: '2026-03-03' }]).due).toBe(0);
});

test('editor schedule choices map to stored fields and back', () => {
  expect(scheduleFields('weekdays')).toEqual({ schedule_type: 'custom', schedule_days: [0, 1, 2, 3, 4] });
  expect(scheduleChoice(habit(scheduleFields('weekends')))).toBe('weekends');
  expect(scheduleFields('interval', { interval: 4 })).toEqual({ schedule_type: 'interval', schedule_interval: 4 });
  expect(scheduleFields('monthly', { monthDays: [15] })).toEqual({ schedule_type: 'monthly', schedule_month_days: [15] });
  expect(weekStart('2026-03-08')).toBe('2026-03-02');
});

test('a habit without its own icon uses its category icon, then its first letter', () => {
  expect(habitIconText(habit({ icon: '🎵', category: 'Health' }))).toBe('🎵');
  expect(habitIconText(habit({ category: ' fitness ' }))).toBe('💪');
  expect(habitIconText(habit({ name: 'walk', category: 'Errands' }))).toBe('W');
});

test('habit history rows list every scheduled day, with missed, paused and vacation days', () => {
  const today = '2026-03-05';
  const rows = habitHistoryRows([
    habit({ name: 'Walk', group_name: 'Health', completed_dates: ['2026-03-01'],
      pauses: [{ from: '2026-03-03', until: '2026-03-03' }] }),
    habit({ name: 'Drink water', goal_type: 'count', target_value: 8, target_unit: 'glasses', start_date: '2026-03-04',
      completed_dates: ['2026-03-04'], entries: [{ date: '2026-03-04', value: 8, note: 'Easy, "really"' }], is_archived: true }),
    habit({ name: 'Later', start_date: '2026-04-01' }),
  ], today, [{ start_date: '2026-03-04', end_date: '2026-03-04' }], (item) => item.group_name || 'Personal');
  expect(HABIT_HISTORY_HEADER).toEqual(['Habit', 'List', 'Date', 'Status', 'Amount', 'Unit', 'Note', 'Finished habit']);
  expect(rows).toEqual([
    ['Drink water', 'Personal', '2026-03-04', 'Done', 8, 'glasses', 'Easy, "really"', 'Yes'],
    ['Drink water', 'Personal', '2026-03-05', 'Open today', '', 'glasses', '', 'Yes'],
    ['Walk', 'Health', '2026-03-01', 'Done', '', '', '', 'No'],
    ['Walk', 'Health', '2026-03-02', 'Missed', '', '', '', 'No'],
    ['Walk', 'Health', '2026-03-03', 'Paused', '', '', '', 'No'],
    ['Walk', 'Health', '2026-03-04', 'Vacation', '', '', '', 'No'],
    ['Walk', 'Health', '2026-03-05', 'Open today', '', '', '', 'No'],
  ]);
});

test('a one-day pause reads as skipped today', () => {
  expect(describePause({ from: '2026-03-05', until: '2026-03-05' }, '2026-03-05')).toBe('Skipped today');
  expect(describePause({ from: '2026-03-05', until: null }, '2026-03-05')).toBe('Paused until you resume it');
  expect(describePause({ from: '2026-03-05', until: '2026-03-09' }, '2026-03-05')).toMatch(/^Paused until /);
});
