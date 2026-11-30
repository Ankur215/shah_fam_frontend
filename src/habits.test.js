import { addDays, describeSchedule, habitStreaks, isHabitDue, recentCompletionRate } from './habits';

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
