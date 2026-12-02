import { describeHabitQuickAdd, describeReminderQuickAdd, parseHabitText, parseReminderText } from './quickAdd';

// Wednesday 10 June 2026, 14:00 local time.
const now = new Date(2026, 5, 10, 14, 0);

describe('parseReminderText', () => {
  test.each([
    ['Call mom tomorrow 6pm', { title: 'Call mom', due_date: '2026-06-11', due_time: '18:00' }],
    ['Pay rent today at 9:30am', { title: 'Pay rent', due_date: '2026-06-10', due_time: '09:30' }],
    ['Dentist on Friday at 15:45', { title: 'Dentist', due_date: '2026-06-12', due_time: '15:45' }],
    ['Team lunch next wed noon', { title: 'Team lunch', due_date: '2026-06-17', due_time: '12:00' }],
    ['Renew passport in 2 weeks', { title: 'Renew passport', due_date: '2026-06-24' }],
    ['Water plants every week', { title: 'Water plants', due_date: '2026-06-10', recurrence: 'weekly' }],
    ['File taxes 2026-07-01', { title: 'File taxes', due_date: '2026-07-01' }],
    ['Wednesday standup', { title: 'standup', due_date: '2026-06-10' }],
  ])('reads "%s"', (input, expected) => {
    expect(parseReminderText(input, now)).toEqual(expected);
  });

  test.each([
    ['Standup every weekday 9:30am', { title: 'Standup', due_date: '2026-06-11', due_time: '09:30', recurrence: 'weekdays' }],
    ['Renew insurance every year 2026-07-01', { title: 'Renew insurance', due_date: '2026-07-01', recurrence: 'yearly' }],
    ['Clean garage this weekend #home', { title: 'Clean garage', due_date: '2026-06-13', tags: ['home'] }],
    ['Buy milk #shopping #Shopping #errands', { title: 'Buy milk', tags: ['shopping', 'errands'] }],
    ['Weekly report', { title: 'Weekly report' }],
    ['Issue #42 fix', { title: 'Issue fix', tags: ['42'] }],
  ])('reads tags and repeats in "%s"', (input, expected) => {
    expect(parseReminderText(input, now)).toEqual(expected);
  });

  test('describes tags and repeats', () => {
    expect(describeReminderQuickAdd(parseReminderText('Buy milk #shopping', now), now)).toBe('#shopping');
    expect(describeReminderQuickAdd(parseReminderText('Standup every weekday 10am #work', now), now))
      .toBe('Tomorrow · 10:00 · Repeats on weekdays · #work');
  });

  test('a time that has already passed today goes to tomorrow', () => {
    expect(parseReminderText('Call home 9am', now)).toEqual({ title: 'Call home', due_date: '2026-06-11', due_time: '09:00' });
  });

  test.each([
    'Buy 2 apples',
    'Wed anniversary gift',
    'Sun cream',
    'Read chapter 13pm notes',
    'tomorrow',
  ])('leaves "%s" as a plain title', (input) => {
    expect(parseReminderText(input, now)).toEqual({ title: input });
  });

  test('describes what was recognized', () => {
    expect(describeReminderQuickAdd(parseReminderText('Call mom tomorrow 6pm', now), now)).toBe('Tomorrow · 18:00');
    expect(describeReminderQuickAdd(parseReminderText('Water plants every week', now), now)).toBe('Today · Repeats weekly');
    expect(describeReminderQuickAdd(parseReminderText('Buy milk', now), now)).toBe('');
  });
});

describe('parseHabitText', () => {
  test.each([
    ['Walk every Mon Wed at 7am', { name: 'Walk', schedule_type: 'custom', schedule_days: [0, 2], reminder_time: '07:00' }],
    ['Gym every Friday', { name: 'Gym', schedule_type: 'weekly', schedule_days: [4] }],
    ['Stretch on weekdays', { name: 'Stretch', schedule_type: 'custom', schedule_days: [0, 1, 2, 3, 4] }],
    ['Long run on weekends', { name: 'Long run', schedule_type: 'custom', schedule_days: [5, 6] }],
    ['Journal every day at 21:30', { name: 'Journal', schedule_type: 'daily', schedule_days: [], reminder_time: '21:30' }],
    ['Yoga every mon, wed and fri', { name: 'Yoga', schedule_type: 'custom', schedule_days: [0, 2, 4] }],
  ])('reads "%s"', (input, expected) => {
    expect(parseHabitText(input)).toEqual(expected);
  });

  test.each(['Drink water', 'Read on the train', 'every Monday'])('leaves "%s" unchanged', (input) => {
    expect(parseHabitText(input)).toEqual({ name: input });
  });

  test('describes what was recognized', () => {
    expect(describeHabitQuickAdd(parseHabitText('Walk every Mon Wed at 7am'))).toBe('Every Mon, Wed · Reminder 07:00');
    expect(describeHabitQuickAdd(parseHabitText('Drink water'))).toBe('');
  });
});
